import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, formatToman, toFaDigits } from '../data/mockData';

const WEEKDAY_LABELS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];

const AMENITIES = [
  { icon: 'local_parking', label: 'پارکینگ' },
  { icon: 'credit_card', label: 'کارت‌خوان' },
  { icon: 'ac_unit', label: 'سرمایش مطبوع' },
  { icon: 'wifi', label: 'اینترنت رایگان' },
  { icon: 'sanitizer', label: 'ابزار استریل' },
  { icon: 'local_cafe', label: 'پذیرایی' },
];

export function SalonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const {
    salons,
    products,
    bootstrapLoading,
    featureFlags,
    addToCart,
    openCartDrawer,
    openNavigation,
  } = useApp();

  const salon = salons.find((s) => s.id === id || s.dbId === id || s.slug === id) || salons[0];

  const [activeTab, setActiveTab] = useState('services');
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [copiedSide, setCopiedSide] = useState(false);

  if (bootstrapLoading && !salon) {
    return (
      <Layout>
        <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md py-12 text-center text-on-surface-variant">
          در حال دریافت اطلاعات آرایشگاه...
        </main>
      </Layout>
    );
  }

  if (!salon) {
    return (
      <Layout>
        <main className="flex-1 max-w-2xl w-full mx-auto px-gutter-md py-16 text-center flex flex-col items-center gap-4">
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
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 lg:py-10 pb-24 lg:pb-10">
        {/* Breadcrumb */}
        <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-on-surface-variant font-label text-label-md mb-6">
          <Link to="/" className="hover:text-primary">
            خانه
          </Link>
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            chevron_left
          </span>
          <Link to="/salons" className="hover:text-primary">
            آرایشگاه‌های شیراز
          </Link>
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            chevron_left
          </span>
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
                src={IMAGES.logo}
                alt="نشان اعتماد آرایشگاه‌یار"
                className="w-10 h-10 rounded-full object-cover border border-primary/50 shrink-0"
              />
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                {salon.name}
              </h1>
              <VerifiedBadge />
            </div>
            {salon.description && (
              <p className="font-body text-body-md text-on-surface-variant max-w-2xl">
                {salon.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-4 text-on-surface-variant">
              <span className="inline-flex items-center gap-1 text-pearl font-label text-label-lg tabular-nums">
                <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                  star
                </span>
                {salon.ratingFa} <span className="text-on-surface-variant font-body text-body-md">({toFaDigits(salon.reviewCount)} نظر)</span>
              </span>
              <span className="inline-flex items-center gap-1 font-body text-body-md">
                <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                  location_on
                </span>
                شیراز، {salon.neighborhood}
              </span>
              <span className={`inline-flex items-center gap-1.5 font-label text-label-md tabular-nums ${salon.isOpen ? 'text-primary' : 'text-error'}`}>
                <span className={`w-2 h-2 rounded-full ${salon.isOpen ? 'bg-primary' : 'bg-error'}`} />
                {salon.isOpen ? 'باز است' : 'بسته است'} • {salon.hoursLabel}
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
              className="min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label inline-flex items-center gap-2 hover:border-primary hover:text-primary transition-colors"
            >
              <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                near_me
              </span>
              <span className="font-label text-label-lg">مسیریابی تا مغازه</span>
            </button>
            <Link
              to={`/booking/${salon.id}`}
              className="min-h-[48px] px-7 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label inline-flex items-center gap-2 transition-transform hover:scale-[1.02]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                calendar_month
              </span>
              <span className="font-label text-label-lg">نوبت بگیر</span>
            </Link>
          </div>
        </section>

        {/* Sticky Section Tabs */}
        <nav
          aria-label="بخش‌های صفحه آرایشگاه"
          className="sticky top-[72px] z-30 bg-surface/90 backdrop-blur-md border-b border-outline-variant mb-10 -mx-gutter-md px-gutter-md md:mx-0 md:px-0 overflow-x-auto"
        >
          <div className="flex items-center gap-gutter-lg min-w-max">
            {[
              { id: 'services', label: 'خدمات و قیمت' },
              { id: 'barbers', label: 'آرایشگرها' },
              { id: 'portfolio', label: 'نمونه‌کار' },
              { id: 'reviews', label: 'نظرات' },
              ...(featureFlags.store !== false ? [{ id: 'products', label: 'کالاها' }] : []),
              { id: 'info', label: 'اطلاعات' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  document.getElementById(tab.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={`py-3.5 border-b-2 font-label text-label-lg whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-on-surface-variant hover:text-pearl'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Main Content Column */}
          <div className="lg:col-span-8 flex flex-col gap-14">
            {/* Services & Prices */}
            <section id="services" className="flex flex-col gap-gutter-md scroll-mt-36">
              <h2 className="font-headline text-headline-md text-pearl">خدمات و قیمت</h2>
              <div className="bg-surface-container border border-outline-variant rounded-lg divide-y divide-outline-variant">
                {salon.services.map((svc) => (
                  <div key={svc.id} className="p-gutter-md sm:p-gutter-lg flex items-center justify-between gap-4">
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
                        to={`/booking/${salon.id}?service=${encodeURIComponent(svc.id)}`}
                        className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-md inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors"
                      >
                        انتخاب
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Barbers */}
            <section id="barbers" className="flex flex-col gap-gutter-md scroll-mt-36">
              <h2 className="font-headline text-headline-md text-pearl">آرایشگرها</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                {salon.barbers.map((barber, idx) => (
                  <article
                    key={barber.id}
                    className="bg-surface-container border border-outline-variant rounded-md p-gutter-md flex flex-col gap-2"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-12 h-12 rounded-full bg-surface-container-high border flex items-center justify-center font-title text-title-lg ${
                          idx === 0 ? 'border-primary/40 text-primary' : 'border-outline text-pearl'
                        }`}
                      >
                        {barber.initial}
                      </div>
                      <div>
                        <h3 className="font-title text-title-md text-pearl">{barber.name}</h3>
                        <span className="font-label text-label-sm text-primary">
                          {toFaDigits(barber.experienceYears)} سال تجربه
                        </span>
                      </div>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">{barber.specialty}</p>
                  </article>
                ))}
              </div>
            </section>

            {/* Portfolio Grid */}
            <section id="portfolio" className="flex flex-col gap-gutter-md scroll-mt-36">
              <h2 className="font-headline text-headline-md text-pearl">نمونه‌کار و فضای سالن</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-md">
                {gallery.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightboxSrc(img.src)}
                    className="group relative h-36 sm:h-44 rounded-md overflow-hidden border border-outline-variant hover:border-primary"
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

            {/* Reviews */}
            <section id="reviews" className="flex flex-col gap-gutter-md scroll-mt-36">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h2 className="font-headline text-headline-md text-pearl">نظرات مشتریان</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-label text-label-md text-on-surface-variant">
                    فقط مشتریانی که نوبت انجام‌شده دارند می‌توانند از بخش حساب کاربری نظر ثبت کنند.
                  </span>
                  <Link to="/complaints" className="font-label text-label-md text-primary hover:underline">
                    ثبت شکایت یا گزارش
                  </Link>
                </div>
              </div>

              <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex items-center justify-between">
                <div>
                  <p className="font-display text-display-lg text-pearl tabular-nums">{salon.ratingFa}</p>
                  <p className="font-label text-label-md text-primary">
                    بر اساس {toFaDigits(salon.reviewCount)} نظر ثبت‌شده
                  </p>
                </div>
                <Link
                  to="/account"
                  className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md hover:border-primary inline-flex items-center"
                >
                  ثبت نظر برای نوبت‌های انجام‌شده
                </Link>
              </div>

              <div className="flex flex-col gap-gutter-md">
                {salon.reviews.length === 0 ? (
                  <div className="bg-surface-container border border-outline-variant rounded-md p-6 text-center text-on-surface-variant">
                    هنوز نظری برای این سالن تأیید و منتشر نشده است.
                  </div>
                ) : (
                  salon.reviews.map((rev) => (
                    <article
                      key={rev.id}
                      className="bg-surface-container border border-outline-variant rounded-md p-gutter-md flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-title text-title-md text-pearl">{rev.author}</span>
                          <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                            مشتری نوبت‌گرفته
                          </span>
                        </div>
                        <span className="font-label text-label-md text-pearl tabular-nums">
                          {toFaDigits(rev.rating.toFixed(1).replace('.', '٫'))} ★
                        </span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-variant">{rev.comment}</p>
                      {rev.salonReply && (
                        <div className="mt-1 p-3 rounded-md bg-surface-container-low border border-primary/30 text-body-md text-pearl">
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

            {/* Salon Products */}
            {featureFlags.store !== false && salonProducts.length > 0 && (
              <section id="products" className="flex flex-col gap-gutter-md scroll-mt-36">
                <h2 className="font-headline text-headline-md text-pearl">کالاهای پیشنهادی فروشگاه</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                  {salonProducts.map((prod) => (
                    <article
                      key={prod.id}
                      className="bg-surface-container border border-outline-variant rounded-md overflow-hidden flex flex-col justify-between"
                    >
                      <Link to={`/product/${prod.id}`} className="block">
                        <SafeImage
                          src={prod.image}
                          alt={prod.name}
                          className="w-full h-36 object-cover"
                          fallbackIcon="shopping_bag"
                        />
                        <div className="p-gutter-md">
                          <h3 className="font-title text-title-md text-pearl mb-1">{prod.name}</h3>
                          <span className="font-label text-label-lg text-primary tabular-nums">
                            {formatToman(prod.price)}
                          </span>
                        </div>
                      </Link>
                      <div className="p-gutter-md pt-0">
                        <button
                          type="button"
                          disabled={prod.stockQty === 0}
                          onClick={async () => {
                            await addToCart(prod.dbId || prod.id, 1);
                            openCartDrawer();
                          }}
                          className="w-full min-h-[40px] rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            add_shopping_cart
                          </span>
                          <span>{prod.stockQty === 0 ? 'ناموجود' : 'افزودن به سبد خرید'}</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Side Info Column */}
          <aside id="info" className="lg:col-span-4 flex flex-col gap-gutter-lg scroll-mt-36">
            <div className="bg-surface-container-low border border-primary/40 rounded-lg p-gutter-lg flex items-start gap-3">
              <span className="material-symbols-outlined text-headline-md text-primary shrink-0" aria-hidden="true">
                verified_user
              </span>
              <p className="font-body text-body-md text-pearl">
                این مرکز مدارک خود را آنلاین ارسال کرده و توسط آرایشگاه‌یار تأیید شده است.
              </p>
            </div>

            <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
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

            <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-title text-title-lg text-pearl">نقشه و مسیریابی</h3>
              <p className="font-body text-body-md text-on-surface-variant">{salon.address}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSideCopy}
                  className="min-h-[44px] px-3 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center gap-1.5 hover:border-primary"
                >
                  <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                    content_copy
                  </span>
                  <span>{copiedSide ? 'آدرس کپی شد' : 'کپی آدرس'}</span>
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
                  className="min-h-[44px] px-3 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    near_me
                  </span>
                  <span>مسیریابی</span>
                </button>
              </div>
            </div>

            <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-3">
              <h3 className="font-title text-title-lg text-pearl">امکانات</h3>
              <div className="grid grid-cols-2 gap-3 text-body-md text-on-surface">
                {AMENITIES.map((am) => (
                  <div key={am.label} className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                      {am.icon}
                    </span>
                    <span>{am.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </main>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/90 backdrop-blur-md border-t border-outline p-3 flex items-center gap-2">
        <Link
          to={`/booking/${salon.id}`}
          className="flex-1 min-h-[48px] rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label flex items-center justify-center gap-1.5"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            calendar_month
          </span>
          <span className="font-label text-label-lg">نوبت بگیر</span>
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
          className="min-h-[48px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label inline-flex items-center justify-center gap-1.5"
        >
          <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
            near_me
          </span>
          <span className="font-label text-label-lg">مسیریابی</span>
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
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl max-h-[85vh] rounded-lg border border-outline object-contain"
          />
        </div>
      )}
    </Layout>
  );
}
