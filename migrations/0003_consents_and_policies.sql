-- ============================================================================
-- آرایشگاه‌یار (arayeshgahyar.ir) — Legal Consents & Single-Use Bot Challenges
-- ============================================================================

ALTER TABLE users
  ADD COLUMN accepted_terms_version TEXT;

ALTER TABLE users
  ADD COLUMN accepted_terms_at TEXT;

CREATE TABLE IF NOT EXISTS user_consents (
    id                      TEXT PRIMARY KEY,
    user_id                 TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_session_id        TEXT,
    policy_version          TEXT NOT NULL,
    terms_accepted          INTEGER NOT NULL DEFAULT 1 CHECK (terms_accepted IN (0, 1)),
    privacy_accepted        INTEGER NOT NULL DEFAULT 1 CHECK (privacy_accepted IN (0, 1)),
    payment_policy_accepted INTEGER NOT NULL DEFAULT 1 CHECK (payment_policy_accepted IN (0, 1)),
    cookies_essential       INTEGER NOT NULL DEFAULT 1 CHECK (cookies_essential IN (0, 1)),
    cookies_preferences     INTEGER NOT NULL DEFAULT 0 CHECK (cookies_preferences IN (0, 1)),
    consent_context         TEXT NOT NULL DEFAULT 'site_entry'
                            CHECK (consent_context IN ('site_entry', 'login', 'register', 'guest', 'owner_setup', 'checkout')),
    ip_address              TEXT,
    user_agent              TEXT,
    accepted_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (user_id IS NOT NULL OR guest_session_id IS NOT NULL OR consent_context IN ('site_entry', 'login'))
);

CREATE INDEX IF NOT EXISTS idx_user_consents_user
    ON user_consents(user_id, accepted_at DESC) WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_consents_guest
    ON user_consents(guest_session_id, accepted_at DESC) WHERE guest_session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS used_security_challenges (
    challenge_id    TEXT PRIMARY KEY,
    expires_at      TEXT NOT NULL,
    consumed_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_used_security_challenges_exp
    ON used_security_challenges(expires_at);
