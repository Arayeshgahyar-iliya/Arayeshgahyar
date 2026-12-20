import type { Env } from '../types';

const ensuredDbs = new WeakSet<object>();

/**
 * Ensures the `sender_email` column exists on `complaints` safely and idempotently
 * so older D1 databases without migration 0011 continue working without errors.
 */
export async function ensureComplaintsEmailColumn(db: Env['DB']): Promise<void> {
  if (ensuredDbs.has(db as object)) return;
  try {
    const cols = await db.prepare(`PRAGMA table_info(complaints)`).all<{ name?: string }>();
    const hasEmail = (cols.results ?? []).some((c: { name?: string }) => c.name === 'sender_email');
    if (!hasEmail) {
      await db.prepare(`ALTER TABLE complaints ADD COLUMN sender_email TEXT`).run();
    }
    ensuredDbs.add(db as object);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('duplicate column')) {
      ensuredDbs.add(db as object);
      return;
    }
    throw err;
  }
}

export function normalizeLatinDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function normalizeIranPhone(input: unknown): string {
  return normalizeLatinDigits(String(input ?? ''))
    .replace(/[\s\-()]/g, '')
    .trim();
}
