import { newUlid, nowUtcIso } from '../db/client';
import type { Env } from '../types';

const ensuredDbs = new WeakSet<object>();

export interface ProductCategoryRecord {
  id: string;
  name: string;
  shortLabel: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

const DEFAULT_CATEGORIES: { id: string; name: string; shortLabel: string; sortOrder: number }[] = [
  { id: 'cat-tools', name: 'ابزار آرایشگری', shortLabel: 'ابزار آرایشگری', sortOrder: 10 },
  { id: 'cat-hair-beard', name: 'مراقبت مو و ریش', shortLabel: 'مراقبت مو و ریش', sortOrder: 20 },
  { id: 'cat-skincare', name: 'مراقبت پوست', shortLabel: 'مراقبت پوست', sortOrder: 30 },
  { id: 'cat-hygiene', name: 'لوازم بهداشتی', shortLabel: 'لوازم بهداشتی و یکبار مصرف', sortOrder: 40 },
  { id: 'cat-perfume', name: 'عطر و ادکلن', shortLabel: 'عطر و ادکلن', sortOrder: 50 },
  { id: 'cat-gift', name: 'پکیج و هدیه', shortLabel: 'پکیج و هدیه', sortOrder: 60 },
];

/**
 * Idempotently ensures `products.search_keywords` and `product_categories` exist,
 * so live D1 databases work safely even before migration 0014 is applied manually.
 */
export async function ensureProductCatalogEnhancements(db: Env['DB']): Promise<void> {
  if (ensuredDbs.has(db as object)) return;

  try {
    const cols = await db.prepare(`PRAGMA table_info(products)`).all<{ name?: string }>();
    const hasKeywords = (cols.results ?? []).some((c) => c.name === 'search_keywords');
    if (!hasKeywords) {
      try {
        await db.prepare(`ALTER TABLE products ADD COLUMN search_keywords TEXT NOT NULL DEFAULT ''`).run();
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (!msg.includes('duplicate column')) throw err;
      }
    }

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS product_categories (
          id          TEXT PRIMARY KEY,
          name        TEXT NOT NULL UNIQUE,
          short_label TEXT NOT NULL,
          sort_order  INTEGER NOT NULL DEFAULT 10,
          is_active   INTEGER NOT NULL DEFAULT 1,
          created_at  TEXT NOT NULL,
          updated_at  TEXT NOT NULL
        )`
      )
      .run();

    await db
      .prepare(`CREATE INDEX IF NOT EXISTS idx_product_categories_order ON product_categories(sort_order, name)`)
      .run();

    const countRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM product_categories`)
      .first<{ cnt: number }>();

    const now = nowUtcIso();
    if (!countRow || Number(countRow.cnt) === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, 1, ?, ?)`
          )
          .bind(cat.id, cat.name, cat.shortLabel, cat.sortOrder, now, now)
          .run();
      }
    }

    // Preserve any category already assigned to existing products
    const usedCats = await db
      .prepare(`SELECT DISTINCT category FROM products WHERE deleted_at IS NULL AND TRIM(COALESCE(category, '')) != ''`)
      .all<{ category: string }>();

    let nextOrder = 100;
    for (const row of usedCats.results ?? []) {
      const catName = String(row.category || '').trim();
      if (!catName) continue;
      await db
        .prepare(
          `INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        )
        .bind(`cat-${newUlid().toLowerCase().slice(-8)}`, catName, catName, nextOrder, now, now)
        .run();
      nextOrder += 10;
    }

    ensuredDbs.add(db as object);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('duplicate column')) {
      ensuredDbs.add(db as object);
      return;
    }
    throw err;
  }
}

export function normalizeSearchKeywords(input: unknown): string {
  let rawItems: string[] = [];
  if (Array.isArray(input)) {
    rawItems = input.map((item) => String(item ?? ''));
  } else if (typeof input === 'string') {
    rawItems = input.split(/[\n,،;|]+/);
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of rawItems) {
    const item = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!item || item.length < 2) continue;
    const dedupKey = item.toLowerCase().replace(/\u200c/g, ' ');
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    cleaned.push(item);
    if (cleaned.length >= 40) break;
  }
  return cleaned.join('، ');
}

export async function getDefaultCommissionRate(db: Env['DB']): Promise<number> {
  try {
    const row = await db
      .prepare(`SELECT default_commission_rate FROM site_settings WHERE id = 'default'`)
      .first<{ default_commission_rate: number }>();
    const parsed = Number(row?.default_commission_rate);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 50) {
      return Math.floor(parsed);
    }
  } catch {
    // Fallback below
  }
  return 12;
}

export async function generateNextProductSku(db: Env['DB']): Promise<string> {
  const rows = await db
    .prepare(`SELECT sku FROM products WHERE sku IS NOT NULL AND TRIM(sku) != ''`)
    .all<{ sku: string }>();

  let maxNum = 1000;
  const existing = new Set<string>();
  for (const r of rows.results ?? []) {
    const val = String(r.sku || '').trim();
    if (!val) continue;
    existing.add(val.toUpperCase());
    const ayMatch = /^AY-(\d+)$/i.exec(val);
    if (ayMatch) {
      const n = parseInt(ayMatch[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }

  let candidateNum = maxNum + 1;
  while (existing.has(`AY-${candidateNum}`)) {
    candidateNum += 1;
  }
  return `AY-${candidateNum}`;
}

export async function listProductCategories(
  db: Env['DB'],
  activeOnly = true
): Promise<ProductCategoryRecord[]> {
  await ensureProductCatalogEnhancements(db);

  const whereClause = activeOnly ? `WHERE pc.is_active = 1` : '';
  const rows = await db
    .prepare(
      `SELECT pc.id, pc.name, pc.short_label, pc.sort_order, pc.is_active,
              COUNT(CASE WHEN p.deleted_at IS NULL ${activeOnly ? 'AND p.is_active = 1' : ''} THEN p.id END) AS product_count
       FROM product_categories pc
       LEFT JOIN products p ON p.category = pc.name
       ${whereClause}
       GROUP BY pc.id
       ORDER BY pc.sort_order ASC, pc.name ASC`
    )
    .all<{
      id: string;
      name: string;
      short_label: string;
      sort_order: number;
      is_active: number;
      product_count: number;
    }>();

  return (rows.results ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    shortLabel: String(r.short_label || r.name),
    sortOrder: Number(r.sort_order ?? 10),
    isActive: Number(r.is_active) === 1,
    productCount: Number(r.product_count ?? 0),
  }));
}
