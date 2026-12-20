import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

export type PanelIdentityKind = 'owner' | 'admin' | 'barber';

interface PanelIdentityMeta {
  title: string;
  shortLabel: string;
  audienceLabel: string;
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
    shortLabel: 'پنل اصلی مالک',
    audienceLabel: 'فقط برای شما (مالک کل سامانه)',
    subtitle: 'میز کار اصلی شما — مدیریت کامل سالن‌ها، فروشگاه، سفارش‌ها، پیام‌ها، کاربران، مدیران و تنظیمات یکجا اینجاست',
    badgeText: 'شما الان داخل پنل اصلی مالک هستید',
    icon: 'workspace_premium',
    routeLabel: 'مدیریت کامل سطح مالک',
    accentBarClass: 'bg-gradient-to-l from-[#e5c158] via-[#f0d680] to-[#c99e32]',
    bannerBgClass: 'bg-[#e5c158]/10 border-[#e5c158]/40',
    bannerTextClass: 'text-[#f0d680]',
    activeChipClass: 'bg-[#e5c158]/18 border-[#e5c158]/80 text-[#f0d680] shadow-[0_0_14px_rgba(229,193,88,0.18)]',
    dotClass: 'bg-[#e5c158]',
  },
  admin: {
    title: 'پنل کارمندان و مدیران',
    shortLabel: 'پنل مدیران استخدامی',
    audienceLabel: 'فقط برای مدیرانی که شما استخدام می‌کنید',
    subtitle: 'محیط کاری محدود برای کارمندان پشتیبانی و فروش که فقط بخش‌های مجوزدار خودشان را می‌بینند',
    badgeText: 'شما الان داخل نمای پنل کارمندان و مدیران هستید',
    icon: 'admin_panel_settings',
    routeLabel: 'نمای پنل کارمندان',
    accentBarClass: 'bg-gradient-to-l from-[#19e6e6] via-[#5ef2f2] to-[#0ca9b8]',
    bannerBgClass: 'bg-[#19e6e6]/10 border-[#19e6e6]/40',
    bannerTextClass: 'text-[#6cf5f5]',
    activeChipClass: 'bg-[#19e6e6]/18 border-[#19e6e6]/80 text-[#6cf5f5] shadow-[0_0_14px_rgba(25,230,230,0.18)]',
    dotClass: 'bg-[#19e6e6]',
  },
  barber: {
    title: 'پنل آرایشگاه',
    shortLabel: 'پنل صاحبان سالن',
    audienceLabel: 'فقط برای صاحب و آرایشگران هر سالن',
    subtitle: 'میز کار اختصاصی هر آرایشگاه برای مدیریت تیم، خدمات، ساعات کاری و نوبت‌های همان سالن',
    badgeText: 'شما الان داخل نمای پنل آرایشگاه هستید',
    icon: 'content_cut',
    routeLabel: 'نمای پنل آرایشگاه',
    accentBarClass: 'bg-gradient-to-l from-[#32c48d] via-[#6ee7b7] to-[#1f9d70]',
    bannerBgClass: 'bg-[#32c48d]/10 border-[#32c48d]/40',
    bannerTextClass: 'text-[#6ee7b7]',
    activeChipClass: 'bg-[#32c48d]/18 border-[#32c48d]/80 text-[#6ee7b7] shadow-[0_0_14px_rgba(50,196,141,0.18)]',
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

/**
 * Clean dropdown switcher replacing the 3 competing header pills.
 * Clearly shows the current workspace and explains who every other view is for.
 */
export function PanelSwitcherBar({ currentPanel, items }: PanelSwitcherProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length <= 1) return null;

  const currentMeta = PANEL_IDENTITY_META[currentPanel];
  const otherItems = items.filter((item) => item.kind !== currentPanel);
  const ownerItem = items.find((item) => item.kind === 'owner');

  return (
    <div ref={wrapperRef} className="relative flex items-center gap-2 shrink-0">
      {/* If owner is previewing Admin/Barber view, show one clear quick-return button */}
      {currentPanel !== 'owner' && ownerItem && (
        <Link
          to={ownerItem.to}
          className="min-h-[36px] px-3 rounded-xl bg-[#e5c158]/16 border border-[#e5c158]/60 text-[#f0d680] font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-[#e5c158] hover:text-black transition-colors whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            arrow_forward
          </span>
          <span>بازگشت به پنل اصلی مالک</span>
        </Link>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="min-h-[36px] px-3 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center gap-1.5 hover:border-primary/60 transition-colors whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-title-sm text-on-surface-variant" aria-hidden="true">
          visibility
        </span>
        <span className="hidden sm:inline">پیش‌نمایش سایر پنل‌ها</span>
        <span className="sm:hidden">پنل‌ها</span>
        <span
          className={`material-symbols-outlined text-title-sm text-on-surface-variant transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        >
          expand_more
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="fixed sm:absolute top-[74px] sm:top-full left-3 right-3 sm:right-auto sm:left-0 sm:mt-2 sm:w-80 bg-[#0d181e] border border-outline rounded-2xl p-3 shadow-[0_18px_50px_rgba(0,0,0,0.6)] z-50 flex flex-col gap-2"
        >
          <div className="px-2 pb-2 border-b border-outline-variant">
            <p className="font-label text-label-sm text-pearl">راهنمای سریع پنل‌های سایت</p>
            <p className="font-body text-[12px] text-on-surface-variant mt-0.5">
              برای مدیریت روزانه نیازی به جابه‌جایی ندارید؛ این منو فقط برای دیدن ظاهر پنل دیگران است.
            </p>
          </div>

          <div className={`p-2.5 rounded-xl border ${currentMeta.bannerBgClass} flex items-start gap-2.5`}>
            <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${currentMeta.dotClass}`} aria-hidden="true" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`font-title text-label-md ${currentMeta.bannerTextClass}`}>
                  {currentMeta.shortLabel}
                </span>
                <span className="text-[11px] font-label text-pearl/75">(همین‌جا هستید)</span>
              </div>
              <p className="font-body text-[12px] text-on-surface-variant mt-0.5 leading-snug">
                {currentMeta.audienceLabel}
              </p>
            </div>
          </div>

          {otherItems.map((item) => {
            const meta = PANEL_IDENTITY_META[item.kind];
            return (
              <Link
                key={item.kind}
                role="menuitem"
                to={item.to}
                onClick={() => setOpen(false)}
                className="p-2.5 rounded-xl border border-outline-variant bg-surface-container-low hover:border-primary/60 hover:bg-surface-container transition-colors flex items-start gap-2.5 text-right"
              >
                <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 opacity-85 ${meta.dotClass}`} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="font-title text-label-md text-pearl block">
                    {meta.shortLabel}
                  </span>
                  <span className="font-body text-[12px] text-on-surface-variant block mt-0.5 leading-snug">
                    {meta.audienceLabel}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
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
