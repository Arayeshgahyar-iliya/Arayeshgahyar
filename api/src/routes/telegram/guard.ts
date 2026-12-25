import { extractImageDimensions, stripImageMetadata } from '../../media';
import { validateFileMagicBytes } from '../../storage';

/** Strict bot input guard: normalize Persian/Arabic/digits, reject junk/spam. */
export function normalizeFa(raw: string): string {
  return raw
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ').trim();
}
const JUNK = /(.)\1{7,}|https?:\/\/|www\.|t\.me\/|@\w{4,}|<[^>]+>|\b(?:viagra|casino|crypto|bitcoin)\b/i;
export type Guard = { ok: true; value: string } | { ok: false; message: string };

export function validateName(raw: string): Guard {
  const v = normalizeFa(raw);
  if (v.length < 5 || v.length > 60 || !/^[\u0600-\u06ffA-Za-z][\u0600-\u06ffA-Za-z\s.'-]*$/.test(v)
    || v.split(' ').filter((w) => w.length >= 2).length < 2 || JUNK.test(v))
    return { ok: false, message: 'نام و نام خانوادگی واقعی را کامل بنویسید؛ مثل «علی رضایی».' };
  return { ok: true, value: v };
}
export function validatePhone(raw: string): Guard {
  const v = normalizeFa(raw).replace(/[\s()-]/g, '');
  const p = v.startsWith('+98') ? `0${v.slice(3)}` : v.startsWith('98') && v.length === 12 ? `0${v.slice(2)}` : v;
  if (!/^09\d{9}$/.test(p) || /^09(\d)\1{8}$/.test(p))
    return { ok: false, message: 'شماره موبایل ایرانی معتبر نیست.' };
  return { ok: true, value: p };
}
export function validateAddress(raw: string): Guard {
  const v = normalizeFa(raw);
  const compact = v.replace(/[\s-]/g, '');
  const postals = compact.match(/\d{10}/g) ?? [];
  const letters = (v.match(/[\u0600-\u06ffA-Za-z]/g) ?? []).length;
  if (v.length < 25 || v.length > 400 || letters < 15 || postals.length !== 1
    || /^(\d)\1{9}$/.test(postals[0]) || JUNK.test(v)
    || !/(خیابان|کوچه|بلوار|میدان|پلاک|واحد|طبقه|محله|شهر|روستا)/.test(v))
    return { ok: false, message: 'نشانی کامل و واقعی بنویسید: شهر، محله، خیابان، پلاک و کد پستی ۱۰ رقمی؛ بدون لینک یا متن تکراری.' };
  return { ok: true, value: v };
}
export function validateFreeText(raw: string, min: number, max: number, label: string): Guard {
  const v = normalizeFa(raw);
  const letters = (v.match(/[\u0600-\u06ffA-Za-z]/g) ?? []).length;
  if (v.length < min || v.length > max || letters < Math.min(3, min) || JUNK.test(v))
    return { ok: false, message: `${label} را روشن و واقعی بنویسید؛ لینک، تبلیغ و متن تکراری پذیرفته نمی‌شود.` };
  return { ok: true, value: v };
}
export function validateSearch(raw: string): Guard {
  const v = normalizeFa(raw);
  if (v.length < 2 || v.length > 60 || JUNK.test(v) || !/[\u0600-\u06ffA-Za-z0-9]/.test(v))
    return { ok: false, message: 'نام محصول یا برند را کوتاه و روشن بنویسید.' };
  return { ok: true, value: v };
}
export function validateDiscountInput(raw: string): Guard {
  const v = normalizeFa(raw).replace(/[\s\u200c]+/g, '').toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(v))
    return { ok: false, message: 'کد تخفیف معتبر نیست؛ همان کد را بدون فاصله اضافی بفرستید.' };
  return { ok: true, value: v };
}
export function validateCode(raw: string, label: string): Guard {
  const v = normalizeFa(raw).replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9_-]{4,40}$/.test(v)) return { ok: false, message: `${label} معتبر نیست.` };
  return { ok: true, value: v };
}
export interface TextReceiptClaim {
  tracking: string; amountToman: number; paidAtIso: string; cardLast4: string;
}
export type TextReceiptParse =
  | { ok: true; value: TextReceiptClaim }
  | { ok: false; message: string };

const TEXT_RECEIPT_FORMAT =
  'رسید متنی را دقیقاً این‌طور بفرستید:\nشماره پیگیری: 123456789\nمبلغ: 570000 تومان\nتاریخ و ساعت واریز: 1404/10/04 17:30\nچهار رقم آخر کارت شما: 1234\nشماره کامل کارت را هرگز نفرستید.';

/**
 * Parse a typed receipt as a payment CLAIM (never proof): tracking
 * reference, exact amount, paid-at date/time and payer card last-4 are
 * all required and strictly validated. Persian/Arabic digits and common
 * separators are forgiven; links, junk, repeated text and full card
 * numbers are rejected. The amount must equal the order total exactly,
 * and the paid-at time must be plausible for this order.
 */
export function parseTextReceipt(
  raw: string,
  expectedAmountToman: number,
  orderCreatedAtIso: string | null,
  nowMs: number = Date.now()
): TextReceiptParse {
  const v = normalizeFa(raw).replace(/[,،٬]/g, '');
  if (v.length < 30 || v.length > 600 || JUNK.test(v) || /(.)\1{9,}/.test(v))
    return { ok: false, message: TEXT_RECEIPT_FORMAT };
  // A full 16-digit card number must never be sent or stored.
  if (/(?:\d[ -]?){15}\d/.test(v))
    return { ok: false, message: '⛔ شماره کامل کارت را نفرستید؛ فقط چهار رقم آخر کارت شما لازم است.\n' + TEXT_RECEIPT_FORMAT };

  const trackingMatch = v.match(/(?:شماره\s*)?(?:پیگیری|ارجاع|مرجع|تراکنش)\s*[:：#-]?\s*([A-Za-z0-9-]{6,24})/);
  const tracking = (trackingMatch?.[1] ?? '').replace(/-/g, '').toUpperCase();
  if (!/^[A-Z0-9]{6,24}$/.test(tracking) || /^(\d)\1+$/.test(tracking) || /^0+$/.test(tracking))
    return { ok: false, message: 'شماره پیگیری معتبر پیدا نشد.\n' + TEXT_RECEIPT_FORMAT };

  const amountMatch = v.match(/مبلغ\s*[:：]?\s*(\d{4,12})\s*(تومان|ریال)?/);
  if (!amountMatch) return { ok: false, message: 'مبلغ واریز پیدا نشد.\n' + TEXT_RECEIPT_FORMAT };
  let amountToman = Number(amountMatch[1]);
  if (amountMatch[2] === 'ریال') {
    if (amountToman % 10 !== 0)
      return { ok: false, message: 'مبلغ ریالی با مبلغ سفارش هم‌خوان نیست؛ مبلغ دقیق سفارش را واریز و همان را بنویسید.' };
    amountToman = amountToman / 10;
  }
  if (!Number.isSafeInteger(amountToman) || amountToman !== expectedAmountToman)
    return { ok: false, message: `مبلغ رسید متنی باید دقیقاً مبلغ سفارش باشد (${expectedAmountToman.toLocaleString('fa-IR')} تومان)؛ مبلغ دیگری پذیرفته نمی‌شود.` };

  const last4Match = v.match(/(?:چهار\s*رقم\s*آخر(?:\s*کارت)?|کارت(?:\s*شما)?|\*{2,})\s*[:：#-]?\s*(\d{4})(?!\d)/);
  const cardLast4 = last4Match?.[1] ?? '';
  if (!/^\d{4}$/.test(cardLast4) || /^(\d)\1{3}$/.test(cardLast4))
    return { ok: false, message: 'چهار رقم آخر کارت شما پیدا نشد.\n' + TEXT_RECEIPT_FORMAT };

  const dt = v.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})[\sT،-]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!dt) return { ok: false, message: 'تاریخ و ساعت واریز پیدا نشد.\n' + TEXT_RECEIPT_FORMAT };
  let [, y, mo, d, h, mi, sec] = dt.map((x) => x ?? '') as unknown as string[];
  let year = Number(y); const month = Number(mo); const day = Number(d);
  const hour = Number(h); const minute = Number(mi); const second = Number(sec || 0);
  if (hour > 23 || minute > 59 || second > 59 || month < 1 || month > 12 || day < 1 || day > 31)
    return { ok: false, message: 'تاریخ یا ساعت واریز معتبر نیست.\n' + TEXT_RECEIPT_FORMAT };
  // Jalali dates (13xx/14xx) convert to Gregorian; the entered wall time
  // is Iran time (UTC+03:30, no DST since 2022).
  if (year >= 1300 && year <= 1500) {
    const g = jalaliToGregorian(year, month, day);
    if (!g) return { ok: false, message: 'تاریخ واریز معتبر نیست.\n' + TEXT_RECEIPT_FORMAT };
    year = g[0];
    const paidMs = Date.UTC(g[0], g[1] - 1, g[2], hour, minute, second) - 210 * 60_000;
    return finishTextReceipt(tracking, amountToman, cardLast4, paidMs, orderCreatedAtIso, nowMs);
  }
  if (year < 2020 || year > 2100)
    return { ok: false, message: 'تاریخ واریز معتبر نیست.\n' + TEXT_RECEIPT_FORMAT };
  const paidMs = Date.UTC(year, month - 1, day, hour, minute, second) - 210 * 60_000;
  const check = new Date(paidMs + 210 * 60_000);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day)
    return { ok: false, message: 'تاریخ واریز معتبر نیست.\n' + TEXT_RECEIPT_FORMAT };
  return finishTextReceipt(tracking, amountToman, cardLast4, paidMs, orderCreatedAtIso, nowMs);
}

function finishTextReceipt(
  tracking: string, amountToman: number, cardLast4: string,
  paidMs: number, orderCreatedAtIso: string | null, nowMs: number
): TextReceiptParse {
  if (!Number.isFinite(paidMs) || paidMs > nowMs + 10 * 60_000)
    return { ok: false, message: 'ساعت واریز نمی‌تواند در آینده باشد؛ تاریخ و ساعت واقعی رسید بانکی را بنویسید.' };
  if (paidMs < nowMs - 7 * 24 * 3600_000)
    return { ok: false, message: 'این واریز برای این سفارش قدیمی است؛ رسید واریز تازه همین سفارش را بفرستید.' };
  const orderMs = orderCreatedAtIso ? Date.parse(orderCreatedAtIso) : NaN;
  if (Number.isFinite(orderMs) && paidMs < orderMs - 30 * 60_000)
    return { ok: false, message: 'ساعت واریز پیش از ساخت این سفارش است؛ رسید همین سفارش را بفرستید.' };
  return { ok: true, value: { tracking, amountToman, paidAtIso: new Date(paidMs).toISOString(), cardLast4 } };
}

/** Jalali -> Gregorian conversion (arithmetic calendar, no dependency). */
export function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] | null {
  const leap = (y: number) => ((y + 12) % 33) % 4 === 1;
  const monthDays = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, leap(jy) ? 30 : 29];
  if (jd > monthDays[jm - 1]) return null;
  let days = jd - 1;
  for (let m = 0; m < jm - 1; m++) days += monthDays[m];
  // 1 Farvardin 1403 = 2024-03-20. Walk whole years from there.
  let base = Date.UTC(2024, 2, 20);
  if (jy >= 1403) {
    for (let y = 1403; y < jy; y++) base += (leap(y) ? 366 : 365) * 86400_000;
  } else {
    for (let y = jy; y < 1403; y++) base -= (leap(y) ? 366 : 365) * 86400_000;
  }
  const g = new Date(base + days * 86400_000);
  return [g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate()];
}

/** @deprecated Use parseTextReceipt; kept for older imports/tests. */
export function validateReceiptText(raw: string): Guard {
  const v = normalizeFa(raw);
  const digits = v.replace(/\D/g, '');
  if (v.length < 8 || v.length > 500 || digits.length < 6 || JUNK.test(v))
    return { ok: false, message: TEXT_RECEIPT_FORMAT };
  return { ok: true, value: v };
}
/** Layered risk: challenge/block only on combined signals, never one alone. */
export function riskScore(s: { burst?: boolean; duplicate?: boolean; invalid?: boolean; newAccount?: boolean; manyReceipts?: boolean }): number {
  return (s.burst ? 30 : 0) + (s.duplicate ? 30 : 0) + (s.invalid ? 20 : 0)
    + (s.newAccount ? 10 : 0) + (s.manyReceipts ? 30 : 0);
}

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
export interface SanitizedReceipt {
  bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp'; width: number; height: number; filename: string;
}
function detectMime(b: Uint8Array): SanitizedReceipt['mime'] | null {
  for (const m of ['image/jpeg', 'image/png', 'image/webp'] as const)
    if (validateFileMagicBytes(b, m)) return m;
  return null;
}
function hasTrailingPayload(b: Uint8Array, mime: string): boolean {
  if (mime === 'image/jpeg') { // last EOI must be at end (allow padding zeros)
    let end = b.length; while (end > 0 && b[end - 1] === 0) end--;
    return !(end >= 2 && b[end - 2] === 0xff && b[end - 1] === 0xd9);
  }
  if (mime === 'image/png') {
    const iend = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
    if (b.length < 12) return true;
    return !iend.every((x, i) => b[b.length - 8 + i] === x);
  }
  const riff = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
  return riff + 8 !== b.length;
}
/**
 * Open the real file on the server: only genuine PNG/JPG/WebP by content
 * (never extension/declared mime), sane size/dimensions, no appended
 * payload, metadata stripped, fresh random filename. Anything else —
 * PDF, executable, document, fake image — is rejected.
 */
export function sanitizeReceiptImage(input: Uint8Array): SanitizedReceipt | null {
  if (input.length < 1024 || input.length > MAX_RECEIPT_BYTES) return null;
  const mime = detectMime(input);
  if (!mime || hasTrailingPayload(input, mime)) return null;
  const dims = extractImageDimensions(input, mime);
  if (!dims || dims.width < 100 || dims.height < 100 || dims.width * dims.height > 25_000_000) return null;
  const bytes = stripImageMetadata(input, mime);
  if (detectMime(bytes) !== mime || hasTrailingPayload(bytes, mime)) return null;
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((x) => x.toString(16).padStart(2, '0')).join('');
  return { bytes, mime, ext, width: dims.width, height: dims.height, filename: `receipt-${rand}.${ext}` };
}
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
