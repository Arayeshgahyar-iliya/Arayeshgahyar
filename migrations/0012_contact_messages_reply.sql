ALTER TABLE contact_messages ADD COLUMN sender_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE contact_messages ADD COLUMN admin_reply TEXT;
ALTER TABLE contact_messages ADD COLUMN replied_by TEXT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE contact_messages ADD COLUMN replied_at TEXT;
