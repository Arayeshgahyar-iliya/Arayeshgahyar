import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { ProductImage } from '../components/ProductImage';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, toFaDigits } from '../data/mockData';
import { apiFetch, type SavedSalonItem } from '../lib/api';
import { buildBookingUrl, buildProductDetailUrl } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';
import { flyCartIconToHeader } from '../lib/flyToCart';

const WEEKDAY_LABELS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];

const AMENITIES = [
  { label: 'پارکینگ' },
  { label: 'کارت‌خوان' },
  { label: 'سرمایش مطبوع' },
  { label: 'اینترنت رایگان' },
  { label: 'ابزار استریل' },
  { label: 'پذیرایی' },
];

export function SalonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const {
    salons,
    products,
    bootstrapLoading,
    bootstrapError,
    refreshBootstrap,
    featureFlags,
    authUser,
    addToCart,
    openNavigation,
    siteSettings,
  } = useApp();

  const salon = id
    ? salons.find((s) => s.id === id || s.dbId === id || s.slug === id) || null
    : salons[0] || null;

  const [activeTab, setActiveTab] = useState('services');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [copiedSide, setCopiedSide] = useState(false);
  const [addingProductId, setAddingProductId] = useState<string | null>(null);
  const [isSavedSalon, setIsSavedSalon] = useState(false);
  const [savingSalonBusy, setSavingSalonBusy] = useState(false);
  const [saveSalonError, setSaveSalonError] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);

  useEffect(() => {
    if (!authUser || !salon) {
      setIsSavedSalon(false);
      return;
    }
    let active = true;
    const targetId = salon.dbId || salon.id;
    void apiFetch<{ savedSalons: SavedSalonItem[] }>('/api/v1/my/saved-salons')
      .then((res) => {
        if (!active) return;
        setIsSavedSalon(
          (res.savedSalons || []).some((item) => item.salon_id === targetId || item.slug === salon.slug)
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authUser, salon?.id, salon?.dbId, salon?.slug]);

  const handleToggleSaveSalon = async () => {
    if (!authUser || !salon || savingSalonBusy) return;
    setSaveSalonError(null);
    setSavingSalonBusy(true);
    const targetId = salon.dbId || salon.id;
    try {
      if (isSavedSalon) {
        await apiFetch(`/api/v1/my/saved-salons/${encodeURIComponent(targetId)}`, { method: 'DELETE' });
        setIsSavedSalon(false);
      } else {
        await apiFetch(`/api/v1/my/saved-salons/${encodeURIComponent(targetId)}`, { method: 'POST' });
        setIsSavedSalon(true);
      }
    } catch (err) {
      setSaveSalonError(
        err instanceof Error ? err.message : 'ذخیره سالن ناموفق بود؛ دوباره تلاش کنید.'
      );
    } finally {
      setSavingSalonBusy(false);
    }
  };

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSrc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxSrc]);

  if (bootstrapLoading && !salon) {
    return (
      <Layout>
        <main id="main-content" aria-busy="true" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md py-6 flex flex-col gap-4">
          <div className="h-52 sm:h-80 rounded-2xl bg-surface-container border border-outline-variant animate-pulse" />
          <p className="text-center font-body text-body-md text-on-surface-variant" role="status">
            در حال دریافت اطلاعات آرایشگاه…
          </p>
        </main>
      </Layout>
    );
  }

  if (!salon && bootstrapError && salons.length === 0) {
    return (
      <Layout>
        <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-3 sm:px-gutter-md py-10 sm:py-16 text-center flex flex-col items-center gap-4">
          <h1 className="font-headline text-headline-md text-pearl">دریافت اطلاعات آرایشگاه ناموفق بود</h1>
          <p className="font-body text-body-md text-on-surface-variant">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => void refreshBootstrap()}
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md"
          >
            دریافت دوباره اطلاعات آرایشگاه
          </button>
        </main>
      </Layout>
    );
  }

  if (!salon) {
    return (
      <Layout>
        <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-3 sm:px-gutter-md py-10 sm:py-16 text-center flex flex-col items-center gap-4">
          <h1 className="font-headline text-headline-md text-pearl">آرایشگاه موردنظر یافت نشد</h1>
          <Link to="/salons" className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label inline-flex items-center">
            بازگشت به فهرست آرایشگاه‌ها
          </Link>
        </main>
      </Layout>
    );
  }

  const gallery =
    salon.gallery && salon.gallery.length >= 3
      ? salon.gallery
      : [
          { src: salon.image || IMAGES.salonAbstract, alt: salon.name },
          { src: salon.gallery?.[0]?.src || IMAGES.salonInterior, alt: `فضای داخلی ${salon.name}` },
          { src: salon.gallery?.[1]?.src || IMAGES.salonTools, alt: `تجهیزات ${salon.name}` },
        ];

  const matchingSalonProducts = products.filter(
    (p) => p.sellerId === salon.dbId || p.sellerId === salon.id
  );
  const salonProducts = (matchingSalonProducts.length ? matchingSalonProducts : products).slice(0, 3);

  const handleSideCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(salon.address).catch(() => {});
    }
    setCopiedSide(true);
    window.setTimeout(() => setCopiedSide(false), 2000);
  };

  return (
    <Layout hideMobileBar>
      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-3 sm:py-6 lg:py-10 pb-28 lg:pb-10">
        {/* Breadcrumb */}
        <nav aria-label="مسیر صفحه" className="flex items-center gap-1.5 text-on-surface-variant font-label text-label-sm sm:text-label-md mb-3 min-w-0">
          <Link to="/" className="hover:text-primary">
            خانه
          </Link>
          <span aria-hidden="true">/</span>
          <Link to="/salons" className="hover:text-primary">
            آرایشگاه‌های شیراز
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-pearl truncate min-w-0">{salon.name}</span>
        </nav>

        {/* Hero Gallery */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md mb-4">
          <div className="lg:col-span-8 h-52 min-[400px]:h-60 sm:h-80 lg:h-[380px] rounded-2xl overflow-hidden border border-outline-variant bg-surface-container-low">
            <SafeImage src={gallery[0].src} alt={gallery[0].alt} className="w-full h-full object-cover" />
          </div>
          <div className="hidden lg:grid lg:col-span-4 grid-cols-1 gap-gutter-md">
            <div className="h-32 sm:h-40 lg:h-[182px] rounded-xl overflow-hidden border border-outline-variant bg-surface-container-low">
              <SafeImage src={gallery[1].src} alt={gallery[1].alt} className="w-full h-full object-cover" />
            </div>
            <div className="h-32 sm:h-40 lg:h-[182px] rounded-xl overflow-hidden border border-outline-variant bg-surface-container-low">
              <SafeImage src={gallery[2].src} alt={gallery[2].alt} className="w-full h-full object-cover" />
            </div>
          </div>
        </section>

        {/* Salon Header */}
        <section className="bg-surface-container/75 backdrop-blur-md border border-outline rounded-2xl p-4 sm:p-gutter-lg mb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 lg:gap-gutter-lg">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <SafeImage
                src={salon.logoImageKey || resolveSiteLogo(siteSettings)}
                alt={`لوگوی ${salon.name}`}
                className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl object-cover border border-gold-verified/50 shrink-0"
              />
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                {salon.name}
              </h1>
              {salon.isVerified && <VerifiedBadge />}
              {authUser && (
                <button
                  type="button"
                  disabled={savingSalonBusy}
                  aria-busy={savingSalonBusy}
                  aria-pressed={isSavedSalon}
                  onClick={() => void handleToggleSaveSalon()}
                  className={`min-h-[44px] px-3 rounded-xl border font-label text-label-sm inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] ${
                    isSavedSalon
                      ? 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container-low border-outline text-pearl hover:border-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {isSavedSalon ? 'bookmark_added' : 'bookmark_add'}
                  </span>
                  <span>{savingSalonBusy ? (isSavedSalon ? 'در حال حذف…' : 'در حال ذخیره…') : isSavedSalon ? 'ذخیره‌شده ✓' : 'ذخیره سالن'}</span>
                </button>
              )}
            </div>
            {saveSalonError && (
              <p role="alert" className="font-label text-label-sm text-error">{saveSalonError}</p>
            )}
            {salon.description && (
              <p className="font-body text-body-sm sm:text-body-md text-on-surface-variant max-w-2xl line-clamp-3 sm:line-clamp-none">
                {salon.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-on-surface-variant">
              <span className="inline-flex items-center gap-1 text-pearl font-label text-label-lg tabular-nums">
                <span className="material-symbols-outlined text-title-md text-gold-verified" aria-hidden="true">
                  star
                </span>
                {salon.ratingFa} <span className="text-on-surface-variant font-body text-body-md">({toFaDigits(salon.reviewCount)} نظر)</span>
              </span>
              <span className="font-body text-body-md">
                شیراز · {salon.neighborhood}
              </span>
              <span className={`inline-flex items-center gap-1.5 font-label text-label-md tabular-nums ${salon.isOpen ? 'text-[#34d399]' : 'text-error'}`}>
                <span className={`w-2 h-2 rounded-full ${salon.isOpen ? 'bg-[#34d399]' : 'bg-error'}`} />
                {salon.isOpen ? 'باز است' : 'بسته است'} · {salon.hoursLabel}
              </span>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-gutter-sm shrink-0">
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
              className="btn-cta-glass min-h-[48px] px-6 rounded-xl font-label inline-flex items-center"
            >
              <span className="font-label text-label-lg">مسیریابی تا مغازه</span>
            </button>
            <Link
              to={buildBookingUrl(salon.id)}
              className="btn-cta-gold min-h-[48px] px-7 rounded-xl font-label inline-flex items-center"
            >
              <span className="font-label text-label-lg">نوبت بگیر</span>
            </Link>
          </div>
        </section>

        {/* Interactive Section Tabs — switch cleanly without long page scrolling */}
        <nav
          aria-label="بخش‌های صفحه آرایشگاه"
          className="ay-rail sticky top-[72px] z-30 bg-surface/92 backdrop-blur-md border-b border-outline-variant mb-4 -mx-3 px-3 sm:mx-0 sm:px-0 overflow-x-auto"
        >
          <div className="flex items-center gap-2 sm:gap-4 min-w-max py-1.5">
            {[
              { id: 'services', label: `خدمات (${toFaDigits((salon.services || []).length)})` },
              { id: 'barbers', label: `استادکاران (${toFaDigits((salon.barbers || []).length)})` },
              { id: 'portfolio', label: 'نمونه‌کار' },
              { id: 'reviews', label: `نظرات (${toFaDigits((salon.reviews || []).length)})` },
              ...(featureFlags.store !== false ? [{ id: 'products', label: 'کالاها' }] : []),
              { id: 'info', label: 'آدرس و ساعت' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-3.5 rounded-xl font-label text-label-md inline-flex items-center whitespace-nowrap transition-colors active:scale-[0.97] ${
                  activeTab === tab.id
                    ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                    : 'bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl hover:border-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Main Tab Panel Column */}
          <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
            {/* Services & Prices */}
            {activeTab === 'services' && (
              <section id="services" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">خدمات و تعرفه اعلام‌شده سالن</h2>
                </div>
                <div className="bg-surface-container border border-outline-variant rounded-xl divide-y divide-outline-variant">
                  {(salon.services || []).length === 0 ? (
                    <div className="p-6 text-center text-on-surface-variant">
                      هنوز خدمتی برای این مرکز ثبت نشده است.
                    </div>
                  ) : (
                    (salon.services || []).map((svc) => (
                      <div key={svc.id} className="p-3.5 sm:p-gutter-lg flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-title text-[15px] sm:text-title-md text-pearl leading-snug">{svc.name}</h3>
                          <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                            {toFaDigits(svc.durationMins)} دقیقه
                          </span>
                        </div>
                        <div className="flex flex-col min-[400px]:flex-row min-[400px]:items-center items-end gap-1.5 min-[400px]:gap-3 shrink-0">
                          <span className="font-label text-label-md sm:text-label-lg text-primary tabular-nums whitespace-nowrap">
                            {formatToman(svc.price)}
                          </span>
                          <Link
                            to={buildBookingUrl(salon.id, { service: svc.id })}
                            aria-label={`رزرو ${svc.name}`}
                            className="min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary/50 text-primary font-label text-label-md inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap active:scale-[0.97]"
                          >
                            رزرو
                          </Link>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* Barbers */}
            {activeTab === 'barbers' && (
              <section id="barbers" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">استادکاران و آرایشگرها</h2>
                </div>
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-gutter-md">
                  {(salon.barbers || []).length === 0 ? (
                    <div className="col-span-full bg-surface-container border border-outline-variant rounded-xl p-6 text-center text-on-surface-variant">
                      هنوز آرایشگری برای این سالن ثبت نشده است.
                    </div>
                  ) : (
                    (salon.barbers || []).map((barber, idx) => (
                      <article
                        key={barber.id}
                        className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-md flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          {barber.avatarImageKey ? (
                            <SafeImage
                              src={barber.avatarImageKey}
                              alt={barber.name}
                              className="w-12 h-12 rounded-full object-cover border border-primary/40 shrink-0"
                            />
                          ) : (
                            <div
                              className={`w-12 h-12 rounded-full bg-surface-container-high border flex items-center justify-center font-title text-title-lg shrink-0 ${
                                idx === 0 ? 'border-primary/40 text-primary' : 'border-outline text-pearl'
                              }`}
                            >
                              {barber.initial}
                            </div>
                          )}
                          <div>
                            <h3 className="font-title text-title-md text-pearl">{barber.name}</h3>
                            <span className="font-label text-label-sm text-primary">
                              {toFaDigits(barber.experienceYears)} سال تجربه تخصصی
                            </span>
                          </div>
                        </div>
                        <p className="font-body text-body-md text-on-surface-variant">{barber.specialty}</p>
                        <Link
                          to={buildBookingUrl(salon.id, { barber: barber.id })}
                          className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl hover:border-primary hover:text-primary font-label text-label-sm inline-flex items-center justify-center active:scale-[0.98] transition-transform"
                        >
                          رزرو نوبت با {barber.name}
                        </Link>
                      </article>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* Portfolio Grid */}
            {activeTab === 'portfolio' && (
              <section id="portfolio" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">نمونه‌کار و فضای سالن</h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-gutter-md">
                  {gallery.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setLightboxSrc(img.src)}
                      className="group relative h-32 min-[400px]:h-40 sm:h-48 rounded-2xl overflow-hidden border border-outline-variant hover:border-primary"
                    >
                      <SafeImage
                        src={img.src}
                        alt={img.alt}
                        className="w-full h-full object-cover transition-transform duration-card-hover group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Reviews */}
            {activeTab === 'reviews' && (
              <section id="reviews" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">نظرات مشتریان واقعی</h2>
                  <Link to="/complaints" className="font-label text-label-md text-primary hover:underline">
                    ثبت شکایت یا گزارش تخلف
                  </Link>
                </div>

                <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="font-display text-display-lg text-pearl tabular-nums">{salon.ratingFa}</p>
                    <p className="font-label text-label-md text-primary">
                      میانگین امتیاز بر اساس {toFaDigits(salon.reviewCount)} نظر تأییدشده
                    </p>
                  </div>
                  <Link
                    to="/account"
                    className="min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md hover:border-primary inline-flex items-center justify-center whitespace-nowrap"
                  >
                    ثبت نظر برای نوبت انجام‌شده من
                  </Link>
                </div>

                <div className="flex flex-col gap-gutter-md">
                  {(salon.reviews || []).length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-6 text-center text-on-surface-variant">
                      هنوز نظری برای این سالن تأیید و منتشر نشده است.
                    </div>
                  ) : (
                    (salon.reviews || []).map((rev) => (
                      <article
                        key={rev.id}
                        className="bg-surface-container border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-title text-title-md text-pearl">{rev.author}</span>
                            <span className="px-2.5 py-0.5 rounded-lg bg-primary/15 text-primary font-label text-label-sm">
                              مشتری نوبت‌گرفته
                            </span>
                          </div>
                          <span className="font-label text-label-md text-pearl tabular-nums">
                            {toFaDigits(rev.rating.toFixed(1).replace('.', '٫'))} ★
                          </span>
                        </div>
                        <p className="font-body text-body-md text-on-surface-variant">{rev.comment}</p>
                        {rev.salonReply && (
                          <div className="mt-1 p-3 rounded-xl bg-surface-container-low border border-primary/30 text-body-md text-pearl">
                            <span className="font-label text-label-sm text-primary block mb-1">
                              پاسخ مدیریت سالن:
                            </span>
                            {rev.salonReply}
                          </div>
                        )}
                      </article>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* Salon Products */}
            {activeTab === 'products' && featureFlags.store !== false && (
              <section id="products" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">کالاهای پیشنهادی فروشگاه</h2>
                  <Link to="/store" className="font-label text-label-md text-primary hover:underline">
                    باز کردن فروشگاه کامل ←
                  </Link>
                </div>
                {cartError && (
                  <p role="alert" className="font-label text-label-sm text-error">{cartError}</p>
                )}
                {salonProducts.length === 0 ? (
                  <div className="bg-surface-container border border-outline-variant rounded-xl p-6 text-center text-on-surface-variant">
                    کالای فعالی برای این بخش یافت نشد.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-gutter-md">
                    {salonProducts.map((prod) => (
                      <article
                        key={prod.id}
                        className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between"
                      >
                        <Link to={buildProductDetailUrl(prod.id)} className="group block">
                          <ProductImage
                            src={prod.cardImage || prod.image}
                            alt={prod.name}
                            focal={prod.imageFocal}
                            className="aspect-[4/3] w-full border-b border-outline-variant"
                          />
                          <div className="p-2.5 sm:p-gutter-md flex flex-col gap-1">
                            <h3 className="font-title text-[13px] leading-5 sm:text-title-md text-pearl line-clamp-2 min-h-[40px]">{prod.name}</h3>
                            <span className="font-label text-[14px] sm:text-label-lg text-primary tabular-nums whitespace-nowrap">
                              {formatToman(prod.price)}
                            </span>
                          </div>
                        </Link>
                        <div className="p-2.5 pt-0 sm:p-gutter-md sm:pt-0">
                          <button
                            type="button"
                            disabled={prod.stockQty === 0 || addingProductId === prod.id}
                            aria-busy={addingProductId === prod.id}
                            onClick={async (event) => {
                              const source = event.currentTarget;
                              if (addingProductId === prod.id) return;
                              setCartError(null);
                              setAddingProductId(prod.id);
                              try {
                                await addToCart(prod.dbId || prod.id, 1);
                                await flyCartIconToHeader(source);
                              } catch (err) {
                                setCartError(
                                  err instanceof Error
                                    ? err.message
                                    : 'افزودن کالا به سبد ناموفق بود؛ دوباره تلاش کنید.'
                                );
                              } finally {
                                setAddingProductId(null);
                              }
                            }}
                            className="btn-cta-emerald ay-add-cart-btn w-full min-h-[44px] rounded-xl font-label font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-transform"
                          >
                            <span data-cart-icon className="material-symbols-outlined text-title-md" aria-hidden="true">
                              add_shopping_cart
                            </span>
                            <span className="ay-add-cart-label">
                              {prod.stockQty === 0
                                ? 'ناموجود'
                                : addingProductId === prod.id
                                  ? 'در حال افزودن…'
                                  : 'افزودن به سبد'}
                            </span>
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Working Hours & Amenities Tab */}
            {activeTab === 'info' && (
              <section id="info-panel" className="flex flex-col gap-gutter-md">
                <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">ساعت کاری، امکانات و موقعیت سالن</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                    <h3 className="font-title text-title-lg text-pearl">ساعت کاری هفتگی</h3>
                    <div className="flex flex-col gap-2 text-body-md tabular-nums">
                      {salon.workingHours && salon.workingHours.length > 0 ? (
                        salon.workingHours.map((item) => (
                          <div key={item.weekday} className="flex justify-between py-1.5 border-b border-outline-variant/60">
                            <span className="text-on-surface-variant">{WEEKDAY_LABELS[item.weekday] || `روز ${item.weekday}`}</span>
                            <span className={item.isClosed ? 'text-error' : 'text-pearl'}>
                              {item.isClosed ? 'تعطیل' : `${toFaDigits(item.openTime)} تا ${toFaDigits(item.closeTime)}`}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="font-body text-body-md text-pearl">{salon.hoursLabel}</p>
                      )}
                    </div>
                  </div>

                  <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
                    <h3 className="font-title text-title-lg text-pearl">امکانات و خدمات رفاهی</h3>
                    <div className="grid grid-cols-2 gap-3 text-body-md text-on-surface">
                      {AMENITIES.map((am) => (
                        <div key={am.label} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
                          <span>{am.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Compact Side Summary Column */}
          <aside className="lg:col-span-4 flex flex-col gap-gutter-md lg:sticky lg:top-36">
            {salon.isVerified && (
              <div className="hidden lg:block bg-surface-container-low border border-primary/40 rounded-2xl p-gutter-lg">
                <p className="font-body text-body-md text-pearl">
                  مدارک صنفی و بهداشتی این مرکز بررسی و تأیید شده است.
                </p>
              </div>
            )}

            <div className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-3">
              <h3 className="font-title text-title-md sm:text-title-lg text-pearl">آدرس</h3>
              <p className="font-body text-body-md text-on-surface-variant">{salon.address}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSideCopy}
                  className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary whitespace-nowrap"
                >
                  {copiedSide ? 'آدرس کپی شد ✓' : 'کپی کردن آدرس'}
                </button>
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
                  className="min-h-[44px] px-3 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center justify-center whitespace-nowrap"
                >
                  مسیریابی
                </button>
              </div>
              <Link
                to={buildBookingUrl(salon.id)}
                className="btn-cta-gold w-full min-h-[48px] px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center whitespace-nowrap active:scale-[0.98] transition-transform"
              >
                رزرو آنلاین نوبت
              </Link>
            </div>
          </aside>
        </div>
      </main>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/94 backdrop-blur-md border-t border-outline px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2.5">
        <div className="flex flex-col min-w-0">
          <span className={`font-label text-[11px] ${salon.isOpen ? 'text-[#34d399]' : 'text-error'}`}>
            {salon.isOpen ? 'باز است' : 'بسته است'}
          </span>
          <span className="font-label text-label-md text-gold-verified tabular-nums whitespace-nowrap">
            از {formatToman(salon.basePrice)}
          </span>
        </div>
        <Link
          to={buildBookingUrl(salon.id)}
          className="btn-cta-gold flex-1 min-h-[52px] px-3 rounded-2xl font-label flex items-center justify-center text-center leading-snug active:scale-[0.98] transition-transform"
        >
          <span className="font-label text-label-lg">رزرو نوبت</span>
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
          className="min-h-[52px] px-3.5 rounded-2xl bg-surface-container border border-outline text-pearl font-label inline-flex items-center justify-center whitespace-nowrap active:scale-[0.98] transition-transform"
        >
          <span className="font-label text-label-md">مسیریابی</span>
        </button>
      </div>

      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/90 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="نمایش بزرگ تصویر"
          onClick={() => setLightboxSrc(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            aria-label="بستن تصویر"
            className="absolute top-6 left-6 w-11 h-11 rounded-full bg-surface-container border border-outline text-pearl flex items-center justify-center hover:border-primary"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
          <img
            src={lightboxSrc}
            alt="پیش‌نمایش بزرگ"
            width={1200}
            height={900}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85dvh] w-auto h-auto rounded-lg border border-outline object-contain"
          />
        </div>
      )}
    </Layout>
  );
}
