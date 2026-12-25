import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import apiApp from '../api/src/index';
import type { D1DatabaseLike, D1PreparedStatementLike, D1QueryResult, SqlParam } from '../api/src/db/client';
import { bookTimeSlotAtomic } from '../api/src/db/bookingRepo';
import { expireStalePendingOrders, reviewPaymentReceipt } from '../api/src/payments';
import { checkRateLimit } from '../api/src/security';
import { createSupportInvite, redeemSupportInvite } from '../api/src/routes/telegram/support';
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

let seq = 7000;
function setup(token?: string) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort())
    sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf-8'));
  sqlite.exec(`
    UPDATE feature_flags SET is_enabled = 1 WHERE key = 'telegram_bot';
    UPDATE integrations SET status = 'active' WHERE provider = 'telegram_bot';
    UPDATE site_settings SET telegram_admin_chat_id = '111111' WHERE id = 'default';
    INSERT INTO products (id, slug, name, category, price, supply_type, commission_rate, seller_name, description, stock_qty, is_active)
    VALUES ('prod-1','prod-1','محصول یک','ابزار',200000,'warehouse',0,'انبار','توضیح',1,1);
  `);
  const env: Env = {
    DB: adapter(sqlite), APP_ORIGIN: 'https://arayeshgahyar.ir', ENVIRONMENT: 'development',
    SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy', TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret', TELEGRAM_BOT_TOKEN: token, PAYMENT_ENABLED: 'false',
  };
  return { sqlite, env };
}
async function webhook(env: Env, payload: Record<string, unknown>) {
  const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret' },
    body: JSON.stringify({ update_id: ++seq, ...payload }),
  }), env);
  return { status: res.status, data: await res.json() as Record<string, unknown> };
}
const msg = (env: Env, text: string, id = 424242) =>
  webhook(env, { message: { from: { id, first_name: 'تست' }, chat: { id, type: 'private' }, text } });
const cb = (env: Env, data: string, id = 424242) =>
  webhook(env, { callback_query: { id: `cb-${++seq}`, from: { id, first_name: 'تست' }, message: { chat: { id, type: 'private' } }, data } });

test('channel gate: real membership rechecked, spam cannot pass, owner bypass, access failure closed', async () => {
  const { env } = setup('test-token');
  const realFetch = globalThis.fetch;
  let member = false; let calls = 0; let accessError = false; const sent: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).includes('getChatMember')) {
      calls++;
      return Response.json(accessError
        ? { ok: false, description: 'Bad Request: chat not found' }
        : { ok: true, result: { status: member ? 'member' : 'left' } });
    }
    sent.push(String((init as RequestInit | undefined)?.body ?? ''));
    return Response.json({ ok: true, result: {} });
  }) as typeof fetch;
  try {
    const blocked = await msg(env, '/start');
    assert.match(sent.join('\n'), /عضو شوید/);
    assert.match(sent.join('\n'), /channel_check/);
    for (let i = 0; i < 7; i++) {
      const r = await cb(env, 'channel_check');
      assert.doesNotMatch(sent.join('\n'), /عضویت شما در کانال رسمی تأیید شد/);
    }
    assert.ok(calls >= 6, 'every explicit check asks Telegram again until rate limit');
    member = true;
    const ok = await cb(env, 'channel_check', 555001);
    assert.match(sent.join('\n'), /عضویت شما در کانال رسمی تأیید شد/);
    accessError = true;
    const closed = await msg(env, '/start', 555002);
    assert.match(sent.join('\n'), /ورود بسته است/);
    const beforeOwner = sent.length; await msg(env, '/start', 111111);
    assert.doesNotMatch(sent.slice(beforeOwner).join('\n'), /ورود بسته است|عضو شوید/);
  } finally { globalThis.fetch = realFetch; }
});

test('appointment race: same slot and overlapping slots yield exactly one booking', async () => {
  const { sqlite, env } = setup();
  sqlite.exec(`
    INSERT INTO users (id,email,password_hash,full_name,role) VALUES
      ('u1','u1@test.local','x','یک','customer'),('u2','u2@test.local','x','دو','customer');
    INSERT INTO salons (id,slug,name,short_label,neighborhood,address,lat,lng,base_price,hours_label,status)
    VALUES ('salon-atomic','salon-atomic','سالن','سالن','محله','نشانی',29.6,52.5,0,'۹ تا ۲۱','active');
    INSERT INTO salon_barbers (id,salon_id,initial,name,specialty,is_active) VALUES ('barber-atomic','salon-atomic','آ','آرایشگر','اصلاح',1);
    INSERT INTO salon_services (id,salon_id,code,name,duration_mins,price,is_active) VALUES ('svc-atomic','salon-atomic','cut','اصلاح',60,200000,1);
    INSERT INTO time_slots (id,salon_id,barber_id,start_at,end_at,status) VALUES
      ('slot-atomic-1','salon-atomic','barber-atomic',strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day'),strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day','+1 hour'),'available'),
      ('slot-atomic-2','salon-atomic','barber-atomic',strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day','+30 minutes'),strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day','+90 minutes'),'available');
  `);
  const book = (slotId: string, user: string) => bookTimeSlotAtomic(env.DB, {
    salonId: 'salon-atomic', barberId: 'barber-atomic', slotId, customerUserId: user, guestSessionId: null,
    customerName: 'مشتری تست', customerPhone: '09170000001', serviceIds: ['svc-atomic'],
  });
  const results = await Promise.all([
    ...Array.from({ length: 10 }, () => book('slot-atomic-1', 'u1')),
    ...Array.from({ length: 10 }, () => book('slot-atomic-2', 'u2')),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.slice(0,3)));
  assert.equal((sqlite.prepare(`SELECT COUNT(*) n FROM appointments WHERE status='pending'`).get() as { n: number }).n, 1);
});

test('receipt race: approve/reject/expiry settle once and stock returns at most once', async () => {
  const { sqlite, env } = setup();
  sqlite.exec(`
    INSERT INTO order_groups (id,group_code,guest_session_id,subtotal_amount,shipping_fee,total_amount,delivery_method,delivery_address,customer_name,customer_phone,payment_status,payment_expires_at)
    VALUES ('g1','GRP-1','guest',200000,65000,265000,'city_courier','نشانی','مشتری','09170000001','pending',datetime('now','-1 hour'));
    INSERT INTO store_orders (id,order_code,order_group_id,product_id,product_name,guest_session_id,quantity,unit_price,total_price,supply_type,commission_rate,commission_amount,platform_net_share,seller_payout,seller_name,customer_name,customer_phone,delivery_address,delivery_method,channel,payment_status,status)
    VALUES ('o1','ORD-1','g1','prod-1','محصول یک','guest',1,200000,200000,'warehouse',0,0,200000,0,'انبار','مشتری','09170000001','نشانی','city_courier','telegram_bot','pending','pending');
    INSERT INTO payment_receipts (id,order_group_id,telegram_user_id,file_id,file_unique_id,status,created_at)
    VALUES ('r1','g1','424242','f','unique-1','pending',datetime('now'));
  `);
  assert.throws(() => sqlite.exec(
    `INSERT INTO payment_receipts (id,order_group_id,telegram_user_id,file_id,file_unique_id,status) VALUES ('r2','g1','424242','f2','unique-2','pending')`));
  const results = await Promise.all([
    reviewPaymentReceipt(env.DB, 'r1', null, 'approved', 'تست'),
    reviewPaymentReceipt(env.DB, 'r1', null, 'rejected', 'تست'),
    expireStalePendingOrders(env.DB),
    expireStalePendingOrders(env.DB),
  ]);
  assert.equal([results[0], results[1]].filter((r) => (r as { ok: boolean }).ok).length, 1);
  const row = sqlite.prepare(`SELECT (SELECT stock_qty FROM products WHERE id='prod-1') stock,
    (SELECT payment_status FROM order_groups WHERE id='g1') pay,
    (SELECT status FROM payment_receipts WHERE id='r1') receipt`).get() as { stock: number; pay: string; receipt: string };
  assert.ok(row.stock === 0 || row.stock === 1);
  if (row.receipt === 'approved') assert.equal(row.pay, 'paid');
});

test('support invite and rate limit: concurrent claims settle once / cap exactly', async () => {
  const { env } = setup();
  const c = { env, req: { header: () => '' } } as never;
  const code = await createSupportInvite(c, '111111', ['tickets']);
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) =>
    redeemSupportInvite(c, String(800000 + i), code)));
  assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results.slice(0,3)));
  const limits = await Promise.all(Array.from({ length: 50 }, () =>
    checkRateLimit(c, 'atomic-test', 'same-user', 5, 60)));
  assert.equal(limits.filter(Boolean).length, 5);
});

test('bot double-click checkout: duplicate address messages create one order for stock one', async () => {
  const { sqlite, env } = setup();
  await msg(env, '/start');
  sqlite.exec(`UPDATE telegram_users SET phone='09170000001' WHERE telegram_user_id='424242';`);
  await cb(env, 'buy:prod-1:1');
  await cb(env, 'prov:16');
  const address = 'فارس، شیراز، خیابان قصردشت، پلاک ۱۲، کد پستی ۷۱۳۴۸۱۳۴۵۶';
  const results = await Promise.all([msg(env, address), msg(env, address), msg(env, address)]);
  assert.equal(results.filter((r) => String(r.data.text).includes('سفارش شما ثبت شد')).length, 1);
  const row = sqlite.prepare(`SELECT (SELECT stock_qty FROM products WHERE id='prod-1') stock,
    (SELECT COUNT(*) FROM store_orders) orders`).get() as { stock: number; orders: number };
  assert.deepEqual({ ...row }, { stock: 0, orders: 1 });
});
