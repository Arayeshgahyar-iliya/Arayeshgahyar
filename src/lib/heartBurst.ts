import { heartFlight } from './animationMath';

/** Filled, slightly embossed heart that jumps from the favorite button,
 *  scaled to the device, then returns to its place. Failure-proof. */
let active: HTMLElement | null = null;
let activeAnim: Animation | null = null;

export async function flyHeart(source: HTMLElement | null): Promise<void> {
  let heart: HTMLElement | null = null;
  try {
    if (!source || typeof document === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    try { activeAnim?.cancel(); } catch { /* noop */ }
    active?.remove(); active = null; activeAnim = null;

    const icon = source.querySelector<HTMLElement>('.ay-heart-icon') ?? source;
    const rect = icon.getBoundingClientRect();
    if (!rect.width) return;
    const plan = heartFlight(
      { width: window.innerWidth || 390, height: window.innerHeight || 700 },
      rect,
    );

    heart = document.createElement('div');
    heart.className = 'ay-heart-fly';
    heart.style.width = `${plan.size}px`;
    heart.style.height = `${plan.size}px`;
    heart.setAttribute('aria-hidden', 'true');
    heart.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="#e11d63"/></svg>';
    document.body.appendChild(heart);
    active = heart;

    const place = (y: number, scale: number, rotate: number) =>
      `translate3d(${plan.from.x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale}) rotate(${rotate}deg)`;
    const anim = heart.animate(
      [
        { transform: place(plan.from.y, 0.7, 0), opacity: 0, offset: 0 },
        { transform: place(plan.from.y - plan.jump, plan.peakScale, 0), opacity: 1, offset: 0.45 },
        { transform: place(plan.from.y, 0.7, 0), opacity: 0, offset: 1 },
      ],
      { duration: plan.duration, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
    );
    activeAnim = anim;
    await Promise.race([
      anim.finished.catch(() => undefined),
      new Promise((r) => window.setTimeout(r, plan.duration + 400)),
    ]);
  } catch { /* decoration only */ } finally {
    try { activeAnim?.cancel(); } catch { /* noop */ }
    heart?.remove();
    if (active === heart) active = null;
    activeAnim = null;
  }
}
