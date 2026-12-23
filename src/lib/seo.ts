/**
 * Public SEO config client: fetches GET /api/v1/seo/config once and lets
 * App (meta/JSON-LD/image alts) and Layout (footer internal links) apply
 * what the owner / executive admin saved in the SEO panel. On failure the
 * static defaults in index.html / App.tsx stay in place.
 */

export interface SeoPageConfig {
  key: string;
  path: string;
  title: string;
  description: string;
  keywords: string;
  robots: string;
  ogImage: string;
  canonicalPath: string;
}

export interface SeoArticleSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  status: string;
  source: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SeoInternalLink {
  id: string;
  label: string;
  targetPath: string;
  sourcePath: string;
}

export interface PublicSeoConfig {
  pages: SeoPageConfig[];
  structuredData: Record<string, unknown>;
  imageAlts: Record<string, string>;
  internalLinks: SeoInternalLink[];
  articles: SeoArticleSummary[];
}

let cached: Promise<PublicSeoConfig | null> | null = null;

export function getSeoConfig(): Promise<PublicSeoConfig | null> {
  if (!cached) {
    cached = fetch('/api/v1/seo/config', { credentials: 'include' })
      .then(async (res) => (res.ok ? ((await res.json()) as PublicSeoConfig) : null))
      .catch(() => null);
  }
  return cached;
}

/** Apply saved alt overrides to images already on the page (and future ones). */
export function applyImageAlts(imageAlts: Record<string, string>): () => void {
  const entries = Object.entries(imageAlts).filter(([key, alt]) => key && alt);
  if (entries.length === 0) return () => undefined;
  const apply = (root: ParentNode) => {
    root.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      const hit = entries.find(([key]) => src.includes(key));
      if (hit && img.getAttribute('alt') !== hit[1]) img.setAttribute('alt', hit[1]);
    });
  };
  apply(document);
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      m.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) apply(node);
      });
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
