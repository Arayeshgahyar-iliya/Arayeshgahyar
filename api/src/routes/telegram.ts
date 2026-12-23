import { Hono } from 'hono';
import type { AppVariables, Env } from '../types';
import { registerTelegramWebhook } from './telegram/webhook';
import { registerMiniAppRoutes } from './telegram/miniapp';

export { IRAN_PROVINCES } from './telegram/shared';

/**
 * Telegram store bot (@arayeshgahyarstorebot) running inside the same
 * Cloudflare Worker and the same D1 database as the website.
 *
 * This replaces the previous Google Apps Script + Google Sheets bot: there
 * is no Sheets hop, products are read from the site's `products` table and
 * orders are written to the same `order_groups`/`store_orders` tables with
 * channel='telegram_bot', so site admin panels see bot orders immediately.
 *
 * Activation is deliberately gated (all must hold):
 *   1. TELEGRAM_ENABLED != 'false' and TELEGRAM_WEBHOOK_SECRET configured
 *      (set the same secret via Telegram setWebhook secret_token).
 *   2. feature_flags.telegram_bot = 1
 *   3. integrations.telegram_bot.status = 'active'
 * Until then updates are acknowledged and ignored, so deploying this code
 * does not disturb the existing bot. Switch the webhook only after testing.
 *
 * Replies use the webhook-response method (no bot token needed). If the
 * optional TELEGRAM_BOT_TOKEN secret is set, replies go through the Bot API
 * instead, which also answers callback queries.
 *
 * Prices/stock are always re-read server-side at order time; nothing the
 * client sends (callback data, state) is trusted for money or inventory.
 */
export function buildTelegramRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();
  registerTelegramWebhook(router);
  registerMiniAppRoutes(router);
  return router;
}
