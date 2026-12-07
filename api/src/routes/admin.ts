import { Hono } from 'hono';
import { signDocumentToken, timingSafeEqualStr } from '../auth';
import { newUlid, nowUtcIso } from '../db/client';
import { readJsonBody, requirePermission, writeAuditLog } from '../security';
import type { AppContext, AppVariables, Env } from '../types';

export function buildAdminRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Main admin dashboard overview (any admin or owner)
  router.get('/dashboard', requirePermission('reports.view'), async (c: AppContext) => {
    const [salons, partners, partnerDocs, appointments, orders, products, reviews, complaints, messages, users, ledger] =
      await Promise.all([
        c.env.DB.prepare(`SELECT * FROM salons WHERE deleted_at IS NULL ORDER BY created_at DESC`).all(),
        c.env.DB.prepare(`SELECT * FROM partner_applications WHERE deleted_at IS NULL ORDER BY created_at DESC`).all(),
        c.env.DB.prepare(`SELECT id, application_id, doc_type, original_filename, mime_type, size_bytes, created_at FROM partner_documents WHERE deleted_at IS NULL`).all(),
        c.env.DB.prepare(`SELECT a.*, s.name AS salon_name, s.neighborhood FROM appointments a JOIN salons s ON s.id = a.salon_id WHERE a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 200`).all(),
        c.env.DB.prepare(`SELECT * FROM store_orders WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`).all(),
        c.env.DB.prepare(`SELECT * FROM products WHERE deleted_at IS NULL ORDER BY popularity DESC`).all(),
        c.env.DB.prepare(`SELECT r.*, s.name AS salon_name FROM reviews r JOIN salons s ON s.id = r.salon_id WHERE r.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT 100`).all(),
        c.env.DB.prepare(`SELECT * FROM complaints WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`).all(),
        c.env.DB.prepare(`SELECT * FROM contact_messages WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`).all(),
        c.env.DB.prepare(`SELECT id, email, phone, full_name, role, salon_id, is_active, totp_enabled, last_login_at, created_at FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`).all(),
        c.env.DB.prepare(`SELECT * FROM financial_ledger ORDER BY created_at DESC LIMIT 200`).all(),
      ]);

    const secret = c.env.R2_SIGNED_URL_SECRET || c.env.SESSION_PEPPER;
    const exp = Math.floor(Date.now() / 1000) + 300;
    const docsWithLinks = await Promise.all(
      partnerDocs.results.map(async (d) => {
        const docId = String(d.id);
        const sig = await signDocumentToken(docId, exp, secret);
        return {
          ...d,
          signedUrl: `/api/v1/admin/documents/${docId}/download?exp=${exp}&sig=${sig}`,
        };
      })
    );

    return c.json({
      salons: salons.results,
      partnerApplications: partners.results,
      partnerDocuments: docsWithLinks,
      appointments: appointments.results,
      orders: orders.results,
      products: products.results,
      reviews: reviews.results,
      complaints: complaints.results,
      contactMessages: messages.results,
      users: users.results,
      ledger: ledger.results,
    });
  });

  // Private R2 Document Signed Download (Admin/Owner with salons.manage only)
  router.get('/documents/:docId/download', requirePermission('salons.manage'), async (c: AppContext) => {
    const docId = c.req.param('docId') ?? '';
    const exp = Number.parseInt(c.req.query('exp') ?? '', 10);
    const sig = String(c.req.query('sig') ?? '');
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
      return c.json({ error: 'link_expired', message: 'لینک امن منقضی شده است.' }, 403);
    }

    const secret = c.env.R2_SIGNED_URL_SECRET || c.env.SESSION_PEPPER;
    const expected = await signDocumentToken(docId, exp, secret);
    if (!timingSafeEqualStr(sig, expected)) {
      return c.json({ error: 'invalid_signature' }, 403);
    }

    const docRow = await c.env.DB.prepare(
      `SELECT storage_key, original_filename, mime_type FROM partner_documents WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(docId)
      .first<{ storage_key: string; original_filename: string; mime_type: string }>();

    if (!docRow) return c.json({ error: 'not_found' }, 404);
    if (!c.env.R2) return c.json({ error: 'storage_unconfigured' }, 503);

    const obj = await c.env.R2.get(docRow.storage_key);
    if (!obj) return c.json({ error: 'file_missing_in_r2' }, 404);

    const user = c.get('authUser')!;
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PRIVATE_DOCUMENT_ACCESSED',
      targetType: 'partner_documents',
      targetId: docId,
    });

    const buf = await obj.arrayBuffer();
    const safeFilename = docRow.original_filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    return new Response(buf, {
      headers: {
        'Content-Type': docRow.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  });

  // Salons management
  router.post('/salons', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    const neighborhood = String(body?.neighborhood ?? '').trim();
    const address = String(body?.address ?? '').trim();
    const basePrice = Math.max(0, Math.floor(Number(body?.basePrice ?? 180000)));
    const hoursLabel = String(body?.hoursLabel ?? '۱۰:۰۰ تا ۲۲:۰۰').trim();
    const telegramHandle = String(body?.telegramHandle ?? 'arayeshgahyar').replace(/^@/, '').trim();
    const genderTarget = ['men', 'women', 'both'].includes(String(body?.genderTarget ?? 'men'))
      ? String(body?.genderTarget)
      : 'men';

    if (name.length < 2 || !neighborhood || !address) {
      return c.json({ error: 'invalid_input' }, 400);
    }

    const id = newUlid();
    const slug = `salon-${id.toLowerCase().slice(-8)}`;
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `INSERT INTO salons (
        id, slug, name, short_label, neighborhood, address, lat, lng, gender_target,
        telegram_handle, rating, review_count, base_price, is_open, hours_label, eta_label,
        distance_km, is_verified, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 29.63, 52.50, ?, ?, 4.8, 0, ?, 1, ?, '۱۰ دقیقه • شیراز', 2.0, 1, 'active', ?, ?)`
    )
      .bind(id, slug, name, `${name} ۴٫۸`, neighborhood, address, genderTarget, telegramHandle, basePrice, hoursLabel, now, now)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_CREATED',
      targetType: 'salons',
      targetId: id,
    });

    return c.json({ id, slug }, 201);
  });

  router.patch('/salons/:id', requirePermission('salons.manage'), async (c: AppContext) => {
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    await c.env.DB.prepare(
      `UPDATE salons
       SET is_open = COALESCE(?, is_open),
           is_verified = COALESCE(?, is_verified),
           base_price = COALESCE(?, base_price),
           hours_label = COALESCE(?, hours_label),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ? OR slug = ?`
    )
      .bind(
        typeof body?.isOpen === 'boolean' ? (body.isOpen ? 1 : 0) : null,
        typeof body?.isVerified === 'boolean' ? (body.isVerified ? 1 : 0) : null,
        typeof body?.basePrice === 'number' ? Math.max(0, Math.floor(body.basePrice)) : null,
        body?.hoursLabel ? String(body.hoursLabel) : null,
        ['pending', 'active', 'suspended'].includes(String(body?.status ?? '')) ? String(body?.status) : null,
        nowUtcIso(),
        id,
        id
      )
      .run();

    return c.json({ ok: true });
  });

  // Partner application approve / reject
  router.post('/partners/:id/approve', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appId = c.req.param('id') ?? '';
    const appRow = await c.env.DB.prepare(
      `SELECT * FROM partner_applications WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(appId)
      .first<Record<string, unknown>>();

    if (!appRow) return c.json({ error: 'not_found' }, 404);
    if (appRow.status === 'approved') return c.json({ ok: true, salonId: appRow.approved_salon_id });

    const now = nowUtcIso();
    const salonId = newUlid();
    const slug = `salon-${salonId.toLowerCase().slice(-8)}`;
    const applicantUserId = appRow.applicant_user_id ? String(appRow.applicant_user_id) : null;

    const stmts = [
      c.env.DB.prepare(
        `INSERT INTO salons (
          id, slug, owner_user_id, name, short_label, neighborhood, address, lat, lng,
          telegram_handle, rating, review_count, base_price, is_open, hours_label,
          eta_label, distance_km, is_verified, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 29.635, 52.505, ?, 4.8, 0, 180000, 1, '۱۰:۰۰ تا ۲۲:۰۰', '۱۰ دقیقه • شیراز', 2.0, 1, 'active', ?, ?)`
      ).bind(
        salonId,
        slug,
        applicantUserId,
        String(appRow.salon_name),
        `${String(appRow.salon_name)} ۴٫۸`,
        String(appRow.neighborhood),
        String(appRow.address),
        String(appRow.telegram_id || 'arayeshgahyar').replace(/^@/, ''),
        now,
        now
      ),
      c.env.DB.prepare(
        `INSERT INTO salon_barbers (id, salon_id, user_id, initial, name, experience_years, specialty)
         VALUES (?, ?, ?, ?, ?, 5, 'مدیریت و استایل مو')`
      ).bind(
        newUlid(),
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
         SET status = 'approved', reviewed_by = ?, reviewed_at = ?, approved_salon_id = ?, updated_at = ?
         WHERE id = ?`
      ).bind(user.id, now, salonId, now, appId),
    ];

    if (applicantUserId) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE users SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END, salon_id = ?, updated_at = ? WHERE id = ?`
        ).bind(salonId, now, applicantUserId)
      );
    }

    await c.env.DB.batch(stmts);
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PARTNER_APPLICATION_APPROVED',
      targetType: 'partner_applications',
      targetId: appId,
      metadata: { salonId },
    });

    return c.json({ ok: true, salonId, slug });
  });

  router.post('/partners/:id/reject', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const note = String(body?.note ?? 'نیاز به تکمیل مدارک').trim();
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `UPDATE partner_applications SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`
    )
      .bind(note, user.id, now, now, appId)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PARTNER_APPLICATION_REJECTED',
      targetType: 'partner_applications',
      targetId: appId,
      metadata: { note },
    });

    return c.json({ ok: true });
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

    const appt = await c.env.DB.prepare(`SELECT id, slot_id, status_history_json FROM appointments WHERE id = ?`)
      .bind(id)
      .first<{ id: string; slot_id: string | null; status_history_json: string }>();
    if (!appt) return c.json({ error: 'not_found' }, 404);

    const now = nowUtcIso();
    let hist: unknown[] = [];
    try {
      hist = JSON.parse(appt.status_history_json || '[]');
    } catch {
      hist = [];
    }
    hist.push({ status, at: now, by: user.id });

    const stmts = [
      c.env.DB.prepare(`UPDATE appointments SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?`).bind(
        status,
        JSON.stringify(hist),
        now,
        id
      ),
    ];
    if ((status === 'canceled' || status === 'rejected') && appt.slot_id) {
      stmts.push(c.env.DB.prepare(`UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ?`).bind(now, appt.slot_id));
    }
    await c.env.DB.batch(stmts);
    return c.json({ ok: true });
  });

  // Products CRUD
  router.post('/products', requirePermission('products.create'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    const category = String(body?.category ?? 'مراقبت مو و ریش').trim();
    const price = Math.max(10_000, Math.floor(Number(body?.price ?? 0)));
    const stockQty = Math.max(0, Math.floor(Number(body?.stockQty ?? 20)));
    const supplyType = body?.supplyType === 'partner' ? 'partner' : 'warehouse';
    const sellerSalonId = supplyType === 'partner' ? String(body?.sellerSalonId ?? '').trim() : null;
    const commRate = supplyType === 'warehouse' ? 0 : Math.max(0, Math.min(50, Math.floor(Number(body?.commissionRate ?? 12))));

    if (name.length < 2) return c.json({ error: 'invalid_name' }, 400);

    let sellerName = 'انبار مرکزی آرایشگاه‌یار';
    let resolvedSalonId: string | null = null;
    if (supplyType === 'partner') {
      const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE id = ? OR slug = ?`)
        .bind(sellerSalonId ?? '', sellerSalonId ?? '')
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'seller_salon_not_found' }, 404);
      resolvedSalonId = salon.id;
      sellerName = salon.name;
    }

    const id = newUlid();
    const slug = `${supplyType}-${id.toLowerCase().slice(-8)}`;
    await c.env.DB.prepare(
      `INSERT INTO products (
        id, slug, name, category, price, supply_type, commission_rate,
        seller_salon_id, seller_name, description, stock_qty, popularity, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 50, 1)`
    )
      .bind(
        id,
        slug,
        name,
        category,
        price,
        supplyType,
        commRate,
        resolvedSalonId,
        sellerName,
        String(body?.description ?? `${name} عرضه‌شده توسط ${sellerName}`),
        stockQty
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_PRODUCT_CREATED',
      targetType: 'products',
      targetId: id,
    });

    return c.json({ id, slug }, 201);
  });

  router.patch('/products/:id', requirePermission('products.edit'), async (c: AppContext) => {
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const prod = await c.env.DB.prepare(`SELECT id, supply_type FROM products WHERE id = ? OR slug = ?`)
      .bind(id, id)
      .first<{ id: string; supply_type: string }>();
    if (!prod) return c.json({ error: 'not_found' }, 404);

    const nextComm =
      prod.supply_type === 'warehouse'
        ? 0
        : typeof body?.commissionRate === 'number'
          ? Math.max(0, Math.min(50, Math.floor(body.commissionRate)))
          : null;

    await c.env.DB.prepare(
      `UPDATE products
       SET price = COALESCE(?, price),
           stock_qty = COALESCE(?, stock_qty),
           commission_rate = COALESCE(?, commission_rate),
           is_active = COALESCE(?, is_active),
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        typeof body?.price === 'number' ? Math.max(0, Math.floor(body.price)) : null,
        typeof body?.stockQty === 'number' ? Math.max(0, Math.floor(body.stockQty)) : null,
        nextComm,
        typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
        nowUtcIso(),
        prod.id
      )
      .run();

    return c.json({ ok: true });
  });

  router.delete('/products/:id', requirePermission('products.delete'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    await c.env.DB.prepare(`UPDATE products SET is_active = 0, deleted_at = ?, updated_at = ? WHERE id = ? OR slug = ?`)
      .bind(nowUtcIso(), nowUtcIso(), id, id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_PRODUCT_DELETED',
      targetType: 'products',
      targetId: id,
    });
    return c.json({ ok: true });
  });

  // Orders management
  router.patch('/orders/:id/status', requirePermission('orders.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const status = String(body?.status ?? '');
    if (!['pending', 'confirmed', 'shipped', 'delivered', 'canceled'].includes(status)) {
      return c.json({ error: 'invalid_status' }, 400);
    }

    await c.env.DB.prepare(
      `UPDATE store_orders SET status = ?, tracking_note = COALESCE(?, tracking_note), updated_at = ? WHERE id = ?`
    )
      .bind(status, body?.trackingNote ? String(body.trackingNote).trim() : null, nowUtcIso(), id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_ORDER_STATUS',
      targetType: 'store_orders',
      targetId: id,
      metadata: { status },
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
    const adminReply = body?.adminReply !== undefined ? String(body.adminReply).trim() : null;

    const existing = await c.env.DB.prepare(`SELECT status FROM complaints WHERE id = ?`)
      .bind(id)
      .first<{ status: string }>();
    if (!existing) return c.json({ error: 'not_found' }, 404);

    const now = nowUtcIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE complaints SET status = ?, admin_reply = COALESCE(?, admin_reply), updated_at = ? WHERE id = ?`
      ).bind(status, adminReply, now, id),
      c.env.DB.prepare(
        `INSERT INTO complaint_events (
          id, complaint_id, actor_user_id, actor_role, event_type, from_status, to_status, note, is_public
        ) VALUES (?, ?, ?, ?, 'status_changed', ?, ?, ?, 1)`
      ).bind(
        newUlid(),
        id,
        user.id,
        user.role,
        existing.status,
        status,
        adminReply || `تغییر وضعیت به ${status}`
      ),
    ]);

    return c.json({ ok: true });
  });

  router.post('/messages/:id/read', requirePermission('complaints.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    await c.env.DB.prepare(`UPDATE contact_messages SET is_read = 1, read_by = ?, read_at = ? WHERE id = ?`)
      .bind(user.id, nowUtcIso(), id)
      .run();
    return c.json({ ok: true });
  });

  // Users status toggle (Admins cannot toggle Owner!)
  router.patch('/users/:id/toggle-active', requirePermission('users.manage'), async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const targetId = c.req.param('id') ?? '';
    if (targetId === actor.id) {
      return c.json({ error: 'cannot_disable_self', message: 'نمی‌توانید حساب خودتان را غیرفعال کنید.' }, 400);
    }
    const target = await c.env.DB.prepare(`SELECT id, role, is_active FROM users WHERE id = ? AND deleted_at IS NULL`)
      .bind(targetId)
      .first<{ id: string; role: string; is_active: number }>();

    if (!target) return c.json({ error: 'not_found' }, 404);
    if (target.role === 'owner') {
      return c.json({ error: 'owner_protected', message: 'تغییر وضعیت مالک پلتفرم مجاز نیست.' }, 403);
    }
    if (target.role === 'admin' && actor.role !== 'owner') {
      return c.json({ error: 'only_owner_can_manage_admins', message: 'فقط مالک می‌تواند وضعیت مدیران را تغییر دهد.' }, 403);
    }

    const nextActive = target.is_active === 1 ? 0 : 1;
    await c.env.DB.prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?`)
      .bind(nextActive, nowUtcIso(), targetId)
      .run();

    await writeAuditLog(c, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: 'USER_STATUS_TOGGLED',
      targetType: 'users',
      targetId,
      metadata: { isActive: nextActive === 1 },
    });

    return c.json({ ok: true, isActive: nextActive === 1 });
  });

  // Site settings
  router.put('/settings', requirePermission('settings.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `UPDATE site_settings
       SET platform_name = COALESCE(?, platform_name),
           city_label = COALESCE(?, city_label),
           support_telegram = COALESCE(?, support_telegram),
           store_bot_handle = COALESCE(?, store_bot_handle),
           support_email = COALESCE(?, support_email),
           instagram_handle = COALESCE(?, instagram_handle),
           bale_handle = COALESCE(?, bale_handle),
           eitaa_handle = COALESCE(?, eitaa_handle),
           rubika_handle = COALESCE(?, rubika_handle),
           free_registration_active = COALESCE(?, free_registration_active),
           women_section_notice = COALESCE(?, women_section_notice),
           announcement_text = COALESCE(?, announcement_text),
           show_announcement = COALESCE(?, show_announcement),
           default_commission_rate = COALESCE(?, default_commission_rate),
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(
        body?.platformName ? String(body.platformName) : null,
        body?.cityLabel ? String(body.cityLabel) : null,
        body?.supportTelegram !== undefined ? String(body.supportTelegram) : null,
        body?.storeBotHandle !== undefined ? String(body.storeBotHandle) : null,
        body?.supportEmail !== undefined ? String(body.supportEmail) : null,
        body?.instagramHandle !== undefined ? String(body.instagramHandle) : null,
        body?.baleHandle !== undefined ? String(body.baleHandle) : null,
        body?.eitaaHandle !== undefined ? String(body.eitaaHandle) : null,
        body?.rubikaHandle !== undefined ? String(body.rubikaHandle) : null,
        typeof body?.freeRegistrationActive === 'boolean' ? (body.freeRegistrationActive ? 1 : 0) : null,
        body?.womenSectionNotice !== undefined ? String(body.womenSectionNotice) : null,
        body?.announcementText !== undefined ? String(body.announcementText) : null,
        typeof body?.showAnnouncement === 'boolean' ? (body.showAnnouncement ? 1 : 0) : null,
        typeof body?.defaultCommissionRate === 'number'
          ? Math.max(0, Math.min(50, Math.floor(body.defaultCommissionRate)))
          : null,
        now,
        user.id
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SITE_SETTINGS_UPDATED',
      targetType: 'site_settings',
      targetId: 'default',
    });

    return c.json({ ok: true });
  });

  // Notifications broadcast / targeted send
  router.post('/notifications/send', requirePermission('notifications.send'), async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const body = await readJsonBody(c);
    const title = String(body?.title ?? '').trim();
    const text = String(body?.body ?? '').trim();
    const targetUserId = body?.userId ? String(body.userId).trim() : null;

    if (!title || !text) return c.json({ error: 'invalid_notification' }, 400);

    if (targetUserId) {
      await c.env.DB.prepare(
        `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
         VALUES (?, ?, 'in_app', 'admin_message', ?, ?, 'sent', ?)`
      )
        .bind(newUlid(), targetUserId, title, text, actor.id)
        .run();
    } else {
      const usersRes = await c.env.DB.prepare(`SELECT id FROM users WHERE is_active = 1 AND deleted_at IS NULL LIMIT 200`).all<{ id: string }>();
      const stmts = usersRes.results.map((u) =>
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'admin_broadcast', ?, ?, 'sent', ?)`
        ).bind(newUlid(), u.id, title, text, actor.id)
      );
      if (stmts.length > 0) await c.env.DB.batch(stmts);
    }

    return c.json({ ok: true }, 201);
  });

  return router;
}
