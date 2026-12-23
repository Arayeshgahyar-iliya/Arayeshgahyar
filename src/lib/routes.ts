/**
 * Centralized route manifest and path builders for ArayeshgahYar.
 * Keeps public URLs consistent across navigation links and avoids hardcoding portal slugs.
 */

export const ROUTES = {
  home: '/',
  salons: '/salons',
  salonDetail: '/salon/:id',
  booking: '/booking',
  bookingWithSalon: '/booking/:salonId',
  store: '/store',
  miniapp: '/miniapp',
  productDetail: '/product/:id',
  verified: '/verified',
  articles: '/articles',
  articleDetail: '/articles/:slug',
  complaints: '/complaints',
  partnerRegister: '/partner-register',
  about: '/about',
  contact: '/contact',
  legal: '/legal',
  legalTab: '/legal/:tab',
  terms: '/terms',
  privacy: '/privacy',
  login: '/login',
  register: '/register',
  forgotPassword: '/forgot-password',
  account: '/account',
  claimSalon: '/claim',
  claimSalonWithCode: '/claim/:code',
} as const;

export const PORTAL_ROUTES = {
  owner: '/ay-console-9f4k',
  admin: '/ay-ops-7r2v',
  barber: '/ay-studio-4p8w',
} as const;

export function buildSalonsUrl(params?: { neighborhood?: string; service?: string }): string {
  const qs = new URLSearchParams();
  if (params?.neighborhood) qs.set('neighborhood', params.neighborhood);
  if (params?.service) qs.set('service', params.service);
  const query = qs.toString();
  return query ? `${ROUTES.salons}?${query}` : ROUTES.salons;
}

export function buildSalonDetailUrl(salonId: string): string {
  return `/salon/${encodeURIComponent(salonId)}`;
}

export function buildBookingUrl(
  salonId?: string,
  params?: { service?: string; barber?: string }
): string {
  const base = salonId ? `/booking/${encodeURIComponent(salonId)}` : ROUTES.booking;
  const qs = new URLSearchParams();
  if (params?.service) qs.set('service', params.service);
  if (params?.barber) qs.set('barber', params.barber);
  const query = qs.toString();
  return query ? `${base}?${query}` : base;
}

export function buildProductDetailUrl(productId: string): string {
  return `/product/${encodeURIComponent(productId)}`;
}

export function buildLegalUrl(tab?: 'terms' | 'privacy' | 'cookies' | 'payment'): string {
  return tab ? `${ROUTES.legal}/${encodeURIComponent(tab)}` : ROUTES.legal;
}

export function buildClaimSalonUrl(code?: string): string {
  return code ? `${ROUTES.claimSalon}/${encodeURIComponent(code)}` : ROUTES.claimSalon;
}
