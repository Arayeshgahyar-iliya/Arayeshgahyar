/**
 * Animation calculation system (like the fluid responsive system):
 * every flight is computed at tap time from the actual device viewport
 * and the live coordinates of source and target, so it fits small and
 * large phones, tablets and desktop alike.
 */
export interface RectLike { left: number; top: number; width: number; height: number }
export interface ViewportLike { width: number; height: number }

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const center = (r: RectLike) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

export function cartFlight(viewport: ViewportLike, source: RectLike, target: RectLike) {
  const from = center(source);
  const to = center(target);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const minSide = Math.min(viewport.width, viewport.height);
  return {
    duration: 1500, // exactly one and a half seconds on every device
    from,
    to,
    midX: from.x + (to.x - from.x) * 0.52,
    liftY: Math.max(56, Math.min(from.y, to.y) - clamp(distance * 0.32, minSide * 0.24, minSide * 0.55)),
    firstLift: clamp(minSide * 0.2, 64, 110),
    size: Math.round(clamp(viewport.width * 0.14, 48, 60)),
    peakScale: clamp(1 + minSide / 900, 1.22, 1.45),
  };
}

export function heartFlight(viewport: ViewportLike, source: RectLike) {
  const from = center(source);
  const minSide = Math.min(viewport.width, viewport.height);
  // Jump and heart size scale with the device, always clearly visible,
  // and never fly off the top of the screen.
  const jump = Math.min(clamp(minSide * 0.34, 104, 190), Math.max(72, from.y - 64));
  return {
    duration: 1400,
    from,
    jump,
    size: Math.round(clamp(viewport.width * 0.16, 54, 72)),
    peakScale: clamp(1 + minSide / 800, 1.24, 1.5),
  };
}
