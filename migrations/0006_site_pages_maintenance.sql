-- Add global maintenance mode and per-page enable/disable controls to site_settings

ALTER TABLE site_settings
  ADD COLUMN maintenance_mode INTEGER NOT NULL DEFAULT 0 CHECK (maintenance_mode IN (0, 1));

ALTER TABLE site_settings
  ADD COLUMN maintenance_message TEXT NOT NULL DEFAULT 'این بخش موقتاً در حال به‌روزرسانی است؛ لطفاً دقایقی دیگر دوباره مراجعه کنید.';

ALTER TABLE site_settings
  ADD COLUMN page_states_json TEXT NOT NULL DEFAULT '{}';
