-- ============================================================================
-- آرایشگاه‌یار (arayeshgahyar.ir) — DEVELOPMENT ONLY Seed Data
-- File: seeds/dev_seed.sql
-- WARNING: NEVER run this file against production D1 (--remote)!
--          It is kept outside /migrations intentionally so production
--          `wrangler d1 migrations apply` never seeds demo fixtures.
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- Users (Dev customer & barber accounts only — admin provisioning is handled
-- separately via secure CLI/seed in Stage 2)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO users (id, phone, full_name, role, salon_id, is_active, created_at, updated_at) VALUES
  ('01JDEVUSER0000000000000002', '09171112233', 'آریا رستگار', 'barber', NULL, 1, '2026-11-20T08:00:00.000Z', '2026-11-20T08:00:00.000Z'),
  ('01JDEVUSER0000000000000003', '09172223344', 'سعید محمدی', 'barber', NULL, 1, '2026-11-22T08:00:00.000Z', '2026-11-22T08:00:00.000Z'),
  ('01JDEVUSER0000000000000004', '09171234567', 'رضا کریمی', 'customer', NULL, 1, '2026-11-25T08:00:00.000Z', '2026-11-25T08:00:00.000Z'),
  ('01JDEVUSER0000000000000005', '09179876543', 'نیما افشاری', 'customer', NULL, 1, '2026-11-28T08:00:00.000Z', '2026-11-28T08:00:00.000Z'),
  ('01JDEVUSER0000000000000006', '09174445566', 'امیرحسین رضایی', 'customer', NULL, 1, '2026-11-29T08:00:00.000Z', '2026-11-29T08:00:00.000Z');

-- ----------------------------------------------------------------------------
-- Salons (Shiraz verified centers from src/data/mockData.ts)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO salons (
  id, slug, owner_user_id, name, short_label, neighborhood, address,
  lat, lng, rating, review_count, base_price, is_open, hours_label,
  eta_label, distance_km, telegram_handle, cover_image_key, is_verified, status
) VALUES
  ('01JDEVSALON00000000000ARIA', 'aria', '01JDEVUSER0000000000000002', 'باربرشاپ آریا', 'آریا ۴٫۸', 'معالی‌آباد', 'شیراز، بلوار معالی‌آباد، نبش کوچه ۱۷', 29.6562, 52.4731, 4.8, 124, 180000, 1, '۱۰:۰۰ تا ۲۲:۰۰', '۱۲ دقیقه • ۴٫۲ کیلومتر', 4.2, 'AriaBarbershopShiraz', 'public/salons/aria-cover.webp', 1, 'active'),
  ('01JDEVSALON0000000000ROYAL', 'royal', '01JDEVUSER0000000000000003', 'سالن رویال', 'رویال ۴٫۷', 'قصردشت', 'شیراز، خیابان قصردشت، نرسیده به عفیف‌آباد', 29.6384, 52.4982, 4.7, 98, 180000, 1, '۰۹:۳۰ تا ۲۲:۳۰', '۶ دقیقه • ۱٫۸ کیلومتر', 1.8, 'RoyalSalonShiraz', 'public/salons/royal-cover.webp', 1, 'active'),
  ('01JDEVSALON00000000000PARS', 'pars', NULL, 'پارس مدرن', 'پارس ۴٫۶', 'زرگری', 'شیراز، بلوار مطهری شمالی (زرگری)، پلاک ۴۲', 29.6321, 52.5094, 4.6, 76, 180000, 1, '۱۰:۰۰ تا ۲۱:۳۰', '۹ دقیقه • ۲٫۹ کیلومتر', 2.9, 'ParsModernShiraz', 'public/salons/pars-cover.webp', 1, 'active'),
  ('01JDEVSALON00000SATTARKHAN', 'sattarkhan', NULL, 'کلاسیک ستارخان', 'ستارخان ۴٫۵', 'ستارخان', 'شیراز، بلوار ستارخان، روبه‌روی پارک', 29.6275, 52.5011, 4.5, 64, 180000, 1, '۱۰:۰۰ تا ۲۲:۰۰', '۵ دقیقه • ۱٫۴ کیلومتر', 1.4, 'ClassicSattarkhan', 'public/salons/sattarkhan-cover.webp', 1, 'active'),
  ('01JDEVSALON0000000000MAHAN', 'mahan', NULL, 'ماهان', 'ماهان ۴٫۴', 'چمران', 'شیراز، بلوار شهید چمران، کوچه ۲۱', 29.6490, 52.4870, 4.4, 51, 180000, 0, '۱۶:۰۰ تا ۲۲:۰۰', '۱۰ دقیقه • ۳٫۴ کیلومتر', 3.4, 'MahanBarberShiraz', 'public/salons/mahan-cover.webp', 1, 'active'),
  ('01JDEVSALON0000000000NEGIN', 'negin', NULL, 'نگین', 'نگین ۴٫۵', 'ملاصدرا', 'شیراز، خیابان ملاصدرا، کوچه ۶', 29.6228, 52.5215, 4.5, 83, 180000, 1, '۰۹:۰۰ تا ۲۱:۳۰', '۸ دقیقه • ۲٫۵ کیلومتر', 2.5, 'NeginBarberShiraz', 'public/salons/negin-cover.webp', 1, 'active');

UPDATE users SET salon_id = '01JDEVSALON00000000000ARIA' WHERE id = '01JDEVUSER0000000000000002';
UPDATE users SET salon_id = '01JDEVSALON0000000000ROYAL' WHERE id = '01JDEVUSER0000000000000003';

-- ----------------------------------------------------------------------------
-- Salon Services
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO salon_services (id, salon_id, code, name, duration_mins, price, sort_order) VALUES
  ('01JDEVSVC000000000ARIA0001', '01JDEVSALON00000000000ARIA', 'haircut', 'اصلاح سر', 45, 180000, 1),
  ('01JDEVSVC000000000ARIA0002', '01JDEVSALON00000000000ARIA', 'beard', 'اصلاح ریش', 25, 90000, 2),
  ('01JDEVSVC000000000ARIA0003', '01JDEVSALON00000000000ARIA', 'combo', 'اصلاح سر و ریش', 60, 250000, 3),
  ('01JDEVSVC000000000ARIA0004', '01JDEVSALON00000000000ARIA', 'color', 'رنگ مو', 75, 600000, 4),
  ('01JDEVSVC000000000ARIA0005', '01JDEVSALON00000000000ARIA', 'facial', 'پاکسازی پوست', 50, 450000, 5),

  ('01JDEVSVC00000000ROYAL0001', '01JDEVSALON0000000000ROYAL', 'haircut', 'اصلاح سر', 45, 180000, 1),
  ('01JDEVSVC00000000ROYAL0002', '01JDEVSALON0000000000ROYAL', 'beard', 'اصلاح ریش', 25, 90000, 2),
  ('01JDEVSVC00000000ROYAL0003', '01JDEVSALON0000000000ROYAL', 'combo', 'اصلاح سر و ریش', 60, 250000, 3),
  ('01JDEVSVC00000000ROYAL0004', '01JDEVSALON0000000000ROYAL', 'color', 'رنگ مو', 75, 600000, 4),
  ('01JDEVSVC00000000ROYAL0005', '01JDEVSALON0000000000ROYAL', 'facial', 'پاکسازی پوست', 50, 450000, 5),

  ('01JDEVSVC000000000PARS0001', '01JDEVSALON00000000000PARS', 'haircut', 'اصلاح سر', 45, 180000, 1),
  ('01JDEVSVC000000000PARS0002', '01JDEVSALON00000000000PARS', 'beard', 'اصلاح ریش', 25, 90000, 2),
  ('01JDEVSVC000000000PARS0003', '01JDEVSALON00000000000PARS', 'combo', 'اصلاح سر و ریش', 60, 250000, 3),

  ('01JDEVSVC0000SATTARKHAN001', '01JDEVSALON00000SATTARKHAN', 'haircut', 'اصلاح سر', 45, 180000, 1),
  ('01JDEVSVC0000SATTARKHAN002', '01JDEVSALON00000SATTARKHAN', 'combo', 'اصلاح سر و ریش', 60, 250000, 2),

  ('01JDEVSVC00000000MAHAN0001', '01JDEVSALON0000000000MAHAN', 'haircut', 'اصلاح سر', 45, 180000, 1),
  ('01JDEVSVC00000000MAHAN0002', '01JDEVSALON0000000000MAHAN', 'facial', 'پاکسازی پوست', 50, 450000, 2),

  ('01JDEVSVC00000000NEGIN0001', '01JDEVSALON0000000000NEGIN', 'haircut', 'اصلاح سر', 45, 180000, 1),
  ('01JDEVSVC00000000NEGIN0002', '01JDEVSALON0000000000NEGIN', 'combo', 'اصلاح سر و ریش', 60, 250000, 2);

-- ----------------------------------------------------------------------------
-- Salon Barbers
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO salon_barbers (id, salon_id, user_id, initial, name, experience_years, specialty) VALUES
  ('01JDEVBRB000000000ARIA0001', '01JDEVSALON00000000000ARIA', '01JDEVUSER0000000000000002', 'آ', 'آریا رستگار', 9, 'متخصص فید و استایل کلاسیک'),
  ('01JDEVBRB000000000ARIA0002', '01JDEVSALON00000000000ARIA', NULL, 'ک', 'کیانوش شریفی', 6, 'طراحی ریش و اصلاح مدرن'),
  ('01JDEVBRB000000000ARIA0003', '01JDEVSALON00000000000ARIA', NULL, 'پ', 'پویا کریمی', 5, 'فیشیال و پاکسازی تخصصی پوست'),
  ('01JDEVBRB00000000ROYAL0001', '01JDEVSALON0000000000ROYAL', '01JDEVUSER0000000000000003', 'س', 'سعید محمدی', 8, 'کوتاهی کلاسیک و مدرن'),
  ('01JDEVBRB00000000ROYAL0002', '01JDEVSALON0000000000ROYAL', NULL, 'ا', 'امیر حسینی', 6, 'طراحی ریش و مراقبت مو'),
  ('01JDEVBRB00000000ROYAL0003', '01JDEVSALON0000000000ROYAL', NULL, 'ر', 'رضا نوروزی', 4, 'پاکسازی و ماسک صورت'),
  ('01JDEVBRB000000000PARS0001', '01JDEVSALON00000000000PARS', NULL, 'پ', 'پارسا احمدی', 7, 'فید تخصصی و استایل مو'),
  ('01JDEVBRB0000SATTARKHAN001', '01JDEVSALON00000SATTARKHAN', NULL, 'ب', 'بهنام فرهمند', 10, 'اصلاح کلاسیک با قیچی'),
  ('01JDEVBRB00000000MAHAN0001', '01JDEVSALON0000000000MAHAN', NULL, 'م', 'ماهان توکلی', 7, 'مدل موی مدرن و ریش'),
  ('01JDEVBRB00000000NEGIN0001', '01JDEVSALON0000000000NEGIN', NULL, 'ا', 'امید جلالی', 8, 'اصلاح سر و ریش VIP');

-- ----------------------------------------------------------------------------
-- Salon Gallery
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO salon_gallery (id, salon_id, image_key, alt_text, sort_order) VALUES
  ('01JDEVGAL000000000ARIA0001', '01JDEVSALON00000000000ARIA', 'public/salons/aria-1.webp', 'فضای داخلی باربرشاپ آریا', 1),
  ('01JDEVGAL000000000ARIA0002', '01JDEVSALON00000000000ARIA', 'public/salons/aria-2.webp', 'ابزار حرفه‌ای باربرشاپ آریا', 2),
  ('01JDEVGAL00000000ROYAL0001', '01JDEVSALON0000000000ROYAL', 'public/salons/royal-1.webp', 'فضای داخلی سالن رویال', 1),
  ('01JDEVGAL000000000PARS0001', '01JDEVSALON00000000000PARS', 'public/salons/pars-1.webp', 'فضای داخلی پارس مدرن', 1);

-- ----------------------------------------------------------------------------
-- Time Slots (UTC timestamps; Asia/Tehran is UTC+03:30)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO time_slots (id, salon_id, barber_id, start_at, end_at, status) VALUES
  ('01JDEVSLT000000000ARIA0001', '01JDEVSALON00000000000ARIA', '01JDEVBRB000000000ARIA0001', '2026-12-08T15:00:00.000Z', '2026-12-08T15:45:00.000Z', 'booked'),
  ('01JDEVSLT000000000ARIA0002', '01JDEVSALON00000000000ARIA', '01JDEVBRB000000000ARIA0001', '2026-12-08T15:45:00.000Z', '2026-12-08T16:30:00.000Z', 'available'),
  ('01JDEVSLT000000000ARIA0003', '01JDEVSALON00000000000ARIA', '01JDEVBRB000000000ARIA0001', '2026-12-08T16:30:00.000Z', '2026-12-08T17:15:00.000Z', 'available'),
  ('01JDEVSLT000000000ARIA0004', '01JDEVSALON00000000000ARIA', '01JDEVBRB000000000ARIA0002', '2026-12-08T15:00:00.000Z', '2026-12-08T15:45:00.000Z', 'available'),
  ('01JDEVSLT000000000ARIA0005', '01JDEVSALON00000000000ARIA', '01JDEVBRB000000000ARIA0003', '2026-12-08T15:45:00.000Z', '2026-12-08T16:35:00.000Z', 'booked'),
  ('01JDEVSLT00000000ROYAL0001', '01JDEVSALON0000000000ROYAL', '01JDEVBRB00000000ROYAL0001', '2026-12-08T13:30:00.000Z', '2026-12-08T14:15:00.000Z', 'available'),
  ('01JDEVSLT00000000ROYAL0002', '01JDEVSALON0000000000ROYAL', '01JDEVBRB00000000ROYAL0001', '2026-11-19T13:30:00.000Z', '2026-11-19T14:15:00.000Z', 'booked');

-- ----------------------------------------------------------------------------
-- Appointments
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO appointments (
  id, booking_code, salon_id, barber_id, slot_id, customer_user_id,
  customer_name, customer_phone, service_ids_json, services_text,
  barber_name, start_at, duration_mins, price, status, status_history_json, reviewed
) VALUES
  (
    '01JDEVAPPT0000000000000001', 'AY-1041', '01JDEVSALON00000000000ARIA',
    '01JDEVBRB000000000ARIA0001', '01JDEVSLT000000000ARIA0001', '01JDEVUSER0000000000000004',
    'رضا کریمی', '09171234567', '["01JDEVSVC000000000ARIA0003"]', 'اصلاح سر و ریش',
    'آریا رستگار', '2026-12-08T15:00:00.000Z', 60, 250000, 'upcoming',
    '[{"status":"pending","at":"2026-12-06T10:00:00.000Z"},{"status":"upcoming","at":"2026-12-06T10:05:00.000Z"}]', 0
  ),
  (
    '01JDEVAPPT0000000000000002', 'AY-1042', '01JDEVSALON00000000000ARIA',
    '01JDEVBRB000000000ARIA0003', '01JDEVSLT000000000ARIA0005', '01JDEVUSER0000000000000005',
    'نیما افشاری', '09179876543', '["01JDEVSVC000000000ARIA0005"]', 'پاکسازی پوست',
    'پویا کریمی', '2026-12-08T15:45:00.000Z', 50, 450000, 'pending',
    '[{"status":"pending","at":"2026-12-06T12:00:00.000Z"}]', 0
  ),
  (
    '01JDEVAPPT0000000000000003', 'AY-1035', '01JDEVSALON0000000000ROYAL',
    '01JDEVBRB00000000ROYAL0001', '01JDEVSLT00000000ROYAL0002', '01JDEVUSER0000000000000004',
    'رضا کریمی', '09171234567', '["01JDEVSVC00000000ROYAL0001"]', 'اصلاح سر',
    'سعید محمدی', '2026-11-19T13:30:00.000Z', 45, 180000, 'completed',
    '[{"status":"pending","at":"2026-11-18T10:00:00.000Z"},{"status":"completed","at":"2026-11-19T14:20:00.000Z"}]', 1
  );

-- ----------------------------------------------------------------------------
-- Reviews
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO reviews (
  id, salon_id, appointment_id, user_id, author_name, rating, comment, moderation_status
) VALUES
  (
    '01JDEVREV00000000000000001', '01JDEVSALON0000000000ROYAL', '01JDEVAPPT0000000000000003',
    '01JDEVUSER0000000000000004', 'رضا کریمی', 4.8,
    'برخورد حرفه‌ای و دقت بالا در زمان‌بندی نوبت. دقیقاً سر ساعت کارم انجام شد.',
    'approved'
  );

-- ----------------------------------------------------------------------------
-- Products (Both central warehouse & partner salon items)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO products (
  id, slug, name, category, price, supply_type, commission_rate,
  seller_salon_id, seller_name, description, specs_json, cover_image_key, stock_qty, popularity
) VALUES
  (
    '01JDEVPRD00000000000000001', 'ay-pro-kit', 'ست اختصاصی مراقبت و استایل آرایشگاه‌یار',
    'پکیج و هدیه', 1480000, 'warehouse', 0, NULL, 'انبار مرکزی آرایشگاه‌یار',
    'پک اختصاصی تأمین‌شده مستقیماً از انبار مرکزی آرایشگاه‌یار شامل واکس مات حرفه‌ای، روغن ریش آرگان، شانه چوبی و ضمانت تعویض فوری.',
    '[{"label":"منبع تأمین","value":"انبار رسمی آرایشگاه‌یار (ارسال مستقیم)"}]',
    'public/products/ay-pro-kit.webp', 25, 105
  ),
  (
    '01JDEVPRD00000000000000002', 'matte-wax', 'واکس مو مات',
    'مراقبت مو و ریش', 350000, 'partner', 12, '01JDEVSALON00000000000ARIA', 'باربرشاپ آریا',
    'واکس حالت‌دهنده مات با ماندگاری بالا بدون ایجاد چربی و سفیدک روی مو.',
    '[{"label":"حجم بسته","value":"۱۰۰ گرم"}]',
    'public/products/matte-wax.webp', 40, 100
  ),
  (
    '01JDEVPRD00000000000000003', 'ay-keratin-serum', 'سرم احیا و کراتین مو آرایشگاه‌یار',
    'مراقبت مو و ریش', 540000, 'warehouse', 0, NULL, 'انبار مرکزی آرایشگاه‌یار',
    'سرم ترمیم‌کننده و ضدوز مو حاوی کراتین هیدرولیز شده و ویتامین E.',
    '[{"label":"حجم","value":"۱۰۰ میلی‌لیتر"}]',
    'public/products/ay-keratin-serum.webp', 30, 99
  ),
  (
    '01JDEVPRD00000000000000004', 'beard-oil', 'روغن ریش',
    'مراقبت مو و ریش', 420000, 'partner', 12, '01JDEVSALON0000000000ROYAL', 'سالن رویال',
    'روغن تقویت‌کننده و نرم‌کننده ریش حاوی روغن آرگان و جوجوبا.',
    '[{"label":"حجم","value":"۵۰ میلی‌لیتر"}]',
    'public/products/beard-oil.webp', 18, 95
  ),
  (
    '01JDEVPRD00000000000000005', 'pro-clipper', 'ماشین اصلاح حرفه‌ای',
    'ابزار آرایشگری', 2800000, 'partner', 15, '01JDEVSALON00000000000PARS', 'پارس مدرن',
    'ماشین اصلاح بی‌سیم با بدنه تمام‌فلزی نقره‌ای و تیغه تیتانیومی.',
    '[{"label":"جنس تیغه","value":"استیل ضدزنگ با روکش تیتانیوم"}]',
    'public/products/pro-clipper.webp', 8, 98
  ),
  (
    '01JDEVPRD00000000000000006', 'ay-sterile-brush', 'ست برس و شانه چوبی دست‌ساز آرایشگاه‌یار',
    'ابزار آرایشگری', 490000, 'warehouse', 0, NULL, 'انبار مرکزی آرایشگاه‌یار',
    'برس ریش موی طبیعی و شانه چوب گردو ضدالکتریسیته ساکن.',
    '[{"label":"جنس بدنه","value":"چوب گردو فرآوری‌شده"}]',
    'public/products/ay-sterile-brush.webp', 35, 93
  ),
  (
    '01JDEVPRD00000000000000007', 'gift-box', 'پکیج هدیه',
    'پکیج و هدیه', 980000, 'partner', 12, '01JDEVSALON00000SATTARKHAN', 'کلاسیک ستارخان',
    'ست هدیه کامل آقایان شامل واکس مو، روغن ریش، شانه چوبی و باکس لوکس.',
    '[{"label":"بسته‌بندی","value":"جعبه سخت لوکس مشکی"}]',
    'public/products/gift-box.webp', 12, 90
  );

INSERT OR IGNORE INTO product_gallery (id, product_id, image_key, alt_text, sort_order) VALUES
  ('01JDEVPGAL0000000000000001', '01JDEVPRD00000000000000001', 'public/products/ay-pro-kit-1.webp', 'ست اختصاصی آرایشگاه‌یار', 1),
  ('01JDEVPGAL0000000000000002', '01JDEVPRD00000000000000002', 'public/products/matte-wax-1.webp', 'واکس مو مات', 1);

-- ----------------------------------------------------------------------------
-- Store Orders
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO store_orders (
  id, order_code, idempotency_key, product_id, product_name, customer_user_id,
  quantity, unit_price, total_price, supply_type, commission_rate, commission_amount,
  platform_net_share, seller_payout, seller_salon_id, seller_name,
  customer_name, customer_phone, delivery_address, delivery_method, channel,
  payment_status, status, tracking_note
) VALUES
  (
    '01JDEVORD00000000000000001', 'ORD-1043', 'dev-seed-ord-1043',
    '01JDEVPRD00000000000000001', 'ست اختصاصی مراقبت و استایل آرایشگاه‌یار', '01JDEVUSER0000000000000004',
    1, 1480000, 1480000, 'warehouse', 0, 0, 1480000, 0,
    NULL, 'انبار مرکزی آرایشگاه‌یار',
    'رضا کریمی', '09171234567', 'شیراز، بلوار معالی‌آباد، مجتمع نگین، طبقه ۳',
    'پیک شهری شیراز', 'online_web', 'paid', 'pending',
    'آماده ارسال مستقیم از انبار مرکزی آرایشگاه‌یار'
  ),
  (
    '01JDEVORD00000000000000002', 'ORD-1042', 'dev-seed-ord-1042',
    '01JDEVPRD00000000000000002', 'واکس مو مات', '01JDEVUSER0000000000000004',
    2, 350000, 700000, 'partner', 12, 84000, 84000, 616000,
    '01JDEVSALON00000000000ARIA', 'باربرشاپ آریا',
    'رضا کریمی', '09171234567', 'شیراز، بلوار معالی‌آباد، مجتمع نگین، طبقه ۳',
    'پیک شهری شیراز', 'online_web', 'paid', 'pending',
    'در انتظار تأیید موجودی توسط باربرشاپ آریا'
  );

-- ----------------------------------------------------------------------------
-- Partner Applications & Documents
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO partner_applications (
  id, salon_name, owner_name, phone, neighborhood, address,
  telegram_id, instagram_id, docs_summary, status
) VALUES
  (
    '01JDEVPAPP0000000000000001', 'آرایشگاه تاج', 'شهاب مرادی', '09173114422',
    'عفیف‌آباد', 'شیراز، خیابان عفیف‌آباد، نبش کوچه ۱۰',
    '@TajBarberShiraz', '@taj.barber.shiraz',
    'پروانه کسب + اجاره‌نامه + کارت ملی + ۴ تصویر سالن', 'pending'
  ),
  (
    '01JDEVPAPP0000000000000002', 'کلاسیک ستارخان', 'بهنام فرهمند', '09175001122',
    'ستارخان', 'شیراز، بلوار ستارخان، روبه‌روی پارک',
    '@ClassicSattarkhan', '@classic.sattarkhan',
    'مدارک کامل و بازرسی حضوری انجام‌شده', 'approved'
  );

INSERT OR IGNORE INTO partner_documents (
  id, application_id, doc_type, r2_key, original_filename, mime_type, size_bytes, sha256
) VALUES
  (
    '01JDEVPDOC0000000000000001', '01JDEVPAPP0000000000000001', 'license',
    'partner-docs/01JDEVPAPP0000000000000001/license.pdf', 'parvane-kasb.pdf',
    'application/pdf', 245760, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );

-- ----------------------------------------------------------------------------
-- Complaints & Complaint Events
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO complaints (
  id, tracking_code, type, salon_id, salon_name, appointment_code,
  topic, description, sender_user_id, sender_name, sender_phone,
  hide_name_from_salon, status, admin_reply
) VALUES
  (
    '01JDEVCMP00000000000000001', 'AY-4829', 'complaint',
    '01JDEVSALON00000000000PARS', 'پارس مدرن (زرگری)', 'AY-1039',
    'تأخیر در نوبت', 'نوبت ساعت ۱۹ رزرو شده بود اما با ۲۰ دقیقه تأخیر پذیرش انجام شد.',
    '01JDEVUSER0000000000000006', 'امیرحسین رضایی', '09174445566',
    0, 'investigating', 'در حال استعلام زمان‌بندی از مدیریت سالن پارس مدرن.'
  );

INSERT OR IGNORE INTO complaint_events (
  id, complaint_id, actor_role, event_type, from_status, to_status, note, is_public
) VALUES
  (
    '01JDEVCMPV0000000000000001', '01JDEVCMP00000000000000001', 'customer',
    'created', NULL, 'new', 'ثبت شکایت توسط کاربر', 1
  ),
  (
    '01JDEVCMPV0000000000000002', '01JDEVCMP00000000000000001', 'admin',
    'status_changed', 'new', 'investigating', 'در حال استعلام زمان‌بندی از مدیریت سالن پارس مدرن.', 1
  );

-- ----------------------------------------------------------------------------
-- Contact Messages
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO contact_messages (id, name, phone, message, is_read) VALUES
  ('01JDEVMSG00000000000000001', 'فرهاد شیرازی', '09173004567', 'سلام، برای ثبت شعبه دوم آرایشگاه در بلوار فرهنگ‌شهر چطور اقدام کنیم؟', 0),
  ('01JDEVMSG00000000000000002', 'مجید حسینی', '09176128899', 'لطفاً محصولات مراقبت ریش برندهای جدید هم در فروشگاه اضافه شود.', 1);

-- ----------------------------------------------------------------------------
-- Site Settings (Singleton row)
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO site_settings (
  id, platform_name, city_label, support_telegram, store_bot_handle,
  support_email, instagram_handle, bale_handle, eitaa_handle, rubika_handle,
  free_registration_active, women_section_notice, announcement_text,
  show_announcement, default_commission_rate
) VALUES (
  'default',
  'آرایشگاه‌یار (ARAYESHGAHYAR)',
  'شروع فعالیت از شهر شیراز',
  'https://t.me/arayeshgahyar',
  'https://t.me/ArayeshgahyarStoreBot',
  'arayeshgahyar@gmail.com',
  'https://instagram.com/arayeshgahyar',
  'https://ble.ir/arayeshgahyar',
  'https://eitaa.com/arayeshgahyar',
  'https://rubika.ir/arayeshgahyar',
  1,
  'بخش آرایشگاه‌های زنانه به‌زودی فعال می‌شود.',
  'ثبت آرایشگاه در دوره راه‌اندازی شیراز کاملاً رایگان است.',
  1,
  12
);

-- ----------------------------------------------------------------------------
-- Initial Audit Log entry for dev seed
-- ----------------------------------------------------------------------------
INSERT OR IGNORE INTO audit_logs (
  id, actor_user_id, actor_role, action, target_type, target_id, metadata_json
) VALUES (
  '01JDEVAUD00000000000000001', NULL, 'system', 'DEV_SEED_APPLIED', 'database', 'dev',
  '{"source":"seeds/dev_seed.sql"}'
);
