import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { IMAGES } from '../data/mockData';
import { SafeImage } from './SafeImage';
import { NavSheetModal } from './NavSheetModal';
import { PlatformLogo } from './PlatformLogo';

interface LayoutProps {
  children: React.ReactNode;
  hideMobileBar?: boolean;
  withAmbientGlow?: boolean;
}

const NAV_ITEMS = [
  { to: '/', label: 'خانه', match: (p: string) => p === '/' },
  { to: '/salons', label: 'آرایشگاه‌ها', match: (p: string) => p.startsWith('/salons') || p.startsWith('/salon') },
  { to: '/store', label: 'فروشگاه', match: (p: string) => p.startsWith('/store') || p.startsWith('/product') },
  { to: '/verified', label: 'آرایشگاه تأییدشده', match: (p: string) => p.startsWith('/verified') },
  { to: '/about', label: 'درباره ما', match: (p: string) => p.startsWith('/about') },
  { to: '/contact', label: 'تماس با ما', match: (p: string) => p.startsWith('/contact') },
];

export function Layout({ children, hideMobileBar = false, withAmbientGlow = false }: LayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();

  return (
    <div className="min-h-screen flex flex-col relative pb-20 lg:pb-0">
      {withAmbientGlow && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 h-[560px] overflow-hidden z-0">
          <div className="absolute -top-40 right-1/4 w-[520px] h-[520px] rounded-full bg-primary/10 blur-[120px]" />
          <div className="absolute top-10 left-1/4 w-[420px] h-[420px] rounded-full bg-primary-deep/10 blur-[130px]" />
        </div>
      )}

      {/* Sticky Glassmorphic Navbar */}
      <header className="sticky top-0 z-40 w-full bg-surface/75 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[72px] flex items-center justify-between gap-gutter-md">
          <Link
            to="/"
            className="flex items-center gap-3 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md"
          >
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-11 h-11 rounded-full object-cover border border-primary/50 shadow-[0_0_16px_rgba(25,230,230,0.2)] shrink-0"
            />
            <div className="flex flex-col">
              <span className="font-title text-title-md text-pearl tracking-tight whitespace-nowrap">
                آرایشگاه‌یار
              </span>
              <span className="font-label text-label-sm text-primary tracking-wider whitespace-nowrap">
                ARAYESHGAHYAR
              </span>
            </div>
          </Link>

          <nav aria-label="منوی اصلی" className="hidden lg:flex items-center gap-gutter-lg">
            {NAV_ITEMS.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`font-label text-label-lg whitespace-nowrap shrink-0 transition-colors duration-state-change ${
                    active ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-gutter-sm shrink-0">
            <Link
              to="/login"
              className="hidden sm:inline-flex items-center justify-center min-h-[44px] px-5 py-2 rounded-full bg-surface-container border border-outline text-on-surface font-label text-label-lg transition-colors duration-state-change hover:border-primary hover:bg-surface-container-high whitespace-nowrap shrink-0"
            >
              ورود
            </Link>
            <Link
              to="/booking"
              className="inline-flex items-center justify-center min-h-[44px] px-5 py-2 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg transition-transform duration-state-change hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              نوبت بگیر
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="باز کردن منوی موبایل"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-full bg-surface-container border border-outline-variant text-pearl hover:border-primary transition-colors"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                menu
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Hamburger Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="منوی موبایل">
          <div
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-surface/80 backdrop-blur-sm"
          />
          <div className="relative mr-auto h-full w-72 bg-surface-container-low/95 backdrop-blur-md border-r border-outline p-gutter-lg flex flex-col justify-between">
            <div className="flex flex-col gap-gutter-lg">
              <div className="flex items-center justify-between border-b border-outline-variant pb-gutter-md">
                <div className="flex items-center gap-2.5">
                  <SafeImage
                    src={IMAGES.logo}
                    alt="لوگوی آرایشگاه‌یار"
                    className="w-9 h-9 rounded-full object-cover border border-primary/40 shrink-0"
                  />
                  <span className="font-title text-title-md text-pearl">آرایشگاه‌یار</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="بستن منو"
                  className="w-10 h-10 rounded-full bg-surface-container border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
              <nav className="flex flex-col gap-gutter-sm">
                {NAV_ITEMS.map((item) => {
                  const active = item.match(pathname);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setDrawerOpen(false)}
                      className={`min-h-[44px] px-3 rounded-md flex items-center font-label text-label-lg ${
                        active
                          ? 'text-primary bg-primary/10'
                          : 'text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                <Link
                  to="/partner-register"
                  onClick={() => setDrawerOpen(false)}
                  className="min-h-[44px] px-3 rounded-md flex items-center text-on-surface hover:bg-surface-container font-label text-label-lg"
                >
                  ثبت آرایشگاه
                </Link>
                <Link
                  to="/complaints"
                  onClick={() => setDrawerOpen(false)}
                  className="min-h-[44px] px-3 rounded-md flex items-center text-on-surface hover:bg-surface-container font-label text-label-lg"
                >
                  شکایات و نظرات
                </Link>
                <Link
                  to="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className="min-h-[44px] px-3 rounded-md flex items-center text-primary hover:bg-surface-container font-label text-label-lg"
                >
                  پنل مدیریت کل
                </Link>
              </nav>
            </div>
            <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-outline-variant">
              <span className="font-label text-label-sm text-on-surface-variant text-center">
                پیدا کن • مقایسه کن • نوبت بگیر
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col relative z-10">{children}</div>

      {/* Footer */}
      <footer id="footer" className="bg-surface-container-low border-t border-outline-variant pt-14 pb-10 relative z-10">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl pb-10 border-b border-outline-variant">
            <div className="md:col-span-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <SafeImage
                  src={IMAGES.logo}
                  alt="لوگوی آرایشگاه‌یار"
                  className="w-11 h-11 rounded-full object-cover border border-primary/40 shrink-0"
                />
                <div className="flex flex-col">
                  <span className="font-title text-title-lg text-pearl">آرایشگاه‌یار</span>
                  <span className="font-label text-label-sm text-primary">ARAYESHGAHYAR</span>
                </div>
              </div>
              <p className="font-body text-body-md text-on-surface-variant max-w-sm">
                پلتفرم معرفی آرایشگاه‌های تأییدشده، مقایسه شفاف خدمات و قیمت، نوبت‌دهی آنلاین و فروشگاه تخصصی محصولات آرایشی و بهداشتی؛ شروع از شیراز.
              </p>
              <span className="font-label text-label-md text-secondary">پیدا کن • مقایسه کن • نوبت بگیر</span>
            </div>

            <div className="md:col-span-3 flex flex-col gap-3">
              <h3 className="font-title text-title-md text-pearl">لینک‌های مهم</h3>
              <ul className="flex flex-col gap-2">
                <li>
                  <Link to="/salons" className="text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    آرایشگاه‌های شیراز
                  </Link>
                </li>
                <li>
                  <Link to="/store" className="text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    فروشگاه محصولات
                  </Link>
                </li>
                <li>
                  <Link to="/verified" className="text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    فرآیند نشان تأییدشده
                  </Link>
                </li>
                <li>
                  <Link to="/complaints" className="text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    شکایات و نظرات
                  </Link>
                </li>
                <li>
                  <Link to="/partner-register" className="text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    ثبت آرایشگاه و همکاری
                  </Link>
                </li>
                <li>
                  <Link to="/barber-panel" className="text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    پنل آرایشگر
                  </Link>
                </li>
                <li>
                  <Link to="/admin" className="text-body-md text-primary hover:underline transition-colors">
                    پنل مدیریت کل
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-5 flex flex-col gap-3">
              <h3 className="font-title text-title-md text-pearl">راه‌های ارتباطی</h3>
              <div className="flex flex-wrap gap-2">
                <a
                  href="https://t.me/arayeshgahyar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="telegram" size="xs" />
                  <span>تلگرام</span>
                </a>
                <a
                  href="https://t.me/ArayeshgahyarStoreBot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="telegram" size="xs" />
                  <span>ربات فروشگاه</span>
                </a>
                <a
                  href="https://instagram.com/arayeshgahyar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="instagram" size="xs" />
                  <span>اینستاگرام</span>
                </a>
                <a
                  href="mailto:arayeshgahyar@gmail.com"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="email" size="xs" />
                  <span>ایمیل</span>
                </a>
                <a
                  href="https://ble.ir/arayeshgahyar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="bale" size="xs" />
                  <span>بله</span>
                </a>
                <a
                  href="https://eitaa.com/arayeshgahyar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="eitaa" size="xs" />
                  <span>ایتا</span>
                </a>
                <a
                  href="https://rubika.ir/arayeshgahyar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-full bg-surface-container border border-outline-variant text-label-md text-on-surface hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
                >
                  <PlatformLogo platform="rubika" size="xs" />
                  <span>روبیکا</span>
                </a>
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-gutter-sm text-on-surface-variant">
            <span className="font-label text-label-md">
              © ۱۴۰۵ تمامی حقوق برای پلتفرم آرایشگاه‌یار (ARAYESHGAHYAR) محفوظ است.
            </span>
            <span className="font-label text-label-sm">شیراز • پیدا کن • مقایسه کن • نوبت بگیر</span>
          </div>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Shortcut Bar */}
      {!hideMobileBar && (
        <nav
          aria-label="دسترسی سریع موبایل"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/85 backdrop-blur-md border-t border-outline"
        >
          <div className="grid grid-cols-4 h-16">
            <Link
              to="/"
              className={`flex flex-col items-center justify-center gap-1 ${
                pathname === '/' ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                home
              </span>
              <span className="font-label text-label-sm">خانه</span>
            </Link>
            <Link
              to="/salons"
              className={`flex flex-col items-center justify-center gap-1 ${
                pathname.startsWith('/salon') ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                storefront
              </span>
              <span className="font-label text-label-sm">آرایشگاه‌ها</span>
            </Link>
            <Link
              to="/store"
              className={`flex flex-col items-center justify-center gap-1 ${
                pathname.startsWith('/store') || pathname.startsWith('/product')
                  ? 'text-primary'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                shopping_bag
              </span>
              <span className="font-label text-label-sm">فروشگاه</span>
            </Link>
            <Link
              to="/login"
              className={`flex flex-col items-center justify-center gap-1 ${
                pathname.startsWith('/login') ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                person
              </span>
              <span className="font-label text-label-sm">ورود</span>
            </Link>
          </div>
        </nav>
      )}

      <NavSheetModal />
    </div>
  );
}
