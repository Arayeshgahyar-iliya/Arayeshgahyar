import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { hashSessionToken, hashWithPepper, newSessionToken, timingSafeEqualStr } from './auth';
import { generateHardCaptchaCode, renderCaptchaPngDataUrl } from './captcha';
import { newUlid, nowUtcIso } from './db/client';
import type { AppContext, AppVariables, AuthUser, Env, UserRole } from './types';

export const CURRENT_POLICY_VERSION = '2026-12-v1';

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

export function maskEmailForLog(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return '***';
  return `${clean[0]}***${clean.slice(atIdx)}`;
}

export function getBotProtectionConfig(env: Env): {
  mode: 'turnstile' | 'captcha';
  turnstileSiteKey: string | null;
} {
  const siteKey = (env.TURNSTILE_SITE_KEY || '').trim();
  const secretKey = (env.TURNSTILE_SECRET_KEY || '').trim();
  const hasRealTurnstile =
    siteKey.length >= 10 &&
    secretKey.length >= 10 &&
    !siteKey.startsWith('1x0000') &&
    !secretKey.startsWith('1x0000');

  if (hasRealTurnstile) {
    return {
      mode: 'turnstile',
      turnstileSiteKey: siteKey,
    };
  }
  return {
    mode: 'captcha',
    turnstileSiteKey: null,
  };
}

async function sha256HexStr(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateSecurityChallenge(c: AppContext): Promise<{
  mode: 'turnstile' | 'captcha';
  turnstileSiteKey: string | null;
  challengeToken?: string;
  imageDataUrl?: string;
  powSalt?: string;
  powPrefix?: string;
  codeLength?: number;
  expiresInSeconds?: number;
  policyVersion: string;
}> {
  const cfg = getBotProtectionConfig(c.env);
  if (cfg.mode === 'turnstile') {
    return {
      mode: 'turnstile',
      turnstileSiteKey: cfg.turnstileSiteKey,
      policyVersion: CURRENT_POLICY_VERSION,
    };
  }

  const code = generateHardCaptchaCode(6);
  const challengeId = newUlid();
  const issuedAtMs = Date.now();
  const expiresMs = issuedAtMs + 4 * 60_000;
  const powSalt = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const answerHash = await hashWithPepper(`${challengeId}:${code.toUpperCase()}`, c.env.SESSION_PEPPER);
  const payload = `${challengeId}.${issuedAtMs}.${expiresMs}.${powSalt}.${answerHash}`;
  const sig = await hashWithPepper(payload, c.env.SESSION_PEPPER);
  const imageDataUrl = await renderCaptchaPngDataUrl(code);

  return {
    mode: 'captcha',
    turnstileSiteKey: null,
    challengeToken: `${payload}.${sig}`,
    imageDataUrl,
    powSalt,
    powPrefix: '000',
    codeLength: 6,
    expiresInSeconds: 240,
    policyVersion: CURRENT_POLICY_VERSION,
  };
}

export async function verifySecurityChallenge(
  c: AppContext,
  token: string | undefined,
  answerRaw: string | undefined,
  powNonceRaw?: string,
  honeypotRaw?: string
): Promise<boolean> {
  // Honeypot trap: bots that blind-fill all inputs are rejected immediately
  if (honeypotRaw && String(honeypotRaw).trim().length > 0) {
    return false;
  }

  const answer = normalizeDigits(String(answerRaw ?? '')).replace(/\s+/g, '').toUpperCase();
  if (!token || !/^[A-Z2-9]{6}$/.test(answer)) return false;

  const parts = token.split('.');
  if (parts.length !== 6) return false;
  const [challengeId, issuedStr, expiresStr, powSalt, answerHash, sig] = parts;
  const issuedMs = Number.parseInt(issuedStr, 10);
  const expiresMs = Number.parseInt(expiresStr, 10);
  const nowMs = Date.now();

  if (
    !challengeId ||
    !powSalt ||
    !Number.isFinite(issuedMs) ||
    !Number.isFinite(expiresMs) ||
    expiresMs < nowMs ||
    nowMs - issuedMs < 1100
  ) {
    return false;
  }

  const payload = `${challengeId}.${issuedStr}.${expiresStr}.${powSalt}.${answerHash}`;
  const expectedSig = await hashWithPepper(payload, c.env.SESSION_PEPPER);
  if (!timingSafeEqualStr(sig, expectedSig)) return false;

  // Verify lightweight Proof-of-Work (12 leading zero bits)
  const powNonce = String(powNonceRaw ?? '').trim();
  if (!powNonce || powNonce.length > 32) return false;
  const powHash = await sha256HexStr(`${powSalt}:${powNonce}`);
  if (!powHash.startsWith('000')) return false;

  // Strictly single-use burn: consume challengeId BEFORE comparing answer so wrong guesses cannot brute-force one image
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

  const expectedAnswerHash = await hashWithPepper(`${challengeId}:${answer}`, c.env.SESSION_PEPPER);
  return timingSafeEqualStr(answerHash, expectedAnswerHash);
}

export function isSecureRequest(c: AppContext): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  if (c.req.url.startsWith('https://')) return true;
  return c.env.ENVIRONMENT === 'production';
}

export function isPreviewIframeHost(c: AppContext): boolean {
  const host = (c.req.header('X-Forwarded-Host') || c.req.header('Host') || '').toLowerCase();
  return (
    host.includes('.run.app') ||
    host.includes('.aistudio') ||
    host.includes('.googleusercontent.com')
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

export function getClientIp(c: AppContext): string {
  return (
    c.req.header('CF-Connecting-IP') ||
    c.req.header('X-Forwarded-For')?.split(',')[0].trim() ||
    '127.0.0.1'
  );
}

export async function readJsonBody(c: AppContext): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await c.req.json();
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
  const key = `rl:${bucket}:${identifier}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (c.env.KV) {
    try {
      const existing = await c.env.KV.get(key);
      const count = existing ? Number.parseInt(existing, 10) || 0 : 0;
      if (count >= maxRequests) return false;
      await c.env.KV.put(key, String(count + 1), { expirationTtl: windowSeconds });
      return true;
    } catch {
      // Fall through to isolate limiter
    }
  }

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
    const form = new URLSearchParams({
      secret,
      response: token,
      remoteip: getClientIp(c),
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
  const cfg = getBotProtectionConfig(c.env);
  if (cfg.mode === 'turnstile') {
    if (body?.hp_website && String(body.hp_website).trim().length > 0) return false;
    const token = body?.turnstile_token ? String(body.turnstile_token) : undefined;
    return verifyTurnstile(c, token);
  }
  const challengeToken = body?.captcha_token ? String(body.captcha_token) : undefined;
  const captchaAnswer = body?.captcha_answer ? String(body.captcha_answer) : undefined;
  const powNonce = body?.pow_nonce ? String(body.pow_nonce) : undefined;
  const honeypot = body?.hp_website ? String(body.hp_website) : undefined;
  return verifySecurityChallenge(c, challengeToken, captchaAnswer, powNonce, honeypot);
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
    console.error('Audit log insert failed:', err);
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
  return rows.results.map((r) => r.permission);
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
       u.id,
       u.email,
       u.phone,
       u.full_name,
       u.role,
       u.salon_id,
       u.email_verified_at,
       u.totp_enabled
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
      id: string;
      email: string | null;
      phone: string | null;
      full_name: string;
      role: UserRole;
      salon_id: string | null;
      email_verified_at: string | null;
      totp_enabled: number;
    }>();

  if (!row) return null;

  const permissions = await getUserPermissions(c, row.id, row.role);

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
    email_verified_at: row.email_verified_at,
    totp_enabled: row.totp_enabled === 1,
    session_id: row.session_id,
    totp_verified: row.totp_verified === 1,
    permissions,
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
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Allow webhook secret endpoint to bypass browser Origin check
  if (c.req.path === '/api/v1/telegram/webhook') {
    await next();
    return;
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('Origin');
    if (origin) {
      const host = c.req.header('X-Forwarded-Host') || c.req.header('Host');
      let allowed = origin === c.env.APP_ORIGIN;
      if (!allowed && host) {
        try {
          const parsedOrigin = new URL(origin);
          if (parsedOrigin.host === host) allowed = true;
        } catch {
          allowed = false;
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
};

export function requireAuth(): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'لطفاً وارد حساب کاربری خود شوید.' }, 401);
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
    if (user.totp_enabled && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    if (!roles.includes(user.role)) {
      return c.json({ error: 'forbidden', message: 'شما مجوز دسترسی به این بخش را ندارید.' }, 403);
    }
    await next();
  };
}

export function requirePermission(
  permission: string
): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      return c.json({ error: 'unauthorized', message: 'احراز هویت الزامی است.' }, 401);
    }
    if (user.totp_enabled && !user.totp_verified) {
      return c.json({ error: '2fa_required', message: 'تأیید ورود دو مرحله‌ای برای این نشست الزامی است.' }, 401);
    }
    if (user.role === 'owner') {
      await next();
      return;
    }
    if (user.role !== 'admin') {
      return c.json({ error: 'forbidden', message: 'دسترسی غیرمجاز.' }, 403);
    }
    if (!user.permissions.includes('*') && !user.permissions.includes(permission)) {
      return c.json(
        { error: 'missing_permission', permission, message: 'مجوز لازم برای این عملیات را ندارید.' },
        403
      );
    }
    await next();
  };
}

export function requireOwner(): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return requireRole('owner');
}
