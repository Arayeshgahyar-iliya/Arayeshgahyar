import React, { Suspense, lazy } from 'react';
import type { AdminSalonDetailModal as AdminSalonDetailModalType } from '../admin/AdminSalonDetailModal';
import type { StoreManagementPanel as StoreManagementPanelType } from '../admin/StoreManagementPanel';
import { LoadingState } from '../../ui';
import type { SalonMapPicker as SalonMapPickerType } from '../../SalonMapPicker';
import type { SiteAppearanceManager as SiteAppearanceManagerType } from '../../SiteAppearanceManager';
import { PORTAL_ROUTES } from '../../../lib/routes';

// Heavy sub-panels load on first open, not with the panel shell
// (store manager, appearance editor, salon modal, Leaflet map picker).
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
const SalonMapPickerLazy = lazy(() =>
  import('../../SalonMapPicker').then((m) => ({ default: m.SalonMapPicker }))
);
export function SalonMapPicker(props: React.ComponentProps<typeof SalonMapPickerType>) {
  return (
    <Suspense fallback={<div className={`ay-skeleton ${props.heightClass ?? 'h-52'}`} aria-hidden="true" />}>
      <SalonMapPickerLazy {...props} />
    </Suspense>
  );
}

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
  | 'settings';

export const ADMIN_NAV: { id: AdminSectionId; label: string; icon: string; perm: string }[] = [
  { id: 'overview', label: 'نمای کلی و کارهای امروز', icon: 'dashboard', perm: 'reports.view' },
  { id: 'salons', label: 'سالن‌ها', icon: 'storefront', perm: 'salons.manage' },
  { id: 'barbers', label: 'آرایشگران', icon: 'content_cut', perm: 'barbers.assign' },
  { id: 'partners', label: 'درخواست‌های همکاری', icon: 'verified_user', perm: 'salons.manage' },
  { id: 'bookings', label: 'نوبت‌ها', icon: 'calendar_month', perm: 'appointments.manage' },
  { id: 'orders', label: 'سفارش‌ها و رسیدها', icon: 'local_shipping', perm: 'orders.manage' },
  { id: 'store', label: 'محصولات فروشگاه', icon: 'shopping_bag', perm: 'products.edit' },
  { id: 'discounts', label: 'کدهای تخفیف', icon: 'redeem', perm: 'discounts.manage' },
  { id: 'reports', label: 'آمار محله‌ها و مالی', icon: 'bar_chart', perm: 'reports.view' },
  { id: 'users', label: 'کاربران', icon: 'group', perm: 'users.manage' },
  { id: 'complaints', label: 'شکایات و نظرات', icon: 'gavel', perm: 'complaints.manage' },
  { id: 'messages', label: 'پیام‌های تماس', icon: 'mail', perm: 'complaints.manage' },
  { id: 'content', label: 'ارسال اعلان', icon: 'campaign', perm: 'notifications.send' },
  { id: 'pages', label: 'صفحات سایت', icon: 'web_asset', perm: 'settings.manage' },
  { id: 'settings', label: 'ظاهر و لینک‌های سایت', icon: 'palette', perm: 'settings.manage' },
];

// Logical grouping: daily queues first, settings last. Empty groups are
// hidden automatically when the admin's permissions do not cover them.
export const ADMIN_NAV_GROUPS: { title: string; ids: AdminSectionId[] }[] = [
  { title: 'نمای کلی و گزارش', ids: ['overview', 'reports'] },
  { title: 'سالن‌ها و نوبت‌ها', ids: ['bookings', 'salons', 'partners', 'barbers'] },
  { title: 'فروشگاه و سفارش', ids: ['orders', 'store', 'discounts'] },
  { title: 'کاربران و پشتیبانی', ids: ['complaints', 'messages', 'users'] },
  { title: 'محتوا و تنظیمات', ids: ['content', 'pages', 'settings'] },
];

// Synonyms so staff find a tool with their own words.
export const ADMIN_TOOL_KEYWORDS: Record<AdminSectionId, string> = {
  overview: 'داشبورد آمار امروز خلاصه کارهای امروز',
  salons: 'سالن آرایشگاه تایید تعلیق بایگانی نشان تایید محله',
  barbers: 'آرایشگر استادکار فهرست آرایشگران',
  partners: 'درخواست همکاری ثبت سالن همکار تایید سالن جدید',
  bookings: 'نوبت رزرو تقویم قرار مشتری',
  orders: 'سفارش ارسال پیک رسید پرداخت کارت به کارت پیگیری خرید',
  store: 'محصول کالا موجودی قیمت دسته بندی فروشگاه',
  discounts: 'کد تخفیف مناسبت یلدا نوروز جشنواره کوپن تخفیف درصدی مبلغ ثابت',
  reports: 'آمار مالی محله گزارش درآمد کمیسیون',
  users: 'کاربر مشتری بازیابی رمز حساب ایمیل موبایل',
  complaints: 'شکایت نظر امتیاز اعتراض پشتیبانی',
  messages: 'پیام تماس ایمیل صندوق ورودی',
  content: 'اعلان اطلاع رسانی پیام همگانی نوتیفیکیشن',
  pages: 'صفحه محتوا قوانین درباره تماس',
  settings: 'ظاهر لوگو لینک رنگ شبکه اجتماعی تلگرام اینستاگرام تنظیمات',
};

export const PUBLIC_SITE_PAGES = [
  { to: '/', label: 'صفحه اصلی', icon: 'home' },
  { to: '/salons', label: 'فهرست و نقشه آرایشگاه‌ها', icon: 'map' },
  { to: '/booking', label: 'رزرو آنلاین نوبت', icon: 'calendar_month' },
  { to: '/store', label: 'فروشگاه تخصصی', icon: 'shopping_bag' },
  { to: '/verified', label: 'فرآیند نشان تأییدشده', icon: 'verified' },
  { to: '/about', label: 'درباره آرایشگاه‌یار', icon: 'info' },
  { to: '/contact', label: 'تماس با ما و سؤالات', icon: 'support_agent' },
  { to: '/complaints', label: 'ثبت و پیگیری شکایت', icon: 'report_problem' },
  { to: '/partner-register', label: 'ثبت آرایشگاه جدید', icon: 'add_business' },
  { to: '/account', label: 'حساب کاربری من', icon: 'person' },
  { to: PORTAL_ROUTES.barber, label: 'پنل اختصاصی آرایشگر', icon: 'content_cut' },
];
