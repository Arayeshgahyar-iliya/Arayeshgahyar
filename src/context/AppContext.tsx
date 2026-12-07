import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Product, Salon } from '../data/mockData';
import {
  apiFetch,
  type AuthUser,
  type CartState,
  type DeliveryMethod,
  type IntegrationItem,
  type NotificationItem,
  type SiteSettings,
} from '../lib/api';

export interface NavigationTarget {
  salon: string;
  address: string;
  lat: number;
  lng: number;
}

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  platformName: 'آرایشگاه‌یار (ARAYESHGAHYAR)',
  cityLabel: 'شروع فعالیت از شهر شیراز',
  supportTelegram: 'https://t.me/arayeshgahyar',
  storeBotHandle: 'https://t.me/ArayeshgahyarStoreBot',
  supportEmail: 'arayeshgahyar@gmail.com',
  instagramHandle: 'https://instagram.com/arayeshgahyar',
  baleHandle: 'https://ble.ir/arayeshgahyar',
  eitaaHandle: 'https://eitaa.com/arayeshgahyar',
  rubikaHandle: 'https://rubika.ir/arayeshgahyar',
  freeRegistrationActive: true,
  womenSectionNotice: 'بخش آرایشگاه‌های زنانه به‌زودی فعال می‌شود.',
  announcementText: 'ثبت آرایشگاه در دوره راه‌اندازی شیراز کاملاً رایگان است.',
  showAnnouncement: false,
  defaultCommissionRate: 12,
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

interface BootstrapResponse {
  siteSettings: SiteSettings | null;
  featureFlags: Record<string, boolean>;
  integrations: IntegrationItem[];
  salons: Salon[];
  products: Product[];
}

interface MeResponse {
  user: AuthUser | null;
  featureFlags?: Record<string, boolean>;
}

interface AppContextValue {
  salons: Salon[];
  products: Product[];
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
  cartDrawerOpen: boolean;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  refreshCart: () => Promise<void>;
  addToCart: (productId: string, quantity?: number) => Promise<void>;
  updateCartQty: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  checkoutCart: (payload: {
    customerName: string;
    customerPhone: string;
    deliveryMethod: DeliveryMethod;
    deliveryAddress: string;
    productId?: string;
    quantity?: number;
  }) => Promise<{
    orderCode: string;
    orderCodes: string[];
    groupCode: string;
    totalAmount: number;
    paymentMode: string;
  }>;

  notifications: NotificationItem[];
  unreadNotificationCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;

  navTarget: NavigationTarget | null;
  openNavigation: (target: NavigationTarget) => void;
  closeNavigation: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [salons, setSalons] = useState<Salon[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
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

  const [cart, setCart] = useState<CartState>(EMPTY_CART);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [navTarget, setNavTarget] = useState<NavigationTarget | null>(null);

  const refreshBootstrap = useCallback(async () => {
    try {
      setBootstrapError(null);
      const data = await apiFetch<BootstrapResponse>('/api/v1/bootstrap');
      setSalons(Array.isArray(data.salons) ? data.salons : []);
      setProducts(Array.isArray(data.products) ? data.products : []);
      if (data.siteSettings) {
        setSiteSettings(data.siteSettings);
      }
      if (data.featureFlags) {
        setFeatureFlags(data.featureFlags);
      }
      setIntegrations(Array.isArray(data.integrations) ? data.integrations : []);
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات پلتفرم');
    } finally {
      setBootstrapLoading(false);
    }
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const data = await apiFetch<CartState>('/api/v1/cart');
      setCart(data);
    } catch {
      setCart(EMPTY_CART);
    }
  }, []);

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
      if (!me.user) {
        const status = await apiFetch<{ needsOwnerSetup: boolean }>('/api/v1/auth/bootstrap-status');
        setNeedsOwnerSetup(Boolean(status.needsOwnerSetup));
        setNotifications([]);
      } else {
        setNeedsOwnerSetup(false);
        await refreshNotifications();
      }
      await refreshCart();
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
      return authUser.permissions.includes('*') || authUser.permissions.includes(perm);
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
  }, []);

  const updateCartQty = useCallback(async (productId: string, quantity: number) => {
    const updated = await apiFetch<CartState>(`/api/v1/cart/items/${encodeURIComponent(productId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
    setCart(updated);
  }, []);

  const removeFromCart = useCallback(async (productId: string) => {
    const updated = await apiFetch<CartState>(`/api/v1/cart/items/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
    setCart(updated);
  }, []);

  const checkoutCart = useCallback(
    async (payload: {
      customerName: string;
      customerPhone: string;
      deliveryMethod: DeliveryMethod;
      deliveryAddress: string;
      productId?: string;
      quantity?: number;
    }) => {
      const result = await apiFetch<{
        orderCode: string;
        orderCodes: string[];
        groupCode: string;
        totalAmount: number;
        paymentMode: string;
      }>('/api/v1/orders/checkout', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await Promise.all([refreshCart(), refreshBootstrap()]);
      return result;
    },
    [refreshBootstrap, refreshCart]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    await apiFetch(`/api/v1/my/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, status: 'read', read_at: new Date().toISOString() } : n))
    );
  }, []);

  const unreadNotificationCount = notifications.filter((n) => n.status !== 'read').length;

  const openNavigation = useCallback((target: NavigationTarget) => setNavTarget(target), []);
  const closeNavigation = useCallback(() => setNavTarget(null), []);

  return (
    <AppContext.Provider
      value={{
        salons,
        products,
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
        cartDrawerOpen,
        openCartDrawer,
        closeCartDrawer,
        refreshCart,
        addToCart,
        updateCartQty,
        removeFromCart,
        checkoutCart,
        notifications,
        unreadNotificationCount,
        refreshNotifications,
        markNotificationRead,
        navTarget,
        openNavigation,
        closeNavigation,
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
