import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  readJsonBody,
  requirePermission,
  writeAuditLog,
} from '../../security';
import type { AppContext } from '../../types';
import { hasPerm } from './shared';
import type { AdminRouter } from './shared';

export function registerAdminSalonOperationRoutes(router: AdminRouter): void {
  // Assign an existing registered user OR add a barber profile directly to a salon
  router.post(
    '/salons/:id/barbers',
    requirePermission('barbers.assign', 'barbers.manage', 'salons.manage'),
    async (c: AppContext) => {
      const actor = c.get('authUser')!;
      const id = c.req.param('id') ?? '';
      const body = await readJsonBody(c);
      const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
      const memberRole = body?.role === 'salon_manager' ? 'salon_manager' : 'barber';
      const specialty = String(body?.specialty ?? 'اصلاح و استایل تخصصی').trim().slice(0, 120) || 'اصلاح و استایل تخصصی';
      const experienceYears = Number.isFinite(Number(body?.experienceYears)) ? Math.max(0, Math.min(60, Math.floor(Number(body?.experienceYears ?? 3)))) : 3;
      const requestedName = String(body?.displayName ?? body?.name ?? '').trim().slice(0, 80);

      const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
        .bind(id, id)
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'salon_not_found', message: 'آرایشگاه یافت نشد.' }, 404);
      if (memberRole === 'salon_manager' && !hasPerm(actor, 'salons.manage')) {
        return c.json({ error: 'forbidden', message: 'اعطای نقش مدیر سالن فقط با مجوز مدیریت سالن‌ها ممکن است.' }, 403);
      }
      if (userId && userId === actor.id && actor.role !== 'owner') {
        return c.json({ error: 'forbidden', message: 'نمی‌توانید برای خودتان نقش سالن اعطا کنید.' }, 403);
      }

      const now = nowUtcIso();

      // Mode 1: Direct barber profile creation (no registered account required yet)
      if (!userId) {
        if (requestedName.length < 2) {
          return c.json(
            {
              error: 'name_or_user_required',
              message: 'نام آرایشگر (حداقل ۲ حرف) را وارد کنید یا یک کاربر ثبت‌نام‌شده انتخاب نمایید.',
            },
            400
          );
        }
        const barberProfileId = newUlid();
        const initial = requestedName.charAt(0) || 'آ';
        await c.env.DB.prepare(
          `INSERT INTO salon_barbers (id, salon_id, user_id, initial, name, experience_years, specialty, is_active, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, ?, ?, 1, ?, ?)`
        )
          .bind(barberProfileId, salon.id, initial, requestedName, experienceYears, specialty, now, now)
          .run();

        await writeAuditLog(c, {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: 'ADMIN_CREATED_BARBER_PROFILE',
          targetType: 'salons',
          targetId: salon.id,
          metadata: { barberProfileId, displayName: requestedName, specialty },
        });

        return c.json({ ok: true, barberId: barberProfileId, userId: null, role: 'barber' }, 201);
      }

      // Mode 2: Link an existing registered user account
      const targetUser = await c.env.DB.prepare(
        `SELECT id, full_name, role, is_active FROM users WHERE id = ? AND deleted_at IS NULL`
      )
        .bind(userId)
        .first<{ id: string; full_name: string; role: string; is_active: number }>();

      if (!targetUser || targetUser.is_active !== 1) {
        return c.json({ error: 'user_not_found', message: 'کاربر انتخاب‌شده فعال نیست یا یافت نشد.' }, 404);
      }

      const displayName = requestedName.length >= 2 ? requestedName : targetUser.full_name;
      const initial = displayName.trim().charAt(0) || 'آ';

      const existingBarber = await c.env.DB.prepare(
        `SELECT id FROM salon_barbers WHERE salon_id = ? AND user_id = ?`
      )
        .bind(salon.id, targetUser.id)
        .first<{ id: string }>();

      const barberProfileId = existingBarber?.id ?? newUlid();
      const stmts = [];

      if (existingBarber) {
        stmts.push(
          c.env.DB.prepare(
            `UPDATE salon_barbers
             SET name = ?, initial = ?, specialty = ?, experience_years = ?, is_active = 1, deleted_at = NULL, updated_at = ?
             WHERE id = ?`
          ).bind(displayName, initial, specialty, experienceYears, now, barberProfileId)
        );
      } else {
        stmts.push(
          c.env.DB.prepare(
            `INSERT INTO salon_barbers (id, salon_id, user_id, initial, name, experience_years, specialty, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
          ).bind(barberProfileId, salon.id, targetUser.id, initial, displayName, experienceYears, specialty, now, now)
        );
      }

      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO salon_memberships (id, salon_id, user_id, role, barber_profile_id, is_active, granted_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
           ON CONFLICT (salon_id, user_id, role) DO UPDATE
           SET is_active = 1, barber_profile_id = excluded.barber_profile_id, granted_by = excluded.granted_by, updated_at = excluded.updated_at`
        ).bind(newUlid(), salon.id, targetUser.id, memberRole, barberProfileId, actor.id, now, now),
        c.env.DB.prepare(
          `UPDATE users
           SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END,
               salon_id = COALESCE(salon_id, ?),
               updated_at = ?
           WHERE id = ?`
        ).bind(salon.id, now, targetUser.id),
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'barber_assigned', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          targetUser.id,
          'انتصاب در آرایشگاه',
          `شما به عنوان ${memberRole === 'salon_manager' ? 'مدیر سالن' : 'آرایشگر'} به سالن «${salon.name}» اضافه شدید.`,
          actor.id
        )
      );

      await c.env.DB.batch(stmts);
      await writeAuditLog(c, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'ADMIN_ASSIGNED_SALON_MEMBER',
        targetType: 'salons',
        targetId: salon.id,
        metadata: { userId: targetUser.id, memberRole, barberProfileId, specialty },
      });

      return c.json({ ok: true, barberId: barberProfileId, userId: targetUser.id, role: memberRole }, 201);
    }
  );

  // Remove / deactivate barber or member from salon (preserves historical appointments)
  router.delete(
    '/salons/:id/barbers/:memberId',
    requirePermission('barbers.manage', 'barbers.assign', 'salons.manage'),
    async (c: AppContext) => {
      const actor = c.get('authUser')!;
      const salonKey = c.req.param('id') ?? '';
      const memberId = c.req.param('memberId') ?? '';

      const salon = await c.env.DB.prepare(
        `SELECT id, owner_user_id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(salonKey, salonKey)
        .first<{ id: string; owner_user_id: string | null }>();
      if (!salon) return c.json({ error: 'salon_not_found' }, 404);

      const barberRow = await c.env.DB.prepare(
        `SELECT id, user_id FROM salon_barbers WHERE salon_id = ? AND (id = ? OR user_id = ?) AND deleted_at IS NULL`
      )
        .bind(salon.id, memberId, memberId)
        .first<{ id: string; user_id: string | null }>();

      const targetUserId = barberRow?.user_id ?? memberId;
      if (
        salon.owner_user_id &&
        salon.owner_user_id === targetUserId &&
        actor.role !== 'owner' &&
        !(actor.permissions ?? []).some((perm) => perm === '*' || perm === 'salons.manage')
      ) {
        return c.json(
          { error: 'cannot_remove_owner', message: 'مالک سالن را فقط مدیر ارشد می‌تواند حذف کند.' },
          403
        );
      }

      const now = nowUtcIso();
      const stmts = [
        // Clear legacy fallback pointers so revocation cannot resurrect.
        c.env.DB.prepare(
          `UPDATE users SET salon_id = NULL, updated_at = ? WHERE id = ? AND salon_id = ?`
        ).bind(now, targetUserId, salon.id),
      ];
      if (salon.owner_user_id === targetUserId) {
        stmts.push(
          c.env.DB.prepare(
            `UPDATE salons SET owner_user_id = NULL, updated_at = ? WHERE id = ? AND owner_user_id = ?`
          ).bind(now, salon.id, targetUserId)
        );
      }
      if (barberRow) {
        stmts.push(
          c.env.DB.prepare(
            `UPDATE salon_barbers SET is_active = 0, deleted_at = ?, updated_at = ? WHERE id = ?`
          ).bind(now, now, barberRow.id)
        );
        if (barberRow.user_id) {
          stmts.push(
            c.env.DB.prepare(
              `UPDATE salon_memberships SET is_active = 0, updated_at = ? WHERE salon_id = ? AND user_id = ?`
            ).bind(now, salon.id, barberRow.user_id)
          );
        }
      } else {
        stmts.push(
          c.env.DB.prepare(
            `UPDATE salon_memberships SET is_active = 0, updated_at = ? WHERE salon_id = ? AND (id = ? OR user_id = ?)`
          ).bind(now, salon.id, memberId, memberId)
        );
      }

      await c.env.DB.batch(stmts);
      await writeAuditLog(c, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'ADMIN_REMOVED_SALON_MEMBER',
        targetType: 'salons',
        targetId: salon.id,
        metadata: { memberId },
      });

      return c.json({ ok: true });
    }
  );

  // Admin Services CRUD for a Salon
  router.post(
    '/salons/:id/services',
    requirePermission('salons.edit', 'salons.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const body = await readJsonBody(c);
      const salon = await c.env.DB.prepare(`SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found' }, 404);

      const name = String(body?.name ?? '').trim();
      const durationMins = Math.max(5, Math.min(480, Math.floor(Number(body?.durationMins ?? 45))));
      const price = Math.max(0, Math.floor(Number(body?.price ?? 150000)));
      if (name.length < 2) {
        return c.json({ error: 'invalid_name', message: 'نام خدمت باید حداقل ۲ کاراکتر باشد.' }, 400);
      }

      const svcId = newUlid();
      const code = `svc_${svcId.toLowerCase().slice(-6)}`;
      const now = nowUtcIso();
      await c.env.DB.prepare(
        `INSERT INTO salon_services (id, salon_id, code, name, duration_mins, price, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 10, ?, ?)`
      )
        .bind(svcId, salon.id, code, name, durationMins, price, now, now)
        .run();

      return c.json({ id: svcId, code, name, duration_mins: durationMins, price }, 201);
    }
  );

  router.patch(
    '/salons/:id/services/:serviceId',
    requirePermission('salons.edit', 'salons.manage'),
    async (c: AppContext) => {
      const salonId = c.req.param('id') ?? '';
      const svcId = c.req.param('serviceId') ?? '';
      const body = await readJsonBody(c);
      const name = typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null;
      const durationMins =
        typeof body?.durationMins === 'number' ? Math.max(5, Math.min(480, Math.floor(body.durationMins))) : null;
      const price = typeof body?.price === 'number' ? Math.max(0, Math.floor(body.price)) : null;

      await c.env.DB.prepare(
        `UPDATE salon_services
         SET name = COALESCE(?, name),
             duration_mins = COALESCE(?, duration_mins),
             price = COALESCE(?, price),
             updated_at = ?
         WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
      )
        .bind(name, durationMins, price, nowUtcIso(), svcId, salonId)
        .run();

      return c.json({ ok: true });
    }
  );

  router.delete(
    '/salons/:id/services/:serviceId',
    requirePermission('salons.edit', 'salons.manage'),
    async (c: AppContext) => {
      const salonId = c.req.param('id') ?? '';
      const svcId = c.req.param('serviceId') ?? '';
      await c.env.DB.prepare(
        `UPDATE salon_services SET deleted_at = ?, updated_at = ? WHERE id = ? AND salon_id = ?`
      )
        .bind(nowUtcIso(), nowUtcIso(), svcId, salonId)
        .run();
      return c.json({ ok: true });
    }
  );

  // Admin Working Hours Update for a Salon
  router.put(
    '/salons/:id/working-hours',
    requirePermission('salons.edit', 'salons.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const salon = await c.env.DB.prepare(`SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found' }, 404);

      const body = await readJsonBody(c);
      const rawHours = Array.isArray(body?.hours) ? body!.hours : [];
      if (rawHours.length === 0) {
        return c.json({ error: 'invalid_hours', message: 'فهرست ساعات کاری معتبر نیست.' }, 400);
      }

      const stmts = [c.env.DB.prepare(`DELETE FROM salon_working_hours WHERE salon_id = ?`).bind(salon.id)];
      for (const item of rawHours) {
        const rec = item as Record<string, unknown>;
        const weekday = Number(rec.weekday);
        if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) continue;
        const openTime = String(rec.openTime ?? rec.open_time ?? '10:00').trim().slice(0, 10);
        const closeTime = String(rec.closeTime ?? rec.close_time ?? '22:00').trim().slice(0, 10);
        const isClosed = rec.isClosed === true || Number(rec.is_closed) === 1 ? 1 : 0;
        stmts.push(
          c.env.DB.prepare(
            `INSERT INTO salon_working_hours (id, salon_id, weekday, open_time, close_time, is_closed)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).bind(newUlid(), salon.id, weekday, openTime, closeTime, isClosed)
        );
      }

      await c.env.DB.batch(stmts);
      return c.json({ ok: true });
    }
  );

  // Admin/Owner Booking Time Slots management for a Salon
  router.get(
    '/salons/:id/slots',
    requirePermission('salons.view', 'salons.edit', 'salons.manage', 'appointments.manage', 'appointments.view'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const salon = await c.env.DB.prepare(
        `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found', message: 'آرایشگاه یافت نشد.' }, 404);

      const now = nowUtcIso();
      const slotsRes = await c.env.DB.prepare(
        `SELECT ts.id, ts.barber_id, sb.name AS barber_name, ts.start_at, ts.end_at, ts.status
         FROM time_slots ts
         JOIN salon_barbers sb ON sb.id = ts.barber_id
         WHERE ts.salon_id = ? AND ts.deleted_at IS NULL AND ts.end_at >= ?
         ORDER BY ts.start_at ASC
         LIMIT 200`
      )
        .bind(salon.id, now)
        .all();

      return c.json({ salonId: salon.id, slots: slotsRes.results || [] });
    }
  );

  router.post(
    '/salons/:id/slots',
    requirePermission('salons.edit', 'salons.manage', 'appointments.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const body = await readJsonBody(c);
      const salon = await c.env.DB.prepare(
        `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found', message: 'آرایشگاه یافت نشد.' }, 404);

      const barberId = String(body?.barberId ?? '').trim();
      const barber = await c.env.DB.prepare(
        `SELECT id FROM salon_barbers WHERE id = ? AND salon_id = ? AND is_active = 1 AND deleted_at IS NULL`
      )
        .bind(barberId, salon.id)
        .first<{ id: string }>();
      if (!barber) {
        return c.json(
          { error: 'barber_not_found', message: 'ابتدا یک آرایشگر فعال برای این سالن اضافه و انتخاب کنید.' },
          404
        );
      }

      const mode = body?.mode === 'bulk' ? 'bulk' : 'single';
      const durationMins = Math.max(15, Math.min(240, Math.floor(Number(body?.durationMins ?? 45))));

      if (mode === 'bulk') {
        const daysAhead = Math.max(1, Math.min(14, Math.floor(Number(body?.daysAhead ?? 5))));
        const startHourRaw = String(body?.startTime ?? '10:00').trim();
        const endHourRaw = String(body?.endTime ?? '20:00').trim();
        const parseHM = (val: string, fallbackH: number) => {
          const m = /^(\d{1,2}):(\d{2})$/.exec(val);
          if (!m) return { h: fallbackH, min: 0 };
          return {
            h: Math.max(0, Math.min(23, Number(m[1]))),
            min: Math.max(0, Math.min(59, Number(m[2]))),
          };
        };
        const stHM = parseHM(startHourRaw, 10);
        const enHM = parseHM(endHourRaw, 20);
        const startTotalMins = stHM.h * 60 + stHM.min;
        const endTotalMins = enHM.h * 60 + enHM.min;
        if (endTotalMins <= startTotalMins) {
          return c.json({ error: 'invalid_range', message: 'ساعت پایان باید بعد از ساعت شروع باشد.' }, 400);
        }

        // Interpret schedule in Tehran local time (UTC+03:30)
        const TEHRAN_OFFSET_MS = 3.5 * 60 * 60_000;
        const nowMs = Date.now();
        const nowTehran = new Date(nowMs + TEHRAN_OFFSET_MS);
        const baseUtcMidnightMs =
          Date.UTC(nowTehran.getUTCFullYear(), nowTehran.getUTCMonth(), nowTehran.getUTCDate()) -
          TEHRAN_OFFSET_MS;

        let createdCount = 0;
        const stmts = [];
        for (let dayOffset = 0; dayOffset < daysAhead; dayOffset += 1) {
          const dayStartMs = baseUtcMidnightMs + dayOffset * 86_400_000;
          for (let cur = startTotalMins; cur + durationMins <= endTotalMins; cur += durationMins) {
            const slotStartMs = dayStartMs + cur * 60_000;
            if (slotStartMs <= nowMs + 15 * 60_000) continue; // skip past slots
            const slotEndMs = slotStartMs + durationMins * 60_000;
            stmts.push(
              c.env.DB.prepare(
                `INSERT OR IGNORE INTO time_slots (id, salon_id, barber_id, start_at, end_at, status)
                 VALUES (?, ?, ?, ?, ?, 'available')`
              ).bind(
                newUlid(),
                salon.id,
                barber.id,
                new Date(slotStartMs).toISOString(),
                new Date(slotEndMs).toISOString()
              )
            );
            if (stmts.length >= 120) break;
          }
          if (stmts.length >= 120) break;
        }

        if (stmts.length === 0) {
          return c.json({ error: 'no_slots_generated', message: 'بازه‌ای در محدوده آینده ایجاد نشد.' }, 400);
        }
        const results = await c.env.DB.batch(stmts);
        for (const r of results) {
          createdCount += Number(r?.meta?.changes ?? 0);
        }
        return c.json({ ok: true, createdCount }, 201);
      }

      const startAt = String(body?.startAt ?? '').trim();
      const startDate = new Date(startAt);
      if (Number.isNaN(startDate.getTime())) {
        return c.json({ error: 'invalid_datetime', message: 'فرمت تاریخ و ساعت نامعتبر است.' }, 400);
      }
      const endAt = new Date(startDate.getTime() + durationMins * 60_000).toISOString();
      const slotId = newUlid();
      try {
        await c.env.DB.prepare(
          `INSERT INTO time_slots (id, salon_id, barber_id, start_at, end_at, status)
           VALUES (?, ?, ?, ?, ?, 'available')`
        )
          .bind(slotId, salon.id, barber.id, startDate.toISOString(), endAt)
          .run();
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/UNIQUE|constraint/i.test(msg)) {
          return c.json({ error: 'slot_exists', message: 'این بازه زمانی قبلاً برای این آرایشگر ثبت شده است.' }, 409);
        }
        throw err;
      }

      return c.json({ id: slotId, startAt: startDate.toISOString(), endAt, status: 'available' }, 201);
    }
  );

  router.patch(
    '/salons/:id/slots/:slotId',
    requirePermission('salons.edit', 'salons.manage', 'appointments.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const slotId = c.req.param('slotId') ?? '';
      const body = await readJsonBody(c);
      const status = body?.status === 'blocked' ? 'blocked' : 'available';

      const salon = await c.env.DB.prepare(
        `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found' }, 404);

      const res = await c.env.DB.prepare(
        `UPDATE time_slots SET status = ?, updated_at = ?
         WHERE id = ? AND salon_id = ? AND status IN ('available', 'blocked') AND deleted_at IS NULL`
      )
        .bind(status, nowUtcIso(), slotId, salon.id)
        .run();

      if ((res.meta?.changes ?? 0) === 0) {
        return c.json({ error: 'slot_not_modifiable', message: 'فقط بازه‌های آزاد یا مسدودشده قابل تغییر هستند.' }, 400);
      }
      return c.json({ ok: true, status });
    }
  );

  router.delete(
    '/salons/:id/slots/:slotId',
    requirePermission('salons.edit', 'salons.manage', 'appointments.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const slotId = c.req.param('slotId') ?? '';
      const salon = await c.env.DB.prepare(
        `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found' }, 404);

      const res = await c.env.DB.prepare(
        `UPDATE time_slots SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND salon_id = ? AND status IN ('available', 'blocked') AND deleted_at IS NULL`
      )
        .bind(nowUtcIso(), nowUtcIso(), slotId, salon.id)
        .run();

      if ((res.meta?.changes ?? 0) === 0) {
        return c.json({ error: 'slot_not_deletable', message: 'بازه رزروشده قابل حذف نیست.' }, 400);
      }
      return c.json({ ok: true });
    }
  );
}
