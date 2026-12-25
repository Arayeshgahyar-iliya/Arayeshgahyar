import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import apiApp from '../api/src/index';
import type {
  D1DatabaseLike, D1PreparedStatementLike, D1QueryResult, SqlParam,
} from '../api/src/db/client';
import { bookTimeSlotAtomic } from '../api/src/db/bookingRepo';
import {
  checkoutGuardDelete, checkoutGuardInsert, stockAvailableCondition,
} from '../api/src/checkoutGuard';
import { signBotEntry } from '../api/src/telegramEntry';
import { finalizeTelegramLink } from '../api/src/telegramLink';
import { hashSessionToken } from '../api/src/auth';
import type { Env } from '../api/src/types';

/** D1-like adapter; batch() is one serialized transaction, like D1. */
function adapter(sqlite: DatabaseSync): D1DatabaseLike {
  let queue: Promise<unknown> = Promise.resolve();
  const wrap = (query: string, bound: SqlParam[] = []): D1PreparedStatementLike => ({
    bind(...values: SqlParam[]) { return wrap(query, values); },
    async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
      const row = sqlite.prepare(query).get(...(bound as SQLInputValue[])) as
        Record<string, unknown> | undefined;
      return row ? ((col ? row[col] : row) as T) : null;
    },
    async all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>> {
      return {
        results: sqlite.prepare(query).all(...(bound as SQLInputValue[])) as T[],
        success: true, meta: { changes: 0 },
      };
    },
    async run(): Promise<D1QueryResult<never>> {
      const info = sqlite.prepare(query).run(...(bound as SQLInputValue[]));
      return {
        results: [], success: true,
        meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
      };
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
          sqlite.exec('COMMIT;');
          return out;
        } catch (e) { sqlite.exec('ROLLBACK;'); throw e; }
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf-8'));
  }
  sqlite.exec(`
    UPDATE feature_flags SET is_enabled = 1 WHERE key = 'telegram_bot';
    UPDATE integrations SET status = 'active' WHERE provider = 'telegram_bot';
    INSERT INTO products (id, slug, name, category, price, supply_type, commission_rate, seller_name, description, stock_qty, is_active)
    VALUES ('prod-1','prod-1','محصول یک','ابزار',200000,'warehouse',0,'انبار','توضیح',5,1),
           ('prod-2','prod-2','محصول دو','ابزار',300000,'warehouse',0,'انبار','توضیح',5,1);
    INSERT INTO users (id,email,password_hash,full_name,role) VALUES
      ('u1','u1@test.local','x','کاربر یک','customer'),
      ('u2','u2@test.local','x','کاربر دو','customer');
  `);
  const env: Env = {
    DB: adapter(sqlite),
    APP_ORIGIN: 'https://arayeshgahyar.ir',
    ENVIRONMENT: 'development',
    SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy',
    TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret',
  };
  return { sqlite, env };
}

let seq = 9000;
async function webhook(env: Env, payload: Record<string, unknown>) {
  const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret' },
    body: JSON.stringify({ update_id: ++seq, ...payload }),
  }), env);
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}
const msg = (env: Env, text: string, id = 424242) =>
  webhook(env, { message: { from: { id, first_name: 'تست' }, chat: { id, type: 'private' }, text } });
const cb = (env: Env, data: string, id = 424242) =>
  webhook(env, {
    callback_query: {
      id: `cb-${++seq}`, from: { id, first_name: 'تست' },
      message: { chat: { id, type: 'private' } }, data,
    },
  });
const count = (sqlite: DatabaseSync, sql: string) =>
  (sqlite.prepare(sql).get() as { n: number }).n;

function seedBotOrder(sqlite: DatabaseSync, groupId: string, tgId: string, orderCode: string) {
  sqlite.exec(`
    INSERT INTO telegram_users (id, telegram_user_id, chat_id, state_json, created_at, updated_at)
    VALUES ('tu-${tgId}', '${tgId}', '${tgId}',
      '{"step":"awaiting_receipt","groupId":"${groupId}","at":${Date.now()}}',
      datetime('now'), datetime('now'))
    ON CONFLICT(telegram_user_id) DO UPDATE SET
      state_json = excluded.state_json;
    INSERT INTO order_groups (id,group_code,guest_session_id,subtotal_amount,shipping_fee,total_amount,delivery_method,delivery_address,customer_name,customer_phone,payment_status,payment_expires_at)
    VALUES ('${groupId}','GRP-${groupId}','tg:${tgId}',200000,65000,265000,'city_courier','نشانی','مشتری','09170000001','unpaid',strftime('%Y-%m-%dT%H:%M:%fZ','now','+2 hours'));
    INSERT INTO store_orders (id,order_code,order_group_id,product_id,product_name,guest_session_id,quantity,unit_price,total_price,supply_type,commission_rate,commission_amount,platform_net_share,seller_payout,seller_name,customer_name,customer_phone,telegram_user_id,delivery_address,delivery_method,channel,payment_status,status)
    VALUES ('ord-${groupId}','${orderCode}','${groupId}','prod-1','محصول یک','tg:${tgId}',1,200000,200000,'warehouse',0,0,200000,0,'انبار','مشتری','09170000001','${tgId}','نشانی','city_courier','telegram_bot','unpaid','pending');
  `);
}

const jpeg = (() => {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0, 16, ...Array(14).fill(0),
    0xff, 0xc0, 0, 17, 8, 0, 200, 0, 200, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
    0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0];
  const body = new Uint8Array(1600);
  body.set(head);
  body.fill(0x11, head.length, 1598);
  body[1598] = 0xff; body[1599] = 0xd9;
  return body;
})();

/** Mock Telegram Bot API: channel member, receipt download, capture sends. */
function mockTelegram(sent: Array<{ chat: string; text: string }>, nonMembers = new Set<string>()) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('getChatMember')) {
      const userId = new URL(url).searchParams.get('user_id') ?? '';
      return Response.json({
        ok: true,
        result: { status: nonMembers.has(userId) ? 'left' : 'member' },
      });
    }
    if (url.includes('/getFile')) {
      return Response.json({ ok: true, result: { file_path: 'photos/r.jpg', file_size: jpeg.length } });
    }
    if (url.includes('/file/bot')) {
      return new Response(jpeg as BodyInit, { headers: { 'Content-Type': 'image/jpeg' } });
    }
    if (url.includes('sendMessage')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sent.push({ chat: String(body.chat_id), text: String(body.text ?? '') });
      return Response.json({ ok: true, result: {} });
    }
    return Response.json({ ok: true, result: {} });
  }) as typeof fetch;
  return () => { globalThis.fetch = realFetch; };
}

test('incomplete text receipt is rejected with exact format; no receipt row, step kept', async () => {
  const { sqlite, env } = setup();
  seedBotOrder(sqlite, 'g-text', '424242', 'ORD-TEXT');
  const res = await msg(env, 'پرداخت کردم شماره پیگیری 123456789');
  assert.match(String(res.data.text), /رسید متنی را دقیقاً این‌طور بفرستید/);
  assert.match(String(res.data.text), /شماره پیگیری/);
  assert.match(String(res.data.text), /چهار رقم آخر کارت/);
  assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM payment_receipts'), 0);
  const state = sqlite.prepare(
    `SELECT state_json FROM telegram_users WHERE telegram_user_id = '424242'`
  ).get() as { state_json: string };
  assert.match(state.state_json, /awaiting_receipt/);
});

test('same receipt image across orders/users blocked; rejected can retry; concurrent exactly one', async () => {
  const { sqlite, env } = setup();
  env.TELEGRAM_BOT_TOKEN = '123456:test-token';
  sqlite.exec(`UPDATE site_settings SET telegram_admin_chat_id = '111111' WHERE id = 'default';`);
  seedBotOrder(sqlite, 'g-a', '424242', 'ORD-A');
  seedBotOrder(sqlite, 'g-b', '555001', 'ORD-B');
  const sent: Array<{ chat: string; text: string }> = [];
  const restore = mockTelegram(sent);
  const photo = (id: number, uniq: string) => webhook(env, {
    message: {
      from: { id, first_name: 'تست' }, chat: { id, type: 'private' },
      photo: [{ file_id: `f-${uniq}`, file_unique_id: uniq }],
    },
  });
  try {
    await photo(424242, 'uniq-a1');
    assert.match(sent.filter((m) => m.chat === '424242').map((m) => m.text).join('\n'), /در انتظار بررسی/);
    assert.equal(count(sqlite, `SELECT COUNT(*) n FROM payment_receipts WHERE status='pending'`), 1);

    // Same image content, different Telegram file id, different user/order.
    sent.length = 0;
    await photo(555001, 'uniq-b1');
    assert.match(sent.filter((m) => m.chat === '555001').map((m) => m.text).join('\n'), /قبلاً ثبت شده/);
    assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM payment_receipts'), 1);

    // Index backstop: rejected copy of the live hash is fine, a second
    // live (pending) copy violates the partial unique index.
    const live = sqlite.prepare(
      `SELECT stored_sha256 FROM payment_receipts WHERE status='pending'`
    ).get() as { stored_sha256: string };
    assert.ok(live.stored_sha256);
    sqlite.prepare(
      `INSERT INTO payment_receipts (id,order_group_id,telegram_user_id,file_id,file_unique_id,status,stored_sha256,created_at)
       VALUES ('r-rej','g-b','555001','f','uniq-rej','rejected',?,datetime('now'))`
    ).run(live.stored_sha256);
    assert.throws(() => sqlite.prepare(
      `INSERT INTO payment_receipts (id,order_group_id,telegram_user_id,file_id,file_unique_id,status,stored_sha256,created_at)
       VALUES ('r-dup','g-b','555001','f','uniq-dup','pending',?,datetime('now'))`
    ).run(live.stored_sha256));

    // Reject the live receipt: the same image may be submitted again,
    // but two concurrent submissions yield exactly one pending claim.
    sqlite.exec(`
      UPDATE payment_receipts SET status='rejected' WHERE status='pending';
      UPDATE order_groups SET payment_status='unpaid' WHERE id IN ('g-a','g-b');
      UPDATE store_orders SET payment_status='unpaid' WHERE order_group_id IN ('g-a','g-b');
      UPDATE telegram_users SET state_json='{"step":"awaiting_receipt","groupId":"g-a","at":${Date.now()}}' WHERE telegram_user_id='424242';
      UPDATE telegram_users SET state_json='{"step":"awaiting_receipt","groupId":"g-b","at":${Date.now()}}' WHERE telegram_user_id='555001';
    `);
    sent.length = 0;
    await Promise.all([photo(424242, 'uniq-a1'), photo(555001, 'uniq-b2')]);
    assert.equal(count(sqlite, `SELECT COUNT(*) n FROM payment_receipts WHERE status='pending'`), 1,
      JSON.stringify(sent));
    const texts = sent.map((m) => m.text).join('\n');
    assert.match(texts, /در انتظار بررسی/);
    assert.match(texts, /قبلاً ثبت شده/);
  } finally { restore(); }
});

async function signedInitData(token: string, user: Record<string, unknown>) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'AAE-test',
    user: JSON.stringify(user),
  });
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n');
  const enc = new TextEncoder();
  const secret = await crypto.subtle.importKey('raw', enc.encode('WebAppData'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secretKey = await crypto.subtle.sign('HMAC', secret, enc.encode(token));
  const key = await crypto.subtle.importKey('raw', secretKey,
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(check));
  params.set('hash', Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0')).join(''));
  return params.toString();
}

test('miniapp support: verified initData creates exactly one ticket; forged/non-member rejected', async () => {
  const { sqlite, env } = setup();
  const token = '123456:test-token';
  env.TELEGRAM_BOT_TOKEN = token;
  sqlite.exec(`UPDATE site_settings SET telegram_admin_chat_id = '111111' WHERE id = 'default';`);
  const sent: Array<{ chat: string; text: string }> = [];
  const restore = mockTelegram(sent, new Set(['555002']));
  const post = async (body: Record<string, unknown>) => {
    const res = await apiApp.fetch(new Request(
      'https://arayeshgahyar.ir/api/v1/telegram/miniapp/support', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  try {
    const initData = await signedInitData(token, { id: 555001, first_name: 'مینی', username: 'mini' });
    const message = 'سلام، سفارش من هنوز ارسال نشده است لطفاً بررسی کنید';
    const results = await Promise.all([
      post({ initData, message }), post({ initData, message }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results));
    assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM support_tickets'), 1);
    const created = results.find((r) => r.status === 201)!;
    assert.match(String(created.data.ticketCode), /^T-/);
    assert.match(sent.filter((m) => m.chat === '111111').map((m) => m.text).join('\n'),
      new RegExp(String(created.data.ticketCode)));

    const forged = await post({
      initData: initData.replace(/hash=[0-9a-f]+/, `hash=${'0'.repeat(64)}`),
      message: 'پیام جعلی برای تست امنیت پشتیبانی',
    });
    assert.equal(forged.status, 401);

    const nonMember = await post({
      initData: await signedInitData(token, { id: 555002, first_name: 'خارج' }),
      message: 'من عضو کانال نیستم ولی تیکت می‌خواهم ثبت کنم',
    });
    assert.equal(nonMember.status, 403);
    assert.equal(nonMember.data.error, 'channel_required');

    const junk = await post({ initData, message: 'https://example.com تبلیغ' });
    assert.equal(junk.status, 400);
    assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM support_tickets'), 1);
  } finally { restore(); }
});

async function sessionCookie(env: Env, sqlite: DatabaseSync, userId: string) {
  const token = `token-${userId}`;
  sqlite.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, role, expires_at) VALUES (?, ?, ?, 'customer', ?)`
  ).run(`sess-${userId}`, userId, await hashSessionToken(token, env.SESSION_PEPPER),
    new Date(Date.now() + 3600_000).toISOString());
  return `session=${token}`;
}

test('favorites: site/bot sync both ways when linked; IDOR and unauth blocked', async () => {
  const { sqlite, env } = setup();
  sqlite.exec(`
    INSERT INTO telegram_users (id, telegram_user_id, chat_id, linked_user_id, created_at, updated_at)
    VALUES ('tu-424242','424242','424242','u1',datetime('now'),datetime('now'));
  `);
  const cookie1 = await sessionCookie(env, sqlite, 'u1');
  const cookie2 = await sessionCookie(env, sqlite, 'u2');
  const site = async (method: string, pathName: string, cookie?: string, body?: unknown) => {
    const res = await apiApp.fetch(new Request(`https://arayeshgahyar.ir${pathName}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };

  assert.equal((await site('GET', '/api/v1/my/favorite-products')).status, 401);

  // Site add mirrors to bot; a forged userId in the body is ignored.
  const added = await site('POST', '/api/v1/my/favorite-products', cookie1,
    { productId: 'prod-1', userId: 'u2' });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM telegram_favorites WHERE telegram_user_id='424242' AND product_id='prod-1'`), 1);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM user_product_favorites WHERE user_id='u2'`), 0);

  // Bot add mirrors to site.
  await cb(env, 'fav:prod-2');
  const mine = await site('GET', '/api/v1/my/favorite-products', cookie1);
  assert.deepEqual(
    [...(mine.data.favoriteProductIds as string[])].sort(), ['prod-1', 'prod-2']);
  const other = await site('GET', '/api/v1/my/favorite-products', cookie2);
  assert.deepEqual(other.data.favoriteProductIds, []);

  // IDOR: u2 deleting prod-1 must not touch u1's favorite anywhere.
  await site('DELETE', '/api/v1/my/favorite-products/prod-1', cookie2);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM user_product_favorites WHERE user_id='u1' AND product_id='prod-1'`), 1);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM telegram_favorites WHERE telegram_user_id='424242' AND product_id='prod-1'`), 1);

  // Owner delete mirrors to bot; bot toggle off mirrors to site.
  await site('DELETE', '/api/v1/my/favorite-products/prod-1', cookie1);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM telegram_favorites WHERE telegram_user_id='424242' AND product_id='prod-1'`), 0);
  await cb(env, 'fav:prod-2');
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM user_product_favorites WHERE user_id='u1' AND product_id='prod-2'`), 0);

  // Unlinked bot user keeps bot-only favorites, no site rows appear.
  await cb(env, 'fav:prod-1', 999001);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM telegram_favorites WHERE telegram_user_id='999001' AND product_id='prod-1'`), 1);
  assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM user_product_favorites'), 0);
});

test('account link claims guest bot orders (exact tg match only) and unions favorites', async () => {
  const { sqlite, env } = setup();
  seedBotOrder(sqlite, 'g-claim', '777001', 'ORD-CLAIM');
  // Same guest_session_id but a different telegram_user_id on the order:
  // must never be claimed by linking 777001.
  sqlite.exec(`
    INSERT INTO order_groups (id,group_code,guest_session_id,subtotal_amount,shipping_fee,total_amount,delivery_method,delivery_address,customer_name,customer_phone,payment_status)
    VALUES ('g-other','GRP-OTHER','tg:777001',200000,65000,265000,'city_courier','نشانی','مشتری','09170000001','unpaid');
    INSERT INTO store_orders (id,order_code,order_group_id,product_id,product_name,guest_session_id,quantity,unit_price,total_price,supply_type,commission_rate,commission_amount,platform_net_share,seller_payout,seller_name,customer_name,customer_phone,telegram_user_id,delivery_address,delivery_method,channel,payment_status,status)
    VALUES ('ord-other','ORD-OTHER','g-other','prod-1','محصول یک','tg:777001',1,200000,200000,'warehouse',0,0,200000,0,'انبار','مشتری','09170000001','888001','نشانی','city_courier','telegram_bot','unpaid','pending');
    INSERT INTO telegram_favorites (telegram_user_id, product_id, created_at)
    VALUES ('777001','prod-1',datetime('now'));
    INSERT INTO user_product_favorites (user_id, product_id, created_at)
    VALUES ('u1','prod-2',datetime('now'));
  `);
  assert.equal(await finalizeTelegramLink(env.DB, 'u1', '777001'), true);
  const claimed = sqlite.prepare(
    `SELECT customer_user_id FROM order_groups WHERE id='g-claim'`).get() as { customer_user_id: string };
  assert.equal(claimed.customer_user_id, 'u1');
  const claimedOrder = sqlite.prepare(
    `SELECT customer_user_id FROM store_orders WHERE id='ord-g-claim'`).get() as { customer_user_id: string };
  assert.equal(claimedOrder.customer_user_id, 'u1');
  const other = sqlite.prepare(
    `SELECT customer_user_id FROM order_groups WHERE id='g-other'`).get() as { customer_user_id: string | null };
  assert.equal(other.customer_user_id, null);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM user_product_favorites WHERE user_id='u1'`), 2);
  assert.equal(count(sqlite,
    `SELECT COUNT(*) n FROM telegram_favorites WHERE telegram_user_id='777001'`), 2);
});

test('support entry payload opens the ticket step and creates a ticket', async () => {
  const { sqlite, env } = setup();
  const payload = await signBotEntry(env.SESSION_PEPPER, 'support', null);
  assert.match(payload, /^eu_/);
  const opened = await msg(env, `/start ${payload}`, 606001);
  assert.match(String(opened.data.text), /پیام پشتیبانی خود را/);
  const state = sqlite.prepare(
    `SELECT state_json FROM telegram_users WHERE telegram_user_id='606001'`
  ).get() as { state_json: string };
  assert.match(state.state_json, /awaiting_support/);
  const sentTicket = await msg(env, 'سلام، برای سفارشم سوال دارم لطفاً راهنمایی کنید', 606001);
  assert.match(String(sentTicket.data.text), /پیام پشتیبانی شما ثبت شد\. کد پیگیری: T-/);
  assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM support_tickets'), 1);

  // The site entry-link endpoint also issues support payloads.
  const res = await apiApp.fetch(new Request(
    'https://arayeshgahyar.ir/api/v1/telegram/entry-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'support' }),
    }), env);
  const data = (await res.json()) as Record<string, unknown>;
  assert.equal(res.status, 200);
  assert.match(String(data.payload), /^eu_/);
});

test('booking batch mismatch: orphan appointment deleted, claimed slot released', async () => {
  const { sqlite, env } = setup();
  sqlite.exec(`
    INSERT INTO salons (id,slug,name,short_label,neighborhood,address,lat,lng,base_price,hours_label,status)
    VALUES ('salon-1','salon-1','سالن','سالن','محله','نشانی',29.6,52.5,0,'۹ تا ۲۱','active');
    INSERT INTO salon_barbers (id,salon_id,initial,name,specialty,is_active)
    VALUES ('barber-1','salon-1','آ','آرایشگر','اصلاح',1);
    INSERT INTO salon_services (id,salon_id,code,name,duration_mins,price,is_active)
    VALUES ('svc-1','salon-1','cut','اصلاح',60,200000,1);
    INSERT INTO time_slots (id,salon_id,barber_id,start_at,end_at,status) VALUES
      ('slot-1','salon-1','barber-1',strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day'),strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day','+1 hour'),'available'),
      ('slot-2','salon-1','barber-1',strftime('%Y-%m-%dT%H:%M:%fZ','now','+2 day'),strftime('%Y-%m-%dT%H:%M:%fZ','now','+2 day','+1 hour'),'available');
  `);
  const input = (slotId: string) => ({
    salonId: 'salon-1', barberId: 'barber-1', slotId,
    customerUserId: 'u1', guestSessionId: null,
    customerName: 'مشتری تست', customerPhone: '09170000001', serviceIds: ['svc-1'],
  });
  const result = (changes: number): D1QueryResult<never> =>
    ({ results: [], success: true, meta: { changes } });

  // Simulate insert=1, claim=0 (only the insert really executes).
  const insertOnly: D1DatabaseLike = {
    prepare: env.DB.prepare,
    async batch(statements) {
      await statements[0].run();
      return [result(1), result(0)] as never;
    },
  };
  const r1 = await bookTimeSlotAtomic(insertOnly, input('slot-1'));
  assert.equal(r1.ok, false);
  assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM appointments'), 0,
    'orphan appointment must be compensating-deleted');

  // Simulate insert=0, claim=1 (only the claim really executes).
  const claimOnly: D1DatabaseLike = {
    prepare: env.DB.prepare,
    async batch(statements) {
      await statements[1].run();
      return [result(0), result(1)] as never;
    },
  };
  const r2 = await bookTimeSlotAtomic(claimOnly, input('slot-2'));
  assert.equal(r2.ok, false);
  assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM appointments'), 0);
  const slot = sqlite.prepare(`SELECT status FROM time_slots WHERE id='slot-2'`)
    .get() as { status: string };
  assert.equal(slot.status, 'available', 'claimed slot must be released');
});

test('checkout guard batch: insufficient stock rolls back decrement and group together', async () => {
  const { sqlite, env } = setup();
  const attempt = async (groupId: string, qty: number) => {
    const cond = stockAvailableCondition([{ productId: 'prod-1', quantity: qty }]);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO order_groups (id,group_code,customer_user_id,subtotal_amount,shipping_fee,total_amount,delivery_method,delivery_address,customer_name,customer_phone,payment_status)
         SELECT ?, ?, 'u1', 200000, 65000, 265000, 'city_courier', 'نشانی', 'مشتری', '09170000001', 'unpaid'
          WHERE ${cond.sql}`
      ).bind(groupId, `GRP-${groupId}`, ...cond.binds),
      checkoutGuardInsert(env.DB, groupId),
      env.DB.prepare(
        `UPDATE products SET stock_qty = stock_qty - ? WHERE id='prod-1' AND stock_qty >= ?`
      ).bind(qty, qty),
      checkoutGuardDelete(env.DB, groupId),
    ]);
  };
  // Stock is 5; asking 6 must abort everything (no group, stock intact).
  await assert.rejects(() => attempt('g-guard-fail', 6));
  assert.equal(count(sqlite, `SELECT COUNT(*) n FROM order_groups WHERE id='g-guard-fail'`), 0);
  assert.equal((sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-1'`)
    .get() as { stock_qty: number }).stock_qty, 5);
  // Sufficient stock commits group + decrement, guard row cleaned up.
  await attempt('g-guard-ok', 2);
  assert.equal(count(sqlite, `SELECT COUNT(*) n FROM order_groups WHERE id='g-guard-ok'`), 1);
  assert.equal((sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-1'`)
    .get() as { stock_qty: number }).stock_qty, 3);
  assert.equal(count(sqlite, 'SELECT COUNT(*) n FROM checkout_batch_guard'), 0);
});
