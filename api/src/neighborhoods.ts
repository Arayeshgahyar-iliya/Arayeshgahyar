import type { D1DatabaseLike } from './db/client';
import { SHIRAZ_NEIGHBORHOODS_OSM } from './shirazNeighborhoodsData';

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

export const DEFAULT_SHIRAZ_NEIGHBORHOODS: NeighborhoodRecord[] = SHIRAZ_NEIGHBORHOODS_OSM;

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

  // Persian alphabetical order is enforced here, in the server, so a
  // neighborhood the owner adds by hand lands in its alphabetical place
  // in every dropdown automatically — sort_order is only a tiebreaker.
  const sorted = [...res.results].sort((a, b) =>
    normalizePersianNeighborhoodName(String(a.name)).localeCompare(
      normalizePersianNeighborhoodName(String(b.name)), 'fa'));
  return sorted.map((r) => {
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
