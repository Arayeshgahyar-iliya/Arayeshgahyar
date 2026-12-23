import type { CSSProperties } from 'react';

/**
 * Static soft golden spot-light at the top of the page, under the banner,
 * fading gradually. Pure radial gradients: no animation, no blur filter,
 * no layout cost. Colour / intensity / size are owner-managed in the
 * appearance panel; the focal point sits below the sticky header so the
 * light is actually visible over the hero in both themes.
 */
export function glowStyle(color: string, intensity: number, size: number): CSSProperties {
  const safe = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#e5c158';
  const n = parseInt(safe.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const a = Math.max(0, Math.min(100, intensity)) / 100;
  const h = Math.max(240, Math.min(900, size));
  const rgba = (alpha: number) => `rgba(${r},${g},${b},${Math.min(0.85, alpha * a).toFixed(3)})`;
  return {
    height: h,
    background:
      // Main golden spot, centred just under the header/banner.
      `radial-gradient(ellipse 75% ${Math.round(h * 0.62)}px at 50% ${Math.round(h * 0.24)}px, ` +
      `${rgba(0.62)}, ${rgba(0.34)} 38%, ${rgba(0.14)} 62%, transparent 78%),` +
      // Softer companion spot toward the side for depth.
      `radial-gradient(ellipse 48% ${Math.round(h * 0.45)}px at 84% ${Math.round(h * 0.12)}px, ${rgba(0.28)}, transparent 72%),` +
      // Wide faint wash so the fade into the page stays gradual.
      `radial-gradient(ellipse 110% ${Math.round(h * 0.9)}px at 50% ${-Math.round(h * 0.1)}px, ${rgba(0.16)}, transparent 75%)`,
  };
}
