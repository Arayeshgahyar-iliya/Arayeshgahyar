/**
 * SEO routes: public config/sitemap/articles + admin panel API.
 * Admin access: owner always; admins only with the separate `seo.manage`
 * permission (the executive-manager preset includes it, ordinary admins
 * do not). Every mutation is audit-logged. Articles publish only with
 * explicit human confirmation in the request body.
 */
import { Hono } from 'hono';
import { newUlid, nowUtcIso } from '../db/client';
import {
  AI_TOPICS,
  SEO_PAGES,
  SEO_PERMISSION,
  SITE_ORIGIN,
  SeoValidationError,
  buildInternalDraft,
  buildMetaSuggestion,
  buildPublicSeoConfig,
  collectSitemapEntries,
  ensureSeoTables,
  loadPageConfigs,
  loadSiteFacts,
  loadStructuredData,
  mapArticleRow,
  renderSitemapXml,
  validateAltText,
  validateArticle,
  validateInternalLink,
  validatePageMeta,
  validateStructuredData,
} from '../seo';
import { checkRateLimit, readJsonBody, requirePermission, writeAuditLog } from '../security';
import type { AppContext, AppVariables, Env } from '../types';
import type { AdminRouter } from './admin/shared';

function validationError(c: AppContext, err: unknown) {
  if (err instanceof SeoValidationError) {
    return c.json({ error: err.code, message: err.message }, 400);
  }
  throw err;
}

async function audit(
  c: AppContext,
  action: string,
  targetType: string,
  targetId: string | null,
  metadata: Record<string, unknown> = {}
) {
  const actor = c.get('authUser')!;
  await writeAuditLog(c, {
    actorUserId: actor.id,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    metadata,
  });
}

/* ------------------------------------------------------------------ */
/* Public                                                              */
/* ------------------------------------------------------------------ */

export function buildPublicSeoRoutes(): Hono<{ Bindings: Env; Variables: AppVariables }> {
  const router = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  // Applied by the SPA on every page (meta/JSON-LD/alts/footer links).
  router.get('/config', async (c: AppContext) => {
    const config = await buildPublicSeoConfig(c.env.DB);
    return c.json(config, 200, { 'Cache-Control': 'public, max-age=60' });
  });

  router.get('/sitemap.xml', async (c: AppContext) => {
    const entries = await collectSitemapEntries(c.env.DB);
    return c.body(renderSitemapXml(entries), 200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    });
  });

  router.get('/articles', async (c: AppContext) => {
    await ensureSeoTables(c.env.DB);
    const rows = await c.env.DB.prepare(
      `SELECT id, slug, title, excerpt, meta_title, meta_description, keywords,
              status, source, published_at, created_at, updated_at
       FROM seo_articles WHERE status = 'published' ORDER BY published_at DESC`
    ).all<Record<string, unknown>>();
    return c.json({ articles: rows.results.map((r) => mapArticleRow(r, false)) });
  });

  router.get('/articles/:slug', async (c: AppContext) => {
    await ensureSeoTables(c.env.DB);
    const row = await c.env.DB.prepare(
      `SELECT * FROM seo_articles WHERE slug = ? AND status = 'published'`
    )
      .bind(c.req.param('slug') ?? '')
      .first<Record<string, unknown>>();
    if (!row) return c.json({ error: 'not_found', message: 'این مقاله پیدا نشد.' }, 404);
    return c.json({ article: mapArticleRow(row) });
  });

  return router;
}

/* ------------------------------------------------------------------ */
/* Admin (owner / seo.manage)                                          */
/* ------------------------------------------------------------------ */

export function registerAdminSeoRoutes(router: AdminRouter): void {
  const guard = requirePermission(SEO_PERMISSION);

  router.get('/seo/overview', guard, async (c: AppContext) => {
    const db = c.env.DB;
    await ensureSeoTables(db);
    const [pages, structuredData, settingsRow, articles, links, alts, sitemapEntries, facts] =
      await Promise.all([
        loadPageConfigs(db),
        loadStructuredData(db),
        db.prepare(`SELECT * FROM seo_settings WHERE id = 'default'`).first<Record<string, unknown>>(),
        db.prepare(`SELECT * FROM seo_articles ORDER BY updated_at DESC LIMIT 200`)
          .all<Record<string, unknown>>(),
        db.prepare(`SELECT * FROM seo_internal_links ORDER BY sort_order ASC, label ASC`)
          .all<Record<string, unknown>>(),
        db.prepare(`SELECT image_key, alt_text, updated_at FROM seo_image_alts`)
          .all<Record<string, unknown>>(),
        collectSitemapEntries(db),
        loadSiteFacts(db),
      ]);

    // Images that really exist on the site, with current + suggested alt.
    const altOverrides = new Map(alts.results.map((r) => [String(r.image_key), String(r.alt_text)]));
    const imageRows: { imageKey: string; alt: string; suggestedAlt: string; context: string }[] = [];
    const pushImage = (key: unknown, alt: unknown, suggested: string, context: string) => {
      const imageKey = String(key ?? '').trim();
      if (!imageKey || imageRows.some((i) => i.imageKey === imageKey)) return;
      imageRows.push({
        imageKey,
        alt: altOverrides.get(imageKey) ?? String(alt ?? ''),
        suggestedAlt: suggested,
        context,
      });
    };
    const [salonImgs, productImgs] = await Promise.all([
      db.prepare(
        `SELECT s.name, s.neighborhood, s.cover_image_key, g.image_key, g.alt_text
         FROM salons s LEFT JOIN salon_gallery g
           ON g.salon_id = s.id AND g.deleted_at IS NULL
         WHERE s.status = 'active' AND s.deleted_at IS NULL LIMIT 200`
      ).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] })),
      db.prepare(
        `SELECT p.name, p.category, p.cover_image_key, g.image_key, g.alt_text
         FROM products p LEFT JOIN product_gallery g
           ON g.product_id = p.id AND g.deleted_at IS NULL
         WHERE p.is_active = 1 AND p.deleted_at IS NULL LIMIT 200`
      ).all<Record<string, unknown>>().catch(() => ({ results: [] as Record<string, unknown>[] })),
    ]);
    for (const r of salonImgs.results) {
      const suggested = `${r.name} در محله ${r.neighborhood} شیراز`;
      pushImage(r.cover_image_key, '', suggested, `عکس اصلی ${r.name}`);
      if (r.image_key) pushImage(r.image_key, r.alt_text, suggested, `گالری ${r.name}`);
    }
    for (const r of productImgs.results) {
      const suggested = `${r.name} — ${r.category}`;
      pushImage(r.cover_image_key, '', suggested, `عکس اصلی ${r.name}`);
      if (r.image_key) pushImage(r.image_key, r.alt_text, suggested, `گالری ${r.name}`);
    }
    for (const [imageKey, alt] of altOverrides) {
      pushImage(imageKey, alt, alt, 'متن جایگزین دستی');
    }

    const indexablePages = pages.filter((p) => !p.robots.startsWith('noindex')).length;
    let sameAs: string[] = [];
    try {
      const parsed = JSON.parse(String(settingsRow?.same_as_json ?? '[]'));
      if (Array.isArray(parsed)) sameAs = parsed.map(String);
    } catch { /* empty */ }

    return c.json({
      pages,
      articles: articles.results.map((r) => mapArticleRow(r)),
      internalLinks: links.results.map((r) => ({
        id: String(r.id), label: String(r.label), targetPath: String(r.target_path),
        sourcePath: String(r.source_path), sortOrder: Number(r.sort_order ?? 0),
        isActive: Number(r.is_active) === 1, updatedAt: String(r.updated_at ?? ''),
      })),
      images: imageRows.slice(0, 200),
      structuredData: {
        orgName: String(settingsRow?.org_name || 'آرایشگاه‌یار'),
        orgDescription: String(settingsRow?.org_description || ''),
        logoUrl: String(settingsRow?.logo_url || ''),
        email: String(settingsRow?.email || ''),
        sameAs,
        preview: structuredData,
      },
      indexStatus: {
        sitemapUrl: `${SITE_ORIGIN}/api/v1/seo/sitemap.xml`,
        staticSitemapUrl: `${SITE_ORIGIN}/sitemap.xml`,
        sitemapEntryCount: sitemapEntries.length,
        indexablePages,
        noindexPages: pages.length - indexablePages,
        publishedArticles: articles.results.filter((a) => a.status === 'published').length,
        draftArticles: articles.results.filter((a) => a.status === 'draft').length,
        activeSalons: facts.salonCount,
        activeProducts: facts.productCount,
        // Honest: no Google Search Console connection exists.
        searchConsoleConnected: false,
      },
      aiTopics: AI_TOPICS,
      aiNote:
        'دستیار داخلی است و مدل خارجی ندارد: پیش‌نویس را فقط از داده واقعی سایت (سالن‌ها، خدمات، محصولات و محله‌های فعال) می‌سازد و هیچ‌وقت خودش منتشر نمی‌کند.',
    });
  });

  router.put('/seo/pages/:key', guard, async (c: AppContext) => {
    const def = SEO_PAGES.find((p) => p.key === c.req.param('key'));
    if (!def) return c.json({ error: 'not_found', message: 'این صفحه در فهرست سئو نیست.' }, 404);
    const body = (await readJsonBody(c)) ?? {};
    try {
      const input = validatePageMeta(body);
      const actor = c.get('authUser')!;
      await ensureSeoTables(c.env.DB);
      await c.env.DB.prepare(
        `INSERT INTO seo_page_meta
           (page_key, path, title, description, keywords, robots, og_image, canonical_path, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(page_key) DO UPDATE SET
           title = excluded.title, description = excluded.description,
           keywords = excluded.keywords, robots = excluded.robots,
           og_image = excluded.og_image, canonical_path = excluded.canonical_path,
           updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      )
        .bind(def.key, def.path, input.title, input.description, input.keywords, input.robots,
          input.ogImage, input.canonicalPath, actor.id, nowUtcIso())
        .run();
      await audit(c, 'SEO_PAGE_META_UPDATED', 'seo_page_meta', def.key, {
        path: def.path, robots: input.robots,
      });
      const pages = await loadPageConfigs(c.env.DB);
      return c.json({ ok: true, page: pages.find((p) => p.key === def.key), warnings: input.warnings });
    } catch (err) {
      return validationError(c, err);
    }
  });

  router.delete('/seo/pages/:key', guard, async (c: AppContext) => {
    const def = SEO_PAGES.find((p) => p.key === c.req.param('key'));
    if (!def) return c.json({ error: 'not_found' }, 404);
    await ensureSeoTables(c.env.DB);
    await c.env.DB.prepare(`DELETE FROM seo_page_meta WHERE page_key = ?`).bind(def.key).run();
    await audit(c, 'SEO_PAGE_META_RESET', 'seo_page_meta', def.key, { path: def.path });
    const pages = await loadPageConfigs(c.env.DB);
    return c.json({ ok: true, page: pages.find((p) => p.key === def.key) });
  });

  router.put('/seo/structured-data', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    try {
      const input = validateStructuredData(body);
      const actor = c.get('authUser')!;
      await ensureSeoTables(c.env.DB);
      await c.env.DB.prepare(
        `INSERT INTO seo_settings (id, org_name, org_description, logo_url, email, same_as_json, updated_by, updated_at)
         VALUES ('default', ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET org_name = excluded.org_name,
           org_description = excluded.org_description, logo_url = excluded.logo_url,
           email = excluded.email, same_as_json = excluded.same_as_json,
           updated_by = excluded.updated_by, updated_at = excluded.updated_at`
      )
        .bind(input.orgName, input.orgDescription, input.logoUrl, input.email,
          JSON.stringify(input.sameAs), actor.id, nowUtcIso())
        .run();
      await audit(c, 'SEO_STRUCTURED_DATA_UPDATED', 'seo_settings', 'default');
      return c.json({ ok: true, preview: await loadStructuredData(c.env.DB) });
    } catch (err) {
      return validationError(c, err);
    }
  });

  router.put('/seo/image-alts', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    try {
      const imageKey = String(body.imageKey ?? '').trim().slice(0, 500);
      if (!imageKey || /[<>"]/.test(imageKey)) {
        throw new SeoValidationError('کلید عکس معتبر نیست.');
      }
      const alt = validateAltText(body.altText);
      const actor = c.get('authUser')!;
      await ensureSeoTables(c.env.DB);
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO seo_image_alts (image_key, alt_text, updated_by, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(image_key) DO UPDATE SET alt_text = excluded.alt_text,
             updated_by = excluded.updated_by, updated_at = excluded.updated_at`
        ).bind(imageKey, alt, actor.id, nowUtcIso()),
        // Really apply to gallery rows too, not only the override table.
        c.env.DB.prepare(`UPDATE salon_gallery SET alt_text = ? WHERE image_key = ?`).bind(alt, imageKey),
        c.env.DB.prepare(`UPDATE product_gallery SET alt_text = ? WHERE image_key = ?`).bind(alt, imageKey),
      ]);
      await audit(c, 'SEO_IMAGE_ALT_UPDATED', 'seo_image_alts', imageKey);
      return c.json({ ok: true, imageKey, altText: alt });
    } catch (err) {
      return validationError(c, err);
    }
  });

  router.post('/seo/internal-links', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    try {
      const input = validateInternalLink(body);
      const actor = c.get('authUser')!;
      const id = newUlid();
      await ensureSeoTables(c.env.DB);
      await c.env.DB.prepare(
        `INSERT INTO seo_internal_links
           (id, label, target_path, source_path, sort_order, is_active, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(id, input.label, input.targetPath, input.sourcePath, input.sortOrder,
          input.isActive ? 1 : 0, actor.id, nowUtcIso())
        .run();
      await audit(c, 'SEO_INTERNAL_LINK_CREATED', 'seo_internal_links', id, {
        targetPath: input.targetPath, sourcePath: input.sourcePath,
      });
      return c.json({ ok: true, id }, 201);
    } catch (err) {
      return validationError(c, err);
    }
  });

  router.put('/seo/internal-links/:id', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    try {
      const input = validateInternalLink(body);
      const actor = c.get('authUser')!;
      await ensureSeoTables(c.env.DB);
      const res = await c.env.DB.prepare(
        `UPDATE seo_internal_links SET label = ?, target_path = ?, source_path = ?,
           sort_order = ?, is_active = ?, updated_by = ?, updated_at = ? WHERE id = ?`
      )
        .bind(input.label, input.targetPath, input.sourcePath, input.sortOrder,
          input.isActive ? 1 : 0, actor.id, nowUtcIso(), c.req.param('id') ?? '')
        .run();
      if (!res.meta.changes) return c.json({ error: 'not_found' }, 404);
      await audit(c, 'SEO_INTERNAL_LINK_UPDATED', 'seo_internal_links', c.req.param('id') ?? null);
      return c.json({ ok: true });
    } catch (err) {
      return validationError(c, err);
    }
  });

  router.delete('/seo/internal-links/:id', guard, async (c: AppContext) => {
    await ensureSeoTables(c.env.DB);
    const res = await c.env.DB.prepare(`DELETE FROM seo_internal_links WHERE id = ?`)
      .bind(c.req.param('id') ?? '')
      .run();
    if (!res.meta.changes) return c.json({ error: 'not_found' }, 404);
    await audit(c, 'SEO_INTERNAL_LINK_DELETED', 'seo_internal_links', c.req.param('id') ?? null);
    return c.json({ ok: true });
  });

  /* ------------------------------ articles ------------------------------ */

  router.post('/seo/articles', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    try {
      // Creation always lands as a draft, whatever the client asks for.
      const input = validateArticle(body, false);
      const actor = c.get('authUser')!;
      await ensureSeoTables(c.env.DB);
      const dup = await c.env.DB.prepare(`SELECT id FROM seo_articles WHERE slug = ?`)
        .bind(input.slug).first();
      if (dup) throw new SeoValidationError('مقاله‌ای با این نامک وجود دارد؛ نامک دیگری انتخاب کنید.');
      const id = newUlid();
      const now = nowUtcIso();
      await c.env.DB.prepare(
        `INSERT INTO seo_articles
           (id, slug, title, excerpt, body, meta_title, meta_description, keywords,
            status, source, author_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'human', ?, ?, ?)`
      )
        .bind(id, input.slug, input.title, input.excerpt, input.body, input.metaTitle,
          input.metaDescription, input.keywords, actor.id, now, now)
        .run();
      await audit(c, 'SEO_ARTICLE_DRAFT_CREATED', 'seo_articles', id, { slug: input.slug });
      const row = await c.env.DB.prepare(`SELECT * FROM seo_articles WHERE id = ?`).bind(id)
        .first<Record<string, unknown>>();
      return c.json({ ok: true, article: mapArticleRow(row!), warnings: input.warnings }, 201);
    } catch (err) {
      return validationError(c, err);
    }
  });

  router.put('/seo/articles/:id', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    try {
      const input = validateArticle(body, false);
      await ensureSeoTables(c.env.DB);
      const existing = await c.env.DB.prepare(`SELECT * FROM seo_articles WHERE id = ?`)
        .bind(c.req.param('id') ?? '').first<Record<string, unknown>>();
      if (!existing) return c.json({ error: 'not_found' }, 404);
      const dup = await c.env.DB.prepare(`SELECT id FROM seo_articles WHERE slug = ? AND id != ?`)
        .bind(input.slug, String(existing.id)).first();
      if (dup) throw new SeoValidationError('مقاله‌ای با این نامک وجود دارد؛ نامک دیگری انتخاب کنید.');
      await c.env.DB.prepare(
        `UPDATE seo_articles SET slug = ?, title = ?, excerpt = ?, body = ?,
           meta_title = ?, meta_description = ?, keywords = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(input.slug, input.title, input.excerpt, input.body, input.metaTitle,
          input.metaDescription, input.keywords, nowUtcIso(), String(existing.id))
        .run();
      await audit(c, 'SEO_ARTICLE_UPDATED', 'seo_articles', String(existing.id), {
        slug: input.slug, status: String(existing.status),
      });
      const row = await c.env.DB.prepare(`SELECT * FROM seo_articles WHERE id = ?`)
        .bind(String(existing.id)).first<Record<string, unknown>>();
      return c.json({ ok: true, article: mapArticleRow(row!), warnings: input.warnings });
    } catch (err) {
      return validationError(c, err);
    }
  });

  // Publication is a separate, explicit human act: both flags must be set
  // by the panel after the human read/edited the text. The AI draft
  // builder can never call this (it only creates drafts).
  router.post('/seo/articles/:id/publish', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    if (body.confirm !== true || body.humanReviewed !== true) {
      return c.json(
        {
          error: 'human_approval_required',
          message: 'انتشار فقط با تأیید انسان ممکن است: متن را بخوانید، ویرایش کنید و تأیید انتشار را بزنید.',
        },
        400
      );
    }
    await ensureSeoTables(c.env.DB);
    const existing = await c.env.DB.prepare(`SELECT * FROM seo_articles WHERE id = ?`)
      .bind(c.req.param('id') ?? '').first<Record<string, unknown>>();
    if (!existing) return c.json({ error: 'not_found' }, 404);
    try {
      validateArticle(
        {
          slug: existing.slug, title: existing.title, excerpt: existing.excerpt,
          body: existing.body, metaTitle: existing.meta_title,
          metaDescription: existing.meta_description, keywords: existing.keywords,
        },
        true
      );
    } catch (err) {
      return validationError(c, err);
    }
    const actor = c.get('authUser')!;
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `UPDATE seo_articles SET status = 'published', approved_by = ?,
         published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`
    )
      .bind(actor.id, now, now, String(existing.id))
      .run();
    await audit(c, 'SEO_ARTICLE_PUBLISHED', 'seo_articles', String(existing.id), {
      slug: String(existing.slug), source: String(existing.source),
    });
    const row = await c.env.DB.prepare(`SELECT * FROM seo_articles WHERE id = ?`)
      .bind(String(existing.id)).first<Record<string, unknown>>();
    return c.json({ ok: true, article: mapArticleRow(row!) });
  });

  router.post('/seo/articles/:id/unpublish', guard, async (c: AppContext) => {
    await ensureSeoTables(c.env.DB);
    const res = await c.env.DB.prepare(
      `UPDATE seo_articles SET status = 'draft', updated_at = ? WHERE id = ?`
    )
      .bind(nowUtcIso(), c.req.param('id') ?? '')
      .run();
    if (!res.meta.changes) return c.json({ error: 'not_found' }, 404);
    await audit(c, 'SEO_ARTICLE_UNPUBLISHED', 'seo_articles', c.req.param('id') ?? null);
    return c.json({ ok: true });
  });

  router.delete('/seo/articles/:id', guard, async (c: AppContext) => {
    await ensureSeoTables(c.env.DB);
    const res = await c.env.DB.prepare(
      `UPDATE seo_articles SET status = 'archived', updated_at = ? WHERE id = ? AND status != 'archived'`
    )
      .bind(nowUtcIso(), c.req.param('id') ?? '')
      .run();
    if (!res.meta.changes) return c.json({ error: 'not_found' }, 404);
    await audit(c, 'SEO_ARTICLE_ARCHIVED', 'seo_articles', c.req.param('id') ?? null);
    return c.json({ ok: true });
  });

  /* --------------------------- internal AI ------------------------------ */

  router.post('/seo/ai/draft', guard, async (c: AppContext) => {
    const actor = c.get('authUser')!;
    const allowed = await checkRateLimit(c, 'seo_ai_draft', actor.id, 20, 3600);
    if (!allowed) {
      return c.json({ error: 'rate_limited', message: 'سقف ساخت پیش‌نویس در این ساعت پر شده است.' }, 429);
    }
    const body = (await readJsonBody(c)) ?? {};
    const topicId = String(body.topic ?? 'choose_salon');
    if (!AI_TOPICS.some((t) => t.id === topicId)) {
      return c.json({ error: 'seo_validation', message: 'موضوع پیش‌نویس معتبر نیست.' }, 400);
    }
    await ensureSeoTables(c.env.DB);
    const facts = await loadSiteFacts(c.env.DB);
    const draft = buildInternalDraft(topicId, facts, String(body.title ?? ''));
    // Unique slug: append a suffix instead of overwriting an article.
    let slug: string = draft.slug;
    for (let i = 2; ; i++) {
      const dup = await c.env.DB.prepare(`SELECT id FROM seo_articles WHERE slug = ?`).bind(slug).first();
      if (!dup) break;
      slug = `${draft.slug}-${i}`;
    }
    const id = newUlid();
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO seo_articles
         (id, slug, title, excerpt, body, meta_title, meta_description, keywords,
          status, source, author_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'internal_ai', ?, ?, ?)`
    )
      .bind(id, slug, draft.title, draft.excerpt, draft.body, draft.metaTitle,
        draft.metaDescription, draft.keywords, actor.id, now, now)
      .run();
    await audit(c, 'SEO_AI_DRAFT_CREATED', 'seo_articles', id, { topic: topicId, slug });
    const row = await c.env.DB.prepare(`SELECT * FROM seo_articles WHERE id = ?`).bind(id)
      .first<Record<string, unknown>>();
    return c.json(
      {
        ok: true,
        article: mapArticleRow(row!),
        factsUsed: draft.factsUsed,
        note: 'پیش‌نویس داخلی بر اساس داده واقعی سایت ساخته شد و منتشر نشده است؛ قبل از انتشار حتماً بخوانید و ویرایش کنید.',
      },
      201
    );
  });

  router.post('/seo/ai/suggest-meta', guard, async (c: AppContext) => {
    const body = (await readJsonBody(c)) ?? {};
    const def = SEO_PAGES.find((p) => p.key === String(body.pageKey ?? ''));
    if (!def) return c.json({ error: 'not_found', message: 'این صفحه در فهرست سئو نیست.' }, 404);
    const facts = await loadSiteFacts(c.env.DB);
    await audit(c, 'SEO_AI_META_SUGGESTED', 'seo_page_meta', def.key);
    return c.json({
      ok: true,
      suggestion: buildMetaSuggestion(def, facts),
      note: 'فقط پیشنهاد است و ذخیره نشده؛ اگر پسندیدید در فرم بگذارید و خودتان ذخیره کنید.',
    });
  });
}
