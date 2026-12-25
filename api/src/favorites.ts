import { nowUtcIso, type D1DatabaseLike } from './db/client';

/**
 * Unified product favorites for site and Telegram bot.
 *
 * Two stores exist on purpose: `user_product_favorites` for site
 * accounts and `telegram_favorites` (0019) for bot users who may never
 * link a site account. Unlinked bot users keep working exactly as
 * before. Once linked, the two are one list: linking unions both sides,
 * reads union again (cheap, idempotent, heals any missed mirror), and
 * every add/remove mirrors to the other side in the same batch.
 */

export interface FavoriteProductRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  brand: string | null;
  price: number;
  discount_price: number | null;
  stock_qty: number;
  delivery_type: string;
  cover_image_key: string;
  card_image_key: string;
  created_at: string;
}

/**
 * Union site and bot favorites for a linked pair. Accepts whichever side
 * the caller knows. Returns false (changing nothing) when the pair is
 * not linked or the favorites migration is not applied yet, so bot
 * favorites never break on a pending migration.
 */
export async function syncLinkedFavorites(
  db: D1DatabaseLike,
  pair: { userId?: string | null; telegramUserId?: string | null }
): Promise<boolean> {
  try {
    let userId = pair.userId ?? null;
    let telegramUserId = pair.telegramUserId ?? null;
    if (!userId && telegramUserId) {
      const row = await db.prepare(
        `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = ?`
      ).bind(telegramUserId).first<{ linked_user_id: string | null }>();
      userId = row?.linked_user_id ?? null;
    }
    if (!telegramUserId && userId) {
      const row = await db.prepare(
        `SELECT telegram_user_id FROM telegram_users WHERE linked_user_id = ? LIMIT 1`
      ).bind(userId).first<{ telegram_user_id: string }>();
      telegramUserId = row?.telegram_user_id ?? null;
    }
    if (!userId || !telegramUserId) return false;
    await db.batch([
      db.prepare(
        `INSERT OR IGNORE INTO user_product_favorites (user_id, product_id, created_at)
         SELECT ?, product_id, created_at FROM telegram_favorites
          WHERE telegram_user_id = ?`
      ).bind(userId, telegramUserId),
      db.prepare(
        `INSERT OR IGNORE INTO telegram_favorites (telegram_user_id, product_id, created_at)
         SELECT ?, product_id, created_at FROM user_product_favorites
          WHERE user_id = ?`
      ).bind(telegramUserId, userId),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function listFavoriteProducts(
  db: D1DatabaseLike,
  userId: string
): Promise<FavoriteProductRow[]> {
  const rows = await db.prepare(
    `SELECT p.id, p.slug, p.name, p.category, p.brand, p.price,
            p.discount_price, p.stock_qty, p.delivery_type,
            p.cover_image_key, p.card_image_key, f.created_at
       FROM user_product_favorites f
       JOIN products p ON p.id = f.product_id
      WHERE f.user_id = ? AND p.is_active = 1 AND p.deleted_at IS NULL
      ORDER BY f.created_at DESC LIMIT 100`
  ).bind(userId).all<FavoriteProductRow>();
  return rows.results;
}

/** Add on the site side and mirror to the linked bot account, if any. */
export async function addFavoriteProduct(
  db: D1DatabaseLike,
  userId: string,
  productId: string
): Promise<number> {
  const now = nowUtcIso();
  const results = await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO user_product_favorites (user_id, product_id, created_at)
       VALUES (?, ?, ?)`
    ).bind(userId, productId, now),
    db.prepare(
      `INSERT OR IGNORE INTO telegram_favorites (telegram_user_id, product_id, created_at)
       SELECT telegram_user_id, ?, ? FROM telegram_users WHERE linked_user_id = ?`
    ).bind(productId, now, userId),
  ]);
  return results[0].meta.changes;
}

/** Remove from the site side and from the linked bot account, if any. */
export async function removeFavoriteProduct(
  db: D1DatabaseLike,
  userId: string,
  productId: string
): Promise<number> {
  const results = await db.batch([
    db.prepare(
      `DELETE FROM user_product_favorites WHERE user_id = ? AND product_id = ?`
    ).bind(userId, productId),
    db.prepare(
      `DELETE FROM telegram_favorites
        WHERE product_id = ?
          AND telegram_user_id IN (SELECT telegram_user_id FROM telegram_users
                                    WHERE linked_user_id = ?)`
    ).bind(productId, userId),
  ]);
  return results[0].meta.changes;
}
