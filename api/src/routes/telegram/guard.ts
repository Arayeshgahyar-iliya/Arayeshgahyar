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
export function validateReceiptText(raw: string): Guard {
  const v = normalizeFa(raw);
  const digits = v.replace(/\D/g, '');
  if (v.length < 8 || v.length > 500 || digits.length < 6 || JUNK.test(v))
    return { ok: false, message: 'متن رسید باید شماره پیگیری یا ارجاع واریز داشته باشد؛ بهتر است عکس رسید را بفرستید.' };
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
