-- ============================================================================
-- آرایشگاه‌یار (arayeshgahyar.ir) — D1 Chunked Private Document Storage
-- Eliminates mandatory R2 billing requirement by storing encrypted-in-transit
-- private partner documents inside D1 when R2 is not bound.
-- ============================================================================

ALTER TABLE partner_documents
  ADD COLUMN storage_provider TEXT NOT NULL DEFAULT 'd1'
  CHECK (storage_provider IN ('d1', 'r2'));

CREATE TABLE IF NOT EXISTS partner_document_chunks (
    document_id     TEXT NOT NULL REFERENCES partner_documents(id) ON DELETE CASCADE,
    chunk_index     INTEGER NOT NULL CHECK (chunk_index >= 0),
    data_b64        TEXT NOT NULL,
    PRIMARY KEY (document_id, chunk_index)
);
