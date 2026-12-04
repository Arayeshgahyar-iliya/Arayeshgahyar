import React from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { IMAGES } from '../data/mockData';

export default function AboutPage() {
  return (
    <Layout withAmbientGlow>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-16 flex flex-col gap-16">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-4">
            <span className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              درباره آرایشگاه‌یار
            </span>
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
              اعتماد، مهم‌ترین سرمایه آرایشگاه‌یار
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              انتخاب آرایشگاه معمولاً با پرس‌وجو از آشنایان و جست‌وجو در شبکه‌های اجتماعی انجام می‌شود؛ جایی که اطلاعات پراکنده، قیمت‌ها نامشخص و اعتبار مراکز معلوم نیست. آرایشگاه‌یار مرجعی قابل‌اعتماد برای خدمات، قیمت، اعتبار و رزرو نوبت است.
            </p>
          </div>
          <div className="lg:col-span-5">
            <div className="rounded-xl bg-surface-container-low border border-outline p-gutter-lg flex flex-col gap-4">
              <div className="h-56 rounded-lg bg-surface flex items-center justify-center p-4 border border-outline-variant">
                <SafeImage
                  src={IMAGES.logo}
                  alt="هویت بصری آرایشگاه‌یار"
                  className="w-44 h-44 rounded-full object-cover border border-primary/50 shadow-[0_0_32px_rgba(25,230,230,0.22)]"
                />
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-title text-title-md text-pearl">شروع از شیراز</span>
                <span className="font-label text-label-md text-primary">
                  پیدا کن • مقایسه کن • نوبت بگیر
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works (3 Steps) */}
        <section className="flex flex-col gap-gutter-lg">
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
            روش کار
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                search
              </span>
              <h3 className="font-title text-title-lg text-pearl">۱. پیدا کن</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                آرایشگاه‌های تأییدشده محله خود را در شیراز روی نقشه و فهرست ببینید.
              </p>
            </article>
            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                compare_arrows
              </span>
              <h3 className="font-title text-title-lg text-pearl">۲. مقایسه کن</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                تعرفه خدمات، زمان آزاد و نظرات مشتریان نوبت‌گرفته را شفاف مقایسه کنید.
              </p>
            </article>
            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                calendar_month
              </span>
              <h3 className="font-title text-title-lg text-pearl">۳. نوبت بگیر</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                در چند ثانیه زمان دلخواه را رزرو کنید و مستقیم تا جلوی مغازه مسیریابی نمایید.
              </p>
            </article>
          </div>
        </section>

        {/* Commitment to Trust */}
        <section className="bg-surface-container-low border border-primary/40 rounded-xl p-8 md:p-10 flex flex-col gap-4">
          <h2 className="font-headline text-headline-md text-pearl">تعهد ما به اعتماد</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md text-body-md text-on-surface">
            <div className="p-4 rounded-lg bg-surface-container border border-outline-variant">
              پرداخت پول هرگز امتیاز بهتر نمی‌خرد و رتبه مراکز را تغییر نمی‌دهد.
            </div>
            <div className="p-4 rounded-lg bg-surface-container border border-outline-variant">
              نظرات فقط توسط مشتریانی ثبت می‌شود که واقعاً از پلتفرم نوبت گرفته‌اند.
            </div>
            <div className="p-4 rounded-lg bg-surface-container border border-outline-variant">
              در صورت وجود محتوای تبلیغاتی، برچسب آن همیشه به‌صورت شفاف مشخص می‌شود.
            </div>
          </div>
        </section>

        {/* Growth Roadmap */}
        <section className="flex flex-col gap-gutter-lg">
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
            مسیر رشد آرایشگاه‌یار
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
            <article className="bg-surface-container border border-primary/50 rounded-lg p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-md text-primary">مرحله اول (نسخه فعلی)</span>
              <h3 className="font-title text-title-lg text-pearl">راه‌اندازی در شیراز</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                نسخه اولیه با آرایشگاه‌های مردانه همکار و تأییدشده در محله‌های مختلف شیراز.
              </p>
            </article>
            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-md text-secondary">مرحله دوم</span>
              <h3 className="font-title text-title-lg text-pearl">گسترش خدمات و سالن‌ها</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                گسترش پلتفرم به سالن‌های زیبایی زنانه، مراکز تخصصی مراقبت پوست و ناخن.
              </p>
            </article>
            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-2">
              <span className="font-label text-label-md text-secondary">مرحله سوم</span>
              <h3 className="font-title text-title-lg text-pearl">توسعه امکانات هوشمند</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                اعتبارسنجی گسترده، پنل پیشرفته فروش کالا، مدیریت نوبت‌ها و گزارش‌گیری دقیق.
              </p>
            </article>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="bg-surface-container border border-outline rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-title text-title-lg text-pearl">
              آماده تجربه نوبت‌دهی شفاف هستید؟
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              همین حالا آرایشگاه‌های تأییدشده شیراز را ببینید.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/salons"
              className="min-h-[48px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
            >
              مشاهده آرایشگاه‌ها
            </Link>
            <Link
              to="/partner-register"
              className="min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg inline-flex items-center hover:border-primary"
            >
              ثبت آرایشگاه
            </Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}
