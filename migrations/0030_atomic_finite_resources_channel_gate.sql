-- Mandatory real channel membership for bot use.
UPDATE site_settings
   SET telegram_require_channel_join = 1,
       telegram_join_channel = '@arayeshgahyar'
 WHERE id = 'default';

-- A barber cannot have two overlapping active appointments, even when the
-- overlapping times come from different time_slots rows. This is the
-- database backstop behind the atomic slot claim in application code.
CREATE TRIGGER IF NOT EXISTS trg_appointments_no_overlap_insert
BEFORE INSERT ON appointments
WHEN NEW.barber_id IS NOT NULL
 AND NEW.deleted_at IS NULL
 AND NEW.status IN ('pending', 'approved', 'upcoming', 'completed')
 AND EXISTS (
   SELECT 1 FROM appointments a
    WHERE a.barber_id = NEW.barber_id
      AND a.deleted_at IS NULL
      AND a.status IN ('pending', 'approved', 'upcoming', 'completed')
      AND datetime(a.start_at) < datetime(NEW.start_at, '+' || NEW.duration_mins || ' minutes')
      AND datetime(NEW.start_at) < datetime(a.start_at, '+' || a.duration_mins || ' minutes')
 )
BEGIN
  SELECT RAISE(ABORT, 'appointment_overlap');
END;

CREATE TRIGGER IF NOT EXISTS trg_appointments_no_overlap_update
BEFORE UPDATE OF barber_id, start_at, duration_mins, status, deleted_at ON appointments
WHEN NEW.barber_id IS NOT NULL
 AND NEW.deleted_at IS NULL
 AND NEW.status IN ('pending', 'approved', 'upcoming', 'completed')
 AND EXISTS (
   SELECT 1 FROM appointments a
    WHERE a.id <> NEW.id
      AND a.barber_id = NEW.barber_id
      AND a.deleted_at IS NULL
      AND a.status IN ('pending', 'approved', 'upcoming', 'completed')
      AND datetime(a.start_at) < datetime(NEW.start_at, '+' || NEW.duration_mins || ' minutes')
      AND datetime(NEW.start_at) < datetime(a.start_at, '+' || a.duration_mins || ' minutes')
 )
BEGIN
  SELECT RAISE(ABORT, 'appointment_overlap');
END;

-- One live payment claim per order group: one pending receipt and one
-- pending gateway attempt. Older duplicate pendings are closed first so
-- the unique indexes can be created on production data too.
UPDATE payment_receipts
   SET status = 'rejected', reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
       review_note = 'رسید تکراری در انتظار بررسی بسته شد؛ فقط تازه‌ترین رسید بررسی می‌شود'
 WHERE status = 'pending'
   AND EXISTS (
     SELECT 1 FROM payment_receipts newer
      WHERE newer.order_group_id = payment_receipts.order_group_id
        AND newer.status = 'pending'
        AND (newer.created_at > payment_receipts.created_at
             OR (newer.created_at = payment_receipts.created_at AND newer.id > payment_receipts.id))
   );
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_receipts_one_pending
  ON payment_receipts(order_group_id) WHERE status = 'pending';

UPDATE payment_attempts
   SET status = 'failed', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 WHERE status = 'pending'
   AND EXISTS (
     SELECT 1 FROM payment_attempts newer
      WHERE newer.order_group_id = payment_attempts.order_group_id
        AND newer.status = 'pending'
        AND (newer.created_at > payment_attempts.created_at
             OR (newer.created_at = payment_attempts.created_at AND newer.id > payment_attempts.id))
   );
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_attempts_one_pending
  ON payment_attempts(order_group_id) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS rate_limits (
  key_hash TEXT PRIMARY KEY,
  count INTEGER NOT NULL CHECK (count >= 0),
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);
