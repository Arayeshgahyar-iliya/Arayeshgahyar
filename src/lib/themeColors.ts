import type { SiteThemeColors, ThemeColorSet } from './api';
import type { ResolvedTheme } from './theme';

export const THEME_COLOR_FIELDS = [
  'primary',
  'secondary',
  'background',
  'card',
  'text',
  'button',
] as const;

export type ThemeColorField = (typeof THEME_COLOR_FIELDS)[number];

/** Brand defaults: dark keeps the current cyan/gold look untouched; light is
 * a soft blue-grey surface with brand blue, turquoise and dark gold. */
export const DEFAULT_THEME_COLORS: SiteThemeColors = {
  dark: {
    primary: '#19e6e6',
    secondary: '#e5c158',
    background: '#06090e',
    card: '#111b26',
    text: '#eef3f8',
    button: '#19e6e6',
  },
  light: {
    primary: '#0067a3',
    secondary: '#8a6408',
    background: '#dfe9f3',
    card: '#ffffff',
    text: '#12263a',
    button: '#0067a3',
  },
};

export const THEME_COLORS_CACHE_KEY = 'arayeshgahyar-theme-vars';

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!HEX_RE.test(value)) return null;
  const hex = value.slice(1).toLowerCase();
  if (hex.length === 3) {
    return `#${hex.split('').map((ch) => ch + ch).join('')}`;
  }
  return `#${hex}`;
}

export function mergeThemeColors(raw: unknown): SiteThemeColors {
  const result: SiteThemeColors = {
    dark: { ...DEFAULT_THEME_COLORS.dark },
    light: { ...DEFAULT_THEME_COLORS.light },
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  const obj = raw as Record<string, unknown>;
  for (const theme of ['dark', 'light'] as const) {
    const set = obj[theme];
    if (!set || typeof set !== 'object' || Array.isArray(set)) continue;
    const rec = set as Record<string, unknown>;
    for (const field of THEME_COLOR_FIELDS) {
      const color = normalizeHexColor(rec[field]);
      if (color) result[theme][field] = color;
    }
  }
  return result;
}

function rgb(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex) ?? '#000000';
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ];
}

export function mixColors(a: string, b: string, amountOfB: number): string {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const t = Math.max(0, Math.min(1, amountOfB));
  const channel = (x: number, y: number) =>
    Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(ar, br)}${channel(ag, bg)}${channel(ab, bb)}`;
}

function luminance(hex: string): number {
  const channels = rgb(hex).map((value) => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export function readableOn(background: string): string {
  return contrastRatio(background, '#ffffff') >= contrastRatio(background, '#0a1622')
    ? '#ffffff'
    : '#0a1622';
}

/** CSS custom properties for one theme, derived from the owner's six colors
 * so borders, muted text and raised surfaces stay coherent with them. */
export function themeColorVars(colors: ThemeColorSet): Record<string, string> {
  const { primary, secondary, background, card, text, button } = colors;
  const isDark = luminance(background) < 0.2;
  const buttonDeep = mixColors(button, '#003b4d', 0.35);
  return {
    '--color-surface': background,
    '--color-surface-container-low': mixColors(card, background, 0.35),
    '--color-surface-container': card,
    '--color-surface-container-high': mixColors(card, text, isDark ? 0.05 : 0.09),
    '--color-on-surface': text,
    '--color-on-surface-variant': mixColors(text, background, 0.36),
    '--color-primary': primary,
    '--color-on-primary': readableOn(primary),
    '--color-primary-deep': buttonDeep,
    '--color-on-primary-deep': readableOn(buttonDeep),
    '--color-secondary': secondary,
    '--color-on-secondary': readableOn(secondary),
    '--color-pearl': text,
    '--color-on-pearl': readableOn(text),
    '--color-outline': mixColors(card, text, isDark ? 0.16 : 0.3),
    '--color-outline-variant': mixColors(card, text, isDark ? 0.09 : 0.17),
    '--color-gold-verified': secondary,
    '--color-gold-bright': isDark ? mixColors(secondary, '#ffffff', 0.35) : secondary,
    '--color-gold-deep': mixColors(secondary, '#000000', isDark ? 0.08 : 0.15),
    '--ay-button': button,
    '--ay-on-button': readableOn(button),
    '--ay-button-deep': buttonDeep,
  };
}

/** Apply the saved colors for the active theme immediately and cache the
 * computed variables so index.html can paint them before first render. */
export function applyThemeColors(colors: SiteThemeColors): void {
  const resolved: ResolvedTheme =
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const vars = themeColorVars(colors[resolved]);
  for (const [name, value] of Object.entries(vars)) {
    document.documentElement.style.setProperty(name, value);
  }
  document.documentElement.style.backgroundColor = colors[resolved].background;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', colors[resolved].background);
  try {
    window.localStorage.setItem(
      THEME_COLORS_CACHE_KEY,
      JSON.stringify({
        dark: themeColorVars(colors.dark),
        light: themeColorVars(colors.light),
      })
    );
  } catch {
    // Cache is only a pre-paint optimization.
  }
}
