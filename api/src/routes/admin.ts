import { Hono } from 'hono';
import { signDocumentToken, timingSafeEqualStr } from '../auth';
import { newUlid, nowUtcIso } from '../db/client';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  normalizePageStatesInput,
  readJsonBody,
  requirePermission,
  sanitizeHttpUrl,
  writeAuditLog,
} from '../security';
import { readPrivateDocument } from '../storage';
import { ensureNeighborhoodsTable, listNeighborhoods, normalizeIranCoords } from '../neighborhoods';
import type { AppContext, AppVariables, AuthUser, Env } from '../types';

function hasPerm(user: AuthUser, perm: string): boolean {
  return user.role === 'owner' || user.permissions.includes('*') || user.permissions.includes(perm);
}

export function buildAdminRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Main admin dashboard overview (strictly scoped by admin's granted permissions & omitting owner PII)
  router.get('/dashboard', requirePermission('reports.view'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const canSalons = hasPerm(user, 'salons.manage');
    const canAppts = hasPerm(user, 'appointments.manage') || hasPerm(user, 'reports.view');
    const canOrders = hasPerm(user, 'orders.view') || hasPerm(user, 'orders.manage');
    const canProducts =
      hasPerm(user, 'products.create') ||
      hasPerm(user, 'products.edit') ||
      hasPerm(user, 'products.delete') ||
      hasPerm(user, 'reports.view');
    const canReviews = hasPerm(user, 'reviews.moderate') || hasPerm(user, 'reports.view');
    const canComplaints = hasPerm(user, 'complaints.manage');
    const canManageUsers = hasPerm(user, 'users.manage');
    const canNotify = hasPerm(user, 'notifications.send');
    const canReports = hasPerm(user, 'reports.view');

    const [salons, partners, partnerDocs, appointments, orders, products, reviews, complaints, messages, users, ledger, neighborhoods] =
      await Promise.all([
        c.env.DB.prepare(
          `SELECT id, slug, name, short_label, neighborhood, address, lat, lng, gender_target,
                  phone, telegram_handle, rating, review_count, base_price, is_open, hours_label,
                  is_verified, status, created_at
           FROM salons WHERE deleted_at IS NULL ORDER BY created_at DESC`
        ).all(),
        canSalons
          ? c.env.DB.prepare(
              `SELECT id, salon_name, owner_name, phone, neighborhood, address, telegram_id,
                      instagram_id, docs_summary, status, admin_note, approved_salon_id, created_at, updated_at
               FROM partner_applications WHERE deleted_at IS NULL ORDER BY created_at DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canSalons
          ? c.env.DB.prepare(
              `SELECT id, application_id, doc_type, original_filename, mime_type, size_bytes, created_at
               FROM partner_documents WHERE deleted_at IS NULL`
            ).all()
          : Promise.resolve({ results: [] }),
        canAppts
          ? c.env.DB.prepare(
              `SELECT a.id, a.booking_code, a.salon_id, s.name AS salon_name, s.neighborhood,
                      a.barber_name, a.services_text, a.customer_name, a.customer_phone,
                      a.start_at, a.duration_mins, a.price, a.status, a.created_at
               FROM appointments a
               JOIN salons s ON s.id = a.salon_id
               WHERE a.deleted_at IS NULL ORDER BY a.created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canOrders
          ? c.env.DB.prepare(
              `SELECT id, order_code, order_group_id, product_id, product_name, quantity,
                      unit_price, total_price, supply_type, commission_rate, commission_amount,
                      platform_net_share, seller_payout, seller_salon_id, seller_name,
                      customer_name, customer_phone, delivery_address, delivery_method,
                      channel, payment_status, status, tracking_note, created_at
               FROM store_orders WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canProducts
          ? c.env.DB.prepare(
              `SELECT id, slug, name, category, price, supply_type, commission_rate,
                      seller_salon_id, seller_name, stock_qty, popularity, is_active, created_at
               FROM products WHERE deleted_at IS NULL ORDER BY popularity DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canReviews
          ? c.env.DB.prepare(
              `SELECT r.id, r.salon_id, s.name AS salon_name, r.author_name, r.rating,
                      r.comment, r.moderation_status, r.created_at
               FROM reviews r
               JOIN salons s ON s.id = r.salon_id
               WHERE r.deleted_at IS NULL ORDER BY r.created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canComplaints
          ? c.env.DB.prepare(
              `SELECT id, tracking_code, type, salon_name, topic, description,
                      sender_name, status, admin_reply, created_at
               FROM complaints WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canComplaints
          ? c.env.DB.prepare(
              `SELECT id, name, phone, message, is_read, created_at
               FROM contact_messages WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canManageUsers
          ? c.env.DB.prepare(
              `SELECT id, email, phone, full_name, role, salon_id, is_active, totp_enabled, last_login_at, created_at
               FROM users WHERE role != 'owner' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
            ).all()
          : canNotify
            ? c.env.DB.prepare(
                `SELECT id, NULL AS email, NULL AS phone, full_name, role, NULL AS salon_id, is_active, 0 AS totp_enabled, NULL AS last_login_at, created_at
                 FROM users WHERE role != 'owner' AND is_active = 1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
              ).all()
            : Promise.resolve({ results: [] }),
        canReports && canOrders
          ? c.env.DB.prepare(
              `SELECT id, entry_type, order_id, salon_id, gross_amount, commission_amount,
                      net_platform_amount, seller_payout_amount, status, note, created_at
               FROM financial_ledger ORDER BY created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canSalons || canReports ? listNeighborhoods(c.env.DB, false) : Promise.resolve([]),
      ]);

    const secret = c.env.R2_SIGNED_URL_SECRET || c.env.SESSION_PEPPER;
    const exp = Math.floor(Date.now() / 1000) + 300;
    const docsWithLinks = canSalons
      ? await Promise.all(
          partnerDocs.results.map(async (d) => {
            const docId = String(d.id);
            const sig = await signDocumentToken(docId, exp, secret);
            return {
              ...d,
              signedUrl: `/api/v1/admin/documents/${docId}/download?exp=${exp}&sig=${sig}`,
            };
          })
        )
      : [];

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
      neighborhoods,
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
      `SELECT id, storage_key, storage_provider, original_filename, mime_type FROM partner_documents WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(docId)
      .first<{
        id: string;
        storage_key: string;
        storage_provider: string;
        original_filename: string;
        mime_type: string;
      }>();

    if (!docRow) return c.json({ error: 'not_found' }, 404);

    const bytes = await readPrivateDocument(c.env, docRow);
    if (!bytes) return c.json({ error: 'file_missing', message: 'فایل در فضای ذخیره‌سازی یافت نشد.' }, 404);

    const user = c.get('authUser')!;
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'PRIVATE_DOCUMENT_ACCESSED',
      targetType: 'partner_documents',
      targetId: docId,
    });

    const safeFilename = docRow.original_filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const bodyBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new Response(bodyBuf, {
      headers: {
        'Content-Type': docRow.mime_type || 'application/octet-stream',
        'Content-Disposition': `inline; filename="${safeFilename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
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
    const phone = String(body?.phone ?? '').trim().slice(0, 30);
    const description = String(body?.description ?? '').trim().slice(0, 500);
    const isVerified = body?.isVerified === false ? 0 : 1;
    const genderTarget = ['men', 'women', 'both'].includes(String(body?.genderTarget ?? 'men'))
      ? String(body?.genderTarget)
      : 'men';

    const rawLat = Number(body?.lat);
    const rawLng = Number(body?.lng);
    const hasCoords =
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= 24 &&
      rawLat <= 40 &&
      rawLng >= 44 &&
      rawLng <= 64;
    const lat = hasCoords ? Number(rawLat.toFixed(6)) : 29.625;
    const lng = hasCoords ? Number(rawLng.toFixed(6)) : 52.515;

    if (name.length < 2 || !neighborhood || !address) {
      return c.json({ error: 'invalid_input', message: 'نام، محله و آدرس سالن الزامی است.' }, 400);
    }

    const id = newUlid();
    const slug = `salon-${id.toLowerCase().slice(-8)}`;
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `INSERT INTO salons (
        id, slug, name, short_label, neighborhood, address, lat, lng, gender_target,
        phone, description, telegram_handle, rating, review_count, base_price, is_open, hours_label, eta_label,
        distance_km, is_verified, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.8, 0, ?, 1, ?, '۱۰ دقیقه • شیراز', 2.0, ?, 'active', ?, ?)`
    )
      .bind(
        id,
        slug,
        name,
        `${name} ۴٫۸`,
        neighborhood,
        address,
        lat,
        lng,
        genderTarget,
        phone,
        description,
        telegramHandle,
        basePrice,
        hoursLabel,
        isVerified,
        now,
        now
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_CREATED',
      targetType: 'salons',
      targetId: id,
      metadata: { lat, lng, neighborhood, genderTarget },
    });

    return c.json({ id, slug, lat, lng }, 201);
  });

  router.patch('/salons/:id', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);

    const rawLat = typeof body?.lat === 'number' ? body.lat : Number.NaN;
    const rawLng = typeof body?.lng === 'number' ? body.lng : Number.NaN;
    const validLat =
      Number.isFinite(rawLat) && rawLat >= 24 && rawLat <= 40 ? Number(rawLat.toFixed(6)) : null;
    const validLng =
      Number.isFinite(rawLng) && rawLng >= 44 && rawLng <= 64 ? Number(rawLng.toFixed(6)) : null;

    const nextName =
      typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null;
    const nextNeighborhood =
      typeof body?.neighborhood === 'string' && body.neighborhood.trim()
        ? body.neighborhood.trim()
        : null;
    const nextAddress =
      typeof body?.address === 'string' && body.address.trim() ? body.address.trim() : null;
    const nextGenderTarget = ['men', 'women', 'both'].includes(String(body?.genderTarget ?? ''))
      ? String(body?.genderTarget)
      : null;
    const nextPhone = typeof body?.phone === 'string' ? body.phone.trim().slice(0, 30) : null;
    const nextTelegram =
      typeof body?.telegramHandle === 'string'
        ? body.telegramHandle.replace(/^@/, '').trim().slice(0, 60)
        : null;

    await c.env.DB.prepare(
      `UPDATE salons
       SET name = COALESCE(?, name),
           neighborhood = COALESCE(?, neighborhood),
           address = COALESCE(?, address),
           lat = COALESCE(?, lat),
           lng = COALESCE(?, lng),
           gender_target = COALESCE(?, gender_target),
           phone = COALESCE(?, phone),
           telegram_handle = COALESCE(?, telegram_handle),
           is_open = COALESCE(?, is_open),
           is_verified = COALESCE(?, is_verified),
           base_price = COALESCE(?, base_price),
           hours_label = COALESCE(?, hours_label),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ? OR slug = ?`
    )
      .bind(
        nextName,
        nextNeighborhood,
        nextAddress,
        validLat,
        validLng,
        nextGenderTarget,
        nextPhone,
        nextTelegram,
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

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_UPDATED',
      targetType: 'salons',
      targetId: id,
    });

    return c.json({ ok: true });
  });

  // Dynamic Shiraz neighborhoods CRUD (Admin salons.manage & Owner)
  router.get('/neighborhoods', requirePermission('salons.manage'), async (c: AppContext) => {
    const neighborhoods = await listNeighborhoods(c.env.DB, false);
    return c.json({ neighborhoods });
  });

  router.post('/neighborhoods', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureNeighborhoodsTable(c.env.DB);
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    if (name.length < 2 || name.length > 60) {
      return c.json(
        { error: 'invalid_name', message: 'نام محله باید بین ۲ تا ۶۰ کاراکتر باشد.' },
        400
      );
    }

    const existing = await c.env.DB.prepare(
      `SELECT id FROM shiraz_neighborhoods WHERE name = ?`
    )
      .bind(name)
      .first<{ id: string }>();

    if (existing) {
      return c.json(
        { error: 'duplicate_neighborhood', message: 'محله‌ای با این نام قبلاً ثبت شده است.' },
        409
      );
    }

    const coords = normalizeIranCoords(body?.lat, body?.lng);
    const sortOrderRaw = Number(body?.sortOrder);
    const sortOrder = Number.isFinite(sortOrderRaw)
      ? Math.max(0, Math.min(9999, Math.floor(sortOrderRaw)))
      : 100;
    const id = `nh-${newUlid().toLowerCase().slice(-10)}`;
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `INSERT INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(id, name, coords.lat, coords.lng, sortOrder, now, now)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_CREATED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: { name, lat: coords.lat, lng: coords.lng, sortOrder },
    });

    return c.json(
      {
        neighborhood: {
          id,
          name,
          lat: coords.lat,
          lng: coords.lng,
          sortOrder,
          isActive: true,
        },
      },
      201
    );
  });

  router.patch('/neighborhoods/:id', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureNeighborhoodsTable(c.env.DB);
    const id = c.req.param('id') ?? '';

    const existing = await c.env.DB.prepare(
      `SELECT id, name, lat, lng, sort_order, is_active FROM shiraz_neighborhoods WHERE id = ?`
    )
      .bind(id)
      .first<{
        id: string;
        name: string;
        lat: number;
        lng: number;
        sort_order: number;
        is_active: number;
      }>();

    if (!existing) {
      return c.json({ error: 'not_found', message: 'محله مورد نظر یافت نشد.' }, 404);
    }

    const body = await readJsonBody(c);
    const nextName =
      typeof body?.name === 'string' && body.name.trim().length > 0 ? body.name.trim() : existing.name;
    if (nextName.length < 2 || nextName.length > 60) {
      return c.json(
        { error: 'invalid_name', message: 'نام محله باید بین ۲ تا ۶۰ کاراکتر باشد.' },
        400
      );
    }

    if (nextName !== existing.name) {
      const collision = await c.env.DB.prepare(
        `SELECT id FROM shiraz_neighborhoods WHERE name = ? AND id != ?`
      )
        .bind(nextName, id)
        .first<{ id: string }>();
      if (collision) {
        return c.json(
          { error: 'duplicate_neighborhood', message: 'محله دیگری با این نام وجود دارد.' },
          409
        );
      }
    }

    const nextCoords =
      body?.lat !== undefined || body?.lng !== undefined
        ? normalizeIranCoords(body?.lat ?? existing.lat, body?.lng ?? existing.lng)
        : normalizeIranCoords(existing.lat, existing.lng);

    const nextSortOrder =
      typeof body?.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.max(0, Math.min(9999, Math.floor(body.sortOrder)))
        : Number(existing.sort_order ?? 100);

    const nextActive =
      typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : Number(existing.is_active);

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE shiraz_neighborhoods
         SET name = ?, lat = ?, lng = ?, sort_order = ?, is_active = ?, updated_at = ?
         WHERE id = ?`
      ).bind(nextName, nextCoords.lat, nextCoords.lng, nextSortOrder, nextActive, now, id),
    ];

    if (nextName !== existing.name) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE salons SET neighborhood = ?, updated_at = ? WHERE neighborhood = ?`
        ).bind(nextName, now, existing.name)
      );
    }

    await c.env.DB.batch(stmts);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_UPDATED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: {
        previousName: existing.name,
        name: nextName,
        isActive: nextActive === 1,
      },
    });

    return c.json({
      neighborhood: {
        id,
        name: nextName,
        lat: nextCoords.lat,
        lng: nextCoords.lng,
        sortOrder: nextSortOrder,
        isActive: nextActive === 1,
      },
    });
  });

  router.delete('/neighborhoods/:id', requirePermission('salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureNeighborhoodsTable(c.env.DB);
    const id = c.req.param('id') ?? '';

    const existing = await c.env.DB.prepare(
      `SELECT id, name FROM shiraz_neighborhoods WHERE id = ?`
    )
      .bind(id)
      .first<{ id: string; name: string }>();

    if (!existing) {
      return c.json({ error: 'not_found', message: 'محله مورد نظر یافت نشد.' }, 404);
    }

    const used = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM salons WHERE neighborhood = ? AND deleted_at IS NULL`
    )
      .bind(existing.name)
      .first<{ cnt: number }>();

    if (Number(used?.cnt ?? 0) > 0) {
      return c.json(
        {
          error: 'neighborhood_in_use',
          message:
            'این محله در حال حاضر به یک یا چند آرایشگاه متصل است؛ ابتدا آن را غیرفعال کنید یا محله سالن‌ها را تغییر دهید.',
        },
        409
      );
    }

    await c.env.DB.prepare(`DELETE FROM shiraz_neighborhoods WHERE id = ?`).bind(id).run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_DELETED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: { name: existing.name },
    });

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
          eta_label, distance_km, is_verified, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.8, 0, 180000, 1, '۱۰:۰۰ تا ۲۲:۰۰', '۱۰ دقیقه • شیراز', 2.0, 1, 'active', ?, ?)`
      ).bind(
        salonId,
        slug,
        applicantUserId,
        String(appRow.salon_name),
        `${String(appRow.salon_name)} ۴٫۸`,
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
    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(`UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?`).bind(
        nextActive,
        now,
        targetId
      ),
    ];
    if (nextActive === 0) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`
        ).bind(now, targetId)
      );
    }
    await c.env.DB.batch(stmts);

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
           support_email = '',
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
        body?.platformName ? String(body.platformName).trim().slice(0, 100) : null,
        body?.cityLabel ? String(body.cityLabel).trim().slice(0, 100) : null,
        body?.supportTelegram !== undefined ? sanitizeHttpUrl(body.supportTelegram, 'https://t.me/arayeshgahyar') : null,
        body?.storeBotHandle !== undefined ? sanitizeHttpUrl(body.storeBotHandle, 'https://t.me/ArayeshgahyarStoreBot') : null,
        body?.instagramHandle !== undefined ? sanitizeHttpUrl(body.instagramHandle, 'https://instagram.com/arayeshgahyar') : null,
        body?.baleHandle !== undefined ? sanitizeHttpUrl(body.baleHandle, 'https://ble.ir/arayeshgahyar') : null,
        body?.eitaaHandle !== undefined ? sanitizeHttpUrl(body.eitaaHandle, 'https://eitaa.com/arayeshgahyar') : null,
        body?.rubikaHandle !== undefined ? sanitizeHttpUrl(body.rubikaHandle, 'https://rubika.ir/arayeshgahyar') : null,
        typeof body?.freeRegistrationActive === 'boolean' ? (body.freeRegistrationActive ? 1 : 0) : null,
        body?.womenSectionNotice !== undefined ? String(body.womenSectionNotice).trim().slice(0, 200) : null,
        body?.announcementText !== undefined ? String(body.announcementText).trim().slice(0, 300) : null,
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

  // Page availability & site maintenance mode controls (Admin with settings.manage & Owner)
  router.put('/page-controls', requirePermission('settings.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const maintenanceMode = body?.maintenanceMode === true ? 1 : 0;
    const rawMsg =
      typeof body?.maintenanceMessage === 'string' ? body.maintenanceMessage.trim().slice(0, 400) : '';
    const maintenanceMessage = rawMsg || DEFAULT_MAINTENANCE_MESSAGE;
    const pageStates = normalizePageStatesInput(body?.pageStates);
    const now = nowUtcIso();

    await c.env.DB.prepare(
      `UPDATE site_settings
       SET maintenance_mode = ?,
           maintenance_message = ?,
           page_states_json = ?,
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(maintenanceMode, maintenanceMessage, JSON.stringify(pageStates), now, user.id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SITE_PAGE_CONTROLS_UPDATED',
      targetType: 'site_settings',
      targetId: 'default',
      metadata: {
        maintenanceMode: maintenanceMode === 1,
        disabledPages: Object.entries(pageStates)
          .filter(([, v]) => v?.enabled === false)
          .map(([k]) => k),
      },
    });

    return c.json({
      ok: true,
      maintenanceMode: maintenanceMode === 1,
      maintenanceMessage,
      pageStates,
    });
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
