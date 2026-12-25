import React, { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Link, useSearchParams } from 'react-router-dom';
import { AccountActivitySection } from '../components/account/AccountActivitySection';
import { AccountAddressesSection } from '../components/account/AccountAddressesSection';
import { AccountBookingsSection } from '../components/account/AccountBookingsSection';
import { AccountNotificationsSection } from '../components/account/AccountNotificationsSection';
import { AccountOrdersSection } from '../components/account/AccountOrdersSection';
import { AccountOrderTrackingModal } from '../components/account/AccountOrderTrackingModal';
import { AccountProfileSection } from '../components/account/AccountProfileSection';
import { AccountRescheduleModal } from '../components/account/AccountRescheduleModal';
import { AccountSavedSection } from '../components/account/AccountSavedSection';
import { AccountSecuritySection } from '../components/account/AccountSecuritySection';
import {
  ACCOUNT_TOOLS,
  normalizeOtpDigits,
  ROLE_LABEL_FA,
  type AccountTab,
} from '../components/account/shared';
import { PanelToolSearch } from '../components/dashboard/PanelToolSearch';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';
import {
  apiFetch,
  type MyAppointmentRow,
  type MyComplaintItem,
  type MyReviewItem,
  type OrderStatusEvent,
  type SavedSalonItem,
  type StoreOrderRow,
  type TimeSlotItem,
  type UserAddressItem,
  type UserSessionItem,
} from '../lib/api';
import { PORTAL_ROUTES } from '../lib/routes';
import { composeIranAddress, isValidIranProvinceCity, isValidPostalCode, normalizePostalCode, parseIranProvinceCity } from '../../shared/iranAddress';
import { resolveSiteLogo } from '../lib/telegram';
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

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTabState] = useState<AccountTab>(() => {
    const fromUrl = searchParams.get('tab');
    const valid: AccountTab[] = [
      'profile', 'bookings', 'orders', 'activity', 'saved', 'addresses', 'notifications', 'security',
    ];
    return valid.includes(fromUrl as AccountTab) ? (fromUrl as AccountTab) : 'bookings';
  });
  const setActiveTab = (tab: AccountTab) => {
    setActiveTabState(tab);
    setSearchParams(tab === 'bookings' ? {} : { tab }, { replace: true });
  };
  useEffect(() => {
    const payment = searchParams.get('payment');
    if (payment === 'success' || payment === 'failed') {
      setActiveTabState('orders');
      setFeedback(payment === 'success' ? 'پرداخت با موفقیت ثبت شد.' : 'پرداخت کامل نشد؛ سفارش شما در همین بخش قابل پیگیری است.');
      setSearchParams({ tab: 'orders' }, { replace: true });
      return;
    }
    const fromUrl = searchParams.get('tab');
    const valid: AccountTab[] = ['profile', 'bookings', 'orders', 'activity', 'saved', 'addresses', 'notifications', 'security'];
    setActiveTabState(valid.includes(fromUrl as AccountTab) ? (fromUrl as AccountTab) : 'bookings');
  }, [searchParams, setSearchParams]);
  const [bookingsPage, setBookingsPage] = useState(1);
  const [ordersPage, setOrdersPage] = useState(1);
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | 'active' | 'completed' | 'closed'>('all');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'active' | 'delivered' | 'canceled'>('all');
  const [bookings, setBookings] = useState<MyAppointmentRow[]>([]);
  const [orders, setOrders] = useState<StoreOrderRow[]>([]);
  const [myReviews, setMyReviews] = useState<MyReviewItem[]>([]);
  const [myComplaints, setMyComplaints] = useState<MyComplaintItem[]>([]);
  const [savedSalons, setSavedSalons] = useState<SavedSalonItem[]>([]);
  const [confirmAction, setConfirmAction] = useState<null | 'unlink' | 'delete'>(null);
  const [favoriteProducts, setFavoriteProducts] = useState<Array<{id:string;name:string;price:number}>>([]);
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
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
  const [selectedNewSlotId, setSelectedNewSlotId] = useState('');
  const [savingReschedule, setSavingReschedule] = useState(false);

  // Order timeline modal state
  const [trackingOrder, setTrackingOrder] = useState<StoreOrderRow | null>(null);
  const [trackingEvents, setTrackingEvents] = useState<OrderStatusEvent[]>([]);
  const [loadingTracking, setLoadingTracking] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);

  // Address form state
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrTitle, setAddrTitle] = useState('منزل');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrNeighborhood, setAddrNeighborhood] = useState('معالی‌آباد');
  const [addrProvince, setAddrProvince] = useState('فارس');
  const [addrCity, setAddrCity] = useState('شیراز');
  const [addrLegacyProvince, setAddrLegacyProvince] = useState('');
  const [addrLegacyCity, setAddrLegacyCity] = useState('');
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
  const [disableCode, setDisableCode] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Telegram bot link state
  const [telegramLinked, setTelegramLinked] = useState<boolean | null>(null);
  const [telegramStatusError, setTelegramStatusError] = useState(false);
  const [telegramLinkCode, setTelegramLinkCode] = useState<string | null>(null);
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [telegramCopied, setTelegramCopied] = useState(false);
  const [telegramIdentifier, setTelegramIdentifier] = useState('');
  const [telegramRequestState, setTelegramRequestState] = useState<
    | { status: 'message_sent' }
    | { status: 'deep_link'; deepLink: string; reason?: string }
    | null
  >(null);
  const [telegramConfirmCode, setTelegramConfirmCode] = useState('');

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
    import('qrcode')
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(totpSetupData.otpauthUrl, {
          width: 220,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#030b10', light: '#ffffff' },
        })
      )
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
    setErrorMsg(null);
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
        const favRes = await apiFetch<{ products?: Array<{id:string;name:string;price:number}>; favorites?: Array<{id:string;name:string;price:number}> }>('/api/v1/my/favorite-products').catch(() => ({ products: [], favorites: [] }));
        setFavoriteProducts(favRes.products || favRes.favorites || []);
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
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `دریافت اطلاعات حساب ناموفق بود: ${err.message}`
          : 'دریافت اطلاعات حساب ناموفق بود؛ اتصال را بررسی و صفحه را دوباره بارگذاری کنید.'
      );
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
    setRescheduleError(null);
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
      setRescheduleError(err instanceof Error ? err.message : 'دریافت بازه‌های خالی ممکن نشد.');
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
    setTrackingError(null);
    setLoadingTracking(true);
    try {
      const res = await apiFetch<{ order: StoreOrderRow; events: OrderStatusEvent[] }>(
        `/api/v1/my/orders/${encodeURIComponent(ord.id)}`
      );
      if (res.order) setTrackingOrder(res.order);
      setTrackingEvents(res.events || []);
    } catch (err) {
      setTrackingError(err instanceof Error ? err.message : 'دریافت تاریخچه وضعیت سفارش انجام نشد.');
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
    setAddrProvince('فارس');
    setAddrCity('شیراز');
    setAddrLegacyProvince('');
    setAddrLegacyCity('');
    setAddrFull('');
    setAddrPostalCode('');
    setAddrDefault(addresses.length === 0);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    // Read the live DOM too: browser autofill can fill a field without
    // React state catching up, and the submitted values must be the
    // ones the user actually sees.
    const form = e.currentTarget as HTMLFormElement | undefined;
    const get = (n: string) =>
      (form?.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null)?.value?.trim() ?? '';
    const province = get('state') || addrProvince;
    const city = get('city') || addrCity;
    const street = get('street-address') || addrFull;
    const postalCode = normalizePostalCode(get('postal-code') || addrPostalCode);
    const isLegacyPair = Boolean(editingAddressId) && province === addrLegacyProvince && city === addrLegacyCity;
    if (!isLegacyPair && !isValidIranProvinceCity(province, city)) {
      setErrorMsg('استان و شهر را از فهرست کشویی انتخاب کنید تا نشانی اشتباه ثبت نشود.');
      return;
    }
    if (!isValidPostalCode(postalCode)) {
      setErrorMsg('کد پستی باید ۱۰ رقم باشد.');
      return;
    }
    setSavingAction(true);
    try {
      const payload = {
        title: addrTitle.trim() || 'منزل',
        recipientName: get('name') || addrRecipient.trim(),
        phone: get('tel') || addrPhone.trim(),
        neighborhood: addrNeighborhood.trim(),
        province,
        city,
        fullAddress: isLegacyPair
          ? street.slice(0, 300)
          : composeIranAddress({ province, city, address: street }).slice(0, 300),
        postalCode,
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
        body: JSON.stringify({ password: disablePassword, code: disableCode.trim() }),
      });
      setDisablePassword('');
      setDisableCode('');
      setFeedback('ورود دو مرحله‌ای غیرفعال شد.');
      await refreshAuth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'غیرفعال‌سازی ورود دو مرحله‌ای انجام نشد.');
    } finally {
      setTwoFaBusy(false);
    }
  };


  const loadTelegramLinkStatus = useCallback(async () => {
    try {
      const res = await apiFetch<{ linked: boolean }>('/api/v1/auth/telegram/link-status');
      setTelegramLinked(Boolean(res.linked));
      setTelegramStatusError(false);
    } catch {
      setTelegramLinked(null);
      setTelegramStatusError(true);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'security' && authUser) {
      void loadTelegramLinkStatus();
    }
  }, [activeTab, authUser, loadTelegramLinkStatus]);

  const handleCreateTelegramLinkCode = async () => {
    if (telegramBusy) return;
    setErrorMsg(null);
    setFeedback(null);
    setTelegramBusy(true);
    try {
      const res = await apiFetch<{ code: string; expiresAt: string }>(
        '/api/v1/auth/telegram/link-code',
        { method: 'POST' }
      );
      setTelegramLinkCode(res.code);
      setTelegramCopied(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ساخت کد اتصال انجام نشد.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleCopyTelegramLinkCode = async () => {
    if (!telegramLinkCode) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(telegramLinkCode);
      setTelegramCopied(true);
      window.setTimeout(() => setTelegramCopied(false), 2000);
    } catch {
      setErrorMsg('کپی خودکار در این مرورگر پشتیبانی نمی‌شود؛ کد را دستی وارد کنید.');
    }
  };

  const handleTelegramLinkRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (telegramBusy || !telegramIdentifier.trim()) return;
    setErrorMsg(null);
    setFeedback(null);
    setTelegramBusy(true);
    try {
      const res = await apiFetch<{
        status: 'message_sent' | 'deep_link' | 'already_linked';
        deepLink?: string;
        reason?: string;
      }>('/api/v1/auth/telegram/link-request', {
        method: 'POST',
        body: JSON.stringify({ identifier: telegramIdentifier.trim() }),
      });
      if (res.status === 'already_linked') {
        setTelegramLinked(true);
        setTelegramRequestState(null);
        setFeedback('این حساب تلگرام از قبل به حساب شما متصل است.');
      } else if (res.status === 'message_sent') {
        setTelegramRequestState({ status: 'message_sent' });
        setFeedback('ربات برای شما در تلگرام پیام فرستاد؛ آن را تأیید کنید یا کد داخل پیام را اینجا وارد کنید.');
      } else if (res.deepLink) {
        setTelegramRequestState({ status: 'deep_link', deepLink: res.deepLink, reason: res.reason });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت درخواست اتصال انجام نشد.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleTelegramLinkConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (telegramBusy || !telegramConfirmCode.trim()) return;
    setErrorMsg(null);
    setFeedback(null);
    setTelegramBusy(true);
    try {
      await apiFetch('/api/v1/auth/telegram/link-confirm', {
        method: 'POST',
        body: JSON.stringify({ code: telegramConfirmCode.trim() }),
      });
      setTelegramLinked(true);
      setTelegramRequestState(null);
      setTelegramConfirmCode('');
      setFeedback('حساب تلگرام شما به حساب سایت متصل شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تأیید کد انجام نشد.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleUnlinkTelegram = async () => {
    if (telegramBusy) return;
    setConfirmAction(null);
    setErrorMsg(null);
    setFeedback(null);
    setTelegramBusy(true);
    try {
      await apiFetch('/api/v1/auth/telegram/link', { method: 'DELETE' });
      setTelegramLinked(false);
      setTelegramLinkCode(null);
      setTelegramRequestState(null);
      setFeedback('اتصال ربات تلگرام قطع شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'قطع اتصال انجام نشد.');
    } finally {
      setTelegramBusy(false);
    }
  };

  const handleDeleteAccount = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (deleteBusy) return;
    setConfirmAction(null);
    setErrorMsg(null);
    setDeleteBusy(true);
    try {
      await apiFetch('/api/v1/auth/account/delete', {
        method: 'POST',
        body: JSON.stringify({ password: deletePassword, confirm: 'حذف حساب' }),
      });
      await logout();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف حساب انجام نشد.');
    } finally {
      setDeleteBusy(false);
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
      <main id="main-content" className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-5 lg:py-10 flex flex-col gap-6">
        <header className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {authUser && (
              <SafeImage
                src={authUser.avatar_url || resolveSiteLogo(siteSettings)}
                alt={authUser.full_name}
                className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl object-cover border border-outline bg-surface-container-low shrink-0"
              />
            )}
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h1 className="font-headline text-title-lg sm:text-headline-md text-pearl truncate min-w-0 flex-1">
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
          <section className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className="ay-card text-right flex flex-col gap-1 hover:border-primary/50"
            >
              <span className="font-label text-label-sm text-on-surface-variant">نوبت‌های من</span>
              <strong className="font-headline text-headline-sm text-pearl tabular-nums">
                {toFaDigits(bookings.length)}
              </strong>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="ay-card text-right flex flex-col gap-1 hover:border-primary/50"
            >
              <span className="font-label text-label-sm text-on-surface-variant">سفارش‌های فروشگاه</span>
              <strong className="font-headline text-headline-sm text-pearl tabular-nums">
                {toFaDigits(orders.length)}
              </strong>
            </button>
            {(!authUser.email_verified_at || !authUser.totp_enabled) && (
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className="col-span-2 ay-alert ay-alert-warning text-right w-full"
              >
                <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                  warning
                </span>
                <span className="font-label text-label-md">
                  امنیت حساب کامل نیست:
                  {!authUser.email_verified_at ? ' ایمیل تأیید نشده' : ''}
                  {!authUser.email_verified_at && !authUser.totp_enabled ? ' و' : ''}
                  {!authUser.totp_enabled ? ' ورود دو مرحله‌ای فعال نیست' : ''}
                  {' — برای تکمیل بزنید.'}
                </span>
              </button>
            )}
          </section>
        )}

        {authUser && (
          <PanelToolSearch
            items={ACCOUNT_TOOLS}
            onSelect={(id) => {
              setActiveTab(id as AccountTab);
              setFeedback(null);
              setErrorMsg(null);
            }}
            placeholder="جستجوی سریع… مثلاً: سفارش، نشانی، رمز"
          />
        )}

        <div
          role="tablist"
          aria-label="بخش‌های حساب کاربری"
          className="flex flex-nowrap overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible gap-2"
        >
          {(
            [
              { id: 'bookings' as const, label: '📅 نوبت‌های من' },
              { id: 'orders' as const, label: '📦 سفارش‌ها' },
              ...(authUser
                ? [
                    {
                      id: 'notifications' as const,
                      label:
                        unreadNotificationCount > 0
                          ? `اعلان‌ها (${toFaDigits(unreadNotificationCount)})`
                          : 'اعلان‌ها',
                    },
                    { id: 'saved' as const, label: '❤️ ذخیره‌شده‌ها' },
                    { id: 'activity' as const, label: '⭐ نظرات و شکایات' },
                    { id: 'profile' as const, label: '👤 مشخصات من' },
                    { id: 'addresses' as const, label: '📍 نشانی‌ها' },
                    { id: 'security' as const, label: '🔐 رمز و امنیت' },
                  ]
                : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => {
                setActiveTab(t.id);
                setFeedback(null);
                setErrorMsg(null);
              }}
              className={`ay-chip ${activeTab === t.id ? 'ay-chip-active' : ''}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {feedback && (
          <StatusAlert variant="success" message={feedback} onDismiss={() => setFeedback(null)} />
        )}
        {errorMsg && (
          <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        )}

        {activeTab === 'profile' && authUser && (
          <AccountProfileSection
            authUser={authUser}
            refreshAuth={refreshAuth}
            savingAction={savingAction}
            emailActionBusy={emailActionBusy}
            profileName={profileName}
            setProfileName={setProfileName}
            profilePhone={profilePhone}
            setProfilePhone={setProfilePhone}
            newEmailInput={newEmailInput}
            setNewEmailInput={setNewEmailInput}
            emailChangePassword={emailChangePassword}
            setEmailChangePassword={setEmailChangePassword}
            emailChangeSentTo={emailChangeSentTo}
            setEmailChangeSentTo={setEmailChangeSentTo}
            emailChangeCode={emailChangeCode}
            setEmailChangeCode={setEmailChangeCode}
            devEmailChangeHint={devEmailChangeHint}
            setDevEmailChangeHint={setDevEmailChangeHint}
            emailCode={emailCode}
            setEmailCode={setEmailCode}
            devEmailHint={devEmailHint}
            nowTick={nowTick}
            emailOtpCooldownUntil={emailOtpCooldownUntil}
            emailOtpExpiresAt={emailOtpExpiresAt}
            emailChangeCooldownUntil={emailChangeCooldownUntil}
            setEmailChangeCooldownUntil={setEmailChangeCooldownUntil}
            emailChangeExpiresAt={emailChangeExpiresAt}
            setEmailChangeExpiresAt={setEmailChangeExpiresAt}
            handleUpdateProfile={handleUpdateProfile}
            handleRequestEmailChange={handleRequestEmailChange}
            handleConfirmEmailChange={handleConfirmEmailChange}
            handleSendEmailOtp={handleSendEmailOtp}
            handleVerifyEmail={handleVerifyEmail}
          />
        )}

        {activeTab === 'bookings' && (
          <AccountBookingsSection
            authUser={authUser}
            bookingsPage={bookingsPage}
            setBookingsPage={setBookingsPage}
            bookingStatusFilter={bookingStatusFilter}
            setBookingStatusFilter={setBookingStatusFilter}
            bookings={bookings}
            filteredBookings={filteredBookings}
            loadingData={loadingData}
            busyBookingId={busyBookingId}
            submittingReview={submittingReview}
            reviewApptId={reviewApptId}
            setReviewApptId={setReviewApptId}
            reviewRating={reviewRating}
            setReviewRating={setReviewRating}
            reviewComment={reviewComment}
            setReviewComment={setReviewComment}
            handleCancelBooking={handleCancelBooking}
            handleOpenReschedule={handleOpenReschedule}
            handleSubmitReview={handleSubmitReview}
          />
        )}

        {activeTab === 'orders' && (
          <AccountOrdersSection
            siteSettings={siteSettings}
            ordersPage={ordersPage}
            setOrdersPage={setOrdersPage}
            orderStatusFilter={orderStatusFilter}
            setOrderStatusFilter={setOrderStatusFilter}
            orders={orders}
            filteredOrders={filteredOrders}
            busyOrderId={busyOrderId}
            handleOpenOrderTracking={handleOpenOrderTracking}
            handleCancelOrder={handleCancelOrder}
            handleCopyCode={handleCopyCode}
          />
        )}

        {activeTab === 'activity' && authUser && (
          <AccountActivitySection
            myReviews={myReviews}
            myComplaints={myComplaints}
            handleCopyCode={handleCopyCode}
          />
        )}

        {activeTab === 'saved' && authUser && (
          <AccountSavedSection
            siteSettings={siteSettings}
            savedSalons={savedSalons} favoriteProducts={favoriteProducts}
            busySavedId={busySavedId}
            handleRemoveSavedSalon={handleRemoveSavedSalon}
          />
        )}

        {activeTab === 'addresses' && authUser && (
          <AccountAddressesSection
            neighborhoods={neighborhoods}
            addresses={addresses}
            savingAction={savingAction}
            busyAddressId={busyAddressId}
            editingAddressId={editingAddressId}
            setEditingAddressId={setEditingAddressId}
            addrTitle={addrTitle}
            setAddrTitle={setAddrTitle}
            addrRecipient={addrRecipient}
            setAddrRecipient={setAddrRecipient}
            addrPhone={addrPhone}
            setAddrPhone={setAddrPhone}
            addrNeighborhood={addrNeighborhood}
            setAddrNeighborhood={setAddrNeighborhood}
            addrProvince={addrProvince}
            setAddrProvince={setAddrProvince}
            addrCity={addrCity}
            setAddrCity={setAddrCity}
            addrLegacyProvince={addrLegacyProvince}
            addrLegacyCity={addrLegacyCity}
            onEditAddress={(addr) => {
              const parsed = parseIranProvinceCity(addr.full_address);
              if (parsed) {
                setAddrProvince(parsed.province);
                setAddrCity(parsed.city);
                setAddrLegacyProvince('');
                setAddrLegacyCity('');
              } else {
                // Old free-text address: keep it exactly as stored and
                // show its own value in the dropdowns instead of
                // guessing a province/city for it.
                setAddrProvince('');
                setAddrCity('');
                setAddrLegacyProvince(addr.neighborhood || 'نشانی قبلی');
                setAddrLegacyCity(addr.neighborhood || 'نشانی قبلی');
              }
            }}
            addrFull={addrFull}
            setAddrFull={setAddrFull}
            addrPostalCode={addrPostalCode}
            setAddrPostalCode={setAddrPostalCode}
            addrDefault={addrDefault}
            setAddrDefault={setAddrDefault}
            resetAddressForm={resetAddressForm}
            handleSaveAddress={handleSaveAddress}
            handleDeleteAddress={handleDeleteAddress}
          />
        )}

        {activeTab === 'notifications' && authUser && (
          <AccountNotificationsSection
            notifications={notifications}
            unreadNotificationCount={unreadNotificationCount}
            markingAllRead={markingAllRead}
            markNotificationRead={markNotificationRead}
            handleMarkAllRead={handleMarkAllRead}
          />
        )}

        {activeTab === 'security' && authUser && (
          <AccountSecuritySection
            authUser={authUser}
            setActiveTab={setActiveTab}
            setErrorMsg={setErrorMsg}
            sessions={sessions}
            savingAction={savingAction}
            emailActionBusy={emailActionBusy}
            twoFaBusy={twoFaBusy}
            busySessionId={busySessionId}
            minPasswordLen={minPasswordLen}
            pwChangeMode={pwChangeMode}
            setPwChangeMode={setPwChangeMode}
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            pwChangeOtpSent={pwChangeOtpSent}
            pwChangeOtpCode={pwChangeOtpCode}
            setPwChangeOtpCode={setPwChangeOtpCode}
            pwChangeOtpBusy={pwChangeOtpBusy}
            devPwChangeHint={devPwChangeHint}
            newPassword={newPassword}
            setNewPassword={setNewPassword}
            confirmNewPassword={confirmNewPassword}
            setConfirmNewPassword={setConfirmNewPassword}
            emailCode={emailCode}
            setEmailCode={setEmailCode}
            devEmailHint={devEmailHint}
            nowTick={nowTick}
            emailOtpCooldownUntil={emailOtpCooldownUntil}
            emailOtpExpiresAt={emailOtpExpiresAt}
            pwChangeOtpCooldownUntil={pwChangeOtpCooldownUntil}
            pwChangeOtpExpiresAt={pwChangeOtpExpiresAt}
            totpSetupData={totpSetupData}
            setTotpSetupData={setTotpSetupData}
            totpQrDataUrl={totpQrDataUrl}
            setTotpQrDataUrl={setTotpQrDataUrl}
            totpCopied={totpCopied}
            setTotpCopied={setTotpCopied}
            totpConfirmCode={totpConfirmCode}
            setTotpConfirmCode={setTotpConfirmCode}
            recoveryCodes={recoveryCodes}
            disablePassword={disablePassword}
            setDisablePassword={setDisablePassword}
            disableCode={disableCode}
            setDisableCode={setDisableCode}
            deletePassword={deletePassword}
            setDeletePassword={setDeletePassword}
            deleteBusy={deleteBusy}
            telegramLinked={telegramLinked}
            telegramStatusError={telegramStatusError}
            telegramLinkCode={telegramLinkCode}
            telegramBusy={telegramBusy}
            telegramCopied={telegramCopied}
            telegramIdentifier={telegramIdentifier}
            setTelegramIdentifier={setTelegramIdentifier}
            telegramRequestState={telegramRequestState}
            telegramConfirmCode={telegramConfirmCode}
            setTelegramConfirmCode={setTelegramConfirmCode}
            handleRequestPwChangeOtp={handleRequestPwChangeOtp}
            handleChangePassword={handleChangePassword}
            handleSendEmailOtp={handleSendEmailOtp}
            handleVerifyEmail={handleVerifyEmail}
            handleStart2FA={handleStart2FA}
            handleEnable2FA={handleEnable2FA}
            handleDisable2FA={handleDisable2FA}
            loadTelegramLinkStatus={loadTelegramLinkStatus}
            handleCreateTelegramLinkCode={handleCreateTelegramLinkCode}
            handleCopyTelegramLinkCode={handleCopyTelegramLinkCode}
            handleTelegramLinkRequest={handleTelegramLinkRequest}
            handleTelegramLinkConfirm={handleTelegramLinkConfirm}
            handleUnlinkTelegram={async () => setConfirmAction('unlink')}
            handleDeleteAccount={async (e) => { e.preventDefault(); setConfirmAction('delete'); }}
            handleRevokeSession={handleRevokeSession}
            handleLogoutAll={handleLogoutAll}
          />
        )}

        {/* Booking Reschedule Modal */}
        {rescheduleAppt && (
          <AccountRescheduleModal
            rescheduleAppt={rescheduleAppt}
            setRescheduleAppt={setRescheduleAppt}
            rescheduleSlots={rescheduleSlots}
            loadingRescheduleSlots={loadingRescheduleSlots}
            rescheduleError={rescheduleError}
            selectedNewSlotId={selectedNewSlotId}
            setSelectedNewSlotId={setSelectedNewSlotId}
            savingReschedule={savingReschedule}
            handleOpenReschedule={handleOpenReschedule}
            handleConfirmReschedule={handleConfirmReschedule}
          />
        )}

        {/* Order Tracking Timeline Modal */}
        {trackingOrder && (
          <AccountOrderTrackingModal
            trackingOrder={trackingOrder}
            setTrackingOrder={setTrackingOrder}
            trackingEvents={trackingEvents}
            loadingTracking={loadingTracking}
            trackingError={trackingError}
            busyOrderId={busyOrderId}
            handleOpenOrderTracking={handleOpenOrderTracking}
            handleCancelOrder={handleCancelOrder}
          />
        )}
      </main>
      {confirmAction === 'unlink' && <ConfirmDialog title="قطع اتصال تلگرام" body="اتصال حساب سایت به ربات قطع می‌شود؛ سفارش‌ها و نوبت‌های قبلی حذف نمی‌شوند و بعداً می‌توانید دوباره متصل شوید." confirmLabel="بله، اتصال قطع شود" cancelLabel="نه، متصل بماند" onCancel={() => setConfirmAction(null)} onConfirm={() => void handleUnlinkTelegram()} />}
      {confirmAction === 'delete' && <ConfirmDialog title="حذف همیشگی حساب" body="حساب شما برای همیشه حذف و اطلاعات شخصی ناشناس‌سازی می‌شود. این کار قابل برگشت نیست." confirmLabel="بله، حسابم حذف شود" cancelLabel="نه، حسابم بماند" onCancel={() => setConfirmAction(null)} onConfirm={() => void handleDeleteAccount()} />}
    </Layout>

  );
}
