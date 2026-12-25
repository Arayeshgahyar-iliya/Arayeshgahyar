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

const PRODUCTS_PER_PAGE = 8;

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
    addToCart,
    openCartDrawer,
    checkoutCart,
    openLegalModal,
    securityConfig,
  } = useApp();

  const [search, setSearch] = useState('');
  const [supplyFilter, setSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sellerFilter, setSellerFilter] = useState('all');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'price-asc' | 'price-desc' | 'discount'>('popular');
  const [currentPage, setCurrentPage] = useState(1);
  const gridTopRef = useRef<HTMLDivElement | null>(null);

  const [addingId, setAddingId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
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

  const handleAddToCart = async (product: Product) => {
    setCartNotice(null);
    setAddingId(product.id);
    try {
      await addToCart(product.dbId || product.id, 1);
      openCartDrawer();
    } catch (err) {
      setCartNotice(err instanceof Error ? err.message : 'افزودن به سبد خرید ناموفق بود.');
    } finally {
      setAddingId(null);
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
      setOrdError(err instanceof Error ? err.message : 'خطا در ثبت سفارش');
    } finally {
      setOrdLoading(false);
    }
  };

  const appearance = siteSettings.appearance;
  const telegramLabel = appearance.storeTelegramPaymentLabel || 'پرداخت محصول در ربات تلگرام';

  return (
    <Layout>
      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-4 sm:py-8 lg:py-10 flex flex-col gap-4 lg:gap-6">
        {/* Short Hero */}
        <section className="relative overflow-hidden rounded-xl bg-surface-container-low border border-outline p-4 md:p-6 flex flex-row items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
              {appearance.storeHeroTitle || 'فروشگاه تخصصی آرایشگاه‌یار'}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant max-w-prose">
              {appearance.storeHeroSubtitle ||
                'تهیه کالاهای مراقبتی و اصلاح از انبار مرکزی با ارسال مستقیم یا از سالن‌های تأییدشده شیراز'}
            </p>
          </div>
          {!appearance.hideSiteLogo && (
            <SafeImage
              src={resolveSiteLogo(siteSettings)}
              alt="لوگوی فروشگاه آرایشگاه‌یار"
              className="w-12 h-12 md:w-16 md:h-16 rounded-full object-cover border border-gold-verified/50 shadow-[0_0_24px_rgba(229,193,88,0.16)] shrink-0"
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

            {/* Dynamic Managed Category Strip */}
            <section className="ay-rail flex overflow-x-auto pb-1 gap-1.5 -mx-3 px-3 sm:mx-0 sm:px-0">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`shrink-0 min-h-[38px] px-3 py-1.5 rounded-full border flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  categoryFilter === 'all'
                    ? 'bg-primary/14 border-primary/60 text-primary'
                    : 'bg-surface-container/65 border-outline-variant/60 hover:border-primary/50 text-pearl'
                }`}
              >
                <span className="font-label text-label-sm">همه دسته‌ها</span>
                <span className="font-body text-[11px] opacity-75 tabular-nums">
                  ({toFaDigits(products.length)})
                </span>
              </button>
              {availableCategories.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                    className={`shrink-0 min-h-[38px] px-3 py-1.5 rounded-full border flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      active
                        ? 'bg-primary/14 border-primary/60 text-primary'
                        : 'bg-surface-container/65 border-outline-variant/60 hover:border-primary/50 text-pearl'
                    }`}
                  >
                    <span className="font-label text-label-sm">{cat.shortLabel}</span>
                    {cat.count > 0 && (
                      <span className="font-body text-[11px] opacity-75 tabular-nums">
                        ({toFaDigits(cat.count)})
                      </span>
                    )}
                  </button>
                );
              })}
            </section>

            {/* Supply Source Tabs: Warehouse vs Partner */}
            <section className="ay-rail flex items-center gap-1.5 overflow-x-auto border-b border-outline-variant/70 pb-2.5 -mx-3 px-3 sm:mx-0 sm:px-0">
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
                    onClick={() => setSupplyFilter(tab.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full font-label text-label-sm sm:text-label-md inline-flex items-center whitespace-nowrap shrink-0 ${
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

            {/* Smart Search, Filters & Sorting */}
            <section className="bg-surface-container/65 backdrop-blur-md border border-outline/70 rounded-xl p-3 sm:p-gutter-md flex flex-col gap-2.5">
              <div className="grid grid-cols-2 md:grid-cols-12 gap-2 items-center">
                <div className="col-span-2 md:col-span-4 relative flex items-center min-w-0">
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
                    placeholder="جست‌وجوی نام کالا، برند، کد محصول یا کاربرد..."
                    className="w-full min-h-[44px] pr-10 pl-4 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3 min-w-0">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="فیلتر دسته‌بندی"
                    className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  >
                    <option value="all">همه دسته‌ها</option>
                    {availableCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3 min-w-0">
                  <select
                    value={sellerFilter}
                    onChange={(e) => setSellerFilter(e.target.value)}
                    aria-label="فیلتر عرضه‌کننده"
                    className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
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
                    className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  >
                    <option value="popular">پرفروش‌ترین</option>
                    <option value="discount">بیشترین تخفیف</option>
                    <option value="price-asc">ارزان‌ترین</option>
                    <option value="price-desc">گران‌ترین</option>
                  </select>
                </div>
              </div>

              {/* Quick Toggle Pills & Price Filter Drawer */}
              <div className="flex items-center justify-between flex-wrap gap-2 pt-2.5 border-t border-outline-variant/60">
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg border font-label text-label-sm inline-flex items-center gap-1.5 ${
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
                    onClick={() => setOnlyDiscounted((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg border font-label text-label-sm inline-flex items-center gap-1.5 ${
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
                    onClick={() => setShowAdvancedFilters((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg border font-label text-label-sm inline-flex items-center gap-1.5 ${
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
                  <span className="font-body text-[12px] text-on-surface-variant tabular-nums">
                    {toFaDigits(filteredProducts.length)} کالا
                  </span>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="min-h-[34px] px-3 rounded-lg border border-error/40 bg-error/10 text-error font-label text-[12px] inline-flex items-center gap-1"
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
                        className="min-h-[38px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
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
                        className="min-h-[38px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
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
                        className="min-h-[34px] px-3 rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary text-pearl font-body text-[12px]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Product Cards Grid + Pagination */}
            <div ref={gridTopRef} className="scroll-mt-24 flex flex-col gap-gutter-md">
              {isPaymentSearchIntent(search) && (
                <div className="rounded-2xl border border-primary/40 bg-primary/10 p-3.5 flex flex-wrap items-center gap-2.5" role="status">
                  <p className="flex-1 min-w-[200px] font-body text-body-md text-pearl">
                    💳 پرداخت کارت‌به‌کارت و رسید از پیگیری سفارش انجام می‌شود، نه از فهرست محصول.
                  </p>
                  <Link to="/account?tab=orders" className="min-h-[44px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center whitespace-nowrap">
                    📦 پیگیری سفارش و رسید
                  </Link>
                  <button type="button" onClick={openCartDrawer} className="min-h-[44px] px-4 rounded-full border border-outline text-pearl font-label text-label-md whitespace-nowrap">
                    🧺 سبد خرید و پرداخت
                  </button>
                </div>
              )}
              {bootstrapLoading && products.length === 0 ? (
                <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-[300px] sm:h-80 rounded-xl bg-surface-container border border-outline-variant animate-pulse"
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
                    تلاش مجدد
                  </button>
                </section>
              ) : filteredProducts.length > 0 ? (
                <>
                  <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4 items-stretch">
                    {pagedProducts.map((product) => {
                      const isWarehouse = product.supplyType === 'warehouse';
                      const outOfStock = (product.stockQty ?? 0) <= 0;
                      return (
                        <article
                          key={product.id}
                          className={`bg-surface-container border rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1 hover:border-primary/50 ${
                            isWarehouse ? 'border-primary/45' : 'border-outline-variant'
                          }`}
                        >
                          <div>
                            <Link to={`/product/${product.id}`} className="group block relative">
                              <ProductImage
                                src={product.cardImage || product.image}
                                alt={product.name}
                                focal={product.imageFocal}
                                className="aspect-[4/3] w-full border-b border-outline-variant"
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
                              {outOfStock && (
                                <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-error/90 text-white font-label text-label-sm">
                                  ناموجود
                                </span>
                              )}
                            </Link>
                            <div className="p-2.5 sm:p-3.5 flex flex-col gap-1.5">
                              <div className="flex items-center justify-between gap-1.5 text-label-sm text-on-surface-variant font-label min-w-0">
                                <span className="truncate min-w-0">{product.category}</span>
                                {product.sku && (
                                  <span dir="ltr" className="tabular-nums opacity-80 truncate max-w-[46%] shrink-0 text-[10.5px] sm:text-label-sm">
                                    {product.sku}
                                  </span>
                                )}
                              </div>
                              <Link
                                to={`/product/${product.id}`}
                                title={product.name}
                                className="font-title text-title-sm sm:text-title-md text-pearl hover:text-primary transition-colors line-clamp-3 break-words"
                              >
                                {product.name}
                              </Link>
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-label text-[13px] sm:text-label-lg text-primary tabular-nums whitespace-nowrap">
                                      {formatToman(product.price)}
                                    </span>
                                    {Boolean(product.discountPercent && product.discountPercent > 0) && (
                                      <span className="font-label text-[11px] sm:text-label-sm text-[#32C48D] tabular-nums whitespace-nowrap shrink-0">
                                        {toFaDigits(product.discountPercent!)}٪ تخفیف
                                      </span>
                                    )}
                                  </div>
                                  {Boolean(product.originalPrice && product.originalPrice > product.price) && (
                                    <span className="font-label text-label-sm text-on-surface-variant line-through tabular-nums">
                                      {formatToman(product.originalPrice!)}
                                    </span>
                                  )}
                                </div>
                                {!outOfStock && (
                                  <span className="font-label text-[11px] sm:text-label-sm text-on-surface-variant tabular-nums whitespace-nowrap">
                                    موجودی: {toFaDigits(product.stockQty ?? 0)}
                                  </span>
                                )}
                              </div>
                              <div className="pt-1 flex items-center justify-between gap-2">
                                <span className="font-label text-[11px] sm:text-label-sm text-on-surface-variant truncate min-w-0">
                                  {product.sellerName}
                                </span>
                                {isWarehouse ? (
                                  <span className="font-label text-label-sm text-primary shrink-0">
                                    تأمین مستقیم
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-lg bg-surface-container-high border border-outline text-on-surface-variant font-label text-label-sm shrink-0">سالن همکار</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="p-2.5 pt-0 sm:p-3.5 sm:pt-0 flex flex-col gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={outOfStock || addingId === product.id}
                                onClick={() => void handleAddToCart(product)}
                                className="btn-cta-emerald flex-1 min-w-0 min-h-[44px] px-1 rounded-lg font-label text-[12px] sm:text-label-sm flex items-center justify-center text-center disabled:opacity-50"
                              >
                                <span className="truncate">
                                  {outOfStock
                                    ? 'ناموجود'
                                    : addingId === product.id
                                      ? 'در حال افزودن...'
                                      : 'افزودن به سبد'}
                                </span>
                              </button>
                              <button type="button" onClick={() => void handleAddToCart(product)}
                                aria-label={telegramLabel}
                                title={telegramLabel}
                                className="btn-cta-telegram w-11 h-11 shrink-0 rounded-lg flex items-center justify-center"
                              >
                                <PlatformLogo platform="telegram" size="xs" />
                              </button>
                            </div>
                            <button type="button" aria-pressed={compareIds.includes(product.id)}
                              onClick={() => setCompareIds((prev) => prev.includes(product.id) ? prev.filter((x) => x !== product.id) : [...prev.slice(-2), product.id])}
                              className="min-h-[44px] rounded-lg border border-outline font-label text-label-sm flex items-center justify-center">
                              {compareIds.includes(product.id) ? '✅ در مقایسه' : '⚖️ مقایسه'}
                            </button>
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => {
                                setOrderingProduct(product);
                                setOrdQty(1);
                                setOrdError(null);
                                setCreatedOrderCode(null);
                              }}
                              className="min-h-[44px] rounded-lg text-[#34d399] font-label text-label-sm flex items-center justify-center hover:bg-[#10b981]/12 disabled:opacity-50 whitespace-nowrap"
                            >
                              سفارش سریع
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </section>

                  {compareIds.length > 1 && (
                    <section aria-label="مقایسه محصولات" className="rounded-2xl border border-primary/40 bg-surface-container p-4 overflow-x-auto">
                      <h2 className="font-title text-title-md text-pearl mb-3">⚖️ مقایسه محصولات</h2>
                      <table className="w-full min-w-[520px] text-sm">
                        <thead><tr><th className="text-right p-2">ویژگی</th>{compareIds.map((id) => { const p = products.find((x) => x.id === id); return <th key={id} className="text-right p-2">{p?.name}</th>; })}</tr></thead>
                        <tbody>
                          <tr><td className="p-2 text-on-surface-variant">قیمت</td>{compareIds.map((id) => { const p = products.find((x) => x.id === id); return <td key={id} className="p-2 text-primary font-bold">{p ? formatToman(p.price) : '—'}</td>; })}</tr>
                          <tr><td className="p-2 text-on-surface-variant">دسته</td>{compareIds.map((id) => { const p = products.find((x) => x.id === id); return <td key={id} className="p-2">{p?.category ?? '—'}</td>; })}</tr>
                          <tr><td className="p-2 text-on-surface-variant">موجودی</td>{compareIds.map((id) => { const p = products.find((x) => x.id === id); return <td key={id} className="p-2">{(p?.stockQty ?? 0) > 0 ? '✅ موجود' : '❌ ناموجود'}</td>; })}</tr>
                          <tr><td className="p-2 text-on-surface-variant">فروشنده</td>{compareIds.map((id) => { const p = products.find((x) => x.id === id); return <td key={id} className="p-2">{p?.sellerName ?? '—'}</td>; })}</tr>
                        </tbody>
                      </table>
                    </section>
                  )}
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ثبت سفارش آنلاین کالا"
          >
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-surface-container border border-outline rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  {createdOrderCode ? 'سفارش شما ثبت شد' : 'ثبت سفارش آنلاین'}
                </h2>
                <button
                  type="button"
                  onClick={() => setOrderingProduct(null)}
                  aria-label="بستن"
                  className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              {!createdOrderCode ? (
                <form onSubmit={handleQuickOrderSubmit} className="flex flex-col gap-3">
                  <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3 flex items-center justify-between gap-2">
                    <span className="font-title text-title-sm text-pearl">{orderingProduct.name}</span>
                    <span className="font-label text-label-md text-primary tabular-nums shrink-0">
                      {formatToman(orderingProduct.price * ordQty)}
                    </span>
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
                      className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                    />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={ordPhone} name="tel" autoComplete="shipping tel" inputMode="tel"
                      onChange={(e) => setOrdPhone(e.target.value)}
                      onInput={(e) => setOrdPhone((e.target as HTMLInputElement).value)}
                      placeholder="09171234567"
                      className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, orderingProduct.stockQty || 1)}
                      dir="ltr"
                      value={ordQty}
                      onChange={(e) =>
                        setOrdQty(
                          Math.max(
                            1,
                            Math.min(orderingProduct.stockQty || 50, Number(e.target.value) || 1)
                          )
                        )
                      }
                      aria-label="تعداد"
                      className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                    />
                    <select
                      value={ordMethod}
                      onChange={(e) => setOrdMethod(e.target.value as DeliveryMethod)}
                      className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                    >
                      <option value="city_courier">پیک شهری شیراز</option>
                      <option value="salon_pickup">
                        {orderingProduct.supplyType === 'warehouse'
                          ? 'تحویل حضوری در دفتر مرکزی شیراز'
                          : 'تحویل حضوری در سالن'}
                      </option>
                    </select>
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
                            className="min-h-[36px] px-3 rounded-lg bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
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
                  <input
                    type="text"
                    required={ordMethod === 'city_courier'}
                    value={ordAddr} name="street-address" autoComplete="shipping street-address"
                    onChange={(e) => setOrdAddr(e.target.value)}
                      onInput={(e) => setOrdAddr((e.target as HTMLInputElement).value)}
                    placeholder="خیابان، کوچه، پلاک و واحد"
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                  />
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
                    className="btn-cta-emerald min-h-[46px] rounded-xl font-label text-label-lg mt-1 disabled:opacity-50"
                  >
                    {ordLoading
                      ? 'در حال ثبت سفارش...'
                      : `تأیید و ثبت سفارش (${toFaDigits(ordQty)} عدد)`}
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
                    سفارش شما با محاسبه قیمت رسمی سرور ثبت شد و برای {orderingProduct.sellerName} ارسال گردید.
                  </p>
                  <a
                    href={telegramPayload ? buildTelegramStartUrl(siteSettings, telegramPayload) : '/account?tab=orders'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-cta-telegram w-full min-h-[46px] py-2.5 px-4 rounded-xl font-label text-label-md flex items-center justify-center gap-2 text-center leading-snug"
                  >
                    <PlatformLogo platform="telegram" size="xs" />
                    <span>{telegramLabel}</span>
                  </a>
                  <div className="flex items-center gap-2 pt-1 w-full">
                    <Link
                      to="/account"
                      onClick={() => setOrderingProduct(null)}
                      className="btn-cta-glass flex-1 min-h-[42px] rounded-xl font-label text-label-md flex items-center justify-center"
                    >
                      پیگیری در حساب من
                    </Link>
                    <button
                      type="button"
                      onClick={() => setOrderingProduct(null)}
                      className="min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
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
