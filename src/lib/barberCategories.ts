export type BarberCategoryId =
  | 'haircut'
  | 'beard'
  | 'groom'
  | 'color'
  | 'keratin'
  | 'skin'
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
    keywords: ['پوست', 'فیشیال', 'پاکسازی', 'ماسک', 'ابرو', 'مژه', 'ناخن', 'مانیکور', 'پدیکور'],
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
    'skin',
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
