import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseTextReceipt, jalaliToGregorian } from '../api/src/routes/telegram/guard';
import { encryptTracking, decryptTracking, submitTextReceiptClaim } from '../api/src/textReceipt';
import { sanitizeAvatarImage } from '../api/src/media';

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import apiApp from '../api/src/index';
import type { D1DatabaseLike, D1PreparedStatementLike, D1QueryResult, SqlParam } from '../api/src/db/client';
import type { Env } from '../api/src/types';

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
  return { prepare: (q) => wrap(q), async batch(statements) {
    const run = async () => { sqlite.exec('BEGIN IMMEDIATE;');
      try { const out = []; for (const st of statements) out.push(await st.run());
        sqlite.exec('COMMIT;'); return out as never; }
      catch (e) { sqlite.exec('ROLLBACK;'); throw e; } };
    const result = queue.then(run, run); queue = result.catch(() => undefined);
    return result as never; } };
}
function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort())
    sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf-8'));
  const env: Env = { DB: adapter(sqlite), APP_ORIGIN: 'http://localhost:3000',
    ENVIRONMENT: 'development', SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy',
    OTP_PEPPER: 'test-otp-pepper-32-chars-minimum-entropy', PAYMENT_ENABLED: 'false' };
  return { sqlite, env };
}
class Client {
  cookies = new Map<string,string>();
  constructor(private env: Env, private ip: string) {}
  async fetch(pathname: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Origin', 'http://localhost:3000'); headers.set('CF-Connecting-IP', this.ip);
    if (this.cookies.size) headers.set('Cookie', [...this.cookies].map(([k,v]) => `${k}=${v}`).join('; '));
    const res = await apiApp.fetch(new Request(`http://localhost:3000${pathname}`, { ...init, headers }), this.env);
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const [pair] = raw.split(';'); const i = pair.indexOf('=');
      if (i > 0) this.cookies.set(pair.slice(0,i).trim(), pair.slice(i+1).trim());
    }
    return res;
  }
  async json(pathname: string, method = 'GET', body?: unknown) {
    const res = await this.fetch(pathname, { method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) as Record<string, unknown> };
  }
  async challenge() {
    const ch = await this.json('/api/v1/security/challenge');
    const salt = String(ch.data.powSalt); const prefix = String(ch.data.powPrefix ?? '000');
    let nonce = 0;
    while (!crypto.createHash('sha256').update(`${salt}:${nonce}`).digest('hex').startsWith(prefix)) nonce++;
    await new Promise((r) => setTimeout(r, 480));
    return { captcha_token: String(ch.data.challengeToken), pow_nonce: String(nonce) };
  }
  async register(email: string, phone: string, owner = false) {
    const r = await this.json(owner ? '/api/v1/auth/bootstrap-owner' : '/api/v1/auth/register', 'POST', {
      full_name: 'کاربر تست', email, phone, password: 'StrongPass!234',
      accept_policies: true, ...(await this.challenge()) });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return String((r.data.user as { id: string }).id);
  }
}


const NOW = Date.parse('2025-12-25T12:00:00Z'); // 15:30 Tehran, 1404/10/04
const good = (over = '') => `شماره پیگیری: 123456789\nمبلغ: 570000 تومان\nتاریخ و ساعت واریز: 1404/10/04 15:00\nچهار رقم آخر کارت شما: 1234${over}`;

test('text receipt parser: Jalali, Persian digits, Rial, strict rejects', () => {
  assert.deepEqual(jalaliToGregorian(1404, 10, 4), [2025, 12, 25]);
  const ok = parseTextReceipt(good(), 570000, '2025-12-25T08:00:00Z', NOW);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.tracking, '123456789');
    assert.equal(ok.value.paidAtIso, '2025-12-25T11:30:00.000Z');
  }
  const fa = parseTextReceipt(
    'شماره پیگیری: ۹۸۷۶۵۴۳۲۱\nمبلغ: ۵٬۷۰۰٬۰۰۰ ریال\nتاریخ و ساعت واریز: ۱۴۰۴/۱۰/۰۴ ۱۵:۰۰\nچهار رقم آخر کارت: ۴۳۲۱',
    570000, '2025-12-25T08:00:00Z', NOW);
  assert.equal(fa.ok, true);
  // amount mismatch / full card / future / pre-order / junk / link / repeated
  assert.equal(parseTextReceipt(good().replace('570000', '560000'), 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt(good('\n6037991234567890'), 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt(good().replace('15:00', '16:30'), 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt(good(), 570000, '2025-12-25T13:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt('سلام پرداخت کردم ممنون', 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt(good('\nhttps://evil.example'), 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt(good().replace('123456789', '111111111'), 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
  assert.equal(parseTextReceipt(good().replace('کارت شما: 1234', 'کارت شما: 1111'), 570000, '2025-12-25T08:00:00Z', NOW).ok, false);
});

test('tracking number is encrypted at rest, hash-only uniqueness', async () => {
  const cipher = await encryptTracking('pepper-pepper-pepper-pepper', '123456789');
  assert.ok(!cipher.includes('123456789'));
  assert.equal(await decryptTracking('pepper-pepper-pepper-pepper', cipher), '123456789');
  assert.equal(await decryptTracking('wrong-pepper-wrong-pepper-wrong', cipher), null);
});

async function seedOrder(db: D1DatabaseLike, tg: string, total = 570000) {
  const gid = `g-${Math.random().toString(36).slice(2, 10)}`;
  await db.prepare(
    `INSERT INTO order_groups (id, group_code, guest_session_id, subtotal_amount, shipping_fee, discount_amount, total_amount, delivery_method, delivery_address, customer_name, customer_phone, payment_status, created_at, payment_expires_at)
     VALUES (?, ?, 'guest-test', ?, 0, 0, ?, 'salon_pickup', 'تحویل حضوری', 'مشتری تست', '09170000000', 'unpaid', strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour'), strftime('%Y-%m-%dT%H:%M:%fZ','now','+2 hours'))`
  ).bind(gid, gid.toUpperCase(), total, total).run();
  await db.prepare(
    `INSERT INTO products (id, slug, name, category, price, supply_type, commission_rate, seller_name, description, stock_qty, is_active)
     VALUES (?, ?, 'محصول تست', 'ابزار', ?, 'warehouse', 0, 'انبار', 'توضیح', 5, 1)
     ON CONFLICT(id) DO NOTHING`
  ).bind('prod-text-receipt', 'prod-text-receipt', total).run();
  await db.prepare(
    `INSERT INTO store_orders (id, order_code, order_group_id, product_id, product_name, guest_session_id, telegram_user_id, quantity, unit_price, total_price, supply_type, commission_rate, commission_amount, platform_net_share, seller_payout, seller_name, customer_name, customer_phone, delivery_address, delivery_method, channel, payment_status, status, created_at)
     VALUES (?, ?, ?, 'prod-text-receipt', 'محصول تست', 'guest-test', ?, 1, ?, ?, 'warehouse', 0, 0, ?, 0, 'انبار', 'مشتری تست', '09170000000', 'تحویل حضوری', 'salon_pickup', 'telegram_bot', 'unpaid', 'pending', strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour'))`
  ).bind(`${gid}-o`, `ORD-${gid}`, gid, tg, total, total, total).run();
  return gid;
}
const claimText = () => {
  const d = new Date(Date.now() - 10 * 60_000);
  const p = (n: number) => String(n).padStart(2, '0');
  const tehran = new Date(d.getTime() + 3.5 * 3600_000);
  return `شماره پیگیری: 555123456\nمبلغ: 570000 تومان\nتاریخ و ساعت واریز: ${tehran.getUTCFullYear()}/${p(tehran.getUTCMonth() + 1)}/${p(tehran.getUTCDate())} ${p(tehran.getUTCHours())}:${p(tehran.getUTCMinutes())}\nچهار رقم آخر کارت شما: 4321`;
};

test('text claim never pays by itself; duplicate tracking and races lose', async () => {
  const { env: seedEnv } = setup(); const db = seedEnv.DB;
  const pepper = 'test-pepper-test-pepper-test-pepper';
  const g1 = await seedOrder(db, '777001');
  const r1 = await submitTextReceiptClaim(db, pepper,
    { groupId: g1, telegramUserId: '777001', rawText: claimText() });
  assert.equal(r1.ok, true, JSON.stringify(r1));
  const group = await db.prepare(`SELECT payment_status FROM order_groups WHERE id = ?`)
    .bind(g1).first<{ payment_status: string }>();
  assert.equal(group?.payment_status, 'pending'); // not paid
  const row = await db.prepare(
    `SELECT receipt_type, text_tracking_masked, text_risk_score, text_tracking_ciphertext FROM payment_receipts WHERE order_group_id = ?`
  ).bind(g1).first<{ receipt_type: string; text_tracking_masked: string; text_risk_score: number; text_tracking_ciphertext: string }>();
  assert.equal(row?.receipt_type, 'text');
  assert.ok(!row!.text_tracking_ciphertext.includes('555123456'));
  assert.ok((row?.text_risk_score ?? 0) >= 25);
  // same tracking on another order/user = duplicate
  const g2 = await seedOrder(db, '777002');
  const dup = await submitTextReceiptClaim(db, pepper,
    { groupId: g2, telegramUserId: '777002', rawText: claimText() });
  assert.equal(dup.ok, false);
  // stranger cannot attach a claim to someone else's order
  const g3 = await seedOrder(db, '777003');
  const stranger = await submitTextReceiptClaim(db, pepper,
    { groupId: g3, telegramUserId: '999999', rawText: claimText().replace('555123456', '555999888') });
  assert.equal(stranger.ok, false);
  // concurrent identical claims: exactly one wins
  const g4 = await seedOrder(db, '777004');
  const g5 = await seedOrder(db, '777005');
  const text = claimText().replace('555123456', '777123456');
  const [a, b] = await Promise.all([
    submitTextReceiptClaim(db, pepper, { groupId: g4, telegramUserId: '777004', rawText: text }),
    submitTextReceiptClaim(db, pepper, { groupId: g5, telegramUserId: '777005', rawText: text }),
  ]);
  assert.equal([a, b].filter((x) => x.ok).length, 1);
});

function png(width: number, height: number, extra: number[] = []): Uint8Array {
  const ihdr = new Uint8Array(8 + 4 + 4 + 13 + 4);
  ihdr.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(8, 13); ihdr.set([0x49, 0x48, 0x44, 0x52], 12);
  dv.setUint32(16, width); dv.setUint32(20, height);
  ihdr[24] = 8; ihdr[25] = 2;
  const iend = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
  const idat = new Uint8Array(4 + 4 + 1200 + 4);
  new DataView(idat.buffer).setUint32(0, 1200);
  idat.set([0x49, 0x44, 0x41, 0x54], 4); idat.fill(7, 8, 1208);
  return new Uint8Array([...ihdr, ...idat, ...iend, ...extra]);
}

test('avatar sanitizer: real content only, polyglot and oversize rejected', () => {
  const ok = sanitizeAvatarImage(png(512, 512));
  assert.ok(ok); assert.match(ok!.filename, /^avatar-[0-9a-f]{32}\.png$/);
  assert.equal(sanitizeAvatarImage(png(512, 512, [0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74])), null);
  assert.equal(sanitizeAvatarImage(png(4000, 4000)), null);
  assert.equal(sanitizeAvatarImage(png(64, 64)), null);
  assert.equal(sanitizeAvatarImage(new TextEncoder().encode('<?php system($_GET[0]); ?>'.repeat(80))), null);
  assert.notEqual(sanitizeAvatarImage(png(512, 512))!.filename, ok!.filename);
});

test('avatar upload route: self only, replaces old, private serve', async () => {
  const { env } = setup();
  const owner = new Client(env, '127.0.0.21');
  const alice = new Client(env, '127.0.0.22');
  const bob = new Client(env, '127.0.0.23');
  await owner.register('owner@test.local', '09170000021', true);
  const aliceId = await alice.register('alice@test.local', '09170000022');
  await bob.register('bob@test.local', '09170000023');
  const upload = async (client: Client, entityId: string) => {
    const form = new FormData();
    form.set('entityType', 'user_avatar'); form.set('entityId', entityId);
    form.set('file', new File([png(400, 400) as BlobPart], 'me.png', { type: 'image/png' }));
    return client.fetch('/api/v1/media/upload', { method: 'POST', body: form });
  };
  const first = await upload(alice, aliceId);
  assert.equal(first.status, 201);
  const firstBody = await first.json() as { id: string; url: string };
  assert.ok(!firstBody.url.includes(aliceId));
  assert.equal((await upload(bob, aliceId)).status, 403);
  assert.equal((await bob.fetch(firstBody.url)).status, 404);
  assert.equal((await alice.fetch(firstBody.url)).status, 200);
  assert.equal((await owner.fetch(firstBody.url)).status, 200);
  const second = await upload(alice, aliceId);
  assert.equal(second.status, 201);
  assert.equal((await alice.fetch(firstBody.url)).status, 404);
  const live = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM media_assets WHERE entity_type='user_avatar' AND entity_id=? AND deleted_at IS NULL`
  ).bind(aliceId).first<{ n: number }>();
  assert.equal(live?.n, 1);
});

test('video UI layer is wired: toast, slide-over, OTP, settings, motion', () => {
  const read = (p: string) => readFileSync(p, 'utf8');
  assert.match(read('src/components/Toast.tsx'), /count: existing\.count \+ 1/);
  assert.match(read('src/components/Toast.tsx'), /errors stay until closed/);
  assert.match(read('src/App.tsx'), /ToastProvider/);
  assert.doesNotMatch(read('src/pages/ProductDetailPage.tsx'), /window\.alert/);
  assert.match(read('src/components/SlideOver.tsx'), /onPrev/);
  assert.match(read('src/components/dashboard/admin/CardPaymentPanel.tsx'), /SlideOver/);
  const otpInput = read('src/components/OtpCodeInput.tsx');
  assert.match(otpInput, /autoComplete="one-time-code"/);
  assert.match(otpInput, /inputMode="numeric"/);
  assert.equal((otpInput.match(/<input/g) ?? []).length, 1, 'mobile OS autofill needs one real OTP input, not six');
  assert.doesNotMatch(read('src/pages/LoginPage.tsx'), /SettingsGroup title="کد ورود ایمیل"|با رقم ششم خودکار بررسی می‌شود/);
  assert.match(read('src/pages/LoginPage.tsx'), /OtpCodeInput/);
  assert.match(read('src/pages/MiniAppPage.tsx'), /ay-settings-row/);
  assert.match(read('src/pages/MiniAppPage.tsx'), /miniapp\/text-receipt/);
  assert.match(read('src/index.css'), /prefers-reduced-motion/);
  assert.match(read('src/index.css'), /ay-stagger/);
  assert.match(read('docs/REPOSITORY_PRIVACY_FA.md'), /GitHub Pages/);
  const migrations = readdirSync('migrations').filter((f) => f.startsWith('0033'));
  assert.equal(migrations.length, 1);
});
