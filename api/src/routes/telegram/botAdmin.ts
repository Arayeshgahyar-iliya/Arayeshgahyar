import { nowUtcIso } from '../../db/client';
import {
  reviewPaymentReceipt,
  sendTelegramFile,
  claimDigitalDelivery,
  revertDigitalDelivery,
} from '../../payments';
import { checkRateLimit, writeAuditLog } from '../../security';
import { sendTelegramMessage } from '../../payments';
import type { AppContext } from '../../types';
import { reply, errorReply, cachedCardSettings } from './shared';

/** The single bot owner (registered numeric id), never a manager/support. */
export async function isBotAdmin(c: AppContext, telegramUserId: string): Promise<boolean> {
  const card = await cachedCardSettings(c.env.DB, c.env);
  return Boolean(card.telegramAdminChatId) && card.telegramAdminChatId === telegramUserId;
}
export const isBotOwnerAccount = isBotAdmin;

/**
 * Admin receipt review from inside Telegram (legacy parity). The site
 * panel does the same thing; both paths are conditional on the receipt
 * still being pending, so double review is impossible.
 */
export async function reviewReceipt(
  c: AppContext,
  receiptId: string,
  approve: boolean,
  adminTelegramId: string
): Promise<string> {
  const receipt = await c.env.DB.prepare(
    `SELECT r.id, r.order_group_id, r.telegram_user_id, r.status,
            (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code
       FROM payment_receipts r
       JOIN order_groups g ON g.id = r.order_group_id
      WHERE r.id = ?`
  )
    .bind(receiptId)
    .first<{
      id: string; order_group_id: string; telegram_user_id: string;
      status: string; order_code: string;
    }>();
  if (!receipt) return 'پرداخت تأیید نشد؛ رسید یافت نشد.';
  if (receipt.status !== 'pending') return 'بررسی تازه‌ای انجام نشد؛ این رسید قبلاً بررسی شده است.';

  // Same guarded path as the site panel: payable check, conditional
  // transition, audit fields. Reviewer site-user id when linked.
  const adminLink = await c.env.DB.prepare(
    `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = ?`
  )
    .bind(adminTelegramId)
    .first<{ linked_user_id: string | null }>()
    .catch(() => null);
  const result = await reviewPaymentReceipt(
    c.env.DB,
    receiptId,
    adminLink?.linked_user_id ?? null,
    approve ? 'approved' : 'rejected',
    'بررسی از داخل ربات تلگرام',
    c.env.SESSION_PEPPER
  );
  if (!result.ok) {
    return result.error === 'order_not_payable'
      ? 'پرداخت تأیید نشد؛ این سفارش لغو یا منقضی شده است. اگر واریز واقعی انجام شده، مبلغ باید به مشتری برگردانده شود.'
      : 'بررسی تازه‌ای انجام نشد؛ این رسید قبلاً بررسی شده است.';
  }
  await writeAuditLog(c, {
    actorUserId: adminLink?.linked_user_id ?? null,
    actorRole: 'system',
    action: approve ? 'PAYMENT_RECEIPT_APPROVED' : 'PAYMENT_RECEIPT_REJECTED',
    targetType: 'payment_receipts',
    targetId: receiptId,
    metadata: { orderCode: receipt.order_code, via: 'telegram', adminTelegramId },
  });

  if (approve) {
    // Digital delivery: send every digital item, mark only those delivered.
    const digitals = await c.env.DB.prepare(
      `SELECT o.id AS order_id, p.digital_file_id, p.digital_file_type, p.name
         FROM store_orders o JOIN products p ON p.id = o.product_id
        WHERE o.order_group_id = ? AND p.delivery_type = 'digital'
          AND p.digital_file_id IS NOT NULL AND o.deleted_at IS NULL
          AND o.status != 'canceled'`
    )
      .bind(receipt.order_group_id)
      .all<{ order_id: string; digital_file_id: string; digital_file_type: string | null; name: string }>();
    let deliveredAny = false;
    for (const digital of digitals.results) {
      if (!(await claimDigitalDelivery(c.env.DB, digital.order_id))) continue;
      const delivered = await sendTelegramFile(
        c.env,
        receipt.telegram_user_id,
        digital.digital_file_id,
        digital.digital_file_type,
        `پرداخت سفارش ${receipt.order_code} تأیید شد. فایل «${digital.name}» تقدیم شما:`
      );
      if (delivered) deliveredAny = true;
      else await revertDigitalDelivery(c.env.DB, digital.order_id);
    }
    if (!deliveredAny) {
      await sendTelegramMessage(
        c.env,
        receipt.telegram_user_id,
        `پرداخت سفارش ${receipt.order_code} تأیید شد و سفارش در حال آماده‌سازی است.`
      );
    }
    return `پرداخت سفارش ${receipt.order_code} تأیید شد و سفارش در مسیر آماده‌سازی قرار گرفت.`;
  }
  await sendTelegramMessage(
    c.env,
    receipt.telegram_user_id,
    `⛔ رسید سفارش ${receipt.order_code} رد شد و پرداخت تأیید نشد. رسید صحیح واریز را دوباره بفرستید یا با پشتیبانی در تماس باشید.`
  );
  return `رسید سفارش ${receipt.order_code} رد شد و مشتری از رد آن باخبر شد.`;
}

export const REQUIRED_CHANNEL = '@arayeshgahyar';
export const REQUIRED_CHANNEL_URL = 'https://t.me/arayeshgahyar';

export type ChannelMembership =
  | { state: 'member' }
  | { state: 'not_member' }
  | { state: 'unavailable'; reason: string };

/**
 * Real membership check against Telegram. A button press is never proof:
 * every explicit "عضو شدم" check calls getChatMember again. Access errors
 * fail closed instead of silently admitting everyone.
 */
export async function checkChannelMembership(
  c: AppContext,
  telegramUserId: string,
  forceFresh = false
): Promise<ChannelMembership> {
  if (await isBotAdmin(c, telegramUserId)) return { state: 'member' };
  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    // No token means this is not the live bot process (tests/dev); the
    // deployed bot always has its token in Worker secrets.
    return c.env.ENVIRONMENT === 'production'
      ? { state: 'unavailable', reason: 'bot_token_missing' }
      : { state: 'member' };
  }
  if (!forceFresh) {
    const cached = await c.env.DB.prepare(
      `SELECT channel_joined, channel_checked_at FROM telegram_users WHERE telegram_user_id = ?`
    ).bind(telegramUserId)
      .first<{ channel_joined: number | null; channel_checked_at: string | null }>()
      .catch(() => null);
    const age = cached?.channel_checked_at
      ? Date.now() - new Date(cached.channel_checked_at).getTime() : Infinity;
    // Short positive cache only; leaving the channel closes access quickly.
    if (cached?.channel_joined === 1 && age >= 0 && age < 60_000) return { state: 'member' };
  }
  let result: ChannelMembership;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(REQUIRED_CHANNEL)}&user_id=${encodeURIComponent(telegramUserId)}`
    );
    const data = (await res.json()) as {
      ok?: boolean; description?: string;
      result?: { status?: string; is_member?: boolean };
    };
    if (!data.ok) {
      result = { state: 'unavailable', reason: String(data.description ?? 'telegram_error').slice(0, 160) };
    } else {
      const status = data.result?.status;
      const joined = Boolean(status && (['creator', 'administrator', 'member'].includes(status) ||
        (status === 'restricted' && data.result?.is_member === true)));
      result = joined ? { state: 'member' } : { state: 'not_member' };
    }
  } catch {
    result = { state: 'unavailable', reason: 'telegram_network_error' };
  }
  if (result.state !== 'unavailable') {
    await c.env.DB.prepare(
      `UPDATE telegram_users SET channel_joined = ?, channel_checked_at = ? WHERE telegram_user_id = ?`
    ).bind(result.state === 'member' ? 1 : 0, nowUtcIso(), telegramUserId).run().catch(() => undefined);
  } else {
    await c.env.DB.prepare(
      `UPDATE telegram_users SET channel_joined = 0, channel_checked_at = ? WHERE telegram_user_id = ?`
    ).bind(nowUtcIso(), telegramUserId).run().catch(() => undefined);
    // Tell the owner once an hour; do not spam them for every blocked user.
    if (await checkRateLimit(c, 'telegram_channel_access_alert', 'owner', 1, 3600)) {
      const card = await cachedCardSettings(c.env.DB, c.env);
      if (card.telegramAdminChatId) {
        await sendTelegramMessage(c.env, card.telegramAdminChatId,
          '⚠️ ربات نمی‌تواند عضویت کانال @arayeshgahyar را بررسی کند و برای امنیت، ورود کاربران موقتاً بسته است.\n' +
          'راه حل: در تلگرام کانال را باز کنید ← مدیران ← افزودن مدیر ← ربات فروشگاه را مدیر کنید و اجازه مشاهده اعضا را بدهید؛ سپس خودتان /start بزنید.').catch(() => false);
      }
      await writeAuditLog(c, { actorRole: 'system', action: 'TELEGRAM_CHANNEL_CHECK_UNAVAILABLE',
        targetType: 'telegram_channel', targetId: REQUIRED_CHANNEL, metadata: { reason: result.reason } }).catch(() => undefined);
    }
  }
  return result;
}

/**
 * Mandatory channel gate for bot use. Returns a fresh reply when blocked,
 * null when the real Telegram membership check passes. Owner bypasses.
 */
export async function channelGate(
  c: AppContext,
  chatId: string,
  telegramUserId: string,
  explicitCheck = false
): Promise<Response | null> {
  if (explicitCheck &&
      !(await checkRateLimit(c, 'telegram_channel_check', telegramUserId, 5, 60))) {
    return errorReply(c, chatId,
      'عضویت شما هنوز بررسی نشد؛ بررسی چند بار انجام شده است. یک دقیقه صبر کنید، عضویت واقعی در کانال را کامل کنید و دوباره «عضو شدم، بررسی کن» را بزنید.',
      { inline_keyboard: [
        [{ text: '📣 عضویت در کانال رسمی', style: 'primary', url: REQUIRED_CHANNEL_URL }],
        [{ text: '✅ عضو شدم، بررسی کن', style: 'success', callback_data: 'channel_check' }],
      ] });
  }
  const membership = await checkChannelMembership(c, telegramUserId, explicitCheck);
  if (membership.state === 'member') return null;
  const text = membership.state === 'unavailable'
    ? 'ورود به ربات انجام نشد؛ بررسی عضویت کانال موقتاً ممکن نیست و برای امنیت ورود بسته است. کمی بعد دوباره «عضو شدم، بررسی کن» را بزنید؛ مالک از این مشکل باخبر شد.'
    : 'ورود به ربات انجام نشد؛ ابتدا در کانال رسمی آرایشگاه‌یار عضو شوید، بعد «عضو شدم، بررسی کن» را بزنید. عضویت واقعاً از تلگرام بررسی می‌شود و فقط زدن دکمه کافی نیست.';
  return errorReply(c, chatId, text, {
    inline_keyboard: [
      [{ text: '📣 عضویت در کانال رسمی', style: 'primary', url: REQUIRED_CHANNEL_URL }],
      [{ text: '✅ عضو شدم، بررسی کن', style: 'success', callback_data: 'channel_check' }],
    ],
  });
}

/** Distinct owner panel: full bot control, visible to the owner only. */
export async function ownerPanelText(c: AppContext): Promise<string> {
  const [users, products, pendingReceipts, openTickets, paid, support, card] = await Promise.all([
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM telegram_users`).first<{ n: number }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE is_active = 1 AND deleted_at IS NULL`).first<{ n: number }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM payment_receipts WHERE status = 'pending'`).first<{ n: number }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open'`).first<{ n: number }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS total FROM order_groups WHERE payment_status = 'paid'`).first<{ n: number; total: number }>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM telegram_support_admins WHERE is_active = 1`).first<{ n: number }>().catch(() => ({ n: 0 })),
    cachedCardSettings(c.env.DB, c.env),
  ]);
  const fa = (n: number) => n.toLocaleString('fa-IR');
  return [
    '👑 پنل مالک ربات',
    'شما مالک ربات هستید، نه مدیر؛ این بخش فقط برای شما نمایش داده می‌شود.',
    '',
    `👥 کاربران ربات: ${fa(users?.n ?? 0)}`,
    `🛍️ محصولات فعال: ${fa(products?.n ?? 0)}`,
    `🧾 رسیدهای در انتظار بررسی: ${fa(pendingReceipts?.n ?? 0)}`,
    `💬 تیکت‌های باز: ${fa(openTickets?.n ?? 0)}`,
    `📦 سفارش‌های پرداخت‌شده: ${fa(paid?.n ?? 0)} — مجموع ${fa(paid?.total ?? 0)} تومان`,
    `🛡️ پشتیبان‌های فعال: ${fa(support?.n ?? 0)}`,
    `💳 پرداخت کارت‌به‌کارت: ${card.enabled && card.cardNumber ? `فعال، کارت پایان ${card.cardNumber.slice(-4)}${card.cardHolderName ? ` به نام ${card.cardHolderName}` : ''}` : 'غیرفعال یا ناقص؛ در پنل مالک سایت تکمیل کنید'}`,
    '',
    'ابزارهای مالک: آمار، سفارش و رسید، تیکت، پیام همگانی، ساخت و لغو پشتیبان و تنظیمات کارت در پنل مالک سایت.',
  ].join('\n');
}

export function ownerPanelMarkup() {
  return {
    inline_keyboard: [
      [{ text: '📊 خلاصه امروز', style: 'primary' as const, callback_data: 'adm_daily' },
       { text: '🚚 سفارش‌های در انتظار ارسال', style: 'primary' as const, callback_data: 'adm_orders' }],
      [{ text: '🧾 صف رسیدهای کارت‌به‌کارت', style: 'primary' as const, callback_data: 'adm_receipts' },
       { text: '💬 تیکت‌های باز', style: 'primary' as const, callback_data: 'adm_tickets' }],
      [{ text: '📣 پیام همگانی', style: 'primary' as const, callback_data: 'owner_broadcast' }],
      [{ text: '🛡️ مدیریت پشتیبان‌ها', style: 'primary' as const, callback_data: 'owner_support' },
       { text: '💳 تنظیمات کارت و پرداخت', style: 'primary' as const, callback_data: 'owner_card' }],
      [{ text: '🏠 خانه', style: 'danger' as const, callback_data: 'menu' }],
    ],
  };
}
