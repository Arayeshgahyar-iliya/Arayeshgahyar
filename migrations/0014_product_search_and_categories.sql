-- 0014: Product search keywords and owner/admin-managed product categories

ALTER TABLE products ADD COLUMN search_keywords TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS product_categories (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  short_label TEXT NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 10,
  is_active   INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_product_categories_order ON product_categories(sort_order, name);

INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at) VALUES
  ('cat-tools', 'ابزار آرایشگری', 'ابزار آرایشگری', 10, 1, datetime('now'), datetime('now')),
  ('cat-hair-beard', 'مراقبت مو و ریش', 'مراقبت مو و ریش', 20, 1, datetime('now'), datetime('now')),
  ('cat-skincare', 'مراقبت پوست', 'مراقبت پوست', 30, 1, datetime('now'), datetime('now')),
  ('cat-hygiene', 'لوازم بهداشتی', 'لوازم بهداشتی و یکبار مصرف', 40, 1, datetime('now'), datetime('now')),
  ('cat-perfume', 'عطر و ادکلن', 'عطر و ادکلن', 50, 1, datetime('now'), datetime('now')),
  ('cat-gift', 'پکیج و هدیه', 'پکیج و هدیه', 60, 1, datetime('now'), datetime('now'));
