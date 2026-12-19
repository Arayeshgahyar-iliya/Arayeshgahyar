import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { MediaUploader } from '../components/MediaUploader';
import { PasswordInput } from '../components/PasswordInput';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  formatJalaliTime,
  getJalaliDayKey,
  type MyAppointmentRow,
  type MyComplaintItem,
  type MyReviewItem,
  type OrderStatusEvent,
  type SavedSalonItem,
  type StoreOrderRow,
  type TimeSlotItem,
  type UserAddressItem,
  type UserRole,
  type UserSessionItem,
} from '../lib/api';
import { buildSalonDetailUrl, PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo, resolveTelegramBotUrl } from '../lib/telegram';

type AccountTab =
  | 'profile'
  | 'bookings'
  | 'orders'
  | 'activity'
  | 'saved'
  | 'addresses'
  | 'notifications'
  | 'security';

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

const normalizeOtpDigits = (raw: string): string =>
  raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '')
    .slice(0, 6);

const formatCountdownFa = (msLeft: number): string => {
  const totalSec = Math.max(0, Math.ceil(msLeft / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return toFaDigits(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
};

export function AccountPage() {
  const {
    authUser,
    refreshAuth,
    logout,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    neighborhoods,
    siteSettings,
  } = useApp();

  const [activeTab, setActiveTab] = useState<AccountTab>(() => (authUser ? 'profile' : 'bookings'));
  const [bookingsPage, setBookingsPage] = useState(1);
  const [ordersPage, setOrdersPage] = useState(1);
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | 'active' | 'completed' | 'closed'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'active' | 'delivered' | 'canceled'>('all');
  const [bookings, setBookings] = useState<MyAppointmentRow[]>([]);
  const [orders, setOrders] = useState<StoreOrderRow[]>([]);
  const [myReviews, setMyReviews] = useState<MyReviewItem[]>([]);
  const [myComplaints, setMyComplaints] = useState<MyComplaintItem[]>([]);
  const [savedSalons, setSavedSalons] = useState<SavedSalonItem[]>([]);
  const [addresses, setAddresses] = useState<UserAddressItem[]>([]);
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [savingAction, setSavingAction] = useState(false);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busySavedId, setBusySavedId] = useState<string | null>(null);
  const [busyAddressId, setBusyAddressId] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [emailActionBusy, setEmailActionBusy] = useState(false);
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reschedule modal state
  const [rescheduleAppt, setRescheduleAppt] = useState<MyAppointmentRow | null>(null);
  const [rescheduleSlots, setRescheduleSlots] = useState<TimeSlotItem[]>([]);
  const [loadingRescheduleSlots, setLoadingRescheduleSlots] = useState(false);
  const [selectedNewSlotId, setSelectedNewSlotId] = useState('');
  const [savingReschedule, setSavingReschedule] = useState(false);

  // Order timeline modal state
  const [trackingOrder, setTrackingOrder] = useState<StoreOrderRow | null>(null);
  const [trackingEvents, setTrackingEvents] = useState<OrderStatusEvent[]>([]);
  const [loadingTracking, setLoadingTracking] = useState(false);

  // Address form state
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrTitle, setAddrTitle] = useState('منزل');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrNeighborhood, setAddrNeighborhood] = useState('معالی‌آباد');
  const [addrFull, setAddrFull] = useState('');
  const [addrPostalCode, setAddrPostalCode] = useState('');
  const [addrDefault, setAddrDefault] = useState(true);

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
  const [pwChangeMode, setPwChangeMode] = useState<'password' | 'email_otp'>('password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [pwChangeOtpSent, setPwChangeOtpSent] = useState(false);
  const [pwChangeOtpCode, setPwChangeOtpCode] = useState('');
  const [pwChangeOtpBusy, setPwChangeOtpBusy] = useState(false);
  const [devPwChangeHint, setDevPwChangeHint] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Review state
  const [reviewApptId, setReviewApptId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  // Existing email verification state
  const [emailCode, setEmailCode] = useState('');
  const [devEmailHint, setDevEmailHint] = useState<string | null>(null);

  // OTP countdown timer state (real timestamps so tab switching stays accurate)
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [emailOtpCooldownUntil, setEmailOtpCooldownUntil] = useState<number>(0);
  const [emailOtpExpiresAt, setEmailOtpExpiresAt] = useState<number>(0);
  const [emailChangeCooldownUntil, setEmailChangeCooldownUntil] = useState<number>(0);
  const [emailChangeExpiresAt, setEmailChangeExpiresAt] = useState<number>(0);
  const [pwChangeOtpCooldownUntil, setPwChangeOtpCooldownUntil] = useState<number>(0);
  const [pwChangeOtpExpiresAt, setPwChangeOtpExpiresAt] = useState<number>(0);

  // 2FA setup/disable state
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string | null>(null);
  const [totpCopied, setTotpCopied] = useState(false);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState('');

  const hasActiveOtpTimer =
    emailOtpCooldownUntil > nowTick ||
    emailOtpExpiresAt > nowTick ||
    emailChangeCooldownUntil > nowTick ||
    emailChangeExpiresAt > nowTick ||
    pwChangeOtpCooldownUntil > nowTick ||
    pwChangeOtpExpiresAt > nowTick;

  useEffect(() => {
    if (!hasActiveOtpTimer) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasActiveOtpTimer]);

  useEffect(() => {
    let cancelled = false;
    if (!totpSetupData?.otpauthUrl) {
      setTotpQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(totpSetupData.otpauthUrl, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#030b10', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setTotpQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setTotpQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [totpSetupData]);

  useEffect(() => {
    if (authUser) {
      setProfileName(authUser.full_name || '');
      setProfilePhone(authUser.phone || '');
      setAddrRecipient((prev) => prev || authUser.full_name || '');
      setAddrPhone((prev) => prev || authUser.phone || '');
    } else if (
      activeTab === 'profile' ||
      activeTab === 'activity' ||
      activeTab === 'saved' ||
      activeTab === 'addresses' ||
      activeTab === 'notifications' ||
      activeTab === 'security'
    ) {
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
        const [sRes, savedRes, addrRes, revRes, cmpRes] = await Promise.all([
          apiFetch<{ sessions: UserSessionItem[] }>('/api/v1/auth/sessions'),
          apiFetch<{ savedSalons: SavedSalonItem[] }>('/api/v1/my/saved-salons'),
          apiFetch<{ addresses: UserAddressItem[] }>('/api/v1/my/addresses'),
          apiFetch<{ reviews: MyReviewItem[] }>('/api/v1/my/reviews').catch(() => ({ reviews: [] })),
          apiFetch<{ complaints: MyComplaintItem[] }>('/api/v1/my/complaints').catch(() => ({ complaints: [] })),
        ]);
        setSessions(sRes.sessions || []);
        setSavedSalons(savedRes.savedSalons || []);
        setAddresses(addrRes.addresses || []);
        setMyReviews(revRes.reviews || []);
        setMyComplaints(cmpRes.complaints || []);
      } else {
        setSavedSalons([]);
        setAddresses([]);
        setSessions([]);
        setMyReviews([]);
        setMyComplaints([]);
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
      const ts = Date.now();
      setNowTick(ts);
      setEmailChangeCooldownUntil(ts + 60_000);
      setEmailChangeExpiresAt(ts + 15 * 60_000);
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

  const handleRequestPwChangeOtp = async () => {
    if (pwChangeOtpBusy) return;
    setErrorMsg(null);
    setFeedback(null);
    setPwChangeOtpBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        emailSent?: boolean;
        devVerificationHint?: string;
      }>('/api/v1/auth/password/change-request-code', {
        method: 'POST',
      });
      setPwChangeOtpSent(true);
      setPwChangeOtpCode('');
      const ts = Date.now();
      setNowTick(ts);
      setPwChangeOtpCooldownUntil(ts + 60_000);
      setPwChangeOtpExpiresAt(ts + 10 * 60_000);
      setDevPwChangeHint(res.devVerificationHint || null);
      setFeedback(
        res.devVerificationHint
          ? 'کد تغییر رمز عبور در محیط توسعه صادر شد.'
          : 'کد ۶ رقمی تغییر رمز عبور به ایمیل شما ارسال شد. پوشه ورودی یا هرزنامه را بررسی کنید.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد تغییر رمز عبور انجام نشد.');
    } finally {
      setPwChangeOtpBusy(false);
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
    if (pwChangeMode === 'email_otp' && pwChangeOtpCode.length !== 6) {
      setErrorMsg('لطفاً کد تأیید ۶ رقمی ارسال‌شده به ایمیل خود را وارد کنید.');
      return;
    }
    setSavingAction(true);
    try {
      await apiFetch('/api/v1/auth/password/change', {
        method: 'POST',
        body: JSON.stringify(
          pwChangeMode === 'email_otp'
            ? {
                verification_code: normalizeOtpDigits(pwChangeOtpCode),
                new_password: newPassword,
              }
            : {
                current_password: currentPassword,
                new_password: newPassword,
              }
        ),
      });
      setCurrentPassword('');
      setPwChangeOtpSent(false);
      setPwChangeOtpCode('');
      setDevPwChangeHint(null);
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

  const handleOpenReschedule = async (appt: MyAppointmentRow) => {
    setErrorMsg(null);
    setFeedback(null);
    setRescheduleAppt(appt);
    setRescheduleSlots([]);
    setSelectedNewSlotId('');
    setLoadingRescheduleSlots(true);
    try {
      const res = await apiFetch<{ slots: TimeSlotItem[] }>(
        `/api/v1/salons/${encodeURIComponent(appt.salon_id)}/slots`
      );
      const freeSlots = (res.slots || []).filter(
        (s) => s.status === 'available' && s.id !== appt.slot_id
      );
      setRescheduleSlots(freeSlots);
      if (freeSlots[0]) setSelectedNewSlotId(freeSlots[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت بازه‌های خالی ممکن نشد.');
    } finally {
      setLoadingRescheduleSlots(false);
    }
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleAppt || !selectedNewSlotId || savingReschedule) return;
    setSavingReschedule(true);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/my/bookings/${encodeURIComponent(rescheduleAppt.id)}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ slotId: selectedNewSlotId }),
      });
      setRescheduleAppt(null);
      setFeedback('زمان نوبت با موفقیت تغییر یافت.');
      await loadAccountData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر زمان نوبت انجام نشد.');
    } finally {
      setSavingReschedule(false);
    }
  };

  const handleOpenOrderTracking = async (ord: StoreOrderRow) => {
    setTrackingOrder(ord);
    setTrackingEvents([]);
    setLoadingTracking(true);
    try {
      const res = await apiFetch<{ order: StoreOrderRow; events: OrderStatusEvent[] }>(
        `/api/v1/my/orders/${encodeURIComponent(ord.id)}`
      );
      if (res.order) setTrackingOrder(res.order);
      setTrackingEvents(res.events || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'دریافت تاریخچه وضعیت سفارش انجام نشد.');
    } finally {
      setLoadingTracking(false);
    }
  };

  const handleCancelOrder = async (ordId: string) => {
    if (busyOrderId === ordId) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyOrderId(ordId);
    try {
      await apiFetch(`/api/v1/my/orders/${encodeURIComponent(ordId)}/cancel`, { method: 'POST' });
      setFeedback('سفارش لغو شد و موجودی کالا به انبار بازگشت.');
      if (trackingOrder?.id === ordId) {
        setTrackingOrder(null);
      }
      await loadAccountData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'لغو سفارش انجام نشد.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRemoveSavedSalon = async (salonId: string) => {
    if (busySavedId) return;
    setBusySavedId(salonId);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/my/saved-salons/${encodeURIComponent(salonId)}`, { method: 'DELETE' });
      setSavedSalons((prev) => prev.filter((s) => s.salon_id !== salonId));
      setFeedback('سالن از فهرست ذخیره‌شده‌ها حذف شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف از سالن‌های ذخیره‌شده انجام نشد.');
    } finally {
      setBusySavedId(null);
    }
  };

  const resetAddressForm = () => {
    setEditingAddressId(null);
    setAddrTitle('منزل');
    setAddrRecipient(authUser?.full_name || '');
    setAddrPhone(authUser?.phone || '');
    setAddrNeighborhood(neighborhoods[0]?.name || 'معالی‌آباد');
    setAddrFull('');
    setAddrPostalCode('');
    setAddrDefault(addresses.length === 0);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    setSavingAction(true);
    try {
      const payload = {
        title: addrTitle.trim() || 'منزل',
        recipientName: addrRecipient.trim(),
        phone: addrPhone.trim(),
        neighborhood: addrNeighborhood.trim(),
        fullAddress: addrFull.trim(),
        postalCode: addrPostalCode.trim(),
        isDefault: addrDefault,
      };
      if (editingAddressId) {
        await apiFetch(`/api/v1/my/addresses/${encodeURIComponent(editingAddressId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback('نشانی انتخاب‌شده با موفقیت ویرایش شد.');
      } else {
        await apiFetch('/api/v1/my/addresses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback('نشانی جدید با موفقیت ذخیره شد.');
      }
      resetAddressForm();
      await loadAccountData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره نشانی انجام نشد.');
    } finally {
      setSavingAction(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (busyAddressId) return;
    setBusyAddressId(id);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/my/addresses/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (editingAddressId === id) resetAddressForm();
      await loadAccountData();
      setFeedback('نشانی حذف شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف نشانی انجام نشد.');
    } finally {
      setBusyAddressId(null);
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
      if (res.emailSent || res.devVerificationHint) {
        const ts = Date.now();
        setNowTick(ts);
        setEmailOtpCooldownUntil(ts + 60_000);
        setEmailOtpExpiresAt(ts + 15 * 60_000);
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
        body: JSON.stringify({ code: normalizeOtpDigits(emailCode) }),
      });
      setEmailCode('');
      setDevEmailHint(null);
      setEmailOtpCooldownUntil(0);
      setEmailOtpExpiresAt(0);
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
      setTotpCopied(false);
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
        body: JSON.stringify({ code: normalizeOtpDigits(totpConfirmCode) }),
      });
      setRecoveryCodes(res.recoveryCodes);
      setTotpSetupData(null);
      setTotpQrDataUrl(null);
      setTotpCopied(false);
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

  const handleCopyCode = async (code: string, label: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
      setFeedback(`${label} در حافظه کپی شد: ${code}`);
    } catch {
      setErrorMsg('کپی خودکار در این مرورگر پشتیبانی نمی‌شود.');
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAllRead || unreadNotificationCount === 0) return;
    setMarkingAllRead(true);
    setErrorMsg(null);
    try {
      await markAllNotificationsRead();
      setFeedback('همه اعلان‌ها به‌عنوان خوانده‌شده علامت خوردند.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی اعلان‌ها انجام نشد.');
    } finally {
      setMarkingAllRead(false);
    }
  };

  const filteredBookings = bookings.filter((appt) => {
    if (bookingStatusFilter === 'all') return true;
    if (bookingStatusFilter === 'active') return ['pending', 'approved', 'upcoming'].includes(appt.status);
    if (bookingStatusFilter === 'completed') return appt.status === 'completed';
    return ['canceled', 'cancelled', 'rejected'].includes(appt.status);
  });

  const filteredOrders = orders.filter((ord) => {
    if (orderStatusFilter === 'all') return true;
    if (orderStatusFilter === 'active') return ['pending', 'confirmed', 'paid', 'preparing', 'shipped'].includes(ord.status);
    if (orderStatusFilter === 'delivered') return ord.status === 'delivered';
    return ['canceled', 'cancelled'].includes(ord.status);
  });

  return (
    <Layout>
      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12 flex flex-col gap-6">
        <header className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {authUser && (
              <SafeImage
                src={authUser.avatar_url || resolveSiteLogo(siteSettings)}
                alt={authUser.full_name}
                className="w-14 h-14 rounded-2xl object-cover border border-outline bg-surface-container-low shrink-0"
              />
            )}
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-headline-md text-pearl truncate">
                  {authUser ? `حساب کاربری ${authUser.full_name}` : 'پیگیری مهمان'}
                </h1>
                {authUser && (
                  <span className="font-label text-label-sm text-primary">
                    · {ROLE_LABEL_FA[authUser.role]}
                  </span>
                )}
              </div>
              <p className="font-body text-body-md text-on-surface-variant truncate">
                {authUser
                  ? `${authUser.email || 'بدون ایمیل'} · ${authUser.phone || 'بدون موبایل'}${
                      authUser.salon_name ? ` · سالن ${authUser.salon_name}` : ''
                    }`
                  : 'اطلاعات نشست مهمان شما در این مرورگر نمایش داده می‌شود.'}
              </p>
            </div>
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

        <div className="flex flex-nowrap overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible gap-2">
          {(
            [
              ...(authUser ? [{ id: 'profile' as const, label: 'مشخصات و تصویر حساب' }] : []),
              { id: 'bookings' as const, label: `نوبت‌های من (${toFaDigits(bookings.length)})` },
              { id: 'orders' as const, label: `سفارش‌ها (${toFaDigits(orders.length)})` },
              ...(authUser
                ? [
                    {
                      id: 'activity' as const,
                      label: `نظرات و شکایات (${toFaDigits(myReviews.length + myComplaints.length)})`,
                    },
                    { id: 'saved' as const, label: `ذخیره‌شده‌ها (${toFaDigits(savedSalons.length)})` },
                    { id: 'addresses' as const, label: `نشانی‌ها (${toFaDigits(addresses.length)})` },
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
              className={`btn-press min-h-[44px] px-4 rounded-xl font-label text-label-md border whitespace-nowrap shrink-0 transition-colors ${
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
            {/* Avatar Uploader */}
            <div className="lg:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg">
              <MediaUploader
                entityType="user_avatar"
                entityId={authUser.id}
                currentUrl={authUser.avatar_url || undefined}
                label="تصویر پروفایل کاربری"
                onUploaded={() => void refreshAuth()}
                onDeleted={() => void refreshAuth()}
              />
            </div>

            {/* Category 1: Identity & Contact Overview */}
            <div className="lg:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="font-title text-title-lg text-pearl">اطلاعات هویتی و حساب</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    مشخصات پایه حساب، نقش کاربری و وضعیت تأیید قوانین در سامانه
                  </p>
                </div>
                <span className="font-label text-label-sm text-primary px-3 py-1 rounded-lg bg-primary/10 border border-primary/30">
                  {ROLE_LABEL_FA[authUser.role]}
                  {authUser.salon_name ? ` · ${authUser.salon_name}` : ''}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">نام و نام خانوادگی</span>
                  <span className="font-body text-body-md text-pearl">{authUser.full_name}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">شماره موبایل</span>
                  <span className="font-body text-body-md text-pearl tabular-nums" dir="ltr">
                    {authUser.phone || '—'}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">تاریخ عضویت</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.created_at)}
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

            {/* Category 2: Edit Name & Phone */}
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

            {/* Category 3: Unified Email Verification & Management */}
            <div
              id="account-email-section"
              className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="font-title text-title-md text-pearl">مدیریت و تأیید ایمیل</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    ایمیل برای ورود یک‌بارمصرف، تأیید حساب، تغییر رمز عبور و بازیابی دسترسی استفاده می‌شود.
                  </p>
                </div>
                <span
                  className={`font-label text-label-sm px-2.5 py-1 rounded-lg border shrink-0 ${
                    !authUser.email
                      ? 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                      : authUser.email_verified_at
                        ? 'bg-[#32C48D]/15 border-[#32C48D]/40 text-[#32C48D]'
                        : 'bg-[#F4B860]/15 border-[#F4B860]/40 text-[#F4B860]'
                  }`}
                >
                  {!authUser.email
                    ? 'ثبت‌نشده'
                    : authUser.email_verified_at
                      ? 'تأییدشده'
                      : 'در انتظار تأیید'}
                </span>
              </div>

              {/* Current Email Verification Sub-box */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-label text-label-sm text-on-surface-variant">نشانی ایمیل فعلی</span>
                  <span className="font-body text-body-md text-pearl" dir="ltr">
                    {authUser.email || '—'}
                  </span>
                </div>
                {authUser.email && !authUser.email_verified_at && (
                  <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-body text-body-sm text-[#F4B860]">
                        برای فعال‌شدن کامل امکانات امنیتی، کد تأیید ایمیل خود را ثبت کنید.
                      </span>
                      <button
                        type="button"
                        disabled={emailActionBusy || emailOtpCooldownUntil > nowTick}
                        onClick={() => void handleSendEmailOtp()}
                        className="btn-press min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                      >
                        {emailActionBusy
                          ? 'در حال ارسال...'
                          : emailOtpCooldownUntil > nowTick
                            ? `ارسال مجدد تا ${formatCountdownFa(emailOtpCooldownUntil - nowTick)}`
                            : emailOtpExpiresAt > 0
                              ? 'ارسال مجدد کد'
                              : 'ارسال کد تأیید'}
                      </button>
                    </div>
                    {emailOtpExpiresAt > 0 && (
                      <p
                        className={`font-label text-label-sm tabular-nums ${
                          emailOtpExpiresAt > nowTick ? 'text-on-surface-variant' : 'text-error'
                        }`}
                      >
                        {emailOtpExpiresAt > nowTick
                          ? `مهلت اعتبار کد: ${formatCountdownFa(emailOtpExpiresAt - nowTick)}`
                          : 'مهلت کد به پایان رسید؛ لطفاً دوباره کد ارسال کنید.'}
                      </p>
                    )}
                    {devEmailHint && (
                      <p className="text-label-sm text-primary tabular-nums">
                        کد آزمایشی: <strong dir="ltr">{devEmailHint}</strong>
                      </p>
                    )}
                    <form onSubmit={handleVerifyEmail} className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        dir="ltr"
                        value={emailCode}
                        onChange={(e) => setEmailCode(normalizeOtpDigits(e.target.value))}
                        placeholder="کد ۶ رقمی"
                        className="flex-1 min-h-[42px] px-3 text-center bg-surface-container border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={emailActionBusy || emailCode.length !== 6}
                        className="btn-press min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        تأیید ایمیل
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Change Email Sub-box */}
              <div className="flex flex-col gap-3 pt-1 border-t border-outline-variant">
                <div>
                  <h3 className="font-title text-title-sm text-pearl">تغییر نشانی ایمیل</h3>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    کد تأیید ۶ رقمی به نشانی جدید ارسال می‌شود و فقط پس از تأیید کد، ایمیل جایگزین خواهد شد.
                  </p>
                </div>
                {!emailChangeSentTo ? (
                  <form onSubmit={handleRequestEmailChange} className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="new-email-input" className="font-label text-label-sm text-on-surface">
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
                        className="min-h-[44px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="email-change-pass" className="font-label text-label-sm text-on-surface">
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
                      className="btn-press self-start min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm disabled:opacity-60"
                    >
                      {savingAction ? 'در حال ارسال...' : 'ارسال کد تأیید به ایمیل جدید'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmEmailChange} className="flex flex-col gap-3">
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1.5 font-body text-body-sm text-on-surface-variant">
                      <span>
                        کد ۶ رقمی به <strong dir="ltr" className="text-pearl">{emailChangeSentTo}</strong> ارسال شد.
                      </span>
                      {emailChangeExpiresAt > 0 && (
                        <span
                          className={`font-label text-label-sm tabular-nums ${
                            emailChangeExpiresAt > nowTick ? 'text-primary' : 'text-error'
                          }`}
                        >
                          {emailChangeExpiresAt > nowTick
                            ? `مهلت اعتبار کد: ${formatCountdownFa(emailChangeExpiresAt - nowTick)}`
                            : 'مهلت کد به پایان رسید؛ لطفاً دوباره درخواست دهید.'}
                        </span>
                      )}
                    </div>
                    {devEmailChangeHint && (
                      <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                        کد آزمایشی محیط توسعه: <strong dir="ltr">{devEmailChangeHint}</strong>
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="confirm-new-email-code" className="font-label text-label-sm text-on-surface">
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
                        onChange={(e) => setEmailChangeCode(normalizeOtpDigits(e.target.value))}
                        placeholder="123456"
                        className="min-h-[44px] px-3.5 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailChangeSentTo(null);
                          setEmailChangeCode('');
                          setEmailChangeCooldownUntil(0);
                          setEmailChangeExpiresAt(0);
                          setDevEmailChangeHint(null);
                        }}
                        className="btn-press min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                      >
                        انصراف
                      </button>
                      <button
                        type="button"
                        disabled={savingAction || emailChangeCooldownUntil > nowTick || !emailChangePassword}
                        onClick={(e) => void handleRequestEmailChange(e)}
                        className="btn-press min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                      >
                        {emailChangeCooldownUntil > nowTick
                          ? `ارسال مجدد تا ${formatCountdownFa(emailChangeCooldownUntil - nowTick)}`
                          : 'ارسال مجدد کد'}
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
            </div>
          </section>
        )}

        {activeTab === 'bookings' && (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت نوبت‌های شما اینجا نمایش داده می‌شود. پس از انجام کار می‌توانید به سالن امتیاز دهید و نظر بنویسید یا دوباره همان سالن را رزرو کنید.
            </div>
            {bookings.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(bookings.length)})` },
                    {
                      id: 'active',
                      label: `پیش‌رو (${toFaDigits(bookings.filter((b) => ['pending', 'approved', 'upcoming'].includes(b.status)).length)})`,
                    },
                    {
                      id: 'completed',
                      label: `انجام‌شده (${toFaDigits(bookings.filter((b) => b.status === 'completed').length)})`,
                    },
                    {
                      id: 'closed',
                      label: `لغو/رد (${toFaDigits(bookings.filter((b) => ['canceled', 'cancelled', 'rejected'].includes(b.status)).length)})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setBookingStatusFilter(f.id);
                      setBookingsPage(1);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-xl font-label text-label-sm border whitespace-nowrap shrink-0 transition-colors ${
                      bookingStatusFilter === f.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {loadingData ? (
              <div className="p-6 text-on-surface-variant">در حال بارگذاری نوبت‌ها...</div>
            ) : filteredBookings.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">
                  {bookings.length === 0 ? 'هنوز نوبتی ثبت نکرده‌اید' : 'نوبتی در این دسته یافت نشد'}
                </p>
                <Link
                  to="/booking"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  انتخاب آرایشگاه و رزرو نوبت
                </Link>
              </div>
            ) : (
              <>
                {filteredBookings.slice((bookingsPage - 1) * 4, bookingsPage * 4).map((appt) => (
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
                        <>
                          <button
                            type="button"
                            onClick={() => void handleOpenReschedule(appt)}
                            className="btn-press min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary/50 text-primary font-label text-label-sm"
                          >
                            تغییر زمان نوبت
                          </button>
                          <button
                            type="button"
                            disabled={busyBookingId === appt.id}
                            onClick={() => void handleCancelBooking(appt.id)}
                            className="btn-press min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                          >
                            {busyBookingId === appt.id ? 'در حال لغو...' : 'لغو نوبت'}
                          </button>
                        </>
                      )}
                      {authUser && appt.status === 'completed' && appt.reviewed === 0 && (
                        <button
                          type="button"
                          onClick={() => setReviewApptId(appt.id)}
                          className="btn-press min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                        >
                          ثبت نظر و امتیاز
                        </button>
                      )}
                      <Link
                        to={`/booking?salon=${encodeURIComponent(appt.salon_id)}`}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary"
                      >
                        رزرو مجدد
                      </Link>
                      <Link
                        to={buildSalonDetailUrl(appt.salon_id)}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-label-sm inline-flex items-center"
                      >
                        مشاهده سالن
                      </Link>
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
                {filteredBookings.length > 4 && (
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
                      صفحه {toFaDigits(bookingsPage)} از {toFaDigits(Math.ceil(filteredBookings.length / 4))}
                    </span>
                    <button
                      type="button"
                      disabled={bookingsPage >= Math.ceil(filteredBookings.length / 4)}
                      onClick={() => setBookingsPage((p) => Math.min(Math.ceil(filteredBookings.length / 4), p + 1))}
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
            {orders.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'all', label: `همه (${toFaDigits(orders.length)})` },
                    {
                      id: 'active',
                      label: `در حال پردازش (${toFaDigits(orders.filter((o) => ['pending', 'confirmed', 'paid', 'preparing', 'shipped'].includes(o.status)).length)})`,
                    },
                    {
                      id: 'delivered',
                      label: `تحویل‌شده (${toFaDigits(orders.filter((o) => o.status === 'delivered').length)})`,
                    },
                    {
                      id: 'canceled',
                      label: `لغوشده (${toFaDigits(orders.filter((o) => ['canceled', 'cancelled'].includes(o.status)).length)})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setOrderStatusFilter(f.id);
                      setOrdersPage(1);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-xl font-label text-label-sm border whitespace-nowrap shrink-0 transition-colors ${
                      orderStatusFilter === f.id
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {filteredOrders.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">
                  {orders.length === 0 ? 'سفارشی ثبت نشده است' : 'سفارشی در این دسته یافت نشد'}
                </p>
                <Link
                  to="/store"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  مشاهده و خرید از فروشگاه
                </Link>
              </div>
            ) : (
              <>
                {filteredOrders.slice((ordersPage - 1) * 4, ordersPage * 4).map((ord) => (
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
                      وضعیت: {ORDER_STATUS_FA[ord.status] || ord.status}
                      {ord.tracking_code_post ? ` · کد رهگیری پستی: ${ord.tracking_code_post}` : ''}
                      {ord.tracking_note ? ` · ${ord.tracking_note}` : ''}
                    </p>
                    {ord.rejection_reason && (
                      <p className="font-body text-body-sm text-error">
                        علت لغو: {ord.rejection_reason}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                      {ord.payment_status !== 'paid' &&
                        !['canceled', 'cancelled', 'delivered'].includes(ord.status) && (
                          <a
                            href={resolveTelegramBotUrl(
                              siteSettings,
                              `پرداخت سفارش ${ord.order_code} - ${ord.product_name} (${formatToman(ord.total_price)})`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-cta-telegram min-h-[44px] px-4 py-2 rounded-xl font-label text-label-sm inline-flex items-center justify-center gap-1.5 text-center leading-snug"
                          >
                            <PlatformLogo platform="telegram" size="xs" />
                            <span>
                              {siteSettings.appearance.storeTelegramPaymentLabel ||
                                'پرداخت محصول در ربات تلگرام'}
                            </span>
                          </a>
                        )}
                      <button
                        type="button"
                        onClick={() => void handleOpenOrderTracking(ord)}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                      >
                        پیگیری مراحل سفارش
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(ord.order_code, 'کد سفارش')}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-label-sm"
                      >
                        کپی کد سفارش
                      </button>
                      {['pending', 'confirmed', 'preparing'].includes(ord.status) && (
                        <button
                          type="button"
                          disabled={busyOrderId === ord.id}
                          onClick={() => void handleCancelOrder(ord.id)}
                          className="btn-press min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                        >
                          {busyOrderId === ord.id ? 'در حال لغو...' : 'لغو سفارش'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {filteredOrders.length > 4 && (
                  <div className="flex items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      disabled={ordersPage <= 1}
                      onClick={() => setOrdersPage((p) => Math.max(1, p - 1))}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                    >
                      صفحه قبل
                    </button>
                    <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                      صفحه {toFaDigits(ordersPage)} از {toFaDigits(Math.ceil(filteredOrders.length / 4))}
                    </span>
                    <button
                      type="button"
                      disabled={ordersPage >= Math.ceil(filteredOrders.length / 4)}
                      onClick={() => setOrdersPage((p) => Math.min(Math.ceil(filteredOrders.length / 4), p + 1))}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                    >
                      صفحه بعد
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {activeTab === 'activity' && authUser && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* My Reviews */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  نظرات ثبت‌شده من ({toFaDigits(myReviews.length)})
                </h2>
                <Link
                  to="/salons"
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  مرور آرایشگاه‌ها
                </Link>
              </div>
              {myReviews.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-6 text-center text-on-surface-variant font-body text-body-md">
                  هنوز نظری ثبت نکرده‌اید. پس از انجام نوبت می‌توانید امتیاز و تجربه خود را بنویسید.
                </div>
              ) : (
                myReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <Link
                        to={buildSalonDetailUrl(rev.salon_slug || rev.salon_id)}
                        className="font-title text-title-md text-pearl hover:text-primary"
                      >
                        {rev.salon_name}
                      </Link>
                      <span className="font-label text-label-sm text-gold-verified tabular-nums">
                        {toFaDigits(rev.rating)} از ۵ ستاره
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface">{rev.comment}</p>
                    <div className="flex items-center justify-between gap-2 flex-wrap text-label-sm text-on-surface-variant tabular-nums">
                      <span>{formatJalaliDateTime(rev.created_at)}</span>
                      <span
                        className={
                          rev.moderation_status === 'approved'
                            ? 'text-[#32C48D]'
                            : rev.moderation_status === 'rejected'
                              ? 'text-error'
                              : 'text-[#F4B860]'
                        }
                      >
                        {rev.moderation_status === 'approved'
                          ? 'منتشرشده'
                          : rev.moderation_status === 'rejected'
                            ? 'ردشده توسط ناظر'
                            : 'در انتظار تأیید'}
                      </span>
                    </div>
                    {rev.salon_reply && (
                      <div className="mt-1 p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                        <span className="font-label text-label-sm text-primary">پاسخ آرایشگاه:</span>
                        <p className="font-body text-body-sm text-on-surface-variant">{rev.salon_reply}</p>
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>

            {/* My Complaints */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  شکایات و پیگیری‌ها ({toFaDigits(myComplaints.length)})
                </h2>
                <Link
                  to="/complaints"
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  ثبت شکایت جدید
                </Link>
              </div>
              {myComplaints.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-6 text-center text-on-surface-variant font-body text-body-md">
                  هیچ پرونده شکایتی برای حساب شما ثبت نشده است.
                </div>
              ) : (
                myComplaints.map((cmp) => (
                  <article
                    key={cmp.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-sm text-primary" dir="ltr">
                        {cmp.tracking_code}
                      </span>
                      <span
                        className={`font-label text-label-sm ${
                          cmp.status === 'resolved'
                            ? 'text-[#32C48D]'
                            : cmp.status === 'investigating'
                              ? 'text-[#F4B860]'
                              : 'text-on-surface-variant'
                        }`}
                      >
                        {cmp.status === 'resolved'
                          ? 'پاسخ‌داده‌شده و مختومه'
                          : cmp.status === 'investigating'
                            ? 'در حال بررسی'
                            : 'ثبت‌شده'}
                      </span>
                    </div>
                    <h3 className="font-title text-title-md text-pearl">{cmp.topic}</h3>
                    {cmp.salon_name && (
                      <span className="font-label text-label-sm text-on-surface-variant">
                        سالن مرتبط: {cmp.salon_name}
                      </span>
                    )}
                    <p className="font-body text-body-md text-on-surface-variant">{cmp.description}</p>
                    {cmp.admin_reply && (
                      <div className="mt-1 p-3 rounded-xl bg-primary/10 border border-primary/35 flex flex-col gap-1">
                        <span className="font-label text-label-sm text-primary">پاسخ پشتیبانی:</span>
                        <p className="font-body text-body-sm text-pearl">{cmp.admin_reply}</p>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant flex-wrap">
                      <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                        {formatJalaliDateTime(cmp.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(cmp.tracking_code, 'کد پیگیری شکایت')}
                        className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                      >
                        کپی کد پیگیری
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        )}

        {activeTab === 'saved' && authUser && (
          <section className="flex flex-col gap-3">
            {savedSalons.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">هنوز سالنی ذخیره نکرده‌اید</p>
                <Link
                  to="/salons"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  مرور آرایشگاه‌های شیراز
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {savedSalons.map((s) => (
                  <article
                    key={s.salon_id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex items-center gap-3.5"
                  >
                    <SafeImage
                      src={s.logo_image_key || s.cover_image_key || resolveSiteLogo(siteSettings)}
                      alt={s.name}
                      className="w-16 h-16 rounded-xl object-cover border border-outline shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h2 className="font-title text-title-md text-pearl truncate">{s.name}</h2>
                      <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
                        {s.neighborhood} · امتیاز {toFaDigits(Number(s.rating || 4.8).toFixed(1).replace('.', '٫'))}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <Link
                          to={buildSalonDetailUrl(s.slug || s.salon_id)}
                          className="min-h-[38px] px-3 rounded-lg bg-primary text-on-primary font-label text-label-sm inline-flex items-center"
                        >
                          مشاهده سالن
                        </Link>
                        <button
                          type="button"
                          disabled={busySavedId === s.salon_id}
                          onClick={() => void handleRemoveSavedSalon(s.salon_id)}
                          className="min-h-[38px] px-3 rounded-lg bg-surface-container-low border border-error/40 text-error font-label text-label-sm disabled:opacity-50"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'addresses' && authUser && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleSaveAddress}
              className="lg:col-span-5 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-pearl">
                  {editingAddressId ? 'ویرایش نشانی' : 'افزودن نشانی جدید'}
                </h2>
                {editingAddressId && (
                  <button
                    type="button"
                    onClick={resetAddressForm}
                    className="font-label text-label-sm text-primary hover:underline"
                  >
                    انصراف از ویرایش
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-title" className="font-label text-label-sm text-on-surface">
                    عنوان نشانی
                  </label>
                  <input
                    id="addr-title"
                    type="text"
                    required
                    value={addrTitle}
                    onChange={(e) => setAddrTitle(e.target.value)}
                    placeholder="منزل یا محل کار"
                    className="min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-nh" className="font-label text-label-sm text-on-surface">
                    محله یا شهر
                  </label>
                  <select
                    id="addr-nh"
                    value={addrNeighborhood}
                    onChange={(e) => setAddrNeighborhood(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                  >
                    {neighborhoods
                      .filter((n) => n.isActive !== false)
                      .map((nh) => (
                        <option key={nh.id} value={nh.name}>
                          {nh.cityType === 'nearby_city' ? `${nh.name} (شهر جدید)` : nh.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-rec" className="font-label text-label-sm text-on-surface">
                    نام تحویل‌گیرنده
                  </label>
                  <input
                    id="addr-rec"
                    type="text"
                    required
                    minLength={2}
                    value={addrRecipient}
                    onChange={(e) => setAddrRecipient(e.target.value)}
                    className="min-h-[44px] px-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="addr-phone" className="font-label text-label-sm text-on-surface">
                    موبایل هماهنگی
                  </label>
                  <input
                    id="addr-phone"
                    type="tel"
                    required
                    dir="ltr"
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    placeholder="09171234567"
                    className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="addr-full" className="font-label text-label-sm text-on-surface">
                  نشانی دقیق
                </label>
                <textarea
                  id="addr-full"
                  rows={2}
                  required
                  minLength={5}
                  value={addrFull}
                  onChange={(e) => setAddrFull(e.target.value)}
                  placeholder="خیابان، کوچه، پلاک و واحد"
                  className="p-3 bg-surface-container-low border border-outline rounded-xl text-on-surface"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="addr-postal" className="font-label text-label-sm text-on-surface">
                  کد پستی (اختیاری)
                </label>
                <input
                  id="addr-postal"
                  type="text"
                  dir="ltr"
                  value={addrPostalCode}
                  onChange={(e) => setAddrPostalCode(e.target.value)}
                  className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface tabular-nums"
                />
              </div>
              <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={addrDefault}
                  onChange={(e) => setAddrDefault(e.target.checked)}
                  className="rounded border-outline bg-surface-container-low text-primary"
                />
                <span className="font-label text-label-sm text-pearl">تنظیم به‌عنوان نشانی پیش‌فرض</span>
              </label>
              <button
                type="submit"
                disabled={savingAction}
                className="btn-press min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingAction
                  ? 'در حال ذخیره...'
                  : editingAddressId
                    ? 'ذخیره ویرایش نشانی'
                    : 'ثبت نشانی جدید'}
              </button>
            </form>

            <div className="lg:col-span-7 flex flex-col gap-3">
              {addresses.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
                  هنوز نشانی‌ای ذخیره نکرده‌اید. از فرم کنار صفحه نشانی خود را اضافه کنید تا در زمان ثبت سفارش فروشگاه سریع‌تر انتخاب شود.
                </div>
              ) : (
                addresses.map((addr) => (
                  <article
                    key={addr.id}
                    className={`bg-surface-container border rounded-2xl p-4 flex flex-col gap-2 ${
                      addr.is_default ? 'border-primary/60' : 'border-outline-variant'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="font-title text-title-md text-pearl">
                        {addr.title} · {addr.neighborhood}
                      </h3>
                      {addr.is_default === 1 && (
                        <span className="font-label text-label-sm text-primary">نشانی پیش‌فرض</span>
                      )}
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">{addr.full_address}</p>
                    <p className="font-label text-label-sm text-pearl tabular-nums">
                      گیرنده: {addr.recipient_name} · <span dir="ltr">{addr.phone}</span>
                      {addr.postal_code ? ` · کد پستی: ${toFaDigits(addr.postal_code)}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAddressId(addr.id);
                          setAddrTitle(addr.title);
                          setAddrRecipient(addr.recipient_name);
                          setAddrPhone(addr.phone);
                          setAddrNeighborhood(addr.neighborhood);
                          setAddrFull(addr.full_address);
                          setAddrPostalCode(addr.postal_code || '');
                          setAddrDefault(addr.is_default === 1);
                        }}
                        className="min-h-[38px] px-3 rounded-lg bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                      >
                        ویرایش
                      </button>
                      <button
                        type="button"
                        disabled={busyAddressId === addr.id}
                        onClick={() => void handleDeleteAddress(addr.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-50"
                      >
                        حذف
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        )}

        {activeTab === 'notifications' && authUser && (
          <section className="flex flex-col gap-3">
            {unreadNotificationCount > 0 && (
              <div className="flex items-center justify-between gap-2 flex-wrap bg-surface-container-low border border-outline-variant rounded-xl px-4 py-3">
                <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                  {toFaDigits(unreadNotificationCount)} اعلان خوانده‌نشده دارید.
                </span>
                <button
                  type="button"
                  disabled={markingAllRead}
                  onClick={() => void handleMarkAllRead()}
                  className="btn-press min-h-[40px] px-4 rounded-xl bg-primary/15 border border-primary/45 text-primary font-label text-label-sm disabled:opacity-50"
                >
                  {markingAllRead ? 'در حال ثبت...' : 'علامت‌گذاری همه به‌عنوان خوانده‌شده'}
                </button>
              </div>
            )}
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
            {/* Security Snapshot */}
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">وضعیت ایمیل</span>
                <span
                  className={`font-label text-label-md ${
                    !authUser.email
                      ? 'text-on-surface-variant'
                      : authUser.email_verified_at
                        ? 'text-[#32C48D]'
                        : 'text-[#F4B860]'
                  }`}
                >
                  {!authUser.email
                    ? 'ثبت‌نشده'
                    : authUser.email_verified_at
                      ? 'تأییدشده'
                      : 'نیاز به تأیید'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">آخرین ورود</span>
                <span className="font-body text-body-md text-pearl tabular-nums">
                  {formatJalaliDateTime(authUser.last_login_at)}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">آخرین تغییر رمز عبور</span>
                <span className="font-body text-body-md text-pearl tabular-nums">
                  {formatJalaliDateTime(authUser.password_changed_at)}
                </span>
              </div>
            </div>

            {/* Change Password (Password OR Email OTP) */}
            <form
              onSubmit={handleChangePassword}
              className="md:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-4"
            >
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <h2 className="font-title text-title-md text-pearl">تغییر رمز عبور حساب</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    حداقل {toFaDigits(minPasswordLen)} کاراکتر انتخاب کنید. پس از تغییر رمز، سایر دستگاه‌های متصل به‌طور خودکار خارج می‌شوند.
                  </p>
                </div>
                <div className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPwChangeMode('password');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[34px] px-3 rounded-lg font-label text-label-sm transition-colors ${
                      pwChangeMode === 'password'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    با رمز فعلی
                  </button>
                  <button
                    type="button"
                    disabled={!authUser.email}
                    onClick={() => {
                      setPwChangeMode('email_otp');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[34px] px-3 rounded-lg font-label text-label-sm transition-colors disabled:opacity-50 ${
                      pwChangeMode === 'email_otp'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    با کد ایمیل
                  </button>
                </div>
              </div>

              {pwChangeMode === 'email_otp' && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="font-body text-body-sm text-on-surface-variant">
                      ارسال کد ۶ رقمی یک‌بارمصرف به <strong dir="ltr" className="text-pearl">{authUser.email}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={pwChangeOtpBusy || pwChangeOtpCooldownUntil > nowTick}
                      onClick={() => void handleRequestPwChangeOtp()}
                      className="btn-press min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                    >
                      {pwChangeOtpBusy
                        ? 'در حال ارسال...'
                        : pwChangeOtpCooldownUntil > nowTick
                          ? `ارسال مجدد تا ${formatCountdownFa(pwChangeOtpCooldownUntil - nowTick)}`
                          : pwChangeOtpSent
                            ? 'ارسال مجدد کد'
                            : 'ارسال کد به ایمیل'}
                    </button>
                  </div>
                  {pwChangeOtpExpiresAt > 0 && (
                    <p
                      className={`font-label text-label-sm tabular-nums ${
                        pwChangeOtpExpiresAt > nowTick ? 'text-on-surface-variant' : 'text-error'
                      }`}
                    >
                      {pwChangeOtpExpiresAt > nowTick
                        ? `مهلت اعتبار کد: ${formatCountdownFa(pwChangeOtpExpiresAt - nowTick)}`
                        : 'مهلت کد به پایان رسید؛ لطفاً دوباره کد ارسال کنید.'}
                    </p>
                  )}
                  {devPwChangeHint && (
                    <p className="text-label-sm text-primary tabular-nums">
                      کد آزمایشی تغییر رمز: <strong dir="ltr">{devPwChangeHint}</strong>
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {pwChangeMode === 'password' ? (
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
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sec-otp-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی ایمیل
                    </label>
                    <input
                      id="sec-otp-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      dir="ltr"
                      value={pwChangeOtpCode}
                      onChange={(e) => setPwChangeOtpCode(normalizeOtpDigits(e.target.value))}
                      placeholder="123456"
                      className="min-h-[46px] px-3.5 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                )}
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
                disabled={savingAction || (pwChangeMode === 'email_otp' && pwChangeOtpCode.length !== 6)}
                className="btn-press self-start min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingAction ? 'در حال ثبت...' : 'به‌روزرسانی رمز عبور'}
              </button>
            </form>

            {/* Current Email Verification */}
            <div className="bg-surface-container border border-outline-variant rounded-2xl p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-title text-title-md text-pearl">تأیید و مدیریت ایمیل</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  تغییر نشانی ایمیل
                </button>
              </div>
              {authUser.email_verified_at ? (
                <p className="font-label text-label-md text-[#32C48D]">
                  ایمیل <span dir="ltr">({authUser.email})</span> تأیید شده است و برای ورود یک‌بارمصرف و تغییر رمز آماده است.
                </p>
              ) : !authUser.email ? (
                <p className="font-body text-body-md text-on-surface-variant">
                  هنوز ایمیلی برای این حساب ثبت نشده است. از بخش مشخصات حساب می‌توانید ایمیل خود را اضافه کنید.
                </p>
              ) : (
                <>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ایمیل <span dir="ltr" className="text-pearl">{authUser.email}</span> هنوز تأیید نشده است.
                  </p>
                  <div className="flex items-center flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={emailActionBusy || emailOtpCooldownUntil > nowTick}
                      onClick={() => void handleSendEmailOtp()}
                      className="btn-press self-start min-h-[42px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                    >
                      {emailActionBusy
                        ? 'در حال ارسال...'
                        : emailOtpCooldownUntil > nowTick
                          ? `ارسال مجدد تا ${formatCountdownFa(emailOtpCooldownUntil - nowTick)}`
                          : emailOtpExpiresAt > 0
                            ? 'ارسال مجدد کد تأیید'
                            : 'ارسال کد تأیید ایمیل'}
                    </button>
                    {emailOtpExpiresAt > 0 && (
                      <span
                        className={`font-label text-label-sm tabular-nums ${
                          emailOtpExpiresAt > nowTick ? 'text-on-surface-variant' : 'text-error'
                        }`}
                      >
                        {emailOtpExpiresAt > nowTick
                          ? `مهلت اعتبار کد: ${formatCountdownFa(emailOtpExpiresAt - nowTick)}`
                          : 'کد منقضی شده است؛ دوباره ارسال کنید.'}
                      </span>
                    )}
                  </div>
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
                        inputMode="numeric"
                        maxLength={6}
                        required
                        dir="ltr"
                        value={emailCode}
                        onChange={(e) => setEmailCode(normalizeOtpDigits(e.target.value))}
                        placeholder="123456"
                        className="flex-1 min-h-[42px] px-3 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={emailActionBusy || emailCode.length !== 6}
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
                  <p className="font-label text-label-md text-[#32C48D]">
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
                <form onSubmit={handleEnable2FA} className="flex flex-col gap-3.5">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    این کد تصویری را با برنامه کدساز دوعاملی روی گوشی (مانند گوگل آتنتیکیتر) اسکن کنید تا حساب شما خودکار اضافه شود:
                  </p>

                  {totpQrDataUrl && (
                    <div className="flex flex-col items-center gap-2.5 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant">
                      <div className="p-2.5 rounded-xl bg-white shadow-sm">
                        <img
                          src={totpQrDataUrl}
                          alt="کد تصویری فعال‌سازی ورود دو مرحله‌ای"
                          width={200}
                          height={200}
                          className="w-[184px] h-[184px] sm:w-[200px] sm:h-[200px] block"
                        />
                      </div>
                      {totpSetupData.otpauthUrl.startsWith('otpauth://totp/') && (
                        <a
                          href={totpSetupData.otpauthUrl}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          باز کردن مستقیم در برنامه کدساز روی همین گوشی
                        </a>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-on-surface-variant">
                        یا کلید متنی را دستی وارد کنید:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(totpSetupData.secret);
                          setTotpCopied(true);
                          window.setTimeout(() => setTotpCopied(false), 2000);
                        }}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        {totpCopied ? 'کپی شد' : 'کپی کلید'}
                      </button>
                    </div>
                    <code
                      dir="ltr"
                      className="p-2.5 rounded-xl bg-surface-container-low border border-outline text-primary text-label-md break-all select-all text-center"
                    >
                      {totpSetupData.secret}
                    </code>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="totp-confirm-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی نمایش‌داده‌شده در برنامه
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="totp-confirm-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        dir="ltr"
                        value={totpConfirmCode}
                        onChange={(e) => setTotpConfirmCode(normalizeOtpDigits(e.target.value))}
                        placeholder="123456"
                        className="flex-1 min-h-[42px] px-3 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={twoFaBusy || totpConfirmCode.length !== 6}
                        className="btn-press min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        {twoFaBusy ? '...' : 'فعال‌سازی'}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTotpSetupData(null);
                      setTotpQrDataUrl(null);
                      setTotpCopied(false);
                      setTotpConfirmCode('');
                    }}
                    className="self-start font-label text-label-sm text-on-surface-variant hover:text-pearl"
                  >
                    انصراف از راه‌اندازی
                  </button>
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

        {/* Booking Reschedule Modal */}
        {rescheduleAppt && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="تغییر زمان نوبت"
          >
            <div className="w-full max-w-lg bg-surface-container border border-outline rounded-2xl p-gutter-lg flex flex-col gap-4 max-h-[88vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  تغییر زمان نوبت {rescheduleAppt.booking_code}
                </h2>
                <button
                  type="button"
                  onClick={() => setRescheduleAppt(null)}
                  aria-label="بستن"
                  className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                سالن: {rescheduleAppt.salon_name} · زمان فعلی: {formatJalaliDateTime(rescheduleAppt.start_at)}
              </p>

              {loadingRescheduleSlots ? (
                <p className="font-body text-body-md text-on-surface-variant py-6 text-center">
                  در حال دریافت بازه‌های زمانی آزاد...
                </p>
              ) : rescheduleSlots.length === 0 ? (
                <p className="font-body text-body-md text-error py-4 text-center">
                  در حال حاضر بازه زمانی آزاد دیگری برای این سالن ثبت نشده است.
                </p>
              ) : (
                <form onSubmit={handleConfirmReschedule} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                    {rescheduleSlots.map((slot) => (
                      <label
                        key={slot.id}
                        className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                          selectedNewSlotId === slot.id
                            ? 'bg-primary/15 border-primary text-pearl'
                            : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="reschedule-slot"
                            checked={selectedNewSlotId === slot.id}
                            onChange={() => setSelectedNewSlotId(slot.id)}
                          />
                          <span className="font-label text-label-md text-pearl">
                            {getJalaliDayKey(slot.start_at)} · ساعت {formatJalaliTime(slot.start_at)}
                          </span>
                        </span>
                        <span className="font-label text-label-sm text-primary">{slot.barber_name}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setRescheduleAppt(null)}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      disabled={savingReschedule || !selectedNewSlotId}
                      className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                    >
                      {savingReschedule ? 'در حال ثبت...' : 'تأیید زمان جدید'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Order Tracking Timeline Modal */}
        {trackingOrder && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="پیگیری مراحل سفارش"
          >
            <div className="w-full max-w-lg bg-surface-container border border-outline rounded-2xl p-gutter-lg flex flex-col gap-4 max-h-[88vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-label text-label-sm text-primary" dir="ltr">
                    {trackingOrder.order_code}
                  </span>
                  <h2 className="font-title text-title-lg text-pearl">{trackingOrder.product_name}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setTrackingOrder(null)}
                  aria-label="بستن"
                  className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1.5 text-body-md">
                <p className="text-pearl">
                  وضعیت فعلی: <strong className="text-primary">{ORDER_STATUS_FA[trackingOrder.status] || trackingOrder.status}</strong>
                </p>
                {trackingOrder.tracking_code_post && (
                  <p className="text-pearl tabular-nums">
                    کد رهگیری مرسوله: <strong dir="ltr">{trackingOrder.tracking_code_post}</strong>
                  </p>
                )}
                {trackingOrder.rejection_reason && (
                  <p className="text-error">علت لغو: {trackingOrder.rejection_reason}</p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="font-title text-title-sm text-pearl">روند ثبت و آماده‌سازی</h3>
                {loadingTracking ? (
                  <p className="font-body text-body-sm text-on-surface-variant">در حال دریافت مراحل...</p>
                ) : trackingEvents.length === 0 ? (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    رویدادی ثبت نشده است؛ وضعیت فعلی: {ORDER_STATUS_FA[trackingOrder.status] || trackingOrder.status}.
                  </p>
                ) : (
                  <ol className="flex flex-col gap-2 border-r-2 border-primary/40 pr-3">
                    {trackingEvents.map((ev) => (
                      <li key={ev.id} className="flex flex-col gap-0.5">
                        <span className="font-label text-label-md text-pearl">
                          {ORDER_STATUS_FA[ev.to_status] || ev.to_status}
                        </span>
                        {ev.note && (
                          <span className="font-body text-body-sm text-on-surface-variant">{ev.note}</span>
                        )}
                        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                          {formatJalaliDateTime(ev.created_at)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {['pending', 'confirmed', 'preparing'].includes(trackingOrder.status) && (
                  <button
                    type="button"
                    disabled={busyOrderId === trackingOrder.id}
                    onClick={() => void handleCancelOrder(trackingOrder.id)}
                    className="min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-50"
                  >
                    لغو سفارش پیش از ارسال
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTrackingOrder(null)}
                  className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md"
                >
                  بستن
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </Layout>
  );
}
