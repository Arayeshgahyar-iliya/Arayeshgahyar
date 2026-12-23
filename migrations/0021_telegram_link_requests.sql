-- 0021: site-initiated Telegram linking. The user enters their Telegram
-- numeric id or @username on the website; the bot then either messages that
-- chat directly (only possible if the user already started the bot) or the
-- site hands out a one-time t.me deep link. Only a peppered hash of the
-- one-time code/token is stored; requests expire in 10 minutes, are
-- single-use, and failed attempts are capped in code. Additive only; do not
-- apply to production without owner approval (release runbook).

CREATE TABLE IF NOT EXISTS telegram_link_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Set when the user entered a numeric Telegram id on the site.
  telegram_user_id TEXT,
  -- Set (lowercase, no @) when the user entered a @username on the site.
  username TEXT,
  code_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('id_code', 'deep_link')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_telegram_link_requests_user
  ON telegram_link_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_telegram_link_requests_tg
  ON telegram_link_requests(telegram_user_id, created_at DESC)
  WHERE telegram_user_id IS NOT NULL;
