/**
 * SEO management (مدیریت سئو): page meta, keywords, image alt text,
 * internal links, structured data, dynamic sitemap and human-approved
 * articles. Everything saved here is really applied on the public site
 * through GET /api/v1/seo/config (the SPA applies title/description/
 * keywords/robots/canonical/Open Graph/JSON-LD/image alts/footer links)
 * and GET /api/v1/seo/sitemap.xml.
 *
 * There is NO external AI model wired in (no service that could be
 * unreachable or sanctioned in Iran). The "AI assistant" is an internal
 * draft builder: it composes natural Persian drafts only from real site
 * facts read from D1 (active salons, services, products, neighborhoods)
 * plus generic, non-factual advice. It only ever creates DRAFTS and
 * suggestions; publishing always requires explicit human approval.
 */
import { newUlid, nowUtcIso, type D1DatabaseLike } from './db/client';

export const SITE_ORIGIN = 'https://arayeshgahyar.ir';
export const SEO_PERMISSION = 'seo.manage';

export interface SeoPageDefault {
  key: string;
  path: string;
  label: string;
  title: string;
  description: string;
  keywords: string;
  robots: string;
}

/** Main public pages whose meta is managed from the panel. */
export const SEO_PAGES: SeoPageDefault[] = [
  { key: 'home', path: '/', label: 'صفحه اصلی', title: 'آرایشگاه‌یار | پیدا کن • مقایسه کن • نوبت بگیر', description: 'پلتفرم معرفی آرایشگاه‌های تأییدشده، مقایسه شفاف خدمات و قیمت، نوبت‌دهی آنلاین و فروشگاه تخصصی؛ شروع از شیراز.', keywords: 'آرایشگاه شیراز، نوبت آنلاین آرایشگاه، آرایشگاه‌یار', robots: 'index, follow' },
  { key: 'salons', path: '/salons', label: 'آرایشگاه‌ها', title: 'آرایشگاه‌های شیراز | آرایشگاه‌یار', description: 'فهرست آرایشگاه‌های تأییدشده شیراز؛ مقایسه خدمات، تعرفه و امتیاز و رزرو آنلاین نوبت.', keywords: 'آرایشگاه‌های شیراز، بهترین آرایشگاه شیراز، سالن آرایشی شیراز', robots: 'index, follow' },
  { key: 'booking', path: '/booking', label: 'رزرو نوبت', title: 'رزرو آنلاین نوبت | آرایشگاه‌یار', description: 'رزرو آنلاین و رایگان نوبت آرایشگاه در شیراز با انتخاب استادکار و خدمت.', keywords: 'رزرو آنلاین نوبت آرایشگاه، نوبت‌دهی آرایشگاه شیراز', robots: 'index, follow' },
  { key: 'store', path: '/store', label: 'فروشگاه', title: 'فروشگاه تخصصی | آرایشگاه‌یار', description: 'خرید محصولات مراقبتی و تخصصی آرایشی از انبار مرکزی و سالن‌های همکار تأییدشده.', keywords: 'خرید محصولات آرایشی، فروشگاه تخصصی آرایشی شیراز', robots: 'index, follow' },
  { key: 'articles', path: '/articles', label: 'مقاله‌ها', title: 'مقاله‌ها و راهنماها | آرایشگاه‌یار', description: 'راهنماهای کاربردی انتخاب آرایشگاه، رزرو نوبت و مراقبت مو و پوست، نوشته‌شده بر اساس تجربه و واقعیت‌های آرایشگاه‌یار.', keywords: 'راهنمای انتخاب آرایشگاه، مقاله مراقبت مو', robots: 'index, follow' },
  { key: 'verified', path: '/verified', label: 'نشان تأیید', title: 'نشان تأیید آرایشگاه‌یار', description: 'نشان تأیید پلتفرم آرایشگاه‌یار چگونه و پس از چه بررسی‌هایی صادر می‌شود؟', keywords: 'نشان تأیید آرایشگاه، آرایشگاه تأییدشده', robots: 'index, follow' },
  { key: 'partner_register', path: '/partner-register', label: 'همکاری', title: 'همکاری آرایشگاه‌ها | آرایشگاه‌یار', description: 'ثبت درخواست همکاری آرایشگاه‌ها و استادکاران با پلتفرم آرایشگاه‌یار.', keywords: 'ثبت آرایشگاه، همکاری سالن آرایشی', robots: 'index, follow' },
  { key: 'about', path: '/about', label: 'درباره ما', title: 'درباره ما | آرایشگاه‌یار', description: 'آرایشگاه‌یار؛ پلتفرم معرفی آرایشگاه‌های تأییدشده، نوبت‌دهی آنلاین و فروشگاه تخصصی، شروع از شیراز.', keywords: 'درباره آرایشگاه‌یار', robots: 'index, follow' },
  { key: 'contact', path: '/contact', label: 'تماس با ما', title: 'تماس با ما | آرایشگاه‌یار', description: 'راه‌های تماس با پشتیبانی آرایشگاه‌یار و پاسخ پرسش‌های پرتکرار.', keywords: 'تماس با آرایشگاه‌یار، پشتیبانی آرایشگاه‌یار', robots: 'index, follow' },
  { key: 'complaints', path: '/complaints', label: 'شکایات', title: 'شکایات و نظرات | آرایشگاه‌یار', description: 'ثبت و پیگیری شکایت یا نظر درباره خدمات آرایشگاه‌ها و سفارش‌های فروشگاه با کد پیگیری.', keywords: 'ثبت شکایت آرایشگاه، پیگیری شکایت', robots: 'index, follow' },
  { key: 'legal', path: '/legal', label: 'قوانین', title: 'قوانین و سیاست‌ها | آرایشگاه‌یار', description: 'شرایط استفاده، حریم خصوصی، کوکی‌ها و قوانین پرداخت و مرجوعی آرایشگاه‌یار.', keywords: 'قوانین آرایشگاه‌یار، حریم خصوصی', robots: 'index, follow' },
];

export const ROBOTS_VALUES = [
  'index, follow',
  'index, nofollow',
  'noindex, follow',
  'noindex, nofollow',
] as const;

/* ------------------------------------------------------------------ */
/* Table bootstrap (migration 0024 is authoritative; this only keeps   */
/* the public config endpoint alive if code deploys before migration)  */
/* ------------------------------------------------------------------ */

const ensured = new WeakSet<object>();

export async function ensureSeoTables(db: D1DatabaseLike): Promise<void> {
  if (ensured.has(db)) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS seo_page_meta (
       page_key TEXT PRIMARY KEY, path TEXT NOT NULL, title TEXT NOT NULL,
       description TEXT NOT NULL, keywords TEXT NOT NULL DEFAULT '',
       robots TEXT NOT NULL DEFAULT 'index, follow',
       og_image TEXT NOT NULL DEFAULT '', canonical_path TEXT NOT NULL DEFAULT '',
       updated_by TEXT, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS seo_articles (
       id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
       excerpt TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
       meta_title TEXT NOT NULL DEFAULT '', meta_description TEXT NOT NULL DEFAULT '',
       keywords TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft',
       source TEXT NOT NULL DEFAULT 'human', author_id TEXT, approved_by TEXT,
       published_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS seo_image_alts (
       image_key TEXT PRIMARY KEY, alt_text TEXT NOT NULL,
       updated_by TEXT, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS seo_internal_links (
       id TEXT PRIMARY KEY, label TEXT NOT NULL, target_path TEXT NOT NULL,
       source_path TEXT NOT NULL DEFAULT '*', sort_order INTEGER NOT NULL DEFAULT 0,
       is_active INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS seo_settings (
       id TEXT PRIMARY KEY DEFAULT 'default', org_name TEXT NOT NULL DEFAULT 'آرایشگاه‌یار',
       org_description TEXT NOT NULL DEFAULT '', logo_url TEXT NOT NULL DEFAULT '',
       email TEXT NOT NULL DEFAULT '', same_as_json TEXT NOT NULL DEFAULT '[]',
       updated_by TEXT, updated_at TEXT NOT NULL DEFAULT '')`,
    `INSERT OR IGNORE INTO seo_settings (id) VALUES ('default')`,
  ];
  for (const sql of stmts) await db.prepare(sql).run();
  ensured.add(db);
}

/* ------------------------------------------------------------------ */
/* Validation helpers (server-side, authoritative)                     */
/* ------------------------------------------------------------------ */

export class SeoValidationError extends Error {
  code = 'seo_validation';
}

function cleanText(raw: unknown, max: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function normalizeKeywords(raw: unknown): string {
  const parts = String(raw ?? '')
    .split(/[,،\n]/)
    .map((p) => cleanText(p, 60))
    .filter(Boolean);
  return [...new Set(parts)].slice(0, 12).join('، ');
}

function isInternalPath(value: string): boolean {
  return /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%\/]*$/.test(value) && !value.startsWith('//');
}

function isSafeImageUrl(value: string): boolean {
  return value === '' || isInternalPath(value) || /^https:\/\/[^\s"'<>]+$/.test(value);
}

export interface PageMetaInput {
  title: string;
  description: string;
  keywords: string;
  robots: string;
  ogImage: string;
  canonicalPath: string;
  warnings: string[];
}

export function validatePageMeta(body: Record<string, unknown>): PageMetaInput {
  const title = cleanText(body.title, 90);
  const description = cleanText(body.description, 220);
  const keywords = normalizeKeywords(body.keywords);
  const robots = String(body.robots ?? 'index, follow');
  const ogImage = String(body.ogImage ?? '').trim().slice(0, 500);
  const canonicalPath = String(body.canonicalPath ?? '').trim().slice(0, 120);
  if (title.length < 5) throw new SeoValidationError('عنوان متا باید دست‌کم ۵ نویسه باشد.');
  if (description.length < 20) throw new SeoValidationError('توضیح متا باید دست‌کم ۲۰ نویسه باشد.');
  if (!(ROBOTS_VALUES as readonly string[]).includes(robots)) {
    throw new SeoValidationError('مقدار robots معتبر نیست.');
  }
  if (!isSafeImageUrl(ogImage)) throw new SeoValidationError('نشانی عکس اشتراک‌گذاری معتبر نیست.');
  if (canonicalPath && !isInternalPath(canonicalPath)) {
    throw new SeoValidationError('مسیر canonical باید یک مسیر داخلی سایت باشد.');
  }
  const warnings: string[] = [];
  if (title.length > 60) warnings.push('عنوان از ۶۰ نویسه بلندتر است و ممکن است در نتایج جست‌وجو بریده شود.');
  if (description.length < 70 || description.length > 160) {
    warnings.push('طول مناسب توضیح متا معمولاً بین ۷۰ تا ۱۶۰ نویسه است.');
  }
  if (!keywords) warnings.push('کلمه کلیدی ثبت نشده است.');
  return { title, description, keywords, robots, ogImage, canonicalPath, warnings };
}

export function slugifyArticle(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

export interface ArticleInput {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  warnings: string[];
}

export function validateArticle(body: Record<string, unknown>, forPublish: boolean): ArticleInput {
  const title = cleanText(body.title, 140);
  const slug = slugifyArticle(body.slug);
  const excerpt = cleanText(body.excerpt, 400);
  const text = String(body.body ?? '').trim().slice(0, 30000);
  const metaTitle = cleanText(body.metaTitle, 90);
  const metaDescription = cleanText(body.metaDescription, 220);
  const keywords = normalizeKeywords(body.keywords);
  if (title.length < 5) throw new SeoValidationError('عنوان مقاله باید دست‌کم ۵ نویسه باشد.');
  if (slug.length < 3) {
    throw new SeoValidationError('نامک (slug) مقاله باید با حروف انگلیسی و خط تیره، دست‌کم ۳ نویسه باشد.');
  }
  if (/<\s*\/?\s*[a-zA-Z]/.test(text) || /javascript:/i.test(text)) {
    throw new SeoValidationError('در متن مقاله کد HTML یا پیوند ناامن مجاز نیست؛ از قالب ساده (## عنوان، **پررنگ**، [متن](/مسیر)) استفاده کنید.');
  }
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const href = match[1].trim();
    if (!isInternalPath(href) && !/^https:\/\/[^\s"'<>]+$/.test(href)) {
      throw new SeoValidationError('پیوندهای داخل مقاله باید داخلی یا https باشند.');
    }
  }
  const warnings: string[] = [];
  if (text.length < 600) warnings.push('متن مقاله کوتاه است؛ برای راهنمای کامل معمولاً دست‌کم ۶۰۰ نویسه لازم است.');
  if (!excerpt) warnings.push('خلاصه مقاله خالی است.');
  if (metaDescription && (metaDescription.length < 70 || metaDescription.length > 160)) {
    warnings.push('طول مناسب توضیح متای مقاله بین ۷۰ تا ۱۶۰ نویسه است.');
  }
  // Keyword-stuffing guard: a keyword phrase repeated unnaturally often
  // blocks publication (drafts may still be saved and fixed by a human).
  for (const kw of keywords.split('،').map((k) => k.trim()).filter((k) => k.length >= 4)) {
    const occurrences = text.split(kw).length - 1;
    if (occurrences > 6) {
      const msg = `عبارت «${kw}» ${occurrences} بار در متن تکرار شده؛ متن باید طبیعی باشد و تکرار کلمه کلیدی مجاز نیست.`;
      if (forPublish) throw new SeoValidationError(msg);
      warnings.push(msg);
    }
  }
  if (forPublish && text.length < 300) {
    throw new SeoValidationError('برای انتشار، متن مقاله باید دست‌کم ۳۰۰ نویسه باشد.');
  }
  return { slug, title, excerpt, body: text, metaTitle, metaDescription, keywords, warnings };
}

export function validateInternalLink(body: Record<string, unknown>): {
  label: string; targetPath: string; sourcePath: string; sortOrder: number; isActive: boolean;
} {
  const label = cleanText(body.label, 80);
  const targetPath = String(body.targetPath ?? '').trim().slice(0, 160);
  const sourcePath = String(body.sourcePath ?? '*').trim().slice(0, 160) || '*';
  if (label.length < 2) throw new SeoValidationError('متن پیوند داخلی کوتاه است.');
  if (!isInternalPath(targetPath)) throw new SeoValidationError('مقصد پیوند داخلی باید مسیر داخلی سایت باشد.');
  if (sourcePath !== '*' && !isInternalPath(sourcePath)) {
    throw new SeoValidationError('صفحه مبدأ باید «*» (همه صفحات) یا مسیر داخلی باشد.');
  }
  const sortOrder = Math.max(-100, Math.min(1000, Math.trunc(Number(body.sortOrder) || 0)));
  return { label, targetPath, sourcePath, sortOrder, isActive: body.isActive !== false };
}

export function validateAltText(raw: unknown): string {
  const alt = cleanText(raw, 200);
  if (alt.length < 2) throw new SeoValidationError('متن جایگزین عکس باید دست‌کم ۲ نویسه باشد.');
  return alt;
}

export interface StructuredDataInput {
  orgName: string; orgDescription: string; logoUrl: string; email: string; sameAs: string[];
}

export function validateStructuredData(body: Record<string, unknown>): StructuredDataInput {
  const orgName = cleanText(body.orgName, 80) || 'آرایشگاه‌یار';
  const orgDescription = cleanText(body.orgDescription, 300);
  const logoUrl = String(body.logoUrl ?? '').trim().slice(0, 500);
  const email = String(body.email ?? '').trim().slice(0, 200);
  const sameAsRaw = Array.isArray(body.sameAs) ? body.sameAs : String(body.sameAs ?? '').split(/[\n,]/);
  const sameAs = sameAsRaw
    .map((v) => String(v).trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!isSafeImageUrl(logoUrl)) throw new SeoValidationError('نشانی لوگو معتبر نیست.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new SeoValidationError('ایمیل داده ساخت‌یافته معتبر نیست.');
  }
  for (const url of sameAs) {
    if (!/^https:\/\/[^\s"'<>]+$/.test(url)) {
      throw new SeoValidationError('پیوندهای sameAs باید نشانی https معتبر باشند.');
    }
  }
  return { orgName, orgDescription, logoUrl, email, sameAs };
}

/* ------------------------------------------------------------------ */
/* Loading / public config                                             */
/* ------------------------------------------------------------------ */

export interface SeoPageConfig extends SeoPageDefault {
  ogImage: string;
  canonicalPath: string;
  customized: boolean;
  updatedAt: string | null;
}

export async function loadPageConfigs(db: D1DatabaseLike): Promise<SeoPageConfig[]> {
  await ensureSeoTables(db);
  const rows = await db
    .prepare(`SELECT * FROM seo_page_meta`)
    .all<Record<string, unknown>>();
  const byKey = new Map(rows.results.map((r) => [String(r.page_key), r]));
  return SEO_PAGES.map((def) => {
    const row = byKey.get(def.key);
    if (!row) return { ...def, ogImage: '', canonicalPath: '', customized: false, updatedAt: null };
    return {
      ...def,
      title: String(row.title),
      description: String(row.description),
      keywords: String(row.keywords ?? ''),
      robots: String(row.robots ?? def.robots),
      ogImage: String(row.og_image ?? ''),
      canonicalPath: String(row.canonical_path ?? ''),
      customized: true,
      updatedAt: String(row.updated_at ?? '') || null,
    };
  });
}

export async function loadStructuredData(db: D1DatabaseLike): Promise<Record<string, unknown>> {
  await ensureSeoTables(db);
  const row = await db
    .prepare(`SELECT * FROM seo_settings WHERE id = 'default'`)
    .first<Record<string, unknown>>();
  let sameAs: string[] = ['https://t.me/arayeshgahyarstorebot'];
  try {
    const parsed = JSON.parse(String(row?.same_as_json ?? '[]'));
    if (Array.isArray(parsed) && parsed.length) sameAs = parsed.map(String).slice(0, 10);
  } catch { /* keep default */ }
  const orgName = String(row?.org_name || 'آرایشگاه‌یار');
  const logo = String(row?.logo_url || '').trim() || `${SITE_ORIGIN}/assets/aistudio/logo_283464ab.png`;
  const email = String(row?.email || '').trim() || 'arayeshgahyar@atomicmail.io';
  const description = String(row?.org_description || '').trim();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: orgName,
        url: `${SITE_ORIGIN}/`,
        inLanguage: 'fa-IR',
        ...(description ? { description } : {}),
        publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_ORIGIN}/#organization`,
        name: orgName,
        url: `${SITE_ORIGIN}/`,
        logo: logo.startsWith('/') ? SITE_ORIGIN + logo : logo,
        email,
        sameAs,
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email,
          availableLanguage: ['fa'],
        },
      },
    ],
  };
}

export function mapArticleRow(r: Record<string, unknown>, includeBody = true) {
  return {
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    excerpt: String(r.excerpt ?? ''),
    ...(includeBody ? { body: String(r.body ?? '') } : {}),
    metaTitle: String(r.meta_title ?? ''),
    metaDescription: String(r.meta_description ?? ''),
    keywords: String(r.keywords ?? ''),
    status: String(r.status),
    source: String(r.source ?? 'human'),
    authorId: r.author_id ? String(r.author_id) : null,
    approvedBy: r.approved_by ? String(r.approved_by) : null,
    publishedAt: r.published_at ? String(r.published_at) : null,
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export async function buildPublicSeoConfig(db: D1DatabaseLike) {
  await ensureSeoTables(db);
  const [pages, structuredData, alts, links, articles] = await Promise.all([
    loadPageConfigs(db),
    loadStructuredData(db),
    db.prepare(`SELECT image_key, alt_text FROM seo_image_alts`).all<Record<string, unknown>>(),
    db.prepare(
      `SELECT id, label, target_path, source_path, sort_order FROM seo_internal_links
       WHERE is_active = 1 ORDER BY sort_order ASC, label ASC`
    ).all<Record<string, unknown>>(),
    db.prepare(
      `SELECT id, slug, title, excerpt, meta_title, meta_description, keywords,
              status, source, published_at, created_at, updated_at
       FROM seo_articles WHERE status = 'published' ORDER BY published_at DESC`
    ).all<Record<string, unknown>>(),
  ]);
  return {
    pages: pages.map((p) => ({
      key: p.key, path: p.path, title: p.title, description: p.description,
      keywords: p.keywords, robots: p.robots, ogImage: p.ogImage,
      canonicalPath: p.canonicalPath,
    })),
    structuredData,
    imageAlts: Object.fromEntries(
      alts.results.map((r) => [String(r.image_key), String(r.alt_text)])
    ) as Record<string, string>,
    internalLinks: links.results.map((r) => ({
      id: String(r.id), label: String(r.label),
      targetPath: String(r.target_path), sourcePath: String(r.source_path),
    })),
    articles: articles.results.map((r) => mapArticleRow(r, false)),
  };
}

/* ------------------------------------------------------------------ */
/* Dynamic sitemap + index status                                      */
/* ------------------------------------------------------------------ */

function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export interface SitemapEntry { loc: string; lastmod?: string; priority: string }

export async function collectSitemapEntries(db: D1DatabaseLike): Promise<SitemapEntry[]> {
  await ensureSeoTables(db);
  const pages = await loadPageConfigs(db);
  const entries: SitemapEntry[] = pages
    .filter((p) => !p.robots.startsWith('noindex'))
    .map((p) => ({
      loc: SITE_ORIGIN + (p.canonicalPath || p.path),
      lastmod: p.updatedAt?.slice(0, 10),
      priority: p.path === '/' ? '1.0' : '0.8',
    }));
  const [articles, salons, products] = await Promise.all([
    db.prepare(`SELECT slug, updated_at FROM seo_articles WHERE status = 'published'`)
      .all<Record<string, unknown>>(),
    db.prepare(
      `SELECT slug, updated_at FROM salons
       WHERE status = 'active' AND deleted_at IS NULL AND COALESCE(is_archived, 0) = 0`
    ).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] })),
    db.prepare(`SELECT slug, updated_at FROM products WHERE is_active = 1 AND deleted_at IS NULL`)
      .all<Record<string, unknown>>(),
  ]);
  for (const a of articles.results) {
    entries.push({ loc: `${SITE_ORIGIN}/articles/${a.slug}`, lastmod: String(a.updated_at).slice(0, 10), priority: '0.7' });
  }
  for (const s of salons.results) {
    entries.push({ loc: `${SITE_ORIGIN}/salon/${encodeURIComponent(String(s.slug))}`, lastmod: String(s.updated_at ?? '').slice(0, 10) || undefined, priority: '0.8' });
  }
  for (const p of products.results) {
    entries.push({ loc: `${SITE_ORIGIN}/product/${encodeURIComponent(String(p.slug))}`, lastmod: String(p.updated_at ?? '').slice(0, 10) || undefined, priority: '0.7' });
  }
  // Dedupe by loc, keep first.
  const seen = new Set<string>();
  return entries.filter((e) => (seen.has(e.loc) ? false : (seen.add(e.loc), true)));
}

export function renderSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map((e) =>
    `  <url>\n    <loc>${xmlEscape(e.loc)}</loc>` +
    (e.lastmod ? `\n    <lastmod>${xmlEscape(e.lastmod)}</lastmod>` : '') +
    `\n    <priority>${e.priority}</priority>\n  </url>`
  ).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/* ------------------------------------------------------------------ */
/* Real site facts + internal draft builder (no external AI model)     */
/* ------------------------------------------------------------------ */

export interface SiteFacts {
  salonCount: number;
  verifiedSalonCount: number;
  productCount: number;
  serviceNames: string[];
  neighborhoods: string[];
  productCategories: string[];
  salonNames: string[];
  cityLabel: string;
}

export async function loadSiteFacts(db: D1DatabaseLike): Promise<SiteFacts> {
  const count = async (sql: string): Promise<number> => {
    try {
      const row = await db.prepare(sql).first<{ n: number }>();
      return Number(row?.n ?? 0);
    } catch { return 0; }
  };
  const names = async (sql: string): Promise<string[]> => {
    try {
      const rows = await db.prepare(sql).all<Record<string, unknown>>();
      return rows.results.map((r) => String(Object.values(r)[0] ?? '')).filter(Boolean);
    } catch { return []; }
  };
  const [salonCount, verifiedSalonCount, productCount, serviceNames, neighborhoods, productCategories, salonNames, settings] =
    await Promise.all([
      count(`SELECT COUNT(*) AS n FROM salons WHERE status = 'active' AND deleted_at IS NULL`),
      count(`SELECT COUNT(*) AS n FROM salons WHERE status = 'active' AND deleted_at IS NULL AND is_verified = 1`),
      count(`SELECT COUNT(*) AS n FROM products WHERE is_active = 1 AND deleted_at IS NULL`),
      names(`SELECT DISTINCT name FROM salon_services WHERE is_active = 1 AND deleted_at IS NULL ORDER BY name LIMIT 12`),
      names(`SELECT DISTINCT neighborhood FROM salons WHERE status = 'active' AND deleted_at IS NULL ORDER BY neighborhood LIMIT 12`),
      names(`SELECT DISTINCT category FROM products WHERE is_active = 1 AND deleted_at IS NULL ORDER BY category LIMIT 10`),
      names(`SELECT name FROM salons WHERE status = 'active' AND deleted_at IS NULL ORDER BY is_verified DESC, rating DESC LIMIT 6`),
      db.prepare(`SELECT city_label FROM site_settings WHERE id = 'default'`)
        .first<Record<string, unknown>>().catch(() => null),
    ]);
  return {
    salonCount, verifiedSalonCount, productCount, serviceNames, neighborhoods,
    productCategories, salonNames,
    cityLabel: String(settings?.city_label || 'شیراز'),
  };
}

export const AI_TOPICS = [
  { id: 'choose_salon', label: 'چطور آرایشگاه مناسب انتخاب کنیم؟', slug: 'how-to-choose-a-barbershop' },
  { id: 'booking_guide', label: 'راهنمای رزرو آنلاین نوبت آرایشگاه', slug: 'online-barbershop-booking-guide' },
  { id: 'verified_badge', label: 'نشان تأیید آرایشگاه‌یار یعنی چه؟', slug: 'verified-badge-meaning' },
  { id: 'store_guide', label: 'خرید محصولات مراقبتی از فروشگاه تخصصی', slug: 'buying-hair-care-products' },
  { id: 'neighborhoods', label: 'آرایشگاه‌های محله‌های شیراز', slug: 'shiraz-neighborhood-barbershops' },
] as const;

function faNum(n: number): string {
  return n.toLocaleString('fa-IR');
}

function joinFa(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join('، ')} و ${items[items.length - 1]}`;
}

/**
 * Compose a natural draft from real facts only. Counts/names come from
 * D1; when a fact is missing the sentence is omitted instead of invented.
 * The result is always a draft for human editing and approval.
 */
export function buildInternalDraft(topicId: string, facts: SiteFacts, customTitle?: string) {
  const topic = AI_TOPICS.find((t) => t.id === topicId) ?? AI_TOPICS[0];
  const city = facts.cityLabel;
  const title = cleanText(customTitle, 140) || topic.label;
  const salonFact = facts.salonCount > 0
    ? `در حال حاضر ${faNum(facts.salonCount)} آرایشگاه فعال${facts.verifiedSalonCount > 0 ? ` (از جمله ${faNum(facts.verifiedSalonCount)} سالن دارای نشان تأیید)` : ''} در آرایشگاه‌یار معرفی شده‌اند`
    : 'آرایشگاه‌یار در حال گسترش فهرست سالن‌های همکار خود است';
  const serviceFact = facts.serviceNames.length
    ? `از خدماتی که سالن‌های همکار ارائه می‌کنند می‌توان به ${joinFa(facts.serviceNames.slice(0, 6))} اشاره کرد`
    : '';
  const hoodFact = facts.neighborhoods.length
    ? `سالن‌ها در محله‌هایی مثل ${joinFa(facts.neighborhoods.slice(0, 5))} پراکنده‌اند و می‌توانید نزدیک‌ترین گزینه به خانه یا محل کارتان را پیدا کنید`
    : '';
  const productFact = facts.productCount > 0
    ? `در فروشگاه تخصصی هم ${faNum(facts.productCount)} محصول فعال${facts.productCategories.length ? ` در دسته‌هایی مثل ${joinFa(facts.productCategories.slice(0, 4))}` : ''} عرضه می‌شود`
    : '';

  const bodies: Record<string, string[]> = {
    choose_salon: [
      `انتخاب آرایشگاه فقط به نزدیک بودن خلاصه نمی‌شود. قیمت شفاف، نمونه‌کار واقعی، نظرات مشتریان قبلی و امکان رزرو بدون معطلی، چیزهایی است که قبل از اولین مراجعه باید بررسی کنید. ${salonFact} و برای هر سالن می‌توانید خدمات، تعرفه و امتیاز کاربران را کنار هم ببینید.`,
      `## اول مشخص کنید چه خدمتی می‌خواهید\n${serviceFact ? `${serviceFact}. ` : ''}وقتی خدمت مشخص باشد، مقایسه قیمت و مدت زمان بین سالن‌ها ساده‌تر می‌شود و در روز مراجعه غافلگیر نمی‌شوید.`,
      `## محله و مسیر را در نظر بگیرید\n${hoodFact ? `${hoodFact}. ` : ''}در صفحه [آرایشگاه‌ها](/salons) می‌توانید بر اساس محله جست‌وجو کنید و موقعیت هر سالن را روی نقشه ببینید.`,
      `## نشان تأیید و نظرات را چک کنید\nسالن‌هایی که مدارک و اطلاعاتشان بررسی شده، نشان تأیید دارند؛ جزئیات این بررسی در صفحه [نشان تأیید](/verified) آمده است. نظرات مشتریان قبلی هم تصویر واقعی‌تری از تجربه مراجعه می‌دهد.`,
      `در پایان، وقتی گزینه مناسب را پیدا کردید از صفحه [رزرو نوبت](/booking) ساعت خالی استادکار را انتخاب کنید تا بدون تماس تلفنی، نوبتتان ثبت شود.`,
    ],
    booking_guide: [
      `رزرو آنلاین نوبت یعنی قبل از حرکت از خانه بدانید چه ساعتی، پیش چه استادکاری و برای چه خدمتی می‌روید. ${salonFact} و برای هرکدام می‌توانید ساعت‌های خالی را همان لحظه ببینید.`,
      `## مراحل رزرو\n۱. از صفحه [آرایشگاه‌ها](/salons) سالن موردنظرتان را انتخاب کنید.\n۲. خدمت و استادکار را مشخص کنید${serviceFact ? `؛ ${serviceFact}` : ''}.\n۳. ساعت خالی مناسب را بردارید و رزرو را نهایی کنید.`,
      `## قبل از مراجعه\nچند دقیقه زودتر برسید و اگر مدل خاصی مدنظرتان است، عکس نمونه همراه داشته باشید. اگر برنامه‌تان عوض شد، از بخش حساب کاربری می‌توانید نوبت را مدیریت کنید تا ساعت شما برای مشتری دیگری آزاد شود.`,
      hoodFact ? `## نزدیک‌ترین سالن به شما\n${hoodFact}.` : '',
    ],
    verified_badge: [
      `نشان تأیید در آرایشگاه‌یار یک برچسب تبلیغاتی نیست؛ یعنی اطلاعات سالن، از جمله مشخصات و مدارک همکار، توسط تیم پلتفرم بررسی شده است. ${facts.verifiedSalonCount > 0 ? `هم‌اکنون ${faNum(facts.verifiedSalonCount)} سالن این نشان را دارند.` : ''}`,
      `## این نشان چه چیزی را تضمین می‌کند و چه چیزی را نه؟\nنشان تأیید یعنی هویت و اطلاعات پایه سالن بررسی شده و سالن پاسخ‌گوی نظرات و شکایات ثبت‌شده در پلتفرم است. اما سلیقه در مدل مو شخصی است؛ برای همین خواندن نظرات مشتریان و دیدن نمونه‌کارها همچنان مهم است.`,
      `جزئیات کامل فرآیند بررسی را در صفحه [نشان تأیید](/verified) بخوانید و اگر تجربه‌ای متفاوت داشتید، از صفحه [شکایات و نظرات](/complaints) با کد پیگیری ثبتش کنید تا رسیدگی شود.`,
    ],
    store_guide: [
      `خرید محصول مراقبتی وقتی نتیجه می‌دهد که با نوع مو و پوست شما جور باشد، نه فقط وقتی برند معروفی دارد. ${productFact ? `${productFact}.` : 'فروشگاه تخصصی آرایشگاه‌یار محصولات مراقبتی و تخصصی عرضه می‌کند.'}`,
      `## چطور انتخاب کنیم؟\nاول نیازتان را مشخص کنید: خشکی و وز مو، ریزش، شوره یا مراقبت بعد از رنگ. بعد مشخصات و ترکیبات محصول را در صفحه همان کالا بخوانید و اگر بین دو گزینه مردد بودید، از استادکارتان در مراجعه بعدی بپرسید کدام برای موی شما مناسب‌تر است.`,
      `همه محصولات را می‌توانید در صفحه [فروشگاه](/store) ببینید، قیمت و موجودی هر کالا همان‌جا مشخص است و سفارش از داخل سایت ثبت می‌شود.`,
    ],
    neighborhoods: [
      `در ${city} هر محله ریتم خودش را دارد و انتخاب آرایشگاه نزدیک خانه یا محل کار، رفت‌وآمد را خیلی ساده‌تر می‌کند. ${salonFact}.`,
      hoodFact ? `## محله‌هایی که سالن فعال دارند\n${hoodFact}.` : '',
      facts.salonNames.length
        ? `از سالن‌های فعال فعلی می‌توان به ${joinFa(facts.salonNames.slice(0, 4))} اشاره کرد؛ فهرست کامل و به‌روز را در صفحه [آرایشگاه‌ها](/salons) ببینید، چون با پیوستن سالن‌های جدید این فهرست تغییر می‌کند.`
        : `فهرست به‌روز سالن‌ها را در صفحه [آرایشگاه‌ها](/salons) ببینید.`,
      `برای هر سالن، خدمات، تعرفه و ساعت‌های خالی مشخص است و می‌توانید مستقیم از صفحه [رزرو نوبت](/booking) نوبت بگیرید.`,
    ],
  };

  const paragraphs = (bodies[topic.id] ?? bodies.choose_salon).filter(Boolean);
  const body = paragraphs.join('\n\n');
  const excerpt = cleanText(paragraphs[0].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), 220);
  return {
    slug: topic.slug,
    title,
    excerpt,
    body,
    metaTitle: `${title} | آرایشگاه‌یار`.slice(0, 90),
    metaDescription: excerpt.slice(0, 160),
    keywords: '',
    factsUsed: {
      salonCount: facts.salonCount,
      verifiedSalonCount: facts.verifiedSalonCount,
      productCount: facts.productCount,
      neighborhoods: facts.neighborhoods.slice(0, 5),
      services: facts.serviceNames.slice(0, 6),
    },
  };
}

/** Meta suggestion from real facts; suggestion only, never auto-saved. */
export function buildMetaSuggestion(page: SeoPageDefault, facts: SiteFacts) {
  const city = facts.cityLabel;
  const suggestions: Record<string, { title: string; description: string; keywords: string }> = {
    home: {
      title: `آرایشگاه‌یار | آرایشگاه‌های ${city} و رزرو آنلاین نوبت`,
      description: facts.salonCount > 0
        ? `${faNum(facts.salonCount)} آرایشگاه فعال در ${city} را مقایسه کنید، تعرفه و نظرات را ببینید و آنلاین نوبت بگیرید؛ همراه با فروشگاه تخصصی محصولات مراقبتی.`
        : `آرایشگاه‌های تأییدشده ${city} را مقایسه کنید، تعرفه و نظرات را ببینید و آنلاین نوبت بگیرید؛ همراه با فروشگاه تخصصی محصولات مراقبتی.`,
      keywords: `آرایشگاه ${city}، رزرو آنلاین نوبت آرایشگاه، آرایشگاه‌یار`,
    },
    salons: {
      title: `آرایشگاه‌های ${city}؛ مقایسه قیمت و رزرو نوبت | آرایشگاه‌یار`,
      description: facts.neighborhoods.length
        ? `فهرست آرایشگاه‌های فعال ${city} در محله‌هایی مثل ${joinFa(facts.neighborhoods.slice(0, 3))}؛ مقایسه خدمات، تعرفه و امتیاز و رزرو آنلاین.`
        : `فهرست آرایشگاه‌های فعال ${city}؛ مقایسه خدمات، تعرفه و امتیاز و رزرو آنلاین نوبت.`,
      keywords: `آرایشگاه‌های ${city}، بهترین آرایشگاه ${city}، سالن آرایشی ${city}`,
    },
    store: {
      title: 'فروشگاه تخصصی محصولات مراقبتی | آرایشگاه‌یار',
      description: facts.productCount > 0
        ? `${faNum(facts.productCount)} محصول مراقبتی و تخصصی${facts.productCategories.length ? ` در دسته‌های ${joinFa(facts.productCategories.slice(0, 3))}` : ''} با قیمت و موجودی شفاف؛ سفارش آنلاین از آرایشگاه‌یار.`
        : 'محصولات مراقبتی و تخصصی آرایشی با قیمت و موجودی شفاف؛ سفارش آنلاین از آرایشگاه‌یار.',
      keywords: 'خرید محصولات مراقبتی مو، فروشگاه تخصصی آرایشی',
    },
  };
  return suggestions[page.key] ?? {
    title: page.title,
    description: page.description,
    keywords: page.keywords,
  };
}

export { newUlid, nowUtcIso };
