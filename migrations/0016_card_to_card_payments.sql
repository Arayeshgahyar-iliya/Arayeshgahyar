-- Card-to-card (کارت‌به‌کارت) payment inside the Telegram bot, the shop's
-- current payment method, unified with the site database.
-- Apply BEFORE deploying Worker code that reads these columns/tables.
--
-- Card details are admin-configured in site_settings (never hard-coded in
-- the repo). The flow stays inert until card_to_card_enabled = 1 and a card
-- number has been entered by an admin.

ALTER TABLE site_settings ADD COLUMN card_to_card_enabled INTEGER NOT NULL DEFAULT 0
  CHECK (card_to_card_enabled IN (0, 1));
ALTER TABLE site_settings ADD COLUMN card_number TEXT NOT NULL DEFAULT '';
ALTER TABLE site_settings ADD COLUMN card_holder_name TEXT NOT NULL DEFAULT '';
ALTER TABLE site_settings ADD COLUMN card_bank_name TEXT NOT NULL DEFAULT '';
-- How long stock stays reserved for an unpaid bot order before it expires.
ALTER TABLE site_settings ADD COLUMN payment_expiry_minutes INTEGER NOT NULL DEFAULT 120
  CHECK (payment_expiry_minutes BETWEEN 5 AND 10080);
-- Optional Telegram chat that receives new-receipt alerts (needs bot token).
ALTER TABLE site_settings ADD COLUMN telegram_admin_chat_id TEXT NOT NULL DEFAULT '';

-- Payment deadline for pending orders (stock reservation expiry).
ALTER TABLE order_groups ADD COLUMN payment_expires_at TEXT;

-- Receipts uploaded in the bot. file_unique_id is Telegram's stable id for
-- the exact file: UNIQUE prevents the same receipt image being submitted
-- twice (for the same or a different order).
CREATE TABLE IF NOT EXISTS payment_receipts (
    id                TEXT PRIMARY KEY,
    order_group_id    TEXT NOT NULL REFERENCES order_groups(id) ON DELETE RESTRICT,
    telegram_user_id  TEXT NOT NULL,
    file_id           TEXT NOT NULL,
    file_unique_id    TEXT NOT NULL UNIQUE,
    status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at       TEXT,
    review_note       TEXT NOT NULL DEFAULT '',
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_payment_receipts_status
    ON payment_receipts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_group
    ON payment_receipts(order_group_id, created_at DESC);
