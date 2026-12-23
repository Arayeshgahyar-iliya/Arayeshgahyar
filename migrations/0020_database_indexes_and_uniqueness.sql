-- 0020: Database hardening — indexes for hot queries + uniqueness guards.
-- Additive only: no table/column is dropped and no data is rewritten.
-- Safe to apply after 0019. Rollback = DROP INDEX for each name below.
--
-- Pre-checks run read-only against production on 2026-12-23:
--   duplicate products.sku groups = 0, duplicate products.slug groups = 0,
--   orphan media/document chunks = 0, PRAGMA foreign_key_check = clean.
-- If a future database has duplicate SKU/legacy codes, resolve them first:
--   SELECT sku, COUNT(*) FROM products
--    WHERE sku IS NOT NULL AND sku <> '' GROUP BY sku HAVING COUNT(*) > 1;

-- Product identity: SKU and legacy Sheets code must identify one product.
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_unique
  ON products(sku) WHERE sku IS NOT NULL AND sku <> '' AND deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_legacy_code_unique
  ON products(legacy_product_code)
  WHERE legacy_product_code IS NOT NULL AND legacy_product_code <> '';
-- Brand filter in store/bot catalog.
CREATE INDEX IF NOT EXISTS idx_products_brand_active
  ON products(brand, is_active, popularity DESC)
  WHERE brand IS NOT NULL AND brand <> '' AND deleted_at IS NULL;

-- Order expiry sweep + guest order history + admin/bot stats by date.
CREATE INDEX IF NOT EXISTS idx_order_groups_payment_expiry
  ON order_groups(payment_status, payment_expires_at)
  WHERE payment_expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_groups_guest_created
  ON order_groups(guest_session_id, created_at DESC)
  WHERE guest_session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_groups_created
  ON order_groups(created_at DESC);

-- Appointment reminder/status sweeps across all salons.
CREATE INDEX IF NOT EXISTS idx_appointments_status_start
  ON appointments(status, start_at) WHERE deleted_at IS NULL;

-- Media cleanup sweep for soft-deleted assets (protects D1 space).
CREATE INDEX IF NOT EXISTS idx_media_assets_deleted
  ON media_assets(deleted_at) WHERE deleted_at IS NOT NULL;
