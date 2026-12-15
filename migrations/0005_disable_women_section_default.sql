-- Disable women's salon section by default for initial men's-only launch.
-- Can be enabled/disabled at any time by the platform owner via Owner Panel.

INSERT INTO feature_flags (key, label_fa, description, is_enabled)
VALUES (
  'women_section',
  'بخش آرایشگاه‌های زنانه',
  'نمایش سالن‌های زنانه، نوبت‌دهی و پذیرش همکاری مراکز بانوان (نسخه اول روی بخش مردانه فعال است)',
  0
)
ON CONFLICT(key) DO UPDATE SET
  label_fa = excluded.label_fa,
  description = excluded.description,
  is_enabled = 0,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

UPDATE site_settings
SET women_section_notice = 'نسخه اول آرایشگاه‌یار ویژه آرایشگاه‌های مردانه فعال است؛ بخش آرایشگاه‌های زنانه به‌زودی فعال خواهد شد.'
WHERE id = 'default' AND (women_section_notice IS NULL OR TRIM(women_section_notice) = '');
