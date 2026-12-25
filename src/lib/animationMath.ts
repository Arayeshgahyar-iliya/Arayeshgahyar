/**
 * Animation calculation system (like the fluid responsive system):
 * every flight is computed at tap time from the actual device viewport
 * and the live coordinates of source and target, so it fits small and
 * large phones, tablets and desktop alike. Inputs are sanitized and
 * every result is clamped inside the viewport: no off-screen flights,
 * no NaN, no negative sizes on any device.
 */
export interface RectLike { left: number; top: number; width: number; height: number }
export interface ViewportLike { width: number; height: number }

const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const center = (r: RectLike) => ({
  x: finite(r.left, 0) + Math.max(0, finite(r.width, 0)) / 2,
  y: finite(r.top, 0) + Math.max(0, finite(r.height, 0)) / 2,
});

function sanitizeViewport(v: ViewportLike) {
  return {
    width: clamp(finite(v.width, 390), 240, 3840),
    height: clamp(finite(v.height, 700), 320, 2160),
  };
}
const inViewport = (p: { x: number; y: number }, vp: ViewportLike, margin = 24) => ({
  x: clamp(p.x, margin, Math.max(margin, vp.width - margin)),
  y: clamp(p.y, margin, Math.max(margin, vp.height - margin)),
});

export function cartFlight(viewport: ViewportLike, source: RectLike, target: RectLike) {
  const vp = sanitizeViewport(viewport);
  const from = inViewport(center(source), vp);
  const to = inViewport(center(target), vp);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const minSide = Math.min(vp.width, vp.height);
  const lift = clamp(distance * 0.32, minSide * 0.22, minSide * 0.5);
  return {
    duration: 1500, // exactly one and a half seconds on every device
    from,
    to,
    midX: clamp(from.x + (to.x - from.x) * 0.52, 24, Math.max(24, vp.width - 24)),
    liftY: clamp(Math.min(from.y, to.y) - lift, 48, Math.max(48, Math.min(from.y, to.y))),
    firstLift: clamp(minSide * 0.2, 56, 110),
    size: Math.round(clamp(Math.min(vp.width * 0.14, minSide * 0.16), 46, 60)),
    peakScale: clamp(1 + minSide / 900, 1.22, 1.45),
  };
}

export function heartFlight(viewport: ViewportLike, source: RectLike) {
  const vp = sanitizeViewport(viewport);
  const from = inViewport(center(source), vp, 32);
  const minSide = Math.min(vp.width, vp.height);
  // Jump and heart size scale with the device, always clearly visible,
  // and never fly off the top of the screen (smaller jump near the top).
  const jump = Math.min(
    clamp(minSide * 0.34, 100, 190),
    Math.max(24, from.y - 24),
  );
  return {
    duration: 1400,
    from,
    jump,
    size: Math.round(clamp(Math.min(vp.width * 0.16, minSide * 0.18), 52, 72)),
    peakScale: clamp(1 + minSide / 800, 1.24, 1.5),
  };
}
