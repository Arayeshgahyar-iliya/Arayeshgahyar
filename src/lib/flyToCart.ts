/**
 * Fly a blue/gold cart icon from the clicked add-to-cart button
 * into the header cart. Purely decorative: every failure path resolves
 * quietly so adding to the cart can never crash because of animation.
 */
import { cartFlight } from './animationMath';

let activeFlyer: HTMLElement | null = null;
let activeAnimation: Animation | null = null;
let pulseTimer = 0;
let flightToken = 0;

export async function flyCartIconToHeader(source: HTMLElement | null, direction: 'add' | 'remove' = 'add'): Promise<void> {
  let flyer: HTMLElement | null = null;
  let icon: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  const prev = { transform: '', opacity: '', transition: '' };
  const token = ++flightToken;
  let ownAnimation: Animation | null = null;
  try {
    if (!source || typeof document === 'undefined') return;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Let React commit the new label/slot state first, so the landing
    // point is computed from the label the user will actually see.
    await new Promise<void>((resolve) => {
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(() => resolve());
      else window.setTimeout(resolve, 16);
    });
    if (token !== flightToken) return;

    // Pick the visible header cart: on desktop a hidden duplicate must
    // never win and silently cancel the flight with a zero rect.
    target = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target="header"]'))
      .find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) ?? null;
    if (!target) return;

    // Never stack clones on rapid taps.
    try { activeAnimation?.cancel(); } catch { /* noop */ }
    activeFlyer?.remove(); activeFlyer = null; activeAnimation = null;
    icon = source.querySelector<HTMLElement>('[data-cart-icon]') ?? source;
    // A removed icon has width 0 by design; fall back to the button box
    // so the return flight still lands beside the label.
    const iconRect = icon.getBoundingClientRect();
    const sourceRect = source.getBoundingClientRect();
    // On the second tap the slot is still collapsed (width 0) at click
    // time. Land beside the label, where the slot re-opens, not in the
    // middle of the button: in RTL the icon sits right of the label and
    // the centred group shifts by half the slot as it expands.
    const labelRect = source.querySelector<HTMLElement>('.ay-add-cart-label')?.getBoundingClientRect();
    const slotSize = Math.min(36, Math.max(22, iconRect.height || 30));
    const landing = labelRect && labelRect.width > 0
      ? {
          left: sourceRect.left + sourceRect.width / 2 + (labelRect.width + 6) / 2 - slotSize / 2,
          top: sourceRect.top + sourceRect.height / 2 - slotSize / 2,
          width: slotSize,
          height: slotSize,
        }
      : sourceRect;
    const from = iconRect.width >= 4 ? iconRect : landing;
    const to = target.getBoundingClientRect();
    if (!from.width || !to.width) return;
    icon.getAnimations?.().forEach((animation) => animation.cancel());
    prev.transform = icon.style.transform; prev.opacity = icon.style.opacity; prev.transition = icon.style.transition;

    const plan = cartFlight(
      { width: window.innerWidth || 390, height: window.innerHeight || 700 },
      direction === 'add' ? from : to,
      direction === 'add' ? to : from,
    );
    const { duration, firstLift, liftY, midX, peakScale } = plan;
    const startX = plan.from.x;
    const startY = plan.from.y;
    const endX = plan.to.x;
    const endY = plan.to.y;
    const isDesktop = (window.innerWidth || 390) >= 768;

    flyer = document.createElement('div');
    flyer.className = direction === 'add' ? 'ay-fly-cart' : 'ay-fly-cart ay-fly-cart-return';
    const flyerSize = plan.size;
    flyer.style.cssText = [
      'position:fixed', 'left:0', 'top:0', 'z-index:2147483000',
      `width:${flyerSize}px`, `height:${flyerSize}px`,
      'border-radius:999px', 'display:grid', 'place-items:center',
      'pointer-events:none', 'color:#06202b', 'opacity:0',
      'background:radial-gradient(circle at 32% 28%, #f4da88 0%, #e5c158 34%, #19b8d6 78%, #0e7ea8 100%)',
      'border:1px solid rgba(244,218,136,.9)',
      'box-shadow:0 0 0 5px rgba(25,230,230,.16),0 14px 34px -8px rgba(14,126,168,.8),0 0 28px rgba(229,193,88,.55)',
      'will-change:transform,opacity',
    ].join(';');
    flyer.setAttribute('aria-hidden', 'true');
    flyer.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M6.1 8h13.2l-1.25 7.15a2.05 2.05 0 0 1-2.02 1.7H9.15a2.05 2.05 0 0 1-2.01-1.6L5.05 5.05A1.55 1.55 0 0 0 3.53 3.8H2.8" fill="currentColor" fill-opacity="0.18"/>' +
      '<path d="M9.45 10.1v4.45M12.85 10.1v4.45M16.25 10.1v4.45" stroke-width="1.35" opacity="0.75"/>' +
      '<circle cx="9.35" cy="20.15" r="1.45" fill="currentColor" stroke="none"/>' +
      '<circle cx="17.15" cy="20.15" r="1.45" fill="currentColor" stroke="none"/></svg>';
    document.body.appendChild(flyer);
    activeFlyer = flyer;

    const place = (x: number, y: number, scale: number, rotate: number) =>
      `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale}) rotate(${rotate}deg)`;

    const animation = reducedMotion
      ? flyer.animate(
          [
            { transform: place(startX, startY, 0.9, 0), opacity: 0 },
            { transform: place(startX, startY, 1, 0), opacity: 1, offset: 0.35 },
            { transform: place(endX, endY, 0.7, 0), opacity: 0 },
          ],
          { duration: 650, easing: 'ease-out', fill: 'forwards' },
        )
      : direction === 'remove'
        ? flyer.animate(
            [
              { transform: place(startX, startY, 0.55, 0), opacity: 0, offset: 0 },
              { transform: place(startX, startY - firstLift * 0.45, peakScale, 8), opacity: 1, offset: 0.2 },
              { transform: place(midX, liftY, isDesktop ? 1.2 : 1.08, -5), opacity: 1, offset: 0.55 },
              { transform: place(endX, endY - 30, 0.72, 3), opacity: 1, offset: 0.84 },
              { transform: place(endX, endY, 0.58, 0), opacity: 0, offset: 1 },
            ],
            { duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
          )
        : flyer.animate(
            [
              { transform: place(startX, startY, 0.82, 0), opacity: 0, offset: 0 },
              { transform: place(startX, startY - firstLift, peakScale, -8), opacity: 1, offset: 0.22 },
              { transform: place(midX, liftY, isDesktop ? 1.2 : 1.08, 5), opacity: 1, offset: 0.55 },
              { transform: place(endX, endY + 18, 0.64, -3), opacity: 1, offset: 0.84 },
              { transform: place(endX, endY, 0.3, 0), opacity: 0, offset: 1 },
            ],
            { duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
          );
    ownAnimation = animation;
    activeAnimation = animation;
    // Original icon lifts a little and visibly returns to its place.
    const iconAnimation = direction === 'add'
      ? icon.animate(
          [{ transform: 'translateY(0) scale(1)', opacity: 1 }, { transform: 'translateY(-26px) scale(1.12)', opacity: 0 }],
          { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
        )
      : icon.animate(
          [{ transform: 'translateY(-26px) scale(1.12)', opacity: 0, offset: 0 }, { transform: 'translateY(-26px) scale(1.12)', opacity: 0, offset: 0.72 }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: 1 }],
          { duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
        );
    // Safety timeout: the promise always settles, even if the browser
    // drops the animation (tab switch, node removal, rapid taps).
    await Promise.race([
      Promise.allSettled([animation.finished, iconAnimation.finished]),
      new Promise((resolve) => window.setTimeout(resolve, (reducedMotion ? 650 : duration) + 450)),
    ]);
  } catch {
    // Animation is decoration only; cart state is already saved.
  } finally {
    // A newer flight (the second tap) owns the shared state now: the
    // older flight finishing must never cancel the return flight, its
    // icon animation, or its pulse. Only clean up our own clone.
    const isCurrent = token === flightToken;
    if (isCurrent) {
      try { ownAnimation?.cancel(); } catch { /* noop */ }
      if (activeAnimation === ownAnimation) activeAnimation = null;
    }
    flyer?.remove();
    if (activeFlyer === flyer) activeFlyer = null;
    if (isCurrent && icon) {
      icon.getAnimations?.().forEach((animation) => animation.cancel());
      icon.style.transform = prev.transform; icon.style.opacity = prev.opacity; icon.style.transition = prev.transition;
    }
    const pulseEl = direction === 'add' ? target : source;
    if (isCurrent && pulseEl) {
      pulseEl.classList.remove('ay-cart-target-pulse');
      void pulseEl.offsetWidth;
      pulseEl.classList.add('ay-cart-target-pulse');
      window.clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => pulseEl.classList.remove('ay-cart-target-pulse'), 720);
    }
  }
}
