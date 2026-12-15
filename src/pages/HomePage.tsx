import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PaginationControls } from '../components/PaginationControls';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, SHIRAZ_NEIGHBORHOODS, formatToman, toFaDigits } from '../data/mockData';

type HomeShowcaseTab = 'salons' | 'store' | 'trust';

const CUSTOMER_TESTIMONIALS = [
  {
    id: 't1',
    initial: 'م',
    name: 'محمدحسین کاظمی',
    rating: '۵٫۰',
    quote:
      '«دقیقاً سر ساعت نوبتم پذیرش شدم و تعرفه خدمات قبل از مراجعه کاملاً مشخص بود. مسیریابی تا جلوی مغازه هم خیلی دقیق عمل کرد.»',
  },
  {
    id: 't2',
    initial: 'س',
    name: 'سهراب رضایی',
    rating: '۴٫۸',
    quote:
      '«مقایسه خدمات و زمان‌های خالی آرایشگاه‌های قصردشت و معالی‌آباد در یک صفحه باعث شد خیلی سریع بهترین گزینه را انتخاب کنم.»',
  },
  {
    id: 't3',
    initial: 'ا',
    name: 'امیرعلی فرهادی',
    rating: '۴٫۷',
    quote:
      '«محیط سالن کاملاً مطابق استانداردهای بهداشتی بود و وجود نشان تأییدشده واقعاً خیال آدم را از کیفیت خدمات راحت می‌کند.»',
  },
];

export function HomePage() {
  const {
    salons,
    products,
    siteSettings,
    featureFlags,
    openNavigation,
    addToCart,
    openCartDrawer,
  } = useApp();

  const [neighborhood, setNeighborhood] = useState('all');
  const [service, setService] = useState('all');
  const [filteredNeighborhood, setFilteredNeighborhood] = useState('all');
  const [filteredService, setFilteredService] = useState('all');

  const [activeShowcase, setActiveShowcase] = useState<HomeShowcaseTab>('salons');
  const [salonPage, setSalonPage] = useState(1);
  const [productPage, setProductPage] = useState(1);
  const [addingProductId, setAddingProductId] = useState<string | null>(null);

  const storeEnabled = featureFlags.store !== false;
  const womenEnabled = featureFlags.women_section === true;

  const visibleSalons = useMemo(
    () =>
      salons.filter((s) => {
        if (!womenEnabled && (s.genderTarget || 'men') === 'women') return false;
        const matchesNh = filteredNeighborhood === 'all' || s.neighborhood === filteredNeighborhood;
        const matchesSvc =
          filteredService === 'all' || (s.services || []).some((sv) => sv.name === filteredService);
        return matchesNh && matchesSvc;
      }),
    [salons, womenEnabled, filteredNeighborhood, filteredService]
  );

  const salonsPerPage = 3;
  const totalSalonPages = Math.max(1, Math.ceil(visibleSalons.length / salonsPerPage));
  const currentSalonPage = Math.min(salonPage, totalSalonPages);
  const pagedSalons = visibleSalons.slice(
    (currentSalonPage - 1) * salonsPerPage,
    currentSalonPage * salonsPerPage
  );

  const productsPerPage = 4;
  const totalProductPages = Math.max(1, Math.ceil(products.length / productsPerPage));
  const currentProductPage = Math.min(productPage, totalProductPages);
  const pagedProducts = products.slice(
    (currentProductPage - 1) * productsPerPage,
    currentProductPage * productsPerPage
  );

  const salonsSearchParams = new URLSearchParams();
  if (neighborhood !== 'all') salonsSearchParams.set('neighborhood', neighborhood);
  if (service !== 'all') salonsSearchParams.set('service', service);
  const salonsHref = salonsSearchParams.toString()
    ? `/salons?${salonsSearchParams.toString()}`
    : '/salons';

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFilteredNeighborhood(neighborhood);
    setFilteredService(service);
    setSalonPage(1);
    setActiveShowcase('salons');
    const el = document.getElementById('showcase');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleQuickAddCart = async (productId: string) => {
    setAddingProductId(productId);
    try {
      await addToCart(productId, 1);
      openCartDrawer();
    } finally {
      setAddingProductId(null);
    }
  };

  return (
    <Layout withAmbientGlow>
      <main id="top" className="flex-1 flex flex-col gap-10 pb-14">
        {/* 1. COMPACT FOCUSED HERO */}
        <section className="max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg pt-8 lg:pt-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-stretch">
            {/* Right Column: Headline, Quick Search, Self-Guiding CTAs */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-gutter-md">
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2.5 text-secondary font-label text-label-md">
                  <SafeImage
                    src={IMAGES.logo}
                    alt="لوگوی آرایشگاه‌یار"
                    className="w-6 h-6 rounded-full object-cover border border-primary/50 shrink-0"
                  />
                  <span>پلتفرم رسمی معرفی و رزرو آرایشگاه‌های معتبر شیراز</span>
                </div>

                <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
                  آرایشگاه تأییدشده را پیدا کن، مقایسه کن و بی‌معطلی نوبت بگیر
                </h1>

                <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-prose">
                  فهرست شفاف قیمت خدمات، ساعت‌های خالی واقعی و نظرات مشتریان تأییدشده؛ با مسیریابی مستقیم تا در سالن.
                </p>
              </div>

              {/* Glassmorphic Quick Search Bar */}
              <form
                onSubmit={handleQuickSearch}
                className="bg-surface-container/80 backdrop-blur-md border border-outline rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 shadow-lg"
              >
                <div className="sm:col-span-5 relative flex items-center">
                  <span
                    className="material-symbols-outlined text-primary text-title-md absolute right-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                  <select
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    aria-label="انتخاب محله در شیراز"
                    className="w-full min-h-[48px] pr-10 pl-4 bg-surface-container-low border border-outline-variant rounded-lg text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  >
                    <option value="all">همه محله‌های شیراز</option>
                    {SHIRAZ_NEIGHBORHOODS.map((nh) => (
                      <option key={nh} value={nh}>
                        {nh}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4 relative flex items-center">
                  <span
                    className="material-symbols-outlined text-primary text-title-md absolute right-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    content_cut
                  </span>
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    aria-label="انتخاب نوع خدمت"
                    className="w-full min-h-[48px] pr-10 pl-4 bg-surface-container-low border border-outline-variant rounded-lg text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  >
                    <option value="all">همه خدمات آرایشی</option>
                    <option value="اصلاح سر">اصلاح سر — از ۱۸۰٬۰۰۰ تومان</option>
                    <option value="اصلاح ریش">اصلاح ریش — از ۹۰٬۰۰۰ تومان</option>
                    <option value="اصلاح سر و ریش">اصلاح سر و ریش — از ۲۵۰٬۰۰۰ تومان</option>
                    <option value="رنگ مو">رنگ مو — از ۶۰۰٬۰۰۰ تومان</option>
                    <option value="پاکسازی پوست">پاکسازی پوست — از ۴۵۰٬۰۰۰ تومان</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="w-full min-h-[48px] px-4 rounded-lg bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform duration-state-change hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      search
                    </span>
                    <span className="font-label text-label-md">نمایش نتایج</span>
                  </button>
                </div>
              </form>

              {/* Primary Hero CTAs */}
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/booking"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label whitespace-nowrap transition-transform duration-state-change hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    calendar_month
                  </span>
                  <span className="font-label text-label-lg">رزرو آنلاین نوبت</span>
                </Link>
                <Link
                  to={salonsHref}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-surface-container border border-outline text-pearl font-label whitespace-nowrap transition-colors duration-state-change hover:border-primary hover:bg-surface-container-high"
                >
                  <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                    map
                  </span>
                  <span className="font-label text-label-lg">جست‌وجوی سالن‌ها روی نقشه</span>
                </Link>
                <Link
                  to="/partner-register"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-on-surface-variant hover:text-primary transition-colors whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                    add_business
                  </span>
                  <span className="font-body text-body-md underline decoration-outline underline-offset-4">
                    ثبت رایگان آرایشگاه من
                  </span>
                </Link>
              </div>
            </div>

            {/* Left Column: Live Featured Preview */}
            <div className="lg:col-span-5">
              <div className="relative h-full rounded-xl bg-surface-container-low border border-outline p-gutter-lg min-h-[340px] flex flex-col justify-between overflow-hidden">
                <svg
                  viewBox="0 0 460 420"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  fill="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="waveGlow" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#19e6e6" stopOpacity="0.55" />
                      <stop offset="100%" stopColor="#00b8c8" stopOpacity="0.05" />
                    </linearGradient>
                    <linearGradient id="silverMetal" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#f4f6f8" />
                      <stop offset="50%" stopColor="#c9ccd0" />
                      <stop offset="100%" stopColor="#6b7a79" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M-20 280 C90 190, 170 330, 290 220 C370 145, 420 185, 490 110"
                    stroke="url(#waveGlow)"
                    strokeWidth="2.5"
                  />
                  <path
                    d="M-20 315 C100 225, 190 365, 310 250 C390 175, 430 215, 490 145"
                    stroke="#19e6e6"
                    strokeOpacity="0.25"
                    strokeWidth="1.5"
                  />
                  <g transform="translate(155, 100) rotate(-18 75 95)">
                    <path
                      d="M40 15 L98 145 L88 150 L28 24 C25 18 35 10 40 15 Z"
                      fill="url(#silverMetal)"
                      opacity="0.9"
                    />
                    <path
                      d="M112 15 L54 145 L64 150 L124 24 C127 18 117 10 112 15 Z"
                      fill="url(#silverMetal)"
                      opacity="0.78"
                    />
                    <circle cx="76" cy="96" r="4" fill="#19e6e6" />
                    <circle cx="38" cy="170" r="18" stroke="url(#silverMetal)" strokeWidth="4.5" />
                    <circle cx="114" cy="170" r="18" stroke="url(#silverMetal)" strokeWidth="4.5" />
                  </g>
                </svg>

                <Link
                  to="/salon/aria"
                  className="relative z-10 self-start w-full max-w-[290px] bg-surface-container/85 backdrop-blur-md border border-outline rounded-lg p-gutter-md shadow-xl transition-transform duration-card-hover hover:-translate-y-1"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-title text-title-md text-pearl truncate">باربرشاپ آریا</span>
                    <VerifiedBadge compact />
                  </div>
                  <div className="flex items-center justify-between text-on-surface-variant font-body text-body-md">
                    <span>معالی‌آباد · شیراز</span>
                    <span className="font-label text-label-md text-pearl tabular-nums flex items-center gap-1">
                      <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                        star
                      </span>
                      ۴٫۸
                    </span>
                  </div>
                </Link>

                <Link
                  to="/booking/aria"
                  className="relative z-10 self-end w-full max-w-[270px] mt-10 bg-surface-container/85 backdrop-blur-md border border-primary/40 rounded-lg p-gutter-md shadow-xl transition-transform duration-card-hover hover:-translate-y-1"
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="font-label text-label-md text-pearl">رزرو فوری نزدیک‌ترین ساعت</span>
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                      schedule
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mb-2.5">
                    <span className="py-1.5 rounded-md bg-primary/15 border border-primary/50 text-primary text-center font-label text-label-md tabular-nums">
                      ۱۸:۳۰
                    </span>
                    <span className="py-1.5 rounded-md bg-surface-container-low border border-outline text-on-surface text-center font-label text-label-md tabular-nums">
                      ۱۹:۱۵
                    </span>
                    <span className="py-1.5 rounded-md bg-surface-container-low border border-outline text-on-surface text-center font-label text-label-md tabular-nums">
                      ۲۰:۰۰
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-on-surface-variant font-label text-label-sm">
                    <span>اصلاح سر و ریش</span>
                    <span className="text-pearl tabular-nums">۲۵۰٬۰۰۰ تومان</span>
                  </div>
                </Link>
              </div>
            </div>
          </div>

          {/* 4-Card Quick Page Launchers (Prevents excessive vertical scroll by opening dedicated pages directly) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
            <Link
              to="/salons"
              className="bg-surface-container border border-outline-variant hover:border-primary rounded-xl p-4 flex flex-col gap-1.5 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="font-title text-title-md text-pearl">آرایشگاه‌های شیراز</span>
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  storefront
                </span>
              </div>
              <span className="font-body text-body-md text-on-surface-variant">
                فهرست کامل سالن‌ها، قیمت و نقشه
              </span>
            </Link>

            <Link
              to="/booking"
              className="bg-surface-container border border-outline-variant hover:border-primary rounded-xl p-4 flex flex-col gap-1.5 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="font-title text-title-md text-pearl">نوبت‌دهی آنلاین</span>
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  event_available
                </span>
              </div>
              <span className="font-body text-body-md text-on-surface-variant">
                انتخاب خدمت، آرایشگر و ساعت خالی
              </span>
            </Link>

            {storeEnabled ? (
              <Link
                to="/store"
                className="bg-surface-container border border-outline-variant hover:border-primary rounded-xl p-4 flex flex-col gap-1.5 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="font-title text-title-md text-pearl">فروشگاه تخصصی</span>
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    shopping_bag
                  </span>
                </div>
                <span className="font-body text-body-md text-on-surface-variant">
                  محصولات اصل مراقبت مو، ریش و پوست
                </span>
              </Link>
            ) : (
              <Link
                to="/verified"
                className="bg-surface-container border border-outline-variant hover:border-primary rounded-xl p-4 flex flex-col gap-1.5 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="font-title text-title-md text-pearl">نشان تأییدشده</span>
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    verified_user
                  </span>
                </div>
                <span className="font-body text-body-md text-on-surface-variant">
                  بررسی مدارک و استاندارد بهداشتی
                </span>
              </Link>
            )}

            <Link
              to="/complaints"
              className="bg-surface-container border border-outline-variant hover:border-primary rounded-xl p-4 flex flex-col gap-1.5 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="font-title text-title-md text-pearl">نظرات و پیگیری شکایت</span>
                <span className="material-symbols-outlined text-primary" aria-hidden="true">
                  support_agent
                </span>
              </div>
              <span className="font-body text-body-md text-on-surface-variant">
                ثبت بازخورد و پیگیری با کد پرونده
              </span>
            </Link>
          </div>
        </section>

        {/* 2. COMPACT TABBED SHOWCASE WITH PAGINATION (Zero Long Scrolling!) */}
        <section
          id="showcase"
          className="max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg scroll-mt-24 flex flex-col gap-5"
        >
          {/* Switchable Section Header */}
          <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveShowcase('salons')}
                className={`min-h-[44px] px-4 py-2 rounded-lg font-label text-label-md inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                  activeShowcase === 'salons'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container text-pearl hover:border-primary border border-outline-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  storefront
                </span>
                <span>آرایشگاه‌های منتخب ({toFaDigits(visibleSalons.length)})</span>
              </button>

              {storeEnabled && (
                <button
                  type="button"
                  onClick={() => setActiveShowcase('store')}
                  className={`min-h-[44px] px-4 py-2 rounded-lg font-label text-label-md inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                    activeShowcase === 'store'
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface-container text-pearl hover:border-primary border border-outline-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    shopping_bag
                  </span>
                  <span>فروشگاه برگزیده ({toFaDigits(products.length)})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveShowcase('trust')}
                className={`min-h-[44px] px-4 py-2 rounded-lg font-label text-label-md inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                  activeShowcase === 'trust'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container text-pearl hover:border-primary border border-outline-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  verified_user
                </span>
                <span>اعتبارسنجی، نظرات و همکاری</span>
              </button>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {(filteredNeighborhood !== 'all' || filteredService !== 'all') &&
                activeShowcase === 'salons' && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilteredNeighborhood('all');
                      setFilteredService('all');
                      setNeighborhood('all');
                      setService('all');
                      setSalonPage(1);
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm whitespace-nowrap"
                  >
                    حذف فیلتر جست‌وجو
                  </button>
                )}
              <Link
                to={
                  activeShowcase === 'store'
                    ? '/store'
                    : activeShowcase === 'trust'
                      ? '/verified'
                      : salonsHref
                }
                className="min-h-[40px] px-4 rounded-lg bg-surface-container border border-outline text-primary hover:border-primary font-label text-label-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>
                  {activeShowcase === 'store'
                    ? 'باز کردن صفحه کامل فروشگاه'
                    : activeShowcase === 'trust'
                      ? 'مشاهده صفحه استاندارد اعتماد'
                      : 'باز کردن صفحه کامل آرایشگاه‌ها'}
                </span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>
          </div>

          {/* PANEL 1: PAGINATED SALONS */}
          {activeShowcase === 'salons' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="font-body text-body-md text-on-surface-variant">
                  راهنما: برای مشاهده منوی کامل خدمات، نمونه‌کارها و انتخاب ساعت خالی روی دکمه «مشاهده خدمات و نوبت» هر مرکز بزنید.
                </p>
                {!womenEnabled && (
                  <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-surface-container-low border border-outline-variant text-secondary font-label text-label-sm whitespace-nowrap">
                    نسخه مردانه فعال • بخش زنانه به‌زودی
                  </span>
                )}
              </div>

              {pagedSalons.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center flex flex-col items-center gap-3">
                  <p className="font-title text-title-md text-pearl">
                    با فیلتر انتخاب‌شده سالنی یافت نشد.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setFilteredNeighborhood('all');
                      setFilteredService('all');
                      setNeighborhood('all');
                      setService('all');
                      setSalonPage(1);
                    }}
                    className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md"
                  >
                    نمایش همه آرایشگاه‌های شیراز
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
                  {pagedSalons.map((salon) => (
                    <article
                      key={salon.id}
                      className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover ease-card-hover hover:-translate-y-1 hover:border-primary/50"
                    >
                      <div>
                        <div className="relative h-40 bg-surface-container-low overflow-hidden">
                          <SafeImage
                            src={salon.image}
                            alt={`فضای ${salon.name}`}
                            className="w-full h-full object-cover opacity-90"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-surface-container/30 to-transparent" />
                          <div className="absolute top-3 right-3">
                            <VerifiedBadge />
                          </div>
                        </div>

                        <div className="p-gutter-lg flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="font-title text-title-lg text-pearl">{salon.name}</h2>
                            <span className="font-label text-label-md text-pearl tabular-nums inline-flex items-center gap-1 shrink-0">
                              <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                                star
                              </span>
                              {salon.ratingFa}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant">
                            شیراز، {salon.neighborhood} ·{' '}
                            <span className={salon.isOpen ? 'text-primary' : 'text-error'}>
                              {salon.isOpen ? 'اکنون باز است' : 'اکنون بسته'}
                            </span>{' '}
                            · {salon.hoursLabel}
                          </p>
                          <p className="font-label text-label-lg text-primary tabular-nums">
                            شروع تعرفه از {formatToman(salon.basePrice)}
                          </p>
                        </div>
                      </div>

                      <footer className="px-gutter-lg pb-gutter-lg pt-2 flex items-center gap-2 border-t border-outline-variant/60">
                        <Link
                          to={`/salon/${salon.id}`}
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md flex items-center justify-center whitespace-nowrap transition-transform duration-state-change hover:scale-[1.01]"
                        >
                          مشاهده خدمات و نوبت
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            openNavigation({
                              salon: salon.name,
                              address: salon.address,
                              lat: salon.lat,
                              lng: salon.lng,
                            })
                          }
                          aria-label={`مسیریابی تا ${salon.name}`}
                          className="min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            near_me
                          </span>
                          <span className="font-label text-label-md">مسیریابی</span>
                        </button>
                      </footer>
                    </article>
                  ))}
                </div>
              )}

              {/* Salon Pagination Bar */}
              <PaginationControls
                currentPage={currentSalonPage}
                totalPages={totalSalonPages}
                totalItems={visibleSalons.length}
                itemLabel="آرایشگاه"
                onPageChange={(page) => setSalonPage(page)}
              />
            </div>
          )}

          {/* PANEL 2: PAGINATED FEATURED PRODUCTS */}
          {activeShowcase === 'store' && storeEnabled && (
            <div className="flex flex-col gap-4">
              <p className="font-body text-body-md text-on-surface-variant">
                راهنما: برای بررسی مشخصات فنی روی «مشاهده مشخصات و بررسی» بزنید یا کالا را مستقیماً به سبد خرید اضافه کنید.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
                {pagedProducts.map((product) => {
                  const outOfStock = (product.stockQty ?? 0) <= 0;
                  return (
                    <article
                      key={product.id}
                      className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
                    >
                      <Link to={`/product/${product.id}`} className="block">
                        <div className="h-44 bg-surface overflow-hidden">
                          <SafeImage
                            src={product.image}
                            alt={product.name}
                            className="w-full h-full object-cover"
                            fallbackIcon="shopping_bag"
                          />
                        </div>
                        <div className="p-gutter-md flex flex-col gap-1.5">
                          <span className="font-label text-label-sm text-on-surface-variant">
                            {product.category} ·{' '}
                            {product.supplyType === 'warehouse' ? 'انبار مرکزی' : product.sellerName}
                          </span>
                          <h2 className="font-title text-title-md text-pearl line-clamp-1">
                            {product.name}
                          </h2>
                          <span className="font-label text-label-lg text-primary tabular-nums">
                            {formatToman(product.price)}
                          </span>
                        </div>
                      </Link>

                      <div className="p-gutter-md pt-0 flex flex-col gap-2">
                        <button
                          type="button"
                          disabled={outOfStock || addingProductId === product.id}
                          onClick={() => void handleQuickAddCart(product.dbId || product.id)}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            add_shopping_cart
                          </span>
                          <span>
                            {outOfStock
                              ? 'ناموجود'
                              : addingProductId === product.id
                                ? 'در حال افزودن...'
                                : 'افزودن به سبد خرید'}
                          </span>
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                          <Link
                            to={`/product/${product.id}`}
                            className="min-h-[40px] px-2 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm flex items-center justify-center whitespace-nowrap hover:border-primary"
                          >
                            مشخصات کالا
                          </Link>
                          <a
                            href={siteSettings.storeBotHandle || 'https://t.me/ArayeshgahyarStoreBot'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-2 rounded-xl bg-surface-container-low border border-outline-variant text-secondary font-label text-label-sm flex items-center justify-center gap-1 whitespace-nowrap hover:border-primary hover:text-primary"
                          >
                            <PlatformLogo platform="telegram" size="xs" />
                            <span>ربات تلگرام</span>
                          </a>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <PaginationControls
                currentPage={currentProductPage}
                totalPages={totalProductPages}
                totalItems={products.length}
                itemLabel="محصول"
                onPageChange={(page) => setProductPage(page)}
              />
            </div>
          )}

          {/* PANEL 3: TRUST, REVIEWS & PARTNER JOIN */}
          {activeShowcase === 'trust' && (
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-2">
                  <span className="font-label text-label-sm text-primary">۰۱. احراز مدارک</span>
                  <h3 className="font-title text-title-md text-pearl">بررسی پروانه کسب و هویت</h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    پیش از نمایش هر سالن، مدارک صنفی، نشانی دقیق و شفافیت نرخ خدمات بررسی می‌شود.
                  </p>
                </article>
                <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-2">
                  <span className="font-label text-label-sm text-primary">۰۲. نظرات واقعی</span>
                  <h3 className="font-title text-title-md text-pearl">ثبت امتیاز فقط پس از مراجعه</h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    تنها مشتریانی که نوبت واقعی انجام‌شده دارند مجاز به ثبت نظر هستند و رتبه با پول تغییر نمی‌کند.
                  </p>
                </article>
                <article className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-2">
                  <span className="font-label text-label-sm text-primary">۰۳. عضویت سالن‌ها</span>
                  <h3 className="font-title text-title-md text-pearl">
                    {womenEnabled ? 'پذیرش سالن‌های مردانه و زنانه' : 'ثبت رایگان آرایشگاه در شیراز'}
                  </h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ثبت سالن در دوره راه‌اندازی رایگان است و پنل مدیریت نوبت و فروش در اختیار شما قرار می‌گیرد.
                  </p>
                </article>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                {CUSTOMER_TESTIMONIALS.map((rev) => (
                  <article
                    key={rev.id}
                    className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="w-9 h-9 rounded-full bg-surface-container-high border border-outline flex items-center justify-center font-title text-pearl">
                          {rev.initial}
                        </span>
                        <div>
                          <p className="font-title text-title-md text-pearl">{rev.name}</p>
                          <p className="font-label text-label-sm text-primary">مشتری نوبت‌گرفته</p>
                        </div>
                      </div>
                      <span className="font-label text-label-md text-pearl tabular-nums flex items-center gap-1">
                        <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                          star
                        </span>
                        {rev.rating}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">{rev.quote}</p>
                  </article>
                ))}
              </div>

              <div className="bg-surface-container border border-primary/40 rounded-xl p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-title text-title-lg text-pearl">آماده همکاری یا بررسی دقیق‌تر هستید؟</h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    فرآیند کامل دریافت نشان اعتماد یا فرم ثبت آرایشگاه را در صفحه اختصاصی ببینید.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <Link
                    to="/verified"
                    className="min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center whitespace-nowrap hover:border-primary"
                  >
                    مراحل نشان تأییدشده
                  </Link>
                  <Link
                    to="/partner-register"
                    className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>ثبت آرایشگاه جدید</span>
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      arrow_back
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>
    </Layout>
  );
}
