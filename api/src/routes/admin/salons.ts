import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import { deleteSalonSafely } from '../../db/salonDeletion';
import {
  createSalonClaimCode,
  listSalonClaimCodes,
  revokeSalonClaimCode,
} from '../../db/salonClaim';
import {
  readJsonBody,
  requirePermission,
  writeAuditLog,
} from '../../security';
import type { AppContext } from '../../types';
import { hasPerm } from './shared';
import type { AdminRouter } from './shared';

export function registerAdminSalonRoutes(router: AdminRouter): void {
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
    const basePriceRaw = Number(body?.basePrice ?? 180000);
    const basePrice = Number.isFinite(basePriceRaw) ? Math.max(0, Math.min(10_000_000_000, Math.floor(basePriceRaw))) : 180000;
    const hoursLabel = String(body?.hoursLabel ?? '۱۰:۰۰ تا ۲۲:۰۰').trim();
    const telegramHandle = String(body?.telegramHandle ?? 'arayeshgahyar').replace(/^@/, '').trim();
    const phone = String(body?.phone ?? '').trim().slice(0, 30);
    const description = String(body?.description ?? '').trim().slice(0, 500);
    const isVerified =
      body?.isVerified === true && (hasPerm(user, 'salons.verify') || hasPerm(user, 'salons.manage')) ? 1 : 0;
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

    // Assigning a salon owner / issuing claim codes is salons.manage-only;
    // salons.create alone must not self-assign ownership.
    if ((ownerUserId || body?.generateClaimCode !== false) && !hasPerm(user, 'salons.manage')) {
      if (ownerUserId) {
        return c.json({ error: 'forbidden', message: 'تعیین مالک سالن فقط با مجوز مدیریت سالن‌ها ممکن است.' }, 403);
      }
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 1, ?, '۱۰ دقیقه • شیراز', 2.0, ?, 'active', 0, ?, ?)`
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
    if (!validOwnerId && body?.generateClaimCode !== false && hasPerm(user, 'salons.manage')) {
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
    requirePermission('salons.manage'),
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
    requirePermission('salons.manage'),
    async (c: AppContext) => {
      const user = c.get('authUser')!;
      const id = c.req.param('id') ?? '';
      const body = await readJsonBody(c);

      const salon = await c.env.DB.prepare(
        `SELECT id, name, owner_user_id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
      )
        .bind(id, id)
        .first<{ id: string; name: string; owner_user_id: string | null }>();
      if (!salon) return c.json({ error: 'not_found', message: 'آرایشگاه یافت نشد.' }, 404);
      if (salon.owner_user_id) {
        return c.json(
          { error: 'already_owned', message: 'این سالن مالک دارد؛ برای انتقال مالکیت از گزینه انتصاب مالک استفاده کنید.' },
          409
        );
      }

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
    requirePermission('salons.manage'),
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
    requirePermission('salons.manage'),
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
          `UPDATE salon_memberships SET is_active = 0, updated_at = ?
            WHERE salon_id = ? AND role = 'salon_owner' AND user_id != ?`
        ).bind(now, salon.id, targetUser.id),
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
}
