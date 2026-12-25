import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import { PORTAL_ROUTES, ROUTES } from '../lib/routes';
import { getSeoConfig, type SeoInternalLink } from '../lib/seo';
import { resolveEmailHref, resolveSiteLogo, resolveSocialUrl, resolveTelegramBotUrl } from '../lib/telegram';
import { CookieConsentGate } from './CookieConsentGate';
import { PlatformLogo, type PlatformId } from './PlatformLogo';
import { SafeImage } from './SafeImage';
import { ThemeToggle } from './ThemeToggle';
import { SupportFab } from './SupportFab';
import { ArticlesIcon } from './ArticlesIcon';
import { HeaderIcon } from './HeaderIcon';
import { glowStyle } from '../lib/glow';
import { normalizeHexColor, readableOn } from '../lib/themeColors';
import { useDialogFocus } from './useDialogFocus';

// Heavy overlays load on first open, never with the homepage: cart drawer
// (checkout + captcha), navigation sheet, legal texts and global search.
const CartDrawer = lazy(() => import('./CartDrawer').then((m) => ({ default: m.CartDrawer })));
const NavSheetModal = lazy(() => import('./NavSheetModal').then((m) => ({ default: m.NavSheetModal })));
const LegalPolicyModal = lazy(() => import('./LegalPolicyModal').then((m) => ({ default: m.LegalPolicyModal })));
const GlobalSearch = lazy(() => import('./GlobalSearch').then((m) => ({ default: m.GlobalSearch })));

interface LayoutProps {
  children: React.ReactNode;
  hideMobileBar?: boolean;
  withAmbientGlow?: boolean;
}

function optionalExternalHref(platform: string, raw: string | null | undefined): string {
  return resolveSocialUrl(platform, raw);
}

export function Layout({ children, hideMobileBar = false, withAmbientGlow = false }: LayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useDialogFocus<HTMLDivElement>(drawerOpen, () => setDrawerOpen(false));
  const [searchOpen, setSearchOpen] = useState(false);
  // Once opened, overlays stay mounted so close animations/state survive.
  const [cartEverOpened, setCartEverOpened] = useState(false);
  const [navEverOpened, setNavEverOpened] = useState(false);
  const [legalEverOpened, setLegalEverOpened] = useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = useState<string | null>(() => {
    try { return window.localStorage.getItem('ay-announcement-dismissed'); } catch { return null; }
  });
  // Truly frozen top bar: sticky silently failed on the owner's browser
  // (overflow-x clip on html breaks it in some engines), so the
  // announcement + header live in a fixed frame and a measured spacer
  // keeps page content from sliding underneath it.
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const [topBarHeight, setTopBarHeight] = useState(0);
  useLayoutEffect(() => {
    const el = topBarRef.current;
    if (!el) return;
    const measure = () => setTopBarHeight((prev) => Math.max(prev, el.offsetHeight + 16));
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  // On phones, scrolling down keeps only logo + search frozen: the
  // header nav rail collapses and the bottom dock slides away for
  // breathing room; scrolling up (or reaching the top) brings them back.
  const [chromeHidden, setChromeHidden] = useState(false);
  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y < 40) setChromeHidden(false);
        else if (y > lastY + 4 && y > 72) setChromeHidden(true);
        else if (y < lastY - 4) setChromeHidden(false);
        lastY = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // Internal links managed in the SEO panel, shown in the footer.
  const [seoLinks, setSeoLinks] = useState<SeoInternalLink[]>([]);
  useEffect(() => {
    let alive = true;
    void getSeoConfig().then((config) => {
      if (alive && config) setSeoLinks(config.internalLinks);
    });
    return () => { alive = false; };
  }, []);
  const { pathname } = useLocation();
  // Immediate click feedback: the tapped menu item lights up at once
  // (pending), then the sliding indicator settles under the active item
  // when the route lands, so looking up always shows where you are.
  const [pendingNav, setPendingNav] = useState<string | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => { setPendingNav(null); }, [pathname]);
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const measure = (scrollRail: boolean) => {
      const el = rail.querySelector<HTMLElement>('[data-nav-active="true"]');
      if (!el) { setIndicator(null); return; }
      setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
      if (!scrollRail) return;
      // Scroll only the horizontal rail itself. Never scrollIntoView here:
      // on mobile the browser chrome resizing during a fast scroll fired
      // resize, and scrollIntoView dragged the whole page back to the top.
      const railRect = rail.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const delta = elRect.left - railRect.left - (rail.clientWidth - elRect.width) / 2;
      if (Math.abs(delta) > 4) {
        rail.scrollBy({
          left: delta,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
      }
    };
    measure(true);
    let lastWidth = window.innerWidth;
    let frame = 0;
    const onResize = () => {
      // Height-only resizes are the mobile URL bar showing/hiding while
      // scrolling; ignore them so the page never jumps.
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => measure(false));
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
  }, [pathname, pendingNav]);
  const {
    authUser,
    siteSettings,
    featureFlags,
    cart,
    cartSavedAt,
    cartDrawerOpen,
    navTarget,
    legalModalTab,
    openCartDrawer,
    unreadNotificationCount,
    reopenConsentGate,
    logout,
  } = useApp();

  useEffect(() => { if (cartDrawerOpen) setCartEverOpened(true); }, [cartDrawerOpen]);
  useEffect(() => { if (navTarget) setNavEverOpened(true); }, [navTarget]);
  useEffect(() => { if (legalModalTab) setLegalEverOpened(true); }, [legalModalTab]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const [pageLoadedAt] = useState(() => Date.now());
  const [cartReminderDismissed, setCartReminderDismissed] = useState(false);
  const [cartReminderShow, setCartReminderShow] = useState(false);
  const cartReminderCountedRef = useRef('');
  const storeEnabled = featureFlags.store !== false;
  const cartCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  // Abandoned-cart reminder: at most twice per cart, ever (persisted),
  // so it never nags on every visit.
  useEffect(() => {
    const eligible = storeEnabled && cart.items.length > 0 && cartSavedAt > 0 && cartSavedAt < pageLoadedAt - 1000;
    if (!eligible) return;
    const signature = cart.items.map((i) => `${i.productId}:${i.quantity}`).join('|');
    if (cartReminderCountedRef.current === signature) return;
    cartReminderCountedRef.current = signature;
    try {
      const key = 'ay-cart-reminder';
      const saved = JSON.parse(localStorage.getItem(key) || '{}') as { sig?: string; count?: number };
      const count = saved.sig === signature ? (saved.count || 0) : 0;
      if (count >= 2) { setCartReminderShow(false); return; }
      localStorage.setItem(key, JSON.stringify({ sig: signature, count: count + 1 }));
      setCartReminderShow(true);
    } catch {
      setCartReminderShow(true);
    }
  }, [storeEnabled, cart.items, cartSavedAt, pageLoadedAt]);
  const appearance = siteSettings.appearance;
  const siteLogoUrl = resolveSiteLogo(siteSettings);
  const showLogo = !appearance.hideSiteLogo;

  const footerChannels: {
    key: string;
    label: string;
    href: string;
    platform: PlatformId;
  }[] = [
    ...(appearance.showSupportTelegram !== false
      ? [
          {
            key: 'telegram',
            label: 'تلگرام',
            href: optionalExternalHref('telegram', siteSettings.supportTelegram),
            platform: 'telegram' as const,
          },
        ]
      : []),
    ...(appearance.showStoreBot !== false
      ? [
          {
            key: 'store-bot',
            label: 'ربات فروشگاه',
            href: resolveTelegramBotUrl(siteSettings),
            platform: 'telegram' as const,
          },
        ]
      : []),
    ...(siteSettings.supportEmail?.trim()
      ? [
          {
            key: 'email',
            label: siteSettings.supportEmail.trim(),
            href: resolveEmailHref(siteSettings.supportEmail),
            platform: 'email' as const,
          },
        ]
      : []),
    ...(appearance.showInstagram !== false
      ? [
          {
            key: 'instagram',
            label: 'اینستاگرام',
            href: optionalExternalHref('instagram', siteSettings.instagramHandle),
            platform: 'instagram' as const,
          },
        ]
      : []),
    ...(appearance.showBale !== false
      ? [
          {
            key: 'bale',
            label: 'بله',
            href: optionalExternalHref('bale', siteSettings.baleHandle),
            platform: 'bale' as const,
          },
        ]
      : []),
    ...(appearance.showEitaa !== false
      ? [
          {
            key: 'eitaa',
            label: 'ایتا',
            href: optionalExternalHref('eitaa', siteSettings.eitaaHandle),
            platform: 'eitaa' as const,
          },
        ]
      : []),
    ...(appearance.showRubika !== false
      ? [
          {
            key: 'rubika',
            label: 'روبیکا',
            href: optionalExternalHref('rubika', siteSettings.rubikaHandle),
            platform: 'rubika' as const,
          },
        ]
      : []),
  ].filter((c) => Boolean(c.href));

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);

  const navItems: {
    to: string;
    label: string;
    icon: string;
    featured?: boolean;
    match: (p: string) => boolean;
  }[] = [
    { to: '/', label: 'خانه', icon: 'home', match: (p: string) => p === '/' },
    {
      to: '/salons',
      label: 'آرایشگاه‌ها',
      icon: 'storefront',
      match: (p: string) => p === '/salons' || p.startsWith('/salons/') || p.startsWith('/salon/'),
    },
    ...(storeEnabled
      ? [
          {
            to: '/store',
            label: 'فروشگاه',
            icon: 'shopping_bag',
            featured: true,
            match: (p: string) => p.startsWith('/store') || p.startsWith('/product'),
          },
        ]
      : []),
  ];

  const panelShortcut = authUser
    ? authUser.role === 'owner'
      ? { to: PORTAL_ROUTES.owner, label: 'پنل مالک' }
      : authUser.role === 'admin'
        ? { to: PORTAL_ROUTES.admin, label: 'پنل مدیریت' }
        : authUser.role === 'barber'
          ? { to: PORTAL_ROUTES.barber, label: 'پنل سالن' }
          : null
    : null;

  return (
    <div
      data-theme-preset={appearance.buttonThemePreset}
      className="min-h-screen flex flex-col relative ay-page-bottom-pad"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:right-2 focus:z-[80] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-primary focus:text-on-primary font-label text-label-md"
      >
        پرش به محتوای اصلی
      </a>
      {withAmbientGlow && appearance.showAmbientGlow && (
        <div aria-hidden="true" style={glowStyle(appearance.glowColor, appearance.glowIntensity, appearance.glowSize)} className="ay-golden-glow pointer-events-none absolute inset-x-0 top-0 z-0" />
      )}

      <div ref={topBarRef} className="ay-fixed-top">
      {siteSettings.showAnnouncement && siteSettings.announcementText &&
        announcementDismissed !== siteSettings.announcementText && (
        <div
          className="ay-announcement px-3 min-h-[40px] flex items-center justify-center gap-1 text-center font-label text-label-sm z-40"
          style={(() => { const c = normalizeHexColor(appearance.announcementBarColor); return c ? { background: `linear-gradient(90deg, color-mix(in srgb, ${c} 55%, #000), ${c} 45%, color-mix(in srgb, ${c} 70%, #fff))`, color: readableOn(c), borderBottomColor: c } : undefined; })()}
        >
          <span className="min-w-0">{siteSettings.announcementText}</span>
          <button
            type="button"
            aria-label="بستن اطلاعیه"
            onClick={() => {
              setAnnouncementDismissed(siteSettings.announcementText);
              try { window.localStorage.setItem('ay-announcement-dismissed', siteSettings.announcementText); } catch { /* private mode */ }
            }}
            className="shrink-0 w-11 h-11 rounded-full inline-flex items-center justify-center hover:bg-gold-verified/15"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
          </button>
        </div>
      )}

      {/* Frozen header: always visible while scrolling, phone and desktop. */}
      <header className="ay-shell-header w-full">
        <div className="max-w-7xl mx-auto px-2 min-[400px]:px-3 sm:px-gutter-md md:px-gutter-lg h-12 sm:h-14 flex items-center gap-1 sm:gap-3">
          <Link
            to="/"
            className="flex items-center gap-1 min-[400px]:gap-1.5 sm:gap-3 min-w-0 shrink group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-verified rounded-md"
          >
            {showLogo && (
              <SafeImage
                src={siteLogoUrl}
                alt="لوگوی آرایشگاه‌یار"
                width={44}
                height={44}
                eager
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover border border-gold-verified/50 shrink-0"
              />
            )}
            <span className="hidden min-[430px]:block font-title text-body-md sm:text-title-md text-pearl tracking-tight whitespace-nowrap">
              آرایشگاه‌یار
            </span>
          </Link>


          <div className="hidden md:block flex-1 min-w-0 max-w-xl mx-1">
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="جستجوی سراسری سایت"
              className="ay-search-trigger">
              <HeaderIcon name="search" className="w-6 h-6 shrink-0 text-primary" />
              <span className="truncate font-label text-label-md text-on-surface-variant">جستجوی سالن، خدمت یا محصول…</span>
            </button>
          </div>
          <div className="flex items-center gap-1 min-[400px]:gap-1.5 sm:gap-2 shrink-0 ms-auto md:ms-0">
            {storeEnabled && (
              <button
                type="button"
                onClick={openCartDrawer}
                aria-label="باز کردن سبد خرید"
                data-cart-target="header"
                className="ay-icon-btn ay-cart-btn relative w-12 h-12 shrink-0"
              >
<HeaderIcon name="cart" className="w-9 h-9" />
                {cartCount > 0 && (
                  <span className="absolute -top-2 -left-2 min-w-[22px] h-[22px] px-1 rounded-full bg-primary text-on-primary font-label text-label-md font-bold border-2 border-surface flex items-center justify-center tabular-nums">
                    {toFaDigits(cartCount)}
                  </span>
                )}
              </button>
            )}

            <Link
              to={authUser ? '/account' : '/login'}
              aria-label={authUser ? `حساب کاربری ${authUser.full_name}` : 'ورود یا ثبت‌نام'}
              title={authUser ? authUser.full_name : undefined}
              className="btn-auth-header ay-header-login-btn relative inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 sm:px-4 rounded-full font-label text-[13px] sm:text-label-md font-bold whitespace-nowrap shrink-0"
            >
              <span className="hidden min-[360px]:inline-flex items-center justify-center w-6 h-6 rounded-full bg-black/15 shrink-0" aria-hidden="true">
                <HeaderIcon name="person" className="w-[18px] h-[18px]" />
              </span>
              {authUser ? (
                <>
                  <span className="max-w-[64px] min-[400px]:max-w-[96px] min-[640px]:max-w-[140px] lg:max-w-[180px] truncate">{authUser.full_name}</span>
                  <span aria-hidden="true" className="w-px h-5 bg-current opacity-30 shrink-0" />
                  <span className="min-[480px]:hidden">حساب</span>
                  <span className="hidden min-[480px]:inline">حساب من</span>
                </>
              ) : (
                <>
                  <span className="min-[420px]:hidden">ورود</span>
                  <span className="hidden min-[420px]:inline">ورود / ثبت‌نام</span>
                </>
              )}
              {authUser && unreadNotificationCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gold-verified text-[#161003] text-label-sm flex items-center justify-center tabular-nums">
                  {toFaDigits(unreadNotificationCount)}
                </span>
              )}
            </Link>

            <Link
              to="/booking"
              aria-label="رزرو نوبت"
              className="ay-header-booking-btn inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-2.5 min-[400px]:px-3.5 rounded-full font-label text-[13px] font-bold whitespace-nowrap shrink-0"
            >
              <HeaderIcon name="calendar" className="w-5 h-5 shrink-0" />
              <span className="hidden xl:inline">رزرو</span>
              <span className="hidden min-[400px]:inline">نوبت</span>
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="باز کردن منوی ابزارها"
              aria-expanded={drawerOpen}
              aria-controls="ay-tools-menu"
              className="ay-icon-btn ay-menu-btn w-12 h-12 shrink-0"
            >
              <HeaderIcon name="menu" className="w-8 h-8" />
            </button>
          </div>
        </div>
        <div className="ay-shell-pad md:hidden max-w-7xl mx-auto px-3 pb-2">
          <button type="button" onClick={() => setSearchOpen(true)} aria-label="جستجوی سراسری سایت"
              className="ay-search-trigger">
              <HeaderIcon name="search" className="w-6 h-6 shrink-0 text-primary" />
              <span className="truncate font-label text-label-md text-on-surface-variant">جستجوی سالن، خدمت یا محصول…</span>
            </button>
        </div>
        <nav aria-label="دسته‌بندی‌های اصلی" className={`ay-header-nav ${chromeHidden ? 'ay-header-nav-hidden' : ''}`}>
          <div ref={railRef} className="ay-rail ay-nav-rail ay-shell-pad relative max-w-7xl mx-auto px-3 sm:px-gutter-md md:px-gutter-lg flex items-center lg:justify-center gap-1 overflow-x-auto">
            {indicator && (
              <span aria-hidden="true" className="ay-nav-indicator" style={{ transform: `translateX(${indicator.left}px) scaleX(${indicator.width / 100})` }} />
            )}
            {navItems.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  data-nav-active={active || pendingNav === item.to ? 'true' : undefined}
                  onClick={() => setPendingNav(item.to)}
                  aria-current={active ? 'page' : undefined}
                  className={`ay-nav-link min-h-[44px] px-3 sm:px-3.5 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-label text-label-md rounded-t-xl ${
                    active || pendingNav === item.to
                      ? 'ay-nav-link-active text-primary font-bold'
                      : 'text-on-surface-variant hover:text-pearl'
                  }`}
                >
                  {item.icon === 'home' ? <HeaderIcon name="home" className="w-5 h-5" />
                    : item.icon === 'storefront' ? <HeaderIcon name="store" className="w-5 h-5" />
                    : item.icon === 'shopping_bag' ? <HeaderIcon name="bag" className="w-5 h-5" />
                    : item.icon === 'add_business' ? <HeaderIcon name="partner" className="w-5 h-5" />
                    : item.icon === 'info' ? <HeaderIcon name="info" className="w-5 h-5" />
                    : item.icon === 'support_agent' ? <HeaderIcon name="support" className="w-5 h-5" />
                    : <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{item.icon}</span>}
                  {item.label}
                </Link>
              );
            })}
            <Link
              to="/booking"
              data-nav-active={pathname.startsWith('/booking') || pendingNav === '/booking' ? 'true' : undefined}
              onClick={() => setPendingNav('/booking')}
              aria-current={pathname.startsWith('/booking') ? 'page' : undefined}
              className={`ay-nav-link min-h-[44px] px-3 sm:px-3.5 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-label text-label-md rounded-t-xl ${
                pathname.startsWith('/booking') || pendingNav === '/booking' ? 'ay-nav-link-active ay-nav-link-gold text-gold-verified font-bold' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <HeaderIcon name="calendar" className="w-5 h-5" />
              رزرو نوبت
            </Link>
          </div>
        </nav>
      </header>
      </div>
      <div aria-hidden="true" style={{ height: topBarHeight }} />

      {/* Tools menu (hamburger): extra tools live here on mobile and
          desktop, grouped like a settings screen — titled groups,
          current value in each row, chevron on rows that open a page,
          destructive action last in red. Header stays decluttered:
          search, cart, account and booking only. */}
      {drawerOpen && (
      <div
        ref={drawerRef}
        id="ay-tools-menu"
        role="dialog"
        aria-modal="true"
        aria-label="منوی ابزارها"
        className="fixed inset-0 z-50"
      >
        <div
          onClick={() => setDrawerOpen(false)}
          className="absolute inset-0 bg-black/60"
        />
        <div className="ay-drawer-enter ay-tools-drawer absolute left-0 top-0 bottom-0 bg-surface-container-low border-r border-outline-variant flex flex-col overflow-y-auto overscroll-contain">
          <div className="flex items-center justify-between border-b border-outline-variant pb-gutter-md">
            <div className="flex items-center gap-2.5 min-w-0">
              {showLogo && (
                <SafeImage src={siteLogoUrl} alt="لوگوی آرایشگاه‌یار" width={36} height={36} className="w-9 h-9 rounded-full object-cover border border-gold-verified/50 shrink-0" />
              )}
              <span className="font-title text-title-md text-pearl truncate">آرایشگاه‌یار</span>
            </div>
            <button type="button" onClick={() => setDrawerOpen(false)} aria-label="بستن منو" tabIndex={drawerOpen ? 0 : -1}
              className="w-11 h-11 shrink-0 rounded-full bg-surface-container border border-outline-variant flex items-center justify-center text-secondary hover:text-primary">
              <HeaderIcon name="close" className="w-6 h-6" />
            </button>
          </div>

          {([
            {
              title: 'دسترسی اصلی',
              rows: [
                { to: '/', label: 'خانه', icon: 'home' as const },
                { to: '/salons', label: 'آرایشگاه‌ها', icon: 'store' as const },
                ...(storeEnabled ? [{ to: '/store', label: 'فروشگاه', icon: 'bag' as const }] : []),
                { to: '/booking', label: 'رزرو نوبت', icon: 'calendar' as const },
              ],
            },
            {
              title: 'حساب کاربری',
              rows: [
                { to: authUser ? '/account' : '/login', label: authUser ? 'حساب من' : 'ورود / ثبت‌نام', value: authUser ? authUser.full_name : 'مهمان', icon: 'person' as const },
                ...(panelShortcut ? [{ to: panelShortcut.to, label: panelShortcut.label, value: authUser?.role === 'owner' ? 'مالک' : authUser?.role === 'admin' ? 'مدیر' : 'سالن', icon: 'shield' as const }] : []),
                { to: authUser ? '/account?tab=bookings' : '/login', label: 'نوبت‌ها و سفارش‌ها', value: unreadNotificationCount > 0 ? `${toFaDigits(unreadNotificationCount)} اعلان تازه` : undefined, icon: 'bell' as const },
              ],
            },
            {
              title: 'خدمات',
              rows: [
                { to: '/partner-register', label: 'همکاری و ثبت آرایشگاه', icon: 'partner' as const },
                { to: '/articles', label: 'مقاله‌ها و راهنماها', articles: true },
                { to: '/verified', label: 'نشان تأییدشده', icon: 'shield' as const },
                { to: '/complaints', label: 'شکایات و نظرات', icon: 'review' as const },
              ],
            },
            {
              title: 'پشتیبانی و ارتباط',
              rows: [
                { to: '/contact', label: 'تماس با ما و پشتیبانی', icon: 'support' as const },
                { to: '/about', label: 'درباره ما', icon: 'info' as const },
              ],
            },
            {
              title: 'قوانین',
              rows: [
                { to: '/terms', label: 'شرایط استفاده', icon: 'doc' as const },
                { to: '/privacy', label: 'حریم خصوصی', icon: 'doc' as const },
                { to: '/legal/payment', label: 'قوانین پرداخت', icon: 'doc' as const },
              ],
            },
          ] as { title: string; rows: { to: string; label: string; value?: string; icon?: 'person'|'shield'|'bell'|'partner'|'review'|'support'|'info'|'doc'|'home'|'store'|'bag'|'calendar'; articles?: boolean }[] }[]).map((group) => (
            <section key={group.title} className="pt-gutter-md">
              <h3 className="px-1 pb-2 font-label text-label-sm font-bold text-on-surface-variant">{group.title}</h3>
              <nav aria-label={group.title} className="ay-menu-group">
                {group.rows.map((row) => {
                  const rowPath = row.to.split('?')[0]; const active = rowPath === '/' ? pathname === '/' : pathname === rowPath || pathname.startsWith(`${rowPath}/`);
                  return (
                    <Link key={`${group.title}-${row.label}`} to={row.to} onClick={() => setDrawerOpen(false)}
                      aria-current={active ? 'page' : undefined} tabIndex={drawerOpen ? 0 : -1}
                      className={`ay-menu-row ${active ? 'ay-menu-row-active' : ''}`}>
                      <span className="w-9 h-9 shrink-0 inline-flex items-center justify-center text-primary" aria-hidden="true">
                        {row.articles ? <ArticlesIcon className="w-5 h-5" /> : <HeaderIcon name={row.icon ?? 'info'} className="w-5 h-5" />}
                      </span>
                      <span className="flex-1 min-w-0 truncate">{row.label}</span>
                      {row.value && <span className="shrink-0 max-w-[7rem] truncate text-label-sm text-on-surface-variant">{row.value}</span>}
                      <HeaderIcon name="chevron" className="w-[18px] h-[18px] text-on-surface-variant" />
                    </Link>
                  );
                })}
              </nav>
            </section>
          ))}

          {footerChannels.length > 0 && (
            <section className="pt-gutter-md">
              <h3 className="px-1 pb-2 font-label text-label-sm font-bold text-on-surface-variant">راه‌های ارتباطی</h3>
              <div className="ay-menu-group">
                {footerChannels.map((ch) => (
                  <a key={ch.key} href={ch.href} tabIndex={drawerOpen ? 0 : -1}
                    target={ch.href.startsWith('mailto:') ? undefined : '_blank'}
                    rel={ch.href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                    className="ay-menu-row">
                    <span className="w-9 h-9 shrink-0 inline-flex items-center justify-center" aria-hidden="true">
                      <PlatformLogo platform={ch.platform} size="xs" />
                    </span>
                    <span className="flex-1 min-w-0 truncate">{ch.label}</span>
                    <HeaderIcon name="chevron" className="w-[18px] h-[18px] text-on-surface-variant" />
                  </a>
                ))}
              </div>
            </section>
          )}

          <section className="pt-gutter-md">
            <h3 className="px-1 pb-2 font-label text-label-sm font-bold text-on-surface-variant">ظاهر و تنظیمات</h3>
            <div className="ay-menu-group">
              <ThemeToggle variant="row" />
              <button type="button" tabIndex={drawerOpen ? 0 : -1}
                onClick={() => { setDrawerOpen(false); reopenConsentGate(); }}
                className="ay-menu-row text-right">
                <span className="w-9 h-9 shrink-0 inline-flex items-center justify-center text-primary" aria-hidden="true">
                  <HeaderIcon name="settings" className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0 truncate">تنظیمات کوکی</span>
                <HeaderIcon name="chevron" className="w-[18px] h-[18px] text-on-surface-variant" />
              </button>
            </div>
          </section>

          {authUser && (
            <div className="mt-auto pt-gutter-lg">
              <button type="button" tabIndex={drawerOpen ? 0 : -1}
                onClick={() => { setDrawerOpen(false); void logout(); }}
                className="w-full min-h-[52px] px-3 rounded-xl flex items-center gap-2.5 font-label text-label-md font-bold text-red-400 bg-red-500/10 border border-red-500/40 hover:bg-red-500/15 transition-colors text-right">
                <span className="w-9 h-9 shrink-0 rounded-lg bg-red-500/10 border border-red-500/30 inline-flex items-center justify-center" aria-hidden="true">
                  <HeaderIcon name="logout" className="w-5 h-5" />
                </span>
                <span className="flex-1">خروج از حساب</span>
              </button>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Main Content */}
      <div key={pathname} className="ay-page-enter flex-1 flex flex-col relative z-10">{children}</div>

      {/* Footer — public links only (zero unauthenticated admin/barber links) */}
      <footer id="footer" className="bg-surface-container-low border-t border-outline-variant pt-7 pb-5 lg:pt-10 lg:pb-8 relative z-10">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-6 lg:gap-gutter-xl pb-6 lg:pb-10 border-b border-outline-variant">
            <div className="md:col-span-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                {showLogo && (
                  <SafeImage
                    src={siteLogoUrl}
                    alt="لوگوی آرایشگاه‌یار"
                    width={44}
                    height={44}
                    className="w-11 h-11 rounded-full object-cover border border-gold-verified/50 shrink-0"
                  />
                )}
                <span className="font-title text-title-lg text-pearl">آرایشگاه‌یار</span>
              </div>
              <p className="font-body text-body-md text-on-surface-variant max-w-sm">
                {appearance.footerDescription ||
                  'رزرو آنلاین آرایشگاه‌های تأییدشده شیراز و فروشگاه محصولات مراقبتی.'}
              </p>
            </div>

            <div className="md:col-span-3 flex flex-col gap-3">
              <h3 className="font-title text-title-md text-pearl">لینک‌های مهم</h3>
              <ul className="grid grid-cols-2 gap-x-3 sm:flex sm:flex-col">
                <li>
                  <Link to="/salons" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    آرایشگاه‌های شیراز
                  </Link>
                </li>
                {storeEnabled && (
                  <li>
                    <Link to="/store" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                      فروشگاه محصولات
                    </Link>
                  </li>
                )}
                <li>
                  <Link to="/verified" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    فرآیند نشان تأییدشده
                  </Link>
                </li>
                <li>
                  <Link to={ROUTES.articles} className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    مقاله‌ها و راهنماها
                  </Link>
                </li>
                <li>
                  <Link to="/complaints" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    شکایات و نظرات
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    درباره آرایشگاه‌یار
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    تماس با ما و پشتیبانی
                  </Link>
                </li>
                <li>
                  <Link to="/partner-register" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                    ثبت آرایشگاه و همکاری
                  </Link>
                </li>
                {authUser ? (
                  <li>
                    <Link to="/account" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                      حساب کاربری و پیگیری سفارش
                    </Link>
                  </li>
                ) : (
                  <>
                    <li>
                      <Link to="/login" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                        ورود به حساب کاربری
                      </Link>
                    </li>
                    <li>
                      <Link to="/register" className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors">
                        ثبت‌نام کاربر جدید
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </div>

            {seoLinks.filter((l) => l.sourcePath === '*' || l.sourcePath === pathname).length > 0 && (
              <div className="md:col-span-3 flex flex-col gap-3">
                <h3 className="font-title text-title-md text-pearl">پیوندهای مرتبط</h3>
                <ul className="flex flex-col gap-2">
                  {seoLinks
                    .filter((l) => l.sourcePath === '*' || l.sourcePath === pathname)
                    .map((l) => (
                      <li key={l.id}>
                        <Link
                          to={l.targetPath}
                          className="inline-flex items-center min-h-[44px] text-body-md text-on-surface-variant hover:text-primary transition-colors"
                        >
                          {l.label}
                        </Link>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {footerChannels.length > 0 && (
              <div className="md:col-span-5 flex flex-col gap-3">
                <h3 className="font-title text-title-md text-pearl">راه‌های ارتباطی</h3>
                <div className="flex flex-wrap gap-2">
                  {footerChannels.map((ch) => (
                    <a
                      key={ch.key}
                      href={ch.href}
                      target={ch.href.startsWith('mailto:') ? undefined : '_blank'}
                      rel={ch.href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                      className="ay-footer-chip"
                    >
                      <PlatformLogo platform={ch.platform} size="xs" />
                      <span>{ch.label}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-6 flex flex-col md:flex-row items-center justify-between gap-gutter-sm text-on-surface-variant">
            <span className="font-label text-label-md">
              {appearance.footerCopyright || '© ۱۴۰۵ تمامی حقوق برای پلتفرم آرایشگاه‌یار محفوظ است.'}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-3 font-label text-label-sm">
              <Link to="/terms" className="inline-flex items-center min-h-[44px] px-1 hover:text-primary transition-colors">
                شرایط استفاده
              </Link>
              <span>•</span>
              <Link to="/privacy" className="inline-flex items-center min-h-[44px] px-1 hover:text-primary transition-colors">
                حریم خصوصی
              </Link>
              <span>•</span>
              <Link to="/legal/cookies" className="inline-flex items-center min-h-[44px] px-1 hover:text-primary transition-colors">
                سیاست کوکی‌ها
              </Link>
              <span>•</span>
              <Link to="/legal/payment" className="inline-flex items-center min-h-[44px] px-1 hover:text-primary transition-colors">
                قوانین پرداخت
              </Link>
              <span>•</span>
              <button
                type="button"
                onClick={reopenConsentGate}
                className="inline-flex items-center min-h-[44px] px-1 text-primary hover:underline"
              >
                تنظیمات کوکی
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Shortcut Bar */}
      {!hideMobileBar && (
        <nav
          aria-label="دسترسی سریع موبایل"
          className={`ay-bottom-bar ay-mobile-dock lg:hidden fixed z-40 ${chromeHidden ? 'ay-dock-hidden' : ''}`}
        >
          <div className="ay-mobile-dock-inner grid grid-cols-5">
            <Link
              to="/"
              aria-label="خانه"
              aria-current={pathname === '/' ? 'page' : undefined}
              className={`ay-bottom-link flex flex-col items-center justify-center gap-0.5 ${
                pathname === '/' ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <HeaderIcon name="home" className="w-6 h-6" />
              <span className="sr-only">خانه</span>
            </Link>
            <Link
              to="/salons"
              aria-label="آرایشگاه‌ها"
              aria-current={(pathname === '/salons' || pathname.startsWith('/salons/') || pathname.startsWith('/salon/')) ? 'page' : undefined}
              className={`ay-bottom-link flex flex-col items-center justify-center gap-0.5 ${
                (pathname === '/salons' || pathname.startsWith('/salons/') || pathname.startsWith('/salon/')) ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <HeaderIcon name="store" className="w-6 h-6" />
              <span className="sr-only">آرایشگاه‌ها</span>
            </Link>
            <Link
              to={storeEnabled ? '/store' : '/booking'}
              aria-label={storeEnabled ? 'فروشگاه' : 'رزرو نوبت'}
              aria-current={(storeEnabled ? pathname.startsWith('/store') || pathname.startsWith('/product') : pathname.startsWith('/booking')) ? 'page' : undefined}
              className={`ay-bottom-link flex flex-col items-center justify-center gap-0.5 ${
                (storeEnabled
                  ? pathname.startsWith('/store') || pathname.startsWith('/product')
                  : pathname.startsWith('/booking'))
                  ? 'text-primary'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
<HeaderIcon name={storeEnabled ? 'bag' : 'calendar'} className="w-6 h-6" />
              <span className="sr-only">{storeEnabled ? 'فروشگاه' : 'رزرو'}</span>
            </Link>
            <Link
              to="/booking"
              aria-label="رزرو نوبت"
              aria-current={pathname.startsWith('/booking') ? 'page' : undefined}
              className={`ay-bottom-link flex flex-col items-center justify-center gap-0.5 ${
                pathname.startsWith('/booking') ? 'text-primary' : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <HeaderIcon name="calendar" className="w-6 h-6" />
              <span className="sr-only">رزرو نوبت</span>
            </Link>
            <Link
              to={authUser ? '/account' : '/login'}
              aria-label={authUser ? 'حساب کاربری' : 'ورود به حساب'}
              aria-current={(pathname.startsWith('/login') || pathname.startsWith('/register') || pathname.startsWith('/signup') || pathname.startsWith('/signin') || pathname.startsWith('/account') || pathname.startsWith('/auth') || pathname.startsWith('/forgot-password') || pathname.startsWith('/reset-password')) ? 'page' : undefined}
              className={`ay-bottom-link flex flex-col items-center justify-center gap-0.5 ${
                pathname.startsWith('/login') ||
                pathname.startsWith('/register') ||
                pathname.startsWith('/signup') ||
                pathname.startsWith('/signin') ||
                pathname.startsWith('/account') || pathname.startsWith('/auth') || pathname.startsWith('/forgot-password') || pathname.startsWith('/reset-password')
                  ? 'text-primary'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <HeaderIcon name="person" className="w-6 h-6" />
              <span className="sr-only">{authUser ? 'حساب' : 'ورود'}</span>
            </Link>
          </div>
        </nav>
      )}

      {storeEnabled && cartReminderShow && !cartDrawerOpen && !cartReminderDismissed && cart.items.length > 0 && (
        <div role="status" className="ay-details-panel fixed z-40 inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px] rounded-3xl border border-primary/45 bg-surface-container-high/95 backdrop-blur-md shadow-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-primary text-[26px] shrink-0" aria-hidden="true">shopping_bag</span>
            <div className="min-w-0 flex-1">
              <p className="font-title text-title-md text-pearl">خریدتان نیمه‌کاره مانده است</p>
              <p className="font-body text-body-sm text-on-surface-variant leading-6">
                قبلاً {cart.items.slice(0, 2).map((item) => `${item.name} (${toFaDigits(item.quantity)} عدد)`).join(' و ')}{cart.items.length > 2 ? ` و ${toFaDigits(cart.items.length - 2)} کالای دیگر` : ''} را انتخاب کردید و خرید را کامل نکردید. سبدتان همان‌طور مانده است.
              </p>
              {cart.totalAmount > 0 && <p className="font-label text-label-md text-primary tabular-nums">مبلغ سبد: {formatToman(cart.totalAmount)}</p>}
            </div>
            <button type="button" aria-label="بستن یادآوری سبد خرید" onClick={() => setCartReminderDismissed(true)} className="w-10 h-10 shrink-0 rounded-full border border-outline-variant text-on-surface-variant flex items-center justify-center">
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">close</span>
            </button>
          </div>
          <button type="button" onClick={() => { setCartReminderDismissed(true); openCartDrawer(); }} className="btn-cta-primary ay-cart-cta w-full min-h-[50px] rounded-2xl font-label text-label-md flex items-center justify-center gap-2">
            <span className="material-symbols-outlined ay-cart-icon text-[20px]" aria-hidden="true">shopping_bag</span>
            <span>ادامه خرید و تکمیل سفارش</span>
          </button>
        </div>
      )}
      <SupportFab docked={!hideMobileBar} hidden={chromeHidden} />
      {cartEverOpened && (
        <Suspense fallback={null}><CartDrawer /></Suspense>
      )}
      {navEverOpened && (
        <Suspense fallback={null}><NavSheetModal /></Suspense>
      )}
      <CookieConsentGate />
      {legalEverOpened && (
        <Suspense fallback={null}><LegalPolicyModal /></Suspense>
      )}
      {searchOpen && (
        <Suspense fallback={null}>
          <GlobalSearch variant="bar" autoOpen onClose={() => setSearchOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
