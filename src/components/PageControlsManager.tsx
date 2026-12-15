import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';
import { apiFetch, type PageControlEntry, type SitePageKey } from '../lib/api';
import { SITE_PAGES_META } from '../lib/sitePages';

interface PageControlsManagerProps {
  endpoint: '/api/v1/admin/page-controls' | '/api/v1/owner/page-controls';
  onSaved?: (msg: string) => void;
}

const MESSAGE_PRESETS = [
  'این بخش موقتاً در حال به‌روزرسانی است؛ لطفاً دقایقی دیگر دوباره مراجعه کنید.',
  'در حال ارتقای امکانات و افزودن خدمات جدید هستیم. به‌زودی با نسخه جدید برمی‌گردیم.',
  'این صفحه جهت بررسی و به‌روزرسانی تعرفه‌ها موقتاً غیرفعال شده است.',
];

export function PageControlsManager({ endpoint, onSaved }: PageControlsManagerProps) {
  const { siteSettings, refreshBootstrap } = useApp();

  const [maintenanceMode, setMaintenanceMode] = useState(siteSettings.maintenanceMode === true);
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    siteSettings.maintenanceMessage || MESSAGE_PRESETS[0]
  );
  const [pageStates, setPageStates] = useState<Partial<Record<SitePageKey, PageControlEntry>>>(
    siteSettings.pageStates || {}
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  useEffect(() => {
    setMaintenanceMode(siteSettings.maintenanceMode === true);
    setMaintenanceMessage(siteSettings.maintenanceMessage || MESSAGE_PRESETS[0]);
    setPageStates(siteSettings.pageStates || {});
  }, [siteSettings]);

  const disabledCount = SITE_PAGES_META.filter((p) => pageStates[p.key]?.enabled === false).length;

  const togglePage = (key: SitePageKey) => {
    setPageStates((prev) => {
      const currentlyEnabled = prev[key]?.enabled !== false;
      const existingMsg = prev[key]?.message;
      return {
        ...prev,
        [key]: existingMsg ? { enabled: !currentlyEnabled, message: existingMsg } : { enabled: !currentlyEnabled },
      };
    });
  };

  const setPageMessage = (key: SitePageKey, msg: string) => {
    setPageStates((prev) => {
      const enabled = prev[key]?.enabled !== false;
      return {
        ...prev,
        [key]: msg ? { enabled, message: msg } : { enabled },
      };
    });
  };

  const setAllPages = (enabled: boolean) => {
    setMaintenanceMode(!enabled);
    setPageStates((prev) => {
      const next: Partial<Record<SitePageKey, PageControlEntry>> = {};
      for (const p of SITE_PAGES_META) {
        const msg = prev[p.key]?.message;
        next[p.key] = msg ? { enabled, message: msg } : { enabled };
      }
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setLocalNotice(null);
    try {
      await apiFetch(endpoint, {
        method: 'PUT',
        body: JSON.stringify({
          maintenanceMode,
          maintenanceMessage: maintenanceMessage.trim() || MESSAGE_PRESETS[0],
          pageStates,
        }),
      });
      await refreshBootstrap();
      const msg = 'وضعیت صفحات سایت و پیام به‌روزرسانی با موفقیت ذخیره و اعمال شد.';
      setLocalNotice(msg);
      onSaved?.(msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره تنظیمات صفحات ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-headline-md text-pearl">
            مدیریت وضعیت صفحات و حالت به‌روزرسانی سایت
          </h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            در صورت نیاز به به‌روزرسانی یا تعمیرات، می‌توانید کل سایت یا هر صفحه را به‌طور جداگانه غیرفعال کرده و پیام اختصاصی به کاربران نمایش دهید (صفحات ورود، پنل مدیریت کل و پنل مالک همیشه فعال می‌مانند).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-3 py-1 rounded-full font-label text-label-sm border ${
              maintenanceMode
                ? 'bg-error/15 border-error/40 text-error'
                : disabledCount > 0
                  ? 'bg-secondary/15 border-secondary/40 text-secondary'
                  : 'bg-primary/15 border-primary/40 text-primary'
            }`}
          >
            {maintenanceMode
              ? 'کل سایت در حالت به‌روزرسانی'
              : disabledCount > 0
                ? `${toFaDigits(disabledCount)} صفحه غیرفعال`
                : 'همه صفحات فعال هستند'}
          </span>
        </div>
      </div>

      {localNotice && (
        <div className="p-3 rounded-lg bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
          {localNotice}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-md">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="flex flex-col gap-gutter-lg">
        {/* Global Maintenance Banner & Message */}
        <div
          className={`bg-surface-container rounded-xl p-gutter-lg border flex flex-col gap-4 ${
            maintenanceMode ? 'border-error/50' : 'border-primary/35'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-lg" aria-hidden="true">
                  engineering
                </span>
                <h2 className="font-title text-title-md text-pearl">
                  حالت به‌روزرسانی سراسری (قفل موقت همه صفحات عمومی)
                </h2>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                با فعال‌سازی این گزینه، تمامی صفحات سایت برای بازدیدکنندگان عادی پیام به‌روزرسانی نمایش می‌دهند؛ ولی مدیر کل و مالک همچنان می‌توانند صفحات را پیش‌نمایش و مدیریت کنند.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMaintenanceMode((prev) => !prev)}
              className={`min-h-[44px] px-5 rounded-xl font-label text-label-md inline-flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors ${
                maintenanceMode
                  ? 'bg-error text-on-primary'
                  : 'bg-surface-container-low border border-outline text-pearl hover:border-primary'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {maintenanceMode ? 'toggle_on' : 'toggle_off'}
              </span>
              <span>
                {maintenanceMode ? 'حالت به‌روزرسانی کل سایت فعال است' : 'فعال‌سازی حالت به‌روزرسانی کل سایت'}
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="global-maint-msg" className="font-label text-label-md text-pearl">
              پیام اصلی نمایش‌داده‌شده به کاربران هنگام غیرفعالسازی یا به‌روزرسانی:
            </label>
            <textarea
              id="global-maint-msg"
              rows={2}
              maxLength={400}
              value={maintenanceMessage}
              onChange={(e) => setMaintenanceMessage(e.target.value)}
              placeholder="پیام محترمانه برای اطلاع‌رسانی به کاربران..."
              className="p-3 bg-surface-container-low border border-outline-variant rounded-lg text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label text-label-sm text-on-surface-variant">پیام‌های آماده:</span>
              {MESSAGE_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setMaintenanceMessage(preset)}
                  className="px-3 py-1 rounded-full bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary font-label text-label-sm"
                >
                  متن آماده {toFaDigits(idx + 1)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAllPages(true)}
                className="min-h-[38px] px-4 rounded-lg bg-primary/15 border border-primary/40 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors"
              >
                فعال‌سازی همه صفحات
              </button>
              <button
                type="button"
                onClick={() => setAllPages(false)}
                className="min-h-[38px] px-4 rounded-lg bg-surface-container-low border border-error/40 text-error font-label text-label-sm hover:bg-error/10 transition-colors"
              >
                غیرفعال‌سازی همه صفحات
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-7 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50 shadow-[0_6px_18px_rgba(25,230,230,0.2)]"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره و اعمال وضعیت صفحات'}
            </button>
          </div>
        </div>

        {/* Individual Page Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {SITE_PAGES_META.map((page) => {
            const entry = pageStates[page.key];
            const isEnabled = entry?.enabled !== false && !maintenanceMode;
            const individuallyDisabled = entry?.enabled === false;
            return (
              <article
                key={page.key}
                className={`bg-surface-container rounded-xl p-4 border flex flex-col gap-3 ${
                  individuallyDisabled || maintenanceMode
                    ? 'border-error/40'
                    : 'border-outline-variant'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-primary text-title-lg mt-0.5 shrink-0" aria-hidden="true">
                      {page.icon}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-title text-title-md text-pearl">{page.label}</h3>
                      <p className="font-label text-label-sm text-primary" dir="ltr">
                        {page.routeLabel}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                        {page.description}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => togglePage(page.key)}
                    className={`min-h-[38px] px-3.5 rounded-xl font-label text-label-sm shrink-0 whitespace-nowrap transition-colors ${
                      entry?.enabled === false
                        ? 'bg-error/15 border border-error/40 text-error'
                        : 'bg-primary text-on-primary'
                    }`}
                  >
                    {entry?.enabled === false ? 'غیرفعال' : 'فعال'}
                  </button>
                </div>

                {maintenanceMode && entry?.enabled !== false && (
                  <span className="font-label text-label-sm text-secondary">
                    وضعیت فعلی به دلیل حالت به‌روزرسانی سراسری، موقتاً متوقف است.
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={300}
                    value={entry?.message || ''}
                    onChange={(e) => setPageMessage(page.key, e.target.value)}
                    placeholder="پیام اختصاصی فقط برای این صفحه (اختیاری — در صورت خالی بودن پیام اصلی نمایش می‌یابد)"
                    className="flex-1 min-h-[38px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-sm focus:border-primary focus:outline-none"
                  />
                  {!isEnabled && (
                    <Link
                      to={page.key === 'home' ? '/' : `/${page.key === 'partner_register' ? 'partner-register' : page.key === 'barber_panel' ? 'barber-panel' : page.key}`}
                      className="min-h-[38px] px-3 rounded-md bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary shrink-0"
                    >
                      پیش‌نمایش
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-8 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
          >
            {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات صفحات'}
          </button>
        </div>
      </form>
    </section>
  );
}
