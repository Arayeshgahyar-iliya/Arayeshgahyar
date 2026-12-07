import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, SHIRAZ_NEIGHBORHOODS, formatToman } from '../data/mockData';

export function HomePage() {
  const { salons, products, openNavigation } = useApp();
  const [neighborhood, setNeighborhood] = useState('all');
  const [service, setService] = useState('all');
  const [filteredNeighborhood, setFilteredNeighborhood] = useState('all');

  const visibleSalons =
    filteredNeighborhood === 'all'
      ? salons
      : salons.filter((s) => s.neighborhood === filteredNeighborhood);

  const featuredProducts = products.slice(0, 4);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFilteredNeighborhood(neighborhood);
    const el = document.getElementById('salons');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <Layout withAmbientGlow>
      <main id="top">
        {/* 1. HERO SECTION */}
        <section className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg pt-10 pb-16 lg:pt-16 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            {/* Right Column: Headline, Quick Search, CTAs */}
            <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
              <div className="inline-flex items-center gap-2.5 self-start px-3.5 py-1.5 rounded-full bg-surface-container-low border border-outline">
                <SafeImage
                  src={IMAGES.logo}
                  alt="لوگوی آرایشگاه‌یار"
                  className="w-6 h-6 rounded-full object-cover border border-primary/50 shrink-0"
                />
                <span className="font-label text-label-md text-secondary">شروع فعالیت از شهر شیراز</span>
              </div>

              <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl text-balance">
                آرایشگاه تأییدشده رو پیدا کن، مقایسه کن، نوبت بگیر
              </h1>

              <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-prose">
                همه آرایشگاه‌های معتبر شیراز، با قیمت و زمان آزاد، در یک‌جا.
              </p>

              {/* Glassmorphic Quick Search Bar */}
              <form
                onSubmit={handleQuickSearch}
                className="bg-surface-container/75 backdrop-blur-md border border-outline rounded-lg p-gutter-sm md:p-3 grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm shadow-lg"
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
                    aria-label="انتخاب محله"
                    className="w-full min-h-[48px] pr-10 pl-8 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:ring-1 focus:ring-primary"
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
                    aria-label="نوع خدمت"
                    className="w-full min-h-[48px] pr-10 pl-8 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:ring-1 focus:ring-primary"
                  >
                    <option value="all">نوع خدمت (همه)</option>
                    <option value="اصلاح سر">اصلاح سر — ۱۸۰٬۰۰۰ تومان</option>
                    <option value="اصلاح ریش">اصلاح ریش — ۹۰٬۰۰۰ تومان</option>
                    <option value="اصلاح سر و ریش">اصلاح سر و ریش — ۲۵۰٬۰۰۰ تومان</option>
                    <option value="رنگ مو">رنگ مو — ۶۰۰٬۰۰۰ تومان</option>
                    <option value="پاکسازی پوست">پاکسازی پوست — ۴۵۰٬۰۰۰ تومان</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="w-full min-h-[48px] px-4 rounded-md bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label flex items-center justify-center gap-2 transition-transform duration-state-change hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      search
                    </span>
                    <span className="font-label text-label-lg">جست‌وجو</span>
                  </button>
                </div>
              </form>

              {/* Primary & Secondary Hero CTAs + Partner Link */}
              <div className="flex flex-col gap-gutter-sm pt-1">
                <div className="flex flex-wrap items-center gap-gutter-md">
                  <Link
                    to="/salons"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label transition-transform duration-state-change hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <span className="font-label text-label-lg">پیدا کن</span>
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      explore
                    </span>
                  </Link>
                  <Link
                    to="/booking"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 rounded-full bg-surface-container border border-outline text-pearl font-label transition-colors duration-state-change hover:border-primary hover:bg-surface-container-high"
                  >
                    <span className="font-label text-label-lg">نوبت بگیر</span>
                    <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                      calendar_month
                    </span>
                  </Link>
                </div>
                <div>
                  <Link
                    to="/partner-register"
                    className="inline-flex items-center gap-1.5 text-on-surface-variant hover:text-primary transition-colors py-1"
                  >
                    <span className="font-body text-body-md underline decoration-outline underline-offset-4">
                      آرایشگاه دارید؟ ثبت آرایشگاه من
                    </span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Left Column: Abstract Luminous Turquoise Waves, Silver Shears & 2 Floating Glass Cards */}
            <div className="lg:col-span-5">
              <div className="relative rounded-xl bg-surface-container-low border border-outline p-gutter-lg min-h-[380px] md:min-h-[440px] flex flex-col justify-between overflow-hidden">
                <svg viewBox="0 0 460 420" className="absolute inset-0 w-full h-full pointer-events-none" fill="none" aria-hidden="true">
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
                  <path d="M-20 280 C90 190, 170 330, 290 220 C370 145, 420 185, 490 110" stroke="url(#waveGlow)" strokeWidth="2.5" />
                  <path d="M-20 315 C100 225, 190 365, 310 250 C390 175, 430 215, 490 145" stroke="#19e6e6" strokeOpacity="0.25" strokeWidth="1.5" />
                  <path d="M-20 245 C80 155, 160 295, 280 185 C355 115, 415 155, 490 75" stroke="#00b8c8" strokeOpacity="0.22" strokeWidth="1.2" />

                  <g transform="translate(155, 110) rotate(-18 75 95)">
                    <path d="M40 15 L98 145 L88 150 L28 24 C25 18 35 10 40 15 Z" fill="url(#silverMetal)" opacity="0.9" />
                    <path d="M112 15 L54 145 L64 150 L124 24 C127 18 117 10 112 15 Z" fill="url(#silverMetal)" opacity="0.78" />
                    <circle cx="76" cy="96" r="4" fill="#19e6e6" />
                    <circle cx="38" cy="170" r="18" stroke="url(#silverMetal)" strokeWidth="4.5" />
                    <circle cx="114" cy="170" r="18" stroke="url(#silverMetal)" strokeWidth="4.5" />
                  </g>
                </svg>

                {/* Floating Glass Card 1: Verified Salon Card */}
                <Link
                  to="/salon/aria"
                  className="relative z-10 self-start w-full max-w-[290px] bg-surface-container/80 backdrop-blur-md border border-outline rounded-lg p-gutter-md shadow-xl transition-transform duration-card-hover hover:-translate-y-1"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <SafeImage
                        src={IMAGES.logo}
                        alt="نشان آرایشگاه‌یار"
                        className="w-7 h-7 rounded-full object-cover border border-primary/40 shrink-0"
                      />
                      <span className="font-title text-title-md text-pearl truncate">باربرشاپ آریا</span>
                    </div>
                    <VerifiedBadge />
                  </div>
                  <div className="flex items-center justify-between text-on-surface-variant">
                    <span className="font-body text-body-md">معالی‌آباد • شیراز</span>
                    <span className="font-label text-label-md text-pearl tabular-nums flex items-center gap-1">
                      <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                        star
                      </span>
                      ۴٫۸
                    </span>
                  </div>
                </Link>

                {/* Floating Glass Card 2: Open Appointment Time Card */}
                <Link
                  to="/booking/aria"
                  className="relative z-10 self-end w-full max-w-[270px] mt-16 bg-surface-container/80 backdrop-blur-md border border-primary/40 rounded-lg p-gutter-md shadow-xl transition-transform duration-card-hover hover:-translate-y-1"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-label text-label-lg text-pearl">نزدیک‌ترین زمان آزاد</span>
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                      schedule
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    <span className="py-1.5 rounded-sm bg-primary/15 border border-primary/50 text-primary text-center font-label text-label-md tabular-nums">
                      ۱۸:۳۰
                    </span>
                    <span className="py-1.5 rounded-sm bg-surface-container-low border border-outline text-on-surface text-center font-label text-label-md tabular-nums">
                      ۱۹:۱۵
                    </span>
                    <span className="py-1.5 rounded-sm bg-surface-container-low border border-outline text-on-surface text-center font-label text-label-md tabular-nums">
                      ۲۰:۰۰
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-on-surface-variant">
                    <span className="font-label text-label-sm">اصلاح سر و ریش</span>
                    <span className="font-label text-label-md text-pearl tabular-nums">۲۵۰٬۰۰۰ تومان</span>
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 2. FEATURED VERIFIED SALONS IN SHIRAZ */}
        <section id="salons" className="bg-surface-container-low/60 border-y border-outline-variant py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md mb-10">
              <div className="flex flex-col gap-2">
                <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                  آرایشگاه‌های تأییدشده منتخب شیراز
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  مقایسه شفاف قیمت‌ها، ساعت کاری و مسیریابی مستقیم تا جلوی مغازه.
                  {filteredNeighborhood !== 'all' && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilteredNeighborhood('all');
                        setNeighborhood('all');
                      }}
                      className="mr-2 text-primary underline font-label text-label-md"
                    >
                      نمایش همه محله‌ها ({filteredNeighborhood})
                    </button>
                  )}
                </p>
              </div>
              <Link
                to="/salons"
                className="inline-flex items-center gap-1.5 text-primary hover:text-pearl transition-colors shrink-0"
              >
                <span className="font-label text-label-lg">مشاهده همه آرایشگاه‌ها</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
              {visibleSalons.map((salon) => (
                <article
                  key={salon.id}
                  className="bg-surface-container border border-outline-variant rounded-md overflow-hidden flex flex-col justify-between transition-transform duration-card-hover ease-card-hover hover:-translate-y-1.5 hover:border-primary/50"
                >
                  <div>
                    <div className="relative h-40 bg-surface-container-low overflow-hidden">
                      <SafeImage
                        src={salon.image}
                        alt={`فضای انتزاعی ${salon.name}`}
                        className="w-full h-full object-cover opacity-85"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-surface-container/30 to-transparent" />
                      <div className="absolute top-3 right-3">
                        <VerifiedBadge />
                      </div>
                      <div className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface/85 backdrop-blur-md border border-outline text-pearl tabular-nums">
                        <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                          star
                        </span>
                        <span className="font-label text-label-md">{salon.ratingFa}</span>
                      </div>
                    </div>

                    <header className="p-gutter-lg pb-3 flex flex-col gap-1.5">
                      <h3 className="font-title text-title-lg text-pearl">{salon.name}</h3>
                      <div className="flex items-center gap-1.5 text-on-surface-variant">
                        <span className="material-symbols-outlined text-label-lg text-primary" aria-hidden="true">
                          location_on
                        </span>
                        <span className="font-body text-body-md">شیراز، {salon.neighborhood}</span>
                      </div>
                    </header>

                    <div className="px-gutter-lg pb-gutter-md flex items-center justify-between gap-2 border-b border-outline-variant/70">
                      <span className="font-label text-label-lg text-pearl tabular-nums">
                        از {formatToman(salon.basePrice)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${salon.isOpen ? 'bg-primary' : 'bg-error'}`} />
                        <span
                          className={`font-label text-label-md tabular-nums ${
                            salon.isOpen ? 'text-primary' : 'text-error'
                          }`}
                        >
                          {salon.isOpen ? 'باز است' : 'بسته است'} • {salon.hoursLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  <footer className="p-gutter-lg pt-gutter-md flex items-center gap-gutter-sm">
                    <Link
                      to={`/salon/${salon.id}`}
                      className="flex-1 min-h-[44px] px-4 py-2 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label flex items-center justify-center transition-transform duration-state-change hover:scale-[1.02]"
                    >
                      <span className="font-label text-label-lg">مشاهده و نوبت</span>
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
                      className="min-h-[44px] px-3.5 py-2 rounded-full bg-surface-container-low border border-outline text-secondary hover:text-primary hover:border-primary transition-colors inline-flex items-center gap-1"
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
          </div>
        </section>

        {/* 3. TRUST BEFORE ENTRY */}
        <section id="trust" className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg py-16 lg:py-24">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl mb-3">
              اعتبار، پیش از ورود به پلتفرم
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              بازرسی حضوری هم به‌صورت اختیاری انجام می‌شود.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch mb-10">
            <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md transition-transform duration-card-hover hover:-translate-y-1 hover:border-outline">
              <header className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-md bg-primary/10 border border-primary/30 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    upload_file
                  </span>
                </div>
                <span className="font-label text-label-md text-on-surface-variant">مرحله اول</span>
              </header>
              <div className="flex flex-col gap-2">
                <h3 className="font-title text-title-lg text-pearl">ارسال مدارک آنلاین</h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  جواز کسب، مدارک هویتی و اطلاعات موقعیت مکانی آرایشگاه در پنل ثبت می‌شود.
                </p>
              </div>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md transition-transform duration-card-hover hover:-translate-y-1 hover:border-outline">
              <header className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-md bg-primary/10 border border-primary/30 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    verified_user
                  </span>
                </div>
                <span className="font-label text-label-md text-on-surface-variant">مرحله دوم</span>
              </header>
              <div className="flex flex-col gap-2">
                <h3 className="font-title text-title-lg text-pearl">بررسی توسط آرایشگاه‌یار</h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  تیم ارزیابی ما اصالت مدارک، شفافیت تعرفه خدمات و استاندارد بهداشتی را راستی‌آزمایی می‌کند.
                </p>
              </div>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md transition-transform duration-card-hover hover:-translate-y-1 hover:border-outline">
              <header className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-md bg-primary/10 border border-primary/30 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    check_circle
                  </span>
                </div>
                <span className="font-label text-label-md text-on-surface-variant">مرحله سوم</span>
              </header>
              <div className="flex flex-col gap-2">
                <h3 className="font-title text-title-lg text-pearl">دریافت نشان تأییدشده</h3>
                <p className="font-body text-body-md text-on-surface-variant">
                  تنها پس از تأیید کامل، نشان فیروزه‌ای اعتماد فعال شده و امکان نوبت‌دهی باز می‌شود.
                </p>
              </div>
            </article>
          </div>

          <div className="rounded-lg bg-surface-container-low border border-primary/40 p-gutter-lg md:p-8 text-center">
            <p className="font-headline text-title-lg md:text-headline-md text-pearl text-balance">
              پرداخت پول هرگز رتبه یا نظرات را تغییر نمی‌دهد.
            </p>
          </div>
        </section>

        {/* 4. BESTSELLING GROOMING PRODUCTS */}
        <section id="store" className="bg-surface-container-low/60 border-y border-outline-variant py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md mb-10">
              <div className="flex flex-col gap-2">
                <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                  محصولات پرفروش
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  عرضه مستقیم از انبار مرکزی آرایشگاه‌یار و کالاهای تأییدشده آرایشگاه‌های همکار.
                </p>
              </div>
              <Link
                to="/store"
                className="inline-flex items-center gap-1.5 text-primary hover:text-pearl transition-colors shrink-0"
              >
                <span className="font-label text-label-lg">ورود به فروشگاه</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
              {featuredProducts.map((product) => (
                <article
                  key={product.id}
                  className="bg-surface-container border border-outline-variant rounded-md overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1.5 hover:border-primary/50"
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
                    <div className="p-gutter-md flex flex-col gap-2">
                      <h3 className="font-title text-title-md text-pearl">{product.name}</h3>
                      <span className="font-label text-label-lg text-primary tabular-nums">
                        {formatToman(product.price)}
                      </span>
                      <div className="pt-2 border-t border-outline-variant flex items-center justify-between gap-2">
                        <span className="font-label text-label-sm text-on-surface-variant truncate">
                          {product.sellerName}
                        </span>
                        {product.supplyType === 'warehouse' ? (
                          <span className="font-label text-label-sm text-primary shrink-0">
                            انبار ما
                          </span>
                        ) : (
                          <VerifiedBadge compact />
                        )}
                      </div>
                    </div>
                  </Link>
                  <div className="p-gutter-md pt-0">
                    <a
                      href="https://t.me/ArayeshgahyarStoreBot"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[44px] px-4 py-2 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md flex items-center justify-center gap-2 hover:border-primary hover:text-primary transition-colors"
                    >
                      <PlatformLogo platform="telegram" size="sm" />
                      <span>سفارش در ربات تلگرام</span>
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5. CUSTOMER REVIEWS */}
        <section className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg py-16 lg:py-20">
          <div className="flex flex-col gap-2 mb-10">
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
              نظرات مشتریان
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              تنها افرادی که از طریق آرایشگاه‌یار نوبت گرفته و مراجعه کرده‌اند امکان ثبت نظر دارند.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
            <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md transition-transform duration-card-hover hover:-translate-y-1">
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-surface-container-high border border-outline flex items-center justify-center text-pearl font-title text-title-md">
                      م
                    </div>
                    <div className="flex flex-col">
                      <span className="font-title text-title-md text-pearl">محمدحسین کاظمی</span>
                      <span className="font-label text-label-sm text-primary">مشتری نوبت‌گرفته</span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-pearl font-label text-label-md tabular-nums">
                    <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                      star
                    </span>
                    ۵٫۰
                  </span>
                </div>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  «دقیقاً سر ساعت نوبتم پذیرش شدم و قیمت دقیق قبل از مراجعه کاملاً مشخص بود. مسیریابی تا جلوی مغازه هم خیلی کار رو راحت کرد.»
                </p>
              </div>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md transition-transform duration-card-hover hover:-translate-y-1">
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-surface-container-high border border-outline flex items-center justify-center text-pearl font-title text-title-md">
                      س
                    </div>
                    <div className="flex flex-col">
                      <span className="font-title text-title-md text-pearl">سهراب رضایی</span>
                      <span className="font-label text-label-sm text-primary">مشتری نوبت‌گرفته</span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-pearl font-label text-label-md tabular-nums">
                    <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                      star
                    </span>
                    ۴٫۸
                  </span>
                </div>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  «مقایسه خدمات آرایشگاه‌های قصردشت و معالی‌آباد در یک صفحه باعث شد خیلی سریع بهترین گزینه رو انتخاب کنم.»
                </p>
              </div>
            </article>

            <article className="bg-surface-container border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md transition-transform duration-card-hover hover:-translate-y-1">
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-surface-container-high border border-outline flex items-center justify-center text-pearl font-title text-title-md">
                      ا
                    </div>
                    <div className="flex flex-col">
                      <span className="font-title text-title-md text-pearl">امیرعلی فرهادی</span>
                      <span className="font-label text-label-sm text-primary">مشتری نوبت‌گرفته</span>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-pearl font-label text-label-md tabular-nums">
                    <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                      star
                    </span>
                    ۴٫۷
                  </span>
                </div>
                <p className="font-body text-body-md text-on-surface-variant text-pretty">
                  «محیط سالن کاملاً مطابق استانداردهای بهداشتی بود و نشان تأییدشده واقعاً خیال آدم رو از کیفیت راحت می‌کنه.»
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* 6. PARTNER SALON CTA */}
        <section id="partner-cta" className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg pb-20">
          <div className="relative overflow-hidden rounded-xl bg-surface-container border border-outline p-gutter-lg md:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
            <div className="flex flex-col gap-3 max-w-xl">
              <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-surface-container-low border border-outline text-secondary">
                <span className="material-symbols-outlined text-label-md text-primary" aria-hidden="true">
                  schedule
                </span>
                <span className="font-label text-label-md">بخش زنانه به‌زودی</span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                آرایشگاه یا سالن زیبایی دارید؟
              </h2>
              <p className="font-body text-body-lg text-on-surface-variant">
                ثبت آرایشگاه در دوره اولیه رایگان است. نوبت‌های آزاد خود را مدیریت کنید و مشتریان جدید در شیراز جذب نمایید.
              </p>
            </div>
            <div className="shrink-0">
              <Link
                to="/partner-register"
                className="min-h-[48px] px-7 py-3 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label inline-flex items-center gap-2 transition-transform duration-state-change hover:scale-[1.02]"
              >
                <span className="font-label text-label-lg">درخواست همکاری</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
