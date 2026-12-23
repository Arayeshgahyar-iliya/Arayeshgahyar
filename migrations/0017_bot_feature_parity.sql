-- Feature parity with the legacy Apps Script store bot (@arayeshgahyarstorebot
-- v1.5.1, Google Sheets). Additive only; existing site rows default to
-- physical products so current behaviour is unchanged.
--
-- Import notes for the Sheets export (later, with user-provided data):
--   * Products.price in Sheets is RIAL; site products.price is TOMAN.
--     Divide by 10 on import and verify a sample with the owner.
--   * Products.brand was stuffed into description line 1 ("برند: X");
--     move it to products.brand on import.
--   * digital stock=999999 in Sheets is a hack; imported digital products
--     should keep stock_qty as-is but the bot does not decrement digital
--     or service stock.
--   * photo_file_id / digital_file_id stay valid for the same bot and map
--     to telegram_photo_file_id / digital_file_id below.
--   * Orders are single-product in Sheets and map to one order_groups +
--     one store_orders row; preserve order_id in legacy_order_code.

ALTER TABLE products ADD COLUMN delivery_type TEXT NOT NULL DEFAULT 'physical'
  CHECK (delivery_type IN ('physical', 'digital', 'service'));
ALTER TABLE products ADD COLUMN brand TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN telegram_photo_file_id TEXT;
ALTER TABLE products ADD COLUMN digital_file_id TEXT;
ALTER TABLE products ADD COLUMN digital_file_type TEXT;
ALTER TABLE products ADD COLUMN legacy_product_code TEXT;

ALTER TABLE store_orders ADD COLUMN legacy_order_code TEXT;
ALTER TABLE store_orders ADD COLUMN customer_details TEXT NOT NULL DEFAULT '';

ALTER TABLE payment_receipts ADD COLUMN receipt_type TEXT NOT NULL DEFAULT 'photo'
  CHECK (receipt_type IN ('photo', 'document', 'text'));
ALTER TABLE payment_receipts ADD COLUMN receipt_text TEXT;

ALTER TABLE telegram_users ADD COLUMN broadcast_opt_out INTEGER NOT NULL DEFAULT 0;
ALTER TABLE telegram_users ADD COLUMN channel_joined INTEGER;
ALTER TABLE telegram_users ADD COLUMN channel_checked_at TEXT;

-- Channel-join gate, admin-configured. Default off: enabling it requires
-- TELEGRAM_BOT_TOKEN (getChatMember) and the bot being able to see members.
ALTER TABLE site_settings ADD COLUMN telegram_require_channel_join INTEGER NOT NULL DEFAULT 0;
ALTER TABLE site_settings ADD COLUMN telegram_join_channel TEXT NOT NULL DEFAULT '@arayeshgahyar';

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  ticket_code TEXT NOT NULL UNIQUE,
  telegram_user_id TEXT NOT NULL,
  username TEXT,
  message_type TEXT NOT NULL DEFAULT 'text',
  message_text TEXT NOT NULL DEFAULT '',
  file_id TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status
  ON support_tickets(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user
  ON support_tickets(telegram_user_id, created_at DESC);
