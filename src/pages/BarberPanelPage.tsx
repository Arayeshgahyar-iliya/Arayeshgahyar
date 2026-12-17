import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, STORE_CATEGORIES, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  formatJalaliTime,
  type BarberDashboardPayload,
} from '../lib/api';

type PanelTab =
  | 'appointments'
  | 'slots'
  | 'services'
  | 'products'
  | 'orders'
  | 'reviews'
  | 'analytics'
  | 'profile'
  | 'verification';

const SIDEBAR_TABS: { id: PanelTab; label: string; mobileLabel: string; icon: string }[] = [
  { id: 'appointments', label: 'نوبت‌ها و درخواست‌ها', mobileLabel: 'نوبت‌ها', icon: 'calendar_today' },
  { id: 'slots', label: 'زمان‌بندی و بازه‌های آزاد', mobileLabel: 'بازه‌ها', icon: 'schedule' },
  { id: 'services', label: 'مدیریت خدمات و قیمت', mobileLabel: 'خدمات', icon: 'content_cut' },
  { id: 'products', label: 'مدیریت کالاها', mobileLabel: 'کالاها', icon: 'inventory_2' },
  { id: 'orders', label: 'سفارش‌های فروشگاه', mobileLabel: 'سفارشات', icon: 'local_shipping' },
  { id: 'reviews', label: 'نظرات و شکایات', mobileLabel: 'نظرات', icon: 'star' },
  { id: 'analytics', label: 'آمار و گزارش', mobileLabel: 'آمار', icon: 'bar_chart' },
  { id: 'profile', label: 'پروفایل و ساعت کاری', mobileLabel: 'پروفایل', icon: 'storefront' },
  { id: 'verification', label: 'وضعیت تأیید مرکز', mobileLabel: 'تأیید', icon: 'verified_user' },
];

export default function BarberPanelPage() {
  const { authUser, salons, refreshBootstrap, logout } = useApp();
  const navigate = useNavigate();

  const [selectedSalonId, setSelectedSalonId] = useState<string>('');
  const [data, setData] = useState<BarberDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PanelTab>('appointments');

  // Services drafts
  const [serviceDrafts, setServiceDrafts] = useState<Record<string, { mins: string; price: string }>>({});

  // Slot creation state
  const [slotBarberId, setSlotBarberId] = useState('');
  const [slotDate, setSlotDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [slotTime, setSlotTime] = useState('17:00');
  const [slotDuration, setSlotDuration] = useState(45);
  const [creatingSlot, setCreatingSlot] = useState(false);

  // Add Product modal state
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('10');
  const [newProdCategory, setNewProdCategory] = useState(STORE_CATEGORIES[1].id);
  const [newProdDesc, setNewProdDesc] = useState('');

  // Review replies
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Profile form state
  const [profDesc, setProfDesc] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profHours, setProfHours] = useState('');
  const [profOpen, setProfOpen] = useState(true);

  // Per-action double-submit guards
  const [busyApptId, setBusyApptId] = useState<string | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!addProdOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddProdOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addProdOpen]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3000);
  };

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = selectedSalonId ? `?salonId=${encodeURIComponent(selectedSalonId)}` : '';
      const res = await apiFetch<BarberDashboardPayload>(`/api/v1/barber/dashboard${qs}`);
      setData(res);
      setServiceDrafts(
        Object.fromEntries(
          res.services.map((s) => [s.id, { mins: String(s.duration_mins), price: String(s.price) }])
        )
      );
      if (res.barbers.length > 0) {
        setSlotBarberId((prev) => prev || res.barbers[0].id);
      }
      setProfDesc(String(res.salon.description || ''));
      setProfPhone(String(res.salon.phone || ''));
      setProfHours(String(res.salon.hours_label || ''));
      setProfOpen(Number(res.salon.is_open) === 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات پنل آرایشگر');
    } finally {
      setLoading(false);
    }
  }, [selectedSalonId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleApptStatus = async (id: string, status: string) => {
    if (busyApptId === id) return;
    setBusyApptId(id);
    try {
      await apiFetch(`/api/v1/barber/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadDashboard();
      showToast('وضعیت نوبت به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت نوبت ناموفق بود.');
    } finally {
      setBusyApptId(null);
    }
  };

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingSlot || !slotBarberId || !slotDate || !slotTime) return;
    setCreatingSlot(true);
    setErrorMsg(null);
    try {
      const localIso = new Date(`${slotDate}T${slotTime}:00`).toISOString();
      await apiFetch('/api/v1/barber/slots', {
        method: 'POST',
        body: JSON.stringify({
          barberId: slotBarberId,
          startAt: localIso,
          durationMins: slotDuration,
        }),
      });
      await loadDashboard();
      showToast('بازه زمانی آزاد جدید به تقویم اضافه شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت بازه زمانی ناموفق بود.');
    } finally {
      setCreatingSlot(false);
    }
  };

  const handleToggleSlot = async (slotId: string, nextStatus: 'available' | 'blocked') => {
    if (busySlotId === slotId) return;
    setBusySlotId(slotId);
    try {
      await apiFetch(`/api/v1/barber/slots/${slotId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadDashboard();
      showToast(nextStatus === 'blocked' ? 'بازه زمانی مسدود شد.' : 'بازه زمانی آزاد شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت بازه ناموفق بود.');
    } finally {
      setBusySlotId(null);
    }
  };

  const handleSaveService = async (id: string) => {
    if (busyServiceId === id) return;
    const draft = serviceDrafts[id];
    if (!draft) return;
    const durationMins = Math.max(5, parseInt(draft.mins, 10) || 30);
    const price = Math.max(0, parseInt(draft.price, 10) || 0);
    setBusyServiceId(id);
    try {
      await apiFetch(`/api/v1/barber/services/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ durationMins, price }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('تعرفه خدمت ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره خدمت ناموفق بود.');
    } finally {
      setBusyServiceId(null);
    }
  };

  const handleAddProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProduct) return;
    const cleanName = newProdName.trim();
    const numericPrice = parseInt(newProdPrice.replace(/[^\d]/g, ''), 10) || 0;
    const stockQty = parseInt(newProdStock, 10) || 10;
    if (!cleanName || numericPrice < 10_000) return;

    setSavingProduct(true);
    try {
      await apiFetch('/api/v1/barber/products', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          price: numericPrice,
          category: newProdCategory,
          stockQty,
          description: newProdDesc.trim() || undefined,
        }),
      });
      setNewProdName('');
      setNewProdPrice('');
      setNewProdDesc('');
      setAddProdOpen(false);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('محصول سالن در فروشگاه ثبت شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت محصول ناموفق بود.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleOrderStatus = async (orderId: string, status: string, trackingNote: string) => {
    if (busyOrderId === orderId) return;
    setBusyOrderId(orderId);
    try {
      await apiFetch(`/api/v1/barber/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, trackingNote }),
      });
      await loadDashboard();
      showToast('وضعیت سفارش به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت سفارش ناموفق بود.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleReplyReview = async (reviewId: string) => {
    if (busyReviewId === reviewId) return;
    const reply = (replyDrafts[reviewId] || '').trim();
    if (reply.length < 2) return;
    setBusyReviewId(reviewId);
    try {
      await apiFetch(`/api/v1/barber/reviews/${reviewId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ reply }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('پاسخ شما به نظر مشتری ثبت شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت پاسخ ناموفق بود.');
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      await apiFetch('/api/v1/barber/profile', {
        method: 'PUT',
        body: JSON.stringify({
          description: profDesc,
          phone: profPhone,
          hoursLabel: profHours,
          isOpen: profOpen,
        }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('مشخصات سالن ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره پروفایل ناموفق بود.');
    } finally {
      setSavingProfile(false);
    }
  };

  const stats = useMemo(() => {
    const appts = data?.appointments ?? [];
    const activeAppts = appts.filter((a) => a.status !== 'canceled' && a.status !== 'rejected');
    const estimatedApptRevenue = activeAppts.reduce((s, a) => s + Number(a.price || 0), 0);
    const activeOrders = (data?.orders ?? []).filter((o) => o.status !== 'canceled');
    const netOrderPayout = activeOrders.reduce((s, o) => s + Number(o.seller_payout || 0), 0);
    return {
      totalAppts: appts.length,
      pendingAppts: appts.filter((a) => a.status === 'pending').length,
      estimatedApptRevenue,
      netOrderPayout,
    };
  }, [data]);

  const salonName = String(data?.salon?.name || 'پنل آرایشگر');
  const salonSlug = String(data?.salon?.slug || data?.salon?.id || '');
  const isVerified = Number(data?.salon?.is_verified) === 1;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-20 lg:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl shrink-0">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-9 h-9 rounded-full object-cover border border-primary/40 shrink-0"
              />
              <span>آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline">|</span>
            <span className="font-label text-label-lg text-primary truncate">{salonName}</span>
          </div>
          <div className="flex items-center gap-2">
            {(authUser?.role === 'admin' || authUser?.role === 'owner') && salons.length > 0 && (
              <select
                value={selectedSalonId || salonSlug}
                onChange={(e) => setSelectedSalonId(e.target.value)}
                aria-label="انتخاب سالن"
                className="min-h-[38px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
              >
                {salons.map((s) => (
                  <option key={s.id} value={s.dbId || s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            {isVerified && <VerifiedBadge className="hidden sm:inline-flex" />}
            <Link
              to="/"
              className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary"
            >
              مشاهده سایت
            </Link>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="min-h-[38px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error"
            >
              خروج
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-1.5 bg-surface-container-low border border-outline-variant rounded-xl p-3 sticky top-24">
          <div className="px-3 py-2.5 border-b border-outline-variant mb-1 flex items-center gap-2.5">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-9 h-9 rounded-full object-cover border border-primary/50 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-title text-title-md text-pearl truncate">{salonName}</p>
              <p className="font-label text-label-sm text-primary truncate">پنل اختصاصی آرایشگر</p>
            </div>
          </div>
          {SIDEBAR_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-3.5 rounded-md font-label text-label-md flex items-center gap-2.5 text-right transition-colors ${
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Panel Area */}
        <main className="lg:col-span-9 min-w-0 flex flex-col gap-gutter-lg">
          {notice && (
            <div className="p-3 rounded-lg bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-md">
              {errorMsg}
            </div>
          )}

          {loading && !data ? (
            <div className="h-72 rounded-xl bg-surface-container border border-outline-variant animate-pulse" />
          ) : data ? (
            <>
              {/* 1. Appointments & Requests */}
              {activeTab === 'appointments' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h1 className="font-headline text-headline-md text-pearl">
                      نوبت‌ها و درخواست‌های رزرو
                    </h1>
                    <span className="px-3 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm tabular-nums">
                      {toFaDigits(data.appointments.length)} نوبت
                    </span>
                  </div>
                  {data.appointments.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-8 text-center text-on-surface-variant">
                      هنوز نوبتی برای این سالن ثبت نشده است.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                      {data.appointments.map((req) => (
                        <article
                          key={req.id}
                          className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <h2 className="font-title text-title-md text-pearl">{req.customer_name}</h2>
                              <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                                {req.booking_code} • {req.customer_phone}
                              </span>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                              {req.status === 'pending'
                                ? 'در انتظار تأیید'
                                : req.status === 'approved'
                                  ? 'تأییدشده'
                                  : req.status === 'completed'
                                    ? 'انجام‌شده'
                                    : req.status === 'rejected'
                                      ? 'ردشده'
                                      : req.status === 'canceled'
                                        ? 'لغوشده'
                                        : 'پیش‌رو'}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                            {req.services_text} • {formatJalaliDateTime(req.start_at)}
                          </p>
                          <div className="flex items-center justify-between text-label-sm text-on-surface-variant">
                            <span>آرایشگر: {req.barber_name}</span>
                            <span className="text-primary tabular-nums">{formatToman(req.price)}</span>
                          </div>
                          <div className="flex items-center gap-2 pt-2 flex-wrap">
                            {req.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyApptId === req.id}
                                  onClick={() => void handleApptStatus(req.id, 'approved')}
                                  className="flex-1 min-h-[40px] rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  {busyApptId === req.id ? '...' : 'تأیید نوبت'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyApptId === req.id}
                                  onClick={() => void handleApptStatus(req.id, 'rejected')}
                                  className="flex-1 min-h-[40px] rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm disabled:opacity-60"
                                >
                                  رد درخواست
                                </button>
                              </>
                            )}
                            {(req.status === 'approved' || req.status === 'upcoming') && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyApptId === req.id}
                                  onClick={() => void handleApptStatus(req.id, 'completed')}
                                  className="flex-1 min-h-[40px] rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  {busyApptId === req.id ? '...' : 'ثبت انجام نوبت'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyApptId === req.id}
                                  onClick={() => void handleApptStatus(req.id, 'canceled')}
                                  className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm disabled:opacity-60"
                                >
                                  لغو
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 2. Real Time Slots Calendar Manager */}
              {activeTab === 'slots' && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">
                    مدیریت بازه‌های زمانی نوبت‌دهی
                  </h2>
                  <form
                    onSubmit={handleCreateSlot}
                    className="bg-surface-container border border-outline-variant rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                  >
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">آرایشگر</label>
                      <select
                        value={slotBarberId}
                        onChange={(e) => setSlotBarberId(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      >
                        {data.barbers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">تاریخ میلادی</label>
                      <input
                        type="date"
                        dir="ltr"
                        required
                        value={slotDate}
                        onChange={(e) => setSlotDate(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">ساعت شروع</label>
                      <input
                        type="time"
                        dir="ltr"
                        required
                        value={slotTime}
                        onChange={(e) => setSlotTime(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">مدت (دقیقه)</label>
                      <input
                        type="number"
                        min={15}
                        max={240}
                        step={15}
                        dir="ltr"
                        value={slotDuration}
                        onChange={(e) => setSlotDuration(Number(e.target.value) || 45)}
                        className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={creatingSlot}
                      className="min-h-[42px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                    >
                      {creatingSlot ? 'در حال ثبت...' : 'افزودن بازه آزاد'}
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {data.slots.map((slot) => (
                      <div
                        key={slot.id}
                        className="bg-surface-container border border-outline-variant rounded-lg p-3.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-title text-title-sm text-pearl">
                            {formatJalaliDateTime(slot.start_at)}
                          </p>
                          <p className="font-label text-label-sm text-on-surface-variant">
                            {slot.barber_name} • تا {formatJalaliTime(slot.end_at)}
                          </p>
                        </div>
                        {slot.status === 'booked' || slot.status === 'held' ? (
                          <span className="px-2.5 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                            {slot.status === 'booked' ? 'رزروشده' : 'در حال رزرو'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busySlotId === slot.id}
                            onClick={() =>
                              void handleToggleSlot(
                                slot.id,
                                slot.status === 'blocked' ? 'available' : 'blocked'
                              )
                            }
                            className={`min-h-[40px] px-3 rounded-full border font-label text-label-sm disabled:opacity-60 ${
                              slot.status === 'blocked'
                                ? 'bg-error/10 border-error/40 text-error'
                                : 'bg-surface-container-low border-outline text-pearl hover:border-primary'
                            }`}
                          >
                            {busySlotId === slot.id
                              ? '...'
                              : slot.status === 'blocked'
                                ? 'آزاد کردن'
                                : 'مسدود کردن'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3. Services & Prices Table */}
              {activeTab === 'services' && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">مدیریت خدمات و قیمت</h2>
                  <div className="bg-surface-container border border-outline-variant rounded-lg overflow-x-auto">
                    <table className="w-full text-right text-body-md">
                      <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-md">
                        <tr>
                          <th className="p-4">نام خدمت</th>
                          <th className="p-4">مدت (دقیقه)</th>
                          <th className="p-4">قیمت (تومان)</th>
                          <th className="p-4">عملیات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant tabular-nums">
                        {data.services.map((svc) => {
                          const draft = serviceDrafts[svc.id] || {
                            mins: String(svc.duration_mins),
                            price: String(svc.price),
                          };
                          return (
                            <tr key={svc.id}>
                              <td className="p-4 text-pearl font-medium">{svc.name}</td>
                              <td className="p-4">
                                <input
                                  type="number"
                                  aria-label={`مدت زمان ${svc.name}`}
                                  value={draft.mins}
                                  onChange={(e) =>
                                    setServiceDrafts((prev) => ({
                                      ...prev,
                                      [svc.id]: { ...draft, mins: e.target.value },
                                    }))
                                  }
                                  className="w-20 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-pearl focus:border-primary focus:outline-none"
                                />
                              </td>
                              <td className="p-4">
                                <input
                                  type="number"
                                  step={10000}
                                  aria-label={`قیمت ${svc.name}`}
                                  value={draft.price}
                                  onChange={(e) =>
                                    setServiceDrafts((prev) => ({
                                      ...prev,
                                      [svc.id]: { ...draft, price: e.target.value },
                                    }))
                                  }
                                  className="w-32 bg-surface-container-low border border-outline-variant rounded px-2.5 py-1.5 text-primary focus:border-primary focus:outline-none"
                                />
                              </td>
                              <td className="p-4">
                                <button
                                  type="button"
                                  disabled={busyServiceId === svc.id}
                                  onClick={() => void handleSaveService(svc.id)}
                                  className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors disabled:opacity-60"
                                >
                                  {busyServiceId === svc.id ? '...' : 'ذخیره'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* 4. Products Management */}
              {activeTab === 'products' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <h2 className="font-headline text-headline-md text-pearl">مدیریت کالاهای سالن</h2>
                    <button
                      type="button"
                      onClick={() => setAddProdOpen(true)}
                      className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        add
                      </span>
                      <span>افزودن کالا</span>
                    </button>
                  </div>
                  <div className="bg-surface-container border border-outline-variant rounded-lg divide-y divide-outline-variant">
                    {data.products.length === 0 ? (
                      <div className="p-8 text-center text-on-surface-variant">
                        هنوز محصولی برای این سالن ثبت نشده است.
                      </div>
                    ) : (
                      data.products.map((prod) => (
                        <div key={String(prod.id)} className="p-4 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-title text-title-md text-pearl">{String(prod.name)}</p>
                            <span className="text-label-md text-primary tabular-nums">
                              {formatToman(Number(prod.price))} • {String(prod.category)} • کمیسیون پلتفرم:{' '}
                              {toFaDigits(Number(prod.commission_rate))}٪
                            </span>
                          </div>
                          <span className="text-label-sm text-on-surface-variant tabular-nums">
                            موجودی: {toFaDigits(Number(prod.stock_qty ?? 0))}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              )}

              {/* 5. Salon Orders Management */}
              {activeTab === 'orders' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="font-headline text-headline-md text-pearl">سفارش‌های فروشگاه سالن</h2>
                    <span className="px-3 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm tabular-nums">
                      {toFaDigits(data.orders.length)} سفارش
                    </span>
                  </div>
                  {data.orders.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-8 text-center text-on-surface-variant">
                      هنوز سفارشی برای کالاهای این سالن ثبت نشده است.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {data.orders.map((ord) => (
                        <article
                          key={ord.id}
                          className="bg-surface-container border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                              <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                                {ord.order_code}
                              </span>
                              <h3 className="font-title text-title-md text-pearl">{ord.customer_name}</h3>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high font-label text-label-sm text-pearl">
                              {ord.status === 'pending'
                                ? 'در انتظار تأیید'
                                : ord.status === 'confirmed'
                                  ? 'در حال آماده‌سازی'
                                  : ord.status === 'shipped'
                                    ? 'ارسال‌شده با پیک'
                                    : ord.status === 'delivered'
                                      ? 'تحویل شد'
                                      : 'لغوشده'}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant">
                            {ord.product_name} ({toFaDigits(ord.quantity)} عدد) • مبلغ کل:{' '}
                            <span className="text-pearl tabular-nums">{formatToman(ord.total_price)}</span> •{' '}
                            سهم خالص سالن:{' '}
                            <span className="text-primary tabular-nums">{formatToman(ord.seller_payout)}</span>{' '}
                            (کسر {toFaDigits(ord.commission_rate)}٪ کمیسیون) •{' '}
                            {ord.delivery_method === 'salon_pickup' ? 'تحویل حضوری در سالن' : 'پیک شهری شیراز'}
                          </p>
                          <p className="font-label text-label-sm text-on-surface-variant">
                            {ord.delivery_address} • {ord.customer_phone}
                          </p>
                          {ord.status !== 'delivered' && ord.status !== 'canceled' && (
                            <div className="flex items-center gap-2 flex-wrap pt-1">
                              {ord.status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={busyOrderId === ord.id}
                                  onClick={() =>
                                    void handleOrderStatus(
                                      ord.id,
                                      'confirmed',
                                      'تأیید و آماده ارسال توسط سالن'
                                    )
                                  }
                                  className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  تأیید و آماده‌سازی
                                </button>
                              )}
                              {(ord.status === 'pending' || ord.status === 'confirmed') && (
                                <button
                                  type="button"
                                  disabled={busyOrderId === ord.id}
                                  onClick={() =>
                                    void handleOrderStatus(
                                      ord.id,
                                      'shipped',
                                      'ارسال توسط پیک سالن انجام شد'
                                    )
                                  }
                                  className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  ارسال با پیک
                                </button>
                              )}
                              {ord.status === 'shipped' && (
                                <button
                                  type="button"
                                  disabled={busyOrderId === ord.id}
                                  onClick={() =>
                                    void handleOrderStatus(ord.id, 'delivered', 'به مشتری تحویل داده شد')
                                  }
                                  className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  ثبت تحویل
                                </button>
                              )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 6. Reviews & Complaints */}
              {activeTab === 'reviews' && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">نظرات مشتریان و شکایات</h2>
                  <div className="bg-surface-container border border-outline-variant rounded-lg p-6 flex items-center justify-between">
                    <div>
                      <p className="font-display text-display-lg text-pearl tabular-nums">
                        {Number(data.salon.rating || 4.8).toFixed(1).replace('.', '٫')}
                      </p>
                      <span className="text-primary font-label text-label-md tabular-nums">
                        {toFaDigits(data.reviews.length)} نظر ثبت‌شده در سامانه
                      </span>
                    </div>
                    <span className="material-symbols-outlined text-display-lg text-primary" aria-hidden="true">
                      star
                    </span>
                  </div>

                  {data.reviews.map((rev) => (
                    <article
                      key={rev.id}
                      className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-title text-title-md text-pearl">{rev.author_name}</span>
                        <span className="font-label text-label-sm text-primary tabular-nums">
                          امتیاز {toFaDigits(rev.rating)} از ۵ • {rev.moderation_status}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-variant">{rev.comment}</p>
                      {rev.salon_reply ? (
                        <p className="p-2.5 rounded bg-primary/10 border border-primary/30 font-label text-label-sm text-primary">
                          پاسخ شما: {rev.salon_reply}
                        </p>
                      ) : (
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            placeholder="پاسخ محترمانه به نظر مشتری..."
                            value={replyDrafts[rev.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                            }
                            className="flex-1 min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                          />
                          <button
                            type="button"
                            disabled={busyReviewId === rev.id}
                            onClick={() => void handleReplyReview(rev.id)}
                            className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                          >
                            {busyReviewId === rev.id ? '...' : 'ثبت پاسخ'}
                          </button>
                        </div>
                      )}
                    </article>
                  ))}

                  {data.complaints.length > 0 && (
                    <div className="flex flex-col gap-2 pt-4 border-t border-outline-variant">
                      <h3 className="font-title text-title-md text-pearl">شکایات ارجاع‌شده به سالن</h3>
                      {data.complaints.map((cmp) => (
                        <div
                          key={cmp.id}
                          className="bg-surface-container-low border border-outline-variant rounded-lg p-3 flex flex-col gap-1"
                        >
                          <div className="flex justify-between">
                            <span className="font-label text-label-md text-pearl">
                              {cmp.tracking_code} • {cmp.topic}
                            </span>
                            <span className="text-label-sm text-primary">{cmp.status}</span>
                          </div>
                          <p className="text-body-md text-on-surface-variant">{cmp.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 7. Real Analytics */}
              {activeTab === 'analytics' && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">آمار و گزارش واقعی سالن</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg">
                      <p className="font-label text-label-md text-on-surface-variant mb-1">کل نوبت‌های ثبت‌شده</p>
                      <p className="font-display text-headline-lg text-primary tabular-nums">
                        {toFaDigits(stats.totalAppts)} نوبت
                      </p>
                      <p className="font-label text-label-sm text-on-surface-variant mt-2">
                        {toFaDigits(stats.pendingAppts)} در انتظار تأیید
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg">
                      <p className="font-label text-label-md text-on-surface-variant mb-1">ارزش نوبت‌های فعال</p>
                      <p className="font-title text-title-lg text-pearl tabular-nums">
                        {formatToman(stats.estimatedApptRevenue)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg">
                      <p className="font-label text-label-md text-on-surface-variant mb-1">سهم خالص فروش کالا</p>
                      <p className="font-title text-title-lg text-primary tabular-nums">
                        {formatToman(stats.netOrderPayout)}
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* 8. Profile & Working Hours */}
              {activeTab === 'profile' && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">پروفایل و ساعت کاری</h2>
                  <form
                    onSubmit={handleSaveProfile}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-phone" className="font-label text-label-sm text-on-surface">
                          تلفن سالن
                        </label>
                        <input
                          id="barber-prof-phone"
                          type="text"
                          dir="ltr"
                          value={profPhone}
                          onChange={(e) => setProfPhone(e.target.value)}
                          className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-hours" className="font-label text-label-sm text-on-surface">
                          ساعت کاری
                        </label>
                        <input
                          id="barber-prof-hours"
                          type="text"
                          value={profHours}
                          onChange={(e) => setProfHours(e.target.value)}
                          className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="barber-prof-desc" className="font-label text-label-sm text-on-surface">
                        توضیحات سالن
                      </label>
                      <textarea
                        id="barber-prof-desc"
                        rows={3}
                        value={profDesc}
                        onChange={(e) => setProfDesc(e.target.value)}
                        className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={profOpen}
                        onChange={(e) => setProfOpen(e.target.checked)}
                        className="accent-[#19e6e6]"
                      />
                      <span className="font-label text-label-md text-pearl">سالن هم‌اکنون باز است</span>
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="min-h-[42px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                      >
                        {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات پروفایل'}
                      </button>
                      {salonSlug && (
                        <Link
                          to={`/salon/${salonSlug}`}
                          className="inline-flex min-h-[42px] px-5 rounded-full bg-surface-container-low border border-outline text-primary font-label text-label-md items-center hover:border-primary"
                        >
                          مشاهده صفحه عمومی سالن
                        </Link>
                      )}
                    </div>
                  </form>
                </section>
              )}

              {/* 9. Verification Status */}
              {activeTab === 'verification' && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">وضعیت تأیید مرکز</h2>
                  <div className="bg-surface-container border border-primary/50 rounded-lg p-gutter-lg flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                        verified
                      </span>
                      <div>
                        <p className="font-title text-title-lg text-pearl">
                          {isVerified
                            ? 'نشان «آرایشگاه تأییدشده» فعال است'
                            : 'در انتظار تکمیل بررسی و فعال‌سازی نشان'}
                        </p>
                        <p className="font-body text-body-md text-on-surface-variant">
                          وضعیت پرونده سالن در سرور: {String(data.salon.status || 'active')}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Add Product Modal */}
      {addProdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="افزودن کالا"
        >
          <form
            onSubmit={handleAddProductSubmit}
            className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-lg text-pearl">افزودن کالای جدید سالن</h3>
              <button
                type="button"
                onClick={() => setAddProdOpen(false)}
                aria-label="بستن"
                className="w-9 h-9 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <input
              type="text"
              required
              aria-label="نام کالا"
              placeholder="نام کالا (مثلاً اسپری حالت‌دهنده)"
              value={newProdName}
              onChange={(e) => setNewProdName(e.target.value)}
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                min={10000}
                aria-label="قیمت کالا به تومان"
                placeholder="قیمت (تومان)"
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="number"
                required
                min={0}
                aria-label="موجودی کالا"
                placeholder="موجودی"
                value={newProdStock}
                onChange={(e) => setNewProdStock(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
            </div>
            <select
              aria-label="دسته‌بندی کالا"
              value={newProdCategory}
              onChange={(e) => setNewProdCategory(e.target.value)}
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            >
              {STORE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              aria-label="توضیحات محصول"
              placeholder="توضیحات کوتاه محصول..."
              value={newProdDesc}
              onChange={(e) => setNewProdDesc(e.target.value)}
              className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddProdOpen(false)}
                className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingProduct ? 'در حال ثبت...' : 'ثبت در فروشگاه'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Bottom Bar */}
      <nav
        aria-label="منوی پنل موبایل"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/90 backdrop-blur-md border-t border-outline overflow-x-auto"
      >
        <div className="flex items-center justify-around min-w-max px-2 h-16 gap-2">
          {SIDEBAR_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-full font-label text-label-sm ${
                  active ? 'text-primary bg-primary/15' : 'text-on-surface-variant'
                }`}
              >
                {tab.mobileLabel}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
