import { Hono } from 'hono';
import { sha256Hex } from '../../auth';
import { nowUtcIso } from '../../db/client';
import {
  formatCardNumber,
  getCardPaymentSettings,
} from '../../payments';
import type {
  AppContext,
  AppVariables,
  Env,
} from '../../types';

/**
 * Telegram only accepts [A-Za-z0-9_-] in secret_token, but the owner may
 * have generated a secret with other characters. Derive the wire value
 * deterministically inside the Worker so any strong secret works and the
 * raw secret never leaves the Worker.
 */
export async function telegramWebhookSecretToken(env: Env): Promise<string> {
  const raw = env.TELEGRAM_WEBHOOK_SECRET ?? '';
  if (raw.length < 32) return env.ENVIRONMENT === 'production' ? '' : raw;
  return sha256Hex(new TextEncoder().encode(`arayeshgahyar-telegram-webhook:${raw}`));
}

export const PHONE_RE = /^09\d{9}$/;
export const SHIPPING_FEE_TOMAN = 150_000;
export const FREE_SHIPPING_FROM_TOMAN = 1_500_000;

/** All 31 Iranian provinces for the structured address flow. */
export const IRAN_PROVINCES = [
  'آذربایجان شرقی', 'آذربایجان غربی', 'اردبیل', 'اصفهان', 'البرز', 'ایلام',
  'بوشهر', 'تهران', 'چهارمحال و بختیاری', 'خراسان جنوبی', 'خراسان رضوی',
  'خراسان شمالی', 'خوزستان', 'زنجان', 'سمنان', 'سیستان و بلوچستان', 'فارس',
  'قزوین', 'قم', 'کردستان', 'کرمان', 'کرمانشاه', 'کهگیلویه و بویراحمد',
  'گلستان', 'گیلان', 'لرستان', 'مازندران', 'مرکزی', 'هرمزگان', 'همدان', 'یزد',
] as const;

// Short-TTL in-isolate caches (max 20s, per owner request for freshness).
// A periodic Worker restart is neither possible nor useful on Cloudflare:
// isolates are ephemeral and restarting would only add cold starts. Fresh
// data instead comes from these short TTLs plus immediate invalidation
// when the owner changes card settings or categories in the site panel.
// Products, prices and stock are never cached: every bot read hits D1.
let cardCache: { at: number; db: unknown; value: Awaited<ReturnType<typeof getCardPaymentSettings>> } | null = null;
let categoryCache: { at: number; db: unknown; value: Array<{ id: string; name: string }> } | null = null;

/** Per-request edit target: callback message to edit in place (speed + UX). */
export const editTargets = new WeakMap<object, { messageId: number; consumed: boolean }>();

export type InlineButton = {
  text: string;
  /** Official Telegram button background colour (Bot API style field). */
  style?: 'primary' | 'success' | 'danger';
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
  copy_text?: { text: string };
};
export type ReplyMarkup =
  | { inline_keyboard: InlineButton[][] }
  | {
      keyboard: Array<Array<{ text: string; request_contact?: boolean }>>;
      resize_keyboard?: boolean;
      one_time_keyboard?: boolean;
      is_persistent?: boolean;
      input_field_placeholder?: string;
    }
  | { remove_keyboard: true };

export interface BotState {
  step?:
    | 'awaiting_contact'
    | 'awaiting_address'
    | 'awaiting_details'
    | 'awaiting_receipt'
    | 'awaiting_support'
    | 'awaiting_track'
    | 'awaiting_broadcast'
    | 'awaiting_search'
    | 'awaiting_link'
    | 'awaiting_name'
    | 'awaiting_ticket_reply'
    | 'awaiting_discount'
    | 'awaiting_appt_message'
    | 'awaiting_province'
    | 'processing';
  productId?: string;
  quantity?: number;
  groupId?: string;
  /** 'cart' checks out telegram_cart_items; default is the single product. */
  mode?: 'cart' | 'single';
  province?: string;
  ticketId?: string;
  appointmentId?: string;
  broadcastText?: string;
  broadcastNonce?: string;
  checkoutNonce?: string;
  /** Signed entry source (site product/cart/account/channel/search/miniapp). */
  entrySource?: string;
  entryTarget?: string;
  /** Epoch ms when the state was set; stale states are discarded. */
  at?: number;
}

export interface ProductRow {
  id: string;
  name: string;
  category: string;
  price: number;
  discount_price: number | null;
  supply_type: 'warehouse' | 'partner';
  commission_rate: number;
  seller_salon_id: string | null;
  seller_name: string;
  description: string;
  stock_qty: number;
  delivery_type: 'physical' | 'digital' | 'service';
  brand: string;
  telegram_photo_file_id: string | null;
  digital_file_id: string | null;
  digital_file_type: string | null;
}

export function faNum(value: number): string {
  return Math.round(value).toLocaleString('fa-IR');
}

export function effectivePrice(p: { price: number; discount_price: number | null }): number {
  return p.discount_price && p.discount_price > 0 && p.discount_price < p.price
    ? p.discount_price
    : p.price;
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+98')) return `0${digits.slice(3)}`;
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  return digits;
}

export const STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
};
export const PAYMENT_FA: Record<string, string> = {
  unpaid: 'پرداخت‌نشده',
  pending: 'در انتظار پرداخت',
  paid: 'پرداخت‌شده',
  failed: 'پرداخت ناموفق',
  refunded: 'مستردشده',
};

/** Drop cached card/category data immediately after a panel change. */
export function invalidateBotCaches(): void {
  cardCache = null;
  categoryCache = null;
}

export async function cachedCardSettings(db: AppContext['env']['DB'], env?: AppContext['env']) {
  if (cardCache && cardCache.db === db && Date.now() - cardCache.at < 15_000) return cardCache.value;
  const value = await getCardPaymentSettings(db, env);
  cardCache = { at: Date.now(), db, value };
  return value;
}

export interface CartLine {
  product_id: string; name: string; category: string; price: number; discount_price: number | null;
  stock_qty: number; delivery_type: 'physical' | 'digital' | 'service';
  quantity: number; is_active: number; deleted_at: string | null;
}

const PRIMARY_CALLBACKS = new Set([
  'products', 'cats', 'search', 'cart', 'favorites', 'myorders',
  'appointments', 'profile', 'notifications', 'support', 'guide',
]);

/** Beautiful, meaningful emoji for plain menu labels (owner request). */
const BUTTON_EMOJI: Record<string, string> = {
  'ادامه خرید': '🛍️', 'ارسال به کاربران': '📣', 'ارسال شد': '🚚',
  'ارسال شماره تماس': '📱', 'افزودن به سبد': '🧺', 'انصراف از پرداخت': '↩️',
  'انصراف': '↩️', 'بازگشت': '↩️', 'باز کردن رزرو': '📅', 'باز کردن مینی‌اپ': '✨',
  'بازگشت به محصولات': '↩️', 'بستن تیکت': '✅', 'بله، لغو کن': '🗑️',
  'تأیید پرداخت': '✅', 'تحویل شد': '📦', 'تغییر کد تخفیف': '🎟️',
  'تیکت‌ها': '💬', 'تیکت‌های باز': '💬', 'ثبت سفارش و پرداخت': '💳',
  'جستجو': '🔍', 'جستجوی دیگر': '🔍', 'حذف کد تخفیف': '🗑️',
  'خالی‌کردن سبد': '🗑️', 'خالی‌کردن سبد خرید': '🗑️', 'خرید': '🛒', 'خلاصه امروز': '📊',
  'دسته‌بندی‌ها': '🗂️', 'راهنمای خرید': '📖', 'رد رسید': '⛔',
  'رزرو نوبت': '📅', 'سبد خرید': '🧺', 'سفارش‌های در انتظار ارسال': '🚚',
  'سفارش‌های در انتظار': '⏳', 'سفارش‌های من': '📦',
  'عضو شدم، بررسی کن': '✅', 'عضویت در کانال': '📣',
  'پرداخت را تأیید کن': '✅', 'رسید را رد کن': '⛔',
  'نوبت را لغو کن': '🗑️', 'نوبت را نگه دار': '🗓️',
  'پیام را برای کاربران ارسال کن': '📣', 'پیام را ارسال نکن': '↩️',
  'ثبت ارسال سفارش': '🚚', 'ثبت تحویل سفارش': '📦',
  'علاقه‌مندی‌ها': '❤️', 'علاقه‌مندی': '❤️', 'ویرایش نام': '✏️',
  'پاسخ به تیکت': '💬', 'قطع اتصال حساب سایت': '🔌',
  'انصراف از پشتیبانی': '↩️', 'انصراف از جستجو': '↩️',
  'انصراف از پیگیری سفارش': '↩️', 'انصراف از ثبت سفارش': '↩️',
  'خرید همین محصول': '🛒', 'درخواست جابه‌جایی نوبت': '🔁',
  'قطع اتصال سایت': '🔌', 'خانه': '🏠', 'لغو': '↩️', 'محصولات': '🛍️',
  'مشاهده تیکت‌ها': '💬', 'مشاهده در سایت': '🌐', 'مشاهده محصولات': '🛍️',
  'نشانی جدید': '📍', 'نه': '↩️', 'نوبت‌های من': '🗓️',
  'همه در سایت': '🌐', 'همه محصولات': '🛍️', 'واردکردن کد اتصال': '🔗',
  'پرداخت آنلاین': '💳', 'پشتیبانی': '💬', 'کد تخفیف': '🎟️',
  'کپی شماره کارت': '💳', 'کپی مبلغ (تومان)': '💰',
};

/**
 * Colour every inline button with Telegram's official background style:
 * menus blue (primary), back/cancel/delete/home red (danger),
 * confirm/pay/buy green (success), each with a meaningful emoji and
 * never a coloured-circle emoji. Dynamic labels (product/category
 * names) keep their own text and get the blue menu colour.
 */
export function styleButtons(markup?: ReplyMarkup): ReplyMarkup | undefined {
  if (!markup || !('inline_keyboard' in markup)) return markup;
  return {
    inline_keyboard: markup.inline_keyboard.map((row) =>
      row.map((button) => {
        const plain = button.text.replace(/(?:🔵|🔴|🟢)\s*/gu, '')
          .replace(/^[\uFE0F\s]+/u, '').trim();
        const emoji = BUTTON_EMOJI[plain];
        const text = emoji ? `${emoji} ${plain}` : plain;
        if (button.style) return { ...button, text };
        const cb = button.callback_data ?? '';
        let style: InlineButton['style'];
        if (/بازگشت|انصراف|لغو|حذف|رد رسید|رسید را رد کن|پیام را ارسال نکن|خانه|این من نیستم|قطع اتصال|خالی‌کردن/.test(plain) || /cancel|delete|reject|unlink|clear/.test(cb) || plain === '🗑') {
          style = 'danger';
        } else if (/تأیید|پرداخت|ثبت سفارش|ثبت ارسال|ثبت تحویل|ارسال شد|تحویل شد|نوبت را نگه دار|پیام را برای کاربران ارسال کن|^خرید|افزودن به سبد|عضو شدم/.test(plain) || cb === 'checkout') {
          style = 'success';
        } else if (PRIMARY_CALLBACKS.has(cb) || button.url || button.web_app || button.callback_data || button.copy_text) {
          style = 'primary';
        }
        return { ...button, text, ...(style ? { style } : {}) };
      })
    ),
  };
}

export async function reply(
  c: AppContext,
  chatId: string,
  text: string,
  replyMarkup?: ReplyMarkup,
  callbackQueryId?: string,
  options?: { fresh?: boolean }
) {
  replyMarkup = styleButtons(replyMarkup);
  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  if (token) {
    const api = `https://api.telegram.org/bot${token}`;
    const post = (method: string, payload: Record<string, unknown>) =>
      fetch(`${api}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => undefined);
    // Answer the tap immediately and in parallel with the content call:
    // the button spinner stops without waiting for the message round-trip.
    const jobs: Array<Promise<unknown>> = [];
    if (callbackQueryId) {
      jobs.push(post('answerCallbackQuery', { callback_query_id: callbackQueryId }));
    }
    const target = editTargets.get(c);
    const canEdit =
      !options?.fresh && callbackQueryId && target && !target.consumed &&
      !(replyMarkup && 'keyboard' in replyMarkup);
    if (canEdit) {
      target.consumed = true;
      jobs.push(
        post('editMessageText', {
          chat_id: chatId,
          message_id: target.messageId,
          text,
          reply_markup: replyMarkup,
        }).then(async (res) => {
          // Photo messages / unchanged text reject edits; fall back once.
          if (!res || !res.ok) {
            await post('sendMessage', { chat_id: chatId, text, reply_markup: replyMarkup });
          }
        })
      );
    } else {
      jobs.push(post('sendMessage', { chat_id: chatId, text, reply_markup: replyMarkup }));
    }
    await Promise.all(jobs);
    return c.json({ ok: true });
  }
  return c.json({
    method: 'sendMessage',
    chat_id: chatId,
    text,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

/**
 * Live feedback, always as a NEW message at the bottom of the chat so a
 * mobile user never scrolls up to find an edited old message. Success
 * and error carry the exact verb that happened (never a generic
 * "تأیید شد" / "خطا"), with official coloured buttons via styleButtons.
 */
export function confirmationReply(
  c: AppContext,
  chatId: string,
  text: string,
  replyMarkup?: ReplyMarkup,
  callbackQueryId?: string
) {
  const clean = text.replace(/^(?:✅|🧾|🚚|📦)\s*/u, '').trim();
  const body = /^\p{Extended_Pictographic}/u.test(clean) ? clean : `✅ ${clean}`;
  return reply(c, chatId, body, replyMarkup, callbackQueryId, { fresh: true });
}

/** Failure lands fresh at the bottom too, naming what did NOT happen. */
export function errorReply(
  c: AppContext,
  chatId: string,
  text: string,
  replyMarkup?: ReplyMarkup,
  callbackQueryId?: string
) {
  const clean = text.replace(/^(?:⛔|⚠️|️)\s*/u, '').trim();
  return reply(c, chatId, `⛔ ${clean}`, replyMarkup, callbackQueryId, { fresh: true });
}

/**
 * Immediate "in progress" feedback before heavy work (order creation,
 * receipt check, broadcast, payment review): the tap is answered at
 * once, Telegram shows typing, and a fresh message at the bottom says
 * exactly what is running. Returns the progress message id so long
 * jobs can edit in their progress; the final success/error is still a
 * fresh message below it. No token (tests/dev) is a no-op.
 */
export async function processingNotice(
  c: AppContext,
  chatId: string,
  action: string,
  callbackQueryId?: string
): Promise<number | null> {
  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return null;
  const api = `https://api.telegram.org/bot${token}`;
  const post = (method: string, payload: Record<string, unknown>) =>
    fetch(`${api}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
  const jobs: Array<Promise<unknown>> = [
    post('sendChatAction', { chat_id: chatId, action: 'typing' }),
  ];
  if (callbackQueryId) {
    jobs.push(post('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text: `⏳ در حال ${action}…`,
    }));
  }
  const sent = post('sendMessage', {
    chat_id: chatId,
    text: `⏳ در حال ${action}…\nنتیجه همین پایین چت می‌آید؛ لطفاً دوباره دکمه را نزنید.`,
  });
  const [, res] = await Promise.all([Promise.all(jobs), sent]);
  const data = res ? await res.json().catch(() => null) as
    { result?: { message_id?: number } } | null : null;
  return typeof data?.result?.message_id === 'number' ? data.result.message_id : null;
}

/** Edit the in-progress message with real progress (done of total). */
export async function progressNotice(
  c: AppContext,
  chatId: string,
  messageId: number | null,
  action: string,
  done: number,
  total: number
): Promise<void> {
  const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !messageId) return;
  await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text: `⏳ در حال ${action}…\nپیشرفت: ${faNum(done)} از ${faNum(total)}`,
    }),
  }).catch(() => undefined);
}

export const REPLY_KEYBOARD_LABELS = [
  'محصولات فروشگاه', 'رزرو نوبت', 'سبد خرید', 'سفارش‌های من',
  'نوبت‌های من', 'جستجو', 'پشتیبانی', 'منوی اصلی',
] as const;

/**
 * The fixed keyboard under the chat box is removed at the owner's request.
 * Sending remove_keyboard on /start closes it for users who still have it;
 * the / command list and the Open mini-app button stay.
 */
export function removeReplyKeyboard(): ReplyMarkup {
  return { remove_keyboard: true };
}

/** Clean one-line summary: cut at a word boundary, never mid-word. */
export function shortText(raw: string, max = 56): string {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.55 ? cut.slice(0, at) : cut).trim()}…`;
}

/** Split long text into Telegram-safe message chunks (limit 4096). */
export function chunkText(raw: string, max = 3800): string[] {
  const text = (raw ?? '').trim();
  if (!text) return [];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let at = rest.lastIndexOf('\n', max);
    if (at < max * 0.5) at = rest.lastIndexOf(' ', max);
    if (at < max * 0.5) at = max;
    chunks.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function miniAppUrl(c: AppContext, tab?: string, productId?: string): string {
  const origin = (c.env.APP_ORIGIN || 'https://arayeshgahyar.ir').replace(/\/$/, '');
  const q = new URLSearchParams();
  if (tab) q.set('tab', tab);
  if (productId) q.set('product', productId);
  const qs = q.toString();
  return `${origin}/miniapp${qs ? `?${qs}` : ''}`;
}

export const MAIN_MENU_TEXT = [
  '✂️ آرایشگاه‌یار',
  'پیدا کن، مقایسه کن، نوبت بگیر',
].join('\n');

/**
 * In-chat panel (inline keyboard inside the message) — the owner's
 * requested surface. It is NOT the fixed keyboard under the text box:
 * that stays removed. Buttons carry Telegram's official background
 * colours (menus blue, back/cancel red, confirm/pay green) with a
 * meaningful emoji each and no coloured-circle emoji.
 */
export function mainMenu(c: AppContext): ReplyMarkup {
  const blue = 'primary' as const;
  return {
    inline_keyboard: [
      [{ text: '✨ Open — مینی‌اپ فروشگاه و رزرو', style: blue, web_app: { url: miniAppUrl(c) } }],
      [
        { text: '🛍️ محصولات فروشگاه', style: blue, callback_data: 'products' },
        { text: '📅 رزرو نوبت', style: blue, web_app: { url: miniAppUrl(c, 'booking') } },
      ],
      [
        { text: '🗂️ دسته‌بندی‌ها', style: blue, callback_data: 'cats' },
        { text: '🔍 جستجوی محصول', style: blue, callback_data: 'search' },
      ],
      [
        { text: '🧺 سبد خرید', style: blue, callback_data: 'cart' },
        { text: '❤️ علاقه‌مندی‌ها', style: blue, callback_data: 'favorites' },
      ],
      [
        { text: '📦 سفارش‌های من', style: blue, callback_data: 'myorders' },
        { text: '🗓️ نوبت‌های من', style: blue, callback_data: 'appointments' },
      ],
      [
        { text: '👤 حساب و اتصال سایت', style: blue, callback_data: 'profile' },
        { text: '🔔 اعلان‌ها', style: blue, callback_data: 'notifications' },
      ],
      [
        { text: '💬 پشتیبانی', style: blue, callback_data: 'support' },
        { text: '📖 راهنمای خرید', style: blue, callback_data: 'guide' },
      ],
      [
        { text: '📣 کانال رسمی', style: blue, url: 'https://t.me/arayeshgahyar' },
        { text: '🌐 وب‌سایت', style: blue, url: c.env.APP_ORIGIN || 'https://arayeshgahyar.ir' },
      ],
    ],
  };
}

export const homeRow: InlineButton[] = [
  { text: '🏠 خانه', style: 'danger', callback_data: 'menu' },
];

export async function setState(c: AppContext, telegramUserId: string, state: BotState) {
  if (state.step) state = { ...state, at: Date.now() };
  await c.env.DB.prepare(
    `UPDATE telegram_users SET state_json = ?, updated_at = ? WHERE telegram_user_id = ?`
  )
    .bind(JSON.stringify(state), nowUtcIso(), telegramUserId)
    .run();
}

export async function cardPaymentInstructions(
  c: AppContext,
  groupId: string,
  totalToman: number,
  orderCode: string
): Promise<{ text: string; markup: ReplyMarkup } | null> {
  const card = await cachedCardSettings(c.env.DB, c.env);
  if (!card.enabled) return null;
  const text = [
    `💳 پرداخت کارت‌به‌کارت سفارش ${orderCode}`,
    `مبلغ دقیق: ${faNum(totalToman)} تومان`,
    `شماره کارت: ${formatCardNumber(card.cardNumber)}`,
    card.cardHolderName ? `به نام: ${card.cardHolderName}` : '',
    card.cardBankName ? `بانک: ${card.cardBankName}` : '',
    '',
    'پس از واریز، عکس رسید را همین‌جا بفرستید؛ یا رسید متنی را با شماره پیگیری، مبلغ، تاریخ و ساعت واریز و چهار رقم آخر کارت خودتان بفرستید.',
    'رسید فقط برای بررسی ثبت می‌شود؛ پرداخت پس از تطبیق با حساب بانکی تأیید می‌شود.',
    `موجودی تا ${faNum(card.expiryMinutes)} دقیقه برای شما رزرو است؛ پس از آن سفارش پرداخت‌نشده لغو و موجودی آزاد می‌شود.`,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    markup: {
      inline_keyboard: [
        [{ text: 'کپی شماره کارت', copy_text: { text: card.cardNumber } }],
        [{ text: 'کپی مبلغ (تومان)', copy_text: { text: String(Math.round(totalToman)) } }],
        [{ text: 'انصراف از پرداخت', callback_data: 'menu' }],
      ],
    },
  };
}

export async function listCategories(c: AppContext) {
  if (categoryCache && categoryCache.db === c.env.DB && Date.now() - categoryCache.at < 20_000) return categoryCache.value;
  const rows = await c.env.DB.prepare(
    `SELECT id, name FROM product_categories WHERE is_active = 1 ORDER BY sort_order, name`
  ).all<{ id: string; name: string }>().catch(() => ({ results: [] as Array<{ id: string; name: string }> }));
  categoryCache = { at: Date.now(), db: c.env.DB, value: rows.results };
  return rows.results;
}

export type TelegramRouter = Hono<{ Bindings: Env; Variables: AppVariables }>;

/** Per-update values the webhook preamble resolves once for the handlers. */
export interface WebhookContext {
  c: AppContext;
  callback: Record<string, unknown> | undefined;
  msg: Record<string, unknown> | undefined;
  from: Record<string, unknown>;
  telegramUserId: string;
  chatId: string;
  tgUser: { phone: string | null; state_json: string; is_blocked: number; display_name?: string | null } | null;
  state: BotState;
  customerName: string;
}
