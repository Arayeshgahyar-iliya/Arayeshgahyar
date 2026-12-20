import type { Env } from '../types';

const ensuredDbs = new WeakSet<object>();

/**
 * Ensures reply and sender tracking columns exist on `contact_messages`
 * idempotently so older D1 databases continue working without errors.
 */
export async function ensureContactMessagesReplyColumns(db: Env['DB']): Promise<void> {
  if (ensuredDbs.has(db as object)) return;
  const requiredColumns: { name: string; ddl: string }[] = [
    { name: 'sender_user_id', ddl: 'ALTER TABLE contact_messages ADD COLUMN sender_user_id TEXT' },
    { name: 'admin_reply', ddl: 'ALTER TABLE contact_messages ADD COLUMN admin_reply TEXT' },
    { name: 'replied_by', ddl: 'ALTER TABLE contact_messages ADD COLUMN replied_by TEXT' },
    { name: 'replied_at', ddl: 'ALTER TABLE contact_messages ADD COLUMN replied_at TEXT' },
  ];

  const cols = await db.prepare(`PRAGMA table_info(contact_messages)`).all<{ name?: string }>();
  const existing = new Set((cols.results ?? []).map((c) => String(c.name ?? '')));

  for (const col of requiredColumns) {
    if (existing.has(col.name)) continue;
    try {
      await db.prepare(col.ddl).run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.toLowerCase().includes('duplicate column')) {
        throw err;
      }
    }
  }
  ensuredDbs.add(db as object);
}
