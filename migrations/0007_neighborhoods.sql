-- Migration 0007: Dynamic Shiraz Neighborhoods Management

CREATE TABLE IF NOT EXISTS shiraz_neighborhoods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  lat REAL NOT NULL DEFAULT 29.625,
  lng REAL NOT NULL DEFAULT 52.515,
  sort_order INTEGER NOT NULL DEFAULT 100,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_shiraz_neighborhoods_active_order
  ON shiraz_neighborhoods (is_active, sort_order, created_at);

INSERT OR IGNORE INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active) VALUES
  ('nh-maalim', 'معالی‌آباد', 29.6695, 52.4678, 10, 1),
  ('nh-ghasrodasht', 'قصردشت', 29.6442, 52.4955, 20, 1),
  ('nh-zargari', 'زرگری', 29.6392, 52.5024, 30, 1),
  ('nh-sattarkhan', 'ستارخان', 29.6278, 52.5038, 40, 1),
  ('nh-chamran', 'چمران', 29.6548, 52.4875, 50, 1),
  ('nh-mollasadra', 'ملاصدرا', 29.6242, 52.5175, 60, 1);
