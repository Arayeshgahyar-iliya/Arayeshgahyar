import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArticlesIcon } from '../../ArticlesIcon';
import { Link } from 'react-router-dom';
import { StatusAlert } from '../../StatusAlert';
import { GoogleLogo } from '../../GoogleLogo';
import { LoadingState } from '../../ui';
import { toFaDigits } from '../../../data/mockData';
import { apiFetch, formatJalaliDateTime } from '../../../lib/api';

/**
 * مدیریت سئو — a deliberately distinct, light panel with its own white
 * menu and logo, shared by the owner panel and the executive admin
 * (server enforces owner-or-`seo.manage`). Everything saved here is
 * really applied on the public site via /api/v1/seo/config and the
 * dynamic sitemap. The AI assistant is internal (no external model):
 * it only drafts/suggests from real site data; a human must read, edit
 * and explicitly approve before anything is published.
 */

interface SeoPageRow {
  key: string; path: string; label: string; title: string; description: string;
  keywords: string; robots: string; ogImage: string; canonicalPath: string;
  customized: boolean; updatedAt: string | null;
}
interface SeoArticleRow {
  id: string; slug: string; title: string; excerpt: string; body: string;
  metaTitle: string; metaDescription: string; keywords: string;
  status: string; source: string; publishedAt: string | null;
  createdAt: string; updatedAt: string;
}
interface SeoLinkRow {
  id: string; label: string; targetPath: string; sourcePath: string;
  sortOrder: number; isActive: boolean;
}
interface SeoImageRow { imageKey: string; alt: string; suggestedAlt: string; context: string }
interface SeoOverview {
  pages: SeoPageRow[];
  articles: SeoArticleRow[];
  internalLinks: SeoLinkRow[];
  images: SeoImageRow[];
  structuredData: {
    orgName: string; orgDescription: string; logoUrl: string; email: string;
    sameAs: string[]; preview: Record<string, unknown>;
  };
  indexStatus: {
    sitemapUrl: string; staticSitemapUrl: string; sitemapEntryCount: number;
    indexablePages: number; noindexPages: number; publishedArticles: number;
    draftArticles: number; activeSalons: number; activeProducts: number;
    searchConsoleConnected: boolean;
  };
  aiTopics: { id: string; label: string; slug: string }[];
  aiNote: string;
}

type SeoTab = 'guide' | 'pages' | 'articles' | 'ai' | 'images' | 'links' | 'index' | 'structured';

const TABS: { id: SeoTab; label: string; icon: string }[] = [
  { id: 'guide', label: 'راهنما', icon: 'info' },
  { id: 'pages', label: 'صفحات و متا', icon: 'description' },
  { id: 'articles', label: 'مقاله‌ها', icon: 'article' },
  { id: 'ai', label: 'دستیار هوش مصنوعی', icon: 'auto_awesome' },
  { id: 'images', label: 'متن جایگزین عکس‌ها', icon: 'image' },
  { id: 'links', label: 'پیوندهای داخلی', icon: 'link' },
  { id: 'index', label: 'نقشه سایت و ایندکس', icon: 'map' },
  { id: 'structured', label: 'داده ساخت‌یافته', icon: 'data_object' },
];

const ROBOTS_OPTIONS = [
  { value: 'index, follow', label: 'ایندکس شود و پیوندها دنبال شوند (پیش‌فرض)' },
  { value: 'index, nofollow', label: 'ایندکس شود، پیوندها دنبال نشوند' },
  { value: 'noindex, follow', label: 'ایندکس نشود، پیوندها دنبال شوند' },
  { value: 'noindex, nofollow', label: 'نه ایندکس، نه دنبال‌کردن پیوندها' },
];

const inputCls =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20';
const labelCls = 'font-label text-label-md text-slate-700';
const btnPrimary =
  'min-h-[44px] px-5 rounded-xl bg-teal-700 text-white font-label text-label-md hover:bg-teal-800 disabled:opacity-50 inline-flex items-center justify-center gap-2';
const btnGhost =
  'min-h-[40px] px-4 rounded-xl border border-slate-300 bg-white text-slate-700 font-label text-label-md hover:border-teal-600 hover:text-teal-700 disabled:opacity-50 inline-flex items-center justify-center gap-2';
const cardCls = 'rounded-2xl border border-slate-200 bg-white p-4 md:p-5 flex flex-col gap-3 shadow-sm';

/** The SEO panel's own logo: magnifier over a rising chart, teal on white. */
function SeoLogo() {
  return (
    <span className="flex items-center gap-3">
      <svg width="46" height="46" viewBox="0 0 48 48" role="img" aria-label="لوگوی مدیریت سئوی آرایشگاه‌یار" className="shrink-0">
        <rect x="2" y="2" width="44" height="44" rx="12" fill="#0f766e" />
        <polyline points="10,32 19,24 26,28 36,16" fill="none" stroke="#fbbf24" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="31" cy="17" r="7" fill="none" stroke="#ffffff" strokeWidth="3.5" />
        <line x1="36" y1="22" x2="41" y2="27" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      <span className="flex flex-col">
        <span className="flex items-center gap-2"><GoogleLogo size={22} /><span className="font-title text-title-md text-slate-900">مدیریت سئو</span></span>
        <span className="font-label text-label-sm text-slate-500">آرایشگاه‌یار • دیده‌شدن در جست‌وجو</span>
      </span>
    </span>
  );
}

export function SeoPanel() {
  const [tab, setTab] = useState<SeoTab>('pages');
  const [data, setData] = useState<SeoOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const overview = await apiFetch<SeoOverview>('/api/v1/admin/seo/overview');
      setData(overview);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'بارگذاری پنل سئو انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = useCallback(async (fn: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    try {
      const message = await fn();
      setNotice(message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'عملیات انجام نشد.');
    } finally {
      setBusy(false);
    }
  }, [load]);

  return (
    <section className="rounded-3xl bg-[#f6f7f4] border border-slate-200 p-3 md:p-5 text-slate-900" aria-label="پنل مدیریت سئو">
      <div className="flex flex-col lg:flex-row gap-4">
        {/* White menu with its own logo — visually separate from the panels */}
        <aside className="lg:w-64 shrink-0 rounded-2xl bg-white border border-slate-200 shadow-sm p-4 flex flex-col gap-4">
          <SeoLogo />
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto" aria-label="منوی مدیریت سئو">
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 font-label text-label-md whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'bg-white text-slate-700 hover:bg-teal-50 hover:text-teal-800'
                  }`}
                >
                  {t.id === 'articles' ? <ArticlesIcon className="w-6 h-6" /> : <span className="material-symbols-outlined text-title-md" aria-hidden="true">{t.icon}</span>}
                  {t.label}
                </button>
              );
            })}
          </nav>
          <p className="hidden lg:block font-body text-body-sm text-slate-500 leading-relaxed border-t border-slate-100 pt-3">
            هر تغییری اینجا ذخیره شود، روی خود سایت اعمال می‌شود: عنوان و توضیح صفحات،
            داده ساخت‌یافته، متن عکس‌ها، پیوندهای داخلی و نقشه سایت پویا.
          </p>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col gap-4">
          {error && <StatusAlert variant="error" message={error} onDismiss={() => setError(null)} />}
          {notice && <StatusAlert variant="success" message={notice} onDismiss={() => setNotice(null)} />}
          {loading && !data ? (
            <LoadingState label="در حال بارگذاری پنل سئو…" />
          ) : data ? (
            <>
              {tab === 'guide' && <GuideTab go={setTab} />}
              {tab === 'pages' && <PagesTab data={data} busy={busy} run={run} setError={setError} />}
              {tab === 'articles' && <ArticlesTab data={data} busy={busy} run={run} />}
              {tab === 'ai' && (
                <AiTab data={data} busy={busy} run={run} goArticles={() => setTab('articles')} />
              )}
              {tab === 'images' && <ImagesTab data={data} busy={busy} run={run} />}
              {tab === 'links' && <LinksTab data={data} busy={busy} run={run} />}
              {tab === 'index' && <IndexTab data={data} />}
              {tab === 'structured' && <StructuredTab data={data} busy={busy} run={run} />}
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

const GUIDE_SECTIONS: { title: string; body: string; tab?: SeoTab; cta?: string }[] = [
  { title: '۱) از اینجا شروع کن: صفحات و متا', tab: 'pages', cta: 'رفتن به صفحات و متا',
    body: 'برای هر صفحه اصلی سایت، عنوان و توضیحی بنویس که در نتیجه جست‌وجوی گوگل دیده می‌شود. عنوان کوتاه و روشن باشد و مهم‌ترین کلمه را اول بیاورد؛ توضیح در یک یا دو جمله بگوید کاربر در آن صفحه چه چیزی پیدا می‌کند. کلمات کلیدی همان واژه‌هایی‌اند که مشتری واقعاً جست‌وجو می‌کند؛ چند کلمه مرتبط کافی است. ذخیره که کنی، همان لحظه روی سایت اعمال می‌شود.' },
  { title: '۲) مقاله بساز، اول پیش‌نویس', tab: 'ai', cta: 'رفتن به دستیار هوش مصنوعی',
    body: 'در «دستیار هوش مصنوعی» موضوع را انتخاب کن تا یک پیش‌نویس طبیعی بر اساس داده واقعی سایت ساخته شود، یا از فهرست دستیارهای بیرونی مثل Claude و ChatGPT و Gemini و Grok پرامپت آماده فارسی را کپی کن و آنجا بچسبان؛ اتصال مستقیم نیست و پاسخ را خودت برمی‌گردانی. یا در «مقاله‌ها» خودت از صفر بنویس. پیش‌نویس منتشر نمی‌شود؛ اول آن را کامل بخوان، جمله‌ها را با لحن خودت ویرایش کن، هر ادعایی که مطمئن نیستی حذف کن، بعد در «مقاله‌ها» منتشرش کن. مقاله منتشرشده در صفحه مقاله‌های سایت دیده می‌شود و وارد نقشه سایت می‌شود.' },
  { title: '۳) متن جایگزین عکس‌ها', tab: 'images', cta: 'رفتن به متن عکس‌ها',
    body: 'برای هر عکس، در یک جمله کوتاه بگو در عکس چیست؛ مثلاً «قیچی اصلاح حرفه‌ای روی میز آرایشگاه». این متن به گوگل و به کاربر نابینا کمک می‌کند و اگر عکس بارگذاری نشود، جایش دیده می‌شود.' },
  { title: '۴) پیوندهای داخلی', tab: 'links', cta: 'رفتن به پیوندهای داخلی',
    body: 'صفحه‌های مهم سایت را به هم وصل کن تا هم کاربر راحت‌تر بچرخد، هم گوگل اهمیتشان را بفهمد؛ مثلاً از مقاله «انتخاب قیچی» به صفحه فروشگاه. متن پیوند باید بگوید مقصد چیست، نه «اینجا کلیک کنید».' },
  { title: '۵) نقشه سایت و ایندکس', tab: 'index', cta: 'رفتن به نقشه سایت',
    body: 'اینجا می‌بینی چند صفحه برای گوگل آماده است و نقشه سایت چه نشانی‌هایی دارد. بعد از انتشار مقاله یا صفحه جدید، همین‌جا بررسی کن که در نقشه آمده باشد. دیده‌شدن در گوگل چند روز تا چند هفته طول می‌کشد و فوری نیست.' },
  { title: '۶) داده ساخت‌یافته', tab: 'structured', cta: 'رفتن به داده ساخت‌یافته',
    body: 'اطلاعات رسمی کسب‌وکار است: نام، توضیح، لوگو و ایمیل. فقط واقعیت را بنویس؛ گوگل از همین برای نمایش بهتر سایت در نتیجه جست‌وجو استفاده می‌کند. اگر چیزی عوض شد، همین‌جا به‌روزش کن.' },
];

function GuideTab({ go }: { go: (tab: SeoTab) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className={cardCls}>
        <h3 className="font-title text-title-md text-slate-900">ترتیب درست کار</h3>
        <p className="text-body-md leading-8 text-slate-600">
          اول عنوان و توضیح صفحه‌های اصلی را درست کن، بعد هفته‌ای یک مقاله مفید منتشر کن،
          متن عکس‌ها و پیوندهای داخلی را کامل کن و در پایان نقشه سایت را بررسی کن.
          هر تغییری اینجا ذخیره شود، روی خود سایت اعمال می‌شود؛ نتیجه‌اش را در نتیجه جست‌وجوی
          گوگل و در صفحه‌های سایت می‌بینی، ولی اثر سئو تدریجی است و چند هفته طول می‌کشد.
        </p>
      </div>
      {GUIDE_SECTIONS.map((g) => (
        <details key={g.title} className={cardCls}>
          <summary className="cursor-pointer font-title text-title-sm text-slate-900">{g.title}</summary>
          <p className="text-body-md leading-8 text-slate-600">{g.body}</p>
          {g.tab && (
            <button type="button" className={btnGhost + ' self-start'} onClick={() => go(g.tab as SeoTab)}>
              {g.cta}
            </button>
          )}
        </details>
      ))}
      <div className={cardCls}>
        <h3 className="font-title text-title-md text-slate-900">این کارها را نکن</h3>
        <ul className="list-disc ps-5 text-body-md leading-8 text-slate-600">
          <li>کلمه کلیدی را پشت سر هم تکرار نکن؛ متن باید طبیعی و برای انسان خوانا باشد.</li>
          <li>قیمت، امتیاز، نظر مشتری یا خدمتی که واقعاً نداری ننویس؛ ادعای جعلی به سایت آسیب می‌زند.</li>
          <li>مقاله پیش‌نویس را بدون خواندن و ویرایش منتشر نکن.</li>
          <li>عنوان و توضیح همه صفحه‌ها را یکسان نکن؛ هر صفحه عنوان خودش را داشته باشد.</li>
          <li>صفحه‌های خصوصی مثل پنل‌ها و ورود را ایندکس نکن؛ همان پیش‌فرض درست است.</li>
        </ul>
      </div>
    </div>
  );
}

type RunFn = (fn: () => Promise<string>) => Promise<void>;

/* ------------------------------ pages/meta ------------------------------ */

function PagesTab({ data, busy, run, setError }: {
  data: SeoOverview; busy: boolean; run: RunFn; setError: (v: string | null) => void;
}) {
  const [selectedKey, setSelectedKey] = useState(data.pages[0]?.key ?? 'home');
  const page = data.pages.find((p) => p.key === selectedKey) ?? data.pages[0];
  const [form, setForm] = useState<SeoPageRow | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  useEffect(() => { setForm(page ? { ...page } : null); setWarnings([]); }, [selectedKey, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!page || !form) return null;

  const suggest = async () => {
    try {
      const res = await apiFetch<{ suggestion: { title: string; description: string; keywords: string }; note: string }>(
        '/api/v1/admin/seo/ai/suggest-meta',
        { method: 'POST', body: JSON.stringify({ pageKey: page.key }) }
      );
      setForm({ ...form, ...res.suggestion });
      setWarnings([res.note]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'پیشنهاد ساخته نشد.');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {data.pages.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setSelectedKey(p.key)}
            className={`rounded-full px-3.5 py-2 font-label text-label-md border ${
              p.key === selectedKey
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-700 border-slate-300 hover:border-teal-600'
            }`}
          >
            {p.label}
            {p.customized && <span className="mr-1.5 text-label-sm opacity-80">• ویرایش‌شده</span>}
            {p.robots.startsWith('noindex') && <span className="mr-1.5 text-label-sm text-amber-600">noindex</span>}
          </button>
        ))}
      </div>

      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-title text-title-md text-slate-900">
            {page.label} <span className="text-slate-400 font-label text-label-md" dir="ltr">{page.path}</span>
          </h2>
          <Link to={page.path} target="_blank" className="font-label text-label-md text-teal-700 hover:underline">
            مشاهده صفحه در سایت
          </Link>
        </div>
        {/* Search-result preview */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4" aria-label="پیش‌نمایش نتیجه جست‌وجو">
          <p className="text-[#1a0dab] text-[17px] leading-snug">{form.title || 'عنوان صفحه'}</p>
          <p className="text-[#006621] text-label-sm" dir="ltr">arayeshgahyar.ir{form.canonicalPath || page.path}</p>
          <p className="text-slate-600 text-body-sm leading-relaxed mt-1">{form.description}</p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>عنوان متا ({toFaDigits(form.title.length)} نویسه؛ مناسب: تا ۶۰)</span>
          <input className={inputCls} value={form.title} maxLength={90}
            onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>توضیح متا ({toFaDigits(form.description.length)} نویسه؛ مناسب: ۷۰ تا ۱۶۰)</span>
          <textarea className={inputCls} rows={3} value={form.description} maxLength={220}
            onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>کلمات کلیدی (با «،» جدا کنید؛ حداکثر ۱۲ عبارت)</span>
          <input className={inputCls} value={form.keywords} maxLength={300}
            onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
        </label>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>وضعیت ایندکس (robots)</span>
            <select className={inputCls} value={form.robots}
              onChange={(e) => setForm({ ...form, robots: e.target.value })}>
              {ROBOTS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>عکس اشتراک‌گذاری (og:image)</span>
            <input className={inputCls} dir="ltr" placeholder="/assets/… یا https://…" value={form.ogImage}
              onChange={(e) => setForm({ ...form, ogImage: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>مسیر canonical (خالی = خود صفحه)</span>
            <input className={inputCls} dir="ltr" placeholder="/salons" value={form.canonicalPath}
              onChange={(e) => setForm({ ...form, canonicalPath: e.target.value })} />
          </label>
        </div>
        {warnings.length > 0 && (
          <ul className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-col gap-1">
            {warnings.map((w) => (
              <li key={w} className="font-body text-body-sm text-amber-800">{w}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={btnPrimary}
            onClick={() => void run(async () => {
              const res = await apiFetch<{ warnings: string[] }>(`/api/v1/admin/seo/pages/${page.key}`, {
                method: 'PUT',
                body: JSON.stringify({
                  title: form.title, description: form.description, keywords: form.keywords,
                  robots: form.robots, ogImage: form.ogImage, canonicalPath: form.canonicalPath,
                }),
              });
              setWarnings(res.warnings ?? []);
              return `متای «${page.label}» ذخیره و روی سایت اعمال شد.`;
            })}>
            ذخیره و اعمال روی سایت
          </button>
          <button type="button" disabled={busy} className={btnGhost} onClick={() => void suggest()}>
            پیشنهاد دستیار هوش مصنوعی
          </button>
          {page.customized && (
            <button type="button" disabled={busy} className={btnGhost}
              onClick={() => void run(async () => {
                await apiFetch(`/api/v1/admin/seo/pages/${page.key}`, { method: 'DELETE' });
                return `متای «${page.label}» به حالت پیش‌فرض برگشت.`;
              })}>
              بازگشت به پیش‌فرض
            </button>
          )}
        </div>
        {page.updatedAt && (
          <p className="font-label text-label-sm text-slate-400">
            آخرین ویرایش: {formatJalaliDateTime(page.updatedAt)}
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------- articles ------------------------------- */

const EMPTY_ARTICLE = {
  id: '', slug: '', title: '', excerpt: '', body: '',
  metaTitle: '', metaDescription: '', keywords: '',
};

function ArticlesTab({ data, busy, run }: { data: SeoOverview; busy: boolean; run: RunFn }) {
  const [form, setForm] = useState({ ...EMPTY_ARTICLE });
  const [editing, setEditing] = useState<SeoArticleRow | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  const startEdit = (a: SeoArticleRow) => {
    setEditing(a);
    setReviewed(false);
    setWarnings([]);
    setForm({
      id: a.id, slug: a.slug, title: a.title, excerpt: a.excerpt, body: a.body,
      metaTitle: a.metaTitle, metaDescription: a.metaDescription, keywords: a.keywords,
    });
  };
  const startNew = () => { setEditing(null); setForm({ ...EMPTY_ARTICLE }); setWarnings([]); };

  const save = () => void run(async () => {
    const payload = JSON.stringify(form);
    const res = form.id
      ? await apiFetch<{ article: SeoArticleRow; warnings: string[] }>(
          `/api/v1/admin/seo/articles/${form.id}`, { method: 'PUT', body: payload })
      : await apiFetch<{ article: SeoArticleRow; warnings: string[] }>(
          '/api/v1/admin/seo/articles', { method: 'POST', body: payload });
    setWarnings(res.warnings ?? []);
    setEditing(res.article);
    setForm({ ...form, id: res.article.id });
    return editing?.status === 'published'
      ? 'مقاله منتشرشده ویرایش و روی سایت به‌روز شد.'
      : 'پیش‌نویس مقاله ذخیره شد (هنوز منتشر نشده است).';
  });

  return (
    <div className="flex flex-col gap-4">
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-title text-title-md text-slate-900">مقاله‌ها</h2>
          <button type="button" className={btnGhost} onClick={startNew}>مقاله جدید</button>
        </div>
        {data.articles.length === 0 && (
          <p className="font-body text-body-md text-slate-500">
            هنوز مقاله‌ای نیست. دستی بنویسید یا از دستیار هوش مصنوعی پیش‌نویس بگیرید؛
            انتشار فقط با تأیید شما انجام می‌شود.
          </p>
        )}
        <ul className="flex flex-col divide-y divide-slate-100">
          {data.articles.map((a) => (
            <li key={a.id} className="py-3 flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[180px]">
                <span className="font-label text-label-lg text-slate-900 block">{a.title}</span>
                <span className="font-label text-label-sm text-slate-400" dir="ltr">/articles/{a.slug}</span>
              </span>
              <span className={`rounded-full px-2.5 py-1 font-label text-label-sm ${
                a.status === 'published' ? 'bg-teal-50 text-teal-800 border border-teal-200'
                : a.status === 'archived' ? 'bg-slate-100 text-slate-500 border border-slate-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                {a.status === 'published' ? 'منتشرشده' : a.status === 'archived' ? 'بایگانی' : 'پیش‌نویس'}
              </span>
              {a.source === 'internal_ai' && (
                <span className="rounded-full px-2.5 py-1 font-label text-label-sm bg-violet-50 text-violet-800 border border-violet-200">
                  پیش‌نویس دستیار داخلی
                </span>
              )}
              <button type="button" className={btnGhost} onClick={() => startEdit(a)}>ویرایش</button>
              {a.status === 'published' && (
                <Link to={`/articles/${a.slug}`} target="_blank" className={btnGhost}>مشاهده در سایت</Link>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className={cardCls}>
        <h2 className="font-title text-title-md text-slate-900">
          {form.id ? 'ویرایش مقاله' : 'نوشتن مقاله جدید'}
        </h2>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>عنوان مقاله</span>
          <input className={inputCls} value={form.title} maxLength={140}
            onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>نامک انگلیسی (slug)</span>
            <input className={inputCls} dir="ltr" placeholder="how-to-choose-a-barbershop"
              value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>کلمات کلیدی</span>
            <input className={inputCls} value={form.keywords}
              onChange={(e) => setForm({ ...form, keywords: e.target.value })} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>خلاصه (در فهرست مقاله‌ها و توضیح متا)</span>
          <textarea className={inputCls} rows={2} value={form.excerpt} maxLength={400}
            onChange={(e) => setForm({ ...form, excerpt: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>
            متن مقاله ({toFaDigits(form.body.length)} نویسه) — قالب ساده:
            «## عنوان بخش»، «**پررنگ**»، «[متن پیوند](/salons)»
          </span>
          <textarea className={`${inputCls} leading-loose`} rows={14} value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>عنوان متای مقاله (خالی = عنوان مقاله)</span>
            <input className={inputCls} value={form.metaTitle} maxLength={90}
              onChange={(e) => setForm({ ...form, metaTitle: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>توضیح متای مقاله</span>
            <input className={inputCls} value={form.metaDescription} maxLength={220}
              onChange={(e) => setForm({ ...form, metaDescription: e.target.value })} />
          </label>
        </div>
        {warnings.length > 0 && (
          <ul className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-col gap-1">
            {warnings.map((w) => <li key={w} className="font-body text-body-sm text-amber-800">{w}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={btnPrimary} onClick={save}>
            {editing?.status === 'published' ? 'ذخیره ویرایش' : 'ذخیره پیش‌نویس'}
          </button>
          {editing && editing.status !== 'published' && (
            <>
              <label className="inline-flex items-center gap-2 font-label text-label-md text-slate-700 px-2">
                <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)}
                  className="w-4 h-4 accent-teal-700" />
                متن را خواندم، ویرایش کردم و انتشارش را تأیید می‌کنم
              </label>
              <button type="button" disabled={busy || !reviewed} className={btnPrimary}
                onClick={() => void run(async () => {
                  await apiFetch(`/api/v1/admin/seo/articles/${editing.id}/publish`, {
                    method: 'POST',
                    body: JSON.stringify({ confirm: true, humanReviewed: true }),
                  });
                  setReviewed(false);
                  return 'مقاله با تأیید شما منتشر شد و در نقشه سایت قرار گرفت.';
                })}>
                انتشار با تأیید من
              </button>
            </>
          )}
          {editing?.status === 'published' && (
            <button type="button" disabled={busy} className={btnGhost}
              onClick={() => void run(async () => {
                await apiFetch(`/api/v1/admin/seo/articles/${editing.id}/unpublish`, { method: 'POST' });
                return 'مقاله از انتشار خارج و پیش‌نویس شد.';
              })}>
              خارج‌کردن از انتشار
            </button>
          )}
          {editing && editing.status !== 'archived' && (
            <button type="button" disabled={busy} className={btnGhost}
              onClick={() => void run(async () => {
                await apiFetch(`/api/v1/admin/seo/articles/${editing.id}`, { method: 'DELETE' });
                startNew();
                return 'مقاله بایگانی شد.';
              })}>
              بایگانی
            </button>
          )}
        </div>
        <p className="font-body text-body-sm text-slate-500">
          هیچ مقاله‌ای خودکار منتشر نمی‌شود؛ پیش‌نویس دستیار هم تا وقتی شما نخوانید و تأیید نکنید،
          روی سایت دیده نمی‌شود.
        </p>
      </div>
    </div>
  );
}

/* ---------------------------------- AI ---------------------------------- */

function AiTab({ data, busy, run, goArticles }: {
  data: SeoOverview; busy: boolean; run: RunFn; goArticles: () => void;
}) {
  const [topic, setTopic] = useState(data.aiTopics[0]?.id ?? 'choose_salon');
  const [title, setTitle] = useState('');
  return (
    <div className="flex flex-col gap-4">
      <div className={cardCls}>
        <h2 className="font-title text-title-md text-slate-900">دستیار هوش مصنوعی داخلی</h2>
        <p className="font-body text-body-md text-slate-600 leading-relaxed">{data.aiNote}</p>
        <p className="font-body text-body-sm text-slate-500 leading-relaxed">
          متن بر اساس واقعیت‌های فعلی سایت نوشته می‌شود
          ({toFaDigits(data.indexStatus.activeSalons)} سالن فعال و{' '}
          {toFaDigits(data.indexStatus.activeProducts)} محصول فعال)؛ ادعای ساختگی و
          تکرار کلمه کلیدی ندارد و همیشه به‌صورت پیش‌نویس ذخیره می‌شود.
        </p>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>موضوع پیش‌نویس</span>
          <select className={inputCls} value={topic} onChange={(e) => setTopic(e.target.value)}>
            {data.aiTopics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>عنوان دلخواه (اختیاری)</span>
          <input className={inputCls} value={title} maxLength={140}
            onChange={(e) => setTitle(e.target.value)} placeholder="خالی بگذارید تا عنوان موضوع استفاده شود" />
        </label>
        <div>
          <button type="button" disabled={busy} className={btnPrimary}
            onClick={() => void run(async () => {
              const res = await apiFetch<{ note: string }>('/api/v1/admin/seo/ai/draft', {
                method: 'POST', body: JSON.stringify({ topic, title }),
              });
              goArticles();
              return res.note;
            })}>
            ساخت پیش‌نویس مقاله
          </button>
        </div>
      </div>
      <ExternalAiAssistants data={data} />
      <div className={cardCls}>
        <h3 className="font-title text-title-sm text-slate-900">پیشنهاد متا</h3>
        <p className="font-body text-body-md text-slate-600">
          در بخش «صفحات و متا» برای هر صفحه دکمه «پیشنهاد دستیار هوش مصنوعی» هست؛
          پیشنهاد فقط فرم را پر می‌کند و تا شما ذخیره نکنید روی سایت نمی‌رود.
        </p>
      </div>
    </div>
  );
}


const AI_ASSISTANTS: { name: string; url: string; bestFor: string; task: string }[] = [
  { name: 'Claude', url: 'https://claude.ai', bestFor: 'مقاله طبیعی و ویرایش لحن فارسی', task: 'یک مقاله فارسی طبیعی و انسانی بنویس؛ جمله‌ها متنوع باشند و متن بوی متن ماشینی ندهد.' },
  { name: 'ChatGPT', url: 'https://chatgpt.com', bestFor: 'ایده موضوع، ساختار مقاله و متا', task: 'چند عنوان و ساختار مقاله پیشنهاد بده و بهترین را با دلیل انتخاب کن.' },
  { name: 'Google Gemini', url: 'https://gemini.google.com', bestFor: 'تحقیق موضوع و پاسخ به پرسش‌های کاربران', task: 'پرسش‌های واقعی کاربران درباره این موضوع را دسته‌بندی و برای هرکدام پاسخ کوتاه و دقیق آماده کن.' },
  { name: 'Google AI Studio', url: 'https://aistudio.google.com', bestFor: 'آزمایش پرامپت و تولید چند نسخه متا', task: 'پنج نسخه متفاوت عنوان و توضیح متا بده و برای هرکدام بگو برای چه کاربری بهتر است.' },
  { name: 'Grok', url: 'https://grok.com', bestFor: 'ایده‌های تازه و زاویه متفاوت محتوا', task: 'زاویه‌های تازه و کمتر تکراری برای این موضوع پیشنهاد بده، بدون ادعای اثبات‌نشده.' },
  { name: 'Perplexity', url: 'https://www.perplexity.ai', bestFor: 'تحقیق با منبع و بررسی واقعیت‌ها', task: 'درباره موضوع تحقیق کن و فقط نکته‌هایی را بیاور که منبع معتبر دارند؛ منبع هر نکته را بنویس.' },
  { name: 'Microsoft Copilot', url: 'https://copilot.microsoft.com', bestFor: 'خلاصه‌سازی و بازنویسی سریع', task: 'متن موجود را خلاصه و روان بازنویسی کن، بدون تغییر واقعیت‌ها.' },
  { name: 'DeepSeek', url: 'https://chat.deepseek.com', bestFor: 'تحلیل ساختار و کلمات کلیدی', task: 'کلمات کلیدی اصلی و فرعی و قصد جست‌وجوی کاربر را تحلیل کن.' },
  { name: 'Qwen', url: 'https://chat.qwen.ai', bestFor: 'متن فارسی و چندزبانه', task: 'متن فارسی روان برای این صفحه بنویس و نسخه کوتاه آن را هم بده.' },
  { name: 'Mistral Le Chat', url: 'https://chat.mistral.ai', bestFor: 'بازنویسی و کوتاه‌کردن متن', task: 'متن را کوتاه‌تر و خواناتر کن و تیترهای میانی مناسب پیشنهاد بده.' },
  { name: 'Meta AI', url: 'https://www.meta.ai', bestFor: 'ایده محتوا برای شبکه اجتماعی و سایت', task: 'از این موضوع چند ایده محتوا برای سایت و شبکه اجتماعی بده که به هم پیوند بخورند.' },
  { name: 'Poe', url: 'https://poe.com', bestFor: 'مقایسه پاسخ چند مدل در یک جا', task: 'برای این کار سه رویکرد متفاوت پیشنهاد بده و مزیت و ضعف هرکدام را بگو.' },
  { name: 'Google Search Console', url: 'https://search.google.com/search-console', bestFor: 'دیدن جست‌وجوهای واقعی و خطاهای ایندکس', task: 'این ابزار هوش مصنوعی نیست؛ برای دیدن کلمه‌هایی که سایت با آن دیده شده و خطاهای ایندکس از آن استفاده کن.' },
  { name: 'Ahrefs', url: 'https://ahrefs.com', bestFor: 'تحقیق کلمه کلیدی و رقبا', task: 'ابزار تخصصی سئو است؛ حجم جست‌وجو و سختی کلمه کلیدی و صفحه‌های رقیب را با آن بررسی کن.' },
  { name: 'Semrush', url: 'https://www.semrush.com', bestFor: 'تحقیق کلمه کلیدی و ممیزی سئو', task: 'ابزار تخصصی سئو است؛ فرصت‌های کلمه کلیدی و خطاهای فنی صفحه را با آن پیدا کن.' },
  { name: 'Moz', url: 'https://moz.com', bestFor: 'اعتبار دامنه و بررسی پیوندها', task: 'ابزار تخصصی سئو است؛ اعتبار دامنه و کیفیت پیوندهای ورودی را با آن بسنج.' },
  { name: 'Screaming Frog', url: 'https://www.screamingfrog.co.uk/seo-spider/', bestFor: 'ممیزی فنی و پیدا کردن لینک خراب', task: 'ابزار ممیزی فنی است؛ لینک خراب، عنوان تکراری و متای گمشده را با آن پیدا کن.' },
  { name: 'AlsoAsked', url: 'https://alsoasked.com', bestFor: 'پرسش‌های واقعی مردم', task: 'پرسش‌های واقعی مردم درباره موضوع را پیدا کن و برای مقاله به کار ببر.' },
  { name: 'AnswerThePublic', url: 'https://answerthepublic.com', bestFor: 'ایده موضوع از جست‌وجوی مردم', task: 'از عبارت‌های جست‌وجوی مردم ایده مقاله و بخش پرسش‌های پرتکرار بساز.' },
  { name: 'PageSpeed Insights', url: 'https://pagespeed.web.dev', bestFor: 'سرعت و لایت‌هاوس', task: 'سرعت موبایل و دسکتاپ و خطاهای دسترس‌پذیری و سئو را با آن اندازه بگیر.' },
];

function ExternalAiAssistants({ data }: { data: SeoOverview }) {
  const [pageKey, setPageKey] = useState(data.pages[0]?.key ?? 'home');
  const [keyword, setKeyword] = useState('');
  const [copied, setCopied] = useState('');
  const page = data.pages.find((p) => p.key === pageKey) ?? data.pages[0];
  const promptFor = (a: (typeof AI_ASSISTANTS)[number]) => [
    'تو دستیار سئوی سایت «آرایشگاه‌یار» هستی؛ پلتفرم معرفی آرایشگاه‌های تأییدشده، رزرو آنلاین نوبت و فروشگاه تخصصی محصولات آرایشی، شروع از شیراز.',
    `صفحه هدف: ${page?.label ?? ''} (${page?.path ?? '/'})`,
    `عنوان فعلی: ${page?.title ?? ''}`,
    `توضیح فعلی: ${page?.description ?? ''}`,
    keyword.trim() ? `کلمه کلیدی هدف: ${keyword.trim()}` : 'کلمه کلیدی هدف را از عنوان صفحه برداشت کن.',
    `داده واقعی سایت: ${data.indexStatus.activeSalons} سالن فعال، ${data.indexStatus.activeProducts} محصول فعال، ${data.indexStatus.publishedArticles} مقاله منتشرشده.`,
    `کار تو: ${a.task}`,
    'قانون‌ها: فارسی طبیعی و انسانی بنویس؛ کلمه کلیدی را تکرار نکن؛ قیمت، امتیاز، نظر مشتری یا خدمتی که در داده بالا نیست اختراع نکن؛ خروجی را آماده کپی در پنل سئو بده: عنوان متا، توضیح متا، کلمات کلیدی و اگر مقاله خواستم متن کامل با تیترهای میانی و پیوند داخلی پیشنهادی به صفحه‌های سایت.',
  ].join('\n');
  return (
    <div className={cardCls}>
      <h3 className="font-title text-title-md text-slate-900">دستیارهای هوش مصنوعی بیرونی سئو</h3>
      <p className="font-body text-body-md text-slate-600 leading-relaxed">
        اتصال مستقیم به این سرویس‌ها وجود ندارد و چیزی خودکار ارسال نمی‌شود. برای هرکدام پرامپت آماده فارسی
        با داده واقعی صفحه ساخته می‌شود؛ آن را کپی کن، در سایت همان دستیار بچسبان، پاسخ را بخوان و ویرایش کن،
        بعد نتیجه را در همین پنل ذخیره کن. هیچ پاسخی بدون خواندن تو منتشر نمی‌شود.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5"><span className={labelCls}>صفحه هدف</span>
          <select className={inputCls} value={pageKey} onChange={(e) => setPageKey(e.target.value)}>
            {data.pages.map((p) => <option key={p.key} value={p.key}>{p.label} ({p.path})</option>)}
          </select></label>
        <label className="flex flex-col gap-1.5"><span className={labelCls}>کلمه کلیدی هدف (اختیاری)</span>
          <input className={inputCls} value={keyword} maxLength={80} onChange={(e) => setKeyword(e.target.value)}
            placeholder="مثلاً رزرو آرایشگاه شیراز" /></label>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {AI_ASSISTANTS.map((a) => (
          <article key={a.name} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <b dir="ltr" className="text-slate-900">{a.name}</b>
              <a href={a.url} target="_blank" rel="noreferrer" className="text-teal-700 font-label text-label-sm hover:underline">سایت رسمی</a>
            </div>
            <p className="text-body-sm text-slate-600">بهترین برای: {a.bestFor}</p>
            <button type="button" className={btnGhost + ' self-start'}
              onClick={() => { void navigator.clipboard?.writeText(promptFor(a)).then(() => setCopied(a.name)).catch(() => setCopied('')); }}>
              {copied === a.name ? 'پرامپت کپی شد' : 'کپی پرامپت آماده فارسی'}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- images -------------------------------- */

function ImagesTab({ data, busy, run }: { data: SeoOverview; busy: boolean; run: RunFn }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const missing = useMemo(() => data.images.filter((i) => !i.alt.trim()).length, [data.images]);
  return (
    <div className={cardCls}>
      <h2 className="font-title text-title-md text-slate-900">متن جایگزین عکس‌ها (alt)</h2>
      <p className="font-body text-body-md text-slate-600">
        {toFaDigits(data.images.length)} عکس روی سایت پیدا شد
        {missing > 0 ? ` و ${toFaDigits(missing)} تای آن متن جایگزین ندارد.` : ' و همه متن جایگزین دارند.'}{' '}
        متن ذخیره‌شده هم روی عکس‌های گالری اعمال می‌شود و هم روی خود سایت.
      </p>
      {data.images.length === 0 && (
        <p className="font-body text-body-md text-slate-500">هنوز عکسی برای سالن یا محصول ثبت نشده است.</p>
      )}
      <ul className="flex flex-col divide-y divide-slate-100">
        {data.images.map((img) => {
          const value = edits[img.imageKey] ?? img.alt;
          return (
            <li key={img.imageKey} className="py-3 flex flex-col gap-2">
              <span className="font-label text-label-md text-slate-700">
                {img.context}
                <span className="block font-label text-label-sm text-slate-400 break-all" dir="ltr">{img.imageKey}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                <input className={`${inputCls} flex-1 min-w-[220px]`} value={value} maxLength={200}
                  placeholder={img.suggestedAlt}
                  onChange={(e) => setEdits({ ...edits, [img.imageKey]: e.target.value })} />
                <button type="button" disabled={busy} className={btnGhost}
                  onClick={() => setEdits({ ...edits, [img.imageKey]: img.suggestedAlt })}>
                  پیشنهاد: {img.suggestedAlt}
                </button>
                <button type="button" disabled={busy || !value.trim()} className={btnPrimary}
                  onClick={() => void run(async () => {
                    await apiFetch('/api/v1/admin/seo/image-alts', {
                      method: 'PUT',
                      body: JSON.stringify({ imageKey: img.imageKey, altText: value }),
                    });
                    return 'متن جایگزین عکس ذخیره و روی سایت اعمال شد.';
                  })}>
                  ذخیره
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* --------------------------------- links --------------------------------- */

function LinksTab({ data, busy, run }: { data: SeoOverview; busy: boolean; run: RunFn }) {
  const [form, setForm] = useState({ label: '', targetPath: '', sourcePath: '*', sortOrder: 0, isActive: true });
  const suggestions = [
    { label: 'رزرو آنلاین نوبت آرایشگاه', targetPath: '/booking', sourcePath: '/salons' },
    { label: 'مقاله‌ها و راهنماها', targetPath: '/articles', sourcePath: '*' },
    { label: 'آرایشگاه‌های شیراز', targetPath: '/salons', sourcePath: '/articles' },
    { label: 'فروشگاه تخصصی محصولات مراقبتی', targetPath: '/store', sourcePath: '*' },
  ].filter((s) => !data.internalLinks.some((l) => l.targetPath === s.targetPath && l.sourcePath === s.sourcePath));

  return (
    <div className="flex flex-col gap-4">
      <div className={cardCls}>
        <h2 className="font-title text-title-md text-slate-900">پیوندهای داخلی</h2>
        <p className="font-body text-body-md text-slate-600">
          این پیوندها واقعاً در پایین صفحه‌های سایت (فوتر، بخش «پیوندهای مرتبط») نمایش داده می‌شوند؛
          می‌توانید برای همه صفحه‌ها یا فقط یک صفحه خاص تعریفشان کنید.
        </p>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={`${s.sourcePath}-${s.targetPath}`} type="button" className={btnGhost}
                onClick={() => setForm({ ...s, sortOrder: 0, isActive: true })}>
                پیشنهاد: {s.label}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>متن پیوند</span>
            <input className={inputCls} value={form.label} maxLength={80}
              onChange={(e) => setForm({ ...form, label: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>مقصد (مسیر داخلی)</span>
            <input className={inputCls} dir="ltr" placeholder="/booking" value={form.targetPath}
              onChange={(e) => setForm({ ...form, targetPath: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>در کدام صفحه دیده شود؟ (* = همه)</span>
            <input className={inputCls} dir="ltr" placeholder="*" value={form.sourcePath}
              onChange={(e) => setForm({ ...form, sourcePath: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={labelCls}>ترتیب نمایش</span>
            <input className={inputCls} type="number" value={form.sortOrder}
              onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} />
          </label>
        </div>
        <div>
          <button type="button" disabled={busy} className={btnPrimary}
            onClick={() => void run(async () => {
              await apiFetch('/api/v1/admin/seo/internal-links', {
                method: 'POST', body: JSON.stringify(form),
              });
              setForm({ label: '', targetPath: '', sourcePath: '*', sortOrder: 0, isActive: true });
              return 'پیوند داخلی ساخته شد و در فوتر سایت نمایش داده می‌شود.';
            })}>
            افزودن پیوند داخلی
          </button>
        </div>
      </div>
      <div className={cardCls}>
        {data.internalLinks.length === 0 && (
          <p className="font-body text-body-md text-slate-500">هنوز پیوند داخلی تعریف نشده است.</p>
        )}
        <ul className="flex flex-col divide-y divide-slate-100">
          {data.internalLinks.map((l) => (
            <li key={l.id} className="py-3 flex flex-wrap items-center gap-2">
              <span className="flex-1 min-w-[200px]">
                <span className="font-label text-label-lg text-slate-900 block">{l.label}</span>
                <span className="font-label text-label-sm text-slate-400" dir="ltr">
                  {l.sourcePath} → {l.targetPath}
                </span>
              </span>
              <button type="button" disabled={busy} className={btnGhost}
                onClick={() => void run(async () => {
                  await apiFetch(`/api/v1/admin/seo/internal-links/${l.id}`, {
                    method: 'PUT',
                    body: JSON.stringify({ ...l, isActive: !l.isActive }),
                  });
                  return l.isActive ? 'پیوند داخلی غیرفعال شد.' : 'پیوند داخلی فعال شد.';
                })}>
                {l.isActive ? 'غیرفعال‌کردن' : 'فعال‌کردن'}
              </button>
              <button type="button" disabled={busy} className={btnGhost}
                onClick={() => void run(async () => {
                  await apiFetch(`/api/v1/admin/seo/internal-links/${l.id}`, { method: 'DELETE' });
                  return 'پیوند داخلی حذف شد.';
                })}>
                حذف
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* --------------------------------- index --------------------------------- */

function IndexTab({ data }: { data: SeoOverview }) {
  const s = data.indexStatus;
  const rows: [string, string][] = [
    ['نشانی نقشه سایت پویا', s.sitemapUrl],
    ['تعداد نشانی در نقشه سایت پویا', toFaDigits(s.sitemapEntryCount)],
    ['صفحه‌های اصلی قابل ایندکس', toFaDigits(s.indexablePages)],
    ['صفحه‌های noindex', toFaDigits(s.noindexPages)],
    ['مقاله منتشرشده', toFaDigits(s.publishedArticles)],
    ['پیش‌نویس مقاله', toFaDigits(s.draftArticles)],
    ['سالن فعال در نقشه سایت', toFaDigits(s.activeSalons)],
    ['محصول فعال در نقشه سایت', toFaDigits(s.activeProducts)],
  ];
  return (
    <div className={cardCls}>
      <h2 className="font-title text-title-md text-slate-900">نقشه سایت و وضعیت ایندکس</h2>
      <p className="font-body text-body-md text-slate-600 leading-relaxed">
        نقشه سایت پویا از روی داده واقعی ساخته می‌شود: صفحه‌های قابل ایندکس، مقاله‌های
        منتشرشده، سالن‌ها و محصولات فعال. صفحه‌ای که noindex کنید از نقشه سایت هم حذف می‌شود.
      </p>
      <dl className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <dt className="font-label text-label-sm text-slate-500">{k}</dt>
            <dd className="font-label text-label-lg text-slate-900 break-all" dir={v.startsWith('http') ? 'ltr' : undefined}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <a href={s.sitemapUrl} target="_blank" rel="noreferrer" className={btnGhost}>مشاهده نقشه سایت پویا</a>
        <a href={s.staticSitemapUrl} target="_blank" rel="noreferrer" className={btnGhost}>نقشه سایت ثابت</a>
        <a href="https://arayeshgahyar.ir/robots.txt" target="_blank" rel="noreferrer" className={btnGhost}>robots.txt</a>
      </div>
      <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 font-body text-body-sm text-amber-800">
        صادقانه: کنسول جست‌وجوی گوگل به سایت وصل نیست، پس عدد ایندکس واقعی گوگل اینجا
        نمایش داده نمی‌شود؛ اعداد بالا وضعیت داخلی سایت و نقشه سایت است.
      </p>
    </div>
  );
}

/* ----------------------------- structured data ---------------------------- */

function StructuredTab({ data, busy, run }: { data: SeoOverview; busy: boolean; run: RunFn }) {
  const sd = data.structuredData;
  const [form, setForm] = useState({
    orgName: sd.orgName, orgDescription: sd.orgDescription, logoUrl: sd.logoUrl,
    email: sd.email, sameAs: sd.sameAs.join('\n'),
  });
  useEffect(() => {
    setForm({
      orgName: sd.orgName, orgDescription: sd.orgDescription, logoUrl: sd.logoUrl,
      email: sd.email, sameAs: sd.sameAs.join('\n'),
    });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cardCls}>
      <h2 className="font-title text-title-md text-slate-900">داده ساخت‌یافته (Schema.org)</h2>
      <p className="font-body text-body-md text-slate-600">
        این اطلاعات به‌صورت JSON-LD سازمان و وب‌سایت روی همه صفحه‌های سایت اعمال می‌شود و
        برای مقاله‌ها هم داده Article اضافه می‌شود.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>نام سازمان</span>
          <input className={inputCls} value={form.orgName}
            onChange={(e) => setForm({ ...form, orgName: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>ایمیل رسمی</span>
          <input className={inputCls} dir="ltr" value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>نشانی لوگو</span>
          <input className={inputCls} dir="ltr" value={form.logoUrl}
            onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={labelCls}>توضیح سازمان</span>
          <input className={inputCls} value={form.orgDescription}
            onChange={(e) => setForm({ ...form, orgDescription: e.target.value })} />
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={labelCls}>پیوندهای رسمی (sameAs) — هر خط یک نشانی https</span>
        <textarea className={inputCls} dir="ltr" rows={3} value={form.sameAs}
          onChange={(e) => setForm({ ...form, sameAs: e.target.value })} />
      </label>
      <div>
        <button type="button" disabled={busy} className={btnPrimary}
          onClick={() => void run(async () => {
            await apiFetch('/api/v1/admin/seo/structured-data', {
              method: 'PUT',
              body: JSON.stringify({ ...form, sameAs: form.sameAs.split('\n') }),
            });
            return 'داده ساخت‌یافته ذخیره و روی سایت اعمال شد.';
          })}>
          ذخیره و اعمال روی سایت
        </button>
      </div>
      <details className="rounded-xl bg-slate-50 border border-slate-200 p-3">
        <summary className="font-label text-label-md text-slate-700 cursor-pointer">
          پیش‌نمایش JSON-LD فعلی سایت
        </summary>
        <pre className="mt-2 text-[12px] leading-relaxed overflow-x-auto text-slate-700" dir="ltr">
          {JSON.stringify(sd.preview, null, 2)}
        </pre>
      </details>
    </div>
  );
}
