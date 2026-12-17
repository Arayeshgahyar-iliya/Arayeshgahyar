import { Hono } from 'hono';
import { newUlid, nowUtcIso } from '../db/client';
import { readJsonBody, requireRole, writeAuditLog } from '../security';
import type { AppContext, AppVariables, Env } from '../types';

async function resolveBarberSalonId(c: AppContext): Promise<string | null> {
  const user = c.get('authUser')!;
  if (user.role === 'barber') {
    return user.salon_id;
  }
  const requested = c.req.query('salonId');
  if (requested) {
    const found = await c.env.DB.prepare(
      `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    )
      .bind(requested, requested)
      .first<{ id: string }>();
    if (found) return found.id;
  }
  if (user.salon_id) return user.salon_id;
  const first = await c.env.DB.prepare(
    `SELECT id FROM salons WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`
  ).first<{ id: string }>();
  return first?.id ?? null;
}

export function buildBarberRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  router.use('*', requireRole('barber', 'admin', 'owner'));

  router.get('/dashboard', async (c: AppContext) => {
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) {
      return c.json({ error: 'no_salon_assigned', message: 'هیچ سالنی به این حساب متصل نیست.' }, 404);
    }

    const [salon, services, barbers, workingHours, slots, appointments, products, orders, reviews, complaints] =
      await Promise.all([
        c.env.DB.prepare(
          `SELECT id, slug, name, short_label, neighborhood, address, phone, description,
                  instagram_handle, telegram_handle, rating, review_count, base_price,
                  is_open, hours_label, is_verified, status
           FROM salons WHERE id = ? AND deleted_at IS NULL`
        ).bind(salonId).first(),
        c.env.DB.prepare(
          `SELECT id, code, name, duration_mins, price
           FROM salon_services WHERE salon_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, initial, name, experience_years, specialty
           FROM salon_barbers WHERE salon_id = ? AND deleted_at IS NULL`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, weekday, open_time, close_time, is_closed
           FROM salon_working_hours WHERE salon_id = ? ORDER BY weekday ASC`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT ts.id, ts.barber_id, sb.name AS barber_name, ts.start_at, ts.end_at, ts.status
           FROM time_slots ts
           JOIN salon_barbers sb ON sb.id = ts.barber_id
           WHERE ts.salon_id = ? AND ts.deleted_at IS NULL ORDER BY ts.start_at ASC LIMIT 100`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, booking_code, salon_id, barber_id, slot_id, customer_name, customer_phone,
                  services_text, barber_name, start_at, duration_mins, price, status, reviewed, created_at
           FROM appointments WHERE salon_id = ? AND deleted_at IS NULL ORDER BY start_at DESC LIMIT 100`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, slug, name, category, price, supply_type, commission_rate, seller_name, stock_qty, is_active
           FROM products WHERE seller_salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, order_code, order_group_id, product_id, product_name, quantity,
                  unit_price, total_price, supply_type, commission_rate, commission_amount,
                  platform_net_share, seller_payout, seller_salon_id, seller_name,
                  customer_name, customer_phone, delivery_address, delivery_method,
                  channel, payment_status, status, tracking_note, created_at
           FROM store_orders WHERE seller_salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, author_name, rating, comment, salon_reply, moderation_status, created_at
           FROM reviews WHERE salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 50`
        ).bind(salonId).all(),
        c.env.DB.prepare(
          `SELECT id, tracking_code, topic, description, status, admin_reply, created_at
           FROM complaints WHERE salon_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 30`
        ).bind(salonId).all(),
      ]);

    return c.json({
      salon,
      services: services.results,
      barbers: barbers.results,
      workingHours: workingHours.results,
      slots: slots.results,
      appointments: appointments.results,
      products: products.results,
      orders: orders.results,
      reviews: reviews.results,
      complaints: complaints.results,
    });
  });

  router.patch('/appointments/:id/status', async (c: AppContext) => {
    const user = c.get('authUser')!;
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);

    const apptId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const nextStatus = String(body?.status ?? '');
    if (!['approved', 'upcoming', 'completed', 'canceled', 'rejected'].includes(nextStatus)) {
      return c.json({ error: 'invalid_status', message: 'وضعیت نوبت معتبر نیست.' }, 400);
    }

    const appt = await c.env.DB.prepare(
      `SELECT id, salon_id, slot_id, customer_user_id, booking_code, status, status_history_json
       FROM appointments WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(apptId, salonId)
      .first<{
        id: string;
        salon_id: string;
        slot_id: string | null;
        customer_user_id: string | null;
        booking_code: string;
        status: string;
        status_history_json: string;
      }>();

    if (!appt) return c.json({ error: 'not_found' }, 404);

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
        `UPDATE appointments SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ? AND salon_id = ?`
      ).bind(nextStatus, JSON.stringify(history), now, appt.id, salonId),
    ];

    if ((nextStatus === 'canceled' || nextStatus === 'rejected') && appt.slot_id) {
      stmts.push(
        c.env.DB.prepare(`UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ? AND salon_id = ?`)
          .bind(now, appt.slot_id, salonId)
      );
    }

    if (appt.customer_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status)
           VALUES (?, ?, 'in_app', 'booking_status', ?, ?, 'sent')`
        ).bind(
          newUlid(),
          appt.customer_user_id,
          'تغییر وضعیت نوبت',
          `وضعیت نوبت ${appt.booking_code} به «${nextStatus}» تغییر یافت.`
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
      metadata: { from: appt.status, to: nextStatus },
    });

    return c.json({ ok: true, status: nextStatus });
  });

  router.post('/slots', async (c: AppContext) => {
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);

    const body = await readJsonBody(c);
    const barberId = String(body?.barberId ?? '').trim();
    const startAt = String(body?.startAt ?? '').trim();
    const durationMins = Math.max(15, Math.min(240, Number(body?.durationMins ?? 45)));

    const startDate = new Date(startAt);
    if (Number.isNaN(startDate.getTime())) {
      return c.json({ error: 'invalid_datetime', message: 'فرمت تاریخ و ساعت نامعتبر است.' }, 400);
    }

    const barber = await c.env.DB.prepare(
      `SELECT id FROM salon_barbers WHERE id = ? AND salon_id = ? AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(barberId, salonId)
      .first<{ id: string }>();
    if (!barber) return c.json({ error: 'barber_not_found' }, 404);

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
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);
    const slotId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = body?.status === 'blocked' ? 'blocked' : 'available';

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

  router.put('/services/:id', async (c: AppContext) => {
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);
    const svcId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const durationMins = Math.max(5, Math.min(480, Math.floor(Number(body?.durationMins ?? 45))));
    const price = Math.max(0, Math.floor(Number(body?.price ?? 0)));

    const res = await c.env.DB.prepare(
      `UPDATE salon_services SET duration_mins = ?, price = ?, updated_at = ?
       WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(durationMins, price, nowUtcIso(), svcId, salonId)
      .run();

    if (res.meta.changes === 0) {
      return c.json({ error: 'service_not_found', message: 'خدمت موردنظر برای این سالن یافت نشد.' }, 404);
    }

    return c.json({ ok: true });
  });

  router.put('/profile', async (c: AppContext) => {
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);
    const body = await readJsonBody(c);

    const res = await c.env.DB.prepare(
      `UPDATE salons
       SET description = COALESCE(?, description),
           phone = COALESCE(?, phone),
           hours_label = COALESCE(?, hours_label),
           is_open = COALESCE(?, is_open),
           updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(
        body?.description !== undefined ? String(body.description).trim() : null,
        body?.phone !== undefined ? String(body.phone).trim() : null,
        body?.hoursLabel !== undefined ? String(body.hoursLabel).trim() : null,
        typeof body?.isOpen === 'boolean' ? (body.isOpen ? 1 : 0) : null,
        nowUtcIso(),
        salonId
      )
      .run();

    if (res.meta.changes === 0) {
      return c.json({ error: 'salon_not_found' }, 404);
    }

    return c.json({ ok: true });
  });

  router.post('/products', async (c: AppContext) => {
    const user = c.get('authUser')!;
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);

    const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE id = ? AND deleted_at IS NULL`)
      .bind(salonId)
      .first<{ id: string; name: string }>();
    if (!salon) return c.json({ error: 'salon_not_found' }, 404);

    const settings = await c.env.DB.prepare(
      `SELECT default_commission_rate FROM site_settings WHERE id = 'default'`
    ).first<{ default_commission_rate: number }>();

    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    const category = String(body?.category ?? 'مراقبت مو و ریش').trim();
    const price = Math.max(10_000, Math.floor(Number(body?.price ?? 0)));
    const stockQty = Math.max(0, Math.floor(Number(body?.stockQty ?? 10)));
    const description = String(body?.description ?? 'محصول عرضه‌شده توسط آرایشگاه همکار').trim();

    if (name.length < 2) {
      return c.json({ error: 'invalid_name', message: 'نام محصول معتبر نیست.' }, 400);
    }

    const id = newUlid();
    const slug = `partner-${id.toLowerCase().slice(-8)}`;
    const commRate = settings?.default_commission_rate ?? 12;

    await c.env.DB.prepare(
      `INSERT INTO products (
        id, slug, name, category, price, supply_type, commission_rate,
        seller_salon_id, seller_name, description, stock_qty, popularity, is_active
      ) VALUES (?, ?, ?, ?, ?, 'partner', ?, ?, ?, ?, ?, 10, 1)`
    )
      .bind(id, slug, name, category, price, commRate, salon.id, salon.name, description, stockQty)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BARBER_PRODUCT_ADDED',
      targetType: 'products',
      targetId: id,
      metadata: { salonId: salon.id, price },
    });

    return c.json({ id, slug, commissionRate: commRate }, 201);
  });

  router.patch('/orders/:id/status', async (c: AppContext) => {
    const user = c.get('authUser')!;
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);
    const orderId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = String(body?.status ?? '');
    if (!['pending', 'confirmed', 'shipped', 'delivered', 'canceled'].includes(status)) {
      return c.json({ error: 'invalid_status' }, 400);
    }

    const res = await c.env.DB.prepare(
      `UPDATE store_orders SET status = ?, tracking_note = COALESCE(?, tracking_note), updated_at = ?
       WHERE id = ? AND seller_salon_id = ? AND deleted_at IS NULL`
    )
      .bind(status, body?.trackingNote ? String(body.trackingNote).trim() : null, nowUtcIso(), orderId, salonId)
      .run();

    if (res.meta.changes === 0) return c.json({ error: 'not_found' }, 404);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BARBER_ORDER_STATUS',
      targetType: 'store_orders',
      targetId: orderId,
      metadata: { salonId, status },
    });

    return c.json({ ok: true });
  });

  router.post('/reviews/:id/reply', async (c: AppContext) => {
    const salonId = await resolveBarberSalonId(c);
    if (!salonId) return c.json({ error: 'no_salon_assigned' }, 403);
    const reviewId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const reply = String(body?.reply ?? '').trim();
    if (reply.length < 2 || reply.length > 600) {
      return c.json({ error: 'invalid_reply' }, 400);
    }

    const res = await c.env.DB.prepare(
      `UPDATE reviews SET salon_reply = ?, salon_replied_at = ?, updated_at = ?
       WHERE id = ? AND salon_id = ? AND deleted_at IS NULL`
    )
      .bind(reply, nowUtcIso(), nowUtcIso(), reviewId, salonId)
      .run();

    if (res.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
    return c.json({ ok: true });
  });

  return router;
}
