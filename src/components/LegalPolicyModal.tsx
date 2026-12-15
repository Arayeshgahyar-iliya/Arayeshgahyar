import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { buildLegalDocuments, type LegalTabId } from '../data/legalPolicies';

export function LegalPolicyModal() {
  const { legalModalTab, closeLegalModal, openLegalModal, securityConfig, siteSettings } = useApp();
  const [activeTab, setActiveTab] = useState<LegalTabId>('terms');

  useEffect(() => {
    if (legalModalTab) {
      setActiveTab(legalModalTab);
    }
  }, [legalModalTab]);

  if (!legalModalTab) return null;

  const docs = buildLegalDocuments({
    onlinePaymentEnabled: securityConfig.onlinePaymentEnabled,
    defaultCommissionRate: siteSettings.defaultCommissionRate,
    botMode: securityConfig.mode,
  });

  const currentDoc = docs.find((d) => d.id === activeTab) ?? docs[0];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="مطالعه قوانین و سیاست‌های آرایشگاه‌یار"
    >
      <div
        onClick={closeLegalModal}
        className="absolute inset-0 bg-surface/85 backdrop-blur-md"
      />
      <div className="relative w-full max-w-3xl max-h-[88vh] rounded-xl bg-surface-container-low border border-outline shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-outline-variant flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-primary text-headline-sm" aria-hidden="true">
              {currentDoc.icon}
            </span>
            <div>
              <h2 className="font-title text-title-md text-pearl">{currentDoc.title}</h2>
              <span className="font-label text-label-sm text-on-surface-variant">
                {currentDoc.updatedAtFa}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={closeLegalModal}
            aria-label="بستن پنجره قوانین"
            className="w-10 h-10 rounded-full bg-surface-container border border-outline-variant text-pearl hover:border-primary flex items-center justify-center"
          >
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        {/* Document Tabs */}
        <div className="px-4 sm:px-5 pt-3 border-b border-outline-variant flex flex-wrap gap-2">
          {docs.map((doc) => {
            const active = doc.id === currentDoc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => {
                  setActiveTab(doc.id);
                  openLegalModal(doc.id);
                }}
                className={`min-h-[40px] px-3.5 py-2 rounded-t-lg font-label text-label-md border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'border-primary text-primary bg-primary/10'
                    : 'border-transparent text-on-surface-variant hover:text-pearl'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  {doc.icon}
                </span>
                <span>{doc.shortTitle}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-5">
          <div className="p-3.5 rounded-lg bg-surface-container border border-outline-variant">
            <p className="font-body text-body-md text-on-surface leading-relaxed">
              {currentDoc.summary}
            </p>
          </div>

          {currentDoc.id === 'payment' && (
            <div
              className={`p-3.5 rounded-lg border flex items-center gap-3 ${
                securityConfig.onlinePaymentEnabled
                  ? 'bg-success/10 border-success/40 text-success'
                  : 'bg-warning/10 border-warning/40 text-warning'
              }`}
            >
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                {securityConfig.onlinePaymentEnabled ? 'verified' : 'info'}
              </span>
              <span className="font-label text-label-md">
                {securityConfig.onlinePaymentEnabled
                  ? 'وضعیت فعلی درگاه: درگاه پرداخت آنلاین زرین‌پال فعال است.'
                  : 'وضعیت فعلی درگاه: پرداخت آنلاین غیرفعال است (تسویه حضوری/هماهنگ‌شده بدون کسر وجه اینترنتی).'}
              </span>
            </div>
          )}

          {currentDoc.sections.map((section) => (
            <section key={section.heading} className="flex flex-col gap-2.5">
              <h3 className="font-title text-title-md text-pearl">{section.heading}</h3>
              {section.paragraphs.map((p, idx) => (
                <p key={idx} className="font-body text-body-md text-on-surface-variant leading-relaxed">
                  {p}
                </p>
              ))}
              {section.bullets && (
                <ul className="flex flex-col gap-2 pr-4 list-disc text-on-surface-variant">
                  {section.bullets.map((b, idx) => (
                    <li key={idx} className="font-body text-body-sm leading-relaxed">
                      {b}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-outline-variant bg-surface-container flex flex-wrap items-center justify-between gap-3">
          <Link
            to={`/legal/${currentDoc.id}`}
            onClick={closeLegalModal}
            className="font-label text-label-md text-primary hover:underline inline-flex items-center gap-1"
          >
            <span>مشاهده در صفحه اختصاصی</span>
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              open_in_new
            </span>
          </Link>
          <button
            type="button"
            onClick={closeLegalModal}
            className="min-h-[42px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md"
          >
            مطالعه کردم و بستن
          </button>
        </div>
      </div>
    </div>
  );
}
