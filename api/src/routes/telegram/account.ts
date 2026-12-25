import { hashWithPepper } from '../../auth';
import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import { sendTelegramMessage } from '../../payments';
import { decryptPii } from '../../pii';
import {
  checkRateLimit,
  writeAuditLog,
} from '../../security';
import { claimBotOrdersAndSyncFavorites, finalizeTelegramLink } from '../../telegramLink';
import type { AppContext } from '../../types';
import { mainMenu, homeRow, reply, confirmationReply, errorReply, faNum, setState } from './shared';
import type { InlineButton } from './shared';

export async function linkedUserId(c: AppContext, telegramUserId: string): Promise<string | null> {
  const row = await c.env.DB.prepare(
    `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = ?`
  ).bind(telegramUserId).first<{ linked_user_id: string | null }>();
  return row?.linked_user_id ?? null;
}

export async function savedAddresses(c: AppContext, telegramUserId: string) {
  const userId = await linkedUserId(c, telegramUserId);
  if (!userId) return [];
  const rows = await c.env.DB.prepare(
    `SELECT id, title, recipient_name, phone, address, postal_code,
            recipient_name_enc, phone_enc, address_enc, postal_code_enc
       FROM user_addresses
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY is_default DESC, updated_at DESC LIMIT 5`
  ).bind(userId).all<{ id: string; title: string; recipient_name: string;
    phone: string; address: string; postal_code: string;
    recipient_name_enc: string | null; phone_enc: string | null;
    address_enc: string | null; postal_code_enc: string | null }>();
  return Promise.all(rows.results.map(async (r) => ({
    id: r.id, title: r.title,
    recipient_name: (await decryptPii(c.env, r.recipient_name_enc)) ?? r.recipient_name,
    phone: (await decryptPii(c.env, r.phone_enc)) ?? r.phone,
    address: (await decryptPii(c.env, r.address_enc)) ?? r.address,
    postal_code: (await decryptPii(c.env, r.postal_code_enc)) ?? r.postal_code,
  })));
}

const APPT_FA: Record<string, string> = {
  pending: 'در انتظار تأیید سالن', approved: 'تأییدشده', upcoming: 'پیش‌رو',
  completed: 'انجام‌شده', canceled: 'لغوشده', rejected: 'ردشده',
};

export function faDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(iso));
  } catch { return iso; }
}

export async function showAppointments(c: AppContext, chatId: string, telegramUserId: string, callbackQueryId?: string) {
  const userId = await linkedUserId(c, telegramUserId);
  if (!userId) {
    return reply(c, chatId,
      'برای دیدن نوبت‌ها، حساب تلگرام را به حساب سایت متصل کنید: در سایت از «حساب من ← رمز و امنیت» کد بگیرید.',
      { inline_keyboard: [[{ text: 'واردکردن کد اتصال', callback_data: 'link' }], homeRow] },
      callbackQueryId);
  }
  const rows = await c.env.DB.prepare(
    `SELECT a.id, a.booking_code, s.name AS salon_name, a.services_text, a.barber_name,
            a.start_at, a.price, a.status
       FROM appointments a JOIN salons s ON s.id = a.salon_id
      WHERE a.customer_user_id = ? AND a.deleted_at IS NULL
        AND a.status IN ('pending', 'approved', 'upcoming')
        AND a.start_at >= ?
      ORDER BY a.start_at ASC LIMIT 10`
  ).bind(userId, nowUtcIso()).all<{ id: string; booking_code: string; salon_name: string;
    services_text: string; barber_name: string; start_at: string; price: number; status: string }>();
  if (!rows.results.length) {
    return reply(c, chatId, 'نوبت آینده‌ای ندارید.', {
      inline_keyboard: [
        [{ text: '📅 رزرو نوبت', url: `${c.env.APP_ORIGIN.replace(/\/$/, '')}/booking` }],
        homeRow,
      ],
    }, callbackQueryId);
  }
  const buttons: InlineButton[][] = rows.results.flatMap((a) => [
    [
      { text: `💬 پیام به آرایشگر ${a.booking_code}`, callback_data: `apptmsg:${a.id}` },
      { text: 'درخواست جابه‌جایی نوبت', callback_data: `apptrq:${a.id}` },
    ],
    [{ text: `❌ لغو نوبت ${a.booking_code}`, callback_data: `apptcancel:${a.id}` }],
  ]);
  buttons.push(homeRow);
  const text = ['نوبت‌های آینده شما', '',
    ...rows.results.map((a) =>
      `• ${a.booking_code} — ${a.salon_name}\n  ${a.services_text} | آرایشگر: ${a.barber_name}\n  ${faDateTime(a.start_at)} | ${faNum(a.price)} تومان | ${APPT_FA[a.status] ?? a.status}`),
  ].join('\n\n');
  return reply(c, chatId, text, { inline_keyboard: buttons }, callbackQueryId);
}

export async function showNotifications(c: AppContext, chatId: string, telegramUserId: string, callbackQueryId?: string) {
  const userId = await linkedUserId(c, telegramUserId);
  const rows = await c.env.DB.prepare(
    `SELECT id, title, body, status, created_at FROM notifications
      WHERE telegram_user_id = ? OR (? IS NOT NULL AND user_id = ?)
      ORDER BY created_at DESC LIMIT 10`
  ).bind(telegramUserId, userId, userId)
    .all<{ id: string; title: string; body: string; status: string; created_at: string }>();
  if (!rows.results.length) {
    return reply(c, chatId, 'اعلانی ندارید.', { inline_keyboard: [homeRow] }, callbackQueryId);
  }
  await c.env.DB.prepare(
    `UPDATE notifications SET status = 'read', read_at = ?
      WHERE (telegram_user_id = ? OR (? IS NOT NULL AND user_id = ?))
        AND status IN ('queued', 'sent')`
  ).bind(nowUtcIso(), telegramUserId, userId, userId).run().catch(() => undefined);
  const text = ['آخرین اعلان‌ها', '',
    ...rows.results.map((n) => `• ${n.title ? `${n.title}\n  ` : ''}${n.body.slice(0, 300)}`),
  ].join('\n\n');
  return reply(c, chatId, text, { inline_keyboard: [homeRow] }, callbackQueryId);
}

/** Lazy appointment reminder (no cron): once per appointment, within 24h. */
export async function maybeSendAppointmentReminders(c: AppContext, telegramUserId: string) {
  const userId = await linkedUserId(c, telegramUserId);
  if (!userId) return;
  const soon = new Date(Date.now() + 24 * 3600_000).toISOString();
  const rows = await c.env.DB.prepare(
    `SELECT a.booking_code, s.name AS salon_name, a.start_at
       FROM appointments a JOIN salons s ON s.id = a.salon_id
      WHERE a.customer_user_id = ? AND a.deleted_at IS NULL
        AND a.status IN ('approved', 'upcoming')
        AND a.start_at >= ? AND a.start_at <= ?
        AND NOT EXISTS (SELECT 1 FROM notifications n
                         WHERE n.type = 'appointment_reminder'
                           AND n.telegram_user_id = ?
                           AND n.body LIKE '%' || a.booking_code || '%')
      ORDER BY a.start_at ASC LIMIT 3`
  ).bind(userId, nowUtcIso(), soon, telegramUserId)
    .all<{ booking_code: string; salon_name: string; start_at: string }>()
    .catch(() => ({ results: [] as Array<{ booking_code: string; salon_name: string; start_at: string }> }));
  for (const a of rows.results) {
    const body = `یادآوری نوبت ${a.booking_code} در ${a.salon_name} — ${faDateTime(a.start_at)}`;
    await c.env.DB.prepare(
      `INSERT INTO notifications (id, user_id, telegram_user_id, channel, type, title, body, status, sent_at)
       VALUES (?, ?, ?, 'telegram', 'appointment_reminder', 'یادآوری نوبت', ?, 'sent', ?)`
    ).bind(newUlid(), userId, telegramUserId, body, nowUtcIso()).run().catch(() => undefined);
    await sendTelegramMessage(c.env, telegramUserId, `⏰ ${body}`);
  }
}

export async function redeemLinkCode(
  c: AppContext, chatId: string, telegramUserId: string, rawCode: string
) {
  const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!(await checkRateLimit(c, 'telegram_link', telegramUserId, 5, 600))) {
    await setState(c, telegramUserId, {});
    return reply(c, chatId, 'اتصال حساب انجام نشد؛ تلاش‌های زیادی ثبت شده است. کمی بعد دوباره تلاش کنید.', mainMenu(c));
  }
  if (code.length !== 8) {
    return reply(c, chatId, 'کد اتصال باید ۸ نویسه باشد؛ دوباره بفرستید یا /cancel را بزنید.');
  }
  const codeHash = await hashWithPepper(`telegram-link:${code}`, c.env.SESSION_PEPPER);
  const row = await c.env.DB.prepare(
    `SELECT id, user_id, expires_at, used_at, attempts FROM telegram_link_codes
      WHERE code_hash = ?`
  ).bind(codeHash).first<{ id: string; user_id: string; expires_at: string;
    used_at: string | null; attempts: number }>();
  const invalid = !row || row.used_at || row.attempts >= 5 ||
    new Date(row.expires_at).getTime() < Date.now();
  if (invalid) {
    if (row && !row.used_at) {
      await c.env.DB.prepare(
        `UPDATE telegram_link_codes SET attempts = attempts + 1 WHERE id = ?`
      ).bind(row.id).run().catch(() => undefined);
    }
    return errorReply(c, chatId,
      'اتصال حساب انجام نشد؛ این کد نامعتبر یا منقضی شده است. در سایت کد تازه بگیرید و دوباره بفرستید.',
      mainMenu(c));
  }
  // Single-use claim first, then link; a race can only win once.
  const claim = await c.env.DB.prepare(
    `UPDATE telegram_link_codes SET used_at = ? WHERE id = ? AND used_at IS NULL`
  ).bind(nowUtcIso(), row.id).run();
  if (claim.meta.changes !== 1) {
    return errorReply(c, chatId, 'اتصال حساب انجام نشد؛ این کد قبلاً استفاده شده است. در سایت کد تازه بگیرید.', mainMenu(c));
  }
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE telegram_users SET linked_user_id = NULL, updated_at = ?
        WHERE linked_user_id = ? AND telegram_user_id != ?`
    ).bind(nowUtcIso(), row.user_id, telegramUserId),
    c.env.DB.prepare(
      `UPDATE telegram_users SET linked_user_id = ?, updated_at = ?
        WHERE telegram_user_id = ?`
    ).bind(row.user_id, nowUtcIso(), telegramUserId),
  ]);
  // Same post-link unification as every other link path: claim this
  // Telegram account's guest bot orders and union favorites.
  await claimBotOrdersAndSyncFavorites(c.env.DB, row.user_id, telegramUserId);
  await setState(c, telegramUserId, {});
  await writeAuditLog(c, {
    actorUserId: row.user_id, actorRole: 'customer',
    action: 'TELEGRAM_ACCOUNT_LINKED', targetType: 'users', targetId: row.user_id,
    metadata: { telegramUserId },
  });
  return confirmationReply(c, chatId,
    'حساب تلگرام شما به حساب سایت متصل شد؛ سفارش‌ها و نوبت‌ها از این پس در سایت و ربات یکسان دیده می‌شوند.',
    mainMenu(c));
}

interface LinkRequestRow {
  id: string;
  user_id: string;
  telegram_user_id: string | null;
  username: string | null;
  expires_at: string;
  used_at: string | null;
  attempts: number;
}

const LINK_WELCOME =
  'سلام! به ربات فروشگاه آرایشگاه‌یار خوش آمدید. 👋\nحساب تلگرام شما به حساب سایت متصل شد. سفارش‌ها و نوبت‌های شما از این پس در هر دو یکسان است.';

/** Claim a link request once and finalize; shared by confirm/deep-link. */
export async function claimLinkRequest(
  c: AppContext,
  row: LinkRequestRow,
  telegramUserId: string,
  username: string | null,
  via: string
): Promise<'linked' | 'conflict' | 'used'> {
  const claim = await c.env.DB.prepare(
    `UPDATE telegram_link_requests SET used_at = ? WHERE id = ? AND used_at IS NULL`
  ).bind(nowUtcIso(), row.id).run();
  if (claim.meta.changes !== 1) return 'used';
  const linked = await finalizeTelegramLink(c.env.DB, row.user_id, telegramUserId, username);
  if (!linked) return 'conflict';
  await writeAuditLog(c, {
    actorUserId: row.user_id, actorRole: 'customer',
    action: 'TELEGRAM_ACCOUNT_LINKED', targetType: 'users', targetId: row.user_id,
    metadata: { via },
  });
  return 'linked';
}

/**
 * Confirm/reject buttons on the welcome message the bot sent after the
 * user entered their numeric Telegram id on the website. Only the exact
 * Telegram account the request was addressed to can confirm it.
 */
export async function handleLinkRequestButton(
  c: AppContext, chatId: string, telegramUserId: string,
  requestId: string, approve: boolean, callbackId?: string
) {
  if (!(await checkRateLimit(c, 'telegram_link', telegramUserId, 5, 600))) {
    return reply(c, chatId, 'اتصال حساب انجام نشد؛ تلاش‌های زیادی ثبت شده است. کمی بعد دوباره تلاش کنید.',
      mainMenu(c), callbackId);
  }
  const row = await c.env.DB.prepare(
    `SELECT id, user_id, telegram_user_id, username, expires_at, used_at, attempts
       FROM telegram_link_requests WHERE id = ?`
  ).bind(requestId).first<LinkRequestRow>();
  const invalid = !row || row.used_at || row.attempts >= 5 ||
    row.telegram_user_id !== telegramUserId ||
    new Date(row.expires_at).getTime() < Date.now();
  if (invalid) {
    return reply(c, chatId,
      'این درخواست اتصال نامعتبر یا منقضی شده است؛ در سایت دوباره درخواست ثبت کنید.',
      mainMenu(c), callbackId);
  }
  if (!approve) {
    await c.env.DB.prepare(
      `UPDATE telegram_link_requests SET used_at = ? WHERE id = ? AND used_at IS NULL`
    ).bind(nowUtcIso(), row.id).run();
    await writeAuditLog(c, {
      actorUserId: row.user_id, actorRole: 'customer',
      action: 'TELEGRAM_LINK_REJECTED', targetType: 'users', targetId: row.user_id,
    });
    return confirmationReply(c, chatId,
      'درخواست اتصال حساب رد شد و هیچ اتصالی انجام نشد. اگر در سایت درخواست نداده بودید، جای نگرانی نیست.',
      mainMenu(c), callbackId);
  }
  const result = await claimLinkRequest(c, row, telegramUserId, null, 'bot_confirm_button');
  if (result === 'conflict') {
    return reply(c, chatId,
      'این حساب تلگرام به حساب سایت دیگری متصل است؛ اول از آن حساب قطع اتصال کنید.',
      mainMenu(c), callbackId);
  }
  if (result === 'used') {
    return reply(c, chatId, 'این درخواست قبلاً استفاده شده است.', mainMenu(c), callbackId);
  }
  return confirmationReply(c, chatId, LINK_WELCOME, mainMenu(c), callbackId);
}

/**
 * Deep-link start (/start link_CODE) issued by the website when the user
 * entered a @username or the bot could not message their numeric id.
 * Starting the bot through the one-time link proves ownership; when a
 * username was entered it must also match the starter's username, and a
 * numeric-id request can only be redeemed by that same id.
 */
export async function redeemLinkDeepLink(
  c: AppContext, chatId: string, telegramUserId: string,
  username: string | null, rawCode: string
) {
  if (!(await checkRateLimit(c, 'telegram_link', telegramUserId, 5, 600))) {
    return reply(c, chatId, 'اتصال حساب انجام نشد؛ تلاش‌های زیادی ثبت شده است. کمی بعد دوباره تلاش کنید.', mainMenu(c));
  }
  const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const codeHash = await hashWithPepper(`telegram-link-req:${code}`, c.env.SESSION_PEPPER);
  const row = code.length === 8
    ? await c.env.DB.prepare(
        `SELECT id, user_id, telegram_user_id, username, expires_at, used_at, attempts
           FROM telegram_link_requests WHERE code_hash = ?`
      ).bind(codeHash).first<LinkRequestRow>()
    : null;
  const identityMismatch = Boolean(row) && (
    (row!.telegram_user_id !== null && row!.telegram_user_id !== telegramUserId) ||
    (row!.username !== null && row!.username !== (username ?? '').toLowerCase())
  );
  const invalid = !row || row.used_at || row.attempts >= 5 || identityMismatch ||
    new Date(row.expires_at).getTime() < Date.now();
  if (invalid) {
    if (row && !row.used_at) {
      await c.env.DB.prepare(
        `UPDATE telegram_link_requests SET attempts = attempts + 1 WHERE id = ?`
      ).bind(row.id).run().catch(() => undefined);
    }
    return reply(c, chatId,
      identityMismatch
        ? 'این لینک اتصال برای حساب تلگرام دیگری صادر شده است؛ در سایت آی‌دی یا نام کاربری خودتان را وارد کنید.'
        : 'این لینک اتصال نامعتبر یا منقضی شده است؛ در سایت دوباره درخواست ثبت کنید.',
      mainMenu(c));
  }
  const result = await claimLinkRequest(c, row, telegramUserId, username, 'deep_link_start');
  if (result === 'conflict') {
    return reply(c, chatId,
      'این حساب تلگرام به حساب سایت دیگری متصل است؛ اول از آن حساب قطع اتصال کنید.',
      mainMenu(c));
  }
  if (result === 'used') {
    return reply(c, chatId, 'این لینک اتصال قبلاً استفاده شده است.', mainMenu(c));
  }
  return confirmationReply(c, chatId, LINK_WELCOME, mainMenu(c));
}
