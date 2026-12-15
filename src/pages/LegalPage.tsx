import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { buildLegalDocuments, type LegalTabId } from '../data/legalPolicies';

const VALID_TABS: LegalTabId[] = ['terms', 'privacy', 'cookies', 'payment'];

export function LegalPage({ defaultTab }: { defaultTab?: LegalTabId }) {
  const { tab } = useParams<{ tab?: string }>();
  const navigate = useNavigate();
  const { securityConfig, siteSettings, cookieConsent, reopenConsentGate } = useApp();

  const resolvedTab: LegalTabId = VALID_TABS.includes(tab as LegalTabId)
    ? (tab as LegalTabId)
    : defaultTab && VALID_TABS.includes(defaultTab)
      ? defaultTab
      : 'terms';

  const docs = buildLegalDocuments({
    onlinePaymentEnabled: securityConfig.onlinePaymentEnabled,
    defaultCommissionRate: siteSettings.defaultCommissionRate,
    botMode: securityConfig.mode,
  });

  const activeDoc = docs.find((d) => d.id === resolvedTab) ?? docs[0];

  return (
    <Layout withAmbientGlow>
      <section className="max-w-5xl mx-auto w-full px-gutter-md md:px-gutter-lg py-10 flex flex-col gap-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-primary">
              شفافیت حقوقی، حریم خصوصی و مقررات مالی
            </span>
            <h1 className="font-headline text-headline-md md:text-headline-lg text-pearl">
              قوانین، کوکی‌ها و سیاست پرداخت آرایشگاه‌یار
            </h1>
            <p className="font-body text-body-md text-on-surface-variant max-w-2xl">
              تمامی مقررات استفاده از خدمات رزرو نوبت، خرید از انبار مرکزی و سالن‌های همکار، حفظ داده‌ها و سپر ضدربات پلتفرم در این صفحه درج شده است.
            </p>
          </div>
          <button
            type="button"
            onClick={reopenConsentGate}
            className="min-h-[42px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md hover:border-primary inline-flex items-center gap-2 self-start md:self-auto"
          >
            <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
              tune
            </span>
            <span>مدیریت کوکی‌ها</span>
          </button>
        </div>

        {/* Consent Status Card */}
        <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`material-symbols-outlined ${
                cookieConsent?.accepted ? 'text-success' : 'text-warning'
              }`}
              aria-hidden="true"
            >
              {cookieConsent?.accepted ? 'check_circle' : 'pending'}
            </span>
            <span className="font-body text-body-sm text-on-surface">
              {cookieConsent?.accepted
                ? `شما نسخه ${cookieConsent.policyVersion} قوانین را پذیرفته‌اید (${
                    cookieConsent.cookiesPreferences ? 'همه کوکی‌ها فعال' : 'فقط کوکی‌های ضروری'
                  }).`
                : 'هنوز تنظیمات کوکی و قوانین را تأیید نکرده‌اید.'}
            </span>
          </div>
          <Link
            to="/login"
            className="font-label text-label-md text-primary hover:underline"
          >
            ورود یا ثبت‌نام
          </Link>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-outline-variant pb-3">
          {docs.map((doc) => {
            const active = doc.id === activeDoc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => navigate(`/legal/${doc.id}`)}
                className={`min-h-[44px] px-4 py-2 rounded-lg font-label text-label-md inline-flex items-center gap-2 transition-colors ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container border border-outline-variant text-on-surface hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                  {doc.icon}
                </span>
                <span>{doc.shortTitle}</span>
              </button>
            );
          })}
        </div>

        {/* Document Body */}
        <article className="p-6 md:p-8 rounded-2xl bg-surface-container-low border border-outline flex flex-col gap-6">
          <div className="flex flex-col gap-2 pb-4 border-b border-outline-variant">
            <div className="flex items-center gap-2 text-primary font-label text-label-sm">
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                {activeDoc.icon}
              </span>
              <span>{activeDoc.updatedAtFa}</span>
            </div>
            <h2 className="font-headline text-headline-sm text-pearl">{activeDoc.title}</h2>
            <p className="font-body text-body-md text-on-surface-variant">{activeDoc.summary}</p>
          </div>

          {activeDoc.id === 'payment' && (
            <div
              className={`p-4 rounded-xl border flex items-center gap-3 ${
                securityConfig.onlinePaymentEnabled
                  ? 'bg-success/10 border-success/40 text-success'
                  : 'bg-warning/10 border-warning/40 text-warning'
              }`}
            >
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                {securityConfig.onlinePaymentEnabled ? 'verified' : 'info'}
              </span>
              <span className="font-body text-body-sm">
                {securityConfig.onlinePaymentEnabled
                  ? 'درگاه پرداخت آنلاین زرین‌پال هم‌اکنون فعال است و تمام تراکنش‌ها در سرور اعتبارسنجی می‌شوند.'
                  : 'در حال حاضر پرداخت آنلاین غیرفعال است (حالت آزمایشی/تسویه هماهنگ‌شده) و هیچ مبلغی به صورت اینترنتی از حساب شما برداشت نمی‌شود.'}
              </span>
            </div>
          )}

          <div className="flex flex-col gap-6">
            {activeDoc.sections.map((section) => (
              <section key={section.heading} className="flex flex-col gap-3">
                <h3 className="font-title text-title-md text-pearl">{section.heading}</h3>
                {section.paragraphs.map((p, idx) => (
                  <p key={idx} className="font-body text-body-md text-on-surface leading-relaxed">
                    {p}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="flex flex-col gap-2 pr-5 list-disc text-on-surface-variant">
                    {section.bullets.map((b, idx) => (
                      <li key={idx} className="font-body text-body-md leading-relaxed">
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </article>
      </section>
    </Layout>
  );
}

export default LegalPage;
