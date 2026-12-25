import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PaginationControls } from '../components/PaginationControls';
import { PlatformLogo } from '../components/PlatformLogo';
import { ProductImage } from '../components/ProductImage';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import { SERVICE_FILTER_OPTIONS, matchesServiceFilter } from '../lib/barberCategories';
import { matchesSearch } from '../lib/search';
import { useCartToggle } from '../lib/useCartToggle';

interface HomeFilterOption { value: string; label: string }

function HomeFilterDropdown({
  label,
  icon,
  value,
  options,
  open,
  onToggle,
  onChange,
}: {
  label: string;
  icon: string;
  value: string;
  options: HomeFilterOption[];
  open: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState('');
  const selected = options.find((option) => option.value === value) ?? options[0];
  const visibleOptions = query.trim()
    ? options.filter((option) => matchesSearch(query, [option.label]))
    : options;

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
        className={`ay-home-filter-btn w-full min-w-0 min-h-[48px] rounded-xl border text-on-surface font-body flex items-center justify-between gap-1 active:scale-[0.99] transition ${
          open
            ? 'bg-surface-container border-gold-verified ring-1 ring-gold-verified'
            : 'bg-surface-container-low border-outline-variant hover:border-primary'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span className="material-symbols-outlined text-[18px] text-primary shrink-0" aria-hidden="true">{icon}</span>
          <span className="ay-home-filter-label">{selected?.label}</span>
        </span>
        <span className={`material-symbols-outlined text-[20px] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-50 rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5"
        >
          <div className="relative mb-1.5">
            <span className="material-symbols-outlined text-primary text-[19px] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">search</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={label.includes('محله') ? 'جستجوی محله…' : 'جستجوی خدمت…'}
              aria-label={label.includes('محله') ? 'جستجوی محله' : 'جستجوی خدمت'}
              className="w-full min-h-[44px] pr-9 pl-2.5 rounded-xl bg-surface-container border border-outline-variant text-on-surface placeholder:text-on-surface-variant font-body text-body-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div className="max-h-[min(18rem,52dvh)] overflow-y-auto overscroll-contain">
            {visibleOptions.length > 0 ? visibleOptions.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => onChange(option.value)}
                  className={`w-full min-h-[44px] px-2.5 rounded-xl font-label text-label-sm sm:text-label-md flex items-center justify-between gap-2 text-right ${
                    active ? 'bg-primary text-on-primary' : 'text-pearl hover:bg-surface-container'
                  }`}
                >
                  <span className="truncate">{option.label}</span>
                  {active && <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">check</span>}
                </button>
              );
            }) : (
              <p className="px-3 py-4 text-center font-body text-body-sm text-on-surface-variant">گزینه‌ای پیدا نشد.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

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
    cart,
    addToCart,
    updateCartQty,
    removeFromCart,
    openCartDrawer,
    bootstrapError,
    refreshBootstrap,
  } = useApp();

  const [salonQuery, setSalonQuery] = useState('');
  const [neighborhood, setNeighborhood] = useState('all');
  const [service, setService] = useState('all');
  const [filteredQuery, setFilteredQuery] = useState('');
  const [filteredNeighborhood, setFilteredNeighborhood] = useState('all');
  const [filteredService, setFilteredService] = useState('all');
  const [openHomeFilter, setOpenHomeFilter] = useState<'neighborhood' | 'service' | null>(null);
  const homeSearchRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!openHomeFilter) return;
    const onPointer = (event: PointerEvent) => {
      if (!homeSearchRef.current?.contains(event.target as Node)) setOpenHomeFilter(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenHomeFilter(null);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [openHomeFilter]);

  const [activeShowcase, setActiveShowcase] = useState<HomeShowcaseTab>('salons');
  const [salonPage, setSalonPage] = useState(1);
  const [productPage, setProductPage] = useState(1);
  const [cartError, setCartError] = useState<string | null>(null);
  const cartToggle = useCartToggle({ cart, addToCart, updateCartQty, removeFromCart, openCartDrawer, onError: setCartError });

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
          filteredService === 'all' || (s.services || []).some((sv) => matchesServiceFilter(sv.name, filteredService));
        const matchesQuery =
          !filteredQuery.trim() ||
          matchesSearch(filteredQuery, [
            s.name,
            s.neighborhood,
            s.address,
            ...(s.services || []).map((sv) => sv.name),
          ]) ||
          (s.barbers || []).some((barber) => matchesSearch(filteredQuery, [barber.name, barber.specialty]));
        return matchesNh && matchesSvc && matchesQuery;
      }),
    [salons, womenEnabled, filteredNeighborhood, filteredService, filteredQuery]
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
  if (salonQuery.trim()) salonsSearchParams.set('q', salonQuery.trim());
  if (neighborhood !== 'all') salonsSearchParams.set('neighborhood', neighborhood);
  if (service !== 'all') salonsSearchParams.set('service', service);
  const salonsHref = salonsSearchParams.toString()
    ? `/salons?${salonsSearchParams.toString()}`
    : '/salons';

  const featuredSalon = visibleSalons[0] || salons[0] || null;
  const featuredFirstService = featuredSalon?.services?.[0] || null;

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenHomeFilter(null);
    setFilteredQuery(salonQuery);
    setFilteredNeighborhood(neighborhood);
    setFilteredService(service);
    setSalonPage(1);
    setActiveShowcase('salons');
    const el = document.getElementById('showcase');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleQuickAddCart = async (
    product: (typeof products)[number],
    source: HTMLElement | null = null,
    openDrawerAfter = false,
  ) => {
    setCartError(null);
    await cartToggle.toggle(product, source, 1, openDrawerAfter);
  };

  return (
    <Layout withAmbientGlow>
      <main id="main-content" className="flex-1 flex flex-col gap-6 lg:gap-14 pb-10 lg:pb-20">
        {/* 1. COMPACT FOCUSED HERO */}
        <section className="max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg pt-3 sm:pt-8 lg:pt-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-gutter-xl items-stretch">
            {/* Right Column: Headline, Quick Search, Self-Guiding CTAs */}
            <div
              className={`${
                appearance.showHeroFeaturedCard !== false ? 'lg:col-span-7' : 'lg:col-span-12'
              } flex flex-col justify-between gap-gutter-md`}
            >
              <div className="flex flex-col gap-2">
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
                  <p className="font-body text-body-md sm:text-body-lg text-on-surface-variant text-pretty max-w-prose line-clamp-2 sm:line-clamp-none">
                    {appearance.heroSubtitle}
                  </p>
                )}
              </div>

              {/* Glassmorphic Quick Search Bar */}
              {appearance.showHeroQuickSearch !== false && (
                <form
                  ref={homeSearchRef}
                  onSubmit={handleQuickSearch}
                  aria-label="جست‌وجوی سریع آرایشگاه"
                  className="relative z-30 bg-surface-container/75 backdrop-blur-md border border-outline/75 rounded-2xl p-2.5 grid grid-cols-2 sm:grid-cols-12 gap-2 shadow-lg"
                >
                  <div className="col-span-2 sm:col-span-12 relative min-w-0">
                    <span className="material-symbols-outlined text-primary text-[22px] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">search</span>
                    <input
                      type="search"
                      value={salonQuery}
                      onChange={(event) => setSalonQuery(event.target.value)}
                      placeholder="نام آرایشگاه، محله یا خدمت…"
                      aria-label="جستجوی آرایشگاه"
                      className="w-full min-w-0 min-h-[52px] pr-11 pl-3 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface placeholder:text-on-surface-variant font-body text-body-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div className="sm:col-span-5 min-w-0">
                    <HomeFilterDropdown
                      label="انتخاب محله در شیراز"
                      icon="location_on"
                      value={neighborhood}
                      options={[
                        { value: 'all', label: 'همه محله‌ها' },
                        ...neighborhoodOptions.map((nh) => ({ value: nh, label: nh })),
                      ]}
                      open={openHomeFilter === 'neighborhood'}
                      onToggle={() => setOpenHomeFilter((current) => current === 'neighborhood' ? null : 'neighborhood')}
                      onChange={(value) => { setNeighborhood(value); setOpenHomeFilter(null); }}
                    />
                  </div>
                  <div className="sm:col-span-4 min-w-0">
                    <HomeFilterDropdown
                      label="انتخاب نوع خدمت"
                      icon="content_cut"
                      value={service}
                      options={[
                        { value: 'all', label: 'همه خدمات' },
                        ...SERVICE_FILTER_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
                      ]}
                      open={openHomeFilter === 'service'}
                      onToggle={() => setOpenHomeFilter((current) => current === 'service' ? null : 'service')}
                      onChange={(value) => { setService(value); setOpenHomeFilter(null); }}
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <button
                      type="submit"
                      className="btn-cta-primary w-full min-h-[48px] px-4 rounded-xl font-label flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] transition-transform"
                    >
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">search</span>
                      <span className="font-label text-label-lg">نمایش آرایشگاه‌ها</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Primary Hero CTAs: clear, attractive actions with icons,
                  no stray arrows or dull text links. */}
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/booking"
                  className="btn-cta-gold inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-2xl font-label text-label-md font-bold whitespace-nowrap active:scale-[0.98] transition-transform"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">calendar_month</span>
                  {appearance.heroPrimaryCtaLabel || 'همین حالا نوبت بگیر'}
                </Link>
                <Link
                  to={salonsHref}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-2xl bg-surface-container border border-outline text-pearl font-label text-label-md whitespace-nowrap hover:border-primary active:scale-[0.98] transition-transform"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">map</span>
                  {appearance.heroSecondaryCtaLabel || 'آرایشگاه نزدیک من'}
                </Link>
                {storeEnabled && (
                  <Link
                    to="/store"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-4 rounded-2xl bg-surface-container border border-outline text-pearl font-label text-label-md whitespace-nowrap hover:border-primary active:scale-[0.98] transition-transform"
                  >
                    <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">shopping_bag</span>
                    خرید محصول اصل
                  </Link>
                )}
              </div>
            </div>

            {/* Left Column: Live Featured Preview */}
            {appearance.showHeroFeaturedCard !== false && (
              <div className="hidden lg:block lg:col-span-5">
                <div className="relative h-full rounded-xl bg-surface-container-low border border-outline p-4 lg:p-gutter-lg min-h-[180px] lg:min-h-[300px] flex flex-col justify-between gap-3 overflow-hidden">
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
                    className="relative z-10 self-end inline-flex items-center min-h-[44px] px-4 rounded-full border border-gold-verified/50 text-gold-verified font-label text-label-md hover:bg-gold-verified/10 transition-colors"
                  >
                    رزرو نوبت
                    {featuredFirstService ? ` · ${formatToman(featuredFirstService.price)}` : ''}
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* 4-Card Quick Page Launchers (Prevents excessive vertical scroll by opening dedicated pages directly) */}
          {appearance.showQuickLaunchers !== false && (
            <div className="hidden lg:grid grid-cols-4 gap-3 mt-6">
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
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div role="group" aria-label="بخش‌های صفحه اصلی" className="grid grid-cols-3 lg:flex items-center gap-1 p-1 rounded-2xl bg-surface-container/70 border border-outline-variant/60">
              <button
                type="button"
                onClick={() => setActiveShowcase('salons')}
                aria-pressed={activeShowcase === 'salons'}
                className={`min-h-[44px] px-2 py-2 rounded-xl font-label text-label-sm sm:text-label-md inline-flex items-center justify-center text-center whitespace-nowrap active:scale-[0.98] transition-transform ${
                  activeShowcase === 'salons'
                    ? 'btn-cta-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                }`}
              >
                <span className="inline-flex items-center gap-1 whitespace-nowrap">آرایشگاه‌ها<span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-full bg-primary/15 text-primary text-[11px] font-bold tabular-nums">{bootstrapLoading ? '…' : toFaDigits(visibleSalons.length)}</span></span>
              </button>

              {storeEnabled && (
                <button
                  type="button"
                  onClick={() => setActiveShowcase('store')}
                aria-pressed={activeShowcase === 'store'}
                  className={`min-h-[44px] px-2 py-2 rounded-xl font-label text-label-sm sm:text-label-md inline-flex items-center justify-center text-center whitespace-nowrap active:scale-[0.98] transition-transform ${
                    activeShowcase === 'store'
                      ? 'btn-cta-primary shadow-sm'
                      : 'text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                  }`}
                >
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">فروشگاه<span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-full bg-primary/15 text-primary text-[11px] font-bold tabular-nums">{bootstrapLoading ? '…' : toFaDigits(products.length)}</span></span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveShowcase('trust')}
                aria-pressed={activeShowcase === 'trust'}
                className={`min-h-[44px] px-2 py-2 rounded-xl font-label text-label-sm sm:text-label-md inline-flex items-center justify-center text-center whitespace-nowrap active:scale-[0.98] transition-transform ${
                  activeShowcase === 'trust'
                    ? 'btn-cta-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                }`}
              >
                <span className="whitespace-nowrap">اعتماد و نظرات</span>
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
                    className="min-h-[44px] px-3 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm whitespace-nowrap"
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
                className="min-h-[44px] px-3 font-label text-label-md text-primary hover:underline underline-offset-4 inline-flex items-center whitespace-nowrap"
              >
                <span>
                  {activeShowcase === 'store'
                    ? 'همه محصولات'
                    : activeShowcase === 'trust'
                      ? 'استاندارد اعتماد'
                      : 'همه آرایشگاه‌ها'}
                </span>
              </Link>
            </div>
          </div>

          {/* PANEL 1: PAGINATED SALONS */}
          {activeShowcase === 'salons' && (
            <div className="flex flex-col gap-4">
              {bootstrapLoading && salons.length === 0 ? (
                <div
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-gutter-lg"
                  aria-busy="true"
                  aria-label="در حال بارگذاری آرایشگاه‌ها"
                >
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-[360px] md:h-[424px] rounded-2xl bg-surface-container border border-outline-variant animate-pulse"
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
                    دریافت دوباره آرایشگاه‌ها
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
                <div className="ay-salon-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 auto-rows-fr gap-3.5 lg:gap-gutter-lg items-stretch">
                  {pagedSalons.map((salon) => (
                    <article
                      key={salon.id}
                      className="ay-salon-card h-full md:h-[424px] bg-surface-container border border-outline-variant rounded-2xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover ease-card-hover hover:-translate-y-1 hover:border-primary/50"
                    >
                      <Link to={`/salon/${salon.id}`} aria-label={`مشاهده ${salon.name}`} className="relative w-full h-44 min-[400px]:h-52 md:h-40 shrink-0 bg-surface-container-low overflow-hidden block">
                        <div className="relative h-full bg-surface-container-low overflow-hidden">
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
                        <div className="p-4 md:p-gutter-lg flex flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="font-title text-[18px] md:text-title-lg text-pearl leading-7 line-clamp-2 min-w-0 md:min-h-[56px]"><Link to={`/salon/${salon.id}`} className="hover:text-primary">{salon.name}</Link></h2>
                            <span className="font-label text-label-md text-pearl tabular-nums inline-flex items-center gap-1 shrink-0">
                              <span className="material-symbols-outlined text-label-md text-gold-verified" aria-hidden="true">
                                star
                              </span>
                              {salon.ratingFa}
                            </span>
                          </div>
                          <p className="font-body text-body-sm md:text-body-md text-on-surface-variant truncate">
                            {salon.neighborhood} ·{' '}
                            <span className={salon.isOpen ? 'text-[#34d399]' : 'text-error'}>
                              {salon.isOpen ? 'باز است' : 'بسته است'}
                            </span>
                            <span className="hidden min-[400px]:inline"> · {salon.hoursLabel}</span>
                          </p>
                          <p className="font-label text-label-md md:text-label-lg text-gold-verified tabular-nums">
                            از {formatToman(salon.basePrice)}
                          </p>
                        </div>

                      <footer className="px-4 pb-4 md:px-gutter-lg md:pb-gutter-lg pt-3 flex items-center gap-2 border-t border-outline-variant/60">
                        <Link
                          to={`/salon/${salon.id}`}
                          aria-label={`مشاهده خدمات و نوبت ${salon.name}`}
                          className="btn-cta-gold flex-1 min-w-0 min-h-[48px] px-2 rounded-xl font-label text-label-md flex items-center justify-center whitespace-nowrap active:scale-[0.98] transition-transform"
                        >
                          رزرو نوبت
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
                          className="min-h-[48px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary transition-colors inline-flex items-center whitespace-nowrap shrink-0"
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
              {cartError && (
                <StatusAlert variant="error" message={cartError} onDismiss={() => setCartError(null)} />
              )}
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
                    دریافت دوباره محصولات
                  </button>
                </div>
              ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-gutter-lg items-stretch">
                {pagedProducts.map((product) => {
                  const outOfStock = (product.stockQty ?? 0) <= 0;
                  const inCart = cartToggle.qtyOf(product) > 0;
                  const busyHere = cartToggle.busyOf(product);
                  const animHere = cartToggle.directionOf(product);
                  const iconGone = animHere === 'add' ? false : animHere === 'remove' ? true : inCart;
                  return (
                    <article
                      key={product.id}
                      className="relative bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
                    >
                      <Link to={`/product/${product.id}`} aria-label={`مشاهده جزئیات ${product.name}`} className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
                      <div className="group block pointer-events-none">
                        <ProductImage
                          src={product.cardImage || product.image}
                          alt={product.name}
                          focal={product.imageFocal}
                          className="aspect-[16/11] w-full border-b border-outline-variant"
                        />
                        <div className="p-2.5 sm:p-3 flex flex-col gap-0.5">
                          <span className="font-label font-bold text-[11px] leading-5 text-primary truncate min-w-0">
                            {product.category} ·{' '}
                            {product.supplyType === 'warehouse' ? 'انبار مرکزی' : product.sellerName}
                          </span>
                          <h2 className="font-title font-bold text-[14px] leading-6 sm:text-[17px] sm:leading-7 text-pearl line-clamp-2 break-words min-h-[48px] sm:min-h-[56px]">
                            {product.name}
                          </h2>
                          <span className="font-title font-bold text-[15px] leading-6 sm:text-[19px] sm:leading-7 text-primary tabular-nums whitespace-nowrap">
                            {formatToman(product.price)}
                          </span>
                          <span className="font-label text-[11px] text-on-surface-variant truncate">
                            {outOfStock
                              ? 'ناموجود'
                              : product.supplyType === 'warehouse'
                                ? 'ارسال مستقیم از انبار'
                                : 'تحویل در سالن همکار'}
                          </span>
                        </div>
                      </div>

                      <div className="relative z-[2] pointer-events-none p-2.5 pt-1 sm:p-3 sm:pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={outOfStock && !inCart}
                          aria-busy={busyHere}
                          aria-pressed={inCart}
                          onClick={(event) => void handleQuickAddCart(product, event.currentTarget)}
                          className={`${busyHere ? 'ay-cart-busy' : inCart ? 'ay-cart-success ay-cart-added' : 'btn-cta-primary'} ay-add-cart-btn pointer-events-auto relative z-[2] flex-1 min-w-0 min-h-[44px] rounded-xl font-label font-bold flex items-center justify-center gap-1 disabled:opacity-50 active:scale-[0.98] transition-transform`}
                        >
                          <span data-cart-icon className={`ay-cart-icon-slot material-symbols-outlined text-[22px] leading-none w-[22px] shrink-0 ${iconGone ? 'ay-cart-icon-gone' : ''}`} aria-hidden="true">shopping_bag</span>
                          <span className="ay-add-cart-label">
                            {outOfStock && !inCart ? 'ناموجود' : inCart ? 'در سبد است؛ حذف شود' : 'افزودن به سبد'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={outOfStock}
                          aria-busy={busyHere}
                          onClick={(event) => void handleQuickAddCart(product, event.currentTarget, true)}
                          aria-label="ثبت اطلاعات در سایت و پرداخت در ربات"
                          title="ثبت اطلاعات در سایت و پرداخت در ربات"
                          className="btn-cta-telegram pointer-events-auto relative z-[2] w-11 h-11 shrink-0 rounded-xl flex items-center justify-center active:scale-[0.96] transition-transform"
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
                <article className="bg-surface-container border border-outline-variant rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-primary">۰۱. احراز مدارک</span>
                  <h3 className="font-title text-title-md text-pearl">بررسی پروانه کسب و هویت</h3>
                </article>
                <article className="bg-surface-container border border-outline-variant rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-primary">۰۲. نظرات واقعی</span>
                  <h3 className="font-title text-title-md text-pearl">ثبت امتیاز فقط پس از مراجعه</h3>
                </article>
                <article className="bg-surface-container border border-outline-variant rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-primary">۰۳. عضویت سالن‌ها</span>
                  <h3 className="font-title text-title-md text-pearl">
                    {womenEnabled ? 'پذیرش سالن‌های مردانه و زنانه' : 'ثبت رایگان آرایشگاه در شیراز'}
                  </h3>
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

              <div className="bg-surface-container border border-gold-verified/35 rounded-xl p-4 sm:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-title text-title-lg text-pearl">همکاری با آرایشگاه‌یار</h3>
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
