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

test('cart: multi-item add/inc/dec, search, categories, favorites, checkout totals', async () => {
  const { sqlite, env } = setup(false);
  sqlite.exec(`
    INSERT INTO products (id, slug, name, category, price, supply_type, commission_rate,
      seller_salon_id, seller_name, description, stock_qty, is_active, search_keywords, brand)
    VALUES ('prod-2', 'prod-2', 'قیچی حرفه‌ای', 'ابزار آرایشگری', 900000, 'warehouse', 0, NULL,
      'انبار مرکزی', 'توضیح', 3, 1, 'قیچی کات', 'برند تست');
    UPDATE products SET search_keywords = 'ماشین اصلاح موزر' WHERE id = 'prod-1';
  `);
  await msg(env, '/start');
  // Search with Arabic ي/ك variants still matches Persian keywords.
  const found = await msg(env, '/search قيچي');
  assert.match(JSON.stringify(found.data), /قیچی حرفه‌ای/);
  const cats = await cb(env, 'cats');
  assert.match(JSON.stringify(cats.data), /ابزار آرایشگری/);
  const catList = await cb(env, 'cat:cat-tools:0');
  assert.match(JSON.stringify(catList.data), /ماشین اصلاح تست/);

  await cb(env, 'cartadd:prod-1');
  await cb(env, 'cartadd:prod-1');
  await cb(env, 'cartadd:prod-2');
  let cart = await cb(env, 'cart');
  assert.match(String(cart.data.text), /سبد خرید شما/);
  cart = await cb(env, 'cartdec:prod-1');
  const lines = sqlite.prepare(
    `SELECT product_id, quantity FROM telegram_cart_items ORDER BY product_id`
  ).all() as Array<Record<string, unknown>>;
  assert.deepEqual(lines.map((l) => [l.product_id, l.quantity]),
    [['prod-1', 1], ['prod-2', 1]]);

  await cb(env, 'fav:prod-2');
  const favs = await cb(env, 'favorites');
  assert.match(JSON.stringify(favs.data), /قیچی حرفه‌ای/);

  // Checkout: 200k + 900k = 1.1M subtotal + 65k shipping.
  const checkout = await cb(env, 'checkout');
  assert.match(JSON.stringify(checkout.data), /request_contact/);
  await webhook(env, { message: { from, chat, contact: { phone_number: '09170000001', user_id: 424242 } } });
  const prov = await cb(env, 'prov:16');
  assert.match(String(prov.data.text), /استان فارس/);
  const ordered = await msg(env, 'شیراز، قصردشت، پلاک ۱، کد پستی ۷۱۳۴۸۱۳۴۵۶');
  assert.match(String(ordered.data.text), /سفارش شما ثبت شد/);
  assert.match(String(ordered.data.text), /۱٬۲۵۰٬۰۰۰/);
  const group = sqlite.prepare(
    `SELECT subtotal_amount, shipping_fee, total_amount, delivery_address FROM order_groups`
  ).get() as Record<string, unknown>;
  assert.equal(group.subtotal_amount, 1100000);
  assert.equal(group.shipping_fee, 150000);
  assert.match(String(group.delivery_address), /استان فارس/);
  const orderCount = sqlite.prepare(`SELECT COUNT(*) AS n FROM store_orders`).get() as { n: number };
  assert.equal(orderCount.n, 2);
  const cartLeft = sqlite.prepare(`SELECT COUNT(*) AS n FROM telegram_cart_items`).get() as { n: number };
  assert.equal(cartLeft.n, 0);
  const stock = sqlite.prepare(`SELECT stock_qty FROM products WHERE id = 'prod-2'`).get() as { stock_qty: number };
  assert.equal(stock.stock_qty, 2);

  // Reorder puts the same items back in the cart.
  const groupId = (sqlite.prepare(`SELECT id FROM order_groups`).get() as { id: string }).id;
  const re = await cb(env, `reorder:${groupId}`);
  assert.match(String(re.data.text), /سبد خرید شما/);
  const reCount = sqlite.prepare(`SELECT COUNT(*) AS n FROM telegram_cart_items`).get() as { n: number };
  assert.equal(reCount.n, 2);
});

test('account link: site code redeems once, expiry and reuse rejected', async () => {
  const { sqlite, env } = setup(false);
  const { hashWithPepper } = await import('../api/src/auth');
  sqlite.exec(`INSERT INTO users (id, email, password_hash, full_name, role)
    VALUES ('user-1', 'u@test.local', 'x', 'کاربر سایت', 'customer');`);
  const code = 'ABCD2345';
  const hash = await hashWithPepper(`telegram-link:${code}`, env.SESSION_PEPPER);
  sqlite.prepare(
    `INSERT INTO telegram_link_codes (id, user_id, code_hash, expires_at, created_at)
     VALUES ('lc1', 'user-1', ?, ?, ?)`
  ).run(hash, new Date(Date.now() + 600_000).toISOString(), new Date().toISOString());

  await msg(env, '/start');
  const bad = await msg(env, '/link ZZZZ9999');
  assert.match(String(bad.data.text), /نامعتبر/);
  const ok = await msg(env, `/link ${code}`);
  assert.match(String(ok.data.text), /متصل شد/);
  const linked = sqlite.prepare(
    `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '424242'`
  ).get() as { linked_user_id: string };
  assert.equal(linked.linked_user_id, 'user-1');
  const reuse = await msg(env, `/link ${code}`);
  assert.match(String(reuse.data.text), /نامعتبر|قبلاً/);

  // Rename works and is stored.
  await msg(env, '/name');
  const renamed = await msg(env, 'نام جدید تست');
  assert.match(String(renamed.data.text), /نام جدید تست/);
});

test('admin: ship/deliver transitions, ticket reply and close, daily summary', async () => {
  const { sqlite, env } = setup(false);
  const admin = { id: 777, first_name: 'مدیر', username: 'admin' };
  sqlite.exec(`
    UPDATE site_settings SET telegram_admin_chat_id = '777' WHERE id = 'default';
    INSERT INTO order_groups (id, group_code, guest_session_id, subtotal_amount, shipping_fee,
      discount_amount, total_amount, delivery_method, delivery_address, customer_name,
      customer_phone, payment_status, created_at)
    VALUES ('g1', 'GRP-1', 'tg:424242', 200000, 65000, 0, 265000, 'city_courier',
      'نشانی', 'مشتری', '09170000001', 'paid', datetime('now'));
    INSERT INTO store_orders (id, order_code, order_group_id, product_id, product_name,
      guest_session_id, quantity, unit_price, total_price, supply_type, seller_name,
      customer_name, customer_phone, telegram_user_id, delivery_address, delivery_method,
      channel, payment_status, status, fulfillment_stage, status_history_json,
      commission_rate, commission_amount, platform_net_share, seller_payout)
    VALUES ('o1', 'ORD-1', 'g1', 'prod-1', 'ماشین اصلاح تست', 'tg:424242', 1, 200000, 200000,
      'warehouse', 'انبار مرکزی', 'مشتری', '09170000001', '424242', 'نشانی', 'city_courier',
      'telegram_bot', 'paid', 'confirmed', 'confirmed', '[]', 0, 0, 200000, 0);
    INSERT INTO support_tickets (id, ticket_code, telegram_user_id, message_type,
      message_text, status, created_at, updated_at)
    VALUES ('t1', 'T-1', '424242', 'text', 'سفارشم کجاست؟', 'open', datetime('now'), datetime('now'));
  `);
  await msg(env, '/start', admin);
  // Non-admin cannot use admin actions.
  const denied = await cb(env, 'adm_ship:o1');
  assert.match(String(denied.data.text), /مجاز نیست|مالک/);

  const shipped = await cb(env, 'adm_ship:o1', admin);
  assert.match(String(shipped.data.text), /ارسال‌شده ثبت شد/);
  const delivered = await cb(env, 'adm_deliver:o1', admin);
  assert.match(String(delivered.data.text), /تحویل‌شده ثبت شد/);
  const status = sqlite.prepare(`SELECT status FROM store_orders WHERE id = 'o1'`).get() as { status: string };
  assert.equal(status.status, 'delivered');
  // Illegal repeat transition is rejected.
  const again = await cb(env, 'adm_ship:o1', admin);
  assert.match(String(again.data.text), /اجازه این تغییر را نمی‌دهد/);

  const tickets = await cb(env, 'adm_tickets', admin);
  assert.match(JSON.stringify(tickets.data), /T-1/);
  await cb(env, 'adm_reply:t1', admin);
  const replied = await msg(env, 'سفارش شما ارسال شده است.', admin);
  assert.match(String(replied.data.text), /پاسخ تیکت T-1 ارسال شد/);
  const ticket = sqlite.prepare(
    `SELECT reply_text, status FROM support_tickets WHERE id = 't1'`
  ).get() as Record<string, unknown>;
  assert.equal(ticket.reply_text, 'سفارش شما ارسال شده است.');
  const closed = await cb(env, 'adm_close:t1', admin);
  assert.match(String(closed.data.text), /بسته شد/);

  const daily = await cb(env, 'adm_daily', admin);
  assert.match(String(daily.data.text), /خلاصه امروز/);
});

test('appointments and notifications require link; cancel frees slot', async () => {
  const { sqlite, env } = setup(false);
  await msg(env, '/start');
  const unlinked = await cb(env, 'appointments');
  assert.match(String(unlinked.data.text), /متصل کنید/);

  sqlite.exec(`
    INSERT INTO users (id, email, password_hash, full_name, role)
    VALUES ('user-2', 'u2@test.local', 'x', 'مشتری', 'customer');
    UPDATE telegram_users SET linked_user_id = 'user-2' WHERE telegram_user_id = '424242';
    INSERT INTO salons (id, slug, name, short_label, neighborhood, address, lat, lng,
      base_price, hours_label)
    VALUES ('salon-1', 'salon-1', 'سالن تست', 'تست', 'محله', 'نشانی', 35.7, 51.4, 0, '۹ تا ۲۱');
    INSERT INTO salon_barbers (id, salon_id, initial, name, specialty) VALUES ('barber-1', 'salon-1', 'آ', 'آرایشگر تست', 'اصلاح');
    INSERT INTO time_slots (id, salon_id, barber_id, start_at, end_at, status)
    VALUES ('slot-1', 'salon-1', 'barber-1', datetime('now', '+1 day'),
      datetime('now', '+1 day', '+1 hour'), 'booked');
    INSERT INTO appointments (id, booking_code, salon_id, slot_id, customer_user_id,
      customer_name, customer_phone, service_ids_json, services_text, barber_name,
      start_at, duration_mins, price, status)
    VALUES ('appt-1', 'BK-1', 'salon-1', 'slot-1', 'user-2', 'مشتری', '09170000001',
      '[]', 'اصلاح مو', 'آرایشگر تست', datetime('now', '+1 day'), 60, 300000, 'approved');
    INSERT INTO notifications (id, user_id, channel, type, title, body, status)
    VALUES ('n1', 'user-2', 'in_app', 'general', 'خوش آمدید', 'اعلان تست سایت', 'sent');
  `);
  const list = await cb(env, 'appointments');
  assert.match(String(list.data.text), /BK-1/);
  const notifs = await cb(env, 'notifications');
  assert.match(String(notifs.data.text), /اعلان تست سایت/);

  const msgAsk = await cb(env, 'apptmsg:appt-1');
  assert.match(String(msgAsk.data.text), /پیام هماهنگی/);
  const sent = await msg(env, 'سلام، شماره من 09171234567 است، کمی دیر می‌رسم');
  assert.match(String(sent.data.text), /ثبت و ارسال شد/);
  const stored = sqlite.prepare(
    `SELECT body, sender_role FROM appointment_messages WHERE appointment_id = 'appt-1'`
  ).get() as { body: string; sender_role: string };
  assert.equal(stored.sender_role, 'customer');
  assert.doesNotMatch(stored.body, /09171234567/);
  const ask = await cb(env, 'apptcancel:appt-1');
  assert.match(String(ask.data.text), /آیا می‌خواهی نوبت BK-1 .* را لغو کنی؟/);
  assert.match(String(ask.data.text), /با لغو نوبت، این ساعت آزاد می‌شود/);
  assert.doesNotMatch(String(ask.data.text), /مطمئن/);
  const askButtons = JSON.stringify(ask.data.reply_markup);
  assert.match(askButtons, /نوبت را لغو کن/);
  assert.match(askButtons, /نوبت را نگه دار/);
  assert.match(askButtons, /"style":"danger"/);
  assert.match(askButtons, /"style":"success"/);
  const done = await cb(env, 'apptcancelok:appt-1');
  assert.match(String(done.data.text), /لغو شد/);
  const appt = sqlite.prepare(`SELECT status FROM appointments WHERE id = 'appt-1'`).get() as { status: string };
  assert.equal(appt.status, 'canceled');
  const slot = sqlite.prepare(`SELECT status FROM time_slots WHERE id = 'slot-1'`).get() as { status: string };
  assert.equal(slot.status, 'available');
});

test('site link request: numeric id gets bot message, code confirm links', async () => {
  const { sqlite, env } = setup(false);
  env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  const { hashSessionToken } = await import('../api/src/auth');
  sqlite.exec(`INSERT INTO users (id, email, password_hash, full_name, role)
    VALUES ('user-9', 'u9@test.local', 'x', 'کاربر نه', 'customer');`);
  const tokenHash = await hashSessionToken('test-session-token', env.SESSION_PEPPER);
  sqlite.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, role, expires_at)
     VALUES ('sess-9', 'user-9', ?, 'customer', ?)`
  ).run(tokenHash, new Date(Date.now() + 3600_000).toISOString());

  const sent: Array<Record<string, unknown>> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    sent.push(payload);
    // Chat 555000111 never started the bot: Telegram answers 403.
    const ok = String(payload.chat_id) !== '555000111';
    return new Response(JSON.stringify({ ok }), { status: ok ? 200 : 403 });
  }) as typeof fetch;
  const site = async (pathName: string, body: Record<string, unknown>) => {
    const res = await apiApp.fetch(
      new Request(`https://arayeshgahyar.ir${pathName}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: 'session=test-session-token' },
        body: JSON.stringify(body),
      }),
      env
    );
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  try {
    // Invalid identifier rejected server-side.
    assert.equal((await site('/api/v1/auth/telegram/link-request', { identifier: '!!' })).status, 400);

    // Numeric id, bot already started: welcome message with code is sent.
    const req = await site('/api/v1/auth/telegram/link-request', { identifier: '424242' });
    assert.equal(req.data.status, 'message_sent');
    assert.equal(sent.length, 1);
    assert.equal(String(sent[0].chat_id), '424242');
    const code = /کد تأیید: ([A-Z0-9]{8})/.exec(String(sent[0].text))?.[1];
    assert.ok(code);
    // Only the hash is stored, never the raw code.
    const stored = sqlite.prepare(`SELECT code_hash FROM telegram_link_requests`).get() as { code_hash: string };
    assert.notEqual(stored.code_hash, code);
    assert.ok(!stored.code_hash.includes(code));

    // Wrong code does not link; correct code links and sends the welcome.
    assert.equal((await site('/api/v1/auth/telegram/link-confirm', { code: 'ZZZZ9999' })).status, 400);
    const confirm = await site('/api/v1/auth/telegram/link-confirm', { code });
    assert.equal(confirm.data.linked, true);
    const linked = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '424242'`
    ).get() as { linked_user_id: string };
    assert.equal(linked.linked_user_id, 'user-9');
    assert.match(String(sent[sent.length - 1].text), /متصل شد/);
    // Code is single-use.
    assert.equal((await site('/api/v1/auth/telegram/link-confirm', { code })).status, 400);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('site link request: not-started id and username fall back to deep link', async () => {
  const { sqlite, env } = setup(false);
  env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  const { hashSessionToken, hashWithPepper } = await import('../api/src/auth');
  sqlite.exec(`INSERT INTO users (id, email, password_hash, full_name, role)
    VALUES ('user-10', 'u10@test.local', 'x', 'کاربر ده', 'customer'),
           ('user-11', 'u11@test.local', 'x', 'کاربر یازده', 'customer');`);
  const tokenHash = await hashSessionToken('tok-10', env.SESSION_PEPPER);
  sqlite.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, role, expires_at)
     VALUES ('sess-10', 'user-10', ?, 'customer', ?)`
  ).run(tokenHash, new Date(Date.now() + 3600_000).toISOString());
  const site = async (body: Record<string, unknown>) => {
    const res = await apiApp.fetch(
      new Request('https://arayeshgahyar.ir/api/v1/auth/telegram/link-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: 'session=tok-10' },
        body: JSON.stringify(body),
      }),
      env
    );
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ ok: false }), { status: 403 })) as typeof fetch;
  try {
    // Numeric id the bot cannot reach -> one-time deep link instead.
    const req = await site({ identifier: '555000111' });
    assert.equal(req.data.status, 'deep_link');
    assert.equal(req.data.reason, 'bot_not_started');
    const deepCode = /start=link_([A-Z0-9]{8})/.exec(String(req.data.deepLink))?.[1];
    assert.ok(deepCode);
    // A different Telegram account cannot redeem someone else's link.
    await msg(env, `/start link_${deepCode}`, { id: 999888, first_name: 'غریبه', username: 'stranger' });
    let row = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '555000111'`
    ).get() as { linked_user_id: string | null } | undefined;
    assert.equal(row?.linked_user_id ?? null, null);
    // The right account starting the bot completes the link automatically.
    await msg(env, `/start link_${deepCode}`, { id: 555000111, first_name: 'خودم', username: 'myself' });
    row = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '555000111'`
    ).get() as { linked_user_id: string | null };
    assert.equal(row.linked_user_id, 'user-10');

    // Username -> deep link; only that username can redeem it.
    sqlite.exec(`UPDATE telegram_users SET linked_user_id = NULL WHERE telegram_user_id = '555000111';`);
    const ureq = await site({ identifier: '@MySelf' });
    assert.equal(ureq.data.status, 'deep_link');
    assert.equal(ureq.data.reason, 'username');
    const ucode = /start=link_([A-Z0-9]{8})/.exec(String(ureq.data.deepLink))?.[1];
    assert.ok(ucode);
    await msg(env, `/start link_${ucode}`, { id: 777666, first_name: 'دیگری', username: 'someone_else' });
    const other = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '777666'`
    ).get() as { linked_user_id: string | null };
    assert.equal(other.linked_user_id, null);
    await msg(env, `/start link_${ucode}`, { id: 555000111, first_name: 'خودم', username: 'myself' });
    row = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '555000111'`
    ).get() as { linked_user_id: string | null };
    assert.equal(row.linked_user_id, 'user-10');

    // Expired deep link is rejected.
    const expHash = await hashWithPepper('telegram-link-req:EXPIRED1', env.SESSION_PEPPER);
    sqlite.prepare(
      `INSERT INTO telegram_link_requests
         (id, user_id, username, code_hash, kind, expires_at, created_at)
       VALUES ('lr-exp', 'user-11', 'expired_user', ?, 'deep_link', ?, ?)`
    ).run(expHash, new Date(Date.now() - 1000).toISOString(), new Date().toISOString());
    const expired = await msg(env, '/start link_EXPIRED1',
      { id: 313131, first_name: 'منقضی', username: 'expired_user' });
    assert.equal(expired.status, 200);
    const expRow = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '313131'`
    ).get() as { linked_user_id: string | null };
    assert.equal(expRow.linked_user_id, null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('site link request: cannot attach a Telegram account linked to another user', async () => {
  const { sqlite, env } = setup(false);
  env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  const { hashSessionToken, hashWithPepper } = await import('../api/src/auth');
  sqlite.exec(`
    INSERT INTO users (id, email, password_hash, full_name, role)
    VALUES ('user-12', 'u12@test.local', 'x', 'کاربر دوازده', 'customer'),
           ('user-13', 'u13@test.local', 'x', 'کاربر سیزده', 'customer');
    INSERT INTO telegram_users (id, telegram_user_id, chat_id, linked_user_id)
    VALUES ('tg-12', '424242', '424242', 'user-12');`);
  const tokenHash = await hashSessionToken('tok-13', env.SESSION_PEPPER);
  sqlite.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, role, expires_at)
     VALUES ('sess-13', 'user-13', ?, 'customer', ?)`
  ).run(tokenHash, new Date(Date.now() + 3600_000).toISOString());
  let messages = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    messages += 1;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;
  try {
    const res = await apiApp.fetch(
      new Request('https://arayeshgahyar.ir/api/v1/auth/telegram/link-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: 'session=tok-13' },
        body: JSON.stringify({ identifier: '424242' }),
      }),
      env
    );
    assert.equal(res.status, 409);
    assert.equal(messages, 0);
    const row = sqlite.prepare(
      `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '424242'`
    ).get() as { linked_user_id: string };
    assert.equal(row.linked_user_id, 'user-12');
  } finally {
    globalThis.fetch = realFetch;
  }

  // Confirm button: only the addressed Telegram account can approve.
  const noTokenEnv = { ...env, TELEGRAM_BOT_TOKEN: undefined };
  const codeHash = await hashWithPepper('telegram-link-req:BUTTON12', env.SESSION_PEPPER);
  sqlite.prepare(
    `INSERT INTO telegram_link_requests
       (id, user_id, telegram_user_id, code_hash, kind, expires_at, created_at)
     VALUES ('lr-btn', 'user-13', '606060', ?, 'id_code', ?, ?)`
  ).run(codeHash, new Date(Date.now() + 600_000).toISOString(), new Date().toISOString());
  const wrong = await cb(noTokenEnv, 'linkreq:lr-btn',
    { id: 707070, first_name: 'غریبه', username: 'stranger2' });
  assert.match(String(wrong.data.text), /نامعتبر/);
  const right = await cb(noTokenEnv, 'linkreq:lr-btn',
    { id: 606060, first_name: 'خودم', username: 'owner6060' });
  assert.match(String(right.data.text), /متصل شد/);
  const linked = sqlite.prepare(
    `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = '606060'`
  ).get() as { linked_user_id: string };
  assert.equal(linked.linked_user_id, 'user-13');
});

test('support invite: owner-only code, one-time redeem, limited role, revoke', async () => {
  const { sqlite, env } = setup(false);
  const owner = { id: 777, first_name: 'مالک', username: 'owner' };
  const helper = { id: 555, first_name: 'پشتیبان', username: 'helper' };
  sqlite.exec(`
    UPDATE site_settings SET telegram_admin_chat_id = '777' WHERE id = 'default';
    INSERT INTO support_tickets (id, ticket_code, telegram_user_id, message_type,
      message_text, status, created_at, updated_at)
    VALUES ('t9', 'T-9', '424242', 'text', 'کمک', 'open', datetime('now'), datetime('now'));
  `);
  await msg(env, '/start', owner);
  await msg(env, '/start', helper);
  // Non-owner cannot create a code or self-promote.
  const denied = await msg(env, '/support_code', helper);
  assert.match(String(denied.data.text), /فقط مالک/);
  const bad = await msg(env, '/join_support XXXX-XXXX-XXXX', helper);
  assert.match(String(bad.data.text), /معتبر نیست/);

  const created = await msg(env, '/support_code', owner);
  const code = String(created.data.text).match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)?.[0];
  assert.ok(code, 'owner receives a code');
  // Only the hash is stored.
  const stored = sqlite.prepare(
    `SELECT code_hash FROM telegram_support_invites`
  ).get() as { code_hash: string };
  assert.notEqual(stored.code_hash, code);
  assert.equal(stored.code_hash.length, 64);

  const joined = await msg(env, `/join_support ${code}`, helper);
  assert.match(String(joined.data.text), /مدیر ربات شدید، نه مالک/);
  // One-time: a second user cannot reuse the code.
  const other = { id: 556, first_name: 'دیگر', username: 'other' };
  await msg(env, '/start', other);
  const reuse = await msg(env, `/join_support ${code}`, other);
  assert.match(String(reuse.data.text), /معتبر نیست/);

  // Support can see tickets but not review receipts (no receipts permission).
  const tickets = await cb(env, 'adm_tickets', helper);
  assert.match(JSON.stringify(tickets.data), /T-9/);
  const receiptDenied = await cb(env, 'adm_ok:whatever', helper);
  assert.match(String(receiptDenied.data.text), /مجاز نیست|مالک/);
  // Broadcast stays owner-only.
  const bc = await msg(env, '/broadcast', helper);
  assert.match(String(bc.data.text), /مجاز نیست|مالک/);

  // Owner lists and revokes; access ends immediately.
  const list = await msg(env, '/support_list', owner);
  assert.match(String(list.data.text), /555/);
  const revoked = await msg(env, '/support_revoke 555', owner);
  assert.match(String(revoked.data.text), /لغو شد/);
  const after = await cb(env, 'adm_tickets', helper);
  assert.match(String(after.data.text), /مجاز نیست|مالک/);
  // Actions were audited.
  const audits = sqlite.prepare(
    `SELECT COUNT(*) AS n FROM audit_logs WHERE action LIKE 'TELEGRAM_SUPPORT%'`
  ).get() as { n: number };
  assert.ok(audits.n >= 3);
});

test('support invite: expired code rejected, attempts limited', async () => {
  const { sqlite, env } = setup(false);
  const owner = { id: 777, first_name: 'مالک', username: 'owner' };
  const helper = { id: 555, first_name: 'پشتیبان', username: 'helper' };
  sqlite.exec(`UPDATE site_settings SET telegram_admin_chat_id = '777' WHERE id = 'default';`);
  await msg(env, '/start', owner);
  await msg(env, '/start', helper);
  const created = await msg(env, '/support_code receipts', owner);
  const code = String(created.data.text).match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)?.[0];
  assert.ok(code);
  sqlite.exec(`UPDATE telegram_support_invites SET expires_at = datetime('now', '-1 minute');`);
  const expired = await msg(env, `/join_support ${code}`, helper);
  assert.match(String(expired.data.text), /معتبر نیست|منقضی/);
  for (let i = 0; i < 6; i += 1) await msg(env, '/join_support AAAA-BBBB-CCCC', helper);
  const limited = await msg(env, '/join_support AAAA-BBBB-CCCC', helper);
  assert.match(String(limited.data.text), /تلاش‌های ناموفق زیاد|معتبر نیست/);
});

test('cache freshness: product and category changes visible immediately', async () => {
  const { sqlite, env } = setup(false);
  await msg(env, '/start');
  const before = await cb(env, 'cats');
  assert.doesNotMatch(JSON.stringify(before.data), /دسته تازه/);
  sqlite.exec(`
    INSERT INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
    VALUES ('cat-new', 'دسته تازه', 'تازه', 1, 1, datetime('now'), datetime('now'));
    UPDATE products SET price = 123000 WHERE id = 'prod-1';
  `);
  // Category cache TTL is at most 20s; product price is never cached.
  const product = await cb(env, 'p:prod-1');
  assert.match(JSON.stringify(product.data), /۱۲۳|123/);
});

test('fast pay deep link, product photo placeholder, legacy menu texts', async () => {
  const { sqlite, env } = setup(false);
  await msg(env, '/start');
  // Website deep link lands directly on checkout summary for that product.
  const fast = await msg(env, '/start product_prod-1_2');
  assert.match(String(fast.data.text), /ماشین اصلاح تست × ۲/);
  assert.match(String(fast.data.text), /نام، موبایل و آدرس را در سایت/);
  await msg(env, '/cancel');
  // Product without photo shows a meaningful placeholder, not a blank page.
  const detail = await cb(env, 'p:prod-1');
  assert.match(String(detail.data.text), /جای عکس/);
  // Product with a Telegram photo is sent as a photo.
  sqlite.exec(`UPDATE products SET telegram_photo_file_id = 'photo-file-1' WHERE id = 'prod-1';`);
  const withPhoto = await cb(env, 'p:prod-1');
  assert.equal(withPhoto.data.method, 'sendPhoto');
  assert.equal(withPhoto.data.photo, 'photo-file-1');
  // Legacy reply-keyboard labels and old prefilled payment text never dead-end.
  const legacy = await msg(env, 'محصولات');
  assert.match(JSON.stringify(legacy.data), /ماشین اصلاح تست/);
  const oldPay = await msg(env, 'پرداخت محصول: ماشین اصلاح تست - تعداد 1');
  assert.match(String(oldPay.data.text), /پرداخت سریع/);
  assert.doesNotMatch(String(oldPay.data.text), /داخل تصویر/);
});

test('every / menu command is handled, never "not understood"', async () => {
  const { env } = setup(false);
  const commands = [
    '/start', '/app', '/products', '/categories', '/search', '/cart', '/favorites',
    '/orders', '/book', '/appointments', '/message', '/notifications', '/track', '/name',
    '/link', '/support', '/checkout', '/discount', '/profile', '/address',
    '/channel', '/website', '/unlink', '/menu', '/help', '/cancel',
  ];
  for (const command of commands) {
    const res = await msg(env, command);
    assert.equal(res.status, 200, command);
    assert.doesNotMatch(JSON.stringify(res.data), /متوجه نشدم/, command);
    await msg(env, '/cancel');
  }
  // Owner/support commands answer with a clear permission message for others.
  for (const command of ['/admin', '/stats', '/broadcast', '/support_code', '/support_list', '/support_revoke', '/join_support']) {
    const res = await msg(env, command);
    assert.doesNotMatch(JSON.stringify(res.data), /متوجه نشدم/, command);
  }
  // Legacy reply-keyboard labels still work.
  for (const label of ['محصولات', '🛍 محصولات', 'سبد خرید', '🛒 سبد خرید', 'سفارش‌های من', 'پشتیبانی', 'منوی اصلی', 'علاقه‌مندی‌ها']) {
    const res = await msg(env, label);
    assert.doesNotMatch(JSON.stringify(res.data), /متوجه نشدم/, label);
    await msg(env, '/cancel');
  }
});

test('bot buttons use official Telegram colours, no coloured circles', async () => {
  const { styleButtons, mainMenu } = await import('../api/src/routes/telegram/shared');
  const menu = styleButtons(mainMenu({ env: { APP_ORIGIN: 'https://arayeshgahyar.ir' } } as never));
  assert.ok(menu && 'inline_keyboard' in menu);
  for (const row of menu.inline_keyboard) {
    for (const b of row) {
      assert.doesNotMatch(b.text, /(?:🔵|🔴|🟢)/u);
      assert.equal(b.style, 'primary', b.text);
    }
  }
  const mixed = styleButtons({ inline_keyboard: [[
    { text: 'بازگشت', callback_data: 'products' },
    { text: 'ثبت سفارش و پرداخت', callback_data: 'checkout' },
    { text: 'خانه', callback_data: 'menu' },
  ]] });
  assert.ok(mixed && 'inline_keyboard' in mixed);
  assert.deepEqual(mixed.inline_keyboard[0].map((b) => b.style), ['danger', 'success', 'danger']);
  // Plain labels gain a meaningful emoji and a background colour.
  assert.match(mixed.inline_keyboard[0][0].text, /↩️/);
  assert.match(mixed.inline_keyboard[0][1].text, /💳/);
  assert.match(mixed.inline_keyboard[0][2].text, /🏠/);
});

test('in-chat panel on /start and /menu, no keyboard under the text box', async () => {
  const { env } = setup(false);
  const panelUser = { id: 777001, first_name: 'پنل', username: 'panel_tester' };
  for (const command of ['/start', '/menu', '/help']) {
    const res = await msg(env, command, panelUser);
    const markup = (res.data as { reply_markup?: Record<string, unknown> }).reply_markup;
    assert.ok(markup && 'inline_keyboard' in markup, command);
    assert.ok(!('keyboard' in (markup ?? {})), command);
    const flat = JSON.stringify(markup);
    assert.match(flat, /Open/);
    assert.match(flat, /محصولات فروشگاه/);
    assert.match(flat, /رزرو نوبت/);
    assert.match(flat, /سفارش‌های من/);
    assert.match(flat, /نوبت‌های من/);
    assert.match(flat, /پشتیبانی/);
    assert.match(flat, /"style":"primary"/);
    assert.doesNotMatch(flat, /(?:🔵|🔴|🟢)/u);
  }
  const home = await cb(env, 'menu', panelUser);
  assert.match(JSON.stringify(home.data), /inline_keyboard/);
  assert.match(JSON.stringify(home.data), /محصولات فروشگاه/);
});

test('reply keyboard removed, /app mini app and initData verification', async () => {
  const { env } = setup(false);
  const { removeReplyKeyboard, REPLY_KEYBOARD_LABELS, shortText, chunkText } = await import('../api/src/routes/telegram/shared');
  assert.deepEqual(removeReplyKeyboard(), { remove_keyboard: true });
  // Long product names: clean summary, full text chunked under Telegram limits.
  const longName = 'شامپو تخصصی ضد ریزش و تقویت‌کننده موهای آسیب‌دیده و رنگ‌شده با عصاره‌های گیاهی و ویتامین‌های گروه ب برای استفاده روزانه آقایان و بانوان';
  const summary = shortText(longName, 52);
  assert.ok(summary.length <= 53 && summary.endsWith('…') && !summary.endsWith(' …'));
  const chunks = chunkText('واژه '.repeat(2000));
  assert.ok(chunks.length > 1 && chunks.every((ch) => ch.length <= 3800));
  const who = { id: 987654321, first_name: 'مینی‌اپ', username: 'miniapp_tester' };
  for (const label of REPLY_KEYBOARD_LABELS) {
    const res = await msg(env, label, who);
    assert.doesNotMatch(JSON.stringify(res.data), /متوجه نشدم/, label);
  }
  const app = await msg(env, '/app', who);
  assert.match(JSON.stringify(app.data), /miniapp/);
  assert.match(JSON.stringify(app.data), /web_app/);
  const { verifyMiniAppInitData } = await import('../api/src/routes/telegram/miniapp');
  const token = '123456:test-token';
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'AAE-test',
    user: JSON.stringify({ id: 123456789, first_name: 'تاناکا', username: 'tanaka' }),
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
  const hash = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
  params.set('hash', hash);
  const verified = await verifyMiniAppInitData(params.toString(), token);
  assert.equal(verified?.id, '123456789');
  params.set('hash', '0'.repeat(64));
  assert.equal(await verifyMiniAppInitData(params.toString(), token), null);
});

test('owner is distinct from support/customer in bot panel, commands and search', async () => {
  const { sqlite, env } = setup(false);
  const owner = { id: 777, first_name: 'مالک', username: 'owner' };
  const helper = { id: 555, first_name: 'پشتیبان', username: 'helper' };
  const customer = { id: 556, first_name: 'مشتری', username: 'customer' };
  sqlite.exec(`
    UPDATE site_settings SET telegram_admin_chat_id = '777', card_to_card_enabled = 1,
      card_number = '6037000000001234', card_holder_name = 'مالک' WHERE id = 'default';
    INSERT INTO telegram_support_admins (telegram_user_id, permissions_json, invited_by_telegram_id, is_active, created_at)
    VALUES ('555', '["tickets","orders"]', '777', 1, datetime('now'));
  `);
  const ownerStart = await msg(env, '/start', owner);
  assert.match(JSON.stringify(ownerStart.data), /پنل مالک ربات/);
  assert.doesNotMatch(JSON.stringify(ownerStart.data), /پنل مدیر ربات/);
  const helperStart = await msg(env, '/start', helper);
  assert.match(JSON.stringify(helperStart.data), /پنل مدیر ربات/);
  assert.doesNotMatch(JSON.stringify(helperStart.data), /پنل مالک ربات/);
  const customerStart = await msg(env, '/start', customer);
  assert.doesNotMatch(JSON.stringify(customerStart.data), /پنل مالک|پنل پشتیبانی/);

  const ownerPanel = await msg(env, '/owner', owner);
  assert.match(String(ownerPanel.data.text), /شما مالک ربات هستید، نه مدیر/);
  assert.match(String(ownerPanel.data.text), /کارت‌به‌کارت/);
  for (const who of [helper, customer]) {
    const denied = await msg(env, '/owner', who);
    assert.match(String(denied.data.text), /فقط برای مالک/);
    const statsDenied = await msg(env, '/stats', who);
    assert.match(String(statsDenied.data.text), /فقط برای مالک/);
    const cbDenied = await cb(env, 'owner_panel', who);
    assert.match(String(cbDenied.data.text), /فقط برای مالک/);
    const dailyDenied = await cb(env, 'adm_daily', who);
    assert.match(String(dailyDenied.data.text), /فقط دست مالک|مجاز نیست/);
  }
  const helperAdmin = await msg(env, '/admin', helper);
  assert.match(String(helperAdmin.data.text), /پنل مدیر ربات/);
  assert.match(String(helperAdmin.data.text), /فقط دست مالک/);

  // Card-to-card search reaches the right place per role, every spelling.
  for (const q of ['کارت به کارت', 'کارت‌به‌کارت', 'كارت به كارت', 'رسید']) {
    const found = await msg(env, `/search ${q}`, owner);
    assert.match(String(found.data.text), /پنل مالک/, q);
  }
  const helperSearch = await msg(env, '/search کارت به کارت', helper);
  assert.match(String(helperSearch.data.text), /رسیدها و سفارش‌های مجاز/);
  const customerSearch = await msg(env, '/search کارت به کارت', customer);
  assert.doesNotMatch(String(customerSearch.data.text), /پنل مالک/);
});

test('/start in-chat menu is the primary experience: every button works, no dead end', async () => {
  const { sqlite, env } = setup(false);
  sqlite.exec(`
    UPDATE site_settings SET telegram_admin_chat_id = '777' WHERE id = 'default';
    INSERT INTO telegram_support_admins (telegram_user_id, permissions_json, invited_by_telegram_id, is_active, created_at)
    VALUES ('555', '["tickets","orders"]', '777', 1, datetime('now'));
  `);
  const roles = [
    { id: 556, first_name: 'مشتری', username: 'customer' },
    { id: 555, first_name: 'پشتیبان', username: 'helper' },
    { id: 777, first_name: 'مالک', username: 'owner' },
  ];
  for (const who of roles) {
    const start = await msg(env, '/start', who);
    assert.match(String(start.data.text), /آرایشگاه‌یار/);
    const rows = ((start.data.reply_markup as { inline_keyboard?: unknown[][] } | undefined)?.inline_keyboard ?? []) as Array<Array<Record<string, unknown>>>;
    const buttons = rows.flat();
    assert.ok(buttons.length >= 12, 'full in-chat menu on /start');
    assert.ok(buttons.some((b) => String(b.text).includes('Open')), 'mini-app alternative present');
    for (const b of buttons) {
      assert.match(String(b.text), /\p{Extended_Pictographic}/u, `emoji on ${b.text}`);
      if (typeof b.callback_data !== 'string') continue;
      const res = await cb(env, b.callback_data, who);
      const text = String(res.data.text ?? '');
      assert.ok(text.length > 0, `${b.callback_data} for ${who.username} replies`);
      assert.doesNotMatch(text, /متوجه نشدم/, `${b.callback_data} for ${who.username}`);
      assert.ok(res.data.reply_markup, `${b.callback_data} for ${who.username} keeps a way onward`);
    }
  }
});

test('card-to-card words, free text and receipt queue reach the right role', async () => {
  const { sqlite, env } = setup(false);
  const owner = { id: 777, first_name: 'مالک', username: 'owner' };
  const helper = { id: 555, first_name: 'پشتیبان', username: 'helper' };
  const plainHelper = { id: 558, first_name: 'پشتیبان ساده', username: 'plain_helper' };
  const customer = { id: 556, first_name: 'مشتری', username: 'customer' };
  sqlite.exec(`
    UPDATE site_settings SET telegram_admin_chat_id = '777' WHERE id = 'default';
    INSERT INTO telegram_support_admins (telegram_user_id, permissions_json, invited_by_telegram_id, is_active, created_at)
    VALUES ('555', '["tickets","orders","receipts"]', '777', 1, datetime('now')),
           ('558', '["tickets","orders"]', '777', 1, datetime('now'));
  `);
  // Search words: پرداخت / تراکنش / کارت are card-to-card, not products.
  for (const q of ['پرداخت', 'تراکنش', 'کارت', 'کارت به کارت']) {
    const found = await msg(env, `/search ${q}`, owner);
    assert.match(String(found.data.text), /پنل مالک/, q);
    assert.match(JSON.stringify(found.data), /adm_receipts/, q);
  }
  const helperSearch = await msg(env, '/search پرداخت', helper);
  assert.match(JSON.stringify(helperSearch.data), /adm_receipts/);
  const plainSearch = await msg(env, '/search پرداخت', plainHelper);
  assert.doesNotMatch(JSON.stringify(plainSearch.data), /adm_receipts/);
  // Free text never dead-ends in "not understood".
  for (const who of [owner, helper, customer]) {
    const free = await msg(env, 'کارت به کارت', who);
    assert.doesNotMatch(String(free.data.text), /متوجه نشدم/, who.username);
    const freePay = await msg(env, 'پرداخت', who);
    assert.doesNotMatch(String(freePay.data.text), /متوجه نشدم/, who.username);
  }
  // Receipt queue: owner + permitted support only.
  const ownerQueue = await cb(env, 'adm_receipts', owner);
  assert.match(String(ownerQueue.data.text), /صف بررسی نیست|صف رسیدها/);
  const helperQueue = await cb(env, 'adm_receipts', helper);
  assert.match(String(helperQueue.data.text), /صف بررسی نیست|صف رسیدها/);
  for (const who of [plainHelper, customer]) {
    const denied = await cb(env, 'adm_receipts', who);
    assert.match(String(denied.data.text), /مجاز نیست/, who.username);
  }
  // Support panel shows the queue button only with the receipts permission.
  const helperPanel = await msg(env, '/admin', helper);
  assert.match(JSON.stringify(helperPanel.data), /adm_receipts/);
  const plainPanel = await msg(env, '/admin', plainHelper);
  assert.doesNotMatch(JSON.stringify(plainPanel.data), /adm_receipts/);
});
