import { Hono } from 'hono';
import { newUlid, nowUtcIso } from '../db/client';
import { generateNextProductSku } from '../db/storeCatalog';
import {
  recordOrderStatusEvent,
  resolveAuthorizedSalonContext,
  type ResolvedSalonContext,
} from '../db/salonAccess';
import { readJsonBody, requireSalonPortalAccess, writeAuditLog } from '../security';
import { maybeReleaseDiscountForCanceledGroup } from '../discounts';
import type { AppContext, AppVariables, Env } from '../types';
import { normalizeProductName, productNameError } from '../../../shared/productName';

type OrderStage = 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'canceled';
const VALID_ORDER_STAGES: OrderStage[] = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'canceled'];
const ORDER_TRANSITIONS: Record<OrderStage, OrderStage[]> = {
  pending: ['pending', 'confirmed', 'canceled'],
  confirmed: ['confirmed', 'preparing', 'shipped', 'canceled'],
  preparing: ['preparing', 'shipped', 'canceled'],
  shipped: ['shipped', 'delivered'],
  delivered: ['delivered'],
  canceled: ['canceled'],
};

const ORDER_STAGE_LABELS_FA: Record<OrderStage, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
};

async function getAuthorizedCtx(c: AppContext): Promise<ResolvedSalonContext | null> {
  const user = c.get('authUser');
  if (!user) return null;
  const requested = c.req.query('salonId') || c.req.header('X-Salon-Id') || null;
  return resolveAuthorizedSalonContext(c.env.DB, user, requested);
}

function forbiddenManagerResponse(c: AppContext) {
  return c.json(
    {
      error: 'salon_manager_required',
      message: 'این عملیات فقط توسط مدیر یا مالک سالن قابل انجام است.',
    },
    403
  );
}

export function buildBarberRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  router.use('*', requireSalonPortalAccess());

  router.get('/dashboard', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) {
      return c.json(
        { error: 'no_salon_assigned', message: 'هیچ سالنی به این حساب متصل نیست یا دسترسی مجاز ندارید.' },
        403
      );
    }

    const salonId = ctx.salonId;
    const [salon, services, barbers, workingHours, slots, appointments, products, orders, reviews, complaints] =
      await Promise.all([
        c.env.DB.prepare(
          `SELECT id, slug, name, short_label, neighborhood, address, phone, description,
                  instagram_handle, telegram_handle, rating, review_count, base_price,
                  is_open, hours_label, is_verified, status,
                  COALESCE(is_archived, 0) AS is_archived,
                  logo_image_key, cover_image_key
           FROM salons WHERE id = ? AND deleted_at IS NULL`
        )
          .bind(salonId)
          .first(),
        c.env.DB.prepare(
          `SELECT id, code, name, duration_mins, price, image_key
           FROM salon_services WHERE salon_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC`
        )
          .bind(salonId)
          .all(),
        ctx.isSalonManager
          ? c.env.DB.prepare(
              `SELECT sb.id, sb.user_id, sb.initial, sb.name, sb.experience_years, sb.specialty,
                      sb.avatar_image_key, sb.is_active, sb.created_at,
                      u.full_name AS user_full_name, u.phone AS user_phone, u.email AS user_email,
                      (
                        SELECT sm.role FROM salon_memberships sm
                        WHERE sm.salon_id = sb.salon_id AND sm.user_id = sb.user_id AND sm.is_active = 1
                        ORDER BY CASE sm.role WHEN 'salon_owner' THEN 1 WHEN 'salon_manager' THEN 2 ELSE 3 END
                        LIMIT 1
                      ) AS membership_role,
                      (
                        SELECT COUNT(*) FROM appointments a
                        WHERE a.salon_id = sb.salon_id AND a.barber_id = sb.id AND a.deleted_at IS NULL
                      ) AS total_appointments,
                      (
                        SELECT COUNT(*) FROM appointments a
                        WHERE a.salon_id = sb.salon_id AND a.barber_id = sb.id AND a.status = 'completed' AND a.deleted_at IS NULL
                      ) AS completed_appointments,
                      (
                        SELECT COUNT(*) FROM appointments a
                        WHERE a.salon_id = sb.salon_id AND a.barber_id = sb.id AND a.status IN ('pending', 'approved', 'upcoming') AND a.deleted_at IS NULL
                      ) AS active_appointments,
                      (
                        SELECT COUNT(*) FROM appointments a
                        WHERE a.salon_id = sb.salon_id AND a.barber_id = sb.id AND a.status = 'canceled' AND a.deleted_at IS NULL
                      ) AS cancelled_appointments,
                      (
                        SELECT COALESCE(SUM(a.price), 0) FROM appointments a
                        WHERE a.salon_id = sb.salon_id AND a.barber_id = sb.id AND a.status = 'completed' AND a.deleted_at IS NULL
                      ) AS revenue_total,
                      (
                        SELECT COUNT(*) FROM time_slots ts
                        WHERE ts.salon_id = sb.salon_id AND ts.barber_id = sb.id AND ts.status = 'available' AND ts.deleted_at IS NULL
                      ) AS available_slots
               FROM salon_barbers sb
               LEFT JOIN users u ON u.id = sb.user_id AND u.deleted_at IS NULL
               WHERE sb.salon_id = ? AND sb.is_active = 1 AND sb.deleted_at IS NULL
               ORDER BY sb.created_at ASC`
            )
              .bind(salonId)
              .all()
          : c.env.DB.prepare(
              `SELECT id, user_id, initial, name, experience_years, specialty, avatar_image_key
               FROM salon_barbers WHERE salon_id = ? AND is_active = 1 AND deleted_at IS NULL ORDER BY created_at ASC`
            )
              .bind(salonId)
              .all(),
        c.env.DB.prepare(
          `SELECT id, weekday, open_time, close_time, is_closed
           FROM salon_working_hours WHERE salon_id = ? ORDER BY weekday ASC`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT ts.id, ts.barber_id, sb.name AS barber_name, ts.start_at, ts.end_at, ts.status
           FROM time_slots ts
           JOIN salon_barbers sb ON sb.id = ts.barber_id
           WHERE ts.salon_id = ? AND ts.deleted_at IS NULL
           ORDER BY ts.start_at ASC LIMIT 120`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT id, booking_code, salon_id, barber_id, slot_id, customer_name, customer_phone,
                  services_text, barber_name, start_at, duration_mins, price, status, reviewed, created_at
           FROM appointments WHERE salon_id = ? AND deleted_at IS NULL
           ORDER BY start_at DESC LIMIT 120`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT id, slug, sku, name, category, price, discount_price, discount_percent,
                  supply_type, commission_rate, seller_name, stock_qty, is_active, description, cover_image_key
           FROM products WHERE seller_salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT id, order_code, order_group_id, product_id, product_name, quantity,
                  unit_price, total_price, supply_type, commission_rate, commission_amount,
                  platform_net_share, seller_payout, seller_salon_id, seller_name,
                  customer_name, customer_phone, delivery_address, delivery_method,
                  channel, payment_status,
                  COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
                  tracking_note, tracking_code_post, rejection_reason, created_at
           FROM store_orders WHERE seller_salon_id = ? AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT 120`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT id, author_name, rating, comment, salon_reply, moderation_status, created_at
           FROM reviews WHERE salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT id, tracking_code, topic, description, status, admin_reply, created_at
           FROM complaints WHERE salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 30`
        )
          .bind(salonId)
          .all(),
      ]);

    return c.json({
      accessibleSalons: ctx.accessibleSalons,
      membershipRole: {
        roles: ctx.roles,
        isManager: ctx.isSalonManager,
        barberProfileId: ctx.barberProfileId,
      },
      salon,
      services: services.results,
      barbers: barbers.results,
      workingHours: workingHours.results,
      slots: slots.results,
      appointments: ctx.isSalonManager
        ? appointments.results
        : appointments.results.filter((a: Record<string, unknown>) => a.barber_id === ctx.barberProfileId),
      products: products.results,
      orders: ctx.isSalonManager ? orders.results : [],
      reviews: reviews.results,
      complaints: ctx.isSalonManager ? complaints.results : [],
    });
  });

  router.patch('/appointments/:id/status', async (c: AppContext) => {
    const user = c.get('authUser')!;
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    const salonId = ctx.salonId;

    const apptId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const nextStatus = String(body?.status ?? '');
    if (!['approved', 'upcoming', 'completed', 'canceled', 'rejected'].includes(nextStatus)) {
      return c.json({ error: 'invalid_status', message: 'وضعیت نوبت معتبر نیست.' }, 400);
    }

    const appt = await c.env.DB.prepare(
      `SELECT id, salon_id, barber_id, slot_id, customer_user_id, booking_code, status, status_history_json
       FROM appointments WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(apptId, salonId)
      .first<{
        id: string;
        salon_id: string;
        barber_id: string;
        slot_id: string | null;
        customer_user_id: string | null;
        booking_code: string;
        status: string;
        status_history_json: string;
      }>();

    if (!appt) return c.json({ error: 'not_found', message: 'نوبت یافت نشد.' }, 404);

    if (!ctx.isSalonManager && (!ctx.barberProfileId || appt.barber_id !== ctx.barberProfileId)) {
      return c.json({ error: 'forbidden', message: 'شما فقط مجاز به مدیریت نوبت‌های خود هستید.' }, 403);
    }
    const transitions: Record<string, string[]> = {
      pending: ['approved', 'upcoming', 'canceled', 'rejected'],
      approved: ['upcoming', 'completed', 'canceled'],
      upcoming: ['completed', 'canceled'],
      completed: [], canceled: [], rejected: [],
    };
    if (!(transitions[appt.status] ?? []).includes(nextStatus)) {
      return c.json({ error: 'invalid_transition', message: 'این تغییر وضعیت نوبت مجاز نیست.' }, 409);
    }

    const now = nowUtcIso();
    let history: { status: string; at: string; by?: string }[] = [];
    try {
      history = JSON.parse(appt.status_history_json || '[]');
    } catch {
      history = [];
    }
    history.push({ status: nextStatus, at: now, by: user.id });

    const stmts = [
      c.env.DB.prepare(
        `UPDATE appointments SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ? AND salon_id = ? AND status = ?`
      ).bind(nextStatus, JSON.stringify(history), now, appt.id, salonId, appt.status),
    ];

    if ((nextStatus === 'canceled' || nextStatus === 'rejected') && appt.slot_id) {
      stmts.push(
        c.env.DB.prepare(`UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ? AND salon_id = ? AND status = 'booked' AND EXISTS (SELECT 1 FROM appointments a WHERE a.id = ? AND a.slot_id = time_slots.id AND a.status IN ('canceled','rejected'))`)
          .bind(now, appt.slot_id, salonId, appt.id)
      );
    }

    if (appt.customer_user_id) {
      const statusFa: Record<string, string> = {
        approved: 'تأییدشده',
        upcoming: 'پیش‌رو',
        completed: 'انجام‌شده',
        canceled: 'لغوشده',
        rejected: 'ردشده',
      };
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status)
           VALUES (?, ?, 'in_app', 'booking_status', ?, ?, 'sent')`
        ).bind(
          newUlid(),
          appt.customer_user_id,
          'تغییر وضعیت نوبت',
          `وضعیت نوبت ${appt.booking_code} به «${statusFa[nextStatus] ?? nextStatus}» تغییر یافت.`
        )
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BARBER_APPOINTMENT_STATUS',
      targetType: 'appointments',
      targetId: appt.id,
      metadata: { salonId, from: appt.status, to: nextStatus },
    });

    return c.json({ ok: true, status: nextStatus });
  });

  router.post('/slots', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    const salonId = ctx.salonId;

    const body = await readJsonBody(c);
    const barberId = String(body?.barberId ?? ctx.barberProfileId ?? '').trim();
    const startAt = String(body?.startAt ?? '').trim();
    const durationMins = Math.max(15, Math.min(240, Number(body?.durationMins ?? 45)));

    if (!ctx.isSalonManager && (!ctx.barberProfileId || barberId !== ctx.barberProfileId)) {
      return c.json({ error: 'forbidden', message: 'فقط مجاز به ثبت بازه زمانی برای خودتان هستید.' }, 403);
    }

    const startDate = new Date(startAt);
    if (Number.isNaN(startDate.getTime())) {
      return c.json({ error: 'invalid_datetime', message: 'فرمت تاریخ و ساعت نامعتبر است.' }, 400);
    }

    const barber = await c.env.DB.prepare(
      `SELECT id FROM salon_barbers WHERE id = ? AND salon_id = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(barberId, salonId)
      .first<{ id: string }>();
    if (!barber) return c.json({ error: 'barber_not_found', message: 'آرایشگر انتخاب‌شده یافت نشد.' }, 404);

    const endAt = new Date(startDate.getTime() + durationMins * 60_000).toISOString();
    const slotId = newUlid();

    try {
      await c.env.DB.prepare(
        `INSERT INTO time_slots (id, salon_id, barber_id, start_at, end_at, status)
         VALUES (?, ?, ?, ?, ?, 'available')`
      )
        .bind(slotId, salonId, barberId, startDate.toISOString(), endAt)
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/UNIQUE|constraint/i.test(msg)) {
        return c.json({ error: 'slot_exists', message: 'این بازه زمانی قبلاً تعریف شده است.' }, 409);
      }
      throw err;
    }

    return c.json({ id: slotId, startAt: startDate.toISOString(), endAt, status: 'available' }, 201);
  });

  router.patch('/slots/:id', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    const salonId = ctx.salonId;
    const slotId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = body?.status === 'blocked' ? 'blocked' : 'available';

    const existing = await c.env.DB.prepare(
      `SELECT id, barber_id FROM time_slots WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(slotId, salonId)
      .first<{ id: string; barber_id: string }>();

    if (!existing) return c.json({ error: 'not_found', message: 'بازه زمانی یافت نشد.' }, 404);

    if (!ctx.isSalonManager && (!ctx.barberProfileId || existing.barber_id !== ctx.barberProfileId)) {
      return c.json({ error: 'forbidden', message: 'فقط مجاز به مدیریت بازه‌های زمانی خود هستید.' }, 403);
    }

    const res = await c.env.DB.prepare(
      `UPDATE time_slots SET status = ?, updated_at = ?
       WHERE id = ? AND salon_id = ? AND status IN ('available', 'blocked') AND deleted_at IS NULL`
    )
      .bind(status, nowUtcIso(), slotId, salonId)
      .run();

    if (res.meta.changes === 0) {
      return c.json({ error: 'slot_not_modifiable', message: 'فقط بازه‌های آزاد یا مسدودشده قابل تغییر هستند.' }, 400);
    }
    return c.json({ ok: true, status });
  });

  // Services CRUD (Salon Manager Only)
  router.post('/services', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const body = await readJsonBody(c);
    const name = normalizeProductName(body?.name);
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
      .bind(svcId, ctx.salonId, code, name, durationMins, price, now, now)
      .run();

    return c.json({ id: svcId, code, name, duration_mins: durationMins, price }, 201);
  });

  router.put('/services/:id', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const svcId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const nextName =
      typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim().slice(0, 120) : null;
    const durationMins = Math.max(5, Math.min(480, Math.floor(Number(body?.durationMins ?? 45))));
    const price = Math.max(0, Math.floor(Number(body?.price ?? 0)));

    const res = await c.env.DB.prepare(
      `UPDATE salon_services
       SET name = COALESCE(?, name), duration_mins = ?, price = ?, updated_at = ?
       WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(nextName, durationMins, price, nowUtcIso(), svcId, ctx.salonId)
      .run();

    if (res.meta.changes === 0) {
      return c.json({ error: 'service_not_found', message: 'خدمت موردنظر برای این سالن یافت نشد.' }, 404);
    }

    return c.json({ ok: true });
  });

  router.delete('/services/:id', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const svcId = c.req.param('id') ?? '';
    const now = nowUtcIso();
    const res = await c.env.DB.prepare(
      `UPDATE salon_services SET deleted_at = ?, updated_at = ? WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(now, now, svcId, ctx.salonId)
      .run();

    if (res.meta.changes === 0) {
      return c.json({ error: 'service_not_found', message: 'خدمت یافت نشد.' }, 404);
    }
    return c.json({ ok: true });
  });

  // Working hours 7-day editor (Salon Manager Only)
  router.put('/working-hours', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const body = await readJsonBody(c);
    const days = Array.isArray(body?.days) ? body.days : [];
    if (days.length === 0) {
      return c.json({ error: 'days_required', message: 'لیست ساعات کاری الزامی است.' }, 400);
    }

    const now = nowUtcIso();
    const stmts = [];
    for (const item of days) {
      const weekday = Number(item?.weekday);
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) continue;
      const openTime = String(item?.openTime ?? '09:00').trim().slice(0, 5);
      const closeTime = String(item?.closeTime ?? '21:00').trim().slice(0, 5);
      const isClosed = item?.isClosed ? 1 : 0;
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO salon_working_hours (id, salon_id, weekday, open_time, close_time, is_closed, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (salon_id, weekday) DO UPDATE
           SET open_time = excluded.open_time, close_time = excluded.close_time, is_closed = excluded.is_closed, updated_at = excluded.updated_at`
        ).bind(newUlid(), ctx.salonId, weekday, openTime, closeTime, isClosed, now)
      );
    }

    if (stmts.length > 0) {
      await c.env.DB.batch(stmts);
    }
    return c.json({ ok: true });
  });

  // Search registered users to assign as salon barbers (Salon Manager Only)
  router.get('/team/users-search', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const q = (c.req.query('q') ?? '').trim();
    if (q.length < 2) {
      return c.json({ users: [] });
    }
    const like = `%${q}%`;
    const res = await c.env.DB.prepare(
      `SELECT id, full_name, phone, email, role
       FROM users
       WHERE deleted_at IS NULL AND is_active = 1
         AND (full_name LIKE ? OR phone LIKE ? OR email LIKE ?)
       ORDER BY created_at DESC LIMIT 15`
    )
      .bind(like, like, like)
      .all();

    return c.json({ users: res.results });
  });

  // Team management: add/assign barber (Salon Manager Only)
  router.post('/team/barbers', async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const body = await readJsonBody(c);
    const userId = typeof body?.userId === 'string' && body.userId.trim() ? body.userId.trim() : null;
    const memberRole = body?.role === 'salon_manager' ? 'salon_manager' : 'barber';
    const specialty = String(body?.specialty ?? 'اصلاح و استایل تخصصی').trim().slice(0, 120);
    const experienceYears = Math.max(0, Math.min(60, Math.floor(Number(body?.experienceYears ?? 3))));

    let displayName = String(body?.name ?? body?.displayName ?? '').trim().slice(0, 80);
    const now = nowUtcIso();

    if (userId) {
      const targetUser = await c.env.DB.prepare(
        `SELECT id, full_name, is_active FROM users WHERE id = ? AND deleted_at IS NULL`
      )
        .bind(userId)
        .first<{ id: string; full_name: string; is_active: number }>();

      if (!targetUser || targetUser.is_active !== 1) {
        return c.json({ error: 'user_not_found', message: 'کاربر انتخاب‌شده یافت نشد یا غیرفعال است.' }, 404);
      }

      if (displayName.length < 2) displayName = targetUser.full_name;
      const initial = displayName.charAt(0) || 'آ';

      const existingBarber = await c.env.DB.prepare(
        `SELECT id FROM salon_barbers WHERE salon_id = ? AND user_id = ?`
      )
        .bind(ctx.salonId, targetUser.id)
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
          ).bind(barberProfileId, ctx.salonId, targetUser.id, initial, displayName, experienceYears, specialty, now, now)
        );
      }

      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO salon_memberships (id, salon_id, user_id, role, barber_profile_id, is_active, granted_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
           ON CONFLICT (salon_id, user_id, role) DO UPDATE
           SET is_active = 1, barber_profile_id = excluded.barber_profile_id, granted_by = excluded.granted_by, updated_at = excluded.updated_at`
        ).bind(newUlid(), ctx.salonId, targetUser.id, memberRole, barberProfileId, actor.id, now, now),
        c.env.DB.prepare(
          `UPDATE users
           SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END,
               salon_id = COALESCE(salon_id, ?),
               updated_at = ?
           WHERE id = ?`
        ).bind(ctx.salonId, now, targetUser.id),
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'barber_assigned', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          targetUser.id,
          'انتصاب در آرایشگاه',
          `شما به عنوان ${memberRole === 'salon_manager' ? 'مدیر سالن' : 'آرایشگر'} به سالن «${ctx.salonName}» اضافه شدید.`,
          actor.id
        )
      );

      await c.env.DB.batch(stmts);
      await writeAuditLog(c, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'SALON_MANAGER_ADDED_BARBER',
        targetType: 'salons',
        targetId: ctx.salonId,
        metadata: { userId: targetUser.id, barberProfileId, memberRole },
      });

      return c.json({ ok: true, barberId: barberProfileId }, 201);
    }

    if (displayName.length < 2) {
      return c.json({ error: 'invalid_name', message: 'نام آرایشگر یا انتخاب کاربر الزامی است.' }, 400);
    }

    const barberProfileId = newUlid();
    const initial = displayName.charAt(0) || 'آ';
    await c.env.DB.prepare(
      `INSERT INTO salon_barbers (id, salon_id, user_id, initial, name, experience_years, specialty, is_active, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(barberProfileId, ctx.salonId, initial, displayName, experienceYears, specialty, now, now)
      .run();

    return c.json({ ok: true, barberId: barberProfileId }, 201);
  });

  router.delete('/team/barbers/:memberId', async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const memberId = c.req.param('memberId') ?? '';
    const barberRow = await c.env.DB.prepare(
      `SELECT id, user_id FROM salon_barbers WHERE salon_id = ? AND (id = ? OR user_id = ?) AND deleted_at IS NULL`
    )
      .bind(ctx.salonId, memberId, memberId)
      .first<{ id: string; user_id: string | null }>();

    if (!barberRow) {
      return c.json({ error: 'not_found', message: 'آرایشگر یافت نشد.' }, 404);
    }
    if (barberRow.user_id) {
      const salonRow = await c.env.DB.prepare(
        `SELECT owner_user_id FROM salons WHERE id = ?`
      )
        .bind(ctx.salonId)
        .first<{ owner_user_id: string | null }>();
      if (salonRow?.owner_user_id === barberRow.user_id && actor.id !== barberRow.user_id) {
        return c.json(
          { error: 'cannot_remove_owner', message: 'مالک سالن قابل حذف توسط مدیر سالن نیست.' },
          403
        );
      }
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE salon_barbers SET is_active = 0, deleted_at = ?, updated_at = ? WHERE id = ?`
      ).bind(now, now, barberRow.id),
    ];
    if (barberRow.user_id) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE users SET salon_id = NULL, updated_at = ? WHERE id = ? AND salon_id = ?`
        ).bind(now, barberRow.user_id, ctx.salonId)
      );
    }

    if (barberRow.user_id) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE salon_memberships SET is_active = 0, updated_at = ? WHERE salon_id = ? AND user_id = ?`
        ).bind(now, ctx.salonId, barberRow.user_id)
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'SALON_MANAGER_REMOVED_BARBER',
      targetType: 'salons',
      targetId: ctx.salonId,
      metadata: { barberId: barberRow.id },
    });

    return c.json({ ok: true });
  });

  // Profile update (Salon Manager Only)
  router.put('/profile', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const body = await readJsonBody(c);
    const res = await c.env.DB.prepare(
      `UPDATE salons
       SET name = COALESCE(?, name),
           short_label = COALESCE(?, short_label),
           address = COALESCE(?, address),
           description = COALESCE(?, description),
           phone = COALESCE(?, phone),
           hours_label = COALESCE(?, hours_label),
           is_open = COALESCE(?, is_open),
           instagram_handle = COALESCE(?, instagram_handle),
           telegram_handle = COALESCE(?, telegram_handle),
           updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(
        typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim().slice(0, 120) : null,
        typeof body?.shortLabel === 'string' && body.shortLabel.trim().length >= 2
          ? body.shortLabel.trim().slice(0, 60)
          : null,
        typeof body?.address === 'string' && body.address.trim() ? body.address.trim().slice(0, 240) : null,
        body?.description !== undefined ? String(body.description).trim() : null,
        body?.phone !== undefined ? String(body.phone).trim() : null,
        body?.hoursLabel !== undefined ? String(body.hoursLabel).trim() : null,
        typeof body?.isOpen === 'boolean' ? (body.isOpen ? 1 : 0) : null,
        typeof body?.instagramHandle === 'string' ? body.instagramHandle.replace(/^@/, '').trim().slice(0, 60) : null,
        typeof body?.telegramHandle === 'string' ? body.telegramHandle.replace(/^@/, '').trim().slice(0, 60) : null,
        nowUtcIso(),
        ctx.salonId
      )
      .run();

    if (res.meta.changes === 0) {
      return c.json({ error: 'salon_not_found' }, 404);
    }

    return c.json({ ok: true });
  });

  // Partner Products CRUD (Salon Manager Only)
  router.post('/products', async (c: AppContext) => {
    const user = c.get('authUser')!;
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE id = ? AND deleted_at IS NULL`)
      .bind(ctx.salonId)
      .first<{ id: string; name: string }>();
    if (!salon) return c.json({ error: 'salon_not_found' }, 404);

    const settings = await c.env.DB.prepare(
      `SELECT default_commission_rate FROM site_settings WHERE id = 'default'`
    ).first<{ default_commission_rate: number }>();

    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    const category = String(body?.category ?? 'مراقبت مو و ریش').trim();
    const price = Math.max(10_000, Math.floor(Number(body?.price ?? 0)));
    const rawDiscount = body?.discountPrice !== undefined && body?.discountPrice !== null ? Number(body.discountPrice) : null;
    const discountPrice = rawDiscount && rawDiscount > 0 && rawDiscount < price ? Math.floor(rawDiscount) : null;
    const discountPercent = discountPrice ? Math.max(1, Math.min(95, Math.round(((price - discountPrice) / price) * 100))) : 0;
    const stockQty = Math.max(0, Math.floor(Number(body?.stockQty ?? 10)));
    const description = String(body?.description ?? 'محصول عرضه‌شده توسط آرایشگاه همکار').trim();

    const nameError = productNameError(name);
    if (nameError) return c.json({ error: 'invalid_name', message: nameError }, 400);

    const id = newUlid();
    const slug = `partner-${id.toLowerCase().slice(-8)}`;
    const sku = await generateNextProductSku(c.env.DB);
    const commRate = settings?.default_commission_rate ?? 12;

    await c.env.DB.prepare(
      `INSERT INTO products (
        id, slug, sku, name, category, price, discount_price, discount_percent,
        supply_type, commission_rate, seller_salon_id, seller_name, description,
        stock_qty, popularity, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'partner', ?, ?, ?, ?, ?, 10, 1)`
    )
      .bind(
        id,
        slug,
        sku,
        name,
        category,
        price,
        discountPrice,
        discountPercent,
        commRate,
        salon.id,
        salon.name,
        description,
        stockQty
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BARBER_PRODUCT_ADDED',
      targetType: 'products',
      targetId: id,
      metadata: { salonId: salon.id, price, sku },
    });

    return c.json({ id, slug, sku, commissionRate: commRate }, 201);
  });

  router.patch('/products/:id', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const prodId = c.req.param('id') ?? '';
    const existing = await c.env.DB.prepare(
      `SELECT id, name, price FROM products WHERE id = ? AND seller_salon_id = ? AND deleted_at IS NULL`
    )
      .bind(prodId, ctx.salonId)
      .first<{ id: string; name: string; price: number }>();

    if (!existing) return c.json({ error: 'not_found', message: 'محصول یافت نشد.' }, 404);

    const body = await readJsonBody(c);
    const requestedName = typeof body?.name === 'string' ? normalizeProductName(body.name) : null;
    if (requestedName !== null && requestedName !== normalizeProductName(existing.name)) {
      const nameError = productNameError(requestedName);
      if (nameError) return c.json({ error: 'invalid_name', message: nameError }, 400);
    }
    const nextPrice =
      typeof body?.price === 'number' && Number.isFinite(body.price) ? Math.max(10_000, Math.floor(body.price)) : existing.price;

    let discountPrice: number | null | undefined = undefined;
    let discountPercent: number | undefined = undefined;
    if (body?.discountPrice !== undefined) {
      if (body.discountPrice === null || body.discountPrice === '' || Number(body.discountPrice) <= 0) {
        discountPrice = null;
        discountPercent = 0;
      } else {
        const dp = Math.floor(Number(body.discountPrice));
        if (dp < nextPrice) {
          discountPrice = dp;
          discountPercent = Math.max(1, Math.min(95, Math.round(((nextPrice - dp) / nextPrice) * 100)));
        } else {
          discountPrice = null;
          discountPercent = 0;
        }
      }
    }

    await c.env.DB.prepare(
      `UPDATE products
       SET name = COALESCE(?, name),
           category = COALESCE(?, category),
           sku = COALESCE(?, sku),
           price = ?,
           discount_price = CASE WHEN ? = 1 THEN ? ELSE discount_price END,
           discount_percent = COALESCE(?, discount_percent),
           stock_qty = COALESCE(?, stock_qty),
           description = COALESCE(?, description),
           is_active = COALESCE(?, is_active),
           updated_at = ?
       WHERE id = ? AND seller_salon_id = ?`
    )
      .bind(
        requestedName || null,
        typeof body?.category === 'string' && body.category.trim() ? body.category.trim() : null,
        null, // SKU immutable after creation
        nextPrice,
        discountPrice !== undefined ? 1 : 0,
        discountPrice ?? null,
        discountPercent ?? null,
        typeof body?.stockQty === 'number' && Number.isFinite(body.stockQty) ? Math.max(0, Math.floor(body.stockQty)) : null,
        typeof body?.description === 'string' ? body.description.trim() : null,
        typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
        nowUtcIso(),
        existing.id,
        ctx.salonId
      )
      .run();

    return c.json({ ok: true });
  });

  router.delete('/products/:id', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const prodId = c.req.param('id') ?? '';
    const now = nowUtcIso();
    const res = await c.env.DB.prepare(
      `UPDATE products SET is_active = 0, deleted_at = ?, updated_at = ?
       WHERE id = ? AND seller_salon_id = ? AND deleted_at IS NULL`
    )
      .bind(now, now, prodId, ctx.salonId)
      .run();

    if (res.meta.changes === 0) return c.json({ error: 'not_found', message: 'محصول یافت نشد.' }, 404);
    return c.json({ ok: true });
  });

  // Orders Lifecycle Management (Salon Manager Only)
  router.patch('/orders/:id/status', async (c: AppContext) => {
    const user = c.get('authUser')!;
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);
    if (!ctx.isSalonManager) return forbiddenManagerResponse(c);

    const orderId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const nextStage = String(body?.status ?? '') as OrderStage;
    if (!VALID_ORDER_STAGES.includes(nextStage)) {
      return c.json({ error: 'invalid_status', message: 'وضعیت سفارش معتبر نیست.' }, 400);
    }

    const order = await c.env.DB.prepare(
      `SELECT id, order_code, order_group_id, product_id, quantity, customer_user_id,
              COALESCE(NULLIF(fulfillment_stage, ''), status) AS current_stage,
              status_history_json
       FROM store_orders
       WHERE id = ? AND seller_salon_id = ? AND deleted_at IS NULL`
    )
      .bind(orderId, ctx.salonId)
      .first<{
        id: string;
        order_code: string;
        order_group_id: string | null;
        product_id: string;
        quantity: number;
        customer_user_id: string | null;
        current_stage: OrderStage;
        status_history_json: string;
      }>();

    if (!order) return c.json({ error: 'not_found', message: 'سفارش برای این سالن یافت نشد.' }, 404);

    if (!ORDER_TRANSITIONS[order.current_stage]?.includes(nextStage)) {
      return c.json(
        { error: 'invalid_transition', message: 'این تغییر وضعیت برای سفارش مجاز نیست.' },
        400
      );
    }

    const trackingNote = body?.trackingNote !== undefined ? String(body.trackingNote).trim() : null;
    const trackingCodePost =
      body?.trackingCodePost !== undefined ? String(body.trackingCodePost).trim().slice(0, 64) : null;
    const rejectionReason =
      body?.rejectionReason !== undefined ? String(body.rejectionReason).trim().slice(0, 240) : null;

    if (nextStage === 'canceled' && (!rejectionReason || rejectionReason.length < 3)) {
      return c.json(
        { error: 'rejection_reason_required', message: 'در صورت رد یا لغو سفارش، ثبت دلیل برای مشتری الزامی است.' },
        400
      );
    }

    const dbStatus = nextStage === 'preparing' ? 'confirmed' : nextStage;
    const now = nowUtcIso();
    let history: unknown[] = [];
    try {
      history = JSON.parse(order.status_history_json || '[]');
    } catch {
      history = [];
    }
    history.push({
      from: order.current_stage,
      to: nextStage,
      at: now,
      by: user.id,
      note: rejectionReason || trackingNote || trackingCodePost || '',
    });

    const stmts = [
      c.env.DB.prepare(
        `UPDATE store_orders
         SET status = ?,
             fulfillment_stage = ?,
             tracking_note = COALESCE(?, tracking_note),
             tracking_code_post = COALESCE(?, tracking_code_post),
             rejection_reason = COALESCE(?, rejection_reason),
             status_history_json = ?,
             updated_at = ?
         WHERE id = ? AND seller_salon_id = ? AND COALESCE(NULLIF(fulfillment_stage, ''), status) = ?`
      ).bind(
        dbStatus,
        nextStage,
        trackingNote,
        trackingCodePost,
        rejectionReason,
        JSON.stringify(history),
        now,
        order.id,
        ctx.salonId,
        order.current_stage
      ),
    ];

    if (nextStage === 'canceled' && order.current_stage !== 'canceled') {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ? AND delivery_type = 'physical'`
        ).bind(order.quantity, now, order.product_id),
        c.env.DB.prepare(
          `UPDATE financial_ledger SET status = 'reversed' WHERE order_id = ?`
        ).bind(order.id)
      );
    }

    if (order.customer_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'order_status', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          order.customer_user_id,
          'به‌روزرسانی وضعیت سفارش',
          `وضعیت سفارش ${order.order_code} به «${ORDER_STAGE_LABELS_FA[nextStage]}» تغییر یافت.${
            rejectionReason ? ` دلیل: ${rejectionReason}` : ''
          }${trackingCodePost ? ` کد رهگیری: ${trackingCodePost}` : ''}`,
          user.id
        )
      );
    }

    const [gateStmt, ...restStmts] = stmts;
    const gate = await gateStmt.run();
    if (gate.meta.changes !== 1) {
      return c.json(
        { error: 'invalid_transition', message: 'وضعیت سفارش هم‌زمان تغییر کرده است؛ صفحه را تازه‌سازی کنید.' },
        409
      );
    }
    if (restStmts.length) await c.env.DB.batch(restStmts);
    if (nextStage === 'canceled' && order.current_stage !== 'canceled') {
      await maybeReleaseDiscountForCanceledGroup(c.env.DB, order.order_group_id, {
        actorUserId: user.id,
        actorRole: user.role,
      });
    }
    await recordOrderStatusEvent(c.env.DB, {
      orderId: order.id,
      fromStatus: order.current_stage,
      toStatus: nextStage,
      actorUserId: user.id,
      actorRole: user.role,
      note: rejectionReason || trackingNote || trackingCodePost || ORDER_STAGE_LABELS_FA[nextStage],
    });

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BARBER_ORDER_STATUS',
      targetType: 'store_orders',
      targetId: order.id,
      metadata: { salonId: ctx.salonId, from: order.current_stage, to: nextStage, trackingCodePost },
    });

    return c.json({ ok: true, status: nextStage });
  });

  router.post('/reviews/:id/reply', async (c: AppContext) => {
    const ctx = await getAuthorizedCtx(c);
    if (!ctx) return c.json({ error: 'no_salon_assigned', message: 'دسترسی سالن مجاز نیست.' }, 403);

    const reviewId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const reply = String(body?.reply ?? '').trim();
    if (reply.length < 2 || reply.length > 600) {
      return c.json({ error: 'invalid_reply', message: 'متن پاسخ باید بین ۲ تا ۶۰۰ کاراکتر باشد.' }, 400);
    }

    const res = await c.env.DB.prepare(
      `UPDATE reviews SET salon_reply = ?, salon_replied_at = ?, updated_at = ?
       WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(reply, nowUtcIso(), nowUtcIso(), reviewId, ctx.salonId)
      .run();

    if (res.meta.changes === 0) return c.json({ error: 'not_found', message: 'نظر یافت نشد.' }, 404);
    return c.json({ ok: true });
  });

  return router;
}
