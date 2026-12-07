import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, Product, formatToman, STORE_CATEGORIES, toFaDigits } from '../data/mockData';

export default function StorePage() {
  const { products, salons, addStoreOrder } = useApp();
  const [search, setSearch] = useState('');
  const [supplyFilter, setSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sellerFilter, setSellerFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'popular' | 'price-asc' | 'price-desc'>('popular');

  const [orderingProduct, setOrderingProduct] = useState<Product | null>(null);
  const [ordName, setOrdName] = useState('رضا کریمی');
  const [ordPhone, setOrdPhone] = useState('09171234567');
  const [ordQty, setOrdQty] = useState(1);
  const [ordMethod, setOrdMethod] = useState<'پیک شهری شیراز' | 'تحویل حضوری در سالن'>('پیک شهری شیراز');
  const [ordAddr, setOrdAddr] = useState('شیراز، بلوار معالی‌آباد');
  const [createdOrderCode, setCreatedOrderCode] = useState<string | null>(null);

  const warehouseCount = useMemo(
    () => products.filter((p) => p.supplyType === 'warehouse').length,
    [products]
  );
  const partnerCount = useMemo(
    () => products.filter((p) => p.supplyType === 'partner').length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sellerName.toLowerCase().includes(q);
      const matchSupply = supplyFilter === 'all' || p.supplyType === supplyFilter;
      const matchCat = categoryFilter === 'all' || p.category === categoryFilter;
      const matchSeller = sellerFilter === 'all' || p.sellerName === sellerFilter;
      return matchQ && matchSupply && matchCat && matchSeller;
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return [...list].sort((a, b) => b.popularity - a.popularity);
  }, [products, search, supplyFilter, categoryFilter, sellerFilter, sortBy]);

  const resetFilters = () => {
    setSearch('');
    setSupplyFilter('all');
    setCategoryFilter('all');
    setSellerFilter('all');
    setSortBy('popular');
  };

  return (
    <Layout>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12 flex flex-col gap-gutter-xl">
        {/* Short Hero */}
        <section className="relative overflow-hidden rounded-xl bg-surface-container-low border border-outline p-gutter-lg md:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
              فروشگاه آرایشگاه‌یار
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose">
              محصولات اختصاصی انبار مرکزی آرایشگاه‌یار در کنار کالاهای تأییدشده آرایشگاه‌های همکار
            </p>
          </div>
          <SafeImage
            src={IMAGES.logo}
            alt="لوگوی فروشگاه آرایشگاه‌یار"
            className="w-16 h-16 md:w-20 md:h-20 rounded-full object-cover border border-primary/50 shadow-[0_0_24px_rgba(25,230,230,0.2)] shrink-0"
          />
        </section>

        {/* Category Bar with Icons + Admin Approval Note */}
        <section className="flex flex-col gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm">
            {STORE_CATEGORIES.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(active ? 'all' : cat.id)}
                  className={`min-h-[56px] px-3 py-2.5 rounded-lg border flex items-center gap-2.5 text-right transition-colors ${
                    active
                      ? 'bg-primary/15 border-primary text-primary'
                      : 'bg-surface-container border-outline-variant hover:border-primary text-pearl'
                  }`}
                >
                  <span className="material-symbols-outlined text-primary text-title-lg shrink-0" aria-hidden="true">
                    {cat.icon}
                  </span>
                  <span className="font-label text-label-sm">{cat.label}</span>
                </button>
              );
            })}
          </div>
          <p className="font-label text-label-md text-on-surface-variant">
            سایر کالاهای آرایشی و بهداشتی پس از تأیید مدیر سایت اضافه می‌شوند.
          </p>
        </section>

        {/* Supply Source Tabs: Warehouse vs Partner */}
        <section className="flex flex-wrap items-center gap-2.5">
          {(
            [
              { id: 'all', label: `همه کالاها (${toFaDigits(products.length)})`, icon: 'apps' },
              {
                id: 'warehouse',
                label: `انبار مرکزی آرایشگاه‌یار (${toFaDigits(warehouseCount)})`,
                icon: 'warehouse',
              },
              {
                id: 'partner',
                label: `آرایشگاه‌های همکار (${toFaDigits(partnerCount)})`,
                icon: 'storefront',
              },
            ] as const
          ).map((tab) => {
            const active = supplyFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSupplyFilter(tab.id)}
                className={`min-h-[44px] px-4 py-2 rounded-full border font-label text-label-md inline-flex items-center gap-2 transition-colors ${
                  active
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </section>

        {/* Search, Filters & Sorting */}
        <section className="bg-surface-container/75 backdrop-blur-md border border-outline rounded-lg p-gutter-md grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-center">
          <div className="md:col-span-4 relative flex items-center">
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
              placeholder="جست‌وجوی نام کالا..."
              className="w-full min-h-[44px] pr-10 pl-4 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="فیلتر دسته‌بندی"
              className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            >
              <option value="all">همه دسته‌ها</option>
              {STORE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={sellerFilter}
              onChange={(e) => setSellerFilter(e.target.value)}
              aria-label="فیلتر عرضه‌کننده"
              className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            >
              <option value="all">همه عرضه‌کنندگان</option>
              <option value="انبار مرکزی آرایشگاه‌یار">انبار مرکزی آرایشگاه‌یار (ارسال مستقیم)</option>
              {salons.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'popular' | 'price-asc' | 'price-desc')}
              aria-label="مرتب‌سازی"
              className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            >
              <option value="popular">پرفروش‌ترین</option>
              <option value="price-asc">ارزان‌ترین</option>
              <option value="price-desc">گران‌ترین</option>
            </select>
          </div>
        </section>

        {/* Product Cards Grid */}
        {filteredProducts.length > 0 ? (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch">
            {filteredProducts.map((product) => {
              const isWarehouse = product.supplyType === 'warehouse';
              return (
              <article
                key={product.id}
                className={`bg-surface-container border rounded-md overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1.5 hover:border-primary/50 ${
                  isWarehouse ? 'border-primary/45' : 'border-outline-variant'
                }`}
              >
                <div>
                  <div className="relative">
                    <SafeImage
                      src={product.image}
                      alt={product.name}
                      className="w-full h-44 object-cover bg-surface"
                    />
                    <span
                      className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full font-label text-label-sm backdrop-blur-md border ${
                        isWarehouse
                          ? 'bg-primary/90 text-on-primary border-primary'
                          : 'bg-surface/85 text-pearl border-outline'
                      }`}
                    >
                      {isWarehouse ? 'ارسال مستقیم انبار ما' : 'فروشنده همکار'}
                    </span>
                  </div>
                  <div className="p-gutter-md flex flex-col gap-2">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {product.category}
                    </span>
                    <h2 className="font-title text-title-md text-pearl">{product.name}</h2>
                    <span className="font-label text-label-lg text-primary tabular-nums">
                      {formatToman(product.price)}
                    </span>
                    <div className="pt-2 border-t border-outline-variant flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-on-surface-variant truncate">
                        {product.sellerName}
                      </span>
                      {isWarehouse ? (
                        <span className="font-label text-label-sm text-primary shrink-0">
                          ارسال مستقیم
                        </span>
                      ) : (
                        <VerifiedBadge compact />
                      )}
                    </div>
                  </div>
                </div>
                <div className="p-gutter-md pt-0 flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/product/${product.id}`}
                      className="min-h-[42px] rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md flex items-center justify-center hover:border-primary"
                    >
                      مشاهده
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderingProduct(product);
                        setOrdQty(1);
                        setCreatedOrderCode(null);
                      }}
                      className="min-h-[42px] rounded-full bg-primary text-on-primary font-label text-label-md flex items-center justify-center"
                    >
                      ثبت سفارش آنلاین
                    </button>
                  </div>
                  <a
                    href="https://t.me/ArayeshgahyarStoreBot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] rounded-full bg-surface-container-low border border-outline-variant text-secondary font-label text-label-sm flex items-center justify-center gap-1.5 hover:border-primary hover:text-primary"
                  >
                    <PlatformLogo platform="telegram" size="xs" />
                    <span>سفارش در ربات تلگرام</span>
                  </a>
                </div>
              </article>
              );
            })}
          </section>
        ) : (
          <section className="bg-surface-container-low border border-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-3">
            <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
              inventory_2
            </span>
            <h2 className="font-title text-title-lg text-pearl">کالایی با این فیلتر یافت نشد</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              عبارت جست‌وجو یا دسته‌بندی را تغییر دهید.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg"
            >
              نمایش همه کالاها
            </button>
          </section>
        )}

        {/* Quick Order Modal */}
        {orderingProduct && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="ثبت سفارش آنلاین کالا"
          >
            <div className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  {createdOrderCode ? 'سفارش شما ثبت شد' : 'ثبت سفارش آنلاین'}
                </h2>
                <button
                  type="button"
                  onClick={() => setOrderingProduct(null)}
                  aria-label="بستن"
                  className="w-9 h-9 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              {!createdOrderCode ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const code = addStoreOrder({
                      productId: orderingProduct.id,
                      quantity: ordQty,
                      customerName: ordName,
                      customerPhone: ordPhone,
                      deliveryAddress: ordAddr,
                      deliveryMethod: ordMethod,
                      channel: 'سفارش آنلاین سایت',
                    });
                    setCreatedOrderCode(code);
                  }}
                  className="flex flex-col gap-3"
                >
                  <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3 flex items-center justify-between gap-2">
                    <span className="font-title text-title-sm text-pearl">{orderingProduct.name}</span>
                    <span className="font-label text-label-md text-primary tabular-nums shrink-0">
                      {formatToman(orderingProduct.price * ordQty)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={ordName}
                      onChange={(e) => setOrdName(e.target.value)}
                      placeholder="نام خریدار"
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
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      dir="ltr"
                      value={ordQty}
                      onChange={(e) => setOrdQty(Math.max(1, Number(e.target.value) || 1))}
                      aria-label="تعداد"
                      className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                    />
                    <select
                      value={ordMethod}
                      onChange={(e) =>
                        setOrdMethod(
                          e.target.value as 'پیک شهری شیراز' | 'تحویل حضوری در سالن'
                        )
                      }
                      className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                    >
                      <option value="پیک شهری شیراز">پیک شهری شیراز</option>
                      <option value="تحویل حضوری در سالن">
                        {orderingProduct.supplyType === 'warehouse'
                          ? 'تحویل حضوری در دفتر مرکزی شیراز'
                          : 'تحویل حضوری در سالن'}
                      </option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={ordAddr}
                    onChange={(e) => setOrdAddr(e.target.value)}
                    placeholder="آدرس کامل در شیراز"
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                  />
                  <button
                    type="submit"
                    className="min-h-[46px] rounded-full bg-primary text-on-primary font-label text-label-lg mt-1"
                  >
                    تأیید و ثبت سفارش ({toFaDigits(ordQty)} عدد)
                  </button>
                </form>
              ) : (
                <div className="flex flex-col items-center text-center gap-3 py-2">
                  <div className="w-14 h-14 rounded-full bg-primary/15 border border-primary flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      check_circle
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface">
                    کد پیگیری سفارش شما:
                  </p>
                  <span
                    dir="ltr"
                    className="px-4 py-1.5 rounded-full bg-primary/15 border border-primary/50 font-title text-title-lg text-primary tabular-nums"
                  >
                    {createdOrderCode}
                  </span>
                  <p className="font-label text-label-sm text-on-surface-variant">
                    سفارش شما به پنل مدیریت سفارشات و فروشگاه {orderingProduct.sellerName} ارسال شد.
                  </p>
                  <div className="flex items-center gap-2 pt-2 w-full">
                    <Link
                      to="/login"
                      onClick={() => setOrderingProduct(null)}
                      className="flex-1 min-h-[42px] rounded-full bg-primary text-on-primary font-label text-label-md flex items-center justify-center"
                    >
                      پیگیری در حساب من
                    </Link>
                    <button
                      type="button"
                      onClick={() => setOrderingProduct(null)}
                      className="min-h-[42px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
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
