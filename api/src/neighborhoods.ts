import type { D1DatabaseLike } from './db/client';

export interface NeighborhoodRecord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  sortOrder: number;
  isActive: boolean;
}

export const DEFAULT_SHIRAZ_NEIGHBORHOODS: NeighborhoodRecord[] = [
  { id: 'nh-maalim', name: 'معالی‌آباد', lat: 29.6695, lng: 52.4678, sortOrder: 10, isActive: true },
  { id: 'nh-ghasrodasht', name: 'قصردشت', lat: 29.6442, lng: 52.4955, sortOrder: 20, isActive: true },
  { id: 'nh-zargari', name: 'زرگری', lat: 29.6392, lng: 52.5024, sortOrder: 30, isActive: true },
  { id: 'nh-sattarkhan', name: 'ستارخان', lat: 29.6278, lng: 52.5038, sortOrder: 40, isActive: true },
  { id: 'nh-chamran', name: 'چمران', lat: 29.6548, lng: 52.4875, sortOrder: 50, isActive: true },
  { id: 'nh-mollasadra', name: 'ملاصدرا', lat: 29.6242, lng: 52.5175, sortOrder: 60, isActive: true },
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
          `INSERT OR IGNORE INTO shiraz_neighborhoods (id, name, lat, lng, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, 1)`
        )
        .bind(nh.id, nh.name, nh.lat, nh.lng, nh.sortOrder)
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
    ? `SELECT id, name, lat, lng, sort_order, is_active
       FROM shiraz_neighborhoods
       WHERE is_active = 1
       ORDER BY sort_order ASC, created_at ASC`
    : `SELECT id, name, lat, lng, sort_order, is_active
       FROM shiraz_neighborhoods
       ORDER BY sort_order ASC, created_at ASC`;

  const res = await db.prepare(query).all<{
    id: string;
    name: string;
    lat: number;
    lng: number;
    sort_order: number;
    is_active: number;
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
    };
  });
}
