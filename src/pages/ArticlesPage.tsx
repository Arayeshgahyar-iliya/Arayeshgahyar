import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { ArticlesIcon } from '../components/ArticlesIcon';
import { EmptyState, LoadingState } from '../components/ui';
import { apiFetch, formatJalaliDate } from '../lib/api';
import { ROUTES } from '../lib/routes';
import type { SeoArticleSummary } from '../lib/seo';

interface ArticleDetail extends SeoArticleSummary {
  body: string;
}

/**
 * Published SEO articles (مقاله‌ها). Only human-approved articles are
 * served by the API; drafts never reach this page. Body uses a tiny
 * safe markup: ## headings, **bold**, [text](/internal-path), lists
 * with «۱.»/«-». Raw HTML is rejected server-side and never rendered.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] && match[2]) {
      parts.push(
        match[2].startsWith('/') ? (
          <Link key={`${keyPrefix}-${i++}`} to={match[2]} className="text-primary hover:underline">
            {match[1]}
          </Link>
        ) : (
          <a
            key={`${keyPrefix}-${i++}`}
            href={match[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            {match[1]}
          </a>
        )
      );
    } else if (match[3]) {
      parts.push(<strong key={`${keyPrefix}-${i++}`}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function ArticleBody({ body }: { body: string }) {
  const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      {blocks.map((block, idx) => {
        if (block.startsWith('## ')) {
          const [heading, ...rest] = block.split('\n');
          return (
            <React.Fragment key={idx}>
              <h2 className="font-headline text-headline-sm text-pearl mt-2">
                {renderInline(heading.slice(3), `h-${idx}`)}
              </h2>
              {rest.length > 0 && (
                <p className="font-body text-body-lg text-on-surface leading-loose">
                  {renderInline(rest.join(' '), `p-${idx}`)}
                </p>
              )}
            </React.Fragment>
          );
        }
        const lines = block.split('\n').filter(Boolean);
        const isList = lines.length > 1 && lines.every((l) => /^([۰-۹0-9]+[.．)]|-)\s/.test(l.trim()));
        if (isList) {
          return (
            <ul key={idx} className="flex flex-col gap-1.5 pr-5 list-disc">
              {lines.map((line, li) => (
                <li key={li} className="font-body text-body-lg text-on-surface leading-loose">
                  {renderInline(line.replace(/^([۰-۹0-9]+[.．)]|-)\s*/, ''), `li-${idx}-${li}`)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="font-body text-body-lg text-on-surface leading-loose">
            {renderInline(block.replace(/\n/g, ' '), `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

export function ArticlesPage() {
  const [articles, setArticles] = useState<SeoArticleSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    apiFetch<{ articles: SeoArticleSummary[] }>('/api/v1/seo/articles')
      .then((d) => alive && setArticles(d.articles))
      .catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, []);
  return (
    <Layout>
      <main id="main-content" className="w-full max-w-4xl mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-6 sm:py-10 flex flex-col gap-6">
        <header>
          <h1 className="font-headline text-headline-md sm:text-headline-lg text-pearl flex items-center gap-3"><span className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-primary/14 border border-primary/35 text-primary"><ArticlesIcon className="w-7 h-7" /></span>مقاله‌ها و راهنماها</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-2">
            راهنماهای کاربردی انتخاب آرایشگاه، رزرو نوبت و مراقبت مو و پوست.
          </p>
        </header>
        {articles === null && !failed && <LoadingState label="در حال بارگذاری مقاله‌ها…" />}
        {failed && <EmptyState title="بارگذاری مقاله‌ها انجام نشد" description="لطفاً کمی بعد دوباره تلاش کنید." />}
        {articles !== null && articles.length === 0 && (
          <EmptyState title="هنوز مقاله‌ای منتشر نشده است" description="به‌زودی راهنماهای کاربردی اینجا منتشر می‌شود." />
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {(articles ?? []).map((a) => (
            <article key={a.id} className="ay-card p-4 sm:p-5 flex flex-col gap-2 min-w-0">
              <h2 className="font-title text-title-md text-pearl">
                <Link to={`/articles/${a.slug}`} className="hover:text-primary">{a.title}</Link>
              </h2>
              {a.excerpt && (
                <p className="font-body text-body-md text-on-surface-variant leading-relaxed">{a.excerpt}</p>
              )}
              <span className="font-label text-label-sm text-on-surface-variant">
                {a.publishedAt ? formatJalaliDate(a.publishedAt) : ''}
              </span>
              <Link to={`/articles/${a.slug}`} className="font-label text-label-md text-primary hover:underline">
                خواندن مقاله
              </Link>
            </article>
          ))}
        </div>
      </main>
    </Layout>
  );
}

export function ArticleDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  useEffect(() => {
    let alive = true;
    setState('loading');
    apiFetch<{ article: ArticleDetail }>(`/api/v1/seo/articles/${encodeURIComponent(slug ?? '')}`)
      .then((d) => { if (alive) { setArticle(d.article); setState('ready'); } })
      .catch(() => alive && setState('missing'));
    return () => { alive = false; };
  }, [slug]);
  return (
    <Layout>
      <main id="main-content" className="w-full max-w-3xl mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-6 sm:py-10 flex flex-col gap-6">
        {state === 'loading' && <LoadingState label="در حال بارگذاری مقاله…" />}
        {state === 'missing' && (
          <>
            <EmptyState title="این مقاله پیدا نشد" description="شاید هنوز منتشر نشده یا نشانی آن تغییر کرده باشد." />
            <Link to={ROUTES.articles} className="font-label text-label-md text-primary hover:underline">
              بازگشت به همه مقاله‌ها
            </Link>
          </>
        )}
        {state === 'ready' && article && (
          <article className="flex flex-col gap-5">
            <header className="flex flex-col gap-2">
              <h1 className="font-headline text-headline-md sm:text-headline-lg text-pearl leading-snug break-words">{article.title}</h1>
              <span className="font-label text-label-sm text-on-surface-variant">
                {article.publishedAt ? `منتشرشده در ${formatJalaliDate(article.publishedAt)}` : ''}
              </span>
              {article.excerpt && (
                <p className="font-body text-body-lg text-on-surface-variant leading-loose">{article.excerpt}</p>
              )}
            </header>
            <ArticleBody body={article.body} />
            <footer className="border-t border-outline-variant pt-4 flex flex-wrap gap-4">
              <Link to={ROUTES.articles} className="font-label text-label-md text-primary hover:underline">
                همه مقاله‌ها
              </Link>
              <Link to={ROUTES.salons} className="font-label text-label-md text-primary hover:underline">
                آرایشگاه‌های شیراز
              </Link>
              <Link to={ROUTES.booking} className="font-label text-label-md text-primary hover:underline">
                رزرو آنلاین نوبت
              </Link>
            </footer>
          </article>
        )}
      </main>
    </Layout>
  );
}
