import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { IMAGES } from '../data/mockData';

type AboutTab = 'how' | 'trust' | 'roadmap';

export default function AboutPage() {
  const [activeTab, setActiveTab] = useState<AboutTab>('how');

  return (
    <Layout withAmbientGlow>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-14 flex flex-col gap-10">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-4">
            <span className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              درباره پلتفرم آرایشگاه‌یار
            </span>
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
              اعتماد و شفافیت، پایه انتخاب آرایشگاه در شیراز
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              آرایشگاه‌یار پراکنده بودن اطلاعات، نامشخص بودن قیمت‌ها و ابهام در اعتبار مراکز را برطرف می‌کند تا با خیال راحت بهترین آرایشگاه را پیدا کرده و به‌صورت لحظه‌ای نوبت بگیرید.
            </p>
          </div>
          <div className="lg:col-span-5">
            <div className="rounded-xl bg-surface-container-low border border-outline p-gutter-md flex flex-col gap-3">
              <div className="h-44 rounded-xl bg-surface flex items-center justify-center p-4 border border-outline-variant">
                <SafeImage
                  src={IMAGES.logo}
                  alt="هویت بصری آرایشگاه‌یار"
                  className="w-36 h-36 rounded-full object-cover border border-primary/50 shadow-[0_0_32px_rgba(25,230,230,0.22)]"
                />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-title text-title-md text-pearl">شروع فعالیت از شیراز</span>
                <span className="font-label text-label-md text-primary">
                  پیدا کن • مقایسه کن • نوبت بگیر
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Tab Navigation */}
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-surface-container border border-outline-variant">
            {(
              [
                { id: 'how', label: 'روش کار در ۳ گام', icon: 'route' },
                { id: 'trust', label: 'منشور اعتماد و بی‌طرفی', icon: 'verified_user' },
                { id: 'roadmap', label: 'مسیر رشد آرایشگاه‌یار', icon: 'trending_up' },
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

          {activeTab === 'how' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                  search
                </span>
                <h2 className="font-title text-title-lg text-pearl">۱. پیدا کن</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  آرایشگاه‌های تأییدشده محله خود را در شیراز روی نقشه و فهرست صفحه‌بندی‌شده ببینید.
                </p>
              </article>
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                  compare_arrows
                </span>
                <h2 className="font-title text-title-lg text-pearl">۲. مقایسه کن</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  تعرفه خدمات، استادکاران، ساعت‌های آزاد و نظرات مشتریان نوبت‌گرفته را شفاف مقایسه کنید.
                </p>
              </article>
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                  calendar_month
                </span>
                <h2 className="font-title text-title-lg text-pearl">۳. نوبت بگیر</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  در چند ثانیه زمان دلخواه را بدون تداخل رزرو کنید و مستقیم تا جلوی مغازه مسیریابی نمایید.
                </p>
              </article>
            </div>
          )}

          {activeTab === 'trust' && (
            <div className="bg-surface-container-low border border-primary/40 rounded-xl p-6 md:p-8 flex flex-col gap-4">
              <h2 className="font-headline text-headline-md text-pearl">تعهد ما به اعتماد و صداقت</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md text-body-md text-on-surface">
                <div className="p-4 rounded-xl bg-surface-container border border-outline-variant">
                  پرداخت هزینه تبلیغاتی هرگز امتیاز بهتر نمی‌خرد و جایگاه واقعی مراکز را تغییر نمی‌دهد.
                </div>
                <div className="p-4 rounded-xl bg-surface-container border border-outline-variant">
                  ثبت نظر و امتیاز فقط پس از انجام واقعی نوبت از طریق حساب کاربری امکان‌پذیر است.
                </div>
                <div className="p-4 rounded-xl bg-surface-container border border-outline-variant">
                  تمامی مدارک صنفی سالن‌ها پیش از انتشار بررسی و در فضای خصوصی ایمن نگهداری می‌شوند.
                </div>
              </div>
            </div>
          )}

          {activeTab === 'roadmap' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              <article className="bg-surface-container border border-primary/50 rounded-xl p-gutter-lg flex flex-col gap-2">
                <span className="font-label text-label-md text-primary">مرحله اول (نسخه فعلی)</span>
                <h2 className="font-title text-title-lg text-pearl">راه‌اندازی در شیراز</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  پوشش آرایشگاه‌های مردانه تأییدشده در محله‌های مختلف شیراز به همراه فروشگاه تخصصی.
                </p>
              </article>
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-2">
                <span className="font-label text-label-md text-secondary">مرحله دوم</span>
                <h2 className="font-title text-title-lg text-pearl">گسترش خدمات و سالن‌ها</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  گسترش پلتفرم به سالن‌های زیبایی زنانه، مراکز تخصصی مراقبت پوست و خدمات بیشتر.
                </p>
              </article>
              <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-2">
                <span className="font-label text-label-md text-secondary">مرحله سوم</span>
                <h2 className="font-title text-title-lg text-pearl">امکانات پیشرفته</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  اعتبارسنجی گسترده، ابزارهای مدیریت هوشمند سالن‌ها و ارسال یادآور خودکار نوبت.
                </p>
              </article>
            </div>
          )}
        </section>

        {/* Closing CTA */}
        <section className="bg-surface-container border border-outline rounded-xl p-6 md:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-title text-title-lg text-pearl">
              آماده تجربه نوبت‌دهی شفاف و سریع هستید؟
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              همین حالا فهرست آرایشگاه‌های تأییدشده شیراز را ببینید یا مرکز خود را ثبت کنید.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/salons"
              className="min-h-[46px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center whitespace-nowrap"
            >
              مشاهده آرایشگاه‌های شیراز
            </Link>
            <Link
              to="/partner-register"
              className="min-h-[46px] px-6 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center hover:border-primary whitespace-nowrap"
            >
              ثبت رایگان آرایشگاه همکار
            </Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}
