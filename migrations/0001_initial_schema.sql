-- ============================================================================
-- آرایشگاه‌یار (arayeshgahyar.ir) — Initial Production D1 Schema
-- Migration: 0001_initial_schema.sql
-- Dialect: Cloudflare D1 (SQLite)
-- Rules:
--   * Primary keys: UUID/ULID TEXT
--   * Timestamps: UTC ISO-8601 TEXT (Jalali formatting happens in UI only)
--   * Money: INTEGER in Toman (never REAL/FLOAT)
--   * Soft delete via deleted_at TEXT NULL
--   * Strict CHECK constraints, FKs, and indexes
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- 1. users
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT,
  password_hash TEXT,
  phone TEXT,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'barber', 'admin')),
  salon_id TEXT,
  totp_secret_enc TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0
    CHECK (totp_enabled IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1
    CHECK (is_active IN (0, 1)),
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT,
  CHECK (phone IS NULL OR (length(phone) = 11 AND phone GLOB '09[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_active
  ON users(email)
  WHERE deleted_at IS NULL AND email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_active
  ON users(phone)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_role_active
  ON users(role, is_active)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_salon_id
  ON users(salon_id)
  WHERE salon_id IS NOT NULL AND deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 2. sessions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('customer', 'barber', 'admin')),
  totp_verified INTEGER NOT NULL DEFAULT 0 CHECK (totp_verified IN (0, 1)),
  ip_address TEXT,
  user_agent TEXT,
  rotated_from_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active
  ON sessions(user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
  ON sessions(expires_at);

-- ----------------------------------------------------------------------------
-- 3. salons
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS salons (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  short_label TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  address TEXT NOT NULL,
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  rating REAL NOT NULL DEFAULT 5.0 CHECK (rating >= 0 AND rating <= 5),
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  base_price INTEGER NOT NULL CHECK (base_price >= 0),
  is_open INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),
  hours_label TEXT NOT NULL,
  eta_label TEXT NOT NULL DEFAULT '',
  distance_km REAL NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  telegram_handle TEXT NOT NULL DEFAULT '',
  cover_image_key TEXT NOT NULL DEFAULT '',
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('pending', 'active', 'suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_salons_neighborhood_verified
  ON salons(neighborhood, is_verified, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_salons_owner_user_id
  ON salons(owner_user_id)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 4. salon_services
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS salon_services (
  id TEXT PRIMARY KEY,
  salon_id TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  duration_mins INTEGER NOT NULL CHECK (duration_mins > 0 AND duration_mins <= 480),
  price INTEGER NOT NULL CHECK (price >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_salon_services_unique_code
  ON salon_services(salon_id, code)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_salon_services_salon_active
  ON salon_services(salon_id, is_active, sort_order)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 5. salon_barbers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS salon_barbers (
  id TEXT PRIMARY KEY,
  salon_id TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  initial TEXT NOT NULL,
  name TEXT NOT NULL,
  experience_years INTEGER NOT NULL DEFAULT 1 CHECK (experience_years >= 0),
  specialty TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_salon_barbers_salon_active
  ON salon_barbers(salon_id, is_active)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 6. salon_gallery
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS salon_gallery (
  id TEXT PRIMARY KEY,
  salon_id TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  image_key TEXT NOT NULL,
  alt_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_salon_gallery_salon_order
  ON salon_gallery(salon_id, sort_order)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 7. time_slots
-- Double-booking prevention at DB level via UNIQUE(salon_id, barber_id, start_at)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS time_slots (
  id TEXT PRIMARY KEY,
  salon_id TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  barber_id TEXT NOT NULL REFERENCES salon_barbers(id) ON DELETE CASCADE,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'held', 'booked', 'blocked')),
  held_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT,
  CHECK (end_at > start_at),
  UNIQUE (salon_id, barber_id, start_at)
);

CREATE INDEX IF NOT EXISTS idx_time_slots_lookup
  ON time_slots(salon_id, status, start_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_time_slots_barber_start
  ON time_slots(barber_id, start_at)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 8. appointments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  booking_code TEXT NOT NULL UNIQUE,
  salon_id TEXT NOT NULL REFERENCES salons(id) ON DELETE RESTRICT,
  barber_id TEXT REFERENCES salon_barbers(id) ON DELETE SET NULL,
  slot_id TEXT REFERENCES time_slots(id) ON DELETE RESTRICT,
  customer_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_telegram TEXT,
  notify_telegram INTEGER NOT NULL DEFAULT 1 CHECK (notify_telegram IN (0, 1)),
  customer_note TEXT,
  service_ids_json TEXT NOT NULL,
  services_text TEXT NOT NULL,
  barber_name TEXT NOT NULL,
  start_at TEXT NOT NULL,
  duration_mins INTEGER NOT NULL CHECK (duration_mins > 0),
  price INTEGER NOT NULL CHECK (price >= 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'upcoming', 'completed', 'canceled', 'rejected')),
  status_history_json TEXT NOT NULL DEFAULT '[]',
  reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

-- Guarantees no two active appointments can claim the same time slot,
-- while canceled/rejected appointments release the slot for re-booking.
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_active_slot
  ON appointments(slot_id)
  WHERE slot_id IS NOT NULL
    AND status IN ('pending', 'approved', 'upcoming', 'completed')
    AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_customer
  ON appointments(customer_user_id, start_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_salon_status
  ON appointments(salon_id, status, start_at DESC)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 9. reviews
-- Only customers with completed appointments may review (enforced via FK + API)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  salon_id TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  rating REAL NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL,
  moderation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  moderated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  moderated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_one_per_appointment
  ON reviews(appointment_id)
  WHERE appointment_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_salon_approved
  ON reviews(salon_id, moderation_status, created_at DESC)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 10. products
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('warehouse', 'partner')),
  commission_rate INTEGER NOT NULL DEFAULT 0
    CHECK (commission_rate >= 0 AND commission_rate <= 50),
  seller_salon_id TEXT REFERENCES salons(id) ON DELETE RESTRICT,
  seller_name TEXT NOT NULL,
  description TEXT NOT NULL,
  specs_json TEXT NOT NULL DEFAULT '[]',
  cover_image_key TEXT NOT NULL DEFAULT '',
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  popularity INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT,
  CHECK (
    (supply_type = 'warehouse' AND commission_rate = 0 AND seller_salon_id IS NULL)
    OR
    (supply_type = 'partner' AND seller_salon_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_products_catalog
  ON products(is_active, supply_type, category, popularity DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_seller
  ON products(seller_salon_id)
  WHERE seller_salon_id IS NOT NULL AND deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 11. product_gallery
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_gallery (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  image_key TEXT NOT NULL,
  alt_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_product_gallery_order
  ON product_gallery(product_id, sort_order)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 12. store_orders
-- Financial totals & commission breakdown are computed server-side only.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS store_orders (
  id TEXT PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  customer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  total_price INTEGER NOT NULL CHECK (total_price >= 0),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('warehouse', 'partner')),
  commission_rate INTEGER NOT NULL CHECK (commission_rate >= 0 AND commission_rate <= 50),
  commission_amount INTEGER NOT NULL CHECK (commission_amount >= 0),
  platform_net_share INTEGER NOT NULL CHECK (platform_net_share >= 0),
  seller_payout INTEGER NOT NULL CHECK (seller_payout >= 0),
  seller_salon_id TEXT REFERENCES salons(id) ON DELETE RESTRICT,
  seller_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  delivery_method TEXT NOT NULL
    CHECK (delivery_method IN ('پیک شهری شیراز', 'تحویل حضوری در سالن')),
  channel TEXT NOT NULL DEFAULT 'online_web'
    CHECK (channel IN ('online_web', 'telegram_bot', 'admin_manual')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  zarinpal_authority TEXT UNIQUE,
  zarinpal_ref_id TEXT,
  paid_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'canceled')),
  tracking_note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT,
  CHECK (total_price = unit_price * quantity),
  CHECK (platform_net_share + seller_payout = total_price),
  CHECK (
    (supply_type = 'warehouse' AND commission_rate = 0 AND commission_amount = 0 AND seller_payout = 0 AND platform_net_share = total_price)
    OR
    (supply_type = 'partner' AND platform_net_share = commission_amount)
  )
);

CREATE INDEX IF NOT EXISTS idx_store_orders_customer
  ON store_orders(customer_user_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_seller_status
  ON store_orders(seller_salon_id, status, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_payment_status
  ON store_orders(payment_status, status, created_at DESC)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 13. partner_applications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS partner_applications (
  id TEXT PRIMARY KEY,
  applicant_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  salon_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  address TEXT NOT NULL,
  telegram_id TEXT NOT NULL DEFAULT '',
  instagram_id TEXT NOT NULL DEFAULT '',
  docs_summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  approved_salon_id TEXT REFERENCES salons(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_partner_applications_status
  ON partner_applications(status, created_at DESC)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 14. partner_documents
-- Stored in private R2 bucket; accessed via admin-only short-lived signed URLs.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS partner_documents (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES partner_applications(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL
    CHECK (doc_type IN ('license', 'deed', 'national_id', 'salon_photo')),
  r2_key TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256 TEXT NOT NULL,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_partner_documents_app
  ON partner_documents(application_id)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 15. complaints
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  tracking_code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('complaint', 'review', 'feedback')),
  salon_id TEXT REFERENCES salons(id) ON DELETE SET NULL,
  salon_name TEXT NOT NULL,
  appointment_code TEXT,
  topic TEXT NOT NULL,
  description TEXT NOT NULL,
  attachment_r2_key TEXT,
  sender_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL,
  sender_phone TEXT NOT NULL,
  hide_name_from_salon INTEGER NOT NULL DEFAULT 0 CHECK (hide_name_from_salon IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'investigating', 'resolved')),
  admin_reply TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_complaints_tracking_phone
  ON complaints(tracking_code, sender_phone)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_complaints_status
  ON complaints(status, created_at DESC)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 16. complaint_events
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS complaint_events (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL
    CHECK (actor_role IN ('customer', 'barber', 'admin', 'system')),
  event_type TEXT NOT NULL
    CHECK (event_type IN ('created', 'status_changed', 'admin_replied', 'salon_queried')),
  from_status TEXT
    CHECK (from_status IN ('new', 'investigating', 'resolved') OR from_status IS NULL),
  to_status TEXT
    CHECK (to_status IN ('new', 'investigating', 'resolved') OR to_status IS NULL),
  note TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_complaint_events_complaint
  ON complaint_events(complaint_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 17. contact_messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  read_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_unread
  ON contact_messages(is_read, created_at DESC)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 18. site_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS site_settings (
  id TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  platform_name TEXT NOT NULL,
  city_label TEXT NOT NULL,
  support_telegram TEXT NOT NULL,
  store_bot_handle TEXT NOT NULL,
  support_email TEXT NOT NULL,
  instagram_handle TEXT NOT NULL,
  bale_handle TEXT NOT NULL,
  eitaa_handle TEXT NOT NULL,
  rubika_handle TEXT NOT NULL,
  free_registration_active INTEGER NOT NULL DEFAULT 1
    CHECK (free_registration_active IN (0, 1)),
  women_section_notice TEXT NOT NULL,
  announcement_text TEXT NOT NULL,
  show_announcement INTEGER NOT NULL DEFAULT 1
    CHECK (show_announcement IN (0, 1)),
  default_commission_rate INTEGER NOT NULL DEFAULT 12
    CHECK (default_commission_rate >= 0 AND default_commission_rate <= 50),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 19. audit_logs
-- Append-only security & administrative audit trail
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL
    CHECK (actor_role IN ('customer', 'barber', 'admin', 'system', 'anonymous')),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
  ON audit_logs(actor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_target
  ON audit_logs(target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action
  ON audit_logs(action, created_at DESC);
