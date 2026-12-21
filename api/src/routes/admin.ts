import { Hono } from 'hono';
import { signDocumentToken, timingSafeEqualStr } from '../auth';
import { newUlid, nowUtcIso } from '../db/client';
import { ensureComplaintsEmailColumn } from '../db/complaints';
import { ensureContactMessagesReplyColumns } from '../db/contactMessages';
import { recordOrderStatusEvent } from '../db/salonAccess';
import { deleteSalonSafely } from '../db/salonDeletion';
import {
  createSalonClaimCode,
  listSalonClaimCodes,
  revokeSalonClaimCode,
} from '../db/salonClaim';
import {
  ensureProductCatalogEnhancements,
  generateNextProductSku,
  getDefaultCommissionRate,
  listProductCategories,
  normalizeSearchKeywords,
} from '../db/storeCatalog';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  DEFAULT_SITE_APPEARANCE,
  hasEffectivePermission,
  normalizeAppearanceInput,
  normalizePageStatesInput,
  readJsonBody,
  requireAnyAdminPermission,
  requirePermission,
  sanitizeHttpUrl,
  sanitizeOptionalSocialUrl,
  writeAuditLog,
} from '../security';
import { readPrivateDocument } from '../storage';
import {
  ensureNeighborhoodsTable,
  listNeighborhoods,
  normalizeIranCoords,
  normalizePersianNeighborhoodName,
} from '../neighborhoods';
import type { AppContext, AppVariables, AuthUser, Env } from '../types';

function hasPerm(user: AuthUser, perm: string): boolean {
  return hasEffectivePermission(user, perm);
}

const VALID_ORDER_STAGES = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'canceled'] as const;
type OrderStage = (typeof VALID_ORDER_STAGES)[number];

const ORDER_STAGE_LABELS_FA: Record<OrderStage, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
};

export function buildAdminRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Main admin dashboard overview (strictly scoped by admin's granted granular permissions)
  router.get('/dashboard', requireAnyAdminPermission(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const canSalons =
      hasPerm(user, 'salons.view') ||
      hasPerm(user, 'salons.manage') ||
      hasPerm(user, 'barbers.assign') ||
      hasPerm(user, 'barbers.manage');
    const canPartners = hasPerm(user, 'salons.manage') || hasPerm(user, 'salons.verify');
    const canAppts = hasPerm(user, 'appointments.view') || hasPerm(user, 'appointments.manage') || hasPerm(user, 'reports.view');
    const canOrders = hasPerm(user, 'orders.view') || hasPerm(user, 'orders.manage');
    const canProducts =
      hasPerm(user, 'products.view') ||
      hasPerm(user, 'products.create') ||
      hasPerm(user, 'products.edit') ||
      hasPerm(user, 'products.delete') ||
      hasPerm(user, 'reports.view');
    const canReviews = hasPerm(user, 'reviews.moderate') || hasPerm(user, 'reports.view');
    const canComplaints = hasPerm(user, 'complaints.manage');
    const canManageUsers =
      hasPerm(user, 'users.manage') ||
      hasPerm(user, 'customers.manage') ||
      hasPerm(user, 'barbers.assign');
    const canNotify = hasPerm(user, 'notifications.send');
    const canReports = hasPerm(user, 'reports.view');

    if (canComplaints) {
      await Promise.all([
        ensureComplaintsEmailColumn(c.env.DB),
        ensureContactMessagesReplyColumns(c.env.DB),
      ]);
    }
    if (canProducts) {
      await ensureProductCatalogEnhancements(c.env.DB);
    }

    const [salons, partners, partnerDocs, appointments, orders, products, reviews, complaints, messages, users, ledger, neighborhoods, productCategories, nextProductSku, defaultCommissionRate] =
      await Promise.all([
        canSalons || canReports || canProducts
          ? c.env.DB.prepare(
              `SELECT id, slug, owner_user_id, name, short_label, neighborhood, address, lat, lng, gender_target,
                      phone, telegram_handle, rating, review_count, base_price, is_open, hours_label,
                      cover_image_key, COALESCE(logo_image_key, '') AS logo_image_key,
                      is_verified, status, COALESCE(is_archived, 0) AS is_archived, archived_at, created_at
               FROM salons WHERE deleted_at IS NULL ORDER BY COALESCE(is_archived, 0) ASC, created_at DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canPartners || canSalons
          ? c.env.DB.prepare(
              `SELECT id, salon_name, owner_name, phone, neighborhood, address, telegram_id,
                      instagram_id, docs_summary, status, admin_note, approved_salon_id,
                      CASE WHEN applicant_user_id IS NOT NULL THEN 1 ELSE 0 END AS has_account,
                      reviewed_at, created_at, updated_at
               FROM partner_applications WHERE deleted_at IS NULL ORDER BY created_at DESC`
            ).all()
          : Promise.resolve({ results: [] }),
        canPartners || canSalons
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
                      channel, payment_status,
                      COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
                      tracking_note, tracking_code_post, rejection_reason, status_history_json, created_at
               FROM store_orders WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
            ).all()
          : Promise.resolve({ results: [] }),
        canProducts
          ? c.env.DB.prepare(
              `SELECT id, slug, sku, name, category, description, price, discount_price, COALESCE(discount_percent, 0) AS discount_percent,
                      supply_type, commission_rate, seller_salon_id, seller_name,
                      cover_image_key, stock_qty, popularity, is_active, COALESCE(search_keywords, '') AS search_keywords, created_at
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
                      sender_user_id, sender_name, sender_phone, sender_email, status, admin_reply, created_at, updated_at
               FROM complaints WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canComplaints
          ? c.env.DB.prepare(
              `SELECT id, name, phone, message, is_read, sender_user_id, admin_reply, replied_by, replied_at, created_at
               FROM contact_messages WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`
            ).all()
          : Promise.resolve({ results: [] }),
        canManageUsers
          ? c.env.DB.prepare(
              `SELECT id, email, phone, full_name, role, salon_id, is_active, totp_enabled, email_verified_at, last_login_at, created_at
               FROM users WHERE role != 'owner' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`
            ).all()
          : canNotify
            ? c.env.DB.prepare(
                `SELECT id, NULL AS email, NULL AS phone, full_name, role, NULL AS salon_id, is_active, 0 AS totp_enabled, NULL AS email_verified_at, NULL AS last_login_at, created_at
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
        canProducts ? listProductCategories(c.env.DB, false) : Promise.resolve([]),
        canProducts ? generateNextProductSku(c.env.DB) : Promise.resolve('AY-1001'),
        canProducts ? getDefaultCommissionRate(c.env.DB) : Promise.resolve(12),
      ]);

    const secret = c.env.R2_SIGNED_URL_SECRET || c.env.SESSION_PEPPER;
    const exp = Math.floor(Date.now() / 1000) + 300;
    const docsWithLinks =
      canPartners || canSalons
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
      productCategories,
      nextProductSku,
      defaultCommissionRate,
    });
  });

  // Private R2 Document Signed Download (Admin/Owner with salons.manage only)
  router.get('/documents/:docId/download', requirePermission('salons.manage', 'salons.verify'), async (c: AppContext) => {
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

  // Search registered users for assigning as barber / salon owner
  router.get(
    '/users/search',
    requirePermission('barbers.assign', 'barbers.manage', 'users.manage', 'customers.manage', 'salons.manage'),
    async (c: AppContext) => {
      const q = (c.req.query('q') ?? '').trim();
      const where = [`deleted_at IS NULL`, `role != 'owner'`, `is_active = 1`];
      const binds: (string | number)[] = [];
      if (q) {
        where.push(`(full_name LIKE ? OR COALESCE(email,'') LIKE ? OR COALESCE(phone,'') LIKE ?)`);
        const like = `%${q}%`;
        binds.push(like, like, like);
      }
      const res = await c.env.DB.prepare(
        `SELECT id, full_name, email, phone, role, salon_id
         FROM users
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT 30`
      )
        .bind(...binds)
        .all();

      return c.json({ users: res.results });
    }
  );

  // Full categorized barber directory across all salons (for Owner & authorized Admins)
  router.get(
    '/barbers',
    requirePermission(
      'salons.view',
      'salons.edit',
      'salons.manage',
      'barbers.assign',
      'barbers.manage',
      'users.manage'
    ),
    async (c: AppContext) => {
      const q = (c.req.query('q') ?? '').trim();
      const binds: string[] = [];
      let searchSql = '';
      if (q.length >= 1) {
        const like = `%${q}%`;
        searchSql = `AND (
          sb.name LIKE ? OR sb.specialty LIKE ? OR s.name LIKE ? OR s.neighborhood LIKE ?
          OR COALESCE(u.phone, '') LIKE ? OR COALESCE(u.email, '') LIKE ?
        )`;
        binds.push(like, like, like, like, like, like);
      }

      const res = await c.env.DB.prepare(
        `SELECT sb.id, sb.salon_id, sb.user_id, sb.initial, sb.name,
                sb.experience_years, sb.specialty, sb.is_active,
                COALESCE(sb.avatar_image_key, '') AS avatar_image_key,
                sb.created_at,
                s.slug AS salon_slug, s.name AS salon_name, s.neighborhood AS salon_neighborhood,
                s.gender_target AS salon_gender_target, s.is_verified AS salon_is_verified,
                COALESCE(s.is_archived, 0) AS salon_is_archived,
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
                  SELECT COALESCE(SUM(a.price), 0) FROM appointments a
                  WHERE a.salon_id = sb.salon_id AND a.barber_id = sb.id AND a.status = 'completed' AND a.deleted_at IS NULL
                ) AS revenue_total
         FROM salon_barbers sb
         JOIN salons s ON s.id = sb.salon_id AND s.deleted_at IS NULL
         LEFT JOIN users u ON u.id = sb.user_id AND u.deleted_at IS NULL
         WHERE sb.deleted_at IS NULL ${searchSql}
         ORDER BY COALESCE(s.is_archived, 0) ASC, s.name ASC, sb.is_active DESC, sb.name ASC
         LIMIT 500`
      )
        .bind(...binds)
        .all();

      return c.json({ barbers: res.results || [] });
    }
  );

  // Full Salon Detail (barbers, memberships, services, working hours, media)
  router.get(
    '/salons/:id',
    requirePermission('salons.view', 'salons.edit', 'salons.manage', 'barbers.assign', 'barbers.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const salon = await c.env.DB.prepare(
        `SELECT id, slug, owner_user_id, name, short_label, neighborhood, address, lat, lng,
                gender_target, phone, description, instagram_handle, telegram_handle,
                rating, review_count, base_price, is_open, hours_label,
                cover_image_key, COALESCE(logo_image_key, '') AS logo_image_key,
                is_verified, status, COALESCE(is_archived, 0) AS is_archived, archived_at,
                created_at, updated_at
         FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<Record<string, unknown>>();

      if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);
      const salonId = String(salon.id);

      const [services, barbers, memberships, workingHours, gallery, media] = await Promise.all([
        c.env.DB.prepare(
          `SELECT id, code, name, duration_mins, price, sort_order, COALESCE(image_key, '') AS image_key
           FROM salon_services WHERE salon_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT sb.id, sb.user_id, sb.initial, sb.name, sb.experience_years, sb.specialty,
                  sb.is_active, COALESCE(sb.avatar_image_key, '') AS avatar_image_key,
                  u.email AS user_email, u.phone AS user_phone, u.full_name AS user_full_name
           FROM salon_barbers sb
           LEFT JOIN users u ON u.id = sb.user_id
           WHERE sb.salon_id = ? AND sb.deleted_at IS NULL
           ORDER BY sb.created_at ASC`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT sm.id, sm.user_id, sm.role, sm.barber_profile_id, sm.is_active, sm.created_at,
                  u.full_name, u.email, u.phone
           FROM salon_memberships sm
           JOIN users u ON u.id = sm.user_id
           WHERE sm.salon_id = ? AND sm.is_active = 1 AND u.deleted_at IS NULL
           ORDER BY sm.created_at ASC`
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
          `SELECT id, image_key, alt_text, alt_text AS caption, sort_order
           FROM salon_gallery WHERE salon_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC`
        )
          .bind(salonId)
          .all(),
        c.env.DB.prepare(
          `SELECT id, entity_type, mime_type, width, height, alt_text, sort_order, created_at
           FROM media_assets
           WHERE deleted_at IS NULL AND entity_id = ? AND entity_type IN ('salon_logo', 'salon_cover', 'salon_gallery')
           ORDER BY sort_order ASC, created_at ASC`
        )
          .bind(salonId)
          .all(),
      ]);

      return c.json({
        salon,
        services: services.results,
        barbers: barbers.results,
        memberships: memberships.results,
        workingHours: workingHours.results,
        gallery: gallery.results,
        media: media.results.map((m) => ({
          ...m,
          url: `/api/v1/media/${m.id}`,
        })),
      });
    }
  );

  // Create Salon
  router.post('/salons', requirePermission('salons.create', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    const rawShortLabel = typeof body?.shortLabel === 'string' ? body.shortLabel.trim().slice(0, 60) : '';
    const shortLabel = rawShortLabel.length >= 2 ? rawShortLabel : `${name} ۴٫۸`;
    const neighborhood = String(body?.neighborhood ?? '').trim();
    const address = String(body?.address ?? '').trim();
    const basePrice = Math.max(0, Math.floor(Number(body?.basePrice ?? 180000)));
    const hoursLabel = String(body?.hoursLabel ?? '۱۰:۰۰ تا ۲۲:۰۰').trim();
    const telegramHandle = String(body?.telegramHandle ?? 'arayeshgahyar').replace(/^@/, '').trim();
    const phone = String(body?.phone ?? '').trim().slice(0, 30);
    const description = String(body?.description ?? '').trim().slice(0, 500);
    const isVerified =
      body?.isVerified === true && hasPerm(user, 'salons.verify') ? 1 : body?.isVerified === false ? 0 : 1;
    const rawGender = String(body?.genderTarget ?? 'men');
    const genderTarget = ['men', 'women', 'both'].includes(rawGender) ? rawGender : 'men';
    const ownerUserId = body?.ownerUserId ? String(body.ownerUserId).trim() : null;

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

    let validOwnerId: string | null = null;
    if (ownerUserId) {
      const ownerRow = await c.env.DB.prepare(
        `SELECT id FROM users WHERE id = ? AND deleted_at IS NULL AND is_active = 1`
      )
        .bind(ownerUserId)
        .first<{ id: string }>();
      if (!ownerRow) {
        return c.json({ error: 'owner_user_not_found', message: 'کاربر انتخاب‌شده برای مالک سالن یافت نشد.' }, 404);
      }
      validOwnerId = ownerRow.id;
    }

    const id = newUlid();
    const slug = `salon-${id.toLowerCase().slice(-8)}`;
    const now = nowUtcIso();

    const stmts = [
      c.env.DB.prepare(
        `INSERT INTO salons (
          id, slug, owner_user_id, name, short_label, neighborhood, address, lat, lng, gender_target,
          phone, description, telegram_handle, rating, review_count, base_price, is_open, hours_label, eta_label,
          distance_km, is_verified, status, is_archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.8, 0, ?, 1, ?, '۱۰ دقیقه • شیراز', 2.0, ?, 'active', 0, ?, ?)`
      ).bind(
        id,
        slug,
        validOwnerId,
        name,
        shortLabel,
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
      ),
      c.env.DB.prepare(
        `INSERT INTO salon_services (id, salon_id, code, name, duration_mins, price, sort_order)
         VALUES (?, ?, 'haircut', 'اصلاح مو', 45, ?, 1)`
      ).bind(newUlid(), id, Math.max(50000, basePrice)),
    ];

    for (let weekday = 0; weekday < 7; weekday += 1) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO salon_working_hours (id, salon_id, weekday, open_time, close_time, is_closed)
           VALUES (?, ?, ?, '10:00', '22:00', 0)`
        ).bind(newUlid(), id, weekday)
      );
    }

    if (validOwnerId) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO salon_memberships (id, salon_id, user_id, role, is_active, granted_by, created_at, updated_at)
           VALUES (?, ?, ?, 'salon_owner', 1, ?, ?, ?)`
        ).bind(newUlid(), id, validOwnerId, user.id, now, now),
        c.env.DB.prepare(
          `UPDATE users
           SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END,
               salon_id = COALESCE(salon_id, ?),
               updated_at = ?
           WHERE id = ?`
        ).bind(id, now, validOwnerId)
      );
    }

    await c.env.DB.batch(stmts);

    let claimInvite = null;
    if (!validOwnerId && body?.generateClaimCode !== false) {
      try {
        claimInvite = await createSalonClaimCode(c.env.DB, c.env, {
          salonId: id,
          createdByUserId: user.id,
          targetPhone: typeof body?.ownerPhone === 'string' ? body.ownerPhone : '',
          recipientNote: typeof body?.ownerNote === 'string' ? body.ownerNote : '',
          expiresInDays: Number(body?.claimExpiresInDays) || 14,
        });
      } catch {
        claimInvite = null;
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_CREATED',
      targetType: 'salons',
      targetId: id,
      metadata: {
        lat,
        lng,
        neighborhood,
        genderTarget,
        ownerUserId: validOwnerId,
        claimCodeGenerated: Boolean(claimInvite),
      },
    });

    return c.json({ id, slug, lat, lng, claimInvite }, 201);
  });

  // List claim codes for a salon
  router.get(
    '/salons/:id/claim-codes',
    requirePermission('salons.edit', 'salons.create', 'salons.manage'),
    async (c: AppContext) => {
      const id = c.req.param('id') ?? '';
      const salon = await c.env.DB.prepare(
        `SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);

      const claimCodes = await listSalonClaimCodes(c.env.DB, salon.id);
      return c.json({ salonId: salon.id, salonName: salon.name, claimCodes });
    }
  );

  // Create or rotate unique claim code for a salon
  router.post(
    '/salons/:id/claim-code',
    requirePermission('salons.edit', 'salons.create', 'salons.manage'),
    async (c: AppContext) => {
      const user = c.get('authUser')!;
      const id = c.req.param('id') ?? '';
      const body = await readJsonBody(c);

      const salon = await c.env.DB.prepare(
        `SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);

      const invite = await createSalonClaimCode(c.env.DB, c.env, {
        salonId: salon.id,
        createdByUserId: user.id,
        targetPhone: typeof body?.targetPhone === 'string' ? body.targetPhone : '',
        recipientNote: typeof body?.recipientNote === 'string' ? body.recipientNote : '',
        expiresInDays: Number(body?.expiresInDays) || 14,
      });

      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'ADMIN_SALON_CLAIM_CODE_CREATED',
        targetType: 'salons',
        targetId: salon.id,
        metadata: {
          claimCodeId: invite.id,
          codeHint: invite.codeHint,
          phoneLocked: Boolean(invite.targetPhone),
          expiresAt: invite.expiresAt,
        },
      });

      return c.json({ salonId: salon.id, salonName: salon.name, claimInvite: invite }, 201);
    }
  );

  // Revoke an active claim code
  router.delete(
    '/salons/:id/claim-codes/:codeId',
    requirePermission('salons.edit', 'salons.create', 'salons.manage'),
    async (c: AppContext) => {
      const user = c.get('authUser')!;
      const id = c.req.param('id') ?? '';
      const codeId = c.req.param('codeId') ?? '';

      const salon = await c.env.DB.prepare(
        `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);

      const revoked = await revokeSalonClaimCode(c.env.DB, salon.id, codeId);
      if (!revoked) {
        return c.json({ error: 'not_found', message: 'کد فعال یافت نشد یا قبلاً استفاده/ابطال شده است.' }, 404);
      }

      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'ADMIN_SALON_CLAIM_CODE_REVOKED',
        targetType: 'salons',
        targetId: salon.id,
        metadata: { claimCodeId: codeId },
      });

      return c.json({ ok: true });
    }
  );

  // Update Salon
  router.patch('/salons/:id', requirePermission('salons.edit', 'salons.manage', 'salons.verify'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);

    const existing = await c.env.DB.prepare(
      `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    )
      .bind(id, id)
      .first<{ id: string }>();
    if (!existing) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);

    if (typeof body?.isVerified === 'boolean' && !hasPerm(user, 'salons.verify') && !hasPerm(user, 'salons.manage')) {
      return c.json({ error: 'missing_permission', message: 'مجوز تغییر نشان تایید سالن را ندارید.' }, 403);
    }

    const rawLat = typeof body?.lat === 'number' ? body.lat : Number.NaN;
    const rawLng = typeof body?.lng === 'number' ? body.lng : Number.NaN;
    const validLat =
      Number.isFinite(rawLat) && rawLat >= 24 && rawLat <= 40 ? Number(rawLat.toFixed(6)) : null;
    const validLng =
      Number.isFinite(rawLng) && rawLng >= 44 && rawLng <= 64 ? Number(rawLng.toFixed(6)) : null;

    const nextName =
      typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null;
    const nextShortLabel =
      typeof body?.shortLabel === 'string' && body.shortLabel.trim().length >= 2
        ? body.shortLabel.trim().slice(0, 60)
        : null;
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
    const nextDescription = typeof body?.description === 'string' ? body.description.trim().slice(0, 500) : null;
    const nextTelegram =
      typeof body?.telegramHandle === 'string'
        ? body.telegramHandle.replace(/^@/, '').trim().slice(0, 60)
        : null;

    await c.env.DB.prepare(
      `UPDATE salons
       SET name = COALESCE(?, name),
           short_label = COALESCE(?, short_label),
           neighborhood = COALESCE(?, neighborhood),
           address = COALESCE(?, address),
           lat = COALESCE(?, lat),
           lng = COALESCE(?, lng),
           gender_target = COALESCE(?, gender_target),
           phone = COALESCE(?, phone),
           description = COALESCE(?, description),
           telegram_handle = COALESCE(?, telegram_handle),
           is_open = COALESCE(?, is_open),
           is_verified = COALESCE(?, is_verified),
           base_price = COALESCE(?, base_price),
           hours_label = COALESCE(?, hours_label),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        nextName,
        nextShortLabel,
        nextNeighborhood,
        nextAddress,
        validLat,
        validLng,
        nextGenderTarget,
        nextPhone,
        nextDescription,
        nextTelegram,
        typeof body?.isOpen === 'boolean' ? (body.isOpen ? 1 : 0) : null,
        typeof body?.isVerified === 'boolean' ? (body.isVerified ? 1 : 0) : null,
        typeof body?.basePrice === 'number' ? Math.max(0, Math.floor(body.basePrice)) : null,
        body?.hoursLabel ? String(body.hoursLabel) : null,
        ['pending', 'active', 'suspended'].includes(String(body?.status ?? '')) ? String(body?.status) : null,
        nowUtcIso(),
        existing.id
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_UPDATED',
      targetType: 'salons',
      targetId: existing.id,
    });

    return c.json({ ok: true });
  });

  // Archive / Restore Salon (non-destructive: hides from public listings, preserves bookings/orders/ledger)
  router.post('/salons/:id/archive', requirePermission('salons.archive', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const salon = await c.env.DB.prepare(
      `SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    )
      .bind(id, id)
      .first<{ id: string; name: string }>();

    if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE salons SET is_archived = 1, archived_at = ?, is_open = 0, updated_at = ? WHERE id = ?`
    )
      .bind(now, now, salon.id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_ARCHIVED',
      targetType: 'salons',
      targetId: salon.id,
      metadata: { name: salon.name },
    });

    return c.json({ ok: true, isArchived: true, archivedAt: now });
  });

  router.post('/salons/:id/restore', requirePermission('salons.archive', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const salon = await c.env.DB.prepare(
      `SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    )
      .bind(id, id)
      .first<{ id: string; name: string }>();

    if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE salons SET is_archived = 0, archived_at = NULL, updated_at = ? WHERE id = ?`
    )
      .bind(now, salon.id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_SALON_RESTORED',
      targetType: 'salons',
      targetId: salon.id,
      metadata: { name: salon.name },
    });

    return c.json({ ok: true, isArchived: false });
  });

  // Delete Salon (soft-delete removes from entire site & all panels; permanent delete allowed for Owner when no linked records exist)
  router.delete('/salons/:id', requirePermission('salons.archive', 'salons.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const requestedMode = c.req.query('mode') === 'permanent' ? 'permanent' : 'soft';

    if (requestedMode === 'permanent' && user.role !== 'owner') {
      return c.json(
        { error: 'owner_only', message: 'حذف دائمی کامل از پایگاه داده فقط برای مالک اصلی مجاز است.' },
        403
      );
    }

    const result = await deleteSalonSafely(c.env.DB, id, requestedMode);
    if (!result.ok) {
      return c.json(
        { error: result.code, message: result.message, ...(result.counts ? { counts: result.counts } : {}) },
        result.code === 'not_found' ? 404 : 409
      );
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: result.mode === 'permanent' ? 'ADMIN_SALON_DELETED_PERMANENT' : 'ADMIN_SALON_DELETED',
      targetType: 'salons',
      targetId: result.salonId,
      metadata: { name: result.salonName, mode: result.mode },
    });

    return c.json(result);
  });

  // Assign Salon Owner (links registered user as owner of salon)
  router.put(
    '/salons/:id/owner',
    requirePermission('salons.edit', 'salons.manage', 'barbers.assign'),
    async (c: AppContext) => {
      const actor = c.get('authUser')!;
      const id = c.req.param('id') ?? '';
      const body = await readJsonBody(c);
      const userId = String(body?.userId ?? '').trim();
      if (!userId) return c.json({ error: 'user_required', message: 'انتخاب کاربر الزامی است.' }, 400);

      const [salon, targetUser] = await Promise.all([
        c.env.DB.prepare(`SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
          .bind(id, id)
          .first<{ id: string; name: string }>(),
        c.env.DB.prepare(`SELECT id, full_name, role, is_active FROM users WHERE id = ? AND deleted_at IS NULL`)
          .bind(userId)
          .first<{ id: string; full_name: string; role: string; is_active: number }>(),
      ]);

      if (!salon) return c.json({ error: 'salon_not_found', message: 'آرایشگاه یافت نشد.' }, 404);
      if (!targetUser || targetUser.is_active !== 1) {
        return c.json({ error: 'user_not_found', message: 'کاربر معتبر و فعال یافت نشد.' }, 404);
      }

      const now = nowUtcIso();
      await c.env.DB.batch([
        c.env.DB.prepare(`UPDATE salons SET owner_user_id = ?, updated_at = ? WHERE id = ?`).bind(
          targetUser.id,
          now,
          salon.id
        ),
        c.env.DB.prepare(
          `INSERT INTO salon_memberships (id, salon_id, user_id, role, is_active, granted_by, created_at, updated_at)
           VALUES (?, ?, ?, 'salon_owner', 1, ?, ?, ?)
           ON CONFLICT (salon_id, user_id, role) DO UPDATE SET is_active = 1, granted_by = excluded.granted_by, updated_at = excluded.updated_at`
        ).bind(newUlid(), salon.id, targetUser.id, actor.id, now, now),
        c.env.DB.prepare(
          `UPDATE users
           SET role = CASE WHEN role = 'customer' THEN 'barber' ELSE role END,
               salon_id = COALESCE(salon_id, ?),
               updated_at = ?
           WHERE id = ?`
        ).bind(salon.id, now, targetUser.id),
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'salon_role_assigned', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          targetUser.id,
          'انتصاب مالکیت سالن',
          `مدیریت سالن «${salon.name}» به حساب شما متصل شد و اکنون می‌توانید وارد پنل سالن شوید.`,
          actor.id
        ),
      ]);

      await writeAuditLog(c, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: 'ADMIN_ASSIGNED_SALON_OWNER',
        targetType: 'salons',
        targetId: salon.id,
        metadata: { userId: targetUser.id, fullName: targetUser.full_name },
      });

      return c.json({ ok: true, ownerUserId: targetUser.id });
    }
  );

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
      const experienceYears = Math.max(0, Math.min(60, Math.floor(Number(body?.experienceYears ?? 3))));
      const requestedName = String(body?.displayName ?? body?.name ?? '').trim().slice(0, 80);

      const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
        .bind(id, id)
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'salon_not_found', message: 'آرایشگاه یافت نشد.' }, 404);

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

      const salon = await c.env.DB.prepare(`SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
        .bind(salonKey, salonKey)
        .first<{ id: string }>();
      if (!salon) return c.json({ error: 'salon_not_found' }, 404);

      const barberRow = await c.env.DB.prepare(
        `SELECT id, user_id FROM salon_barbers WHERE salon_id = ? AND (id = ? OR user_id = ?) AND deleted_at IS NULL`
      )
        .bind(salon.id, memberId, memberId)
        .first<{ id: string; user_id: string | null }>();

      const now = nowUtcIso();
      const stmts = [];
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

  // Dynamic Shiraz neighborhoods CRUD (Admin salons.manage / salons.edit & Owner)
  router.get('/neighborhoods', requirePermission('salons.view', 'salons.edit', 'salons.manage'), async (c: AppContext) => {
    const neighborhoods = await listNeighborhoods(c.env.DB, false);
    return c.json({ neighborhoods });
  });

  router.post('/neighborhoods', requirePermission('salons.edit', 'salons.manage'), async (c: AppContext) => {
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
    const cityType = body?.cityType === 'nearby_city' ? 'nearby_city' : 'shiraz_neighborhood';
    const normalized = normalizePersianNeighborhoodName(name);
    const id = `nh-${newUlid().toLowerCase().slice(-10)}`;
    const now = nowUtcIso();

    try {
      await c.env.DB.prepare(
        `INSERT INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, city_type, normalized_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      )
        .bind(id, name, coords.lat, coords.lng, sortOrder, cityType, normalized, now, now)
        .run();
    } catch {
      await c.env.DB.prepare(
        `INSERT INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
      )
        .bind(id, name, coords.lat, coords.lng, sortOrder, now, now)
        .run();
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'NEIGHBORHOOD_CREATED',
      targetType: 'shiraz_neighborhoods',
      targetId: id,
      metadata: { name, lat: coords.lat, lng: coords.lng, sortOrder, cityType },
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
          cityType,
        },
      },
      201
    );
  });

  router.patch('/neighborhoods/:id', requirePermission('salons.edit', 'salons.manage'), async (c: AppContext) => {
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

  router.delete('/neighborhoods/:id', requirePermission('salons.edit', 'salons.manage'), async (c: AppContext) => {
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.8, 0, 180000, 1, '۱۰:۰۰ تا ۲۲:۰۰', '۱۰ دقیقه • شیراز', 2.0, 1, 'active', 0, ?, ?)`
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
    await ensureProductCatalogEnhancements(c.env.DB);
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim();
    const category = String(body?.category ?? 'مراقبت مو و ریش').trim().slice(0, 80);
    const price = Math.max(10_000, Math.floor(Number(body?.price ?? 0)));
    const rawDiscount = body?.discountPrice !== undefined && body?.discountPrice !== null && body?.discountPrice !== ''
      ? Math.floor(Number(body.discountPrice))
      : null;
    const discountPrice = rawDiscount && rawDiscount > 0 && rawDiscount < price ? rawDiscount : null;
    const discountPercent = discountPrice ? Math.round(((price - discountPrice) / price) * 100) : 0;
    const requestedSku = typeof body?.sku === 'string' ? body.sku.trim().slice(0, 64) : '';
    const sku = requestedSku || (await generateNextProductSku(c.env.DB));
    const stockQty = Math.max(0, Math.floor(Number(body?.stockQty ?? 20)));
    const supplyType = body?.supplyType === 'partner' ? 'partner' : 'warehouse';
    const sellerSalonId = supplyType === 'partner' ? String(body?.sellerSalonId ?? '').trim() : null;
    const defaultCommRate = await getDefaultCommissionRate(c.env.DB);
    const hasExplicitComm =
      body?.commissionRate !== undefined &&
      body?.commissionRate !== null &&
      body?.commissionRate !== '' &&
      Number.isFinite(Number(body.commissionRate));
    const commRate =
      supplyType === 'warehouse'
        ? 0
        : hasExplicitComm
          ? Math.max(0, Math.min(50, Math.floor(Number(body.commissionRate))))
          : defaultCommRate;
    const searchKeywords = normalizeSearchKeywords(body?.searchKeywords);

    if (name.length < 2) return c.json({ error: 'invalid_name', message: 'نام محصول معتبر نیست.' }, 400);

    let sellerName = 'انبار مرکزی آرایشگاه‌یار';
    let resolvedSalonId: string | null = null;
    if (supplyType === 'partner') {
      const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE id = ? OR slug = ?`)
        .bind(sellerSalonId ?? '', sellerSalonId ?? '')
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'seller_salon_not_found', message: 'سالن فروشنده پیدا نشد.' }, 404);
      resolvedSalonId = salon.id;
      sellerName = salon.name;
    }

    // Ensure category is registered in product_categories
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 100, 1, ?, ?)`
    )
      .bind(`cat-${newUlid().toLowerCase().slice(-8)}`, category, category, now, now)
      .run();

    const id = newUlid();
    const slug = `${supplyType}-${id.toLowerCase().slice(-8)}`;
    await c.env.DB.prepare(
      `INSERT INTO products (
        id, slug, sku, name, category, price, discount_price, discount_percent,
        supply_type, commission_rate, seller_salon_id, seller_name, description, search_keywords, stock_qty, popularity, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 50, 1)`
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
        supplyType,
        commRate,
        resolvedSalonId,
        sellerName,
        String(body?.description ?? `${name} عرضه‌شده توسط ${sellerName}`),
        searchKeywords,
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

    return c.json({ id, slug, sku, commissionRate: commRate, searchKeywords }, 201);
  });

  router.patch('/products/:id', requirePermission('products.edit'), async (c: AppContext) => {
    await ensureProductCatalogEnhancements(c.env.DB);
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const prod = await c.env.DB.prepare(`SELECT id, price, supply_type FROM products WHERE id = ? OR slug = ?`)
      .bind(id, id)
      .first<{ id: string; price: number; supply_type: string }>();
    if (!prod) return c.json({ error: 'not_found' }, 404);

    const nextPrice =
      typeof body?.price === 'number' && Number.isFinite(body.price)
        ? Math.max(1000, Math.floor(body.price))
        : null;
    const effectivePrice = nextPrice ?? Number(prod.price);

    let nextDiscountPrice: number | null = null;
    let nextDiscountPercent = 0;
    const hasDiscountField = body?.discountPrice !== undefined;
    if (hasDiscountField) {
      const rawDisc = Number(body?.discountPrice);
      if (Number.isFinite(rawDisc) && rawDisc > 0 && rawDisc < effectivePrice) {
        nextDiscountPrice = Math.floor(rawDisc);
        nextDiscountPercent = Math.round(((effectivePrice - nextDiscountPrice) / effectivePrice) * 100);
      }
    }

    const nextComm =
      prod.supply_type === 'warehouse'
        ? 0
        : typeof body?.commissionRate === 'number'
          ? Math.max(0, Math.min(50, Math.floor(body.commissionRate)))
          : null;

    const nextCategory =
      typeof body?.category === 'string' && body.category.trim().length >= 2
        ? body.category.trim().slice(0, 80)
        : null;
    const nextDescription =
      typeof body?.description === 'string'
        ? body.description.trim().slice(0, 2000)
        : null;
    const hasSearchKeywords = body?.searchKeywords !== undefined;
    const nextSearchKeywords = hasSearchKeywords ? normalizeSearchKeywords(body?.searchKeywords) : null;

    if (nextCategory) {
      const now = nowUtcIso();
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 100, 1, ?, ?)`
      )
        .bind(`cat-${newUlid().toLowerCase().slice(-8)}`, nextCategory, nextCategory, now, now)
        .run();
    }

    if (hasDiscountField) {
      await c.env.DB.prepare(
        `UPDATE products
         SET name = COALESCE(?, name),
             category = COALESCE(?, category),
             description = COALESCE(?, description),
             search_keywords = CASE WHEN ? = 1 THEN ? ELSE search_keywords END,
             sku = COALESCE(?, sku),
             price = COALESCE(?, price),
             discount_price = ?,
             discount_percent = ?,
             stock_qty = COALESCE(?, stock_qty),
             commission_rate = COALESCE(?, commission_rate),
             is_active = COALESCE(?, is_active),
             updated_at = ?
         WHERE id = ?`
      )
        .bind(
          typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null,
          nextCategory,
          nextDescription,
          hasSearchKeywords ? 1 : 0,
          nextSearchKeywords ?? '',
          typeof body?.sku === 'string' && body.sku.trim() ? body.sku.trim().slice(0, 64) : null,
          nextPrice,
          nextDiscountPrice,
          nextDiscountPercent,
          typeof body?.stockQty === 'number' ? Math.max(0, Math.floor(body.stockQty)) : null,
          nextComm,
          typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
          nowUtcIso(),
          prod.id
        )
        .run();
    } else {
      await c.env.DB.prepare(
        `UPDATE products
         SET name = COALESCE(?, name),
             category = COALESCE(?, category),
             description = COALESCE(?, description),
             search_keywords = CASE WHEN ? = 1 THEN ? ELSE search_keywords END,
             sku = COALESCE(?, sku),
             price = COALESCE(?, price),
             stock_qty = COALESCE(?, stock_qty),
             commission_rate = COALESCE(?, commission_rate),
             is_active = COALESCE(?, is_active),
             updated_at = ?
         WHERE id = ?`
      )
        .bind(
          typeof body?.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null,
          nextCategory,
          nextDescription,
          hasSearchKeywords ? 1 : 0,
          nextSearchKeywords ?? '',
          typeof body?.sku === 'string' && body.sku.trim() ? body.sku.trim().slice(0, 64) : null,
          nextPrice,
          typeof body?.stockQty === 'number' ? Math.max(0, Math.floor(body.stockQty)) : null,
          nextComm,
          typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
          nowUtcIso(),
          prod.id
        )
        .run();
    }

    return c.json({ ok: true });
  });

  // Store Product Categories CRUD
  router.get('/store/categories', requireAnyAdminPermission(), async (c: AppContext) => {
    const categories = await listProductCategories(c.env.DB, false);
    return c.json({ categories });
  });

  router.post('/store/categories', requirePermission('products.create'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim().slice(0, 80);
    const shortLabel = String(body?.shortLabel ?? name).trim().slice(0, 80) || name;
    const sortOrder = Number.isFinite(Number(body?.sortOrder))
      ? Math.max(0, Math.min(9999, Math.floor(Number(body?.sortOrder))))
      : 70;

    if (name.length < 2) {
      return c.json({ error: 'invalid_name', message: 'نام دسته‌بندی باید حداقل ۲ حرف باشد.' }, 400);
    }

    const exists = await c.env.DB.prepare(
      `SELECT id FROM product_categories WHERE name = ?`
    )
      .bind(name)
      .first<{ id: string }>();
    if (exists) {
      return c.json({ error: 'duplicate_category', message: 'این دسته‌بندی قبلاً ثبت شده است.' }, 409);
    }

    const id = `cat-${newUlid().toLowerCase().slice(-8)}`;
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(id, name, shortLabel, sortOrder, now, now)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_CATEGORY_CREATED',
      targetType: 'product_categories',
      targetId: id,
      metadata: { name },
    });

    return c.json({ ok: true, id, name, shortLabel, sortOrder }, 201);
  });

  router.patch('/store/categories/:id', requirePermission('products.edit'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const id = c.req.param('id') ?? '';
    const existing = await c.env.DB.prepare(
      `SELECT id, name, short_label, sort_order, is_active FROM product_categories WHERE id = ?`
    )
      .bind(id)
      .first<{ id: string; name: string; short_label: string; sort_order: number; is_active: number }>();

    if (!existing) {
      return c.json({ error: 'not_found', message: 'دسته‌بندی مورد نظر پیدا نشد.' }, 404);
    }

    const body = await readJsonBody(c);
    const nextName =
      typeof body?.name === 'string' && body.name.trim().length >= 2
        ? body.name.trim().slice(0, 80)
        : existing.name;
    const nextShortLabel =
      typeof body?.shortLabel === 'string' && body.shortLabel.trim().length >= 2
        ? body.shortLabel.trim().slice(0, 80)
        : nextName === existing.name
          ? existing.short_label
          : nextName;
    const nextSortOrder =
      body?.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
        ? Math.max(0, Math.min(9999, Math.floor(Number(body.sortOrder))))
        : existing.sort_order;
    const nextActive =
      typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.is_active;

    if (nextName !== existing.name) {
      const conflict = await c.env.DB.prepare(
        `SELECT id FROM product_categories WHERE name = ? AND id != ?`
      )
        .bind(nextName, existing.id)
        .first<{ id: string }>();
      if (conflict) {
        return c.json({ error: 'duplicate_category', message: 'دسته‌بندی دیگری با این نام وجود دارد.' }, 409);
      }
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE product_categories SET name = ?, short_label = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`
      ).bind(nextName, nextShortLabel, nextSortOrder, nextActive, now, existing.id),
    ];

    if (nextName !== existing.name) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET category = ?, updated_at = ? WHERE category = ?`
        ).bind(nextName, now, existing.name)
      );
    }

    await c.env.DB.batch(stmts);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_CATEGORY_UPDATED',
      targetType: 'product_categories',
      targetId: existing.id,
      metadata: { oldName: existing.name, newName: nextName, isActive: nextActive === 1 },
    });

    return c.json({ ok: true });
  });

  router.delete('/store/categories/:id', requirePermission('products.delete'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const id = c.req.param('id') ?? '';
    const reassignTo = (c.req.query('reassignTo') || '').trim().slice(0, 80);

    const existing = await c.env.DB.prepare(
      `SELECT id, name FROM product_categories WHERE id = ?`
    )
      .bind(id)
      .first<{ id: string; name: string }>();
    if (!existing) {
      return c.json({ error: 'not_found', message: 'دسته‌بندی مورد نظر پیدا نشد.' }, 404);
    }

    const countRow = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM products WHERE category = ? AND deleted_at IS NULL`
    )
      .bind(existing.name)
      .first<{ cnt: number }>();
    const productCount = Number(countRow?.cnt ?? 0);

    if (productCount > 0 && !reassignTo) {
      return c.json(
        {
          error: 'category_in_use',
          productCount,
          message: `این دسته‌بندی دارای ${productCount} محصول فعال است. ابتدا یک دسته‌بندی جایگزین انتخاب کنید.`,
        },
        409
      );
    }

    const now = nowUtcIso();
    const stmts = [];
    if (productCount > 0 && reassignTo) {
      if (reassignTo === existing.name) {
        return c.json({ error: 'invalid_reassign', message: 'دسته‌بندی جایگزین نباید با همین دسته یکسان باشد.' }, 400);
      }
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET category = ?, updated_at = ? WHERE category = ? AND deleted_at IS NULL`
        ).bind(reassignTo, now, existing.name)
      );
    }
    stmts.push(c.env.DB.prepare(`DELETE FROM product_categories WHERE id = ?`).bind(existing.id));
    await c.env.DB.batch(stmts);

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_CATEGORY_DELETED',
      targetType: 'product_categories',
      targetId: existing.id,
      metadata: { name: existing.name, reassignedTo: reassignTo || null, movedProducts: productCount },
    });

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

  // Orders management with full lifecycle state machine & stock restoration on cancel
  router.patch('/orders/:id/status', requirePermission('orders.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const nextStage = String(body?.status ?? '') as OrderStage;
    if (!VALID_ORDER_STAGES.includes(nextStage)) {
      return c.json({ error: 'invalid_status', message: 'وضعیت انتخاب‌شده برای سفارش معتبر نیست.' }, 400);
    }

    const order = await c.env.DB.prepare(
      `SELECT id, order_code, product_id, quantity, customer_user_id,
              COALESCE(NULLIF(fulfillment_stage, ''), status) AS current_stage,
              status_history_json
       FROM store_orders WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{
        id: string;
        order_code: string;
        product_id: string;
        quantity: number;
        customer_user_id: string | null;
        current_stage: OrderStage;
        status_history_json: string;
      }>();

    if (!order) return c.json({ error: 'not_found', message: 'سفارش یافت نشد.' }, 404);

    if (order.current_stage === 'canceled' || order.current_stage === 'delivered') {
      if (order.current_stage !== nextStage) {
        return c.json(
          { error: 'invalid_transition', message: 'سفارش تحویل‌شده یا لغوشده قابل بازگشت به وضعیت دیگر نیست.' },
          400
        );
      }
    }

    const trackingNote = body?.trackingNote !== undefined ? String(body.trackingNote).trim() : null;
    const trackingCodePost = body?.trackingCodePost !== undefined ? String(body.trackingCodePost).trim().slice(0, 64) : null;
    const rejectionReason = body?.rejectionReason !== undefined ? String(body.rejectionReason).trim().slice(0, 240) : null;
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
         WHERE id = ?`
      ).bind(
        dbStatus,
        nextStage,
        trackingNote,
        trackingCodePost,
        rejectionReason,
        JSON.stringify(history),
        now,
        order.id
      ),
    ];

    if (nextStage === 'canceled' && order.current_stage !== 'canceled') {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ?`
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
          'تغییر وضعیت سفارش',
          `وضعیت سفارش ${order.order_code} به «${ORDER_STAGE_LABELS_FA[nextStage]}» تغییر یافت.${trackingCodePost ? ` کد رهگیری پستی: ${trackingCodePost}` : ''}`,
          user.id
        )
      );
    }

    await c.env.DB.batch(stmts);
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
      action: 'ADMIN_ORDER_STATUS',
      targetType: 'store_orders',
      targetId: order.id,
      metadata: { from: order.current_stage, to: nextStage, trackingCodePost },
    });

    return c.json({ ok: true, status: nextStage });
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

  // Users status toggle (Admins cannot toggle Owner!)
  router.patch('/users/:id/toggle-active', requirePermission('users.manage', 'customers.manage'), async (c: AppContext) => {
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

  // Site settings & full appearance controls
  router.put('/settings', requirePermission('settings.manage', 'commissions.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const now = nowUtcIso();

    const canSettings = hasPerm(user, 'settings.manage');
    const appearanceJson =
      canSettings && body?.appearance !== undefined
        ? JSON.stringify(normalizeAppearanceInput(body.appearance))
        : null;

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
           appearance_json = COALESCE(?, appearance_json),
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(
        canSettings && body?.platformName ? String(body.platformName).trim().slice(0, 100) : null,
        canSettings && body?.cityLabel ? String(body.cityLabel).trim().slice(0, 100) : null,
        canSettings && body?.supportTelegram !== undefined
          ? sanitizeOptionalSocialUrl(body.supportTelegram, 'https://t.me')
          : null,
        canSettings && body?.storeBotHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.storeBotHandle, 'https://t.me') ||
            'https://t.me/ArayeshgahyarStoreBot'
          : null,
        canSettings && body?.instagramHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.instagramHandle, 'https://instagram.com')
          : null,
        canSettings && body?.baleHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.baleHandle, 'https://ble.ir')
          : null,
        canSettings && body?.eitaaHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.eitaaHandle, 'https://eitaa.com')
          : null,
        canSettings && body?.rubikaHandle !== undefined
          ? sanitizeOptionalSocialUrl(body.rubikaHandle, 'https://rubika.ir')
          : null,
        canSettings && typeof body?.freeRegistrationActive === 'boolean'
          ? body.freeRegistrationActive
            ? 1
            : 0
          : null,
        canSettings && body?.womenSectionNotice !== undefined
          ? String(body.womenSectionNotice).trim().slice(0, 200)
          : null,
        canSettings && body?.announcementText !== undefined
          ? String(body.announcementText).trim().slice(0, 300)
          : null,
        canSettings && typeof body?.showAnnouncement === 'boolean'
          ? body.showAnnouncement
            ? 1
            : 0
          : null,
        typeof body?.defaultCommissionRate === 'number'
          ? Math.max(0, Math.min(50, Math.floor(body.defaultCommissionRate)))
          : null,
        appearanceJson,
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
      metadata: { updatedAppearance: Boolean(appearanceJson) },
    });

    return c.json({ ok: true });
  });

  // Reset full site appearance & site logo to factory defaults
  router.delete('/settings/appearance', requirePermission('settings.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const now = nowUtcIso();
    const prevAssets = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider FROM site_branding_assets WHERE asset_role = 'site_logo' AND deleted_at IS NULL`
    ).all<{ id: string; storage_key: string; storage_provider: string }>();

    await c.env.DB.prepare(
      `UPDATE site_settings
       SET appearance_json = '{}',
           site_logo_url = '',
           updated_at = ?,
           updated_by = ?
       WHERE id = 'default'`
    )
      .bind(now, user.id)
      .run();

    for (const prev of prevAssets.results) {
      await c.env.DB.prepare(`UPDATE site_branding_assets SET deleted_at = ? WHERE id = ?`)
        .bind(now, prev.id)
        .run();
      if (prev.storage_provider === 'r2' && c.env.R2) {
        await c.env.R2.delete?.(prev.storage_key);
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SITE_APPEARANCE_RESET',
      targetType: 'site_settings',
      targetId: 'default',
    });

    return c.json({ ok: true, appearance: DEFAULT_SITE_APPEARANCE, siteLogoUrl: '' });
  });

  // Page availability & site maintenance mode controls
  router.put('/page-controls', requirePermission('pages.manage', 'settings.manage'), async (c: AppContext) => {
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
