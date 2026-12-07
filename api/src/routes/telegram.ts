import { Hono } from 'hono';
import { timingSafeEqualStr } from '../auth';
import { newUlid, nowUtcIso } from '../db/client';
import { readJsonBody, writeAuditLog } from '../security';
import type { AppContext, AppVariables, Env } from '../types';

export function buildTelegramRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Authenticated webhook/bridge endpoint ready for Phase 12 gradual migration
  router.post('/webhook', async (c: AppContext) => {
    const secretHeader = c.req.header('X-Telegram-Bot-Api-Secret-Token') || c.req.header('X-Telegram-Service-Secret') || '';
    if (!c.env.TELEGRAM_WEBHOOK_SECRET || !timingSafeEqualStr(secretHeader, c.env.TELEGRAM_WEBHOOK_SECRET)) {
      return c.json({ error: 'unauthorized' }, 401);
    }

    const [flagRow, integrationRow] = await Promise.all([
      c.env.DB.prepare(`SELECT is_enabled FROM feature_flags WHERE key = 'telegram_bot'`).first<{ is_enabled: number }>(),
      c.env.DB.prepare(`SELECT status FROM integrations WHERE provider = 'telegram_bot'`).first<{ status: string }>(),
    ]);

    if (flagRow?.is_enabled !== 1 || integrationRow?.status !== 'active') {
      return c.json({ ok: true, ignored: 'telegram_bot_disabled' });
    }

    const body = await readJsonBody(c);
    const updateId = body?.update_id !== undefined ? String(body.update_id) : null;
    if (!updateId) return c.json({ error: 'missing_update_id' }, 400);

    // Deduplicate update_id
    const exists = await c.env.DB.prepare(`SELECT update_id FROM telegram_updates WHERE update_id = ?`)
      .bind(updateId)
      .first();
    if (exists) {
      return c.json({ ok: true, duplicate: true });
    }

    const now = nowUtcIso();
    await c.env.DB.prepare(`INSERT INTO telegram_updates (update_id, received_at) VALUES (?, ?)`)
      .bind(updateId, now)
      .run();

    const msg = (body?.message as Record<string, unknown> | undefined) ?? undefined;
    const from = (msg?.from as Record<string, unknown> | undefined) ?? undefined;
    const chat = (msg?.chat as Record<string, unknown> | undefined) ?? undefined;

    if (from?.id && chat?.id) {
      await c.env.DB.prepare(
        `INSERT INTO telegram_users (id, telegram_user_id, chat_id, username, first_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(telegram_user_id) DO UPDATE SET
           chat_id = excluded.chat_id,
           username = excluded.username,
           first_name = excluded.first_name,
           updated_at = excluded.updated_at`
      )
        .bind(
          newUlid(),
          String(from.id),
          String(chat.id),
          from.username ? String(from.username) : null,
          from.first_name ? String(from.first_name) : null,
          now,
          now
        )
        .run();
    }

    await writeAuditLog(c, {
      actorRole: 'system',
      action: 'TELEGRAM_UPDATE_PROCESSED',
      targetType: 'telegram_updates',
      targetId: updateId,
    });

    return c.json({ ok: true });
  });

  return router;
}
