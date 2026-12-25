-- Text receipt claims: a typed bank reference is only a CLAIM for manual
-- review, never proof of payment. The full tracking number is stored
-- AES-GCM encrypted (key derived from the Worker SESSION_PEPPER secret);
-- a peppered hash enforces one live claim per tracking number across all
-- orders/users. Amount, paid-at time, payer card last-4 and the risk
-- score are stored for the reviewer queue. Additive only.
ALTER TABLE payment_receipts ADD COLUMN text_tracking_hash TEXT;
ALTER TABLE payment_receipts ADD COLUMN text_tracking_ciphertext TEXT;
ALTER TABLE payment_receipts ADD COLUMN text_tracking_masked TEXT;
ALTER TABLE payment_receipts ADD COLUMN text_amount_toman INTEGER;
ALTER TABLE payment_receipts ADD COLUMN text_paid_at TEXT;
ALTER TABLE payment_receipts ADD COLUMN text_card_last4 TEXT;
ALTER TABLE payment_receipts ADD COLUMN text_risk_score INTEGER;
ALTER TABLE payment_receipts ADD COLUMN text_risk_reasons TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_receipts_text_tracking_live
  ON payment_receipts(text_tracking_hash)
  WHERE text_tracking_hash IS NOT NULL AND status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_payment_receipts_text_risk
  ON payment_receipts(receipt_type, status, text_risk_score DESC, created_at DESC);
