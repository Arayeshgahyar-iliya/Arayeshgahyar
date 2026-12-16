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
  ('nh-mollasadra', 'ملاصدرا', 29.6242, 52.5175, 60, 1),
  ('nh-afifabad', 'عفیف‌آباد', 29.6345, 52.4970, 70, 1),
  ('nh-farhangshahr', 'فرهنگ‌شهر', 29.6560, 52.4630, 80, 1),
  ('nh-ghoddousi-sharghi', 'قدوسی شرقی', 29.6285, 52.5140, 90, 1),
  ('nh-ghoddousi-gharbi', 'قدوسی غربی', 29.6290, 52.5015, 100, 1),
  ('nh-tachara', 'تاچارا', 29.6620, 52.4540, 110, 1),
  ('nh-sadra', 'صدرا', 29.7400, 52.4000, 120, 1),
  ('nh-sanaye', 'صنایع', 29.6850, 52.4420, 130, 1),
  ('nh-shohadayearafat', 'شهدای عرفات', 29.6480, 52.4730, 140, 1),
  ('nh-zand', 'زند', 29.6150, 52.5420, 150, 1),
  ('nh-namazi', 'نمازی', 29.6215, 52.5310, 160, 1),
  ('nh-hafezieh', 'حافظیه', 29.6330, 52.5560, 170, 1),
  ('nh-saadi', 'سعدی', 29.6340, 52.5790, 180, 1),
  ('nh-zargari-keshavarz', 'کشاورز', 29.6370, 52.5180, 190, 1),
  ('nh-besat', 'بعثت', 29.6315, 52.5230, 200, 1),
  ('nh-motahhari', 'مطهری (زرگری/معالی‌آباد)', 29.6510, 52.4910, 210, 1),
  ('nh-jahad-sazandegi', 'جهاد سازندگی', 29.6360, 52.4820, 220, 1),
  ('nh-shohadaye-valiasr', 'ولی‌عصر', 29.6255, 52.5260, 230, 1),
  ('nh-amirkabir', 'امیرکبیر', 29.5910, 52.5590, 240, 1),
  ('nh-modarres', 'مدرس', 29.5930, 52.5380, 250, 1),
  ('nh-farhangian', 'فرهنگیان', 29.5860, 52.5220, 260, 1),
  ('nh-golkhosh', 'گلخوش', 29.6050, 52.5210, 270, 1),
  ('nh-podonak', 'پودنک', 29.6650, 52.5380, 280, 1),
  ('nh-shahrak-golestan', 'شهرک گلستان', 29.6780, 52.4250, 290, 1),
  ('nh-shahrak-bahonar', 'شهرک باهنر', 29.6540, 52.5480, 300, 1),
  ('nh-shahrak-safaieyeh', 'صفاییه', 29.6190, 52.5350, 310, 1),
  ('nh-dastgheib', 'دستغیب', 29.6120, 52.5580, 320, 1),
  ('nh-khalili', 'خلیلی', 29.6270, 52.5200, 330, 1),
  ('nh-tohid', 'توحید', 29.6220, 52.5360, 340, 1),
  ('nh-shohadayearm', 'ارم', 29.6410, 52.5250, 350, 1),
  ('nh-kuye-zahra', 'کوی زهرا', 29.6020, 52.5450, 360, 1),
  ('nh-rahmat', 'رحمت', 29.5950, 52.5750, 370, 1),
  ('nh-fazilat', 'فضیلت', 29.5820, 52.5520, 380, 1),
  ('nh-beheshti', 'بهشتی', 29.6080, 52.5120, 390, 1),
  ('nh-daneshjoo', 'دانشجو', 29.6470, 52.4960, 400, 1);
