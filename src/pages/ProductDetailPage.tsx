import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { ProductImage } from '../components/ProductImage';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { useToast } from '../components/Toast';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import { apiFetch, type BotProtectionPayload, type DeliveryMethod, type UserAddressItem } from '../lib/api';
import { buildTelegramStartUrl, resolveSiteLogo } from '../lib/telegram';
import { IranProvinceCityFields } from '../components/IranProvinceCityFields';
import { composeIranAddress, isValidIranProvinceCity, isValidPostalCode, normalizePostalCode, parseIranProvinceCity } from '../../shared/iranAddress';
import { loadFavoriteIds, saveFavoriteIds } from '../lib/shopMemory';
import { flyCartIconToHeader } from '../lib/flyToCart';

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
    checkoutCart,
    openLegalModal,
    securityConfig,
  } = useApp();

  const product = useMemo(() => {
    if (!id) return products[0];
    return products.find((p) => p.id === id || p.dbId === id || p.slug === id);
  }, [products, id]);

  const [selectedThumbIndex, setSelectedThumbIndex] = useState(0);
  const [addingCart, setAddingCart] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const toast = useToast();
  const [cartError, setCartError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [cartAnim, setCartAnim] = useState<'add' | 'remove' | null>(null);
  const [optimisticQty, setOptimisticQty] = useState<number | null>(null);

  const [orderOpen, setOrderOpen] = useState(false);
  const [ordName, setOrdName] = useState('');
  const [ordPhone, setOrdPhone] = useState('');
  const [ordQty, setOrdQty] = useState(1);
  const [ordMethod, setOrdMethod] = useState<DeliveryMethod>('city_courier');
  const [ordAddr, setOrdAddr] = useState('');
  const [ordEmail, setOrdEmail] = useState('');
  const [ordProvince, setOrdProvince] = useState('فارس');
  const [ordCity, setOrdCity] = useState('شیراز');
  const [ordPostalCode, setOrdPostalCode] = useState('');
  const [ordLoading, setOrdLoading] = useState(false);
  const [ordError, setOrdError] = useState<string | null>(null);
  const [orderCode, setOrderCode] = useState<string | null>(null);
  const [telegramPayload, setTelegramPayload] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);
  const [savedAddresses, setSavedAddresses] = useState<UserAddressItem[]>([]);

  useEffect(() => {
    if (authUser) {
      setOrdName((prev) => prev || authUser.full_name || '');
      setOrdPhone((prev) => prev || authUser.phone || '');
      setOrdEmail((prev) => prev || authUser.email || '');
    }
  }, [authUser]);

  useEffect(() => {
    if (!authUser || !orderOpen) return;
    let active = true;
    void apiFetch<{ addresses: UserAddressItem[] }>('/api/v1/my/addresses')
      .then((res) => {
        if (!active) return;
        const list = res.addresses || [];
        setSavedAddresses(list);
        const def = list.find((a) => a.is_default === 1) || list[0];
        if (def && !ordAddr) {
          setOrdName(def.recipient_name || authUser.full_name || '');
          setOrdPhone(def.phone || authUser.phone || '');
          setOrdAddr(`${def.neighborhood}، ${def.full_address}`);
          setOrdPostalCode(def.postal_code || '');
          const parsed = parseIranProvinceCity(def.full_address);
          if (parsed) { setOrdProvince(parsed.province); setOrdCity(parsed.city); }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authUser, orderOpen]);

  useEffect(() => {
    if (product) {
      const ids = loadFavoriteIds();
      setFavorited(ids.includes(product.dbId || product.id) || ids.includes(product.id));
    }
    setSelectedThumbIndex(0);
    setOrderOpen(false);
    setOrderCode(null);
    setOrdError(null);
    setCartError(null);
  }, [product?.id]);

  useEffect(() => {
    if (!orderOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOrderOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [orderOpen]);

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
  const cartQty = optimisticQty ?? cart.items.find((i) => i.productId === (product.dbId || product.id) || i.productId === product.id || i.slug === product.slug)?.quantity ?? 0;
  const cartAdded = cartQty > 0;
  const iconGone = cartAnim === 'add' ? false : cartAnim === 'remove' ? true : cartAdded;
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
    if (addingCart) return;
    setCartError(null);
    const removing = !openDrawerAfter && cartQty > 0;
    setAddingCart(true);
    setCartAnim(removing ? 'remove' : 'add');
    setOptimisticQty(removing ? cartQty - 1 : cartQty + ordQty);
    try {
      const fly = openDrawerAfter ? Promise.resolve() : flyCartIconToHeader(source, removing ? 'remove' : 'add');
      if (removing) {
        if (cartQty > 1) await updateCartQty(product.dbId || product.id, cartQty - 1);
        else await removeFromCart(product.dbId || product.id);
      } else {
        await addToCart(product.dbId || product.id, ordQty);
        if (openDrawerAfter) openCartDrawer();
      }
      await fly;
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'به‌روزرسانی سبد ناموفق بود؛ دوباره تلاش کنید.');
    } finally {
      setAddingCart(false);
      setCartAnim(null);
      setOptimisticQty(null);
    }
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ordLoading) return;
    const form = e.currentTarget as HTMLFormElement;
    const get = (n: string) =>
      (form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value?.trim() ?? '';
    const name = get('name') || ordName;
    const phone = get('tel') || ordPhone;
    const email = get('email') || ordEmail;
    const province = get('state') || ordProvince;
    const city = get('city') || ordCity;
    const street = get('street-address') || ordAddr;
    const postalCode = normalizePostalCode(get('postal-code') || ordPostalCode);
    if (ordMethod === 'city_courier' && !isValidIranProvinceCity(province, city)) {
      setOrdError('استان و شهر تحویل را از فهرست کشویی انتخاب کنید.');
      return;
    }
    if (!isValidPostalCode(postalCode)) {
      setOrdError('کد پستی باید ۱۰ رقم باشد.');
      return;
    }
    setOrdError(null);
    setOrdLoading(true);
    try {
      const res = await checkoutCart({
        productId: product.dbId || product.id,
        quantity: ordQty,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        customerEmail: email.trim() || undefined,
        deliveryMethod: ordMethod,
        deliveryProvince: ordMethod === 'city_courier' ? province : undefined,
        deliveryCity: ordMethod === 'city_courier' ? city : undefined,
        deliveryPostalCode: postalCode || undefined,
        deliveryAddress:
          ordMethod === 'salon_pickup'
            ? street.trim() || 'تحویل حضوری در محل'
            : composeIranAddress({ province, city, address: street, postalCode }),
        ...botPayload,
      });
      setOrderCode(res.orderCode);
      setTelegramPayload(res.telegramStartPayload ?? null);
      setBotResetKey((k) => k + 1);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setOrdError(err instanceof Error ? err.message : 'ثبت سفارش ناموفق بود؛ اطلاعات را بررسی و دوباره ثبت کنید.');
    } finally {
      setOrdLoading(false);
    }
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
                disabled={(outOfStock && !cartAdded) || addingCart}
                aria-busy={addingCart}
                aria-pressed={cartAdded}
                onClick={(event) => void handleAddToCart(event.currentTarget)}
                className={`${addingCart ? 'ay-cart-busy' : cartAdded ? 'ay-cart-success ay-cart-added' : 'btn-cta-primary'} ay-cart-cta ay-add-cart-btn w-full min-h-[56px] rounded-2xl font-label font-bold text-label-lg flex items-center justify-center gap-2 disabled:opacity-50`}
              >
                <span data-cart-icon className={`ay-cart-icon-slot h-9 w-9 shrink-0 rounded-full border border-white/30 bg-white/20 ${iconGone ? 'ay-cart-icon-gone' : ''}`} aria-hidden="true">
                  <span className="material-symbols-outlined ay-cart-icon text-[27px] leading-none">shopping_bag</span>
                </span>
                <span className="ay-add-cart-label" style={{ fontSize: 16 }}>{outOfStock ? 'ناموجود' : addingCart ? (cartAnim === 'remove' ? 'در حال کم‌کردن…' : 'در حال افزودن…') : cartAdded ? 'در سبد خرید است؛ حذف شود' : 'افزودن به سبد خرید'}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={outOfStock || addingCart}
                  aria-busy={addingCart}
                  aria-label="ثبت اطلاعات در سایت و پرداخت در ربات تلگرام"
                  onClick={(event) => void handleAddToCart(event.currentTarget, true)}
                  className="min-h-[48px] border border-outline text-pearl hover:border-primary px-2 rounded-xl font-label text-label-sm sm:text-label-md flex items-center justify-center gap-1.5 text-center leading-snug disabled:opacity-50 active:scale-[0.98] transition-transform"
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
              }} className={`ay-heart-btn min-h-[48px] px-2 rounded-xl border font-label text-label-sm sm:text-label-md disabled:opacity-50 active:scale-[0.98] transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${favorited ? 'border-[#e11d63] bg-[#e11d63] text-white' : 'border-outline text-pearl'}`}>
                <span className="ay-heart-icon" aria-hidden="true">
                  
                  <span className="ay-heart-base material-symbols-outlined text-[23px]" style={favorited ? { fontVariationSettings: "'FILL' 1" } : undefined}>favorite</span>
                </span>
                <span>{favorited ? 'در علاقه‌مندی‌ها' : 'علاقه‌مندی'}</span>
              </button>
              </div>
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  setOrderOpen(true);
                  setOrderCode(null);
                  setOrdError(null);
                }}
                className="min-h-[48px] px-4 rounded-xl border border-gold-verified/45 bg-gold-verified/10 font-label font-bold text-label-md text-pearl hover:border-gold-verified flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span>سفارش سریع بدون سبد خرید</span>
              </button>
            </div>

            <div className="rounded-2xl border border-outline-variant bg-surface-container overflow-hidden">
              <button type="button" aria-expanded={detailsOpen} aria-controls="product-extra-details" onClick={() => setDetailsOpen((v) => !v)} className="w-full min-h-[52px] px-4 flex items-center justify-between gap-3 font-title text-title-md text-pearl hover:bg-surface-container-low active:scale-[0.99] transition-transform">
                <span>توضیحات و مشخصات بیشتر</span>
                <span aria-hidden="true" className={`text-title-lg leading-none transition-transform duration-300 ${detailsOpen ? 'rotate-180' : ''}`}>^</span>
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
                  <div>
                    <Link to={`/product/${rel.id}`} className="group block relative">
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
                    </Link>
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
                  <div className="relative z-[2] p-2.5 pt-1 sm:p-3 sm:pt-1">
                    <Link
                      to={`/product/${rel.id}`}
                      className="w-full min-h-[48px] rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm flex items-center justify-center hover:border-primary active:scale-[0.98] transition-transform"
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
            disabled={(outOfStock && !cartAdded) || addingCart}
            aria-busy={addingCart}
            aria-pressed={cartAdded}
            onClick={(event) => void handleAddToCart(event.currentTarget)}
            className={`${addingCart ? 'ay-cart-busy' : cartAdded ? 'ay-cart-success ay-cart-added' : 'btn-cta-primary'} ay-cart-cta ay-add-cart-btn flex-1 min-w-0 min-h-[52px] rounded-2xl font-label font-bold flex items-center justify-center gap-1.5 disabled:opacity-50`}
          >
            <span data-cart-icon className={`ay-cart-icon-slot material-symbols-outlined text-[25px] leading-none w-[25px] ${iconGone ? 'ay-cart-icon-gone' : ''}`} aria-hidden="true">shopping_bag</span>
            <span className="ay-add-cart-label" aria-live="polite">{outOfStock ? 'ناموجود' : addingCart ? (cartAnim === 'remove' ? 'در حال کم‌کردن…' : 'در حال افزودن…') : cartAdded ? 'حذف از سبد' : 'افزودن به سبد'}</span>
          </button>
        </div>

        {/* Quick order bottom sheet on phones, dialog on larger screens */}
        {orderOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-surface/80 backdrop-blur-sm p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ثبت سفارش سریع کالا"
          >
            <div className="w-full max-w-md bg-surface-container border border-outline rounded-t-3xl sm:rounded-2xl p-4 sm:p-gutter-lg pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-gutter-lg flex flex-col gap-3.5 max-h-[92dvh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  {orderCode ? 'سفارش شما ثبت شد' : 'سفارش سریع این کالا'}
                </h2>
                <button
                  type="button"
                  onClick={() => setOrderOpen(false)}
                  aria-label="بستن پنجره سفارش سریع"
                  className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              {!orderCode ? (
                <form onSubmit={handleOrderSubmit} className="flex flex-col gap-3">
                  <div className="bg-surface-container-low border border-outline-variant rounded-2xl p-2.5 flex items-center gap-3">
                    <ProductImage src={product.cardImage || product.image} alt={product.name} focal={product.imageFocal} className="w-16 h-16 shrink-0 rounded-xl border border-outline-variant" />
                    <div className="min-w-0 flex-1">
                      <p className="font-title text-title-sm text-pearl leading-6 line-clamp-2 break-words">{product.name}</p>
                      <p className="font-label text-label-sm text-on-surface-variant tabular-nums">قیمت هر عدد: {formatToman(product.price)}</p>
                    </div>
                  </div>
                  {ordError && (
                    <StatusAlert variant="error" message={ordError} onDismiss={() => setOrdError(null)} />
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-name" className="font-label text-label-sm text-on-surface">
                        نام و نام خانوادگی
                      </label>
                      <input
                        id="ord-name" name="name" autoComplete="shipping name"
                        type="text"
                        required
                        value={ordName}
                        onChange={(e) => setOrdName(e.target.value)}
                      onInput={(e) => setOrdName((e.target as HTMLInputElement).value)}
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
                        type="tel" name="tel" autoComplete="shipping tel" inputMode="tel"
                        required
                        dir="ltr"
                        value={ordPhone}
                        onChange={(e) => setOrdPhone(e.target.value)}
                      onInput={(e) => setOrdPhone((e.target as HTMLInputElement).value)}
                        placeholder="09171234567"
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        ۱۱ رقم با شروع ۰۹ برای هماهنگی ارسال.
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-qty" className="font-label text-label-sm text-on-surface">
                        تعداد
                      </label>
                      <div className="flex items-center rounded-xl border border-outline-variant bg-surface-container-low overflow-hidden min-h-[48px]">
                        <button type="button" aria-label="افزایش تعداد" disabled={ordQty >= Math.max(1, product.stockQty || 1)} onClick={() => setOrdQty((q) => Math.min(Math.max(1, product.stockQty || 1), q + 1))} className="w-11 h-12 flex items-center justify-center text-primary text-title-lg disabled:opacity-40">+</button>
                        <span className="flex-1 text-center font-label text-label-lg text-pearl tabular-nums" aria-live="polite">{toFaDigits(ordQty)}</span>
                        <button type="button" aria-label="کاهش تعداد" disabled={ordQty <= 1} onClick={() => setOrdQty((q) => Math.max(1, q - 1))} className="w-11 h-12 flex items-center justify-center text-primary text-title-lg disabled:opacity-40">−</button>
                      </div>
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
                  {authUser && savedAddresses.length > 0 && ordMethod === 'city_courier' && (
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-on-surface-variant">انتخاب از نشانی‌های ذخیره‌شده:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {savedAddresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => {
                              setOrdName(addr.recipient_name || ordName);
                              setOrdPhone(addr.phone || ordPhone);
                              setOrdAddr(`${addr.neighborhood}، ${addr.full_address}`);
                              setOrdPostalCode(addr.postal_code || '');
                              const parsed = parseIranProvinceCity(addr.full_address);
                              if (parsed) { setOrdProvince(parsed.province); setOrdCity(parsed.city); }
                            }}
                            className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                          >
                            {addr.title} · {addr.neighborhood}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                                    <div className="flex flex-col gap-1">
                    <label htmlFor="ord-email" className="font-label text-label-sm text-on-surface">ایمیل (اختیاری)</label>
                    <input id="ord-email" name="email" type="email" dir="ltr" value={ordEmail} autoComplete="shipping email"
                      onChange={(e) => setOrdEmail(e.target.value)}
                      onInput={(e) => setOrdEmail((e.target as HTMLInputElement).value)}
                      placeholder="name@example.com"
                      className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none" />
                  </div>
                  {ordMethod === 'city_courier' && (
                    <IranProvinceCityFields idPrefix="ord" province={ordProvince} city={ordCity}
                      onProvinceChange={setOrdProvince} onCityChange={setOrdCity}
                      selectClassName="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none" />
                  )}
<div className="flex flex-col gap-1">
                    <label htmlFor="ord-addr" className="font-label text-label-sm text-on-surface">
                      {ordMethod === 'city_courier' ? 'آدرس تحویل در شیراز' : 'توضیحات تحویل حضوری (اختیاری)'}
                    </label>
                    <input
                      id="ord-addr" name="street-address" autoComplete="shipping street-address"
                      type="text"
                      required={ordMethod === 'city_courier'}
                      value={ordAddr}
                      onChange={(e) => setOrdAddr(e.target.value)}
                      onInput={(e) => setOrdAddr((e.target as HTMLInputElement).value)}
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
                                    {ordMethod === 'city_courier' && (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="ord-postal" className="font-label text-label-sm text-on-surface">کد پستی (اختیاری)</label>
                      <input id="ord-postal" name="postal-code" autoComplete="shipping postal-code" inputMode="numeric"
                        maxLength={10} pattern="[0-9۰-۹٠-٩]{10}" title="کد پستی ۱۰ رقمی" dir="ltr" value={ordPostalCode}
                        onChange={(e) => setOrdPostalCode(e.target.value)}
                        onInput={(e) => setOrdPostalCode((e.target as HTMLInputElement).value)}
                        placeholder="1234567890"
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none" />
                    </div>
                  )}
{(() => { const subtotal = product.price * ordQty; const shipping = ordMethod === 'salon_pickup' || subtotal >= 1_500_000 ? 0 : 150_000; const remain = Math.max(0, 1_500_000 - subtotal); return (
                    <div className="rounded-2xl border border-outline-variant bg-surface-container-low p-3 grid gap-1.5 text-sm" aria-live="polite">
                      <p className="flex justify-between gap-2"><span>جمع {toFaDigits(ordQty)} عدد</span><b className="tabular-nums">{formatToman(subtotal)}</b></p>
                      <p className="flex justify-between gap-2"><span>هزینه ارسال</span><b>{shipping === 0 ? 'رایگان' : formatToman(shipping)}</b></p>
                      {ordMethod === 'city_courier' && remain > 0 && <><p className="text-on-surface-variant">تا ارسال رایگان: {formatToman(remain)}</p><div className="h-2 rounded-full bg-surface overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, subtotal / 15_000)}%` }} /></div></>}
                      <p className="flex justify-between gap-2 border-t border-outline-variant pt-1.5"><span>مبلغ نهایی</span><b className="text-primary tabular-nums">{formatToman(subtotal + shipping)}</b></p>
                    </div>); })()}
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
                    aria-busy={ordLoading}
                    className="btn-cta-emerald min-h-[52px] rounded-2xl font-label text-label-lg disabled:opacity-50 active:scale-[0.98] transition-transform"
                  >
                    {ordLoading
                      ? 'در حال ثبت سفارش…'
                      : `ثبت سفارش سریع · ${formatToman(product.price * ordQty + (ordMethod === 'salon_pickup' || product.price * ordQty >= 1_500_000 ? 0 : 150_000))}`}
                  </button>
                </form>
              ) : (
                <div className="text-center flex flex-col items-center gap-3 py-2">
                  <span className="font-title text-title-md text-[#34d399]">
                    سفارش شما با کد {orderCode} ثبت شد
                  </span>
                  <p className="font-label text-label-sm text-on-surface-variant">
                    پرداخت و پیگیری سفارش از حساب کاربری یا ربات انجام می‌شود.
                  </p>
                  <a
                    href={telegramPayload ? buildTelegramStartUrl(siteSettings, telegramPayload) : '/account?tab=orders'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-cta-telegram w-full min-h-[46px] px-4 py-2.5 rounded-xl font-label text-label-md flex items-center justify-center gap-2 text-center leading-snug"
                  >
                    <PlatformLogo platform="telegram" size="xs" />
                    <span>پرداخت</span>
                  </a>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full pt-1">
                    <Link
                      to="/account"
                      onClick={() => setOrderOpen(false)}
                      className="btn-cta-glass flex-1 min-h-[44px] rounded-xl font-label text-label-md flex items-center justify-center"
                    >
                      پیگیری در حساب کاربری
                    </Link>
                    <button
                      type="button"
                      onClick={() => setOrderOpen(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                    >
                      بستن و بازگشت به کالا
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
