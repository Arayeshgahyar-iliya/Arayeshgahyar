/**
 * Press-and-hold repeat timing for quantity steppers (video pattern):
 * one immediate step on press, a ~400ms pause so a normal tap stays a
 * single step, then repeats that accelerate while the finger stays down.
 * `repeatIndex` 0 is the wait before the first repeat.
 */
export const HOLD_INITIAL_DELAY_MS = 400;
export const HOLD_MIN_INTERVAL_MS = 45;

export function holdRepeatDelay(repeatIndex: number): number {
  if (repeatIndex <= 0) return HOLD_INITIAL_DELAY_MS;
  // 170 → 145 → 124 → 105 → 90 → 76 → 65 → 55 → 47 → 45 (floor).
  return Math.max(HOLD_MIN_INTERVAL_MS, Math.round(170 * Math.pow(0.85, repeatIndex - 1)));
}

export function clampQuantity(value: number, min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.max(lo, Math.min(hi, Math.trunc(value) || lo));
}
