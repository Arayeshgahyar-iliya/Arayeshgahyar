export type PanelTab =
  | 'appointments'
  | 'slots'
  | 'team'
  | 'services'
  | 'products'
  | 'orders'
  | 'reviews'
  | 'analytics'
  | 'profile'
  | 'verification';

export interface TabItem {
  id: PanelTab;
  label: string;
  mobileLabel: string;
  icon: string;
  group: string;
  managerOnly?: boolean;
}

// Logical grouping: daily work, store, salon setup, reports. Ids unchanged.
export const TAB_GROUPS = ['کار روزانه', 'فروشگاه سالن', 'سالن و تیم', 'گزارش'] as const;

export const ALL_TABS: TabItem[] = [
  { id: 'appointments', label: '🗓️ نوبت‌ها', mobileLabel: 'نوبت‌ها', icon: 'calendar_today', group: 'کار روزانه' },
  { id: 'slots', label: '🕐 بازه‌های رزرو', mobileLabel: 'بازه‌ها', icon: 'schedule', group: 'کار روزانه' },
  { id: 'reviews', label: '⭐ نظرات و شکایات', mobileLabel: 'نظرات', icon: 'star', group: 'کار روزانه' },
  { id: 'products', label: '🧴 کالاهای سالن', mobileLabel: 'کالاها', icon: 'inventory_2', group: 'فروشگاه سالن', managerOnly: true },
  { id: 'orders', label: '📦 سفارش‌ها', mobileLabel: 'سفارش‌ها', icon: 'local_shipping', group: 'فروشگاه سالن', managerOnly: true },
  { id: 'team', label: '👥 تیم سالن', mobileLabel: 'تیم', icon: 'group', group: 'سالن و تیم', managerOnly: true },
  { id: 'services', label: '✂️ خدمات و قیمت‌ها', mobileLabel: 'خدمات', icon: 'content_cut', group: 'سالن و تیم', managerOnly: true },
  { id: 'profile', label: '👤 پروفایل و ساعت کاری', mobileLabel: 'پروفایل', icon: 'storefront', group: 'سالن و تیم', managerOnly: true },
  { id: 'verification', label: '✅ تأیید و نشان سالن', mobileLabel: 'تأیید', icon: 'verified_user', group: 'سالن و تیم', managerOnly: true },
  { id: 'analytics', label: '📈 آمار سالن', mobileLabel: 'آمار', icon: 'bar_chart', group: 'گزارش' },
];

// Synonyms so salon staff find a tool with their own words.
export const BARBER_TOOL_KEYWORDS: Record<PanelTab, string> = {
  appointments: 'نوبت رزرو مشتری امروز قرار تقویم',
  slots: 'بازه زمان ساعت خالی تقویم شیفت برنامه',
  reviews: 'نظر شکایت امتیاز پاسخ مشتری',
  products: 'کالا محصول موجودی قیمت فروشگاه',
  orders: 'سفارش ارسال رسید پرداخت کارت به کارت کارت‌به‌کارت واریز پیگیری خرید',
  team: 'تیم آرایشگر همکار عضو استادکار',
  services: 'خدمت قیمت تعرفه اصلاح فید ریش',
  profile: 'پروفایل ساعت کاری آدرس عکس لوگو توضیحات سالن',
  verification: 'تایید نشان اعتماد مدرک مجوز نشان تایید',
  analytics: 'آمار گزارش درآمد فروش عملکرد',
};

export const WEEKDAYS_FA = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
];

export const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
};

export const APPT_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  upcoming: 'پیش‌رو',
  completed: 'انجام‌شده',
  rejected: 'ردشده',
  canceled: 'لغوشده',
};

export interface EditableProductDraft {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: string;
  discountPrice: string;
  stockQty: string;
  description: string;
  isActive: boolean;
  coverUrl?: string;
}

export interface WorkingHourDraft {
  weekday: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}
