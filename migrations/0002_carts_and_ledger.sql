PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS carts (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    guest_session_id    TEXT UNIQUE REFERENCES guest_sessions(id) ON DELETE CASCADE,
    delivery_method     TEXT NOT NULL DEFAULT 'city_courier'
                        CHECK (delivery_method IN ('city_courier', 'salon_pickup')),
    delivery_address    TEXT NOT NULL DEFAULT '',
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (
        (user_id IS NOT NULL AND guest_session_id IS NULL)
        OR
        (user_id IS NULL AND guest_session_id IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS cart_items (
    id                  TEXT PRIMARY KEY,
    cart_id             TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity            INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 50),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (cart_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart
    ON cart_items(cart_id);

CREATE TABLE IF NOT EXISTS order_groups (
    id                  TEXT PRIMARY KEY,
    group_code          TEXT NOT NULL UNIQUE,
    customer_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_session_id    TEXT,
    subtotal_amount     INTEGER NOT NULL CHECK (subtotal_amount >= 0),
    shipping_fee        INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
    discount_amount     INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    total_amount        INTEGER NOT NULL CHECK (total_amount >= 0),
    delivery_method     TEXT NOT NULL
                        CHECK (delivery_method IN ('city_courier', 'salon_pickup')),
    delivery_address    TEXT NOT NULL,
    customer_name       TEXT NOT NULL,
    customer_phone      TEXT NOT NULL,
    payment_status      TEXT NOT NULL DEFAULT 'unpaid'
                        CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (total_amount = subtotal_amount + shipping_fee - discount_amount),
    CHECK (customer_user_id IS NOT NULL OR guest_session_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_order_groups_customer
    ON order_groups(customer_user_id, created_at DESC);

ALTER TABLE store_orders ADD COLUMN order_group_id TEXT REFERENCES order_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_group
    ON store_orders(order_group_id) WHERE order_group_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS financial_ledger (
    id                      TEXT PRIMARY KEY,
    entry_type              TEXT NOT NULL
                            CHECK (entry_type IN ('warehouse_sale', 'partner_commission', 'partner_payout', 'refund', 'adjustment')),
    order_id                TEXT REFERENCES store_orders(id) ON DELETE RESTRICT,
    salon_id                TEXT REFERENCES salons(id) ON DELETE RESTRICT,
    gross_amount            INTEGER NOT NULL,
    commission_amount       INTEGER NOT NULL DEFAULT 0,
    net_platform_amount     INTEGER NOT NULL,
    seller_payout_amount    INTEGER NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'recorded'
                            CHECK (status IN ('recorded', 'settled', 'reversed')),
    note                    TEXT NOT NULL DEFAULT '',
    created_by              TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_financial_ledger_order
    ON financial_ledger(order_id);

CREATE INDEX IF NOT EXISTS idx_financial_ledger_salon
    ON financial_ledger(salon_id, created_at DESC);

CREATE TABLE IF NOT EXISTS totp_recovery_codes (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash   TEXT NOT NULL,
    used_at     TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_totp_recovery_user
    ON totp_recovery_codes(user_id) WHERE used_at IS NULL;

