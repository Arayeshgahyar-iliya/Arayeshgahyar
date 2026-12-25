import { sha256Hex } from '../../auth';
import { newUlid, nowUtcIso } from '../../db/client';
import { sendTelegramMessage } from '../../payments';
import { checkRateLimit, writeAuditLog } from '../../security';
import type { AppContext } from '../../types';
import { cachedCardSettings, mainMenu, type ReplyMarkup } from './shared';

export type SupportPermission = 'tickets' | 'orders' | 'receipts';
export const SUPPORT_PERMISSIONS: SupportPermission[] = ['tickets', 'orders', 'receipts'];

export function parsePermissions(raw: string | null | undefined): SupportPermission[] {
  try {
    const list = JSON.parse(raw ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return SUPPORT_PERMISSIONS.filter((p) => list.includes(p));
  } catch {
    return [];
  }
}

export async function ownerTelegramId(c: AppContext): Promise<string> {
  const card = await cachedCardSettings(c.env.DB, c.env);
  return card.telegramAdminChatId ?? '';
}

export async function isBotOwner(c: AppContext, telegramUserId: string): Promise<boolean> {
  const owner = await ownerTelegramId(c);
  return Boolean(owner) && owner === telegramUserId;
}

export type BotRole = 'owner' | 'support' | 'customer';

/**
 * The bot has exactly one owner: the numeric Telegram id registered in
 * the owner panel. Managers/support helpers are a separate, limited
 * role and never inherit owner rights.
 */
export async function botRole(c: AppContext, telegramUserId: string): Promise<BotRole> {
  if (await isBotOwner(c, telegramUserId)) return 'owner';
  return (await supportPermissions(c, telegramUserId)).length ? 'support' : 'customer';
}

/** Main in-chat panel with a role section only its owner/support sees. */
export async function mainMenuFor(c: AppContext, telegramUserId: string): Promise<ReplyMarkup> {
  const menu = mainMenu(c);
  if (!('inline_keyboard' in menu)) return menu;
  const role = await botRole(c, telegramUserId);
  if (role === 'owner') {
    menu.inline_keyboard.push([
      { text: '👑 پنل مالک ربات', style: 'primary', callback_data: 'owner_panel' },
    ]);
  } else if (role === 'support') {
    menu.inline_keyboard.push([
      { text: '🛡️ پنل مدیر ربات (دسترسی محدود)', style: 'primary', callback_data: 'support_panel' },
    ]);
  }
  return menu;
}

export async function supportPermissions(
  c: AppContext,
  telegramUserId: string
): Promise<SupportPermission[]> {
  // Owner is not a support admin: keep the roles distinct. Callers that
  // allow either role use hasSupportPermission below.
  if (await isBotOwner(c, telegramUserId)) return [];
  const row = await c.env.DB.prepare(
    `SELECT permissions_json FROM telegram_support_admins
      WHERE telegram_user_id = ? AND is_active = 1`
  )
    .bind(telegramUserId)
    .first<{ permissions_json: string }>()
    .catch(() => null);
  return row ? parsePermissions(row.permissions_json) : [];
}

export async function hasSupportPermission(
  c: AppContext,
  telegramUserId: string,
  permission: SupportPermission
): Promise<boolean> {
  if (await isBotOwner(c, telegramUserId)) return true;
  return (await supportPermissions(c, telegramUserId)).includes(permission);
}

async function codeHash(code: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(`arayeshgahyar-support-invite:${code}`));
}

function randomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const raw = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

/** Owner-only: create a one-time invite code (15 minutes). Hash only stored. */
export async function createSupportInvite(
  c: AppContext,
  ownerId: string,
  permissions: SupportPermission[]
): Promise<string> {
  const code = randomCode();
  const now = new Date();
  await c.env.DB.prepare(
    `INSERT INTO telegram_support_invites
       (id, code_hash, permissions_json, created_by_telegram_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      newUlid(),
      await codeHash(code),
      JSON.stringify(permissions),
      ownerId,
      new Date(now.getTime() + 15 * 60_000).toISOString(),
      now.toISOString()
    )
    .run();
  await writeAuditLog(c, {
    actorRole: 'system',
    action: 'TELEGRAM_SUPPORT_INVITE_CREATED',
    targetType: 'telegram_support_invites',
    metadata: { ownerTelegramId: ownerId, permissions },
  });
  return code;
}

export type RedeemResult =
  | { ok: true; permissions: SupportPermission[] }
  | { ok: false; error: 'rate_limited' | 'invalid' | 'already_owner' };

/** Redeem an invite: atomic one-time claim, attempt-limited. */
export async function redeemSupportInvite(
  c: AppContext,
  telegramUserId: string,
  rawCode: string
): Promise<RedeemResult> {
  if (await isBotOwner(c, telegramUserId)) return { ok: false, error: 'already_owner' };
  if (!(await checkRateLimit(c, 'telegram_support_invite', telegramUserId, 5, 600))) {
    await reportToOwner(c, telegramUserId, 'تلاش‌های زیاد برای کد پشتیبان؛ موقتاً مسدود شد.');
    return { ok: false, error: 'rate_limited' };
  }
  const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9-]{8,20}$/.test(code)) return { ok: false, error: 'invalid' };
  const hash = await codeHash(code);
  const now = nowUtcIso();
  const invite = await c.env.DB.prepare(
    `SELECT id, permissions_json, created_by_telegram_id FROM telegram_support_invites
      WHERE code_hash = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?`
  )
    .bind(hash, now)
    .first<{ id: string; permissions_json: string; created_by_telegram_id: string }>()
    .catch(() => null);
  if (!invite) {
    await writeAuditLog(c, {
      actorRole: 'system',
      action: 'TELEGRAM_SUPPORT_INVITE_FAILED',
      targetType: 'telegram_support_invites',
      metadata: { telegramUserId },
    });
    return { ok: false, error: 'invalid' };
  }
  // Atomic claim: only one redeemer can win, even concurrently.
  const claim = await c.env.DB.prepare(
    `UPDATE telegram_support_invites SET used_at = ?, used_by_telegram_id = ?
      WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?`
  )
    .bind(now, telegramUserId, invite.id, now)
    .run();
  if (claim.meta.changes !== 1) return { ok: false, error: 'invalid' };
  const permissions = parsePermissions(invite.permissions_json);
  await c.env.DB.prepare(
    `INSERT INTO telegram_support_admins
       (telegram_user_id, permissions_json, invited_by_telegram_id, is_active, created_at)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(telegram_user_id) DO UPDATE SET
       permissions_json = excluded.permissions_json,
       invited_by_telegram_id = excluded.invited_by_telegram_id,
       is_active = 1, revoked_at = NULL`
  )
    .bind(telegramUserId, JSON.stringify(permissions), invite.created_by_telegram_id, now)
    .run();
  await writeAuditLog(c, {
    actorRole: 'system',
    action: 'TELEGRAM_SUPPORT_ADMIN_ADDED',
    targetType: 'telegram_support_admins',
    targetId: telegramUserId,
    metadata: { permissions, invitedBy: invite.created_by_telegram_id },
  });
  await reportToOwner(
    c,
    telegramUserId,
    `مدیر جدید ربات اضافه شد. دسترسی‌ها: ${permissions.join('، ')}`
  );
  return { ok: true, permissions };
}

export async function listSupportAdmins(c: AppContext) {
  const rows = await c.env.DB.prepare(
    `SELECT telegram_user_id, permissions_json, is_active, created_at, last_action_at
       FROM telegram_support_admins ORDER BY created_at DESC LIMIT 50`
  ).all<{
    telegram_user_id: string; permissions_json: string; is_active: number;
    created_at: string; last_action_at: string | null;
  }>();
  return rows.results;
}

export async function revokeSupportAdmin(
  c: AppContext,
  ownerId: string,
  targetTelegramId: string
): Promise<boolean> {
  const upd = await c.env.DB.prepare(
    `UPDATE telegram_support_admins SET is_active = 0, revoked_at = ?
      WHERE telegram_user_id = ? AND is_active = 1`
  )
    .bind(nowUtcIso(), targetTelegramId)
    .run();
  if (upd.meta.changes === 1) {
    await writeAuditLog(c, {
      actorRole: 'system',
      action: 'TELEGRAM_SUPPORT_ADMIN_REVOKED',
      targetType: 'telegram_support_admins',
      targetId: targetTelegramId,
      metadata: { ownerTelegramId: ownerId },
    });
    await sendTelegramMessage(
      c.env,
      targetTelegramId,
      'دسترسی پشتیبانی شما در ربات توسط مالک لغو شد.'
    ).catch(() => undefined);
    return true;
  }
  return false;
}

/** Instant Telegram report to the owner about a support admin. */
export async function reportToOwner(
  c: AppContext,
  actorTelegramId: string,
  message: string
): Promise<void> {
  const owner = await ownerTelegramId(c);
  if (!owner || owner === actorTelegramId) return;
  await sendTelegramMessage(
    c.env,
    owner,
    `گزارش پشتیبان ربات\nشناسه: ${actorTelegramId}\n${message}`
  ).catch(() => undefined);
}

/**
 * Audit every support-admin action and report sensitive or failed ones
 * to the owner immediately. Owner actions are audited by callers.
 */
export async function auditSupportAction(
  c: AppContext,
  actorTelegramId: string,
  action: string,
  detail: string,
  opts: { sensitive?: boolean; failed?: boolean } = {}
): Promise<void> {
  if (await isBotOwner(c, actorTelegramId)) {
    await writeAuditLog(c, {
      actorRole: 'owner',
      action: `TELEGRAM_OWNER_${action}`,
      targetType: 'telegram_users',
      targetId: actorTelegramId,
      metadata: { detail, sensitive: Boolean(opts.sensitive), failed: Boolean(opts.failed) },
    });
    return;
  }
  await c.env.DB.prepare(
    `UPDATE telegram_support_admins SET last_action_at = ? WHERE telegram_user_id = ?`
  )
    .bind(nowUtcIso(), actorTelegramId)
    .run()
    .catch(() => undefined);
  await writeAuditLog(c, {
    actorRole: 'system',
    action: `TELEGRAM_SUPPORT_${action}`,
    targetType: 'telegram_support_admins',
    targetId: actorTelegramId,
    metadata: { detail, sensitive: Boolean(opts.sensitive), failed: Boolean(opts.failed) },
  });
  if (opts.sensitive || opts.failed) {
    await reportToOwner(c, actorTelegramId, `${opts.failed ? '️ اقدام ناموفق' : 'اقدام حساس'}: ${detail}`);
  }
}
