import type { PanelToolItem } from './panelToolSearch';
import { PORTAL_ROUTES } from './routes';

/**
 * Panel navigation data (pure, no React) so search ranking and receipt
 * destinations are unit-testable against the exact items panels render.
 * Section ids stay stable so existing links/bookmarks keep working.
 */

export type OwnerSectionId =
  | 'overview'
  | 'admins'
  | 'supervision'
  | 'partners'
  | 'barbers'
  | 'store'
  | 'discounts'
  | 'orders'
  | 'support'
  | 'users'
  | 'appearance'
  | 'pages'
  | 'flags'
  | 'integrations'
  | 'ledger'
  | 'audit'
  | 'seo';

export type OwnerNavCategory =
  | 'overview'
  | 'operations'
  | 'commerce'
  | 'support'
  | 'security'
  | 'system';

// Logical grouping: daily work first, money with commerce, settings last.
// Section ids stay stable so existing links/bookmarks keep working.
export const OWNER_NAV_GROUPS: { id: OwnerNavCategory; title: string }[] = [
  { id: 'overview', title: 'نمای کلی' },
  { id: 'operations', title: 'سالن‌ها و همکاری' },
  { id: 'commerce', title: 'فروشگاه، سفارش و مالی' },
  { id: 'support', title: 'پشتیبانی مشتریان' },
  { id: 'security', title: 'کاربران و امنیت' },
  { id: 'system', title: 'محتوا و تنظیمات سایت' },
];

export const OWNER_NAV: {
  id: OwnerSectionId;
  category: OwnerNavCategory;
  label: string;
  shortLabel: string;
  icon: string;
}[] = [
  { id: 'overview', category: 'overview', label: '📊 نمای کلی و کارهای امروز', shortLabel: 'نمای کلی', icon: 'shield_person' },
  { id: 'supervision', category: 'operations', label: '💈 سالن‌ها', shortLabel: 'سالن‌ها', icon: 'storefront' },
  { id: 'partners', category: 'operations', label: '🤝 درخواست‌های همکاری', shortLabel: 'همکاری', icon: 'verified_user' },
  { id: 'barbers', category: 'operations', label: '✂️ آرایشگران', shortLabel: 'آرایشگران', icon: 'content_cut' },
  { id: 'store', category: 'commerce', label: '🛍️ محصولات فروشگاه', shortLabel: 'محصولات', icon: 'shopping_bag' },
  { id: 'discounts', category: 'commerce', label: '🎟️ کدهای تخفیف', shortLabel: 'کد تخفیف', icon: 'redeem' },
  { id: 'orders', category: 'commerce', label: '📦 سفارش‌ها و ارسال', shortLabel: 'سفارش‌ها', icon: 'local_shipping' },
  { id: 'ledger', category: 'commerce', label: '💰 مالی و کمیسیون', shortLabel: 'مالی و کمیسیون', icon: 'account_balance' },
  { id: 'integrations', category: 'commerce', label: '💳 درگاه پرداخت و سرویس‌ها', shortLabel: 'درگاه پرداخت', icon: 'hub' },
  { id: 'support', category: 'support', label: '💬 شکایات، پیام‌ها و نظرات', shortLabel: 'شکایات و پیام‌ها', icon: 'support_agent' },
  { id: 'users', category: 'security', label: '👥 کاربران و بازیابی حساب', shortLabel: 'کاربران', icon: 'manage_accounts' },
  { id: 'admins', category: 'security', label: '🛡️ مدیران و دسترسی‌ها', shortLabel: 'مدیران', icon: 'admin_panel_settings' },
  { id: 'audit', category: 'security', label: '🧾 گزارش فعالیت و امنیت', shortLabel: 'گزارش فعالیت‌ها', icon: 'history' },
  { id: 'appearance', category: 'system', label: '🎨 ظاهر و لینک‌های سایت', shortLabel: 'ظاهر سایت', icon: 'palette' },
  { id: 'pages', category: 'system', label: '🌐 صفحات سایت', shortLabel: 'صفحات سایت', icon: 'web_asset' },
  { id: 'flags', category: 'system', label: '⚙️ امکانات سایت', shortLabel: 'امکانات سایت', icon: 'toggle_on' },
  { id: 'seo', category: 'system', label: '🔎 مدیریت سئو', shortLabel: 'سئو', icon: 'travel_explore' },
];

// Synonyms so the owner finds a tool with their own words.
export const OWNER_TOOL_KEYWORDS: Record<OwnerSectionId, string> = {
  overview: 'داشبورد آمار امروز خلاصه وضعیت کارهای امروز',
  supervision: 'سالن آرایشگاه تایید تعلیق بایگانی نشان تایید',
  partners: 'درخواست همکاری ثبت سالن همکار تایید سالن جدید',
  barbers: 'آرایشگر استادکار فهرست آرایشگران',
  store: 'محصول کالا موجودی قیمت دسته بندی فروشگاه عکس محصول',
  discounts: 'کد تخفیف مناسبت یلدا نوروز جشنواره کوپن تخفیف درصدی مبلغ ثابت',
  orders: 'سفارش ارسال پیک پیگیری خرید تحویل مرسوله مدیر ربات مالک ربات پشتیبان ربات',
  ledger: 'مالی کمیسیون تسویه درآمد دفتر حساب پول',
  integrations: 'درگاه زرین پال زیبال تلگرام ربات ایمیل پیامک سرویس اتصال تنظیمات حساس مالک',
  support: 'شکایت پیام تماس نظر پشتیبانی تیکت مشتری',
  users: 'کاربر مشتری بازیابی رمز حساب ایمیل موبایل',
  admins: 'مدیر مدیر کل دسترسی نقش اجازه کارمند پشتیبان مالک',
  audit: 'گزارش فعالیت امنیت لاگ تاریخچه رخداد',
  appearance: 'ظاهر سایت لوگو لینک رنگ تم نور زرد شبکه اجتماعی تلگرام اینستاگرام بله ایتا روبیکا فقط مالک',
  pages: 'صفحه محتوا قوانین درباره تماس',
  flags: 'امکانات قابلیت روشن خاموش فعال غیرفعال فروشگاه ربات',
  seo: 'سئو متا عنوان توضیح کلمه کلیدی مقاله نقشه سایت ایندکس گوگل داده ساخت یافته پیوند داخلی عکس alt هوش مصنوعی',
};

export type AdminSectionId =
  | 'overview'
  | 'salons'
  | 'barbers'
  | 'partners'
  | 'bookings'
  | 'orders'
  | 'store'
  | 'discounts'
  | 'complaints'
  | 'messages'
  | 'users'
  | 'reports'
  | 'content'
  | 'pages'
  | 'seo';

export const ADMIN_NAV: { id: AdminSectionId; label: string; icon: string; perm: string }[] = [
  { id: 'overview', label: '📊 نمای کلی و کارهای امروز', icon: 'dashboard', perm: 'reports.view' },
  { id: 'salons', label: '💈 سالن‌ها', icon: 'storefront', perm: 'salons.manage' },
  { id: 'barbers', label: '✂️ آرایشگران', icon: 'content_cut', perm: 'barbers.assign' },
  { id: 'partners', label: '🤝 درخواست‌های همکاری', icon: 'verified_user', perm: 'salons.manage' },
  { id: 'bookings', label: '📅 نوبت‌ها', icon: 'calendar_month', perm: 'appointments.manage' },
  { id: 'orders', label: '📦 سفارش‌ها و ارسال', icon: 'local_shipping', perm: 'orders.manage' },
  { id: 'store', label: '🛍️ محصولات فروشگاه', icon: 'shopping_bag', perm: 'products.edit' },
  { id: 'discounts', label: '🎟️ کدهای تخفیف', icon: 'redeem', perm: 'discounts.manage' },
  { id: 'reports', label: '📈 آمار محله‌ها و مالی', icon: 'bar_chart', perm: 'reports.view' },
  { id: 'users', label: '👥 کاربران', icon: 'group', perm: 'users.manage' },
  { id: 'complaints', label: '⚖️ شکایات و نظرات', icon: 'gavel', perm: 'complaints.manage' },
  { id: 'messages', label: '✉️ پیام‌های تماس', icon: 'mail', perm: 'complaints.manage' },
  { id: 'content', label: '📣 ارسال اعلان', icon: 'campaign', perm: 'notifications.send' },
  { id: 'pages', label: '🌐 صفحات سایت', icon: 'web_asset', perm: 'settings.manage' },
  { id: 'seo', label: '🔎 مدیریت سئو', icon: 'travel_explore', perm: 'seo.manage' },
];

// Logical grouping: daily queues first, settings last. Empty groups are
// hidden automatically when the admin's permissions do not cover them.
export const ADMIN_NAV_GROUPS: { title: string; ids: AdminSectionId[] }[] = [
  { title: 'نمای کلی و گزارش', ids: ['overview', 'reports'] },
  { title: 'سالن‌ها و نوبت‌ها', ids: ['bookings', 'salons', 'partners', 'barbers'] },
  { title: 'فروشگاه و سفارش', ids: ['orders', 'store', 'discounts'] },
  { title: 'کاربران و پشتیبانی', ids: ['complaints', 'messages', 'users'] },
  { title: 'محتوا و تنظیمات', ids: ['content', 'pages', 'seo'] },
];

// Synonyms so staff find a tool with their own words.
export const ADMIN_TOOL_KEYWORDS: Record<AdminSectionId, string> = {
  overview: 'داشبورد آمار امروز خلاصه کارهای امروز',
  salons: 'سالن آرایشگاه تایید تعلیق بایگانی نشان تایید محله',
  barbers: 'آرایشگر استادکار فهرست آرایشگران',
  partners: 'درخواست همکاری ثبت سالن همکار تایید سالن جدید',
  bookings: 'نوبت رزرو تقویم قرار مشتری',
  orders: 'سفارش ارسال پیک پیگیری خرید تحویل مرسوله',
  store: 'محصول کالا موجودی قیمت دسته بندی فروشگاه عکس محصول',
  discounts: 'کد تخفیف مناسبت یلدا نوروز جشنواره کوپن تخفیف درصدی مبلغ ثابت',
  reports: 'آمار مالی محله گزارش درآمد کمیسیون',
  users: 'کاربر مشتری بازیابی رمز حساب ایمیل موبایل',
  complaints: 'شکایت نظر امتیاز اعتراض پشتیبانی',
  messages: 'پیام تماس ایمیل صندوق ورودی',
  content: 'اعلان اطلاع رسانی پیام همگانی نوتیفیکیشن',
  pages: 'صفحه محتوا قوانین درباره تماس',
  seo: 'سئو متا عنوان توضیح کلمه کلیدی مقاله نقشه سایت ایندکس گوگل داده ساخت یافته پیوند داخلی عکس alt هوش مصنوعی',
};

/** Receipt queue tool: payment words land here first, on the receipts tab. */
export const RECEIPTS_TOOL: Omit<PanelToolItem, 'group' | 'to'> = {
  id: 'orders-receipts',
  label: '💳 پرداخت کارت‌به‌کارت و رسیدها',
  icon: 'receipt_long',
  keywords:
    'کارت به کارت کارت‌به‌کارت كارت به كارت کارتبهکارت رسید رسيد پرداخت واریز فیش تراکنش شماره کارت صاحب کارت کارت بانکی صف رسیدها بررسی رسید',
};

export function buildOwnerToolItems(): PanelToolItem[] {
  const items: PanelToolItem[] = [];
  for (const item of OWNER_NAV) {
    items.push({
      id: item.id,
      label: item.label,
      group: OWNER_NAV_GROUPS.find((g) => g.id === item.category)?.title ?? '',
      icon: item.icon,
      keywords: OWNER_TOOL_KEYWORDS[item.id],
      to: item.id === 'overview' ? PORTAL_ROUTES.owner : `${PORTAL_ROUTES.owner}/${item.id}`,
    });
    if (item.id === 'orders') {
      items.push({
        ...RECEIPTS_TOOL,
        group: OWNER_NAV_GROUPS.find((g) => g.id === item.category)?.title ?? '',
        to: `${PORTAL_ROUTES.owner}/orders?tab=receipts`,
      });
      items.push({
        id: 'bot-managers',
        label: '🛡️ مدیر ربات تلگرام',
        group: OWNER_NAV_GROUPS.find((g) => g.id === item.category)?.title ?? '',
        icon: 'admin_panel_settings',
        keywords: 'مدیر ربات مالک ربات پشتیبان ربات دسترسی محدود دعوت مدیر تلگرام',
        to: `${PORTAL_ROUTES.owner}/orders?tab=receipts`,
      });
    }
  }
  return items;
}

/** Only sections the admin may see are passed in; receipts needs orders. */
export function buildAdminToolItems(
  visibleNav: { id: AdminSectionId; label: string; icon: string }[]
): PanelToolItem[] {
  const items: PanelToolItem[] = [];
  for (const item of visibleNav) {
    items.push({
      id: item.id,
      label: item.label,
      group: ADMIN_NAV_GROUPS.find((g) => g.ids.includes(item.id))?.title ?? '',
      icon: item.icon,
      keywords: ADMIN_TOOL_KEYWORDS[item.id],
      to: item.id === 'overview' ? PORTAL_ROUTES.admin : `${PORTAL_ROUTES.admin}/${item.id}`,
    });
    if (item.id === 'orders') {
      items.push({
        ...RECEIPTS_TOOL,
        group: ADMIN_NAV_GROUPS.find((g) => g.ids.includes(item.id))?.title ?? '',
        to: `${PORTAL_ROUTES.admin}/orders?tab=receipts`,
      });
    }
  }
  return items;
}
