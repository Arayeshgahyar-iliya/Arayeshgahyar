import { timingSafeEqualStr } from '../../auth';
import { newUlid, nowUtcIso } from '../../db/client';
import { checkRateLimit, createUserSession, readJsonBody } from '../../security';
import type { AppContext } from '../../types';
import type { TelegramRouter } from './shared';

const enc = new TextEncoder();
function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

/** Verify Telegram WebApp initData exactly as Telegram documents it. */
export async function verifyMiniAppInitData(initData: string, botToken: string) {
  if (!initData || initData.length > 8192 || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hash)) return null;
  params.delete('hash');
  const pairs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  if (!pairs.length) return null;
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = await hmac(enc.encode('WebAppData'), botToken);
  const expected = hex(await hmac(secretKey, dataCheckString));
  if (!timingSafeEqualStr(expected, hash.toLowerCase())) return null;
  const authDate = Number(params.get('auth_date') ?? 0);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 300 || now - authDate > 3600) return null;
  try {
    const user = JSON.parse(params.get('user') ?? '{}') as Record<string, unknown>;
    const id = String(user.id ?? '');
    if (!/^\d{5,20}$/.test(id)) return null;
    return {
      id,
      firstName: String(user.first_name ?? '').slice(0, 80),
      lastName: String(user.last_name ?? '').slice(0, 80),
      username: user.username ? String(user.username).slice(0, 64) : null,
    };
  } catch { return null; }
}

export function registerMiniAppRoutes(router: TelegramRouter) {
  router.post('/miniapp/auth', async (c: AppContext) => {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    if (!token) return c.json({ error: 'telegram_not_configured' }, 503);
    const body = await readJsonBody(c);
    const initData = typeof body?.initData === 'string' ? body.initData : '';
    const tg = await verifyMiniAppInitData(initData, token);
    if (!tg) return c.json({ error: 'invalid_telegram_data' }, 401);
    if (!(await checkRateLimit(c, 'telegram_miniapp_auth', tg.id, 30, 3600))) {
      return c.json({ error: 'rate_limited' }, 429);
    }
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO telegram_users (id, telegram_user_id, chat_id, username, first_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(telegram_user_id) DO UPDATE SET
         username = excluded.username, first_name = excluded.first_name, updated_at = excluded.updated_at`
    ).bind(newUlid(), tg.id, tg.id, tg.username, tg.firstName || null, now, now).run();
    const row = await c.env.DB.prepare(
      `SELECT tu.linked_user_id, tu.is_blocked, u.role, u.totp_enabled, u.full_name
         FROM telegram_users tu LEFT JOIN users u ON u.id = tu.linked_user_id AND u.deleted_at IS NULL
        WHERE tu.telegram_user_id = ?`
    ).bind(tg.id).first<{ linked_user_id: string | null; is_blocked: number; role: string | null; totp_enabled: number | null; full_name: string | null }>();
    if (row?.is_blocked) return c.json({ error: 'blocked' }, 403);
    let sessionCreated = false;
    let sessionReason: string | null = null;
    if (row?.linked_user_id && row.role) {
      if (row.role !== 'customer') sessionReason = 'privileged_role';
      else if (row.totp_enabled === 1) sessionReason = 'totp_required';
      else {
        await createUserSession(c, { id: row.linked_user_id, role: 'customer' });
        sessionCreated = true;
      }
    }
    return c.json({
      ok: true,
      telegramUser: { firstName: tg.firstName, username: tg.username },
      linked: Boolean(row?.linked_user_id),
      sessionCreated,
      sessionReason,
      siteName: row?.full_name ?? null,
    });
  });
}
