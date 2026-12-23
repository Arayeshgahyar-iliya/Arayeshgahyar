import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import { ensureContactMessagesReplyColumns } from '../../db/contactMessages';
import {
  readJsonBody,
  requirePermission,
  writeAuditLog,
} from '../../security';
import { sendTelegramMessage } from '../../payments';
import type { AppContext } from '../../types';
import type { AdminRouter } from './shared';

export function registerAdminSupportRoutes(router: AdminRouter): void {
  // Telegram support tickets: admin read/reply/close/delete with audit.
  router.get('/support-tickets', requirePermission('complaints.manage', 'orders.manage'), async (c: AppContext) => {
    const status = c.req.query('status') ?? 'open';
    const rows = await c.env.DB.prepare(
      `SELECT id, ticket_code, telegram_user_id, username, message_type, message_text,
              file_id, status, admin_reply, replied_at, closed_at, created_at, updated_at
         FROM support_tickets
        WHERE (? = 'all' OR status = ?)
        ORDER BY created_at DESC LIMIT 100`
    ).bind(status, status).all();
    return c.json({ tickets: rows.results });
  });

  router.patch('/support-tickets/:id', requirePermission('complaints.manage', 'orders.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const replyText = String(body?.reply ?? '').trim().slice(0, 2000);
    const close = body?.close === true;
    const ticket = await c.env.DB.prepare(
      `SELECT id, ticket_code, telegram_user_id, status FROM support_tickets WHERE id = ?`
    ).bind(id).first<{ id: string; ticket_code: string; telegram_user_id: string; status: string }>();
    if (!ticket) return c.json({ error: 'not_found', message: 'تیکت یافت نشد.' }, 404);
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE support_tickets
          SET admin_reply = CASE WHEN ? != '' THEN ? ELSE admin_reply END,
              replied_by = CASE WHEN ? != '' THEN ? ELSE replied_by END,
              replied_at = CASE WHEN ? != '' THEN ? ELSE replied_at END,
              status = CASE WHEN ? = 1 THEN 'closed' ELSE status END,
              closed_at = CASE WHEN ? = 1 THEN ? ELSE closed_at END,
              updated_at = ?
        WHERE id = ?`
    ).bind(replyText, replyText, replyText, user.id, replyText, now, close ? 1 : 0, close ? 1 : 0, now, now, id).run();
    if (replyText) {
      await sendTelegramMessage(c.env, ticket.telegram_user_id, `🎧 پاسخ پشتیبانی (${ticket.ticket_code}):\n${replyText}`);
    }
    await writeAuditLog(c, {
      actorUserId: user.id, actorRole: user.role,
      action: close ? 'SUPPORT_TICKET_CLOSED' : 'SUPPORT_TICKET_REPLIED',
      targetType: 'support_tickets', targetId: id,
      metadata: { ticketCode: ticket.ticket_code },
    });
    return c.json({ ok: true });
  });

  router.delete('/support-tickets/:id', requirePermission('complaints.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const res = await c.env.DB.prepare(`DELETE FROM support_tickets WHERE id = ?`).bind(id).run();
    if (res.meta.changes !== 1) return c.json({ error: 'not_found' }, 404);
    await writeAuditLog(c, {
      actorUserId: user.id, actorRole: user.role, action: 'SUPPORT_TICKET_DELETED',
      targetType: 'support_tickets', targetId: id,
    });
    return c.json({ ok: true });
  });

  // Reviews moderation
  router.patch('/reviews/:id/moderate', requirePermission('reviews.moderate'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = body?.status === 'approved' ? 'approved' : 'rejected';

    const rev = await c.env.DB.prepare(`SELECT id, salon_id FROM reviews WHERE id = ?`)
      .bind(id)
      .first<{ id: string; salon_id: string }>();
    if (!rev) return c.json({ error: 'not_found' }, 404);

    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE reviews SET moderation_status = ?, moderated_by = ?, moderated_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(status, user.id, now, now, id)
      .run();

    const stats = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 5.0) AS avg_rating
       FROM reviews WHERE salon_id = ? AND moderation_status = 'approved' AND deleted_at IS NULL`
    )
      .bind(rev.salon_id)
      .first<{ cnt: number; avg_rating: number }>();

    if (stats && stats.cnt > 0) {
      await c.env.DB.prepare(`UPDATE salons SET rating = ?, review_count = ?, updated_at = ? WHERE id = ?`)
        .bind(Number(stats.avg_rating.toFixed(1)), stats.cnt, now, rev.salon_id)
        .run();
    }

    return c.json({ ok: true });
  });

  // Complaints & Contact Messages
  router.patch('/complaints/:id', requirePermission('complaints.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = ['new', 'investigating', 'resolved'].includes(String(body?.status ?? ''))
      ? String(body?.status)
      : 'investigating';
    const adminReply =
      body?.adminReply !== undefined ? String(body.adminReply).trim().slice(0, 2000) : null;

    const existing = await c.env.DB.prepare(
      `SELECT id, tracking_code, topic, status, sender_user_id FROM complaints WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{
        id: string;
        tracking_code: string;
        topic: string;
        status: string;
        sender_user_id: string | null;
      }>();
    if (!existing) return c.json({ error: 'not_found', message: 'پرونده موردنظر یافت نشد.' }, 404);

    const statusFa =
      status === 'resolved'
        ? 'حل‌شده'
        : status === 'investigating'
          ? 'در حال بررسی'
          : 'جدید';
    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE complaints SET status = ?, admin_reply = COALESCE(?, admin_reply), updated_at = ? WHERE id = ?`
      ).bind(status, adminReply, now, id),
      c.env.DB.prepare(
        `INSERT INTO complaint_events (
          id, complaint_id, actor_user_id, actor_role, event_type, from_status, to_status, note, is_public
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      ).bind(
        newUlid(),
        id,
        user.id,
        user.role,
        adminReply ? 'admin_replied' : 'status_changed',
        existing.status,
        status,
        adminReply || `تغییر وضعیت پرونده به «${statusFa}»`
      ),
    ];

    if (existing.sender_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_at)
           VALUES (?, ?, 'in_app', 'complaint_reply', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          existing.sender_user_id,
          `پاسخ به پرونده ${existing.tracking_code} (${statusFa})`,
          adminReply || `وضعیت درخواست «${existing.topic}» به «${statusFa}» تغییر یافت.`,
          now
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'COMPLAINT_UPDATED',
      targetType: 'complaints',
      targetId: id,
      metadata: { status, hasReply: Boolean(adminReply), trackingCode: existing.tracking_code },
    });

    return c.json({ ok: true, status, adminReply });
  });

  router.post('/messages/:id/read', requirePermission('complaints.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    await ensureContactMessagesReplyColumns(c.env.DB);
    await c.env.DB.prepare(`UPDATE contact_messages SET is_read = 1, read_by = ?, read_at = ? WHERE id = ?`)
      .bind(user.id, nowUtcIso(), id)
      .run();
    return c.json({ ok: true });
  });

  router.post('/messages/:id/reply', requirePermission('complaints.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const replyText = String(body?.reply ?? '').trim().slice(0, 2000);
    if (replyText.length < 2) {
      return c.json({ error: 'invalid_reply', message: 'متن پاسخ باید حداقل ۲ نویسه باشد.' }, 400);
    }

    await ensureContactMessagesReplyColumns(c.env.DB);
    const existing = await c.env.DB.prepare(
      `SELECT id, name, phone, message, sender_user_id FROM contact_messages WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{
        id: string;
        name: string;
        phone: string;
        message: string;
        sender_user_id: string | null;
      }>();
    if (!existing) {
      return c.json({ error: 'not_found', message: 'پیام موردنظر یافت نشد.' }, 404);
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE contact_messages
         SET admin_reply = ?, replied_by = ?, replied_at = ?, is_read = 1, read_by = COALESCE(read_by, ?), read_at = COALESCE(read_at, ?)
         WHERE id = ?`
      ).bind(replyText, user.id, now, user.id, now, id),
    ];

    if (existing.sender_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_at)
           VALUES (?, ?, 'in_app', 'contact_reply', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          existing.sender_user_id,
          'پاسخ مدیریت آرایشگاه‌یار به پیام شما',
          replyText,
          now
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'CONTACT_MESSAGE_REPLIED',
      targetType: 'contact_messages',
      targetId: id,
      metadata: { notifiedUser: Boolean(existing.sender_user_id) },
    });

    return c.json({ ok: true, adminReply: replyText, repliedAt: now, notifiedUser: Boolean(existing.sender_user_id) });
  });
}
