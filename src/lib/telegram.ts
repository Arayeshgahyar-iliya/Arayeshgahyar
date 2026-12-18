import { IMAGES } from '../data/mockData';
import type { SiteSettings } from './api';

export const DEFAULT_STORE_BOT_URL = 'https://t.me/ArayeshgahyarStoreBot';

export function resolveTelegramBotUrl(
  siteSettings: SiteSettings,
  startMessage?: string
): string {
  const raw = (siteSettings.storeBotHandle || '').trim();
  let base = DEFAULT_STORE_BOT_URL;
  if (raw) {
    if (/^https?:\/\//i.test(raw)) {
      base = raw;
    } else if (raw.startsWith('@')) {
      base = `https://t.me/${raw.slice(1)}`;
    } else if (/^[a-zA-Z0-9_]{3,}$/.test(raw)) {
      base = `https://t.me/${raw}`;
    }
  }
  if (!startMessage) return base;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}text=${encodeURIComponent(startMessage)}`;
}

export function resolveSiteLogo(siteSettings: SiteSettings): string {
  const url = (siteSettings.siteLogoUrl || '').trim();
  return url || IMAGES.logo;
}
