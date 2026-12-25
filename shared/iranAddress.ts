/**
 * Iran province/city catalogue shared by the website, mini-app and API.
 *
 * The list is intentionally local: address forms must keep working for
 * Iranian users without a third-party service, font, CDN or API key.
 * Cities are the county centres and other well-known cities of each
 * province; the exact street/neighbourhood stays in the free-text
 * address line, so smaller places are never lost.
 */
export const IRAN_PROVINCE_CITIES: Readonly<Record<string, readonly string[]>> = {
  'آذربایجان شرقی': ['تبریز', 'مراغه', 'مرند', 'میانه', 'اهر', 'بناب', 'سراب', 'شبستر', 'هریس', 'کلیبر', 'جلفا', 'بستان‌آباد', 'اسکو', 'آذرشهر', 'ملکان', 'عجب‌شیر', 'ورزقان', 'چاراویماق', 'خداآفرین', 'هوراند'],
  'آذربایجان غربی': ['ارومیه', 'خوی', 'مهاباد', 'میاندوآب', 'بوکان', 'سلماس', 'پیرانشهر', 'نقده', 'ماکو', 'سردشت', 'شاهین‌دژ', 'تکاب', 'اشنویه', 'چالدران', 'پلدشت', 'چایپاره'],
  'اردبیل': ['اردبیل', 'پارس‌آباد', 'مشگین‌شهر', 'خلخال', 'گرمی', 'بیله‌سوار', 'نمین', 'نیر', 'کوثر', 'سرعین', 'اصلاندوز', 'انگوت'],
  'اصفهان': ['اصفهان', 'کاشان', 'نجف‌آباد', 'خمینی‌شهر', 'شاهین‌شهر', 'شهرضا', 'مبارکه', 'لنجان', 'فلاورجان', 'گلپایگان', 'نطنز', 'اردستان', 'سمیرم', 'خوانسار', 'تیران و کرون', 'فریدن', 'چادگان', 'دهاقان', 'برخوار', 'ورزنه', 'هرند', 'کوهپایه', 'نایین', 'خور و بیابانک', 'فریدون‌شهر', 'بویین و میاندشت'],
  'البرز': ['کرج', 'فردیس', 'نظرآباد', 'ساوجبلاغ', 'اشتهارد', 'طالقان', 'چهارباغ'],
  'ایلام': ['ایلام', 'دهلران', 'ایوان', 'دره‌شهر', 'آبدانان', 'مهران', 'چرداول', 'سیروان', 'بدره', 'ملکشاهی', 'هلیلان', 'چوار'],
  'بوشهر': ['بوشهر', 'برازجان', 'گناوه', 'کنگان', 'خورموج', 'جم', 'دیر', 'عسلویه', 'دشتی', 'تنگستان', 'دیلم'],
  'تهران': ['تهران', 'ری', 'شمیرانات', 'اسلامشهر', 'شهریار', 'ملارد', 'قدس', 'پاکدشت', 'ورامین', 'قرچک', 'دماوند', 'فیروزکوه', 'رباط‌کریم', 'بهارستان', 'پردیس', 'پیشوا'],
  'چهارمحال و بختیاری': ['شهرکرد', 'بروجن', 'لردگان', 'فارسان', 'اردل', 'کوهرنگ', 'کیار', 'سامان', 'بن', 'خانمیرزا'],
  'خراسان جنوبی': ['بیرجند', 'قائنات', 'طبس', 'فردوس', 'نهبندان', 'سرایان', 'بشرویه', 'درمیان', 'سربیشه', 'خوسف', 'زیرکوه'],
  'خراسان رضوی': ['مشهد', 'نیشابور', 'سبزوار', 'تربت حیدریه', 'کاشمر', 'قوچان', 'تربت جام', 'تایباد', 'فریمان', 'چناران', 'سرخس', 'درگز', 'خواف', 'رشتخوار', 'بردسکن', 'گناباد', 'بجستان', 'کلات', 'خلیل‌آباد', 'مه‌ولات', 'زاوه', 'جوین', 'جغتای', 'خوشاب', 'داورزن', 'ششتمد', 'باخرز', 'صالح‌آباد', 'کوهسرخ'],
  'خراسان شمالی': ['بجنورد', 'شیروان', 'اسفراین', 'جاجرم', 'مانه و سملقان', 'فاروج', 'گرمه', 'راز و جرگلان'],
  'خوزستان': ['اهواز', 'دزفول', 'آبادان', 'ماهشهر', 'خرمشهر', 'شوشتر', 'بهبهان', 'ایذه', 'مسجدسلیمان', 'شوش', 'اندیمشک', 'رامهرمز', 'امیدیه', 'هندیجان', 'سوسنگرد', 'باغملک', 'رامشیر', 'لالی', 'گتوند', 'هفتگل', 'هویزه', 'باوی', 'کارون', 'حمیدیه', 'آغاجاری'],
  'زنجان': ['زنجان', 'ابهر', 'خدابنده', 'خرمدره', 'ماهنشان', 'ایجرود', 'طارم', 'سلطانیه'],
  'سمنان': ['سمنان', 'شاهرود', 'دامغان', 'گرمسار', 'مهدی‌شهر', 'میامی', 'سرخه', 'آرادان'],
  'سیستان و بلوچستان': ['زاهدان', 'زابل', 'ایرانشهر', 'چابهار', 'سراوان', 'خاش', 'نیک‌شهر', 'کنارک', 'هیرمند', 'نیمروز', 'زهک', 'مهرستان', 'سرباز', 'دلگان', 'قصرقند', 'فنوج', 'سیب و سوران', 'گلشن', 'تفتان', 'زرآباد', 'دشتیاری'],
  'فارس': ['شیراز', 'مرودشت', 'جهرم', 'فسا', 'کازرون', 'لارستان', 'داراب', 'آباده', 'اقلید', 'فیروزآباد', 'نی‌ریز', 'استهبان', 'لامرد', 'ممسنی', 'سپیدان', 'ارسنجان', 'بوانات', 'خرم‌بید', 'زرین‌دشت', 'سروستان', 'فراشبند', 'قیر و کارزین', 'گراش', 'مهر', 'پاسارگاد', 'رستم', 'کوار', 'خنج', 'اوز', 'بیضا', 'سرچهان', 'بختگان', 'صدرا'],
  'قزوین': ['قزوین', 'تاکستان', 'بوئین‌زهرا', 'آبیک', 'البرز', 'آوج'],
  'قم': ['قم', 'جعفرآباد', 'کهک'],
  'کردستان': ['سنندج', 'سقز', 'مریوان', 'بانه', 'قروه', 'بیجار', 'کامیاران', 'دیواندره', 'سروآباد', 'دهگلان'],
  'کرمان': ['کرمان', 'رفسنجان', 'سیرجان', 'بم', 'جیرفت', 'زرند', 'شهربابک', 'بردسیر', 'بافت', 'کهنوج', 'عنبرآباد', 'رودبار جنوب', 'قلعه‌گنج', 'فاریاب', 'منوجان', 'ریگان', 'نرماشیر', 'فهرج', 'ارزوئیه', 'رابر', 'کوهبنان', 'انار'],
  'کرمانشاه': ['کرمانشاه', 'اسلام‌آباد غرب', 'جوانرود', 'کنگاور', 'سنقر', 'هرسین', 'صحنه', 'سرپل ذهاب', 'پاوه', 'قصر شیرین', 'گیلانغرب', 'ثلاث باباجانی', 'دالاهو', 'روانسر'],
  'کهگیلویه و بویراحمد': ['یاسوج', 'دهدشت', 'گچساران', 'بهمئی', 'چرام', 'لنده', 'باشت', 'دنا', 'مارگون'],
  'گلستان': ['گرگان', 'گنبد کاووس', 'علی‌آباد کتول', 'آق‌قلا', 'بندر ترکمن', 'کردکوی', 'مینودشت', 'کلاله', 'آزادشهر', 'رامیان', 'گالیکش', 'مراوه‌تپه', 'گمیشان'],
  'گیلان': ['رشت', 'بندر انزلی', 'لاهیجان', 'لنگرود', 'تالش', 'آستارا', 'رودسر', 'فومن', 'صومعه‌سرا', 'آستانه اشرفیه', 'شفت', 'رضوانشهر', 'ماسال', 'رودبار', 'املش', 'سیاهکل', 'خمام'],
  'لرستان': ['خرم‌آباد', 'بروجرد', 'دورود', 'الیگودرز', 'کوهدشت', 'نورآباد', 'ازنا', 'پلدختر', 'الشتر', 'چگنی', 'رومشکان'],
  'مازندران': ['ساری', 'بابل', 'آمل', 'قائم‌شهر', 'بهشهر', 'نکا', 'چالوس', 'نوشهر', 'تنکابن', 'رامسر', 'بابلسر', 'فریدونکنار', 'محمودآباد', 'نور', 'جویبار', 'سوادکوه', 'سیمرغ', 'گلوگاه', 'میاندرود', 'کلاردشت', 'عباس‌آباد', 'سوادکوه شمالی'],
  'مرکزی': ['اراک', 'ساوه', 'خمین', 'محلات', 'دلیجان', 'شازند', 'تفرش', 'آشتیان', 'فراهان', 'کمیجان', 'زرندیه', 'خنداب'],
  'هرمزگان': ['بندرعباس', 'میناب', 'قشم', 'کیش', 'بندر لنگه', 'رودان', 'جاسک', 'حاجی‌آباد', 'بستک', 'پارسیان', 'سیریک', 'بشاگرد', 'خمیر'],
  'همدان': ['همدان', 'ملایر', 'نهاوند', 'تویسرکان', 'اسدآباد', 'بهار', 'کبودرآهنگ', 'رزن', 'فامنین', 'درگزین'],
  'یزد': ['یزد', 'میبد', 'اردکان', 'تفت', 'مهریز', 'ابرکوه', 'بافق', 'اشکذر', 'خاتم', 'بهاباد', 'مروست', 'زارچ'],
};

export const IRAN_PROVINCES = Object.keys(IRAN_PROVINCE_CITIES);

/** English spellings browsers may hold in a saved address profile. */
const PLACE_ALIASES: Readonly<Record<string, string>> = {
  'east azerbaijan': 'آذربایجان شرقی', 'west azerbaijan': 'آذربایجان غربی',
  ardabil: 'اردبیل', isfahan: 'اصفهان', alborz: 'البرز', ilam: 'ایلام',
  bushehr: 'بوشهر', tehran: 'تهران', 'chaharmahal and bakhtiari': 'چهارمحال و بختیاری',
  'south khorasan': 'خراسان جنوبی', 'razavi khorasan': 'خراسان رضوی',
  'khorasan razavi': 'خراسان رضوی', 'north khorasan': 'خراسان شمالی',
  khuzestan: 'خوزستان', zanjan: 'زنجان', semnan: 'سمنان',
  'sistan and baluchestan': 'سیستان و بلوچستان', fars: 'فارس', qazvin: 'قزوین',
  qom: 'قم', kurdistan: 'کردستان', kerman: 'کرمان', kermanshah: 'کرمانشاه',
  'kohgiluyeh and boyer ahmad': 'کهگیلویه و بویراحمد', golestan: 'گلستان',
  gilan: 'گیلان', lorestan: 'لرستان', mazandaran: 'مازندران', markazi: 'مرکزی',
  hormozgan: 'هرمزگان', hamadan: 'همدان', yazd: 'یزد',
  tabriz: 'تبریز', urmia: 'ارومیه', karaj: 'کرج', shiraz: 'شیراز',
  mashhad: 'مشهد', ahvaz: 'اهواز', rasht: 'رشت', zahedan: 'زاهدان',
  'bandar abbas': 'بندرعباس', arak: 'اراک', sanandaj: 'سنندج',
  kashan: 'کاشان', kish: 'کیش', qeshm: 'قشم', sadra: 'صدرا',
};

/** Forgiving comparison key: Arabic/Persian letters, ZWNJ and spacing. */
export function normalizeIranPlace(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/^(استان|شهرستان|شهر)\s+/u, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function canonicalFromList(value: unknown, list: readonly string[]): string | null {
  const key = normalizeIranPlace(value);
  if (!key) return null;
  const alias = PLACE_ALIASES[key];
  const wanted = alias ? normalizeIranPlace(alias) : key;
  return list.find((item) => normalizeIranPlace(item) === wanted) ?? null;
}

export function canonicalIranProvince(value: unknown): string | null {
  return canonicalFromList(value, IRAN_PROVINCES);
}

export function iranCitiesForProvince(province: unknown): readonly string[] {
  const canonical = canonicalIranProvince(province);
  return canonical ? IRAN_PROVINCE_CITIES[canonical] : [];
}

export function canonicalIranCity(province: unknown, city: unknown): string | null {
  return canonicalFromList(city, iranCitiesForProvince(province));
}

export function isValidIranProvinceCity(province: unknown, city: unknown): boolean {
  return canonicalIranCity(province, city) !== null;
}

/**
 * Recover province/city from a legacy free-text address without changing
 * the stored text. Returns null when the old address names neither, so
 * callers can keep the legacy value untouched instead of guessing.
 */
export function parseIranProvinceCity(
  text: unknown,
): { province: string; city: string } | null {
  const haystack = ` ${normalizeIranPlace(text).replace(/[،,؛;|/\\-]/g, ' ')} `;
  const contains = (name: string) =>
    haystack.includes(` ${normalizeIranPlace(name)} `) ||
    haystack.includes(` ${normalizeIranPlace(name)}،`);
  let best: { province: string; city: string; score: number } | null = null;
  for (const province of IRAN_PROVINCES) {
    const provinceHit = contains(province);
    for (const city of IRAN_PROVINCE_CITIES[province]) {
      if (!contains(city)) continue;
      // A named province wins; otherwise the longest city name wins so
      // e.g. «بندر انزلی» is not shadowed by a shorter place name.
      const score = (provinceHit ? 1000 : 0) + city.length;
      if (!best || score > best.score) best = { province, city, score };
    }
  }
  return best ? { province: best.province, city: best.city } : null;
}

/** Persian/Arabic digits to English; anything else is dropped. */
export function normalizePostalCode(value: unknown): string {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^0-9]/g, '');
}

/** Optional, but when present an Iranian postal code is exactly 10 digits. */
export function isValidPostalCode(value: unknown): boolean {
  const code = normalizePostalCode(value);
  return code === '' || /^\d{10}$/.test(code);
}

/**
 * One readable delivery address from the structured fields. The country
 * is never written: every address this site serves is inside Iran.
 */
export function composeIranAddress(input: {
  province?: unknown;
  city?: unknown;
  address?: unknown;
  postalCode?: unknown;
}): string {
  const province = canonicalIranProvince(input.province) ?? '';
  const city = province ? canonicalIranCity(province, input.city) ?? '' : '';
  let street = String(input.address ?? '').trim();
  // Drop leading province/city segments already inside the street text
  // («فارس، شیراز، معالی‌آباد…») so they are named exactly once.
  for (let i = 0; i < 2; i += 1) {
    const segments = street.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
    if (segments.length < 2) break;
    const head = normalizeIranPlace(segments[0]);
    if (head !== normalizeIranPlace(province) && head !== normalizeIranPlace(city)) break;
    street = segments.slice(1).join('، ');
  }
  const postal = normalizePostalCode(input.postalCode);
  const parts: string[] = [];
  for (const part of [province, city, street]) {
    if (part && !parts.some((p) => normalizeIranPlace(p) === normalizeIranPlace(part))) {
      parts.push(part);
    }
  }
  let composed = parts.join('، ');
  if (postal && !composed.includes(postal)) {
    composed = composed ? `${composed} — کد پستی ${postal}` : `کد پستی ${postal}`;
  }
  return composed.slice(0, 500);
}
