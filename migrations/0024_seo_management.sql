-- 0024: SEO management panel (مدیریت سئو) for owner + executive admin
-- (permission `seo.manage`). Additive only. Numbered 0024 = latest existing
-- (0023) + 2 so the parallel theme work can take 0024 without collision.
-- Apply BEFORE deploying Worker code that reads these tables; do not apply
-- to production without owner approval (release runbook).
--
-- Everything here is really applied on the public site: page meta /
-- keywords / robots / canonical / Open Graph, image alt overrides,
-- internal links (footer), Organization/WebSite structured data and
-- published articles are served by GET /api/v1/seo/config and applied by
-- the SPA; the dynamic sitemap is GET /api/v1/seo/sitemap.xml.
-- Articles are drafts until a human explicitly approves publication
-- (approved_by + published_at are only set by the publish endpoint).

CREATE TABLE IF NOT EXISTS seo_page_meta (
  page_key TEXT PRIMARY KEY CHECK (length(page_key) BETWEEN 2 AND 40),
  path TEXT NOT NULL CHECK (length(path) BETWEEN 1 AND 120),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 5 AND 90),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 20 AND 220),
  keywords TEXT NOT NULL DEFAULT '' CHECK (length(keywords) <= 300),
  robots TEXT NOT NULL DEFAULT 'index, follow'
    CHECK (robots IN ('index, follow', 'index, nofollow', 'noindex, follow', 'noindex, nofollow')),
  og_image TEXT NOT NULL DEFAULT '' CHECK (length(og_image) <= 500),
  canonical_path TEXT NOT NULL DEFAULT '' CHECK (length(canonical_path) <= 120),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seo_articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 90),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 5 AND 140),
  excerpt TEXT NOT NULL DEFAULT '' CHECK (length(excerpt) <= 400),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 30000),
  meta_title TEXT NOT NULL DEFAULT '' CHECK (length(meta_title) <= 90),
  meta_description TEXT NOT NULL DEFAULT '' CHECK (length(meta_description) <= 220),
  keywords TEXT NOT NULL DEFAULT '' CHECK (length(keywords) <= 300),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived')),
  source TEXT NOT NULL DEFAULT 'human'
    CHECK (source IN ('human', 'internal_ai')),
  author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seo_articles_status
  ON seo_articles(status, published_at DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS seo_image_alts (
  image_key TEXT PRIMARY KEY CHECK (length(image_key) BETWEEN 1 AND 500),
  alt_text TEXT NOT NULL CHECK (length(alt_text) BETWEEN 2 AND 200),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seo_internal_links (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 2 AND 80),
  target_path TEXT NOT NULL CHECK (length(target_path) BETWEEN 1 AND 160),
  source_path TEXT NOT NULL DEFAULT '*' CHECK (length(source_path) BETWEEN 1 AND 160),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seo_internal_links_active
  ON seo_internal_links(is_active, sort_order);

CREATE TABLE IF NOT EXISTS seo_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  org_name TEXT NOT NULL DEFAULT 'آرایشگاه‌یار',
  org_description TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  same_as_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT OR IGNORE INTO seo_settings (id) VALUES ('default');
