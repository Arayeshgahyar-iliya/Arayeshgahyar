-- Security hardening: broadcast rotation + support ticket admin handling.
ALTER TABLE telegram_users ADD COLUMN last_broadcast_at TEXT;
ALTER TABLE support_tickets ADD COLUMN admin_reply TEXT;
ALTER TABLE support_tickets ADD COLUMN replied_by TEXT;
ALTER TABLE support_tickets ADD COLUMN replied_at TEXT;
ALTER TABLE support_tickets ADD COLUMN closed_at TEXT;
CREATE INDEX IF NOT EXISTS idx_telegram_users_broadcast
  ON telegram_users(is_blocked, broadcast_opt_out, last_broadcast_at, created_at);
