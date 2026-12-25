-- 0034: application-level encryption columns for sensitive identity data.
-- Passwords stay one-way PBKDF2 hashes (peppered v2 in application code).
-- Recoverable fields get AES-256-GCM ciphertext columns; email/phone also
-- get peppered HMAC fingerprints for exact lookup without plaintext search.
-- Additive only: existing plaintext columns remain during the phased
-- migration so current logins and panels never break; the owner backfill
-- endpoint fills these columns for existing rows in batches.
ALTER TABLE users ADD COLUMN email_enc TEXT;
ALTER TABLE users ADD COLUMN email_fp TEXT;
ALTER TABLE users ADD COLUMN phone_enc TEXT;
ALTER TABLE users ADD COLUMN phone_fp TEXT;
ALTER TABLE users ADD COLUMN full_name_enc TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_fp_active
  ON users(email_fp) WHERE deleted_at IS NULL AND email_fp IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_fp_active
  ON users(phone_fp) WHERE deleted_at IS NULL AND phone_fp IS NOT NULL;

ALTER TABLE user_addresses ADD COLUMN recipient_name_enc TEXT;
ALTER TABLE user_addresses ADD COLUMN phone_enc TEXT;
ALTER TABLE user_addresses ADD COLUMN address_enc TEXT;
ALTER TABLE user_addresses ADD COLUMN postal_code_enc TEXT;

-- Destination card number: ciphertext column; application reads prefer it
-- and the owner re-save/backfill clears the legacy plaintext column.
ALTER TABLE site_settings ADD COLUMN card_number_enc TEXT;
