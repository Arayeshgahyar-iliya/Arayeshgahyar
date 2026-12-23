import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { resolveSiteLogo } from '../lib/telegram';

type VerifiedTab = 'steps' | 'benefits' | 'commitment';

export default function VerifiedPage() {
  const { siteSettings } = useApp();
  const [activeTab, setActiveTab] = useState<VerifiedTab>('steps');

  return (
    <Layout withAmbientGlow>
      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-14 flex flex-col gap-10">
        {/* Compact Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <span className="inline-flex items-center self-start px-3.5 py-1.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              استاندارد اعتماد آرایشگاه‌یار
            </span>
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
              اعتبارسنجی واقعی، پیش از نمایش سالن
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              در آرایشگاه‌یار هیچ مرکزی بدون راستی‌آزمایی مدارک صنفی و بهداشتی نمایش داده نمی‌شود. نشان «آرایشگاه تأییدشده» یعنی هویت سالن و تعرفه خدمات آن بررسی و تأیید شده است.
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 pt-1">
              <Link
                to="/partner-register"
                className="btn-cta-indigo w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center leading-snug"
              >
                درخواست دریافت نشان و ثبت آرایشگاه
              </Link>
              <Link
                to="/salons"
                className="btn-cta-primary w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center leading-snug"
              >
                مشاهده سالن‌های تأییدشده
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-sm rounded-xl bg-surface-container/80 backdrop-blur-md border border-gold-verified/45 p-7 flex flex-col items-center text-center gap-3 shadow-2xl">
              {!siteSettings.appearance.hideSiteLogo && (
                <div className="w-24 h-24 rounded-full bg-gold-verified/10 border-2 border-gold-verified/60 p-1.5 flex items-center justify-center shadow-[0_0_40px_rgba(229,193,88,0.2)]">
                  <SafeImage
                    src={resolveSiteLogo(siteSettings)}
                    alt="لوگوی آرایشگاه‌یار"
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>
              )}
              <VerifiedBadge className="px-4 py-1.5 text-label-lg" />
              <p className="font-body text-body-md text-on-surface-variant">
                نشان تأیید داخلی پلتفرم آرایشگاه‌یار در شیراز
              </p>
            </div>
          </div>
        </section>

        {/* Tabbed Content (prevents excessive vertical scrolling) */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-surface-container border border-outline-variant">
            {(
              [
                { id: 'steps', label: 'مراحل دریافت نشان (۴ گام)' },
                { id: 'benefits', label: 'مزایا برای مشتری و آرایشگر' },
                { id: 'commitment', label: 'تعهد ما به بی‌طرفی' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-h-[46px] px-4 py-2 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center leading-snug transition-colors ${
                  activeTab === tab.id
                    ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                    : 'text-on-surface-variant hover:text-pearl'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'steps' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                  ۱
                </span>
                <h2 className="font-title text-title-lg text-pearl">ارسال مدارک آنلاین</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  بارگذاری پروانه کسب، اجاره‌نامه یا سند، کارت ملی و تصاویر واقعی محیط کار.
                </p>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                  ۲
                </span>
                <h2 className="font-title text-title-lg text-pearl">بررسی توسط کارشناسان</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  اصالت مدارک، تطابق آدرس روی نقشه و شفافیت لیست تعرفه‌ها به‌دقت کنترل می‌شود.
                </p>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                  ۳
                </span>
                <h2 className="font-title text-title-lg text-pearl">دریافت نشان تأییدشده</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  پس از تأیید نهایی، نشان فیروزه‌ای روی پروفایل و تمام کارت‌های مرکز فعال می‌شود.
                </p>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="w-10 h-10 rounded-full bg-surface-container-high border border-outline text-pearl font-title text-title-md flex items-center justify-center tabular-nums">
                  ۴
                </span>
                <h2 className="font-title text-title-lg text-pearl">بازرسی حضوری (اختیاری)</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  بازدید حضوری از تجهیزات استریل و محیط سالن برای ارتقای اعتماد مشتریان انجام می‌شود.
                </p>
              </article>
            </div>
          )}

          {activeTab === 'benefits' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <h2 className="font-title text-title-lg text-pearl">مزایای نشان تأییدشده برای مشتری</h2>
                <ul className="flex flex-col gap-2.5 pr-5 list-disc text-body-md text-on-surface-variant">
                  <li>اطمینان از مجوز رسمی و هویت واقعی آرایشگاه</li>
                  <li>مقایسه قیمت‌های واقعی و شفاف پیش از مراجعه حضوری</li>
                  <li>دسترسی به نظرات مشتریان نوبت‌گرفته</li>
                </ul>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <h2 className="font-title text-title-lg text-pearl">مزایای نشان تأییدشده برای آرایشگر</h2>
                <ul className="flex flex-col gap-2.5 pr-5 list-disc text-body-md text-on-surface-variant">
                  <li>افزایش اعتماد مشتریان جدید و دریافت نوبت آنلاین</li>
                  <li>تمایز شفاف از مراکز بدون مجوز و غیررسمی</li>
                  <li>امکان عرضه کالاهای آرایشی در فروشگاه آرایشگاه‌یار</li>
                </ul>
              </article>
            </div>
          )}

          {activeTab === 'commitment' && (
            <div className="bg-surface-container-low border border-primary/40 rounded-xl p-8 text-center flex flex-col items-center gap-4">
              <h2 className="font-headline text-headline-md text-pearl">تعهد ما به اعتماد و شفافیت</h2>
              <p className="font-body text-body-lg text-on-surface max-w-2xl text-pretty">
                پرداخت پول هرگز رتبه و نظرات را تغییر نمی‌دهد و اگر محتوای تبلیغاتی نمایش داده شود همیشه برچسب آن کاملاً واضح مشخص است.
              </p>
              <Link
                to="/partner-register"
                className="btn-cta-indigo mt-2 w-full sm:w-auto min-h-[48px] px-7 py-2.5 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center leading-snug"
              >
                شروع ثبت‌نام و ارسال مدارک آرایشگاه
              </Link>
            </div>
          )}
        </section>
      </main>
    </Layout>
  );
}
