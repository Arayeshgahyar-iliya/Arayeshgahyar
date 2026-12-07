import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { hashSessionToken, newSessionToken } from './auth';
import { newUlid, nowUtcIso } from './db/client';
import type { AppContext, AppVariables, AuthUser, Env, UserRole } from './types';

const memoryRateLimiter = new Map<string, { count: number; resetAt: number }>();

export function isSecureRequest(c: AppContext): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  if (c.req.url.startsWith('https://')) return true;
  return c.env.ENVIRONMENT === 'production';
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
  const secret = c.env.TURNSTILE_SECRET_KEY;
  if (!secret || secret.startsWith('1x00000000000000000000')) {
    // Allow when Turnstile is unconfigured in dev/preview or using Cloudflare test dummy key
    if (c.env.ENVIRONMENT !== 'production' || !secret) return true;
  }
  if (!token || token.length < 10) return false;
  try {
    const form = new URLSearchParams({
      secret: secret!,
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

  await c.env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
    .bind(now, row.session_id)
    .run();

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

  setCookie(c, guestCookieName(c), guestId, {
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: 'Lax',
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

  setCookie(c, sessionCookieName(c), token, {
    httpOnly: true,
    secure: isSecureRequest(c),
    sameSite: 'Lax',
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
