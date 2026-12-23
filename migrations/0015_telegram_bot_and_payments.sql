-- Telegram store bot on the SAME D1 as the website (one source of truth for
-- products/orders), replacing the Google Apps Script + Google Sheets bot.
-- Apply this migration BEFORE deploying Worker code that reads these columns:
--   npx wrangler d1 migrations apply arayeshgahyar-db --remote
-- The bot stays inert until feature_flags.telegram_bot = 1 AND
-- integrations.telegram_bot.status = 'active' AND the Telegram webhook is
-- pointed at /api/v1/telegram/webhook with the secret token configured.

-- Conversation state for the bot (current step, pending product, phone).
-- state_json is server-written only; never trust prices/quantities from it
-- without re-reading the products table at order time.
ALTER TABLE telegram_users ADD COLUMN phone TEXT;
ALTER TABLE telegram_users ADD COLUMN state_json TEXT NOT NULL DEFAULT '{}';

-- One row per payment-gateway attempt for an order group, shared by the
-- website checkout and the Telegram bot. Amount is stored in Toman (the
-- unit used across products/store_orders); the gateway module converts to
-- Rial at the API boundary and verifies against this stored amount, never
-- against a callback-supplied amount.
CREATE TABLE IF NOT EXISTS payment_attempts (
    id              TEXT PRIMARY KEY,
    order_group_id  TEXT NOT NULL REFERENCES order_groups(id) ON DELETE RESTRICT,
    provider        TEXT NOT NULL CHECK (provider IN ('zarinpal')),
    authority       TEXT NOT NULL UNIQUE,
    amount_toman    INTEGER NOT NULL CHECK (amount_toman > 0),
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'verified', 'failed')),
    ref_id          TEXT,
    channel         TEXT NOT NULL DEFAULT 'online_web'
                    CHECK (channel IN ('online_web', 'telegram_bot')),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    verified_at     TEXT
);

CREATE INDEX IF NOT EXISTS idx_payment_attempts_group
    ON payment_attempts(order_group_id, created_at DESC);
