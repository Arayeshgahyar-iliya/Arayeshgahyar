import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { PORTAL_ROUTES } from '../lib/routes';
import { matchesSearch, normalizeSearchText } from '../lib/search';

interface Item { group: string; label: string; hint: string; to: string; keywords: string; action?: 'cart' }

// Customer search only: salons, barbers, services, products and the
// customer's own tools. Articles and unrelated pages never appear here.
const PAGES: Item[] = [
  ['💈 آرایشگاه‌ها', '/salons', 'سالن شیراز محله نقشه', 'آرایشگاه‌های شیراز روی نقشه'],
  ['📅 رزرو نوبت', '/booking', 'نوبت آرایشگاه تقویم', 'رزرو آنلاین نوبت'],
  ['🛍️ فروشگاه', '/store', 'محصول خرید کالا', 'محصولات مراقبت و اصلاح'],
  ['🧺 سبد خرید', '#cart', 'سبد پرداخت خرید کارت به کارت رسید واریز شماره کارت', 'ادامه خرید و پرداخت کارت‌به‌کارت'],
  ['📦 پیگیری سفارش و رسید پرداخت', '/account?tab=orders', 'سفارش رسید ارسال کارت به کارت پرداخت واریز فیش', 'وضعیت سفارش‌ها و رسید کارت‌به‌کارت'],
  ['💬 پشتیبانی', '/contact', 'پشتیبانی پیام تماس', 'ارتباط با پشتیبانی'],
  ['👤 ورود یا ثبت‌نام', '/login', 'حساب ورود ثبت نام', 'حساب کاربری من'],
].map(([label, to, keywords, hint]) => ({ group: 'دسترسی سریع', label, hint, to, keywords }));

const POPULAR = ['اصلاح مو', 'اصلاح ریش', 'رنگ مو', 'ماشین اصلاح', 'رزرو نوبت', 'آرایشگاه نزدیک'];

const ACCOUNT: Item[] = [
  ['نوبت‌های من', 'bookings', 'نوبت رزرو لغو'], ['سفارش‌های من و رسید کارت‌به‌کارت', 'orders', 'سفارش رسید پرداخت ارسال کارت به کارت واریز فیش شماره کارت'],
  ['اعلان‌ها', 'notifications', 'اعلان پیام'], ['ذخیره‌شده‌ها', 'saved', 'علاقه مندی ذخیره'],
  ['نشانی‌ها', 'addresses', 'آدرس کد پستی'], ['رمز و امنیت', 'security', 'رمز تلگرام ربات ورود دو مرحله ای'],
  ['مشخصات من', 'profile', 'نام موبایل ایمیل پروفایل'],
].map(([label, tab, keywords]) => ({ group: '👤 حساب من', label, hint: 'ابزار حساب کاربری', to: `/account?tab=${tab}`, keywords }));

const OWNER: [string, string, string][] = [
  ['نمای کلی مالک', 'overview', 'داشبورد آمار'], ['سالن‌ها در پنل مالک', 'supervision', 'سالن تایید تعلیق'],
  ['محصولات فروشگاه در پنل مالک', 'store', 'محصول موجودی قیمت عکس'], ['کدهای تخفیف', 'discounts', 'تخفیف کوپن جشنواره'],
  ['🛡️ مدیر ربات و پرداخت کارت‌به‌کارت', 'orders?tab=receipts', 'مدیر ربات مالک ربات پشتیبان ربات کارت به کارت رسید پرداخت واریز شماره کارت صاحب کارت فیش تراکنش کارت'],
  ['سفارش‌ها و ارسال', 'orders', 'سفارش ارسال پیگیری تحویل'], ['مالی و کمیسیون', 'ledger', 'مالی کمیسیون تسویه'],
  ['کاربران و بازیابی حساب', 'users', 'کاربر رمز حساب'], ['مدیران و دسترسی‌ها', 'admins', 'مدیر مدیر کل دسترسی نقش پشتیبان مالک'],
  ['ظاهر سایت و نور بالای صفحه', 'appearance', 'ظاهر رنگ تم نور زرد لوگو'], ['مدیریت سئو', 'seo', 'سئو متا مقاله گوگل هوش مصنوعی'],
  ['درگاه پرداخت و سرویس‌ها', 'integrations', 'درگاه زرین پال تلگرام ربات ایمیل سرویس'], ['گزارش فعالیت و امنیت', 'audit', 'امنیت گزارش لاگ'],
  ['درخواست‌های همکاری', 'partners', 'همکاری ثبت سالن'], ['آرایشگران', 'barbers', 'آرایشگر استادکار'], ['شکایات و پشتیبانی', 'support', 'شکایت پیام تیکت'], ['صفحات سایت', 'pages', 'صفحه محتوا قوانین'], ['امکانات سایت', 'flags', 'امکانات ویژگی'],
];
const ADMIN: [string, string, string, string][] = [
  ['نمای کلی مدیر', 'overview', 'داشبورد آمار', 'reports.view'], ['سالن‌ها در پنل مدیر', 'salons', 'سالن تایید', 'salons.manage'],
  ['نوبت‌ها در پنل مدیر', 'bookings', 'نوبت رزرو', 'appointments.manage'], ['💳 پرداخت کارت‌به‌کارت و رسیدها', 'orders?tab=receipts', 'کارت به کارت رسید پرداخت واریز فیش شماره کارت تراکنش کارت', 'orders.manage'],
  ['سفارش‌ها و ارسال', 'orders', 'سفارش ارسال پیگیری تحویل', 'orders.manage'],
  ['محصولات فروشگاه', 'store', 'محصول موجودی قیمت عکس', 'products.edit'], ['کدهای تخفیف', 'discounts', 'تخفیف کوپن', 'discounts.manage'],
  ['مدیریت سئو', 'seo', 'سئو متا مقاله گوگل هوش مصنوعی', 'seo.manage'], ['کاربران', 'users', 'کاربر حساب رمز', 'users.manage'],
  ['شکایات و نظرات', 'complaints', 'شکایت نظر پشتیبانی', 'complaints.manage'],
  ['آرایشگران', 'barbers', 'آرایشگر استادکار', 'barbers.assign'], ['درخواست‌های همکاری', 'partners', 'همکاری ثبت سالن', 'salons.manage'], ['آمار و گزارش', 'reports', 'آمار گزارش', 'reports.view'], ['پیام‌ها', 'messages', 'پیام تماس', 'complaints.manage'], ['صفحات سایت', 'pages', 'صفحه محتوا', 'settings.manage'], ['ارسال اعلان', 'content', 'اعلان پیام همگانی', 'notifications.send'],
];
const BARBER: [string, string, string][] = [
  ['نوبت‌های سالن', 'appointments', 'نوبت مشتری تقویم'], ['زمان‌های کاری', 'slots', 'ساعت کاری زمان خالی'],
  ['خدمت‌های سالن', 'services', 'خدمت قیمت اصلاح'], ['نظرات مشتریان', 'reviews', 'نظر امتیاز'],
  ['تیم سالن', 'team', 'تیم همکار آرایشگر'], ['پروفایل سالن', 'profile', 'پروفایل مشخصات'], ['تأیید سالن', 'verification', 'تایید مدارک نشان'], ['آمار سالن', 'analytics', 'آمار گزارش'],
];

export function GlobalSearch({ variant = 'icon', autoOpen = false, onClose }: {
  variant?: 'icon' | 'bar';
  /** Layout lazy-loads this on first open and mounts it already open. */
  autoOpen?: boolean;
  onClose?: () => void;
} = {}) {
  const { salons, products, authUser, hasPermission, featureFlags, openCartDrawer } = useApp();
  const navigate = useNavigate();
  const [open, setOpenState] = useState(autoOpen);
  const setOpen = (value: boolean) => {
    setOpenState(value);
    if (!value) onClose?.();
  };
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 30); }, [open]);

  const items = useMemo<Item[]>(() => {
    const storeEnabled = featureFlags.store !== false;
    const list: Item[] = PAGES
      .filter((item) => storeEnabled || (item.to !== '/store' && item.to !== '#cart'))
      .filter((item) => authUser ? item.to !== '/login' : item.to !== '/account?tab=orders')
      .map((item) => item.to === '#cart' ? { ...item, action: 'cart' as const } : item);
    for (const s of salons) {
      list.push({ group: '💈 آرایشگاه‌ها', label: s.name, hint: s.neighborhood || s.address || 'آرایشگاه', to: `/salon/${s.id}`, keywords: `${s.neighborhood} ${s.address} ${(s.services||[]).map(x=>x.name).join(' ')}` });
      for (const b of s.barbers || []) list.push({ group: '✂️ آرایشگرها', label: b.name, hint: s.name, to: `/booking/${s.id}`, keywords: `${b.specialty || ''} ${s.name}` });
      for (const sv of s.services || []) list.push({ group: '💇 خدمت‌ها', label: sv.name, hint: s.name, to: `/booking/${s.id}`, keywords: `${s.name} ${s.neighborhood}` });
    }
    for (const p of products) list.push({ group: '🛍️ محصولات فروشگاه', label: p.name, hint: p.category || 'محصول', to: `/product/${p.id}`, keywords: `${p.category || ''} ${p.searchKeywords || ''} ${p.description || ''}` });
    if (authUser) {
      list.push(...ACCOUNT);
      if (authUser.role === 'owner') list.push(...OWNER.map(([label, id, keywords]) => ({ group: 'پنل مالک', label, hint: 'ابزار مالک', to: id === 'overview' ? PORTAL_ROUTES.owner : `${PORTAL_ROUTES.owner}/${id}`, keywords })));
      if (authUser.role === 'admin') list.push(...ADMIN.filter(([, , , perm]) => hasPermission(perm)).map(([label, id, keywords]) => ({ group: 'پنل مدیر', label, hint: 'ابزار مدیر', to: id === 'overview' ? PORTAL_ROUTES.admin : `${PORTAL_ROUTES.admin}/${id}`, keywords })));
      if (authUser.role === 'barber') list.push(...BARBER.map(([label, tab, keywords]) => ({ group: 'پنل آرایشگاه', label, hint: 'ابزار سالن', to: `${PORTAL_ROUTES.barber}?tab=${tab}`, keywords })));
    }
    return list;
  }, [salons, products, authUser, hasPermission, featureFlags]);

  const results = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return items.slice(0, 12);
    const words = q.split(' ').filter(Boolean);
    return items
      .map((item) => {
        const label = normalizeSearchText(item.label);
        const score = !matchesSearch(query, [item.label, item.hint, item.keywords])
          ? 99
          : label === q
            ? 0
            : label.startsWith(q)
              ? 1
              : label.includes(q) || label.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))
                ? 2
                : normalizeSearchText(item.keywords).includes(q)
                  ? 3
                  : 4;
        return { item, score };
      })
      .filter((r) => r.score < 99)
      .sort((a, b) => a.score - b.score)
      .slice(0, 30)
      .map((r) => r.item);
  }, [items, query]);

  const choose = (item: Item) => { setOpen(false); setQuery(''); if (item.action === 'cart') { openCartDrawer(); return; } navigate(item.to); };
  let lastGroup = '';

  return (
    <>
      {variant === 'bar' ? (
        <button type="button" onClick={() => setOpen(true)} aria-label="جستجوی سراسری سایت"
          className="flex w-full min-w-0 items-center gap-2 h-11 px-3.5 rounded-xl bg-surface-container border border-outline text-right hover:border-primary transition-colors">
          <span className="material-symbols-outlined text-title-md text-primary shrink-0" aria-hidden="true">search</span>
          <span className="truncate font-label text-label-md text-on-surface-variant">جستجوی سالن، خدمت یا محصول…</span>
        </button>
      ) : (
      <button type="button" onClick={() => setOpen(true)} aria-label="جستجوی سراسری سایت"
        className="inline-flex items-center justify-center gap-2 w-11 h-11 rounded-xl bg-surface-container border border-outline text-pearl hover:border-primary transition-colors shrink-0">
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">search</span>
      </button>
      )}
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="جستجوی سراسری">
          <button type="button" aria-label="بستن جستجو" className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[82dvh] flex flex-col rounded-2xl bg-surface-container-high border border-outline shadow-2xl overflow-hidden mt-1 sm:mt-10">
            <div className="flex items-center gap-2 p-3 border-b border-outline-variant">
              <span className="material-symbols-outlined text-primary shrink-0" aria-hidden="true">search</span>
              <input ref={inputRef} value={query} onChange={(e) => { setQuery(e.target.value); setHighlight(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => Math.min(results.length - 1, h + 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => Math.max(0, h - 1)); }
                  if (e.key === 'Enter' && results[highlight]) choose(results[highlight]);
                }}
                placeholder="سالن، آرایشگر، خدمت، محصول یا ابزار…"
                aria-label="جستجو در سایت" className="flex-1 min-w-0 bg-transparent outline-none text-body-md text-pearl placeholder:text-on-surface-variant min-h-[44px]" />
              <button type="button" onClick={() => setOpen(false)} aria-label="بستن" className="w-11 h-11 shrink-0 rounded-xl hover:bg-surface-container text-pearl">×</button>
            </div>
            <div className="overflow-y-auto p-2" role="listbox" aria-label="نتیجه‌های جستجو">
              {!query.trim() && (
                <div className="px-3 pt-3 pb-1">
                  <p className="font-label text-label-sm text-primary pb-2">🔥 جستجوهای محبوب</p>
                  <div className="flex flex-wrap gap-2">
                    {POPULAR.map((word) => (
                      <button key={word} type="button" onClick={() => setQuery(word)}
                        className="min-h-[40px] px-3 rounded-full border border-outline font-label text-label-sm text-pearl hover:border-primary">
                        {word}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {results.length === 0 && (
                <div className="p-6 text-center">
                  <p className="text-3xl" aria-hidden="true">🔍</p>
                  <p className="mt-2 font-label text-label-md text-pearl">چیزی با «{query.trim()}» پیدا نشد</p>
                  <p className="mt-1 text-body-sm text-on-surface-variant">نام سالن یا محصول را کوتاه‌تر بنویسید، یا از جستجوهای محبوب انتخاب کنید.</p>
                  <button type="button" onClick={() => setQuery('')}
                    className="mt-3 min-h-[44px] px-4 rounded-full border border-outline font-label text-label-sm text-pearl hover:border-primary">
                    پاک‌کردن جستجو
                  </button>
                </div>
              )}
              {results.map((item, i) => {
                const group = item.group !== lastGroup ? item.group : '';
                lastGroup = item.group;
                return (
                  <React.Fragment key={`${item.to}-${item.label}-${i}`}>
                    {group && <p className="px-3 pt-3 pb-1 font-label text-label-sm text-primary">{group}</p>}
                    <button type="button" role="option" aria-selected={i === highlight} onMouseEnter={() => setHighlight(i)} onClick={() => choose(item)}
                      className={`w-full min-h-[48px] px-3 py-2 rounded-xl text-right flex items-center justify-between gap-3 ${i === highlight ? 'bg-primary/15' : 'hover:bg-surface-container'}`}>
                      <span className="min-w-0"><span className="block truncate font-label text-label-md text-pearl">{item.label}</span>
                      <span className="block truncate text-body-sm text-on-surface-variant">{item.hint}</span></span>
                      <span className="material-symbols-outlined text-on-surface-variant shrink-0" aria-hidden="true">arrow_back</span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
            <p className="hidden sm:block px-4 py-2 border-t border-outline-variant text-body-sm text-on-surface-variant">🔍 نام سالن، آرایشگر، خدمت یا محصول را بنویسید.</p>
          </div>
        </div>
      )}
    </>
  );
}
