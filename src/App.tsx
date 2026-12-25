import React, { Suspense, lazy, useEffect, useRef, useState, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PageGate } from './components/PageGate';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppProvider } from './context/AppContext';
import { ToastProvider } from './components/Toast';
import { PORTAL_ROUTES, ROUTES } from './lib/routes';
import { applyImageAlts, getSeoConfig, type PublicSeoConfig } from './lib/seo';
import { HomePage } from './pages/HomePage';

const CHUNK_RELOAD_KEY = 'ay_chunk_reload_v1';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {
        // Ignore storage error
      }
      return mod;
    } catch (err) {
      let alreadyReloaded = false;
      try {
        alreadyReloaded = window.sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1';
        if (!alreadyReloaded) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
        }
      } catch {
        alreadyReloaded = true;
      }
      if (!alreadyReloaded && typeof window !== 'undefined') {
        window.location.reload();
        return new Promise<{ default: T }>(() => undefined);
      }
      throw err;
    }
  });
}

// Secondary public routes loaded on-demand so homepage keeps minimal initial JS/CSS (no Leaflet on /)
const LoginPage = lazyWithRetry(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const SalonsPage = lazyWithRetry(() =>
  import('./pages/SalonsPage').then((m) => ({ default: m.SalonsPage }))
);
const SalonDetailPage = lazyWithRetry(() =>
  import('./pages/SalonDetailPage').then((m) => ({ default: m.SalonDetailPage }))
);
const BookingPage = lazyWithRetry(() => import('./pages/BookingPage'));
const StorePage = lazyWithRetry(() => import('./pages/StorePage'));
const MiniAppPage = lazyWithRetry(() => import('./pages/MiniAppPage'));
const ProductDetailPage = lazyWithRetry(() => import('./pages/ProductDetailPage'));
const VerifiedPage = lazyWithRetry(() => import('./pages/VerifiedPage'));
const ComplaintsPage = lazyWithRetry(() => import('./pages/ComplaintsPage'));
const PartnerRegisterPage = lazyWithRetry(() => import('./pages/PartnerRegisterPage'));
const AboutPage = lazyWithRetry(() => import('./pages/AboutPage'));
const ContactPage = lazyWithRetry(() => import('./pages/ContactPage'));
const LegalPage = lazyWithRetry(() => import('./pages/LegalPage'));
const AccountPage = lazyWithRetry(() =>
  import('./pages/AccountPage').then((m) => ({ default: m.AccountPage }))
);
const ClaimSalonPage = lazyWithRetry(() => import('./pages/ClaimSalonPage'));
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage'));
const ArticlesPage = lazyWithRetry(() =>
  import('./pages/ArticlesPage').then((m) => ({ default: m.ArticlesPage }))
);
const ArticleDetailPage = lazyWithRetry(() =>
  import('./pages/ArticlesPage').then((m) => ({ default: m.ArticleDetailPage }))
);

// Privileged management bundles isolated so public visitors never download Barber/Admin/Owner JS code
const BarberPanelPage = lazyWithRetry(() => import('./pages/BarberPanelPage'));
const AdminPanelPage = lazyWithRetry(() => import('./pages/AdminPanelPage'));
const OwnerPanelPage = lazyWithRetry(() => import('./pages/OwnerPanelPage'));

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 p-6 text-pearl">
      <span className="w-9 h-9 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      <p className="font-body text-body-md text-on-surface-variant">در حال بارگذاری صفحه...</p>
    </div>
  );
}


const SITE_ORIGIN = 'https://arayeshgahyar.ir';
const DEFAULT_TITLE = 'آرایشگاه‌یار | پیدا کن • مقایسه کن • نوبت بگیر';
const DEFAULT_DESCRIPTION =
  'پلتفرم معرفی آرایشگاه‌های تأییدشده، مقایسه شفاف خدمات و قیمت، نوبت‌دهی آنلاین و فروشگاه تخصصی؛ شروع از شیراز.';

// Per-route title/description/canonical/robots for JS-rendering crawlers and
// browser tabs/history. Static index.html meta remains the fallback for
// scrapers that do not execute JavaScript (SPA limitation, see audit report).
const ROUTE_META: Array<{ prefix: string; title: string; description: string; noindex?: boolean }> = [
  { prefix: '/salons', title: 'آرایشگاه‌های شیراز | آرایشگاه‌یار', description: 'فهرست آرایشگاه‌های تأییدشده شیراز؛ مقایسه خدمات، تعرفه و امتیاز و رزرو آنلاین نوبت.' },
  { prefix: '/salon/', title: 'مشخصات آرایشگاه | آرایشگاه‌یار', description: 'خدمات، تعرفه، استادکاران و رزرو آنلاین نوبت در آرایشگاه‌یار.' },
  { prefix: '/booking', title: 'رزرو آنلاین نوبت | آرایشگاه‌یار', description: 'رزرو آنلاین و رایگان نوبت آرایشگاه در شیراز با انتخاب استادکار و خدمت.' },
  { prefix: '/store', title: 'فروشگاه تخصصی | آرایشگاه‌یار', description: 'خرید محصولات مراقبتی و تخصصی آرایشی از انبار مرکزی و سالن‌های همکار تأییدشده.' },
  { prefix: '/product/', title: 'مشخصات محصول | آرایشگاه‌یار', description: 'مشخصات، قیمت و موجودی محصول در فروشگاه تخصصی آرایشگاه‌یار.' },
  { prefix: '/articles', title: 'مقاله‌ها و راهنماها | آرایشگاه‌یار', description: 'راهنماهای کاربردی انتخاب آرایشگاه، رزرو نوبت و مراقبت مو و پوست.' },
  { prefix: '/verified', title: 'نشان تأیید آرایشگاه‌یار', description: 'نشان تأیید پلتفرم آرایشگاه‌یار چگونه و پس از چه بررسی‌هایی صادر می‌شود؟' },
  { prefix: '/complaints', title: 'شکایات و نظرات | آرایشگاه‌یار', description: 'ثبت و پیگیری شکایت یا نظر درباره خدمات آرایشگاه‌ها و سفارش‌های فروشگاه با کد پیگیری.' },
  { prefix: '/partner-register', title: 'همکاری آرایشگاه‌ها | آرایشگاه‌یار', description: 'ثبت درخواست همکاری آرایشگاه‌ها و استادکاران با پلتفرم آرایشگاه‌یار.' },
  { prefix: '/about', title: 'درباره ما | آرایشگاه‌یار', description: 'آرایشگاه‌یار؛ پلتفرم معرفی آرایشگاه‌های تأییدشده، نوبت‌دهی آنلاین و فروشگاه تخصصی، شروع از شیراز.' },
  { prefix: '/contact', title: 'تماس با ما | آرایشگاه‌یار', description: 'راه‌های تماس با پشتیبانی آرایشگاه‌یار و پاسخ پرسش‌های پرتکرار.' },
  { prefix: '/legal', title: 'قوانین و سیاست‌ها | آرایشگاه‌یار', description: 'شرایط استفاده، حریم خصوصی، کوکی‌ها و قوانین پرداخت و مرجوعی آرایشگاه‌یار.' },
  { prefix: '/terms', title: 'شرایط استفاده | آرایشگاه‌یار', description: 'شرایط و قوانین استفاده از پلتفرم آرایشگاه‌یار.' },
  { prefix: '/privacy', title: 'حریم خصوصی | آرایشگاه‌یار', description: 'سیاست حریم خصوصی و حفاظت از داده‌های کاربران آرایشگاه‌یار.' },
  { prefix: '/miniapp', title: 'مینی‌اپ آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/login', title: 'ورود | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/signin', title: 'ورود | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/auth', title: 'ورود | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/register', title: 'ثبت‌نام | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/signup', title: 'ثبت‌نام | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/forgot-password', title: 'بازیابی رمز عبور | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/reset-password', title: 'بازیابی رمز عبور | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/account', title: 'حساب کاربری | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/claim', title: 'تحویل پنل آرایشگاه | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
  { prefix: '/claim-salon', title: 'تحویل پنل آرایشگاه | آرایشگاه‌یار', description: DEFAULT_DESCRIPTION, noindex: true },
];

// Legacy alias routes render the same page as a canonical route; point
// their canonical/og:url at the canonical path so search engines index
// one URL per page instead of duplicates. /legal/terms and /legal/privacy
// are the tab URLs of the same documents served at /terms and /privacy.
const ALIAS_CANONICAL: Record<string, string> = {
  '/about-us': ROUTES.about,
  '/contact-us': ROUTES.contact,
  '/support': ROUTES.contact,
  '/signin': ROUTES.login,
  '/auth': ROUTES.login,
  '/signup': ROUTES.register,
  '/reset-password': ROUTES.forgotPassword,
  '/claim-salon': ROUTES.claimSalon,
  '/legal/terms': ROUTES.terms,
  '/legal/privacy': ROUTES.privacy,
};

// Every path the router actually serves (mirrors <Routes> below, without
// the catch-all). Anything else is the 404 page and must be noindex
// instead of inheriting the homepage's index,follow meta.
const KNOWN_ROUTE_PATTERNS: string[] = [
  ROUTES.home,
  '/index.html',
  ROUTES.salons,
  ROUTES.salonDetail,
  ROUTES.booking,
  ROUTES.bookingWithSalon,
  ROUTES.store,
  ROUTES.miniapp,
  ROUTES.productDetail,
  ROUTES.verified,
  ROUTES.articles,
  ROUTES.articleDetail,
  ROUTES.complaints,
  ROUTES.partnerRegister,
  ROUTES.about,
  '/about-us',
  ROUTES.contact,
  '/contact-us',
  '/support',
  ROUTES.legal,
  ROUTES.legalTab,
  ROUTES.terms,
  ROUTES.privacy,
  ROUTES.login,
  '/signin',
  '/auth',
  ROUTES.register,
  '/signup',
  ROUTES.forgotPassword,
  '/reset-password',
  ROUTES.account,
  ROUTES.claimSalon,
  ROUTES.claimSalonWithCode,
  '/claim-salon',
  PORTAL_ROUTES.barber,
  '/salon-panel',
  PORTAL_ROUTES.admin,
  `${PORTAL_ROUTES.admin}/:section`,
  PORTAL_ROUTES.owner,
  `${PORTAL_ROUTES.owner}/:section`,
];

function isKnownRoute(pathname: string): boolean {
  const segs = pathname.split('/').filter(Boolean);
  return KNOWN_ROUTE_PATTERNS.some((pattern) => {
    const patternSegs = pattern.split('/').filter(Boolean);
    return (
      patternSegs.length === segs.length &&
      patternSegs.every((seg, i) => seg.startsWith(':') || seg === segs[i])
    );
  });
}

function setMeta(selector: string, attr: string, value: string) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

function setNamedMeta(name: string, value: string) {
  let el = document.head.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

function RouteMeta() {
  const { pathname } = useLocation();
  // Meta/keywords/robots/canonical/OG/JSON-LD/image alts saved in the SEO
  // panel (owner / executive admin) are applied here on the real pages.
  const [seoConfig, setSeoConfig] = useState<PublicSeoConfig | null>(null);
  useEffect(() => {
    let alive = true;
    let stopAlts: (() => void) | undefined;
    void getSeoConfig().then((config) => {
      if (!alive || !config) return;
      setSeoConfig(config);
      stopAlts = applyImageAlts(config.imageAlts);
    });
    return () => {
      alive = false;
      stopAlts?.();
    };
  }, []);
  useEffect(() => {
    const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
    // Alias/duplicate URLs canonicalize to their primary path; a salon-
    // specific booking URL is the same page as /booking with a preselection.
    const canonicalPath =
      ALIAS_CANONICAL[cleanPath] ??
      (cleanPath.startsWith(`${ROUTES.booking}/`) ? ROUTES.booking : cleanPath);
    // Segment-aware prefix match: '/salons' must not claim '/salons-foo'
    // (an unknown route), while '/salon/' and '/legal' cover their children.
    // Look up by canonical path so aliases inherit the primary page's meta.
    const meta = ROUTE_META.find(
      (m) =>
        canonicalPath === m.prefix ||
        canonicalPath.startsWith(m.prefix.endsWith('/') ? m.prefix : `${m.prefix}/`)
    );
    const legalTab = cleanPath.startsWith(`${ROUTES.legal}/`)
      ? cleanPath.slice(ROUTES.legal.length + 1)
      : null;
    const isInvalidLegalTab =
      legalTab !== null && !['terms', 'privacy', 'cookies', 'payment'].includes(legalTab);
    const isNotFound = !isKnownRoute(cleanPath);
    const isPrivate =
      isNotFound ||
      isInvalidLegalTab ||
      Boolean(meta?.noindex) ||
      cleanPath.startsWith(PORTAL_ROUTES.owner) ||
      cleanPath.startsWith(PORTAL_ROUTES.admin) ||
      cleanPath.startsWith(PORTAL_ROUTES.barber) ||
      cleanPath === '/salon-panel';
    let title = isNotFound ? 'صفحه پیدا نشد | آرایشگاه‌یار' : (meta?.title ?? DEFAULT_TITLE);
    let description = meta?.description ?? DEFAULT_DESCRIPTION;
    let keywords = '';
    let robots = isPrivate ? 'noindex, nofollow' : 'index, follow';
    let canonical = canonicalPath;
    let ogImage = '';
    let articleJsonLd: Record<string, unknown> | null = null;
    if (seoConfig && !isPrivate) {
      const pageConfig = seoConfig.pages.find((p) => p.path === canonicalPath);
      if (pageConfig) {
        title = pageConfig.title || title;
        description = pageConfig.description || description;
        keywords = pageConfig.keywords || '';
        robots = pageConfig.robots || robots;
        canonical = pageConfig.canonicalPath || canonical;
        ogImage = pageConfig.ogImage || '';
      }
      const articleSlug = canonicalPath.startsWith('/articles/')
        ? canonicalPath.slice('/articles/'.length)
        : null;
      const article = articleSlug
        ? seoConfig.articles.find((a) => a.slug === articleSlug)
        : undefined;
      if (article) {
        title = article.metaTitle || `${article.title} | آرایشگاه‌یار`;
        description = article.metaDescription || article.excerpt || description;
        keywords = article.keywords || keywords;
        articleJsonLd = {
          '@type': 'Article',
          headline: article.title,
          description,
          inLanguage: 'fa-IR',
          mainEntityOfPage: SITE_ORIGIN + canonicalPath,
          ...(article.publishedAt ? { datePublished: article.publishedAt } : {}),
          author: { '@type': 'Organization', name: 'آرایشگاه‌یار' },
          publisher: { '@id': `${SITE_ORIGIN}/#organization` },
        };
      }
      // Structured data managed in the SEO panel replaces the static block.
      const ldScript = document.head.querySelector('script[type="application/ld+json"]');
      if (ldScript) {
        const graph = Array.isArray(
          (seoConfig.structuredData as { '@graph'?: unknown[] })['@graph']
        )
          ? [...((seoConfig.structuredData as { '@graph': unknown[] })['@graph'])]
          : [];
        if (articleJsonLd) graph.push(articleJsonLd);
        ldScript.textContent = JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': graph,
        });
      }
    }
    document.title = title;
    setMeta('meta[name="description"]', 'content', description);
    setNamedMeta('keywords', keywords);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:url"]', 'content', SITE_ORIGIN + canonical);
    if (ogImage) {
      const absolute = ogImage.startsWith('/') ? SITE_ORIGIN + ogImage : ogImage;
      setMeta('meta[property="og:image"]', 'content', absolute);
      setMeta('meta[name="twitter:image"]', 'content', absolute);
    }
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);
    setMeta('link[rel="canonical"]', 'href', SITE_ORIGIN + canonical);
    setMeta('meta[name="robots"]', 'content', robots);
  }, [pathname, seoConfig]);
  return null;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const previousPathname = useRef<string | null>(null);
  useEffect(() => {
    const pageChanged = previousPathname.current !== pathname;
    previousPathname.current = pathname;
    if (hash) {
      const target = document.getElementById(hash.replace('#', ''));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    // Query/hash-only changes on the same page must never yank the user
    // back to the top while they are scrolling.
    if (pageChanged) window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('ArayeshgahYar UI Error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface text-pearl flex flex-col items-center justify-center p-6 text-center gap-4">
          <h1 className="font-headline text-headline-md">خطایی در نمایش صفحه رخ داد</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            لطفاً صفحه را بازآوری کنید یا به صفحه اصلی بازگردید.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-lg inline-flex items-center hover:border-primary"
            >
              بارگذاری مجدد صفحه
            </button>
            <a
              href={ROUTES.home}
              className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
            >
              بازگشت به خانه
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <ToastProvider>
        <BrowserRouter>
          <ScrollToTop />
          <RouteMeta />
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route
                path={ROUTES.home}
                element={
                  <PageGate pageKey="home">
                    <HomePage />
                  </PageGate>
                }
              />
              <Route path="/index.html" element={<Navigate to={ROUTES.home} replace />} />
              <Route
                path={ROUTES.salons}
                element={
                  <PageGate pageKey="salons">
                    <SalonsPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.salonDetail}
                element={
                  <PageGate pageKey="salons">
                    <SalonDetailPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.booking}
                element={
                  <PageGate pageKey="booking">
                    <BookingPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.bookingWithSalon}
                element={
                  <PageGate pageKey="booking">
                    <BookingPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.store}
                element={
                  <PageGate pageKey="store">
                    <StorePage />
                  </PageGate>
                }
              />
              <Route path={ROUTES.miniapp} element={<MiniAppPage />} />
              <Route
                path={ROUTES.productDetail}
                element={
                  <PageGate pageKey="store">
                    <ProductDetailPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.verified}
                element={
                  <PageGate pageKey="verified">
                    <VerifiedPage />
                  </PageGate>
                }
              />
              <Route path={ROUTES.articles} element={<ArticlesPage />} />
              <Route path={ROUTES.articleDetail} element={<ArticleDetailPage />} />
              <Route
                path={ROUTES.complaints}
                element={
                  <PageGate pageKey="complaints">
                    <ComplaintsPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.partnerRegister}
                element={
                  <PageGate pageKey="partner_register">
                    <PartnerRegisterPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.about}
                element={
                  <PageGate pageKey="about">
                    <AboutPage />
                  </PageGate>
                }
              />
              <Route
                path="/about-us"
                element={
                  <PageGate pageKey="about">
                    <AboutPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.contact}
                element={
                  <PageGate pageKey="contact">
                    <ContactPage />
                  </PageGate>
                }
              />
              <Route
                path="/contact-us"
                element={
                  <PageGate pageKey="contact">
                    <ContactPage />
                  </PageGate>
                }
              />
              <Route
                path="/support"
                element={
                  <PageGate pageKey="contact">
                    <ContactPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.legal}
                element={
                  <PageGate pageKey="legal">
                    <LegalPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.legalTab}
                element={
                  <PageGate pageKey="legal">
                    <LegalPage />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.terms}
                element={
                  <PageGate pageKey="legal">
                    <LegalPage defaultTab="terms" />
                  </PageGate>
                }
              />
              <Route
                path={ROUTES.privacy}
                element={
                  <PageGate pageKey="legal">
                    <LegalPage defaultTab="privacy" />
                  </PageGate>
                }
              />
              <Route path={ROUTES.login} element={<LoginPage initialView="signin" />} />
              <Route path="/signin" element={<LoginPage initialView="signin" />} />
              <Route path="/auth" element={<LoginPage initialView="signin" />} />
              <Route path={ROUTES.register} element={<LoginPage initialView="register" />} />
              <Route path="/signup" element={<LoginPage initialView="register" />} />
              <Route path={ROUTES.forgotPassword} element={<LoginPage initialView="forgot" />} />
              <Route path="/reset-password" element={<LoginPage initialView="forgot" />} />
              <Route
                path={ROUTES.account}
                element={
                  <PageGate pageKey="account">
                    <AccountPage />
                  </PageGate>
                }
              />
              <Route path={ROUTES.claimSalon} element={<ClaimSalonPage />} />
              <Route path={ROUTES.claimSalonWithCode} element={<ClaimSalonPage />} />
              <Route path="/claim-salon" element={<ClaimSalonPage />} />
              <Route
                path={PORTAL_ROUTES.barber}
                element={
                  <ProtectedRoute roles={['barber', 'admin', 'owner']}>
                    <PageGate pageKey="barber_panel">
                      <BarberPanelPage />
                    </PageGate>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/salon-panel"
                element={
                  <ProtectedRoute roles={['barber', 'admin', 'owner']}>
                    <PageGate pageKey="barber_panel">
                      <BarberPanelPage />
                    </PageGate>
                  </ProtectedRoute>
                }
              />
              <Route
                path={PORTAL_ROUTES.admin}
                element={
                  <ProtectedRoute roles={['admin', 'owner']}>
                    <AdminPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path={`${PORTAL_ROUTES.admin}/:section`}
                element={
                  <ProtectedRoute roles={['admin', 'owner']}>
                    <AdminPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path={PORTAL_ROUTES.owner}
                element={
                  <ProtectedRoute roles={['owner']}>
                    <OwnerPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path={`${PORTAL_ROUTES.owner}/:section`}
                element={
                  <ProtectedRoute roles={['owner']}>
                    <OwnerPanelPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        </ToastProvider>
      </AppProvider>
    </AppErrorBoundary>
  );
}

export default App;
