import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ProductImage } from '../components/ProductImage';
import { useApp } from '../context/AppContext';
import { formatToman } from '../data/mockData';
import { apiFetch, type MyAppointmentRow, type TimeSlotItem } from '../lib/api';
import { buildTelegramStartUrl, resolveTelegramBotUrl } from '../lib/telegram';
import { matchesSearch } from '../lib/search';

/**
 * Dedicated graphical environment for the Telegram bot's own work:
 * shop, cart, orders, booking, appointment tracking, barber messaging,
 * support and account — all inside the mini app, never opening site pages.
 * Same database and secure Telegram initData auth as the bot.
 */
type Tab = 'shop' | 'booking' | 'appointments' | 'orders' | 'support' | 'account' | 'owner';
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

const APPT_FA: Record<string, string> = {
  pending: '⏳ در انتظار تأیید سالن', approved: '✅ تأییدشده', upcoming: '📅 پیش‌رو',
  completed: '✔️ انجام‌شده', canceled: '❌ لغوشده', rejected: '⛔ ردشده',
};
const faDateTime = (iso: string) => {
  try {
    return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch { return iso; }
};
const card = 'rounded-3xl bg-surface-container border border-outline/40 p-4';
const input = 'w-full min-h-[48px] rounded-2xl bg-surface border border-outline px-4 outline-none focus:border-primary';
const primaryBtn = 'min-h-[48px] px-4 rounded-full bg-primary text-on-primary font-bold flex items-center justify-center disabled:opacity-50';
const ghostBtn = 'min-h-[44px] px-4 rounded-full border border-outline flex items-center justify-center text-sm';

interface ChatMessage { id: string; sender_role: string; body: string; created_at: string }
interface OrderRow { id: string; order_code?: string; product_name?: string; total_price?: number; status?: string; payment_status?: string; created_at?: string }

export default function MiniAppPage() {
  const { products, salons, productCategories, cart, addToCart, updateCartQty, removeFromCart,
    authUser, refreshAuth, refreshCart, checkoutCart, siteSettings, bootstrapLoading } = useApp();
  const [params] = useSearchParams();
  const initial = params.get('tab');
  const [tab, setTab] = useState<Tab>(
    initial === 'booking' ? 'booking' : initial === 'appointments' ? 'appointments' : 'shop');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [notice, setNotice] = useState('');
  const [tgState, setTgState] = useState<'loading'|'inside'|'outside'|'linked'|'unlinked'>('loading');
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false); const [orderCode, setOrderCode] = useState('');
  const [appointments, setAppointments] = useState<MyAppointmentRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [chatAppt, setChatAppt] = useState<MyAppointmentRow | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [supportText, setSupportText] = useState('');
  const [botRole, setBotRole] = useState<'owner'|'support'|'customer'>('customer');
  const [ownerStats, setOwnerStats] = useState<Record<string, number|string|boolean>|null>(null);
  // Booking flow inside the mini app
  const [salonId, setSalonId] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [slots, setSlots] = useState<TimeSlotItem[]>([]);
  const [slotId, setSlotId] = useState('');
  const salon = salons.find((s) => (s.dbId || s.id) === salonId) ?? null;

  useEffect(() => { void (async () => {
    const tg = await loadTelegram();
    tg?.ready?.(); tg?.expand?.();
    if (!tg?.initData) { setTgState('outside'); return; }
    try {
      const r = await apiFetch<{ linked: boolean; sessionCreated: boolean; botRole?: 'owner'|'support'|'customer' }>('/api/v1/telegram/miniapp/auth', {
        method: 'POST', body: JSON.stringify({ initData: tg.initData }),
      });
      setBotRole(r.botRole ?? 'customer');
      if (r.botRole === 'owner') {
        const owner = await apiFetch<{ stats: Record<string, number|string|boolean> }>('/api/v1/telegram/miniapp/owner', {
          method: 'POST', body: JSON.stringify({ initData: tg.initData }),
        }).catch(() => null);
        if (owner) setOwnerStats(owner.stats);
      }
      setTgState(r.linked ? 'linked' : 'unlinked');
      if (r.sessionCreated) { await refreshAuth(); await refreshCart(); }
    } catch { setTgState('inside'); }
  })(); }, [refreshAuth, refreshCart]);
  useEffect(() => { if (authUser) { setName(authUser.full_name || ''); setPhone(authUser.phone || ''); } }, [authUser]);

  const loadMine = useCallback(async () => {
    if (!authUser) return;
    const [b, o] = await Promise.all([
      apiFetch<{ appointments: MyAppointmentRow[] }>('/api/v1/my/bookings').catch(() => ({ appointments: [] })),
      apiFetch<{ orders: OrderRow[] }>('/api/v1/my/orders').catch(() => ({ orders: [] })),
    ]);
    setAppointments(b.appointments || []);
    setOrders(o.orders || []);
  }, [authUser]);
  useEffect(() => { void loadMine(); }, [loadMine]);

  useEffect(() => {
    if (!salon) { setSlots([]); return; }
    setServiceIds(salon.services[0] ? [salon.services[0].id] : []);
    setSlotId('');
    void apiFetch<{ slots: TimeSlotItem[] }>(`/api/v1/salons/${encodeURIComponent(salon.dbId || salon.id)}/slots`)
      .then((d) => setSlots((d.slots || []).filter((s) => s.status === 'available').slice(0, 60)))
      .catch(() => setSlots([]));
  }, [salonId]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => products.filter((p) =>
    (category === 'all' || p.category === category) &&
    (!query.trim() || matchesSearch(query, [p.name, p.category, p.searchKeywords, p.description]))
  ), [products, category, query]);
  const cartCount = cart.items.reduce((n, i) => n + i.quantity, 0);

  const checkout = async () => {
    if (!authUser) { setTab('account'); setNotice('🔐 برای ثبت سفارش، حساب سایت را به تلگرام متصل کنید.'); return; }
    if (name.trim().length < 3 || !/^09\d{9}$/.test(phone.trim()) || address.trim().length < 10) {
      setNotice('نام، شماره موبایل و نشانی کامل تحویل را وارد کنید.'); return;
    }
    setBusy(true); setNotice('');
    try {
      const r = await checkoutCart({ customerName: name.trim(), customerPhone: phone.trim(),
        deliveryMethod: 'city_courier', deliveryAddress: address.trim() });
      setOrderCode(r.orderCode); setNotice('✅ سفارش ثبت شد. برای پرداخت کارت‌به‌کارت به ربات برگردید.');
      void loadMine();
    } catch (e) { setNotice(e instanceof Error ? e.message : 'ثبت سفارش انجام نشد.'); }
    finally { setBusy(false); }
  };

  const book = async () => {
    const slot = slots.find((s) => s.id === slotId);
    if (!salon || !slot || !serviceIds.length) { setNotice('سالن، خدمت و زمان آزاد را انتخاب کنید.'); return; }
    if (name.trim().length < 3 || !/^09\d{9}$/.test(phone.trim())) { setNotice('نام و شماره موبایل را کامل وارد کنید.'); return; }
    setBusy(true); setNotice('');
    try {
      const r = await apiFetch<{ appointment: { booking_code: string } }>('/api/v1/bookings', {
        method: 'POST',
        body: JSON.stringify({
          salonId: salon.dbId || salon.id, barberId: slot.barber_id, slotId: slot.id,
          serviceIds, customerName: name.trim(), customerPhone: phone.trim(), notifyTelegram: true,
        }),
      });
      setNotice(`✅ نوبت ${r.appointment.booking_code} ثبت شد و در انتظار تأیید سالن است.`);
      setTab('appointments'); void loadMine();
    } catch (e) { setNotice(e instanceof Error ? e.message : 'ثبت نوبت انجام نشد.'); }
    finally { setBusy(false); }
  };

  const openChat = async (a: MyAppointmentRow) => {
    setChatAppt(a); setChatMessages([]);
    try {
      const r = await apiFetch<{ messages: ChatMessage[] }>(`/api/v1/my/bookings/${encodeURIComponent(a.id)}/messages`);
      setChatMessages(r.messages || []);
    } catch { setNotice('دریافت پیام‌های هماهنگی انجام نشد.'); }
  };
  const sendChat = async () => {
    if (!chatAppt || chatText.trim().length < 2) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ messages: ChatMessage[] }>(`/api/v1/my/bookings/${encodeURIComponent(chatAppt.id)}/messages`, {
        method: 'POST', body: JSON.stringify({ body: chatText.trim() }),
      });
      setChatMessages(r.messages || []); setChatText('');
      setNotice('💬 پیام برای آرایشگر ارسال شد.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'ارسال پیام انجام نشد.'); }
    finally { setBusy(false); }
  };
  const cancelAppt = async (a: MyAppointmentRow) => {
    if (!window.confirm(`نوبت ${a.booking_code} لغو شود؟`)) return;
    try {
      await apiFetch(`/api/v1/my/bookings/${encodeURIComponent(a.id)}/cancel`, { method: 'POST' });
      setNotice('❌ نوبت لغو شد.'); void loadMine();
    } catch (e) { setNotice(e instanceof Error ? e.message : 'لغو نوبت انجام نشد.'); }
  };

  const tabs: Array<[Tab, string]> = [
    ['shop', '🛍️ فروشگاه'], ['booking', '📅 رزرو'], ['appointments', '🗓️ نوبت‌ها'],
    ['orders', '📦 سفارش‌ها'], ['support', '💬 پشتیبانی'], ['account', '👤 حساب'],
    ...(botRole === 'owner' ? [['owner', '👑 مالک'] as [Tab, string]] : []),
  ];
  const upcoming = appointments.filter((a) => ['pending', 'approved', 'upcoming'].includes(a.status));

  return (
    <main dir="rtl" className="min-h-screen bg-surface text-pearl pb-28">
      <header className="sticky top-0 z-20 backdrop-blur bg-surface/90 border-b border-outline/40 px-4 pt-4 pb-3">
        <div className="max-w-3xl mx-auto">
          <p className="text-primary font-bold text-lg">✨ آرایشگاه‌یار</p>
          <p className="text-sm text-on-surface-variant">مینی‌اپ ربات؛ پیدا کن، مقایسه کن، نوبت بگیر</p>
          <p className="text-xs mt-1 text-on-surface-variant">
            {tgState === 'linked' ? '✅ حساب تلگرام شما متصل است.' :
             tgState === 'unlinked' ? '🔐 تلگرام شما شناخته شد؛ حساب سایت هنوز متصل نیست.' :
             tgState === 'outside' ? '📱 برای ورود خودکار، این صفحه را از داخل ربات باز کنید.' : '⏳ در حال اتصال امن به تلگرام…'}
          </p>
        </div>
      </header>
      <section className="max-w-3xl mx-auto px-4 py-4">
        {notice && <div className="mb-4 rounded-2xl border border-primary/40 bg-primary/10 p-3 text-sm">{notice}</div>}

        {tab === 'shop' && <>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 جستجوی محصول یا برند"
            className={`${input} min-h-[48px] rounded-2xl`} />
          <div className="flex gap-2 overflow-x-auto py-3">
            {['all', ...productCategories.filter(c=>c.isActive).map(c=>c.name)].map((c) => (
              <button key={c} onClick={() => setCategory(c)}
                className={`shrink-0 min-h-[40px] px-4 rounded-full border ${category===c?'bg-primary text-on-primary border-primary':'border-outline'}`}>
                {c === 'all' ? '🗂️ همه' : c}</button>))}
          </div>
          {bootstrapLoading ? <p className="py-10 text-center">⏳ در حال دریافت محصولات…</p> :
          <div className="grid grid-cols-2 gap-3">
            {visible.map((p) => <article key={p.id} className="rounded-3xl overflow-hidden bg-surface-container border border-outline/40">
              <div className="aspect-square"><ProductImage src={p.cardImage || p.image} alt={p.name} focal={p.imageFocal} className="aspect-square w-full" /></div>
              <div className="p-3">
                <h2 title={p.name} className="font-bold text-sm leading-6 min-h-12 line-clamp-3 break-words">{p.name}</h2>
                <p className="text-primary font-bold mt-1">{formatToman(p.price)}</p>
                <p className="text-xs text-on-surface-variant">{(p.stockQty ?? 1) > 0 ? '✅ موجود' : '❌ ناموجود'}</p>
                <button disabled={(p.stockQty ?? 1) <= 0} onClick={async () => { await addToCart(p.dbId || p.id); setNotice('🧺 به سبد خرید اضافه شد.'); }}
                  className="mt-3 w-full min-h-[44px] rounded-full bg-primary text-on-primary font-bold disabled:opacity-40">🧺 افزودن به سبد</button>
                <a className="mt-2 w-full min-h-[40px] rounded-full border border-outline flex items-center justify-center text-sm"
                  href={buildTelegramStartUrl(siteSettings, `product_${p.dbId || p.id}_1`)}>⚡ خرید سریع در ربات</a>
              </div></article>)}
          </div>}
          {!bootstrapLoading && !visible.length && <p className="py-10 text-center">محصولی پیدا نشد.</p>}
          {cart.items.length > 0 && <div className={`${card} mt-4 grid gap-3`}>
            <h2 className="font-bold">🧺 سبد خرید ({cartCount.toLocaleString('fa-IR')})</h2>
            {cart.items.map((i) => <div key={i.productId} className="flex items-center gap-2">
              <b className="flex-1 min-w-0 break-words text-sm">{i.name}</b>
              <button className="w-10 h-10 rounded-full border border-outline" aria-label="افزایش تعداد" onClick={() => void updateCartQty(i.productId, i.quantity + 1)}>➕</button>
              <span className="min-w-6 text-center">{i.quantity.toLocaleString('fa-IR')}</span>
              <button className="w-10 h-10 rounded-full border border-outline" aria-label="کاهش تعداد" onClick={() => void updateCartQty(i.productId, Math.max(1, i.quantity - 1))}>➖</button>
              <button className="min-h-[40px] px-3 rounded-full border border-red-400 text-red-300 text-sm" onClick={() => void removeFromCart(i.productId)}>🗑️ حذف</button>
            </div>)}
            <p>جمع قابل پرداخت: <b className="text-primary">{formatToman(cart.totalAmount)}</b></p>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="👤 نام و نام خانوادگی" className={input} />
            <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="📱 شماره موبایل" inputMode="tel" className={input} />
            <textarea value={address} onChange={e=>setAddress(e.target.value)} placeholder="📍 نشانی کامل تحویل و کد پستی" className="min-h-24 rounded-2xl bg-surface border border-outline p-4" />
            <button disabled={busy} onClick={() => void checkout()} className="min-h-[52px] rounded-full bg-emerald-500 text-white font-bold disabled:opacity-50">{busy ? '⏳ در حال ثبت…' : '✅ ثبت سفارش و ادامه پرداخت'}</button>
            {orderCode && <a href={resolveTelegramBotUrl(siteSettings)} className={primaryBtn}>💳 پرداخت سفارش {orderCode} در ربات</a>}
          </div>}
        </>}

        {tab === 'booking' && <div className="grid gap-3">
          <h2 className="font-bold text-lg">📅 رزرو نوبت</h2>
          {salons.map((s) => <article key={s.id} className={card}>
            <h3 className="font-bold">💈 {s.name}</h3>
            <p className="text-sm text-on-surface-variant mt-1">📍 {s.neighborhood} · 🕐 {s.hoursLabel}</p>
            <p className="text-sm mt-2">شروع قیمت: {formatToman(s.basePrice)}</p>
            <button onClick={() => setSalonId(s.dbId || s.id)} className={`mt-3 w-full ${salonId === (s.dbId || s.id) ? primaryBtn : ghostBtn}`}>
              {salonId === (s.dbId || s.id) ? '✅ انتخاب شده' : '📅 انتخاب این سالن'}</button>
          </article>)}
          {!salons.length && !bootstrapLoading && <p className="py-10 text-center">سالنی برای رزرو ثبت نشده است.</p>}
          {salon && <div className={`${card} grid gap-3`}>
            <h3 className="font-bold">✂️ خدمت‌های {salon.name}</h3>
            <div className="flex flex-wrap gap-2">
              {salon.services.map((sv) => <button key={sv.id}
                onClick={() => setServiceIds((prev) => prev.includes(sv.id) ? prev.filter((x) => x !== sv.id) : [...prev, sv.id])}
                className={`min-h-[44px] px-3 rounded-full border text-sm ${serviceIds.includes(sv.id) ? 'bg-primary text-on-primary border-primary' : 'border-outline'}`}>
                {serviceIds.includes(sv.id) ? '✅ ' : ''}{sv.name} · {formatToman(sv.price)}</button>)}
            </div>
            <h3 className="font-bold">🕐 زمان‌های آزاد</h3>
            {slots.length ? <div className="grid grid-cols-2 gap-2">
              {slots.map((sl) => <button key={sl.id} onClick={() => setSlotId(sl.id)}
                className={`min-h-[48px] px-2 rounded-2xl border text-sm ${slotId === sl.id ? 'bg-primary text-on-primary border-primary' : 'border-outline'}`}>
                {faDateTime(sl.start_at)}<br /><span className="text-xs">💈 {sl.barber_name}</span></button>)}
            </div> : <p className="text-sm text-on-surface-variant">زمان آزادی برای این سالن ثبت نشده است.</p>}
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="👤 نام و نام خانوادگی" className={input} />
            <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="📱 شماره موبایل" inputMode="tel" className={input} />
            <button disabled={busy || !slotId} onClick={() => void book()} className={primaryBtn}>{busy ? '⏳ در حال ثبت…' : '✅ ثبت نوبت'}</button>
          </div>}
        </div>}

        {tab === 'appointments' && <div className="grid gap-3">
          <h2 className="font-bold text-lg">🗓️ نوبت‌های من</h2>
          {!authUser && <p className={card}>🔐 برای دیدن نوبت‌ها حساب را متصل کنید؛ از برگه «حساب» راهنمایی را ببینید.</p>}
          {authUser && !upcoming.length && <p className="py-8 text-center">نوبت آینده‌ای ندارید.</p>}
          {upcoming.map((a) => <article key={a.id} className={`${card} grid gap-2`}>
            <p className="font-bold">🎟️ {a.booking_code} — {a.salon_name}</p>
            <p className="text-sm">✂️ {a.services_text} · 💈 آرایشگر: {a.barber_name}</p>
            <p className="text-sm">🕐 {faDateTime(a.start_at)} · {formatToman(a.price)}</p>
            <p className="text-sm">{APPT_FA[a.status] ?? a.status}</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void openChat(a)} className={primaryBtn}>💬 پیام به آرایشگر</button>
              <button onClick={() => { void openChat(a); setChatText('سلام، برای جابه‌جایی این نوبت هماهنگ کنیم؟ زمان پیشنهادی من: '); }} className={ghostBtn}>🔁 درخواست جابه‌جایی</button>
              <button onClick={() => void cancelAppt(a)} className="min-h-[44px] px-4 rounded-full border border-red-400 text-red-300 text-sm">❌ لغو نوبت</button>
            </div>
            {chatAppt?.id === a.id && <div className="grid gap-2 border-t border-outline/40 pt-3">
              {chatMessages.map((m) => <div key={m.id}
                className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender_role === 'customer' ? 'bg-primary/15 self-start' : 'bg-surface self-end border border-outline/40'}`}>
                <b>{m.sender_role === 'customer' ? '👤 شما' : '💈 آرایشگر'}:</b> {m.body}
                <span className="block text-[11px] text-on-surface-variant mt-1">{faDateTime(m.created_at)}</span>
              </div>)}
              {!chatMessages.length && <p className="text-sm text-on-surface-variant">هنوز پیامی نیست؛ اولین پیام هماهنگی را بفرستید. شماره تماس نفرستید.</p>}
              <textarea value={chatText} onChange={(e) => setChatText(e.target.value)} maxLength={1000}
                placeholder="💬 پیام هماهنگی برای آرایشگر…" className="min-h-20 rounded-2xl bg-surface border border-outline p-3" />
              <button disabled={busy || chatText.trim().length < 2} onClick={() => void sendChat()} className={primaryBtn}>📨 ارسال پیام</button>
            </div>}
          </article>)}
        </div>}

        {tab === 'orders' && <div className="grid gap-3">
          <h2 className="font-bold text-lg">📦 سفارش‌های من</h2>
          {!authUser && <p className={card}>🔐 برای دیدن سفارش‌ها حساب را متصل کنید.</p>}
          {authUser && !orders.length && <p className="py-8 text-center">سفارشی ندارید.</p>}
          {orders.map((o) => <article key={o.id} className={card}>
            <p className="font-bold">🧾 {o.order_code ?? o.id}</p>
            {o.product_name && <p className="text-sm mt-1 break-words">{o.product_name}</p>}
            <p className="text-sm mt-1">{o.total_price != null ? formatToman(o.total_price) : ''} · {o.payment_status ?? ''} · {o.status ?? ''}</p>
            {o.created_at && <p className="text-xs text-on-surface-variant mt-1">🕐 {faDateTime(o.created_at)}</p>}
          </article>)}
        </div>}

        {tab === 'support' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">💬 پشتیبانی</h2>
          <p className="text-sm leading-7">پیام را همین‌جا بنویسید؛ در ربات ثبت می‌شود و پاسخ پشتیبانی در تلگرام می‌آید.</p>
          <textarea value={supportText} onChange={(e) => setSupportText(e.target.value)} maxLength={2000}
            placeholder="✍️ پیام پشتیبانی…" className="min-h-28 rounded-2xl bg-surface border border-outline p-3" />
          <a className={primaryBtn}
            href={buildTelegramStartUrl(siteSettings, 'support')}>
            📨 ارسال در ربات</a>
          <a href={resolveTelegramBotUrl(siteSettings)} className={ghostBtn}>🤖 باز کردن ربات</a>
        </div>}

        {tab === 'owner' && botRole === 'owner' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">👑 پنل مالک ربات</h2>
          <p className="text-sm text-on-surface-variant">این بخش فقط برای مالک است؛ مدیر و پشتیبان آن را نمی‌بینند.</p>
          {ownerStats ? <div className="grid grid-cols-2 gap-2 text-sm">
            <p>👥 کاربران ربات: <b>{Number(ownerStats.users).toLocaleString('fa-IR')}</b></p>
            <p>🧾 رسید در انتظار: <b>{Number(ownerStats.pendingReceipts).toLocaleString('fa-IR')}</b></p>
            <p>💬 تیکت باز: <b>{Number(ownerStats.openTickets).toLocaleString('fa-IR')}</b></p>
            <p>🛡️ پشتیبان فعال: <b>{Number(ownerStats.activeSupport).toLocaleString('fa-IR')}</b></p>
            <p>📦 سفارش پرداخت‌شده: <b>{Number(ownerStats.paidOrders).toLocaleString('fa-IR')}</b></p>
            <p>💳 کارت‌به‌کارت: <b>{ownerStats.cardEnabled ? `فعال، پایان ${ownerStats.cardLast4}` : 'غیرفعال یا ناقص'}</b></p>
          </div> : <p className="text-sm">⏳ در حال دریافت آمار مالک…</p>}
          <p className="text-sm">💳 تنظیمات کارت، ساخت و لغو پشتیبان و پیام همگانی از پنل مالک در ربات و سایت انجام می‌شود.</p>
        </div>}

        {tab === 'account' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">👤 حساب من</h2>
          {authUser ? <><p>✅ {authUser.full_name}</p>
            <p className="text-sm text-on-surface-variant">حساب شما فعال است؛ سبد، سفارش و نوبت‌ها با همان حساب ثبت می‌شود.</p>
            <button onClick={() => setTab('appointments')} className={primaryBtn}>🗓️ نوبت‌های من</button>
            <button onClick={() => setTab('orders')} className={ghostBtn}>📦 سفارش‌های من</button></>
          : <><p className="text-sm leading-7">🔐 برای اتصال، در ربات /link را بزنید و کد اتصال حساب سایت را وارد کنید، یا آی‌دی تلگرام را در حساب سایت ثبت کنید. بعد مینی‌اپ را دوباره باز کنید.</p>
            <a href={resolveTelegramBotUrl(siteSettings)} className={primaryBtn}>🤖 باز کردن ربات و اتصال حساب</a></>}
        </div>}
      </section>
      <nav className="fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur border-t border-outline/40 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto grid gap-1 ${tabs.length > 6 ? 'grid-cols-7' : 'grid-cols-6'}">
          {tabs.map(([id,label]) => <button key={id} onClick={() => setTab(id)}
            className={`min-h-[52px] rounded-2xl text-[11px] sm:text-sm font-bold px-0.5 ${tab===id?'bg-primary text-on-primary':'text-on-surface-variant'}`}>{label}</button>)}
        </div>
      </nav>
    </main>
  );
}
