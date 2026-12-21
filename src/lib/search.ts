const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Normalizes Persian, Arabic, and Latin text for forgiving storefront search:
 * - Converts Arabic letters (ي/ى -> ی, ك -> ک, هٔ/ة -> ه)
 * - Strips diacritics and zero-width non-joiner (half-space)
 * - Converts Persian/Arabic digits to ASCII digits
 * - Lowercases and collapses extra whitespace
 */
export function normalizeSearchText(raw: string): string {
  if (!raw) return '';
  let out = raw.toLowerCase();
  out = out
    .replace(/[\u064A\u0649]/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/\u0629/g, 'ه')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u200c/g, ' ');

  for (let i = 0; i < 10; i += 1) {
    out = out.replaceAll(PERSIAN_DIGITS[i], String(i));
    out = out.replaceAll(ARABIC_DIGITS[i], String(i));
  }

  return out
    .replace(/[-_.,،;/\\()[\]{}|:!?«»"'`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactSearchText(raw: string): string {
  return normalizeSearchText(raw).replace(/\s+/g, '');
}

/**
 * Splits a raw keyword string (comma/newline separated) into clean unique chips.
 */
export function parseKeywordList(raw?: string | string[] | null): string[] {
  const parts = Array.isArray(raw)
    ? raw.map((item) => String(item ?? ''))
    : String(raw || '').split(/[\n,،;|]+/);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const clean = part.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (clean.length < 2) continue;
    const key = compactSearchText(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 40) break;
  }
  return result;
}

/**
 * Checks if a user's search query matches any combination of searchable fields.
 * Supports multi-word matching, Persian/Arabic unification, and spaceless matching
 * (so "ریشتراش" finds "ریش تراش" and "ریش‌تراش").
 */
export function matchesProductSearch(
  query: string,
  fields: (string | undefined | null)[]
): boolean {
  const normQ = normalizeSearchText(query);
  if (!normQ) return true;

  const haystackNorm = normalizeSearchText(fields.filter(Boolean).join(' '));
  const haystackCompact = haystackNorm.replace(/\s+/g, '');
  const queryCompact = normQ.replace(/\s+/g, '');

  if (haystackCompact.includes(queryCompact)) return true;

  const tokens = normQ.split(' ').filter((t) => t.length >= 1);
  return tokens.every((token) => haystackNorm.includes(token) || haystackCompact.includes(token));
}

/**
 * Suggests useful Persian/spacing/synonym variations based on product title & category.
 */
export function suggestSearchKeywords(name: string, category?: string): string[] {
  const suggestions: string[] = [];
  const cleanName = name.trim();
  const baseText = normalizeSearchText(`${cleanName} ${category || ''}`);

  const synonymMap: { triggers: string[]; terms: string[] }[] = [
    {
      triggers: ['ماشین اصلاح', 'تریمر', 'کلیپر', 'خط زن', 'موزن', 'ریش تراش', 'وال', 'wahl', 'vgr', 'kemei'],
      terms: ['ماشین اصلاح', 'ریش تراش', 'ریشتراش', 'تریمر', 'خط زن', 'کلیپر', 'ماشین موزر'],
    },
    {
      triggers: ['قیچی', 'پیتاژ'],
      terms: ['قیچی اصلاح', 'قیچی آرایشگری', 'قیچی کوتاهی', 'قیچی حرفه‌ای'],
    },
    {
      triggers: ['پیش بند', 'روپوش', 'شن اصلاح'],
      terms: ['پیشبند اصلاح', 'شن اصلاح', 'پیش بند آرایشگری', 'کاور اصلاح'],
    },
    {
      triggers: ['واکس', 'پماد', 'کرم مو', 'ژل مو', 'اسپری مو', 'تافت'],
      terms: ['حالت دهنده مو', 'واکس مو', 'استایل مو', 'نگهدارنده مو'],
    },
    {
      triggers: ['روغن', 'آرگان', 'سرم مو', 'بالم', 'ریش'],
      terms: ['روغن ریش', 'تقویت ریش', 'نرم کننده مو', 'مراقبت ریش'],
    },
    {
      triggers: ['سشوار', 'اتو مو', 'برس حرارتی'],
      terms: ['سشوار حرفه ای', 'سشوار آرایشگری', 'حالت دهنده'],
    },
    {
      triggers: ['عطر', 'ادکلن', 'بادی اسپلش', 'افترشیو'],
      terms: ['عطر مردانه', 'ادکلن', 'خوشبو کننده', 'ماندگاری بالا'],
    },
    {
      triggers: ['شامپو', 'ماسک مو', 'کرم پوست', 'فوم اصلاح', 'ژل اصلاح'],
      terms: ['مراقبت پوست', 'مراقبت مو', 'بهداشتی مردانه'],
    },
  ];

  if (cleanName.includes('\u200c')) {
    suggestions.push(cleanName.replace(/\u200c/g, ' '));
    suggestions.push(cleanName.replace(/\u200c/g, ''));
  }

  for (const group of synonymMap) {
    if (group.triggers.some((t) => baseText.includes(normalizeSearchText(t)))) {
      suggestions.push(...group.terms);
    }
  }

  // Extract individual meaningful tokens (length >= 3) from product name
  for (const word of cleanName.split(/\s+/)) {
    const w = word.trim();
    if (w.length >= 3 && !['مدل', 'طرح', 'حجم', 'عدد', 'سفارش', 'اصلی'].includes(w)) {
      suggestions.push(w);
    }
  }

  return parseKeywordList(suggestions);
}
