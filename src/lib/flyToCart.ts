/**
 * Fly a blue/gold cart icon from the clicked add-to-cart button
 * into the header cart. Purely decorative: every failure path resolves
 * quietly so adding to the cart can never crash because of animation.
 */
let activeFlyer: HTMLElement | null = null;
let activeAnimation: Animation | null = null;
let pulseTimer = 0;

export async function flyCartIconToHeader(source: HTMLElement | null): Promise<void> {
  let flyer: HTMLElement | null = null;
  let icon: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  const prev = { transform: '', opacity: '', transition: '' };
  try {
    if (!source || typeof document === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    target = document.querySelector<HTMLElement>('[data-cart-target="header"]');
    if (!target) return;

    // Never stack clones on rapid taps.
    try { activeAnimation?.cancel(); } catch { /* noop */ }
    activeFlyer?.remove(); activeFlyer = null; activeAnimation = null;
    icon = source.querySelector<HTMLElement>('[data-cart-icon]') ?? source;
    const from = icon.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    if (!from.width || !to.width) return;
    prev.transform = icon.style.transform; prev.opacity = icon.style.opacity; prev.transition = icon.style.transition;

    const startX = from.left + from.width / 2;
    const startY = from.top + from.height / 2;
    const endX = to.left + to.width / 2;
    const endY = to.top + to.height / 2;
    const midX = startX + (endX - startX) * 0.52;
    // Automatic motion profile by device + destination distance: desktop
    // gets a larger icon and a much higher arc so it never sits on the
    // button text; small phones keep the same path, just tighter.
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 390;
    const isDesktop = viewportWidth >= 768;
    const distance = Math.hypot(endX - startX, endY - startY);
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
    const lift = isDesktop
      ? clamp(distance * 0.34, 128, 248)
      : clamp(distance * 0.3, 92, 184);
    const firstLift = isDesktop ? 92 : 68;
    const liftY = Math.max(58, Math.min(startY, endY) - lift);
    const duration = Math.round(clamp(distance * 2.1, isDesktop ? 1600 : 1500, 1900)); // calm, readable flight
    const peakScale = isDesktop ? 1.42 : 1.28;

    flyer = document.createElement('div');
    flyer.className = 'ay-fly-cart';
    const flyerSize = isDesktop ? 58 : 50;
    flyer.style.width = `${flyerSize}px`;
    flyer.style.height = `${flyerSize}px`;
    flyer.style.zIndex = '9999';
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

    const animation = flyer.animate(
      [
        { transform: place(startX, startY, 0.82, 0), opacity: 0, offset: 0 },
        { transform: place(startX, startY - firstLift, peakScale, -8), opacity: 1, offset: 0.22 },
        { transform: place(midX, liftY, isDesktop ? 1.2 : 1.08, 5), opacity: 1, offset: 0.55 },
        { transform: place(endX, endY + 18, 0.64, -3), opacity: 1, offset: 0.84 },
        { transform: place(endX, endY, 0.3, 0), opacity: 0, offset: 1 },
      ],
      { duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
    );
    activeAnimation = animation;
    // Original icon lifts a little and visibly returns to its place.
    const iconAnimation = icon.animate(
      [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-7px) scale(1.14)' }, { transform: 'translateY(0) scale(1)' }],
      { duration: 620, easing: 'cubic-bezier(.34,1.56,.64,1)' },
    );
    // Safety timeout: the promise always settles, even if the browser
    // drops the animation (tab switch, node removal, rapid taps).
    await Promise.race([
      Promise.allSettled([animation.finished, iconAnimation.finished]),
      new Promise((resolve) => window.setTimeout(resolve, duration + 450)),
    ]);
  } catch {
    // Animation is decoration only; cart state is already saved.
  } finally {
    try { activeAnimation?.cancel(); } catch { /* noop */ }
    flyer?.remove();
    if (activeFlyer === flyer) activeFlyer = null;
    activeAnimation = null;
    if (icon) { icon.style.transform = prev.transform; icon.style.opacity = prev.opacity; icon.style.transition = prev.transition; }
    if (target) {
      target.classList.remove('ay-cart-target-pulse');
      void target.offsetWidth;
      target.classList.add('ay-cart-target-pulse');
      window.clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => target?.classList.remove('ay-cart-target-pulse'), 720);
    }
  }
}
