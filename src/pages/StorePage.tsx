import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PaginationControls } from '../components/PaginationControls';
import { PlatformLogo } from '../components/PlatformLogo';
import { StatusAlert } from '../components/StatusAlert';
import { ProductImage } from '../components/ProductImage';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { formatToman, Product, toFaDigits } from '../data/mockData';
import { apiFetch, type BotProtectionPayload, type DeliveryMethod, type UserAddressItem } from '../lib/api';
import { isPaymentSearchIntent, matchesProductSearch } from '../lib/search';
import { buildTelegramStartUrl, resolveSiteLogo } from '../lib/telegram';
import { IranProvinceCityFields } from '../components/IranProvinceCityFields';
import { composeIranAddress, isValidIranProvinceCity, isValidPostalCode, normalizePostalCode, parseIranProvinceCity } from '../../shared/iranAddress';
import { flyCartIconToHeader } from '../lib/flyToCart';

const PRODUCTS_PER_PAGE = 8;

function CategoryIcon({ active = false, compact = false }: { active?: boolean; compact?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${compact ? 'h-8 w-8 rounded-[10px]' : 'h-9 w-9 rounded-xl'} shrink-0 grid place-items-center border shadow-[inset_0_1px_0_rgba(255,255,255,.45),0_6px_16px_-8px_rgba(14,165,233,.75)] ${
        active
          ? 'border-white/45 bg-white/20 text-white'
          : 'border-primary/35 bg-gradient-to-br from-primary/25 via-surface-container to-gold-verified/25 text-primary'
      }`}
    >
      <svg viewBox="0 0 24 24" className={compact ? 'h-5 w-5' : 'h-[22px] w-[22px]'} fill="none" aria-hidden="true">
        <rect x="3.5" y="3.5" width="7" height="7" rx="2" fill="currentColor" opacity="0.95" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="3.5" fill="#f59e0b" opacity="0.95" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="3.5" fill="#8b5cf6" opacity="0.9" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="2" fill="currentColor" opacity="0.55" />
        <circle cx="17" cy="17" r="1.35" fill="#fff7ed" />
      </svg>
    </span>
  );
}

export default function StorePage() {
  const {
    products,
    productCategories,
    salons,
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

  const [search, setSearch] = useState('');
  const [supplyFilter, setSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryRef = useRef<HTMLDivElement | null>(null);
  const [sellerFilter, setSellerFilter] = useState('all');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'price-asc' | 'price-desc' | 'discount'>('popular');
  const [currentPage, setCurrentPage] = useState(1);
  const gridTopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!categoryOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (categoryRef.current && !categoryRef.current.contains(e.target as Node)) setCategoryOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCategoryOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [categoryOpen]);

  const [addingId, setAddingId] = useState<string | null>(null);
  const [cartAnim, setCartAnim] = useState<{ id: string; direction: 'add' | 'remove' } | null>(null);
  const [optimisticQty, setOptimisticQty] = useState<Record<string, number>>({});
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  const [orderingProduct, setOrderingProduct] = useState<Product | null>(null);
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
  const [createdOrderCode, setCreatedOrderCode] = useState<string | null>(null);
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
    if (!authUser || !orderingProduct) return;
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
  }, [authUser, orderingProduct]);

  const warehouseCount = useMemo(
    () => products.filter((p) => p.supplyType === 'warehouse').length,
    [products]
  );
  const partnerCount = useMemo(
    () => products.filter((p) => p.supplyType === 'partner').length,
    [products]
  );

  const availableCategories = useMemo(() => {
    const map = new Map<string, { id: string; label: string; shortLabel: string; count: number }>();
    for (const c of productCategories) {
      if (!c.isActive) continue;
      map.set(c.name, {
        id: c.name,
        label: c.name,
        shortLabel: c.shortLabel || c.name,
        count: products.filter((p) => p.category === c.name).length,
      });
    }
    for (const p of products) {
      const cat = String(p.category || '').trim();
      if (cat && !map.has(cat)) {
        map.set(cat, {
          id: cat,
          label: cat,
          shortLabel: cat,
          count: products.filter((x) => x.category === cat).length,
        });
      }
    }
    return Array.from(map.values());
  }, [productCategories, products]);

  const sellerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of salons) {
      if (s.name) set.add(s.name);
    }
    for (const p of products) {
      if (p.sellerName && p.sellerName !== 'انبار مرکزی آرایشگاه‌یار') set.add(p.sellerName);
    }
    return Array.from(set);
  }, [salons, products]);

  const filteredProducts = useMemo(() => {
    const minP = minPrice.trim() ? Number(minPrice) : null;
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;

    const paymentIntent = isPaymentSearchIntent(search);
    const list = products.filter((p) => {
      // Payment words are not a product name: never zero-out the store.
      const matchQ = paymentIntent || matchesProductSearch(search, [
        p.name,
        p.sku,
        p.category,
        p.sellerName,
        p.description,
        p.searchKeywords,
      ]);
      const matchSupply = supplyFilter === 'all' || p.supplyType === supplyFilter;
      const matchCat = categoryFilter === 'all' || p.category === categoryFilter;
      const matchSeller = sellerFilter === 'all' || p.sellerName === sellerFilter;
      const matchStock = !onlyInStock || (p.stockQty ?? 1) > 0;
      const matchDiscount = !onlyDiscounted || Boolean(p.discountPercent && p.discountPercent > 0);
      const matchMin = minP === null || !Number.isFinite(minP) || p.price >= minP;
      const matchMax = maxP === null || !Number.isFinite(maxP) || p.price <= maxP;
      return (
        matchQ &&
        matchSupply &&
        matchCat &&
        matchSeller &&
        matchStock &&
        matchDiscount &&
        matchMin &&
        matchMax
      );
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    if (sortBy === 'discount') {
      return [...list].sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    }
    return [...list].sort((a, b) => b.popularity - a.popularity);
  }, [
    products,
    search,
    supplyFilter,
    categoryFilter,
    sellerFilter,
    onlyInStock,
    onlyDiscounted,
    minPrice,
    maxPrice,
    sortBy,
  ]);

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (supplyFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (sellerFilter !== 'all' ? 1 : 0) +
    (onlyInStock ? 1 : 0) +
    (onlyDiscounted ? 1 : 0) +
    (minPrice.trim() ? 1 : 0) +
    (maxPrice.trim() ? 1 : 0);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedProducts = useMemo(
    () => filteredProducts.slice((safePage - 1) * PRODUCTS_PER_PAGE, safePage * PRODUCTS_PER_PAGE),
    [filteredProducts, safePage]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search, supplyFilter, categoryFilter, sellerFilter, onlyInStock, onlyDiscounted, minPrice, maxPrice, sortBy]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetFilters = () => {
    setSearch('');
    setSupplyFilter('all');
    setCategoryFilter('all');
    setSellerFilter('all');
    setOnlyInStock(false);
    setOnlyDiscounted(false);
    setMinPrice('');
    setMaxPrice('');
    setSortBy('popular');
    setCurrentPage(1);
  };

  const cartQtyOf = (product: Product) =>
    optimisticQty[product.id] ??
    cart.items.find((i) => i.productId === (product.dbId || product.id) || i.productId === product.id || i.slug === product.slug)?.quantity ?? 0;

  const handleAddToCart = async (
    product: Product,
    source: HTMLElement | null = null,
    openDrawerAfter = false,
  ) => {
    if (addingId) return;
    setCartNotice(null);
    const qty = cartQtyOf(product);
    const removing = !openDrawerAfter && qty > 0;
    setAddingId(product.id);
    setCartAnim({ id: product.id, direction: removing ? 'remove' : 'add' });
    // Optimistic toggle like global stores: state flips on the click itself,
    // animation starts immediately, server confirms in parallel.
    setOptimisticQty((prev) => ({ ...prev, [product.id]: removing ? qty - 1 : qty + 1 }));
    try {
      const fly = openDrawerAfter ? Promise.resolve() : flyCartIconToHeader(source, removing ? 'remove' : 'add');
      if (removing) {
        if (qty > 1) await updateCartQty(product.dbId || product.id, qty - 1);
        else await removeFromCart(product.dbId || product.id);
      } else {
        await addToCart(product.dbId || product.id, 1);
        if (openDrawerAfter) openCartDrawer();
      }
      await fly;
    } catch (err) {
      setCartNotice(err instanceof Error ? err.message : 'به‌روزرسانی سبد ناموفق بود؛ دوباره تلاش کنید.');
    } finally {
      setAddingId(null);
      setCartAnim(null);
      setOptimisticQty((prev) => { const next = { ...prev }; delete next[product.id]; return next; });
    }
  };

  const handleQuickOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderingProduct) return;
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
        productId: orderingProduct.dbId || orderingProduct.id,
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
      setCreatedOrderCode(res.orderCode);
      setTelegramPayload(res.telegramStartPayload ?? null);
      setBotResetKey((k) => k + 1);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setOrdError(err instanceof Error ? err.message : 'ثبت سفارش ناموفق بود؛ اطلاعات را بررسی و دوباره ثبت کنید.');
    } finally {
      setOrdLoading(false);
    }
  };

  const appearance = siteSettings.appearance;
  const telegramLabel = appearance.storeTelegramPaymentLabel || 'پرداخت محصول در ربات تلگرام';

  return (
    <Layout>
      <main id="main-content" className="ay-store-main flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-3 sm:py-8 lg:py-10 flex flex-col gap-3 lg:gap-6">
        {/* Short Hero */}
        <section className="relative overflow-hidden rounded-2xl bg-surface-container-low border border-outline p-3.5 md:p-6 flex flex-row items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
              {appearance.storeHeroTitle || 'فروشگاه تخصصی آرایشگاه‌یار'}
            </h1>
            <p className="font-body text-body-sm sm:text-body-md text-on-surface-variant max-w-prose line-clamp-2 sm:line-clamp-none">
              {appearance.storeHeroSubtitle ||
                'کالای اصل مراقبت مو، ریش و پوست؛ قیمت و هزینه ارسال پیش از پرداخت روشن است.'}
            </p>
          </div>
          {!appearance.hideSiteLogo && (
            <SafeImage
              src={resolveSiteLogo(siteSettings)}
              alt="لوگوی فروشگاه آرایشگاه‌یار"
              className="hidden sm:block w-12 h-12 md:w-16 md:h-16 rounded-full object-cover border border-gold-verified/50 shadow-[0_0_24px_rgba(229,193,88,0.16)] shrink-0"
            />
          )}
        </section>

        {featureFlags.store === false ? (
          <section className="bg-surface-container border border-outline rounded-xl p-10 text-center flex flex-col items-center gap-3">
            <h2 className="font-title text-title-lg text-pearl">
              فروشگاه موقتاً غیرفعال است
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              بخش فروشگاه در حال حاضر توسط مدیریت متوقف شده است. لطفاً بعداً سر بزنید.
            </p>
            <Link
              to="/salons"
              className="mt-2 min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
            >
              مشاهده آرایشگاه‌ها
            </Link>
          </section>
        ) : (
          <>
            {cartNotice && (
              <StatusAlert variant="error" message={cartNotice} onDismiss={() => setCartNotice(null)} />
            )}

            {/* Smart Search, Filters & Sorting */}
            <section aria-label="جست‌وجو و فیلتر فروشگاه" className="flex flex-col gap-2.5">
              <div className="grid grid-cols-2 md:grid-cols-12 gap-2 items-center">
                <div className="col-span-2 md:col-span-7 relative flex items-center min-w-0">
                  <span
                    className="material-symbols-outlined text-primary text-title-md absolute right-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="نام کالا، برند یا کاربرد…"
                    className="w-full min-h-[48px] pr-10 pl-3 bg-surface-container border border-outline rounded-2xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="min-w-0 md:col-span-3">
                  <select
                    value={sellerFilter}
                    onChange={(e) => setSellerFilter(e.target.value)}
                    aria-label="فیلتر عرضه‌کننده"
                    className="w-full min-h-[48px] px-2.5 bg-surface-container-low border border-outline-variant rounded-2xl text-on-surface font-body text-body-sm sm:text-body-md focus:border-primary focus:outline-none truncate"
                  >
                    <option value="all">همه عرضه‌کنندگان</option>
                    <option value="انبار مرکزی آرایشگاه‌یار">
                      انبار مرکزی آرایشگاه‌یار (ارسال مستقیم)
                    </option>
                    {sellerOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 md:col-span-2 min-w-0">
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'popular' | 'price-asc' | 'price-desc' | 'discount')
                    }
                    aria-label="مرتب‌سازی"
                    className="w-full min-h-[48px] px-2.5 bg-surface-container-low border border-outline-variant rounded-2xl text-on-surface font-body text-body-sm sm:text-body-md focus:border-primary focus:outline-none truncate"
                  >
                    <option value="popular">پرفروش‌ترین</option>
                    <option value="discount">بیشترین تخفیف</option>
                    <option value="price-asc">ارزان‌ترین</option>
                    <option value="price-desc">گران‌ترین</option>
                  </select>
                </div>
              </div>

              {/* Quick Toggle Pills & Price Filter Drawer */}
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={onlyInStock}
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`min-h-[44px] px-3 rounded-full border font-label text-label-sm inline-flex items-center gap-1.5 active:scale-[0.97] transition-transform ${
                      onlyInStock
                        ? 'bg-primary/15 border-primary/50 text-primary'
                        : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      inventory_2
                    </span>
                    <span>فقط موجودها</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={onlyDiscounted}
                    onClick={() => setOnlyDiscounted((v) => !v)}
                    className={`min-h-[44px] px-3 rounded-full border font-label text-label-sm inline-flex items-center gap-1.5 active:scale-[0.97] transition-transform ${
                      onlyDiscounted
                        ? 'bg-gold-verified/15 border-gold-verified/50 text-gold-verified'
                        : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      sell
                    </span>
                    <span>فقط تخفیف‌دارها</span>
                  </button>
                  <button
                    type="button"
                    aria-expanded={showAdvancedFilters}
                    onClick={() => setShowAdvancedFilters((v) => !v)}
                    className={`min-h-[44px] px-3 rounded-full border font-label text-label-sm inline-flex items-center gap-1.5 active:scale-[0.97] transition-transform ${
                      showAdvancedFilters || minPrice || maxPrice
                        ? 'bg-surface-container border-primary/50 text-primary'
                        : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      tune
                    </span>
                    <span>بازه قیمت</span>
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-body text-[12px] text-on-surface-variant tabular-nums" aria-live="polite">
                    {toFaDigits(filteredProducts.length)} کالا{categoryFilter !== 'all' ? ` در ${categoryFilter}` : ''}
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="min-h-[44px] px-3 rounded-full border border-error/40 bg-error/10 text-error font-label text-[12px] inline-flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        filter_alt
                      </span>
                      <span>پاک کردن فیلترها ({toFaDigits(activeFilterCount)})</span>
                    </button>
                  )}
                </div>
              </div>

              {showAdvancedFilters && (
                <div className="pt-2.5 border-t border-outline-variant/60 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="grid grid-cols-2 gap-2.5 sm:w-96">
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-[11px] text-on-surface-variant">
                        حداقل قیمت (تومان)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={minPrice}
                        onChange={(e) => setMinPrice(e.target.value)}
                        placeholder="مثلاً ۱۰۰۰۰۰"
                        className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-[11px] text-on-surface-variant">
                        حداکثر قیمت (تومان)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={10000}
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        placeholder="مثلاً ۲۰۰۰۰۰۰"
                        className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'زیر ۳۰۰ هزار', min: '', max: '300000' },
                      { label: '۳۰۰ هزار تا ۱ میلیون', min: '300000', max: '1000000' },
                      { label: 'بالای ۱ میلیون', min: '1000000', max: '' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setMinPrice(preset.min);
                          setMaxPrice(preset.max);
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline-variant hover:border-primary text-pearl font-body text-[12px]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Product categories: one beautiful in-site dropdown. */}
            <div ref={categoryRef} className="relative">
              <button
                type="button"
                onClick={() => setCategoryOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={categoryOpen}
                aria-label="انتخاب دسته‌بندی کالا"
                className="w-full min-h-[48px] px-3.5 rounded-2xl bg-surface-container border border-outline text-pearl font-label text-label-md flex items-center justify-between gap-2 hover:border-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary active:scale-[0.99] transition-transform"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <CategoryIcon />
                  <span className="truncate">دسته‌بندی: {categoryFilter === 'all' ? 'همه دسته‌ها' : availableCategories.find((c) => c.id === categoryFilter)?.label || categoryFilter}</span>
                  <span className="font-body text-[11px] opacity-75 tabular-nums shrink-0">({toFaDigits(categoryFilter === 'all' ? products.length : availableCategories.find((c) => c.id === categoryFilter)?.count ?? 0)})</span>
                </span>
                <span className={`material-symbols-outlined text-[20px] shrink-0 transition-transform ${categoryOpen ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
              </button>
              {categoryOpen && (
                <div role="listbox" aria-label="دسته‌بندی کالا" className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-40 max-h-[min(22rem,60dvh)] overflow-y-auto rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5">
                  {[{ id: 'all', label: 'همه دسته‌ها', count: products.length }, ...availableCategories].map((cat) => {
                    const active = categoryFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => { setCategoryFilter(cat.id); setCategoryOpen(false); }}
                        className={`w-full min-h-[48px] px-3 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right ${active ? 'bg-primary text-on-primary' : 'text-pearl hover:bg-surface-container'}`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <CategoryIcon active={active} compact />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 shrink-0">
                          <span className="font-body text-[11px] opacity-75 tabular-nums">({toFaDigits(cat.count)})</span>
                          {active && <span className="material-symbols-outlined text-[19px]" aria-hidden="true">check</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Supply Source Tabs: Warehouse vs Partner */}
            <section aria-label="منبع تأمین کالا" className="ay-rail flex items-center gap-1.5 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
              {(
                [
                  { id: 'all', label: `همه کالاها (${toFaDigits(products.length)})` },
                  {
                    id: 'warehouse',
                    label: `انبار مرکزی (${toFaDigits(warehouseCount)})`,
                  },
                  {
                    id: 'partner',
                    label: `آرایشگاه‌های همکار (${toFaDigits(partnerCount)})`,
                  },
                ] as const
              ).map((tab) => {
                const active = supplyFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSupplyFilter(tab.id)}
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-full font-label text-label-sm sm:text-label-md inline-flex items-center whitespace-nowrap shrink-0 active:scale-[0.97] transition-transform ${
                      active
                        ? 'btn-cta-emerald'
                        : 'bg-surface-container/65 text-on-surface-variant hover:text-pearl hover:bg-surface-container'
                    }`}
                  >
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </section>

            {/* Product Cards Grid + Pagination */}
            <div ref={gridTopRef} className="scroll-mt-24 flex flex-col gap-gutter-md">
              {isPaymentSearchIntent(search) && (
                <div className="rounded-2xl border border-primary/40 bg-primary/10 p-3 flex flex-wrap items-center gap-2" role="status">
                  <p className="flex-1 min-w-[180px] font-body text-body-sm sm:text-body-md text-pearl">
                    پرداخت کارت‌به‌کارت و ارسال رسید از پیگیری سفارش انجام می‌شود.
                  </p>
                  <Link to="/account?tab=orders" className="min-h-[44px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center whitespace-nowrap active:scale-[0.98] transition-transform">
                    پیگیری سفارش و رسید
                  </Link>
                </div>
              )}
              {bootstrapLoading && products.length === 0 ? (
                <section className="ay-product-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-[340px] sm:h-[420px] rounded-xl bg-surface-container border border-outline-variant animate-pulse"
                    />
                  ))}
                </section>
              ) : bootstrapError && products.length === 0 ? (
                <section className="bg-surface-container-low border border-error/40 rounded-xl p-10 text-center flex flex-col items-center gap-3">
                  <h2 className="font-title text-title-lg text-pearl">دریافت محصولات فروشگاه ناموفق بود</h2>
                  <p className="font-body text-body-md text-on-surface-variant">{bootstrapError}</p>
                  <button
                    type="button"
                    onClick={() => void refreshBootstrap()}
                    className="mt-2 min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg"
                  >
                    دریافت دوباره محصولات فروشگاه
                  </button>
                </section>
              ) : filteredProducts.length > 0 ? (
                <>
                  <section className="ay-product-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-4 items-stretch">
                    {pagedProducts.map((product) => {
                      const isWarehouse = product.supplyType === 'warehouse';
                      const outOfStock = (product.stockQty ?? 0) <= 0;
                      const inCart = cartQtyOf(product) > 0;
                      const animHere = cartAnim?.id === product.id ? cartAnim.direction : null;
                      const iconGone = animHere === 'add' ? false : animHere === 'remove' ? true : inCart;
                      const busyHere = addingId === product.id;
                      return (
                        <article
                          key={product.id}
                          className={`relative bg-surface-container border rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50 ${
                            isWarehouse ? 'border-primary/45' : 'border-outline-variant'
                          }`}
                        >
                          <Link to={`/product/${product.id}`} aria-label={`مشاهده جزئیات ${product.name}`} className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
                          <div>
                            <Link to={`/product/${product.id}`} className="group block relative">
                              <ProductImage
                                src={product.cardImage || product.image}
                                alt={product.name}
                                focal={product.imageFocal}
                                className="ay-store-card-img aspect-square sm:aspect-[4/3] w-full border-b border-outline-variant"
                              />
                              <span
                                className={`absolute top-2 right-2 max-w-[calc(100%-16px)] truncate px-2 py-0.5 rounded-md font-label text-[11px] backdrop-blur-md border ${
                                  isWarehouse
                                    ? 'bg-primary/90 text-on-primary border-primary'
                                    : 'bg-surface/85 text-pearl border-outline'
                                }`}
                              >
                                {isWarehouse ? 'انبار مرکزی' : 'فروشنده همکار'}
                              </span>
                              {outOfStock ? (
                                <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-error/90 text-white font-label text-label-sm">
                                  ناموجود
                                </span>
                              ) : Boolean(product.discountPercent && product.discountPercent > 0) ? (
                                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-primary text-on-primary font-label text-[11px] tabular-nums">
                                  {toFaDigits(product.discountPercent!)}٪
                                </span>
                              ) : null}
                            </Link>
                            <div className="p-2.5 sm:p-3 flex flex-col gap-0.5">
                              <div className="flex items-center justify-between gap-1.5 text-[11px] leading-5 text-primary font-label font-bold min-w-0">
                                <span className="truncate min-w-0">{product.category}</span>
                                {product.sku && (
                                  <span dir="ltr" className="hidden sm:block tabular-nums opacity-80 truncate max-w-[46%] shrink-0 text-label-sm">
                                    {product.sku}
                                  </span>
                                )}
                              </div>
                              <Link
                                to={`/product/${product.id}`}
                                title={product.name}
                                className="font-title font-bold text-[14px] leading-6 sm:text-[17px] sm:leading-7 text-pearl hover:text-primary transition-colors line-clamp-2 break-words min-h-[48px] sm:min-h-[56px]"
                              >
                                {product.name}
                              </Link>
                              <div data-no-card-link className="relative z-[2] cursor-default select-text">
                              {product.specs.filter((spec) => spec.label !== 'برند').length > 0 && (
                                <p className="font-label text-[11px] leading-5 sm:text-label-sm text-on-surface-variant truncate">
                                  {product.specs
                                    .filter((spec) => spec.label !== 'برند')
                                    .slice(0, 2)
                                    .map((spec) => `${spec.label}: ${spec.value}`)
                                    .join(' • ')}
                                </p>
                              )}
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-title font-bold text-[15px] leading-6 sm:text-[19px] sm:leading-7 text-primary tabular-nums whitespace-nowrap">
                                      {formatToman(product.price)}
                                    </span>

                                  </div>
                                  {Boolean(product.originalPrice && product.originalPrice > product.price) && (
                                    <span className="font-label text-label-sm text-on-surface-variant line-through tabular-nums">
                                      {formatToman(product.originalPrice!)}
                                    </span>
                                  )}
                                </div>
                                {!outOfStock && (product.stockQty ?? 0) <= 5 && (
                                  <span className="font-label text-[11px] sm:text-label-sm text-error tabular-nums whitespace-nowrap">
                                    فقط {toFaDigits(product.stockQty ?? 0)} عدد مانده
                                  </span>
                                )}
                              </div>
                              <p className="font-label text-[11px] sm:text-label-sm text-on-surface-variant truncate">
                                {isWarehouse ? 'ارسال مستقیم از انبار مرکزی' : `تحویل در ${product.sellerName}`}
                              </p>
                              </div>
                            </div>
                          </div>
                          <div className="relative z-[2] p-2.5 pt-1 sm:p-3 sm:pt-1 flex flex-col gap-1.5">
                            <button
                              type="button"
                              data-product-action="cart"
                              disabled={(outOfStock && !inCart) || addingId === product.id}
                              aria-busy={addingId === product.id}
                              aria-pressed={inCart}
                              onClick={(event) => void handleAddToCart(product, event.currentTarget)}
                              className={`${busyHere ? 'ay-cart-busy' : inCart ? 'ay-cart-success ay-cart-added' : 'btn-cta-primary'} ay-add-cart-btn w-full min-w-0 min-h-[48px] rounded-xl font-label font-bold flex items-center justify-center gap-1.5 text-center disabled:opacity-50 active:scale-[0.98] transition`}
                            >
                              <span data-cart-icon className={`ay-cart-icon-slot h-[30px] w-[30px] shrink-0 rounded-full border border-white/30 bg-white/20 ${iconGone ? 'ay-cart-icon-gone' : ''}`} aria-hidden="true">
                                <span className="material-symbols-outlined text-[23px] leading-none">shopping_bag</span>
                              </span>
                              <span className="ay-add-cart-label" aria-live="polite">
                                {outOfStock
                                  ? 'ناموجود'
                                  : busyHere
                                    ? animHere === 'remove' ? 'در حال کم‌کردن…' : 'در حال افزودن…'
                                    : inCart
                                      ? 'در سبد است؛ حذف شود'
                                      : 'افزودن به سبد'}
                              </span>
                            </button>
                            <button
                              type="button"
                              data-product-action="telegram-payment"
                              disabled={outOfStock || addingId === product.id}
                              aria-busy={addingId === product.id}
                              aria-label={`پرداخت ${product.name} در ربات تلگرام`}
                              title={telegramLabel}
                              onClick={(event) => void handleAddToCart(product, event.currentTarget, true)}
                              className="btn-cta-telegram w-full min-w-0 min-h-[46px] px-2 rounded-xl font-label text-label-sm sm:text-label-md flex items-center justify-center gap-1.5 text-center disabled:opacity-50 active:scale-[0.98] transition-transform"
                            >
                              <span>پرداخت</span>
                              <PlatformLogo platform="telegram" size="xs" />
                            </button>
                            <button
                              type="button"
                              data-product-action="quick-order"
                              disabled={outOfStock}
                              onClick={() => {
                                setOrderingProduct(product);
                                setOrdQty(1);
                                setOrdError(null);
                                setCreatedOrderCode(null);
                                setTelegramPayload(null);
                              }}
                              className="w-full min-w-0 min-h-[44px] px-2 rounded-xl border border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-pearl hover:border-outline font-label text-label-sm sm:text-label-md flex items-center justify-center gap-1 text-center disabled:opacity-50 active:scale-[0.98] transition"
                            >
                              <span>سفارش سریع</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </section>

                  <PaginationControls
                    currentPage={safePage}
                    totalPages={totalPages}
                    totalItems={filteredProducts.length}
                    itemLabel="محصول"
                    onPageChange={handlePageChange}
                  />
                </>
              ) : (
                <section className="bg-surface-container-low border border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-3">
                  <h2 className="font-title text-title-lg text-pearl">کالایی با این فیلتر یافت نشد</h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    عبارت جست‌وجو یا دسته‌بندی را تغییر دهید تا محصولات مرتبط نمایش داده شوند.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-2 min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg"
                  >
                    نمایش همه کالاهای فروشگاه
                  </button>
                </section>
              )}
            </div>
          </>
        )}

        {/* Quick Order Modal */}
        {orderingProduct && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-surface/80 backdrop-blur-sm p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ثبت سفارش آنلاین کالا"
          >
            <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-surface-container border border-outline rounded-t-3xl sm:rounded-2xl p-4 sm:p-gutter-lg pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-gutter-lg flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  {createdOrderCode ? 'سفارش شما ثبت شد' : 'سفارش سریع این کالا'}
                </h2>
                <button
                  type="button"
                  onClick={() => setOrderingProduct(null)}
                  aria-label="بستن پنجره سفارش سریع"
                  className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              {!createdOrderCode ? (
                <form onSubmit={handleQuickOrderSubmit} className="flex flex-col gap-3">
                  <div className="bg-surface-container-low border border-outline-variant rounded-2xl p-2.5 flex items-center gap-3">
                    <ProductImage src={orderingProduct.cardImage || orderingProduct.image} alt={orderingProduct.name} focal={orderingProduct.imageFocal} className="w-16 h-16 shrink-0 rounded-xl border border-outline-variant" />
                    <div className="min-w-0 flex-1">
                      <p className="font-title text-title-sm text-pearl leading-6 line-clamp-2 break-words">{orderingProduct.name}</p>
                      <p className="font-label text-label-sm text-on-surface-variant tabular-nums">قیمت هر عدد: {formatToman(orderingProduct.price)}</p>
                    </div>
                  </div>
                  {ordError && (
                    <StatusAlert variant="error" message={ordError} onDismiss={() => setOrdError(null)} />
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={ordName} name="name" autoComplete="shipping name"
                      onChange={(e) => setOrdName(e.target.value)}
                      onInput={(e) => setOrdName((e.target as HTMLInputElement).value)}
                      aria-label="نام و نام خانوادگی" placeholder="نام و نام خانوادگی"
                      className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                    />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={ordPhone} name="tel" autoComplete="shipping tel" inputMode="tel"
                      onChange={(e) => setOrdPhone(e.target.value)}
                      onInput={(e) => setOrdPhone((e.target as HTMLInputElement).value)}
                      placeholder="09171234567"
                      className="min-h-[48px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-on-surface">تعداد</span>
                      <div className="flex items-center rounded-xl border border-outline-variant bg-surface-container-low overflow-hidden min-h-[48px]">
                        <button type="button" aria-label="افزایش تعداد" disabled={ordQty >= Math.max(1, orderingProduct.stockQty || 1)} onClick={() => setOrdQty((q) => Math.min(Math.max(1, orderingProduct.stockQty || 1), q + 1))} className="w-11 h-12 flex items-center justify-center text-primary text-title-lg disabled:opacity-40">+</button>
                        <span className="flex-1 text-center font-label text-label-lg text-pearl tabular-nums" aria-live="polite">{toFaDigits(ordQty)}</span>
                        <button type="button" aria-label="کاهش تعداد" disabled={ordQty <= 1} onClick={() => setOrdQty((q) => Math.max(1, q - 1))} className="w-11 h-12 flex items-center justify-center text-primary text-title-lg disabled:opacity-40">−</button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-on-surface">روش تحویل</span>
                      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="روش تحویل">
                        {([['city_courier','پیک شهری'],['salon_pickup','تحویل حضوری']] as const).map(([value,label]) => (
                          <button key={value} type="button" aria-pressed={ordMethod === value} onClick={() => setOrdMethod(value)} className={`min-h-[48px] px-1.5 rounded-xl border font-label text-label-sm whitespace-nowrap active:scale-[0.98] transition-transform ${ordMethod === value ? 'border-primary bg-primary/12 text-primary' : 'border-outline-variant bg-surface-container-low text-on-surface-variant'}`}>{label}</button>
                        ))}
                      </div>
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
                    <label htmlFor="store-email" className="font-label text-label-sm text-on-surface">ایمیل (اختیاری)</label>
                    <input id="store-email" name="email" type="email" dir="ltr" value={ordEmail} autoComplete="shipping email"
                      onChange={(e) => setOrdEmail(e.target.value)}
                      onInput={(e) => setOrdEmail((e.target as HTMLInputElement).value)}
                      placeholder="name@example.com"
                      className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface" />
                  </div>
                  {ordMethod === 'city_courier' && (
                    <IranProvinceCityFields idPrefix="store" province={ordProvince} city={ordCity}
                      onProvinceChange={setOrdProvince} onCityChange={setOrdCity}
                      selectClassName="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface focus:border-primary focus:outline-none" />
                  )}
                  {ordMethod === 'city_courier' && (<input
                    type="text"
                    required
                    value={ordAddr} name="street-address" autoComplete="shipping street-address"
                    onChange={(e) => setOrdAddr(e.target.value)}
                      onInput={(e) => setOrdAddr((e.target as HTMLInputElement).value)}
                    placeholder="خیابان، کوچه، پلاک و واحد"
                    className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                  />)}
                                    {ordMethod === 'city_courier' && (
                    <div className="flex flex-col gap-1">
                      <label htmlFor="store-postal" className="font-label text-label-sm text-on-surface">کد پستی (اختیاری)</label>
                      <input id="store-postal" name="postal-code" autoComplete="shipping postal-code" inputMode="numeric"
                        maxLength={10} pattern="[0-9۰-۹٠-٩]{10}" title="کد پستی ۱۰ رقمی" dir="ltr" value={ordPostalCode}
                        onChange={(e) => setOrdPostalCode(e.target.value)}
                        onInput={(e) => setOrdPostalCode((e.target as HTMLInputElement).value)}
                        placeholder="1234567890"
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums" />
                    </div>
                  )}
{(() => { const subtotal = orderingProduct.price * ordQty; const shipping = ordMethod === 'salon_pickup' || subtotal >= 1_500_000 ? 0 : 150_000; const remain = Math.max(0, 1_500_000 - subtotal); return (
                    <div className="rounded-2xl border border-outline-variant bg-surface-container-low p-3 grid gap-1.5 text-sm" aria-live="polite">
                      <p className="flex justify-between gap-2"><span>جمع {toFaDigits(ordQty)} عدد</span><b className="tabular-nums">{formatToman(subtotal)}</b></p>
                      <p className="flex justify-between gap-2"><span>هزینه ارسال</span><b>{shipping === 0 ? 'رایگان' : formatToman(shipping)}</b></p>
                      {ordMethod === 'city_courier' && remain > 0 && <><p className="text-on-surface-variant">تا ارسال رایگان: {formatToman(remain)}</p><div className="h-2 rounded-full bg-surface overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, subtotal / 15_000)}%` }} /></div></>}
                      <p className="flex justify-between gap-2 border-t border-outline-variant pt-1.5"><span>مبلغ نهایی</span><b className="text-primary tabular-nums">{formatToman(subtotal + shipping)}</b></p>
                    </div>); })()}
                  <div className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant flex items-center justify-between gap-2">
                    <span>
                      {securityConfig.onlinePaymentEnabled
                        ? 'پرداخت از طریق درگاه آنلاین'
                        : 'تسویه هماهنگ‌شده (بدون کسر آنلاین)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openLegalModal('payment')}
                      className="text-primary hover:underline shrink-0"
                    >
                      قوانین پرداخت
                    </button>
                  </div>
                  <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
                  <button
                    type="submit"
                    disabled={ordLoading}
                    aria-busy={ordLoading}
                    className="btn-cta-emerald min-h-[52px] rounded-2xl font-label text-label-lg mt-1 disabled:opacity-50 active:scale-[0.98] transition-transform"
                  >
                    {ordLoading
                      ? 'در حال ثبت سفارش…'
                      : `ثبت سفارش سریع · ${formatToman(orderingProduct.price * ordQty + (ordMethod === 'salon_pickup' || orderingProduct.price * ordQty >= 1_500_000 ? 0 : 150_000))}`}
                  </button>
                </form>
              ) : (
                <div className="flex flex-col items-center text-center gap-3 py-2">
                  <p className="font-body text-body-md text-on-surface">کد پیگیری سفارش شما:</p>
                  <span
                    dir="ltr"
                    className="px-4 py-1.5 rounded-full bg-[#10b981]/15 border border-[#34d399]/50 font-title text-title-lg text-[#34d399] tabular-nums"
                  >
                    {createdOrderCode}
                  </span>
                  <p className="font-label text-label-sm text-on-surface-variant">
                    سفارش برای {orderingProduct.sellerName} ارسال شد؛ پرداخت و پیگیری از حساب کاربری یا ربات انجام می‌شود.
                  </p>
                  <a
                    href={telegramPayload ? buildTelegramStartUrl(siteSettings, telegramPayload) : '/account?tab=orders'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-cta-telegram w-full min-h-[46px] py-2.5 px-4 rounded-xl font-label text-label-md flex items-center justify-center gap-2 text-center leading-snug"
                  >
                    <PlatformLogo platform="telegram" size="xs" />
                    <span>پرداخت</span>
                  </a>
                  <div className="flex items-center gap-2 pt-1 w-full">
                    <Link
                      to="/account"
                      onClick={() => setOrderingProduct(null)}
                      className="btn-cta-glass flex-1 min-h-[48px] rounded-xl font-label text-label-md flex items-center justify-center"
                    >
                      پیگیری در حساب من
                    </Link>
                    <button
                      type="button"
                      onClick={() => setOrderingProduct(null)}
                      className="min-h-[48px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                    >
                      بستن و ادامه خرید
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
