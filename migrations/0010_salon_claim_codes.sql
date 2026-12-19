-- Migration 0010: Unique single-use salon owner claim codes
CREATE TABLE IF NOT EXISTS salon_claim_codes (
    id                  TEXT PRIMARY KEY,
    salon_id            TEXT NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
    code_hash           TEXT NOT NULL UNIQUE,
    code_hint           TEXT NOT NULL,
    target_phone        TEXT NOT NULL DEFAULT '',
    recipient_note      TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'claimed', 'revoked')),
    expires_at          TEXT NOT NULL,
    created_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    claimed_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    claimed_at          TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_salon_claim_codes_salon_status
    ON salon_claim_codes(salon_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_salon_claim_codes_hash
    ON salon_claim_codes(code_hash);
