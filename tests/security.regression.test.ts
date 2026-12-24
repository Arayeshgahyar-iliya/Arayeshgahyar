import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { hashPassword, hashSessionToken, hashWithPepper } from '../api/src/auth';
import apiApp from '../api/src/index';
import { stripImageMetadata } from '../api/src/media';
import { getPayableGroup, reviewPaymentReceipt } from '../api/src/payments';
import type { D1DatabaseLike, D1PreparedStatementLike, D1QueryResult, SqlParam } from '../api/src/db/client';
import type { Env } from '../api/src/types';

function adapter(sqlite: DatabaseSync): D1DatabaseLike {
  const wrap = (query: string, bound: SqlParam[] = []): D1PreparedStatementLike => ({
    bind(...values: SqlParam[]) { return wrap(query, values); },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const row = sqlite.prepare(query).get(...(bound as SQLInputValue[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      return (colName ? (row[colName] ?? null) : row) as T | null;
    },
    async all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>> {
      return { results: sqlite.prepare(query).all(...(bound as SQLInputValue[])) as T[], success: true, meta: { changes: 0 } };
    },
    async run(): Promise<D1QueryResult<never>> {
      const info = sqlite.prepare(query).run(...(bound as SQLInputValue[]));
      return { results: [], success: true, meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) } };
    },
  });
  return {
    prepare: (query: string) => wrap(query),
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        const results: D1QueryResult<T>[] = [];
        for (const s of statements) results.push((await s.run()) as D1QueryResult<T>);
        sqlite.exec('COMMIT;');
        return results;
      } catch (err) { sqlite.exec('ROLLBACK;'); throw err; }
    },
  };
}

const PEPPER = 'test-session-pepper-32-chars-minimum-entropy';

function setup(envOverrides: Partial<Env> = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(fs.readFileSync(path.join(dir, file), 'utf-8'));
  }
  sqlite.exec(`
    UPDATE feature_flags SET is_enabled = 1 WHERE key = 'telegram_bot';
    UPDATE integrations SET status = 'active' WHERE provider = 'telegram_bot';
    INSERT INTO products (id, slug, name, category, price, supply_type, commission_rate, seller_name, description, stock_qty, is_active)
    VALUES ('prod-1','prod-1','محصول تست','ابزار',200000,'warehouse',0,'انبار','توضیح',5,1);
  `);
  const env: Env = {
    DB: adapter(sqlite),
    APP_ORIGIN: 'https://arayeshgahyar.ir',
    ENVIRONMENT: 'development',
    SESSION_PEPPER: PEPPER,
    TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret',
    PAYMENT_ENABLED: 'false',
    ...envOverrides,
  };
  return { sqlite, env };
}

let seq = 5000;
async function webhook(env: Env, payload: Record<string, unknown>) {
  const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret' },
    body: JSON.stringify({ update_id: ++seq, ...payload }),
  }), env);
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

test('security: group chats ignored and callback identity is callback.from', async () => {
  const { sqlite, env } = setup();
  const group = await webhook(env, {
    message: { from: { id: 111, first_name: 'الف' }, chat: { id: -1001, type: 'supergroup' }, text: '/start' },
  });
  assert.equal(group.data.ignored, 'non_private_chat');
  assert.equal((sqlite.prepare('SELECT COUNT(*) AS n FROM telegram_users').get() as { n: number }).n, 0);

  // Real Telegram callback: message.from is the bot, callback.from is user.
  await webhook(env, {
    callback_query: {
      id: 'cb-x',
      from: { id: 222, first_name: 'کاربر' },
      message: { from: { id: 999000, first_name: 'Bot' }, chat: { id: 222, type: 'private' } },
      data: 'products',
    },
  });
  const rows = sqlite.prepare('SELECT telegram_user_id FROM telegram_users').all() as Array<{ telegram_user_id: string }>;
  assert.deepEqual(rows.map((r) => r.telegram_user_id), ['222']);
});

test('security: canceled/expired orders are not payable or approvable', async () => {
  const { sqlite, env } = setup();
  sqlite.exec(`
    INSERT INTO order_groups (id, group_code, guest_session_id, subtotal_amount, shipping_fee, total_amount,
      delivery_method, delivery_address, customer_name, customer_phone, payment_status, payment_expires_at)
    VALUES ('grp-dead','GRP-DEAD','tg:1',200000,65000,265000,'city_courier','نشانی','تست','09170000001','unpaid','2020-01-01T00:00:00.000Z');
    INSERT INTO store_orders (id, order_code, order_group_id, product_id, product_name, guest_session_id,
      quantity, unit_price, total_price, supply_type, commission_rate, commission_amount,
      platform_net_share, seller_payout, seller_name, customer_name, customer_phone, telegram_user_id, delivery_address, delivery_method, channel)
    VALUES ('ord-dead','ORD-DEAD','grp-dead','prod-1','محصول تست','tg:1',1,200000,200000,'warehouse',0,0,200000,0,'انبار','تست','09170000001','424242','نشانی','city_courier','telegram_bot');
    INSERT INTO payment_receipts (id, order_group_id, telegram_user_id, file_id, file_unique_id, status)
    VALUES ('rcpt-dead','grp-dead','424242','f1','u1','pending');
  `);
  // Fresh pending receipt keeps it payable inside grace window; age it out.
  sqlite.exec(`UPDATE payment_receipts SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = 'rcpt-dead'`);
  const payable = await getPayableGroup(env.DB, 'grp-dead');
  assert.equal(payable?.payable, false);
  const reviewed = await reviewPaymentReceipt(env.DB, 'rcpt-dead', null, 'approved', '');
  assert.equal(reviewed.ok, false);
  assert.equal(reviewed.error, 'order_not_payable');
  const order = sqlite.prepare(`SELECT payment_status FROM store_orders WHERE id='ord-dead'`).get() as { payment_status: string };
  assert.notEqual(order.payment_status, 'paid');
});

test('security: pre-2FA session is not authenticated; headers and body cap', async () => {
  const { sqlite, env } = setup();
  const passwordHash = await hashPassword('Correct-Horse-123!');
  sqlite.prepare(`INSERT INTO users (id,email,password_hash,full_name,role,totp_enabled,totp_secret_enc) VALUES (?,?,?,?,?,?,?)`)
    .run('user-2fa', 'u@test.local', passwordHash, 'کاربر', 'admin', 1, 'enc');
  const token = 'a'.repeat(64);
  const tokenHash = await hashSessionToken(token, PEPPER);
  sqlite.prepare(`INSERT INTO sessions (id,user_id,token_hash,role,totp_verified,expires_at) VALUES (?,?,?,?,0,?)`)
    .run('sess-1', 'user-2fa', tokenHash, 'admin', new Date(Date.now() + 86400000).toISOString());

  const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/auth/sessions', {
    headers: { Cookie: `session=${token}` },
  }), env);
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const big = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://arayeshgahyar.ir' },
    body: JSON.stringify({ email: 'u@test.local', password: 'x'.repeat(300000) }),
  }), env);
  assert.ok([400, 401, 403, 413, 429].includes(big.status));
  const bigData = (await big.json()) as Record<string, unknown>;
  assert.notEqual(bigData.error, 'account_locked');
});

test('security: unsigned/expired telegram order deep link is rejected', async () => {
  const { env } = setup();
  const from = { id: 424242, first_name: 'تست' };
  const chat = { id: 424242, type: 'private' };
  const bare = await webhook(env, { message: { from, chat, text: '/start order_SOMEGROUPID12345678901234' } });
  assert.match(String(bare.data.text), /منقضی یا نامعتبر/);

  const exp36 = Math.floor(Date.now() / 1000 - 60).toString(36);
  const sig = (await hashWithPepper(`telegram-order-claim:GRP123:${exp36}`, PEPPER)).slice(0, 16);
  const expired = await webhook(env, { message: { from, chat, text: `/start order_GRP123_${exp36}_${sig}` } });
  assert.match(String(expired.data.text), /منقضی یا نامعتبر/);
});

test('security: image metadata stripping removes JPEG APP1 EXIF', () => {
  const app1Payload = new TextEncoder().encode('Exif\0\0GPSDATA');
  const segLen = app1Payload.length + 2;
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, (segLen >> 8) & 0xff, segLen & 0xff, ...app1Payload,
    0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0xfb, 0xd2, 0xff, 0xd9,
  ]);
  const stripped = stripImageMetadata(jpeg, 'image/jpeg');
  assert.equal(new TextDecoder().decode(stripped).includes('GPSDATA'), false);
  assert.equal(stripped[0], 0xff);
  assert.equal(stripped[1], 0xd8);
});

test('security: paid order cannot be customer-canceled (refund via support)', async () => {
  const { sqlite, env } = setup();
  const passwordHash = await hashPassword('Correct-Horse-123!');
  sqlite.prepare(`INSERT INTO users (id,email,password_hash,full_name,role) VALUES (?,?,?,?,?)`)
    .run('cust-1', 'c@test.local', passwordHash, 'مشتری', 'customer');
  const token = 'b'.repeat(64);
  const tokenHash = await hashSessionToken(token, PEPPER);
  sqlite.prepare(`INSERT INTO sessions (id,user_id,token_hash,role,totp_verified,expires_at) VALUES (?,?,?,?,1,?)`)
    .run('sess-cust', 'cust-1', tokenHash, 'customer', new Date(Date.now() + 86400000).toISOString());
  sqlite.exec(`
    INSERT INTO order_groups (id, group_code, customer_user_id, subtotal_amount, shipping_fee, total_amount,
      delivery_method, delivery_address, customer_name, customer_phone, payment_status)
    VALUES ('grp-paid','GRP-PAID','cust-1',200000,65000,265000,'city_courier','نشانی','تست','09170000001','paid');
    INSERT INTO store_orders (id, order_code, order_group_id, product_id, product_name, customer_user_id,
      quantity, unit_price, total_price, supply_type, commission_rate, commission_amount,
      platform_net_share, seller_payout, seller_name, customer_name, customer_phone, delivery_address,
      delivery_method, channel, payment_status, status, fulfillment_stage)
    VALUES ('ord-paid','ORD-PAID','grp-paid','prod-1','محصول تست','cust-1',1,200000,200000,'warehouse',0,0,
      200000,0,'انبار','تست','09170000001','نشانی','city_courier','online_web','paid','confirmed','confirmed');
  `);
  const stockBefore = (sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-1'`).get() as { stock_qty: number }).stock_qty;
  const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/my/orders/ord-paid/cancel', {
    method: 'POST',
    headers: { Cookie: `session=${token}`, Origin: 'https://arayeshgahyar.ir' },
  }), env);
  assert.equal(res.status, 409);
  const data = (await res.json()) as Record<string, unknown>;
  assert.equal(data.error, 'paid_order_refund_via_support');
  const order = sqlite.prepare(`SELECT status, payment_status FROM store_orders WHERE id='ord-paid'`).get() as { status: string; payment_status: string };
  assert.equal(order.status, 'confirmed');
  assert.equal(order.payment_status, 'paid');
  const stockAfter = (sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-1'`).get() as { stock_qty: number }).stock_qty;
  assert.equal(stockAfter, stockBefore);
});

test('security: raw media response keeps security headers and immutable cache', async () => {
  const { sqlite, env } = setup();
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  sqlite.prepare(
    `INSERT INTO media_assets (id, storage_key, entity_type, entity_id, mime_type, size_bytes, width, height, sha256, original_filename)
     VALUES ('media-1','public-media/salon_cover/x/media-1.png','salon_cover','x','image/png',?,?,?,'abc','image.png')`
  ).run(png.length, 10, 10);
  sqlite.prepare(`INSERT INTO media_chunks (media_id, chunk_index, data_b64) VALUES ('media-1',0,?)`)
    .run(png.toString('base64'));
  const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/media/media-1/image.png'), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy') ?? '', /sandbox/);
  assert.match(res.headers.get('cache-control') ?? '', /immutable/);
});

test('security: image dimension pixel cap rejects decompression bombs', async () => {
  const { extractImageDimensions } = await import('../api/src/media');
  const pngHeader = (w: number, h: number) => {
    const b = new Uint8Array(24);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    b.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
    const v = new DataView(b.buffer);
    v.setUint32(16, w, false);
    v.setUint32(20, h, false);
    return b;
  };
  assert.deepEqual(extractImageDimensions(pngHeader(4000, 3000), 'image/png'), { width: 4000, height: 3000 });
  assert.equal(extractImageDimensions(pngHeader(12000, 12000), 'image/png'), null);
});

test('site owner is distinct: admin star permission never equals owner', async () => {
  const { hasEffectivePermission } = await import('../api/src/security');
  const executive = {
    id: 'admin-1', role: 'admin', permissions: ['*', 'settings.manage', 'orders.manage'],
  } as never;
  const owner = { id: 'owner-1', role: 'owner', permissions: ['*'] } as never;
  // '*' alone grants an admin nothing; explicit permissions still work.
  assert.equal(hasEffectivePermission(executive, 'seo.manage'), false);
  assert.equal(hasEffectivePermission(executive, 'orders.manage'), true);
  assert.equal(hasEffectivePermission(owner, 'seo.manage'), true);
});
