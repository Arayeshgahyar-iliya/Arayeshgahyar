import { useCallback, useRef, useState } from 'react';
import type { CartState } from './api';
import { flyCartIconToHeader } from './flyToCart';

export interface CartToggleProduct {
  id: string;
  dbId?: string;
  slug?: string;
}

interface CartToggleOptions {
  cart: CartState;
  addToCart: (productId: string, quantity?: number) => Promise<void>;
  updateCartQty: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  openCartDrawer?: () => void;
  onError?: (message: string) => void;
}

const keyOf = (product: CartToggleProduct) => product.dbId || product.id;

/** Pure toggle decision, unit-tested: second tap decrements by one. */
export function nextCartToggle(current: number, amount = 1, openDrawerAfter = false) {
  const removing = !openDrawerAfter && current > 0;
  return {
    removing,
    target: removing ? Math.max(0, current - 1) : current + Math.max(1, amount),
  };
}

/**
 * One cart-toggle logic for every product surface.
 *
 * The displayed quantity flips on the click itself and the button stays
 * usable during the 1.5s flight, so a second tap really decrements.
 * Server writes for the same product are queued in click order; rapid
 * add/remove/add can never race or keep adding by accident.
 */
export function useCartToggle({ cart, addToCart, updateCartQty, removeFromCart, openCartDrawer, onError }: CartToggleOptions) {
  const [optimisticQty, setOptimisticQty] = useState<Record<string, number>>({});
  const [directions, setDirections] = useState<Record<string, 'add' | 'remove'>>({});
  const [busyKeys, setBusyKeys] = useState<Record<string, number>>({});
  const optimisticRef = useRef<Record<string, number>>({});
  const queueRef = useRef<Record<string, Promise<void>>>({});
  const generationRef = useRef<Record<string, number>>({});
  const cartRef = useRef(cart);
  cartRef.current = cart;

  const serverQtyOf = useCallback((product: CartToggleProduct) => {
    const key = keyOf(product);
    return cartRef.current.items.find(
      (item) => item.productId === key || item.productId === product.id || (product.slug && item.slug === product.slug),
    )?.quantity ?? 0;
  }, []);

  const qtyOf = useCallback((product: CartToggleProduct) => {
    const key = keyOf(product);
    return optimisticRef.current[key] ?? optimisticQty[key] ?? serverQtyOf(product);
  }, [optimisticQty, serverQtyOf]);

  const toggle = useCallback(async (
    product: CartToggleProduct,
    source: HTMLElement | null = null,
    amount = 1,
    openDrawerAfter = false,
  ) => {
    const key = keyOf(product);
    const current = optimisticRef.current[key] ?? serverQtyOf(product);
    const { removing, target } = nextCartToggle(current, amount, openDrawerAfter);
    const generation = (generationRef.current[key] ?? 0) + 1;
    generationRef.current[key] = generation;

    optimisticRef.current = { ...optimisticRef.current, [key]: target };
    setOptimisticQty(optimisticRef.current);
    setDirections((prev) => ({ ...prev, [key]: removing ? 'remove' : 'add' }));
    setBusyKeys((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));

    // Animation is decoration: start now, never lock the button for it.
    const animationPromise = openDrawerAfter
      ? Promise.resolve()
      : flyCartIconToHeader(source, removing ? 'remove' : 'add');
    const clearDirection = () => {
      if (generationRef.current[key] !== generation) return;
      setDirections((prev) => {
        if (!(key in prev)) return prev;
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    };
    if (removing) {
      // Keep the slot open (icon hidden by the flight) until the flyer
      // actually lands beside the label; clearing on the fast server
      // reply made the icon pop in early and broke the return.
      void animationPromise.then(clearDirection, clearDirection);
    } else if (!openDrawerAfter) {
      // The icon has lifted away by now; collapse its slot.
      window.setTimeout(clearDirection, 560);
    } else {
      clearDirection();
    }

    const previous = queueRef.current[key] ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(async () => {
      try {
        if (removing) {
          if (target > 0) await updateCartQty(key, target);
          else await removeFromCart(key);
        } else {
          await addToCart(key, Math.max(1, amount));
          if (openDrawerAfter) openCartDrawer?.();
        }
      } catch (err) {
        if (generationRef.current[key] === generation) {
          const next = { ...optimisticRef.current };
          delete next[key];
          optimisticRef.current = next;
          setOptimisticQty(next);
          onError?.(err instanceof Error ? err.message : 'به‌روزرسانی سبد ناموفق بود؛ دوباره تلاش کنید.');
        }
        throw err;
      } finally {
        setBusyKeys((prev) => {
          const next = { ...prev };
          const left = (next[key] ?? 1) - 1;
          if (left > 0) next[key] = left;
          else delete next[key];
          return next;
        });
        if (generationRef.current[key] === generation) {
          const next = { ...optimisticRef.current };
          delete next[key];
          optimisticRef.current = next;
          setOptimisticQty(next);
        }
      }
    });
    queueRef.current[key] = run;
    await run.catch(() => undefined);
  }, [addToCart, onError, openCartDrawer, removeFromCart, serverQtyOf, updateCartQty]);

  return {
    qtyOf,
    toggle,
    directionOf: (product: CartToggleProduct) => directions[keyOf(product)] ?? null,
    busyOf: (product: CartToggleProduct) => (busyKeys[keyOf(product)] ?? 0) > 0,
  };
}
