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
    if (/^https:\/\/(t\.me|telegram\.me)\/[a-zA-Z0-9_]{3,}\/?$/i.test(raw)) {
      // Only official Telegram domains: a mistyped/compromised setting must
      // not turn every "pay in bot" button into an open redirect.
      base = raw.replace(/\/$/, '');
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

/** Deep link that opens the bot with a /start payload (e.g. order_<groupId>). */
export function buildTelegramStartUrl(siteSettings: SiteSettings, payload: string): string {
  const base = resolveTelegramBotUrl(siteSettings);
  const safePayload = payload.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `${base}?start=${encodeURIComponent(safePayload)}`;
}

const SOCIAL_DOMAINS: Record<string, string> = {
  telegram: 't.me',
  instagram: 'instagram.com',
  bale: 'ble.ir',
  eitaa: 'eitaa.com',
  rubika: 'rubika.ir',
};

/**
 * Normalize a social handle setting to a safe official-domain URL.
 * Accepts a full official URL, "@handle" or a bare handle (the settings UI
 * promises all three); anything else returns '' so the link is hidden
 * instead of pointing somewhere broken or unexpected.
 */
export function resolveSocialUrl(platform: string, raw: string | null | undefined): string {
  const domain = SOCIAL_DOMAINS[platform];
  const value = (raw || '').trim();
  if (!domain || !value) return '';
  const handle = value
    .replace(new RegExp(`^https?://(www\\.)?${domain.replace('.', '\\.')}/`, 'i'), '')
    .replace(/^@/, '')
    .replace(/\/$/, '');
  if (!/^[a-zA-Z0-9_.-]{2,}$/.test(handle)) return '';
  return `https://${domain}/${handle}`;
}

/** Telegram URL for a salon handle; '' when unset/invalid (hide the button). */
export function resolveTelegramHandleUrl(raw: string | null | undefined): string {
  return resolveSocialUrl('telegram', raw);
}

/**
 * mailto: href for the public support mailbox; '' when unset/invalid so
 * the channel is hidden instead of rendering a broken mailto: link.
 */
export function resolveEmailHref(raw: string | null | undefined): string {
  const value = (raw || '').trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? `mailto:${value}` : '';
}
