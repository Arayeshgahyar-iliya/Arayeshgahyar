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
    openCartDrawer,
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
    } catch {
      // Keep UI quiet on transient errors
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
        <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-gutter-md py-12 text-center text-on-surface-variant">
          در حال دریافت اطلاعات آرایشگاه...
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
            تلاش مجدد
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
  };

  return (
    <Layout hideMobileBar>
      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 lg:py-10 pb-28 lg:pb-10">
        {/* Breadcrumb */}
        <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-on-surface-variant font-label text-label-md mb-6">
          <Link to="/" className="hover:text-primary">
            خانه
          </Link>
          <span aria-hidden="true">/</span>
          <Link to="/salons" className="hover:text-primary">
            آرایشگاه‌های شیراز
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-pearl">{salon.name}</span>
        </nav>

        {/* Hero Gallery */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md mb-8">
          <div className="lg:col-span-8 h-64 sm:h-80 lg:h-[380px] rounded-xl overflow-hidden border border-outline-variant bg-surface-container-low">
            <SafeImage src={gallery[0].src} alt={gallery[0].alt} className="w-full h-full object-cover" />
          </div>
          <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-gutter-md">
            <div className="h-32 sm:h-40 lg:h-[182px] rounded-xl overflow-hidden border border-outline-variant bg-surface-container-low">
              <SafeImage src={gallery[1].src} alt={gallery[1].alt} className="w-full h-full object-cover" />
            </div>
            <div className="h-32 sm:h-40 lg:h-[182px] rounded-xl overflow-hidden border border-outline-variant bg-surface-container-low">
              <SafeImage src={gallery[2].src} alt={gallery[2].alt} className="w-full h-full object-cover" />
            </div>
          </div>
        </section>

        {/* Salon Header */}
        <section className="bg-surface-container/75 backdrop-blur-md border border-outline rounded-xl p-gutter-lg mb-8 flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <SafeImage
                src={salon.logoImageKey || resolveSiteLogo(siteSettings)}
                alt={`لوگوی ${salon.name}`}
                className="w-12 h-12 rounded-2xl object-cover border border-gold-verified/50 shrink-0"
              />
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                {salon.name}
              </h1>
              {salon.isVerified && <VerifiedBadge />}
              {authUser && (
                <button
                  type="button"
                  disabled={savingSalonBusy}
                  onClick={() => void handleToggleSaveSalon()}
                  className={`min-h-[40px] px-3.5 rounded-xl border font-label text-label-sm inline-flex items-center gap-1.5 transition-colors ${
                    isSavedSalon
                      ? 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container-low border-outline text-pearl hover:border-primary'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {isSavedSalon ? 'bookmark_added' : 'bookmark_add'}
                  </span>
                  <span>{isSavedSalon ? 'ذخیره‌شده' : 'ذخیره سالن'}</span>
                </button>
              )}
            </div>
            {salon.description && (
              <p className="font-body text-body-md text-on-surface-variant max-w-2xl">
                {salon.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-4 text-on-surface-variant">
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
          className="sticky top-[72px] z-30 bg-surface/92 backdrop-blur-md border-b border-outline-variant mb-6 -mx-gutter-md px-gutter-md md:mx-0 md:px-0 overflow-x-auto"
        >
          <div className="flex items-center gap-2 sm:gap-4 min-w-max py-1.5">
            {[
              { id: 'services', label: `خدمات و تعرفه (${toFaDigits((salon.services || []).length)})` },
              { id: 'barbers', label: `استادکاران (${toFaDigits((salon.barbers || []).length)})` },
              { id: 'portfolio', label: 'نمونه‌کار و فضا' },
              { id: 'reviews', label: `نظرات (${toFaDigits((salon.reviews || []).length)})` },
              ...(featureFlags.store !== false ? [{ id: 'products', label: 'کالاهای سالن' }] : []),
              { id: 'info', label: 'ساعت کاری و آدرس' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] px-3.5 rounded-xl font-label text-label-md inline-flex items-center whitespace-nowrap transition-colors ${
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
          <div className="lg:col-span-8 flex flex-col gap-6">
            {/* Services & Prices */}
            {activeTab === 'services' && (
              <section id="services" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="font-headline text-headline-md text-pearl">خدمات و تعرفه اعلام‌شده سالن</h2>
                  <span className="font-label text-label-sm text-primary">
                    راهنما: روی «رزرو این خدمت» کلیک کنید تا مستقیم وارد مرحله انتخاب ساعت شوید.
                  </span>
                </div>
                <div className="bg-surface-container border border-outline-variant rounded-xl divide-y divide-outline-variant">
                  {(salon.services || []).length === 0 ? (
                    <div className="p-6 text-center text-on-surface-variant">
                      هنوز خدمتی برای این مرکز ثبت نشده است.
                    </div>
                  ) : (
                    (salon.services || []).map((svc) => (
                      <div key={svc.id} className="p-gutter-md sm:p-gutter-lg flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
                        <div>
                          <h3 className="font-title text-title-md text-pearl">{svc.name}</h3>
                          <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                            مدت‌زمان تقریبی: {toFaDigits(svc.durationMins)} دقیقه
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-label text-label-lg text-primary tabular-nums">
                            {formatToman(svc.price)}
                          </span>
                          <Link
                            to={buildBookingUrl(salon.id, { service: svc.id })}
                            className="min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary/50 text-primary font-label text-label-md inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
                          >
                            رزرو این خدمت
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
                  <h2 className="font-headline text-headline-md text-pearl">استادکاران و آرایشگرها</h2>
                  <span className="font-label text-label-sm text-primary">
                    راهنما: در مرحله دوم رزرو می‌توانید آرایشگر دلخواه خود را انتخاب کنید.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                  {(salon.barbers || []).length === 0 ? (
                    <div className="col-span-full bg-surface-container border border-outline-variant rounded-xl p-6 text-center text-on-surface-variant">
                      هنوز آرایشگری برای این سالن ثبت نشده است.
                    </div>
                  ) : (
                    (salon.barbers || []).map((barber, idx) => (
                      <article
                        key={barber.id}
                        className="bg-surface-container border border-outline-variant rounded-xl p-gutter-md flex flex-col justify-between gap-3"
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
                          className="min-h-[40px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl hover:border-primary hover:text-primary font-label text-label-sm inline-flex items-center justify-center"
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
                  <h2 className="font-headline text-headline-md text-pearl">نمونه‌کار و فضای سالن</h2>
                  <span className="font-label text-label-sm text-primary">
                    راهنما: برای مشاهده تصویر با اندازه بزرگ، روی هر عکس کلیک کنید.
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md">
                  {gallery.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setLightboxSrc(img.src)}
                      className="group relative h-40 sm:h-48 rounded-xl overflow-hidden border border-outline-variant hover:border-primary"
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
                  <h2 className="font-headline text-headline-md text-pearl">نظرات مشتریان واقعی</h2>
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
                  <h2 className="font-headline text-headline-md text-pearl">کالاهای پیشنهادی فروشگاه</h2>
                  <Link to="/store" className="font-label text-label-md text-primary hover:underline">
                    باز کردن فروشگاه کامل ←
                  </Link>
                </div>
                {salonProducts.length === 0 ? (
                  <div className="bg-surface-container border border-outline-variant rounded-xl p-6 text-center text-on-surface-variant">
                    کالای فعالی برای این بخش یافت نشد.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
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
                          <div className="p-gutter-md">
                            <h3 className="font-title text-title-md text-pearl mb-1">{prod.name}</h3>
                            <span className="font-label text-label-lg text-primary tabular-nums">
                              {formatToman(prod.price)}
                            </span>
                          </div>
                        </Link>
                        <div className="p-gutter-md pt-0 flex flex-col gap-2">
                          <button
                            type="button"
                            disabled={prod.stockQty === 0 || addingProductId === prod.id}
                            onClick={async () => {
                              if (addingProductId === prod.id) return;
                              setAddingProductId(prod.id);
                              try {
                                await addToCart(prod.dbId || prod.id, 1);
                                openCartDrawer();
                              } finally {
                                setAddingProductId(null);
                              }
                            }}
                            className="btn-cta-emerald w-full min-h-[42px] rounded-xl font-label text-label-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              add_shopping_cart
                            </span>
                            <span>
                              {prod.stockQty === 0
                                ? 'ناموجود'
                                : addingProductId === prod.id
                                  ? 'در حال افزودن...'
                                  : 'افزودن به سبد خرید'}
                            </span>
                          </button>
                          <Link
                            to={buildProductDetailUrl(prod.id)}
                            className="w-full min-h-[40px] rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm flex items-center justify-center hover:border-primary"
                          >
                            مشاهده مشخصات محصول
                          </Link>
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
                <h2 className="font-headline text-headline-md text-pearl">ساعت کاری، امکانات و موقعیت سالن</h2>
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
            <div className="bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg">
              <p className="font-body text-body-md text-pearl">
                این مرکز مدارک صنفی و بهداشتی خود را ارسال کرده و توسط آرایشگاه‌یار تأیید شده است.
              </p>
            </div>

            <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-title text-title-lg text-pearl">آدرس و مسیریابی سریع</h3>
              <p className="font-body text-body-md text-on-surface-variant">{salon.address}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSideCopy}
                  className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary whitespace-nowrap"
                >
                  {copiedSide ? 'کپی شد' : 'کپی آدرس'}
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
                className="btn-cta-gold w-full min-h-[46px] px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center whitespace-nowrap"
              >
                شروع رزرو آنلاین نوبت
              </Link>
            </div>
          </aside>
        </div>
      </main>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/92 backdrop-blur-md border-t border-outline px-3 pt-3 pb-[calc(0.75rem_+_env(safe-area-inset-bottom,0px))] flex items-center gap-2">
        <Link
          to={buildBookingUrl(salon.id)}
          className="btn-cta-gold flex-1 min-h-[48px] px-3 rounded-xl font-label flex items-center justify-center text-center leading-snug"
        >
          <span className="font-label text-label-lg">رزرو آنلاین نوبت</span>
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
          className="min-h-[48px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label inline-flex items-center justify-center whitespace-nowrap"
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
