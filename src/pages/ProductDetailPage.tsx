import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { ProductImage } from '../components/ProductImage';
import { SafeImage } from '../components/SafeImage';
import { useToast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import { resolveSiteLogo } from '../lib/telegram';
import { loadFavoriteIds, saveFavoriteIds } from '../lib/shopMemory';
import { useCartToggle } from '../lib/useCartToggle';
import { QuickOrderDialog } from '../components/QuickOrderDialog';
import { StatusAlert } from '../components/StatusAlert';

export default function ProductDetailPage() {
  const { id } = useParams<{ id?: string }>();
  const {
    products,
    bootstrapLoading,
    bootstrapError,
    refreshBootstrap,
    featureFlags,
    siteSettings,
    authUser,
    cart,
    addToCart,
    updateCartQty,
    removeFromCart,
    openCartDrawer,
    openLegalModal,
    securityConfig,
  } = useApp();

  const product = useMemo(() => {
    if (!id) return products[0];
    return products.find((p) => p.id === id || p.dbId === id || p.slug === id);
  }, [products, id]);

  const [selectedThumbIndex, setSelectedThumbIndex] = useState(0);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const toast = useToast();
  const [cartError, setCartError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const cartToggle = useCartToggle({ cart, addToCart, updateCartQty, removeFromCart, openCartDrawer, onError: setCartError });

  const [orderOpen, setOrderOpen] = useState(false);
  const [ordQty, setOrdQty] = useState(1);
  useEffect(() => {
    if (product) {
      const ids = loadFavoriteIds();
      setFavorited(ids.includes(product.dbId || product.id) || ids.includes(product.id));
    }
    setSelectedThumbIndex(0);
    setOrderOpen(false);
    setCartError(null);
  }, [product?.id]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const others = products.filter((p) => p.id !== product.id);
    // Same category first (real relation), then the rest of the store.
    return [
      ...others.filter((p) => p.category === product.category),
      ...others.filter((p) => p.category !== product.category),
    ].slice(0, 4);
  }, [products, product]);

  if (featureFlags.store === false) {
    return (
      <Layout>
        <main id="main-content" className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-gutter-md py-10 sm:py-16 text-center flex flex-col items-center gap-3">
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
        <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-10 sm:py-16">
          <div className="h-96 rounded-xl bg-surface-container border border-outline-variant animate-pulse" />
        </main>
      </Layout>
    );
  }

  if (!product && bootstrapError && products.length === 0) {
    return (
      <Layout>
        <main id="main-content" className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-gutter-md py-10 sm:py-16 text-center flex flex-col items-center gap-4">
          <h1 className="font-headline text-headline-md text-pearl">دریافت اطلاعات کالا ناموفق بود</h1>
          <p className="font-body text-body-md text-on-surface-variant">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => void refreshBootstrap()}
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md"
          >
            دریافت دوباره اطلاعات کالا
          </button>
        </main>
      </Layout>
    );
  }

  if (!product) {
    return (
      <Layout>
        <main id="main-content" className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-gutter-md py-10 sm:py-16 text-center flex flex-col items-center gap-4">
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
  const cartQty = cartToggle.qtyOf(product);
  const cartAdded = cartQty > 0;
  const cartAnim = cartToggle.directionOf(product);
  const addingCart = cartToggle.busyOf(product);
  const iconGone = cartAnim ? false : cartAdded;
  const galleryItems = Array.from(
    new Map(
      [{ src: product.image, alt: product.name, focal: product.imageFocal }, ...product.gallery]
        .filter((item) => item.src)
        .map((item) => [item.src, item] as const)
    ).values()
  );
  const mainImage = galleryItems[selectedThumbIndex]?.src || product.image;
  const brand = product.specs.find((spec) => /برند|brand/i.test(spec.label))?.value;

  const handleAddToCart = async (
    source: HTMLElement | null = null,
    openDrawerAfter = false,
  ) => {
    setCartError(null);
    await cartToggle.toggle(product, source, ordQty, openDrawerAfter);
  };

  return (
    <Layout>
      <main id="main-content" className="ay-product-main flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-3 sm:py-8 lg:py-12 pb-28 md:pb-12 flex flex-col gap-5 lg:gap-12">
        {/* Breadcrumb */}
        <nav
          aria-label="مسیر صفحه"
          className="flex items-center gap-1.5 text-on-surface-variant font-label text-label-sm sm:text-label-md min-w-0"
        >
          <Link to="/" className="hover:text-primary">
            خانه
          </Link>
          <span aria-hidden="true">/</span>
          <Link to="/store" className="hover:text-primary">
            فروشگاه
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-pearl truncate min-w-0">{product.name}</span>
        </nav>

        <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-primary/12 border border-primary/35 text-primary font-label text-label-sm">
                  {product.category}
                </span>
                {brand && (
                  <span className="px-2.5 py-1 rounded-full bg-gold-verified/12 border border-gold-verified/40 text-gold-verified font-label text-label-sm">
                    برند: {brand}
                  </span>
                )}
                {product.sku && (
                  <span dir="ltr" className="font-label text-label-sm text-on-surface-variant tabular-nums">
                    {product.sku}
                  </span>
                )}
              </div>
              <h1 className="font-headline text-[26px] leading-10 sm:text-headline-lg md:text-[38px] md:leading-[52px] text-pearl text-pretty tracking-tight">
                {product.name}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 font-label text-label-md ${
                  outOfStock ? 'text-error' : 'text-success'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${outOfStock ? 'bg-error' : 'bg-success'}`} aria-hidden="true" />
                {outOfStock
                  ? 'در حال حاضر ناموجود است'
                  : `${product.supplyType === 'warehouse' ? 'موجود در انبار مرکزی' : 'موجود در سالن همکار'} — ${toFaDigits(product.stockQty ?? 0)} عدد`}
              </span>
            </div>

        </div>

        {/* Product detail: gallery + buy panel */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 md:gap-gutter-lg lg:gap-gutter-xl items-start">
          {/* Gallery */}
          <div className="md:col-span-1 lg:col-span-6 flex flex-col gap-3 md:sticky md:top-24 min-w-0">
            <div className="relative">
              <ProductImage
                src={mainImage}
                alt={product.name}
                full
                eager
                fetchPriority="high"
                className="mx-auto w-fit max-w-full overflow-hidden rounded-2xl shadow-[0_18px_44px_-24px_rgba(0,60,110,0.45)]"
              />
              {Boolean(product.discountPercent && product.discountPercent > 0) && (
                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-primary text-on-primary font-label text-label-sm tabular-nums">
                  {toFaDigits(product.discountPercent!)}٪ تخفیف
                </span>
              )}
              {outOfStock && (
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-error text-on-error font-label text-label-sm">
                  ناموجود
                </span>
              )}
            </div>
            {galleryItems.length > 1 && (
              <div className="grid grid-cols-5 gap-2" role="group" aria-label="تصاویر محصول">
                {galleryItems.map((thumb, idx) => {
                  const active = selectedThumbIndex === idx;
                  return (
                    <button
                      key={`${thumb.src}-${idx}`}
                      type="button"
                      aria-pressed={active}
                      aria-label={`تصویر ${toFaDigits(idx + 1)} از ${product.name}`}
                      onClick={() => setSelectedThumbIndex(idx)}
                      className={`group rounded-xl overflow-hidden transition-colors ${
                        active
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface'
                          : 'border border-outline-variant hover:border-primary'
                      }`}
                    >
                      <ProductImage
                        src={thumb.src}
                        alt={thumb.alt}
                        focal={thumb.focal}
                        compact
                        className="aspect-square w-full"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Info + buy panel */}
          <div className="md:col-span-1 lg:col-span-6 flex flex-col gap-4 min-w-0">
            {/* Price + quantity + actions */}
            <div className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/12 via-surface-container to-surface-container p-3.5 sm:p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-on-surface-variant">قیمت نهایی کالا</span>
                  <span className="flex flex-wrap items-baseline gap-2.5">
                    <span className="font-display text-[30px] leading-10 sm:text-headline-lg text-primary tabular-nums">
                      {formatToman(product.price)}
                    </span>
                    {Boolean(product.originalPrice && product.originalPrice > product.price) && (
                      <span className="font-body text-body-md text-on-surface-variant line-through tabular-nums">
                        {formatToman(product.originalPrice!)}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-label text-label-sm text-on-surface-variant">تعداد</span>
                  <div className="flex items-center rounded-xl border border-outline bg-surface-container-low overflow-hidden">
                    <button
                      type="button"
                      aria-label="افزایش تعداد"
                      disabled={outOfStock || ordQty >= Math.max(1, product.stockQty || 1)}
                      onClick={() => setOrdQty((q) => Math.min(Math.max(1, product.stockQty || 1), q + 1))}
                      className="w-11 h-11 flex items-center justify-center text-primary disabled:opacity-40"
                    >
                      <span aria-hidden="true" className="text-title-lg leading-none">+</span>
                    </button>
                    <span className="min-w-9 text-center font-label text-label-lg text-pearl tabular-nums" aria-live="polite">
                      {toFaDigits(ordQty)}
                    </span>
                    <button
                      type="button"
                      aria-label="کاهش تعداد"
                      disabled={outOfStock || ordQty <= 1}
                      onClick={() => setOrdQty((q) => Math.max(1, q - 1))}
                      className="w-11 h-11 flex items-center justify-center text-primary disabled:opacity-40"
                    >
                      <span aria-hidden="true" className="text-title-lg leading-none">−</span>
                    </button>
                  </div>
                </div>
              </div>

              {(() => { const subtotal = product.price * ordQty; const shipping = subtotal >= 1_500_000 ? 0 : 150_000; const remain = Math.max(0, 1_500_000 - subtotal); return (
                <div className="rounded-xl border border-outline-variant bg-surface-container-low p-3 grid gap-1.5 text-sm" aria-live="polite">
                  <p className="flex justify-between gap-2"><span>جمع {toFaDigits(ordQty)} عدد</span><b className="tabular-nums">{formatToman(subtotal)}</b></p>
                  <p className="flex justify-between gap-2 font-label text-label-md"><span className="text-pearl">هزینه ارسال ثابت</span><b className="tabular-nums">{shipping === 0 ? 'رایگان' : formatToman(150_000)}</b></p>
                  {remain > 0 && <><p className="text-on-surface-variant">تا ارسال رایگان: {formatToman(remain)}</p>
                  <div className="h-2 rounded-full bg-surface overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, subtotal / 15_000)}%` }} /></div></>}
                  <p className="flex justify-between gap-2 border-t border-outline-variant pt-1.5"><span>مبلغ نهایی پیش از تخفیف</span><b className="text-primary tabular-nums">{formatToman(subtotal + shipping)}</b></p>
                </div>); })()}
              
              {cartError && (
                <StatusAlert variant="error" message={cartError} onDismiss={() => setCartError(null)} />
              )}

              <button
                type="button"
                disabled={outOfStock && !cartAdded}
                aria-busy={addingCart}
                aria-pressed={cartAdded}
                onClick={(event) => void handleAddToCart(event.currentTarget)}
                className={`${addingCart ? 'ay-cart-busy' : cartAdded ? 'ay-cart-success ay-cart-added' : 'btn-cta-primary'} ay-cart-cta ay-add-cart-btn w-full min-h-[56px] rounded-2xl font-label font-bold text-label-lg flex items-center justify-center gap-2 disabled:opacity-50`}
              >
                <span data-cart-icon className={`ay-cart-icon-slot h-9 w-9 shrink-0 rounded-full border border-white/30 bg-white/20 ${iconGone ? 'ay-cart-icon-gone' : ''}`} aria-hidden="true">
                  <span className="material-symbols-outlined ay-cart-icon text-[27px] leading-none">shopping_bag</span>
                </span>
                <span className="ay-add-cart-label" style={{ fontSize: 16 }}>{outOfStock && !cartAdded ? 'ناموجود' : cartAdded ? 'در سبد خرید است؛ حذف شود' : 'افزودن به سبد خرید'}</span>
              </button>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <button
                  type="button"
                  disabled={outOfStock}
                  aria-busy={addingCart}
                  aria-label="ثبت اطلاعات در سایت و پرداخت در ربات تلگرام"
                  onClick={(event) => void handleAddToCart(event.currentTarget, true)}
                  className="ay-product-secondary-btn min-h-[48px] border border-outline text-pearl hover:border-primary px-2 rounded-xl font-label text-label-sm sm:text-label-md flex items-center justify-center gap-1.5 text-center leading-snug disabled:opacity-50 active:scale-[0.98] transition-transform"
                >
                  <PlatformLogo platform="telegram" size="sm" />
                  <span>پرداخت</span>
                </button>
                <button type="button" disabled={favoriteBusy} aria-busy={favoriteBusy} aria-pressed={favorited} aria-label={favorited ? 'حذف این کالا از علاقه‌مندی‌ها' : 'افزودن این کالا به علاقه‌مندی‌ها'} onClick={async () => {
                if (favoriteBusy || !product) return;
                const next = !favorited;
                const key = product.dbId || product.id;
                const ids = loadFavoriteIds().filter((x) => x !== key && x !== product.id);
                saveFavoriteIds(next ? [...ids, key] : ids);
                setFavorited(next);
                toast('success', next ? 'به علاقه‌مندی‌ها اضافه شد و برای برگشت بعدی ذخیره شد.' : 'از علاقه‌مندی‌ها حذف شد.');
                if (!authUser) return;
                setFavoriteBusy(true);
                try {
                  const { apiFetch } = await import('../lib/api');
                  await apiFetch('/api/v1/my/favorite-products', { method: next ? 'POST' : 'DELETE', body: JSON.stringify({ productId: key }) });
                } catch {
                  // Browser memory already saved it; server sync retries next time.
                } finally { setFavoriteBusy(false); }
              }} className={`ay-heart-btn ay-favorite-btn min-w-0 ay-product-secondary-btn min-h-[48px] rounded-xl border font-label text-[13px] sm:text-label-md disabled:opacity-50 active:scale-[0.98] transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${favorited ? 'border-[#e11d63] bg-[#e11d63] text-white' : 'border-outline text-pearl'}`}>
                <span className="ay-heart-icon" aria-hidden="true">
                  
                  <span className="ay-heart-base material-symbols-outlined text-[23px]" style={favorited ? { fontVariationSettings: "'FILL' 1" } : undefined}>favorite</span>
                </span>
                <span className="whitespace-nowrap">{favorited ? 'در علاقه‌مندی‌ها' : 'علاقه‌مندی'}</span>
              </button>
              </div>
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => setOrderOpen(true)}
                className="ay-product-secondary-btn min-h-[48px] px-4 rounded-xl border border-gold-verified/45 bg-gold-verified/10 font-label font-bold text-label-md text-pearl hover:border-gold-verified flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>سفارش سریع بدون سبد خرید</span>
              </button>
            </div>

            <div className="rounded-2xl border border-outline-variant bg-surface-container overflow-hidden">
              <button type="button" aria-expanded={detailsOpen} aria-controls="product-extra-details" onClick={() => setDetailsOpen((v) => !v)} className="w-full min-h-[52px] px-4 flex items-center justify-between gap-3 font-title text-title-md text-pearl hover:bg-surface-container-low active:scale-[0.99] transition-transform">
                <span>توضیحات و مشخصات بیشتر</span>
                <span aria-hidden="true" className={`material-symbols-outlined text-[20px] leading-none shrink-0 text-primary transition-transform duration-300 ${detailsOpen ? 'rotate-180' : ''}`}>expand_more</span>
              </button>
              {detailsOpen && (
                <div id="product-extra-details" className="ay-details-panel flex flex-col gap-4 p-3.5 sm:p-4 pt-1 border-t border-outline-variant">
            {/* Seller */}
            <div className="rounded-2xl border border-outline-variant bg-surface-container p-3.5 flex flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {!siteSettings.appearance.hideSiteLogo && (
                  <SafeImage
                    src={resolveSiteLogo(siteSettings)}
                    alt="ضمانت آرایشگاه‌یار"
                    className="w-11 h-11 rounded-full object-cover border border-gold-verified/50 shrink-0"
                  />
                )}
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="font-title text-title-md text-pearl">{product.sellerName}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-primary/12 border border-primary/35 text-primary font-label text-label-sm">
                      {product.supplyType === 'warehouse' ? 'ارسال مستقیم انبار' : 'سالن همکار'}
                    </span>
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                    امتیاز {product.sellerRatingFa} • {product.sellerLocation}
                  </span>
                </div>
              </div>
              <Link
                to={
                  product.supplyType === 'warehouse'
                    ? '/store'
                    : product.sellerId && product.sellerId !== 'ay-warehouse'
                      ? `/salon/${product.sellerId}`
                      : '/salons'
                }
                className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center justify-center hover:border-primary hover:text-primary shrink-0 whitespace-nowrap"
              >
                {product.supplyType === 'warehouse' ? 'سایر کالاهای انبار' : 'صفحه سالن عرضه‌کننده'}
              </Link>
            </div>

            {/* Description */}
            {product.description && (
              <div className="flex flex-col gap-2">
                <h2 className="font-title text-title-lg text-pearl">درباره این محصول</h2>
                <p className="font-body text-body-md text-on-surface-variant leading-8 text-pretty">
                  {product.description}
                </p>
              </div>
            )}

            {/* Specs */}
            {product.specs.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className="font-title text-title-lg text-pearl">مشخصات محصول</h2>
                <dl className="rounded-2xl border border-outline-variant bg-surface-container overflow-hidden divide-y divide-outline-variant">
                  {product.specs.map((spec) => (
                    <div key={spec.label} className="px-4 py-3 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                      <dt className="font-label text-label-md text-on-surface-variant">{spec.label}</dt>
                      <dd className={`font-body text-body-md text-left ${spec.label.includes('اصالت') ? 'text-primary' : 'text-pearl'}`}>
                        {spec.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {/* Delivery */}
            <div className="rounded-2xl border border-outline-variant bg-surface-container-low p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-pearl">ارسال و ضمانت</h2>
              <p className="font-body text-body-md text-on-surface-variant leading-7">
                هزینه ارسال ثابت ۱۵۰٬۰۰۰ تومان است و برای خریدهای بالای ۱٬۵۰۰٬۰۰۰ تومان رایگان می‌شود. تحویل حضوری در دفتر مرکزی/سالن انتخابی بدون هزینه ارسال است.
              </p>
              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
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
                  قوانین پرداخت و مرجوعی
                </button>
              </div>
            </div>

                </div>
              )}
            </div>
            </div>
        </section>

        {/* Related Products Section */}
        {relatedProducts.length > 0 && (
          <section className="flex flex-col gap-gutter-md pt-6 border-t border-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline text-headline-sm sm:text-headline-md text-pearl">کالاهای مرتبط</h2>
              <Link
                to="/store"
                className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-primary font-label text-label-sm inline-flex items-center hover:border-primary whitespace-nowrap"
              >
                مشاهده همه محصولات فروشگاه
              </Link>
            </div>
            <div className="ay-product-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-4 items-stretch">
              {relatedProducts.map((rel) => (
                <article
                  key={rel.id}
                  className="relative bg-surface-container border border-outline-variant rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50"
                >
                  <Link to={`/product/${rel.id}`} aria-label={`مشاهده جزئیات ${rel.name}`} className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
                  <div className="pointer-events-none">
                    <div className="group block relative">
                      <ProductImage
                        src={rel.cardImage || rel.image}
                        alt={rel.name}
                        focal={rel.imageFocal}
                        className="aspect-square sm:aspect-[4/3] w-full border-b border-outline-variant"
                      />
                      {(rel.stockQty ?? 0) <= 0 && (
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-error text-on-error font-label text-label-sm">
                          ناموجود
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 sm:p-3 flex flex-col gap-0.5">
                      <span className="font-label text-[11px] leading-5 text-primary font-bold truncate">{rel.category}</span>
                      <h3 className="font-title font-bold text-[14px] leading-6 sm:text-[17px] sm:leading-7 text-pearl line-clamp-2 break-words min-h-[48px] sm:min-h-[56px]">{rel.name}</h3>
                      <span className="font-title font-bold text-[15px] leading-6 sm:text-[19px] sm:leading-7 text-primary tabular-nums whitespace-nowrap">
                        {formatToman(rel.price)}
                      </span>
                      <span className="font-label text-[11px] sm:text-label-sm text-on-surface-variant truncate">
                        {rel.supplyType === 'warehouse' ? 'ارسال مستقیم از انبار' : `تحویل در ${rel.sellerName}`}
                      </span>
                    </div>
                  </div>
                  <div className="relative z-[2] pointer-events-none p-2.5 pt-1 sm:p-3 sm:pt-1">
                    <Link
                      to={`/product/${rel.id}`}
                      className="pointer-events-auto relative z-[2] w-full min-h-[48px] rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm flex items-center justify-center hover:border-primary active:scale-[0.98] transition-transform"
                    >
                      مشاهده کالا
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Sticky buy bar on phones: price and the one action stay in reach */}
        <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/94 backdrop-blur-md border-t border-outline px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-3">
          <div className="flex flex-col min-w-0">
            <span className="font-label text-[11px] text-on-surface-variant">
              {outOfStock ? 'ناموجود' : product.supplyType === 'warehouse' ? 'ارسال مستقیم' : 'تحویل در سالن'}
            </span>
            <span className="font-label text-label-lg text-primary tabular-nums whitespace-nowrap">
              {formatToman(product.price * ordQty)}
            </span>
          </div>
          <button
            type="button"
            disabled={outOfStock && !cartAdded}
            aria-busy={addingCart}
            aria-pressed={cartAdded}
            onClick={(event) => void handleAddToCart(event.currentTarget)}
            className={`${addingCart ? 'ay-cart-busy' : cartAdded ? 'ay-cart-success ay-cart-added' : 'btn-cta-primary'} ay-cart-cta ay-add-cart-btn ay-cart-sticky-btn flex-1 min-w-0 min-h-[52px] rounded-2xl font-label font-bold flex items-center justify-center gap-1.5 disabled:opacity-50`}
          >
            <span data-cart-icon className={`ay-cart-icon-slot material-symbols-outlined text-[25px] leading-none w-[25px] ${iconGone ? 'ay-cart-icon-gone' : ''}`} aria-hidden="true">shopping_bag</span>
            <span className="ay-add-cart-label" aria-live="polite">{outOfStock && !cartAdded ? 'ناموجود' : cartAdded ? 'حذف از سبد' : 'افزودن به سبد'}</span>
          </button>
        </div>

        {orderOpen && (
          <QuickOrderDialog
            key={product.dbId || product.id}
            product={product}
            initialQuantity={ordQty}
            onQuantityChange={setOrdQty}
            onClose={() => setOrderOpen(false)}
          />
        )}
      </main>
    </Layout>
  );
}
