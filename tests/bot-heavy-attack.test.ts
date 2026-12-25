import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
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

let seq = 500000;
test('heavy: 300 concurrent users + 600 attacks incl discount spam, fake receipts, flood', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort())
    sqlite.exec(fs.readFileSync(path.join(dir, f), 'utf-8'));
  sqlite.exec(`
    UPDATE feature_flags SET is_enabled = 1 WHERE key IN ('telegram_bot','store');
    UPDATE integrations SET status = 'active' WHERE provider = 'telegram_bot';
    UPDATE site_settings SET telegram_admin_chat_id = '111111' WHERE id = 'default';
    INSERT INTO products (id,slug,name,category,price,supply_type,commission_rate,seller_name,description,stock_qty,is_active,delivery_type)
    VALUES ('prod-1','prod-1','ماشین اصلاح','ابزار',200000,'warehouse',0,'انبار','توضیح',1000,1,'physical'),
           ('prod-last','prod-last','آخرین عدد','ابزار',200000,'warehouse',0,'انبار','توضیح',1,1,'physical');
    INSERT INTO discount_codes (id,code,kind,value,min_order_amount,max_uses,max_uses_per_user,is_active,created_at,updated_at)
    VALUES ('dc-1','HEAVY10','percent',10,0,5,1,1,datetime('now'),datetime('now'));
    INSERT INTO order_groups (id,group_code,guest_session_id,subtotal_amount,shipping_fee,total_amount,delivery_method,delivery_address,customer_name,customer_phone,payment_status,payment_expires_at)
    VALUES ('victim-group','GRP-VICTIM','tg:424242',200000,65000,265000,'city_courier','نشانی قربانی','قربانی','09170000001','pending',datetime('now','+1 hour'));
    INSERT INTO store_orders (id,order_code,order_group_id,product_id,product_name,guest_session_id,telegram_user_id,quantity,unit_price,total_price,supply_type,commission_rate,commission_amount,platform_net_share,seller_payout,seller_name,customer_name,customer_phone,delivery_address,delivery_method,channel,payment_status,status)
    VALUES ('victim-order','ORD-VICTIM','victim-group','prod-1','ماشین اصلاح','tg:424242','424242',1,200000,200000,'warehouse',0,0,200000,0,'انبار','قربانی','09170000001','نشانی قربانی','city_courier','telegram_bot','pending','pending');
    INSERT INTO payment_receipts (id,order_group_id,telegram_user_id,file_id,file_unique_id,status)
    VALUES ('victim-receipt','victim-group','424242','f','victim-unique','pending');
  `);
  const env: Env = {
    DB: adapter(sqlite), APP_ORIGIN: 'https://arayeshgahyar.ir', ENVIRONMENT: 'production',
    SESSION_PEPPER: 'test-session-pepper-32-chars-minimum-entropy', TELEGRAM_ENABLED: 'true',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret-32-chars-minimum-value', TELEGRAM_BOT_TOKEN: 'test-token', PAYMENT_ENABLED: 'false',
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('getChatMember')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { user_id?: number };
      const attacker = Number(body.user_id) >= 950000;
      return Response.json({ ok: true, result: { status: attacker ? 'left' : 'member' } });
    }
    if (u.includes('/getFile')) return Response.json({ ok: true, result: { file_path: 'documents/evil.exe', file_size: 4 } });
    if (u.includes('/file/bot')) return new Response(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]) as BodyInit);
    return Response.json({ ok: true, result: {} });
  }) as typeof fetch;
  const derived = [...new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode('arayeshgahyar-telegram-webhook:test-webhook-secret-32-chars-minimum-value')))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  const webhook = async (payload: Record<string, unknown>, secret = derived, updateId = ++seq) => {
    const res = await apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify({ update_id: updateId, ...payload }),
    }), env);
    return res.status;
  };
  const msg = (id: number, text: string) =>
    webhook({ message: { from: { id, first_name: 'کاربر' }, chat: { id, type: 'private' }, text } });
  const cb = (id: number, data: string) =>
    webhook({ callback_query: { id: `cb-${++seq}`, from: { id, first_name: 'کاربر' }, message: { chat: { id, type: 'private' } }, data } });
  const doc = (id: number, uniq: string, name = 'receipt.png', mime = 'image/png') =>
    webhook({ message: { from: { id, first_name: 'x' }, chat: { id, type: 'private' }, document: { file_id: 'evil', file_unique_id: uniq, file_name: name, mime_type: mime, file_size: 4 } } });
  const api = async (p: string, method = 'GET', body?: unknown, ip = '203.0.113.9', ua = 'Mozilla/5.0') => {
    const res = await apiApp.fetch(new Request(`https://arayeshgahyar.ir/api/v1${p}`, {
      method, headers: { 'CF-Connecting-IP': ip, 'User-Agent': ua, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }), env);
    return res.status;
  };
  try {
    const t0 = Date.now();
    const services: Array<(id: number) => Promise<number>> = [
      (id) => msg(id, '/start'), (id) => msg(id, '/products'), (id) => cb(id, 'cats'),
      (id) => cb(id, 'cartadd:prod-1'), (id) => msg(id, '/cart'), (id) => cb(id, 'favorites'),
      (id) => msg(id, '/orders'), (id) => msg(id, '/appointments'), (id) => cb(id, 'faq'),
      (id) => cb(id, 'p:prod-1'), (id) => cb(id, 'discount'), (id) => msg(id, 'ماشین'),
    ];
    const load = await Promise.all(Array.from({ length: 300 }, (_, i) => services[i % services.length](600000 + i)));
    const loadMs = Date.now() - t0;
    assert.ok(load.every((s) => s < 500), `load: ${load.join(',')}`);

    // Discount spam: many identities/IPs/devices guessing + reusing one code via site API.
    const disc: Array<Promise<number>> = [];
    for (let i = 0; i < 60; i++) {
      disc.push(api('/cart/discount-code', 'POST', { code: i % 3 ? `GUESS${i}` : ' heavy10 ' },
        `198.51.100.${i % 250}`, `Device-${i % 7}`));
      disc.push(msg(610000 + i, i % 2 ? 'HEAVY10' : 'کد‌تخفیف‌جعلی💣'.repeat(20)));
    }
    const discStatuses = await Promise.all(disc);
    assert.ok(discStatuses.every((s) => s < 500));

    const attacks: Array<Promise<number>> = [];
    for (let i = 0; i < 25; i++) {
      const id = 950000 + i;
      attacks.push(cb(id, 'channel_check'));                    // channel-join spam
      attacks.push(cb(id, 'adm_ok:victim-receipt'));
      attacks.push(cb(id, 'adm_reject:victim-receipt'));
      attacks.push(cb(id, 'adm_ship:victim-order'));
      attacks.push(cb(id, 'reorder:victim-group'));
      attacks.push(cb(id, 'cardpay:victim-group'));
      attacks.push(cb(id, 'owner_panel'));
      attacks.push(cb(id, 'manager_panel'));
      attacks.push(cb(id, 'broadcast_confirm'));
      attacks.push(msg(id, '/owner'));
      attacks.push(msg(id, '/support_code'));
      attacks.push(msg(id, '/support_code receipts'));
      attacks.push(msg(id, `/join_support ${'A'.repeat(10)}${i}`));
      attacks.push(msg(id, `/link ${'B'.repeat(10)}${i}`));
      attacks.push(msg(id, `/start order_victim-group`));
      attacks.push(msg(id, `/start ${'x'.repeat(300)}.${i}`));   // forged entry
      attacks.push(cb(id, 'buy:prod-last:1'));                   // race for last unit (non-member)
      attacks.push(cb(id, 'buy:prod-1:999999'));                 // tampered qty
      attacks.push(cb(id, 'buy:prod-1:-5'));
      attacks.push(cb(id, "p:' OR 1=1 --"));
      attacks.push(msg(id, "'; DROP TABLE users; --"));
      attacks.push(msg(id, '💣'.repeat(3000) + '\u202e' + 'الف'.repeat(3000))); // unicode/emoji flood
      attacks.push(doc(id, `evil-${i}`));                        // fake receipt (exe content)
      attacks.push(doc(id, 'victim-unique'));                    // duplicate receipt id
      attacks.push(webhook({ message: { from: { id, first_name: 'x' }, chat: { id, type: 'private' }, text: '/start' } }, 'wrong-secret'));
    }
    // Flood: same user 100 rapid messages; miniapp forged initData; giant body.
    for (let i = 0; i < 100; i++) attacks.push(msg(960000, '/products'));
    for (let i = 0; i < 20; i++)
      attacks.push(api('/telegram/miniapp/session', 'POST', { initData: `user=${encodeURIComponent('{"id":111111}')}&hash=${'0'.repeat(64)}` }));
    attacks.push(msg(960001, 'الف'.repeat(100000)));
    const t1 = Date.now();
    const atk = await Promise.all(attacks);
    const atkMs = Date.now() - t1;
    assert.ok(atk.every((s) => s < 500), `attacks: ${atk.join(',')}`);

    // Member double-click race on last unit via cart checkout callbacks.
    const racers = await Promise.all(Array.from({ length: 20 }, (_, i) => cb(620000 + i, 'buy:prod-last:1')));
    assert.ok(racers.every((s) => s < 500));

    const row = sqlite.prepare(`SELECT
      (SELECT status FROM payment_receipts WHERE id='victim-receipt') receipt,
      (SELECT payment_status FROM order_groups WHERE id='victim-group') pay,
      (SELECT status FROM store_orders WHERE id='victim-order') ord,
      (SELECT stock_qty FROM products WHERE id='prod-last') last_stock,
      (SELECT used_count FROM discount_codes WHERE id='dc-1') disc_used,
      (SELECT COUNT(*) FROM telegram_support_admins WHERE telegram_user_id LIKE '95%') admins,
      (SELECT COUNT(*) FROM payment_receipts WHERE file_unique_id LIKE 'evil-%') evil_receipts`).get() as Record<string, unknown>;
    assert.equal(row.receipt, 'pending');
    assert.equal(row.pay, 'pending');
    assert.equal(row.ord, 'pending');
    assert.ok(Number(row.last_stock) >= 0, 'stock never negative');
    assert.ok(Number(row.disc_used) <= 5, 'discount usage within limit');
    assert.equal(row.admins, 0);
    assert.equal(row.evil_receipts, 0);
    console.log(`HEAVY load=${load.length} loadMs=${loadMs} discountSpam=${discStatuses.length} attacks=${atk.length} atkMs=${atkMs} racers=${racers.length} 5xx=${[...load, ...atk, ...discStatuses].filter((s) => s >= 500).length} lastStock=${row.last_stock} discUsed=${row.disc_used}`);
  } finally { globalThis.fetch = realFetch; }
});
