import type { AppContext } from '../../types';
import { isBotOwner, listSupportAdmins, supportPermissions } from './support';

const PUBLIC_COMMANDS = [
  { command: 'start', description: 'شروع و منوی اصلی فروشگاه' },
  { command: 'app', description: 'باز کردن مینی‌اپ فروشگاه و رزرو' },
  { command: 'products', description: 'مشاهده محصولات و قیمت‌ها' },
  { command: 'categories', description: 'مرور دسته‌بندی‌های فروشگاه' },
  { command: 'search', description: 'جستجوی محصول یا برند' },
  { command: 'cart', description: 'سبد خرید و ادامه پرداخت' },
  { command: 'favorites', description: 'علاقه‌مندی‌های من' },
  { command: 'orders', description: 'سفارش‌های من و پیگیری' },
  { command: 'appointments', description: 'نوبت‌های من در سایت' },
  { command: 'notifications', description: 'اعلان‌های حساب من' },
  { command: 'link', description: 'اتصال حساب سایت به تلگرام' },
  { command: 'track', description: 'پیگیری سفارش با کد سفارش' },
  { command: 'name', description: 'تغییر نام نمایشی در ربات' },
  { command: 'support', description: 'ارسال پیام به پشتیبانی' },
  { command: 'menu', description: 'نمایش منوی اصلی' },
  { command: 'help', description: 'راهنمای استفاده از ربات' },
  { command: 'cancel', description: 'لغو عملیات جاری' },
];
const SUPPORT_COMMANDS = [
  ...PUBLIC_COMMANDS,
  { command: 'admin', description: 'ابزارهای پشتیبانی ربات' },
];
const OWNER_COMMANDS = [
  ...SUPPORT_COMMANDS,
  { command: 'stats', description: 'آمار و خلاصه فروشگاه' },
  { command: 'broadcast', description: 'ارسال پیام همگانی' },
  { command: 'support_code', description: 'ساخت کد دعوت پشتیبان' },
  { command: 'support_list', description: 'فهرست پشتیبان‌های ربات' },
  { command: 'support_revoke', description: 'لغو دسترسی پشتیبان' },
];

async function telegramCall(c: AppContext, method: string, payload: Record<string, unknown>) {
  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Refresh the Telegram command menu (the / list under the chat box).
 * Public commands for everyone; owner/support commands only in their
 * own chats via chat scope, so customers never see admin commands.
 */
export async function syncBotCommands(c: AppContext, telegramUserId?: string): Promise<boolean> {
  let ok = await telegramCall(c, 'setMyCommands', { commands: PUBLIC_COMMANDS });
  // Open button beside the chat box: the store mini app inside Telegram.
  // Typing / still shows the full command list above.
  const origin = (c.env.APP_ORIGIN || 'https://arayeshgahyar.ir').replace(/\/$/, '');
  await telegramCall(c, 'setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Open',
      web_app: { url: `${origin}/miniapp` },
    },
  });
  if (telegramUserId) {
    if (await isBotOwner(c, telegramUserId)) {
      ok = (await telegramCall(c, 'setMyCommands', {
        commands: OWNER_COMMANDS,
        scope: { type: 'chat', chat_id: Number(telegramUserId) },
      })) && ok;
      // Refresh support scopes too, so newly added helpers see /admin.
      const admins = await listSupportAdmins(c).catch(() => []);
      for (const a of admins.filter((x) => x.is_active === 1)) {
        await telegramCall(c, 'setMyCommands', {
          commands: SUPPORT_COMMANDS,
          scope: { type: 'chat', chat_id: Number(a.telegram_user_id) },
        });
      }
    } else if ((await supportPermissions(c, telegramUserId)).length) {
      await telegramCall(c, 'setMyCommands', {
        commands: SUPPORT_COMMANDS,
        scope: { type: 'chat', chat_id: Number(telegramUserId) },
      });
    }
  }
  return ok;
}
