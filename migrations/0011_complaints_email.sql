-- Migration 0011: Add sender_email column to complaints for mandatory email follow-up
ALTER TABLE complaints ADD COLUMN sender_email TEXT;
