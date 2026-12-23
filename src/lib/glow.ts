import type { CSSProperties } from 'react';

export function glowStyle(color: string, intensity: number, size: number): CSSProperties {
  const safe = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#e5c158';
  const n = parseInt(safe.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const a = Math.max(0, Math.min(100, intensity)) / 100;
  const h = Math.max(240, Math.min(900, size));
  return {
    height: h,
    background:
      `radial-gradient(ellipse 90% ${Math.round(h * 0.65)}px at 50% ${-Math.round(h * 0.23)}px, ` +
      `rgba(${r},${g},${b},${(0.36 * a).toFixed(3)}), rgba(${r},${g},${b},${(0.13 * a).toFixed(3)}) 45%, transparent 72%),` +
      `radial-gradient(ellipse 55% ${Math.round(h * 0.5)}px at 82% ${-Math.round(h * 0.15)}px, rgba(${r},${g},${b},${(0.1 * a).toFixed(3)}), transparent 70%)`,
  };
}
