import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, toFaDigits } from '../data/mockData';
import type { DeliveryMethod } from '../lib/api';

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
  } = useApp();

  const product = useMemo(() => {
    if (!id) return products[0];
    return products.find((p) => p.id === id || p.dbId === id || p.slug === id);
  }, [products, id]);

  const [selectedThumbIndex, setSelectedThumbIndex] = useState(0);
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

  useEffect(() => {
    if (authUser) {
      setOrdName((prev) => prev || authUser.full_name || '');
      setOrdPhone((prev) => prev || authUser.phone || '');
    }
  }, [authUser]);

  useEffect(() => {
    setSelectedThumbIndex(0);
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
      });
      setOrderCode(res.orderCode);
    } catch (err) {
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

          {/* Info, Specs, Seller Card & Order CTAs */}
          <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full bg-surface-container border border-outline text-primary font-label text-label-md">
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
                      : `موجود در انبار آرایشگاه همکار (${toFaDigits(product.stockQty ?? 0)} عدد)`}
                </span>
              </div>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                {product.name}
              </h1>
              <p className="font-display text-headline-md text-primary tabular-nums">
                {formatToman(product.price)}
              </p>
            </div>

            <p className="font-body text-body-lg text-on-surface-variant text-pretty">
              {product.description}
            </p>

            {/* Specifications Table */}
            {product.specs.length > 0 && (
              <div className="bg-surface-container border border-outline-variant rounded-lg overflow-hidden">
                <div className="px-gutter-md py-3 bg-surface-container-low border-b border-outline-variant">
                  <h2 className="font-title text-title-md text-pearl">مشخصات فنی</h2>
                </div>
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
              </div>
            )}

            {/* Seller / Warehouse Card */}
            <div className="bg-surface-container-low border border-outline rounded-lg p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <SafeImage
                  src={IMAGES.logo}
                  alt="ضمانت آرایشگاه‌یار"
                  className="w-11 h-11 rounded-full object-cover border border-primary/50 shrink-0"
                />
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-title text-title-md text-pearl">{product.sellerName}</span>
                    {product.supplyType === 'warehouse' ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm">
                        ارسال مستقیم انبار ما
                      </span>
                    ) : (
                      <VerifiedBadge />
                    )}
                  </div>
                  <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                    امتیاز {product.sellerRatingFa} • {product.sellerLocation}
                  </span>
                </div>
              </div>
              {product.supplyType === 'warehouse' ? (
                <Link
                  to="/store"
                  className="min-h-[44px] px-5 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-md inline-flex items-center justify-center hover:bg-primary hover:text-on-primary transition-colors shrink-0"
                >
                  سایر کالاهای انبار
                </Link>
              ) : (
                <Link
                  to={`/salon/${product.sellerId}`}
                  className="min-h-[44px] px-5 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary shrink-0"
                >
                  مشاهده آرایشگاه
                </Link>
              )}
            </div>

            {cartError && (
              <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm">
                {cartError}
              </div>
            )}

            {/* Add to Cart + Direct Online Order + Telegram Order CTA */}
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={outOfStock || addingCart}
                  onClick={() => void handleAddToCart()}
                  className="min-h-[52px] px-6 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] disabled:opacity-50"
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
                    setOrderOpen((v) => !v);
                    setOrderCode(null);
                    setOrdError(null);
                  }}
                  className="min-h-[52px] px-6 rounded-full bg-surface-container border border-primary/50 text-primary font-label text-label-lg flex items-center justify-center gap-2 hover:bg-primary/10 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    shopping_bag
                  </span>
                  <span>خرید سریع تک‌کالا</span>
                </button>
              </div>

              {orderOpen && (
                <div className="bg-surface-container border border-primary/40 rounded-xl p-gutter-md">
                  {!orderCode ? (
                    <form onSubmit={handleOrderSubmit} className="flex flex-col gap-2.5">
                      {ordError && (
                        <div className="p-2.5 rounded-md bg-error/15 border border-error/40 text-error font-label text-label-sm">
                          {ordError}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          value={ordName}
                          onChange={(e) => setOrdName(e.target.value)}
                          placeholder="نام و نام خانوادگی"
                          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                        <input
                          type="tel"
                          required
                          dir="ltr"
                          value={ordPhone}
                          onChange={(e) => setOrdPhone(e.target.value)}
                          placeholder="09171234567"
                          className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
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
                          className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                        />
                        <select
                          value={ordMethod}
                          onChange={(e) => setOrdMethod(e.target.value as DeliveryMethod)}
                          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        >
                          <option value="city_courier">پیک شهری شیراز</option>
                          <option value="salon_pickup">
                            {product.supplyType === 'warehouse'
                              ? 'تحویل حضوری در دفتر مرکزی شیراز'
                              : 'تحویل حضوری در سالن'}
                          </option>
                        </select>
                      </div>
                      <input
                        type="text"
                        required={ordMethod === 'city_courier'}
                        value={ordAddr}
                        onChange={(e) => setOrdAddr(e.target.value)}
                        placeholder="آدرس تحویل در شیراز"
                        className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                      <button
                        type="submit"
                        disabled={ordLoading}
                        className="min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                      >
                        {ordLoading
                          ? 'در حال ثبت سفارش...'
                          : `تأیید سفارش (${toFaDigits(ordQty)} عدد — ${formatToman(product.price * ordQty)})`}
                      </button>
                    </form>
                  ) : (
                    <div className="text-center flex flex-col items-center gap-2 py-2">
                      <span className="font-title text-title-md text-primary">
                        سفارش با کد {orderCode} ثبت شد
                      </span>
                      <p className="font-label text-label-sm text-on-surface-variant">
                        سفارش شما با محاسبه قیمت و کمیسیون در سرور ثبت شد و در پنل {product.sellerName} قابل پیگیری است.
                      </p>
                      <Link to="/account" className="text-label-md text-primary hover:underline">
                        مشاهده وضعیت سفارش در حساب کاربری
                      </Link>
                    </div>
                  )}
                </div>
              )}

              <a
                href={siteSettings.storeBotHandle}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-7 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md flex items-center justify-center gap-2 hover:border-primary"
              >
                <PlatformLogo platform="telegram" size="sm" />
                <span>سفارش در ربات تلگرام</span>
              </a>
              <p className="font-body text-body-md text-on-surface-variant text-center">
                امکان ثبت آنلاین در سایت یا سفارش مستقیم از ربات تلگرام فراهم است.
              </p>
            </div>
          </div>
        </section>

        {/* Related Products (4 Cards) */}
        {relatedProducts.length > 0 && (
          <section className="flex flex-col gap-gutter-md pt-6 border-t border-outline-variant">
            <h2 className="font-headline text-headline-md text-pearl">کالاهای مرتبط</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
              {relatedProducts.map((rel) => (
                <article
                  key={rel.id}
                  className="bg-surface-container border border-outline-variant rounded-md overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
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
                      className="w-full min-h-[44px] rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md flex items-center justify-center hover:border-primary"
                    >
                      مشاهده کالا
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>
    </Layout>
  );
}
