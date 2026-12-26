/**
 * Fly a blue/gold cart icon between the clicked button and header cart.
 *
 * The clone is created synchronously in the tap handler and moved with
 * requestAnimationFrame. The previous version waited a frame before
 * creating anything and then relied on WAAPI; on phones that left the
 * return flight easy to lose to a rapid second tap, scroll, or a browser
 * dropping the animation. Here the return clone exists immediately, its
 * landing point is re-measured while the icon slot re-opens beside the
 * label, and every failure path resolves quietly.
 */
import { cartFlight, cartFlightPoint } from './animationMath';

let activeFlyer: HTMLElement | null = null;
let activeFrame = 0;
let activeResolve: (() => void) | null = null;
let activeIcon: HTMLElement | null = null;
let pulseTimer = 0;
let flightToken = 0;

function restoreIcon(icon: HTMLElement | null) {
  if (!icon) return;
  icon.style.transition = '';
  icon.style.transform = '';
  icon.style.opacity = '';
}

function cancelActiveFlight() {
  if (activeFrame) cancelAnimationFrame(activeFrame);
  activeFrame = 0;
  activeFlyer?.remove();
  activeFlyer = null;
  restoreIcon(activeIcon);
  activeIcon = null;
  const resolve = activeResolve;
  activeResolve = null;
  resolve?.();
}

function visibleHeaderCart(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target="header"]'))
    .find((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }) ?? null;
}

function centerOf(rect: { left: number; top: number; width: number; height: number }) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function landingPoint(source: HTMLElement, icon: HTMLElement) {
  const iconRect = icon.getBoundingClientRect();
  if (iconRect.width >= 8 && iconRect.height >= 8) return centerOf(iconRect);
  const sourceRect = source.getBoundingClientRect();
  const labelRect = source.querySelector<HTMLElement>('.ay-add-cart-label')?.getBoundingClientRect();
  const slotSize = Math.min(36, Math.max(26, iconRect.height || 30));
  if (labelRect && labelRect.width > 0) {
    // RTL: the icon sits to the right of the centred label.
    return {
      x: sourceRect.left + sourceRect.width / 2 + (labelRect.width + 7) / 2,
      y: sourceRect.top + sourceRect.height / 2,
    };
  }
  return { x: sourceRect.left + sourceRect.width / 2 + slotSize / 2, y: sourceRect.top + sourceRect.height / 2 };
}

export function flyCartIconToHeader(
  source: HTMLElement | null,
  direction: 'add' | 'remove' = 'add',
): Promise<void> {
  if (!source || typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve();
  }
  const target = visibleHeaderCart();
  if (!target) return Promise.resolve();

  cancelActiveFlight();
  const token = ++flightToken;
  const icon = source.querySelector<HTMLElement>('[data-cart-icon]') ?? source;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // One fixed duration on every device: phone and desktop flights
  // both last exactly 1.5 seconds (reduced motion only fades).

  const sourcePoint = () => landingPoint(source, icon);
  const targetPoint = () => centerOf(target.getBoundingClientRect());
  let start = direction === 'add' ? sourcePoint() : targetPoint();
  let end = direction === 'add' ? targetPoint() : sourcePoint();
  const plan = cartFlight(
    { width: window.innerWidth || 390, height: window.innerHeight || 700 },
    { left: start.x - 15, top: start.y - 15, width: 30, height: 30 },
    { left: end.x - 15, top: end.y - 15, width: 30, height: 30 },
  );
  const control = { x: plan.midX, y: plan.liftY };
  const duration = plan.duration;

  const flyer = document.createElement('div');
  flyer.className = direction === 'add' ? 'ay-fly-cart' : 'ay-fly-cart ay-fly-cart-return';
  flyer.setAttribute('aria-hidden', 'true');
  flyer.dataset.direction = direction;
  const size = plan.size;
  flyer.style.cssText = [
    'position:fixed', 'left:0', 'top:0', 'z-index:2147483000',
    `width:${size}px`, `height:${size}px`,
    'border-radius:999px', 'display:grid', 'place-items:center',
    'pointer-events:none', 'color:#ffffff', 'opacity:0.01',
    `transform:translate3d(${start.x}px,${start.y}px,0) translate(-50%,-50%) scale(.72)`,
    'background:linear-gradient(135deg,#1e2a44,#162038)',
    'border:1px solid rgba(25,230,230,.35)',
    'box-shadow:0 10px 24px -12px rgba(13,125,140,.85)',
    'will-change:transform,opacity',
  ].join(';');
  // The flying icon is the shopping-bag icon from beside the button.
  flyer.innerHTML =
    '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5.5 8h13l-1.05 11.1a1.8 1.8 0 0 1-1.79 1.65H8.34a1.8 1.8 0 0 1-1.79-1.65L5.5 8Z" fill="currentColor" fill-opacity="0.16"/>' +
    '<path d="M8.8 10.2V6.9a3.2 3.2 0 0 1 6.4 0v3.3"/></svg>';
  document.body.appendChild(flyer);
  activeFlyer = flyer;
  activeIcon = icon;

  // The real icon lifts away on add and stays hidden on remove until the
  // clone lands, then drops back beside the label.
  icon.style.transition = 'none';
  icon.style.opacity = '0';
  icon.style.transform = direction === 'add' ? 'translateY(-24px) scale(1.1)' : 'translateY(-18px) scale(.92)';

  return new Promise<void>((resolve) => {
    activeResolve = resolve;
    let startedAt: number | null = null;
    let iconRestored = false;

    const finish = () => {
      if (token !== flightToken) return;
      activeFrame = 0;
      flyer.remove();
      if (activeFlyer === flyer) activeFlyer = null;
      restoreIcon(icon);
      if (activeIcon === icon) activeIcon = null;
      if (activeResolve === resolve) activeResolve = null;
      const pulseEl = direction === 'add' ? target : source;
      pulseEl.classList.remove('ay-cart-target-pulse');
      void pulseEl.offsetWidth;
      pulseEl.classList.add('ay-cart-target-pulse');
      window.clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => pulseEl.classList.remove('ay-cart-target-pulse'), 720);
      resolve();
    };

    const frame = (now: number) => {
      if (token !== flightToken) return;
      // Start the clock on the first painted frame so the visible
      // flight is a full 1.5s at any refresh rate, phone or desktop.
      if (startedAt === null) startedAt = now;
      const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));

      // Re-measure while it still matters: the slot re-opens and the
      // label changes on remove, and the sticky header can move on scroll.
      if (progress < 0.78) {
        if (direction === 'remove') end = sourcePoint();
        else end = targetPoint();
      }
      if (progress < 0.12) {
        start = direction === 'add' ? start : targetPoint();
      }

      // Sine ease-in-out: gentle ends without the cubic curve's
      // three-times-average mid-flight rush that made desktop feel
      // much faster than mobile over the same 1.5 seconds.
      const eased = reducedMotion
        ? progress
        : -(Math.cos(Math.PI * progress) - 1) / 2;
      const point = reducedMotion
        ? { x: start.x + (end.x - start.x) * eased, y: start.y + (end.y - start.y) * eased }
        : cartFlightPoint(eased, start, control, end);
      const scale = reducedMotion
        ? 0.9
        : progress < 0.22
          ? 0.72 + (plan.peakScale - 0.72) * (progress / 0.22)
          : progress > 0.84
            ? plan.peakScale + (0.58 - plan.peakScale) * ((progress - 0.84) / 0.16)
            : plan.peakScale;
      const opacity = reducedMotion
        ? Math.sin(Math.PI * progress)
        : progress < 0.12
          ? progress / 0.12
          : progress > 0.9
            ? Math.max(0, (1 - progress) / 0.1)
            : 1;
      const rotate = reducedMotion ? 0 : (direction === 'add' ? -7 : 7) * Math.sin(Math.PI * progress);
      flyer.style.opacity = String(opacity);
      flyer.style.transform =
        `translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%) scale(${scale}) rotate(${rotate}deg)`;

      if (direction === 'remove' && !iconRestored && progress >= 0.86) {
        iconRestored = true;
        icon.style.transition = 'transform 240ms cubic-bezier(.22,1,.36,1), opacity 200ms ease';
        icon.style.transform = 'translateY(0) scale(1)';
        icon.style.opacity = '1';
      }

      if (progress >= 1) finish();
      else activeFrame = requestAnimationFrame(frame);
    };

    activeFrame = requestAnimationFrame(frame);
    // If the browser suspends rAF (tab/app switch), never leave the
    // direction state or a stranded clone behind.
    window.setTimeout(() => {
      if (token === flightToken && activeFlyer === flyer) finish();
    }, duration + 500);
  });
}
