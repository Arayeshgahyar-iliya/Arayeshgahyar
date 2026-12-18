-- Visual appearance customization, site-wide logo asset storage, and UI controls
ALTER TABLE site_settings ADD COLUMN site_logo_url TEXT NOT NULL DEFAULT '';
ALTER TABLE site_settings ADD COLUMN appearance_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS site_branding_assets (
  id TEXT PRIMARY KEY,
  asset_role TEXT NOT NULL DEFAULT 'site_logo',
  storage_key TEXT NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'd1',
  mime_type TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS site_branding_chunks (
  asset_id TEXT NOT NULL REFERENCES site_branding_assets(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  PRIMARY KEY (asset_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_site_branding_active
  ON site_branding_assets(asset_role, deleted_at, created_at);
