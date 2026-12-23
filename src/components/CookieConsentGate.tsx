import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';

/**
 * Compact, non-blocking cookie banner.
 * Essential cookies need no consent gate; optional preference cookies stay
 * off unless the visitor explicitly accepts them. Terms/privacy acceptance
 * happens at signup and checkout, not by blocking the homepage.
 */
export function CookieConsentGate() {
  const { pathname } = useLocation();
  const { consentGateOpen, cookieConsent, saveCookieConsent, openLegalModal, securityConfig } =
    useApp();

  const [expanded, setExpanded] = useState(false);
  const [prefsEnabled, setPrefsEnabled] = useState(cookieConsent?.cookiesPreferences ?? false);
  const [submitting, setSubmitting] = useState(false);

  const isUnblockedRoute =
    pathname.startsWith('/legal') ||
    pathname === '/terms' ||
    pathname === '/privacy' ||
    pathname === '/login' ||
    pathname === '/signin' ||
    pathname === '/auth' ||
    pathname === '/register' ||
    pathname === '/signup' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password';
  if (!consentGateOpen || isUnblockedRoute) return null;

  const save = async (cookiesPreferences: boolean) => {
    setSubmitting(true);
    try {
      await saveCookieConsent({ cookiesPreferences, syncServer: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-[calc(4rem_+_env(safe-area-inset-bottom,0px))] lg:bottom-0 z-[65] px-3 pb-3 sm:px-5 sm:pb-5 pointer-events-none"
      role="region"
      aria-label="تنظیمات کوکی‌های آرایشگاه‌یار"
    >
      <div className="ay-cookie-banner pointer-events-auto mx-auto w-full max-w-3xl rounded-2xl bg-surface-container-low px-4 pb-4 pt-6 sm:px-5 sm:pb-5 sm:pt-7 flex flex-col gap-3">
        <p className="font-title text-title-sm text-pearl">🍪 کوکی‌های آرایشگاه‌یار</p>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="flex-1 font-body text-body-sm text-on-surface leading-relaxed">
            برای ورود امن و نگهداری سبد خرید از کوکی‌های ضروری استفاده می‌کنیم. کوکی‌های ترجیحات
            فقط با اجازه‌ی شما فعال می‌شوند.{' '}
            <button
              type="button"
              onClick={() => openLegalModal('cookies')}
              className="text-primary hover:underline"
            >
              سیاست کوکی‌ها
            </button>
            {' · '}
            <button
              type="button"
              onClick={() => openLegalModal('privacy')}
              className="text-primary hover:underline"
            >
              حریم خصوصی
            </button>
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void save(false)}
              className="min-h-[44px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md hover:border-primary disabled:opacity-60"
            >
              فقط ضروری‌ها
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void save(true)}
              className="min-h-[44px] px-5 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md disabled:opacity-60"
            >
              {submitting ? 'در حال ثبت...' : 'پذیرش همه'}
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="min-h-[44px] px-3 rounded-full text-on-surface-variant font-label text-label-md hover:text-primary"
            >
              تنظیمات
            </button>
          </div>
        </div>

        {expanded && (
          <div className="flex flex-col gap-2.5 border-t border-outline-variant pt-3">
            <div className="flex items-center justify-between gap-3">
              <span className="font-body text-body-sm text-on-surface-variant">
                کوکی‌های ضروری و امنیت ورود
              </span>
              <span className="px-3 py-1 rounded-md bg-success/15 text-success border border-success/30 font-label text-label-sm shrink-0">
                همیشه فعال
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="font-body text-body-sm text-on-surface-variant">
                ذخیره‌ی ترجیحات نمایشی و محله‌های انتخابی
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={prefsEnabled}
                aria-label="کوکی‌های ترجیحات کاربری"
                onClick={() => setPrefsEnabled((prev) => !prev)}
                className="min-w-[48px] min-h-[44px] shrink-0 flex items-center justify-center"
              >
                <span
                  className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center ${
                    prefsEnabled
                      ? 'bg-primary justify-start'
                      : 'bg-surface border border-outline justify-end'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-surface-container-low shadow-sm" />
                </span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void save(prefsEnabled)}
                className="min-h-[44px] px-5 rounded-full bg-surface-container border border-primary/50 text-primary font-label text-label-md hover:border-primary disabled:opacity-60"
              >
                ذخیره‌ی انتخاب من
              </button>
              <button
                type="button"
                onClick={() => openLegalModal('terms')}
                className="px-3 py-1.5 rounded-lg text-label-sm text-on-surface-variant hover:text-primary"
              >
                شرایط استفاده
              </button>
              <button
                type="button"
                onClick={() => openLegalModal('payment')}
                className="px-3 py-1.5 rounded-lg text-label-sm text-on-surface-variant hover:text-primary"
              >
                قوانین پرداخت و مرجوعی
              </button>
              <Link
                to="/legal"
                className="px-3 py-1.5 rounded-lg text-label-sm text-primary hover:underline"
              >
                صفحه‌ی کامل قوانین
              </Link>
              <span className="font-label text-label-sm text-on-surface-variant">
                نسخه‌ی قوانین {securityConfig.policyVersion}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
