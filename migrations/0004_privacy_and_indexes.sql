-- Migration 0004: Privacy Hardening (Remove exposed personal Gmail), Stale Token Cleanup & Performance Indexes

-- 1. Remove any personal support_email from site_settings so it is never exposed publicly
UPDATE site_settings
SET support_email = '',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = 'default';

-- 2. Purge expired/revoked sessions and expired security challenges/tokens
DELETE FROM sessions
WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
   OR revoked_at IS NOT NULL;

DELETE FROM used_security_challenges
WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

DELETE FROM auth_tokens
WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

-- 3. Composite performance indexes for high-traffic read paths
CREATE INDEX IF NOT EXISTS idx_appointments_guest_start
  ON appointments(guest_session_id, start_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_orders_guest_created
  ON store_orders(guest_session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reviews_salon_status_created
  ON reviews(salon_id, moderation_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_salons_active_rating
  ON salons(status, deleted_at, rating DESC);

CREATE INDEX IF NOT EXISTS idx_products_active_pop
  ON products(is_active, deleted_at, popularity DESC);

CREATE INDEX IF NOT EXISTS idx_partner_apps_created
  ON partner_applications(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created
  ON contact_messages(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_inbox
  ON notifications(user_id, channel, created_at DESC);
