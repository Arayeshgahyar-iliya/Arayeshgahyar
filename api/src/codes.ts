import type { Env } from './types';

/**
 * Automatic secure codes for products, orders, bookings, tickets, etc.
 * - Sensitive codes: crypto-random, unguessable, readable alphabet
 *   (no 0/O/1/I/L confusion), grouped with dashes.
 * - Product SKU: readable sequence claimed atomically in the database,
 *   so parallel creates never collide. Never derived from user input.
 * Existing codes are untouched; uniqueness is also enforced by the
 * UNIQUE indexes already on each code column (final guard).
 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 unambiguous chars

export function secureCode(prefix: string, groups = 2, groupLen = 4): string {
  const total = groups * groupLen;
  const chars: string[] = [];
  const buf = new Uint8Array(total * 2);
  while (chars.length < total) {
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b >= 248) continue; // rejection sampling: no modulo bias
      chars.push(ALPHABET[b % ALPHABET.length]);
      if (chars.length === total) break;
    }
  }
  const parts: string[] = [];
  for (let i = 0; i < groups; i++) parts.push(chars.slice(i * groupLen, (i + 1) * groupLen).join(''));
  return `${prefix}-${parts.join('-')}`;
}

const CODE_COLUMNS: Record<string, string> = {
  'store_orders.order_code': 'store_orders',
  'order_groups.group_code': 'order_groups',
  'appointments.booking_code': 'appointments',
  'support_tickets.ticket_code': 'support_tickets',
  'complaints.tracking_code': 'complaints',
  'products.sku': 'products',
};

/** Generate a code and verify it does not already exist (retry on hit). */
export async function generateUniqueCode(
  db: Env['DB'], target: keyof typeof CODE_COLUMNS, prefix: string,
  groups = 2, groupLen = 4
): Promise<string> {
  const table = CODE_COLUMNS[target];
  const column = target.split('.')[1];
  for (let attempt = 0; attempt < 12; attempt++) {
    const code = secureCode(prefix, groups, groupLen);
    const hit = await db.prepare(`SELECT 1 AS x FROM ${table} WHERE ${column} = ? LIMIT 1`)
      .bind(code).first<{ x: number }>().catch(() => null);
    if (!hit) return code;
  }
  // Astronomically unlikely; longer code as final fallback.
  return secureCode(prefix, groups + 1, groupLen);
}

/**
 * Atomic product SKU sequence (AY-1001, AY-1002, ...). One statement
 * claims the next number, so 100 parallel creates get 100 distinct SKUs.
 * Seeded above every existing AY-number; existing SKUs never change.
 */
export async function claimNextProductSku(db: Env['DB']): Promise<string> {
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS code_sequences (name TEXT PRIMARY KEY, value INTEGER NOT NULL)`
  ).run().catch(() => undefined);
  const seed = await db.prepare(
    `SELECT COALESCE(MAX(CAST(substr(sku, 4) AS INTEGER)), 1000) AS m
       FROM products WHERE sku GLOB 'AY-[0-9]*'`
  ).first<{ m: number }>().catch(() => null);
  const base = Math.max(1000, Number(seed?.m ?? 1000));
  const row = await db.prepare(
    `INSERT INTO code_sequences (name, value) VALUES ('product_sku', ?)
     ON CONFLICT(name) DO UPDATE SET value = MAX(value, excluded.value) + 1
     RETURNING value`
  ).bind(base + 1).first<{ value: number }>();
  let n = Number(row?.value ?? base + 1);
  // Skip any pre-existing manual SKU with that number.
  for (let i = 0; i < 1000; i++) {
    const hit = await db.prepare(`SELECT 1 AS x FROM products WHERE UPPER(sku) = ? LIMIT 1`)
      .bind(`AY-${n}`).first<{ x: number }>().catch(() => null);
    if (!hit) return `AY-${n}`;
    const next = await db.prepare(
      `UPDATE code_sequences SET value = value + 1 WHERE name = 'product_sku' RETURNING value`
    ).first<{ value: number }>();
    n = Number(next?.value ?? n + 1);
  }
  return secureCode('AY', 2, 4);
}
