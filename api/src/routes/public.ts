import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { hashWithPepper, sha256Hex, timingSafeEqualStr } from '../auth';
import { bookTimeSlotAtomic } from '../db/bookingRepo';
import { newUlid, nowUtcIso } from '../db/client';
import { generateUniqueCode } from '../codes';
import { ensureComplaintsEmailColumn, normalizeIranPhone } from '../db/complaints';
import { ensureContactMessagesReplyColumns } from '../db/contactMessages';
import { recordOrderStatusEvent } from '../db/salonAccess';
import { previewSalonByClaimCode, redeemSalonClaimCode } from '../db/salonClaim';
import { ensureProductCatalogEnhancements, listProductCategories } from '../db/storeCatalog';
import {
  CURRENT_POLICY_VERSION,
  DEFAULT_MAINTENANCE_MESSAGE,
  checkPublicPageAvailable,
  checkRateLimit,
  ensureOrReadGuestSession,
  generateFallbackMathChallenge,
  generateSecurityChallenge,
  getBotProtectionConfig,
  getClientIp,
  getCookiePolicy,
  parseAppearanceJson,
  parsePageStatesJson,
  readJsonBody,
  recordUserConsent,
  requireAuth,
  sanitizeHttpUrl,
  sanitizeOptionalSocialUrl,
  verifyBotProtection,
  writeAuditLog,
} from '../security';
import { stripImageMetadata } from '../media';
import { storePrivateDocument, validateFileMagicBytes } from '../storage';
import { isEmailOtpReady } from '../email';
import { listNeighborhoods, normalizePersianNeighborhoodName } from '../neighborhoods';
import {
  canonicalIranCity,
  canonicalIranProvince,
  composeIranAddress,
  isValidPostalCode,
  normalizePostalCode,
  parseIranProvinceCity,
} from '../../../shared/iranAddress';
import { encryptPii, decryptPii } from '../pii';
import {
  createPaymentForOrderGroup,
  getCardPaymentSettings,
  isPaymentConfigured,
  verifyPaymentCallback,
} from '../payments';
import {
  DiscountError,
  discountAttemptsAllowed,
  evaluateDiscount,
  maybeReleaseDiscountForCanceledGroup,
  recordFailedDiscountAttempt,
  redemptionInsertStatement,
  reserveDiscountUsage,
  rollbackDiscountReservation,
  writeDiscountAudit,
  type DiscountReservation,
} from '../discounts';
import type { AppContext, AppVariables, DeliveryMethod, Env } from '../types';
import { signBotEntry, type BotEntrySource } from '../telegramEntry';
import {
  addFavoriteProduct, listFavoriteProducts, removeFavoriteProduct, syncLinkedFavorites,
} from '../favorites';
import {
  checkoutGuardDelete, checkoutGuardInsert, stockAvailableCondition,
} from '../checkoutGuard';
import { TELEGRAM_BOT_USERNAME } from '../telegramLink';
import {
  appointmentChatRole, listAppointmentMessages, loadAppointmentChat, sendAppointmentMessage,
} from '../appointmentMessages';

const PHONE_RE = /^09\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function deliveryLabel(method: DeliveryMethod): string {
  return method === 'salon_pickup' ? 'تحویل حضوری در سالن' : 'پیک شهری شیراز';
}

function normalizeDeliveryMethod(raw: unknown): DeliveryMethod {
  if (raw === 'salon_pickup' || raw === 'تحویل حضوری در سالن') return 'salon_pickup';
  return 'city_courier';
}

function mapSalonRow(
  s: Record<string, unknown>,
  services: Record<string, unknown>[],
  barbers: Record<string, unknown>[],
  gallery: Record<string, unknown>[],
  reviews: Record<string, unknown>[],
  workingHours: Record<string, unknown>[]
) {
  return {
    id: String(s.slug || s.id),
    dbId: String(s.id),
    slug: String(s.slug),
    name: String(s.name),
    shortLabel: String(s.short_label),
    neighborhood: String(s.neighborhood),
    address: String(s.address),
    lat: Number(s.lat),
    lng: Number(s.lng),
    genderTarget: String(s.gender_target || 'men'),
    phone: String(s.phone || ''),
    description: String(s.description || ''),
    instagramHandle: String(s.instagram_handle || ''),
    telegramHandle: String(s.telegram_handle || ''),
    rating: Number(s.rating),
    ratingFa: Number(s.rating).toFixed(1).replace('.', '٫'),
    reviewCount: Number(s.review_count),
    basePrice: Number(s.base_price),
    isOpen: Number(s.is_open) === 1,
    isVerified: Number(s.is_verified) === 1,
    hoursLabel: String(s.hours_label),
    eta: String(s.eta_label || ''),
    distanceKm: Number(s.distance_km || 0),
    image: String(s.cover_image_key || ''),
    logoImageKey: String(s.logo_image_key || ''),
    gallery: gallery.map((g) => ({ src: String(g.image_key), alt: String(g.alt_text) })),
    services: services.map((sv) => ({
      id: String(sv.id),
      code: String(sv.code),
      name: String(sv.name),
      durationMins: Number(sv.duration_mins),
      price: Number(sv.price),
    })),
    barbers: barbers.map((b) => ({
      id: String(b.id),
      initial: String(b.initial),
      name: String(b.name),
      experienceYears: Number(b.experience_years),
      specialty: String(b.specialty),
      avatarImageKey: b.avatar_image_key ? String(b.avatar_image_key) : '',
    })),
    reviews: reviews.map((r) => ({
      id: String(r.id),
      author: String(r.author_name),
      rating: Number(r.rating),
      comment: String(r.comment),
      salonReply: r.salon_reply ? String(r.salon_reply) : null,
      createdAt: String(r.created_at),
    })),
    workingHours: workingHours.map((wh) => ({
      weekday: Number(wh.weekday),
      openTime: String(wh.open_time),
      closeTime: String(wh.close_time),
      isClosed: Number(wh.is_closed) === 1,
    })),
  };
}

function mapProductRow(
  p: Record<string, unknown>,
  gallery: Record<string, unknown>[],
  includeInternalPricing = false
) {
  let specs: { label: string; value: string }[] = [];
  try {
    specs = JSON.parse(String(p.specs_json || '[]'));
  } catch {
    specs = [];
  }
  const origPrice = Number(p.price);
  const rawDiscount = p.discount_price !== null && p.discount_price !== undefined ? Number(p.discount_price) : 0;
  const hasDiscount = rawDiscount > 0 && rawDiscount < origPrice;
  const effectivePrice = hasDiscount ? rawDiscount : origPrice;
  const discountPercent = hasDiscount
    ? Number(p.discount_percent || Math.round(((origPrice - rawDiscount) / origPrice) * 100))
    : 0;

  return {
    id: String(p.slug || p.id),
    dbId: String(p.id),
    slug: String(p.slug),
    sku: String(p.sku || ''),
    name: String(p.name),
    category: String(p.category),
    price: effectivePrice,
    originalPrice: origPrice,
    discountPrice: hasDiscount ? rawDiscount : null,
    discountPercent,
    supplyType: p.supply_type === 'warehouse' ? 'warehouse' : 'partner',
    ...(includeInternalPricing ? { commissionRate: Number(p.commission_rate) } : {}),
    sellerId: p.seller_salon_id ? String(p.seller_salon_id) : 'ay-warehouse',
    sellerName: String(p.seller_name),
    sellerRatingFa: '۴٫۹',
    sellerLocation: p.supply_type === 'warehouse' ? 'انبار مرکزی آرایشگاه‌یار • شیراز' : 'شیراز',
    image: String(p.cover_image_key || ''),
    cardImage: String(p.card_image_key || ''),
    imageFocal: { x: Number(p.cover_focal_x ?? 50), y: Number(p.cover_focal_y ?? 50), zoom: Number(p.cover_zoom ?? 1) },
    gallery: gallery.length
      ? gallery.map((g) => ({ src: String(g.image_key), alt: String(g.alt_text),
          focal: { x: Number(g.focal_x ?? 50), y: Number(g.focal_y ?? 50), zoom: Number(g.zoom ?? 1) } }))
      : [{ src: String(p.cover_image_key || ''), alt: String(p.name),
          focal: { x: Number(p.cover_focal_x ?? 50), y: Number(p.cover_focal_y ?? 50), zoom: Number(p.cover_zoom ?? 1) } }],
    description: String(p.description),
    searchKeywords: String(p.search_keywords || ''),
    specs,
    stockQty: Number(p.stock_qty ?? 0),
    popularity: Number(p.popularity ?? 0),
  };
}

async function isFlagEnabled(c: AppContext, key: string): Promise<boolean> {
  const row = await c.env.DB.prepare(`SELECT is_enabled FROM feature_flags WHERE key = ?`)
    .bind(key)
    .first<{ is_enabled: number }>();
  return row ? row.is_enabled === 1 : true;
}

async function buildCartResponse(c: AppContext) {
  const user = c.get('authUser');
  const guestId = user ? null : await ensureOrReadGuestSession(c, false);

  let items: { productId: string; quantity: number }[] = [];
  let deliveryMethod: DeliveryMethod = 'city_courier';
  let deliveryAddress = '';

  if (user) {
    const cart = await c.env.DB.prepare(
      `SELECT id, delivery_method, delivery_address FROM carts WHERE user_id = ?`
    )
      .bind(user.id)
      .first<{ id: string; delivery_method: DeliveryMethod; delivery_address: string }>();
    if (cart) {
      deliveryMethod = cart.delivery_method;
      deliveryAddress = cart.delivery_address;
      const rows = await c.env.DB.prepare(
        `SELECT product_id, quantity FROM cart_items WHERE cart_id = ?`
      )
        .bind(cart.id)
        .all<{ product_id: string; quantity: number }>();
      items = rows.results.map((r) => ({ productId: r.product_id, quantity: r.quantity }));
    }
  } else if (guestId) {
    const guest = await c.env.DB.prepare(`SELECT cart_json FROM guest_sessions WHERE id = ?`)
      .bind(guestId)
      .first<{ cart_json: string }>();
    if (guest?.cart_json) {
      try {
        const parsed = JSON.parse(guest.cart_json);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
    }
  }

  if (items.length === 0) {
    return {
      items: [],
      subtotal: 0,
      shippingFee: 0,
      discountAmount: 0,
      totalAmount: 0,
      deliveryMethod,
      deliveryAddress,
    };
  }

  const productIds = items.map((i) => i.productId);
  const placeholders = productIds.map(() => '?').join(', ');
  const productsRes = await c.env.DB.prepare(
    `SELECT id, slug, name, category, price, discount_price, supply_type, seller_name, cover_image_key, stock_qty, commission_rate
     FROM products WHERE is_active = 1 AND deleted_at IS NULL AND (id IN (${placeholders}) OR slug IN (${placeholders}))`
  )
    .bind(...productIds, ...productIds)
    .all<{
      id: string;
      slug: string;
      name: string;
      category: string;
      price: number;
      discount_price: number | null;
      supply_type: string;
      seller_name: string;
      cover_image_key: string;
      stock_qty: number;
      commission_rate: number;
    }>();

  const detailedItems = items
    .map((item) => {
      const prod = productsRes.results.find(
        (p) => p.id === item.productId || p.slug === item.productId
      );
      if (!prod) return null;
      const qty = Math.max(1, Math.min(prod.stock_qty || 1, item.quantity));
      const unitPrice =
        prod.discount_price && prod.discount_price > 0 && prod.discount_price < prod.price
          ? prod.discount_price
          : prod.price;
      return {
        productId: prod.id,
        slug: prod.slug,
        name: prod.name,
        category: prod.category,
        unitPrice,
        quantity: qty,
        lineTotal: unitPrice * qty,
        supplyType: prod.supply_type,
        sellerName: prod.seller_name,
        image: prod.cover_image_key,
        stockQty: prod.stock_qty,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const subtotal = detailedItems.reduce((sum, i) => sum + i.lineTotal, 0);
  const shippingFee = deliveryMethod === 'salon_pickup' || subtotal === 0 || subtotal >= 1_500_000 ? 0 : 150_000;
  const discountAmount = 0;
  const totalAmount = subtotal + shippingFee - discountAmount;

  return {
    items: detailedItems,
    subtotal,
    shippingFee,
    discountAmount,
    totalAmount,
    deliveryMethod,
    deliveryAddress,
  };
}


async function telegramOrderClaimPayload(c: AppContext, groupId: string, expiresAtIso?: string | null): Promise<string> {
  const exp = Math.floor((expiresAtIso ? Date.parse(expiresAtIso) : Date.now() + 2 * 3600_000) / 1000);
  const exp36 = exp.toString(36);
  const sig = (await hashWithPepper(`telegram-order-claim:${groupId}:${exp36}`, c.env.SESSION_PEPPER)).slice(0, 16);
  return `order_${groupId}_${exp36}_${sig}`;
}

export function buildPublicRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  router.get('/health', async (c: AppContext) => {
    const row = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
    return c.json({ ok: row?.ok === 1, timestamp: nowUtcIso() });
  });


  // Signed bot entry link: tells the bot exactly where the user clicked
  // (product page, cart, account, channel, search, mini-app) so it routes
  // to the right step. Channel links are owner-only; order targets only
  // for the order's owner. Forged contexts are rejected by the bot.
  router.post('/telegram/entry-link', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, 'tg_entry_link', getClientIp(c), 60, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'درخواست‌های زیاد، کمی صبر کنید.' }, 429);
    const body = (await readJsonBody(c)) ?? {};
    const source = String(body.source ?? '') as BotEntrySource;
    const sources: BotEntrySource[] = ['product', 'cart', 'account', 'channel', 'direct', 'search', 'miniapp', 'bot', 'support'];
    if (!sources.includes(source)) return c.json({ error: 'invalid_source' }, 400);
    const targetId = typeof body.targetId === 'string' && /^[A-Za-z0-9-]{1,26}$/.test(body.targetId) ? body.targetId : null;
    const quantity = Math.max(1, Math.min(50, Math.floor(Number(body.quantity) || 1)));
    const actor = c.get('authUser');
    if (source === 'channel' && actor?.role !== 'owner') {
      return c.json({ error: 'forbidden', message: 'لینک کانال فقط برای مالک ساخته می‌شود.' }, 403);
    }
    if (['product', 'search', 'miniapp', 'channel'].includes(source) && targetId) {
      const product = await c.env.DB.prepare(
        `SELECT id FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
      ).bind(targetId).first();
      if (!product) return c.json({ error: 'not_found' }, 404);
    }
    if ((source === 'account' || source === 'cart') && targetId) {
      if (!actor) return c.json({ error: 'unauthorized' }, 401);
      const group = await c.env.DB.prepare(
        `SELECT id FROM order_groups WHERE id = ? AND customer_user_id = ?`
      ).bind(targetId, actor.id).first();
      if (!group && actor.role !== 'owner') return c.json({ error: 'not_found' }, 404);
    }
    const payload = await signBotEntry(c.env.SESSION_PEPPER, source, source === 'support' ? null : targetId, quantity);
    return c.json({ ok: true, payload, url: `https://t.me/${TELEGRAM_BOT_USERNAME}?start=${payload}` });
  });

  // Security challenge endpoint (returns Cloudflare Turnstile config or signed fallback math+PoW challenge)
  router.get('/security/challenge', async (c: AppContext) => {
    const isFallback = c.req.query('fallback') === '1';
    const allowed = await checkRateLimit(
      c,
      isFallback ? 'sec_fallback_ch' : 'sec_challenge',
      getClientIp(c),
      isFallback ? 25 : 60,
      600
    );
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'تعداد درخواست بررسی امنیتی بیش از حد مجاز است.' }, 429);
    }
    const challenge = isFallback
      ? await generateFallbackMathChallenge(c)
      : await generateSecurityChallenge(c);
    return c.json(challenge);
  });

  // Record user cookie/legal policy consent on first entry or settings update
  router.post('/legal/consent', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, 'legal_consent', getClientIp(c), 30, 600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'درخواست‌های زیاد، کمی صبر کنید.' }, 429);
    }
    const body = await readJsonBody(c);
    if (body?.acceptPolicies !== true) {
      return c.json(
        { error: 'policies_required', message: 'تأیید قوانین و سیاست کوکی‌ها الزامی است.' },
        400
      );
    }

    const user = c.get('authUser');
    const cookiesPreferences = body?.cookiesPreferences === true;
    const guestId = user ? null : await ensureOrReadGuestSession(c, true);
    const consentId = await recordUserConsent(c, {
      userId: user?.id ?? null,
      guestSessionId: guestId,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences,
      consentContext: 'site_entry',
    });

    if (user) {
      const now = nowUtcIso();
      await c.env.DB.prepare(
        `UPDATE users SET accepted_terms_version = ?, accepted_terms_at = ?, updated_at = ? WHERE id = ?`
      )
        .bind(CURRENT_POLICY_VERSION, now, now, user.id)
        .run();
    }

    const cookiePolicy = getCookiePolicy(c);
    setCookie(c, 'ay_consent', `${CURRENT_POLICY_VERSION}:${cookiesPreferences ? 'all' : 'essential'}`, {
      httpOnly: false,
      secure: cookiePolicy.secure,
      sameSite: cookiePolicy.sameSite,
      path: '/',
      maxAge: 180 * 86_400,
    });

    return c.json({
      ok: true,
      consentId,
      policyVersion: CURRENT_POLICY_VERSION,
      cookiesPreferences,
      acceptedAt: nowUtcIso(),
    });
  });

  // Single bootstrap payload for frontend hydration
  router.get('/bootstrap', async (c: AppContext) => {
    const fetchMode = (c.req.header('sec-fetch-mode') || '').toLowerCase();
    const fetchDest = (c.req.header('sec-fetch-dest') || '').toLowerCase();
    if (fetchMode === 'navigate' || fetchDest === 'document') {
      return c.json({ error: 'دسترسی مستقیم به این نشانی مجاز نیست.' }, 403);
    }
    const actor = c.get('authUser');
    const includeInternalPricing = actor?.role === 'owner' || actor?.role === 'admin';
    await ensureProductCatalogEnhancements(c.env.DB);
    const [settingsRow, flagsRes, integrationsRes, salonsRes, servicesRes, barbersRes, galleryRes, reviewsRes, whRes, productsRes, pGalleryRes, neighborhoods, productCategories] =
      await Promise.all([
        c.env.DB.prepare(
          `SELECT platform_name, city_label, support_telegram, store_bot_handle, instagram_handle,
                  bale_handle, eitaa_handle, rubika_handle, free_registration_active,
                  women_section_notice, announcement_text, show_announcement, default_commission_rate,
                  maintenance_mode, maintenance_message, page_states_json,
                  COALESCE(site_logo_url, '') AS site_logo_url,
                  COALESCE(appearance_json, '{}') AS appearance_json
           FROM site_settings WHERE id = 'default'`
        ).first<Record<string, unknown>>(),
        c.env.DB.prepare(`SELECT key, label_fa, description, is_enabled FROM feature_flags`).all<Record<string, unknown>>(),
        c.env.DB.prepare(`SELECT provider, display_name, status FROM integrations`).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT id, slug, name, short_label, neighborhood, address, lat, lng, gender_target, phone,
                  description, instagram_handle, telegram_handle, rating, review_count, base_price,
                  is_open, hours_label, eta_label, distance_km, cover_image_key, logo_image_key, is_verified, status
           FROM salons
           WHERE status = 'active' AND deleted_at IS NULL AND COALESCE(is_archived, 0) = 0 AND archived_at IS NULL
           ORDER BY is_verified DESC, rating DESC`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT id, salon_id, code, name, duration_mins, price
           FROM salon_services WHERE is_active = 1 AND deleted_at IS NULL ORDER BY sort_order ASC`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT id, salon_id, initial, name, experience_years, specialty, avatar_image_key
           FROM salon_barbers WHERE is_active = 1 AND deleted_at IS NULL`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT salon_id, image_key, alt_text
           FROM salon_gallery WHERE deleted_at IS NULL ORDER BY sort_order ASC`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT id, salon_id, author_name, rating, comment, salon_reply, created_at
           FROM reviews WHERE moderation_status = 'approved' AND deleted_at IS NULL ORDER BY created_at DESC`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT salon_id, weekday, open_time, close_time, is_closed
           FROM salon_working_hours ORDER BY weekday ASC`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT id, slug, sku, name, category, price, discount_price, discount_percent,
                  supply_type, commission_rate, seller_salon_id,
                  seller_name, description, COALESCE(search_keywords, '') AS search_keywords, specs_json, cover_image_key, card_image_key, cover_focal_x, cover_focal_y, cover_zoom, stock_qty, popularity
           FROM products WHERE is_active = 1 AND deleted_at IS NULL ORDER BY popularity DESC`
        ).all<Record<string, unknown>>(),
        c.env.DB.prepare(
          `SELECT product_id, image_key, alt_text, focal_x, focal_y, zoom
           FROM product_gallery WHERE deleted_at IS NULL ORDER BY sort_order ASC`
        ).all<Record<string, unknown>>(),
        listNeighborhoods(c.env.DB, true),
        listProductCategories(c.env.DB, true),
      ]);

    const flagsMap = Object.fromEntries(
      flagsRes.results.map((f) => [String(f.key), Number(f.is_enabled) === 1])
    );

    const womenSectionEnabled = flagsMap.women_section === true;
    const salons = salonsRes.results
      .filter((s) => womenSectionEnabled || s.gender_target !== 'women')
      .map((s) => {
        const sid = String(s.id);
        return mapSalonRow(
          s,
          servicesRes.results.filter((x) => String(x.salon_id) === sid),
          barbersRes.results.filter((x) => String(x.salon_id) === sid),
          galleryRes.results.filter((x) => String(x.salon_id) === sid),
          reviewsRes.results.filter((x) => String(x.salon_id) === sid),
          whRes.results.filter((x) => String(x.salon_id) === sid)
        );
      });

    const products =
      flagsMap.store === false
        ? []
        : productsRes.results.map((p) =>
            mapProductRow(
              p,
              pGalleryRes.results.filter((g) => String(g.product_id) === String(p.id)),
              includeInternalPricing
            )
          );

    const parsedAppearance = settingsRow
      ? parseAppearanceJson(settingsRow.appearance_json)
      : null;
    const botCfg = getBotProtectionConfig(c.env);
    return c.json({
      siteSettings: settingsRow && parsedAppearance
        ? {
            platformName: String(settingsRow.platform_name),
            cityLabel: String(settingsRow.city_label),
            siteLogoUrl: String(settingsRow.site_logo_url || '').trim(),
            supportTelegram:
              sanitizeOptionalSocialUrl(settingsRow.support_telegram, 'https://t.me') ||
              (parsedAppearance.showSupportTelegram !== false ? 'https://t.me/arayeshgahyar' : ''),
            storeBotHandle:
              sanitizeOptionalSocialUrl(settingsRow.store_bot_handle, 'https://t.me') ||
              'https://t.me/ArayeshgahyarStoreBot',
            supportEmail:
              /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(settingsRow.support_email || '').trim())
                ? String(settingsRow.support_email).trim()
                : 'arayeshgahyar@atomicmail.io',
            instagramHandle:
              sanitizeOptionalSocialUrl(settingsRow.instagram_handle, 'https://instagram.com') ||
              (parsedAppearance.showInstagram !== false ? 'https://instagram.com/arayeshgahyar' : ''),
            baleHandle:
              sanitizeOptionalSocialUrl(settingsRow.bale_handle, 'https://ble.ir') ||
              (parsedAppearance.showBale !== false ? 'https://ble.ir/arayeshgahyar' : ''),
            eitaaHandle:
              sanitizeOptionalSocialUrl(settingsRow.eitaa_handle, 'https://eitaa.com') ||
              (parsedAppearance.showEitaa !== false ? 'https://eitaa.com/arayeshgahyar' : ''),
            rubikaHandle:
              sanitizeOptionalSocialUrl(settingsRow.rubika_handle, 'https://rubika.ir') ||
              (parsedAppearance.showRubika !== false ? 'https://rubika.ir/arayeshgahyar' : ''),
            freeRegistrationActive: Number(settingsRow.free_registration_active) === 1,
            womenSectionNotice: String(settingsRow.women_section_notice),
            announcementText: String(settingsRow.announcement_text),
            showAnnouncement: Number(settingsRow.show_announcement) === 1,
            defaultCommissionRate: Number(settingsRow.default_commission_rate),
            maintenanceMode: Number(settingsRow.maintenance_mode ?? 0) === 1,
            maintenanceMessage:
              String(settingsRow.maintenance_message || '').trim() || DEFAULT_MAINTENANCE_MESSAGE,
            pageStates: parsePageStatesJson(settingsRow.page_states_json),
            appearance: parsedAppearance,
          }
        : null,
      featureFlags: flagsMap,
      integrations: integrationsRes.results,
      salons,
      products,
      neighborhoods,
      productCategories,
      security: {
        mode: botCfg.mode,
        turnstileSiteKey: botCfg.turnstileSiteKey,
        policyVersion: CURRENT_POLICY_VERSION,
        onlinePaymentEnabled: c.env.PAYMENT_ENABLED === 'true',
        emailOtpReady: isEmailOtpReady(c.env),
        googleClientId: c.env.GOOGLE_CLIENT_ID?.trim() || null,
        googleSignInEnabled: Boolean(c.env.GOOGLE_CLIENT_ID?.trim()),
      },
    });
  });

  // Active Shiraz neighborhoods list
  router.get('/neighborhoods', async (c: AppContext) => {
    const neighborhoods = await listNeighborhoods(c.env.DB, true);
    return c.json({ neighborhoods });
  });

  // Search/Filter Salons
  router.get('/salons', async (c: AppContext) => {
    const actor = c.get('authUser');
    if (actor?.role !== 'owner' && actor?.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'salons');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }

    const pageInput = Number(c.req.query('page') ?? 1);
    const limitInput = Number(c.req.query('limit') ?? 20);
    const page = Number.isFinite(pageInput) ? Math.max(1, Math.floor(pageInput)) : 1;
    const limit = Number.isFinite(limitInput) ? Math.min(50, Math.max(1, Math.floor(limitInput))) : 20;
    const offset = (page - 1) * limit;

    const search = (c.req.query('q') ?? '').trim();
    const neighborhood = (c.req.query('neighborhood') ?? '').trim();
    const genderTarget = (c.req.query('gender_target') ?? '').trim();
    const verified = c.req.query('verified');
    const maxPrice = Number(c.req.query('max_price') ?? 0);
    const sort = c.req.query('sort') ?? 'rating';

    const womenSectionEnabled = await isFlagEnabled(c, 'women_section');
    if (!womenSectionEnabled && genderTarget === 'women') {
      return c.json({
        success: true,
        data: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    }

    const conditions = [
      "status = 'active'",
      'deleted_at IS NULL',
      'COALESCE(is_archived, 0) = 0',
      'archived_at IS NULL',
    ];
    const params: (string | number)[] = [];

    if (!womenSectionEnabled) {
      conditions.push("gender_target != 'women'");
    }

    if (search) {
      conditions.push('(name LIKE ? OR short_label LIKE ? OR neighborhood LIKE ? OR address LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }
    if (neighborhood) {
      conditions.push('neighborhood = ?');
      params.push(neighborhood);
    }
    if (['men', 'women', 'both'].includes(genderTarget)) {
      conditions.push('gender_target = ?');
      params.push(genderTarget);
    }
    if (verified === '1' || verified === 'true') {
      conditions.push('is_verified = 1');
    }
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      conditions.push('base_price <= ?');
      params.push(maxPrice);
    }

    const orderBy =
      sort === 'cheapest'
        ? 'base_price ASC, rating DESC'
        : sort === 'nearest'
          ? 'distance_km ASC, rating DESC'
          : sort === 'reviews'
            ? 'review_count DESC, rating DESC'
            : 'is_verified DESC, rating DESC, review_count DESC';

    const whereClause = conditions.join(' AND ');
    const salonsRes = await c.env.DB.prepare(
      `SELECT id, slug, name, short_label, neighborhood, address, lat, lng, gender_target,
              phone, description, instagram_handle, telegram_handle, rating, review_count,
              base_price, is_open, hours_label, eta_label, distance_km, cover_image_key, logo_image_key,
              is_verified, status
       FROM salons WHERE ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`
    )
      .bind(...params, limit, offset)
      .all<Record<string, unknown>>();

    const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS total FROM salons WHERE ${whereClause}`)
      .bind(...params)
      .first<{ total: number }>();

    const total = Number(countRow?.total ?? 0);
    return c.json({
      success: true,
      data: salonsRes.results,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    });
  });

  // Real available time slots for a salon
  router.get('/salons/:idOrSlug/slots', async (c: AppContext) => {
    const idOrSlug = c.req.param('idOrSlug') ?? '';
    const salon = await c.env.DB.prepare(
      `SELECT id, slug, name, gender_target
       FROM salons
       WHERE (id = ? OR slug = ?) AND deleted_at IS NULL AND COALESCE(is_archived, 0) = 0 AND archived_at IS NULL`
    )
      .bind(idOrSlug, idOrSlug)
      .first<{ id: string; slug: string; name: string; gender_target: string }>();

    if (!salon) return c.json({ error: 'salon_not_found' }, 404);
    if (salon.gender_target === 'women' && !(await isFlagEnabled(c, 'women_section'))) {
      return c.json(
        { error: 'feature_disabled', message: 'بخش آرایشگاه‌های زنانه در حال حاضر غیرفعال است.' },
        403
      );
    }

    const now = nowUtcIso();
    const slotsRes = await c.env.DB.prepare(
      `SELECT ts.id, ts.barber_id, sb.name AS barber_name, ts.start_at, ts.end_at, ts.status
       FROM time_slots ts
       JOIN salon_barbers sb ON sb.id = ts.barber_id
       WHERE ts.salon_id = ? AND ts.deleted_at IS NULL AND sb.deleted_at IS NULL AND sb.is_active = 1
         AND ts.start_at > ?
         AND (ts.status = 'available' OR (ts.status = 'held' AND ts.held_until <= ?))
       ORDER BY ts.start_at ASC
       LIMIT 100`
    )
      .bind(salon.id, now, now)
      .all<{
        id: string;
        barber_id: string;
        barber_name: string;
        start_at: string;
        end_at: string;
        status: string;
      }>();

    return c.json({ salonId: salon.id, slots: slotsRes.results });
  });

  // Atomic Booking (Authenticated or Guest if guest_checkout enabled)
  router.post('/bookings', async (c: AppContext) => {
    const actor = c.get('authUser');
    if (actor?.role !== 'owner' && actor?.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'booking');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }
    const allowed = await checkRateLimit(c, 'booking', getClientIp(c), 12, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز.' }, 429);

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const user = c.get('authUser');
    if (!user) {
      return c.json(
        {
          error: 'auth_required',
          message: 'برای ثبت نوبت و حفظ تاریخچه و کد پیگیری، لطفاً ابتدا وارد حساب کاربری شوید یا ثبت‌نام کنید.',
        },
        401
      );
    }
    const guestId: string | null = null;

    const salonKey = String(body?.salonId ?? '').trim();
    const barberId = String(body?.barberId ?? '').trim();
    const slotId = String(body?.slotId ?? '').trim();
    const customerName = String(body?.customerName ?? user?.full_name ?? '').trim().slice(0, 80);
    const customerPhone = String(body?.customerPhone ?? user?.phone ?? '').trim();
    const serviceIds = Array.isArray(body?.serviceIds)
      ? body!.serviceIds.map((x) => String(x))
      : [];

    if (!salonKey || !barberId || !slotId) {
      return c.json({ error: 'missing_slot', message: 'انتخاب سالن، آرایشگر و بازه زمانی الزامی است.' }, 400);
    }
    if (customerName.length < 2 || !PHONE_RE.test(customerPhone)) {
      return c.json({ error: 'invalid_customer', message: 'نام و شماره موبایل معتبر وارد کنید.' }, 400);
    }
    const salonRow = await c.env.DB.prepare(
      `SELECT id, name, neighborhood, gender_target
       FROM salons
       WHERE (id = ? OR slug = ?) AND status = 'active' AND deleted_at IS NULL
         AND COALESCE(is_archived, 0) = 0 AND archived_at IS NULL`
    )
      .bind(salonKey, salonKey)
      .first<{ id: string; name: string; neighborhood: string; gender_target: string }>();

    if (!salonRow) return c.json({ error: 'salon_not_found' }, 404);
    if (salonRow.gender_target === 'women' && !(await isFlagEnabled(c, 'women_section'))) {
      return c.json(
        { error: 'feature_disabled', message: 'رزرو در آرایشگاه‌های زنانه در حال حاضر غیرفعال است.' },
        403
      );
    }

    const result = await bookTimeSlotAtomic(c.env.DB, {
      salonId: salonRow.id,
      barberId,
      slotId,
      customerUserId: user?.id ?? null,
      guestSessionId: user ? null : guestId,
      customerName,
      customerPhone,
      customerTelegram: body?.customerTelegram ? String(body.customerTelegram) : null,
      notifyTelegram: body?.notifyTelegram !== false,
      customerNote: body?.customerNote ? String(body.customerNote).slice(0, 400) : null,
      serviceIds,
    });

    if (!result.ok) {
      return c.json({ error: result.code, message: result.message }, 409);
    }

    // Queue in-app notification for logged-in customer
    if (user) {
      await c.env.DB.prepare(
        `INSERT INTO notifications (id, user_id, channel, type, title, body, status)
         VALUES (?, ?, 'in_app', 'booking_created', ?, ?, 'sent')`
      )
        .bind(
          newUlid(),
          user.id,
          'درخواست نوبت ثبت شد',
          `نوبت ${result.appointment.booking_code} در ${salonRow.name} ثبت شد و در انتظار تأیید سالن است.`
        )
        .run();
    }

    await writeAuditLog(c, {
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? 'anonymous',
      action: 'BOOKING_CREATED',
      targetType: 'appointments',
      targetId: result.appointment.id,
      metadata: { bookingCode: result.appointment.booking_code, salonId: salonRow.id },
    });

    return c.json({ appointment: result.appointment }, 201);
  });

  router.get('/my/bookings', async (c: AppContext) => {
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    if (!user && !guestId) return c.json({ appointments: [] });

    const rows = user
      ? await c.env.DB.prepare(
          `SELECT a.id, a.booking_code, a.salon_id, s.name AS salon_name, s.neighborhood AS salon_neighborhood,
                  a.barber_id, a.slot_id, a.customer_name, a.customer_phone, a.services_text,
                  a.barber_name, a.start_at, a.duration_mins, a.price, a.status, a.reviewed, a.created_at
           FROM appointments a
           JOIN salons s ON s.id = a.salon_id
           WHERE a.customer_user_id = ? AND a.deleted_at IS NULL
           ORDER BY a.start_at DESC`
        )
          .bind(user.id)
          .all()
      : await c.env.DB.prepare(
          `SELECT a.id, a.booking_code, a.salon_id, s.name AS salon_name, s.neighborhood AS salon_neighborhood,
                  a.barber_id, a.slot_id, a.customer_name, a.customer_phone, a.services_text,
                  a.barber_name, a.start_at, a.duration_mins, a.price, a.status, a.reviewed, a.created_at
           FROM appointments a
           JOIN salons s ON s.id = a.salon_id
           WHERE a.guest_session_id = ? AND a.deleted_at IS NULL
           ORDER BY a.start_at DESC`
        )
          .bind(guestId!)
          .all();

    return c.json({ appointments: rows.results });
  });

  router.post('/my/bookings/:id/cancel', async (c: AppContext) => {
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    if (!user && !guestId) return c.json({ error: 'unauthorized' }, 401);

    const apptId = c.req.param('id') ?? '';
    const appt = await c.env.DB.prepare(
      `SELECT id, slot_id, customer_user_id, guest_session_id, status, status_history_json
       FROM appointments WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(apptId)
      .first<{
        id: string;
        slot_id: string | null;
        customer_user_id: string | null;
        guest_session_id: string | null;
        status: string;
        status_history_json: string;
      }>();

    if (!appt) return c.json({ error: 'not_found' }, 404);
    const owns =
      (user && appt.customer_user_id === user.id) ||
      (!user && guestId && appt.guest_session_id === guestId);
    if (!owns) return c.json({ error: 'forbidden' }, 403);

    if (!['pending', 'approved', 'upcoming'].includes(appt.status)) {
      return c.json({ error: 'cannot_cancel', message: 'این نوبت قابل لغو نیست.' }, 400);
    }

    const now = nowUtcIso();
    let history: { status: string; at: string }[] = [];
    try {
      history = JSON.parse(appt.status_history_json || '[]');
    } catch {
      history = [];
    }
    history.push({ status: 'canceled', at: now });

    const stmts = [
      c.env.DB.prepare(
        `UPDATE appointments SET status = 'canceled', status_history_json = ?, updated_at = ? WHERE id = ? AND status IN ('pending','approved','upcoming')`
      ).bind(JSON.stringify(history), now, appt.id),
    ];
    if (appt.slot_id) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ? AND status = 'booked'
             AND EXISTS (SELECT 1 FROM appointments a WHERE a.id = ? AND a.slot_id = time_slots.id AND a.status = 'canceled')`
        ).bind(now, appt.slot_id, appt.id)
      );
    }
    const cancelResults = await c.env.DB.batch(stmts);
    if (cancelResults[0].meta.changes !== 1) {
      return c.json({ error: 'cannot_cancel', message: 'وضعیت نوبت هم‌زمان تغییر کرده است؛ دوباره بررسی کنید.' }, 409);
    }

    return c.json({ ok: true });
  });

  // Customer reschedule booking to another available slot in the same salon
  router.post('/my/bookings/:id/reschedule', async (c: AppContext) => {
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    if (!user && !guestId) return c.json({ error: 'unauthorized', message: 'لطفاً وارد حساب شوید.' }, 401);

    const apptId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const newSlotId = String(body?.slotId ?? '').trim();
    if (!newSlotId) {
      return c.json({ error: 'slot_required', message: 'انتخاب بازه زمانی جدید الزامی است.' }, 400);
    }

    const appt = await c.env.DB.prepare(
      `SELECT id, salon_id, slot_id, customer_user_id, guest_session_id, status, status_history_json, duration_mins
       FROM appointments WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(apptId)
      .first<{
        id: string;
        salon_id: string;
        slot_id: string | null;
        customer_user_id: string | null;
        guest_session_id: string | null;
        status: string;
        status_history_json: string;
        duration_mins: number;
      }>();

    if (!appt) return c.json({ error: 'not_found', message: 'نوبت یافت نشد.' }, 404);
    const owns =
      (user && appt.customer_user_id === user.id) ||
      (!user && guestId && appt.guest_session_id === guestId);
    if (!owns) return c.json({ error: 'forbidden', message: 'دسترسی مجاز نیست.' }, 403);

    if (!['pending', 'approved', 'upcoming'].includes(appt.status)) {
      return c.json({ error: 'cannot_reschedule', message: 'امکان تغییر زمان این نوبت وجود ندارد.' }, 400);
    }
    if (appt.slot_id === newSlotId) {
      return c.json({ error: 'same_slot', message: 'بازه انتخاب‌شده با زمان فعلی یکی است.' }, 400);
    }

    const now = nowUtcIso();
    const newSlot = await c.env.DB.prepare(
      `SELECT ts.id, ts.barber_id, ts.start_at, sb.name AS barber_name
       FROM time_slots ts
       JOIN salon_barbers sb ON sb.id = ts.barber_id
       WHERE ts.id = ? AND ts.salon_id = ? AND ts.deleted_at IS NULL
         AND sb.deleted_at IS NULL AND sb.is_active = 1
         AND ts.start_at > ? AND ts.status = 'available'`
    )
      .bind(newSlotId, appt.salon_id, now)
      .first<{ id: string; barber_id: string; start_at: string; barber_name: string }>();

    if (!newSlot) {
      return c.json({ error: 'slot_unavailable', message: 'بازه زمانی انتخاب‌شده آزاد نیست.' }, 409);
    }

    // Atomically claim the new slot first so concurrent bookings cannot steal it
    const claimNew = await c.env.DB.prepare(
      `UPDATE time_slots SET status = 'booked', held_until = NULL, held_by_user_id = NULL, held_by_guest_id = NULL, updated_at = ?
       WHERE id = ? AND salon_id = ? AND status = 'available' AND deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM appointments a
            WHERE a.id <> ? AND a.barber_id = ? AND a.deleted_at IS NULL
              AND a.status IN ('pending', 'approved', 'upcoming', 'completed')
              AND datetime(a.start_at) < datetime(?, '+' || ? || ' minutes')
              AND datetime(?) < datetime(a.start_at, '+' || a.duration_mins || ' minutes')
         )`
    )
      .bind(now, newSlot.id, appt.salon_id, appt.id, newSlot.barber_id, newSlot.start_at, appt.duration_mins, newSlot.start_at)
      .run();

    if (claimNew.meta.changes !== 1) {
      return c.json({ error: 'slot_unavailable', message: 'این زمان هم‌زمان رزرو شد یا با نوبت دیگری هم‌پوشانی دارد؛ زمان دیگری انتخاب کنید.' }, 409);
    }

    let history: unknown[] = [];
    try {
      history = JSON.parse(appt.status_history_json || '[]');
    } catch {
      history = [];
    }
    history.push({ status: 'rescheduled', startAt: newSlot.start_at, at: now });

    const stmts = [
      c.env.DB.prepare(
        `UPDATE appointments
         SET slot_id = ?, barber_id = ?, barber_name = ?, start_at = ?, status_history_json = ?, updated_at = ?
         WHERE id = ? AND status IN ('pending','approved','upcoming') AND slot_id IS ?`
      ).bind(newSlot.id, newSlot.barber_id, newSlot.barber_name, newSlot.start_at, JSON.stringify(history), now, appt.id, appt.slot_id),
    ];
    if (appt.slot_id) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ? AND status = 'booked'
             AND EXISTS (SELECT 1 FROM appointments a WHERE a.id = ? AND a.slot_id = ?)`
        ).bind(now, appt.slot_id, appt.id, newSlot.id)
      );
    }
    try {
      const rescheduleResults = await c.env.DB.batch(stmts);
      if (rescheduleResults[0].meta.changes !== 1) throw new Error('appointment_changed');
    } catch {
      await c.env.DB.prepare(
        `UPDATE time_slots SET status = 'available', updated_at = ? WHERE id = ? AND status = 'booked'`
      ).bind(nowUtcIso(), newSlot.id).run().catch(() => undefined);
      return c.json({ error: 'slot_unavailable', message: 'این زمان با نوبت دیگری هم‌پوشانی دارد؛ زمان دیگری انتخاب کنید.' }, 409);
    }

    return c.json({ ok: true, startAt: newSlot.start_at, barberName: newSlot.barber_name });
  });


  // Secure coordination chat with the appointment's barber (no phone exchange).
  router.get('/my/bookings/:id/messages', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appt = await loadAppointmentChat(c, c.req.param('id') ?? '');
    if (!appt) return c.json({ error: 'not_found' }, 404);
    const role = await appointmentChatRole(c, appt, user.id, user.role);
    if (!role) return c.json({ error: 'forbidden' }, 403);
    await c.env.DB.prepare(
      `UPDATE appointment_messages SET read_at = ?
        WHERE appointment_id = ? AND sender_role != ? AND read_at IS NULL`
    ).bind(nowUtcIso(), appt.id, role).run().catch(() => undefined);
    return c.json({
      role,
      appointment: {
        id: appt.id, bookingCode: appt.booking_code, salonName: appt.salon_name,
        barberName: appt.barber_name, services: appt.services_text,
        startAt: appt.start_at, status: appt.status,
      },
      messages: await listAppointmentMessages(c, appt.id),
    });
  });

  router.post('/my/bookings/:id/messages', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const appt = await loadAppointmentChat(c, c.req.param('id') ?? '');
    if (!appt) return c.json({ error: 'not_found' }, 404);
    const role = await appointmentChatRole(c, appt, user.id, user.role);
    if (!role) return c.json({ error: 'forbidden' }, 403);
    const body = await readJsonBody(c);
    const result = await sendAppointmentMessage(c, appt, user.id, role, String(body?.body ?? ''));
    if (!result.ok) return c.json({ error: result.error, message: result.message }, 400);
    return c.json({ ok: true, messages: await listAppointmentMessages(c, appt.id) }, 201);
  });

  router.post('/my/bookings/:id/review', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    if (!(await isFlagEnabled(c, 'reviews'))) {
      return c.json({ error: 'feature_disabled', message: 'ثبت نظر موقتاً غیرفعال است.' }, 403);
    }
    const apptId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const rating = Math.max(1, Math.min(5, Number(body?.rating ?? 5)));
    const comment = String(body?.comment ?? '').trim();
    if (comment.length < 4 || comment.length > 800) {
      return c.json({ error: 'invalid_comment', message: 'متن نظر باید بین ۴ تا ۸۰۰ کاراکتر باشد.' }, 400);
    }

    const appt = await c.env.DB.prepare(
      `SELECT id, salon_id, customer_user_id, status, reviewed FROM appointments WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(apptId)
      .first<{
        id: string;
        salon_id: string;
        customer_user_id: string | null;
        status: string;
        reviewed: number;
      }>();

    if (!appt || appt.customer_user_id !== user.id) return c.json({ error: 'forbidden' }, 403);
    if (appt.status !== 'completed') {
      return c.json({ error: 'not_completed', message: 'فقط پس از انجام نوبت امکان ثبت نظر وجود دارد.' }, 400);
    }
    if (appt.reviewed === 1) {
      return c.json({ error: 'already_reviewed', message: 'قبلاً برای این نوبت نظر ثبت کرده‌اید.' }, 409);
    }

    const now = nowUtcIso();
    try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO reviews (id, salon_id, appointment_id, user_id, author_name, rating, comment, moderation_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
      ).bind(newUlid(), appt.salon_id, appt.id, user.id, user.full_name, rating, comment),
      c.env.DB.prepare(`UPDATE appointments SET reviewed = 1, updated_at = ? WHERE id = ? AND reviewed = 0`).bind(now, appt.id),
    ]);
    } catch {
      return c.json({ error: 'already_reviewed', message: 'قبلاً برای این نوبت نظر ثبت کرده‌اید.' }, 409);
    }

    return c.json({ ok: true, moderationStatus: 'pending' }, 201);
  });

  // Persistent Cart (DB-backed for User and Guest)
  router.get('/cart', async (c: AppContext) => {
    return c.json(await buildCartResponse(c));
  });

  router.post('/cart/items', async (c: AppContext) => {
    if (!(await checkRateLimit(c, 'cart_write', getClientIp(c), 60, 600))) {
      return c.json({ error: 'rate_limited' }, 429);
    }
    const actor = c.get('authUser');
    if (actor?.role !== 'owner' && actor?.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'store');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }
    if (!(await isFlagEnabled(c, 'store'))) {
      return c.json({ error: 'feature_disabled', message: 'فروشگاه موقتاً غیرفعال است.' }, 403);
    }
    const body = await readJsonBody(c);
    const productKey = String(body?.productId ?? '').trim();
    const rawQty = Number(body?.quantity ?? 1);
    const qty = Number.isFinite(rawQty) ? Math.max(1, Math.min(50, Math.floor(rawQty))) : 1;

    const prod = await c.env.DB.prepare(
      `SELECT id, stock_qty, delivery_type FROM products WHERE (id = ? OR slug = ?) AND is_active = 1 AND deleted_at IS NULL`
    )
      .bind(productKey, productKey)
      .first<{ id: string; stock_qty: number; delivery_type: string }>();

    if (!prod) return c.json({ error: 'product_not_found', message: 'کالا یافت نشد.' }, 404);
    const stockCap = prod.delivery_type === 'physical' ? prod.stock_qty : 1;
    if (stockCap < 1) return c.json({ error: 'out_of_stock', message: 'موجودی کالا تمام شده است.' }, 400);

    const user = c.get('authUser');
    const now = nowUtcIso();

    if (user) {
      let cart = await c.env.DB.prepare(`SELECT id FROM carts WHERE user_id = ?`)
        .bind(user.id)
        .first<{ id: string }>();
      if (!cart) {
        const cartId = newUlid();
        await c.env.DB.prepare(`INSERT INTO carts (id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?)`)
          .bind(cartId, user.id, now, now)
          .run();
        cart = { id: cartId };
      }
      const lineCount = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM cart_items WHERE cart_id = ? AND product_id != ?`
      ).bind(cart.id, prod.id).first<{ n: number }>();
      if ((lineCount?.n ?? 0) >= 50) return c.json({ error: 'cart_full', message: 'سبد خرید حداکثر ۵۰ قلم دارد.' }, 400);
      await c.env.DB.prepare(
        `INSERT INTO cart_items (id, cart_id, product_id, quantity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(cart_id, product_id) DO UPDATE SET
           quantity = MIN(?, cart_items.quantity + excluded.quantity),
           updated_at = excluded.updated_at`
      )
        .bind(newUlid(), cart.id, prod.id, Math.min(stockCap, qty), now, now, Math.min(50, stockCap))
        .run();
    } else {
      const guestId = await ensureOrReadGuestSession(c, true);
      const guest = await c.env.DB.prepare(`SELECT cart_json FROM guest_sessions WHERE id = ?`)
        .bind(guestId!)
        .first<{ cart_json: string }>();
      let items: { productId: string; quantity: number }[] = [];
      try {
        const parsed = JSON.parse(guest?.cart_json || '[]');
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
      const idx = items.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        items[idx].quantity = Math.min(50, stockCap, items[idx].quantity + qty);
      } else {
        if (items.length >= 50) return c.json({ error: 'cart_full', message: 'سبد خرید حداکثر ۵۰ قلم دارد.' }, 400);
        items.push({ productId: prod.id, quantity: Math.min(50, stockCap, qty) });
      }
      const upd = await c.env.DB.prepare(
        `UPDATE guest_sessions SET cart_json = ?, updated_at = ? WHERE id = ? AND cart_json = ?`
      ).bind(JSON.stringify(items), now, guestId!, guest?.cart_json ?? '[]').run();
      if (upd.meta.changes !== 1) {
        return c.json({ error: 'cart_changed', message: 'سبد هم‌زمان تغییر کرد؛ دوباره تلاش کنید.' }, 409);
      }
    }

    return c.json(await buildCartResponse(c));
  });

  router.patch('/cart/items/:productId', async (c: AppContext) => {
    const productKey = c.req.param('productId') ?? '';
    const body = await readJsonBody(c);
    const rawQty = Number(body?.quantity ?? 1);
    const qty = Number.isFinite(rawQty) ? Math.floor(rawQty) : 0;
    const user = c.get('authUser');
    const now = nowUtcIso();

    const prod = await c.env.DB.prepare(
      `SELECT id, stock_qty FROM products WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`
    )
      .bind(productKey, productKey)
      .first<{ id: string; stock_qty: number }>();
    const prodId = prod?.id ?? productKey;

    if (user) {
      const cart = await c.env.DB.prepare(`SELECT id FROM carts WHERE user_id = ?`)
        .bind(user.id)
        .first<{ id: string }>();
      if (cart) {
        if (qty <= 0) {
          await c.env.DB.prepare(`DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?`)
            .bind(cart.id, prodId)
            .run();
        } else {
          await c.env.DB.prepare(`UPDATE cart_items SET quantity = ?, updated_at = ? WHERE cart_id = ? AND product_id = ?`)
            .bind(Math.min(50, prod?.stock_qty ?? 50, qty), now, cart.id, prodId)
            .run();
        }
      }
    } else {
      const guestId = await ensureOrReadGuestSession(c, false);
      if (guestId) {
        const guest = await c.env.DB.prepare(`SELECT cart_json FROM guest_sessions WHERE id = ?`)
          .bind(guestId)
          .first<{ cart_json: string }>();
        let items: { productId: string; quantity: number }[] = [];
        try {
          items = JSON.parse(guest?.cart_json || '[]');
        } catch {
          items = [];
        }
        items =
          qty <= 0
            ? items.filter((i) => i.productId !== prodId)
            : items.map((i) =>
                i.productId === prodId ? { ...i, quantity: Math.min(50, prod?.stock_qty ?? 50, qty) } : i
              );
        await c.env.DB.prepare(`UPDATE guest_sessions SET cart_json = ?, updated_at = ? WHERE id = ?`)
          .bind(JSON.stringify(items), now, guestId)
          .run();
      }
    }

    return c.json(await buildCartResponse(c));
  });

  router.delete('/cart/items/:productId', async (c: AppContext) => {
    const productKey = c.req.param('productId') ?? '';
    const user = c.get('authUser');
    const prod = await c.env.DB.prepare(`SELECT id FROM products WHERE id = ? OR slug = ?`)
      .bind(productKey, productKey)
      .first<{ id: string }>();
    const prodId = prod?.id ?? productKey;

    if (user) {
      const cart = await c.env.DB.prepare(`SELECT id FROM carts WHERE user_id = ?`)
        .bind(user.id)
        .first<{ id: string }>();
      if (cart) {
        await c.env.DB.prepare(`DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?`)
          .bind(cart.id, prodId)
          .run();
      }
    } else {
      const guestId = await ensureOrReadGuestSession(c, false);
      if (guestId) {
        const guest = await c.env.DB.prepare(`SELECT cart_json FROM guest_sessions WHERE id = ?`)
          .bind(guestId)
          .first<{ cart_json: string }>();
        let items: { productId: string; quantity: number }[] = [];
        try {
          items = JSON.parse(guest?.cart_json || '[]');
        } catch {
          items = [];
        }
        items = items.filter((i) => i.productId !== prodId);
        await c.env.DB.prepare(`UPDATE guest_sessions SET cart_json = ?, updated_at = ? WHERE id = ?`)
          .bind(JSON.stringify(items), nowUtcIso(), guestId)
          .run();
      }
    }
    return c.json(await buildCartResponse(c));
  });


  router.delete('/cart', async (c: AppContext) => {
    if (!(await checkRateLimit(c, 'cart_write', getClientIp(c), 60, 600))) {
      return c.json({ error: 'rate_limited' }, 429);
    }
    const user = c.get('authUser');
    if (user) {
      const cart = await c.env.DB.prepare(`SELECT id FROM carts WHERE user_id = ?`)
        .bind(user.id).first<{ id: string }>();
      if (cart) {
        await c.env.DB.batch([
          c.env.DB.prepare(`DELETE FROM cart_items WHERE cart_id = ?`).bind(cart.id),
          c.env.DB.prepare(`UPDATE carts SET updated_at = ? WHERE id = ?`).bind(nowUtcIso(), cart.id),
        ]);
      }
    } else {
      const guestId = await ensureOrReadGuestSession(c, false);
      if (guestId) {
        await c.env.DB.prepare(`UPDATE guest_sessions SET cart_json = '[]', updated_at = ? WHERE id = ?`)
          .bind(nowUtcIso(), guestId).run();
      }
    }
    return c.json(await buildCartResponse(c));
  });

  // Validate a discount code against the CURRENT server-side cart. Nothing
  // is reserved here; capacity is claimed atomically at checkout. Amounts
  // from the client are ignored entirely.
  router.post('/cart/discount-code', async (c: AppContext) => {
    const body = await readJsonBody(c);
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    const userKey = user ? `user:${user.id}` : guestId ? `guest:${guestId}` : `ip:${getClientIp(c)}`;
    const attemptIds = [userKey, `ip:${getClientIp(c)}`];
    if (!(await discountAttemptsAllowed(c, attemptIds))) {
      return c.json(
        { error: 'rate_limited', message: 'تلاش‌های ناموفق زیادی ثبت شده است؛ کمی بعد دوباره تلاش کنید.' },
        429
      );
    }
    const cart = await buildCartResponse(c);
    if (cart.items.length === 0) {
      return c.json({ error: 'empty_cart', message: 'سبد خرید خالی است.' }, 400);
    }
    try {
      const evaluated = await evaluateDiscount(
        c.env.DB,
        body?.code,
        cart.items.map((i) => ({ productId: i.productId, category: i.category, lineTotal: i.lineTotal })),
        userKey,
        // Precise reasons only for signed-in users; guests get a uniform
        // error so code existence/state cannot be enumerated.
        { preciseErrors: Boolean(user) }
      );
      return c.json({
        ok: true,
        code: evaluated.code,
        discountAmount: evaluated.discountAmount,
        subtotal: cart.subtotal,
        shippingFee: cart.shippingFee,
        totalAmount: cart.subtotal + cart.shippingFee - evaluated.discountAmount,
        occasion: evaluated.occasion,
      });
    } catch (err) {
      if (err instanceof DiscountError) {
        await recordFailedDiscountAttempt(c, attemptIds);
        return c.json({ error: err.code, message: err.message }, 400);
      }
      throw err;
    }
  });

  // Server-authoritative Checkout (supports Cart OR Direct Single Item)
  router.post('/orders/checkout', async (c: AppContext) => {
    const actor = c.get('authUser');
    if (actor?.role !== 'owner' && actor?.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'store');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }
    if (!(await isFlagEnabled(c, 'store'))) {
      return c.json({ error: 'feature_disabled', message: 'فروشگاه غیرفعال است.' }, 403);
    }
    const allowed = await checkRateLimit(c, 'checkout', getClientIp(c), 12, 600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'درخواست‌های زیاد، کمی صبر کنید.' }, 429);

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const user = c.get('authUser');
    if (!user) {
      return c.json(
        {
          error: 'auth_required',
          message: 'برای ثبت سفارش و دریافت کد رهگیری ارسال، لطفاً ابتدا وارد حساب کاربری شوید یا ثبت‌نام کنید.',
        },
        401
      );
    }
    const guestId: string | null = null;
    const customerName = String(body?.customerName ?? user?.full_name ?? '').trim().slice(0, 80);
    const customerPhone = String(body?.customerPhone ?? user?.phone ?? '').trim();
    const deliveryMethod = normalizeDeliveryMethod(body?.deliveryMethod);
    const deliveryAddress = String(body?.deliveryAddress ?? '').trim().slice(0, 500) || deliveryLabel(deliveryMethod);
    const idempotencyKey = body?.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : null;
    // Idempotent replay FIRST (before empty-cart / discount checks): a
    // retried checkout with the same key returns the original order —
    // cart already cleared, discount already consumed exactly once —
    // instead of decrementing stock or discount capacity again.
    if (idempotencyKey) {
      const existing = await c.env.DB.prepare(
        `SELECT o.order_code, o.order_group_id AS group_id, g.group_code, g.total_amount, g.payment_expires_at,
                g.discount_amount, g.discount_code_text
           FROM store_orders o
           LEFT JOIN order_groups g ON g.id = o.order_group_id
          WHERE o.customer_user_id = ?
            AND substr(o.idempotency_key, 1, length(?) + 1) = ? || ':'
            AND o.deleted_at IS NULL
          ORDER BY o.created_at ASC`
      )
        .bind(user.id, idempotencyKey, idempotencyKey)
        .all<{ order_code: string; group_id: string | null; group_code: string | null; total_amount: number | null; payment_expires_at: string | null; discount_amount: number | null; discount_code_text: string | null }>();
      if (existing.results.length > 0) {
        const codes = existing.results.map((r) => r.order_code);
        return c.json(
          {
            orderCode: codes[0],
            orderCodes: codes,
            groupCode: existing.results[0].group_code,
            groupId: existing.results[0].group_id,
            telegramStartPayload: existing.results[0].group_id
              ? await telegramOrderClaimPayload(c, existing.results[0].group_id, existing.results[0].payment_expires_at)
              : null,
            totalAmount: existing.results[0].total_amount,
            discountAmount: existing.results[0].discount_amount ?? 0,
            discountCode: existing.results[0].discount_code_text ?? null,
            paymentMode: 'offline_test_no_gateway',
            idempotentReplay: true,
          },
          200
        );
      }
    }

    // Optional discount code; any client-supplied amount is ignored, the
    // server recomputes from DB prices at reservation time.
    const discountCodeRaw =
      typeof body?.discountCode === 'string' && body.discountCode.trim()
        ? body.discountCode
        : null;
    const discountAttemptIds = [`user:${user.id}`, `ip:${getClientIp(c)}`];
    if (discountCodeRaw && !(await discountAttemptsAllowed(c, discountAttemptIds))) {
      return c.json(
        { error: 'rate_limited', message: 'تلاش‌های ناموفق زیادی ثبت شده است؛ کمی بعد دوباره تلاش کنید.' },
        429
      );
    }

    if (customerName.length < 2 || !PHONE_RE.test(customerPhone)) {
      return c.json({ error: 'invalid_customer', message: 'نام و شماره موبایل معتبر وارد کنید.' }, 400);
    }
    const customerEmail = typeof body?.customerEmail === 'string' ? body.customerEmail.trim().slice(0, 120) : '';
    if (customerEmail && !EMAIL_RE.test(customerEmail)) {
      return c.json({ error: 'invalid_email', message: 'نشانی ایمیل معتبر وارد کنید.' }, 400);
    }
    // Province/city are dropdown values, re-validated here so a tampered
    // client cannot store a fake place. Older clients that send neither
    // keep working; sending one without a valid pair is rejected.
    const rawProvince = typeof body?.deliveryProvince === 'string' ? body.deliveryProvince.trim() : '';
    const rawCity = typeof body?.deliveryCity === 'string' ? body.deliveryCity.trim() : '';
    const deliveryProvince = canonicalIranProvince(rawProvince);
    const deliveryCity = deliveryProvince ? canonicalIranCity(deliveryProvince, rawCity) : null;
    if (deliveryMethod === 'city_courier' && (rawProvince || rawCity) && (!deliveryProvince || !deliveryCity)) {
      return c.json({ error: 'invalid_province_city', message: 'استان و شهر تحویل را از فهرست انتخاب کنید.' }, 400);
    }
    const deliveryPostalCode = normalizePostalCode(body?.deliveryPostalCode);
    if (!isValidPostalCode(deliveryPostalCode)) {
      return c.json({ error: 'invalid_postal_code', message: 'کد پستی باید ۱۰ رقم باشد.' }, 400);
    }
    const structuredDeliveryAddress =
      deliveryMethod === 'city_courier' && deliveryProvince && deliveryCity
        ? composeIranAddress({
            province: deliveryProvince,
            city: deliveryCity,
            address: deliveryAddress,
            postalCode: deliveryPostalCode,
          })
        : deliveryAddress;


    // Build target items: either explicit single-item quick order OR DB cart
    let requestedItems: { productId: string; quantity: number }[] = [];
    const directProductId = body?.productId ? String(body.productId).trim() : null;
    if (directProductId) {
      const rawQty = Number(body?.quantity ?? 1);
      const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(50, Math.floor(rawQty))) : 1;
      requestedItems = [{ productId: directProductId, quantity }];
    } else {
      const cartData = await buildCartResponse(c);
      requestedItems = cartData.items.map((i) => ({ productId: i.productId, quantity: i.quantity }));
    }

    if (requestedItems.length === 0 || requestedItems.length > 50) {
      return c.json({ error: 'empty_cart', message: 'سبد خرید خالی یا بیش از حد بزرگ است.' }, 400);
    }
    // Duplicate lines for one finite product are one reservation, never two
    // chances to race past the stock check.
    requestedItems = [...requestedItems.reduce((map, item) => {
      map.set(item.productId, Math.min(50, (map.get(item.productId) ?? 0) + item.quantity));
      return map;
    }, new Map<string, number>())].map(([productId, quantity]) => ({ productId, quantity }));
    const unpaid = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n FROM order_groups
        WHERE customer_user_id = ? AND payment_status IN ('unpaid', 'pending')`
    ).bind(user.id).first<{ n: number }>();
    if ((unpaid?.n ?? 0) >= 3 && !idempotencyKey) {
      return c.json({ error: 'too_many_unpaid', message: 'چند سفارش پرداخت‌نشده دارید؛ ابتدا آن‌ها را پرداخت یا لغو کنید.' }, 429);
    }

    const now = nowUtcIso();
    const cardSettings = await getCardPaymentSettings(c.env.DB, c.env);
    const paymentExpiresAt = new Date(
      Date.now() + cardSettings.expiryMinutes * 60_000
    ).toISOString();
    const groupId = newUlid();
    const groupCode = await generateUniqueCode(c.env.DB, 'order_groups.group_code', 'GRP');

    const resolvedLines: {
      id: string;
      name: string;
      category: string;
      price: number;
      supply_type: 'warehouse' | 'partner';
      commission_rate: number;
      seller_salon_id: string | null;
      seller_name: string;
      quantity: number;
      delivery_type: string;
    }[] = [];

    for (const reqItem of requestedItems) {
      const prod = await c.env.DB.prepare(
        `SELECT id, name, category, price, discount_price, supply_type, commission_rate, seller_salon_id, seller_name, stock_qty, delivery_type
         FROM products WHERE (id = ? OR slug = ?) AND is_active = 1 AND deleted_at IS NULL`
      )
        .bind(reqItem.productId, reqItem.productId)
        .first<{
          id: string;
          name: string;
          category: string;
          price: number;
          discount_price: number | null;
          supply_type: 'warehouse' | 'partner';
          commission_rate: number;
          seller_salon_id: string | null;
          seller_name: string;
          stock_qty: number;
          delivery_type: string;
        }>();

      if (!prod) return c.json({ error: 'product_not_found', message: 'کالای انتخاب‌شده یافت نشد.' }, 404);
      const quantity = prod.delivery_type === 'physical' ? reqItem.quantity : 1;
      if (prod.delivery_type === 'physical' && prod.stock_qty < quantity) {
        return c.json({ error: 'insufficient_stock', message: `موجودی «${prod.name}» هم‌اکنون کافی نیست؛ شاید کاربر دیگری همین لحظه آن را رزرو کرده باشد.` }, 409);
      }
      const effectiveUnit =
        prod.discount_price && prod.discount_price > 0 && prod.discount_price < prod.price
          ? prod.discount_price
          : prod.price;
      resolvedLines.push({
        id: prod.id,
        name: prod.name,
        category: prod.category,
        price: effectiveUnit,
        supply_type: prod.supply_type,
        commission_rate: prod.commission_rate,
        seller_salon_id: prod.seller_salon_id,
        seller_name: prod.seller_name,
        quantity,
        delivery_type: prod.delivery_type,
      });
    }

    // Claim discount capacity atomically BEFORE touching stock; if any later
    // step fails, both the reservation and the stock are rolled back.
    let discountReservation: DiscountReservation | null = null;
    if (discountCodeRaw) {
      try {
        discountReservation = await reserveDiscountUsage(c.env.DB, {
          rawCode: discountCodeRaw,
          lines: resolvedLines.map((l) => ({
            productId: l.id,
            category: l.category,
            lineTotal: l.price * l.quantity,
          })),
          userKey: `user:${user.id}`,
          userId: user.id,
          preciseErrors: true,
          risk: {
            pepper: c.env.SESSION_PEPPER,
            email: user.email, phone: customerPhone, ip: getClientIp(c),
            deviceId: typeof body?.deviceId === 'string' ? body.deviceId.slice(0, 80) : null,
            userAgent: c.req.header('user-agent') ?? null,
            address: structuredDeliveryAddress, recipientName: customerName,
          },
        });
      } catch (err) {
        if (err instanceof DiscountError) {
          await recordFailedDiscountAttempt(c, discountAttemptIds);
          return c.json({ error: err.code, message: err.message }, 400);
        }
        throw err;
      }
    }
    const discountAmount = discountReservation?.discountAmount ?? 0;

    // Stock decrement + order creation commit in ONE batch below
    // (checkoutGuard.ts): no crash window can leak inventory without
    // an order, and no order can exist without its stock claim.
    const subtotal = resolvedLines.reduce((s, l) => s + l.price * l.quantity, 0);
    const shippingFee = !resolvedLines.some((l) => l.delivery_type === 'physical') || deliveryMethod === 'salon_pickup' || subtotal >= 1_500_000 ? 0 : 150_000;
    const totalGroupAmount = subtotal + shippingFee - discountAmount;

    const stockCond = stockAvailableCondition(
      resolvedLines.filter((l) => l.delivery_type === 'physical')
        .map((l) => ({ productId: l.id, quantity: l.quantity })));
    const stmts = [
      c.env.DB.prepare(
        `INSERT INTO order_groups
          (id, group_code, customer_user_id, guest_session_id, subtotal_amount, shipping_fee, discount_amount, total_amount,
           delivery_method, delivery_address, customer_name, customer_phone, payment_status, payment_expires_at, created_at,
           discount_code_id, discount_code_text)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?, ?, ?
          WHERE ${stockCond.sql}`
      ).bind(
        groupId,
        groupCode,
        user?.id ?? null,
        user ? null : guestId,
        subtotal,
        shippingFee,
        discountAmount,
        totalGroupAmount,
        deliveryMethod,
        structuredDeliveryAddress,
        customerName,
        customerPhone,
        paymentExpiresAt,
        now,
        discountReservation?.discountCodeId ?? null,
        discountReservation?.code ?? null,
        ...stockCond.binds
      ),
      // Aborts (rolls back) the whole batch if the group was skipped
      // because stock ran out; deleted again at the end of the batch.
      checkoutGuardInsert(c.env.DB, groupId),
      ...resolvedLines.filter((l) => l.delivery_type === 'physical').map((line) =>
        c.env.DB.prepare(
          `UPDATE products
              SET stock_qty = stock_qty - ?, popularity = popularity + 1, updated_at = ?
            WHERE id = ? AND is_active = 1 AND deleted_at IS NULL AND stock_qty >= ?`
        ).bind(line.quantity, now, line.id, line.quantity)),
    ];
    if (discountReservation) {
      stmts.push(redemptionInsertStatement(c.env.DB, discountReservation, groupId));
    }

    const createdOrders: { id: string; code: string }[] = [];

    for (const line of resolvedLines) {
      const orderId = newUlid();
      const orderCode = await generateUniqueCode(c.env.DB, 'store_orders.order_code', 'ORD');
      createdOrders.push({ id: orderId, code: orderCode });

      const unitPrice = line.price;
      const totalPrice = unitPrice * line.quantity;
      const commRate = line.supply_type === 'warehouse' ? 0 : line.commission_rate;
      const commAmount = line.supply_type === 'warehouse' ? 0 : Math.round((totalPrice * commRate) / 100);
      const platformNet = line.supply_type === 'warehouse' ? totalPrice : commAmount;
      const sellerPayout = line.supply_type === 'warehouse' ? 0 : totalPrice - commAmount;

      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO store_orders (
            id, order_code, idempotency_key, order_group_id, product_id, product_name,
            customer_user_id, guest_session_id, quantity, unit_price, total_price,
            supply_type, commission_rate, commission_amount, platform_net_share, seller_payout,
            seller_salon_id, seller_name, customer_name, customer_phone,
            delivery_address, delivery_method, channel, payment_status, status, fulfillment_stage,
            tracking_note, status_history_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online_web', 'unpaid', 'pending', 'pending', ?, ?, ?, ?)`
        ).bind(
          orderId,
          orderCode,
          idempotencyKey ? `${idempotencyKey}:${line.id}` : null,
          groupId,
          line.id,
          line.name,
          user?.id ?? null,
          user ? null : guestId,
          line.quantity,
          unitPrice,
          totalPrice,
          line.supply_type,
          commRate,
          commAmount,
          platformNet,
          sellerPayout,
          line.seller_salon_id,
          line.seller_name,
          customerName,
          customerPhone,
          structuredDeliveryAddress,
          deliveryMethod,
          line.supply_type === 'warehouse'
            ? 'سفارش ثبت شد و در انتظار تأیید انبار مرکزی است'
            : `سفارش ثبت شد و در انتظار تأیید توسط ${line.seller_name} است`,
          JSON.stringify([{ from: null, to: 'pending', at: now }]),
          now,
          now
        )
      );

      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO financial_ledger (
            id, entry_type, order_id, salon_id, gross_amount, commission_amount, net_platform_amount, seller_payout_amount, status, note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?)`
        ).bind(
          newUlid(),
          line.supply_type === 'warehouse' ? 'warehouse_sale' : 'partner_commission',
          orderId,
          line.seller_salon_id,
          totalPrice,
          commAmount,
          platformNet,
          sellerPayout,
          `ثبت سفارش ${orderCode}`
        )
      );
    }

    if (!directProductId) {
      if (user) {
        stmts.push(
          c.env.DB.prepare(
            `DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = ?)`
          ).bind(user.id)
        );
      } else if (guestId) {
        stmts.push(
          c.env.DB.prepare(`UPDATE guest_sessions SET cart_json = '[]', updated_at = ? WHERE id = ?`).bind(
            now,
            guestId
          )
        );
      }
    }

    if (user) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status)
           VALUES (?, ?, 'in_app', 'order_created', ?, ?, 'sent')`
        ).bind(
          newUlid(),
          user.id,
          'سفارش شما ثبت شد',
          `سفارش با کد ${createdOrders.map((o) => o.code).join('، ')} ثبت گردید و در حال پیگیری است.`
        )
      );
    }

    stmts.push(checkoutGuardDelete(c.env.DB, groupId));
    try {
      await c.env.DB.batch(stmts);
    } catch (err) {
      // The batch is one transaction: stock, group, orders and ledger
      // either all committed or all rolled back — nothing to restore.
      // Only the discount reservation (claimed before the batch) is
      // handed back here.
      if (discountReservation) {
        await rollbackDiscountReservation(c.env.DB, discountReservation);
      }
      const short = resolvedLines.find((l) => l.delivery_type === 'physical');
      if (short) {
        const fresh = await c.env.DB.prepare(
          `SELECT stock_qty, is_active, deleted_at FROM products WHERE id = ?`
        ).bind(short.id).first<{ stock_qty: number; is_active: number; deleted_at: string | null }>()
          .catch(() => null);
        const anyShort = await Promise.all(resolvedLines
          .filter((l) => l.delivery_type === 'physical')
          .map(async (l) => {
            const row = l.id === short.id ? fresh : await c.env.DB.prepare(
              `SELECT stock_qty, is_active, deleted_at FROM products WHERE id = ?`
            ).bind(l.id).first<{ stock_qty: number; is_active: number; deleted_at: string | null }>()
              .catch(() => null);
            return !row || row.is_active !== 1 || row.deleted_at || row.stock_qty < l.quantity
              ? l : null;
          }));
        const lacking = anyShort.find(Boolean);
        if (lacking) {
          return c.json(
            { error: 'insufficient_stock', message: `موجودی «${lacking.name}» هم‌اکنون کافی نیست؛ کاربر دیگری همین لحظه آن را رزرو کرد. سفارش شما ثبت نشد.` },
            409
          );
        }
      }
      throw err;
    }
    for (const ord of createdOrders) {
      await recordOrderStatusEvent(c.env.DB, {
        orderId: ord.id,
        fromStatus: null,
        toStatus: 'pending',
        actorUserId: user?.id ?? null,
        actorRole: user?.role ?? 'anonymous',
        note: 'ثبت اولیه سفارش',
      });
    }

    const createdCodes = createdOrders.map((o) => o.code);
    if (discountReservation) {
      await writeDiscountAudit(c.env.DB, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'DISCOUNT_CODE_REDEEMED',
        discountCodeId: discountReservation.discountCodeId,
        metadata: { orderGroupId: groupId, discountAmount, channel: 'online_web' },
      });
    }
    await writeAuditLog(c, {
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? 'anonymous',
      action: 'ORDER_CHECKOUT_CREATED',
      targetType: 'order_groups',
      targetId: groupId,
      metadata: { orderCodes: createdCodes, totalGroupAmount },
    });

    return c.json(
      {
        orderCode: createdCodes[0],
        orderCodes: createdCodes,
        groupCode,
        groupId,
        telegramStartPayload: await telegramOrderClaimPayload(c, groupId, paymentExpiresAt),
        totalAmount: totalGroupAmount,
        discountAmount,
        discountCode: discountReservation?.code ?? null,
        paymentMode: 'offline_test_no_gateway',
      },
      201
    );
  });

  // --- Online payment (shared with the Telegram bot; inert until
  // PAYMENT_ENABLED=true and the gateway merchant secret is configured) ---
  router.post('/orders/group/:groupId/pay', async (c: AppContext) => {
    const user = c.get('authUser');
    if (!user) return c.json({ error: 'auth_required', message: 'ابتدا وارد حساب کاربری شوید.' }, 401);
    if (!isPaymentConfigured(c.env)) {
      return c.json({ error: 'payment_disabled', message: 'پرداخت آنلاین در حال حاضر فعال نیست.' }, 503);
    }
    const groupId = c.req.param('groupId') ?? '';
    const group = await c.env.DB.prepare(
      `SELECT id, customer_user_id, payment_status FROM order_groups WHERE id = ?`
    )
      .bind(groupId)
      .first<{ id: string; customer_user_id: string | null; payment_status: string }>();
    if (!group || (group.customer_user_id !== user.id && user.role !== 'owner' && !(user.permissions ?? []).includes('orders.manage'))) {
      return c.json({ error: 'not_found', message: 'سفارش یافت نشد.' }, 404);
    }
    const payment = await createPaymentForOrderGroup(c.env.DB, c.env, groupId, 'online_web');
    if (payment.alreadyPaid) return c.json({ ok: true, alreadyPaid: true });
    if (!payment.ok || !payment.payUrl) {
      return c.json({ error: 'gateway_error', message: 'ایجاد درخواست پرداخت ناموفق بود؛ دوباره تلاش کنید.' }, 502);
    }
    return c.json({ ok: true, payUrl: payment.payUrl });
  });

  // Gateway return URL. Amount/authority trust comes from payment_attempts,
  // never from query parameters; verification happens server-side here.
  router.get('/payments/zarinpal/callback', async (c: AppContext) => {
    const authority = c.req.query('Authority') ?? '';
    const status = c.req.query('Status') ?? '';
    const result = await verifyPaymentCallback(c.env.DB, c.env, authority, status);
    const origin = c.env.APP_ORIGIN.replace(/\/$/, '');
    const target = result.ok
      ? `${origin}/account?payment=success${result.refId ? `&ref=${encodeURIComponent(result.refId)}` : ''}`
      : `${origin}/account?payment=failed`;
    return c.redirect(target, 302);
  });

  router.get('/my/orders', async (c: AppContext) => {
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    if (!user && !guestId) return c.json({ orders: [] });

    const rows = user
      ? await c.env.DB.prepare(
          `SELECT id, order_code, order_group_id, product_id, product_name, quantity, unit_price, total_price,
                  supply_type, seller_salon_id, seller_name, customer_name, customer_phone, delivery_address,
                  delivery_method, channel, payment_status,
                  COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
                  tracking_note, tracking_code_post, rejection_reason, created_at
           FROM store_orders WHERE customer_user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`
        )
          .bind(user.id)
          .all()
      : await c.env.DB.prepare(
          `SELECT id, order_code, order_group_id, product_id, product_name, quantity, unit_price, total_price,
                  supply_type, seller_salon_id, seller_name, customer_name, customer_phone, delivery_address,
                  delivery_method, channel, payment_status,
                  COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
                  tracking_note, tracking_code_post, rejection_reason, created_at
           FROM store_orders WHERE guest_session_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`
        )
          .bind(guestId!)
          .all();

    const orders = await Promise.all((rows.results as Array<Record<string, unknown>>).map(async (row) => ({
      ...row,
      telegramStartPayload: row.order_group_id && row.payment_status !== 'paid'
        ? await telegramOrderClaimPayload(c, String(row.order_group_id), new Date(Date.now() + 2 * 3600_000).toISOString())
        : null,
    })));
    return c.json({ orders });
  });

  router.get('/my/orders/:id', async (c: AppContext) => {
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    if (!user && !guestId) return c.json({ error: 'unauthorized' }, 401);

    const id = c.req.param('id') ?? '';
    const order = await c.env.DB.prepare(
      `SELECT id, order_code, order_group_id, product_id, product_name, quantity, unit_price, total_price,
              supply_type, seller_salon_id, seller_name, customer_user_id, guest_session_id,
              customer_name, customer_phone, delivery_address, delivery_method, payment_status,
              COALESCE(NULLIF(fulfillment_stage, ''), status) AS status,
              tracking_note, tracking_code_post, rejection_reason, created_at
       FROM store_orders WHERE (id = ? OR order_code = ?) AND deleted_at IS NULL`
    )
      .bind(id, id)
      .first<Record<string, unknown>>();

    if (!order) return c.json({ error: 'not_found', message: 'سفارش یافت نشد.' }, 404);
    const owns =
      (user && order.customer_user_id === user.id) ||
      (!user && guestId && order.guest_session_id === guestId);
    if (!owns) return c.json({ error: 'forbidden', message: 'دسترسی به این سفارش مجاز نیست.' }, 403);

    const eventsRes = await c.env.DB.prepare(
      `SELECT id, order_id, from_status, to_status, actor_role, note, created_at
       FROM order_status_events WHERE order_id = ? ORDER BY created_at ASC`
    )
      .bind(String(order.id))
      .all();

    return c.json({ order, events: eventsRes.results });
  });

  router.post('/my/orders/:id/cancel', async (c: AppContext) => {
    const user = c.get('authUser');
    const guestId = user ? null : await ensureOrReadGuestSession(c, false);
    if (!user && !guestId) return c.json({ error: 'unauthorized', message: 'ابتدا وارد شوید.' }, 401);

    const id = c.req.param('id') ?? '';
    const order = await c.env.DB.prepare(
      `SELECT id, order_code, order_group_id, product_id, quantity, customer_user_id, guest_session_id, payment_status,
              COALESCE(NULLIF(fulfillment_stage, ''), status) AS current_stage, status_history_json
       FROM store_orders WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{
        id: string;
        order_code: string;
        order_group_id: string | null;
        product_id: string;
        quantity: number;
        customer_user_id: string | null;
        guest_session_id: string | null;
        payment_status: string;
        current_stage: string;
        status_history_json: string;
      }>();

    if (!order) return c.json({ error: 'not_found', message: 'سفارش یافت نشد.' }, 404);
    const owns =
      (user && order.customer_user_id === user.id) ||
      (!user && guestId && order.guest_session_id === guestId);
    if (!owns) return c.json({ error: 'forbidden', message: 'دسترسی مجاز نیست.' }, 403);

    if (order.payment_status === 'paid') {
      return c.json(
        {
          error: 'paid_order_refund_via_support',
          message: 'این سفارش پرداخت شده است؛ برای لغو و بازپرداخت با پشتیبانی در تماس باشید.',
        },
        409
      );
    }

    if (!['pending', 'confirmed', 'preparing'].includes(order.current_stage)) {
      return c.json(
        { error: 'cannot_cancel_after_shipped', message: 'سفارش پس از ارسال یا تحویل قابل لغو نیست.' },
        400
      );
    }

    const now = nowUtcIso();
    let history: unknown[] = [];
    try {
      history = JSON.parse(order.status_history_json || '[]');
    } catch {
      history = [];
    }
    history.push({ from: order.current_stage, to: 'canceled', at: now, by: user?.id ?? 'guest', note: 'لغو توسط مشتری' });

    // Conditional gate first: only the request that actually transitions
    // the order may restore stock, so parallel cancels cannot double-restore.
    const gate = await c.env.DB.prepare(
      `UPDATE store_orders
       SET status = 'canceled', fulfillment_stage = 'canceled',
           rejection_reason = 'لغو توسط مشتری پیش از ارسال',
           status_history_json = ?, updated_at = ?
       WHERE id = ? AND payment_status != 'paid'
         AND COALESCE(NULLIF(fulfillment_stage, ''), status) IN ('pending', 'confirmed', 'preparing')`
    )
      .bind(JSON.stringify(history), now, order.id)
      .run();
    if (gate.meta.changes !== 1) {
      return c.json(
        { error: 'cannot_cancel_after_shipped', message: 'این سفارش دیگر قابل لغو نیست.' },
        409
      );
    }
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ? AND delivery_type = 'physical'`
      ).bind(order.quantity, now, order.product_id),
      c.env.DB.prepare(
        `UPDATE financial_ledger SET status = 'reversed' WHERE order_id = ?`
      ).bind(order.id),
    ]);
    // Give the discount usage back only if every line of the unpaid group
    // is now canceled (single-line cancel of a multi-line group keeps it).
    await maybeReleaseDiscountForCanceledGroup(c.env.DB, order.order_group_id, {
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? 'customer',
    });

    await recordOrderStatusEvent(c.env.DB, {
      orderId: order.id,
      fromStatus: order.current_stage,
      toStatus: 'canceled',
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? 'customer',
      note: 'لغو توسط مشتری پیش از ارسال و بازگشت موجودی کالا',
    });

    return c.json({ ok: true, status: 'canceled' });
  });

  // Partner Registration + Real R2 Document Upload
  router.post('/partner-applications', async (c: AppContext) => {
    const actor = c.get('authUser');
    if (!actor) {
      return c.json(
        {
          error: 'auth_required',
          message: 'برای ثبت درخواست همکاری و بارگذاری مدارک، لطفاً ابتدا وارد حساب کاربری شوید یا ثبت‌نام کنید.',
        },
        401
      );
    }
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'partner_register');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }
    const allowed = await checkRateLimit(c, 'partner_app', getClientIp(c), 5, 3600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز است.' }, 429);

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const salonName = String(body?.salonName ?? '').trim();
    const ownerName = String(body?.ownerName ?? '').trim();
    const phone = String(body?.phone ?? '').trim();
    const neighborhood = String(body?.neighborhood ?? '').trim();
    const address = String(body?.address ?? '').trim();
    const telegramId = String(body?.telegramId ?? '').trim();
    const instagramId = String(body?.instagramId ?? '').trim();
    const genderTarget = body?.genderTarget === 'women' ? 'women' : 'men';
    const rawDocsSummary = String(body?.docsSummary ?? '').trim();

    if (genderTarget === 'women' && !(await isFlagEnabled(c, 'women_section'))) {
      return c.json(
        {
          error: 'feature_disabled',
          message: 'ثبت‌نام آرایشگاه‌های زنانه در نسخه اول غیرفعال است و به‌زودی فعال می‌شود.',
        },
        403
      );
    }

    if (salonName.length < 2 || ownerName.length < 2 || !PHONE_RE.test(phone) || !address) {
      return c.json({ error: 'invalid_input', message: 'لطفاً تمام فیلدهای الزامی را تکمیل کنید.' }, 400);
    }

    const user = c.get('authUser');
    const id = newUlid();
    const now = nowUtcIso();
    const docsSummary = `[نوع سالن: ${genderTarget === 'women' ? 'زنانه' : 'مردانه'}] ${rawDocsSummary || 'در انتظار بارگذاری مدارک'}`;

    await c.env.DB.prepare(
      `INSERT INTO partner_applications (
        id, applicant_user_id, salon_name, owner_name, phone, neighborhood, address,
        telegram_id, instagram_id, docs_summary, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
      .bind(
        id,
        user?.id ?? null,
        salonName,
        ownerName,
        phone,
        neighborhood || 'سایر مناطق شیراز',
        address,
        telegramId,
        instagramId,
        docsSummary,
        now,
        now
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? 'anonymous',
      action: 'PARTNER_APPLICATION_SUBMITTED',
      targetType: 'partner_applications',
      targetId: id,
    });

    const uploadExp = Math.floor(Date.now() / 1000) + 1800;
    const uploadSig = await hashWithPepper(`partner-upload:${id}:${uploadExp}`, c.env.SESSION_PEPPER);
    const uploadToken = `${uploadExp}.${uploadSig}`;

    return c.json({ id, status: 'pending', uploadToken }, 201);
  });

  router.post('/partner-applications/:id/documents', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, 'doc_upload', getClientIp(c), 20, 3600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد آپلود بیش از حد مجاز است.' }, 429);

    const appId = c.req.param('id') ?? '';
    const appRow = await c.env.DB.prepare(
      `SELECT id, applicant_user_id, status FROM partner_applications WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(appId)
      .first<{ id: string; applicant_user_id: string | null; status: string }>();

    if (!appRow) return c.json({ error: 'application_not_found' }, 404);

    const formData = await c.req.formData();
    const user = c.get('authUser');
    const rawUploadToken = String(c.req.header('X-Upload-Token') || formData.get('uploadToken') || '').trim();

    let authorizedUpload = Boolean(user && appRow.applicant_user_id && appRow.applicant_user_id === user.id);
    if (!authorizedUpload && rawUploadToken) {
      const [expStr, sig] = rawUploadToken.split('.');
      const exp = Number.parseInt(expStr ?? '', 10);
      if (expStr && sig && Number.isFinite(exp) && exp >= Math.floor(Date.now() / 1000)) {
        const expected = await hashWithPepper(`partner-upload:${appId}:${expStr}`, c.env.SESSION_PEPPER);
        if (timingSafeEqualStr(sig, expected)) {
          authorizedUpload = true;
        }
      }
    }
    if (!authorizedUpload) {
      return c.json({ error: 'forbidden_upload', message: 'مجوز بارگذاری مدارک برای این پرونده معتبر نیست.' }, 403);
    }
    if (appRow.status !== 'pending') {
      return c.json({ error: 'application_closed', message: 'این پرونده دیگر در حال بررسی نیست.' }, 409);
    }
    const docQuota = await c.env.DB.prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS bytes
         FROM partner_documents WHERE application_id = ? AND deleted_at IS NULL`
    ).bind(appId).first<{ n: number; bytes: number }>();
    if ((docQuota?.n ?? 0) >= 8 || (docQuota?.bytes ?? 0) >= 20 * 1024 * 1024) {
      return c.json({ error: 'document_quota', message: 'سقف تعداد/حجم مدارک این پرونده پر شده است.' }, 413);
    }

    const docTypeRaw = String(formData.get('docType') ?? 'license');
    const docType = ['license', 'deed', 'national_id', 'salon_photo'].includes(docTypeRaw)
      ? docTypeRaw
      : 'license';
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return c.json({ error: 'missing_file', message: 'فایلی ارسال نشد.' }, 400);
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return c.json({ error: 'invalid_file_size', message: 'حجم فایل باید بین ۱ بایت تا ۵ مگابایت باشد.' }, 400);
    }
    if (!ALLOWED_MIME.has(file.type)) {
      return c.json(
        { error: 'invalid_file_type', message: 'فقط فرمت‌های JPG، PNG، WebP و PDF مجاز هستند.' },
        400
      );
    }

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    if (!validateFileMagicBytes(rawBytes, file.type)) {
      return c.json(
        { error: 'invalid_file_signature', message: 'محتوای فایل با فرمت انتخاب‌شده مطابقت ندارد.' },
        400
      );
    }

    // Private docs are admin-only, but EXIF/GPS in an ID/license photo
    // must not be retained at all. PDFs are stored as-is.
    const bytes =
      file.type === 'application/pdf' ? rawBytes : stripImageMetadata(rawBytes, file.type);
    const digest = await sha256Hex(bytes.buffer as ArrayBuffer);
    const docId = newUlid();
    const safeExt =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
    const storageKey = `partner-docs/${appId}/${docId}.${safeExt}`;

    const provider = await storePrivateDocument(c.env, {
      docId,
      applicationId: appId,
      docType,
      storageKey,
      originalFilename: `document.${safeExt}`,
      mimeType: file.type,
      sizeBytes: bytes.length,
      sha256: digest,
      uploadedBy: user?.id ?? null,
      bytes,
    });

    return c.json(
      { id: docId, docType, storageProvider: provider, sizeBytes: bytes.length },
      201
    );
  });

  // Complaints & Tracking
  router.post('/complaints', async (c: AppContext) => {
    const actor = c.get('authUser');
    if (!actor) {
      return c.json(
        {
          error: 'auth_required',
          message: 'برای ثبت شکایت، نظر یا پیشنهاد و دریافت پاسخ در حساب کاربری، لطفاً ابتدا وارد شوید یا حساب بسازید.',
        },
        401
      );
    }
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'complaints');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }
    const allowed = await checkRateLimit(c, 'complaints', getClientIp(c), 8, 3600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد درخواست بیش از حد مجاز.' }, 429);

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const typeRaw = String(body?.type ?? 'complaint');
    const type = ['complaint', 'review', 'feedback'].includes(typeRaw) ? typeRaw : 'complaint';
    const salonName = String(body?.salonName ?? 'پلتفرم').trim();
    const topic = String(body?.topic ?? '').trim();
    const description = String(body?.description ?? '').trim();
    const senderName = String(body?.senderName ?? 'کاربر سایت').trim();
    const senderPhone = normalizeIranPhone(body?.senderPhone);
    const senderEmail = String(body?.senderEmail ?? '').trim().toLowerCase();
    const hideName = body?.hideName === true ? 1 : 0;

    if (!topic) {
      return c.json({ error: 'invalid_topic', message: 'وارد کردن موضوع پیام الزامی است.' }, 400);
    }
    if (description.length < 4) {
      return c.json({ error: 'invalid_description', message: 'توضیحات پیام باید حداقل ۴ نویسه باشد.' }, 400);
    }
    if (!PHONE_RE.test(senderPhone)) {
      return c.json(
        { error: 'invalid_phone', message: 'شماره موبایل معتبر ۱۱ رقمی (با شروع ۰۹) وارد کنید.' },
        400
      );
    }
    if (!senderEmail || senderEmail.length > 254 || !EMAIL_RE.test(senderEmail)) {
      return c.json(
        { error: 'invalid_email', message: 'وارد کردن یک نشانی ایمیل معتبر برای پیگیری و پاسخ‌گویی الزامی است.' },
        400
      );
    }

    const user = c.get('authUser');
    const id = newUlid();
    const trackingCode = await generateUniqueCode(c.env.DB, 'complaints.tracking_code', 'AY');
    const now = nowUtcIso();

    await ensureComplaintsEmailColumn(c.env.DB);
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO complaints (
          id, tracking_code, type, salon_name, appointment_code, topic, description,
          sender_user_id, sender_name, sender_phone, sender_email, hide_name_from_salon, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`
      ).bind(
        id,
        trackingCode,
        type,
        salonName,
        body?.appointmentCode ? String(body.appointmentCode).trim() : null,
        topic,
        description,
        user?.id ?? null,
        hideName ? 'کاربر ناشناس' : senderName,
        senderPhone,
        senderEmail,
        hideName,
        now,
        now
      ),
      c.env.DB.prepare(
        `INSERT INTO complaint_events (
          id, complaint_id, actor_user_id, actor_role, event_type, from_status, to_status, note, is_public
        ) VALUES (?, ?, ?, ?, 'created', NULL, 'new', ?, 1)`
      ).bind(newUlid(), id, user?.id ?? null, user?.role ?? 'customer', 'ثبت گزارش توسط کاربر'),
    ]);

    return c.json(
      {
        id,
        trackingCode,
        status: 'new',
        message: `پیام شما با کد پیگیری ${trackingCode} با موفقیت ثبت شد.`,
      },
      201
    );
  });

  router.get('/complaints/track', async (c: AppContext) => {
    const allowed = await checkRateLimit(c, 'complaint_track', getClientIp(c), 25, 600);
    if (!allowed) return c.json({ error: 'rate_limited' }, 429);

    const code = (c.req.query('code') ?? '').trim().toUpperCase();
    const phone = normalizeIranPhone(c.req.query('phone'));
    if (code && !(await checkRateLimit(c, 'complaint_track_code', `${code}:${phone}`, 10, 3600))) {
      return c.json({ error: 'rate_limited' }, 429);
    }
    if (!code) return c.json({ error: 'missing_code', message: 'کد پیگیری را وارد کنید.' }, 400);
    if (!PHONE_RE.test(phone)) {
      return c.json(
        { error: 'phone_required', message: 'برای حفظ حریم خصوصی، وارد کردن شماره تماس ۱۱ رقمی ثبت‌شده الزامی است.' },
        400
      );
    }

    const row = await c.env.DB.prepare(
      `SELECT id, tracking_code, type, salon_name, topic, status, admin_reply, created_at, updated_at
       FROM complaints WHERE tracking_code = ? AND sender_phone = ? AND deleted_at IS NULL`
    )
      .bind(code, phone)
      .first<Record<string, unknown>>();

    if (!row) {
      return c.json({ error: 'not_found', message: 'گزارشی با این کد و شماره تماس یافت نشد.' }, 404);
    }

    const events = await c.env.DB.prepare(
      `SELECT id, event_type, from_status, to_status, note, created_at
       FROM complaint_events WHERE complaint_id = ? AND is_public = 1 ORDER BY created_at ASC`
    )
      .bind(String(row.id))
      .all();

    return c.json({ complaint: row, events: events.results });
  });

  // Contact Messages
  router.post('/contact', async (c: AppContext) => {
    const actor = c.get('authUser');
    if (actor?.role !== 'owner' && actor?.role !== 'admin') {
      const pageCheck = await checkPublicPageAvailable(c, 'contact');
      if (!pageCheck.available) {
        return c.json({ error: 'page_disabled', message: pageCheck.message }, 503);
      }
    }
    const allowed = await checkRateLimit(c, 'contact', getClientIp(c), 8, 3600);
    if (!allowed) return c.json({ error: 'rate_limited', message: 'تعداد پیام بیش از حد مجاز.' }, 429);

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_check_failed', message: 'تأیید ضدربات ناموفق یا منقضی است؛ لطفاً دوباره تیک بررسی امنیتی را بزنید.' },
        400
      );
    }

    const name = String(body?.name ?? '').trim();
    const phone = String(body?.phone ?? '').trim();
    const message = String(body?.message ?? '').trim();

    if (name.length < 2 || !PHONE_RE.test(phone) || message.length < 5) {
      return c.json({ error: 'invalid_input', message: 'نام، شماره تماس معتبر و متن پیام الزامی است.' }, 400);
    }

    const id = newUlid();
    await ensureContactMessagesReplyColumns(c.env.DB);
    await c.env.DB.prepare(
      `INSERT INTO contact_messages (id, name, phone, message, sender_user_id) VALUES (?, ?, ?, ?, ?)`
    )
      .bind(id, name, phone, message, actor?.id ?? null)
      .run();

    return c.json({ ok: true, id }, 201);
  });

  // In-app notifications
  router.get('/my/notifications', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const rows = await c.env.DB.prepare(
      `SELECT id, type, title, body, status, read_at, created_at
       FROM notifications WHERE user_id = ? AND channel = 'in_app'
       ORDER BY created_at DESC LIMIT 40`
    )
      .bind(user.id)
      .all();

    return c.json({ notifications: rows.results });
  });

  router.post('/my/notifications/:id/read', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE notifications SET status = 'read', read_at = ? WHERE id = ? AND user_id = ?`
    )
      .bind(now, id, user.id)
      .run();
    return c.json({ ok: true });
  });

  router.post('/my/notifications/read-all', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE notifications SET status = 'read', read_at = ? WHERE user_id = ? AND status != 'read'`
    )
      .bind(now, user.id)
      .run();
    return c.json({ ok: true });
  });

  // Customer Submitted Reviews History
  router.get('/my/reviews', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const rows = await c.env.DB.prepare(
      `SELECT r.id, r.salon_id, s.slug AS salon_slug, s.name AS salon_name,
              r.rating, r.comment, r.salon_reply, r.salon_replied_at,
              r.moderation_status, r.created_at
       FROM reviews r
       LEFT JOIN salons s ON s.id = r.salon_id
       WHERE r.user_id = ? AND r.deleted_at IS NULL
       ORDER BY r.created_at DESC
       LIMIT 50`
    )
      .bind(user.id)
      .all();
    return c.json({ reviews: rows.results });
  });

  // Customer Submitted Complaints / Feedback History
  router.get('/my/complaints', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    // Match by account only: profile phone is unverified and user-settable,
    // so matching complaints by phone would let anyone read another
    // person's complaints by claiming their number.
    const rows = await c.env.DB.prepare(
      `SELECT id, tracking_code, type, salon_name, topic, description,
              status, admin_reply, created_at, updated_at
       FROM complaints
       WHERE deleted_at IS NULL
         AND sender_user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
      .bind(user.id)
      .all();
    return c.json({ complaints: rows.results });
  });

  // Customer Profile update (preserves email & role)
  router.patch('/my/profile', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const fullName = String(body?.full_name ?? body?.fullName ?? '').trim();
    const phone = String(body?.phone ?? '').trim();

    if (fullName.length < 2 || fullName.length > 80) {
      return c.json({ error: 'invalid_name', message: 'نام و نام خانوادگی باید بین ۲ تا ۸۰ کاراکتر باشد.' }, 400);
    }
    if (phone && !PHONE_RE.test(phone)) {
      return c.json({ error: 'invalid_phone', message: 'شماره موبایل معتبر نیست (مثال: 09171234567).' }, 400);
    }
    if (phone && phone !== user.phone) {
      const taken = await c.env.DB.prepare(`SELECT id FROM users WHERE phone = ? AND id != ?`)
        .bind(phone, user.id)
        .first<{ id: string }>();
      if (taken) {
        return c.json({ error: 'phone_taken', message: 'این شماره موبایل قبلاً در سامانه ثبت شده است.' }, 409);
      }
    }

    await c.env.DB.prepare(
      `UPDATE users SET full_name = ?, phone = COALESCE(NULLIF(?, ''), phone), updated_at = ? WHERE id = ?`
    )
      .bind(fullName, phone, nowUtcIso(), user.id)
      .run();

    return c.json({ ok: true });
  });

  // Customer favorite products: one list shared with the Telegram bot
  // when the account is linked (see favorites.ts). The user id always
  // comes from the session; any userId in the body is ignored (IDOR).
  const favoritePayload = async (c: AppContext, userId: string) => {
    const favorites = await listFavoriteProducts(c.env.DB, userId);
    return {
      ok: true,
      favorites,
      favoriteProductIds: favorites.map((f) => f.id),
      productIds: favorites.map((f) => f.id),
    };
  };
  router.get('/my/favorite-products', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await syncLinkedFavorites(c.env.DB, { userId: user.id });
    return c.json(await favoritePayload(c, user.id));
  });
  const addFavorite = async (c: AppContext) => {
    const user = c.get('authUser')!;
    if (!(await checkRateLimit(c, 'favorite_products', user.id, 120, 600))) {
      return c.json({ error: 'rate_limited', message: 'درخواست‌های زیادی ارسال شده است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }
    const body = await readJsonBody(c).catch(() => null);
    const key = String(c.req.param('productId') ?? body?.productId ?? body?.product_id ?? body?.id ?? '').trim().slice(0, 80);
    if (!key) return c.json({ error: 'product_required', message: 'محصول مشخص نشده است.' }, 400);
    const product = await c.env.DB.prepare(
      `SELECT id FROM products WHERE (id = ? OR slug = ?) AND is_active = 1 AND deleted_at IS NULL`
    ).bind(key, key).first<{ id: string }>();
    if (!product) return c.json({ error: 'product_not_found', message: 'محصول یافت نشد.' }, 404);
    const inserted = await addFavoriteProduct(c.env.DB, user.id, product.id);
    return c.json({ ...(await favoritePayload(c, user.id)), productId: product.id, favorite: true }, inserted ? 201 : 200);
  };
  router.post('/my/favorite-products', requireAuth(), addFavorite);
  router.post('/my/favorite-products/:productId', requireAuth(), addFavorite);
  const removeFavorite = async (c: AppContext) => {
    const user = c.get('authUser')!;
    if (!(await checkRateLimit(c, 'favorite_products', user.id, 120, 600))) {
      return c.json({ error: 'rate_limited', message: 'درخواست‌های زیادی ارسال شده است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }
    const body = await readJsonBody(c).catch(() => null);
    const key = String(c.req.param('productId') ?? body?.productId ?? body?.product_id ?? body?.id ?? '').trim().slice(0, 80);
    if (!key) return c.json({ error: 'product_required', message: 'محصول مشخص نشده است.' }, 400);
    const product = await c.env.DB.prepare(
      `SELECT id FROM products WHERE id = ? OR slug = ?`
    ).bind(key, key).first<{ id: string }>();
    // Only ever the caller's own row (and its linked bot mirror).
    await removeFavoriteProduct(c.env.DB, user.id, product?.id ?? key);
    return c.json({ ...(await favoritePayload(c, user.id)), productId: product?.id ?? key, favorite: false });
  };
  router.delete('/my/favorite-products', requireAuth(), removeFavorite);
  router.delete('/my/favorite-products/:productId', requireAuth(), removeFavorite);

  // Customer Saved Salons
  router.get('/my/saved-salons', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const res = await c.env.DB.prepare(
      `SELECT ss.salon_id, s.slug, s.name, s.neighborhood, s.rating, s.cover_image_key, s.logo_image_key, ss.created_at
       FROM saved_salons ss
       JOIN salons s ON s.id = ss.salon_id
       WHERE ss.user_id = ? AND s.deleted_at IS NULL AND COALESCE(s.is_archived, 0) = 0
       ORDER BY ss.created_at DESC`
    )
      .bind(user.id)
      .all();
    return c.json({ savedSalons: res.results });
  });

  router.post('/my/saved-salons/:salonId', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const key = c.req.param('salonId') ?? '';
    const salon = await c.env.DB.prepare(
      `SELECT id FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL AND COALESCE(is_archived, 0) = 0`
    )
      .bind(key, key)
      .first<{ id: string }>();
    if (!salon) return c.json({ error: 'salon_not_found', message: 'آرایشگاه یافت نشد.' }, 404);

    await c.env.DB.prepare(
      `INSERT INTO saved_salons (user_id, salon_id, created_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id, salon_id) DO NOTHING`
    )
      .bind(user.id, salon.id, nowUtcIso())
      .run();

    return c.json({ ok: true, salonId: salon.id }, 201);
  });

  router.delete('/my/saved-salons/:salonId', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const key = c.req.param('salonId') ?? '';
    await c.env.DB.prepare(
      `DELETE FROM saved_salons
       WHERE user_id = ?
         AND (salon_id = ? OR salon_id IN (SELECT id FROM salons WHERE slug = ?))`
    )
      .bind(user.id, key, key)
      .run();
    return c.json({ ok: true });
  });

  // Customer Saved Addresses CRUD
  router.get('/my/addresses', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const res = await c.env.DB.prepare(
      `SELECT id, title, recipient_name, phone, neighborhood, address AS full_address, postal_code, is_default, created_at,
              recipient_name_enc, phone_enc, address_enc, postal_code_enc
       FROM user_addresses WHERE user_id = ? AND deleted_at IS NULL
       ORDER BY is_default DESC, created_at DESC`
    ).bind(user.id).all<Record<string, unknown>>().catch(async () => {
      const legacy = await c.env.DB.prepare(
        `SELECT id, title, recipient_name, phone, neighborhood, address AS full_address, postal_code, is_default, created_at
         FROM user_addresses WHERE user_id = ? AND deleted_at IS NULL ORDER BY is_default DESC, created_at DESC`
      ).bind(user.id).all<Record<string, unknown>>();
      return legacy;
    });
    const addresses = await Promise.all(res.results.map(async (a) => {
      const fullAddress = (await decryptPii(c.env, a.address_enc as string)) ?? a.full_address;
      const parsed = parseIranProvinceCity(fullAddress);
      return {
      id: a.id, title: a.title, neighborhood: a.neighborhood,
      province: parsed?.province ?? null, city: parsed?.city ?? null,
      is_default: a.is_default, created_at: a.created_at,
      recipient_name: (await decryptPii(c.env, a.recipient_name_enc as string)) ?? a.recipient_name,
      phone: (await decryptPii(c.env, a.phone_enc as string)) ?? a.phone,
      full_address: fullAddress,
      postal_code: (await decryptPii(c.env, a.postal_code_enc as string)) ?? a.postal_code,
      };
    }));
    return c.json({ addresses });
  });

  router.post('/my/addresses', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const title = String(body?.title ?? 'منزل').trim().slice(0, 40) || 'منزل';
    const recipientName = String(body?.recipientName ?? user.full_name).trim().slice(0, 80);
    const phone = String(body?.phone ?? user.phone ?? '').trim();
    const neighborhood = String(body?.neighborhood ?? 'معالی‌آباد').trim().slice(0, 60);
    const rawFullAddress = String(body?.fullAddress ?? '').trim().slice(0, 300);
    const postalCode = normalizePostalCode(body?.postalCode);
    const isDefault = body?.isDefault === true ? 1 : 0;
    // Province/city come from dropdowns and are re-validated here. A
    // client that sends neither is a legacy caller: accept only when
    // the free-text address itself names a real province/city pair.
    const rawProvince = typeof body?.province === 'string' ? body.province.trim() : '';
    const rawCity = typeof body?.city === 'string' ? body.city.trim() : '';
    const parsedLegacy = !rawProvince && !rawCity ? parseIranProvinceCity(rawFullAddress) : null;
    let province = canonicalIranProvince(rawProvince) ?? parsedLegacy?.province ?? null;
    let city = province
      ? canonicalIranCity(province, rawCity) ?? parsedLegacy?.city ?? null
      : null;
    if (!rawProvince && !rawCity && !province) {
      // Old clients sent only a Shiraz neighbourhood; that is a real,
      // server-known place, so the address keeps working as فارس/شیراز.
      const known = (await listNeighborhoods(c.env.DB, true).catch(() => []))
        .find((n) => normalizePersianNeighborhoodName(n.name) === normalizePersianNeighborhoodName(neighborhood));
      if (known) {
        province = 'فارس';
        city = known.cityType === 'nearby_city' && canonicalIranCity('فارس', known.name)
          ? known.name
          : 'شیراز';
      }
    }

    if (recipientName.length < 2 || !PHONE_RE.test(phone) || rawFullAddress.length < 5) {
      return c.json({ error: 'invalid_address', message: 'نام گیرنده، موبایل معتبر و نشانی دقیق الزامی است.' }, 400);
    }
    if (!province || !city) {
      return c.json({ error: 'invalid_province_city', message: 'استان و شهر را از فهرست کشویی انتخاب کنید.' }, 400);
    }
    if (!isValidPostalCode(postalCode)) {
      return c.json({ error: 'invalid_postal_code', message: 'کد پستی باید ۱۰ رقم باشد.' }, 400);
    }
    const fullAddress = composeIranAddress({ province, city, address: rawFullAddress }).slice(0, 300);

    const id = newUlid();
    const now = nowUtcIso();
    const stmts = [];
    if (isDefault === 1) {
      stmts.push(
        c.env.DB.prepare(`UPDATE user_addresses SET is_default = 0 WHERE user_id = ? AND deleted_at IS NULL`).bind(
          user.id
        )
      );
    }
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO user_addresses (id, user_id, title, recipient_name, phone, neighborhood, address, postal_code, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, user.id, title, '', '', neighborhood, '', '', isDefault, now, now)
    );

    await c.env.DB.batch(stmts);
    await c.env.DB.prepare(
      `UPDATE user_addresses SET recipient_name_enc = ?, phone_enc = ?, address_enc = ?, postal_code_enc = ? WHERE id = ?`
    ).bind(await encryptPii(c.env, recipientName), await encryptPii(c.env, phone),
      await encryptPii(c.env, fullAddress), await encryptPii(c.env, postalCode || null), id)
      .run().catch(() => undefined);
    return c.json({ id }, 201);
  });

  router.patch('/my/addresses/:id', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const existing = await c.env.DB.prepare(
      `SELECT id, neighborhood, address FROM user_addresses WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
    )
      .bind(id, user.id)
      .first<{ id: string; neighborhood: string; address: string }>();
    if (!existing) return c.json({ error: 'not_found', message: 'نشانی یافت نشد.' }, 404);

    const body = await readJsonBody(c);
    const now = nowUtcIso();
    // Same dropdown validation as create, with one exception: an old
    // free-text address may be re-saved unchanged (its legacy pair is
    // the stored neighbourhood), so editing it never breaks or rewrites
    // it. Any new province/city must be a real pair.
    const rawProvince = typeof body?.province === 'string' ? body.province.trim() : '';
    const rawCity = typeof body?.city === 'string' ? body.city.trim() : '';
    const province = canonicalIranProvince(rawProvince);
    const city = province ? canonicalIranCity(province, rawCity) : null;
    const isUnchangedLegacy =
      rawProvince !== '' && rawProvince === rawCity && rawProvince === existing.neighborhood;
    if ((rawProvince || rawCity) && !isUnchangedLegacy && (!province || !city)) {
      return c.json({ error: 'invalid_province_city', message: 'استان و شهر را از فهرست کشویی انتخاب کنید.' }, 400);
    }
    const postalCode = typeof body?.postalCode === 'string' ? normalizePostalCode(body.postalCode) : null;
    if (postalCode !== null && !isValidPostalCode(postalCode)) {
      return c.json({ error: 'invalid_postal_code', message: 'کد پستی باید ۱۰ رقم باشد.' }, 400);
    }
    const rawFullAddress =
      typeof body?.fullAddress === 'string' && body.fullAddress.trim().length >= 5
        ? body.fullAddress.trim().slice(0, 300)
        : null;
    const nextFullAddress =
      rawFullAddress && province && city && !isUnchangedLegacy
        ? composeIranAddress({ province, city, address: rawFullAddress }).slice(0, 300)
        : rawFullAddress;
    const stmts = [];
    if (body?.isDefault === true) {
      stmts.push(
        c.env.DB.prepare(`UPDATE user_addresses SET is_default = 0 WHERE user_id = ? AND deleted_at IS NULL`).bind(
          user.id
        )
      );
    }
    stmts.push(
      c.env.DB.prepare(
        `UPDATE user_addresses
         SET title = COALESCE(?, title),
             recipient_name = CASE WHEN ? IS NOT NULL THEN '' ELSE recipient_name END,
             phone = CASE WHEN ? IS NOT NULL THEN '' ELSE phone END,
             neighborhood = COALESCE(?, neighborhood),
             address = CASE WHEN ? IS NOT NULL THEN '' ELSE address END,
             postal_code = CASE WHEN ? IS NOT NULL THEN '' ELSE postal_code END,
             is_default = COALESCE(?, is_default),
             updated_at = ?
         WHERE id = ? AND user_id = ? AND deleted_at IS NULL`
      ).bind(
        typeof body?.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 40) : null,
        typeof body?.recipientName === 'string' && body.recipientName.trim() ? body.recipientName.trim().slice(0, 80) : null,
        typeof body?.phone === 'string' && PHONE_RE.test(body.phone.trim()) ? body.phone.trim() : null,
        typeof body?.neighborhood === 'string' && body.neighborhood.trim() ? body.neighborhood.trim().slice(0, 60) : null,
        nextFullAddress,
        postalCode,
        typeof body?.isDefault === 'boolean' ? (body.isDefault ? 1 : 0) : null,
        now,
        id,
        user.id
      )
    );
    await c.env.DB.batch(stmts);
    // Keep the encrypted copies in step: reads prefer them, so an edit
    // that only touched the plain columns would silently revert.
    const nextRecipient =
      typeof body?.recipientName === 'string' && body.recipientName.trim()
        ? body.recipientName.trim().slice(0, 80) : null;
    const nextPhone =
      typeof body?.phone === 'string' && PHONE_RE.test(body.phone.trim()) ? body.phone.trim() : null;
    if (nextRecipient || nextPhone || nextFullAddress || postalCode !== null) {
      await c.env.DB.prepare(
        `UPDATE user_addresses
            SET recipient_name_enc = COALESCE(?, recipient_name_enc),
                phone_enc = COALESCE(?, phone_enc),
                address_enc = COALESCE(?, address_enc),
                postal_code_enc = COALESCE(?, postal_code_enc)
          WHERE id = ?`
      ).bind(
        nextRecipient ? await encryptPii(c.env, nextRecipient) : null,
        nextPhone ? await encryptPii(c.env, nextPhone) : null,
        nextFullAddress ? await encryptPii(c.env, nextFullAddress) : null,
        postalCode !== null ? await encryptPii(c.env, postalCode || null) : null,
        id
      ).run().catch(() => undefined);
    }
    return c.json({ ok: true });
  });

  router.delete('/my/addresses/:id', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    await c.env.DB.prepare(`DELETE FROM user_addresses WHERE id = ? AND user_id = ?`)
      .bind(id, user.id)
      .run();
    return c.json({ ok: true });
  });

  // Preview a salon using a unique single-use owner claim code (protected against bots & brute force)
  router.post('/salons/claim/preview', async (c: AppContext) => {
    const ip = getClientIp(c);
    const allowed = await checkRateLimit(c, 'salon_claim_preview', ip, 8, 900);
    if (!allowed) {
      return c.json(
        { error: 'rate_limited', message: 'تعداد تلاش‌های بررسی کد زیاد است. لطفاً ۱۵ دقیقه بعد دوباره امتحان کنید.' },
        429
      );
    }

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_verification_failed', message: 'تأیید امنیتی ضد ربات انجام نشد. لطفاً دوباره تلاش کنید.' },
        403
      );
    }

    const authUser = c.get('authUser');
    const result = await previewSalonByClaimCode(c.env.DB, c.env, body?.code, {
      authenticated: Boolean(authUser),
    });
    if (!result.ok) {
      return c.json({ error: result.code, message: result.message }, result.status);
    }
    return c.json(result);
  });

  // Redeem a unique salon claim code and activate salon ownership for the logged-in user
  router.post('/salons/claim', requireAuth(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const ip = getClientIp(c);
    const allowed = await checkRateLimit(c, 'salon_claim_redeem', `${user.id}:${ip}`, 5, 900);
    if (!allowed) {
      return c.json(
        { error: 'rate_limited', message: 'تعداد تلاش‌های فعال‌سازی زیاد است. لطفاً ۱۵ دقیقه بعد دوباره امتحان کنید.' },
        429
      );
    }

    const body = await readJsonBody(c);
    const botOk = await verifyBotProtection(c, body);
    if (!botOk) {
      return c.json(
        { error: 'bot_verification_failed', message: 'تأیید امنیتی ضد ربات انجام نشد. لطفاً دوباره تلاش کنید.' },
        403
      );
    }

    const result = await redeemSalonClaimCode(c.env.DB, c.env, {
      user,
      rawCode: body?.code,
      acceptedRules: body?.acceptedRules === true,
      phoneConfirmLast4: typeof body?.phoneConfirmLast4 === 'string' ? body.phoneConfirmLast4 : '',
    });
    if (!result.ok) {
      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'SALON_CLAIM_FAILED',
        targetType: 'salons',
        targetId: 'unknown',
        metadata: { reason: result.code, ip },
      });
      return c.json({ error: result.code, message: result.message }, result.status);
    }

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SALON_CLAIMED_BY_CODE',
      targetType: 'salons',
      targetId: result.salonId,
      metadata: {
        claimCodeId: result.claimCodeId,
        salonName: result.salonName,
        ip,
      },
    });

    return c.json({
      ok: true,
      salonId: result.salonId,
      salonSlug: result.salonSlug,
      salonName: result.salonName,
    });
  });

  return router;
}
