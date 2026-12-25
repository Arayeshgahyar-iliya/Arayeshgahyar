import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import apiApp from '../api/src/index';
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1QueryResult,
  SqlParam,
} from '../api/src/db/client';
import type { Env } from '../api/src/types';

function createD1Adapter(sqlite: DatabaseSync): D1DatabaseLike {
  let batchQueue: Promise<unknown> = Promise.resolve();
  const wrap = (query: string, bound: SqlParam[] = []): D1PreparedStatementLike => ({
    bind(...values: SqlParam[]) {
      return wrap(query, values);
    },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const row = sqlite.prepare(query).get(...(bound as SQLInputValue[])) as
        | Record<string, unknown>
        | undefined;
      if (!row) return null;
      return (colName ? (row[colName] ?? null) : row) as T | null;
    },
    async all<T = Record<string, unknown>>(): Promise<D1QueryResult<T>> {
      const results = sqlite.prepare(query).all(...(bound as SQLInputValue[])) as T[];
      return { results, success: true, meta: { changes: 0 } };
    },
    async run(): Promise<D1QueryResult<never>> {
      const info = sqlite.prepare(query).run(...(bound as SQLInputValue[]));
      return {
        results: [],
        success: true,
        meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
      };
    },
  });
  return {
    prepare: (query: string) => wrap(query),
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
      // D1 batch is one atomic server-side transaction; serialize the
      // local SQLite stand-in the same way instead of interleaving BEGINs.
      const run = async () => {
        sqlite.exec('BEGIN IMMEDIATE;');
        try {
          const results: D1QueryResult<T>[] = [];
          for (const s of statements) results.push((await s.run()) as D1QueryResult<T>);
          sqlite.exec('COMMIT;');
          return results;
        } catch (err) {
          sqlite.exec('ROLLBACK;');
          throw err;
        }
      };
      const result = batchQueue.then(run, run);
      batchQueue = result.catch(() => undefined);
      return result;
    },
  };
}

function setup(paymentEnabled: boolean) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(fs.readFileSync(path.join(dir, file), 'utf-8'));
  }
  sqlite.exec(`
    UPDATE feature_flags SET is_enabled = 1 WHERE key = 'telegram_bot';
    UPDATE integrations SET status = 'active' WHERE provider = 'telegram_bot';
    INSERT INTO products
      (id, slug, name, category, price, supply_type, commission_rate, seller_salon_id,
       seller_name, description, stock_qty, is_active)
    VALUES
      ('prod-1', 'prod-1', 'ماشین اصلاح تست', 'ابزار آرایشگری', 200000, 'warehouse', 0, NULL,
       'انبار مرکزی', 'توضیح تست', 5, 1);
  `);
  const env: Env = {
    DB: createD1Adapter(sqlite),
    APP_ORIGIN: 'https://arayeshgahyar.ir',
    ENVIRONMENT: 'development',
    SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy',
    TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret',
    PAYMENT_ENABLED: paymentEnabled ? 'true' : 'false',
    ZARINPAL_MERCHANT_ID: paymentEnabled ? '00000000-0000-0000-0000-000000000000' : undefined,
    ZARINPAL_SANDBOX: 'true',
  };
  return { sqlite, env };
}

let updateSeq = 1000;
async function webhook(env: Env, payload: Record<string, unknown>, secret = 'test-webhook-secret') {
  const res = await apiApp.fetch(
    new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify({ update_id: ++updateSeq, ...payload }),
    }),
    env
  );
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

const from = { id: 424242, first_name: 'تست', username: 'tester' };
const chat = { id: 424242, type: 'private' };

const cb = (env: Env, data: string, who = from) =>
  webhook(env, { callback_query: { id: `cb-${data}`, from: who, message: { chat: { id: who.id, type: 'private' } }, data } });
const msg = (env: Env, text: string, who = from) =>
  webhook(env, { message: { from: who, chat: { id: who.id, type: 'private' }, text } });


test('load: 100 concurrent bot users browse, search and use cart safely', async () => {
  const { sqlite, env } = setup(false);
  sqlite.exec(`UPDATE products SET stock_qty = 500 WHERE id = 'prod-1';`);
  const users = Array.from({ length: 100 }, (_, i) => ({
    id: 900000 + i, first_name: `کاربر ${i}`, username: `load${i}`,
  }));
  const started = Date.now();
  const starts = await Promise.all(users.map((who) => msg(env, '/start', who)));
  assert.ok(starts.every((r) => r.status === 200 && String(r.data.text).includes('آرایشگاه‌یار')));
  const browsed = await Promise.all(users.map(async (who) => {
    const products = await cb(env, 'products', who);
    const search = await msg(env, '/search ماشین اصلاح', who);
    const added = await cb(env, 'cartadd:prod-1', who);
    const cart = await cb(env, 'cart', who);
    return [products, search, added, cart];
  }));
  assert.ok(browsed.flat().every((r) => r.status === 200));
  assert.ok(browsed.every((rows) => JSON.stringify(rows[3].data).includes('ماشین اصلاح تست')));
  const counts = sqlite.prepare(
    `SELECT (SELECT COUNT(*) FROM telegram_users) AS users,
            (SELECT COUNT(*) FROM telegram_cart_items) AS carts,
            (SELECT COUNT(*) FROM telegram_updates) AS updates`
  ).get() as { users: number; carts: number; updates: number };
  assert.equal(counts.users, 100);
  assert.equal(counts.carts, 100);
  assert.equal(counts.updates, 500);
  assert.ok(Date.now() - started < 30_000, '100-user local load should finish promptly');
});

test('race: 100 concurrent buyers cannot oversell 10 items', async () => {
  const { sqlite, env } = setup(false);
  sqlite.exec(`UPDATE products SET stock_qty = 10 WHERE id = 'prod-1';`);
  const users = Array.from({ length: 100 }, (_, i) => ({
    id: 950000 + i, first_name: `خریدار ${i}`, username: `buyer${i}`,
  }));
  await Promise.all(users.map((who) => msg(env, '/start', who)));
  sqlite.exec(`UPDATE telegram_users SET phone = '09170000001';`);
  const results = await Promise.all(users.map(async (who) => {
    await cb(env, 'buy:prod-1:1', who);
    await cb(env, 'prov:16', who);
    return msg(env, 'فارس، شیراز، خیابان قصردشت، پلاک ۱۲، کد پستی ۷۱۳۴۸۱۳۴۵۶', who);
  }));
  const succeeded = results.filter((r) => String(r.data.text).includes('سفارش شما ثبت شد'));
  assert.equal(succeeded.length, 10);
  assert.ok(succeeded.every((r) => String(r.data.text).startsWith('✅ سفارش شما ثبت شد')));
  const row = sqlite.prepare(
    `SELECT (SELECT stock_qty FROM products WHERE id = 'prod-1') AS stock,
            (SELECT COUNT(*) FROM store_orders) AS orders,
            (SELECT COUNT(DISTINCT telegram_user_id) FROM store_orders) AS buyers`
  ).get() as { stock: number; orders: number; buyers: number };
  assert.deepEqual({ ...row }, { stock: 0, orders: 10, buyers: 10 });
});

test('site order claim shows selected items and site address, asks nothing again', async () => {
  const { sqlite, env } = setup(false);
  const { hashWithPepper } = await import('../api/src/auth');
  const groupId = 'GROUPLOADTEST123456789';
  const expires = new Date(Date.now() + 3600_000).toISOString();
  sqlite.prepare(
    `INSERT INTO order_groups (id, group_code, guest_session_id, subtotal_amount, shipping_fee,
       discount_amount, total_amount, delivery_method, delivery_address, customer_name,
       customer_phone, payment_status, payment_expires_at, created_at)
     VALUES (?, 'GRP-TEST', 'guest-test', 400000, 65000, 0, 465000, 'city_courier',
       'شیراز، خیابان قصردشت، پلاک ۱۲، کد پستی ۷۱۳۴۸۱۳۴۵۶', 'مشتری سایت', '09170000001',
       'unpaid', ?, datetime('now'))`
  ).run(groupId, expires);
  sqlite.prepare(
    `INSERT INTO store_orders (id, order_code, order_group_id, product_id, product_name,
       guest_session_id, quantity, unit_price, total_price, supply_type, commission_rate, commission_amount, platform_net_share, seller_payout, seller_name,
       customer_name, customer_phone, delivery_address, delivery_method, channel, payment_status, status,
       created_at, updated_at)
     VALUES ('order-load-1', 'ORD-LOAD-1', ?, 'prod-1', 'ماشین اصلاح تست', 'guest-test', 2,
       200000, 400000, 'warehouse', 0, 0, 400000, 0, 'انبار مرکزی', 'مشتری سایت', '09170000001',
       'شیراز، خیابان قصردشت، پلاک ۱۲', 'city_courier', 'online_web', 'unpaid', 'pending', datetime('now'), datetime('now'))`
  ).run(groupId);
  const exp36 = Math.floor(Date.now() / 1000 + 3600).toString(36);
  const sig = (await hashWithPepper(`telegram-order-claim:${groupId}:${exp36}`, env.SESSION_PEPPER)).slice(0, 16);
  const claimed = await msg(env, `/start order_${groupId}_${exp36}_${sig}`);
  const text = String(claimed.data.text);
  assert.match(text, /ماشین اصلاح تست × ۲/);
  assert.match(text, /آدرس ثبت‌شده در سایت/);
  assert.match(text, /اطلاعات دیگری لازم نیست/);
  assert.doesNotMatch(text, /شماره تماس خود را|استان تحویل را انتخاب|نشانی.*بفرستید/);
  assert.ok(text.startsWith('🛍️ سفارش شما از سایت')); assert.doesNotMatch(text, /^✅ تأیید شد/);
});

test('legacy site product link shows product and routes identity/address to site', async () => {
  const { env } = setup(false);
  const res = await msg(env, '/start product_prod-1_3');
  assert.match(String(res.data.text), /ماشین اصلاح تست × ۳/);
  assert.match(String(res.data.text), /نام، موبایل و آدرس را در سایت/);
  assert.doesNotMatch(String(res.data.text), /شماره تماس خود را به اشتراک|استان تحویل را انتخاب/);
  assert.match(JSON.stringify(res.data.reply_markup), /"style":"success"/);
});

test('signed entry context routes each source, rejects forged and expired', async () => {
  const { sqlite, env } = setup(false);
  const { signBotEntry, verifyBotEntry } = await import('../api/src/telegramEntry');
  const pepper = env.SESSION_PEPPER;
  const cases: Array<[Parameters<typeof signBotEntry>[1], string | null, RegExp]> = [
    ['product', 'prod-1', /ورود از صفحه محصول سایت[\s\S]*ماشین اصلاح تست/],
    ['search', 'prod-1', /ورود از جستجوی سایت[\s\S]*ماشین اصلاح تست/],
    ['miniapp', 'prod-1', /ورود از مینی‌اپ ربات[\s\S]*خرید مستقیم/],
    ['channel', 'prod-1', /ورود از کانال تلگرام[\s\S]*مراحل خرید مستقیم/],
    ['channel', null, /ورود از کانال تلگرام[\s\S]*فروشگاه/],
    ['cart', null, /ورود از سبد و تسویه سایت[\s\S]*اطلاعات تکراری خواسته نمی‌شود/],
    ['search', null, /ورود از جستجوی سایت/],
    ['miniapp', null, /ورود از مینی‌اپ ربات/],
    ['direct', null, /ورود از لینک مستقیم ربات/],
    ['bot', null, /ورود از خرید مستقیم داخل ربات/],
  ];
  for (const [source, target, pattern] of cases) {
    const payload = await signBotEntry(pepper, source, target, 2);
    assert.ok(payload.length <= 64, payload);
    const res = await msg(env, `/start ${payload}`);
    assert.match(String(res.data.text), pattern, source);
    assert.match(JSON.stringify(res.data.reply_markup ?? {}), /"style":/, source);
  }
  // Return-to-where-I-was button is present for site and channel entries.
  const productPayload = await signBotEntry(pepper, 'product', 'prod-1', 1);
  const productRes = await msg(env, `/start ${productPayload}`);
  assert.match(JSON.stringify(productRes.data.reply_markup), /\/product\/prod-1/);
  const channelPayload = await signBotEntry(pepper, 'channel', null, 1);
  const channelRes = await msg(env, `/start ${channelPayload}`);
  assert.match(JSON.stringify(channelRes.data.reply_markup), /t\.me\/arayeshgahyar/);
  // Forged source/target and tampered quantity are rejected.
  const forged = productPayload.replace('ep_', 'eh_');
  assert.equal(await verifyBotEntry(pepper, forged), null);
  const forgedRes = await msg(env, `/start ${forged}`);
  assert.match(String(forgedRes.data.text), /نامعتبر یا منقضی/);
  const tampered = productPayload.replace('_1_', '_9_');
  assert.equal(await verifyBotEntry(pepper, tampered), null);
  // Expired context is rejected.
  const expired = await signBotEntry(pepper, 'product', 'prod-1', 1, -60);
  assert.equal(await verifyBotEntry(pepper, expired), null);
  const expiredRes = await msg(env, `/start ${expired}`);
  assert.match(String(expiredRes.data.text), /نامعتبر یا منقضی/);
  // Account entry shows only the owner's own order, nothing re-asked.
  const groupId = 'GROUPENTRYTEST1234567';
  sqlite.prepare(
    `INSERT INTO order_groups (id, group_code, guest_session_id, subtotal_amount, shipping_fee,
       discount_amount, total_amount, delivery_method, delivery_address, customer_name,
       customer_phone, payment_status, payment_expires_at, created_at)
     VALUES (?, 'GRP-ENTRY', 'guest-entry', 200000, 65000, 0, 265000, 'city_courier',
       'شیراز، خیابان قصردشت، پلاک ۱۲', 'مشتری حساب', '09170000001',
       'unpaid', ?, datetime('now'))`
  ).run(groupId, new Date(Date.now() + 3600_000).toISOString());
  sqlite.prepare(
    `INSERT INTO store_orders (id, order_code, order_group_id, product_id, product_name,
       guest_session_id, telegram_user_id, quantity, unit_price, total_price, supply_type, commission_rate, commission_amount, platform_net_share, seller_payout, seller_name,
       customer_name, customer_phone, delivery_address, delivery_method, channel, payment_status, status,
       created_at, updated_at)
     VALUES ('order-entry-1', 'ORD-ENTRY-1', ?, 'prod-1', 'ماشین اصلاح تست', 'guest-entry', '424242', 1,
       200000, 200000, 'warehouse', 0, 0, 200000, 0, 'انبار مرکزی', 'مشتری حساب', '09170000001',
       'شیراز، خیابان قصردشت، پلاک ۱۲', 'city_courier', 'online_web', 'unpaid', 'pending', datetime('now'), datetime('now'))`
  ).run(groupId);
  const accountPayload = await signBotEntry(pepper, 'account', groupId, 1);
  const accountRes = await msg(env, `/start ${accountPayload}`);
  assert.match(String(accountRes.data.text), /ورود از حساب کاربری/);
  assert.match(String(accountRes.data.text), /ORD-ENTRY-1/);
  assert.match(String(accountRes.data.text), /اطلاعات دیگری لازم نیست/);
  assert.match(JSON.stringify(accountRes.data.reply_markup), /account\?tab=orders/);
  const stranger = { id: 999001, first_name: 'غریبه', username: 'stranger' };
  const strangerRes = await msg(env, `/start ${accountPayload}`, stranger);
  assert.match(String(strangerRes.data.text), /به حساب دیگری متصل است/);
  assert.doesNotMatch(String(strangerRes.data.text), /ORD-ENTRY-1/);
});
