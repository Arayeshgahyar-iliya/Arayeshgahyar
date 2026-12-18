import React from 'react';
import { Link } from 'react-router-dom';
import { Layout } from './Layout';
import { SafeImage } from './SafeImage';
import { useApp } from '../context/AppContext';
import type { SitePageKey } from '../lib/api';
import { PORTAL_ROUTES } from '../lib/routes';
import { SITE_PAGES_META } from '../lib/sitePages';
import { resolveSiteLogo } from '../lib/telegram';

interface PageGateProps {
  pageKey: SitePageKey;
  children: React.ReactNode;
}

const DEFAULT_MSG =
  'این بخش موقتاً در حال به‌روزرسانی است؛ لطفاً دقایقی دیگر دوباره مراجعه کنید.';

export function PageGate({ pageKey, children }: PageGateProps) {
  const { siteSettings, authUser, bootstrapLoading } = useApp();

  if (bootstrapLoading) {
    return <>{children}</>;
  }

  const pageEntry = siteSettings.pageStates?.[pageKey];
  const isGlobalMaintenance = siteSettings.maintenanceMode === true;
  const isPageDisabled = pageEntry?.enabled === false;
  const isUnavailable = isGlobalMaintenance || isPageDisabled;

  if (!isUnavailable) {
    return <>{children}</>;
  }

  const canPreviewDisabled = authUser?.role === 'owner' || authUser?.role === 'admin';
  const meta = SITE_PAGES_META.find((p) => p.key === pageKey);
  const customMessage =
    (isPageDisabled ? pageEntry?.message?.trim() : '') ||
    siteSettings.maintenanceMessage?.trim() ||
    DEFAULT_MSG;

  if (canPreviewDisabled) {
    return (
      <>
        <div className="bg-error/15 border-b border-error/40 px-4 py-2 text-center">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-3 font-label text-label-sm text-pearl">
            <span className="inline-flex items-center gap-1.5 text-error">
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                visibility
              </span>
              <span>
                حالت پیش‌نمایش {authUser?.role === 'owner' ? 'مالک' : 'مدیر کل'}: صفحه «
                {meta?.label || pageKey}» برای کاربران عادی غیرفعال است.
              </span>
            </span>
            <Link
              to={authUser?.role === 'owner' ? `${PORTAL_ROUTES.owner}/pages` : `${PORTAL_ROUTES.admin}/pages`}
              className="px-3 py-1 rounded-full bg-surface-container border border-outline text-primary hover:border-primary"
            >
              مدیریت وضعیت صفحات
            </Link>
          </div>
        </div>
        {children}
      </>
    );
  }

  const homeActive =
    !isGlobalMaintenance && siteSettings.pageStates?.home?.enabled !== false && pageKey !== 'home';

  return (
    <Layout hideMobileBar>
      <main className="flex-1 flex items-center justify-center px-gutter-md py-16">
        <section className="w-full max-w-xl bg-surface-container/85 backdrop-blur-md border border-outline rounded-2xl p-gutter-lg md:p-10 text-center flex flex-col items-center gap-5">
          <div className="w-20 h-20 rounded-full bg-primary/15 border border-primary/40 flex items-center justify-center text-primary shadow-[0_0_24px_rgba(25,230,230,0.18)]">
            <span className="material-symbols-outlined text-4xl" aria-hidden="true">
              engineering
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <span className="inline-flex items-center justify-center gap-1.5 self-center px-3 py-1 rounded-full bg-surface-container-low border border-outline-variant text-secondary font-label text-label-sm">
              {!siteSettings.appearance.hideSiteLogo && (
                <SafeImage src={resolveSiteLogo(siteSettings)} alt="" className="w-4 h-4 rounded-full object-cover" />
              )}
              <span>به‌روزرسانی سرویس • {meta?.label || 'آرایشگاه‌یار'}</span>
            </span>
            <h1 className="font-headline text-headline-md md:text-headline-lg text-pearl mt-1">
              {isGlobalMaintenance
                ? 'سایت در حال به‌روزرسانی است'
                : `صفحه «${meta?.label || ''}» موقتاً در دسترس نیست`}
            </h1>
          </div>

          <div className="w-full rounded-xl bg-surface-container-low border border-outline-variant p-4 font-body text-body-md text-on-surface leading-relaxed">
            {customMessage}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {homeActive && (
              <Link
                to="/"
                className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  home
                </span>
                <span>بازگشت به صفحه اصلی</span>
              </Link>
            )}
            <Link
              to="/login"
              className="min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center gap-1.5 hover:border-primary"
            >
              <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                admin_panel_settings
              </span>
              <span>ورود مدیران و همکاران</span>
            </Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}
