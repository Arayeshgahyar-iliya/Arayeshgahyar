import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PasswordInput } from '../components/PasswordInput';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type MyAppointmentRow,
  type StoreOrderRow,
  type UserSessionItem,
} from '../lib/api';

type AccountTab = 'bookings' | 'orders' | 'notifications' | 'security';

const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  paid: 'پرداخت تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده با پیک',
  delivered: 'تحویل‌داده‌شده',
  cancelled: 'لغوشده',
};

export function AccountPage() {
  const {
    authUser,
    refreshAuth,
    logout,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
  } = useApp();

  const [activeTab, setActiveTab] = useState<AccountTab>('bookings');
  const [bookingsPage, setBookingsPage] = useState(1);
  const [ordersPage, setOrdersPage] = useState(1);
  const [bookings, setBookings] = useState<MyAppointmentRow[]>([]);
  const [orders, setOrders] = useState<StoreOrderRow[]>([]);
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Review state
  const [reviewApptId, setReviewApptId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Email verification state
  const [emailCode, setEmailCode] = useState('');
  const [devEmailHint, setDevEmailHint] = useState<string | null>(null);

  // 2FA setup/disable state
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');

  const loadAccountData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [bRes, oRes] = await Promise.all([
        apiFetch<{ appointments: MyAppointmentRow[] }>('/api/v1/my/bookings'),
        apiFetch<{ orders: StoreOrderRow[] }>('/api/v1/my/orders'),
      ]);
      setBookings(bRes.appointments || []);
      setOrders(oRes.orders || []);
      if (authUser) {
        const sRes = await apiFetch<{ sessions: UserSessionItem[] }>('/api/v1/auth/sessions');
        setSessions(sRes.sessions || []);
      }
    } catch {
      // Keep UI usable
    } finally {
      setLoadingData(false);
    }
  }, [authUser]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  const handleCancelBooking = async (id: string) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/v1/my/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      setFeedback('نوبت با موفقیت لغو و بازه زمانی آزاد شد.');
      await loadAccountData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'لغو نوبت انجام نشد.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewApptId) return;
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/my/bookings/${encodeURIComponent(reviewApptId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment.trim() }),
      });
      setFeedback('نظر شما ثبت شد و پس از تأیید مدیر نمایش داده می‌شود.');
      setReviewApptId(null);
      setReviewComment('');
      await loadAccountData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت نظر انجام نشد.');
    }
  };

  const handleSendEmailOtp = async () => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        emailSent?: boolean;
        emailIntegrationEnabled?: boolean;
        emailError?: string;
        devVerificationHint?: string;
      }>('/api/v1/auth/email/send-code', {
        method: 'POST',
      });
      if (res.devVerificationHint) {
        setDevEmailHint(res.devVerificationHint);
      }
      if (res.emailSent) {
        setFeedback('کد ۶ رقمی تأیید به ایمیل شما ارسال شد. پوشه صندوق ورودی یا اسپم را بررسی کنید.');
      } else if (res.devVerificationHint) {
        setFeedback('کد تأیید ایمیل در محیط آزمایشی صادر شد.');
      } else {
        setErrorMsg(res.emailError || 'ارسال ایمیل با خطا مواجه شد.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد انجام نشد.');
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/auth/email/verify', {
        method: 'POST',
        body: JSON.stringify({ code: emailCode.trim() }),
      });
      setEmailCode('');
      setDevEmailHint(null);
      setFeedback('ایمیل شما با موفقیت تأیید شد.');
      await refreshAuth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'کد واردشده نادرست است.');
    }
  };

  const handleStart2FA = async () => {
    setErrorMsg(null);
    try {
      const data = await apiFetch<{ secret: string; otpauthUrl: string }>('/api/v1/auth/2fa/setup', {
        method: 'POST',
      });
      setTotpSetupData(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'شروع راه‌اندازی ورود دو مرحله‌ای ناموفق بود.');
    }
  };

  const handleEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ ok: boolean; recoveryCodes: string[] }>('/api/v1/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: totpConfirmCode.trim() }),
      });
      setRecoveryCodes(res.recoveryCodes);
      setTotpSetupData(null);
      setTotpConfirmCode('');
      setFeedback('ورود دو مرحله‌ای با موفقیت فعال شد.');
      await refreshAuth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تأیید کد انجام نشد.');
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: disablePassword }),
      });
      setDisablePassword('');
      setFeedback('ورود دو مرحله‌ای غیرفعال شد.');
      await refreshAuth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'غیرفعال‌سازی ورود دو مرحله‌ای انجام نشد.');
    }
  };

  const handleRevokeSession = async (id: string) => {
    await apiFetch(`/api/v1/auth/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
    await loadAccountData();
  };

  const handleLogoutAll = async () => {
    await apiFetch('/api/v1/auth/logout-all', { method: 'POST' });
    await refreshAuth();
  };

  return (
    <Layout>
      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12 flex flex-col gap-6">
        <header className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-headline text-headline-md text-pearl">
              {authUser ? `حساب کاربری ${authUser.full_name}` : 'پیگیری مهمان (نوبت‌ها و سفارش‌ها)'}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              {authUser
                ? `${authUser.email || ''} • ${authUser.phone || ''}`
                : 'اطلاعات نشست مهمان شما در این مرورگر نمایش داده می‌شود.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!authUser ? (
              <Link
                to="/login"
                className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
              >
                ورود یا ثبت‌نام برای ذخیره دائمی
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-[42px] px-5 rounded-full bg-surface-container-low border border-error/40 text-error font-label text-label-md"
              >
                خروج از حساب
              </button>
            )}
          </div>
        </header>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'bookings', label: `نوبت‌های من (${toFaDigits(bookings.length)})` },
              { id: 'orders', label: `سفارش‌های فروشگاه (${toFaDigits(orders.length)})` },
              ...(authUser
                ? [
                    {
                      id: 'notifications' as const,
                      label: `اعلان‌ها (${toFaDigits(unreadNotificationCount)})`,
                    },
                    { id: 'security' as const, label: 'امنیت و نشست‌ها' },
                  ]
                : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[40px] px-4 rounded-full font-label text-label-md border transition-colors ${
                activeTab === t.id
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="p-3 rounded-lg bg-primary/15 border border-primary/40 text-primary font-body text-body-md">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-body text-body-md">
            {errorMsg}
          </div>
        )}

        {activeTab === 'bookings' && (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت نوبت‌های شما اینجا نمایش داده می‌شود. پس از انجام کار می‌توانید به سالن امتیاز دهید و نظر بنویسید.
            </div>
            {loadingData ? (
              <div className="p-6 text-on-surface-variant">در حال بارگذاری نوبت‌ها...</div>
            ) : bookings.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">هنوز نوبتی ثبت نکرده‌اید</p>
                <Link
                  to="/booking"
                  className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  انتخاب آرایشگاه و رزرو نوبت
                </Link>
              </div>
            ) : (
              <>
              {bookings.slice((bookingsPage - 1) * 4, bookingsPage * 4).map((appt) => (
                <article
                  key={appt.id}
                  className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-label text-label-sm text-primary" dir="ltr">
                        {appt.booking_code}
                      </span>
                      <h2 className="font-title text-title-md text-pearl mt-0.5">
                        {appt.salon_name} {appt.salon_neighborhood ? `• ${appt.salon_neighborhood}` : ''}
                      </h2>
                      <p className="font-body text-body-md text-on-surface-variant">
                        {appt.services_text} • آرایشگر: {appt.barber_name}
                      </p>
                      <p className="font-label text-label-md text-pearl mt-1 tabular-nums">
                        {formatJalaliDateTime(appt.start_at)} • {formatToman(appt.price)}
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-surface-container-low border border-outline text-label-sm text-primary">
                      {appt.status === 'pending'
                        ? 'در انتظار تأیید'
                        : appt.status === 'approved' || appt.status === 'upcoming'
                          ? 'تأییدشده'
                          : appt.status === 'completed'
                            ? 'انجام‌شده'
                            : 'لغو / ردشده'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                    {['pending', 'approved', 'upcoming'].includes(appt.status) && (
                      <button
                        type="button"
                        onClick={() => void handleCancelBooking(appt.id)}
                        className="min-h-[38px] px-4 rounded-full bg-error/15 border border-error/40 text-error font-label text-label-sm"
                      >
                        لغو نوبت
                      </button>
                    )}
                    {authUser && appt.status === 'completed' && appt.reviewed === 0 && (
                      <button
                        type="button"
                        onClick={() => setReviewApptId(appt.id)}
                        className="min-h-[38px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                      >
                        ثبت نظر و امتیاز
                      </button>
                    )}
                  </div>

                  {reviewApptId === appt.id && (
                    <form onSubmit={handleSubmitReview} className="mt-2 p-4 rounded-lg bg-surface-container-low border border-primary/40 flex flex-col gap-3">
                      <div className="flex items-center gap-3">
                        <label className="font-label text-label-md text-pearl">امتیاز:</label>
                        <select
                          value={reviewRating}
                          onChange={(e) => setReviewRating(Number(e.target.value))}
                          className="min-h-[38px] px-3 bg-surface-container border border-outline rounded-md text-on-surface"
                        >
                          {[5, 4, 3, 2, 1].map((r) => (
                            <option key={r} value={r}>
                              {toFaDigits(r)} ستاره
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor={`review-text-${appt.id}`} className="font-label text-label-sm text-pearl">
                          نظر شما
                        </label>
                        <textarea
                          id={`review-text-${appt.id}`}
                          rows={2}
                          required
                          minLength={4}
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          placeholder="تجربه خود از کیفیت کار و زمان‌بندی سالن را بنویسید..."
                          className="p-3 bg-surface-container border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                        />
                        <span className="font-label text-label-sm text-on-surface-variant">
                          نظر شما پس از بررسی به دیگر کاربران کمک می‌کند بهتر انتخاب کنند.
                        </span>
                      </div>
                      <div className="flex gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => setReviewApptId(null)}
                          className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-secondary"
                        >
                          انصراف
                        </button>
                        <button
                          type="submit"
                          className="min-h-[38px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm"
                        >
                          ارسال نظر
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              ))}
              {bookings.length > 4 && (
                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={bookingsPage <= 1}
                    onClick={() => setBookingsPage((p) => Math.max(1, p - 1))}
                    className="min-h-[42px] px-4 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                  >
                    صفحه قبل
                  </button>
                  <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                    صفحه {toFaDigits(bookingsPage)} از {toFaDigits(Math.ceil(bookings.length / 4))}
                  </span>
                  <button
                    type="button"
                    disabled={bookingsPage >= Math.ceil(bookings.length / 4)}
                    onClick={() => setBookingsPage((p) => Math.min(Math.ceil(bookings.length / 4), p + 1))}
                    className="min-h-[42px] px-4 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                  >
                    صفحه بعد
                  </button>
                </div>
              )}
              </>
            )}
          </section>
        )}

        {activeTab === 'orders' && (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت آماده‌سازی و ارسال سفارش‌های فروشگاه شما در این بخش دیده می‌شود.
            </div>
            {orders.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">سفارشی ثبت نشده است</p>
                <Link
                  to="/store"
                  className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  مشاهده و خرید از فروشگاه
                </Link>
              </div>
            ) : (
              <>
              {orders.slice((ordersPage - 1) * 4, ordersPage * 4).map((ord) => (
                <article
                  key={ord.id}
                  className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-label-sm text-primary" dir="ltr">
                        {ord.order_code}
                      </span>
                      <h2 className="font-title text-title-md text-pearl">
                        {ord.product_name} × {toFaDigits(ord.quantity)}
                      </h2>
                    </div>
                    <span className="font-label text-label-lg text-primary tabular-nums">
                      {formatToman(ord.total_price)}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant">
                    تأمین‌کننده: {ord.seller_name} ·{' '}
                    {ord.delivery_method === 'salon_pickup' ? 'تحویل حضوری' : 'پیک شهری شیراز'}
                  </p>
                  <p className="font-label text-label-sm text-pearl">
                    وضعیت: {ORDER_STATUS_FA[ord.status] || ord.status}{' '}
                    {ord.tracking_note ? `— ${ord.tracking_note}` : ''}
                  </p>
                </article>
              ))}
              {orders.length > 4 && (
                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={ordersPage <= 1}
                    onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                    className="min-h-[42px] px-4 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                  >
                    صفحه قبل
                  </button>
                  <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                    صفحه {toFaDigits(ordersPage)} از {toFaDigits(Math.ceil(orders.length / 4))}
                  </span>
                  <button
                    type="button"
                    disabled={ordersPage >= Math.ceil(orders.length / 4)}
                    onClick={() => setOrdersPage((p) => Math.min(Math.ceil(orders.length / 4), p + 1))}
                    className="min-h-[42px] px-4 rounded-lg bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                  >
                    صفحه بعد
                  </button>
                </div>
              )}
              </>
            )}
          </section>
        )}

        {activeTab === 'notifications' && authUser && (
          <section className="flex flex-col gap-3">
            {notifications.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center text-on-surface-variant">
                اعلانی وجود ندارد.
              </div>
            ) : (
              notifications.map((n) => (
                <article
                  key={n.id}
                  className={`bg-surface-container border rounded-xl p-4 flex items-center justify-between gap-3 ${
                    n.status === 'read' ? 'border-outline-variant' : 'border-primary/50'
                  }`}
                >
                  <div>
                    <h3 className="font-title text-title-md text-pearl">{n.title}</h3>
                    <p className="font-body text-body-md text-on-surface-variant">{n.body}</p>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {formatJalaliDateTime(n.created_at)}
                    </span>
                  </div>
                  {n.status !== 'read' && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="min-h-[36px] px-3 rounded-full bg-primary text-on-primary font-label text-label-sm shrink-0"
                    >
                      خواندم
                    </button>
                  )}
                </article>
              ))
            )}
          </section>
        )}

        {activeTab === 'security' && authUser && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Email Verification */}
            <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
              <h2 className="font-title text-title-md text-pearl">تأیید ایمیل</h2>
              {authUser.email_verified_at ? (
                <p className="font-label text-label-md text-primary">
                  ایمیل ({authUser.email}) تأیید شده است.
                </p>
              ) : (
                <>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ایمیل {authUser.email} هنوز تأیید نشده است.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleSendEmailOtp()}
                    className="self-start min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary text-primary font-label text-label-sm"
                  >
                    ارسال کد تأیید ایمیل
                  </button>
                  {devEmailHint && (
                    <p className="text-label-md text-primary tabular-nums">
                      کد تأیید: <strong dir="ltr">{devEmailHint}</strong>
                    </p>
                  )}
                  <form onSubmit={handleVerifyEmail} className="flex flex-col gap-1.5">
                    <label htmlFor="verify-email-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی تأیید ایمیل
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="verify-email-code"
                        type="text"
                        required
                        dir="ltr"
                        value={emailCode}
                        onChange={(e) => setEmailCode(e.target.value)}
                        placeholder="123456"
                        className="flex-1 min-h-[40px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                      >
                        تأیید
                      </button>
                    </div>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      کد ارسال‌شده به ایمیلتان را بدون فاصله وارد کنید.
                    </span>
                  </form>
                </>
              )}
            </div>

            {/* Two-Factor Authentication */}
            <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
              <h2 className="font-title text-title-md text-pearl">ورود دو مرحله‌ای</h2>
              {authUser.totp_enabled ? (
                <>
                  <p className="font-label text-label-md text-primary">
                    ورود دو مرحله‌ای برای حساب شما فعال است.
                  </p>
                  <form onSubmit={handleDisable2FA} className="flex flex-col gap-2.5">
                    <PasswordInput
                      required
                      autoComplete="current-password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder="رمز عبور فعلی خود را وارد کنید"
                      inputClassName="min-h-[44px]"
                    />
                    <button
                      type="submit"
                      className="self-start min-h-[42px] px-4 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm"
                    >
                      غیرفعال کردن ورود دو مرحله‌ای
                    </button>
                  </form>
                </>
              ) : totpSetupData ? (
                <form onSubmit={handleEnable2FA} className="flex flex-col gap-3">
                  <p className="font-body text-body-md text-on-surface-variant">
                    کلید زیر را در نرم‌افزار کدساز دو مرحله‌ای گوشی خود وارد کنید:
                  </p>
                  <code dir="ltr" className="p-2.5 rounded bg-surface-container-low border border-outline text-primary text-label-md break-all select-all">
                    {totpSetupData.secret}
                  </code>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="totp-confirm-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی برنامه
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="totp-confirm-code"
                        type="text"
                        required
                        dir="ltr"
                        value={totpConfirmCode}
                        onChange={(e) => setTotpConfirmCode(e.target.value)}
                        placeholder="123456"
                        className="flex-1 min-h-[40px] px-3 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                      >
                        فعال‌سازی
                      </button>
                    </div>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      کد ۶ رقمی نمایش‌داده‌شده در برنامه را وارد کنید.
                    </span>
                  </div>
                </form>
              ) : (
                <>
                  <p className="font-body text-body-md text-on-surface-variant">
                    برای امنیت بیشتر حساب کاربری، به‌ویژه در پنل‌های مدیریتی، ورود دو مرحله‌ای را فعال کنید.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleStart2FA()}
                    className="self-start min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
                  >
                    فعال‌سازی ورود دو مرحله‌ای
                  </button>
                </>
              )}
              {recoveryCodes && (
                <div className="p-3 rounded-lg bg-primary/10 border border-primary/40 flex flex-col gap-2">
                  <p className="font-label text-label-md text-primary">
                    کدهای بازیابی یک‌بارمصرف (در جای امن نگه دارید):
                  </p>
                  <div className="grid grid-cols-2 gap-1 font-mono text-label-sm text-pearl" dir="ltr">
                    {recoveryCodes.map((rc) => (
                      <span key={rc}>{rc}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Active Sessions */}
            <div className="md:col-span-2 bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="font-title text-title-md text-pearl">نشست‌های فعال</h2>
                <button
                  type="button"
                  onClick={() => void handleLogoutAll()}
                  className="min-h-[38px] px-4 rounded-full bg-error/15 border border-error/40 text-error font-label text-label-sm"
                >
                  خروج از همه دستگاه‌ها
                </button>
              </div>
              <div className="divide-y divide-outline-variant">
                {sessions.map((s) => (
                  <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-label-md text-pearl">
                        {s.isCurrent ? 'دستگاه فعلی' : 'نشست دیگر'} • نشانی شبکه:{' '}
                        <span dir="ltr">{s.ip_address || '—'}</span>
                      </p>
                      <p className="font-body text-body-md text-on-surface-variant text-xs truncate max-w-xl">
                        {s.user_agent || 'مرورگر وب'}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(s.id)}
                        className="min-h-[36px] px-3 rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm self-start"
                      >
                        لغو نشست
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
    </Layout>
  );
}
