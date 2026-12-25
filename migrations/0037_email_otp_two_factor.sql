-- Email one-time-code as a second factor, alongside the authenticator
-- app (TOTP). Additive only: existing accounts keep totp behaviour and
-- start with the email method off until the owner enables it with a
-- verified code.
ALTER TABLE users ADD COLUMN otp_2fa_enabled INTEGER NOT NULL DEFAULT 0;
