import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import type { D1DatabaseLike, D1PreparedStatementLike, D1QueryResult, SqlParam } from '../api/src/db/client';
import { DiscountError, reserveDiscountUsage } from '../api/src/discounts';
import { normalizeEmail, normalizePhoneFa } from '../api/src/risk';

function adapter(sqlite: DatabaseSync): D1DatabaseLike {
  let queue: Promise<unknown> = Promise.resolve();
  const wrap = (query: string, bound: SqlParam[] = []): D1PreparedStatementLike => ({
    bind(...values: SqlParam[]) { return wrap(query, values); },
    async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
      const row = sqlite.prepare(query).get(...(bound as SQLInputValue[])) as Record<string, unknown> | undefined;
      return row ? ((col ? row[col] : row) as T) : null;
    },
    async all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>> {
      return { results: sqlite.prepare(query).all(...(bound as SQLInputValue[])) as T[], success: true, meta: { changes: 0 } };
    },
    async run(): Promise<D1QueryResult<never>> {
      const info = sqlite.prepare(query).run(...(bound as SQLInputValue[]));
      return { results: [], success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
    },
  });
  return {
    prepare: (q) => wrap(q),
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
      const run = async () => {
        sqlite.exec('BEGIN IMMEDIATE;');
        try {
          const out: D1QueryResult<T>[] = [];
          for (const s of statements) out.push((await s.run()) as D1QueryResult<T>);
          sqlite.exec('COMMIT;'); return out;
        } catch (e) { sqlite.exec('ROLLBACK;'); throw e; }
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}

const PEPPER = 'test-risk-pepper-32-chars-minimum-value';
function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort())
    sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf-8'));
  sqlite.exec(`
    INSERT INTO discount_codes (id, code, kind, value, max_uses, max_uses_per_user, is_active, created_at, updated_at)
    VALUES ('dc-1','WELCOME10','percent',10,NULL,1,1,datetime('now'),datetime('now'));
    INSERT INTO users (id,email,password_hash,full_name,role,created_at) VALUES
      ('u-old','old@test.local','x','کاربر قدیمی','customer',datetime('now','-30 days')),
      ('u-new','new@test.local','x','کاربر تازه','customer',datetime('now'));
  `);
  return { sqlite, db: adapter(sqlite) };
}
const lines = [{ productId: 'p1', category: 'ابزار', lineTotal: 200000 }];
const claim = (db: D1DatabaseLike, userKey: string, risk: Record<string, unknown>, userId?: string) =>
  reserveDiscountUsage(db, {
    rawCode: 'WELCOME10', lines, userKey, userId: userId ?? null, preciseErrors: true,
    risk: { pepper: PEPPER, ...risk } as never,
  });

test('normalization: gmail dots/plus and phone formats collapse to one identity', () => {
  assert.equal(normalizeEmail('A.B+promo@GoogleMail.com').normalized, 'ab@gmail.com');
  assert.equal(normalizeEmail('x@mailinator.com').disposable, true);
  assert.equal(normalizePhoneFa('+98 917 000 0001'), '09170000001');
  assert.equal(normalizePhoneFa('۰۹۱۷۰۰۰۰۰۰۱'), '09170000001');
});

test('bypass with different email/IP/device but same phone+address is denied benefit only', async () => {
  const { db } = setup();
  await claim(db, 'user:u-old', {
    email: 'first@gmail.com', phone: '09170000001', ip: '1.1.1.1', deviceId: 'device-aaaa',
    address: 'شیراز خیابان قصردشت پلاک ۱۲', recipientName: 'علی رضایی',
  }, 'u-old');
  // New email, new IP, new device/browser (incognito) — same phone/address.
  await assert.rejects(
    claim(db, 'user:u-new', {
      email: 'second@outlook.com', phone: '+989170000001', ip: '2.2.2.2', deviceId: 'device-bbbb',
      userAgent: 'OtherBrowser', address: 'شیراز، خیابان قصردشت، پلاک ۱۲', recipientName: 'علی رضایی',
    }, 'u-new'),
    (e: unknown) => e instanceof DiscountError && e.code === 'discount_risk_high'
      && /خرید عادی/.test(e.message) && /پشتیبانی/.test(e.message));
});

test('gmail alias reuse across devices is caught; shared IP alone does not block real user', async () => {
  const { db } = setup();
  await claim(db, 'user:a', { email: 'a.b@gmail.com', phone: '09170000002', ip: '3.3.3.3', deviceId: 'device-cccc' });
  await assert.rejects(
    claim(db, 'user:b', { email: 'ab+offer@googlemail.com', phone: '09170000003', ip: '4.4.4.4', deviceId: 'device-dddd' }),
    (e: unknown) => e instanceof DiscountError && e.code === 'discount_risk_verification');
  // Different real person on same shared IP/device (family tablet), own
  // phone/email/address: allowed (weak signals only).
  const ok = await claim(db, 'user:family', {
    email: 'family@test.local', phone: '09170000004', ip: '3.3.3.3', deviceId: 'device-cccc',
    address: 'تهران خیابان ولیعصر پلاک ۹۹', recipientName: 'مریم محمدی',
  }, 'u-old');
  assert.ok(ok.discountAmount > 0);
});

test('medium risk: disposable email + new account needs verification, verified passes', async () => {
  const { sqlite, db } = setup();
  await assert.rejects(
    claim(db, 'user:u-new', { email: 'x@mailinator.com', phone: '09170000005', ip: '5.5.5.5', deviceId: 'device-eeee' }, 'u-new'),
    (e: unknown) => e instanceof DiscountError && e.code === 'discount_risk_verification');
  sqlite.exec(`UPDATE users SET email_verified_at = datetime('now') WHERE id = 'u-new';`);
  const ok = await claim(db, 'user:u-new', {
    email: 'real@test.local', phone: '09170000005', ip: '5.5.5.5', deviceId: 'device-eeee',
  }, 'u-new');
  assert.ok(ok.discountAmount > 0);
});

test('concurrent identities with same phone: exactly one benefit claim wins', async () => {
  const { db } = setup();
  const results = await Promise.allSettled([
    claim(db, 'user:x1', { email: 'x1@test.local', phone: '09170000006', ip: '6.6.6.6', deviceId: 'device-1111', address: 'شیراز معالی آباد پلاک ۱', recipientName: 'رضا احمدی' }),
    claim(db, 'user:x2', { email: 'x2@test.local', phone: '09170000006', ip: '7.7.7.7', deviceId: 'device-2222', address: 'شیراز معالی آباد پلاک ۱', recipientName: 'رضا احمدی' }),
    claim(db, 'tg:999', { phone: '09170000006', telegramUserId: '999', address: 'شیراز معالی آباد پلاک ۱', recipientName: 'رضا احمدی' }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
});

test('house/hotel: five real users on one shared IP/modem all keep the benefit', async () => {
  const { db } = setup();
  const people = [
    ['person1@test.local', '09170000101', 'سارا احمدی', 'اتاق ۱۰۱ هتل نمونه شیراز'],
    ['person2@test.local', '09170000102', 'رضا محمدی', 'اتاق ۱۰۲ هتل نمونه شیراز'],
    ['person3@test.local', '09170000103', 'مریم کریمی', 'اتاق ۱۰۳ هتل نمونه شیراز'],
    ['person4@test.local', '09170000104', 'علی حسینی', 'اتاق ۱۰۴ هتل نمونه شیراز'],
    ['person5@test.local', '09170000105', 'زهرا رضایی', 'اتاق ۱۰۵ هتل نمونه شیراز'],
  ] as const;
  const results = await Promise.all(people.map(([email, phone, name, address], i) =>
    claim(db, `user:hotel-${i}`, {
      email, phone, ip: '185.10.10.10', deviceId: `hotel-device-${i}`,
      userAgent: 'Mozilla/5.0 (same hotel wifi)', address, recipientName: name,
    })));
  assert.equal(results.length, 5);
  assert.ok(results.every((r) => r.discountAmount > 0));
});
