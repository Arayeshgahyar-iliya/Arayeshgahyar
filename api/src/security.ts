import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { hashSessionToken, hashWithPepper, newSessionToken, timingSafeEqualStr } from './auth';
import { newUlid, nowUtcIso } from './db/client';
import { getUserSalonMemberships } from './db/salonAccess';
import type { AppContext, AppVariables, AuthUser, Env, UserRole } from './types';

export const CURRENT_POLICY_VERSION = '2026-12-v3';

export const SITE_PAGE_KEYS = [
  'home',
  'salons',
  'booking',
  'store',
  'partner_register',
  'verified',
  'complaints',
  'contact',
  'about',
  'legal',
  'account',
  'barber_panel',
] as const;

export type SitePageKey = (typeof SITE_PAGE_KEYS)[number];

export interface PageControlEntry {
  enabled: boolean;
  message?: string;
}

export type PageStatesMap = Partial<Record<SitePageKey, PageControlEntry>>;

export const DEFAULT_MAINTENANCE_MESSAGE =
  'این بخش موقتاً در حال به‌روزرسانی است؛ لطفاً دقایقی دیگر دوباره مراجعه کنید.';

export function normalizePageStatesInput(raw: unknown): Record<string, PageControlEntry> {
  const result: Record<string, PageControlEntry> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  const obj = raw as Record<string, unknown>;
  for (const key of SITE_PAGE_KEYS) {
    const val = obj[key];
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const rec = val as Record<string, unknown>;
      const enabled = rec.enabled !== false;
      const msg = typeof rec.message === 'string' ? rec.message.trim().slice(0, 300) : '';
      result[key] = msg ? { enabled, message: msg } : { enabled };
    }
  }
  return result;
}

export function parsePageStatesJson(raw: unknown): Record<string, PageControlEntry> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    return normalizePageStatesInput(JSON.parse(raw));
  } catch {
    return {};
  }
}

export async function checkPublicPageAvailable(
  c: AppContext,
  pageKey: SitePageKey
): Promise<{ available: boolean; message: string }> {
  const row = await c.env.DB.prepare(
    `SELECT maintenance_mode, maintenance_message, page_states_json FROM site_settings WHERE id = 'default'`
  ).first<{
    maintenance_mode?: number;
    maintenance_message?: string;
    page_states_json?: string;
  }>();

  const globalMode = Number(row?.maintenance_mode ?? 0) === 1;
  const globalMsg = String(row?.maintenance_message || '').trim() || DEFAULT_MAINTENANCE_MESSAGE;
  const pageStates = parsePageStatesJson(row?.page_states_json);
  const entry = pageStates[pageKey];

  if (entry && entry.enabled === false) {
    return {
      available: false,
      message: entry.message?.trim() || globalMsg,
    };
  }
  if (globalMode) {
    return {
      available: false,
      message: globalMsg,
    };
  }
  return { available: true, message: '' };
}

const memoryRateLimiter = new Map<string, { count: number; resetAt: number }>();

export function normalizeDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .trim();
}

export type ButtonThemePreset = 'luxury_gold' | 'modern_cobalt' | 'classic_emerald';

export interface SiteTestimonialItem {
  id: string;
  author: string;
  neighborhood: string;
  text: string;
}

export interface ThemeColorSet {
  primary: string;
  secondary: string;
  background: string;
  card: string;
  text: string;
  button: string;
}

export interface SiteThemeColors {
  dark: ThemeColorSet;
  light: ThemeColorSet;
}

export const THEME_COLOR_FIELDS = [
  'primary',
  'secondary',
  'background',
  'card',
  'text',
  'button',
] as const;

export type ThemeColorField = (typeof THEME_COLOR_FIELDS)[number];

/** Must stay in sync with DEFAULT_THEME_COLORS in src/lib/themeColors.ts. */
export const DEFAULT_THEME_COLORS: SiteThemeColors = {
  dark: {
    primary: '#19e6e6',
    secondary: '#f0d680',
    background: '#06090e',
    card: '#111b26',
    text: '#eef3f8',
    button: '#1e2a44',
  },
  light: {
    primary: '#005a8f',
    secondary: '#755307',
    background: '#dfe9f3',
    card: '#ffffff',
    text: '#12263a',
    button: '#005a8f',
  },
};

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!HEX_COLOR_RE.test(value)) return null;
  const hex = value.slice(1).toLowerCase();
  return hex.length === 3 ? `#${hex.split('').map((ch) => ch + ch).join('')}` : `#${hex}`;
}

function colorLuminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function colorContrastRatio(a: string, b: string): number {
  const la = colorLuminance(a);
  const lb = colorLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export type ThemeColorsValidation =
  | { ok: true; value: SiteThemeColors }
  | { ok: false; field: string; message: string };

/**
 * Strict server-side validation for owner-supplied theme colors. Missing
 * themes/fields fall back to defaults (older clients), but anything present
 * must be a plain hex color, unknown keys are rejected, and text/brand
 * colors must keep readable contrast against background and card.
 */
export function validateThemeColorsInput(raw: unknown): ThemeColorsValidation {
  const value: SiteThemeColors = {
    dark: { ...DEFAULT_THEME_COLORS.dark },
    light: { ...DEFAULT_THEME_COLORS.light },
  };
  if (raw === undefined || raw === null) return { ok: true, value };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, field: 'themeColors', message: 'ساختار رنگ‌های تم نامعتبر است.' };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== 'dark' && key !== 'light') {
      return { ok: false, field: `themeColors.${key}`, message: 'تم نامعتبر در تنظیمات رنگ است.' };
    }
  }
  for (const theme of ['dark', 'light'] as const) {
    const set = obj[theme];
    if (set === undefined) continue;
    if (!set || typeof set !== 'object' || Array.isArray(set)) {
      return {
        ok: false,
        field: `themeColors.${theme}`,
        message: 'ساختار رنگ‌های تم نامعتبر است.',
      };
    }
    const rec = set as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (!(THEME_COLOR_FIELDS as readonly string[]).includes(key)) {
        return {
          ok: false,
          field: `themeColors.${theme}.${key}`,
          message: 'فیلد رنگ نامعتبر در تنظیمات تم است.',
        };
      }
    }
    for (const field of THEME_COLOR_FIELDS) {
      if (rec[field] === undefined) continue;
      const color = normalizeHexColor(rec[field]);
      if (!color) {
        return {
          ok: false,
          field: `themeColors.${theme}.${field}`,
          message: 'رنگ باید به صورت کد شش‌رقمی مانند #005a8f باشد.',
        };
      }
      value[theme][field] = color;
    }
    const colors = value[theme];
    const themeLabel = theme === 'dark' ? 'تیره' : 'روشن';
    if (
      colorContrastRatio(colors.text, colors.background) < 4.5 ||
      colorContrastRatio(colors.text, colors.card) < 4.5
    ) {
      return {
        ok: false,
        field: `themeColors.${theme}.text`,
        message: `کنتراست رنگ متن تم ${themeLabel} با پس‌زمینه و کارت کافی نیست؛ متن خوانا نمی‌شود.`,
      };
    }
    for (const field of ['primary', 'secondary'] as const) {
      if (
        colorContrastRatio(colors[field], colors.background) < 3 ||
        colorContrastRatio(colors[field], colors.card) < 3
      ) {
        return {
          ok: false,
          field: `themeColors.${theme}.${field}`,
          message: `کنتراست رنگ ${field === 'primary' ? 'اصلی' : 'فرعی'} تم ${themeLabel} با پس‌زمینه و کارت کافی نیست.`,
        };
      }
    }
  }
  return { ok: true, value };
}

export interface SiteAppearanceConfig {
  buttonThemePreset: ButtonThemePreset;
  themeColors: SiteThemeColors;
  showAmbientGlow: boolean;
  glowColor: string;
  announcementBarColor: string;
  glowIntensity: number;
  glowSize: number;
  hideSiteLogo: boolean;
  brandTagline: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCtaLabel: string;
  heroSecondaryCtaLabel: string;
  showHeroQuickSearch: boolean;
  showHeroFeaturedCard: boolean;
  showQuickLaunchers: boolean;
  showShowcaseTabs: boolean;
  showTestimonials: boolean;
  storeHeroTitle: string;
  storeHeroSubtitle: string;
  storeTelegramPaymentLabel: string;
  footerDescription: string;
  footerCopyright: string;
  showSupportTelegram: boolean;
  showStoreBot: boolean;
  showInstagram: boolean;
  showBale: boolean;
  showEitaa: boolean;
  showRubika: boolean;
  testimonials: SiteTestimonialItem[];
}

export const DEFAULT_SITE_APPEARANCE: SiteAppearanceConfig = {
  buttonThemePreset: 'luxury_gold',
  themeColors: {
    dark: { ...DEFAULT_THEME_COLORS.dark },
    light: { ...DEFAULT_THEME_COLORS.light },
  },
  showAmbientGlow: true,
  glowColor: '#f0d680',
  announcementBarColor: '#f0d680',
  glowIntensity: 55,
  glowSize: 520,
  hideSiteLogo: false,
  brandTagline: 'نوبت‌دهی تخصصی شیراز',
  heroEyebrow: 'آرایشگاه‌یار • استاندارد شفاف خدمات آرایشی شیراز',
  heroTitle: 'رزرو آرایشگاه‌های تأییدشده شیراز در یک لحظه',
  heroSubtitle:
    'نوبت‌دهی آنلاین بدون تماس تلفنی، قیمت‌های شفاف و خرید محصولات تخصصی اصلاح در سراسر محله‌های شیراز',
  heroPrimaryCtaLabel: 'رزرو آنلاین نوبت',
  heroSecondaryCtaLabel: 'مشاهده آرایشگاه‌ها',
  showHeroQuickSearch: true,
  showHeroFeaturedCard: true,
  showQuickLaunchers: true,
  showShowcaseTabs: true,
  showTestimonials: true,
  storeHeroTitle: 'فروشگاه تخصصی محصولات مراقبتی و اصلاح',
  storeHeroSubtitle:
    'عرضه مستقیم از انبار مرکزی آرایشگاه‌یار و سالن‌های همکار شیراز • پرداخت مطمئن و هماهنگی مستقیم از طریق ربات تلگرام',
  storeTelegramPaymentLabel: 'پرداخت محصول در ربات تلگرام',
  footerDescription:
    'مرجع تخصصی مقایسه تعرفه، رزرو آنلاین نوبت و فروشگاه محصولات مراقبتی در آرایشگاه‌های تأییدشده شیراز.',
  footerCopyright: '© ۱۴۰۵ آرایشگاه‌یار — تمامی حقوق محفوظ است.',
  showSupportTelegram: true,
  showStoreBot: true,
  showInstagram: true,
  showBale: true,
  showEitaa: true,
  showRubika: true,
  testimonials: [
    {
      id: 't-1',
      author: 'امیرحسین مرادی',
      neighborhood: 'معالی‌آباد',
      text: 'ساعت نوبتم دقیقاً سر وقت انجام شد و تعرفه‌ها هم هیچ تفاوتی با قیمت داخل سایت نداشت.',
    },
    {
      id: 't-2',
      author: 'سینا قاسمی',
      neighborhood: 'فرهنگ‌شهر',
      text: 'رزرو آنلاین با استادکار دلخواه خیلی راحت بود و محصول مراقبتی رو هم با پیک تحویل گرفتم.',
    },
    {
      id: 't-3',
      author: 'پویا زارع',
      neighborhood: 'ستارخان',
      text: 'نشان تأیید آرایشگاه‌یار خیال آدم رو بابت بهداشت ابزار و اصالت سالن راحت می‌کنه.',
    },
  ],
};

function cleanStr(val: unknown, fallback: string, maxLen = 220): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

export function normalizeAppearanceInput(raw: unknown): SiteAppearanceConfig {
  const base = DEFAULT_SITE_APPEARANCE;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...base,
      themeColors: {
        dark: { ...base.themeColors.dark },
        light: { ...base.themeColors.light },
      },
      testimonials: base.testimonials.map((t) => ({ ...t })),
    };
  }
  const obj = raw as Record<string, unknown>;
  const presetRaw = obj.buttonThemePreset;
  const buttonThemePreset: ButtonThemePreset =
    presetRaw === 'modern_cobalt' || presetRaw === 'classic_emerald' || presetRaw === 'luxury_gold'
      ? presetRaw
      : base.buttonThemePreset;

  let testimonials: SiteTestimonialItem[] = base.testimonials.map((t) => ({ ...t }));
  if (Array.isArray(obj.testimonials)) {
    testimonials = obj.testimonials
      .slice(0, 12)
      .map((item, idx) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const author = cleanStr(rec.author, '', 60);
        const neighborhood = cleanStr(rec.neighborhood, '', 60);
        const text = cleanStr(rec.text, '', 320);
        if (!author || !text) return null;
        const id = cleanStr(rec.id, `t-${idx + 1}`, 40) || `t-${idx + 1}`;
        return { id, author, neighborhood: neighborhood || 'شیراز', text };
      })
      .filter((x): x is SiteTestimonialItem => x !== null);
  }

  const themeColorsResult = validateThemeColorsInput(obj.themeColors);
  return {
    buttonThemePreset,
    themeColors: themeColorsResult.ok
      ? themeColorsResult.value
      : {
          dark: { ...DEFAULT_THEME_COLORS.dark },
          light: { ...DEFAULT_THEME_COLORS.light },
        },
    showAmbientGlow: typeof obj.showAmbientGlow === 'boolean' ? obj.showAmbientGlow : base.showAmbientGlow,
    glowColor: typeof obj.glowColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.glowColor) ? obj.glowColor.toLowerCase() : base.glowColor,
    announcementBarColor: typeof obj.announcementBarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.announcementBarColor) ? obj.announcementBarColor.toLowerCase() : base.announcementBarColor,
    glowIntensity: Number.isFinite(Number(obj.glowIntensity)) ? Math.max(0, Math.min(100, Math.round(Number(obj.glowIntensity)))) : base.glowIntensity,
    glowSize: Number.isFinite(Number(obj.glowSize)) ? Math.max(240, Math.min(900, Math.round(Number(obj.glowSize)))) : base.glowSize,
    hideSiteLogo: typeof obj.hideSiteLogo === 'boolean' ? obj.hideSiteLogo : base.hideSiteLogo,
    brandTagline: cleanStr(obj.brandTagline, base.brandTagline, 80),
    heroEyebrow: cleanStr(obj.heroEyebrow, base.heroEyebrow, 120),
    heroTitle: cleanStr(obj.heroTitle, base.heroTitle, 140),
    heroSubtitle: cleanStr(obj.heroSubtitle, base.heroSubtitle, 320),
    heroPrimaryCtaLabel: cleanStr(obj.heroPrimaryCtaLabel, base.heroPrimaryCtaLabel, 60),
    heroSecondaryCtaLabel: cleanStr(obj.heroSecondaryCtaLabel, base.heroSecondaryCtaLabel, 60),
    showHeroQuickSearch:
      typeof obj.showHeroQuickSearch === 'boolean' ? obj.showHeroQuickSearch : base.showHeroQuickSearch,
    showHeroFeaturedCard:
      typeof obj.showHeroFeaturedCard === 'boolean' ? obj.showHeroFeaturedCard : base.showHeroFeaturedCard,
    showQuickLaunchers:
      typeof obj.showQuickLaunchers === 'boolean' ? obj.showQuickLaunchers : base.showQuickLaunchers,
    showShowcaseTabs: typeof obj.showShowcaseTabs === 'boolean' ? obj.showShowcaseTabs : base.showShowcaseTabs,
    showTestimonials: typeof obj.showTestimonials === 'boolean' ? obj.showTestimonials : base.showTestimonials,
    storeHeroTitle: cleanStr(obj.storeHeroTitle, base.storeHeroTitle, 140),
    storeHeroSubtitle: cleanStr(obj.storeHeroSubtitle, base.storeHeroSubtitle, 320),
    storeTelegramPaymentLabel: cleanStr(
      obj.storeTelegramPaymentLabel,
      base.storeTelegramPaymentLabel,
      70
    ),
    footerDescription: cleanStr(obj.footerDescription, base.footerDescription, 280),
    footerCopyright: cleanStr(obj.footerCopyright, base.footerCopyright, 120),
    showSupportTelegram:
      typeof obj.showSupportTelegram === 'boolean' ? obj.showSupportTelegram : base.showSupportTelegram,
    showStoreBot: typeof obj.showStoreBot === 'boolean' ? obj.showStoreBot : base.showStoreBot,
    showInstagram: typeof obj.showInstagram === 'boolean' ? obj.showInstagram : base.showInstagram,
    showBale: typeof obj.showBale === 'boolean' ? obj.showBale : base.showBale,
    showEitaa: typeof obj.showEitaa === 'boolean' ? obj.showEitaa : base.showEitaa,
    showRubika: typeof obj.showRubika === 'boolean' ? obj.showRubika : base.showRubika,
    testimonials,
  };
}

export function parseAppearanceJson(raw: unknown): SiteAppearanceConfig {
  if (typeof raw !== 'string' || !raw.trim() || raw.trim() === '{}') {
    return normalizeAppearanceInput(null);
  }
  try {
    return normalizeAppearanceInput(JSON.parse(raw));
  } catch {
    return normalizeAppearanceInput(null);
  }
}

export function sanitizeHttpUrl(raw: unknown, fallback: string): string {
  const val = String(raw ?? '').trim();
  if (!val) return fallback;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function sanitizeOptionalHttpUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const val = String(raw).trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeOptionalSocialUrl(raw: unknown, baseUrl: string): string | null {
  if (raw === undefined || raw === null) return null;
  const val = String(raw).trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) {
    return sanitizeOptionalHttpUrl(val);
  }
  const cleanHandle = val.replace(/^@+/, '').trim();
  if (/^[a-zA-Z0-9._-]{3,64}$/.test(cleanHandle)) {
    return `${baseUrl.replace(/\/+$/, '')}/${cleanHandle}`;
  }
  return '';
}

export function maskEmailForLog(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return '***';
  return `${clean[0]}***${clean.slice(atIdx)}`;
}

export const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAGyij5MlJMhNwZa6';

export function getBotProtectionConfig(env: Env): {
  mode: 'turnstile' | 'click_verify';
  turnstileSiteKey: string | null;
} {
  const siteKey = (env.TURNSTILE_SITE_KEY || '').trim() || DEFAULT_TURNSTILE_SITE_KEY;
  return {
    mode: 'turnstile',
    turnstileSiteKey: siteKey,
  };
}

async function sha256HexStr(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateSecurityChallenge(c: AppContext): Promise<{
  mode: 'turnstile' | 'click_verify';
  turnstileSiteKey: string | null;
  challengeToken?: string;
  powSalt?: string;
  powPrefix?: string;
  expiresInSeconds?: number;
  policyVersion: string;
}> {
  const cfg = getBotProtectionConfig(c.env);
  if (c.env.ENVIRONMENT === 'production') {
    return {
      mode: 'turnstile',
      turnstileSiteKey: cfg.turnstileSiteKey,
      policyVersion: CURRENT_POLICY_VERSION,
    };
  }

  const challengeId = newUlid();
  const issuedAtMs = Date.now();
  const expiresMs = issuedAtMs + 4 * 60_000;
  const powSalt = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const payload = `${challengeId}.${issuedAtMs}.${expiresMs}.${powSalt}`;
  const sig = await hashWithPepper(payload, c.env.SESSION_PEPPER);

  return {
    mode: 'turnstile',
    turnstileSiteKey: cfg.turnstileSiteKey,
    challengeToken: `${payload}.${sig}`,
    powSalt,
    powPrefix: '000',
    expiresInSeconds: 240,
    policyVersion: CURRENT_POLICY_VERSION,
  };
}

export async function verifySecurityChallenge(
  c: AppContext,
  token: string | undefined,
  powNonceRaw?: string,
  honeypotRaw?: string
): Promise<boolean> {
  // Honeypot trap: bots that blind-fill all inputs are rejected immediately
  if (honeypotRaw && String(honeypotRaw).trim().length > 0) {
    return false;
  }

  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 5) return false;
  const [challengeId, issuedStr, expiresStr, powSalt, sig] = parts;
  const issuedMs = Number.parseInt(issuedStr, 10);
  const expiresMs = Number.parseInt(expiresStr, 10);
  const nowMs = Date.now();

  if (
    !challengeId ||
    !powSalt ||
    !Number.isFinite(issuedMs) ||
    !Number.isFinite(expiresMs) ||
    expiresMs < nowMs ||
    nowMs - issuedMs < 450
  ) {
    return false;
  }

  const payload = `${challengeId}.${issuedStr}.${expiresStr}.${powSalt}`;
  const expectedSig = await hashWithPepper(payload, c.env.SESSION_PEPPER);
  if (!timingSafeEqualStr(sig, expectedSig)) return false;

  // Verify lightweight Proof-of-Work (12 leading zero bits)
  const powNonce = String(powNonceRaw ?? '').trim();
  if (!powNonce || powNonce.length > 32) return false;
  const powHash = await sha256HexStr(`${powSalt}:${powNonce}`);
  if (!powHash.startsWith('000')) return false;

  // Single-use burn: prevent challenge replay
  const nowIso = nowUtcIso();
  const expiresIso = new Date(expiresMs).toISOString();
  try {
    await c.env.DB.prepare(
      `INSERT INTO used_security_challenges (challenge_id, expires_at, consumed_at)
       VALUES (?, ?, ?)`
    )
      .bind(challengeId, expiresIso, nowIso)
      .run();
    await c.env.DB.prepare(`DELETE FROM used_security_challenges WHERE expires_at < ?`)
      .bind(nowIso)
      .run();
  } catch {
    return false;
  }

  return true;
}

const FALLBACK_MATH_OPTIONS_COUNT = 4;

export async function generateFallbackMathChallenge(c: AppContext): Promise<{
  mode: 'fallback_math';
  turnstileSiteKey: string | null;
  challengeToken: string;
  powSalt: string;
  powPrefix: string;
  questionFa: string;
  options: number[];
  expiresInSeconds: number;
  policyVersion: string;
}> {
  const cfg = getBotProtectionConfig(c.env);
  const randBytes = crypto.getRandomValues(new Uint8Array(10));
  const a = 2 + (randBytes[0] % 8); // 2..9
  const b = 1 + (randBytes[1] % 9); // 1..9
  const answer = a + b;

  const optionSet = new Set<number>([answer]);
  let cursor = 2;
  while (optionSet.size < FALLBACK_MATH_OPTIONS_COUNT && cursor < randBytes.length) {
    const offset = (randBytes[cursor] % 7) - 3; // -3..+3
    const candidate = answer + (offset === 0 ? 1 : offset);
    if (candidate > 0) optionSet.add(candidate);
    cursor += 1;
  }
  let extra = 1;
  while (optionSet.size < FALLBACK_MATH_OPTIONS_COUNT) {
    optionSet.add(answer + extra);
    extra += 1;
  }
  const options = Array.from(optionSet).sort((x, y) => x - y);

  const challengeId = newUlid();
  const issuedAtMs = Date.now();
  const expiresMs = issuedAtMs + 4 * 60_000;
  const powSalt = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  const mathHash = (
    await hashWithPepper(`${challengeId}:math:${answer}`, c.env.SESSION_PEPPER)
  ).slice(0, 20);
  const payload = `${challengeId}.${issuedAtMs}.${expiresMs}.${powSalt}.${mathHash}`;
  const sig = await hashWithPepper(payload, c.env.SESSION_PEPPER);

  const faDigit = (n: number) =>
    String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

  return {
    mode: 'fallback_math',
    turnstileSiteKey: cfg.turnstileSiteKey,
    challengeToken: `${payload}.${sig}`,
    powSalt,
    powPrefix: '000',
    questionFa: `حاصل ${faDigit(a)} + ${faDigit(b)} چند می‌شود؟`,
    options,
    expiresInSeconds: 240,
    policyVersion: CURRENT_POLICY_VERSION,
  };
}

export async function verifyFallbackMathChallenge(
  c: AppContext,
  token: string | undefined,
  powNonceRaw: string | undefined,
  mathAnswerRaw: unknown,
  honeypotRaw?: string
): Promise<boolean> {
  if (honeypotRaw && String(honeypotRaw).trim().length > 0) {
    return false;
  }
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 6) return false;

  const [challengeId, issuedStr, expiresStr, powSalt, mathHash, sig] = parts;
  const issuedMs = Number.parseInt(issuedStr, 10);
  const expiresMs = Number.parseInt(expiresStr, 10);
  const nowMs = Date.now();

  if (
    !challengeId ||
    !powSalt ||
    !mathHash ||
    !Number.isFinite(issuedMs) ||
    !Number.isFinite(expiresMs) ||
    expiresMs < nowMs ||
    nowMs - issuedMs < 450
  ) {
    return false;
  }

  const payload = `${challengeId}.${issuedStr}.${expiresStr}.${powSalt}.${mathHash}`;
  const expectedSig = await hashWithPepper(payload, c.env.SESSION_PEPPER);
  if (!timingSafeEqualStr(sig, expectedSig)) return false;

  const normalizedAnswer = normalizeDigits(String(mathAnswerRaw ?? '')).trim();
  if (!/^\d{1,3}$/.test(normalizedAnswer)) return false;
  const expectedMathHash = (
    await hashWithPepper(`${challengeId}:math:${Number.parseInt(normalizedAnswer, 10)}`, c.env.SESSION_PEPPER)
  ).slice(0, 20);
  if (!timingSafeEqualStr(mathHash, expectedMathHash)) return false;

  const powNonce = String(powNonceRaw ?? '').trim();
  if (!powNonce || powNonce.length > 32) return false;
  const powHash = await sha256HexStr(`${powSalt}:${powNonce}`);
  if (!powHash.startsWith('000')) return false;

  const nowIso = nowUtcIso();
  const expiresIso = new Date(expiresMs).toISOString();
  try {
    await c.env.DB.prepare(
      `INSERT INTO used_security_challenges (challenge_id, expires_at, consumed_at)
       VALUES (?, ?, ?)`
    )
      .bind(challengeId, expiresIso, nowIso)
      .run();
    await c.env.DB.prepare(`DELETE FROM used_security_challenges WHERE expires_at < ?`)
      .bind(nowIso)
      .run();
  } catch {
    return false;
  }

  return true;
}

export function isSecureRequest(c: AppContext): boolean {
  // Production is only served over HTTPS at the Cloudflare edge. Never let
  // a client-supplied forwarding header downgrade cookie security there.
  if (c.env.ENVIRONMENT === 'production') return true;
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return c.req.url.startsWith('https://');
}

export function isPreviewIframeHost(c: AppContext): boolean {
  // SameSite=None is only for non-production preview iframes. In production
  // a spoofed Host/X-Forwarded-Host must never weaken session cookies.
  if (c.env.ENVIRONMENT === 'production') return false;
  const host = (c.req.header('Host') || '').toLowerCase().split(':')[0];
  return (
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio') ||
    host.endsWith('.googleusercontent.com')
  );
}

export function getCookiePolicy(c: AppContext): {
  secure: boolean;
  sameSite: 'Lax' | 'None';
} {
  const secure = isSecureRequest(c);
  if (secure && isPreviewIframeHost(c)) {
    return { secure: true, sameSite: 'None' };
  }
  return { secure, sameSite: 'Lax' };
}

export function sessionCookieName(c: AppContext): string {
  return isSecureRequest(c) && c.env.ENVIRONMENT === 'production' ? '__Host-session' : 'session';
}

export function guestCookieName(c: AppContext): string {
  return isSecureRequest(c) && c.env.ENVIRONMENT === 'production' ? '__Host-guest' : 'guest_sid';
}

function isIpAddress(value: string): boolean {
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
    return value.split('.').every((part) => Number(part) <= 255);
  }
  // Conservative IPv6 shape check; the value is only a rate-limit/audit key.
  return /^[0-9a-fA-F:]{2,45}$/.test(value) && value.includes(':');
}

export function getClientIp(c: AppContext): string {
  // Behind Cloudflare, CF-Connecting-IP is set by the edge and cannot be
  // spoofed by the client. X-Forwarded-For is client-controlled, so it is
  // only trusted outside production (local dev / tests); trusting it in
  // production would let attackers rotate fake IPs to bypass rate limits
  // and poison audit logs.
  const cfIp = c.req.header('CF-Connecting-IP')?.trim();
  if (cfIp && isIpAddress(cfIp)) return cfIp;
  if (c.env.ENVIRONMENT !== 'production') {
    const forwarded = c.req.header('X-Forwarded-For')?.split(',')[0].trim();
    if (forwarded && isIpAddress(forwarded)) return forwarded;
  }
  return '127.0.0.1';
}

const MAX_JSON_BODY_BYTES = 256 * 1024;

export async function readJsonBody(c: AppContext): Promise<Record<string, unknown> | null> {
  try {
    const declared = Number(c.req.header('Content-Length') ?? '');
    if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) return null;
    // Stream with a hard byte cap: Content-Length can be absent/chunked and
    // text.length counts UTF-16 code units, not bytes.
    const stream = c.req.raw.body;
    if (!stream) return null;
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_JSON_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const body: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return body !== null && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  c: AppContext,
  bucket: string,
  identifier: string,
  maxRequests: number,
  windowSeconds: number
): Promise<boolean> {
  const nowSec = Math.floor(Date.now() / 1000);
  // Atomic fixed-window claim in D1: concurrent spam cannot all read the
  // same old count and pass. Identifier is hashed, never stored raw.
  try {
    const keyHash = await sha256HexStr(`rate:${bucket}:${identifier}`);
    const row = await c.env.DB.prepare(
      `INSERT INTO rate_limits (key_hash, count, reset_at) VALUES (?, 1, ?)
       ON CONFLICT(key_hash) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       WHERE rate_limits.reset_at <= ? OR rate_limits.count < ?
       RETURNING count`
    ).bind(keyHash, nowSec + windowSeconds, nowSec, nowSec, nowSec + windowSeconds, nowSec, maxRequests)
      .first<{ count: number }>();
    return Boolean(row && row.count <= maxRequests);
  } catch {
    // Migration not applied yet / DB unavailable: isolate limiter fallback.
  }
  const key = `rl:${bucket}:${identifier}`;
  const entry = memoryRateLimiter.get(key);
  if (!entry || entry.resetAt <= nowSec) {
    memoryRateLimiter.set(key, { count: 1, resetAt: nowSec + windowSeconds });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

export async function verifyTurnstile(c: AppContext, token: string | undefined): Promise<boolean> {
  const secret = (c.env.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret || !token || token.length < 10) return false;
  try {
    const rawCfIp = c.req.header('CF-Connecting-IP')?.trim();
    const cfIp = rawCfIp && isIpAddress(rawCfIp) ? rawCfIp : undefined;
    const form = new URLSearchParams({
      secret,
      response: token,
      ...(cfIp ? { remoteip: cfIp } : {}),
    });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

export async function verifyBotProtection(
  c: AppContext,
  body: Record<string, unknown> | null
): Promise<boolean> {
  if (body?.hp_website && String(body.hp_website).trim().length > 0) return false;

  const secretKey = (c.env.TURNSTILE_SECRET_KEY || '').trim();
  const hasRealSecret = secretKey.length >= 10 && !secretKey.startsWith('1x0000');
  const token = body?.turnstile_token ? String(body.turnstile_token).trim() : undefined;
  const captchaToken = body?.captcha_token ? String(body.captcha_token).trim() : undefined;
  const powNonce = body?.pow_nonce ? String(body.pow_nonce).trim() : undefined;
  const hp = body?.hp_website ? String(body.hp_website) : undefined;

  if (hasRealSecret) {
    if (token) {
      if (c.env.ENVIRONMENT !== 'production' && token.startsWith('XXXX.DUMMY.TOKEN.XXXX')) {
        return true;
      }
      return verifyTurnstile(c, token);
    }
    if (captchaToken && powNonce && captchaToken.split('.').length === 6) {
      return verifyFallbackMathChallenge(c, captchaToken, powNonce, body?.math_answer, hp);
    }
    if (c.env.ENVIRONMENT !== 'production' && captchaToken && powNonce) {
      return verifySecurityChallenge(c, captchaToken, powNonce, hp);
    }
    return false;
  }

  // Fallback HMAC-signed math+PoW challenge is safe and single-use even when Turnstile secret is missing or blocked
  if (captchaToken && powNonce && captchaToken.split('.').length === 6) {
    return verifyFallbackMathChallenge(c, captchaToken, powNonce, body?.math_answer, hp);
  }

  // Without TURNSTILE_SECRET_KEY in production and no signed fallback challenge, fail closed!
  if (c.env.ENVIRONMENT === 'production') {
    return false;
  }

  // Local development / preview / test harness support
  if (captchaToken && powNonce) {
    return verifySecurityChallenge(c, captchaToken, powNonce, hp);
  }
  return Boolean(token && token.length >= 10);
}

export async function recordUserConsent(
  c: AppContext,
  params: {
    userId?: string | null;
    guestSessionId?: string | null;
    policyVersion?: string;
    cookiesPreferences?: boolean;
    consentContext: 'site_entry' | 'login' | 'register' | 'guest' | 'owner_setup' | 'checkout';
  }
): Promise<string> {
  const consentId = newUlid();
  const now = nowUtcIso();
  const version = (params.policyVersion || CURRENT_POLICY_VERSION).slice(0, 32);

  await c.env.DB.prepare(
    `INSERT INTO user_consents (
      id, user_id, guest_session_id, policy_version,
      terms_accepted, privacy_accepted, payment_policy_accepted,
      cookies_essential, cookies_preferences, consent_context,
      ip_address, user_agent, accepted_at
    ) VALUES (?, ?, ?, ?, 1, 1, 1, 1, ?, ?, ?, ?, ?)`
  )
    .bind(
      consentId,
      params.userId ?? null,
      params.guestSessionId ?? null,
      version,
      params.cookiesPreferences ? 1 : 0,
      params.consentContext,
      getClientIp(c),
      (c.req.header('User-Agent') ?? '').slice(0, 200),
      now
    )
    .run();

  return consentId;
}

export async function writeAuditLog(
  c: AppContext,
  params: {
    actorUserId?: string | null;
    actorRole: UserRole | 'system' | 'anonymous';
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await c.env.DB.prepare(
      `INSERT INTO audit_logs
        (id, actor_user_id, actor_role, action, target_type, target_id, ip_address, user_agent, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        newUlid(),
        params.actorUserId ?? null,
        params.actorRole,
        params.action,
        params.targetType,
        params.targetId ?? null,
        getClientIp(c),
        (c.req.header('User-Agent') ?? '').slice(0, 200),
        JSON.stringify(params.metadata ?? {})
      )
      .run();
  } catch (err) {
    console.error('Audit log insert failed:', err instanceof Error ? err.name : 'unknown');
  }
}

export async function getUserPermissions(c: AppContext, userId: string, role: UserRole): Promise<string[]> {
  if (role === 'owner') return ['*'];
  if (role !== 'admin') return [];
  const now = nowUtcIso();
  const rows = await c.env.DB.prepare(
    `SELECT permission FROM admin_permissions
     WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)`
  )
    .bind(userId, now)
    .all<{ permission: string }>();
  // '*' is owner-only and never a grantable admin permission.
  return rows.results.map((r) => r.permission).filter((p) => p !== '*');
}

export async function resolveAuthSession(c: AppContext): Promise<AuthUser | null> {
  const token = getCookie(c, sessionCookieName(c));
  if (!token) return null;

  let tokenHash: string;
  try {
    tokenHash = await hashSessionToken(token, c.env.SESSION_PEPPER);
  } catch {
    return null;
  }

  const now = nowUtcIso();
  const row = await c.env.DB.prepare(
    `SELECT
       s.id AS session_id,
       s.totp_verified,
       s.last_seen_at,
       s.created_at AS session_created_at,
       u.id,
       u.email,
       u.phone,
       u.full_name,
       u.role,
       u.salon_id,
       u.email_verified_at,
       u.totp_enabled,
       u.otp_2fa_enabled,
       u.created_at,
       u.last_login_at,
       u.password_changed_at,
       u.accepted_terms_at,
       CASE WHEN u.password_hash IS NOT NULL AND length(u.password_hash) > 0 THEN 1 ELSE 0 END AS has_password
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > ?
       AND u.is_active = 1
       AND u.deleted_at IS NULL`
  )
    .bind(tokenHash, now)
    .first<{
      session_id: string;
      totp_verified: number;
      last_seen_at: string | null;
      session_created_at: string | null;
      id: string;
      email: string | null;
      phone: string | null;
      full_name: string;
      role: UserRole;
      salon_id: string | null;
      email_verified_at: string | null;
      totp_enabled: number;
      otp_2fa_enabled: number;
      created_at: string;
      last_login_at: string | null;
      password_changed_at: string | null;
      accepted_terms_at: string | null;
      has_password: number;
    }>();

  if (!row) return null;

  // Sessions that never completed 2FA are not authenticated at all. Login
  // does not create a session before 2FA verification, so such rows can
  // only be legacy sessions from before 2FA was enabled; treating them as
  // logged-out closes every route at once, including handlers that read
  // authUser directly without a guard.
  if ((row.totp_enabled === 1 || row.otp_2fa_enabled === 1) && row.totp_verified !== 1) return null;

  // Idle timeout in addition to absolute expiry: privileged sessions die
  // after 24h idle, customer sessions after 14 days idle.
  const lastActivityMs = Date.parse(row.last_seen_at ?? row.session_created_at ?? '');
  const idleLimitMs = (row.role === 'owner' || row.role === 'admin' ? 24 * 3600 : 14 * 86_400) * 1000;
  if (Number.isFinite(lastActivityMs) && Date.now() - lastActivityMs > idleLimitMs) return null;

  const [permissions, memberships] = await Promise.all([
    getUserPermissions(c, row.id, row.role),
    getUserSalonMemberships(c.env.DB, row.id),
  ]);

  let avatarUrl = '';
  try {
    const av = await c.env.DB.prepare(`SELECT COALESCE(avatar_url, '') AS avatar_url FROM users WHERE id = ?`)
      .bind(row.id)
      .first<{ avatar_url: string }>();
    avatarUrl = av?.avatar_url ?? '';
  } catch {
    avatarUrl = '';
  }

  // Throttle last_seen_at updates to once per 60 seconds to avoid write amplification on read requests
  const lastSeenMs = row.last_seen_at ? Date.parse(row.last_seen_at) : 0;
  if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > 60_000) {
    await c.env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
      .bind(now, row.session_id)
      .run();
  }

  return {
    id: row.id,
    email: row.email,
    phone: row.phone,
    full_name: row.full_name,
    role: row.role,
    salon_id: row.salon_id,
    avatar_url: avatarUrl,
    email_verified_at: row.email_verified_at,
    totp_enabled: row.totp_enabled === 1,
    otp_2fa_enabled: row.otp_2fa_enabled === 1,
    created_at: row.created_at,
    last_login_at: row.last_login_at,
    password_changed_at: row.password_changed_at,
    accepted_terms_at: row.accepted_terms_at,
    has_password: row.has_password === 1,
    session_id: row.session_id,
    totp_verified: row.totp_verified === 1,
    permissions,
    salon_memberships: memberships,
  };
}

export async function ensureOrReadGuestSession(c: AppContext, createIfMissing: boolean): Promise<string | null> {
  const existingId = getCookie(c, guestCookieName(c));
  const now = nowUtcIso();
  if (existingId) {
    const found = await c.env.DB.prepare(
      `SELECT id FROM guest_sessions WHERE id = ? AND expires_at > ?`
    )
      .bind(existingId, now)
      .first<{ id: string }>();
    if (found) return found.id;
  }

  if (!createIfMissing) return null;

  const guestId = newUlid();
  const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO guest_sessions (id, cart_json, booking_draft_json, expires_at)
     VALUES (?, '[]', '{}', ?)`
  )
    .bind(guestId, expiresAt)
    .run();

  const cookiePolicy = getCookiePolicy(c);
  setCookie(c, guestCookieName(c), guestId, {
    httpOnly: true,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: '/',
    maxAge: 14 * 86_400,
  });

  return guestId;
}

export async function createUserSession(
  c: AppContext,
  user: { id: string; role: UserRole },
  options?: { totpVerified?: boolean; rotatedFromId?: string | null }
): Promise<string> {
  const token = newSessionToken();
  const tokenHash = await hashSessionToken(token, c.env.SESSION_PEPPER);
  const ttlDays = user.role === 'owner' || user.role === 'admin' ? 7 : 30;
  const expires = new Date(Date.now() + ttlDays * 86_400_000).toISOString();
  const sessionId = newUlid();

  await c.env.DB.prepare(
    `INSERT INTO sessions
      (id, user_id, token_hash, role, totp_verified, ip_address, user_agent, rotated_from_id, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      sessionId,
      user.id,
      tokenHash,
      user.role,
      options?.totpVerified ? 1 : 0,
      getClientIp(c),
      (c.req.header('User-Agent') ?? '').slice(0, 200),
      options?.rotatedFromId ?? null,
      expires
    )
    .run();

  const cookiePolicy = getCookiePolicy(c);
  setCookie(c, sessionCookieName(c), token, {
    httpOnly: true,
    secure: cookiePolicy.secure,
    sameSite: cookiePolicy.sameSite,
    path: '/',
    maxAge: ttlDays * 86_400,
  });

  return sessionId;
}

export const attachAuthContext: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (
  c,
  next
) => {
  const user = await resolveAuthSession(c);
  c.set('authUser', user);
  const guestId = getCookie(c, guestCookieName(c)) ?? null;
  c.set('guestSessionId', guestId);
  await next();
};

export const csrfOriginGuard: MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> = async (
  c,
  next
) => {
  const securityHeaders: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // API responses are JSON or proxied media, never embeddable documents.
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    ...(c.env.ENVIRONMENT === 'production'
      ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' }
      : {}),
  };
  for (const [name, value] of Object.entries(securityHeaders)) c.header(name, value);

  // MITM / route-spoofing guard: in production the API only exists on the
  // two official HTTPS hostnames. A direct workers.dev hit or a spoofed
  // Host header must not become a side door around Cloudflare controls.
  if (c.env.ENVIRONMENT === 'production' && /^https:\/\/(www\.)?arayeshgahyar\.ir\/?$/.test(c.env.APP_ORIGIN ?? '')) {
    let requestHost = '';
    try { requestHost = new URL(c.req.url).hostname.toLowerCase(); } catch { /* reject below */ }
    if (requestHost !== 'arayeshgahyar.ir' && requestHost !== 'www.arayeshgahyar.ir') {
      return c.json({ error: 'forbidden_host' }, 403);
    }
  }

  // Hono drops context headers when a handler returns a raw Response
  // (media/document downloads), so re-apply any missing security header
  // to the final response. Handler-set values (e.g. public media
  // Cache-Control) always win.
  const applyToFinalResponse = () => {
    try {
      for (const [name, value] of Object.entries(securityHeaders)) {
        if (!c.res.headers.has(name)) c.res.headers.set(name, value);
      }
    } catch {
      // Immutable response headers: handler headers already applied.
    }
  };

  // Reject oversized bodies before handlers buffer them. Largest legitimate
  // upload is a 5 MiB file plus multipart overhead.
  const declaredLength = Number(c.req.header('Content-Length') ?? '');
  if (Number.isFinite(declaredLength) && declaredLength > 8 * 1024 * 1024) {
    return c.json({ error: 'payload_too_large', message: 'حجم درخواست بیش از حد مجاز است.' }, 413);
  }

  // Allow webhook secret endpoint to bypass browser Origin check
  if (c.req.path === '/api/v1/telegram/webhook') {
    await next();
    applyToFinalResponse();
    return;
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('Origin');
    if (origin) {
      let allowed = false;
      if (c.env.ENVIRONMENT === 'production') {
        // Exact HTTPS origins only: no http downgrade, no look-alike host,
        // no credentials/port tricks in the Origin value.
        allowed = origin === 'https://arayeshgahyar.ir' || origin === 'https://www.arayeshgahyar.ir';
      } else {
        const host = c.req.header('Host');
        allowed = origin === c.env.APP_ORIGIN;
        if (!allowed && host) {
          try { allowed = new URL(origin).host === host; } catch { allowed = false; }
        }
      }
      if (!allowed) {
        return c.json({ error: 'forbidden_origin' }, 403);
      }
    } else if (c.env.ENVIRONMENT === 'production') {
      return c.json({ error: 'missing_origin' }, 403);
    }
  }

  await next();
  applyToFinalResponse();
};

export function requireAuth(): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'لطفاً وارد حساب کاربری خود شوید.' }, 401);
    }
    // A session that has not completed 2FA must not reach ANY authenticated
    // route (profile, password/email change, 2FA management, media, ...).
    // Previously only role/permission guards checked this, so a pre-2FA or
    // stolen session could change the password/email or replace the TOTP
    // secret without ever proving the second factor.
    if ((user.totp_enabled || user.otp_2fa_enabled) && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    await next();
  };
}

export function requireRole(
  ...roles: UserRole[]
): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'لطفاً وارد حساب کاربری خود شوید.' }, 401);
    }
    if ((user.totp_enabled || user.otp_2fa_enabled) && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    if (!roles.includes(user.role)) {
      return c.json({ error: 'forbidden', message: 'شما مجوز دسترسی به این بخش را ندارید.' }, 403);
    }
    await next();
  };
}

const LEGACY_PERM_IMPLICATIONS: Record<string, string[]> = {
  'salons.view': ['salons.manage', 'salons.create', 'salons.edit', 'salons.archive', 'salons.verify'],
  'salons.create': ['salons.manage'],
  'salons.edit': ['salons.manage'],
  'salons.archive': ['salons.manage'],
  'salons.verify': ['salons.manage'],
  'barbers.assign': ['salons.manage'],
  'barbers.manage': ['salons.manage'],
  'appointments.view': ['appointments.manage'],
  'orders.view': ['orders.manage'],
  'customers.manage': ['users.manage'],
  'pages.manage': ['settings.manage'],
  'commissions.manage': ['settings.manage'],
  'flags.manage': ['settings.manage'],
  'audit.view': ['reports.view'],
};

export function hasEffectivePermission(user: AuthUser, permission: string): boolean {
  if (user.role === 'owner') return true;
  if (user.role !== 'admin') return false;
  if (user.permissions.includes(permission)) return true;
  const aliases = LEGACY_PERM_IMPLICATIONS[permission] ?? [];
  return aliases.some((alias) => user.permissions.includes(alias));
}

export function requirePermission(
  ...permissions: string[]
): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'احراز هویت الزامی است.' }, 401);
    }
    if ((user.totp_enabled || user.otp_2fa_enabled) && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    if (user.role === 'owner') {
      await next();
      return;
    }
    if (user.role !== 'admin') {
      return c.json({ error: 'forbidden', message: 'دسترسی غیرمجاز.' }, 403);
    }
    const granted = permissions.some((p) => hasEffectivePermission(user, p));
    if (!granted) {
      return c.json(
        {
          error: 'missing_permission',
          permission: permissions[0],
          message: 'مجوز لازم برای این عملیات را ندارید.',
        },
        403
      );
    }
    await next();
  };
}

export function requireAnyAdminPermission(): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'احراز هویت الزامی است.' }, 401);
    }
    if ((user.totp_enabled || user.otp_2fa_enabled) && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    if (user.role === 'owner') {
      await next();
      return;
    }
    if (user.role !== 'admin' || user.permissions.length === 0) {
      return c.json({ error: 'forbidden', message: 'دسترسی مدیریتی برای این حساب تعریف نشده است.' }, 403);
    }
    await next();
  };
}

export function requireSalonPortalAccess(): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'لطفاً وارد حساب کاربری خود شوید.' }, 401);
    }
    if ((user.totp_enabled || user.otp_2fa_enabled) && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    const hasMembership = (user.salon_memberships?.length ?? 0) > 0;
    const adminWithSalonManage =
      user.role === 'admin' && user.permissions.includes('salons.manage');
    if (
      user.role === 'barber' ||
      user.role === 'owner' ||
      adminWithSalonManage ||
      hasMembership ||
      Boolean(user.salon_id)
    ) {
      await next();
      return;
    }
    return c.json({ error: 'forbidden', message: 'شما مجوز دسترسی به پنل سالن یا آرایشگر را ندارید.' }, 403);
  };
}

export function requireOwner(): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return requireRole('owner');
}

let lastRetentionCleanupAt = 0;

/**
 * Opportunistic retention cleanup (no cron/deployment change): expired
 * sessions/tokens/guest sessions and old webhook dedupe rows carry IP/UA
 * and contact PII and must not accumulate forever. Throttled per isolate
 * to at most once an hour; failures are swallowed by callers.
 */
export async function cleanupExpiredSecurityData(c: AppContext): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - lastRetentionCleanupAt < 3600_000) return;
  lastRetentionCleanupAt = nowMs;
  const now = nowUtcIso();
  const weekAgo = new Date(nowMs - 7 * 86_400_000).toISOString();
  const monthAgo = new Date(nowMs - 30 * 86_400_000).toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)`).bind(now, monthAgo),
    c.env.DB.prepare(`DELETE FROM auth_tokens WHERE expires_at < ?`).bind(now),
    c.env.DB.prepare(`DELETE FROM guest_sessions WHERE expires_at < ?`).bind(now),
    c.env.DB.prepare(`DELETE FROM used_security_challenges WHERE expires_at < ?`).bind(now),
    c.env.DB.prepare(`DELETE FROM telegram_updates WHERE received_at < ?`).bind(weekAgo),
    c.env.DB.prepare(`DELETE FROM rate_limits WHERE reset_at < ?`).bind(Math.floor(Date.now() / 1000)),
    c.env.DB.prepare(`DELETE FROM benefit_risk_signals WHERE last_seen_at < datetime('now','-180 days')`),
    c.env.DB.prepare(`DELETE FROM benefit_risk_decisions WHERE created_at < datetime('now','-180 days')`),
    c.env.DB.prepare(`DELETE FROM benefit_risk_locks WHERE expires_at <= ?`).bind(nowUtcIso()),
    c.env.DB.prepare(
      `DELETE FROM notifications WHERE status IN ('sent', 'read', 'failed', 'canceled') AND created_at < ?`
    ).bind(new Date(nowMs - 180 * 86_400_000).toISOString()),
    c.env.DB.prepare(`DELETE FROM support_tickets WHERE status = 'closed' AND updated_at < ?`).bind(
      new Date(nowMs - 180 * 86_400_000).toISOString()
    ),
    c.env.DB.prepare(
      `UPDATE telegram_users SET state_json = '{}' WHERE state_json != '{}' AND updated_at < ?`
    ).bind(monthAgo),
    // Hard-delete chunks of media soft-deleted over 30 days ago; the asset
    // row stays as a tombstone so old URLs keep returning 404.
    c.env.DB.prepare(
      `DELETE FROM media_chunks WHERE media_id IN
         (SELECT id FROM media_assets WHERE deleted_at IS NOT NULL AND deleted_at < ?)`
    ).bind(monthAgo),
  ]);
}
