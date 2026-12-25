-- Recovery codes also stored AES-256-GCM encrypted (code_enc) beside the
-- one-way hash, so the owner of the account can see which codes are used
-- after re-authenticating. Verification still uses only the hash.
ALTER TABLE totp_recovery_codes ADD COLUMN code_enc TEXT;
