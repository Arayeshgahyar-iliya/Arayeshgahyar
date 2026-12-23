-- Secure coordination messages between a customer and their barber,
-- tied to one appointment. No phone numbers are exchanged.
CREATE TABLE IF NOT EXISTS appointment_messages (
    id             TEXT PRIMARY KEY,
    appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
    sender_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    sender_role    TEXT NOT NULL CHECK (sender_role IN ('customer', 'barber')),
    body           TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    read_at        TEXT,
    deleted_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_appointment_messages_appt
    ON appointment_messages(appointment_id, created_at) WHERE deleted_at IS NULL;
