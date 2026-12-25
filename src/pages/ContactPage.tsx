import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PlatformId, PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { useApp } from '../context/AppContext';
import { apiFetch, type BotProtectionPayload } from '../lib/api';
import { resolveEmailHref, resolveSiteLogo, resolveSocialUrl, resolveTelegramBotUrl } from '../lib/telegram';

function cleanHandle(url: string | null | undefined): string {
  return (url || '').replace(/^https?:\/\//, '');
}

function optionalExternalUrl(platform: string, raw: string | undefined): string {
  return resolveSocialUrl(platform, raw);
}

export default function ContactPage() {
  const { siteSettings, authUser } = useApp();
  const [sectionTab, setSectionTab] = useState<'form' | 'faq'>('form');
  const [faqGroup, setFaqGroup] = useState<'customers' | 'salons'>('customers');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);

  useEffect(() => {
    if (authUser) {
      setName((p) => p || authUser.full_name || '');
      setPhone((p) => p || authUser.phone || '');
    }
  }, [authUser]);

  const appearance = siteSettings.appearance;

  const channels = useMemo<
    {
      name: string;
      handle: string;
      href: string;
      platform: PlatformId;
      external: boolean;
    }[]
  >(
    () =>
      [
        ...(appearance.showSupportTelegram !== false
          ? [
              {
                name: 'تلگرام',
                handle: cleanHandle(siteSettings.supportTelegram),
                href: optionalExternalUrl('telegram', siteSettings.supportTelegram),
                platform: 'telegram' as const,
                external: true,
              },
            ]
          : []),
        ...(siteSettings.supportEmail?.trim()
          ? [
              {
                name: siteSettings.supportEmail.trim().toLowerCase().endsWith('@atomicmail.io')
                  ? 'ایمیل Atomic Mail'
                  : 'ایمیل',
                handle: siteSettings.supportEmail.trim(),
                href: resolveEmailHref(siteSettings.supportEmail),
                platform: 'email' as const,
                external: false,
              },
            ]
          : []),
        ...(appearance.showInstagram !== false
          ? [
              {
                name: 'اینستاگرام',
                handle: cleanHandle(siteSettings.instagramHandle),
                href: optionalExternalUrl('instagram', siteSettings.instagramHandle),
                platform: 'instagram' as const,
                external: true,
              },
            ]
          : []),
        ...(appearance.showBale !== false
          ? [
              {
                name: 'بله',
                handle: cleanHandle(siteSettings.baleHandle),
                href: optionalExternalUrl('bale', siteSettings.baleHandle),
                platform: 'bale' as const,
                external: true,
              },
            ]
          : []),
        ...(appearance.showEitaa !== false
          ? [
              {
                name: 'ایتا',
                handle: cleanHandle(siteSettings.eitaaHandle),
                href: optionalExternalUrl('eitaa', siteSettings.eitaaHandle),
                platform: 'eitaa' as const,
                external: true,
              },
            ]
          : []),
        ...(appearance.showRubika !== false
          ? [
              {
                name: 'روبیکا',
                handle: cleanHandle(siteSettings.rubikaHandle),
                href: optionalExternalUrl('rubika', siteSettings.rubikaHandle),
                platform: 'rubika' as const,
                external: true,
              },
            ]
          : []),
      ].filter((ch) => Boolean(ch.href)),
    [siteSettings, appearance]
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
          ...botPayload,
        }),
      });
      setSent(true);
      setMessage('');
      setBotResetKey((k) => k + 1);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ارسال پیام');
    } finally {
      setSending(false);
    }
  };

  return (
    <Layout>
      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-16 flex flex-col gap-14">
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl">
              با آرایشگاه‌یار در ارتباط باشید
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant">
              نام نمایشی تمام کانال‌ها و صفحات رسمی: {siteSettings.platformName}
            </p>
          </div>
          {!appearance.hideSiteLogo && (
            <SafeImage
              src={resolveSiteLogo(siteSettings)}
              alt="لوگوی آرایشگاه‌یار"
              className="w-16 h-16 md:w-20 md:h-20 rounded-full object-cover border border-gold-verified/50 shadow-[0_0_24px_rgba(229,193,88,0.16)] shrink-0"
            />
          )}
        </section>

        {/* Compact Contact Channels Strip on Mobile + Grid on Desktop */}
        {channels.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex overflow-x-auto pb-1.5 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
              {channels.map((ch) => (
                <a
                  key={ch.name}
                  href={ch.href}
                  target={ch.external ? '_blank' : undefined}
                  rel={ch.external ? 'noopener noreferrer' : undefined}
                  className="min-w-[230px] sm:min-w-0 bg-surface-container border border-outline-variant hover:border-gold-verified/60 rounded-xl p-gutter-md flex items-center justify-between gap-3 transition-transform hover:-translate-y-0.5 shrink-0"
                >
                  <div>
                    <h2 className="font-title text-title-md text-pearl">{ch.name}</h2>
                    <p className="font-body text-body-sm text-gold-verified" dir="ltr">
                      {ch.handle}
                    </p>
                  </div>
                  <PlatformLogo platform={ch.platform} size="lg" className="rounded-xl shadow-md" />
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Dedicated Bot Card */}
        {appearance.showStoreBot !== false && Boolean(siteSettings.storeBotHandle?.trim()) && (
          <section className="bg-surface-container-low border border-[#38bdf8]/40 rounded-xl p-gutter-md md:p-gutter-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-surface-container border border-[#38bdf8]/40 flex items-center justify-center shrink-0">
                <PlatformLogo platform="telegram" size="md" />
              </div>
              <div>
                <h2 className="font-title text-title-lg text-pearl">
                  ربات سفارش و پرداخت محصول در تلگرام
                </h2>
                <p className="font-body text-body-md text-[#38bdf8]" dir="ltr">
                  {cleanHandle(siteSettings.storeBotHandle)}
                </p>
              </div>
            </div>
            <a
              href={resolveTelegramBotUrl(siteSettings)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-cta-telegram w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl font-label text-label-md inline-flex items-center justify-center gap-2 shrink-0 text-center leading-snug"
            >
              <span>باز کردن ربات تلگرام</span>
              <PlatformLogo platform="telegram" size="sm" />
            </a>
          </section>
        )}

        {/* Interactive Switch: Contact Form vs FAQ */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col sm:flex-row gap-2 p-1.5 rounded-xl bg-surface-container border border-outline-variant">
            <button
              type="button"
              onClick={() => setSectionTab('form')}
              className={`flex-1 min-h-[46px] px-4 py-2 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center leading-snug transition-colors ${
                sectionTab === 'form'
                  ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              ارسال پیام مستقیم به پشتیبانی
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('faq')}
              className={`flex-1 min-h-[46px] px-4 py-2 rounded-xl font-label text-label-md inline-flex items-center justify-center text-center leading-snug transition-colors ${
                sectionTab === 'faq'
                  ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              سؤالات متداول مشتریان و سالن‌ها
            </button>
          </div>

          {sectionTab === 'form' ? (
          <div className="max-w-2xl w-full mx-auto bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-headline text-headline-md text-pearl">ارسال پیام به تیم پشتیبانی</h2>
              <p className="font-label text-label-sm text-on-surface-variant mt-1">
                پیام شما ثبت و بررسی می‌شود؛ اگر درباره نوبت یا آرایشگاهی شکایت دارید، از دکمه زیر وارد صفحه شکایات شوید.
              </p>
            </div>
            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="c-name" className="font-label text-label-md text-on-surface">
                    نام و نام خانوادگی
                  </label>
                  <input
                    id="c-name" name="name" autoComplete="name"
                    type="text"
                    required
                    placeholder="مثلاً محمد کریمی"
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
                    شماره موبایل
                  </label>
                  <input
                    id="c-phone"
                    type="tel" name="tel" autoComplete="tel" inputMode="tel"
                    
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
                  <span className="font-label text-label-sm text-on-surface-variant">
                    ۱۱ رقم با ۰۹ (برای اطلاع‌رسانی پاسخ پیام)
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="c-msg" className="font-label text-label-md text-on-surface">
                  متن پیام شما
                </label>
                <textarea
                  id="c-msg"
                  rows={4}
                  required
                  minLength={5}
                  placeholder="سؤال یا پیام خود را اینجا بنویسید..."
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (sent) setSent(false);
                  }}
                  className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  حداقل ۵ حرف بنویسید تا پیام به‌درستی ثبت شود.
                </span>
              </div>
              <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
              {sent && (
                <StatusAlert
                  variant="success"
                  message="پیام شما با موفقیت ثبت شد و تیم پشتیبانی در کوتاه‌ترین زمان آن را بررسی می‌کند."
                  onDismiss={() => setSent(false)}
                />
              )}
              {errorMsg && (
                <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
              )}
              <button
                type="submit"
                disabled={sending}
                className={`w-full min-h-[48px] rounded-xl font-label text-label-lg disabled:opacity-50 ${
                  sent ? 'ay-btn-success font-semibold' : 'btn-cta-primary'
                }`}
              >
                {sending ? 'در حال ارسال پیام...' : sent ? 'پیام شما با موفقیت ثبت شد ✓' : 'ارسال پیام به پشتیبانی'}
              </button>
            </form>
            <Link
              to="/complaints"
              className="min-h-[42px] rounded-xl bg-surface-container-low border border-outline text-primary font-label text-label-sm flex items-center justify-center hover:border-primary"
            >
              ورود به بخش ثبت شکایت یا نظر درباره آرایشگاه ←
            </Link>
          </div>
          ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-headline text-headline-md text-pearl">سؤالات متداول</h2>
              <div className="inline-flex p-1 rounded-xl bg-surface-container border border-outline-variant">
                <button
                  type="button"
                  onClick={() => setFaqGroup('customers')}
                  className={`min-h-[40px] px-4 rounded-lg font-label text-label-sm whitespace-nowrap transition-colors ${
                    faqGroup === 'customers' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-pearl'
                  }`}
                >
                  پرسش‌های مشتریان
                </button>
                <button
                  type="button"
                  onClick={() => setFaqGroup('salons')}
                  className={`min-h-[40px] px-4 rounded-lg font-label text-label-sm whitespace-nowrap transition-colors ${
                    faqGroup === 'salons' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-pearl'
                  }`}
                >
                  پرسش‌های آرایشگاه‌ها
                </button>
              </div>
            </div>

            {faqGroup === 'customers' && (
            <div className="flex flex-col gap-3">
              <details className="bg-surface-container border border-outline-variant rounded-xl p-4 group" open>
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
            )}

            {faqGroup === 'salons' && (
            <div className="flex flex-col gap-3">
              <details className="bg-surface-container border border-outline-variant rounded-xl p-4" open>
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
              <details className="bg-surface-container border border-outline-variant rounded-xl p-4">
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
            )}
          </div>
          )}
        </section>
      </main>
    </Layout>
  );
}
