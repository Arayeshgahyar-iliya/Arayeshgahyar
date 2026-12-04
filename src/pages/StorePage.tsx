import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, STORE_CATEGORIES } from '../data/mockData';

export default function StorePage() {
  const { products, salons } = useApp();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sellerFilter, setSellerFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'popular' | 'price-asc' | 'price-desc'>('popular');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sellerName.toLowerCase().includes(q);
      const matchCat = categoryFilter === 'all' || p.category === categoryFilter;
      const matchSeller = sellerFilter === 'all' || p.sellerName === sellerFilter;
      return matchQ && matchCat && matchSeller;
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return [...list].sort((a, b) => b.popularity - a.popularity);
  }, [products, search, categoryFilter, sellerFilter, sortBy]);

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setSellerFilter('all');
    setSortBy('popular');
  };

  return (
    <Layout>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12 flex flex-col gap-gutter-xl">
        {/* Short Hero */}
        <section className="relative overflow-hidden rounded-xl bg-surface-container-low border border-outline p-gutter-lg md:p-10 flex flex-col gap-3">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
            فروشگاه آرایشگاه‌یار
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant max-w-prose">
            کالاهای آرایشی و بهداشتی، از آرایشگاه‌های تأییدشده
          </p>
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
              aria-label="فیلتر آرایشگاه فروشنده"
              className="w-full min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            >
              <option value="all">همه آرایشگاه‌های فروشنده</option>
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
            {filteredProducts.map((product) => (
              <article
                key={product.id}
                className="bg-surface-container border border-outline-variant rounded-md overflow-hidden flex flex-col justify-between transition-transform duration-card-hover hover:-translate-y-1.5 hover:border-primary/50"
              >
                <div>
                  <SafeImage
                    src={product.image}
                    alt={product.name}
                    className="w-full h-44 object-cover bg-surface"
                  />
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
                      <VerifiedBadge compact />
                    </div>
                  </div>
                </div>
                <div className="p-gutter-md pt-0 grid grid-cols-2 gap-2">
                  <Link
                    to={`/product/${product.id}`}
                    className="min-h-[44px] rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md flex items-center justify-center hover:border-primary"
                  >
                    مشاهده
                  </Link>
                  <a
                    href="https://t.me/ArayeshgahyarStoreBot"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-1.5"
                  >
                    <PlatformLogo platform="telegram" size="xs" />
                    <span>سفارش در ربات</span>
                  </a>
                </div>
              </article>
            ))}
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
      </main>
    </Layout>
  );
}
