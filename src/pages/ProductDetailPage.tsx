import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, toFaDigits } from '../data/mockData';
import type { BotProtectionPayload, DeliveryMethod } from '../lib/api';

export default function ProductDetailPage() {
  const { id } = useParams<{ id?: string }>();
  const {
    products,
    bootstrapLoading,
    featureFlags,
    siteSettings,
    authUser,
    addToCart,
    openCartDrawer,
    checkoutCart,
    openLegalModal,
    securityConfig,
  } = useApp();

  const product = useMemo(() => {
    if (!id) return products[0];
    return products.find((p) => p.id === id || p.dbId === id || p.slug === id);
  }, [products, id]);

  const [selectedThumbIndex, setSelectedThumbIndex] = useState(0);
  const [infoTab, setInfoTab] = useState<'overview' | 'specs' | 'delivery'>('overview');
  const [addingCart, setAddingCart] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

  const [orderOpen, setOrderOpen] = useState(false);
  const [ordName, setOrdName] = useState('');
  const [ordPhone, setOrdPhone] = useState('');
  const [ordQty, setOrdQty] = useState(1);
  const [ordMethod, setOrdMethod] = useState<DeliveryMethod>('city_courier');
  const [ordAddr, setOrdAddr] = useState('');
  const [ordLoading, setOrdLoading] = useState(false);
  const [ordError, setOrdError] = useState<string | null>(null);
  const [orderCode, setOrderCode] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);

  useEffect(() => {
    if (authUser) {
      setOrdName((prev) => prev || authUser.full_name || '');
      setOrdPhone((prev) => prev || authUser.phone || '');
    }
  }, [authUser]);

  useEffect(() => {
    setSelectedThumbIndex(0);
    setInfoTab('overview');
    setOrderOpen(false);
    setOrderCode(null);
    setOrdError(null);
    setCartError(null);
  }, [product?.id]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return products.filter((p) => p.id !== product.id).slice(0, 4);
  }, [products, product]);

  if (featureFlags.store === false) {
    return (
      <Layout>
        <main className="flex-1 max-w-4xl w-full mx-auto px-gutter-md py-16 text-center flex flex-col items-center gap-3">
          <h1 className="font-headline text-headline-md text-pearl">فروشگاه موقتاً غیرفعال است</h1>
          <Link to="/" className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center">
            بازگشت به خانه
          </Link>
        </main>
      </Layout>
    );
  }

  if (bootstrapLoading && products.length === 0) {
    return (
      <Layout>
        <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-16">
          <div className="h-96 rounded-xl bg-surface-container border border-outline-variant animate-pulse" />
        </main>
      </Layout>
    );
  }

  if (!product) {
    return (
      <Layout>
        <main className="flex-1 max-w-4xl w-full mx-auto px-gutter-md py-16 text-center flex flex-col items-center gap-4">
          <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
            inventory_2
          </span>
          <h1 className="font-headline text-headline-md text-pearl">کالای موردنظر یافت نشد</h1>
          <Link
            to="/store"
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
          >
            بازگشت به فروشگاه
          </Link>
        </main>
      </Layout>
    );
  }

  const outOfStock = (product.stockQty ?? 0) <= 0;
  const mainImage = product.gallery[selectedThumbIndex]?.src || product.image;

  const handleAddToCart = async () => {
    setCartError(null);
    setAddingCart(true);
    try {
      await addToCart(product.dbId || product.id, ordQty);
      openCartDrawer();
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'خطا در افزودن به سبد خرید');
    } finally {
      setAddingCart(false);
    }
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrdError(null);
    setOrdLoading(true);
    try {
      const res = await checkoutCart({
        productId: product.dbId || product.id,
        quantity: ordQty,
        customerName: ordName.trim(),
        customerPhone: ordPhone.trim(),
        deliveryMethod: ordMethod,
        deliveryAddress:
          ordAddr.trim() ||
          (ordMethod === 'salon_pickup' ? 'تحویل حضوری در محل' : 'شیراز'),
        ...botPayload,
      });
      setOrderCode(res.orderCode);
      setBotResetKey((k) => k + 1);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setOrdError(err instanceof Error ? err.message : 'خطا در ثبت سفارش');
    } finally {
      setOrdLoading(false);
    }
  };

  return (
    <Layout>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12 flex flex-col gap-12">
        {/* Breadcrumb */}
        <nav
          aria-label="مسیر صفحه"
          className="flex items-center gap-2 text-on-surface-variant font-label text-label-md flex-wrap"
        >
          <Link to="/" className="hover:text-primary">
            خانه
          </Link>
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            chevron_left
          </span>
          <Link to="/store" className="hover:text-primary">
            فروشگاه
          </Link>
          <span className="material-symbols-outlined text-label-md" aria-hidden="true">
            chevron_left
          </span>
          <span className="text-pearl">{product.name}</span>
        </nav>

        {/* Product Detail Split Layout */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          {/* Gallery Column */}
          <div className="lg:col-span-6 flex flex-col gap-gutter-md">
            <div className="h-80 sm:h-[420px] rounded-xl overflow-hidden bg-surface-container-low border border-outline-variant">
              <SafeImage
                src={mainImage}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm">
              {product.gallery.map((thumb, idx) => {
                const active = selectedThumbIndex === idx;
                return (
                  <button
                    key={`${thumb.alt}-${idx}`}
                    type="button"
                    onClick={() => setSelectedThumbIndex(idx)}
                    className={`h-24 rounded-md overflow-hidden bg-surface-container-low transition-colors ${
                      active
                        ? 'border-2 border-primary'
                        : 'border border-outline-variant hover:border-primary'
                    }`}
                  >
                    <SafeImage src={thumb.src} alt={thumb.alt} className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tabbed Product Info, Specs, Seller Card & Order CTAs */}
          <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-lg bg-surface-container border border-outline text-primary font-label text-label-md">
                  {product.category}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-label text-label-md ${
                    outOfStock ? 'text-error' : 'text-primary'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${outOfStock ? 'bg-error' : 'bg-primary'}`} />
                  {outOfStock
                    ? 'ناموجود در حال حاضر'
                    : product.supplyType === 'warehouse'
                      ? `موجود در انبار مرکزی (${toFaDigits(product.stockQty ?? 0)} عدد)`
                      : `موجود در سالن همکار (${toFaDigits(product.stockQty ?? 0)} عدد)`}
                </span>
              </div>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                {product.name}
              </h1>
              <p className="font-display text-headline-md text-primary tabular-nums">
                {formatToman(product.price)}
              </p>
            </div>

            {/* Compact Info Tabs (eliminates vertical stacking) */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2 p-1 rounded-xl bg-surface-container-low border border-outline-variant">
                {(
                  [
                    { id: 'overview', label: 'معرفی و فروشنده', icon: 'description' },
                    { id: 'specs', label: 'مشخصات فنی', icon: 'tune' },
                    { id: 'delivery', label: 'ارسال و ضمانت', icon: 'local_shipping' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInfoTab(tab.id)}
                    className={`flex-1 min-h-[42px] px-3 rounded-lg font-label text-label-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      infoTab === tab.id
                        ? 'bg-primary text-on-primary shadow-[0_4px_12px_rgba(25,230,230,0.2)]'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              {infoTab === 'overview' && (
                <div className="flex flex-col gap-3">
                  <p className="font-body text-body-md text-on-surface-variant text-pretty leading-relaxed bg-surface-container border border-outline-variant rounded-xl p-4">
                    {product.description}
                  </p>
                  <div className="bg-surface-container-low border border-outline rounded-xl p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <SafeImage
                        src={IMAGES.logo}
                        alt="ضمانت آرایشگاه‌یار"
                        className="w-11 h-11 rounded-full object-cover border border-primary/50 shrink-0"
                      />
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-title text-title-md text-pearl">{product.sellerName}</span>
                          {product.supplyType === 'warehouse' ? (
                            <span className="px-2 py-0.5 rounded-lg bg-primary/15 border border-primary/40 text-primary font-label text-label-sm">
                              ارسال مستقیم انبار
                            </span>
                          ) : (
                            <VerifiedBadge compact />
                          )}
                        </div>
                        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                          امتیاز {product.sellerRatingFa} • {product.sellerLocation}
                        </span>
                      </div>
                    </div>
                    {product.supplyType === 'warehouse' ? (
                      <Link
                        to="/store"
                        className="min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center justify-center hover:bg-primary hover:text-on-primary transition-colors shrink-0 whitespace-nowrap"
                      >
                        مشاهده سایر کالاهای انبار
                      </Link>
                    ) : (
                      <Link
                        to={`/salon/${product.sellerId}`}
                        className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center justify-center hover:border-primary shrink-0 whitespace-nowrap"
                      >
                        مشاهده صفحه سالن عرضه‌کننده
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {infoTab === 'specs' && (
                <div className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden">
                  <div className="px-gutter-md py-3 bg-surface-container-low border-b border-outline-variant flex items-center justify-between">
                    <h2 className="font-title text-title-md text-pearl">مشخصات فنی محصول</h2>
                    <span className="font-label text-label-sm text-primary">اطلاعات ثبت‌شده در سامانه</span>
                  </div>
                  {product.specs.length > 0 ? (
                    <div className="divide-y divide-outline-variant text-body-md">
                      {product.specs.map((spec) => (
                        <div key={spec.label} className="px-gutter-md py-3 flex justify-between gap-3">
                          <span className="text-on-surface-variant">{spec.label}</span>
                          <span
                            className={`text-left ${
                              spec.label.includes('اصالت') ? 'text-primary' : 'text-pearl tabular-nums'
                            }`}
                          >
                            {spec.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="p-4 font-body text-body-md text-on-surface-variant">
                      مشخصات فنی تکمیلی برای این محصول ثبت نشده است.
                    </p>
                  )}
                </div>
              )}

              {infoTab === 'delivery' && (
                <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-primary text-title-md shrink-0 mt-0.5" aria-hidden="true">
                      verified
                    </span>
                    <p className="font-body text-body-md text-on-surface-variant">
                      تمامی کالاهای فروشگاه پیش از عرضه توسط تیم کارشناسی آرایشگاه‌یار از نظر اصالت و تاریخ انقضا بررسی می‌شوند.
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="material-symbols-outlined text-primary text-title-md shrink-0 mt-0.5" aria-hidden="true">
                      local_shipping
                    </span>
                    <p className="font-body text-body-md text-on-surface-variant">
                      امکان ارسال سریع با پیک شهری در شیراز یا تحویل حضوری بدون هزینه ارسال در دفتر/سالن انتخابی وجود دارد.
                    </p>
                  </div>
                  <div className="pt-2 border-t border-outline-variant flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {securityConfig.onlinePaymentEnabled
                        ? 'پرداخت آنلاین با محاسبه رسمی سرور'
                        : 'تسویه هماهنگ‌شده طبق ضوابط فروشگاه'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openLegalModal('payment')}
                      className="font-label text-label-sm text-primary hover:underline"
                    >
                      مشاهده قوانین پرداخت و مرجوعی ←
                    </button>
                  </div>
                </div>
              )}
            </div>

            {cartError && (
              <div className="p-3 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm">
                {cartError}
              </div>
            )}

            {/* Add to Cart + Quick Order Modal Trigger + Telegram */}
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={outOfStock || addingCart}
                  onClick={() => void handleAddToCart()}
                  className="min-h-[50px] px-5 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-md flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] disabled:opacity-50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add_shopping_cart
                  </span>
                  <span>
                    {outOfStock
                      ? 'ناموجود'
                      : addingCart
                        ? 'در حال افزودن...'
                        : 'افزودن به سبد خرید'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    setOrderOpen(true);
                    setOrderCode(null);
                    setOrdError(null);
                  }}
                  className="min-h-[50px] px-5 rounded-xl bg-surface-container border border-primary/50 text-primary font-label text-label-md flex items-center justify-center gap-2 hover:bg-primary/10 disabled:opacity-50 whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    bolt
                  </span>
                  <span>سفارش سریع بدون نیاز به سبد</span>
                </button>
              </div>

              <a
                href={siteSettings.storeBotHandle}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-6 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md flex items-center justify-center gap-2 hover:border-primary whitespace-nowrap"
              >
                <PlatformLogo platform="telegram" size="sm" />
                <span>سفارش مستقیم در ربات تلگرام</span>
              </a>
              <p className="font-label text-label-sm text-on-surface-variant text-center">
                راهنما: اگر قصد خرید چند محصول هم‌زمان را دارید «افزودن به سبد خرید» و برای سفارش تکی «سفارش سریع» را بزنید.
              </p>
            </div>
          </div>
        </section>

        {/* Related Products Section */}
        {relatedProducts.length > 0 && (
          <section className="flex flex-col gap-gutter-md pt-6 border-t border-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline text-headline-md text-pearl">کالاهای مرتبط پیشنهادی</h2>
              <Link
                to="/store"
                className="min-h-[40px] px-4 rounded-xl bg-surface-container-low border border-outline text-primary font-label text-label-sm inline-flex items-center gap-1 hover:border-primary whitespace-nowrap"
              >
                <span>مشاهده همه محصولات فروشگاه</span>
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
              {relatedProducts.map((rel) => (
                <article
                  key={rel.id}
                  className="bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
                >
                  <div>
                    <SafeImage
                      src={rel.image}
                      alt={rel.name}
                      className="w-full h-40 object-cover"
                    />
                    <div className="p-gutter-md flex flex-col gap-1.5">
                      <h3 className="font-title text-title-md text-pearl">{rel.name}</h3>
                      <span className="font-label text-label-lg text-primary tabular-nums">
                        {formatToman(rel.price)}
                      </span>
                      <span className="font-label text-label-sm text-on-surface-variant">
                        {rel.sellerName}
                      </span>
                    </div>
                  </div>
                  <div className="p-gutter-md pt-0">
                    <Link
                      to={`/product/${rel.id}`}
                      className="w-full min-h-[42px] rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm flex items-center justify-center hover:border-primary"
                    >
                      مشاهده مشخصات و قیمت
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Centered Quick Order Modal (prevents layout jump / vertical scroll) */}
        {orderOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ثبت سفارش سریع کالا"
          >
            <div className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  {orderCode ? 'سفارش شما ثبت شد' : 'ثبت سفارش سریع تک‌کالا'}
                </h2>
                <button
                  type="button"
                  onClick={() => setOrderOpen(false)}
                  aria-label="بستن"
                  className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              {!orderCode ? (
                <form onSubmit={handleOrderSubmit} className="flex flex-col gap-3">
                  <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3 flex items-center justify-between gap-2">
                    <span className="font-title text-title-sm text-pearl">{product.name}</span>
                    <span className="font-label text-label-md text-primary tabular-nums shrink-0">
                      {formatToman(product.price * ordQty)}
                    </span>
                  </div>
                  {ordError && (
                    <div className="p-2.5 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm">
                      {ordError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-name" className="font-label text-label-sm text-on-surface">
                        نام و نام خانوادگی
                      </label>
                      <input
                        id="ord-name"
                        type="text"
                        required
                        value={ordName}
                        onChange={(e) => setOrdName(e.target.value)}
                        placeholder="مثلاً علی رضایی"
                        className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-phone" className="font-label text-label-sm text-on-surface">
                        شماره موبایل
                      </label>
                      <input
                        id="ord-phone"
                        type="tel"
                        required
                        dir="ltr"
                        value={ordPhone}
                        onChange={(e) => setOrdPhone(e.target.value)}
                        placeholder="09171234567"
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        ۱۱ رقم با شروع ۰۹ برای هماهنگی ارسال.
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-qty" className="font-label text-label-sm text-on-surface">
                        تعداد
                      </label>
                      <input
                        id="ord-qty"
                        type="number"
                        min={1}
                        max={Math.max(1, product.stockQty || 1)}
                        dir="ltr"
                        value={ordQty}
                        onChange={(e) =>
                          setOrdQty(
                            Math.max(1, Math.min(product.stockQty || 50, Number(e.target.value) || 1))
                          )
                        }
                        aria-label="تعداد"
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-method" className="font-label text-label-sm text-on-surface">
                        روش تحویل
                      </label>
                      <select
                        id="ord-method"
                        value={ordMethod}
                        onChange={(e) => setOrdMethod(e.target.value as DeliveryMethod)}
                        className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      >
                        <option value="city_courier">پیک شهری شیراز</option>
                        <option value="salon_pickup">
                          {product.supplyType === 'warehouse'
                            ? 'تحویل حضوری دفتر مرکزی'
                            : 'تحویل حضوری در سالن'}
                        </option>
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="ord-addr" className="font-label text-label-sm text-on-surface">
                      {ordMethod === 'city_courier' ? 'آدرس تحویل در شیراز' : 'توضیحات تحویل حضوری (اختیاری)'}
                    </label>
                    <input
                      id="ord-addr"
                      type="text"
                      required={ordMethod === 'city_courier'}
                      value={ordAddr}
                      onChange={(e) => setOrdAddr(e.target.value)}
                      placeholder={
                        ordMethod === 'city_courier'
                          ? 'خیابان، کوچه، پلاک و واحد'
                          : 'در صورت نیاز، ساعت مراجعه را بنویسید'
                      }
                      className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {ordMethod === 'city_courier'
                        ? 'آدرس دقیق را وارد کنید تا ارسال بدون تأخیر انجام شود.'
                        : 'برای تحویل حضوری وارد کردن آدرس اجباری نیست.'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant flex items-center justify-between gap-2">
                    <span>
                      {securityConfig.onlinePaymentEnabled
                        ? 'پرداخت آنلاین از درگاه رسمی'
                        : 'تسویه پس از هماهنگی و بدون پرداخت آنلاین'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openLegalModal('payment')}
                      className="text-primary hover:underline shrink-0"
                    >
                      قوانین پرداخت و مرجوعی
                    </button>
                  </div>
                  <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
                  <button
                    type="submit"
                    disabled={ordLoading}
                    className="min-h-[48px] rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                  >
                    {ordLoading
                      ? 'در حال ثبت سفارش...'
                      : `تأیید و ثبت سفارش (${toFaDigits(ordQty)} عدد — ${formatToman(product.price * ordQty)})`}
                  </button>
                </form>
              ) : (
                <div className="text-center flex flex-col items-center gap-3 py-2">
                  <div className="w-14 h-14 rounded-full bg-primary/15 border border-primary flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      check_circle
                    </span>
                  </div>
                  <span className="font-title text-title-md text-primary">
                    سفارش شما با کد {orderCode} ثبت شد
                  </span>
                  <p className="font-label text-label-sm text-on-surface-variant">
                    سفارش شما با موفقیت ثبت شد و از طریق {product.sellerName} قابل پیگیری است.
                  </p>
                  <div className="flex items-center gap-2 w-full pt-1">
                    <Link
                      to="/account"
                      onClick={() => setOrderOpen(false)}
                      className="flex-1 min-h-[44px] rounded-xl bg-primary text-on-primary font-label text-label-md flex items-center justify-center"
                    >
                      پیگیری در حساب کاربری
                    </Link>
                    <button
                      type="button"
                      onClick={() => setOrderOpen(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                    >
                      بستن
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </Layout>
  );
}
