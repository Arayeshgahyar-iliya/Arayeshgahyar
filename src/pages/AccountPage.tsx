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
  type UserRole,
  type UserSessionItem,
} from '../lib/api';
import { PORTAL_ROUTES } from '../lib/routes';

type AccountTab = 'profile' | 'bookings' | 'orders' | 'notifications' | 'security';

const ROLE_LABEL_FA: Record<UserRole, string> = {
  owner: 'مالک پلتفرم',
  admin: 'مدیر سامانه',
  barber: 'آرایشگر و مدیر سالن',
  customer: 'مشتری',
};

const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  paid: 'پرداخت تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده با پیک',
  delivered: 'تحویل‌داده‌شده',
  canceled: 'لغوشده',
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

  const [activeTab, setActiveTab] = useState<AccountTab>(() => (authUser ? 'profile' : 'bookings'));
  const [bookingsPage, setBookingsPage] = useState(1);
  const [ordersPage, setOrdersPage] = useState(1);
  const [bookings, setBookings] = useState<MyAppointmentRow[]>([]);
  const [orders, setOrders] = useState<StoreOrderRow[]>([]);
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [savingAction, setSavingAction] = useState(false);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [emailActionBusy, setEmailActionBusy] = useState(false);
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Profile edit state
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');

  // Email change state
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [emailChangeSentTo, setEmailChangeSentTo] = useState<string | null>(null);
  const [emailChangeCode, setEmailChangeCode] = useState('');
  const [devEmailChangeHint, setDevEmailChangeHint] = useState<string | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Review state
  const [reviewApptId, setReviewApptId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Existing email verification state
  const [emailCode, setEmailCode] = useState('');
  const [devEmailHint, setDevEmailHint] = useState<string | null>(null);

  // 2FA setup/disable state
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');

  useEffect(() => {
    if (authUser) {
      setProfileName(authUser.full_name || '');
      setProfilePhone(authUser.phone || '');
    } else if (activeTab === 'profile' || activeTab === 'notifications' || activeTab === 'security') {
      setActiveTab('bookings');
    }
  }, [authUser, activeTab]);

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

  const minPasswordLen = authUser && (authUser.role === 'owner' || authUser.role === 'admin') ? 10 : 8;

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setSavingAction(true);
    try {
      await apiFetch('/api/v1/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: profileName.trim(),
          phone: profilePhone.trim(),
        }),
      });
      await refreshAuth();
      setFeedback('مشخصات حساب کاربری با موفقیت به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی مشخصات انجام نشد.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setSavingAction(true);
    try {
      const target = newEmailInput.trim().toLowerCase();
      const res = await apiFetch<{
        ok: boolean;
        emailSent?: boolean;
        devVerificationHint?: string;
      }>('/api/v1/auth/email/change-request', {
        method: 'POST',
        body: JSON.stringify({
          new_email: target,
          current_password: emailChangePassword,
        }),
      });
      setEmailChangeSentTo(target);
      setEmailChangeCode('');
      setDevEmailChangeHint(res.devVerificationHint || null);
      setFeedback(
        res.devVerificationHint
          ? 'کد تأیید تغییر ایمیل صادر شد.'
          : 'کد ۶ رقمی تأیید به ایمیل جدید ارسال شد. پوشه ورودی یا هرزنامه را بررسی کنید.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت درخواست تغییر ایمیل انجام نشد.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleConfirmEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailChangeSentTo) return;
    setErrorMsg(null);
    setFeedback(null);
    setSavingAction(true);
    try {
      await apiFetch('/api/v1/auth/email/change-confirm', {
        method: 'POST',
        body: JSON.stringify({
          new_email: emailChangeSentTo,
          code: emailChangeCode.trim(),
        }),
      });
      setEmailChangeSentTo(null);
      setNewEmailInput('');
      setEmailChangePassword('');
      setEmailChangeCode('');
      setDevEmailChangeHint(null);
      await refreshAuth();
      setFeedback('نشانی ایمیل حساب شما با موفقیت تغییر یافت و تأیید شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تأیید ایمیل جدید انجام نشد.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('رمز عبور جدید و تکرار آن یکسان نیستند.');
      return;
    }
    setSavingAction(true);
    try {
      await apiFetch('/api/v1/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      await Promise.all([refreshAuth(), loadAccountData()]);
      setFeedback('رمز عبور شما تغییر یافت و نشست‌های دیگر دستگاه‌ها برای امنیت بیشتر بسته شدند.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر رمز عبور انجام نشد.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleCancelBooking = async (id: string) => {
    if (busyBookingId === id) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyBookingId(id);
    try {
      await apiFetch(`/api/v1/my/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      setFeedback('نوبت با موفقیت لغو و بازه زمانی آزاد شد.');
      await loadAccountData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'لغو نوبت انجام نشد.');
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewApptId || submittingReview) return;
    setErrorMsg(null);
    setSubmittingReview(true);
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
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (emailActionBusy) return;
    setErrorMsg(null);
    setFeedback(null);
    setEmailActionBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        emailSent?: boolean;
        emailError?: string;
        devVerificationHint?: string;
      }>('/api/v1/auth/email/send-code', {
        method: 'POST',
      });
      if (res.devVerificationHint) {
        setDevEmailHint(res.devVerificationHint);
      }
      if (res.emailSent) {
        setFeedback('کد ۶ رقمی تأیید به ایمیل شما ارسال شد. صندوق ورودی یا هرزنامه را بررسی کنید.');
      } else if (res.devVerificationHint) {
        setFeedback('کد تأیید ایمیل در محیط توسعه صادر شد.');
      } else {
        setErrorMsg(res.emailError || 'ارسال ایمیل با خطا مواجه شد.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد انجام نشد.');
    } finally {
      setEmailActionBusy(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailActionBusy) return;
    setErrorMsg(null);
    setEmailActionBusy(true);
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
    } finally {
      setEmailActionBusy(false);
    }
  };

  const handleStart2FA = async () => {
    if (twoFaBusy) return;
    setErrorMsg(null);
    setTwoFaBusy(true);
    try {
      const data = await apiFetch<{ secret: string; otpauthUrl: string }>('/api/v1/auth/2fa/setup', {
        method: 'POST',
      });
      setTotpSetupData(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'شروع راه‌اندازی ورود دو مرحله‌ای ناموفق بود.');
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (twoFaBusy) return;
    setErrorMsg(null);
    setTwoFaBusy(true);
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
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (twoFaBusy) return;
    setErrorMsg(null);
    setTwoFaBusy(true);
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
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    if (busySessionId) return;
    setErrorMsg(null);
    setBusySessionId(id);
    try {
      await apiFetch(`/api/v1/auth/sessions/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
      await loadAccountData();
      setFeedback('نشست انتخاب‌شده با موفقیت لغو شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'لغو نشست انجام نشد.');
    } finally {
      setBusySessionId(null);
    }
  };

  const handleLogoutAll = async () => {
    if (busySessionId) return;
    setErrorMsg(null);
    setBusySessionId('all');
    try {
      await apiFetch('/api/v1/auth/logout-all', { method: 'POST' });
      await refreshAuth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خروج از همه دستگاه‌ها انجام نشد.');
    } finally {
      setBusySessionId(null);
    }
  };

  return (
    <Layout>
      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12 flex flex-col gap-6">
        <header className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-headline text-headline-md text-pearl">
                {authUser ? `حساب کاربری ${authUser.full_name}` : 'پیگیری مهمان'}
              </h1>
              {authUser && (
                <span className="px-2.5 py-0.5 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm">
                  {ROLE_LABEL_FA[authUser.role]}
                </span>
              )}
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              {authUser
                ? `${authUser.email || 'بدون ایمیل'} · ${authUser.phone || 'بدون موبایل'}${
                    authUser.salon_name ? ` · سالن ${authUser.salon_name}` : ''
                  }`
                : 'اطلاعات نشست مهمان شما در این مرورگر نمایش داده می‌شود.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!authUser ? (
              <Link
                to="/login"
                className="btn-press min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
              >
                ورود یا ثبت‌نام دائمی
              </Link>
            ) : (
              <>
                {authUser.role !== 'customer' && (
                  <Link
                    to={
                      authUser.role === 'owner'
                        ? PORTAL_ROUTES.owner
                        : authUser.role === 'admin'
                          ? PORTAL_ROUTES.admin
                          : PORTAL_ROUTES.barber
                    }
                    className="btn-press min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-md inline-flex items-center"
                  >
                    {authUser.role === 'owner'
                      ? 'پنل مالک'
                      : authUser.role === 'admin'
                        ? 'پنل مدیریت'
                        : 'پنل سالن و آرایشگر'}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="btn-press min-h-[42px] px-5 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-md"
                >
                  خروج از حساب
                </button>
              </>
            )}
          </div>
        </header>

        {authUser && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">نوبت‌های ثبت‌شده</span>
              <strong className="font-headline text-headline-sm text-pearl tabular-nums">
                {toFaDigits(bookings.length)}
              </strong>
            </div>
            <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">سفارش‌های فروشگاه</span>
              <strong className="font-headline text-headline-sm text-pearl tabular-nums">
                {toFaDigits(orders.length)}
              </strong>
            </div>
            <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">وضعیت ایمیل</span>
              <strong
                className={`font-title text-title-md ${
                  authUser.email_verified_at ? 'text-primary' : 'text-on-surface-variant'
                }`}
              >
                {authUser.email_verified_at ? 'تأییدشده' : 'نیاز به تأیید'}
              </strong>
            </div>
            <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface-variant">ورود دو مرحله‌ای</span>
              <strong
                className={`font-title text-title-md ${
                  authUser.totp_enabled ? 'text-primary' : 'text-on-surface-variant'
                }`}
              >
                {authUser.totp_enabled ? 'فعال' : 'غیرفعال'}
              </strong>
            </div>
          </section>
        )}

        <div className="flex flex-wrap gap-2">
          {(
            [
              ...(authUser ? [{ id: 'profile' as const, label: 'مشخصات و اطلاعات حساب' }] : []),
              { id: 'bookings' as const, label: `نوبت‌های من (${toFaDigits(bookings.length)})` },
              { id: 'orders' as const, label: `سفارش‌های فروشگاه (${toFaDigits(orders.length)})` },
              ...(authUser
                ? [
                    {
                      id: 'notifications' as const,
                      label: `اعلان‌ها (${toFaDigits(unreadNotificationCount)})`,
                    },
                    { id: 'security' as const, label: 'رمز عبور و امنیت' },
                  ]
                : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setFeedback(null);
                setErrorMsg(null);
              }}
              className={`btn-press min-h-[42px] px-4 rounded-xl font-label text-label-md border transition-colors ${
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
          <div className="p-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-body text-body-md">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-error font-body text-body-md">
            {errorMsg}
          </div>
        )}

        {activeTab === 'profile' && authUser && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Full Account Metadata */}
            <div className="lg:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4">
              <h2 className="font-title text-title-lg text-pearl">اطلاعات ثبت‌شده حساب کاربری</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">نام و نام خانوادگی</span>
                  <span className="font-body text-body-md text-pearl">{authUser.full_name}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">ایمیل فعلی</span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-body text-body-md text-pearl truncate" dir="ltr">
                      {authUser.email || '—'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                        authUser.email_verified_at
                          ? 'bg-primary/15 text-primary'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {authUser.email_verified_at ? 'تأییدشده' : 'تأییدنشده'}
                    </span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">شماره موبایل</span>
                  <span className="font-body text-body-md text-pearl tabular-nums" dir="ltr">
                    {authUser.phone || '—'}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">نوع حساب و نقش</span>
                  <span className="font-body text-body-md text-pearl">
                    {ROLE_LABEL_FA[authUser.role]}
                    {authUser.salon_name ? ` — ${authUser.salon_name}` : ''}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">تاریخ عضویت</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.created_at)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">آخرین ورود</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.last_login_at)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">آخرین تغییر رمز عبور</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.password_changed_at)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">تأیید قوانین و حریم خصوصی</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.accepted_terms_at)}
                  </span>
                </div>
              </div>
            </div>

            {/* Edit Name & Phone */}
            <form
              onSubmit={handleUpdateProfile}
              className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4"
            >
              <div>
                <h2 className="font-title text-title-md text-pearl">ویرایش نام و شماره موبایل</h2>
                <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                  نام نمایشی در نوبت‌ها و شماره هماهنگی سفارش‌ها از این بخش قابل ویرایش است.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-fullname" className="font-label text-label-md text-on-surface">
                  نام و نام خانوادگی
                </label>
                <input
                  id="profile-fullname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="min-h-[46px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-phone" className="font-label text-label-md text-on-surface">
                  شماره موبایل
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  required
                  dir="ltr"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="09171234567"
                  className="min-h-[46px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingAction}
                className="btn-press self-start min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingAction ? 'در حال ذخیره...' : 'ذخیره تغییرات مشخصات'}
              </button>
            </form>

            {/* Change Email */}
            <div className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4">
              <div>
                <h2 className="font-title text-title-md text-pearl">تغییر نشانی ایمیل</h2>
                <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                  برای تغییر ایمیل، ابتدا کد تأیید ۶ رقمی به نشانی جدید ارسال و تأیید می‌شود.
                </p>
              </div>
              {!emailChangeSentTo ? (
                <form onSubmit={handleRequestEmailChange} className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="new-email-input" className="font-label text-label-md text-on-surface">
                      ایمیل جدید
                    </label>
                    <input
                      id="new-email-input"
                      type="email"
                      required
                      dir="ltr"
                      value={newEmailInput}
                      onChange={(e) => setNewEmailInput(e.target.value)}
                      placeholder="name@example.com"
                      className="min-h-[46px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="email-change-pass" className="font-label text-label-md text-on-surface">
                      رمز عبور فعلی (برای تأیید هویت)
                    </label>
                    <PasswordInput
                      id="email-change-pass"
                      required
                      autoComplete="current-password"
                      value={emailChangePassword}
                      onChange={(e) => setEmailChangePassword(e.target.value)}
                      placeholder="رمز عبور فعلی خود را وارد کنید"
                      inputClassName="rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingAction}
                    className="btn-press self-start min-h-[44px] px-5 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-md disabled:opacity-60"
                  >
                    {savingAction ? 'در حال ارسال...' : 'ارسال کد تأیید به ایمیل جدید'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmEmailChange} className="flex flex-col gap-3.5">
                  <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant">
                    کد ۶ رقمی به <strong dir="ltr" className="text-pearl">{emailChangeSentTo}</strong> ارسال شد.
                  </div>
                  {devEmailChangeHint && (
                    <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                      کد آزمایشی محیط توسعه: <strong dir="ltr">{devEmailChangeHint}</strong>
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="confirm-new-email-code" className="font-label text-label-md text-on-surface">
                      کد تأیید ۶ رقمی
                    </label>
                    <input
                      id="confirm-new-email-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      dir="ltr"
                      value={emailChangeCode}
                      onChange={(e) => setEmailChangeCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="min-h-[46px] px-3.5 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEmailChangeSentTo(null);
                        setEmailChangeCode('');
                        setDevEmailChangeHint(null);
                      }}
                      className="btn-press min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      disabled={savingAction || emailChangeCode.length !== 6}
                      className="btn-press min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                    >
                      {savingAction ? 'در حال ثبت...' : 'تأیید و تغییر ایمیل'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>
        )}

        {activeTab === 'bookings' && (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت نوبت‌های شما اینجا نمایش داده می‌شود. پس از انجام کار می‌توانید به سالن امتیاز دهید و نظر بنویسید.
            </div>
            {loadingData ? (
              <div className="p-6 text-on-surface-variant">در حال بارگذاری نوبت‌ها...</div>
            ) : bookings.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">هنوز نوبتی ثبت نکرده‌اید</p>
                <Link
                  to="/booking"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  انتخاب آرایشگاه و رزرو نوبت
                </Link>
              </div>
            ) : (
              <>
                {bookings.slice((bookingsPage - 1) * 4, bookingsPage * 4).map((appt) => (
                  <article
                    key={appt.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-label text-label-sm text-primary" dir="ltr">
                          {appt.booking_code}
                        </span>
                        <h2 className="font-title text-title-md text-pearl mt-0.5">
                          {appt.salon_name} {appt.salon_neighborhood ? `· ${appt.salon_neighborhood}` : ''}
                        </h2>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {appt.services_text} · آرایشگر: {appt.barber_name}
                        </p>
                        <p className="font-label text-label-md text-pearl mt-1 tabular-nums">
                          {formatJalaliDateTime(appt.start_at)} · {formatToman(appt.price)}
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-surface-container-low border border-outline text-label-sm text-primary">
                        {appt.status === 'pending'
                          ? 'در انتظار تأیید'
                          : appt.status === 'approved' || appt.status === 'upcoming'
                            ? 'تأییدشده'
                            : appt.status === 'completed'
                              ? 'انجام‌شده'
                              : 'لغو یا ردشده'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                      {['pending', 'approved', 'upcoming'].includes(appt.status) && (
                        <button
                          type="button"
                          disabled={busyBookingId === appt.id}
                          onClick={() => void handleCancelBooking(appt.id)}
                          className="btn-press min-h-[42px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                        >
                          {busyBookingId === appt.id ? 'در حال لغو...' : 'لغو نوبت'}
                        </button>
                      )}
                      {authUser && appt.status === 'completed' && appt.reviewed === 0 && (
                        <button
                          type="button"
                          onClick={() => setReviewApptId(appt.id)}
                          className="btn-press min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                        >
                          ثبت نظر و امتیاز
                        </button>
                      )}
                    </div>

                    {reviewApptId === appt.id && (
                      <form
                        onSubmit={handleSubmitReview}
                        className="mt-2 p-4 rounded-xl bg-surface-container-low border border-primary/40 flex flex-col gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <label htmlFor={`review-rating-${appt.id}`} className="font-label text-label-md text-pearl">
                            امتیاز:
                          </label>
                          <select
                            id={`review-rating-${appt.id}`}
                            value={reviewRating}
                            onChange={(e) => setReviewRating(Number(e.target.value))}
                            className="min-h-[42px] px-3 bg-surface-container border border-outline rounded-lg text-on-surface"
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
                            className="p-3 bg-surface-container border border-outline rounded-lg text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div className="flex gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => setReviewApptId(null)}
                            className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline text-secondary"
                          >
                            انصراف
                          </button>
                          <button
                            type="submit"
                            disabled={submittingReview}
                            className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                          >
                            {submittingReview ? 'در حال ارسال...' : 'ارسال نظر'}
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
                      className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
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
                      className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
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
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت آماده‌سازی و ارسال سفارش‌های فروشگاه شما در این بخش دیده می‌شود.
            </div>
            {orders.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">سفارشی ثبت نشده است</p>
                <Link
                  to="/store"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  مشاهده و خرید از فروشگاه
                </Link>
              </div>
            ) : (
              <>
                {orders.slice((ordersPage - 1) * 4, ordersPage * 4).map((ord) => (
                  <article
                    key={ord.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-2"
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
                      className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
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
                      className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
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
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                اعلانی وجود ندارد.
              </div>
            ) : (
              notifications.map((n) => (
                <article
                  key={n.id}
                  className={`bg-surface-container border rounded-2xl p-4 flex items-center justify-between gap-3 ${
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
                      className="btn-press min-h-[36px] px-3.5 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0"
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
            {/* Change Password */}
            <form
              onSubmit={handleChangePassword}
              className="md:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4"
            >
              <div>
                <h2 className="font-title text-title-md text-pearl">تغییر رمز عبور حساب</h2>
                <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                  حداقل {toFaDigits(minPasswordLen)} کاراکتر انتخاب کنید. پس از تغییر رمز، سایر دستگاه‌های متصل به‌طور خودکار خارج می‌شوند.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sec-cur-pass" className="font-label text-label-sm text-on-surface">
                    رمز عبور فعلی
                  </label>
                  <PasswordInput
                    id="sec-cur-pass"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="رمز عبور فعلی"
                    inputClassName="rounded-xl"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sec-new-pass" className="font-label text-label-sm text-on-surface">
                    رمز عبور جدید
                  </label>
                  <PasswordInput
                    id="sec-new-pass"
                    required
                    minLength={minPasswordLen}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={`حداقل ${toFaDigits(minPasswordLen)} کاراکتر`}
                    inputClassName="rounded-xl"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sec-confirm-pass" className="font-label text-label-sm text-on-surface">
                    تکرار رمز عبور جدید
                  </label>
                  <PasswordInput
                    id="sec-confirm-pass"
                    required
                    minLength={minPasswordLen}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="تکرار رمز جدید"
                    inputClassName="rounded-xl"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingAction}
                className="btn-press self-start min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingAction ? 'در حال ثبت...' : 'به‌روزرسانی رمز عبور'}
              </button>
            </form>

            {/* Current Email Verification */}
            <div className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-3">
              <h2 className="font-title text-title-md text-pearl">تأیید ایمیل فعلی</h2>
              {authUser.email_verified_at ? (
                <p className="font-label text-label-md text-primary">
                  ایمیل <span dir="ltr">({authUser.email})</span> تأیید شده است.
                </p>
              ) : (
                <>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ایمیل <span dir="ltr">{authUser.email}</span> هنوز تأیید نشده است.
                  </p>
                  <button
                    type="button"
                    disabled={emailActionBusy}
                    onClick={() => void handleSendEmailOtp()}
                    className="btn-press self-start min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm disabled:opacity-60"
                  >
                    {emailActionBusy ? 'در حال ارسال...' : 'ارسال کد تأیید ایمیل'}
                  </button>
                  {devEmailHint && (
                    <p className="text-label-md text-primary tabular-nums">
                      کد آزمایشی: <strong dir="ltr">{devEmailHint}</strong>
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
                        className="flex-1 min-h-[42px] px-3 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={emailActionBusy}
                        className="btn-press min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        تأیید
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>

            {/* Two-Factor Authentication */}
            <div className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-3">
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
                      inputClassName="min-h-[44px] rounded-xl"
                    />
                    <button
                      type="submit"
                      disabled={twoFaBusy}
                      className="btn-press self-start min-h-[42px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                    >
                      {twoFaBusy ? 'در حال انجام...' : 'غیرفعال کردن ورود دو مرحله‌ای'}
                    </button>
                  </form>
                </>
              ) : totpSetupData ? (
                <form onSubmit={handleEnable2FA} className="flex flex-col gap-3">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    کلید زیر را در نرم‌افزار کدساز دو مرحله‌ای گوشی خود وارد کنید:
                  </p>
                  <code
                    dir="ltr"
                    className="p-2.5 rounded-xl bg-surface-container-low border border-outline text-primary text-label-md break-all select-all"
                  >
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
                        className="flex-1 min-h-[42px] px-3 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={twoFaBusy}
                        className="btn-press min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        {twoFaBusy ? '...' : 'فعال‌سازی'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <>
                  <p className="font-body text-body-md text-on-surface-variant">
                    برای امنیت بیشتر حساب کاربری، به‌ویژه در پنل‌های مدیریتی، ورود دو مرحله‌ای را فعال کنید.
                  </p>
                  <button
                    type="button"
                    disabled={twoFaBusy}
                    onClick={() => void handleStart2FA()}
                    className="btn-press self-start min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                  >
                    {twoFaBusy ? 'در حال آماده‌سازی...' : 'فعال‌سازی ورود دو مرحله‌ای'}
                  </button>
                </>
              )}
              {recoveryCodes && (
                <div className="p-3 rounded-xl bg-primary/10 border border-primary/40 flex flex-col gap-2">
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
            <div className="md:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="font-title text-title-md text-pearl">نشست‌های فعال</h2>
                <button
                  type="button"
                  disabled={Boolean(busySessionId)}
                  onClick={() => void handleLogoutAll()}
                  className="btn-press min-h-[42px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                >
                  {busySessionId === 'all' ? 'در حال خروج...' : 'خروج از همه دستگاه‌ها'}
                </button>
              </div>
              <div className="divide-y divide-outline-variant">
                {sessions.map((s) => (
                  <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-label-md text-pearl">
                        {s.isCurrent ? 'دستگاه فعلی' : 'نشست دیگر'} · نشانی شبکه:{' '}
                        <span dir="ltr">{s.ip_address || '—'}</span>
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant truncate max-w-xl">
                        {s.user_agent || 'مرورگر وب'}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        disabled={Boolean(busySessionId)}
                        onClick={() => void handleRevokeSession(s.id)}
                        className="btn-press min-h-[40px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-error font-label text-label-sm self-start disabled:opacity-60"
                      >
                        {busySessionId === s.id ? 'در حال لغو...' : 'لغو نشست'}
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
