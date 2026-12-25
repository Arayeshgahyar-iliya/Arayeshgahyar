export type BarberCategoryId =
  | 'haircut'
  | 'beard'
  | 'groom'
  | 'color'
  | 'keratin'
  | 'skin'
  | 'styling'
  | 'brows'
  | 'nails'
  | 'massage'
  | 'kids'
  | 'general';

export interface BarberCategoryMeta {
  id: BarberCategoryId;
  label: string;
  icon: string;
  keywords: string[];
}

export const BARBER_CATEGORIES: BarberCategoryMeta[] = [
  {
    id: 'haircut',
    label: 'اصلاح مو و فید',
    icon: 'content_cut',
    keywords: ['اصلاح', 'کوتاهی', 'فید', 'فیس', 'مدل مو', 'هیرکات', 'استایل', 'سشوار', 'موزر', 'قیچی'],
  },
  {
    id: 'beard',
    label: 'ریش و طراحی صورت',
    icon: 'face_retouching_natural',
    keywords: ['ریش', 'سبیل', 'تیغ', 'صورت', 'آنکادر', 'خط‌اندازی', 'شمع', 'بند'],
  },
  {
    id: 'groom',
    label: 'داماد و گریم تخصصی',
    icon: 'diamond',
    keywords: ['داماد', 'گریم', 'عروس', 'میکاپ', 'شینیون', 'تخصصی مجلس', 'vip'],
  },
  {
    id: 'color',
    label: 'رنگ، مش و هایلایت',
    icon: 'palette',
    keywords: ['رنگ', 'مش', 'هایلایت', 'دکلره', 'بالیاژ', 'آمبره', 'لایت'],
  },
  {
    id: 'keratin',
    label: 'کراتین و احیای مو',
    icon: 'auto_fix_high',
    keywords: ['کراتین', 'پروتئین', 'بوتاکس', 'صافی', 'احیا', 'فر', 'ریباندینگ', 'تراپی'],
  },
  {
    id: 'skin',
    label: 'پوست و فیشیال',
    icon: 'spa',
    keywords: ['پوست', 'فیشیال', 'پاکسازی', 'ماسک صورت', 'جوانسازی', 'لایه‌برداری', 'هیدرودرمی'],
  },
  {
    id: 'styling',
    label: 'سشوار و حالت‌دهی',
    icon: 'brush',
    keywords: ['سشوار', 'حالت‌دهی', 'براشینگ', 'استایلینگ', 'فر موقت', 'بافت مو'],
  },
  {
    id: 'brows',
    label: 'ابرو و مژه',
    icon: 'visibility',
    keywords: ['ابرو', 'مژه', 'لیفت ابرو', 'لمینت', 'اکستنشن مژه'],
  },
  {
    id: 'nails',
    label: 'ناخن و مانیکور',
    icon: 'pan_tool',
    keywords: ['ناخن', 'مانیکور', 'پدیکور', 'ژلیش', 'کاشت ناخن'],
  },
  {
    id: 'massage',
    label: 'ماساژ و ریلکسی',
    icon: 'self_improvement',
    keywords: ['ماساژ', 'ریلکسی', 'اسکراب بدن', 'حمام سنتی'],
  },
  {
    id: 'kids',
    label: 'اصلاح کودک',
    icon: 'child_care',
    keywords: ['کودک', 'بچه', 'نوجوان', 'بچگانه'],
  },
  {
    id: 'general',
    label: 'خدمات عمومی و ترکیبی',
    icon: 'person',
    keywords: [],
  },
];

export const BARBER_CATEGORY_MAP = new Map<BarberCategoryId, BarberCategoryMeta>(
  BARBER_CATEGORIES.map((c) => [c.id, c])
);

export function classifyBarberCategory(specialty: string | null | undefined): BarberCategoryMeta {
  const clean = String(specialty || '').toLowerCase().trim();
  if (!clean) return BARBER_CATEGORY_MAP.get('general')!;

  // Priority order so specialized categories match before generic "اصلاح"
  const priorityOrder: BarberCategoryId[] = [
    'groom',
    'keratin',
    'color',
    'kids',
    'nails',
    'brows',
    'massage',
    'skin',
    'styling',
    'beard',
    'haircut',
  ];

  for (const id of priorityOrder) {
    const meta = BARBER_CATEGORY_MAP.get(id)!;
    if (meta.keywords.some((kw) => clean.includes(kw))) {
      return meta;
    }
  }
  return BARBER_CATEGORY_MAP.get('general')!;
}

export function classifyBarberAllCategories(specialty: string | null | undefined): BarberCategoryId[] {
  const clean = String(specialty || '').toLowerCase().trim();
  if (!clean) return ['general'];

  const matched: BarberCategoryId[] = [];
  for (const meta of BARBER_CATEGORIES) {
    if (meta.id === 'general') continue;
    if (meta.keywords.some((kw) => clean.includes(kw))) {
      matched.push(meta.id);
    }
  }
  return matched.length > 0 ? matched : ['general'];
}

/** Service filter options shown on home + salons. Matching is by
 * keyword inside the salon's real service names, so a salon that
 * named its service freely still appears under the right filter. */
export interface ServiceFilterOption { value: string; label: string; keywords: string[] }
export const SERVICE_FILTER_OPTIONS: ServiceFilterOption[] = [
  { value: 'اصلاح سر', label: 'اصلاح سر', keywords: ['اصلاح سر', 'کوتاهی مو', 'هیرکات', 'اصلاح مو'] },
  { value: 'فید', label: 'فید و سایه', keywords: ['فید', 'سایه'] },
  { value: 'اصلاح ریش', label: 'اصلاح ریش', keywords: ['اصلاح ریش', 'ریش'] },
  { value: 'اصلاح سر و ریش', label: 'اصلاح سر و ریش', keywords: ['سر و ریش'] },
  { value: 'آنکادر', label: 'آنکادر و خط‌اندازی', keywords: ['آنکادر', 'خط‌اندازی', 'خط اندازی'] },
  { value: 'سشوار', label: 'سشوار و حالت‌دهی', keywords: ['سشوار', 'حالت‌دهی', 'براشینگ', 'استایل'] },
  { value: 'رنگ مو', label: 'رنگ مو', keywords: ['رنگ مو', 'رنگ'] },
  { value: 'مش و هایلایت', label: 'مش و هایلایت', keywords: ['مش', 'هایلایت', 'لایت'] },
  { value: 'دکلره و بالیاژ', label: 'دکلره و بالیاژ', keywords: ['دکلره', 'بالیاژ', 'آمبره'] },
  { value: 'کراتین', label: 'کراتین و صافی', keywords: ['کراتین', 'صافی', 'ریباندینگ'] },
  { value: 'احیای مو', label: 'احیا و تراپی مو', keywords: ['احیا', 'تراپی', 'پروتئین', 'بوتاکس مو', 'ماسک مو'] },
  { value: 'پاکسازی پوست', label: 'پاکسازی پوست', keywords: ['پاکسازی', 'پوست'] },
  { value: 'فیشیال', label: 'فیشیال و جوانسازی', keywords: ['فیشیال', 'جوانسازی', 'هیدرودرمی'] },
  { value: 'ابرو و مژه', label: 'ابرو و مژه', keywords: ['ابرو', 'مژه'] },
  { value: 'ناخن', label: 'ناخن و مانیکور', keywords: ['ناخن', 'مانیکور', 'پدیکور', 'ژلیش'] },
  { value: 'گریم داماد', label: 'گریم داماد', keywords: ['داماد', 'گریم'] },
  { value: 'میکاپ و شینیون', label: 'میکاپ و شینیون', keywords: ['میکاپ', 'شینیون', 'عروس'] },
  { value: 'اصلاح کودک', label: 'اصلاح کودک', keywords: ['کودک', 'بچگانه', 'نوجوان'] },
  { value: 'ماساژ', label: 'ماساژ و ریلکسی', keywords: ['ماساژ', 'ریلکسی'] },
  { value: 'شست‌وشوی مو', label: 'شست‌وشو و ماسک مو', keywords: ['شست‌وشو', 'شستشو', 'ماسک مو'] },
];

export function matchesServiceFilter(serviceName: string | null | undefined, filter: string): boolean {
  if (!filter || filter === 'all') return true;
  const name = String(serviceName || '').trim();
  if (!name) return false;
  if (name === filter) return true;
  const option = SERVICE_FILTER_OPTIONS.find((o) => o.value === filter);
  const keywords = option ? option.keywords : [filter];
  return keywords.some((kw) => name.includes(kw));
}
