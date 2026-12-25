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
  { command: 'book', description: 'رزرو نوبت در مینی‌اپ' },
  { command: 'appointments', description: 'پیگیری نوبت‌های من' },
  { command: 'message', description: 'پیام هماهنگی به آرایشگر نوبت' },
  { command: 'notifications', description: 'اعلان‌های حساب من' },
  { command: 'link', description: 'اتصال حساب سایت به تلگرام' },
  { command: 'track', description: 'پیگیری سفارش با کد سفارش' },
  { command: 'name', description: 'تغییر نام نمایشی در ربات' },
  { command: 'support', description: 'ارسال پیام به پشتیبانی' },
  { command: 'menu', description: 'نمایش منوی اصلی' },
  { command: 'help', description: 'راهنمای استفاده از ربات' },
  { command: 'checkout', description: 'ادامه پرداخت سبد خرید' },
  { command: 'discount', description: 'اعمال کد تخفیف روی سبد' },
  { command: 'profile', description: 'حساب من و وضعیت اتصال' },
  { command: 'address', description: 'نشانی‌های تحویل من' },
  { command: 'channel', description: 'کانال رسمی آرایشگاه‌یار' },
  { command: 'website', description: 'وب‌سایت آرایشگاه‌یار' },
  { command: 'unlink', description: 'قطع اتصال حساب سایت از تلگرام' },
  { command: 'forget', description: 'حذف شماره، سبد و اتصال من از ربات' },
  { command: 'stop', description: 'توقف پیام‌های همگانی' },
  { command: 'subscribe', description: 'دریافت پیام‌های همگانی' },
  { command: 'cancel', description: 'لغو عملیات جاری بدون ثبت چیزی' },
];
const SUPPORT_COMMANDS = [
  ...PUBLIC_COMMANDS,
  { command: 'admin', description: 'ابزارهای محدود پشتیبانی ربات' },
];
const OWNER_COMMANDS = [
  ...PUBLIC_COMMANDS,
  { command: 'owner', description: 'پنل مالک ربات' },
  { command: 'admin', description: 'پنل مالک ربات' },
  { command: 'stats', description: 'آمار و گزارش مالک' },
  { command: 'broadcast', description: 'نوشتن و ارسال پیام همگانی به کاربران' },
  { command: 'support_code', description: 'ساخت کد دعوت پشتیبان' },
  { command: 'support_list', description: 'فهرست پشتیبان‌های ربات' },
  { command: 'support_revoke', description: 'لغو فوری دسترسی پشتیبان ربات' },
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
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return res.ok && data.ok === true;
  } catch {
    return false;
  }
}

async function telegramResult(c: AppContext, method: string, payload: Record<string, unknown>) {
  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: Record<string, unknown> };
    return data.ok ? data.result ?? null : null;
  } catch {
    return null;
  }
}

/**
 * Refresh the Telegram command menu (the / list under the chat box).
 * Public commands for everyone; owner/support commands only in their
 * own chats via chat scope, so customers never see admin commands.
 */
export async function syncBotCommands(c: AppContext, telegramUserId?: string): Promise<boolean> {
  let ok = await telegramCall(c, 'setMyCommands', { commands: PUBLIC_COMMANDS });
  // Compact Open button beside the chat box, exactly like BotFather:
  // short title, mini app inside Telegram. Set globally AND for this
  // chat (a stale per-chat button would otherwise win), then read it
  // back from Telegram to confirm it really applied. Typing / still
  // shows the full command list.
  const origin = (c.env.APP_ORIGIN || 'https://arayeshgahyar.ir').replace(/\/$/, '');
  const menuButton = {
    type: 'web_app',
    text: 'Open',
    web_app: { url: `${origin}/miniapp` },
  };
  ok = (await telegramCall(c, 'setChatMenuButton', { menu_button: menuButton })) && ok;
  if (telegramUserId) {
    const chatId = Number(telegramUserId);
    ok = (await telegramCall(c, 'setChatMenuButton', { chat_id: chatId, menu_button: menuButton })) && ok;
    const applied = await telegramResult(c, 'getChatMenuButton', { chat_id: chatId });
    ok = applied?.type === 'web_app' && applied?.text === 'Open' && ok;
  }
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
    } else {
      // Remove any stale owner/support command list from this chat.
      await telegramCall(c, 'setMyCommands', {
        commands: PUBLIC_COMMANDS,
        scope: { type: 'chat', chat_id: Number(telegramUserId) },
      });
    }
  }
  return ok;
}
