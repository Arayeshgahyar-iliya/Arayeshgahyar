import { hashWithPepper, timingSafeEqualStr } from './auth';

/**
 * Signed entry context for the Telegram bot, like a real payment gateway:
 * the bot knows exactly where the user clicked (site product page, site
 * cart/checkout, account orders, Telegram channel, direct link, site
 * search, mini-app, or direct in-bot purchase) and routes them to the
 * right next step without re-asking known information.
 *
 * Payload (Telegram /start, max 64 chars, [A-Za-z0-9_-]):
 *   e<src>_<target|0>_<qty>_<exp36>_<sig16>
 * The signature covers source, target, quantity and expiry, so a forged
 * or tampered source/target is rejected. The return destination is never
 * taken from the payload; it is derived server-side from a whitelist.
 */
export type BotEntrySource =
  | 'product' | 'cart' | 'account' | 'channel'
  | 'direct' | 'search' | 'miniapp' | 'bot' | 'support';

const SOURCE_CODE: Record<BotEntrySource, string> = {
  product: 'p', cart: 'c', account: 'a', channel: 'h',
  direct: 'd', search: 's', miniapp: 'm', bot: 'b', support: 'u',
};
const CODE_SOURCE: Record<string, BotEntrySource> = Object.fromEntries(
  Object.entries(SOURCE_CODE).map(([k, v]) => [v, k as BotEntrySource])
);

export const ENTRY_SOURCE_FA: Record<BotEntrySource, string> = {
  product: 'صفحه محصول سایت',
  cart: 'سبد و تسویه سایت',
  account: 'حساب کاربری و سفارش‌های سایت',
  channel: 'کانال تلگرام آرایشگاه‌یار',
  direct: 'لینک مستقیم ربات',
  search: 'جستجوی سایت',
  miniapp: 'مینی‌اپ ربات',
  bot: 'خرید مستقیم داخل ربات',
  support: 'پشتیبانی',
};

/** Site/mini-app contexts are short-lived; channel posts stay valid longer. */
export function entryTtlSeconds(source: BotEntrySource): number {
  return source === 'channel' ? 180 * 24 * 3600 : 2 * 3600;
}

const TARGET_RE = /^[A-Za-z0-9-]{1,26}$/;

export interface BotEntryContext {
  source: BotEntrySource;
  targetId: string | null;
  quantity: number;
  expiresAt: number;
}

export async function signBotEntry(
  pepper: string,
  source: BotEntrySource,
  targetId: string | null,
  quantity = 1,
  ttlSeconds = entryTtlSeconds(source),
  nowMs = Date.now()
): Promise<string> {
  const target = targetId && TARGET_RE.test(targetId) ? targetId : '0';
  const qty = Math.max(1, Math.min(50, Math.floor(quantity) || 1));
  const exp36 = Math.floor((nowMs + ttlSeconds * 1000) / 1000).toString(36);
  const body = `e${SOURCE_CODE[source]}_${target}_${qty}_${exp36}`;
  const sig = (await hashWithPepper(`telegram-entry:${body}`, pepper)).slice(0, 16);
  return `${body}_${sig}`;
}

/** Returns null for forged, tampered, malformed or expired contexts. */
export async function verifyBotEntry(
  pepper: string,
  payload: string,
  nowMs = Date.now()
): Promise<BotEntryContext | null> {
  const m = payload.match(/^e([pcahdsmbu])_([A-Za-z0-9-]{1,26})_(\d{1,2})_([0-9a-z]+)_([0-9a-f]{16})$/);
  if (!m) return null;
  const [, code, target, qtyRaw, exp36, sig] = m;
  const body = `e${code}_${target}_${qtyRaw}_${exp36}`;
  const expected = (await hashWithPepper(`telegram-entry:${body}`, pepper)).slice(0, 16);
  if (!timingSafeEqualStr(sig, expected)) return null;
  const expiresAt = Number.parseInt(exp36, 36);
  if (!Number.isFinite(expiresAt) || expiresAt <= Math.floor(nowMs / 1000)) return null;
  const quantity = Number(qtyRaw);
  if (quantity < 1 || quantity > 50) return null;
  return {
    source: CODE_SOURCE[code],
    targetId: target === '0' ? null : target,
    quantity,
    expiresAt,
  };
}

/** Whitelisted return destination for "back to where I was". */
export function entryReturnUrl(origin: string, ctx: BotEntryContext): string {
  const base = origin.replace(/\/$/, '');
  switch (ctx.source) {
    case 'product':
    case 'search':
      return ctx.targetId ? `${base}/product/${encodeURIComponent(ctx.targetId)}` : `${base}/store`;
    case 'cart':
      return `${base}/store`;
    case 'account':
      return `${base}/account?tab=orders`;
    case 'channel':
      return 'https://t.me/arayeshgahyar';
    case 'miniapp':
      return `${base}/miniapp`;
    case 'support':
      return `${base}/account`;
    default:
      return base;
  }
}
