-- 0022: discount codes (کد تخفیف) shared by the website checkout and the
-- Telegram store bot, on the same D1. Additive only. Apply BEFORE deploying
-- Worker code that reads these tables; do not apply to production without
-- owner approval (release runbook).
--
-- Money is Toman (INTEGER), same unit as products/order_groups. The discount
-- is a platform cost: seller commission/payout per store_orders row is
-- unchanged, and order_groups keeps the invariant
-- total_amount = subtotal_amount + shipping_fee - discount_amount.
-- `code` is stored normalized (uppercase Latin, ASCII digits, no spaces);
-- normalization happens in api/src/discounts.ts before every read/write.

CREATE TABLE IF NOT EXISTS discount_codes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 3 AND 32),
  kind TEXT NOT NULL CHECK (kind IN ('percent', 'fixed')),
  -- percent: 1..100; fixed: Toman amount.
  value INTEGER NOT NULL CHECK (value > 0),
  max_discount_amount INTEGER CHECK (max_discount_amount IS NULL OR max_discount_amount > 0),
  min_order_amount INTEGER NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
  starts_at TEXT,
  ends_at TEXT,
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses >= 1),
  max_uses_per_user INTEGER CHECK (max_uses_per_user IS NULL OR max_uses_per_user >= 1),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  -- Optional eligibility restriction; when both are set a line must match both.
  category TEXT,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  occasion TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  CHECK (kind = 'fixed' OR value <= 100),
  CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_discount_codes_status
  ON discount_codes(archived_at, is_active, created_at DESC);

-- One redemption per order group. status 'reserved' counts against the caps;
-- 'released' means the whole unpaid group was canceled/expired and the usage
-- was given back exactly once (conditional transition in code).
CREATE TABLE IF NOT EXISTS discount_code_redemptions (
  id TEXT PRIMARY KEY,
  discount_code_id TEXT NOT NULL REFERENCES discount_codes(id) ON DELETE RESTRICT,
  order_group_id TEXT NOT NULL UNIQUE REFERENCES order_groups(id) ON DELETE RESTRICT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  telegram_user_id TEXT,
  -- Stable per-buyer key for the per-user cap: 'user:<id>', 'tg:<id>' or
  -- 'guest:<guest_session_id>'.
  user_key TEXT NOT NULL,
  discount_amount INTEGER NOT NULL CHECK (discount_amount > 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'released')),
  created_at TEXT NOT NULL,
  released_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_discount_redemptions_code
  ON discount_code_redemptions(discount_code_id, status, created_at DESC);

-- Per-buyer usage counter, incremented with a conditional upsert so the
-- per-user cap holds under concurrent checkouts.
CREATE TABLE IF NOT EXISTS discount_code_user_usage (
  discount_code_id TEXT NOT NULL REFERENCES discount_codes(id) ON DELETE CASCADE,
  user_key TEXT NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  PRIMARY KEY (discount_code_id, user_key)
);

-- Code currently applied to a Telegram cart (validated again, and reserved
-- atomically, only when the order is actually created).
CREATE TABLE IF NOT EXISTS telegram_cart_discounts (
  telegram_user_id TEXT PRIMARY KEY,
  discount_code_id TEXT NOT NULL REFERENCES discount_codes(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE order_groups ADD COLUMN discount_code_id TEXT
  REFERENCES discount_codes(id) ON DELETE SET NULL;
ALTER TABLE order_groups ADD COLUMN discount_code_text TEXT;
