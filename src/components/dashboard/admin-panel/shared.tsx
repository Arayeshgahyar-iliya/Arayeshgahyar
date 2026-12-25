import React, { Suspense, lazy } from 'react';
import type { AdminSalonDetailModal as AdminSalonDetailModalType } from '../admin/AdminSalonDetailModal';
import type { StoreManagementPanel as StoreManagementPanelType } from '../admin/StoreManagementPanel';
import { LoadingState } from '../../ui';
import type { SalonMapPicker as SalonMapPickerType } from '../../SalonMapPicker';
import { PORTAL_ROUTES } from '../../../lib/routes';

export {
  ADMIN_NAV,
  ADMIN_NAV_GROUPS,
  ADMIN_TOOL_KEYWORDS,
  type AdminSectionId,
} from '../../../lib/panelNav';

// Heavy sub-panels load on first open, not with the panel shell
// (store manager, salon modal, Leaflet map picker). Site appearance is
// owner-only and lives solely in the owner panel.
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
