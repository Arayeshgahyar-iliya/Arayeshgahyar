import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  readJsonBody,
  requirePermission,
  writeAuditLog,
} from '../../security';
import {
  ensureNeighborhoodsTable,
  normalizeIranCoords,
} from '../../neighborhoods';
import type { AppContext } from '../../types';
import type { AdminRouter } from './shared';

export function registerAdminPartnerRoutes(router: AdminRouter): void {
  // Partner application approve / reject / reply
  router.post('/partners/:id/approve', requirePermission('salons.verify', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appId = c.req.param('id') ?? '';
    const body = await readJsonBody(c).catch(() => null);
    const adminNote = String(body?.note ?? body?.adminNote ?? '').trim().slice(0, 600);

    const appRow = await c.env.DB.prepare(
      `SELECT * FROM partner_applications WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(appId)
      .first<Record<string, unknown>>();

    if (!appRow) {
      return c.json({ error: 'not_found', message: 'درخواست همکاری پیدا نشد.' }, 404);
    }
    if (appRow.status === 'approved') {
      return c.json({
        ok: true,
        salonId: appRow.approved_salon_id,
        hasAccount: Boolean(appRow.applicant_user_id),
        message: 'این درخواست قبلاً تأیید شده است.',
      });
    }

    const now = nowUtcIso();
    const salonId = newUlid();
    const slug = `salon-${salonId.toLowerCase().slice(-8)}`;
    const applicantUserId = appRow.applicant_user_id ? String(appRow.applicant_user_id) : null;
    const barberId = newUlid();
    const salonName = String(appRow.salon_name);

    await ensureNeighborhoodsTable(c.env.DB);
    const nhRow = await c.env.DB.prepare(
      `SELECT lat, lng FROM shiraz_neighborhoods WHERE name = ?`
    )
      .bind(String(appRow.neighborhood))
      .first<{ lat: number; lng: number }>();
    const nhCoords = nhRow ? normalizeIranCoords(nhRow.lat, nhRow.lng) : { lat: 29.635, lng: 52.505 };

    const stmts = [
      c.env.DB.prepare(
        `INSERT INTO salons (
          id, slug, owner_user_id, name, short_label, neighborhood, address, lat, lng,
          telegram_handle, rating, review_count, base_price, is_open, hours_label,
          eta_label, distance_km, is_verified, status, is_archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 180000, 1, '۱۰:۰۰ تا ۲۲:۰۰', '۱۰ دقیقه • شیراز', 2.0, 1, 'active', 0, ?, ?)`
      ).bind(
        salonId,
        slug,
        applicantUserId,
        salonName,
        `${salonName} ۴٫۸`,
        String(appRow.neighborhood),
        String(appRow.address),
        nhCoords.lat,
        nhCoords.lng,
        String(appRow.telegram_id || 'arayeshgahyar').replace(/^@/, ''),
        now,
        now
      ),
      c.env.DB.prepare(
        `INSERT INTO salon_barbers (id, salon_id, user_id, initial, name, experience_years, specialty)
         VALUES (?, ?, ?, ?, ?, 5, 'مدیریت و استایل مو')`
      ).bind(
        barberId,
        salonId,
        applicantUserId,
        String(appRow.owner_name).trim().charAt(0) || 'آ',
        String(appRow.owner_name)
      ),
      c.env.DB.prepare(
        `INSERT INTO salon_services (id, salon_id, code, name, duration_mins, price, sort_order)
         VALUES (?, ?, 'haircut', 'اصلاح سر', 45, 180000, 1)`
      ).bind(newUlid(), salonId),
      c.env.DB.prepare(
        `UPDATE partner_applications
         SET status = 'approved',
             admin_note = COALESCE(NULLIF(?, ''), admin_note),
             reviewed_by = ?,
             reviewed_at = ?,
             approved_salon_id = ?,
             updated_at = ?
         WHERE id = ?`
      ).bind(adminNote, user.id, now, salonId, now, appId),
    ];

    for (let weekday = 0; weekday < 7; weekday += 1) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO salon_working_hours (id, salon_id, weekday, open_time, close_time, is_closed)
           VALUES (?, ?, ?, '10:00', '22:00', 0)`
        ).bind(newUlid(), salonId, weekday)
      );
    }

    if (applicantUserId) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO salon_memberships (id, salon_id, user_id, role, barber_profile_id, is_active, granted_by, created_at, updated_at)
           VALUES (?, ?, ?, 'salon_owner', ?, 1, ?, ?, ?)`
        ).bind(newUlid(), salonId, applicantUserId, barberId, user.id, now, now),
        c.env.DB.prepare(
          `UPDATE users SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END, salon_id = COALESCE(salon_id, ?), updated_at = ? WHERE id = ?`
        ).bind(salonId, now, applicantUserId),
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'partner_approved', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          applicantUserId,
          `درخواست همکاری «${salonName}» تأیید شد`,
          adminNote
            ? `سالن شما با موفقیت ساخته و فعال شد. پیام مدیریت: ${adminNote}`
            : 'سالن شما با موفقیت ساخته و فعال شد. اکنون می‌توانید وارد پنل آرایشگاه شوید.',
          user.id
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PARTNER_APPLICATION_APPROVED',
      targetType: 'partner_applications',
      targetId: appId,
      metadata: { salonId, hasNote: Boolean(adminNote), hasAccount: Boolean(applicantUserId) },
    });

    return c.json({
      ok: true,
      salonId,
      slug,
      hasAccount: Boolean(applicantUserId),
      message: applicantUserId
        ? `سالن «${salonName}» با موفقیت ساخته و دسترسی مالک برای حساب متقاضی فعال شد.`
        : `سالن «${salonName}» با موفقیت ساخته شد. چون متقاضی با حساب کاربری ثبت نکرده، می‌توانید از پرونده سالن «کد واگذاری به مالک» صادر کنید.`,
    });
  });

  router.post('/partners/:id/reject', requirePermission('salons.verify', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appId = c.req.param('id') ?? '';
    const body = await readJsonBody(c).catch(() => null);
    const note = String(body?.note ?? body?.adminNote ?? 'نیاز به تکمیل مدارک').trim().slice(0, 600) || 'نیاز به تکمیل مدارک';

    const appRow = await c.env.DB.prepare(
      `SELECT id, salon_name, applicant_user_id FROM partner_applications WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(appId)
      .first<{ id: string; salon_name: string; applicant_user_id: string | null }>();

    if (!appRow) {
      return c.json({ error: 'not_found', message: 'درخواست همکاری پیدا نشد.' }, 404);
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE partner_applications SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`
      ).bind(note, user.id, now, now, appId),
    ];

    if (appRow.applicant_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'partner_rejected', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          appRow.applicant_user_id,
          `نتیجه بررسی درخواست همکاری «${appRow.salon_name}»`,
          `متأسفانه درخواست شما در این مرحله تأیید نشد. توضیحات مدیریت: ${note}`,
          user.id
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PARTNER_APPLICATION_REJECTED',
      targetType: 'partner_applications',
      targetId: appId,
      metadata: { note },
    });

    return c.json({
      ok: true,
      hasAccount: Boolean(appRow.applicant_user_id),
      message: appRow.applicant_user_id
        ? 'درخواست همکاری رد شد و پاسخ برای متقاضی در بخش اعلان‌ها ارسال گردید.'
        : 'درخواست همکاری رد شد و یادداشت پاسخ ذخیره گردید.',
    });
  });

  router.post('/partners/:id/reply', requirePermission('salons.verify', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appId = c.req.param('id') ?? '';
    const body = await readJsonBody(c).catch(() => null);
    const note = String(body?.note ?? body?.adminNote ?? '').trim().slice(0, 600);

    if (!note || note.length < 3) {
      return c.json({ error: 'invalid_note', message: 'لطفاً متن پاسخ را با حداقل ۳ نویسه وارد کنید.' }, 400);
    }

    const appRow = await c.env.DB.prepare(
      `SELECT id, salon_name, applicant_user_id FROM partner_applications WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(appId)
      .first<{ id: string; salon_name: string; applicant_user_id: string | null }>();

    if (!appRow) {
      return c.json({ error: 'not_found', message: 'درخواست همکاری پیدا نشد.' }, 404);
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE partner_applications SET admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`
      ).bind(note, user.id, now, now, appId),
    ];

    if (appRow.applicant_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'partner_reply', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          appRow.applicant_user_id,
          `پاسخ جدید درباره درخواست همکاری «${appRow.salon_name}»`,
          note,
          user.id
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PARTNER_APPLICATION_REPLIED',
      targetType: 'partner_applications',
      targetId: appId,
      metadata: { noteLength: note.length, hasAccount: Boolean(appRow.applicant_user_id) },
    });

    return c.json({
      ok: true,
      adminNote: note,
      reviewedAt: now,
      hasAccount: Boolean(appRow.applicant_user_id),
      message: appRow.applicant_user_id
        ? 'پاسخ با موفقیت ثبت و به اعلان‌های حساب متقاضی ارسال شد.'
        : 'پاسخ با موفقیت در پرونده درخواست ذخیره شد.',
    });
  });

  // Appointments
  router.patch('/appointments/:id/status', requirePermission('appointments.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = String(body?.status ?? '');
    if (!['pending', 'approved', 'upcoming', 'completed', 'canceled', 'rejected'].includes(status)) {
      return c.json({ error: 'invalid_status' }, 400);
    }

    const appt = await c.env.DB.prepare(`SELECT id, slot_id, status, status_history_json FROM appointments WHERE id = ? AND deleted_at IS NULL`)
      .bind(id)
      .first<{ id: string; slot_id: string | null; status: string; status_history_json: string }>();
    if (!appt) return c.json({ error: 'not_found' }, 404);
    const transitions: Record<string, string[]> = {
      pending: ['pending', 'approved', 'upcoming', 'canceled', 'rejected'],
      approved: ['approved', 'upcoming', 'completed', 'canceled'],
      upcoming: ['upcoming', 'completed', 'canceled'],
      completed: ['completed'], canceled: ['canceled'], rejected: ['rejected'],
    };
    if (!(transitions[appt.status] ?? []).includes(status)) {
      return c.json({ error: 'invalid_transition', message: 'این تغییر وضعیت نوبت مجاز نیست.' }, 409);
    }

    const now = nowUtcIso();
    let hist: unknown[] = [];
    try {
      hist = JSON.parse(appt.status_history_json || '[]');
    } catch {
      hist = [];
    }
    hist.push({ status, at: now, by: user.id });

    const stmts = [
      c.env.DB.prepare(`UPDATE appointments SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ? AND status = ?`).bind(
        status,
        JSON.stringify(hist),
        now,
        id,
        appt.status
      ),
    ];
    if ((status === 'canceled' || status === 'rejected') && appt.slot_id) {
      stmts.push(c.env.DB.prepare(`UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ? AND status = 'booked' AND EXISTS (SELECT 1 FROM appointments a WHERE a.id = ? AND a.slot_id = time_slots.id AND a.status IN ('canceled','rejected'))`).bind(now, appt.slot_id, appt.id));
    }
    await c.env.DB.batch(stmts);
    return c.json({ ok: true });
  });
}
