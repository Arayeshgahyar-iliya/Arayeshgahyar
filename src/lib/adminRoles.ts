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
  'products.view': 'مشاهده محصولات',
  'products.create': 'افزودن محصول',
  'products.edit': 'ویرایش قیمت، موجودی و کمیسیون',
  'products.delete': 'حذف محصول',
  'orders.view': 'مشاهده سفارش‌ها',
  'orders.manage': 'تغییر وضعیت و پیگیری سفارش‌ها',
  'reviews.moderate': 'تأیید و مدیریت نظرات',
  'salons.manage': 'مدیریت سالن‌ها و مدارک همکار',
  'appointments.manage': 'مدیریت نوبت‌ها',
  'complaints.manage': 'رسیدگی به شکایات و پیام‌ها',
  'notifications.send': 'ارسال اعلان برای کاربران',
  'reports.view': 'مشاهده داشبورد و گزارش‌های کل',
  'integrations.manage': 'مدیریت اتصال سرویس‌ها',
  'settings.manage': 'تنظیمات و لینک‌های سایت',
  'users.manage': 'مدیریت وضعیت کاربران',
};

export const PERMISSION_GROUPS: PermissionGroup[] = [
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
    ],
  },
  {
    id: 'salons',
    title: 'آرایشگاه‌ها و نوبت‌دهی',
    icon: 'storefront',
    permissions: ['salons.manage', 'appointments.manage', 'reviews.moderate'],
  },
  {
    id: 'support',
    title: 'پشتیبانی، کاربران و اعلان‌ها',
    icon: 'support_agent',
    permissions: ['complaints.manage', 'notifications.send', 'users.manage'],
  },
  {
    id: 'system',
    title: 'گزارش‌ها، تنظیمات و اتصالات',
    icon: 'analytics',
    permissions: ['reports.view', 'settings.manage', 'integrations.manage'],
  },
];

export const ADMIN_ROLE_PRESETS: AdminRolePreset[] = [
  {
    id: 'store_manager',
    label: 'مدیر فروشگاه و محصولات',
    shortLabel: 'مدیر فروشگاه',
    description: 'افزودن و ویرایش کالاها، قیمت‌گذاری، موجودی و پیگیری سفارش‌ها',
    icon: 'shopping_bag',
    permissions: [
      'products.view',
      'products.create',
      'products.edit',
      'products.delete',
      'orders.view',
      'orders.manage',
      'reports.view',
    ],
  },
  {
    id: 'salons_manager',
    label: 'مدیر سالن‌ها و مدارک همکار',
    shortLabel: 'مدیر سالن‌ها',
    description: 'بررسی درخواست همکاری آرایشگاه‌ها، نوبت‌دهی و تأیید نظرات',
    icon: 'storefront',
    permissions: ['salons.manage', 'appointments.manage', 'reviews.moderate', 'reports.view'],
  },
  {
    id: 'support_manager',
    label: 'مدیر پشتیبانی و شکایات',
    shortLabel: 'مدیر پشتیبانی',
    description: 'رسیدگی به شکایات، پیام‌های تماس، نظرات و ارسال اعلان به کاربران',
    icon: 'support_agent',
    permissions: [
      'complaints.manage',
      'reviews.moderate',
      'orders.view',
      'appointments.manage',
      'notifications.send',
    ],
  },
  {
    id: 'finance_manager',
    label: 'مدیر مالی و گزارش‌ها',
    shortLabel: 'مدیر مالی',
    description: 'نظارت بر فروش، سهم پلتفرم، کمیسیون‌ها و وضعیت سفارش‌ها',
    icon: 'account_balance',
    permissions: ['reports.view', 'orders.view', 'products.view', 'salons.manage'],
  },
  {
    id: 'executive_manager',
    label: 'مدیر اجرایی کامل',
    shortLabel: 'مدیر کل اجرایی',
    description: 'دسترسی کامل به تمامی بخش‌های مدیریتی و عملیاتی سایت',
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
