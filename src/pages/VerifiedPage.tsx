import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { IMAGES } from '../data/mockData';

type VerifiedTab = 'steps' | 'benefits' | 'commitment';

export default function VerifiedPage() {
  const [activeTab, setActiveTab] = useState<VerifiedTab>('steps');

  return (
    <Layout withAmbientGlow>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-14 flex flex-col gap-10">
        {/* Compact Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <span className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                verified_user
              </span>
              استاندارد اعتماد آرایشگاه‌یار
            </span>
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
              اعتبارسنجی واقعی، پیش از نمایش سالن
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              در آرایشگاه‌یار هیچ مرکزی بدون راستی‌آزمایی مدارک صنفی و بهداشتی نمایش داده نمی‌شود. نشان «آرایشگاه تأییدشده» یعنی هویت سالن و تعرفه خدمات آن بررسی و تأیید شده است.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/partner-register"
                className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>درخواست دریافت نشان و ثبت آرایشگاه</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
              <Link
                to="/salons"
                className="min-h-[48px] px-6 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center hover:border-primary whitespace-nowrap"
              >
                مشاهده سالن‌های تأییدشده
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-sm rounded-xl bg-surface-container/80 backdrop-blur-md border border-primary/50 p-7 flex flex-col items-center text-center gap-3 shadow-2xl">
              <div className="w-24 h-24 rounded-full bg-primary/15 border-2 border-primary p-1.5 flex items-center justify-center shadow-[0_0_40px_rgba(25,230,230,0.3)]">
                <SafeImage
                  src={IMAGES.logo}
                  alt="لوگوی رسمی آرایشگاه‌یار"
                  className="w-full h-full rounded-full object-cover"
                />
              </div>
              <VerifiedBadge className="px-4 py-1.5 text-label-lg" />
              <p className="font-body text-body-md text-on-surface-variant">
                نشان رسمی اعتبارسنجی آرایشگاه‌یار در شیراز
              </p>
            </div>
          </div>
        </section>

        {/* Tabbed Content (prevents excessive vertical scrolling) */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-surface-container border border-outline-variant">
            {(
              [
                { id: 'steps', label: 'مراحل دریافت نشان (۴ گام)', icon: 'fact_check' },
                { id: 'benefits', label: 'مزایا برای مشتری و آرایشگر', icon: 'groups' },
                { id: 'commitment', label: 'تعهد ما به بی‌طرفی', icon: 'shield' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-h-[46px] px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                    : 'text-on-surface-variant hover:text-pearl'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {activeTab === 'steps' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                    ۱
                  </span>
                  <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                    upload_file
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-pearl">ارسال مدارک آنلاین</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  بارگذاری پروانه کسب، اجاره‌نامه یا سند، کارت ملی و تصاویر واقعی محیط کار.
                </p>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                    ۲
                  </span>
                  <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                    fact_check
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-pearl">بررسی توسط کارشناسان</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  اصالت مدارک، تطابق آدرس روی نقشه و شفافیت لیست تعرفه‌ها به‌دقت کنترل می‌شود.
                </p>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                    ۳
                  </span>
                  <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                    check_circle
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-pearl">دریافت نشان تأییدشده</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  پس از تأیید نهایی، نشان فیروزه‌ای روی پروفایل و تمام کارت‌های مرکز فعال می‌شود.
                </p>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-full bg-surface-container-high border border-outline text-pearl font-title text-title-md flex items-center justify-center tabular-nums">
                    ۴
                  </span>
                  <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                    store
                  </span>
                </div>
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
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      person
                    </span>
                  </div>
                  <h2 className="font-title text-title-lg text-pearl">مزایای نشان تأییدشده برای مشتری</h2>
                </div>
                <ul className="flex flex-col gap-2.5 text-body-md text-on-surface-variant">
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">check</span>
                    اطمینان از مجوز رسمی و هویت واقعی آرایشگاه
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">check</span>
                    مقایسه قیمت‌های واقعی و شفاف پیش از مراجعه حضوری
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">check</span>
                    دسترسی به نظرات مشتریان نوبت‌گرفته
                  </li>
                </ul>
              </article>

              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      content_cut
                    </span>
                  </div>
                  <h2 className="font-title text-title-lg text-pearl">مزایای نشان تأییدشده برای آرایشگر</h2>
                </div>
                <ul className="flex flex-col gap-2.5 text-body-md text-on-surface-variant">
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">check</span>
                    افزایش اعتماد مشتریان جدید و دریافت نوبت آنلاین
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">check</span>
                    تمایز شفاف از مراکز بدون مجوز و غیررسمی
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">check</span>
                    امکان عرضه کالاهای آرایشی در فروشگاه آرایشگاه‌یار
                  </li>
                </ul>
              </article>
            </div>
          )}

          {activeTab === 'commitment' && (
            <div className="bg-surface-container-low border border-primary/40 rounded-xl p-8 text-center flex flex-col items-center gap-4">
              <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                shield
              </span>
              <h2 className="font-headline text-headline-md text-pearl">تعهد ما به اعتماد و شفافیت</h2>
              <p className="font-body text-body-lg text-on-surface max-w-2xl text-pretty">
                پرداخت پول هرگز رتبه و نظرات را تغییر نمی‌دهد و اگر محتوای تبلیغاتی نمایش داده شود همیشه برچسب آن کاملاً واضح مشخص است.
              </p>
              <Link
                to="/partner-register"
                className="mt-2 min-h-[48px] px-7 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>شروع ثبت‌نام و ارسال مدارک آرایشگاه</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>
          )}
        </section>
      </main>
    </Layout>
  );
}
