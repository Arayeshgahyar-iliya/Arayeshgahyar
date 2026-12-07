PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id                  TEXT PRIMARY KEY,
    email               TEXT COLLATE NOCASE,
    password_hash       TEXT,
    phone               TEXT,
    full_name           TEXT NOT NULL,
    role                TEXT NOT NULL DEFAULT 'customer'
                        CHECK (role IN ('customer', 'barber', 'admin', 'owner')),
    salon_id            TEXT,
    email_verified_at   TEXT,
    phone_verified_at   TEXT,
    totp_secret_enc     TEXT,
    totp_enabled        INTEGER NOT NULL DEFAULT 0
                        CHECK (totp_enabled IN (0, 1)),
    is_active           INTEGER NOT NULL DEFAULT 1
                        CHECK (is_active IN (0, 1)),
    failed_login_count  INTEGER NOT NULL DEFAULT 0
                        CHECK (failed_login_count >= 0),
    locked_until        TEXT,
    password_changed_at TEXT,
    last_login_at       TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT,
    CHECK (email IS NOT NULL OR phone IS NOT NULL),
    CHECK (email IS NULL OR (length(email) BETWEEN 5 AND 254 AND email LIKE '%_@_%.__%')),
    CHECK (phone IS NULL OR (length(phone) = 11 AND phone GLOB '09*' AND phone NOT GLOB '*[^0-9]*'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_active
    ON users(email) WHERE deleted_at IS NULL AND email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_active
    ON users(phone) WHERE deleted_at IS NULL AND phone IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_single_owner
    ON users(role) WHERE role = 'owner' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_role_active
    ON users(role, is_active) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_salon_id
    ON users(salon_id) WHERE salon_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS sessions (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash          TEXT NOT NULL UNIQUE,
    role                TEXT NOT NULL
                        CHECK (role IN ('customer', 'barber', 'admin', 'owner')),
    totp_verified       INTEGER NOT NULL DEFAULT 0
                        CHECK (totp_verified IN (0, 1)),
    ip_address          TEXT,
    user_agent          TEXT,
    rotated_from_id     TEXT REFERENCES sessions(id) ON DELETE SET NULL,
    expires_at          TEXT NOT NULL,
    revoked_at          TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_seen_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active
    ON sessions(user_id, expires_at) WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at
    ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_tokens (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose             TEXT NOT NULL
                        CHECK (purpose IN (
                            'email_verify', 'password_reset',
                            'phone_verify', 'email_change'
                        )),
    token_hash          TEXT NOT NULL UNIQUE,
    target              TEXT,
    attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    expires_at          TEXT NOT NULL,
    used_at             TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose
    ON auth_tokens(user_id, purpose, expires_at) WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires_at
    ON auth_tokens(expires_at);

CREATE TABLE IF NOT EXISTS guest_sessions (
    id                  TEXT PRIMARY KEY,
    cart_json           TEXT NOT NULL DEFAULT '[]',
    booking_draft_json  TEXT NOT NULL DEFAULT '{}',
    customer_name       TEXT,
    customer_phone      TEXT,
    customer_email      TEXT,
    expires_at          TEXT NOT NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_guest_sessions_expires
    ON guest_sessions(expires_at);

CREATE TABLE IF NOT EXISTS salons (
    id                  TEXT PRIMARY KEY,
    slug                TEXT NOT NULL UNIQUE,
    owner_user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
    name                TEXT NOT NULL,
    short_label         TEXT NOT NULL,
    neighborhood        TEXT NOT NULL,
    address             TEXT NOT NULL,
    lat                 REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng                 REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
    gender_target       TEXT NOT NULL DEFAULT 'men'
                        CHECK (gender_target IN ('men', 'women', 'both')),
    phone               TEXT NOT NULL DEFAULT '',
    description         TEXT NOT NULL DEFAULT '',
    instagram_handle    TEXT NOT NULL DEFAULT '',
    telegram_handle     TEXT NOT NULL DEFAULT '',
    rating              REAL NOT NULL DEFAULT 5.0
                        CHECK (rating >= 0 AND rating <= 5),
    review_count        INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
    base_price          INTEGER NOT NULL CHECK (base_price >= 0),
    is_open             INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),
    hours_label         TEXT NOT NULL,
    eta_label           TEXT NOT NULL DEFAULT '',
    distance_km         REAL NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
    cover_image_key     TEXT NOT NULL DEFAULT '',
    is_verified         INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
    status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('pending', 'active', 'suspended')),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_salons_neighborhood_verified
    ON salons(neighborhood, is_verified, status) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_salons_owner_user_id
    ON salons(owner_user_id) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_salons_status_active
    ON salons(status, is_verified) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS salon_working_hours (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    weekday             INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    open_time           TEXT NOT NULL DEFAULT '09:00'
                        CHECK (open_time GLOB '[0-2][0-9]:[0-5][0-9]'),
    close_time          TEXT NOT NULL DEFAULT '21:00'
                        CHECK (close_time GLOB '[0-2][0-9]:[0-5][0-9]'),
    is_closed           INTEGER NOT NULL DEFAULT 0 CHECK (is_closed IN (0, 1)),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (salon_id, weekday),
    CHECK (is_closed = 1 OR close_time > open_time)
);

CREATE TABLE IF NOT EXISTS salon_services (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    code                TEXT NOT NULL,
    name                TEXT NOT NULL,
    duration_mins       INTEGER NOT NULL
                        CHECK (duration_mins > 0 AND duration_mins <= 480),
    price               INTEGER NOT NULL CHECK (price >= 0),
    is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    sort_order          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_salon_services_unique_code
    ON salon_services(salon_id, code) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_salon_services_salon_active
    ON salon_services(salon_id, is_active, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS salon_barbers (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    user_id             TEXT REFERENCES users(id) ON DELETE SET NULL,
    initial             TEXT NOT NULL,
    name                TEXT NOT NULL,
    experience_years    INTEGER NOT NULL DEFAULT 1 CHECK (experience_years >= 0),
    specialty           TEXT NOT NULL,
    is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_salon_barbers_salon_active
    ON salon_barbers(salon_id, is_active) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_salon_barbers_user
    ON salon_barbers(user_id) WHERE user_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS salon_gallery (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    image_key           TEXT NOT NULL,
    alt_text            TEXT NOT NULL,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_salon_gallery_salon_order
    ON salon_gallery(salon_id, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS time_slots (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    barber_id           TEXT NOT NULL REFERENCES salon_barbers(id) ON DELETE CASCADE,
    start_at            TEXT NOT NULL,
    end_at              TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'available'
                        CHECK (status IN ('available', 'held', 'booked', 'blocked')),
    held_until          TEXT,
    held_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
    held_by_guest_id    TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT,
    CHECK (end_at > start_at),
    UNIQUE (salon_id, barber_id, start_at)
);

CREATE INDEX IF NOT EXISTS idx_time_slots_lookup
    ON time_slots(salon_id, status, start_at) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_time_slots_barber_start
    ON time_slots(barber_id, start_at) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS appointments (
    id                  TEXT PRIMARY KEY,
    booking_code        TEXT NOT NULL UNIQUE,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE RESTRICT,
    barber_id           TEXT REFERENCES salon_barbers(id) ON DELETE SET NULL,
    slot_id             TEXT REFERENCES time_slots(id) ON DELETE RESTRICT,
    customer_user_id    TEXT REFERENCES users(id) ON DELETE RESTRICT,
    guest_session_id    TEXT,
    customer_name       TEXT NOT NULL,
    customer_phone      TEXT NOT NULL,
    customer_telegram   TEXT,
    notify_telegram     INTEGER NOT NULL DEFAULT 1 CHECK (notify_telegram IN (0, 1)),
    customer_note       TEXT,
    service_ids_json    TEXT NOT NULL,
    services_text       TEXT NOT NULL,
    barber_name         TEXT NOT NULL,
    start_at            TEXT NOT NULL,
    duration_mins       INTEGER NOT NULL CHECK (duration_mins > 0),
    price               INTEGER NOT NULL CHECK (price >= 0),
    status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN (
                            'pending', 'approved', 'upcoming',
                            'completed', 'canceled', 'rejected'
                        )),
    status_history_json TEXT NOT NULL DEFAULT '[]',
    reviewed            INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1)),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT,
    CHECK (customer_user_id IS NOT NULL OR guest_session_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_active_slot
    ON appointments(slot_id)
    WHERE slot_id IS NOT NULL
      AND status IN ('pending', 'approved', 'upcoming', 'completed')
      AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_customer
    ON appointments(customer_user_id, start_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_salon_status
    ON appointments(salon_id, status, start_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_barber_start
    ON appointments(barber_id, start_at)
    WHERE barber_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS reviews (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    appointment_id      TEXT REFERENCES appointments(id) ON DELETE SET NULL,
    user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_name         TEXT NOT NULL,
    rating              REAL NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment             TEXT NOT NULL,
    salon_reply         TEXT,
    salon_replied_at    TEXT,
    moderation_status   TEXT NOT NULL DEFAULT 'pending'
                        CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
    moderated_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
    moderated_at        TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_one_per_appointment
    ON reviews(appointment_id)
    WHERE appointment_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_salon_approved
    ON reviews(salon_id, moderation_status, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_user
    ON reviews(user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS products (
    id                  TEXT PRIMARY KEY,
    slug                TEXT NOT NULL UNIQUE,
    name                TEXT NOT NULL,
    category            TEXT NOT NULL,
    price               INTEGER NOT NULL CHECK (price >= 0),
    supply_type         TEXT NOT NULL
                        CHECK (supply_type IN ('warehouse', 'partner')),
    commission_rate     INTEGER NOT NULL DEFAULT 0
                        CHECK (commission_rate >= 0 AND commission_rate <= 50),
    seller_salon_id     TEXT REFERENCES salons(id) ON DELETE RESTRICT,
    seller_name         TEXT NOT NULL,
    description         TEXT NOT NULL,
    specs_json          TEXT NOT NULL DEFAULT '[]',
    cover_image_key     TEXT NOT NULL DEFAULT '',
    stock_qty           INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    popularity          INTEGER NOT NULL DEFAULT 0,
    is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT,
    CHECK (
        (supply_type = 'warehouse' AND commission_rate = 0 AND seller_salon_id IS NULL)
        OR
        (supply_type = 'partner' AND seller_salon_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_products_catalog
    ON products(is_active, supply_type, category, popularity DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_seller
    ON products(seller_salon_id) WHERE seller_salon_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS product_gallery (
    id                  TEXT PRIMARY KEY,
    product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    image_key           TEXT NOT NULL,
    alt_text            TEXT NOT NULL,
    sort_order          INTEGER NOT NULL DEFAULT 0,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_product_gallery_order
    ON product_gallery(product_id, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS store_orders (
    id                  TEXT PRIMARY KEY,
    order_code          TEXT NOT NULL UNIQUE,
    idempotency_key     TEXT UNIQUE,
    product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name        TEXT NOT NULL,
    customer_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_session_id    TEXT,
    quantity            INTEGER NOT NULL CHECK (quantity >= 1),
    unit_price          INTEGER NOT NULL CHECK (unit_price >= 0),
    total_price         INTEGER NOT NULL CHECK (total_price >= 0),
    supply_type         TEXT NOT NULL CHECK (supply_type IN ('warehouse', 'partner')),
    commission_rate     INTEGER NOT NULL CHECK (commission_rate >= 0 AND commission_rate <= 50),
    commission_amount   INTEGER NOT NULL CHECK (commission_amount >= 0),
    platform_net_share  INTEGER NOT NULL CHECK (platform_net_share >= 0),
    seller_payout       INTEGER NOT NULL CHECK (seller_payout >= 0),
    seller_salon_id     TEXT REFERENCES salons(id) ON DELETE RESTRICT,
    seller_name         TEXT NOT NULL,
    customer_name       TEXT NOT NULL,
    customer_phone      TEXT NOT NULL,
    telegram_user_id    TEXT,
    delivery_address    TEXT NOT NULL,
    delivery_method     TEXT NOT NULL
                        CHECK (delivery_method IN ('city_courier', 'salon_pickup')),
    channel             TEXT NOT NULL DEFAULT 'online_web'
                        CHECK (channel IN ('online_web', 'telegram_bot', 'admin_manual')),
    payment_status      TEXT NOT NULL DEFAULT 'unpaid'
                        CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
    zarinpal_authority  TEXT UNIQUE,
    zarinpal_ref_id     TEXT,
    paid_at             TEXT,
    status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'canceled')),
    tracking_note       TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT,
    CHECK (total_price = unit_price * quantity),
    CHECK (platform_net_share + seller_payout = total_price),
    CHECK (
        (supply_type = 'warehouse'
            AND commission_rate = 0
            AND commission_amount = 0
            AND seller_payout = 0
            AND platform_net_share = total_price)
        OR
        (supply_type = 'partner' AND platform_net_share = commission_amount)
    ),
    CHECK (customer_user_id IS NOT NULL OR guest_session_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_store_orders_customer
    ON store_orders(customer_user_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_seller_status
    ON store_orders(seller_salon_id, status, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_payment_status
    ON store_orders(payment_status, status, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_store_orders_telegram
    ON store_orders(telegram_user_id, created_at DESC)
    WHERE telegram_user_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS partner_applications (
    id                  TEXT PRIMARY KEY,
    applicant_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
    salon_name          TEXT NOT NULL,
    owner_name          TEXT NOT NULL,
    phone               TEXT NOT NULL,
    neighborhood        TEXT NOT NULL,
    address             TEXT NOT NULL,
    telegram_id         TEXT NOT NULL DEFAULT '',
    instagram_id        TEXT NOT NULL DEFAULT '',
    docs_summary        TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note          TEXT,
    reviewed_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at         TEXT,
    approved_salon_id   TEXT REFERENCES salons(id) ON DELETE SET NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_partner_applications_status
    ON partner_applications(status, created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_partner_applications_applicant
    ON partner_applications(applicant_user_id)
    WHERE applicant_user_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS partner_documents (
    id                  TEXT PRIMARY KEY,
    application_id      TEXT NOT NULL REFERENCES partner_applications(id) ON DELETE CASCADE,
    doc_type            TEXT NOT NULL
                        CHECK (doc_type IN ('license', 'deed', 'national_id', 'salon_photo')),
    storage_key         TEXT NOT NULL UNIQUE,
    original_filename   TEXT NOT NULL,
    mime_type           TEXT NOT NULL,
    size_bytes          INTEGER NOT NULL CHECK (size_bytes > 0),
    sha256              TEXT NOT NULL,
    uploaded_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_partner_documents_app
    ON partner_documents(application_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS complaints (
    id                  TEXT PRIMARY KEY,
    tracking_code       TEXT NOT NULL UNIQUE,
    type                TEXT NOT NULL
                        CHECK (type IN ('complaint', 'review', 'feedback')),
    salon_id            TEXT REFERENCES salons(id) ON DELETE SET NULL,
    salon_name          TEXT NOT NULL,
    appointment_code    TEXT,
    topic               TEXT NOT NULL,
    description         TEXT NOT NULL,
    attachment_key      TEXT,
    sender_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_name         TEXT NOT NULL,
    sender_phone        TEXT NOT NULL,
    hide_name_from_salon INTEGER NOT NULL DEFAULT 0 CHECK (hide_name_from_salon IN (0, 1)),
    status              TEXT NOT NULL DEFAULT 'new'
                        CHECK (status IN ('new', 'investigating', 'resolved')),
    admin_reply         TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_complaints_tracking_phone
    ON complaints(tracking_code, sender_phone) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_complaints_status
    ON complaints(status, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS complaint_events (
    id                  TEXT PRIMARY KEY,
    complaint_id        TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    actor_user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
    actor_role          TEXT NOT NULL
                        CHECK (actor_role IN ('customer', 'barber', 'admin', 'owner', 'system')),
    event_type          TEXT NOT NULL
                        CHECK (event_type IN ('created', 'status_changed', 'admin_replied', 'salon_queried')),
    from_status         TEXT CHECK (from_status IS NULL OR from_status IN ('new', 'investigating', 'resolved')),
    to_status           TEXT CHECK (to_status IS NULL OR to_status IN ('new', 'investigating', 'resolved')),
    note                TEXT NOT NULL,
    is_public           INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_complaint_events_complaint
    ON complaint_events(complaint_id, created_at ASC);

CREATE TABLE IF NOT EXISTS contact_messages (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    phone               TEXT NOT NULL,
    message             TEXT NOT NULL,
    is_read             INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
    read_by             TEXT REFERENCES users(id) ON DELETE SET NULL,
    read_at             TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at          TEXT
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_unread
    ON contact_messages(is_read, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS site_settings (
    id                      TEXT PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
    platform_name           TEXT NOT NULL DEFAULT 'آرایشگاه‌یار',
    city_label              TEXT NOT NULL DEFAULT 'شیراز',
    support_telegram        TEXT NOT NULL DEFAULT '',
    store_bot_handle        TEXT NOT NULL DEFAULT '',
    support_email           TEXT NOT NULL DEFAULT '',
    instagram_handle        TEXT NOT NULL DEFAULT '',
    bale_handle             TEXT NOT NULL DEFAULT '',
    eitaa_handle            TEXT NOT NULL DEFAULT '',
    rubika_handle           TEXT NOT NULL DEFAULT '',
    free_registration_active INTEGER NOT NULL DEFAULT 1 CHECK (free_registration_active IN (0, 1)),
    women_section_notice    TEXT NOT NULL DEFAULT '',
    announcement_text       TEXT NOT NULL DEFAULT '',
    show_announcement       INTEGER NOT NULL DEFAULT 0 CHECK (show_announcement IN (0, 1)),
    default_commission_rate INTEGER NOT NULL DEFAULT 12
                            CHECK (default_commission_rate >= 0 AND default_commission_rate <= 50),
    updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_by              TEXT REFERENCES users(id) ON DELETE SET NULL
);

INSERT OR IGNORE INTO site_settings (id) VALUES ('default');

CREATE TABLE IF NOT EXISTS feature_flags (
    key             TEXT PRIMARY KEY,
    label_fa        TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    is_enabled      INTEGER NOT NULL DEFAULT 0 CHECK (is_enabled IN (0, 1)),
    config_json     TEXT NOT NULL DEFAULT '{}',
    updated_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO feature_flags (key, label_fa, description, is_enabled) VALUES
    ('store',                   'فروشگاه',                 'نمایش و فروش محصولات', 1),
    ('reviews',                 'نظرات',                   'ثبت نظر مشتریان', 1),
    ('women_section',           'بخش سالن‌های بانوان',      'نمایش سالن‌های بانوان', 1),
    ('in_app_notifications',    'پیام‌های داخل سایت',       'ارسال پیام به کاربران داخل سایت', 1),
    ('telegram_bot',            'ربات تلگرام',             'فروش و اعلان از طریق ربات تلگرام', 0),
    ('online_payment',          'پرداخت آنلاین',           'درگاه پرداخت', 0),
    ('sms',                     'پیامک',                   'ارسال پیامک به شماره تلفن', 0),
    ('email_verification',      'تأیید ایمیل',             'ارسال ایمیل تأیید به کاربر', 0),
    ('password_reset_email',    'بازیابی رمز با ایمیل',    'ارسال لینک بازیابی رمز', 0),
    ('email_notifications',     'اعلان ایمیلی',            'ارسال پیام به ایمیل کاربران', 0),
    ('guest_checkout',          'خرید مهمان',              'امکان خرید و رزرو بدون ثبت‌نام', 1),
    ('progressive_forms',       'فرم‌های مرحله‌ای',         'ذخیره مرحله‌ای اطلاعات کاربر', 1);

CREATE TABLE IF NOT EXISTS integrations (
    provider            TEXT PRIMARY KEY
                        CHECK (provider IN ('zarinpal', 'telegram_bot', 'sms', 'email')),
    display_name        TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'disabled'
                        CHECK (status IN ('disabled', 'pending_approval', 'active')),
    public_config_json  TEXT NOT NULL DEFAULT '{}',
    requested_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
    requested_at        TEXT,
    approved_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
    approved_at         TEXT,
    updated_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO integrations (provider, display_name) VALUES
    ('zarinpal',      'درگاه پرداخت'),
    ('telegram_bot',  'ربات تلگرام'),
    ('sms',           'پیامک'),
    ('email',         'ایمیل');

CREATE TABLE IF NOT EXISTS admin_permissions (
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission  TEXT NOT NULL
                CHECK (length(permission) BETWEEN 3 AND 64
                       AND permission NOT GLOB '*[^a-z0-9._*]*'),
    granted_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
    granted_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    expires_at  TEXT,
    PRIMARY KEY (user_id, permission)
);

CREATE INDEX IF NOT EXISTS idx_admin_permissions_permission
    ON admin_permissions(permission);

CREATE TABLE IF NOT EXISTS notifications (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT REFERENCES users(id) ON DELETE CASCADE,
    telegram_user_id    TEXT,
    channel             TEXT NOT NULL
                        CHECK (channel IN ('in_app', 'email', 'sms', 'telegram')),
    type                TEXT NOT NULL DEFAULT 'general',
    title               TEXT NOT NULL DEFAULT '',
    body                TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'queued'
                        CHECK (status IN ('queued', 'sent', 'failed', 'read', 'canceled')),
    error               TEXT,
    attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    scheduled_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    sent_at             TEXT,
    read_at             TEXT,
    created_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (user_id IS NOT NULL OR telegram_user_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_notifications_user
    ON notifications(user_id, created_at DESC) WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_queue
    ON notifications(status, scheduled_at) WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS idx_notifications_telegram
    ON notifications(telegram_user_id, created_at DESC) WHERE telegram_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS telegram_users (
    id                  TEXT PRIMARY KEY,
    telegram_user_id    TEXT NOT NULL UNIQUE,
    chat_id             TEXT NOT NULL,
    username            TEXT,
    first_name          TEXT,
    linked_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
    is_blocked          INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_telegram_users_linked
    ON telegram_users(linked_user_id) WHERE linked_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS telegram_updates (
    update_id           TEXT PRIMARY KEY,
    received_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_telegram_updates_received
    ON telegram_updates(received_at);

CREATE TABLE IF NOT EXISTS audit_logs (
    id                  TEXT PRIMARY KEY,
    actor_user_id       TEXT,
    actor_role          TEXT NOT NULL
                        CHECK (actor_role IN (
                            'customer', 'barber', 'admin', 'owner', 'system', 'anonymous'
                        )),
    action              TEXT NOT NULL,
    target_type         TEXT NOT NULL,
    target_id           TEXT,
    ip_address          TEXT,
    user_agent          TEXT,
    metadata_json       TEXT NOT NULL DEFAULT '{}',
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
    ON audit_logs(actor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_target
    ON audit_logs(target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action
    ON audit_logs(action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
    ON audit_logs(created_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
    SELECT RAISE(ABORT, 'audit_logs is append-only');
END;
