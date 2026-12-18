import type { D1DatabaseLike } from './db/client';

export interface NeighborhoodRecord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  sortOrder: number;
  isActive: boolean;
  cityType: 'shiraz_neighborhood' | 'nearby_city';
}

export function normalizePersianNeighborhoodName(name: string): string {
  return name
    .trim()
    .replace(/\u200c+/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ');
}

export const DEFAULT_SHIRAZ_NEIGHBORHOODS: NeighborhoodRecord[] = [
  { id: 'nh-maalim', name: 'معالی‌آباد', lat: 29.6695, lng: 52.4678, sortOrder: 10, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-ghasrodasht', name: 'قصردشت', lat: 29.6442, lng: 52.4955, sortOrder: 20, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-zargari', name: 'زرگری', lat: 29.6392, lng: 52.5024, sortOrder: 30, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-sattarkhan', name: 'ستارخان', lat: 29.6278, lng: 52.5038, sortOrder: 40, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-chamran', name: 'چمران', lat: 29.6548, lng: 52.4875, sortOrder: 50, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-mollasadra', name: 'ملاصدرا', lat: 29.6242, lng: 52.5175, sortOrder: 60, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-zerehi', name: 'زرهی (پاسداران)', lat: 29.6225, lng: 52.4970, sortOrder: 65, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-afifabad', name: 'عفیف‌آباد', lat: 29.6345, lng: 52.4970, sortOrder: 70, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-esteghlal', name: 'بلوار استقلال', lat: 29.6195, lng: 52.5015, sortOrder: 75, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-farhangshahr', name: 'فرهنگ‌شهر', lat: 29.6560, lng: 52.4630, sortOrder: 80, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-kuye-vahdat', name: 'کوی وحدت', lat: 29.6660, lng: 52.4785, sortOrder: 85, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-ghoddousi-sharghi', name: 'قدوسی شرقی', lat: 29.6285, lng: 52.5140, sortOrder: 90, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-hemat-shomali', name: 'همت شمالی', lat: 29.6335, lng: 52.4875, sortOrder: 95, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-ghoddousi-gharbi', name: 'قدوسی غربی', lat: 29.6290, lng: 52.5015, sortOrder: 100, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-hemat-jonoubi', name: 'همت جنوبی', lat: 29.6155, lng: 52.4840, sortOrder: 105, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-tachara', name: 'تاچارا', lat: 29.6620, lng: 52.4540, sortOrder: 110, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-sadra', name: 'صدرا', lat: 29.7400, lng: 52.4000, sortOrder: 120, isActive: true, cityType: 'nearby_city' },
  { id: 'nh-sanaye', name: 'صنایع', lat: 29.6850, lng: 52.4420, sortOrder: 130, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-abrishami', name: 'ابریشمی', lat: 29.6485, lng: 52.5050, sortOrder: 145, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-zand', name: 'زند', lat: 29.6150, lng: 52.5420, sortOrder: 150, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-namazi', name: 'نمازی', lat: 29.6215, lng: 52.5310, sortOrder: 160, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-azadi', name: 'بلوار آزادی', lat: 29.6245, lng: 52.5385, sortOrder: 175, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-hafezieh', name: 'حافظیه', lat: 29.6330, lng: 52.5560, sortOrder: 170, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-saadi', name: 'سعدی', lat: 29.6340, lng: 52.5790, sortOrder: 180, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-nasr', name: 'بلوار نصر', lat: 29.6330, lng: 52.5890, sortOrder: 195, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-besat', name: 'بعثت', lat: 29.6315, lng: 52.5230, sortOrder: 200, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-shohadayearm', name: 'ارم', lat: 29.6410, lng: 52.5250, sortOrder: 350, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-shahrak-golestan', name: 'شهرک گلستان', lat: 29.6780, lng: 52.4250, sortOrder: 290, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-vafajr', name: 'شهرک والفجر', lat: 29.5990, lng: 52.4790, sortOrder: 275, isActive: true, cityType: 'shiraz_neighborhood' },
  { id: 'nh-shahcheragh', name: 'بافت تاریخی و شاهچراغ', lat: 29.6088, lng: 52.5435, sortOrder: 385, isActive: true, cityType: 'shiraz_neighborhood' },
];

export function isValidIranCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 24 &&
    lat <= 40 &&
    lng >= 44 &&
    lng <= 64
  );
}

export function normalizeIranCoords(latInput: unknown, lngInput: unknown): { lat: number; lng: number } {
  const lat = Number(latInput);
  const lng = Number(lngInput);
  if (isValidIranCoords(lat, lng)) {
    return {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    };
  }
  return { lat: 29.625, lng: 52.515 };
}

export async function ensureNeighborhoodsTable(db: D1DatabaseLike): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS shiraz_neighborhoods (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        lat REAL NOT NULL DEFAULT 29.625,
        lng REAL NOT NULL DEFAULT 52.515,
        sort_order INTEGER NOT NULL DEFAULT 100,
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        city_type TEXT NOT NULL DEFAULT 'shiraz_neighborhood',
        normalized_name TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )`
    )
    .run();

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM shiraz_neighborhoods`)
    .first<{ cnt: number }>();

  if (Number(countRow?.cnt ?? 0) === 0) {
    const stmts = DEFAULT_SHIRAZ_NEIGHBORHOODS.map((nh) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active, city_type, normalized_name)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .bind(nh.id, nh.name, nh.lat, nh.lng, nh.sortOrder, nh.cityType, normalizePersianNeighborhoodName(nh.name))
    );
    if (stmts.length > 0) {
      await db.batch(stmts);
    }
  }
}

export async function listNeighborhoods(
  db: D1DatabaseLike,
  activeOnly = true
): Promise<NeighborhoodRecord[]> {
  await ensureNeighborhoodsTable(db);
  const query = activeOnly
    ? `SELECT id, name, lat, lng, sort_order, is_active, COALESCE(city_type, 'shiraz_neighborhood') AS city_type
       FROM shiraz_neighborhoods
       WHERE is_active = 1
       ORDER BY sort_order ASC, created_at ASC`
    : `SELECT id, name, lat, lng, sort_order, is_active, COALESCE(city_type, 'shiraz_neighborhood') AS city_type
       FROM shiraz_neighborhoods
       ORDER BY sort_order ASC, created_at ASC`;

  const res = await db.prepare(query).all<{
    id: string;
    name: string;
    lat: number;
    lng: number;
    sort_order: number;
    is_active: number;
    city_type: string;
  }>();

  return res.results.map((r) => {
    const coords = normalizeIranCoords(r.lat, r.lng);
    return {
      id: String(r.id),
      name: String(r.name),
      lat: coords.lat,
      lng: coords.lng,
      sortOrder: Number(r.sort_order ?? 100),
      isActive: Number(r.is_active) === 1,
      cityType: r.city_type === 'nearby_city' ? 'nearby_city' : 'shiraz_neighborhood',
    };
  });
}
