-- Migration 0008: Platform Reconstruction (Memberships, Media Assets, Order Lifecycle, Customer Features, Shiraz Neighborhoods)
PRAGMA foreign_keys = ON;

-- 1. Salons archiving & logo support (non-destructive ALTERs preserving all existing FKs)
ALTER TABLE salons ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1));
ALTER TABLE salons ADD COLUMN archived_at TEXT;
ALTER TABLE salons ADD COLUMN logo_image_key TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_salons_active_unarchived
    ON salons(status, is_archived, is_verified) WHERE deleted_at IS NULL AND archived_at IS NULL;

-- 2. Products SKU & Discount pricing
ALTER TABLE products ADD COLUMN sku TEXT;
ALTER TABLE products ADD COLUMN discount_price INTEGER;
ALTER TABLE products ADD COLUMN discount_percent INTEGER NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 95);

-- 3. Store orders full lifecycle state machine (supports 'preparing', rejection reason, tracking code, history)
ALTER TABLE store_orders ADD COLUMN fulfillment_stage TEXT NOT NULL DEFAULT 'pending'
    CHECK (fulfillment_stage IN ('pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'canceled'));
ALTER TABLE store_orders ADD COLUMN rejection_reason TEXT;
ALTER TABLE store_orders ADD COLUMN tracking_code_post TEXT;
ALTER TABLE store_orders ADD COLUMN status_history_json TEXT NOT NULL DEFAULT '[]';

UPDATE store_orders SET fulfillment_stage = status WHERE fulfillment_stage != status;

-- 4. Users avatar, salon_services image, salon_barbers avatar
ALTER TABLE users ADD COLUMN avatar_media_id TEXT;
ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT '';
ALTER TABLE salon_services ADD COLUMN image_key TEXT NOT NULL DEFAULT '';
ALTER TABLE salon_barbers ADD COLUMN avatar_image_key TEXT NOT NULL DEFAULT '';

-- 5. Salon memberships (separates platform role from salon ownership, management, barber, and seller membership)
CREATE TABLE IF NOT EXISTS salon_memberships (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                TEXT NOT NULL
                        CHECK (role IN ('salon_owner', 'salon_manager', 'barber', 'seller')),
    barber_profile_id   TEXT REFERENCES salon_barbers(id) ON DELETE SET NULL,
    is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    granted_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (salon_id, user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_salon_memberships_user
    ON salon_memberships(user_id, is_active);

CREATE INDEX IF NOT EXISTS idx_salon_memberships_salon
    ON salon_memberships(salon_id, role, is_active);

-- Safe backfill of existing salon owners & barbers into salon_memberships
INSERT OR IGNORE INTO salon_memberships (id, salon_id, user_id, role, is_active, created_at, updated_at)
SELECT 'sm-own-' || s.id || '-' || s.owner_user_id, s.id, s.owner_user_id, 'salon_owner', 1, s.created_at, s.updated_at
FROM salons s
WHERE s.owner_user_id IS NOT NULL AND s.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM users u WHERE u.id = s.owner_user_id AND u.deleted_at IS NULL);

INSERT OR IGNORE INTO salon_memberships (id, salon_id, user_id, role, barber_profile_id, is_active, created_at, updated_at)
SELECT 'sm-brb-' || sb.id, sb.salon_id, sb.user_id, 'barber', sb.id, sb.is_active, sb.created_at, sb.updated_at
FROM salon_barbers sb
WHERE sb.user_id IS NOT NULL AND sb.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM salons s WHERE s.id = sb.salon_id AND s.deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM users u WHERE u.id = sb.user_id AND u.deleted_at IS NULL);

INSERT OR IGNORE INTO salon_memberships (id, salon_id, user_id, role, is_active, created_at, updated_at)
SELECT 'sm-usr-' || u.salon_id || '-' || u.id, u.salon_id, u.id, 'barber', u.is_active, u.created_at, u.updated_at
FROM users u
WHERE u.salon_id IS NOT NULL AND u.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM salons s WHERE s.id = u.salon_id AND s.deleted_at IS NULL);

-- 6. Public Media Assets (isolated strictly from private partner_documents)
CREATE TABLE IF NOT EXISTS media_assets (
    id                  TEXT PRIMARY KEY,
    storage_key         TEXT NOT NULL UNIQUE,
    storage_provider    TEXT NOT NULL DEFAULT 'd1' CHECK (storage_provider IN ('r2', 'd1')),
    entity_type         TEXT NOT NULL CHECK (entity_type IN (
                            'salon_logo', 'salon_cover', 'salon_gallery',
                            'barber_avatar', 'product_cover', 'product_gallery',
                            'service_image', 'user_avatar'
                        )),
    entity_id           TEXT NOT NULL,
    mime_type           TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    size_bytes          INTEGER NOT NULL CHECK (size_bytes > 0),
    width               INTEGER NOT NULL DEFAULT 0,
    height              INTEGER NOT NULL DEFAULT 0,
    sha256              TEXT NOT NULL,
    original_filename   TEXT NOT NULL,
    alt_text            TEXT NOT NULL DEFAULT '',
    sort_order          INTEGER NOT NULL DEFAULT 0,
    uploaded_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_media_assets_entity
    ON media_assets(entity_type, entity_id, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS media_chunks (
    media_id            TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
    chunk_index         INTEGER NOT NULL CHECK (chunk_index >= 0),
    data_b64            TEXT NOT NULL,
    PRIMARY KEY (media_id, chunk_index)
);

-- 7. Customer Saved Salons & Saved Addresses
CREATE TABLE IF NOT EXISTS saved_salons (
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (user_id, salon_id)
);

CREATE TABLE IF NOT EXISTS user_addresses (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title               TEXT NOT NULL,
    recipient_name      TEXT NOT NULL DEFAULT '',
    phone               TEXT NOT NULL DEFAULT '',
    neighborhood        TEXT NOT NULL DEFAULT '',
    address             TEXT NOT NULL,
    postal_code         TEXT NOT NULL DEFAULT '',
    lat                 REAL,
    lng                 REAL,
    is_default          INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_user_addresses_user
    ON user_addresses(user_id, is_default DESC, created_at DESC) WHERE deleted_at IS NULL;

-- 8. Order Status Events Timeline
CREATE TABLE IF NOT EXISTS order_status_events (
    id                  TEXT PRIMARY KEY,
    order_id            TEXT NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE,
    from_status         TEXT,
    to_status           TEXT NOT NULL,
    actor_user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
    actor_role          TEXT NOT NULL DEFAULT 'system',
    note                TEXT NOT NULL DEFAULT '',
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_order_status_events_order
    ON order_status_events(order_id, created_at ASC);

-- 9. Shiraz Neighborhoods Enrichment + Sadra Classification
ALTER TABLE shiraz_neighborhoods ADD COLUMN city_type TEXT NOT NULL DEFAULT 'shiraz_neighborhood'
    CHECK (city_type IN ('shiraz_neighborhood', 'nearby_city'));
ALTER TABLE shiraz_neighborhoods ADD COLUMN normalized_name TEXT;

UPDATE shiraz_neighborhoods SET city_type = 'nearby_city' WHERE id = 'nh-sadra' OR name = 'صدرا';
UPDATE shiraz_neighborhoods SET normalized_name = name WHERE normalized_name IS NULL;

INSERT OR IGNORE INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, city_type, normalized_name) VALUES
  ('nh-zerehi', 'زرهی (پاسداران)', 29.6225, 52.4970, 65, 1, 'shiraz_neighborhood', 'زرهی پاسداران'),
  ('nh-esteghlal', 'بلوار استقلال', 29.6195, 52.5015, 75, 1, 'shiraz_neighborhood', 'بلوار استقلال'),
  ('nh-kuye-vahdat', 'کوی وحدت', 29.6660, 52.4785, 85, 1, 'shiraz_neighborhood', 'کوی وحدت'),
  ('nh-hemat-shomali', 'همت شمالی', 29.6335, 52.4875, 95, 1, 'shiraz_neighborhood', 'همت شمالی'),
  ('nh-hemat-jonoubi', 'همت جنوبی', 29.6155, 52.4840, 105, 1, 'shiraz_neighborhood', 'همت جنوبی'),
  ('nh-abrishami', 'ابریشمی', 29.6485, 52.5050, 145, 1, 'shiraz_neighborhood', 'ابریشمی'),
  ('nh-bagh-takht', 'باغ تخت', 29.6380, 52.5390, 165, 1, 'shiraz_neighborhood', 'باغ تخت'),
  ('nh-azadi', 'بلوار آزادی', 29.6245, 52.5385, 175, 1, 'shiraz_neighborhood', 'بلوار آزادی'),
  ('nh-nasr', 'بلوار نصر', 29.6330, 52.5890, 195, 1, 'shiraz_neighborhood', 'بلوار نصر'),
  ('nh-vafajr', 'شهرک والفجر', 29.5990, 52.4790, 275, 1, 'shiraz_neighborhood', 'شهرک والفجر'),
  ('nh-seraj', 'سراج', 29.5975, 52.5060, 285, 1, 'shiraz_neighborhood', 'سراج'),
  ('nh-banihashemi', 'بنی‌هاشمی', 29.5750, 52.5610, 365, 1, 'shiraz_neighborhood', 'بنی‌هاشمی'),
  ('nh-shahcheragh', 'بافت تاریخی و شاهچراغ', 29.6088, 52.5435, 385, 1, 'shiraz_neighborhood', 'بافت تاریخی شاهچراغ');
