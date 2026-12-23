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
import type { Env } from '../api/src/types';

/**
 * SEO panel (مدیریت سئو): owner + executive admin (seo.manage) access,
 * ordinary admin rejected, meta saved and really applied via the public
 * config + dynamic sitemap, internal-AI draft stays unpublished until a
 * human explicitly approves, audit log entries, server validation.
 * Harness pattern follows tests/discount-codes.test.ts.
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
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0),
        },
      };
    },
  });
  return {
    prepare: (query: string) => wrap(query),
    async batch<T = Record<string, unknown>>(statements: D1PreparedStatementLike[]) {
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        const results: D1QueryResult<T>[] = [];
        for (const s of statements) results.push((await s.run()) as unknown as D1QueryResult<T>);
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

interface Harness { sqlite: DatabaseSync; env: Env }

function setup(): Harness {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const dir = path.resolve(process.cwd(), 'migrations');
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(fs.readFileSync(path.join(dir, file), 'utf-8'));
  }
  sqlite.exec(`
    INSERT INTO salons
      (id, slug, name, short_label, neighborhood, address, lat, lng, base_price,
       hours_label, cover_image_key, is_verified, status)
    VALUES
      ('salon-1', 'salon-one', 'آرایشگاه تست', 'تست', 'قصرالدشت', 'شیراز', 29.6, 52.5,
       200000, '۹ تا ۲۱', 'salon-cover.jpg', 1, 'active');
    INSERT INTO salon_services (id, salon_id, code, name, duration_mins, price)
    VALUES ('svc-1', 'salon-1', 'cut', 'اصلاح مو', 30, 200000);
    INSERT INTO salon_gallery (id, salon_id, image_key, alt_text)
    VALUES ('gal-1', 'salon-1', 'salon-gallery.jpg', '');
    INSERT INTO products
      (id, slug, name, category, price, supply_type, commission_rate, seller_salon_id,
       seller_name, description, stock_qty, is_active)
    VALUES
      ('prod-1', 'prod-one', 'شامپو تست', 'مراقبت مو', 300000, 'warehouse', 0, NULL,
       'انبار مرکزی', 'توضیح', 10, 1);
  `);
  const env: Env = {
    DB: createD1Adapter(sqlite),
    APP_ORIGIN: 'http://localhost:3000',
    ENVIRONMENT: 'development',
    SESSION_PEPPER: PEPPER,
    PAYMENT_ENABLED: 'false',
  };
  return { sqlite, env };
}

class Client {
  private cookies = new Map<string, string>();
  readonly ip: string;
  constructor(private env: Env, sessionToken?: string) {
    this.ip = `127.0.2.${++ipSeq}`;
    if (sessionToken) this.cookies.set('session', sessionToken);
  }
  async raw(pathname: string, method = 'GET', body?: unknown) {
    const headers = new Headers({ Origin: 'http://localhost:3000', 'CF-Connecting-IP': this.ip });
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
    return { status: res.status, text: await res.text(), headers: res.headers };
  }
  async json(pathname: string, method = 'GET', body?: unknown) {
    const { status, text } = await this.raw(pathname, method, body);
    let data: Record<string, unknown> = {};
    try { data = text ? (JSON.parse(text) as Record<string, unknown>) : {}; }
    catch { data = { raw: text }; }
    return { status, data };
  }
}

async function makeUser(
  h: Harness,
  role: 'owner' | 'admin' | 'customer',
  permissions: string[] = []
): Promise<{ id: string; client: Client }> {
  const n = ++userSeq;
  const id = `seo-user-${n}`;
  h.sqlite
    .prepare(`INSERT INTO users (id, email, password_hash, full_name, role, phone)
              VALUES (?, ?, 'x', ?, ?, ?)`)
    .run(id, `seo${n}@test.local`, `کاربر ${n}`, role, `0917111${String(1000 + n)}`);
  for (const permission of permissions) {
    h.sqlite.prepare(`INSERT INTO admin_permissions (user_id, permission) VALUES (?, ?)`)
      .run(id, permission);
  }
  const token = `tok-${n}-${crypto.randomBytes(12).toString('hex')}`;
  const hash = await hashSessionToken(token, PEPPER);
  h.sqlite
    .prepare(`INSERT INTO sessions (id, user_id, token_hash, role, totp_verified, expires_at, last_seen_at)
              VALUES (?, ?, ?, ?, 0, ?, ?)`)
    .run(`seo-sess-${n}`, id, hash, role,
      new Date(Date.now() + 86_400_000).toISOString(), new Date().toISOString());
  return { id, client: new Client(h.env, token) };
}

test('seo: owner and executive admin (seo.manage) allowed, ordinary admin/customer/anon rejected', async () => {
  const h = setup();
  const owner = await makeUser(h, 'owner');
  const executive = await makeUser(h, 'admin', ['seo.manage', 'reports.view']);
  const ordinary = await makeUser(h, 'admin', ['orders.manage', 'settings.manage']);
  const customer = await makeUser(h, 'customer');
  const anon = new Client(h.env);

  assert.equal((await owner.client.json('/api/v1/admin/seo/overview')).status, 200);
  assert.equal((await executive.client.json('/api/v1/admin/seo/overview')).status, 200);
  assert.equal((await ordinary.client.json('/api/v1/admin/seo/overview')).status, 403);
  assert.equal((await customer.client.json('/api/v1/admin/seo/overview')).status, 403);
  assert.equal((await anon.json('/api/v1/admin/seo/overview')).status, 401);

  // Ordinary admin cannot mutate either.
  const denied = await ordinary.client.json('/api/v1/admin/seo/pages/home', 'PUT', {
    title: 'عنوان تست معتبر', description: 'توضیح تست به اندازه کافی بلند برای اعتبارسنجی سرور است.',
  });
  assert.equal(denied.status, 403);
});

test('seo: saved meta is applied on the public config and dynamic sitemap; audit logged', async () => {
  const h = setup();
  const executive = await makeUser(h, 'admin', ['seo.manage']);
  const pub = new Client(h.env);

  const saved = await executive.client.json('/api/v1/admin/seo/pages/salons', 'PUT', {
    title: 'آرایشگاه‌های شیراز؛ مقایسه و رزرو | آرایشگاه‌یار',
    description: 'فهرست آرایشگاه‌های فعال شیراز با تعرفه شفاف، نظرات مشتریان و رزرو آنلاین نوبت در چند دقیقه.',
    keywords: 'آرایشگاه شیراز، رزرو نوبت، آرایشگاه شیراز',
    robots: 'index, follow',
    ogImage: '/assets/aistudio/logo_283464ab.png',
    canonicalPath: '',
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));

  const config = await pub.json('/api/v1/seo/config');
  assert.equal(config.status, 200);
  const pages = config.data.pages as Record<string, unknown>[];
  const salons = pages.find((p) => p.path === '/salons')!;
  assert.equal(salons.title, 'آرایشگاه‌های شیراز؛ مقایسه و رزرو | آرایشگاه‌یار');
  assert.equal(salons.keywords, 'آرایشگاه شیراز، رزرو نوبت'); // deduped server-side
  assert.ok(config.data.structuredData);

  const sitemap = await pub.raw('/api/v1/seo/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.headers.get('content-type') ?? '', /application\/xml/);
  assert.ok(sitemap.text.includes('https://arayeshgahyar.ir/salons'));
  assert.ok(sitemap.text.includes('https://arayeshgahyar.ir/salon/salon-one'));
  assert.ok(sitemap.text.includes('https://arayeshgahyar.ir/product/prod-one'));

  // noindex really removes the page from the sitemap.
  const noindex = await executive.client.json('/api/v1/admin/seo/pages/complaints', 'PUT', {
    title: 'شکایات و نظرات | آرایشگاه‌یار',
    description: 'ثبت و پیگیری شکایت یا نظر درباره خدمات آرایشگاه‌ها و سفارش‌های فروشگاه با کد پیگیری.',
    keywords: '', robots: 'noindex, follow', ogImage: '', canonicalPath: '',
  });
  assert.equal(noindex.status, 200);
  const sitemap2 = await pub.raw('/api/v1/seo/sitemap.xml');
  assert.ok(!sitemap2.text.includes('https://arayeshgahyar.ir/complaints'));

  // Server validation rejects junk.
  const bad = await executive.client.json('/api/v1/admin/seo/pages/home', 'PUT', {
    title: 'کوتاه', description: 'کم', robots: 'index, follow',
  });
  assert.equal(bad.status, 400);
  const badRobots = await executive.client.json('/api/v1/admin/seo/pages/home', 'PUT', {
    title: 'عنوان معتبر برای تست', description: 'توضیح معتبر و به اندازه کافی بلند برای تست اعتبارسنجی.',
    robots: 'index, follow; evil',
  });
  assert.equal(badRobots.status, 400);

  const audits = h.sqlite
    .prepare(`SELECT action FROM audit_logs WHERE action LIKE 'SEO_%'`)
    .all() as { action: string }[];
  assert.ok(audits.some((a) => a.action === 'SEO_PAGE_META_UPDATED'));
});

test('seo: image alt and internal link are applied publicly', async () => {
  const h = setup();
  const owner = await makeUser(h, 'owner');
  const pub = new Client(h.env);

  const alt = await owner.client.json('/api/v1/admin/seo/image-alts', 'PUT', {
    imageKey: 'salon-gallery.jpg',
    altText: 'فضای داخلی آرایشگاه تست در قصرالدشت شیراز',
  });
  assert.equal(alt.status, 200, JSON.stringify(alt.data));
  const gallery = h.sqlite
    .prepare(`SELECT alt_text FROM salon_gallery WHERE image_key = 'salon-gallery.jpg'`)
    .get() as { alt_text: string };
  assert.equal(gallery.alt_text, 'فضای داخلی آرایشگاه تست در قصرالدشت شیراز');

  const link = await owner.client.json('/api/v1/admin/seo/internal-links', 'POST', {
    label: 'رزرو آنلاین نوبت', targetPath: '/booking', sourcePath: '/salons', isActive: true,
  });
  assert.equal(link.status, 201, JSON.stringify(link.data));
  const badLink = await owner.client.json('/api/v1/admin/seo/internal-links', 'POST', {
    label: 'پیوند خارجی', targetPath: 'https://example.com/spam', sourcePath: '*',
  });
  assert.equal(badLink.status, 400);

  const config = await pub.json('/api/v1/seo/config');
  const alts = config.data.imageAlts as Record<string, string>;
  assert.equal(alts['salon-gallery.jpg'], 'فضای داخلی آرایشگاه تست در قصرالدشت شیراز');
  const links = config.data.internalLinks as Record<string, unknown>[];
  assert.ok(links.some((l) => l.targetPath === '/booking' && l.sourcePath === '/salons'));
});

test('seo: AI draft is unpublished until explicit human approval; human article flow works', async () => {
  const h = setup();
  const executive = await makeUser(h, 'admin', ['seo.manage']);
  const pub = new Client(h.env);

  const draftRes = await executive.client.json('/api/v1/admin/seo/ai/draft', 'POST', {
    topic: 'choose_salon',
  });
  assert.equal(draftRes.status, 201, JSON.stringify(draftRes.data));
  const draft = draftRes.data.article as Record<string, unknown>;
  assert.equal(draft.status, 'draft');
  assert.equal(draft.source, 'internal_ai');
  // Grounded in real data: the seeded salon count appears, no invented claims.
  assert.ok(String(draft.body).includes('۱ آرایشگاه فعال'), String(draft.body));

  // Not public, not in sitemap.
  assert.equal((await pub.json(`/api/v1/seo/articles/${draft.slug}`)).status, 404);
  const list = await pub.json('/api/v1/seo/articles');
  assert.equal((list.data.articles as unknown[]).length, 0);
  const sitemap = await pub.raw('/api/v1/seo/sitemap.xml');
  assert.ok(!sitemap.text.includes(`/articles/${draft.slug}`));

  // Publish without human approval is refused.
  const noApproval = await executive.client.json(
    `/api/v1/admin/seo/articles/${draft.id}/publish`, 'POST', {}
  );
  assert.equal(noApproval.status, 400);
  assert.equal(noApproval.data.error, 'human_approval_required');
  const halfApproval = await executive.client.json(
    `/api/v1/admin/seo/articles/${draft.id}/publish`, 'POST', { confirm: true }
  );
  assert.equal(halfApproval.status, 400);

  // Human edits, then approves explicitly.
  const edited = await executive.client.json(`/api/v1/admin/seo/articles/${draft.id}`, 'PUT', {
    slug: draft.slug,
    title: draft.title,
    excerpt: draft.excerpt,
    body: `${draft.body}\n\nاین پاراگراف را انسان بعد از خواندن متن اضافه کرده است تا از درستی آن مطمئن باشد.`,
    metaTitle: draft.metaTitle,
    metaDescription: draft.metaDescription,
    keywords: 'انتخاب آرایشگاه',
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  const published = await executive.client.json(
    `/api/v1/admin/seo/articles/${draft.id}/publish`, 'POST',
    { confirm: true, humanReviewed: true }
  );
  assert.equal(published.status, 200, JSON.stringify(published.data));
  const article = published.data.article as Record<string, unknown>;
  assert.equal(article.status, 'published');
  assert.ok(article.approvedBy);
  assert.ok(article.publishedAt);

  const publicArticle = await pub.json(`/api/v1/seo/articles/${draft.slug}`);
  assert.equal(publicArticle.status, 200);
  const sitemap2 = await pub.raw('/api/v1/seo/sitemap.xml');
  assert.ok(sitemap2.text.includes(`/articles/${draft.slug}`));

  const audits = h.sqlite
    .prepare(`SELECT action FROM audit_logs WHERE action LIKE 'SEO_%'`)
    .all() as { action: string }[];
  for (const action of ['SEO_AI_DRAFT_CREATED', 'SEO_ARTICLE_UPDATED', 'SEO_ARTICLE_PUBLISHED']) {
    assert.ok(audits.some((a) => a.action === action), action);
  }

  // Keyword stuffing blocks publication.
  const stuffed = await executive.client.json('/api/v1/admin/seo/articles', 'POST', {
    slug: 'stuffed-article',
    title: 'مقاله پرتکرار تستی',
    excerpt: 'خلاصه',
    body: `${'آرایشگاه شیراز '.repeat(30)}${'متن طبیعی برای رسیدن به حداقل طول مقاله و بررسی نگهبان تکرار کلمه کلیدی در سرور. '.repeat(6)}`,
    metaTitle: '', metaDescription: '', keywords: 'آرایشگاه شیراز',
    status: 'published', // client cannot force publication
  });
  assert.equal(stuffed.status, 201);
  assert.equal((stuffed.data.article as Record<string, unknown>).status, 'draft');
  const stuffedPublish = await executive.client.json(
    `/api/v1/admin/seo/articles/${(stuffed.data.article as Record<string, unknown>).id}/publish`,
    'POST', { confirm: true, humanReviewed: true }
  );
  assert.equal(stuffedPublish.status, 400);
});
