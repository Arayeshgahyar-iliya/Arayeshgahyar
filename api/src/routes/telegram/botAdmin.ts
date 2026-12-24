import { nowUtcIso } from '../../db/client';
import {
  reviewPaymentReceipt,
  sendTelegramFile,
  sendTelegramMessage,
} from '../../payments';
import { writeAuditLog } from '../../security';
import type { AppContext } from '../../types';
import { reply, cachedCardSettings } from './shared';

/** The single bot owner (registered numeric id), never a manager/support. */
export async function isBotAdmin(c: AppContext, telegramUserId: string): Promise<boolean> {
  const card = await cachedCardSettings(c.env.DB);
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
  if (!receipt) return 'رسید یافت نشد.';
  if (receipt.status !== 'pending') return 'این رسید قبلاً بررسی شده است.';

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
    'بررسی از داخل ربات تلگرام'
  );
  if (!result.ok) {
    return result.error === 'order_not_payable'
      ? 'این سفارش لغو یا منقضی شده است و رسید آن قابل تأیید نیست؛ در صورت واریز واقعی، مبلغ باید به مشتری برگردانده شود.'
      : 'این رسید قبلاً بررسی شده است.';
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
      const delivered = await sendTelegramFile(
        c.env,
        receipt.telegram_user_id,
        digital.digital_file_id,
        digital.digital_file_type,
        `پرداخت سفارش ${receipt.order_code} تأیید شد. فایل «${digital.name}» تقدیم شما:`
      );
      if (delivered) {
        deliveredAny = true;
        await c.env.DB.prepare(
          `UPDATE store_orders SET status = 'delivered', updated_at = ? WHERE id = ?`
        )
          .bind(nowUtcIso(), digital.order_id)
          .run();
      }
    }
    if (!deliveredAny) {
      await sendTelegramMessage(
        c.env,
        receipt.telegram_user_id,
        `پرداخت سفارش ${receipt.order_code} تأیید شد و سفارش در حال آماده‌سازی است.`
      );
    }
    return `پرداخت سفارش ${receipt.order_code} تأیید شد. ✅`;
  }
  await sendTelegramMessage(
    c.env,
    receipt.telegram_user_id,
    `رسید سفارش ${receipt.order_code} تأیید نشد. لطفاً رسید صحیح واریز را دوباره ارسال کنید یا با پشتیبانی در تماس باشید.`
  );
  return `رسید سفارش ${receipt.order_code} رد شد.`;
}

/**
 * Optional channel-join gate (legacy parity, default off in settings).
 * Needs the bot token for getChatMember; result cached 30 minutes.
 * Returns a reply response when blocked, null when allowed.
 */
export async function channelGate(
  c: AppContext,
  chatId: string,
  telegramUserId: string
): Promise<Response | null> {
  const settings = await c.env.DB.prepare(
    `SELECT telegram_require_channel_join, telegram_join_channel
       FROM site_settings WHERE id = 'default'`
  ).first<{ telegram_require_channel_join: number; telegram_join_channel: string }>()
    .catch(() => null);
  if (!settings || settings.telegram_require_channel_join !== 1) return null;
  if (await isBotAdmin(c, telegramUserId)) return null;
  const rawChannel = settings.telegram_join_channel || '@arayeshgahyar';
  // Settings content must never turn the bot into a phishing-link sender.
  const channel = /^@[A-Za-z0-9_]{5,64}$/.test(rawChannel) ? rawChannel : '@arayeshgahyar';
  const joinUrl = `https://t.me/${channel.replace(/^@/, '')}`;

  const cached = await c.env.DB.prepare(
    `SELECT channel_joined, channel_checked_at FROM telegram_users WHERE telegram_user_id = ?`
  )
    .bind(telegramUserId)
    .first<{ channel_joined: number | null; channel_checked_at: string | null }>()
    .catch(() => null);
  const fresh =
    cached?.channel_checked_at &&
    Date.now() - new Date(cached.channel_checked_at).getTime() < 30 * 60_000;
  if (fresh && cached?.channel_joined === 1) return null;

  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  let joined = false;
  if (token) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(channel)}&user_id=${encodeURIComponent(telegramUserId)}`
      );
      const data = (await res.json()) as {
        ok?: boolean;
        result?: { status?: string; is_member?: boolean };
      };
      const status = data.result?.status;
      joined = Boolean(
        data.ok &&
          status &&
          (['creator', 'administrator', 'member'].includes(status) ||
            (status === 'restricted' && data.result?.is_member === true))
      );
    } catch {
      joined = false;
    }
  }
  await c.env.DB.prepare(
    `UPDATE telegram_users SET channel_joined = ?, channel_checked_at = ?
      WHERE telegram_user_id = ?`
  )
    .bind(joined ? 1 : 0, nowUtcIso(), telegramUserId)
    .run()
    .catch(() => undefined);
  if (joined) return null;
  return reply(
    c,
    chatId,
    `برای استفاده از فروشگاه، ابتدا در کانال رسمی آرایشگاه‌یار عضو شوید:\n${joinUrl}\n\nپس از عضویت، دکمه بررسی را بزنید.`,
    {
      inline_keyboard: [
        [{ text: 'عضویت در کانال', url: joinUrl }],
        [{ text: 'عضو شدم، بررسی کن', callback_data: 'menu' }],
      ],
    }
  );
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
    cachedCardSettings(c.env.DB),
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
      [{ text: '💬 تیکت‌های باز', style: 'primary' as const, callback_data: 'adm_tickets' },
       { text: '📣 پیام همگانی', style: 'primary' as const, callback_data: 'owner_broadcast' }],
      [{ text: '🛡️ مدیریت پشتیبان‌ها', style: 'primary' as const, callback_data: 'owner_support' },
       { text: '💳 تنظیمات کارت و پرداخت', style: 'primary' as const, callback_data: 'owner_card' }],
      [{ text: '🏠 خانه', style: 'danger' as const, callback_data: 'menu' }],
    ],
  };
}
