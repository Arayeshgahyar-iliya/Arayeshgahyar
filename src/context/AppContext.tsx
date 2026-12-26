import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SHIRAZ_NEIGHBORHOOD_COORDS, DEFAULT_SHIRAZ_COORDS } from '../data/shirazCoords';
import { CURRENT_POLICY_VERSION, type LegalTabId } from '../lib/legalMeta';
import { SHIRAZ_NEIGHBORHOODS, STORE_CATEGORIES, type Product, type Salon } from '../data/mockData';
import {
  apiFetch,
  type AuthUser,
  type BotProtectionPayload,
  type CartState,
  type CookieConsentState,
  type DeliveryMethod,
  type IntegrationItem,
  type NeighborhoodItem,
  type NotificationItem,
  type ProductCategoryItem,
  type SecurityConfig,
  type SiteAppearanceConfig,
  type SiteSettings,
} from '../lib/api';
import { DEFAULT_THEME_COLORS, applyThemeColors, mergeThemeColors } from '../lib/themeColors';
import { loadCartSnapshot, saveCartSnapshot } from '../lib/shopMemory';

export interface NavigationTarget {
  salon: string;
  address: string;
  lat: number;
  lng: number;
}

export const DEFAULT_SITE_APPEARANCE: SiteAppearanceConfig = {
  buttonThemePreset: 'luxury_gold',
  themeColors: {
    dark: { ...DEFAULT_THEME_COLORS.dark },
    light: { ...DEFAULT_THEME_COLORS.light },
  },
  showAmbientGlow: true,
  glowColor: '#f0d680',
  announcementBarColor: '#f0d680',
  glowIntensity: 55,
  glowSize: 520,
  hideSiteLogo: false,
  brandTagline: 'نوبت‌دهی تخصصی شیراز',
  heroEyebrow: '',
  heroTitle: 'رزرو آرایشگاه‌های تأییدشده شیراز در یک لحظه',
  heroSubtitle: 'قیمت شفاف، نوبت آنلاین، بدون تماس تلفنی.',
  heroPrimaryCtaLabel: 'رزرو آنلاین نوبت',
  heroSecondaryCtaLabel: 'مشاهده آرایشگاه‌ها',
  showHeroQuickSearch: true,
  showHeroFeaturedCard: true,
  showQuickLaunchers: false,
  showShowcaseTabs: true,
  showTestimonials: false,
  storeHeroTitle: 'فروشگاه تخصصی محصولات مراقبتی و اصلاح',
  storeHeroSubtitle: 'محصول اصل، قیمت شفاف، پرداخت در ربات تلگرام.',
  storeTelegramPaymentLabel: 'پرداخت محصول در ربات تلگرام',
  footerDescription: 'رزرو آنلاین آرایشگاه‌های تأییدشده شیراز و فروشگاه محصولات مراقبتی.',
  footerCopyright: '© ۱۴۰۵ آرایشگاه‌یار — تمامی حقوق محفوظ است.',
  showSupportTelegram: true,
  showStoreBot: true,
  showInstagram: true,
  showBale: true,
  showEitaa: true,
  showRubika: true,
  testimonials: [
    {
      id: 't-1',
      author: 'امیرحسین مرادی',
      neighborhood: 'معالی‌آباد',
      text: 'ساعت نوبتم دقیقاً سر وقت انجام شد و تعرفه‌ها هم هیچ تفاوتی با قیمت داخل سایت نداشت.',
    },
    {
      id: 't-2',
      author: 'سینا قاسمی',
      neighborhood: 'فرهنگ‌شهر',
      text: 'رزرو آنلاین با استادکار دلخواه خیلی راحت بود و محصول مراقبتی رو هم با پیک تحویل گرفتم.',
    },
    {
      id: 't-3',
      author: 'پویا زارع',
      neighborhood: 'ستارخان',
      text: 'نشان تأیید آرایشگاه‌یار خیال آدم رو بابت بهداشت ابزار و اصالت سالن راحت می‌کنه.',
    },
  ],
};

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  platformName: 'آرایشگاه‌یار (ARAYESHGAHYAR)',
  cityLabel: 'شروع فعالیت از شهر شیراز',
  siteLogoUrl: '',
  supportTelegram: 'https://t.me/arayeshgahyar',
  storeBotHandle: 'https://t.me/ArayeshgahyarStoreBot',
  supportEmail: 'arayeshgahyar@atomicmail.io',
  instagramHandle: 'https://instagram.com/arayeshgahyar',
  baleHandle: 'https://ble.ir/arayeshgahyar',
  eitaaHandle: 'https://eitaa.com/arayeshgahyar',
  rubikaHandle: 'https://rubika.ir/arayeshgahyar',
  freeRegistrationActive: true,
  womenSectionNotice: 'نسخه اول آرایشگاه‌یار ویژه آرایشگاه‌های مردانه فعال است؛ بخش آرایشگاه‌های زنانه به‌زودی فعال می‌شود.',
  announcementText: 'ثبت آرایشگاه در دوره راه‌اندازی شیراز کاملاً رایگان است.',
  showAnnouncement: true,
  defaultCommissionRate: 12,
  maintenanceMode: false,
  maintenanceMessage: 'این بخش موقتاً در حال به‌روزرسانی است؛ لطفاً دقایقی دیگر دوباره مراجعه کنید.',
  pageStates: {},
  appearance: DEFAULT_SITE_APPEARANCE,
};

const EMPTY_CART: CartState = {
  items: [],
  subtotal: 0,
  shippingFee: 0,
  discountAmount: 0,
  totalAmount: 0,
  deliveryMethod: 'city_courier',
  deliveryAddress: '',
};

const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  mode: 'turnstile',
  turnstileSiteKey: '0x4AAAAAAGyij5MlJMhNwZa6',
  policyVersion: CURRENT_POLICY_VERSION,
  onlinePaymentEnabled: false,
};

const DEFAULT_NEIGHBORHOODS: NeighborhoodItem[] = SHIRAZ_NEIGHBORHOODS.map((name, idx) => {
  const coords = SHIRAZ_NEIGHBORHOOD_COORDS[name] || DEFAULT_SHIRAZ_COORDS;
  return {
    id: `default-nh-${idx + 1}`,
    name,
    lat: coords[0],
    lng: coords[1],
    sortOrder: (idx + 1) * 10,
    isActive: true,
  };
});

const CONSENT_STORAGE_KEY = 'ay_cookie_consent_v1';

const ANNOUNCEMENT_CACHE_KEY = 'arayeshgahyar-announcement';

/** Last-known announcement bar, painted on first render so bootstrap
 * cannot push the page down (CLS) when the owner toggles it. */
function loadCachedAnnouncement(): { showAnnouncement: boolean; announcementText: string } | null {
  try {
    const raw = window.localStorage.getItem(ANNOUNCEMENT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.showAnnouncement !== 'boolean') return null;
    return {
      showAnnouncement: parsed.showAnnouncement,
      announcementText: String(parsed.announcementText || '').slice(0, 300),
    };
  } catch {
    return null;
  }
}

function loadStoredConsent(): CookieConsentState | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (
      parsed.accepted === true &&
      parsed.policyVersion === CURRENT_POLICY_VERSION
    ) {
      return {
        accepted: true,
        policyVersion: parsed.policyVersion,
        cookiesEssential: true,
        cookiesPreferences: parsed.cookiesPreferences !== false,
        acceptedAt: String(parsed.acceptedAt || ''),
      };
    }
    return null;
  } catch {
    return null;
  }
}

interface BootstrapResponse {
  siteSettings: SiteSettings | null;
  featureFlags: Record<string, boolean>;
  integrations: IntegrationItem[];
  salons: Salon[];
  products: Product[];
  neighborhoods?: NeighborhoodItem[];
  productCategories?: ProductCategoryItem[];
  security?: SecurityConfig;
}

interface MeResponse {
  user: AuthUser | null;
  needsOwnerSetup?: boolean;
  featureFlags?: Record<string, boolean>;
  security?: SecurityConfig;
}

interface AppContextValue {
  salons: Salon[];
  products: Product[];
  productCategories: ProductCategoryItem[];
  neighborhoods: NeighborhoodItem[];
  neighborhoodOptions: string[];
  neighborhoodCoords: Record<string, [number, number]>;
  siteSettings: SiteSettings;
  featureFlags: Record<string, boolean>;
  integrations: IntegrationItem[];
  bootstrapLoading: boolean;
  bootstrapError: string | null;
  refreshBootstrap: () => Promise<void>;

  authUser: AuthUser | null;
  authLoading: boolean;
  needsOwnerSetup: boolean;
  refreshAuth: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  logout: () => Promise<void>;

  cart: CartState;
  cartSavedAt: number;
  cartDrawerOpen: boolean;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  refreshCart: () => Promise<void>;
  addToCart: (productId: string, quantity?: number) => Promise<void>;
  updateCartQty: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  checkoutCart: (
    payload: {
      customerName: string;
      customerPhone: string;
      customerEmail?: string;
      deliveryMethod: DeliveryMethod;
      deliveryAddress: string;
      deliveryProvince?: string;
      deliveryCity?: string;
      deliveryPostalCode?: string;
      productId?: string;
      quantity?: number;
      discountCode?: string;
    } & BotProtectionPayload
  ) => Promise<{
    orderCode: string;
    orderCodes: string[];
    groupCode: string;
    groupId?: string;
    telegramStartPayload?: string | null;
    totalAmount: number;
    discountAmount?: number;
    discountCode?: string | null;
    paymentMode: string;
  }>;

  notifications: NotificationItem[];
  unreadNotificationCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  navTarget: NavigationTarget | null;
  openNavigation: (target: NavigationTarget) => void;
  closeNavigation: () => void;

  securityConfig: SecurityConfig;
  cookieConsent: CookieConsentState | null;
  consentGateOpen: boolean;
  reopenConsentGate: () => void;
  saveCookieConsent: (options: { cookiesPreferences: boolean; syncServer?: boolean }) => Promise<void>;
  legalModalTab: LegalTabId | null;
  openLegalModal: (tab?: LegalTabId) => void;
  closeLegalModal: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [salons, setSalons] = useState<Salon[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCategories, setProductCategories] = useState<ProductCategoryItem[]>(() =>
    STORE_CATEGORIES.map((c, idx) => ({
      id: `default-cat-${idx + 1}`,
      name: c.id,
      shortLabel: c.shortLabel,
      sortOrder: (idx + 1) * 10,
      isActive: true,
      productCount: 0,
    }))
  );
  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodItem[]>(DEFAULT_NEIGHBORHOODS);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(() => {
    const cached = loadCachedAnnouncement();
    return cached ? { ...DEFAULT_SITE_SETTINGS, ...cached } : DEFAULT_SITE_SETTINGS;
  });
  const [featureFlags, setFeatureFlags] = useState<Record<string, boolean>>({
    store: true,
    reviews: true,
    guest_checkout: true,
    women_section: false,
  });
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [bootstrapLoading, setBootstrapLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false);

  const [cartSnapshot] = useState(loadCartSnapshot);
  const [cart, setCartState] = useState<CartState>(() => cartSnapshot?.cart ?? EMPTY_CART);
  const [cartSavedAt, setCartSavedAt] = useState<number>(() => cartSnapshot?.savedAt ?? 0);
  const cartRef = useRef(cart);
  const setCart = useCallback((next: CartState) => {
    cartRef.current = next;
    setCartState(next);
    setCartSavedAt(saveCartSnapshot(next));
  }, []);
  useEffect(() => { cartRef.current = cart; }, [cart]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [navTarget, setNavTarget] = useState<NavigationTarget | null>(null);

  const [securityConfig, setSecurityConfig] = useState<SecurityConfig>(DEFAULT_SECURITY_CONFIG);
  const [cookieConsent, setCookieConsent] = useState<CookieConsentState | null>(() => loadStoredConsent());
  const [consentGateOpen, setConsentGateOpen] = useState<boolean>(() => !loadStoredConsent());
  const [legalModalTab, setLegalModalTab] = useState<LegalTabId | null>(null);

  const refreshBootstrap = useCallback(async () => {
    try {
      setBootstrapError(null);
      const data = await apiFetch<BootstrapResponse>('/api/v1/bootstrap');
      setSalons(Array.isArray(data.salons) ? data.salons : []);
      setProducts(Array.isArray(data.products) ? data.products : []);
      if (Array.isArray(data.neighborhoods) && data.neighborhoods.length > 0) {
        // Persian alphabetical order in every dropdown, even for a
        // neighborhood added by hand later (server sorts too).
        setNeighborhoods([...data.neighborhoods].sort((a, b) => a.name.localeCompare(b.name, 'fa')));
      }
      if (Array.isArray(data.productCategories) && data.productCategories.length > 0) {
        setProductCategories(data.productCategories);
      }
      if (data.siteSettings) {
        try {
          window.localStorage.setItem(
            ANNOUNCEMENT_CACHE_KEY,
            JSON.stringify({
              showAnnouncement: Boolean(data.siteSettings.showAnnouncement),
              announcementText: String(data.siteSettings.announcementText || ''),
            })
          );
        } catch {
          // Cache is only a CLS optimization.
        }
        setSiteSettings({
          ...DEFAULT_SITE_SETTINGS,
          ...data.siteSettings,
          appearance: {
            ...DEFAULT_SITE_APPEARANCE,
            ...(data.siteSettings.appearance ?? {}),
            themeColors: mergeThemeColors(data.siteSettings.appearance?.themeColors),
          },
        });
      }
      if (data.featureFlags) {
        setFeatureFlags(data.featureFlags);
      }
      if (data.security) {
        setSecurityConfig(data.security);
      }
      setIntegrations(Array.isArray(data.integrations) ? data.integrations : []);
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات پلتفرم');
    } finally {
      setBootstrapLoading(false);
    }
  }, []);

  // Owner theme colors apply immediately site-wide and follow light/dark
  // switching (ThemeToggle flips html[data-theme]).
  useEffect(() => {
    // Wait for bootstrap so defaults do not overwrite the cached custom
    // colors index.html already painted.
    if (bootstrapLoading) return;
    const colors = mergeThemeColors(siteSettings.appearance.themeColors);
    applyThemeColors(colors);
    const observer = new MutationObserver(() => applyThemeColors(colors));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, [bootstrapLoading, siteSettings.appearance.themeColors]);

  const refreshCart = useCallback(async () => {
    try {
      const data = await apiFetch<CartState>('/api/v1/cart');
      if (data.items.length === 0) {
        // Abandoned cart: restore the remembered picks instead of
        // presenting an empty cart when the server session expired.
        const remembered = loadCartSnapshot();
        if (remembered) {
          let restored: CartState | null = null;
          for (const item of remembered.cart.items) {
            try {
              restored = await apiFetch<CartState>('/api/v1/cart/items', {
                method: 'POST',
                body: JSON.stringify({ productId: item.productId, quantity: item.quantity }),
              });
            } catch {
              // A sold-out/removed pick is skipped, the rest still return.
            }
          }
          if (restored && restored.items.length > 0) {
            setCart(restored);
            return;
          }
          setCartState(remembered.cart);
          return;
        }
      }
      setCart(data);
    } catch {
      // Keep the remembered cart on screen; a network hiccup must not
      // make a returning shopper think their picks were emptied.
    }
  }, [setCart]);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiFetch<{ notifications: NotificationItem[] }>('/api/v1/my/notifications');
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
    } catch {
      setNotifications([]);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const me = await apiFetch<MeResponse>('/api/v1/auth/me');
      setAuthUser(me.user);
      if (me.featureFlags) {
        setFeatureFlags(me.featureFlags);
      }
      if (me.security) {
        setSecurityConfig(me.security);
      }
      if (!me.user) {
        if (typeof me.needsOwnerSetup === 'boolean') {
          setNeedsOwnerSetup(me.needsOwnerSetup);
        } else {
          const status = await apiFetch<{ needsOwnerSetup: boolean }>('/api/v1/auth/bootstrap-status');
          setNeedsOwnerSetup(Boolean(status.needsOwnerSetup));
        }
        setNotifications([]);
        await refreshCart();
      } else {
        setNeedsOwnerSetup(false);
        await Promise.all([refreshNotifications(), refreshCart()]);
      }
    } catch {
      setAuthUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, [refreshCart, refreshNotifications]);

  useEffect(() => {
    void refreshBootstrap();
    void refreshAuth();
  }, [refreshBootstrap, refreshAuth]);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!authUser) return false;
      if (authUser.role === 'owner') return true;
      // Admins (even executive) never inherit owner rights via '*'.
      return authUser.role === 'admin' && authUser.permissions.includes(perm);
    },
    [authUser]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setAuthUser(null);
      setNotifications([]);
      await refreshCart();
      await refreshAuth();
    }
  }, [refreshAuth, refreshCart]);

  const openCartDrawer = useCallback(() => setCartDrawerOpen(true), []);
  const closeCartDrawer = useCallback(() => setCartDrawerOpen(false), []);

  const addToCart = useCallback(async (productId: string, quantity = 1) => {
    const updated = await apiFetch<CartState>('/api/v1/cart/items', {
      method: 'POST',
      body: JSON.stringify({ productId, quantity }),
    });
    setCart(updated);
  }, [setCart]);

  // Press-and-hold quantity: every step paints immediately (value, line
  // total, subtotal, shipping, header count) while server writes for the
  // same product coalesce into one in-flight PATCH carrying the latest
  // desired quantity — responses can never land out of order and holding
  // the button never floods the API.
  const cartQtyDesiredRef = useRef(new Map<string, number>());
  const cartQtySyncRef = useRef(new Map<string, Promise<void>>());
  const applyCartQty = useCallback((state: CartState, productId: string, quantity: number): CartState => {
    const items = state.items.map((item) =>
      item.productId === productId
        ? { ...item, quantity, lineTotal: item.unitPrice * quantity }
        : item,
    );
    const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
    const shippingFee =
      state.deliveryMethod === 'salon_pickup' || subtotal === 0 || subtotal >= 1_500_000 ? 0 : 150_000;
    return {
      ...state,
      items,
      subtotal,
      shippingFee,
      totalAmount: Math.max(0, subtotal + shippingFee - state.discountAmount),
    };
  }, []);

  const updateCartQty = useCallback((productId: string, quantity: number): Promise<void> => {
    const target = Math.max(1, Math.trunc(quantity) || 1);
    cartQtyDesiredRef.current.set(productId, target);
    setCart(applyCartQty(cartRef.current, productId, target));
    const existing = cartQtySyncRef.current.get(productId);
    if (existing) return existing;
    const run = (async () => {
      try {
        while (cartQtyDesiredRef.current.has(productId)) {
          const nextQty = cartQtyDesiredRef.current.get(productId)!;
          cartQtyDesiredRef.current.delete(productId);
          const updated = await apiFetch<CartState>(
            `/api/v1/cart/items/${encodeURIComponent(productId)}`,
            { method: 'PATCH', body: JSON.stringify({ quantity: nextQty }) },
          );
          const newer = cartQtyDesiredRef.current.get(productId);
          setCart(newer === undefined ? updated : applyCartQty(updated, productId, newer));
        }
      } catch (err) {
        cartQtyDesiredRef.current.delete(productId);
        await refreshCart();
        throw err;
      } finally {
        cartQtySyncRef.current.delete(productId);
      }
    })();
    cartQtySyncRef.current.set(productId, run);
    return run;
  }, [applyCartQty, refreshCart, setCart]);

  const removeFromCart = useCallback(async (productId: string) => {
    await cartQtySyncRef.current.get(productId)?.catch(() => undefined);
    const updated = await apiFetch<CartState>(`/api/v1/cart/items/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
    setCart(updated);
  }, [setCart]);

  const clearCart = useCallback(async () => {
    await Promise.allSettled([...cartQtySyncRef.current.values()]);
    const updated = await apiFetch<CartState>('/api/v1/cart', { method: 'DELETE' });
    setCart(updated);
  }, [setCart]);

  const checkoutInFlight = useRef<Promise<unknown> | null>(null);
  const checkoutKey = useRef<string | null>(null);
  const checkoutCart = useCallback(
    async (
      payload: {
        customerName: string;
        customerPhone: string;
        customerEmail?: string;
        deliveryMethod: DeliveryMethod;
        deliveryAddress: string;
        deliveryProvince?: string;
        deliveryCity?: string;
        deliveryPostalCode?: string;
        productId?: string;
        quantity?: number;
        discountCode?: string;
      } & BotProtectionPayload
    ) => {
      if (checkoutInFlight.current) return checkoutInFlight.current as never;
      await Promise.allSettled([...cartQtySyncRef.current.values()]);
      // One stable idempotency key for this attempt: a double click or a
      // retried request returns the same order instead of reserving twice.
      checkoutKey.current ??= globalThis.crypto?.randomUUID?.() ??
        `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const run = (async () => {
        const result = await apiFetch<{
          orderCode: string;
          orderCodes: string[];
          groupCode: string;
          groupId?: string;
          telegramStartPayload?: string | null;
          totalAmount: number;
          discountAmount?: number;
          discountCode?: string | null;
          paymentMode: string;
        }>('/api/v1/orders/checkout', {
          method: 'POST',
          body: JSON.stringify({ ...payload, idempotencyKey: checkoutKey.current, deviceId: (() => {
            try {
              let id = localStorage.getItem('ay-device-id');
              if (!id) { id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; localStorage.setItem('ay-device-id', id); }
              return id;
            } catch { return undefined; }
          })() }),
        });
        checkoutKey.current = null;
        setCart(EMPTY_CART);
        await Promise.all([refreshCart(), refreshBootstrap()]);
        return result;
      })();
      checkoutInFlight.current = run;
      try { return await run; } finally { checkoutInFlight.current = null; }
    },
    [refreshBootstrap, refreshCart, setCart]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    await apiFetch(`/api/v1/my/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, status: 'read', read_at: new Date().toISOString() } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiFetch('/api/v1/my/notifications/read-all', {
      method: 'POST',
    });
    const now = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.status === 'read' ? n : { ...n, status: 'read', read_at: now }))
    );
  }, []);

  const unreadNotificationCount = notifications.filter((n) => n.status !== 'read').length;

  const openNavigation = useCallback((target: NavigationTarget) => setNavTarget(target), []);
  const closeNavigation = useCallback(() => setNavTarget(null), []);

  const reopenConsentGate = useCallback(() => setConsentGateOpen(true), []);
  const openLegalModal = useCallback((tab: LegalTabId = 'terms') => setLegalModalTab(tab), []);
  const closeLegalModal = useCallback(() => setLegalModalTab(null), []);

  const saveCookieConsent = useCallback(
    async (options: { cookiesPreferences: boolean; syncServer?: boolean }) => {
      const nextState: CookieConsentState = {
        accepted: true,
        policyVersion: securityConfig.policyVersion || CURRENT_POLICY_VERSION,
        cookiesEssential: true,
        cookiesPreferences: options.cookiesPreferences,
        acceptedAt: new Date().toISOString(),
      };
      try {
        window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        // Ignore storage quota errors
      }
      setCookieConsent(nextState);
      setConsentGateOpen(false);

      if (options.syncServer !== false) {
        try {
          await apiFetch('/api/v1/legal/consent', {
            method: 'POST',
            body: JSON.stringify({
              acceptPolicies: true,
              cookiesPreferences: options.cookiesPreferences,
            }),
          });
        } catch {
          // Non-fatal if offline; login/register still enforces server-side consent
        }
      }
    },
    [securityConfig.policyVersion]
  );

  const neighborhoodOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const nh of neighborhoods) {
      if (nh.isActive !== false && nh.name && !seen.has(nh.name)) {
        seen.add(nh.name);
        list.push(nh.name);
      }
    }
    for (const s of salons) {
      const name = String(s.neighborhood || '').trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        list.push(name);
      }
    }
    return list.length > 0 ? list : [...SHIRAZ_NEIGHBORHOODS];
  }, [neighborhoods, salons]);

  const neighborhoodCoords = useMemo(() => {
    const map: Record<string, [number, number]> = { ...SHIRAZ_NEIGHBORHOOD_COORDS };
    for (const nh of neighborhoods) {
      if (nh.name && Number.isFinite(nh.lat) && Number.isFinite(nh.lng)) {
        map[nh.name] = [nh.lat, nh.lng];
      }
    }
    return map;
  }, [neighborhoods]);

  return (
    <AppContext.Provider
      value={{
        salons,
        products,
        productCategories,
        neighborhoods,
        neighborhoodOptions,
        neighborhoodCoords,
        siteSettings,
        featureFlags,
        integrations,
        bootstrapLoading,
        bootstrapError,
        refreshBootstrap,
        authUser,
        authLoading,
        needsOwnerSetup,
        refreshAuth,
        hasPermission,
        logout,
        cart,
        cartSavedAt,
        cartDrawerOpen,
        openCartDrawer,
        closeCartDrawer,
        refreshCart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        checkoutCart,
        notifications,
        unreadNotificationCount,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        navTarget,
        openNavigation,
        closeNavigation,
        securityConfig,
        cookieConsent,
        consentGateOpen,
        reopenConsentGate,
        saveCookieConsent,
        legalModalTab,
        openLegalModal,
        closeLegalModal,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
