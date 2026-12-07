import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformId, PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/mockData';
import { apiFetch } from '../lib/api';

function cleanHandle(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

export default function ContactPage() {
  const { siteSettings, authUser } = useApp();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (authUser) {
      setName((p) => p || authUser.full_name || '');
      setPhone((p) => p || authUser.phone || '');
    }
  }, [authUser]);

  const channels = useMemo<
    {
      name: string;
      handle: string;
      href: string;
      platform: PlatformId;
      external: boolean;
    }[]
  >(
    () => [
      {
        name: 'تلگرام',
        handle: cleanHandle(siteSettings.supportTelegram),
        href: siteSettings.supportTelegram,
        platform: 'telegram',
        external: true,
      },
      {
        name: 'اینستاگرام',
        handle: cleanHandle(siteSettings.instagramHandle),
        href: siteSettings.instagramHandle,
        platform: 'instagram',
        external: true,
      },
      {
        name: 'ایمیل',
        handle: siteSettings.supportEmail,
        href: `mailto:${siteSettings.supportEmail}`,
        platform: 'email',
        external: false,
      },
      {
        name: 'بله',
        handle: cleanHandle(siteSettings.baleHandle),
        href: siteSettings.baleHandle,
        platform: 'bale',
        external: true,
      },
      {
        name: 'ایتا',
        handle: cleanHandle(siteSettings.eitaaHandle),
        href: siteSettings.eitaaHandle,
        platform: 'eitaa',
        external: true,
      },
      {
        name: 'روبیکا',
        handle: cleanHandle(siteSettings.rubikaHandle),
        href: siteSettings.rubikaHandle,
        platform: 'rubika',
        external: true,
      },
    ],
    [siteSettings]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSending(true);
    try {
      await apiFetch('/api/v1/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          message: message.trim(),
        }),
      });
      setSent(true);
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ارسال پیام');
    } finally {
      setSending(false);
    }
  };

  return (
    <Layout>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-16 flex flex-col gap-14">
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl">
              با آرایشگاه‌یار در ارتباط باشید
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant">
              نام نمایشی تمام کانال‌ها و صفحات رسمی: {siteSettings.platformName}
            </p>
          </div>
          <SafeImage
            src={IMAGES.logo}
            alt="لوگوی آرایشگاه‌یار"
            className="w-16 h-16 md:w-20 md:h-20 rounded-full object-cover border border-primary/50 shadow-[0_0_24px_rgba(25,230,230,0.2)] shrink-0"
          />
        </section>

        {/* Large Contact Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {channels.map((ch) => (
            <a
              key={ch.name}
              href={ch.href}
              target={ch.external ? '_blank' : undefined}
              rel={ch.external ? 'noopener noreferrer' : undefined}
              className="bg-surface-container border border-outline-variant hover:border-primary rounded-lg p-gutter-lg flex items-center justify-between transition-transform hover:-translate-y-1"
            >
              <div>
                <h2 className="font-title text-title-lg text-pearl">{ch.name}</h2>
                <p className="font-body text-body-md text-primary" dir="ltr">
                  {ch.handle}
                </p>
              </div>
              <PlatformLogo platform={ch.platform} size="lg" className="rounded-xl shadow-md" />
            </a>
          ))}
        </section>

        {/* Dedicated Bot Card */}
        <section className="bg-surface-container-low border border-primary/50 rounded-xl p-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-lg bg-surface-container border border-primary/40 flex items-center justify-center shrink-0">
              <PlatformLogo platform="telegram" size="md" />
            </div>
            <div>
              <h2 className="font-title text-title-lg text-pearl">
                ربات سفارش کالا و اطلاعیه‌های نوبت
              </h2>
              <p className="font-body text-body-md text-primary" dir="ltr">
                {cleanHandle(siteSettings.storeBotHandle)}
              </p>
            </div>
          </div>
          <a
            href={siteSettings.storeBotHandle}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center gap-2 shrink-0"
          >
            <span>باز کردن ربات تلگرام</span>
            <PlatformLogo platform="telegram" size="sm" />
          </a>
        </section>

        {/* Contact Form & FAQs Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Simple Contact Form */}
          <div className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-pearl">ارسال پیام</h2>
            {errorMsg && (
              <div className="p-3 rounded-md bg-error/15 border border-error/40 text-error font-label text-label-sm">
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="c-name" className="font-label text-label-md text-on-surface">
                  نام
                </label>
                <input
                  id="c-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (sent) setSent(false);
                  }}
                  className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="c-phone" className="font-label text-label-md text-on-surface">
                  شماره تماس (۱۱ رقمی)
                </label>
                <input
                  id="c-phone"
                  type="tel"
                  required
                  dir="ltr"
                  placeholder="09170000000"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (sent) setSent(false);
                  }}
                  className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="c-msg" className="font-label text-label-md text-on-surface">
                  پیام شما
                </label>
                <textarea
                  id="c-msg"
                  rows={4}
                  required
                  minLength={5}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (sent) setSent(false);
                  }}
                  className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={sending}
                className="w-full min-h-[48px] rounded-full bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
              >
                {sending ? 'در حال ارسال...' : sent ? 'پیام شما در سامانه ثبت شد' : 'ارسال پیام'}
              </button>
            </form>
            <Link
              to="/complaints"
              className="text-center font-label text-label-md text-primary hover:underline pt-1"
            >
              ثبت شکایت یا نظر درباره یک آرایشگاه
            </Link>
          </div>

          {/* FAQ Accordions */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            <h2 className="font-headline text-headline-md text-pearl">سؤالات متداول</h2>

            <div className="flex flex-col gap-3">
              <h3 className="font-title text-title-md text-primary">برای مشتریان</h3>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4 group" open>
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  آرایشگاه‌یار چه تفاوتی با فهرست آرایشگاه‌ها دارد؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  همه مراکز پیش از ورود احراز هویت می‌شوند، قیمت خدمات شفاف است و فقط مشتریان نوبت‌گرفته امکان ثبت نظر دارند.
                </p>
              </details>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4">
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  آیا پرداخت پول روی رتبه تأثیر دارد؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  خیر؛ پرداخت پول هرگز رتبه یا نظرات را تغییر نمی‌دهد.
                </p>
              </details>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4">
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  نوبت چطور ثبت می‌شود؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  خدمت، آرایشگر و بازه زمانی آزاد را به‌صورت لحظه‌ای رزرو می‌کنید تا از تداخل نوبت جلوگیری شود.
                </p>
              </details>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4">
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  چطور تا مغازه مسیریابی کنم؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  با دکمه «مسیریابی تا مغازه» می‌توانید مستقیم از نشان، بلد، گوگل مپ یا ویز استفاده کنید.
                </p>
              </details>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4">
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  چه کسی می‌تواند نظر بدهد و کالاها چطور سفارش داده می‌شوند؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  فقط مشتریان پس از اتمام نوبت نظر می‌دهند. سفارش کالاها هم از طریق سبد خرید آنلاین و هم ربات تلگرام قابل ثبت است.
                </p>
              </details>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="font-title text-title-md text-primary">برای آرایشگاه‌ها</h3>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4">
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  ثبت آرایشگاه رایگان است؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  بله، ثبت آرایشگاه در دوره اولیه رایگان است.
                </p>
              </details>
              <details className="bg-surface-container border border-outline-variant rounded-lg p-4">
                <summary className="cursor-pointer font-title text-title-md text-pearl flex items-center justify-between">
                  نشان تأییدشده چطور داده می‌شود؟
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    expand_more
                  </span>
                </summary>
                <p className="font-body text-body-md text-on-surface-variant mt-2">
                  با ارسال آنلاین پروانه کسب، سند یا اجاره‌نامه، کارت ملی و تصاویر سالن و بررسی توسط تیم ما.
                </p>
              </details>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
