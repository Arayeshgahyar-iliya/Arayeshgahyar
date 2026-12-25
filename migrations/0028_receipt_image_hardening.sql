-- Receipt images are opened, validated, metadata-stripped and renamed on
-- the server; the sanitized copy is stored chunked in D1 (no R2).
ALTER TABLE payment_receipts ADD COLUMN stored_filename TEXT;
ALTER TABLE payment_receipts ADD COLUMN stored_mime TEXT;
ALTER TABLE payment_receipts ADD COLUMN stored_size INTEGER;
ALTER TABLE payment_receipts ADD COLUMN stored_sha256 TEXT;
ALTER TABLE payment_receipts ADD COLUMN image_width INTEGER;
ALTER TABLE payment_receipts ADD COLUMN image_height INTEGER;
CREATE TABLE IF NOT EXISTS payment_receipt_chunks (
  receipt_id TEXT NOT NULL REFERENCES payment_receipts(id),
  chunk_index INTEGER NOT NULL,
  data_b64 TEXT NOT NULL,
  PRIMARY KEY (receipt_id, chunk_index)
);
