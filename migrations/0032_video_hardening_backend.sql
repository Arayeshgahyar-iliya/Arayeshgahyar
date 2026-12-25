-- 0032: unified site/bot product favorites, duplicate receipt-image
-- protection by content hash, and the single-batch checkout guard.
-- Additive only. Apply BEFORE deploying Worker code that reads these
-- objects; do not apply to production without owner approval.

-- Site-account favorites. telegram_favorites (0019) stays for unlinked
-- bot users; when an account is linked the two tables are kept in sync
-- by application code (union on link/read, mirrored writes after that).
CREATE TABLE IF NOT EXISTS user_product_favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_user_product_favorites_user
  ON user_product_favorites(user_id, created_at DESC);

-- Backfill: bot favorites of already-linked accounts appear on the site.
INSERT OR IGNORE INTO user_product_favorites (user_id, product_id, created_at)
SELECT tu.linked_user_id, tf.product_id, tf.created_at
  FROM telegram_favorites tf
  JOIN telegram_users tu ON tu.telegram_user_id = tf.telegram_user_id
 WHERE tu.linked_user_id IS NOT NULL;

-- Duplicate receipt images: the same sanitized image content may hold
-- at most ONE live claim (pending or approved) across all orders and
-- users. A rejected receipt does NOT block a legitimate new attempt:
-- it is outside the partial index, so the same image can be submitted
-- again after a rejection (e.g. wrong amount first, corrected later).
-- Approved stays blocked forever: that image already settled a payment.
--
-- Legacy duplicates must be resolved before the index can be created:
--  1. Later pending duplicates of an earlier pending/approved claim are
--     rejected (first claim wins; the customer can submit a new image).
UPDATE payment_receipts
   SET status = 'rejected',
       reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
       review_note = 'رسید تکراری بسته شد؛ همین عکس رسید قبلاً برای سفارش دیگری ثبت شده بود'
 WHERE status = 'pending'
   AND stored_sha256 IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM payment_receipts earlier
      WHERE earlier.stored_sha256 = payment_receipts.stored_sha256
        AND earlier.id <> payment_receipts.id
        AND (earlier.status = 'approved'
             OR (earlier.status = 'pending'
                 AND (earlier.created_at < payment_receipts.created_at
                      OR (earlier.created_at = payment_receipts.created_at
                          AND earlier.id < payment_receipts.id))))
   );
--  2. Legacy approved duplicates cannot be un-approved (money settled).
--     Keep the hash on the earliest approved claim and clear it on later
--     approved copies, noting why; the image chunks and file_unique_id
--     remain, so the hash is recomputable if ever audited.
UPDATE payment_receipts
   SET stored_sha256 = NULL,
       review_note = review_note || ' [هش عکس تکراری قدیمی پاک شد؛ همین عکس قبلاً برای سفارش دیگری تأیید شده بود]'
 WHERE status = 'approved'
   AND stored_sha256 IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM payment_receipts earlier
      WHERE earlier.stored_sha256 = payment_receipts.stored_sha256
        AND earlier.status = 'approved'
        AND (earlier.created_at < payment_receipts.created_at
             OR (earlier.created_at = payment_receipts.created_at
                 AND earlier.id < payment_receipts.id))
   );
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_receipts_sha_live
  ON payment_receipts(stored_sha256)
  WHERE stored_sha256 IS NOT NULL AND status IN ('pending', 'approved');

-- Single-batch checkout guard: stock decrement + order group + orders +
-- ledger commit or roll back together (D1 batch is one transaction).
-- The group row is inserted only when every physical line still has
-- stock; the guard row then asserts the group exists via CHECK(ok = 1).
-- If stock ran out, ok = 0 violates the CHECK and the WHOLE batch —
-- including any stock already decremented in it — rolls back, so a
-- crash or race can never leak inventory without an order. The guard
-- row is deleted again inside the same batch.
CREATE TABLE IF NOT EXISTS checkout_batch_guard (
  id TEXT PRIMARY KEY,
  ok INTEGER NOT NULL CHECK (ok = 1)
);
