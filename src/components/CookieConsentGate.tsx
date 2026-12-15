import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export function CookieConsentGate() {
  const { pathname } = useLocation();
  const {
    consentGateOpen,
    cookieConsent,
    saveCookieConsent,
    openLegalModal,
    securityConfig,
  } = useApp();

  const [prefsEnabled, setPrefsEnabled] = useState(cookieConsent?.cookiesPreferences ?? true);
  const [hasReadAgreed, setHasReadAgreed] = useState(Boolean(cookieConsent?.accepted));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Let users view full /legal pages freely without blocking overlay
  const isLegalRoute =
    pathname.startsWith('/legal') || pathname === '/terms' || pathname === '/privacy';
  if (!consentGateOpen || isLegalRoute) return null;

  const handleConfirm = async (acceptAllPreferences: boolean) => {
    if (!hasReadAgreed) {
      setError('لطفاً ابتدا تیک مطالعه و پذیرش قوانین، حریم خصوصی و کوکی‌ها را فعال کنید.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await saveCookieConsent({
        cookiesPreferences: acceptAllPreferences,
        syncServer: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="پذیرش قوانین و سیاست کوکی‌های آرایشگاه‌یار"
    >
      <div className="absolute inset-0 bg-surface/85 backdrop-blur-md" />

      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-container-low border border-outline shadow-2xl p-5 sm:p-6 flex flex-col gap-4">
        {/* Title Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary/15 border border-primary/40 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-primary text-headline-sm" aria-hidden="true">
                shield_lock
              </span>
            </div>
            <div>
              <h2 className="font-title text-title-lg text-pearl">
                حریم خصوصی، قوانین و تنظیمات کوکی
              </h2>
              <p className="font-label text-label-sm text-on-surface-variant">
                آرایشگاه‌یار • نسخه {securityConfig.policyVersion}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-primary/10 border border-primary/30 text-primary font-label text-label-sm shrink-0">
            {securityConfig.mode === 'turnstile' ? 'محافظت کلودفلر' : 'حفاظت ضدربات'}
          </span>
        </div>

        <p className="font-body text-body-md text-on-surface leading-relaxed">
          برای حفاظت از حساب‌های کاربری، جلوگیری از فعالیت ربات‌های مخرب، نگهداری سبد خرید و رعایت شفافیت در رزرو نوبت و پرداخت، لطفاً موارد زیر را مطالعه و تأیید کنید.
        </p>

        {/* Cookie Breakdown */}
        <div className="flex flex-col gap-2.5">
          <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-md text-pearl">
                کوکی‌های ضروری و امنیت ضدربات
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                احراز هویت امن، نشست مهمان، سبد خرید و محافظت از فرم‌ها در برابر ربات‌ها
              </span>
            </div>
            <span className="px-3 py-1 rounded-md bg-success/15 text-success border border-success/30 font-label text-label-sm shrink-0">
              همیشه فعال
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-md text-pearl">
                کوکی‌ها و حافظه ترجیحات کاربری
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                ذخیره تنظیمات نمایشی، فیلتر محله‌های شیراز و بهبود تجربه کاربری
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefsEnabled}
              onClick={() => setPrefsEnabled((prev) => !prev)}
              className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                prefsEnabled ? 'bg-primary justify-start' : 'bg-surface border border-outline justify-end'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-surface-container-low shadow-sm" />
            </button>
          </div>
        </div>

        {/* Policy Links */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openLegalModal('terms')}
            className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant text-label-sm text-pearl hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-body-sm text-primary" aria-hidden="true">
              gavel
            </span>
            <span>شرایط استفاده</span>
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('privacy')}
            className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant text-label-sm text-pearl hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-body-sm text-primary" aria-hidden="true">
              shield_lock
            </span>
            <span>حریم خصوصی</span>
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('cookies')}
            className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant text-label-sm text-pearl hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-body-sm text-primary" aria-hidden="true">
              cookie
            </span>
            <span>سیاست کوکی و ضدربات</span>
          </button>
          <button
            type="button"
            onClick={() => openLegalModal('payment')}
            className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant text-label-sm text-pearl hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-body-sm text-primary" aria-hidden="true">
              payments
            </span>
            <span>قوانین پرداخت و مرجوعی</span>
          </button>
          <Link
            to="/legal"
            className="px-3 py-1.5 rounded-lg text-label-sm text-primary hover:underline inline-flex items-center gap-1"
          >
            <span>صفحه کامل قوانین</span>
          </Link>
        </div>

        {/* Mandatory Consent Checkbox */}
        <label className="p-3 rounded-xl bg-surface-container/80 border border-outline cursor-pointer flex items-start gap-2.5 select-none">
          <input
            type="checkbox"
            checked={hasReadAgreed}
            onChange={(e) => {
              setHasReadAgreed(e.target.checked);
              if (e.target.checked) setError(null);
            }}
            className="mt-1 w-4 h-4 accent-primary rounded shrink-0"
          />
          <span className="font-body text-body-sm text-pearl leading-relaxed">
            قوانین و شرایط استفاده، سیاست حریم خصوصی، سیاست کوکی‌ها و مقررات پرداخت و نوبت‌دهی آرایشگاه‌یار را مطالعه کرده و می‌پذیرم.
          </span>
        </label>

        {error && (
          <div className="p-2.5 rounded-lg bg-danger/15 border border-danger/40 text-danger font-label text-label-sm">
            {error}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm(prefsEnabled)}
            className="flex-1 min-h-[46px] px-5 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
          >
            {submitting ? 'در حال ثبت...' : 'پذیرش قوانین و ورود به سایت'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setPrefsEnabled(false);
              void handleConfirm(false);
            }}
            className="min-h-[46px] px-5 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md hover:border-primary disabled:opacity-60"
          >
            فقط کوکی‌های ضروری
          </button>
        </div>
      </div>
    </div>
  );
}
