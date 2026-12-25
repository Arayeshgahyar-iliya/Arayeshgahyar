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

test('telegram bot: catalog from site DB, order in shared tables, duplicate update is idempotent', async () => {
  const { sqlite, env } = setup(false);

  const bad = await webhook(env, { message: { from, chat, text: '/start' } }, 'wrong-secret');
  assert.equal(bad.status, 401);

  const start = await webhook(env, { message: { from, chat, text: '/start' } });
  assert.equal(start.data.method, 'sendMessage');

  const products = await webhook(env, {
    callback_query: { id: 'cb1', from, message: { chat }, data: 'products' },
  });
  assert.match(JSON.stringify(products.data), /ماشین اصلاح تست/);

  const buy = await webhook(env, {
    callback_query: { id: 'cb2', from, message: { chat }, data: 'buy:prod-1:2' },
  });
  assert.match(JSON.stringify(buy.data), /request_contact/);

  // Spoofed contact (someone else's number) is rejected.
  const spoof = await webhook(env, {
    message: { from, chat, contact: { phone_number: '+989170000001', user_id: 999 } },
  });
  assert.match(String(spoof.data.text), /خودتان/);

  const contact = await webhook(env, {
    message: { from, chat, contact: { phone_number: '+989170000001', user_id: 424242 } },
  });
  assert.match(String(contact.data.text), /استان تحویل/);
  await webhook(env, { callback_query: { id: 'cb-prov', from, message: { chat }, data: 'prov:16' } });

  const addressPayload = {
    message: { from, chat, text: 'فارس، شیراز، خیابان قصردشت، پلاک ۱۲، واحد ۳، کد پستی ۷۱۳۴۸۱۳۴۵۶' },
  };
  const ordered = await webhook(env, addressPayload);
  assert.match(String(ordered.data.text), /سفارش شما ثبت شد/);
  assert.match(String(ordered.data.text), /۵۵۰٬۰۰۰|550/); // 2x200k + 150k shipping

  const order = sqlite
    .prepare(`SELECT channel, telegram_user_id, quantity, unit_price, total_price, payment_status
                FROM store_orders`)
    .get() as Record<string, unknown>;
  assert.equal(order.channel, 'telegram_bot');
  assert.equal(order.telegram_user_id, '424242');
  assert.equal(order.quantity, 2);
  assert.equal(order.unit_price, 200000);
  assert.equal(order.total_price, 400000);
  const stock = sqlite.prepare(`SELECT stock_qty FROM products WHERE id = 'prod-1'`).get() as {
    stock_qty: number;
  };
  assert.equal(stock.stock_qty, 3);

  // Telegram redelivers the same update: no second order, no extra stock loss.
  const dupRes = await apiApp.fetch(
    new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret',
      },
      body: JSON.stringify({ update_id: updateSeq, ...addressPayload }),
    }),
    env
  );
  const dup = (await dupRes.json()) as Record<string, unknown>;
  assert.equal(dup.duplicate, true);
  const count = sqlite.prepare(`SELECT COUNT(*) AS n FROM store_orders`).get() as { n: number };
  assert.equal(count.n, 1);
});

test('shared payment: bot order gets gateway link, callback verifies once against stored amount', async () => {
  const { sqlite, env } = setup(true);
  const realFetch = globalThis.fetch;
  const gatewayCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    gatewayCalls.push({ url, body });
    if (url.endsWith('/request.json')) {
      return Response.json({ data: { code: 100, authority: 'S000000000000000000000000000000000001' } });
    }
    if (url.endsWith('/verify.json')) {
      return Response.json({ data: { code: 100, ref_id: 123456 } });
    }
    return realFetch(input as never, init);
  }) as typeof fetch;

  try {
    await webhook(env, { message: { from, chat, text: '/start' } });
    await webhook(env, {
      callback_query: { id: 'cb1', from, message: { chat }, data: 'buy:prod-1:1' },
    });
    await webhook(env, {
      message: { from, chat, contact: { phone_number: '09170000001', user_id: 424242 } },
    });
    await webhook(env, { callback_query: { id: 'cb-prov2', from, message: { chat }, data: 'prov:16' } });
    const ordered = await webhook(env, {
      message: { from, chat, text: 'فارس، شیراز، معالی‌آباد، خیابان خلبانان، پلاک ۵، کد پستی ۷۱۸۷۶۵۴۳۲۱' },
    });
    assert.match(JSON.stringify(ordered.data), /StartPay\/S0000/);
    // 200,000 Toman product + 150,000 shipping = 350,000 Toman -> 3,500,000 Rial.
    assert.equal(gatewayCalls[0]?.body.amount, 3_500_000);
    assert.equal(gatewayCalls[0]?.body.currency, 'IRR');

    const callback = await apiApp.fetch(
      new Request(
        'https://arayeshgahyar.ir/api/v1/payments/zarinpal/callback?Authority=S000000000000000000000000000000000001&Status=OK'
      ),
      env
    );
    assert.equal(callback.status, 302);
    assert.match(callback.headers.get('location') ?? '', /payment=success/);
    assert.equal(gatewayCalls[1]?.body.amount, 3_500_000);

    const order = sqlite
      .prepare(`SELECT payment_status, zarinpal_ref_id FROM store_orders`)
      .get() as Record<string, unknown>;
    assert.equal(order.payment_status, 'paid');
    assert.equal(order.zarinpal_ref_id, '123456');

    // Replayed callback: idempotent, no second gateway verify.
    const again = await apiApp.fetch(
      new Request(
        'https://arayeshgahyar.ir/api/v1/payments/zarinpal/callback?Authority=S000000000000000000000000000000000001&Status=OK'
      ),
      env
    );
    assert.equal(again.status, 302);
    assert.equal(gatewayCalls.filter((c) => c.url.endsWith('/verify.json')).length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('card-to-card: card from settings, receipt dedupe, admin approval, expiry restocks', async () => {
  const { sqlite, env } = setup(false);
  sqlite.exec(`
    UPDATE site_settings
       SET card_to_card_enabled = 1, card_number = '6037000000000000',
           card_holder_name = 'صاحب تست', card_bank_name = 'بانک تست',
           payment_expiry_minutes = 60
     WHERE id = 'default';
    INSERT INTO users (id, email, password_hash, full_name, role)
    VALUES ('admin-1', 'admin@test.local', 'x', 'مدیر تست', 'admin');
  `);

  await webhook(env, { message: { from, chat, text: '/start' } });
  await webhook(env, {
    callback_query: { id: 'cb1', from, message: { chat }, data: 'buy:prod-1:1' },
  });
  await webhook(env, {
    message: { from, chat, contact: { phone_number: '09170000001', user_id: 424242 } },
  });
  await webhook(env, { callback_query: { id: 'cb-prov3', from, message: { chat }, data: 'prov:16' } });
  const ordered = await webhook(env, {
    message: { from, chat, text: 'فارس، شیراز، قصردشت، خیابان شاهد، پلاک ۹، کد پستی ۷۱۳۴۸۱۳۴۵۶' },
  });
  assert.match(String(ordered.data.text), /6037-0000-0000-0000/);
  assert.match(String(ordered.data.text), /عکس رسید/);

  const photo = {
    message: {
      from,
      chat,
      photo: [
        { file_id: 'small', file_unique_id: 'uniq-small' },
        { file_id: 'big', file_unique_id: 'uniq-receipt-1' },
      ],
    },
  };
  // Receipt image is opened on the server: mock Telegram file download
  // with a genuine JPEG (SOI+SOF 200x200+EOI, padded past 1KB).
  const jpeg = (() => {
    const head = [0xff,0xd8, 0xff,0xe0,0,16, ...Array(14).fill(0),
      0xff,0xc0,0,17,8,0,200,0,200,3, 1,0x22,0, 2,0x11,1, 3,0x11,1,
      0xff,0xda,0,12,3, 1,0,2,0x11,3,0x11,0,0x3f,0];
    const body = new Uint8Array(1600); body.set(head); body.fill(0x11, head.length, 1598);
    body[1598] = 0xff; body[1599] = 0xd9; return body;
  })();
  const sent: string[] = [];
  const realFetch = globalThis.fetch;
  (env as Record<string, unknown>).TELEGRAM_BOT_TOKEN = 'test-token';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('getChatMember')) return Response.json({ ok: true, result: { status: 'member' } });
    if (url.includes('/getFile')) return Response.json({ ok: true, result: { file_path: 'photos/r.jpg', file_size: jpeg.length } });
    if (url.includes('/file/bot')) return new Response(jpeg as BodyInit, { headers: { 'Content-Type': 'image/jpeg' } });
    if (url.includes('sendMessage')) { sent.push(String(JSON.parse(String(init?.body)).text)); return Response.json({ ok: true }); }
    return Response.json({ ok: true });
  }) as typeof fetch;
  try {
    await webhook(env, photo);
    assert.match(sent.join('\n'), /در انتظار بررسی/);
    sent.length = 0;
    await webhook(env, photo);
    assert.match(sent.join('\n'), /قبلاً ثبت شده/);
  } finally {
    globalThis.fetch = realFetch;
    delete (env as Record<string, unknown>).TELEGRAM_BOT_TOKEN;
  }
  const stored = sqlite.prepare(`SELECT stored_filename, stored_mime, image_width FROM payment_receipts`).get() as Record<string, unknown>;
  assert.match(String(stored.stored_filename), /^receipt-[0-9a-f]{32}\.jpg$/);
  assert.equal(stored.stored_mime, 'image/jpeg');
  assert.equal(stored.image_width, 200);

  const { reviewPaymentReceipt, expireStalePendingOrders } = await import('../api/src/payments');
  const row = sqlite.prepare(`SELECT id FROM payment_receipts`).get() as { id: string };
  const reviewed = await reviewPaymentReceipt(sqliteAdapter(sqlite), row.id, 'admin-1', 'approved', '');
  assert.equal(reviewed.ok, true);
  const order = sqlite
    .prepare(`SELECT payment_status, paid_at FROM store_orders`)
    .get() as Record<string, unknown>;
  assert.equal(order.payment_status, 'paid');
  assert.ok(order.paid_at);
  // Second review is rejected.
  const again = await reviewPaymentReceipt(sqliteAdapter(sqlite), row.id, 'admin-1', 'approved', '');
  assert.equal(again.ok, false);

  // Expiry: an unpaid order past its deadline is canceled and restocked.
  sqlite.exec(`
    INSERT INTO order_groups
      (id, group_code, guest_session_id, subtotal_amount, shipping_fee, total_amount,
       delivery_method, delivery_address, customer_name, customer_phone,
       payment_status, payment_expires_at)
    VALUES ('grp-exp', 'GRP-EXP', 'tg:424242', 200000, 65000, 265000,
            'city_courier', 'نشانی تست', 'تست', '09170000001',
            'unpaid', '2020-01-01T00:00:00.000Z');
    INSERT INTO store_orders
      (id, order_code, order_group_id, product_id, product_name, guest_session_id,
       quantity, unit_price, total_price, supply_type, commission_rate, commission_amount,
       platform_net_share, seller_payout, seller_name,
       customer_name, customer_phone, telegram_user_id, delivery_address, delivery_method, channel)
    VALUES ('ord-exp', 'ORD-EXP', 'grp-exp', 'prod-1', 'ماشین اصلاح تست', 'tg:424242',
            2, 200000, 400000, 'warehouse', 0, 0, 400000, 0, 'انبار مرکزی',
            'تست', '09170000001', '424242', 'نشانی تست', 'city_courier', 'telegram_bot');
    UPDATE products SET stock_qty = 2 WHERE id = 'prod-1';
  `);
  const expired = await expireStalePendingOrders(sqliteAdapter(sqlite));
  assert.equal(expired, 1);
  const stock = sqlite.prepare(`SELECT stock_qty FROM products WHERE id = 'prod-1'`).get() as {
    stock_qty: number;
  };
  assert.equal(stock.stock_qty, 4);
  const canceled = sqlite
    .prepare(`SELECT status, payment_status FROM store_orders WHERE id = 'ord-exp'`)
    .get() as Record<string, unknown>;
  assert.equal(canceled.status, 'canceled');
  assert.equal(canceled.payment_status, 'failed');
});

function sqliteAdapter(sqlite: DatabaseSync): D1DatabaseLike {
  return createD1Adapter(sqlite);
}
