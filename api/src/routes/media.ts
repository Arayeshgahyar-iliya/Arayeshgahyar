import { Hono } from 'hono';
import { sha256Hex } from '../auth';
import { newUlid, nowUtcIso } from '../db/client';
import { getUserSalonMemberships } from '../db/salonAccess';
import {
  ALLOWED_MEDIA_MIMES,
  MAX_MEDIA_BYTES,
  MEDIA_ENTITY_TYPES,
  extractImageDimensions,
  readBrandingAssetBytes,
  readPublicMediaAssetBytes,
  stripImageMetadata,
  sanitizeAvatarImage,
  MAX_AVATAR_BYTES,
  storeBrandingAsset,
  storePublicMediaAsset,
  type MediaEntityType,
} from '../media';
import {
  checkRateLimit,
  getClientIp,
  hasEffectivePermission,
  readJsonBody,
  requireAuth,
  requireOwner,
  requirePermission,
  writeAuditLog,
} from '../security';
import type { AppContext, AppVariables, AuthUser, Env } from '../types';

function mediaServeUrl(id: string, filename?: string): string {
  const clean = (filename || 'image').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 48) || 'image';
  return `/api/v1/media/${id}/${clean}`;
}

async function authorizeMediaMutation(
  c: AppContext,
  user: AuthUser,
  entityType: MediaEntityType,
  entityId: string
): Promise<{ ok: boolean; resolvedEntityId: string }> {
  if (user.role === 'owner') {
    return { ok: true, resolvedEntityId: entityId };
  }

  if (entityType === 'user_avatar') {
    if (user.id === entityId) return { ok: true, resolvedEntityId: entityId };
    if (hasEffectivePermission(user, 'customers.manage') || hasEffectivePermission(user, 'users.manage')) {
      return { ok: true, resolvedEntityId: entityId };
    }
    return { ok: false, resolvedEntityId: entityId };
  }

  const memberships = user.salon_memberships ?? (await getUserSalonMemberships(c.env.DB, user.id));

  if (entityType === 'salon_logo' || entityType === 'salon_cover' || entityType === 'salon_gallery') {
    const salon = await c.env.DB.prepare(`SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
      .bind(entityId, entityId)
      .first<{ id: string }>();
    if (!salon) return { ok: false, resolvedEntityId: entityId };

    if (
      user.role === 'admin' &&
      (hasEffectivePermission(user, 'salons.edit') || hasEffectivePermission(user, 'salons.manage'))
    ) {
      return { ok: true, resolvedEntityId: salon.id };
    }
    const mem = memberships.find((m) => m.salonId === salon.id);
    if (mem && (mem.roles.includes('salon_owner') || mem.roles.includes('salon_manager'))) {
      return { ok: true, resolvedEntityId: salon.id };
    }
    return { ok: false, resolvedEntityId: salon.id };
  }

  if (entityType === 'barber_avatar') {
    const barber = await c.env.DB.prepare(
      `SELECT id, salon_id, user_id FROM salon_barbers WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(entityId)
      .first<{ id: string; salon_id: string; user_id: string | null }>();
    if (!barber) return { ok: false, resolvedEntityId: entityId };

    if (barber.user_id === user.id) return { ok: true, resolvedEntityId: barber.id };
    if (
      user.role === 'admin' &&
      (hasEffectivePermission(user, 'barbers.manage') ||
        hasEffectivePermission(user, 'salons.edit') ||
        hasEffectivePermission(user, 'salons.manage'))
    ) {
      return { ok: true, resolvedEntityId: barber.id };
    }
    const mem = memberships.find((m) => m.salonId === barber.salon_id);
    if (mem && (mem.roles.includes('salon_owner') || mem.roles.includes('salon_manager'))) {
      return { ok: true, resolvedEntityId: barber.id };
    }
    return { ok: false, resolvedEntityId: barber.id };
  }

  if (entityType === 'service_image') {
    const svc = await c.env.DB.prepare(
      `SELECT id, salon_id FROM salon_services WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(entityId)
      .first<{ id: string; salon_id: string }>();
    if (!svc) return { ok: false, resolvedEntityId: entityId };

    if (
      user.role === 'admin' &&
      (hasEffectivePermission(user, 'salons.edit') || hasEffectivePermission(user, 'salons.manage'))
    ) {
      return { ok: true, resolvedEntityId: svc.id };
    }
    const mem = memberships.find((m) => m.salonId === svc.salon_id);
    if (mem && (mem.roles.includes('salon_owner') || mem.roles.includes('salon_manager'))) {
      return { ok: true, resolvedEntityId: svc.id };
    }
    return { ok: false, resolvedEntityId: svc.id };
  }

  if (entityType === 'product_cover' || entityType === 'product_cover_card' || entityType === 'product_gallery') {
    const prod = await c.env.DB.prepare(
      `SELECT id, seller_salon_id FROM products WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    )
      .bind(entityId, entityId)
      .first<{ id: string; seller_salon_id: string | null }>();
    if (!prod) return { ok: false, resolvedEntityId: entityId };

    if (
      user.role === 'admin' &&
      (hasEffectivePermission(user, 'products.create') || hasEffectivePermission(user, 'products.edit'))
    ) {
      return { ok: true, resolvedEntityId: prod.id };
    }
    if (prod.seller_salon_id) {
      const mem = memberships.find((m) => m.salonId === prod.seller_salon_id);
      if (
        mem &&
        (mem.roles.includes('salon_owner') ||
          mem.roles.includes('salon_manager') ||
          mem.roles.includes('seller'))
      ) {
        return { ok: true, resolvedEntityId: prod.id };
      }
    }
    return { ok: false, resolvedEntityId: prod.id };
  }

  return { ok: false, resolvedEntityId: entityId };
}

async function syncEntityImageOnUpload(
  c: AppContext,
  params: {
    entityType: MediaEntityType;
    entityId: string;
    mediaId: string;
    url: string;
    altText: string;
    sortOrder: number;
  }
) {
  const now = nowUtcIso();
  switch (params.entityType) {
    case 'salon_cover':
      await c.env.DB.prepare(`UPDATE salons SET cover_image_key = ?, updated_at = ? WHERE id = ?`)
        .bind(params.url, now, params.entityId)
        .run();
      break;
    case 'salon_logo':
      await c.env.DB.prepare(`UPDATE salons SET logo_image_key = ?, updated_at = ? WHERE id = ?`)
        .bind(params.url, now, params.entityId)
        .run();
      break;
    case 'salon_gallery':
      await c.env.DB.prepare(
        `INSERT INTO salon_gallery (id, salon_id, image_key, alt_text, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(params.mediaId, params.entityId, params.url, params.altText || 'تصویر گالری سالن', params.sortOrder, now)
        .run();
      break;
    case 'barber_avatar':
      await c.env.DB.prepare(`UPDATE salon_barbers SET avatar_image_key = ?, updated_at = ? WHERE id = ?`)
        .bind(params.url, now, params.entityId)
        .run();
      break;
    case 'service_image':
      await c.env.DB.prepare(`UPDATE salon_services SET image_key = ?, updated_at = ? WHERE id = ?`)
        .bind(params.url, now, params.entityId)
        .run();
      break;
    case 'product_cover':
      await c.env.DB.prepare(`UPDATE products SET cover_image_key = ?, updated_at = ? WHERE id = ?`)
        .bind(params.url, now, params.entityId)
        .run();
      break;
    case 'product_cover_card':
      await c.env.DB.prepare(`UPDATE products SET card_image_key = ?, updated_at = ? WHERE id = ?`)
        .bind(params.url, now, params.entityId)
        .run();
      break;
    case 'product_gallery':
      await c.env.DB.prepare(
        `INSERT INTO product_gallery (id, product_id, image_key, alt_text, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(params.mediaId, params.entityId, params.url, params.altText || 'تصویر گالری محصول', params.sortOrder, now)
        .run();
      break;
    case 'user_avatar':
      await c.env.DB.prepare(`UPDATE users SET avatar_media_id = ?, avatar_url = ?, updated_at = ? WHERE id = ?`)
        .bind(params.mediaId, params.url, now, params.entityId)
        .run();
      break;
  }
}

export function buildMediaRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();


  const focal = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  async function productImageAuth(c: AppContext, rawId: string) {
    const user = c.get('authUser');
    if (!user) return null;
    const prod = await c.env.DB.prepare(
      `SELECT id, name, cover_image_key, cover_focal_x, cover_focal_y, cover_zoom
         FROM products WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    ).bind(rawId, rawId).first<Record<string, unknown>>();
    if (!prod) return null;
    const authz = await authorizeMediaMutation(c, user, 'product_cover', String(prod.id));
    return authz.ok ? prod : null;
  }
  router.get('/product-images/:id', requireAuth(), async (c: AppContext) => {
    const prod = await productImageAuth(c, c.req.param('id') ?? '');
    if (!prod) return c.json({ error: 'forbidden_or_not_found' }, 403);
    const gallery = await c.env.DB.prepare(
      `SELECT id, image_key, alt_text, focal_x, focal_y, zoom FROM product_gallery
        WHERE product_id = ? AND deleted_at IS NULL ORDER BY sort_order, created_at`
    ).bind(String(prod.id)).all<Record<string, unknown>>();
    return c.json({
      cover: { src: String(prod.cover_image_key || ''), focal: { x: Number(prod.cover_focal_x ?? 50), y: Number(prod.cover_focal_y ?? 50), zoom: Number(prod.cover_zoom ?? 1) } },
      gallery: gallery.results.map((g) => ({ id: String(g.id), src: String(g.image_key), alt: String(g.alt_text),
        focal: { x: Number(g.focal_x ?? 50), y: Number(g.focal_y ?? 50), zoom: Number(g.zoom ?? 1) } })),
    });
  });
  router.patch('/product-images/:id', requireAuth(), async (c: AppContext) => {
    const prod = await productImageAuth(c, c.req.param('id') ?? '');
    if (!prod) return c.json({ error: 'forbidden_or_not_found' }, 403);
    const body = await readJsonBody(c);
    const cover = (body?.cover ?? {}) as Record<string, unknown>;
    const stmts = [c.env.DB.prepare(
      `UPDATE products SET cover_focal_x = ?, cover_focal_y = ?, cover_zoom = ?, updated_at = ? WHERE id = ?`
    ).bind(focal(cover.x, 50, 0, 100), focal(cover.y, 50, 0, 100), focal(cover.zoom, 1, 0.5, 2.2), nowUtcIso(), String(prod.id))];
    if (Array.isArray(body?.gallery)) {
      for (const item of body.gallery.slice(0, 12)) {
        if (!item || typeof item !== 'object') continue;
        const g = item as Record<string, unknown>;
        stmts.push(c.env.DB.prepare(
          `UPDATE product_gallery SET focal_x = ?, focal_y = ?, zoom = ? WHERE id = ? AND product_id = ? AND deleted_at IS NULL`
        ).bind(focal(g.x, 50, 0, 100), focal(g.y, 50, 0, 100), focal(g.zoom, 1, 0.5, 2.2), String(g.id ?? ''), String(prod.id)));
      }
    }
    await c.env.DB.batch(stmts);
    await writeAuditLog(c, { actorUserId: c.get('authUser')!.id, actorRole: c.get('authUser')!.role,
      action: 'PRODUCT_IMAGE_FOCAL_UPDATED', targetType: 'products', targetId: String(prod.id) }).catch(() => undefined);
    return c.json({ ok: true });
  });

  // List media items attached to an entity
  router.get('/entity/:entityType/:entityId', async (c: AppContext) => {
    const entityType = c.req.param('entityType') ?? '';
    const entityId = c.req.param('entityId') ?? '';
    if (!(MEDIA_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      return c.json({ error: 'invalid_entity_type', message: 'نوع رسانه معتبر نیست.' }, 400);
    }
    if (entityType === 'user_avatar') {
      const user = c.get('authUser');
      if (!user) return c.json({ error: 'unauthorized' }, 401);
      const authz = await authorizeMediaMutation(c, user, 'user_avatar', entityId);
      if (!authz.ok) return c.json({ error: 'forbidden' }, 403);
    }

    const rows = await c.env.DB.prepare(
      `SELECT id, entity_type, entity_id, mime_type, size_bytes, width, height, original_filename, alt_text, sort_order, created_at
       FROM media_assets
       WHERE entity_type = ? AND entity_id = ? AND deleted_at IS NULL
       ORDER BY sort_order ASC, created_at DESC`
    )
      .bind(entityType, entityId)
      .all<{
        id: string;
        entity_type: string;
        entity_id: string;
        mime_type: string;
        size_bytes: number;
        width: number;
        height: number;
        original_filename: string;
        alt_text: string;
        sort_order: number;
        created_at: string;
      }>();

    return c.json({
      items: rows.results.map((r) => ({
        id: r.id,
        url: mediaServeUrl(r.id, `image.${r.mime_type === 'image/png' ? 'png' : r.mime_type === 'image/webp' ? 'webp' : 'jpg'}`),
        entityType: r.entity_type,
        entityId: r.entity_id,
        mimeType: r.mime_type,
        sizeBytes: r.size_bytes,
        width: r.width,
        height: r.height,
        altText: r.alt_text,
        sortOrder: r.sort_order,
        createdAt: r.created_at,
      })),
    });
  });

  // Authenticated upload endpoint with magic-byte & dimension validation
  router.post('/upload', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'media_upload', `${user.id}:${getClientIp(c)}`, 40, 3600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد آپلود تصویر بیش از حد مجاز است.' }, 429);
    }

    const formData = await c.req.formData();
    const entityTypeRaw = String(formData.get('entityType') ?? '').trim();
    const entityIdRaw = String(formData.get('entityId') ?? '').trim();
    const altText = String(formData.get('altText') ?? '').trim().slice(0, 140);
    const sortOrderInput = Number(formData.get('sortOrder') ?? 0);
    const sortOrder = Number.isFinite(sortOrderInput) ? Math.max(0, Math.floor(sortOrderInput)) : 0;

    if (!(MEDIA_ENTITY_TYPES as readonly string[]).includes(entityTypeRaw) || !entityIdRaw) {
      return c.json({ error: 'invalid_entity', message: 'شناسه یا نوع موجودیت نامعتبر است.' }, 400);
    }
    const entityType = entityTypeRaw as MediaEntityType;

    const authz = await authorizeMediaMutation(c, user, entityType, entityIdRaw);
    if (!authz.ok) {
      return c.json({ error: 'forbidden', message: 'شما مجوز بارگذاری تصویر برای این بخش را ندارید.' }, 403);
    }

    const file = formData.get('file');
    if (!(file instanceof File)) {
      return c.json({ error: 'missing_file', message: 'فایل تصویر ارسال نشد.' }, 400);
    }
    const isAvatar = entityType === 'user_avatar' || entityType === 'barber_avatar';
    if (isAvatar) {
      // Stricter profile-photo gate on every request: authorization was
      // already checked above; now content, size, dimensions, metadata,
      // random name, anti-spam and old-avatar replacement.
      if (!(await checkRateLimit(c, 'avatar_upload', `${user.id}:${getClientIp(c)}`, 5, 3600))) {
        return c.json({ error: 'rate_limited', message: 'تعداد تغییر عکس پروفایل زیاد است؛ کمی بعد دوباره تلاش کنید.' }, 429);
      }
      if (file.size <= 0 || file.size > MAX_AVATAR_BYTES) {
        return c.json({ error: 'invalid_file_size', message: 'حجم عکس پروفایل باید حداکثر ۲ مگابایت باشد.' }, 400);
      }
      const sanitized = sanitizeAvatarImage(new Uint8Array(await file.arrayBuffer()));
      if (!sanitized) {
        return c.json({ error: 'invalid_avatar', message: 'فقط عکس واقعی JPG، PNG یا WebP با ابعاد مناسب پروفایل پذیرفته می‌شود؛ فایل جعلی یا چسبانده‌شده رد شد.' }, 400);
      }
      const digest = await sha256Hex(sanitized.bytes.buffer as ArrayBuffer);
      const mediaId = newUlid();
      const storageKey = `avatars/${mediaId}/${sanitized.filename}`;
      const previous = await c.env.DB.prepare(
        `SELECT id, storage_key, storage_provider FROM media_assets
          WHERE entity_type = ? AND entity_id = ? AND deleted_at IS NULL`
      ).bind(entityType, authz.resolvedEntityId)
        .all<{ id: string; storage_key: string; storage_provider: string }>();
      const storageProvider = await storePublicMediaAsset(c.env, {
        mediaId, storageKey, entityType, entityId: authz.resolvedEntityId,
        mimeType: sanitized.mime, sizeBytes: sanitized.bytes.length,
        width: sanitized.width, height: sanitized.height, sha256: digest,
        originalFilename: sanitized.filename, altText: altText || 'عکس پروفایل',
        sortOrder: 0, uploadedBy: user.id, bytes: sanitized.bytes,
      });
      const url = mediaServeUrl(mediaId, sanitized.filename);
      await syncEntityImageOnUpload(c, {
        entityType, entityId: authz.resolvedEntityId, mediaId, url,
        altText: altText || 'عکس پروفایل', sortOrder: 0,
      });
      // Replace, never accumulate: old avatar bytes are removed so spam
      // uploads cannot fill D1 and stale photos stop being served.
      for (const prev of previous.results) {
        if (prev.id === mediaId) continue;
        await c.env.DB.batch([
          c.env.DB.prepare(`UPDATE media_assets SET deleted_at = ? WHERE id = ?`).bind(nowUtcIso(), prev.id),
          c.env.DB.prepare(`DELETE FROM media_chunks WHERE media_id = ?`).bind(prev.id),
        ]);
        if (prev.storage_provider === 'r2' && c.env.R2) await c.env.R2.delete?.(prev.storage_key);
      }
      await writeAuditLog(c, {
        actorUserId: user.id, actorRole: user.role, action: 'AVATAR_UPLOADED',
        targetType: 'media_assets', targetId: mediaId,
        metadata: { entityType, entityId: authz.resolvedEntityId, storageProvider,
          sizeBytes: sanitized.bytes.length, width: sanitized.width, height: sanitized.height },
      });
      return c.json({ id: mediaId, url, entityType, entityId: authz.resolvedEntityId,
        mimeType: sanitized.mime, sizeBytes: sanitized.bytes.length,
        width: sanitized.width, height: sanitized.height, storageProvider,
        sortOrder: 0, altText: altText || 'عکس پروفایل' }, 201);
    }
    if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
      return c.json({ error: 'invalid_file_size', message: 'حجم تصویر باید بین ۱ بایت تا ۵ مگابایت باشد.' }, 400);
    }
    if (!ALLOWED_MEDIA_MIMES.has(file.type)) {
      return c.json({ error: 'invalid_file_type', message: 'فقط فرمت‌های JPG، PNG و WebP مجاز هستند.' }, 400);
    }

    const mediaQuota = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(size_bytes), 0) AS bytes FROM media_assets
        WHERE uploaded_by = ? AND deleted_at IS NULL`
    ).bind(user.id).first<{ bytes: number }>();
    if (user.role !== 'owner' && (mediaQuota?.bytes ?? 0) + file.size > 50 * 1024 * 1024) {
      return c.json({ error: 'media_quota', message: 'سقف حجم رسانه‌های شما پر شده است؛ ابتدا تصاویر قدیمی را حذف کنید.' }, 413);
    }
    const bytes = stripImageMetadata(new Uint8Array(await file.arrayBuffer()), file.type);
    const dims = extractImageDimensions(bytes, file.type);
    if (!dims) {
      return c.json(
        { error: 'invalid_file_signature', message: 'ساختار یا امضای تصویر معتبر نیست.' },
        400
      );
    }

    const digest = await sha256Hex(bytes.buffer as ArrayBuffer);
    const mediaId = newUlid();
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storageKey = `public-media/${entityType}/${authz.resolvedEntityId}/${mediaId}.${ext}`;
    const originalFilename = `image.${ext}`; // never retain uploader filename

    const storageProvider = await storePublicMediaAsset(c.env, {
      mediaId,
      storageKey,
      entityType,
      entityId: authz.resolvedEntityId,
      mimeType: file.type,
      sizeBytes: bytes.length,
      width: dims.width,
      height: dims.height,
      sha256: digest,
      originalFilename,
      altText,
      sortOrder,
      uploadedBy: user.id,
      bytes,
    });

    const url = mediaServeUrl(mediaId, originalFilename);
    await syncEntityImageOnUpload(c, {
      entityType,
      entityId: authz.resolvedEntityId,
      mediaId,
      url,
      altText,
      sortOrder,
    });

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'MEDIA_UPLOADED',
      targetType: 'media_assets',
      targetId: mediaId,
      metadata: { entityType, entityId: authz.resolvedEntityId, storageProvider, sizeBytes: bytes.length, ...dims },
    });

    return c.json(
      {
        id: mediaId,
        url,
        entityType,
        entityId: authz.resolvedEntityId,
        mimeType: file.type,
        sizeBytes: bytes.length,
        width: dims.width,
        height: dims.height,
        storageProvider,
        sortOrder,
        altText,
      },
      201
    );
  });

  // Reorder gallery items
  router.patch('/reorder', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const entityTypeRaw = String(body?.entityType ?? '').trim();
    const entityIdRaw = String(body?.entityId ?? '').trim();
    const orderedIds = Array.isArray(body?.orderedIds) ? body!.orderedIds.map(String).slice(0, 100) : [];

    if (!(MEDIA_ENTITY_TYPES as readonly string[]).includes(entityTypeRaw) || !entityIdRaw || orderedIds.length === 0) {
      return c.json({ error: 'invalid_input', message: 'اطلاعات مرتب‌سازی نامعتبر است.' }, 400);
    }
    const entityType = entityTypeRaw as MediaEntityType;
    const authz = await authorizeMediaMutation(c, user, entityType, entityIdRaw);
    if (!authz.ok) {
      return c.json({ error: 'forbidden' }, 403);
    }

    const stmts = orderedIds.map((id, idx) =>
      c.env.DB.prepare(
        `UPDATE media_assets SET sort_order = ? WHERE id = ? AND entity_type = ? AND entity_id = ? AND deleted_at IS NULL`
      ).bind(idx, id, entityType, authz.resolvedEntityId)
    );
    if (entityType === 'salon_gallery') {
      orderedIds.forEach((id, idx) => {
        stmts.push(
          c.env.DB.prepare(`UPDATE salon_gallery SET sort_order = ? WHERE id = ? AND salon_id = ?`).bind(
            idx,
            id,
            authz.resolvedEntityId
          )
        );
      });
    } else if (entityType === 'product_gallery') {
      orderedIds.forEach((id, idx) => {
        stmts.push(
          c.env.DB.prepare(`UPDATE product_gallery SET sort_order = ? WHERE id = ? AND product_id = ?`).bind(
            idx,
            id,
            authz.resolvedEntityId
          )
        );
      });
    }

    await c.env.DB.batch(stmts);
    return c.json({ ok: true });
  });

  // Delete media asset
  router.delete('/:id', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const mediaId = c.req.param('id') ?? '';

    const asset = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider, entity_type, entity_id FROM media_assets WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(mediaId)
      .first<{
        id: string;
        storage_key: string;
        storage_provider: string;
        entity_type: MediaEntityType;
        entity_id: string;
      }>();

    if (!asset) return c.json({ error: 'not_found' }, 404);

    const authz = await authorizeMediaMutation(c, user, asset.entity_type, asset.entity_id);
    if (!authz.ok) return c.json({ error: 'forbidden' }, 403);

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(`UPDATE media_assets SET deleted_at = ? WHERE id = ?`).bind(now, asset.id),
      c.env.DB.prepare(`DELETE FROM media_chunks WHERE media_id = ?`).bind(asset.id),
    ];

    if (asset.entity_type === 'salon_gallery') {
      stmts.push(
        c.env.DB.prepare(`UPDATE salon_gallery SET deleted_at = ? WHERE id = ? AND salon_id = ?`).bind(
          now,
          asset.id,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'product_gallery') {
      stmts.push(
        c.env.DB.prepare(`UPDATE product_gallery SET deleted_at = ? WHERE id = ? AND product_id = ?`).bind(
          now,
          asset.id,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'salon_cover') {
      stmts.push(
        c.env.DB.prepare(`UPDATE salons SET cover_image_key = '', updated_at = ? WHERE id = ?`).bind(
          now,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'salon_logo') {
      stmts.push(
        c.env.DB.prepare(`UPDATE salons SET logo_image_key = '', updated_at = ? WHERE id = ?`).bind(
          now,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'barber_avatar') {
      stmts.push(
        c.env.DB.prepare(`UPDATE salon_barbers SET avatar_image_key = '', updated_at = ? WHERE id = ?`).bind(
          now,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'service_image') {
      stmts.push(
        c.env.DB.prepare(`UPDATE salon_services SET image_key = '', updated_at = ? WHERE id = ?`).bind(
          now,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'product_cover') {
      stmts.push(
        c.env.DB.prepare(`UPDATE products SET cover_image_key = '', updated_at = ? WHERE id = ?`).bind(
          now,
          asset.entity_id
        )
      );
    } else if (asset.entity_type === 'user_avatar') {
      stmts.push(
        c.env.DB.prepare(`UPDATE users SET avatar_media_id = NULL, avatar_url = '', updated_at = ? WHERE id = ?`).bind(
          now,
          asset.entity_id
        )
      );
    }

    await c.env.DB.batch(stmts);
    if (asset.storage_provider === 'r2' && c.env.R2) {
      await c.env.R2.delete?.(asset.storage_key);
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'MEDIA_DELETED',
      targetType: 'media_assets',
      targetId: asset.id,
      metadata: { entityType: asset.entity_type, entityId: asset.entity_id },
    });

    return c.json({ ok: true });
  });

  // Global site logo upload / delete / serve. Mutations are owner-only,
  // like the rest of site appearance; serving stays public.
  router.post('/branding/logo', requireOwner(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      return c.json({ error: 'invalid_form_data', message: 'فرمت ارسال تصویر نامعتبر است.' }, 400);
    }

    const file = formData.get('file');
    if (!(file instanceof File)) {
      return c.json({ error: 'missing_file', message: 'فایل تصویر لوگو انتخاب نشده است.' }, 400);
    }
    if (!ALLOWED_MEDIA_MIMES.has(file.type)) {
      return c.json(
        { error: 'invalid_mime', message: 'فقط تصاویر JPG، PNG یا WebP برای لوگو مجاز است.' },
        400
      );
    }
    if (file.size <= 0 || file.size > MAX_MEDIA_BYTES) {
      return c.json(
        { error: 'invalid_size', message: 'حجم لوگو باید حداکثر ۵ مگابایت باشد.' },
        400
      );
    }

    const mediaQuota = await c.env.DB.prepare(
      `SELECT COALESCE(SUM(size_bytes), 0) AS bytes FROM media_assets
        WHERE uploaded_by = ? AND deleted_at IS NULL`
    ).bind(user.id).first<{ bytes: number }>();
    if (user.role !== 'owner' && (mediaQuota?.bytes ?? 0) + file.size > 50 * 1024 * 1024) {
      return c.json({ error: 'media_quota', message: 'سقف حجم رسانه‌های شما پر شده است؛ ابتدا تصاویر قدیمی را حذف کنید.' }, 413);
    }
    const bytes = stripImageMetadata(new Uint8Array(await file.arrayBuffer()), file.type);
    const dims = extractImageDimensions(bytes, file.type);
    if (!dims) {
      return c.json(
        {
          error: 'invalid_file_signature',
          message: 'محتوای فایل معتبر نیست یا با فرمت انتخاب‌شده هم‌خوانی ندارد.',
        },
        400
      );
    }

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const assetId = newUlid();
    const storageKey = `branding/site_logo/${assetId}.${ext}`;
    const hashHex = await sha256Hex(bytes.buffer as ArrayBuffer);
    const now = nowUtcIso();
    const cleanFilename = (file.name || `logo.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || `logo.${ext}`;

    // Soft-delete previous branding logos cleanly
    const prevAssets = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider FROM site_branding_assets WHERE asset_role = 'site_logo' AND deleted_at IS NULL`
    ).all<{ id: string; storage_key: string; storage_provider: string }>();

    const storageProvider = await storeBrandingAsset(c.env, {
      assetId,
      assetRole: 'site_logo',
      storageKey,
      mimeType: file.type,
      sizeBytes: bytes.length,
      width: dims.width,
      height: dims.height,
      sha256: hashHex,
      originalFilename: cleanFilename,
      createdBy: user.id,
      bytes,
    });

    const siteLogoUrl = `/api/v1/media/branding/${assetId}/logo.${ext}`;

    await c.env.DB.prepare(
      `UPDATE site_settings SET site_logo_url = ?, updated_at = ?, updated_by = ? WHERE id = 'default'`
    )
      .bind(siteLogoUrl, now, user.id)
      .run();

    for (const prev of prevAssets.results) {
      if (prev.id !== assetId) {
        await c.env.DB.batch([
          c.env.DB.prepare(`UPDATE site_branding_assets SET deleted_at = ? WHERE id = ?`).bind(now, prev.id),
          c.env.DB.prepare(`DELETE FROM site_branding_chunks WHERE asset_id = ?`).bind(prev.id),
        ]);
        if (prev.storage_provider === 'r2' && c.env.R2) {
          await c.env.R2.delete?.(prev.storage_key);
        }
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BRANDING_LOGO_UPDATED',
      targetType: 'site_settings',
      targetId: assetId,
      metadata: { mimeType: file.type, width: dims.width, height: dims.height, storageProvider },
    });

    return c.json({ ok: true, id: assetId, siteLogoUrl, width: dims.width, height: dims.height }, 201);
  });

  router.delete('/branding/logo', requireOwner(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const now = nowUtcIso();
    const prevAssets = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider FROM site_branding_assets WHERE asset_role = 'site_logo' AND deleted_at IS NULL`
    ).all<{ id: string; storage_key: string; storage_provider: string }>();

    await c.env.DB.prepare(
      `UPDATE site_settings SET site_logo_url = '', updated_at = ?, updated_by = ? WHERE id = 'default'`
    )
      .bind(now, user.id)
      .run();

    for (const prev of prevAssets.results) {
      await c.env.DB.batch([
        c.env.DB.prepare(`UPDATE site_branding_assets SET deleted_at = ? WHERE id = ?`).bind(now, prev.id),
        c.env.DB.prepare(`DELETE FROM site_branding_chunks WHERE asset_id = ?`).bind(prev.id),
      ]);
      if (prev.storage_provider === 'r2' && c.env.R2) {
        await c.env.R2.delete?.(prev.storage_key);
      }
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'BRANDING_LOGO_DELETED',
      targetType: 'site_settings',
      targetId: 'default',
    });

    return c.json({ ok: true, siteLogoUrl: '' });
  });

  async function serveBrandingMedia(c: AppContext) {
    const id = c.req.param('id') ?? '';
    const asset = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider, mime_type
       FROM site_branding_assets WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{ id: string; storage_key: string; storage_provider: string; mime_type: string }>();

    if (!asset) {
      return c.json({ error: 'media_not_found' }, 404);
    }

    const bytes = await readBrandingAssetBytes(c.env, asset);
    if (!bytes) {
      return c.json({ error: 'media_missing' }, 404);
    }

    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new Response(buf, {
      headers: {
        'Content-Type': asset.mime_type,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  }

  router.get('/branding/:id', serveBrandingMedia);
  router.get('/branding/:id/:filename', serveBrandingMedia);

  // Public serving endpoint (ONLY serves non-deleted public media_assets, never private docs)
  async function serveMedia(c: AppContext) {
    const id = c.req.param('id') ?? '';
    const media = await c.env.DB.prepare(
      `SELECT id, storage_key, storage_provider, mime_type, entity_type
       FROM media_assets WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{
        id: string;
        storage_key: string;
        storage_provider: string;
        mime_type: string;
        entity_type: string;
      }>();

    if (!media) {
      return c.json({ error: 'media_not_found' }, 404);
    }
    if (media.entity_type === 'user_avatar') {
      // A customer profile photo is not public by URL guessing: only the
      // account itself (or owner / user managers) may fetch it.
      const viewer = c.get('authUser');
      const row = await c.env.DB.prepare(
        `SELECT entity_id FROM media_assets WHERE id = ? AND deleted_at IS NULL`
      ).bind(id).first<{ entity_id: string }>();
      const allowed = viewer && row && (viewer.id === row.entity_id || viewer.role === 'owner'
        || hasEffectivePermission(viewer, 'users.manage')
        || hasEffectivePermission(viewer, 'customers.manage'));
      if (!allowed) return c.json({ error: 'media_not_found' }, 404);
    }

    const bytes = await readPublicMediaAssetBytes(c.env, media);
    if (!bytes) {
      return c.json({ error: 'media_missing' }, 404);
    }

    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new Response(buf, {
      headers: {
        'Content-Type': media.mime_type,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': media.entity_type === 'user_avatar' ? 'private, no-store' : 'public, max-age=31536000, immutable',
        'Content-Disposition': 'inline',
      },
    });
  }

  router.get('/:id', serveMedia);
  router.get('/:id/:filename', serveMedia);

  return router;
}
