import type { D1DatabaseLike, D1PreparedStatementLike, SqlParam } from './db/client';

/**
 * Single-batch checkout guard (migration 0032).
 *
 * Stock decrement and order creation used to be separate writes: a
 * Worker crash between them leaked inventory (stock gone, no order)
 * and only the in-process catch could roll it back. Now everything —
 * conditional stock decrements, order group, orders, ledger, cart
 * clear — runs in ONE D1 batch, which is a single transaction:
 *
 *   1. The order-group INSERT is conditional on every physical line
 *      still having enough stock (stockAvailableCondition).
 *   2. checkoutGuardInsert asserts the group row exists via
 *      CHECK(ok = 1); if stock ran out, ok = 0 aborts the whole batch
 *      and every decrement inside it rolls back with it.
 *   3. checkoutGuardDelete removes the guard row in the same batch.
 *
 * Callers catch the batch error, roll back any discount reservation
 * (still claimed before the batch — see discounts.ts), and answer
 * "insufficient stock" when a line no longer has stock.
 */

export interface StockLine {
  productId: string;
  quantity: number;
}

/** WHERE-condition fragment: all physical lines have enough stock now. */
export function stockAvailableCondition(lines: StockLine[]): {
  sql: string;
  binds: SqlParam[];
} {
  const merged = new Map<string, number>();
  for (const line of lines) {
    if (line.quantity > 0) {
      merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    }
  }
  if (!merged.size) return { sql: '1 = 1', binds: [] };
  const pairs = [...merged.entries()];
  return {
    sql: `(SELECT COUNT(*) FROM products
             WHERE is_active = 1 AND deleted_at IS NULL
               AND (${pairs.map(() => '(id = ? AND stock_qty >= ?)').join(' OR ')})) = ?`,
    binds: [...pairs.flatMap(([id, qty]) => [id, qty]), pairs.length],
  };
}

/** Assert-in-batch that the order group was really inserted. */
export function checkoutGuardInsert(
  db: D1DatabaseLike,
  groupId: string
): D1PreparedStatementLike {
  return db.prepare(
    `INSERT INTO checkout_batch_guard (id, ok)
     SELECT ?, CASE WHEN EXISTS (SELECT 1 FROM order_groups WHERE id = ?)
                    THEN 1 ELSE 0 END`
  ).bind(groupId, groupId);
}

/** Remove the guard row again, inside the same batch. */
export function checkoutGuardDelete(
  db: D1DatabaseLike,
  groupId: string
): D1PreparedStatementLike {
  return db.prepare(`DELETE FROM checkout_batch_guard WHERE id = ?`).bind(groupId);
}
