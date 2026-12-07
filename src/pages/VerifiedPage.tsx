import React from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { IMAGES } from '../data/mockData';

export default function VerifiedPage() {
  return (
    <Layout withAmbientGlow>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-16 flex flex-col gap-16">
        {/* Hero with Large Glowing Verified Badge */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-7 flex flex-col gap-gutter-md">
            <span className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                verified_user
              </span>
              استاندارد اعتماد آرایشگاه‌یار
            </span>
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
              اعتبار، پیش از ورود به پلتفرم
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
              در آرایشگاه‌یار هیچ مرکزی بدون راستی‌آزمایی مدارک صنفی و بهداشتی نمایش داده نمی‌شود. نشان «آرایشگاه تأییدشده» تضمین می‌کند که شما به یک مرکز معتبر، با تعرفه شفاف و هویت مشخص مراجعه می‌کنید.
            </p>
            <div className="pt-2">
              <Link
                to="/partner-register"
                className="min-h-[48px] px-7 py-3 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center gap-2"
              >
                <span>درخواست دریافت نشان</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-sm rounded-xl bg-surface-container/80 backdrop-blur-md border border-primary/50 p-10 flex flex-col items-center text-center gap-4 shadow-2xl">
              <div className="w-28 h-28 rounded-full bg-primary/15 border-2 border-primary p-1.5 flex items-center justify-center shadow-[0_0_40px_rgba(25,230,230,0.3)]">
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

        {/* Timeline: 4 Verification Steps */}
        <section className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
              مراحل دریافت نشان تأییدشده
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              فرآیند شفاف و مرحله‌ای پیش از فعال‌سازی پروفایل مرکز
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                  ۱
                </span>
                <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                  upload_file
                </span>
              </div>
              <h3 className="font-title text-title-lg text-pearl">ارسال مدارک آنلاین</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                بارگذاری پروانه کسب، اجاره‌نامه یا سند مالکیت، کارت ملی صاحب مرکز و عکس واقعی مغازه و محیط کار.
              </p>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                  ۲
                </span>
                <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                  fact_check
                </span>
              </div>
              <h3 className="font-title text-title-lg text-pearl">بررسی توسط تیم آرایشگاه‌یار</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                اصالت مدارک، تطابق آدرس در نقشه و شفافیت لیست خدمات و تعرفه‌ها به‌دقت بررسی می‌شود.
              </p>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-full bg-primary text-on-primary font-title text-title-md flex items-center justify-center tabular-nums">
                  ۳
                </span>
                <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                  check_circle
                </span>
              </div>
              <h3 className="font-title text-title-lg text-pearl">دریافت نشان تأییدشده</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                پس از تأیید نهایی، نشان فیروزه‌ای روی پروفایل و تمام کارت‌های مرکز فعال می‌شود.
              </p>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-10 h-10 rounded-full bg-surface-container-high border border-outline text-pearl font-title text-title-md flex items-center justify-center tabular-nums">
                  ۴
                </span>
                <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
                  store
                </span>
              </div>
              <h3 className="font-title text-title-lg text-pearl">بازرسی حضوری (اختیاری)</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                بازدید حضوری کارشناسان ما از تجهیزات استریل و فضای سالن به‌صورت اختیاری انجام می‌پذیرد.
              </p>
            </article>
          </div>
        </section>

        {/* Two Benefit Cards: Customer & Barber */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  person
                </span>
              </div>
              <h3 className="font-title text-title-lg text-pearl">مزیت نشان تأییدشده برای مشتری</h3>
            </div>
            <ul className="flex flex-col gap-2.5 text-body-md text-on-surface-variant">
              <li className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  check
                </span>
                اطمینان از مجوز رسمی و هویت واقعی آرایشگاه
              </li>
              <li className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  check
                </span>
                مقایسه قیمت‌های واقعی پیش از مراجعه حضوری
              </li>
              <li className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  check
                </span>
                دسترسی به نظرات واقعی مشتریان نوبت‌گرفته
              </li>
            </ul>
          </article>

          <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  content_cut
                </span>
              </div>
              <h3 className="font-title text-title-lg text-pearl">مزیت نشان تأییدشده برای آرایشگر</h3>
            </div>
            <ul className="flex flex-col gap-2.5 text-body-md text-on-surface-variant">
              <li className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  check
                </span>
                افزایش اعتماد مشتریان جدید و رزرو مستقیم نوبت
              </li>
              <li className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  check
                </span>
                تمایز از مراکز بدون مجوز و غیررسمی
              </li>
              <li className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                  check
                </span>
                امکان عرضه کالاهای آرایشی در فروشگاه آرایشگاه‌یار
              </li>
            </ul>
          </article>
        </section>

        {/* Commitment to Trust */}
        <section className="bg-surface-container-low border border-primary/40 rounded-xl p-8 md:p-12 text-center flex flex-col items-center gap-4">
          <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
            shield
          </span>
          <h2 className="font-headline text-headline-md text-pearl">تعهد ما به اعتماد</h2>
          <p className="font-body text-body-lg text-on-surface max-w-2xl text-pretty">
            پرداخت پول هرگز رتبه و نظرات را تغییر نمی‌دهد و محتوای تبلیغاتی همیشه مشخص می‌شود.
          </p>
          <Link
            to="/partner-register"
            className="mt-2 min-h-[48px] px-8 py-3 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center gap-2"
          >
            <span>درخواست دریافت نشان</span>
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
          </Link>
        </section>
      </main>
    </Layout>
  );
}
