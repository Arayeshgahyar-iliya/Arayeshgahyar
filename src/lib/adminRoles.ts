export interface AdminRolePreset {
  id: 'store_manager' | 'salons_manager' | 'support_manager' | 'finance_manager' | 'executive_manager' | 'custom';
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  permissions: string[];
}

export interface PermissionGroup {
  id: string;
  title: string;
  icon: string;
  permissions: string[];
}

export const PERM_LABELS: Record<string, string> = {
  'salons.view': 'مشاهده آرایشگاه‌ها و پرونده همکاران',
  'salons.create': 'ایجاد آرایشگاه جدید',
  'salons.edit': 'ویرایش مشخصات، موقعیت نقشه و ساعات کاری سالن',
  'salons.archive': 'بایگانی و بازگردانی آرایشگاه‌ها',
  'salons.verify': 'اعطا و مدیریت نشان تایید طلایی سالن',
  'salons.manage': 'مدیریت جامع سالن‌ها و مدارک همکار',
  'barbers.assign': 'انتصاب کاربر ثبت‌نام‌شده به عنوان آرایشگر یا مدیر سالن',
  'barbers.manage': 'مدیریت لیست آرایشگران و اعضای سالن',
  'appointments.view': 'مشاهده فهرست نوبت‌ها',
  'appointments.manage': 'تغییر وضعیت و مدیریت نوبت‌ها',
  'products.view': 'مشاهده محصولات فروشگاه',
  'products.create': 'افزودن محصول جدید',
  'products.edit': 'ویرایش قیمت، تخفیف، موجودی و کمیسیون',
  'products.delete': 'حذف محصول',
  'orders.view': 'مشاهده سفارش‌های فروشگاه',
  'orders.manage': 'تغییر وضعیت، کد رهگیری و پیگیری سفارش‌ها',
  'customers.manage': 'مدیریت پرونده مشتریان و محدودیت حساب',
  'reviews.moderate': 'تأیید و مدیریت نظرات',
  'complaints.manage': 'رسیدگی به شکایات و پیام‌های تماس',
  'notifications.send': 'ارسال اعلان برای کاربران',
  'reports.view': 'مشاهده داشبورد و گزارش‌های آماری',
  'audit.view': 'مشاهده گزارش رویدادها و ممیزی امنیتی',
  'commissions.manage': 'تنظیم نرخ کمیسیون و تسویه فروش',
  'discounts.manage': 'ساخت و مدیریت کدهای تخفیف و جشنواره‌های مناسبتی',
  'flags.manage': 'کنترل کلیدهای امکانات سایت',
  'pages.manage': 'تنظیم وضعیت دسترسی صفحات سایت',
  'integrations.manage': 'مدیریت اتصال سرویس‌های خارجی',
  'settings.manage': 'تنظیمات عمومی سایت (ظاهر سایت فقط دست مالک است)',
  'users.manage': 'مدیریت وضعیت فعال/غیرفعال کاربران',
  'seo.manage': 'مدیریت سئو: متا، مقاله، نقشه سایت و داده ساخت‌یافته',
};

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'salons',
    title: 'آرایشگاه‌ها و آرایشگران',
    icon: 'storefront',
    permissions: [
      'salons.view',
      'salons.create',
      'salons.edit',
      'salons.archive',
      'salons.verify',
      'salons.manage',
      'barbers.assign',
      'barbers.manage',
      'appointments.view',
      'appointments.manage',
      'reviews.moderate',
    ],
  },
  {
    id: 'store',
    title: 'فروشگاه و سفارش‌ها',
    icon: 'shopping_bag',
    permissions: [
      'products.view',
      'products.create',
      'products.edit',
      'products.delete',
      'orders.view',
      'orders.manage',
      'commissions.manage',
      'discounts.manage',
    ],
  },
  {
    id: 'support',
    title: 'مشتریان، پشتیبانی و اعلان‌ها',
    icon: 'support_agent',
    permissions: [
      'customers.manage',
      'users.manage',
      'complaints.manage',
      'notifications.send',
    ],
  },
  {
    id: 'system',
    title: 'گزارش‌ها، صفحات و تنظیمات',
    icon: 'analytics',
    permissions: [
      'reports.view',
      'audit.view',
      'pages.manage',
      'flags.manage',
      'settings.manage',
      'integrations.manage',
      'seo.manage',
    ],
  },
];

export const ADMIN_ROLE_PRESETS: AdminRolePreset[] = [
  {
    id: 'store_manager',
    label: 'مدیر فروشگاه و محصولات',
    shortLabel: 'مدیر فروشگاه',
    description: 'افزودن و ویرایش کالاها، قیمت‌گذاری، تخفیف، موجودی و پیگیری سفارش‌ها',
    icon: 'shopping_bag',
    permissions: [
      'products.view',
      'products.create',
      'products.edit',
      'products.delete',
      'orders.view',
      'orders.manage',
      'discounts.manage',
      'reports.view',
    ],
  },
  {
    id: 'salons_manager',
    label: 'مدیر سالن‌ها و انتصاب آرایشگر',
    shortLabel: 'مدیر سالن‌ها',
    description: 'ساخت و ویرایش آرایشگاه‌ها، انتصاب آرایشگر، بررسی مدارک، نوبت‌دهی و تأیید نظرات',
    icon: 'storefront',
    permissions: [
      'salons.view',
      'salons.create',
      'salons.edit',
      'salons.archive',
      'salons.verify',
      'salons.manage',
      'barbers.assign',
      'barbers.manage',
      'appointments.view',
      'appointments.manage',
      'reviews.moderate',
      'reports.view',
    ],
  },
  {
    id: 'support_manager',
    label: 'مدیر پشتیبانی و شکایات',
    shortLabel: 'مدیر پشتیبانی',
    description: 'رسیدگی به شکایات، پیام‌های تماس، نظرات، مدیریت مشتریان و ارسال اعلان',
    icon: 'support_agent',
    permissions: [
      'complaints.manage',
      'reviews.moderate',
      'orders.view',
      'appointments.view',
      'appointments.manage',
      'customers.manage',
      'notifications.send',
    ],
  },
  {
    id: 'finance_manager',
    label: 'مدیر مالی و گزارش‌ها',
    shortLabel: 'مدیر مالی',
    description: 'نظارت بر فروش، سهم پلتفرم، کمیسیون‌ها، ممیزی و وضعیت سفارش‌ها',
    icon: 'account_balance',
    permissions: [
      'reports.view',
      'audit.view',
      'orders.view',
      'products.view',
      'salons.view',
      'commissions.manage',
      'discounts.manage',
    ],
  },
  {
    id: 'executive_manager',
    label: 'مدیر اجرایی کامل',
    shortLabel: 'مدیر کل اجرایی',
    description: 'مدیر کل اجرایی: دسترسی گسترده به بخش‌های مدیریتی مجاز، اما نه پنل مالک و نه ظاهر سایت و تنظیمات حساس که فقط دست مالک است',
    icon: 'admin_panel_settings',
    permissions: Object.keys(PERM_LABELS),
  },
  {
    id: 'custom',
    label: 'نقش سفارشی',
    shortLabel: 'دسترسی سفارشی',
    description: 'انتخاب و تنظیم دستی مجوزها مطابق نیاز شما',
    icon: 'tune',
    permissions: [],
  },
];

export function detectAdminPreset(permissions: string[], availablePerms: string[]): AdminRolePreset {
  const permSet = new Set(permissions);
  for (const preset of ADMIN_ROLE_PRESETS) {
    if (preset.id === 'custom') continue;
    const targetPerms =
      preset.id === 'executive_manager'
        ? availablePerms
        : preset.permissions.filter((p) => availablePerms.includes(p));
    if (targetPerms.length > 0 && targetPerms.length === permSet.size && targetPerms.every((p) => permSet.has(p))) {
      return preset;
    }
  }
  return ADMIN_ROLE_PRESETS[ADMIN_ROLE_PRESETS.length - 1];
}
