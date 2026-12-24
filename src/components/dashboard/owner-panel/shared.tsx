import React, { Suspense, lazy, useMemo } from 'react';
import type { AdminSalonDetailModal as AdminSalonDetailModalType } from '../admin/AdminSalonDetailModal';
import type { StoreManagementPanel as StoreManagementPanelType } from '../admin/StoreManagementPanel';
import { LoadingState } from '../../ui';
import type { SiteAppearanceManager as SiteAppearanceManagerType } from '../../SiteAppearanceManager';
import { toFaDigits } from '../../../data/mockData';
import {
  ADMIN_ROLE_PRESETS,
  detectAdminPreset,
  PERMISSION_GROUPS,
  PERM_LABELS,
  type AdminRolePreset,
} from '../../../lib/adminRoles';

// Heavy sub-panels load on first open, not with the panel shell.
const StoreManagementPanelLazy = lazy(() =>
  import('../admin/StoreManagementPanel').then((m) => ({
    default: m.StoreManagementPanel,
  }))
);
export function StoreManagementPanel(props: React.ComponentProps<typeof StoreManagementPanelType>) {
  return (
    <Suspense fallback={<LoadingState />}>
      <StoreManagementPanelLazy {...props} />
    </Suspense>
  );
}
const SiteAppearanceManagerLazy = lazy(() =>
  import('../../SiteAppearanceManager').then((m) => ({ default: m.SiteAppearanceManager }))
);
export function SiteAppearanceManager(props: React.ComponentProps<typeof SiteAppearanceManagerType>) {
  return (
    <Suspense fallback={<LoadingState />}>
      <SiteAppearanceManagerLazy {...props} />
    </Suspense>
  );
}
const AdminSalonDetailModalLazy = lazy(() =>
  import('../admin/AdminSalonDetailModal').then((m) => ({
    default: m.AdminSalonDetailModal,
  }))
);
export function AdminSalonDetailModal(props: React.ComponentProps<typeof AdminSalonDetailModalType>) {
  return (
    <Suspense fallback={null}>
      <AdminSalonDetailModalLazy {...props} />
    </Suspense>
  );
}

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
  store: 'محصول کالا موجودی قیمت دسته بندی رسید کارت به کارت کارت‌به‌کارت پرداخت واریز فروشگاه',
  discounts: 'کد تخفیف مناسبت یلدا نوروز جشنواره کوپن تخفیف درصدی مبلغ ثابت',
  orders: 'سفارش ارسال پیک رسید پرداخت کارت به کارت کارت‌به‌کارت كارت به كارت واریز فیش شماره کارت صاحب کارت پیگیری خرید',
  ledger: 'مالی کمیسیون تسویه درآمد دفتر حساب پول',
  integrations: 'درگاه پرداخت کارت به کارت زرین پال زیبال تلگرام ربات ایمیل پیامک سرویس اتصال تنظیمات حساس مالک',
  support: 'شکایت پیام تماس نظر پشتیبانی تیکت مشتری',
  users: 'کاربر مشتری بازیابی رمز حساب ایمیل موبایل',
  admins: 'مدیر مدیر کل دسترسی نقش اجازه کارمند پشتیبان مالک',
  audit: 'گزارش فعالیت امنیت لاگ تاریخچه رخداد',
  appearance: 'ظاهر سایت لوگو لینک رنگ تم نور زرد شبکه اجتماعی تلگرام اینستاگرام بله ایتا روبیکا فقط مالک',
  pages: 'صفحه محتوا قوانین درباره تماس',
  flags: 'امکانات قابلیت روشن خاموش فعال غیرفعال فروشگاه ربات',
  seo: 'سئو متا عنوان توضیح کلمه کلیدی مقاله نقشه سایت ایندکس گوگل داده ساخت یافته پیوند داخلی عکس alt هوش مصنوعی',
};

export const ROLE_LABELS_FA: Record<string, string> = {
  owner: 'مالک اصلی',
  admin: 'مدیر',
  barber: 'آرایشگر همکار',
  customer: 'مشتری',
  system: 'سیستم',
  anonymous: 'ناشناس',
};

export const SALON_STATUS_FA: Record<string, string> = {
  active: 'تأییدشده و فعال',
  approved: 'تأییدشده و فعال',
  pending: 'در انتظار تأیید',
  suspended: 'معلق‌شده',
  rejected: 'ردشده',
};

export const ORDER_STAGE_FA: Record<string, string> = {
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
  canceled: 'لغوشده',
  cancelled: 'لغوشده',
  rejected: 'ردشده',
};

export interface PermissionMatrixProps {
  selectedPerms: string[];
  availablePerms: string[];
  onChange: (next: string[]) => void;
}

export function PermissionMatrixEditor({
  selectedPerms,
  availablePerms,
  onChange,
}: PermissionMatrixProps) {
  const activePreset = useMemo(
    () => detectAdminPreset(selectedPerms, availablePerms),
    [selectedPerms, availablePerms]
  );

  const applyPreset = (preset: AdminRolePreset) => {
    if (preset.id === 'custom') return;
    if (preset.id === 'executive_manager') {
      onChange([...availablePerms]);
      return;
    }
    onChange(preset.permissions.filter((p) => availablePerms.includes(p)));
  };

  const togglePerm = (perm: string) => {
    onChange(
      selectedPerms.includes(perm)
        ? selectedPerms.filter((p) => p !== perm)
        : [...selectedPerms, perm]
    );
  };

  const toggleGroup = (groupPerms: string[]) => {
    const valid = groupPerms.filter((p) => availablePerms.includes(p));
    const allSelected = valid.length > 0 && valid.every((p) => selectedPerms.includes(p));
    if (allSelected) {
      onChange(selectedPerms.filter((p) => !valid.includes(p)));
    } else {
      const merged = new Set([...selectedPerms, ...valid]);
      onChange(Array.from(merged));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-label text-label-md text-pearl">
            ۱. انتخاب سریع بخش مدیریتی (مجوزها خودکار انتخاب می‌شوند):
          </span>
          <span className="font-label text-label-sm text-primary tabular-nums">
            {toFaDigits(selectedPerms.length)} از {toFaDigits(availablePerms.length)} مجوز انتخاب‌شده
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {ADMIN_ROLE_PRESETS.map((preset) => {
            const isSelected = activePreset.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`p-3 rounded-xl border text-right flex flex-col gap-1 transition-colors ${
                  isSelected
                    ? 'bg-primary/15 border-primary text-pearl shadow-[0_4px_14px_rgba(25,230,230,0.12)]'
                    : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-pearl">
                    {preset.shortLabel}
                  </span>
                  {isSelected && (
                    <span className="font-label text-label-sm text-primary">
                      انتخاب‌شده
                    </span>
                  )}
                </div>
                <span className="font-body text-body-sm text-on-surface-variant leading-snug">
                  {preset.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-label text-label-md text-pearl">
            ۲. تنظیم جزئی مجوزها (در صورت نیاز کم یا زیاد کنید):
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange([...availablePerms])}
              className="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant text-label-sm text-primary hover:border-primary"
            >
              انتخاب همه
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant text-label-sm text-on-surface-variant hover:border-error hover:text-error"
            >
              پاک کردن همه
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto pl-1">
          {PERMISSION_GROUPS.map((group) => {
            const validPerms = group.permissions.filter((p) => availablePerms.includes(p));
            if (validPerms.length === 0) return null;
            const selectedCount = validPerms.filter((p) => selectedPerms.includes(p)).length;
            const allGroupSelected = selectedCount === validPerms.length;

            return (
              <div
                key={group.id}
                className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-outline-variant/70">
                  <span className="font-label text-label-md text-pearl">
                    {group.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleGroup(validPerms)}
                    className="font-label text-label-sm text-primary hover:underline"
                  >
                    {allGroupSelected ? 'برداشتن تیک‌ها' : 'انتخاب این بخش'}
                  </button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {validPerms.map((perm) => {
                    const checked = selectedPerms.includes(perm);
                    return (
                      <label
                        key={perm}
                        className="inline-flex items-center gap-2 cursor-pointer text-label-sm py-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePerm(perm)}
                          className="w-4 h-4 accent-[#19e6e6] rounded shrink-0"
                        />
                        <span className={checked ? 'text-pearl' : 'text-on-surface-variant'}>
                          {PERM_LABELS[perm] || perm}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
