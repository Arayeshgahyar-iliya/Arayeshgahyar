-- Limited Telegram support role, invited only by the bot owner with a
-- one-time expiring code. Only the code hash is stored. Support admins
-- have no site-panel, database, card-settings or secret access; their
-- permissions are limited to the JSON list chosen by the owner.
CREATE TABLE IF NOT EXISTS telegram_support_invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  permissions_json TEXT NOT NULL DEFAULT '["tickets","orders"]',
  created_by_telegram_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by_telegram_id TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tg_support_invites_expiry
  ON telegram_support_invites(expires_at);

CREATE TABLE IF NOT EXISTS telegram_support_admins (
  telegram_user_id TEXT PRIMARY KEY,
  permissions_json TEXT NOT NULL DEFAULT '["tickets","orders"]',
  invited_by_telegram_id TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  last_action_at TEXT
);
