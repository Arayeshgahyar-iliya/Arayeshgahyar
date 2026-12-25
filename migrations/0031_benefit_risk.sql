-- Multi-signal benefit anti-abuse: hashed signals only, no raw PII.
CREATE TABLE IF NOT EXISTS benefit_risk_signals (
  discount_code_id TEXT NOT NULL,
  signal_type TEXT NOT NULL,
  signal_hash TEXT NOT NULL,
  subject_key TEXT NOT NULL,
  claim_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (discount_code_id, signal_type, signal_hash, subject_key)
);
CREATE INDEX IF NOT EXISTS idx_benefit_risk_lookup
  ON benefit_risk_signals(discount_code_id, signal_type, signal_hash);
CREATE INDEX IF NOT EXISTS idx_benefit_risk_retention
  ON benefit_risk_signals(last_seen_at);

CREATE TABLE IF NOT EXISTS benefit_risk_locks (
  discount_code_id TEXT NOT NULL,
  signal_type TEXT NOT NULL,
  signal_hash TEXT NOT NULL,
  subject_key TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (discount_code_id, signal_type, signal_hash)
);

CREATE TABLE IF NOT EXISTS benefit_risk_decisions (
  id TEXT PRIMARY KEY,
  discount_code_id TEXT NOT NULL,
  subject_key TEXT NOT NULL,
  score INTEGER NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('low','medium','high')),
  reasons_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_benefit_risk_decisions_subject
  ON benefit_risk_decisions(subject_key, created_at);
