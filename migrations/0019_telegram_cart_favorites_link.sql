-- 0019: Telegram bot multi-item cart, favorites, secure site-account linking,
-- editable display name, and support-ticket replies from inside the bot.
-- Additive only. Apply BEFORE deploying Worker code that reads these tables;
-- do not apply to production without owner approval (release runbook).

CREATE TABLE IF NOT EXISTS telegram_cart_items (
  telegram_user_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 50),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (telegram_user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_telegram_cart_user
  ON telegram_cart_items(telegram_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS telegram_favorites (
  telegram_user_id TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (telegram_user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_telegram_favorites_user
  ON telegram_favorites(telegram_user_id, created_at DESC);

-- One-time link codes are generated on the website (authenticated) and typed
-- into the bot. Only a peppered hash is stored; codes expire in 10 minutes,
-- are single-use, and failed attempts are capped in code.
CREATE TABLE IF NOT EXISTS telegram_link_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telegram_link_codes_user
  ON telegram_link_codes(user_id, created_at DESC);

ALTER TABLE telegram_users ADD COLUMN display_name TEXT;

-- replied_at/closed_at already exist from 0018; only the reply body is new.
ALTER TABLE support_tickets ADD COLUMN reply_text TEXT;
