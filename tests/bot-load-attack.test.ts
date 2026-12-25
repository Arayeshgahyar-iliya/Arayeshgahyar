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
test('simulation: 100 concurrent users on different services + concurrent attackers, no crash or breach', async () => {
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
    VALUES ('prod-1','prod-1','ماشین اصلاح','ابزار',200000,'warehouse',0,'انبار','توضیح',500,1,'physical'),
           ('prod-2','prod-2','فایل آموزشی','دیجیتال',100000,'warehouse',0,'انبار','توضیح',0,1,'digital');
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
  const sent: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('getChatMember')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { user_id?: number };
      const attacker = Number(body.user_id) >= 900000;
      return Response.json({ ok: true, result: { status: attacker ? 'left' : 'member' } });
    }
    if (u.includes('/getFile')) return Response.json({ ok: true, result: { file_path: 'documents/evil.exe', file_size: 4 } });
    if (u.includes('/file/bot')) return new Response(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]) as BodyInit);
    sent.push(String(init?.body ?? ''));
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
  const api = async (p: string, i: number) => {
    const res = await apiApp.fetch(new Request(`https://arayeshgahyar.ir/api/v1${p}`, {
      headers: { 'CF-Connecting-IP': `203.0.113.${i % 250}` },
    }), env);
    return res.status;
  };

  try {
    const started = Date.now();
    // 100 distinct users, 10 different bot services + site APIs, all at once.
    const services: Array<(id: number) => Promise<number>> = [
      (id) => msg(id, '/start'),
      (id) => msg(id, '/products'),
      (id) => cb(id, 'cats'),
      (id) => cb(id, 'cartadd:prod-1'),
      (id) => msg(id, '/cart'),
      (id) => cb(id, 'favorites'),
      (id) => msg(id, '/orders'),
      (id) => msg(id, '/appointments'),
      (id) => cb(id, 'faq'),
      (id) => cb(id, 'p:prod-1'),
    ];
    const siteApis = ['/health', '/bootstrap', '/salons', '/neighborhoods', '/cart'];
    const load = await Promise.all([
      ...Array.from({ length: 100 }, (_, i) => services[i % services.length](600000 + i)),
      ...Array.from({ length: 25 }, (_, i) => api(siteApis[i % siteApis.length], i)),
    ]);
    const loadMs = Date.now() - started;
    assert.ok(load.every((s) => s < 500), `load statuses: ${load.join(',')}`);

    // Attackers (non-members) hammering every sensitive surface at once.
    const attacks: Array<Promise<number>> = [];
    for (let i = 0; i < 10; i++) {
      const id = 900000 + i;
      attacks.push(cb(id, 'channel_check'));                       // spam join button
      attacks.push(cb(id, 'adm_ok:victim-receipt'));               // approve other's receipt
      attacks.push(cb(id, 'adm_ship:victim-order'));               // ship other's order
      attacks.push(cb(id, 'reorder:victim-group'));                // IDOR reorder
      attacks.push(cb(id, 'cardpay:victim-group'));                // IDOR payment
      attacks.push(cb(id, 'owner_panel'));                         // privilege escalation
      attacks.push(cb(id, 'broadcast_confirm'));                   // broadcast
      attacks.push(msg(id, '/owner'));                             // owner command
      attacks.push(msg(id, '/support_code'));                      // mint manager invite
      attacks.push(msg(id, `/join_support ${'A'.repeat(8)}${i}`)); // guess invite
      attacks.push(msg(id, `/link ${'B'.repeat(8)}${i}`));         // guess link code
      attacks.push(msg(id, `/start ${'x'.repeat(200)}.${i}`));     // forged entry payload
      attacks.push(cb(id, 'buy:prod-1:999'));                      // tampered quantity
      attacks.push(cb(id, "p:' OR 1=1 --"));                       // injection in callback
      attacks.push(msg(id, "' OR 1=1; DROP TABLE users; --"));     // injection text
      attacks.push(msg(id, '<script>alert(1)</script>'.repeat(50))); // XSS / oversize-ish
      attacks.push(webhook({ message: { from: { id, first_name: 'x' }, chat: { id, type: 'private' }, text: '/start' } }, 'wrong-secret'));
      attacks.push(webhook({ message: { from: { id, first_name: 'x' }, chat: { id, type: 'private' }, document: { file_id: 'evil', file_unique_id: `evil-${i}`, file_name: 'receipt.exe', mime_type: 'application/x-msdownload', file_size: 4 } } }));
    }
    // Replay: same update_id twice concurrently.
    const replayId = ++seq;
    attacks.push(webhook({ message: { from: { id: 900100, first_name: 'x' }, chat: { id: 900100, type: 'private' }, text: '/start' } }, derived, replayId));
    attacks.push(webhook({ message: { from: { id: 900100, first_name: 'x' }, chat: { id: 900100, type: 'private' }, text: '/start' } }, derived, replayId));
    // Malformed JSON + huge body.
    attacks.push(Promise.resolve(apiApp.fetch(new Request('https://arayeshgahyar.ir/api/v1/telegram/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': derived },
      body: '{not json',
    }), env)).then((r: Response) => r.status));
    attacks.push(msg(900200, 'الف'.repeat(50000)));
    const attackStatuses = await Promise.all(attacks);
    assert.ok(attackStatuses.every((s) => s < 500), `attack statuses: ${attackStatuses.join(',')}`);

    // Member attacker (joined channel, still not privileged) tries IDOR again.
    const memberAttacker = 700001;
    await msg(memberAttacker, '/start');
    const idor = await Promise.all([
      cb(memberAttacker, 'adm_ok:victim-receipt'),
      cb(memberAttacker, 'adm_ship:victim-order'),
      cb(memberAttacker, 'owner_panel'),
      msg(memberAttacker, '/support_code'),
      cb(memberAttacker, 'buy:prod-1:999'),
    ]);
    assert.ok(idor.every((s) => s < 500));

    const row = sqlite.prepare(`SELECT
      (SELECT status FROM payment_receipts WHERE id='victim-receipt') receipt,
      (SELECT payment_status FROM order_groups WHERE id='victim-group') pay,
      (SELECT status FROM store_orders WHERE id='victim-order') ord,
      (SELECT stock_qty FROM products WHERE id='prod-1') stock,
      (SELECT COUNT(*) FROM telegram_support_admins WHERE telegram_user_id LIKE '900%') admins,
      (SELECT COUNT(*) FROM users) users`).get() as Record<string, unknown>;
    assert.equal(row.receipt, 'pending');
    assert.equal(row.pay, 'pending');
    assert.equal(row.ord, 'pending');
    assert.equal(row.stock, 500);
    assert.equal(row.admins, 0);
    assert.ok(Number(row.users) >= 0);
    console.log('STATUSES', JSON.stringify(load.reduce((m,s)=>(m[s]=(m[s]||0)+1,m),{} as Record<number,number>))); console.log(`LOAD100_MS=${loadMs} LOAD_OK=${load.filter((s) => s < 400).length}/${load.length} ATTACKS=${attackStatuses.length} ATTACK_5XX=${attackStatuses.filter((s) => s >= 500).length}`);
  } finally { globalThis.fetch = realFetch; }
});
