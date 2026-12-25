-- Current catalogue tidy-up: short clear names, each existing fact in its
-- own field (brand/model/volume/specs), correct category for hair wax.
-- No specification is invented: every value below already existed in the
-- product name or description. Idempotent by product id.

UPDATE products SET
  name = 'پیش‌بند اصلاح هاوایی مدل 03',
  category = 'ابزار آرایشگری',
  brand = '',
  description = 'پیش‌بند اصلاح با طرح هاوایی، مدل 03؛ عرضه‌شده توسط انبار مرکزی آرایشگاه‌یار.',
  specs_json = '[{"label":"مدل","value":"03"},{"label":"طرح","value":"هاوایی"}]',
  search_keywords = 'پیش بند اصلاح، پیش‌بند آرایشگری، مدل 03، طرح هاوایی',
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = '01M9ZK37C0FWPEHK8D0FY3PCMW' AND deleted_at IS NULL;

UPDATE products SET
  name = 'قیچی اصلاح کوبالت مدل XZ',
  category = 'ابزار آرایشگری',
  brand = '',
  description = 'قیچی اصلاح مو کوبالت، مدل XZ؛ عرضه‌شده توسط انبار مرکزی آرایشگاه‌یار.',
  specs_json = '[{"label":"نوع","value":"کوبالت"},{"label":"مدل","value":"XZ"}]',
  search_keywords = 'قیچی اصلاح مو، قیچی کوبالت، مدل XZ، مدل Xz',
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = '01MA75P5182VZ2HYD8DGVR3K3M' AND deleted_at IS NULL;

UPDATE products SET
  name = 'ماشین اصلاح وال Vapor Edition',
  category = 'ابزار آرایشگری',
  brand = 'وال',
  description = 'ماشین اصلاح موی سر وال، برقی و شارژی، مدل Vapor Edition و سفارش برزیل؛ عرضه‌شده توسط انبار مرکزی آرایشگاه‌یار.',
  specs_json = '[{"label":"برند","value":"وال"},{"label":"مدل","value":"Vapor Edition"},{"label":"منبع تغذیه","value":"برقی و شارژی"},{"label":"سفارش","value":"برزیل"}]',
  search_keywords = 'ماشین اصلاح وال، وال ویپر، Vapor Edition، ماشین اصلاح شارژی، سفارش برزیل',
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = '01MA75T1GBWPXZ5C52K0Z6BTRJ' AND deleted_at IS NULL;

UPDATE products SET
  name = 'واکس مو ردوان مدل S020',
  category = 'مراقبت مو و ریش',
  brand = 'ردوان',
  description = 'واکس مو ردوان مدل S020 با حجم ۱۵۰ میلی‌لیتر؛ عرضه‌شده توسط آرایشگاه ارسلان.',
  specs_json = '[{"label":"برند","value":"ردوان"},{"label":"مدل","value":"S020"},{"label":"حجم","value":"۱۵۰ میلی‌لیتر"}]',
  search_keywords = 'واکس مو، رد وان، ردوان، مدل S020، مدل s020، 150 میلی لیتر',
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = '01MA7608A7AW23PCBS4NSWR1R0' AND deleted_at IS NULL;

UPDATE products SET
  name = 'سشوار حرفه‌ای فیلیپس BHD274',
  category = 'ابزار آرایشگری',
  brand = 'فیلیپس',
  description = 'سشوار حرفه‌ای فیلیپس BHD274 با موتور AC و توان ۲۲۰۰ وات؛ شش تنظیم سرعت و دما، باد سرد و فناوری تولید یون برای کمک به جلوگیری از وز شدن مو دارد. سری متمرکزکننده باریک برای حالت‌دادن و حلقه آویختن نیز دارد.',
  specs_json = '[{"label":"برند","value":"فیلیپس"},{"label":"مدل","value":"BHD274"},{"label":"توان","value":"۲۲۰۰ وات"},{"label":"موتور","value":"AC"},{"label":"وزن","value":"۶۰۰ گرم"},{"label":"تنظیم سرعت و دما","value":"شش حالت"},{"label":"باد سرد","value":"دارد"},{"label":"فناوری تولید یون","value":"دارد"},{"label":"سری‌ها","value":"متمرکزکننده باریک و پهن حجم‌دهنده"},{"label":"حلقه آویختن","value":"دارد"}]',
  search_keywords = 'سشوار فیلیپس، BHD274، سشوار 2200 وات، موتور AC، باد سرد، تولید یون',
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = '01MABKNZJB13HEEVNDXJN8N5XQ' AND deleted_at IS NULL;

-- Gallery alt text follows the short product name.
UPDATE product_gallery
SET alt_text = (SELECT p.name FROM products p WHERE p.id = product_gallery.product_id)
WHERE product_id IN (
  '01M9ZK37C0FWPEHK8D0FY3PCMW',
  '01MA75P5182VZ2HYD8DGVR3K3M',
  '01MA75T1GBWPXZ5C52K0Z6BTRJ',
  '01MA7608A7AW23PCBS4NSWR1R0',
  '01MABKNZJB13HEEVNDXJN8N5XQ'
);
