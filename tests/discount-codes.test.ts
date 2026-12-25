import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import apiApp from '../api/src/index';
import { hashSessionToken } from '../api/src/auth';
import type {
  D1DatabaseLike,
  D1PreparedStatementLike,
  D1QueryResult,
  SqlParam,
} from '../api/src/db/client';
import { expireStalePendingOrders } from '../api/src/payments';
import type { Env } from '../api/src/types';

/**
 * Discount codes (کد تخفیف): admin CRUD + permission, server-side cart
 * evaluation, atomic reservation under concurrency, idempotent checkout,
 * usage release on cancel/expiry, anti-enumeration errors + failed-attempt
 * rate limit, and the Telegram bot cart flow. Pattern follows
 * tests/telegram.features.test.ts (in-memory SQLite + all migrations).
 */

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

const PEPPER = 'test-session-pepper-32-chars-minimum-entropy';
let ipSeq = 0;
let userSeq = 0;
let updateSeq = 5000;

interface Harness {
  sqlite: DatabaseSync;
  env: Env;
}

function setup(): Harness {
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
      ('prod-a', 'prod-a', 'ماشین اصلاح', 'ابزار', 200000, 'warehouse', 0, NULL,
       'انبار مرکزی', 'توضیح', 100, 1),
      ('prod-b', 'prod-b', 'شامپو', 'مو', 900000, 'warehouse', 0, NULL,
       'انبار مرکزی', 'توضیح', 100, 1),
      ('prod-c', 'prod-c', 'ست حرفه‌ای', 'ابزار', 1600000, 'warehouse', 0, NULL,
       'انبار مرکزی', 'توضیح', 100, 1);
  `);
  const env: Env = {
    DB: createD1Adapter(sqlite),
    APP_ORIGIN: 'http://localhost:3000',
    ENVIRONMENT: 'development',
    SESSION_PEPPER: PEPPER,
    TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret',
    PAYMENT_ENABLED: 'false',
  };
  return { sqlite, env };
}

class Client {
  private cookies = new Map<string, string>();
  readonly ip: string;
  constructor(
    private env: Env,
    sessionToken?: string
  ) {
    this.ip = `127.0.1.${++ipSeq}`;
    if (sessionToken) this.cookies.set('session', sessionToken);
  }
  async json(pathname: string, method = 'GET', body?: unknown) {
    const headers = new Headers({
      Origin: 'http://localhost:3000',
      'CF-Connecting-IP': this.ip,
    });
    if (this.cookies.size) {
      headers.set('Cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    }
    let serialized: string | undefined;
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json');
      serialized = JSON.stringify(body);
    }
    const res = await apiApp.fetch(
      new Request(`http://localhost:3000${pathname}`, { method, headers, body: serialized }),
      this.env
    );
    const rawList =
      typeof (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie ===
      'function'
        ? (res.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie')!]
          : [];
    for (const raw of rawList) {
      const first = raw.split(';')[0] ?? '';
      const eq = first.indexOf('=');
      if (eq > 0) this.cookies.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
    }
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, data };
  }
  async solveBotChallenge(): Promise<{ captcha_token: string; pow_nonce: string }> {
    const ch = await this.json('/api/v1/security/challenge', 'GET');
    assert.equal(ch.status, 200);
    const token = String(ch.data.challengeToken ?? '');
    const salt = String(ch.data.powSalt ?? '');
    const prefix = String(ch.data.powPrefix ?? '000');
    let nonce = 0;
    while (!crypto.createHash('sha256').update(`${salt}:${nonce}`).digest('hex').startsWith(prefix)) {
      nonce += 1;
    }
    await new Promise((r) => setTimeout(r, 480));
    return { captcha_token: token, pow_nonce: String(nonce) };
  }
  async checkout(body: Record<string, unknown>) {
    const challenge = await this.solveBotChallenge();
    return this.json('/api/v1/orders/checkout', 'POST', { ...body, ...challenge });
  }
}

async function makeUser(
  h: Harness,
  role: 'owner' | 'admin' | 'customer',
  permissions: string[] = []
): Promise<{ id: string; client: Client }> {
  const n = ++userSeq;
  const id = `user-${n}`;
  h.sqlite
    .prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, phone)
       VALUES (?, ?, 'x', ?, ?, ?)`
    )
    .run(id, `u${n}@test.local`, `کاربر ${n}`, role, `0917000${String(1000 + n)}`);
  for (const permission of permissions) {
    h.sqlite
      .prepare(`INSERT INTO admin_permissions (user_id, permission) VALUES (?, ?)`)
      .run(id, permission);
  }
  const token = `tok-${n}-${crypto.randomBytes(12).toString('hex')}`;
  const hash = await hashSessionToken(token, PEPPER);
  h.sqlite
    .prepare(
      `INSERT INTO sessions (id, user_id, token_hash, role, totp_verified, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      `sess-${n}`,
      id,
      hash,
      role,
      new Date(Date.now() + 86_400_000).toISOString(),
      new Date().toISOString()
    );
  return { id, client: new Client(h.env, token) };
}

interface CodeSeed {
  code: string;
  kind?: 'percent' | 'fixed';
  value?: number;
  maxDiscountAmount?: number | null;
  minOrderAmount?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  maxUses?: number | null;
  maxUsesPerUser?: number | null;
  isActive?: boolean;
  category?: string | null;
  productId?: string | null;
  occasion?: string;
  archived?: boolean;
}

function seedCode(h: Harness, seed: CodeSeed): string {
  const id = `dc-${seed.code}`;
  const now = new Date().toISOString();
  h.sqlite
    .prepare(
      `INSERT INTO discount_codes
         (id, code, kind, value, max_discount_amount, min_order_amount, starts_at,
          ends_at, max_uses, max_uses_per_user, used_count, is_active, category,
          product_id, occasion, created_by, created_at, updated_at, archived_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, NULL, ?, ?, ?)`
    )
    .run(
      id,
      seed.code,
      seed.kind ?? 'percent',
      seed.value ?? 10,
      seed.maxDiscountAmount ?? null,
      seed.minOrderAmount ?? 0,
      seed.startsAt ?? null,
      seed.endsAt ?? null,
      seed.maxUses ?? null,
      seed.maxUsesPerUser ?? null,
      seed.isActive === false ? 0 : 1,
      seed.category ?? null,
      seed.productId ?? null,
      seed.occasion ?? '',
      now,
      now,
      seed.archived ? now : null
    );
  return id;
}

const usedCount = (h: Harness, code: string) =>
  (h.sqlite.prepare(`SELECT used_count FROM discount_codes WHERE code = ?`).get(code) as {
    used_count: number;
  }).used_count;

const customerBody = {
  customerName: 'مشتری تست',
  customerPhone: '09170000001',
  deliveryMethod: 'city_courier',
  deliveryAddress: 'شیراز، خیابان تست، پلاک ۱',
};

async function addToCart(client: Client, productId: string, quantity = 1) {
  const res = await client.json('/api/v1/cart/items', 'POST', { productId, quantity });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res;
}

/* ------------------------------------------------------------------ */

test('admin: CRUD, permission gate, normalization, filters, audit without code text', async () => {
  const h = setup();
  const owner = await makeUser(h, 'owner');
  const manager = await makeUser(h, 'admin', ['discounts.manage']);
  const noPerm = await makeUser(h, 'admin', ['orders.manage']);
  const customer = await makeUser(h, 'customer');
  const anon = new Client(h.env);

  // Permission gate on every verb.
  for (const [client, expected] of [
    [anon, 401],
    [customer.client, 403],
    [noPerm.client, 403],
  ] as const) {
    assert.equal((await client.json('/api/v1/admin/discount-codes')).status, expected);
    assert.equal(
      (await client.json('/api/v1/admin/discount-codes', 'POST', { code: 'X1Y', kind: 'percent', value: 5 })).status,
      expected
    );
  }

  // Create with normalization: lowercase + Persian digits.
  const created = await manager.client.json('/api/v1/admin/discount-codes', 'POST', {
    code: 'yalda۱۲',
    kind: 'percent',
    value: 20,
    maxDiscountAmount: 100000,
    minOrderAmount: 500000,
    occasion: 'یلدا',
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const code = created.data.code as Record<string, unknown>;
  assert.equal(code.code, 'YALDA12');
  assert.equal(code.kind, 'percent');
  assert.equal(code.maxDiscountAmount, 100000);
  assert.equal(code.status, 'active');
  assert.equal(code.usedCount, 0);
  assert.equal(code.redemptionCount, 0);
  assert.equal(code.totalDiscountGiven, 0);
  assert.ok(code.createdByName);

  // Duplicate (any case) and bad formats.
  const dup = await owner.client.json('/api/v1/admin/discount-codes', 'POST', {
    code: 'YALDA12', kind: 'fixed', value: 1000,
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.error, 'code_taken');
  for (const bad of ['ab', 'ab!', 'a'.repeat(33), 'کدتخفیف']) {
    const res = await manager.client.json('/api/v1/admin/discount-codes', 'POST', {
      code: bad, kind: 'percent', value: 5,
    });
    assert.equal(res.status, 400, bad);
  }
  const badProduct = await manager.client.json('/api/v1/admin/discount-codes', 'POST', {
    code: 'PROD1', kind: 'percent', value: 5, productId: 'nope',
  });
  assert.equal(badProduct.status, 400);
  assert.equal(badProduct.data.error, 'product_not_found');

  // Patch + filters + archive.
  const patched = await manager.client.json(`/api/v1/admin/discount-codes/${code.id}`, 'PATCH', {
    value: 25,
    endsAt: new Date(Date.now() - 1000).toISOString(),
  });
  assert.equal(patched.status, 200);
  assert.equal((patched.data.code as Record<string, unknown>).value, 25);
  assert.equal((patched.data.code as Record<string, unknown>).status, 'expired');

  seedCode(h, { code: 'LATER1', startsAt: new Date(Date.now() + 86_400_000).toISOString() });
  seedCode(h, { code: 'FULL01', maxUses: 2 });
  h.sqlite.prepare(`UPDATE discount_codes SET used_count = 2 WHERE code = 'FULL01'`).run();
  const exhaustedList = await manager.client.json('/api/v1/admin/discount-codes?filter=exhausted');
  assert.deepEqual(
    (exhaustedList.data.codes as Array<Record<string, unknown>>).map((c) => [c.code, c.status]),
    [['FULL01', 'exhausted']]
  );
  seedCode(h, { code: 'OFF001', isActive: false });
  const active = await manager.client.json('/api/v1/admin/discount-codes?filter=active');
  const activeCodes = (active.data.codes as Array<Record<string, unknown>>).map((c) => c.code);
  assert.ok(activeCodes.includes('LATER1')); // scheduled counts as active tab
  assert.ok(!activeCodes.includes('YALDA12'));
  const expired = await manager.client.json('/api/v1/admin/discount-codes?filter=expired');
  assert.deepEqual(
    (expired.data.codes as Array<Record<string, unknown>>).map((c) => c.code),
    ['YALDA12']
  );

  const del = await manager.client.json(`/api/v1/admin/discount-codes/${code.id}`, 'DELETE');
  assert.equal(del.status, 200);
  assert.deepEqual(del.data, { ok: true });
  const inactive = await manager.client.json('/api/v1/admin/discount-codes?filter=inactive');
  const inactiveCodes = (inactive.data.codes as Array<Record<string, unknown>>).map((c) => c.code);
  assert.ok(inactiveCodes.includes('YALDA12') && inactiveCodes.includes('OFF001'));
  const patchArchived = await manager.client.json(
    `/api/v1/admin/discount-codes/${code.id}`, 'PATCH', { value: 30 }
  );
  assert.equal(patchArchived.status, 400);

  // Audit: create/update/archive recorded with before/after, never the code.
  const audits = h.sqlite
    .prepare(
      `SELECT action, metadata_json FROM audit_logs WHERE target_type = 'discount_codes' ORDER BY created_at`
    )
    .all() as Array<{ action: string; metadata_json: string }>;
  assert.deepEqual(
    audits.map((a) => a.action),
    ['DISCOUNT_CODE_CREATED', 'DISCOUNT_CODE_UPDATED', 'DISCOUNT_CODE_ARCHIVED']
  );
  for (const a of audits) assert.ok(!a.metadata_json.includes('YALDA12'), a.metadata_json);
  assert.match(audits[1].metadata_json, /"before"/);
  assert.match(audits[1].metadata_json, /"after"/);
});

test('cart evaluation: percent cap, fixed, restrictions, uniform vs precise errors', async () => {
  const h = setup();
  const customer = await makeUser(h, 'customer');
  const guest = new Client(h.env);
  seedCode(h, { code: 'CAP20', value: 20, maxDiscountAmount: 50000, occasion: 'جشن' });
  seedCode(h, { code: 'FIX30K', kind: 'fixed', value: 30000 });
  seedCode(h, { code: 'MIN500', value: 10, minOrderAmount: 500000 });
  seedCode(h, { code: 'OLD001', endsAt: new Date(Date.now() - 1000).toISOString() });
  seedCode(h, { code: 'SOON01', startsAt: new Date(Date.now() + 86_400_000).toISOString() });
  seedCode(h, { code: 'TOOLS1', value: 10, category: 'ابزار' });
  seedCode(h, { code: 'HAIR01', value: 10, category: 'مو' });
  seedCode(h, { code: 'ONLYA1', value: 10, productId: 'prod-a' });
  seedCode(h, { code: 'OFF002', isActive: false });
  seedCode(h, { code: 'ARCH01', archived: true });

  await addToCart(customer.client, 'prod-a'); // 200k, ابزار
  await addToCart(guest, 'prod-a');

  const evalAs = (client: Client, code: string, extra: Record<string, unknown> = {}) =>
    client.json('/api/v1/cart/discount-code', 'POST', { code, ...extra });

  // Percent with cap; client-supplied amounts are ignored.
  const cap = await evalAs(customer.client, 'cap20', { discountAmount: 999999, totalAmount: 1 });
  assert.equal(cap.status, 200, JSON.stringify(cap.data));
  assert.equal(cap.data.discountAmount, 40000); // 20% of 200k, under the 50k cap
  assert.equal(cap.data.subtotal, 200000);
  assert.equal(cap.data.shippingFee, 150000);
  assert.equal(cap.data.totalAmount, 310000);
  assert.equal(cap.data.occasion, 'جشن');

  const fixed = await evalAs(customer.client, 'FIX30K');
  assert.equal(fixed.data.discountAmount, 30000);
  assert.equal(fixed.data.totalAmount, 320000);

  // Category / product restriction.
  assert.equal((await evalAs(customer.client, 'TOOLS1')).data.discountAmount, 20000);
  assert.equal((await evalAs(customer.client, 'ONLYA1')).data.discountAmount, 20000);
  const notApplicable = await evalAs(customer.client, 'HAIR01');
  assert.equal(notApplicable.status, 400);
  assert.equal(notApplicable.data.error, 'discount_not_applicable');

  // Precise errors for the signed-in user (fresh user: failed attempts are
  // rate limited, so each group below stays under the cap).
  const preciseUser = await makeUser(h, 'customer');
  await addToCart(preciseUser.client, 'prod-a');
  const minRes = await evalAs(preciseUser.client, 'MIN500');
  assert.equal(minRes.data.error, 'discount_min_order');
  assert.match(String(minRes.data.message), /حداقل مبلغ سفارش/);
  assert.equal((await evalAs(preciseUser.client, 'OLD001')).data.error, 'discount_expired');
  assert.equal((await evalAs(preciseUser.client, 'SOON01')).data.error, 'discount_not_started');

  // Uniform error: nonexistent / inactive / archived are indistinguishable,
  // even for a signed-in user, and never echo the submitted code.
  const uniformUser = await makeUser(h, 'customer');
  await addToCart(uniformUser.client, 'prod-a');
  const uniforms: Array<[unknown, unknown]> = [];
  for (const code of ['NOPE99', 'OFF002', 'ARCH01', 'x!']) {
    const res = await evalAs(uniformUser.client, code);
    assert.equal(res.status, 400);
    uniforms.push([res.data.error, res.data.message]);
    assert.ok(!String(res.data.message).includes(code));
  }
  assert.ok(uniforms.every((u) => u[0] === 'discount_invalid' && u[1] === uniforms[0][1]));

  // Guests get the uniform error even for a real but expired / min-order code.
  for (const code of ['OLD001', 'MIN500', 'SOON01', 'HAIR01']) {
    const res = await evalAs(guest, code);
    assert.equal(res.status, 400, code);
    assert.equal(res.data.error, 'discount_invalid', code);
    assert.equal(res.data.message, uniforms[0][1], code);
  }
  // ...but a valid code still works for guests.
  assert.equal((await evalAs(guest, 'FIX30K')).status, 200);
});

test('checkout: server totals, free-shipping threshold pre-discount, redemption recorded', async () => {
  const h = setup();
  const customer = await makeUser(h, 'customer');
  seedCode(h, { code: 'BIG10', value: 10 });
  seedCode(h, { code: 'FIX50K', kind: 'fixed', value: 50000 });

  await addToCart(customer.client, 'prod-c'); // 1.6M -> free shipping pre-discount
  const res = await customer.client.checkout({
    ...customerBody,
    discountCode: 'big10',
    discountAmount: 1,
    totalAmount: 1,
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  assert.equal(res.data.discountAmount, 160000);
  assert.equal(res.data.discountCode, 'BIG10');
  assert.equal(res.data.totalAmount, 1440000); // shipping stayed free
  const group = h.sqlite
    .prepare(
      `SELECT subtotal_amount, shipping_fee, discount_amount, total_amount, discount_code_text
         FROM order_groups WHERE id = ?`
    )
    .get(res.data.groupId as string) as Record<string, unknown>;
  assert.deepEqual(
    [group.subtotal_amount, group.shipping_fee, group.discount_amount, group.total_amount],
    [1600000, 0, 160000, 1440000]
  );
  assert.equal(group.discount_code_text, 'BIG10');
  // Seller/platform shares are computed on the full line total (discount is
  // a platform cost, commission unchanged).
  const order = h.sqlite
    .prepare(`SELECT total_price, platform_net_share FROM store_orders WHERE order_group_id = ?`)
    .get(res.data.groupId as string) as Record<string, unknown>;
  assert.equal(order.total_price, 1600000);
  assert.equal(order.platform_net_share, 1600000);
  const redemption = h.sqlite
    .prepare(`SELECT status, discount_amount, user_key FROM discount_code_redemptions`)
    .get() as Record<string, unknown>;
  assert.equal(redemption.status, 'reserved');
  assert.equal(redemption.discount_amount, 160000);
  assert.equal(redemption.user_key, `user:${customer.id}`);
  assert.equal(usedCount(h, 'BIG10'), 1);

  // Fixed code on a small cart: discount never touches the shipping fee.
  const customer2 = await makeUser(h, 'customer');
  await addToCart(customer2.client, 'prod-a');
  const res2 = await customer2.client.checkout({ ...customerBody, discountCode: 'FIX50K' });
  assert.equal(res2.status, 201);
  assert.equal(res2.data.totalAmount, 200000 + 150000 - 50000);

  // Invalid code at checkout: no order, no stock change, no consumption.
  const customer3 = await makeUser(h, 'customer');
  await addToCart(customer3.client, 'prod-a');
  const stockBefore = (h.sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-a'`).get() as { stock_qty: number }).stock_qty;
  const bad = await customer3.client.checkout({ ...customerBody, discountCode: 'NOPE99' });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error, 'discount_invalid');
  const stockAfter = (h.sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-a'`).get() as { stock_qty: number }).stock_qty;
  assert.equal(stockAfter, stockBefore);
});

test('caps: global max uses and per-user max uses', async () => {
  const h = setup();
  seedCode(h, { code: 'ONCE01', kind: 'fixed', value: 10000, maxUses: 1 });
  seedCode(h, { code: 'PERUSR', kind: 'fixed', value: 10000, maxUsesPerUser: 1 });

  const a = await makeUser(h, 'customer');
  const b = await makeUser(h, 'customer');
  await addToCart(a.client, 'prod-a');
  assert.equal((await a.client.checkout({ ...customerBody, discountCode: 'ONCE01' })).status, 201);
  await addToCart(b.client, 'prod-a');
  const exhausted = await b.client.checkout({ ...customerBody, discountCode: 'ONCE01' });
  assert.equal(exhausted.status, 400);
  assert.equal(exhausted.data.error, 'discount_exhausted');
  assert.equal(usedCount(h, 'ONCE01'), 1);

  await addToCart(a.client, 'prod-a');
  assert.equal((await a.client.checkout({ ...customerBody, discountCode: 'PERUSR' })).status, 201);
  await addToCart(a.client, 'prod-a');
  const userLimit = await a.client.checkout({ ...customerBody, discountCode: 'PERUSR' });
  assert.equal(userLimit.status, 400);
  assert.equal(userLimit.data.error, 'discount_user_limit');
  // Another user can still use it (b's cart still holds prod-a).
  assert.equal((await b.client.checkout({ ...customerBody, customerName: 'مشتری دوم', customerPhone: '09170000099', deliveryAddress: 'تهران، خیابان دوم، پلاک ۲', discountCode: 'PERUSR' })).status, 201);
  assert.equal(usedCount(h, 'PERUSR'), 2);
});

test('concurrency: parallel checkouts cannot overshoot global or per-user caps', async () => {
  const h = setup();
  seedCode(h, { code: 'RACE01', kind: 'fixed', value: 10000, maxUses: 1 });
  seedCode(h, { code: 'RACE02', kind: 'fixed', value: 10000, maxUsesPerUser: 1 });

  const a = await makeUser(h, 'customer');
  const b = await makeUser(h, 'customer');
  const [chA, chB] = await Promise.all([
    a.client.solveBotChallenge(),
    b.client.solveBotChallenge(),
  ]);
  const body = { ...customerBody, productId: 'prod-a', quantity: 1, discountCode: 'RACE01' };
  const results = await Promise.all([
    a.client.json('/api/v1/orders/checkout', 'POST', { ...body, ...chA }),
    b.client.json('/api/v1/orders/checkout', 'POST', { ...body, ...chB }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.equal(usedCount(h, 'RACE01'), 1);
  const redemptions = h.sqlite
    .prepare(
      `SELECT COUNT(*) AS n FROM discount_code_redemptions r
         JOIN discount_codes d ON d.id = r.discount_code_id WHERE d.code = 'RACE01'`
    )
    .get() as { n: number };
  assert.equal(redemptions.n, 1);

  // Same user, per-user cap 1, two parallel direct checkouts.
  const [ch1, ch2] = await Promise.all([
    a.client.solveBotChallenge(),
    a.client.solveBotChallenge(),
  ]);
  const body2 = { ...customerBody, productId: 'prod-a', quantity: 1, discountCode: 'RACE02' };
  const results2 = await Promise.all([
    a.client.json('/api/v1/orders/checkout', 'POST', { ...body2, ...ch1 }),
    a.client.json('/api/v1/orders/checkout', 'POST', { ...body2, ...ch2 }),
  ]);
  assert.deepEqual(results2.map((r) => r.status).sort(), [201, 400]);
  assert.equal(usedCount(h, 'RACE02'), 1);
});

test('idempotency: replay returns same order, never consumes twice, paid amount frozen', async () => {
  const h = setup();
  const customer = await makeUser(h, 'customer');
  seedCode(h, { code: 'IDEM01', kind: 'fixed', value: 20000 });
  await addToCart(customer.client, 'prod-a');
  const body = { ...customerBody, discountCode: 'IDEM01', idempotencyKey: 'idem-key-1' };
  const first = await customer.client.checkout(body);
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const stockAfterFirst = (h.sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-a'`).get() as { stock_qty: number }).stock_qty;

  const replay = await customer.client.checkout(body);
  assert.equal(replay.status, 200);
  assert.equal(replay.data.groupId, first.data.groupId);
  assert.equal(replay.data.discountAmount, 20000);
  assert.equal(replay.data.discountCode, 'IDEM01');
  assert.equal(replay.data.totalAmount, first.data.totalAmount);
  assert.equal(usedCount(h, 'IDEM01'), 1);
  assert.equal(
    (h.sqlite.prepare(`SELECT stock_qty FROM products WHERE id='prod-a'`).get() as { stock_qty: number }).stock_qty,
    stockAfterFirst
  );

  // After payment, replay still returns the frozen amount and a customer
  // cancel is refused without releasing the usage.
  h.sqlite
    .prepare(`UPDATE order_groups SET payment_status = 'paid' WHERE id = ?`)
    .run(first.data.groupId as string);
  h.sqlite
    .prepare(`UPDATE store_orders SET payment_status = 'paid' WHERE order_group_id = ?`)
    .run(first.data.groupId as string);
  const replayPaid = await customer.client.checkout(body);
  assert.equal(replayPaid.data.totalAmount, first.data.totalAmount);
  assert.equal(usedCount(h, 'IDEM01'), 1);
  const orderId = (h.sqlite.prepare(`SELECT id FROM store_orders WHERE order_group_id = ?`).get(first.data.groupId as string) as { id: string }).id;
  const cancel = await customer.client.json(`/api/v1/my/orders/${orderId}/cancel`, 'POST', {});
  assert.equal(cancel.status, 409);
  assert.equal(usedCount(h, 'IDEM01'), 1);
});

test('concurrency: stock one + one-use code + double-click same key create exactly one order', async () => {
  const h = setup();
  h.sqlite.exec(`UPDATE products SET stock_qty = 1 WHERE id = 'prod-a';`);
  seedCode(h, { code: 'LAST01', kind: 'fixed', value: 10000, maxUses: 1 });
  const a = await makeUser(h, 'customer');
  const b = await makeUser(h, 'customer');
  const challenges = await Promise.all([
    a.client.solveBotChallenge(), a.client.solveBotChallenge(), b.client.solveBotChallenge(),
  ]);
  const bodyA = { ...customerBody, productId: 'prod-a', quantity: 1, discountCode: 'LAST01', idempotencyKey: 'double-click-1' };
  const bodyB = { ...customerBody, productId: 'prod-a', quantity: 1, discountCode: 'LAST01', idempotencyKey: 'other-user-1' };
  const results = await Promise.all([
    a.client.json('/api/v1/orders/checkout', 'POST', { ...bodyA, ...challenges[0] }),
    a.client.json('/api/v1/orders/checkout', 'POST', { ...bodyA, ...challenges[1] }),
    b.client.json('/api/v1/orders/checkout', 'POST', { ...bodyB, ...challenges[2] }),
  ]);
  assert.equal(results.filter((r) => r.status === 201).length, 1, JSON.stringify(results));
  assert.ok(results.every((r) => r.status < 500));
  const row = h.sqlite.prepare(`SELECT
    (SELECT stock_qty FROM products WHERE id='prod-a') stock,
    (SELECT COUNT(*) FROM store_orders) orders`).get() as { stock: number; orders: number };
  assert.deepEqual({ ...row }, { stock: 0, orders: 1 });
  assert.equal(usedCount(h, 'LAST01'), 1);
});

test('release: full-group cancel and expiry give usage back exactly once', async () => {
  const h = setup();
  seedCode(h, { code: 'BACK01', kind: 'fixed', value: 10000 });

  // Single-line cancel releases; a second cancel cannot release again.
  const a = await makeUser(h, 'customer');
  await addToCart(a.client, 'prod-a');
  const resA = await a.client.checkout({ ...customerBody, discountCode: 'BACK01' });
  assert.equal(resA.status, 201);
  assert.equal(usedCount(h, 'BACK01'), 1);
  const orderA = (h.sqlite.prepare(`SELECT id FROM store_orders WHERE order_group_id = ?`).get(resA.data.groupId as string) as { id: string }).id;
  assert.equal((await a.client.json(`/api/v1/my/orders/${orderA}/cancel`, 'POST', {})).status, 200);
  assert.equal(usedCount(h, 'BACK01'), 0);
  const redemptionA = h.sqlite
    .prepare(`SELECT status FROM discount_code_redemptions WHERE order_group_id = ?`)
    .get(resA.data.groupId as string) as { status: string };
  assert.equal(redemptionA.status, 'released');
  assert.notEqual((await a.client.json(`/api/v1/my/orders/${orderA}/cancel`, 'POST', {})).status, 200);
  assert.equal(usedCount(h, 'BACK01'), 0);

  // Multi-line: canceling one line keeps the usage; canceling the last
  // line releases it.
  const b = await makeUser(h, 'customer');
  await addToCart(b.client, 'prod-a');
  await addToCart(b.client, 'prod-b');
  const resB = await b.client.checkout({ ...customerBody, discountCode: 'BACK01' });
  assert.equal(resB.status, 201);
  assert.equal(usedCount(h, 'BACK01'), 1);
  const lines = h.sqlite
    .prepare(`SELECT id FROM store_orders WHERE order_group_id = ? ORDER BY created_at`)
    .all(resB.data.groupId as string) as Array<{ id: string }>;
  assert.equal(lines.length, 2);
  assert.equal((await b.client.json(`/api/v1/my/orders/${lines[0].id}/cancel`, 'POST', {})).status, 200);
  assert.equal(usedCount(h, 'BACK01'), 1);
  assert.equal((await b.client.json(`/api/v1/my/orders/${lines[1].id}/cancel`, 'POST', {})).status, 200);
  assert.equal(usedCount(h, 'BACK01'), 0);

  // Unpaid expiry releases; running expiry again is a no-op.
  const cUser = await makeUser(h, 'customer');
  await addToCart(cUser.client, 'prod-a');
  const resC = await cUser.client.checkout({ ...customerBody, discountCode: 'BACK01' });
  assert.equal(resC.status, 201);
  assert.equal(usedCount(h, 'BACK01'), 1);
  h.sqlite
    .prepare(`UPDATE order_groups SET payment_expires_at = ? WHERE id = ?`)
    .run(new Date(Date.now() - 1000).toISOString(), resC.data.groupId as string);
  assert.equal(await expireStalePendingOrders(h.env.DB), 1);
  assert.equal(usedCount(h, 'BACK01'), 0);
  assert.equal(await expireStalePendingOrders(h.env.DB), 0);
  assert.equal(usedCount(h, 'BACK01'), 0);

  const releaseAudits = h.sqlite
    .prepare(`SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'DISCOUNT_CODE_RELEASED'`)
    .get() as { n: number };
  assert.equal(releaseAudits.n, 3);
});

test('rate limit: failed attempts lock by user/ip, success does not count', async () => {
  const h = setup();
  seedCode(h, { code: 'GOOD01', kind: 'fixed', value: 10000 });
  const guest = new Client(h.env);
  await addToCart(guest, 'prod-a');
  for (let i = 0; i < 8; i++) {
    const res = await guest.json('/api/v1/cart/discount-code', 'POST', { code: `BAD${100 + i}` });
    assert.equal(res.status, 400);
    assert.equal(res.data.error, 'discount_invalid');
  }
  // Even a valid code is now refused for this guest/ip.
  const locked = await guest.json('/api/v1/cart/discount-code', 'POST', { code: 'GOOD01' });
  assert.equal(locked.status, 429);
  assert.equal(locked.data.error, 'rate_limited');

  // A different user on a different IP is unaffected; repeated successes
  // never lock.
  const customer = await makeUser(h, 'customer');
  await addToCart(customer.client, 'prod-a');
  for (let i = 0; i < 10; i++) {
    const res = await customer.client.json('/api/v1/cart/discount-code', 'POST', { code: 'GOOD01' });
    assert.equal(res.status, 200);
  }
});

/* ------------------------------------------------------------------ */
/* Telegram bot                                                        */
/* ------------------------------------------------------------------ */

async function webhook(h: Harness, payload: Record<string, unknown>) {
  const res = await apiApp.fetch(
    new Request('http://localhost:3000/api/v1/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret',
      },
      body: JSON.stringify({ update_id: ++updateSeq, ...payload }),
    }),
    h.env
  );
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

test('bot: apply code in cart, discounted summary and card amount, invalid-at-checkout blocked', async () => {
  const h = setup();
  h.sqlite.exec(`
    UPDATE site_settings
       SET card_to_card_enabled = 1, card_number = '6037991234567890',
           card_holder_name = 'آرایشگاه‌یار', payment_expiry_minutes = 120
     WHERE id = 'default';
  `);
  seedCode(h, { code: 'BOT10', value: 10, occasion: 'جشنواره' });
  seedCode(h, { code: 'BOTOLD', value: 10 });

  const who = { id: 555001, first_name: 'ربات', username: 'botuser' };
  const cb = (data: string, user = who) =>
    webhook(h, {
      callback_query: { id: `cb-${data}-${++updateSeq}`, from: user, message: { chat: { id: user.id, type: 'private' } }, data },
    });
  const msg = (text: string, user = who) =>
    webhook(h, { message: { from: user, chat: { id: user.id, type: 'private' }, text } });

  await msg('/start');
  await cb('cartadd:prod-a'); // 200k
  let cart = await cb('cart');
  assert.match(JSON.stringify(cart.data), /کد تخفیف/);
  const prompt = await cb('discount');
  assert.match(String(prompt.data.text), /کد تخفیف را بنویسید/);
  const applied = await msg('bot10'); // lowercase is normalized
  assert.match(String(applied.data.text), /کد تخفیف BOT10/);
  assert.match(String(applied.data.text), /۲۰٬۰۰۰/);
  assert.match(String(applied.data.text), /قابل پرداخت: ۳۳۰٬۰۰۰/);
  assert.match(JSON.stringify(applied.data), /حذف کد تخفیف/);

  const checkout = await cb('checkout');
  assert.match(String(checkout.data.text), /کد تخفیف BOT10/);
  assert.match(String(checkout.data.text), /۳۳۰٬۰۰۰/);
  await webhook(h, {
    message: { from: who, chat: { id: who.id, type: 'private' }, contact: { phone_number: '09170000001', user_id: who.id } },
  });
  await cb('prov:16');
  const ordered = await msg('شیراز، قصردشت، پلاک ۱، کد پستی ۷۱۳۴۸۱۳۴۵۶');
  assert.match(String(ordered.data.text), /سفارش شما ثبت شد/);
  assert.match(String(ordered.data.text), /کد تخفیف BOT10/);
  assert.match(String(ordered.data.text), /مبلغ دقیق: ۳۳۰٬۰۰۰ تومان/);
  const group = h.sqlite
    .prepare(`SELECT subtotal_amount, shipping_fee, discount_amount, total_amount, discount_code_text FROM order_groups`)
    .get() as Record<string, unknown>;
  assert.deepEqual(
    [group.subtotal_amount, group.shipping_fee, group.discount_amount, group.total_amount],
    [200000, 150000, 20000, 330000]
  );
  assert.equal(group.discount_code_text, 'BOT10');
  assert.equal(usedCount(h, 'BOT10'), 1);
  const redemption = h.sqlite
    .prepare(`SELECT telegram_user_id, status FROM discount_code_redemptions`)
    .get() as Record<string, unknown>;
  assert.equal(redemption.telegram_user_id, String(who.id));
  assert.equal(redemption.status, 'reserved');
  // Cart and applied code are cleared after checkout.
  assert.equal((h.sqlite.prepare(`SELECT COUNT(*) AS n FROM telegram_cart_items`).get() as { n: number }).n, 0);
  assert.equal((h.sqlite.prepare(`SELECT COUNT(*) AS n FROM telegram_cart_discounts`).get() as { n: number }).n, 0);

  // Code that expires after being applied: checkout is blocked with the
  // precise message and NO order is created until the code is removed.
  const who2 = { id: 555002, first_name: 'دوم', username: 'botuser2' };
  await msg('/start', who2);
  await cb('cartadd:prod-a', who2);
  await cb('discount', who2);
  await msg('BOTOLD', who2);
  h.sqlite
    .prepare(`UPDATE discount_codes SET ends_at = ? WHERE code = 'BOTOLD'`)
    .run(new Date(Date.now() - 1000).toISOString());
  const blocked = await cb('checkout', who2);
  assert.match(String(blocked.data.text), /به پایان رسیده/);
  assert.match(JSON.stringify(blocked.data), /حذف کد تخفیف/);
  const ordersBefore = (h.sqlite.prepare(`SELECT COUNT(*) AS n FROM order_groups`).get() as { n: number }).n;
  assert.equal(ordersBefore, 1);
  const removed = await cb('discountdel', who2);
  assert.match(String(removed.data.text), /قابل پرداخت: ۳۵۰٬۰۰۰/);
  assert.doesNotMatch(String(removed.data.text), /کد تخفیف BOTOLD/);

  // Failed-attempt rate limit in the bot (by telegram id).
  const who3 = { id: 555003, first_name: 'سوم', username: 'botuser3' };
  await msg('/start', who3);
  await cb('cartadd:prod-a', who3);
  await cb('discount', who3);
  for (let i = 0; i < 8; i++) {
    const res = await msg(`BAD${200 + i}`, who3);
    assert.match(String(res.data.text), /معتبر نیست/);
  }
  const lockedBot = await msg('BOT10', who3);
  assert.match(String(lockedBot.data.text), /تلاش‌های ناموفق زیادی/);
});
