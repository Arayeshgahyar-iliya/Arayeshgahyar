import React from 'react';
import { Link } from 'react-router-dom';

export type PanelIdentityKind = 'owner' | 'admin' | 'barber';

interface PanelIdentityMeta {
  title: string;
  shortLabel: string;
  subtitle: string;
  badgeText: string;
  icon: string;
  routeLabel: string;
  accentBarClass: string;
  bannerBgClass: string;
  bannerTextClass: string;
  activeChipClass: string;
  dotClass: string;
}

export const PANEL_IDENTITY_META: Record<PanelIdentityKind, PanelIdentityMeta> = {
  owner: {
    title: 'کنسول مالک اصلی',
    shortLabel: 'کنسول مالک',
    subtitle: 'کنترل کامل کل سامانه، مدیران، کاربران، فروشگاه، پیام‌ها و تنظیمات امنیتی',
    badgeText: 'شما الان داخل کنسول مالک اصلی هستید',
    icon: 'workspace_premium',
    routeLabel: 'مدیریت کامل سطح مالک',
    accentBarClass: 'bg-gradient-to-l from-[#e5c158] via-[#f0d680] to-[#c99e32]',
    bannerBgClass: 'bg-[#e5c158]/12 border-[#e5c158]/45',
    bannerTextClass: 'text-[#f0d680]',
    activeChipClass: 'bg-[#e5c158]/20 border-[#e5c158] text-[#f0d680] shadow-[0_0_16px_rgba(229,193,88,0.22)]',
    dotClass: 'bg-[#e5c158]',
  },
  admin: {
    title: 'پنل مدیریت عملیات',
    shortLabel: 'پنل عملیات',
    subtitle: 'رسیدگی روزانه به سالن‌ها، نوبت‌ها، سفارش‌های فروشگاه و پشتیبانی بر اساس مجوز مدیر',
    badgeText: 'شما الان داخل پنل مدیریت عملیات هستید',
    icon: 'admin_panel_settings',
    routeLabel: 'میز کار مدیران عملیاتی',
    accentBarClass: 'bg-gradient-to-l from-[#19e6e6] via-[#5ef2f2] to-[#0ca9b8]',
    bannerBgClass: 'bg-[#19e6e6]/12 border-[#19e6e6]/45',
    bannerTextClass: 'text-[#6cf5f5]',
    activeChipClass: 'bg-[#19e6e6]/20 border-[#19e6e6] text-[#6cf5f5] shadow-[0_0_16px_rgba(25,230,230,0.2)]',
    dotClass: 'bg-[#19e6e6]',
  },
  barber: {
    title: 'پنل مدیریت آرایشگاه',
    shortLabel: 'پنل آرایشگاه',
    subtitle: 'مدیریت اختصاصی خدمات، تیم آرایشگران، نوبت‌ها و محصولات یک سالن مشخص',
    badgeText: 'شما الان داخل پنل آرایشگاه هستید',
    icon: 'content_cut',
    routeLabel: 'میز کار سالن و آرایشگر',
    accentBarClass: 'bg-gradient-to-l from-[#32c48d] via-[#6ee7b7] to-[#1f9d70]',
    bannerBgClass: 'bg-[#32c48d]/12 border-[#32c48d]/45',
    bannerTextClass: 'text-[#6ee7b7]',
    activeChipClass: 'bg-[#32c48d]/20 border-[#32c48d] text-[#6ee7b7] shadow-[0_0_16px_rgba(50,196,141,0.22)]',
    dotClass: 'bg-[#32c48d]',
  },
};

interface PanelSwitcherItem {
  kind: PanelIdentityKind;
  to: string;
  label: string;
}

interface PanelSwitcherProps {
  currentPanel: PanelIdentityKind;
  items: PanelSwitcherItem[];
}

export function PanelSwitcherBar({ currentPanel, items }: PanelSwitcherProps) {
  return (
    <div
      className="flex items-center gap-1.5 bg-surface-container-low/90 border border-outline-variant rounded-xl p-1 shrink-0"
      role="navigation"
      aria-label="جابه‌جایی بین پنل‌ها"
    >
      {items.map((item) => {
        const meta = PANEL_IDENTITY_META[item.kind];
        const isCurrent = item.kind === currentPanel;
        if (isCurrent) {
          return (
            <span
              key={item.kind}
              aria-current="page"
              className={`min-h-[34px] px-3 rounded-lg border font-label text-label-sm inline-flex items-center gap-1.5 whitespace-nowrap ${meta.activeChipClass}`}
              title={meta.subtitle}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden="true" />
              <span>{item.label}</span>
              <span className="hidden xl:inline text-[11px] opacity-85">(فعال)</span>
            </span>
          );
        }
        return (
          <Link
            key={item.kind}
            to={item.to}
            title={`رفتن به ${meta.title}: ${meta.subtitle}`}
            className="min-h-[34px] px-3 rounded-lg border border-transparent text-on-surface-variant hover:text-pearl hover:bg-surface-container font-label text-label-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span className={`w-1.5 h-1.5 rounded-full opacity-60 shrink-0 ${meta.dotClass}`} aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

interface PanelIdentityBannerProps {
  kind: PanelIdentityKind;
  actorName?: string | null;
  customSubtitle?: string;
}

export function PanelIdentityBanner({ kind, actorName, customSubtitle }: PanelIdentityBannerProps) {
  const meta = PANEL_IDENTITY_META[kind];
  return (
    <div
      className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${meta.bannerBgClass}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.activeChipClass}`}
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-title-md">{meta.icon}</span>
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-title text-title-sm ${meta.bannerTextClass}`}>
              {meta.badgeText}
            </span>
            {actorName && (
              <span className="font-label text-label-sm text-pearl/85 truncate">
                • {actorName}
              </span>
            )}
          </div>
          <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
            {customSubtitle || meta.subtitle}
          </p>
        </div>
      </div>
      <span
        className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-label text-[12px] shrink-0 ${meta.activeChipClass}`}
      >
        <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
        <span>{meta.routeLabel}</span>
      </span>
    </div>
  );
}
