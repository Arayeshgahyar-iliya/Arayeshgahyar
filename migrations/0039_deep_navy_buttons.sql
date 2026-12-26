-- Deep navy (mesterbyte.ir feel) for the former turquoise buttons only;
-- page background and light theme stay untouched.
UPDATE site_settings
SET appearance_json = json_set(appearance_json, '$.themeColors.dark.button', '#1e2a44')
WHERE id = 'default'
  AND json_extract(appearance_json, '$.themeColors.dark.button') = '#19e6e6';
