import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ProductImage } from '../components/ProductImage';
import { useApp } from '../context/AppContext';
import { formatToman } from '../data/mockData';
import { apiFetch, type MyAppointmentRow, type TimeSlotItem } from '../lib/api';
import { buildTelegramStartUrl, fetchBotEntryUrl, resolveTelegramBotUrl } from '../lib/telegram';
import { isPaymentSearchIntent, matchesSearch } from '../lib/search';
import { IranProvinceCityFields } from '../components/IranProvinceCityFields';
import { composeIranAddress, isValidIranProvinceCity, isValidPostalCode, normalizePostalCode, parseIranProvinceCity } from '../../shared/iranAddress';

/**
 * Dedicated graphical environment for the Telegram bot's own work:
 * shop, cart, orders, booking, appointment tracking, barber messaging,
 * support and account — all inside the mini app, never opening site pages.
 * Same database and secure Telegram initData auth as the bot.
 */
type Tab = 'shop' | 'booking' | 'appointments' | 'orders' | 'support' | 'account' | 'owner' | 'manager';
type TgWebApp = {
  initData?: string; ready?: () => void; expand?: () => void;
  HapticFeedback?: { impactOccurred?: (s: string) => void };
};
declare global { interface Window { Telegram?: { WebApp?: TgWebApp } } }

function readInitData(): string {
  // No external Telegram script (CSP / Iran access / MITM surface): Telegram
  // puts signed initData in the URL hash; the server verifies its HMAC.
  if (window.Telegram?.WebApp?.initData) return window.Telegram.WebApp.initData;
  try {
    const hash = window.location.hash.replace(/^#/, '');
    return new URLSearchParams(hash).get('tgWebAppData') ?? '';
  } catch { return ''; }
}
async function loadTelegram(): Promise<TgWebApp | null> {
  const initData = readInitData();
  return initData ? { ...(window.Telegram?.WebApp ?? {}), initData } : (window.Telegram?.WebApp ?? null);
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
const card = 'rounded-3xl bg-surface-container border border-outline/40 p-3.5';
const input = 'w-full min-h-[48px] rounded-2xl bg-surface border border-outline px-4 outline-none focus:border-primary';
const primaryBtn = 'min-h-[48px] px-4 rounded-full bg-primary text-on-primary font-bold flex items-center justify-center disabled:opacity-50';
const ghostBtn = 'min-h-[44px] px-4 rounded-full border border-outline flex items-center justify-center text-sm';

interface ChatMessage { id: string; sender_role: string; body: string; created_at: string }
interface OrderRow { id: string; order_code?: string; order_group_id?: string; product_name?: string; total_price?: number; status?: string; payment_status?: string; created_at?: string }

export default function MiniAppPage() {
  const { products, salons, productCategories, cart, addToCart, updateCartQty, removeFromCart,
    authUser, refreshAuth, refreshCart, checkoutCart, siteSettings, bootstrapLoading } = useApp();
  const [params] = useSearchParams();
  const initial = params.get('tab');
  const [tab, setTab] = useState<Tab>(
    initial === 'booking' || initial === 'appointments' || initial === 'orders' ||
    initial === 'support' || initial === 'account'
      ? initial
      : 'shop');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [notice, setNotice] = useState<{kind:'ok'|'err'; text:string; count:number}|null>(null);
  const showNotice = (text: string): void => setNotice((prev) => {
    const kind = /✅|🧺|💬 پیام/.test(text) ? 'ok' as const : 'err' as const;
    return prev && prev.text === text && prev.kind === kind
      ? { ...prev, count: prev.count + 1 } : { kind, text, count: 1 };
  });
  const [tgState, setTgState] = useState<'loading'|'inside'|'outside'|'linked'|'unlinked'|'channel'>('loading');
  const [channelMsg, setChannelMsg] = useState('');
  const [supportPerms, setSupportPerms] = useState<string[]>([]);
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [address, setAddress] = useState('');
  const [discountCode, setDiscountCode] = useState(''); const [postalCode, setPostalCode] = useState('');
  const [email, setEmail] = useState(''); const [province, setProvince] = useState('فارس'); const [city, setCity] = useState('شیراز'); const [cancelTarget, setCancelTarget] = useState<MyAppointmentRow|null>(null);
  const [busy, setBusy] = useState(false); const [orderCode, setOrderCode] = useState('');
  const [appointments, setAppointments] = useState<MyAppointmentRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [chatAppt, setChatAppt] = useState<MyAppointmentRow | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [supportText, setSupportText] = useState('');
  const [receiptText, setReceiptText] = useState<Record<string,string>>({});
  const [botRole, setBotRole] = useState<'owner'|'support'|'customer'>('customer');
  const [ownerStats, setOwnerStats] = useState<Record<string, number|string|boolean>|null>(null);
  // Booking flow inside the mini app
  const [salonId, setSalonId] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [slots, setSlots] = useState<TimeSlotItem[]>([]);
  const [slotId, setSlotId] = useState('');
  const salon = salons.find((s) => (s.dbId || s.id) === salonId) ?? null;

  const authenticate = useCallback(async (channelRecheck = false) => {
    const tg = await loadTelegram();
    tg?.ready?.(); tg?.expand?.();
    if (!tg?.initData) { setTgState('outside'); return; }
    try {
      const r = await apiFetch<{ linked: boolean; sessionCreated: boolean; botRole?: 'owner'|'support'|'customer'; supportPermissions?: string[] }>('/api/v1/telegram/miniapp/auth', {
        method: 'POST', body: JSON.stringify({ initData: tg.initData, channelRecheck }),
      });
      setBotRole(r.botRole ?? 'customer');
      setSupportPerms(r.supportPermissions ?? []);
      setChannelMsg('');
      if (r.botRole === 'owner') {
        const owner = await apiFetch<{ stats: Record<string, number|string|boolean> }>('/api/v1/telegram/miniapp/owner', {
          method: 'POST', body: JSON.stringify({ initData: tg.initData }),
        }).catch(() => null);
        if (owner) setOwnerStats(owner.stats);
      }
      setTgState(r.linked ? 'linked' : 'unlinked');
      if (r.sessionCreated) { await refreshAuth(); await refreshCart(); }
      if (channelRecheck) showNotice('✅ تأیید شد؛ عضویت شما در کانال رسمی تأیید شد.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (/کانال|عضویت/.test(msg)) { setTgState('channel'); setChannelMsg(msg); }
      else setTgState('inside');
    }
  }, [refreshAuth, refreshCart]);
  useEffect(() => { void authenticate(); }, [authenticate]);
  useEffect(() => {
    if (!notice || notice.kind === 'err') return;
    const t = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [notice]);
  useEffect(() => { if (authUser) { setName((v) => v || authUser.full_name || ''); setPhone((v) => v || authUser.phone || ''); setEmail((v) => v || authUser.email || ''); } }, [authUser]);

  const loadMine = useCallback(async () => {
    if (!authUser) return;
    const [b, o] = await Promise.all([
      apiFetch<{ appointments: MyAppointmentRow[] }>('/api/v1/my/bookings').catch(() => ({ appointments: [] })),
      apiFetch<{ orders: OrderRow[] }>('/api/v1/my/orders').catch(() => ({ orders: [] })),
    ]);
    setAppointments(b.appointments || []);
    setOrders(o.orders || []);
    const addr = await apiFetch<{ addresses: Array<{recipient_name?:string; phone?:string; address?:string; postal_code?:string; is_default?:number}> }>('/api/v1/my/addresses').catch(() => ({ addresses: [] }));
    const def = (addr.addresses || []).find((a) => a.is_default) || (addr.addresses || [])[0];
    if (def) {
      if (def.recipient_name) setName((v) => v || def.recipient_name || '');
      if (def.phone) setPhone((v) => v || def.phone || '');
      const savedFull = def.address || (def as { full_address?: string }).full_address || '';
      if (savedFull) setAddress((v) => v || savedFull);
      const parsedSaved = parseIranProvinceCity(savedFull);
      if (parsedSaved) { setProvince(parsedSaved.province); setCity(parsedSaved.city); }
      if (def.postal_code) setPostalCode((v) => v || def.postal_code || '');
    }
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

  const selectedProductId = params.get('product') || params.get('productId') || '';
  const selectedProduct = products.find((p) => (p.dbId || p.id) === selectedProductId) ?? null;
  const paymentIntent = isPaymentSearchIntent(query);
  const visible = useMemo(() => products.filter((p) =>
    (category === 'all' || p.category === category) &&
    // Payment words are not a product: keep the list, show the shortcut.
    (paymentIntent || !query.trim() || matchesSearch(query, [p.name, p.category, p.searchKeywords, p.description]))
  ), [products, category, query, paymentIntent]);
  const cartCount = cart.items.reduce((n, i) => n + i.quantity, 0);

  const normalizePhone = (v: string) => v.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0)-0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0)-0x0660)).replace(/[^0-9]/g, '').replace(/^98(?=9\d{9}$)/, '0');
  const checkout = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!authUser) { setTab('account'); showNotice('🔐 برای ثبت سفارش، حساب سایت را به تلگرام متصل کنید.'); return; }
    // Read the live form so browser autofill values are what gets sent.
    const form = e?.currentTarget as HTMLFormElement | undefined;
    const get = (n: string) =>
      (form?.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value?.trim() ?? '';
    const nameValue = get('name') || name;
    const phoneValue = get('tel') || phone;
    const emailValue = get('email') || email;
    const provinceValue = get('state') || province;
    const cityValue = get('city') || city;
    const addressValue = get('street-address') || address;
    const postalValue = normalizePostalCode(get('postal-code') || postalCode);
    if (nameValue.trim().length < 3 || !/^09\d{9}$/.test(normalizePhone(phoneValue)) || addressValue.trim().length < 10) {
      showNotice('نام، شماره موبایل و نشانی کامل تحویل را وارد کنید.'); return;
    }
    if (!isValidIranProvinceCity(provinceValue, cityValue)) {
      showNotice('استان و شهر تحویل را از فهرست کشویی انتخاب کنید.'); return;
    }
    if (!isValidPostalCode(postalValue)) {
      showNotice('کد پستی باید ۱۰ رقم باشد.'); return;
    }
    setBusy(true); setNotice(null);
    try {
      const r = await checkoutCart({ customerName: nameValue.trim(), customerPhone: normalizePhone(phoneValue),
        customerEmail: emailValue.trim() || undefined,
        deliveryMethod: 'city_courier', deliveryProvince: provinceValue, deliveryCity: cityValue,
        deliveryPostalCode: postalValue || undefined,
        deliveryAddress: composeIranAddress({ province: provinceValue, city: cityValue, address: addressValue, postalCode: postalValue }),
        discountCode: discountCode.trim() || undefined });
      setOrderCode(r.orderCode); showNotice('✅ سفارش ثبت شد. برای پرداخت کارت‌به‌کارت به ربات برگردید.');
      void loadMine();
    } catch (e) { showNotice(e instanceof Error ? e.message : 'ثبت سفارش انجام نشد.'); }
    finally { setBusy(false); }
  };

  const book = async () => {
    const slot = slots.find((s) => s.id === slotId);
    if (!salon || !slot || !serviceIds.length) { showNotice('سالن، خدمت و زمان آزاد را انتخاب کنید.'); return; }
    if (name.trim().length < 3 || !/^09\d{9}$/.test(normalizePhone(phone))) { showNotice('نام و شماره موبایل را کامل وارد کنید.'); return; }
    setBusy(true); setNotice(null);
    try {
      const r = await apiFetch<{ appointment: { booking_code: string } }>('/api/v1/bookings', {
        method: 'POST',
        body: JSON.stringify({
          salonId: salon.dbId || salon.id, barberId: slot.barber_id, slotId: slot.id,
          serviceIds, customerName: name.trim(), customerPhone: normalizePhone(phone), notifyTelegram: true,
        }),
      });
      showNotice(`✅ نوبت ${r.appointment.booking_code} ثبت شد و در انتظار تأیید سالن است.`);
      setTab('appointments'); void loadMine();
    } catch (e) { showNotice(e instanceof Error ? e.message : 'ثبت نوبت انجام نشد.'); }
    finally { setBusy(false); }
  };

  const openChat = async (a: MyAppointmentRow) => {
    setChatAppt(a); setChatMessages([]);
    try {
      const r = await apiFetch<{ messages: ChatMessage[] }>(`/api/v1/my/bookings/${encodeURIComponent(a.id)}/messages`);
      setChatMessages(r.messages || []);
    } catch { showNotice('دریافت پیام‌های هماهنگی انجام نشد.'); }
  };
  const sendChat = async () => {
    if (!chatAppt || chatText.trim().length < 2) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ messages: ChatMessage[] }>(`/api/v1/my/bookings/${encodeURIComponent(chatAppt.id)}/messages`, {
        method: 'POST', body: JSON.stringify({ body: chatText.trim() }),
      });
      setChatMessages(r.messages || []); setChatText('');
      showNotice('💬 پیام برای آرایشگر ارسال شد.');
    } catch (e) { showNotice(e instanceof Error ? e.message : 'ارسال پیام انجام نشد.'); }
    finally { setBusy(false); }
  };
  const cancelAppt = async (a: MyAppointmentRow) => {
    try {
      await apiFetch(`/api/v1/my/bookings/${encodeURIComponent(a.id)}/cancel`, { method: 'POST' });
      setCancelTarget(null);
      showNotice('✅ تأیید شد؛ نوبت لغو شد.'); void loadMine();
    } catch (e) { showNotice(e instanceof Error ? e.message : 'لغو نوبت انجام نشد.'); }
  };

  const submitSupport = async () => {
    const text = supportText.trim();
    if (text.length < 3) { showNotice('پیام پشتیبانی را کامل بنویسید.'); return; }
    const initData = readInitData();
    if (!initData) { showNotice('برای ارسال پشتیبانی، مینی‌اپ را از داخل ربات باز کنید.'); return; }
    setBusy(true);
    try {
      const r = await apiFetch<{ ticketCode?: string }>('/api/v1/telegram/miniapp/support', {
        method: 'POST', body: JSON.stringify({ initData, message: text }),
      });
      setSupportText('');
      showNotice(`✅ تأیید شد؛ تیکت پشتیبانی ${r.ticketCode ?? ''} ثبت شد و پاسخ در تلگرام می‌آید.`);
    } catch (e) { showNotice(e instanceof Error ? e.message : 'ارسال پشتیبانی انجام نشد.'); }
    finally { setBusy(false); }
  };
  const submitTextReceipt = async (o: OrderRow) => {
    const text = (receiptText[o.id] ?? '').trim();
    const initData = readInitData();
    if (!initData) { showNotice('برای ثبت رسید متنی، مینی‌اپ را از داخل ربات باز کنید.'); return; }
    if (!o.order_group_id) { showNotice('شناسه سفارش برای ثبت رسید پیدا نشد؛ از ربات ادامه دهید.'); return; }
    setBusy(true);
    try {
      const r = await apiFetch<{ message?: string }>('/api/v1/telegram/miniapp/text-receipt', {
        method: 'POST', body: JSON.stringify({ initData, orderGroupId: o.order_group_id, text }),
      });
      setReceiptText((prev) => ({ ...prev, [o.id]: '' }));
      showNotice(r.message ?? '✅ رسید متنی برای بررسی ثبت شد؛ پرداخت هنوز تأیید نشده است.');
      void loadMine();
    } catch (e) { showNotice(e instanceof Error ? e.message : 'ثبت رسید متنی انجام نشد.'); }
    finally { setBusy(false); }
  };
  const tabs: Array<[Tab, string]> = [
    ['shop', '🛍️ فروشگاه'], ['booking', '📅 رزرو'], ['appointments', '🗓️ نوبت‌ها'],
    ['orders', '📦 سفارش‌ها'], ['support', '💬 پشتیبانی'], ['account', '👤 حساب'],
    ...(botRole === 'owner' ? [['owner', '👑 مالک'] as [Tab, string]] : []),
    ...(botRole === 'support' ? [['manager', '🛡️ مدیر'] as [Tab, string]] : []),
  ];
  const upcoming = appointments.filter((a) => ['pending', 'approved', 'upcoming'].includes(a.status));

  return (
    <main dir="rtl" className="min-h-screen bg-surface text-pearl pb-28">
      <header className="sticky top-0 z-20 backdrop-blur bg-surface/90 border-b border-outline/40 px-3 py-2.5">
        <div className="max-w-3xl mx-auto flex items-center gap-2 min-w-0">
          <p className="text-primary font-bold text-base shrink-0">✨ آرایشگاه‌یار</p>
          <span
            role="status"
            aria-live="polite"
            className={`mr-auto min-w-0 truncate px-2.5 py-1 rounded-full border text-[11.5px] font-bold ${
              tgState === 'linked'
                ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-200'
                : tgState === 'loading'
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-amber-400/50 bg-amber-500/10 text-amber-200'
            }`}
          >
            {tgState === 'linked' ? '✅ حساب متصل' :
             tgState === 'unlinked' ? '🔐 حساب سایت متصل نیست' :
             tgState === 'channel' ? '📣 عضویت کانال لازم است' : tgState === 'outside' ? '📱 از داخل ربات باز کنید' : '⏳ در حال اتصال به تلگرام…'}
          </span>
        </div>
      </header>
      <section className="max-w-3xl mx-auto px-3 py-3">
        {notice && <div role={notice.kind==='err'?'alert':'status'} className={`sticky top-[52px] z-30 mb-3 rounded-2xl border p-3 text-sm font-bold ${notice.kind==='err'?'border-red-400/60 bg-red-500/15 text-red-100':'border-emerald-400/50 bg-emerald-500/10'}`}>{notice.text}{notice.count > 1 ? ` ×${notice.count.toLocaleString('fa-IR')}` : ''}<button aria-label="بستن پیام" onClick={() => setNotice(null)} className="float-left w-11 h-11 -m-2">✕</button></div>}
        {tgState === 'channel' && <div className={`${card} grid gap-3 mb-4`}>
          <h2 className="font-bold text-lg">📣 عضویت در کانال رسمی</h2>
          <p className="text-sm leading-7">{channelMsg || 'اول در کانال رسمی عضو شوید؛ بعد عضویتتان بررسی می‌شود.'}</p>
          <a href="https://t.me/arayeshgahyar" className={primaryBtn}>📣 عضویت در کانال رسمی</a>
          <button onClick={() => void authenticate(true)} className="min-h-[52px] rounded-full border border-outline text-pearl font-bold">✅ عضو شدم، بررسی کن</button>
        </div>}
        {tab === 'shop' && selectedProduct && <div className={`${card} mb-4 grid gap-2`}>
          <p className="text-sm text-on-surface-variant">🛍️ محصول انتخابی شما</p>
          <p className="font-bold break-words">{selectedProduct.name}</p>
          <p className="text-primary font-bold">{formatToman(selectedProduct.price)} · {(selectedProduct.stockQty ?? 1) > 0 ? '✅ موجود' : '❌ ناموجود'}</p>
          <button disabled={(selectedProduct.stockQty ?? 1) <= 0} onClick={async () => { await addToCart(selectedProduct.dbId || selectedProduct.id); showNotice('✅ تأیید شد؛ محصول انتخابی به سبد اضافه شد. آدرس را همین‌جا کامل کنید.'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className={primaryBtn}>🧺 افزودن محصول انتخابی به سبد</button>
        </div>}

        {tab === 'shop' && <>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 جست‌وجوی محصول…" aria-label="جستجوی محصول"
            className={`${input} min-h-[48px] rounded-2xl`} />
          {paymentIntent && (
            <div className="mt-3 rounded-2xl border border-primary/40 bg-primary/10 p-3 flex flex-wrap items-center gap-2">
              <p className="flex-1 min-w-[180px] text-sm">💳 برای پرداخت کارت‌به‌کارت و پیگیری رسید، سفارش‌هایتان را ببینید.</p>
              <button onClick={() => setTab('orders')} className={primaryBtn}>📦 پیگیری سفارش و رسید</button>
            </div>
          )}
          <div className="flex gap-2 overflow-x-auto py-3">
            {['all', ...productCategories.filter(c=>c.isActive).map(c=>c.name)].map((c) => (
              <button key={c} onClick={() => setCategory(c)} aria-pressed={category===c}
                className={`shrink-0 min-h-[44px] px-3.5 rounded-full border text-sm ${category===c?'bg-primary text-on-primary border-primary font-bold':'border-outline text-on-surface-variant'}`}>
                {c === 'all' ? '🗂️ همه' : c}</button>))}
          </div>
          {bootstrapLoading ? <div className="grid grid-cols-2 md:grid-cols-3 gap-3" aria-label="در حال دریافت محصولات">{[1,2,3,4,5,6].map((n) => <div key={n} className="ay-skeleton aspect-[3/4]" />)}</div> :
          <div className="ay-stagger grid grid-cols-2 md:grid-cols-3 gap-3">
            {visible.map((p) => <article key={p.id} className="rounded-3xl overflow-hidden bg-surface-container border border-outline/40">
              <div className="aspect-square"><ProductImage src={p.cardImage || p.image} alt={p.name} focal={p.imageFocal} className="aspect-square w-full" /></div>
              <div className="p-2.5 sm:p-3">
                <h2 title={p.name} className="font-bold text-sm leading-6 min-h-12 line-clamp-3 break-words">{p.name}</h2>
                <div className="mt-1 flex items-center justify-between gap-1.5 min-w-0">
                  <p className="text-primary font-bold text-sm sm:text-base break-words min-w-0">{formatToman(p.price)}</p>
                  <span className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${(p.stockQty ?? 1) > 0 ? 'bg-emerald-500/12 text-emerald-300' : 'bg-red-500/12 text-red-300'}`}>
                    {(p.stockQty ?? 1) > 0 ? 'موجود' : 'ناموجود'}
                  </span>
                </div>
                <button disabled={(p.stockQty ?? 1) <= 0} onClick={async () => { await addToCart(p.dbId || p.id); showNotice('✅ محصول به سبد خرید اضافه شد.'); }}
                  className="ay-mini-add-cart mt-3 w-full min-w-0 min-h-[48px] px-2 rounded-2xl bg-primary text-on-primary font-bold text-[13.5px] sm:text-base disabled:opacity-40"><span className="block truncate">افزودن به سبد</span></button>
                <button className="mt-2 w-full min-w-0 min-h-[44px] px-1 rounded-full border border-outline flex items-center justify-center text-[12.5px] sm:text-sm text-center"
                  onClick={async () => { window.location.href = await fetchBotEntryUrl(siteSettings, 'miniapp', p.dbId || p.id, 1); }}>⚡ خرید سریع در ربات</button>
              </div></article>)}
          </div>}
          {!bootstrapLoading && !visible.length && <p className="py-10 text-center">محصولی پیدا نشد.</p>}
          {cart.items.length > 0 && <div className={`${card} mt-4 grid gap-3`}>
            <h2 className="font-bold">🧺 سبد خرید ({cartCount.toLocaleString('fa-IR')})</h2>
            {cart.items.map((i) => <div key={i.productId} className="flex items-center gap-2">
              <b className="flex-1 min-w-0 break-words text-sm">{i.name}</b>
              <button className="w-11 h-11 rounded-full border border-outline" aria-label="افزایش تعداد" onClick={() => void updateCartQty(i.productId, i.quantity + 1)}>➕</button>
              <span className="min-w-6 text-center">{i.quantity.toLocaleString('fa-IR')}</span>
              <button className="w-11 h-11 rounded-full border border-outline" aria-label="کاهش تعداد" onClick={() => void updateCartQty(i.productId, Math.max(1, i.quantity - 1))}>➖</button>
              <button className="min-h-[44px] px-3 rounded-full border border-red-400 text-red-300 text-sm" onClick={() => void removeFromCart(i.productId)}>🗑️ حذف</button>
            </div>)}
            {(() => { const subtotal = cart.totalAmount; const shipping = subtotal >= 1_500_000 ? 0 : 150_000; const remain = Math.max(0, 1_500_000 - subtotal); return <div className="grid gap-2 rounded-2xl border border-outline/40 p-3 text-sm">
              <p className="flex justify-between gap-2"><span className="text-on-surface-variant">جمع کالاها</span><b>{formatToman(subtotal)}</b></p>
              <p className="flex justify-between gap-2"><span className="text-on-surface-variant">ارسال</span><b>{shipping === 0 ? 'رایگان 🎉' : formatToman(shipping)}</b></p>
              {remain > 0 && <><p className="flex justify-between gap-2 text-on-surface-variant"><span>تا ارسال رایگان</span><b>{formatToman(remain)}</b></p>
              <div className="h-2 rounded-full bg-surface overflow-hidden"><div className="h-full bg-primary transition-all" style={{width: `${Math.min(100, subtotal / 15_000)}%`}} /></div></>}
              <p className="flex justify-between gap-2 border-t border-outline/40 pt-2"><span>مبلغ نهایی پیش از تخفیف</span><b className="text-primary">{formatToman(subtotal + shipping)}</b></p>
            </div>; })()}
            <form onSubmit={(e) => void checkout(e)} className="grid gap-3">
            <label className="grid gap-1 text-sm">نام و نام خانوادگی
              <input id="mini-name" name="name" value={name} onChange={e=>setName(e.target.value)} onInput={e=>setName((e.target as HTMLInputElement).value)} placeholder="👤 نام و نام خانوادگی" autoComplete="shipping name" required className={input} />
            </label>
            <label className="grid gap-1 text-sm">شماره موبایل
              <input id="mini-tel" name="tel" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} onInput={e=>setPhone((e.target as HTMLInputElement).value)} placeholder="📱 شماره موبایل" inputMode="tel" autoComplete="shipping tel" required className={input} />
            </label>
            <label className="grid gap-1 text-sm">ایمیل (اختیاری)
              <input id="mini-email" name="email" type="email" dir="ltr" value={email} onChange={e=>setEmail(e.target.value)} onInput={e=>setEmail((e.target as HTMLInputElement).value)} placeholder="name@example.com" autoComplete="shipping email" className={`${input} text-right`} />
            </label>
            <IranProvinceCityFields idPrefix="mini" province={province} city={city}
              onProvinceChange={setProvince} onCityChange={setCity}
              selectClassName="w-full min-h-[48px] rounded-2xl bg-surface border border-outline px-4 outline-none focus:border-primary"
              labelClassName="text-sm" />
            <label className="grid gap-1 text-sm">نشانی کامل تحویل
              <textarea id="mini-address" name="street-address" value={address} onChange={e=>setAddress(e.target.value)} onInput={e=>setAddress((e.target as HTMLTextAreaElement).value)} placeholder="📍 خیابان، کوچه، پلاک و واحد" autoComplete="shipping street-address" required className="min-h-24 rounded-2xl bg-surface border border-outline p-4" />
            </label>
            <label className="grid gap-1 text-sm">کد پستی (اختیاری)
              <input id="mini-postal" name="postal-code" value={postalCode} onChange={e=>setPostalCode(e.target.value)} onInput={e=>setPostalCode((e.target as HTMLInputElement).value)} placeholder="📮 کد پستی ۱۰ رقمی" inputMode="numeric" maxLength={10} pattern="[0-9۰-۹٠-٩]{10}" title="کد پستی ۱۰ رقمی" autoComplete="shipping postal-code" className={input} />
            </label>
            <input value={discountCode} onChange={e=>setDiscountCode(e.target.value)} placeholder="🎟️ کد تخفیف (اختیاری)" autoComplete="off" className={input} />
            <button type="submit" disabled={busy} className="min-h-[52px] rounded-full bg-emerald-500 text-white font-bold disabled:opacity-50">{busy ? '⏳ در حال ثبت…' : '✅ ثبت سفارش و ادامه پرداخت'}</button>
            </form>
            {orderCode && <a href={resolveTelegramBotUrl(siteSettings)} className={primaryBtn}>💳 پرداخت سفارش {orderCode} در ربات</a>}
          </div>}
        </>}

        {tab === 'booking' && <div className="grid gap-3">
          <h2 className="font-bold text-lg">📅 رزرو نوبت</h2>
          {salons.map((s) => <article key={s.id} className={card}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <h3 className="font-bold min-w-0">💈 {s.name}</h3>
              <span className="shrink-0 text-primary font-bold text-sm">{formatToman(s.basePrice)}</span>
            </div>
            <p className="text-sm text-on-surface-variant mt-1">📍 {s.neighborhood} · 🕐 {s.hoursLabel}</p>
            <button onClick={() => setSalonId(s.dbId || s.id)} className={`mt-3 w-full ${salonId === (s.dbId || s.id) ? primaryBtn : ghostBtn}`}>
              {salonId === (s.dbId || s.id) ? '✅ این سالن انتخاب شده است' : '📅 انتخاب این سالن برای رزرو'}</button>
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
            <label className="grid gap-1 text-sm">نام و نام خانوادگی<input id="mini-booking-name" name="name" value={name} onChange={e=>setName(e.target.value)} onInput={e=>setName((e.target as HTMLInputElement).value)} placeholder="👤 نام و نام خانوادگی" autoComplete="name" className={input} /></label>
            <label className="grid gap-1 text-sm">شماره موبایل<input id="mini-booking-tel" name="tel" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} onInput={e=>setPhone((e.target as HTMLInputElement).value)} placeholder="📱 شماره موبایل" inputMode="tel" autoComplete="tel" className={input} /></label>
            <button disabled={busy || !slotId} onClick={() => void book()} className={primaryBtn}>{busy ? '⏳ در حال ثبت…' : '✅ ثبت نوبت'}</button>
          </div>}
        </div>}

        {tab === 'appointments' && <div className="grid gap-3">
          <h2 className="font-bold text-lg">🗓️ نوبت‌های من</h2>
          {!authUser && <p className={card}>🔐 برای دیدن نوبت‌ها، حسابتان را از برگه «حساب» متصل کنید.</p>}
          {authUser && !upcoming.length && <p className="py-8 text-center">نوبت آینده‌ای ندارید.</p>}
          {upcoming.map((a) => <article key={a.id} className={`${card} grid gap-2`}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <p className="font-bold min-w-0">🎟️ {a.salon_name}</p>
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-primary/12 border border-primary/35 text-primary text-[11.5px] font-bold">
                {APPT_FA[a.status] ?? a.status}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
              <div className="min-w-0"><dt className="text-on-surface-variant">کد نوبت</dt><dd className="truncate">{a.booking_code}</dd></div>
              <div className="min-w-0"><dt className="text-on-surface-variant">آرایشگر</dt><dd className="truncate">{a.barber_name}</dd></div>
              <div className="min-w-0"><dt className="text-on-surface-variant">خدمت</dt><dd className="truncate">{a.services_text}</dd></div>
              <div className="min-w-0"><dt className="text-on-surface-variant">زمان و مبلغ</dt><dd>{faDateTime(a.start_at)} · {formatToman(a.price)}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void openChat(a)} className={primaryBtn}>💬 پیام به آرایشگر</button>
              <button onClick={() => { void openChat(a); setChatText('سلام، برای جابه‌جایی این نوبت هماهنگ کنیم؟ زمان پیشنهادی من: '); }} className={ghostBtn}>🔁 درخواست جابه‌جایی</button>
            </div>
            <button onClick={() => setCancelTarget(a)} className="min-h-[44px] w-full rounded-full border border-red-400/70 bg-red-500/10 text-red-300 text-sm font-bold">❌ لغو این نوبت</button>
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
          <h2 className="font-bold text-lg">📦 سفارش‌های من</h2><p className="text-sm text-on-surface-variant">🧾 رسید متنی فقط برای بررسی ثبت می‌شود؛ پرداخت را خودکار تأیید نمی‌کند.</p>
          {!authUser && <p className={card}>🔐 برای دیدن سفارش‌ها حساب را متصل کنید.</p>}
          {authUser && !orders.length && <p className="py-8 text-center">سفارشی ندارید.</p>}
          {orders.map((o) => <article key={o.id} className={card}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <p className="font-bold min-w-0 truncate">🧾 {o.order_code ?? o.id}</p>
              {o.total_price != null && <span className="shrink-0 text-primary font-bold text-sm">{formatToman(o.total_price)}</span>}
            </div>
            {o.product_name && <p className="text-sm mt-1 break-words">{o.product_name}</p>}
            <p className="text-[12.5px] text-on-surface-variant mt-1">
              {[o.payment_status, o.status].filter(Boolean).join(' · ')}
              {o.created_at ? ` · 🕐 ${faDateTime(o.created_at)}` : ''}
            </p>
            {o.payment_status !== 'paid' && <div className="grid gap-2 mt-3 border-t border-outline/40 pt-3">
              <label className="text-sm font-bold" htmlFor={`receipt-${o.id}`}>✍️ رسید متنی این سفارش</label>
              <textarea id={`receipt-${o.id}`} value={receiptText[o.id] ?? ''} maxLength={600}
                onChange={(e) => setReceiptText((prev) => ({ ...prev, [o.id]: e.target.value }))}
                placeholder={'شماره پیگیری: 123456789\nمبلغ: 570000 تومان\nتاریخ و ساعت واریز: 1404/10/04 17:30\nچهار رقم آخر کارت شما: 1234'}
                className="min-h-28 rounded-2xl bg-surface border border-outline p-3 text-sm" />
              <p className="text-xs text-on-surface-variant">شماره کامل کارت را هرگز نفرستید؛ فقط چهار رقم آخر.</p>
              <button disabled={busy || (receiptText[o.id] ?? '').trim().length < 30}
                onClick={() => void submitTextReceipt(o)} className={primaryBtn}>
                {busy ? '⏳ در حال ثبت…' : '🧾 ثبت رسید متنی برای بررسی'}</button>
            </div>}
          </article>)}
        </div>}

        {tab === 'support' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">💬 پشتیبانی</h2>
          <p className="text-sm text-on-surface-variant">پاسخ پشتیبانی در تلگرام می‌آید.</p>
          <textarea value={supportText} onChange={(e) => setSupportText(e.target.value)} maxLength={2000}
            placeholder="✍️ پیام پشتیبانی…" className="min-h-28 rounded-2xl bg-surface border border-outline p-3" />
          <button disabled={busy || supportText.trim().length < 3} onClick={() => void submitSupport()} className={primaryBtn}>
            {busy ? '⏳ در حال ارسال…' : '📨 ارسال تیکت پشتیبانی'}</button>
          <a href={resolveTelegramBotUrl(siteSettings)} className={ghostBtn}>🤖 باز کردن ربات</a>
        </div>}

        {tab === 'owner' && botRole === 'owner' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">👑 پنل مالک ربات</h2>
          {ownerStats ? <div className="ay-settings-group">
            <p className="ay-settings-group-title">وضعیت فعلی ربات</p>
            <p className="ay-settings-row">👥 کاربران ربات<span className="ay-settings-value">{Number(ownerStats.users).toLocaleString('fa-IR')}</span></p>
            <p className="ay-settings-row">🧾 رسید در انتظار بررسی<span className="ay-settings-value">{Number(ownerStats.pendingReceipts).toLocaleString('fa-IR')}</span></p>
            <p className="ay-settings-row">💬 تیکت باز<span className="ay-settings-value">{Number(ownerStats.openTickets).toLocaleString('fa-IR')}</span></p>
            <p className="ay-settings-row">🛡️ پشتیبان فعال<span className="ay-settings-value">{Number(ownerStats.activeSupport).toLocaleString('fa-IR')}</span></p>
            <p className="ay-settings-row">📦 سفارش پرداخت‌شده<span className="ay-settings-value">{Number(ownerStats.paidOrders).toLocaleString('fa-IR')}</span></p>
            <p className="ay-settings-row">💳 کارت‌به‌کارت<span className="ay-settings-value">{ownerStats.cardEnabled ? `فعال، پایان ${ownerStats.cardLast4}` : 'غیرفعال یا ناقص'}</span></p>
          </div> : <p className="text-sm" role="status">⏳ در حال دریافت آمار مالک…</p>}
        </div>}

        {tab === 'manager' && botRole === 'support' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">🛡️ پنل مدیر ربات (دسترسی محدود)</h2>
          <div className="ay-settings-group">
            <p className="ay-settings-row">🛡️ نقش شما<span className="ay-settings-value">مدیر ربات، نه مالک</span></p>
            <p className="ay-settings-row">دسترسی‌های فعال<span className="ay-settings-value">{supportPerms.length ? supportPerms.join('، ') : 'بدون دسترسی فعال'}</span></p>
          </div>
          <a href={resolveTelegramBotUrl(siteSettings)} className={primaryBtn}>🤖 ادامه در پنل مدیر ربات</a>
        </div>}

        {tab === 'account' && <div className={`${card} grid gap-3`}>
          <h2 className="font-bold text-lg">👤 حساب من</h2>
          {authUser ? <><p>✅ {authUser.full_name}</p>
            <div className="ay-settings-group">
              <p className="ay-settings-group-title">حساب و سفارش</p>
              <button onClick={() => setTab('appointments')} className="ay-settings-row">🗓️ نوبت‌های من
                <span className="ay-settings-value">{upcoming.length.toLocaleString('fa-IR')} نوبت آینده</span>
                <span className="ay-settings-chevron" aria-hidden="true">‹</span></button>
              <button onClick={() => setTab('orders')} className="ay-settings-row">📦 سفارش‌های من
                <span className="ay-settings-value">{orders.length.toLocaleString('fa-IR')} سفارش</span>
                <span className="ay-settings-chevron" aria-hidden="true">‹</span></button>
              <button onClick={() => setTab('support')} className="ay-settings-row">💬 پشتیبانی
                <span className="ay-settings-value">تیکت تازه</span>
                <span className="ay-settings-chevron" aria-hidden="true">‹</span></button>
            </div></>
          : <><p className="text-sm leading-7">🔐 در ربات /link را بزنید و کد اتصال را وارد کنید؛ بعد مینی‌اپ را دوباره باز کنید.</p>
            <a href={resolveTelegramBotUrl(siteSettings)} className={primaryBtn}>🤖 باز کردن ربات و اتصال حساب</a></>}
        </div>}
      </section>
      {cancelTarget && <div className="fixed inset-0 z-40 bg-black/60 flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="mini-cancel-title">
        <div className="w-full max-w-md rounded-3xl bg-surface-container border border-outline p-5 grid gap-3">
          <h2 id="mini-cancel-title" className="font-bold text-lg">می‌خواهید نوبت {cancelTarget.booking_code} را لغو کنید؟</h2>
          <p className="text-sm leading-7">با لغو، این زمان برای مشتری‌های دیگر آزاد می‌شود و از این صفحه نمی‌توانید نوبت را برگردانید.</p>
          <button onClick={() => void cancelAppt(cancelTarget)} className="min-h-[52px] rounded-full bg-red-500 text-white font-bold">لغو نوبت و آزادکردن زمان</button>
          <button onClick={() => setCancelTarget(null)} className={ghostBtn}>نوبت من بماند</button>
        </div>
      </div>}
      <nav className="ay-mini-nav fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur border-t border-outline/40 px-1 sm:px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className={`max-w-3xl mx-auto grid gap-0.5 sm:gap-1 ${tabs.length > 6 ? 'grid-cols-7' : 'grid-cols-6'}`}>
          {tabs.map(([id,label]) => <button key={id} onClick={() => setTab(id)} aria-current={tab===id ? 'page' : undefined}
            className={`min-w-0 min-h-[54px] rounded-2xl text-[10px] leading-tight break-words sm:text-sm px-0 transition-colors ${tab===id?'bg-primary text-on-primary font-bold shadow-[0_6px_16px_-8px_var(--color-primary)]':'text-on-surface-variant font-bold'}`}>{label}</button>)}
        </div>
      </nav>
    </main>
  );
}
