import { newUlid, nowUtcIso, type D1DatabaseLike } from './db/client';
import { syncLinkedFavorites } from './favorites';

/**
 * Site-initiated Telegram account linking.
 *
 * Telegram reality this module is built around: a bot can only message a
 * user who has already started it, and only by numeric chat_id. A
 * @username alone can never be resolved to a chat_id by the Bot API.
 * So the website accepts either form:
 *  - numeric id  -> the bot sends a welcome message with a one-time code
 *    and a confirm button to that chat (fails if the bot was never
 *    started, in which case the site falls back to a deep link);
 *  - @username   -> the site returns a one-time t.me deep link; starting
 *    the bot through it completes the link automatically.
 * The link is only finalized after the Telegram side proves ownership
 * (confirm button in the bot, the code typed back into the site, or the
 * deep-link start), so nobody can attach someone else's Telegram account
 * to their site account. Only peppered hashes of codes are stored.
 */

export const TELEGRAM_BOT_USERNAME = 'arayeshgahyarstorebot';

export type TelegramIdentifier =
  | { kind: 'id'; telegramUserId: string }
  | { kind: 'username'; username: string };

/** Parse a user-typed Telegram id / @username / t.me link. Null if invalid. */
export function parseTelegramIdentifier(raw: unknown): TelegramIdentifier | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value || value.length > 80) return null;
  // Accept pasted profile links: https://t.me/name, t.me/name, telegram.me/name
  value = value.replace(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\//i, '');
  value = value.split(/[/?#]/)[0] ?? '';
  if (value.startsWith('@')) value = value.slice(1);
  value = value.trim();
  // Persian/Arabic digits typed on an Iranian keyboard still count as an id.
  const asciiDigits = value.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (/^\d{5,15}$/.test(asciiDigits)) {
    return { kind: 'id', telegramUserId: asciiDigits.replace(/^0+(?=\d)/, '') };
  }
  if (/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(value)) {
    return { kind: 'username', username: value.toLowerCase() };
  }
  return null;
}

/**
 * Finalize a link between a site user and a Telegram user.
 * Returns false (changing nothing) when that Telegram account is already
 * linked to a different site user, so an existing link is never stolen.
 */
export async function finalizeTelegramLink(
  db: D1DatabaseLike,
  userId: string,
  telegramUserId: string,
  username?: string | null
): Promise<boolean> {
  const now = nowUtcIso();
  // The Telegram user may never have talked to the bot through the webhook
  // (numeric-id flow), so make sure the row exists before linking.
  await db.prepare(
    `INSERT INTO telegram_users (id, telegram_user_id, chat_id, username, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(telegram_user_id) DO NOTHING`
  ).bind(newUlid(), telegramUserId, telegramUserId, username ?? null, now, now).run();

  const claim = await db.prepare(
    `UPDATE telegram_users SET linked_user_id = ?, updated_at = ?
      WHERE telegram_user_id = ?
        AND (linked_user_id IS NULL OR linked_user_id = ?)`
  ).bind(userId, now, telegramUserId, userId).run();
  if (claim.meta.changes !== 1) return false;

  // One site account keeps one Telegram account: drop older links.
  await db.prepare(
    `UPDATE telegram_users SET linked_user_id = NULL, updated_at = ?
      WHERE linked_user_id = ? AND telegram_user_id != ?`
  ).bind(now, userId, telegramUserId).run();
  await claimBotOrdersAndSyncFavorites(db, userId, telegramUserId);
  return true;
}

/**
 * After a link is proven, make the two accounts one:
 *  - Claim guest bot orders: only groups/orders whose guest_session_id
 *    is exactly `tg:<this telegram id>` AND whose store_orders carry
 *    the same telegram_user_id, and only while unclaimed. A site order
 *    someone else placed, or a bot order of another Telegram account,
 *    can never be pulled in by linking.
 *  - Union product favorites both ways (site <-> bot).
 * Best-effort: the link itself already succeeded, so a failure here
 * (e.g. favorites migration pending) must not report the link as
 * failed; reads re-sync favorites and a later re-link re-claims.
 */
export async function claimBotOrdersAndSyncFavorites(
  db: D1DatabaseLike,
  userId: string,
  telegramUserId: string
): Promise<void> {
  const guestSessionId = `tg:${telegramUserId}`;
  try {
    await db.batch([
      db.prepare(
        `UPDATE store_orders SET customer_user_id = ?, updated_at = ?
          WHERE guest_session_id = ? AND telegram_user_id = ?
            AND customer_user_id IS NULL AND deleted_at IS NULL`
      ).bind(userId, nowUtcIso(), guestSessionId, telegramUserId),
      db.prepare(
        `UPDATE order_groups SET customer_user_id = ?
          WHERE guest_session_id = ? AND customer_user_id IS NULL
            AND EXISTS (SELECT 1 FROM store_orders o
                         WHERE o.order_group_id = order_groups.id
                           AND o.telegram_user_id = ?
                           AND o.guest_session_id = ?
                           AND o.deleted_at IS NULL)`
      ).bind(userId, guestSessionId, telegramUserId, guestSessionId),
    ]);
  } catch { /* link stands; claim retries on next link */ }
  await syncLinkedFavorites(db, { userId, telegramUserId });
}
