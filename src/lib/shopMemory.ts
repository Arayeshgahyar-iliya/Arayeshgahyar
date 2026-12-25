import type { CartState } from './api';

const FAVORITES_KEY = 'ay-favorite-products-v1';
const CART_KEY = 'ay-cart-snapshot-v1';

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function loadFavoriteIds(): string[] {
  const value = readJson(FAVORITES_KEY);
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string').slice(0, 200) : [];
}

export function saveFavoriteIds(ids: string[]): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify([...new Set(ids)].slice(0, 200)));
  } catch {
    // Private mode / full storage: the server copy still works for members.
  }
}

export interface CartSnapshot {
  cart: CartState;
  savedAt: number;
}

export function loadCartSnapshot(): CartSnapshot | null {
  const value = readJson(CART_KEY) as Partial<CartSnapshot> | null;
  const cart = value?.cart;
  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) return null;
  const items = cart.items.filter(
    (item) =>
      item &&
      typeof item.productId === 'string' &&
      typeof item.name === 'string' &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0,
  );
  if (items.length === 0) return null;
  return {
    savedAt: Number.isFinite(value?.savedAt) ? Number(value?.savedAt) : 0,
    cart: {
      items,
      subtotal: Number(cart.subtotal) || 0,
      shippingFee: Number(cart.shippingFee) || 0,
      discountAmount: Number(cart.discountAmount) || 0,
      totalAmount: Number(cart.totalAmount) || 0,
      deliveryMethod: cart.deliveryMethod === 'salon_pickup' ? 'salon_pickup' : 'city_courier',
      deliveryAddress: String(cart.deliveryAddress || ''),
    },
  };
}

export function saveCartSnapshot(cart: CartState): number {
  const savedAt = Date.now();
  try {
    if (cart.items.length === 0) window.localStorage.removeItem(CART_KEY);
    else window.localStorage.setItem(CART_KEY, JSON.stringify({ cart, savedAt }));
  } catch {
    // Storage is a convenience copy; the server cart remains authoritative.
  }
  return savedAt;
}
