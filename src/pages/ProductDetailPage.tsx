import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman } from '../data/mockData';

export default function ProductDetailPage() {
  const { id } = useParams<{ id?: string }>();
  const { products } = useApp();

  const product = useMemo(
    () => products.find((p) => p.id === id) || products.find((p) => p.id === 'pro-clipper') || products[0],
    [products, id]
  );

  const [selectedThumbIndex, setSelectedThumbIndex] = useState(0);

  useEffect(() => {
    setSelectedThumbIndex(0);
  }, [product.id]);

  const relatedProducts = useMemo(
    () => products.filter((p) => p.id !== product.id).slice(0, 4),
    [products, product.id]
  );

  const mainImage = product.gallery[selectedThumbIndex]?.src || product.image;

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

          {/* Info, Specs, Seller Card & Telegram CTA */}
          <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full bg-surface-container border border-outline text-primary font-label text-label-md">
                  {product.category}
                </span>
                <span className="inline-flex items-center gap-1.5 text-primary font-label text-label-md">
                  <span className="w-2 h-2 rounded-full bg-primary" />
                  موجود در انبار آرایشگاه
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

            {/* Seller Salon Card */}
            <div className="bg-surface-container-low border border-outline rounded-lg p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-title text-title-md text-pearl">{product.sellerName}</span>
                  <VerifiedBadge />
                </div>
                <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                  امتیاز {product.sellerRatingFa} • {product.sellerLocation}
                </span>
              </div>
              <Link
                to={`/salon/${product.sellerId}`}
                className="min-h-[44px] px-5 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary shrink-0"
              >
                مشاهده آرایشگاه
              </Link>
            </div>

            {/* Telegram Order CTA */}
            <div className="flex flex-col gap-2">
              <a
                href="https://t.me/ArayeshgahyarStoreBot"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[52px] px-7 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg flex items-center justify-center gap-2 transition-transform hover:scale-[1.01]"
              >
                <PlatformLogo platform="telegram" size="sm" />
                <span>سفارش در ربات تلگرام</span>
              </a>
              <p className="font-body text-body-md text-on-surface-variant text-center">
                سفارش شما مستقیم در تلگرام ثبت می‌شود.
              </p>
            </div>
          </div>
        </section>

        {/* Related Products (4 Cards) */}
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
      </main>
    </Layout>
  );
}
