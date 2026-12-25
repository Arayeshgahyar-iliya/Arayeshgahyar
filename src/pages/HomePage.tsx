import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PaginationControls } from '../components/PaginationControls';
import { PlatformLogo } from '../components/PlatformLogo';
import { ProductImage } from '../components/ProductImage';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';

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
    bootstrapLoading,
    neighborhoodOptions,
    siteSettings,
    featureFlags,
    openNavigation,
    addToCart,
    openCartDrawer,
    bootstrapError,
    refreshBootstrap,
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
  const appearance = siteSettings.appearance;
  const testimonials = useMemo(() => {
    const customList = appearance.testimonials ?? [];
    if (customList.length > 0) {
      return customList.map((item) => ({
        id: item.id,
        initial: item.author.trim().slice(0, 1) || 'م',
        name: item.author,
        neighborhood: item.neighborhood || 'شیراز',
        rating: '۵٫۰',
        quote: item.text,
      }));
    }
    return CUSTOMER_TESTIMONIALS.map((item) => ({
      id: item.id,
      initial: item.initial,
      name: item.name,
      neighborhood: 'مشتری نوبت‌گرفته',
      rating: item.rating,
      quote: item.quote,
    }));
  }, [appearance.testimonials]);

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

  const featuredSalon = visibleSalons[0] || salons[0] || null;
  const featuredFirstService = featuredSalon?.services?.[0] || null;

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
      <main id="main-content" className="flex-1 flex flex-col gap-6 lg:gap-10 pb-10 lg:pb-14">
        {/* 1. COMPACT FOCUSED HERO */}
        <section className="max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg pt-4 sm:pt-8 lg:pt-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-gutter-xl items-stretch">
            {/* Right Column: Headline, Quick Search, Self-Guiding CTAs */}
            <div
              className={`${
                appearance.showHeroFeaturedCard !== false ? 'lg:col-span-7' : 'lg:col-span-12'
              } flex flex-col justify-between gap-gutter-md`}
            >
              <div className="flex flex-col gap-3">
                {appearance.heroEyebrow && (
                  <span className="font-label text-label-md text-gold-verified">
                    {appearance.heroEyebrow}
                  </span>
                )}

                <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
                  {appearance.heroTitle ||
                    'آرایشگاه تأییدشده را پیدا کن، مقایسه کن و بی‌معطلی نوبت بگیر'}
                </h1>

                {appearance.heroSubtitle && (
                  <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-prose">
                    {appearance.heroSubtitle}
                  </p>
                )}
              </div>

              {/* Glassmorphic Quick Search Bar */}
              {appearance.showHeroQuickSearch !== false && (
                <form
                  onSubmit={handleQuickSearch}
                  className="bg-surface-container/75 backdrop-blur-md border border-outline/75 rounded-xl p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 shadow-lg"
                >
                  <div className="sm:col-span-5 min-w-0">
                    <select
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      aria-label="انتخاب محله در شیراز"
                      className="w-full min-w-0 min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-on-surface font-body text-body-sm sm:text-body-md focus:border-gold-verified focus:outline-none"
                    >
                      <option value="all">همه محله‌های شیراز</option>
                      {neighborhoodOptions.map((nh) => (
                        <option key={nh} value={nh}>
                          {nh}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4 min-w-0">
                    <select
                      value={service}
                      onChange={(e) => setService(e.target.value)}
                      aria-label="انتخاب نوع خدمت"
                      className="w-full min-w-0 min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-on-surface font-body text-body-sm sm:text-body-md focus:border-gold-verified focus:outline-none"
                    >
                      <option value="all">همه خدمات آرایشی</option>
                      <option value="اصلاح سر">اصلاح سر — از ۱۸۰٬۰۰۰ تومان</option>
                      <option value="اصلاح ریش">اصلاح ریش — از ۹۰٬۰۰۰ تومان</option>
                      <option value="اصلاح سر و ریش">اصلاح سر و ریش — از ۲۵۰٬۰۰۰ تومان</option>
                      <option value="رنگ مو">رنگ مو — از ۶۰۰٬۰۰۰ تومان</option>
                      <option value="پاکسازی پوست">پاکسازی پوست — از ۴۵۰٬۰۰۰ تومان</option>
                    </select>
                  </div>

                  <div className="col-span-2 sm:col-span-3">
                    <button
                      type="submit"
                      className="btn-cta-primary w-full sm:w-full min-h-[44px] px-4 rounded-lg font-label flex items-center justify-center whitespace-nowrap"
                    >
                      <span className="font-label text-label-md">نمایش نتایج</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Primary Hero CTAs */}
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  to="/booking"
                  className="btn-cta-gold inline-flex items-center justify-center text-center min-h-[44px] px-5 py-2.5 rounded-xl font-label"
                >
                  <span className="font-label text-label-lg">
                    {appearance.heroPrimaryCtaLabel || 'رزرو آنلاین نوبت'}
                  </span>
                </Link>
                <Link
                  to={salonsHref}
                  className="btn-cta-glass inline-flex items-center justify-center text-center min-h-[44px] px-5 py-2.5 rounded-xl font-label"
                >
                  <span className="font-label text-label-lg">
                    {appearance.heroSecondaryCtaLabel || 'جست‌وجوی سالن‌ها روی نقشه'}
                  </span>
                </Link>
                <Link
                  to="/partner-register"
                  className="inline-flex items-center justify-center sm:justify-start px-3 py-2 text-primary hover:text-pearl transition-colors whitespace-nowrap"
                >
                  <span className="font-body text-body-md underline decoration-primary/45 underline-offset-4">
                    ثبت رایگان آرایشگاه من
                  </span>
                </Link>
              </div>
            </div>

            {/* Left Column: Live Featured Preview */}
            {appearance.showHeroFeaturedCard !== false && (
              <div className="lg:col-span-5">
                <div className="relative h-full rounded-xl bg-surface-container-low border border-outline p-4 lg:p-gutter-lg min-h-[220px] lg:min-h-[340px] flex flex-col justify-between gap-3 overflow-hidden">
                  <svg
                    viewBox="0 0 460 420"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    fill="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="waveGlow" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#e5c158" stopOpacity="0.48" />
                        <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.06" />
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
                      stroke="#e5c158"
                      strokeOpacity="0.22"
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
                      <circle cx="76" cy="96" r="4" fill="#e5c158" />
                      <circle cx="38" cy="170" r="18" stroke="url(#silverMetal)" strokeWidth="4.5" />
                      <circle cx="114" cy="170" r="18" stroke="url(#silverMetal)" strokeWidth="4.5" />
                    </g>
                  </svg>

                  <Link
                    to={featuredSalon ? `/salon/${featuredSalon.id}` : '/salons'}
                    className="relative z-10 self-start w-full max-w-[290px] bg-surface-container/88 backdrop-blur-md border border-outline rounded-lg p-gutter-md shadow-xl transition-transform duration-card-hover hover:-translate-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-title text-title-md text-pearl truncate">
                        {featuredSalon ? featuredSalon.name : 'آرایشگاه‌های تأییدشده شیراز'}
                      </span>
                      {featuredSalon?.isVerified && <VerifiedBadge compact />}
                    </div>
                    <div className="flex items-center justify-between text-on-surface-variant font-body text-body-md">
                      <span>
                        {featuredSalon ? `${featuredSalon.neighborhood} · شیراز` : 'مقایسه تعرفه و نوبت‌دهی'}
                      </span>
                      <span className="font-label text-label-md text-pearl tabular-nums flex items-center gap-1">
                        <span className="material-symbols-outlined text-label-md text-gold-verified" aria-hidden="true">
                          star
                        </span>
                        {featuredSalon ? featuredSalon.ratingFa : '—'}
                      </span>
                    </div>
                  </Link>

                  <Link
                    to={featuredSalon ? `/booking/${featuredSalon.id}` : '/booking'}
                    className="relative z-10 self-end w-full max-w-[270px] mt-2 lg:mt-10 bg-surface-container/88 backdrop-blur-md border border-gold-verified/40 rounded-lg p-3 lg:p-gutter-md shadow-xl transition-transform duration-card-hover hover:-translate-y-1"
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="font-label text-label-md text-pearl">رزرو فوری نزدیک‌ترین ساعت</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mb-2.5">
                      <span className="py-1.5 rounded-md bg-gold-verified/15 border border-gold-verified/50 text-gold-verified text-center font-label text-label-md tabular-nums">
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
                      <span>{featuredFirstService ? featuredFirstService.name : 'انتخاب خدمت و ساعت'}</span>
                      <span className="text-pearl tabular-nums">
                        {featuredFirstService
                          ? formatToman(featuredFirstService.price)
                          : featuredSalon
                            ? formatToman(featuredSalon.basePrice)
                            : 'شفاف و آنلاین'}
                      </span>
                    </div>
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* 4-Card Quick Page Launchers (Prevents excessive vertical scroll by opening dedicated pages directly) */}
          {appearance.showQuickLaunchers !== false && (
            <div className="grid grid-cols-4 lg:grid-cols-4 gap-2 sm:gap-3 mt-4 lg:mt-6">
              <Link
                to="/salons"
                className="bg-surface-container/65 border border-outline-variant/65 hover:border-gold-verified/55 hover:bg-surface-container rounded-xl p-2.5 sm:p-4 flex flex-col items-center text-center sm:items-start sm:text-start gap-1 transition-colors min-w-0"
              >
                <span className="font-title text-label-md sm:text-title-md text-pearl leading-snug">آرایشگاه‌های شیراز</span>
                <span className="hidden sm:block font-body text-body-md text-on-surface-variant">
                  فهرست کامل سالن‌ها، قیمت و نقشه
                </span>
              </Link>

              <Link
                to="/booking"
                className="bg-surface-container/65 border border-outline-variant/65 hover:border-gold-verified/55 hover:bg-surface-container rounded-xl p-2.5 sm:p-4 flex flex-col items-center text-center sm:items-start sm:text-start gap-1 transition-colors min-w-0"
              >
                <span className="font-title text-label-md sm:text-title-md text-pearl leading-snug">نوبت‌دهی آنلاین</span>
                <span className="hidden sm:block font-body text-body-md text-on-surface-variant">
                  انتخاب خدمت، آرایشگر و ساعت خالی
                </span>
              </Link>

              {storeEnabled ? (
                <Link
                  to="/store"
                  className="bg-surface-container/65 border border-outline-variant/65 hover:border-[#34d399]/55 hover:bg-surface-container rounded-xl p-2.5 sm:p-4 flex flex-col items-center text-center sm:items-start sm:text-start gap-1 transition-colors min-w-0"
                >
                  <span className="font-title text-label-md sm:text-title-md text-pearl leading-snug">فروشگاه تخصصی</span>
                  <span className="hidden sm:block font-body text-body-md text-on-surface-variant">
                    محصولات اصل مراقبت مو، ریش و پوست
                  </span>
                </Link>
              ) : (
                <Link
                  to="/verified"
                  className="bg-surface-container/65 border border-outline-variant/65 hover:border-gold-verified/55 hover:bg-surface-container rounded-xl p-2.5 sm:p-4 flex flex-col items-center text-center sm:items-start sm:text-start gap-1 transition-colors min-w-0"
                >
                  <span className="font-title text-label-md sm:text-title-md text-pearl leading-snug">نشان تأییدشده</span>
                  <span className="hidden sm:block font-body text-body-md text-on-surface-variant">
                    بررسی مدارک و استاندارد بهداشتی
                  </span>
                </Link>
              )}

              <Link
                to="/complaints"
                className="bg-surface-container/65 border border-outline-variant/65 hover:border-gold-verified/55 hover:bg-surface-container rounded-xl p-2.5 sm:p-4 flex flex-col items-center text-center sm:items-start sm:text-start gap-1 transition-colors min-w-0"
              >
                <span className="font-title text-label-md sm:text-title-md text-pearl leading-snug">نظرات و پیگیری شکایت</span>
                <span className="hidden sm:block font-body text-body-md text-on-surface-variant">
                  ثبت بازخورد و پیگیری با کد پرونده
                </span>
              </Link>
            </div>
          )}
        </section>

        {/* 2. COMPACT TABBED SHOWCASE WITH PAGINATION (Zero Long Scrolling!) */}
        {appearance.showShowcaseTabs !== false && (
        <section
          id="showcase"
          className="max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg scroll-mt-32 flex flex-col gap-4"
        >
          <h2 className="sr-only">آرایشگاه‌ها و محصولات منتخب</h2>
          {/* Switchable Section Header */}
          <div className="border-b border-outline-variant/75 pb-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="ay-rail flex items-center gap-2 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
              <button
                type="button"
                onClick={() => setActiveShowcase('salons')}
                className={`min-h-[40px] px-3.5 py-2 rounded-full font-label text-label-sm sm:text-label-md inline-flex items-center whitespace-nowrap shrink-0 ${
                  activeShowcase === 'salons'
                    ? 'btn-cta-gold shadow-sm'
                    : 'bg-surface-container/70 text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                }`}
              >
                <span>آرایشگاه‌های منتخب (<span className="inline-block min-w-[2ch] text-center tabular-nums">{bootstrapLoading ? '…' : toFaDigits(visibleSalons.length)}</span>)</span>
              </button>

              {storeEnabled && (
                <button
                  type="button"
                  onClick={() => setActiveShowcase('store')}
                  className={`min-h-[40px] px-3.5 py-2 rounded-full font-label text-label-sm sm:text-label-md inline-flex items-center whitespace-nowrap shrink-0 ${
                    activeShowcase === 'store'
                      ? 'btn-cta-emerald shadow-sm'
                      : 'bg-surface-container/70 text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                  }`}
                >
                  <span>فروشگاه برگزیده (<span className="inline-block min-w-[2ch] text-center tabular-nums">{bootstrapLoading ? '…' : toFaDigits(products.length)}</span>)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveShowcase('trust')}
                className={`min-h-[40px] px-3.5 py-2 rounded-full font-label text-label-sm sm:text-label-md inline-flex items-center whitespace-nowrap shrink-0 ${
                  activeShowcase === 'trust'
                    ? 'btn-cta-primary shadow-sm'
                    : 'bg-surface-container/70 text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                }`}
              >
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
                    className="min-h-[38px] px-3 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm whitespace-nowrap"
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
                className="min-h-[38px] px-4 rounded-xl bg-surface-container/75 border border-outline/70 text-primary hover:border-primary font-label text-label-md inline-flex items-center whitespace-nowrap"
              >
                <span>
                  {activeShowcase === 'store'
                    ? 'مشاهده کامل فروشگاه'
                    : activeShowcase === 'trust'
                      ? 'استاندارد اعتماد'
                      : 'مشاهده کامل آرایشگاه‌ها'}
                </span>
              </Link>
            </div>
          </div>

          {/* PANEL 1: PAGINATED SALONS */}
          {activeShowcase === 'salons' && (
            <div className="flex flex-col gap-4">
              {!womenEnabled && (
                <div className="flex justify-end">
                  <span className="px-3 py-1 rounded-full bg-surface-container-low/80 border border-outline-variant/60 text-secondary font-label text-label-sm whitespace-nowrap">
                    نسخه مردانه فعال • بخش زنانه به‌زودی
                  </span>
                </div>
              )}

              {bootstrapLoading && salons.length === 0 ? (
                <div
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-gutter-lg"
                  aria-busy="true"
                  aria-label="در حال بارگذاری آرایشگاه‌ها"
                >
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-[198px] md:h-[380px] rounded-xl bg-surface-container border border-outline-variant animate-pulse"
                    />
                  ))}
                </div>
              ) : bootstrapError && salons.length === 0 ? (
                <div className="bg-surface-container border border-error/40 rounded-xl p-8 text-center flex flex-col items-center gap-3">
                  <p className="font-title text-title-md text-pearl">
                    دریافت فهرست آرایشگاه‌ها ناموفق بود.
                  </p>
                  <p className="font-body text-body-md text-on-surface-variant">{bootstrapError}</p>
                  <button
                    type="button"
                    onClick={() => void refreshBootstrap()}
                    className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md"
                  >
                    تلاش مجدد
                  </button>
                </div>
              ) : pagedSalons.length === 0 ? (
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
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-gutter-lg items-stretch">
                  {pagedSalons.map((salon) => (
                    <article
                      key={salon.id}
                      className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-row md:flex-col justify-between transition-transform duration-card-hover ease-card-hover hover:-translate-y-1 hover:border-primary/50"
                    >
                      <Link to={`/salon/${salon.id}`} aria-label={`مشاهده ${salon.name}`} className="relative w-28 shrink-0 md:w-full md:h-40 bg-surface-container-low overflow-hidden block">
                        <div className="relative h-full min-h-[132px] md:h-40 bg-surface-container-low overflow-hidden">
                          <SafeImage
                            src={salon.image}
                            alt={`فضای ${salon.name}`}
                            width={760}
                            height={320}
                            className="w-full h-full object-cover opacity-90"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-surface-container/30 to-transparent" />
                          {salon.isVerified && (
                            <div className="absolute top-2 right-2 md:top-3 md:right-3 max-w-[calc(100%-16px)]">
                              <VerifiedBadge compact />
                            </div>
                          )}
                        </div>
                      </Link>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div className="p-3 md:p-gutter-lg flex flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="font-title text-title-md md:text-title-lg text-pearl leading-snug"><Link to={`/salon/${salon.id}`} className="hover:text-primary">{salon.name}</Link></h2>
                            <span className="font-label text-label-md text-pearl tabular-nums inline-flex items-center gap-1 shrink-0">
                              <span className="material-symbols-outlined text-label-md text-gold-verified" aria-hidden="true">
                                star
                              </span>
                              {salon.ratingFa}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant">
                            شیراز، {salon.neighborhood} ·{' '}
                            <span className={salon.isOpen ? 'text-[#34d399]' : 'text-error'}>
                              {salon.isOpen ? 'اکنون باز است' : 'اکنون بسته'}
                            </span>{' '}
                            · {salon.hoursLabel}
                          </p>
                          <p className="font-label text-label-lg text-gold-verified tabular-nums">
                            شروع تعرفه از {formatToman(salon.basePrice)}
                          </p>
                        </div>

                      <footer className="px-3 pb-3 md:px-gutter-lg md:pb-gutter-lg pt-2 flex items-center gap-2 border-t border-outline-variant/60">
                        <Link
                          to={`/salon/${salon.id}`}
                          aria-label={`مشاهده خدمات و نوبت ${salon.name}`}
                          className="btn-cta-gold flex-1 min-h-[40px] px-3 rounded-lg font-label text-label-sm sm:text-label-md flex items-center justify-center whitespace-nowrap"
                        >
                          مشاهده و رزرو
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
                          className="min-h-[40px] px-3 rounded-lg bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                        >
                          <span className="font-label text-label-md">مسیریابی</span>
                        </button>
                      </footer>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {/* Salon Pagination Bar (height reserved while loading: no CLS) */}
              {bootstrapLoading && salons.length === 0 ? (
                <div aria-hidden="true" className="min-h-[100px] sm:min-h-[68px] rounded-xl border border-outline-variant bg-surface-container-low" />
              ) : (
              <PaginationControls
                currentPage={currentSalonPage}
                totalPages={totalSalonPages}
                totalItems={visibleSalons.length}
                itemLabel="آرایشگاه"
                onPageChange={(page) => setSalonPage(page)}
              />
              )}
            </div>
          )}

          {/* PANEL 2: PAGINATED FEATURED PRODUCTS */}
          {activeShowcase === 'store' && storeEnabled && (
            <div className="flex flex-col gap-4">
              {bootstrapLoading && products.length === 0 ? (
                <div
                  className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-gutter-lg"
                  aria-busy="true"
                  aria-label="در حال بارگذاری محصولات"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-[272px] sm:h-[420px] rounded-xl bg-surface-container border border-outline-variant animate-pulse"
                    />
                  ))}
                </div>
              ) : bootstrapError && products.length === 0 ? (
                <div className="bg-surface-container border border-error/40 rounded-xl p-8 text-center flex flex-col items-center gap-3">
                  <p className="font-title text-title-md text-pearl">دریافت محصولات ناموفق بود.</p>
                  <p className="font-body text-body-md text-on-surface-variant">{bootstrapError}</p>
                  <button
                    type="button"
                    onClick={() => void refreshBootstrap()}
                    className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md"
                  >
                    تلاش مجدد
                  </button>
                </div>
              ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-gutter-lg items-stretch">
                {pagedProducts.map((product) => {
                  const outOfStock = (product.stockQty ?? 0) <= 0;
                  return (
                    <article
                      key={product.id}
                      className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
                    >
                      <Link to={`/product/${product.id}`} className="group block">
                        <ProductImage
                          src={product.cardImage || product.image}
                          alt={product.name}
                          focal={product.imageFocal}
                          className="aspect-[4/3] w-full border-b border-outline-variant"
                        />
                        <div className="p-2.5 sm:p-gutter-md flex flex-col gap-1">
                          <span className="font-label text-[11px] sm:text-label-sm text-on-surface-variant truncate min-w-0">
                            {product.category} ·{' '}
                            {product.supplyType === 'warehouse' ? 'انبار مرکزی' : product.sellerName}
                          </span>
                          <h2 className="font-title text-label-lg sm:text-title-md text-pearl line-clamp-3 break-words min-h-[40px] sm:min-h-0">
                            {product.name}
                          </h2>
                          <span className="font-label text-[13px] sm:text-label-lg text-primary tabular-nums whitespace-nowrap">
                            {formatToman(product.price)}
                          </span>
                        </div>
                      </Link>

                      <div className="p-2.5 pt-0 sm:p-gutter-md sm:pt-0 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={outOfStock || addingProductId === product.id}
                          onClick={() => void handleQuickAddCart(product.dbId || product.id)}
                          className="btn-cta-emerald flex-1 min-w-0 min-h-[40px] px-1 rounded-lg font-label text-[12px] sm:text-label-sm flex items-center justify-center whitespace-nowrap disabled:opacity-50"
                        >
                          <span className="truncate">
                            {outOfStock
                              ? 'ناموجود'
                              : addingProductId === product.id
                                ? 'در حال افزودن...'
                                : 'افزودن به سبد'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickAddCart(product.dbId || product.id)}
                          aria-label="ثبت اطلاعات در سایت و پرداخت در ربات"
                          title="ثبت اطلاعات در سایت و پرداخت در ربات"
                          className="btn-cta-telegram w-9 h-10 sm:w-10 shrink-0 rounded-lg flex items-center justify-center"
                        >
                          <PlatformLogo platform="telegram" size="xs" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
              )}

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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-gutter-md">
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

              {appearance.showTestimonials !== false && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-gutter-md">
                  {testimonials.map((rev) => (
                    <article
                      key={rev.id}
                      className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-9 h-9 rounded-full bg-surface-container-high border border-gold-verified/40 flex items-center justify-center font-title text-pearl">
                            {rev.initial}
                          </span>
                          <div>
                            <p className="font-title text-title-md text-pearl">{rev.name}</p>
                            <p className="font-label text-label-sm text-gold-verified">{rev.neighborhood}</p>
                          </div>
                        </div>
                        <span className="font-label text-label-md text-pearl tabular-nums flex items-center gap-1">
                          <span className="material-symbols-outlined text-label-md text-gold-verified" aria-hidden="true">
                            star
                          </span>
                          {rev.rating}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-variant">{rev.quote}</p>
                    </article>
                  ))}
                </div>
              )}

              <div className="bg-surface-container border border-gold-verified/35 rounded-xl p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-title text-title-lg text-pearl">آماده همکاری یا بررسی دقیق‌تر هستید؟</h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    فرآیند کامل دریافت نشان اعتماد یا فرم ثبت آرایشگاه را در صفحه اختصاصی ببینید.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <Link
                    to="/verified"
                    className="btn-cta-glass min-h-[44px] px-5 rounded-xl font-label text-label-md inline-flex items-center whitespace-nowrap"
                  >
                    مراحل نشان تأییدشده
                  </Link>
                  <Link
                    to="/partner-register"
                    className="btn-cta-indigo min-h-[44px] px-5 rounded-xl font-label text-label-md inline-flex items-center whitespace-nowrap"
                  >
                    ثبت آرایشگاه جدید
                  </Link>
                </div>
              </div>
            </div>
          )}
        </section>
        )}
      </main>
    </Layout>
  );
}
