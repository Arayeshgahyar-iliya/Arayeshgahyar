-- Atomic sequences for automatic readable codes (product SKU).
-- Additive only; existing codes are never changed.
CREATE TABLE IF NOT EXISTS code_sequences (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
