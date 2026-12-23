import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ProductImage } from '../components/ProductImage';
import { useApp } from '../context/AppContext';
import { formatToman } from '../data/mockData';
import { apiFetch } from '../lib/api';
import { buildTelegramStartUrl, resolveTelegramBotUrl } from '../lib/telegram';

type Tab = 'shop' | 'booking' | 'cart' | 'account';
type TgWebApp = {
  initData?: string; ready?: () => void; expand?: () => void;
  HapticFeedback?: { impactOccurred?: (s: string) => void };
};
declare global { interface Window { Telegram?: { WebApp?: TgWebApp } } }

async function loadTelegram(): Promise<TgWebApp | null> {
  if (window.Telegram?.WebApp) return window.Telegram.WebApp;
  await new Promise<void>((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.onload = () => resolve(); s.onerror = () => resolve();
    document.head.appendChild(s);
    window.setTimeout(resolve, 2500);
  });
  return window.Telegram?.WebApp ?? null;
}

export default function MiniAppPage() {
  const { products, salons, productCategories, cart, addToCart, updateCartQty, removeFromCart,
    authUser, refreshAuth, refreshCart, checkoutCart, siteSettings, bootstrapLoading } = useApp();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'booking' ? 'booking' : 'shop');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [notice, setNotice] = useState('');
  const [tgState, setTgState] = useState<'loading'|'inside'|'outside'|'linked'|'unlinked'>('loading');
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false); const [orderCode, setOrderCode] = useState('');

  useEffect(() => { void (async () => {
    const tg = await loadTelegram();
    tg?.ready?.(); tg?.expand?.();
    if (!tg?.initData) { setTgState('outside'); return; }
    try {
      const r = await apiFetch<{ linked: boolean; sessionCreated: boolean }>('/api/v1/telegram/miniapp/auth', {
        method: 'POST', body: JSON.stringify({ initData: tg.initData }),
      });
      setTgState(r.linked ? 'linked' : 'unlinked');
      if (r.sessionCreated) { await refreshAuth(); await refreshCart(); }
    } catch { setTgState('inside'); }
  })(); }, [refreshAuth, refreshCart]);
  useEffect(() => { if (authUser) { setName(authUser.full_name || ''); setPhone(authUser.phone || ''); } }, [authUser]);

  const visible = useMemo(() => products.filter((p) =>
    (category === 'all' || p.category === category) &&
    (!query.trim() || `${p.name} ${p.category} ${p.searchKeywords || ''}`.includes(query.trim()))
  ), [products, category, query]);
  const cartCount = cart.items.reduce((n, i) => n + i.quantity, 0);

  const checkout = async () => {
    if (!authUser) { setTab('account'); setNotice('برای ثبت سفارش، حساب سایت را به تلگرام متصل کنید.'); return; }
    if (name.trim().length < 3 || !/^09\d{9}$/.test(phone.trim()) || address.trim().length < 10) {
      setNotice('نام، شماره موبایل و نشانی کامل تحویل را وارد کنید.'); return;
    }
    setBusy(true); setNotice('');
    try {
      const r = await checkoutCart({ customerName: name.trim(), customerPhone: phone.trim(),
        deliveryMethod: 'city_courier', deliveryAddress: address.trim() });
      setOrderCode(r.orderCode); setNotice('سفارش ثبت شد. برای پرداخت کارت‌به‌کارت به ربات برگردید.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'ثبت سفارش انجام نشد.'); }
    finally { setBusy(false); }
  };

  const tabs: Array<[Tab, string]> = [['shop','فروشگاه'],['booking','رزرو نوبت'],['cart',`سبد${cartCount ? ` (${cartCount.toLocaleString('fa-IR')})` : ''}`],['account','حساب من']];
  return (
    <main dir="rtl" className="min-h-screen bg-surface text-pearl pb-24">
      <header className="sticky top-0 z-20 backdrop-blur bg-surface/90 border-b border-outline/40 px-4 pt-4 pb-3">
        <div className="max-w-3xl mx-auto">
          <p className="text-primary font-bold text-lg">آرایشگاه‌یار</p>
          <p className="text-sm text-on-surface-variant">پیدا کن، مقایسه کن، نوبت بگیر</p>
          <p className="text-xs mt-1 text-on-surface-variant">
            {tgState === 'linked' ? 'حساب تلگرام شما به سایت متصل است.' :
             tgState === 'unlinked' ? 'تلگرام شما شناخته شد؛ حساب سایت هنوز متصل نیست.' :
             tgState === 'outside' ? 'برای ورود خودکار، این صفحه را از داخل ربات باز کنید.' : 'در حال اتصال امن به تلگرام…'}
          </p>
        </div>
      </header>
      <section className="max-w-3xl mx-auto px-4 py-4">
        {notice && <div className="mb-4 rounded-2xl border border-primary/40 bg-primary/10 p-3 text-sm">{notice}</div>}
        {tab === 'shop' && <>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجوی محصول یا برند"
            className="w-full min-h-[48px] rounded-2xl bg-surface-container border border-outline px-4 outline-none focus:border-primary" />
          <div className="flex gap-2 overflow-x-auto py-3">
            {['all', ...productCategories.filter(c=>c.isActive).map(c=>c.name)].map((c) => (
              <button key={c} onClick={() => setCategory(c)}
                className={`shrink-0 min-h-[40px] px-4 rounded-full border ${category===c?'bg-primary text-on-primary border-primary':'border-outline'}`}>
                {c === 'all' ? 'همه' : c}</button>))}
          </div>
          {bootstrapLoading ? <p className="py-10 text-center">در حال دریافت محصولات…</p> :
          <div className="grid grid-cols-2 gap-3">
            {visible.map((p) => <article key={p.id} className="rounded-3xl overflow-hidden bg-surface-container border border-outline/40">
              <div className="aspect-square"><ProductImage src={p.cardImage || p.image} alt={p.name} focal={p.imageFocal} className="aspect-square w-full" /></div>
              <div className="p-3">
                <h2 title={p.name} className="font-bold text-sm leading-6 min-h-12 line-clamp-3 break-words">{p.name}</h2>
                <p className="text-primary font-bold mt-1">{formatToman(p.price)}</p>
                <p className="text-xs text-on-surface-variant">{(p.stockQty ?? 1) > 0 ? 'موجود' : 'ناموجود'}</p>
                <button disabled={(p.stockQty ?? 1) <= 0} onClick={async () => { await addToCart(p.dbId || p.id); setNotice('به سبد خرید اضافه شد.'); }}
                  className="mt-3 w-full min-h-[44px] rounded-full bg-primary text-on-primary font-bold disabled:opacity-40">افزودن به سبد</button>
                <a className="mt-2 w-full min-h-[40px] rounded-full border border-outline flex items-center justify-center text-sm"
                  href={buildTelegramStartUrl(siteSettings, `product_${p.dbId || p.id}_1`)}>خرید سریع در ربات</a>
              </div></article>)}
          </div>}
          {!bootstrapLoading && !visible.length && <p className="py-10 text-center">محصولی پیدا نشد.</p>}
        </>}
        {tab === 'booking' && <div className="grid gap-3">
          {salons.map((s) => <article key={s.id} className="rounded-3xl bg-surface-container border border-outline/40 p-4">
            <h2 className="font-bold">{s.name}</h2>
            <p className="text-sm text-on-surface-variant mt-1">{s.neighborhood} · {s.hoursLabel}</p>
            <p className="text-sm mt-2">شروع قیمت: {formatToman(s.basePrice)}</p>
            <Link to={`/booking/${encodeURIComponent(s.dbId || s.id)}`} className="mt-3 min-h-[44px] rounded-full bg-primary text-on-primary font-bold flex items-center justify-center">رزرو نوبت</Link>
          </article>)}
          {!salons.length && !bootstrapLoading && <p className="py-10 text-center">سالنی برای رزرو ثبت نشده است.</p>}
        </div>}
        {tab === 'cart' && <div className="grid gap-3">
          {cart.items.map((i) => <div key={i.productId} className="rounded-3xl bg-surface-container border border-outline/40 p-4">
            <div className="flex justify-between gap-3"><b>{i.name}</b><span>{formatToman(i.lineTotal)}</span></div>
            <div className="flex items-center gap-2 mt-3">
              <button className="w-11 h-11 rounded-full border border-outline" onClick={() => void updateCartQty(i.productId, i.quantity + 1)}>+</button>
              <span className="min-w-8 text-center">{i.quantity.toLocaleString('fa-IR')}</span>
              <button className="w-11 h-11 rounded-full border border-outline" onClick={() => void updateCartQty(i.productId, Math.max(1, i.quantity - 1))}>−</button>
              <button className="mr-auto min-h-[44px] px-4 rounded-full border border-red-400 text-red-300" onClick={() => void removeFromCart(i.productId)}>حذف</button>
            </div></div>)}
          {!cart.items.length && <p className="py-10 text-center">سبد خرید خالی است.</p>}
          {cart.items.length > 0 && <div className="rounded-3xl bg-surface-container border border-outline/40 p-4 grid gap-3">
            <p>جمع قابل پرداخت: <b className="text-primary">{formatToman(cart.totalAmount)}</b></p>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="نام و نام خانوادگی" className="min-h-[48px] rounded-2xl bg-surface border border-outline px-4" />
            <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="شماره موبایل" inputMode="tel" className="min-h-[48px] rounded-2xl bg-surface border border-outline px-4" />
            <textarea value={address} onChange={e=>setAddress(e.target.value)} placeholder="نشانی کامل تحویل و کد پستی" className="min-h-24 rounded-2xl bg-surface border border-outline p-4" />
            <button disabled={busy} onClick={() => void checkout()} className="min-h-[52px] rounded-full bg-emerald-500 text-white font-bold disabled:opacity-50">{busy ? 'در حال ثبت…' : 'ثبت سفارش و ادامه پرداخت'}</button>
            {orderCode && <a href={resolveTelegramBotUrl(siteSettings)} className="min-h-[48px] rounded-full bg-primary text-on-primary font-bold flex items-center justify-center">پرداخت سفارش {orderCode} در ربات</a>}
          </div>}
        </div>}
        {tab === 'account' && <div className="rounded-3xl bg-surface-container border border-outline/40 p-5 grid gap-3">
          <h2 className="font-bold text-lg">حساب من</h2>
          {authUser ? <><p>{authUser.full_name}</p><p className="text-sm text-on-surface-variant">حساب سایت شما فعال است و سبد و سفارش‌ها با همان حساب ثبت می‌شود.</p>
            <Link to="/account" className="min-h-[48px] rounded-full bg-primary text-on-primary font-bold flex items-center justify-center">سفارش‌ها و نوبت‌های من</Link></>
          : <><p className="text-sm leading-7">برای اتصال، در سایت وارد حساب شوید، در «حساب من ← رمز و امنیت» آی‌دی تلگرام را وارد کنید یا کد اتصال بگیرید و در ربات /link را بزنید. بعد مینی‌اپ را دوباره باز کنید.</p>
            <Link to="/login" className="min-h-[48px] rounded-full bg-primary text-on-primary font-bold flex items-center justify-center">ورود به حساب سایت</Link>
            <a href={resolveTelegramBotUrl(siteSettings)} className="min-h-[48px] rounded-full border border-outline flex items-center justify-center">باز کردن ربات</a></>}
        </div>}
      </section>
      <nav className="fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur border-t border-outline/40 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto grid grid-cols-4 gap-1">
          {tabs.map(([id,label]) => <button key={id} onClick={() => setTab(id)}
            className={`min-h-[48px] rounded-2xl text-sm font-bold ${tab===id?'bg-primary text-on-primary':'text-on-surface-variant'}`}>{label}</button>)}
        </div>
      </nav>
    </main>
  );
}
