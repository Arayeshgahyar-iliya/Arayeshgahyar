import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { newUlid, nowUtcIso, type D1DatabaseLike } from './db/client';
import { DUMMY_HASH, hashPassword, hashSessionToken, newSessionToken, verifyPassword } from './auth';

type Env = {
  DB: D1DatabaseLike;
  APP_ORIGIN: string;
  ENVIRONMENT: string;
  SESSION_PEPPER: string; // secret: set with `npx wrangler secret put SESSION_PEPPER`
  SMS_ENABLED?: string; // SMS is off by default (see sms.ts)
  SMS_PROVIDER?: string;
  SMS_API_KEY?: string; // secret, only needed when SMS is on
};
type Ctx = Context<{ Bindings: Env }>;

const SESSION_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = new Hono<{ Bindings: Env }>().basePath('/api/v1');

// Block cross-site writes: POST/PUT/PATCH/DELETE must come from our own site.
app.use('*', async (c: Ctx, next: Next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('Origin');
    if (origin !== c.env.APP_ORIGIN) return c.json({ error: 'forbidden' }, 403);
  }
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});

app.get('/health', async (c: Ctx) => {
  const row = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  return c.json({ ok: row?.ok === 1 });
});

function cookieName(c: Ctx) {
  return c.env.ENVIRONMENT === 'production' ? '__Host-session' : 'session';
}

async function startSession(c: Ctx, userId: string, role: string) {
  const token = newSessionToken();
  const tokenHash = await hashSessionToken(token, c.env.SESSION_PEPPER);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await c.env.DB.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, role, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      newUlid(),
      userId,
      tokenHash,
      role,
      c.req.header('CF-Connecting-IP') ?? null,
      (c.req.header('User-Agent') ?? '').slice(0, 200),
      expires
    )
    .run();
  setCookie(c, cookieName(c), token, {
    httpOnly: true,
    secure: c.env.ENVIRONMENT === 'production',
    sameSite: 'Lax',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  });
}

async function readBody(c: Ctx): Promise<Record<string, unknown> | null> {
  try {
    const b = await c.req.json();
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

app.post('/auth/register', async (c: Ctx) => {
  const body = await readBody(c);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  const fullName = String(body?.full_name ?? '').trim();

  if (!EMAIL_RE.test(email) || email.length > 254) return c.json({ error: 'invalid_email' }, 400);
  if (password.length < 8 || password.length > 128) return c.json({ error: 'invalid_password' }, 400);
  if (fullName.length < 2 || fullName.length > 80) return c.json({ error: 'invalid_name' }, 400);

  const exists = await c.env.DB.prepare('SELECT id FROM users WHERE email = ? AND deleted_at IS NULL')
    .bind(email)
    .first();
  if (exists) return c.json({ error: 'email_taken' }, 409);

  const id = newUlid();
  const passwordHash = await hashPassword(password);
  try {
    // Role is ALWAYS 'customer' here. Admins/barbers are assigned only by the site owner.
    await c.env.DB.prepare(
      "INSERT INTO users (id, email, password_hash, full_name, role) VALUES (?, ?, ?, ?, 'customer')"
    )
      .bind(id, email, passwordHash, fullName)
      .run();
  } catch {
    return c.json({ error: 'email_taken' }, 409);
  }
  await startSession(c, id, 'customer');
  return c.json({ user: { id, email, full_name: fullName, role: 'customer' } }, 201);
});

app.post('/auth/login', async (c: Ctx) => {
  const body = await readBody(c);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  if (!email || !password || password.length > 128) return c.json({ error: 'invalid_credentials' }, 401);

  const user = await c.env.DB.prepare(
    'SELECT id, email, full_name, role, password_hash FROM users WHERE email = ? AND is_active = 1 AND deleted_at IS NULL'
  )
    .bind(email)
    .first<{ id: string; email: string; full_name: string; role: string; password_hash: string | null }>();

  const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) return c.json({ error: 'invalid_credentials' }, 401);

  await c.env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(nowUtcIso(), user.id).run();
  await startSession(c, user.id, user.role);
  return c.json({ user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role } });
});

app.get('/auth/me', async (c: Ctx) => {
  const token = getCookie(c, cookieName(c));
  if (!token) return c.json({ user: null });
  const tokenHash = await hashSessionToken(token, c.env.SESSION_PEPPER);
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.full_name, u.role FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
       AND u.is_active = 1 AND u.deleted_at IS NULL`
  )
    .bind(tokenHash, nowUtcIso())
    .first();
  return c.json({ user: row ?? null });
});

app.post('/auth/logout', async (c: Ctx) => {
  const token = getCookie(c, cookieName(c));
  if (token) {
    const tokenHash = await hashSessionToken(token, c.env.SESSION_PEPPER);
    await c.env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?')
      .bind(nowUtcIso(), tokenHash)
      .run();
  }
  deleteCookie(c, cookieName(c), { path: '/' });
  return c.json({ ok: true });
});

app.onError((_err, c) => c.json({ error: 'server_error' }, 500));

export default app;
