import React, { useCallback, useEffect, useState } from 'react';
import { MediaUploader } from '../../MediaUploader';
import { StatusAlert } from '../../StatusAlert';
import { DEFAULT_SHIRAZ_COORDS, SalonMapPicker, isValidIranCoords } from '../../SalonMapPicker';
import { formatToman, toFaDigits } from '../../../data/mockData';
import {
  AdminSalonClaimInviteCard,
  type ClaimInviteData,
} from './AdminSalonClaimInviteCard';
import { formatJalaliDateTime, apiFetch } from '../../../lib/api';

interface AdminSalonDetailModalProps {
  salonId: string;
  neighborhoodNames: string[];
  canEdit: boolean;
  canArchive: boolean;
  canVerify: boolean;
  canAssignBarbers: boolean;
  canDelete?: boolean;
  isOwner?: boolean;
  onClose: () => void;
  onChanged: (msg: string) => void;
  onDeleted?: (msg: string) => void;
}

const WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

interface SalonDetailResponse {
  salon: Record<string, unknown>;
  services: {
    id: string;
    code: string;
    name: string;
    duration_mins: number;
    price: number;
  }[];
  barbers: {
    id: string;
    user_id: string | null;
    initial: string;
    name: string;
    experience_years: number;
    specialty: string;
    is_active: number;
    avatar_image_key?: string;
    user_email?: string | null;
    user_phone?: string | null;
  }[];
  memberships: {
    id: string;
    user_id: string;
    role: string;
    full_name: string;
    email: string | null;
    phone: string | null;
  }[];
  workingHours: {
    id: string;
    weekday: number;
    open_time: string;
    close_time: string;
    is_closed: number;
  }[];
}

interface SearchedUser {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: string;
}

export function AdminSalonDetailModal({
  salonId,
  neighborhoodNames,
  canEdit,
  canArchive,
  canVerify,
  canAssignBarbers,
  canDelete = canArchive,
  isOwner = false,
  onClose,
  onChanged,
  onDeleted,
}: AdminSalonDetailModalProps) {
  const [tab, setTab] = useState<'info' | 'media' | 'barbers' | 'services' | 'slots' | 'claim'>('info');
  const [detail, setDetail] = useState<SalonDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Claim code management state
  const [claimCodes, setClaimCodes] = useState<
    {
      id: string;
      code_hint: string;
      target_phone_masked: string;
      recipient_note: string;
      status: 'active' | 'claimed' | 'revoked' | 'expired';
      expires_at: string;
      created_at: string;
      claimed_at: string | null;
      claimed_by_name: string | null;
      claimed_by_phone: string | null;
    }[]
  >([]);
  const [loadingClaimCodes, setLoadingClaimCodes] = useState(false);
  const [freshInvite, setFreshInvite] = useState<ClaimInviteData | null>(null);
  const [claimTargetPhone, setClaimTargetPhone] = useState('');
  const [claimRecipientNote, setClaimRecipientNote] = useState('');
  const [claimExpiryDays, setClaimExpiryDays] = useState('14');

  // Info form state
  const [name, setName] = useState('');
  const [shortLabel, setShortLabel] = useState('');
  const [neighborhood, setNeighborhood] = useState(neighborhoodNames[0] || '');
  const [address, setAddress] = useState('');
  const [basePrice, setBasePrice] = useState('180000');
  const [hoursLabel, setHoursLabel] = useState('');
  const [phone, setPhone] = useState('');
  const [tg, setTg] = useState('');
  const [description, setDescription] = useState('');
  const [genderTarget, setGenderTarget] = useState<'men' | 'women' | 'both'>('men');
  const [statusVal, setStatusVal] = useState<'active' | 'pending' | 'suspended'>('active');
  const [isVerified, setIsVerified] = useState(false);
  const [isOpen, setIsOpen] = useState(true);
  const [lat, setLat] = useState<number>(DEFAULT_SHIRAZ_COORDS[0]);
  const [lng, setLng] = useState<number>(DEFAULT_SHIRAZ_COORDS[1]);

  // User search & assignment state
  const [barberAddMode, setBarberAddMode] = useState<'direct' | 'account'>('direct');
  const [directBarberName, setDirectBarberName] = useState('');
  const [userSearchQ, setUserSearchQ] = useState('');
  const [searchedUsers, setSearchedUsers] = useState<SearchedUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [assignRole, setAssignRole] = useState<'barber' | 'salon_manager'>('barber');
  const [assignSpecialty, setAssignSpecialty] = useState('اصلاح مو و استایل');
  const [assignExp, setAssignExp] = useState('4');

  // Booking slots state
  const [slots, setSlots] = useState<
    { id: string; barber_id: string; barber_name: string; start_at: string; end_at: string; status: string }[]
  >([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotBarberId, setSlotBarberId] = useState('');
  const [slotDaysAhead, setSlotDaysAhead] = useState('5');
  const [slotStartTime, setSlotStartTime] = useState('10:00');
  const [slotEndTime, setSlotEndTime] = useState('20:00');
  const [slotDurationMins, setSlotDurationMins] = useState('45');

  // New service state
  const [svcName, setSvcName] = useState('');
  const [svcDuration, setSvcDuration] = useState('45');
  const [svcPrice, setSvcPrice] = useState('200000');

  // Working hours draft
  const [hoursDraft, setHoursDraft] = useState<
    { weekday: number; openTime: string; closeTime: string; isClosed: boolean }[]
  >(() =>
    WEEKDAYS_FA.map((_, weekday) => ({
      weekday,
      openTime: '10:00',
      closeTime: '22:00',
      isClosed: false,
    }))
  );

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await apiFetch<SalonDetailResponse>(`/api/v1/admin/salons/${encodeURIComponent(salonId)}`);
      setDetail(res);
      const s = res.salon;
      setName(String(s.name || ''));
      setShortLabel(String(s.short_label || ''));
      setNeighborhood(String(s.neighborhood || neighborhoodNames[0] || ''));
      setAddress(String(s.address || ''));
      setBasePrice(String(s.base_price ?? 180000));
      setHoursLabel(String(s.hours_label || ''));
      setPhone(String(s.phone || ''));
      setTg(String(s.telegram_handle || ''));
      setDescription(String(s.description || ''));
      setGenderTarget(s.gender_target === 'women' || s.gender_target === 'both' ? s.gender_target : 'men');
      setStatusVal(
        s.status === 'pending' || s.status === 'suspended' ? s.status : 'active'
      );
      setIsVerified(Number(s.is_verified) === 1);
      setIsOpen(Number(s.is_open) === 1);
      const sLat = Number(s.lat);
      const sLng = Number(s.lng);
      setLat(isValidIranCoords(sLat, sLng) ? sLat : DEFAULT_SHIRAZ_COORDS[0]);
      setLng(isValidIranCoords(sLat, sLng) ? sLng : DEFAULT_SHIRAZ_COORDS[1]);

      if (res.workingHours.length > 0) {
        const byDay = new Map(res.workingHours.map((w) => [w.weekday, w]));
        setHoursDraft(
          WEEKDAYS_FA.map((_, weekday) => {
            const match = byDay.get(weekday);
            return {
              weekday,
              openTime: match?.open_time || '10:00',
              closeTime: match?.close_time || '22:00',
              isClosed: Number(match?.is_closed ?? 0) === 1,
            };
          })
        );
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'خطا در بارگذاری پرونده سالن');
    } finally {
      setLoading(false);
    }
  }, [salonId, neighborhoodNames]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const searchUsers = useCallback(async (q: string) => {
    if (!canAssignBarbers) return;
    try {
      const res = await apiFetch<{ users: SearchedUser[] }>(
        `/api/v1/admin/users/search?q=${encodeURIComponent(q)}`
      );
      setSearchedUsers(res.users || []);
      if (!selectedUserId && res.users.length > 0) {
        setSelectedUserId(res.users[0].id);
      }
    } catch {
      // Keep current list on transient search error
    }
  }, [canAssignBarbers, selectedUserId]);

  const loadSlots = useCallback(async () => {
    setLoadingSlots(true);
    try {
      const res = await apiFetch<{ slots: typeof slots }>(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/slots`
      );
      setSlots(res.slots || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'دریافت بازه‌های نوبت‌دهی ناموفق بود.');
    } finally {
      setLoadingSlots(false);
    }
  }, [salonId]);

  useEffect(() => {
    if (tab === 'barbers') {
      void searchUsers(userSearchQ);
    }
    if (tab === 'slots') {
      void loadSlots();
      if (!slotBarberId && detail?.barbers && detail.barbers.length > 0) {
        setSlotBarberId(detail.barbers[0].id);
      }
    }
  }, [tab, userSearchQ, searchUsers, loadSlots, slotBarberId, detail?.barbers]);

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          shortLabel: shortLabel.trim() || undefined,
          neighborhood,
          address: address.trim(),
          basePrice: parseInt(basePrice, 10) || 180000,
          hoursLabel: hoursLabel.trim(),
          phone: phone.trim(),
          telegramHandle: tg.trim(),
          description: description.trim(),
          genderTarget,
          status: statusVal,
          isOpen,
          ...(canVerify ? { isVerified } : {}),
          lat,
          lng,
        }),
      });
      await loadDetail();
      onChanged('اطلاعات و موقعیت نقشه آرایشگاه ذخیره شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ذخیره اطلاعات انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async (currentlyArchived: boolean) => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/${currentlyArchived ? 'restore' : 'archive'}`,
        { method: 'POST' }
      );
      await loadDetail();
      onChanged(
        currentlyArchived
          ? 'آرایشگاه از بایگانی خارج شد و دوباره در سایت نمایش داده می‌شود.'
          : 'آرایشگاه با حفظ سوابق قبلی بایگانی شد.'
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'تغییر وضعیت بایگانی انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSalon = async (mode: 'soft' | 'permanent') => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}?mode=${mode}`,
        { method: 'DELETE' }
      );
      const msg =
        mode === 'permanent'
          ? 'آرایشگاه به‌طور کامل و دائمی از پایگاه داده حذف شد.'
          : 'آرایشگاه با موفقیت از سایت و فهرست‌های مدیریت حذف شد.';
      setConfirmDeleteOpen(false);
      if (onDeleted) {
        onDeleted(msg);
      } else {
        onChanged(msg);
      }
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'حذف آرایشگاه انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignOwner = async () => {
    if (!selectedUserId) return;
    setBusy(true);
    setErr('');
    try {
      await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}/owner`, {
        method: 'PUT',
        body: JSON.stringify({ userId: selectedUserId }),
      });
      await loadDetail();
      onChanged('مالک جدید آرایشگاه با موفقیت متصل شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'اتصال مالک انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignBarber = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      if (barberAddMode === 'direct') {
        if (directBarberName.trim().length < 2) {
          setErr('نام آرایشگر باید حداقل ۲ حرف باشد.');
          setBusy(false);
          return;
        }
        await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}/barbers`, {
          method: 'POST',
          body: JSON.stringify({
            displayName: directBarberName.trim(),
            specialty: assignSpecialty.trim() || 'اصلاح مو و استایل',
            experienceYears: parseInt(assignExp, 10) || 3,
          }),
        });
        setDirectBarberName('');
        await loadDetail();
        onChanged('آرایشگر جدید با موفقیت به کادر سالن اضافه شد و برای نوبت‌دهی آماده است.');
      } else {
        if (!selectedUserId) {
          setErr('ابتدا یک کاربر ثبت‌نام‌شده از فهرست انتخاب کنید.');
          setBusy(false);
          return;
        }
        await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}/barbers`, {
          method: 'POST',
          body: JSON.stringify({
            userId: selectedUserId,
            role: assignRole,
            specialty: assignSpecialty.trim() || 'اصلاح مو و استایل',
            experienceYears: parseInt(assignExp, 10) || 3,
          }),
        });
        await loadDetail();
        onChanged('کاربر انتخاب‌شده با موفقیت به کادر آرایشگران سالن اضافه شد.');
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'افزودن آرایشگر انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkGenerateSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBarberId = slotBarberId || detail?.barbers?.[0]?.id || '';
    if (!targetBarberId) {
      setErr('برای ساخت بازه نوبت‌دهی، ابتدا حداقل یک آرایشگر فعال در تب «آرایشگران و مالک» اضافه کنید.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const res = await apiFetch<{ createdCount: number }>(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/slots`,
        {
          method: 'POST',
          body: JSON.stringify({
            mode: 'bulk',
            barberId: targetBarberId,
            daysAhead: Number(slotDaysAhead) || 5,
            startTime: slotStartTime,
            endTime: slotEndTime,
            durationMins: Number(slotDurationMins) || 45,
          }),
        }
      );
      await loadSlots();
      onChanged(`${toFaDigits(res.createdCount)} بازه زمانی جدید برای رزرو آنلاین ایجاد شد.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ایجاد بازه‌های نوبت‌دهی انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSlotStatus = async (slotId: string, nextStatus: 'available' | 'blocked') => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/slots/${encodeURIComponent(slotId)}`,
        { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }
      );
      await loadSlots();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'تغییر وضعیت بازه انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/slots/${encodeURIComponent(slotId)}`,
        { method: 'DELETE' }
      );
      await loadSlots();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'حذف بازه انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveBarber = async (memberId: string) => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/barbers/${encodeURIComponent(memberId)}`,
        { method: 'DELETE' }
      );
      await loadDetail();
      onChanged('آرایشگر از فهرست فعال سالن حذف شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'حذف آرایشگر انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;
    setBusy(true);
    setErr('');
    try {
      await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}/services`, {
        method: 'POST',
        body: JSON.stringify({
          name: svcName.trim(),
          durationMins: parseInt(svcDuration, 10) || 45,
          price: parseInt(svcPrice, 10) || 200000,
        }),
      });
      setSvcName('');
      await loadDetail();
      onChanged('خدمت جدید برای سالن ثبت شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'افزودن خدمت انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteService = async (serviceId: string) => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/services/${encodeURIComponent(serviceId)}`,
        { method: 'DELETE' }
      );
      await loadDetail();
      onChanged('خدمت حذف شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'حذف خدمت انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWorkingHours = async () => {
    setBusy(true);
    setErr('');
    try {
      await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}/working-hours`, {
        method: 'PUT',
        body: JSON.stringify({ hours: hoursDraft }),
      });
      await loadDetail();
      onChanged('برنامه ساعات کاری سالن ذخیره شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'ذخیره ساعات کاری انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const isArchived = Number(detail?.salon.is_archived ?? 0) === 1;
  const logoKey = String(detail?.salon.logo_image_key || '');
  const coverKey = String(detail?.salon.cover_image_key || '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/85 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="پرونده جامع آرایشگاه"
    >
      <div className="w-full max-w-4xl max-h-[94dvh] overflow-y-auto bg-surface-container border border-outline rounded-2xl p-4 sm:p-6 flex flex-col gap-4 my-auto">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-outline-variant">
          <div className="min-w-0">
            <h2 className="font-title text-title-lg text-pearl truncate">
              پرونده سالن: {detail ? String(detail.salon.name) : '...'}
            </h2>
            <p className="font-label text-label-sm text-on-surface-variant">
              {isArchived ? 'وضعیت: بایگانی‌شده (نامرئی در سایت)' : 'مدیریت مشخصات، تصاویر، آرایشگران، خدمات و ساعات کاری'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {detail && canArchive && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleArchiveToggle(isArchived)}
                className={`min-h-[40px] px-3.5 rounded-xl border font-label text-label-sm ${
                  isArchived
                    ? 'bg-primary/15 border-primary text-primary'
                    : 'bg-surface-container-low border-[#F4B860]/50 text-[#F4B860]'
                }`}
              >
                {isArchived ? 'بازگردانی از بایگانی' : 'بایگانی سالن'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن پرونده سالن"
              className="w-11 h-11 rounded-xl bg-surface-container-low border border-outline text-pearl flex items-center justify-center"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'info', label: 'مشخصات و نقشه' },
              { id: 'media', label: 'لوگو، کاور و گالری' },
              { id: 'barbers', label: `آرایشگران و مالک (${toFaDigits(detail?.barbers.length ?? 0)})` },
              { id: 'services', label: `خدمات و ساعات کاری (${toFaDigits(detail?.services.length ?? 0)})` },
              { id: 'slots', label: 'بازه‌های نوبت‌دهی' },
              ...(canEdit ? [{ id: 'claim' as const, label: 'کد واگذاری به مالک' }] : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setErr('');
                setTab(t.id);
                if (t.id === 'claim') {
                  setLoadingClaimCodes(true);
                  void apiFetch<{
                    claimCodes: typeof claimCodes;
                  }>(`/api/v1/admin/salons/${encodeURIComponent(salonId)}/claim-codes`)
                    .then((res) => setClaimCodes(res.claimCodes || []))
                    .catch((e) => setErr(e instanceof Error ? e.message : 'دریافت فهرست کدها ناموفق بود.'))
                    .finally(() => setLoadingClaimCodes(false));
                }
              }}
              className={`min-h-[40px] px-4 rounded-xl font-label text-label-sm border ${
                tab === t.id
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {err && (
          <StatusAlert variant="error" message={err} onDismiss={() => setErr('')} />
        )}

        {loading && !detail ? (
          <div className="h-48 rounded-xl bg-surface-container-low animate-pulse" />
        ) : (
          <>
            {tab === 'info' && (
              <form onSubmit={handleSaveInfo} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    disabled={!canEdit}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="نام آرایشگاه"
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                  />
                  <select
                    disabled={!canEdit}
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                  >
                    {neighborhoodNames.map((nh) => (
                      <option key={nh} value={nh}>
                        {nh}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={!canEdit}
                    value={genderTarget}
                    onChange={(e) => setGenderTarget(e.target.value as 'men' | 'women' | 'both')}
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                  >
                    <option value="men">آرایشگاه مردانه</option>
                    <option value="women">آرایشگاه زنانه</option>
                    <option value="both">مردانه و زنانه</option>
                  </select>
                  <input
                    type="number"
                    disabled={!canEdit}
                    value={basePrice}
                    onChange={(e) => setBasePrice(e.target.value)}
                    placeholder="قیمت پایه (تومان)"
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl tabular-nums"
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={hoursLabel}
                    onChange={(e) => setHoursLabel(e.target.value)}
                    placeholder="ساعت کاری"
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!canEdit}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="شماره تماس"
                    className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-lg text-pearl tabular-nums"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-[11px] text-on-surface-variant">
                      نام نمایشی روی نقشه (برچسب کوتاه)
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      disabled={!canEdit}
                      value={shortLabel}
                      onChange={(e) => setShortLabel(e.target.value)}
                      placeholder="مثال: امیرکبیر ۴٫۸"
                      className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                    />
                  </div>
                  <div className="flex flex-col gap-1 justify-end">
                    <span className="font-label text-[11px] text-on-surface-variant">
                      پیش‌نمایش برچسب روی نقشه:
                    </span>
                    <div className="min-h-[42px] px-3 rounded-lg bg-surface-container-low border border-outline-variant flex items-center">
                      {(() => {
                        const raw = (shortLabel || name || 'آرایشگاه').trim();
                        const match = raw.match(/^(.*?)\s+([۰-۹0-9]+(?:[٫.,][۰-۹0-9]+)?)$/);
                        const txt = match && match[1].trim() ? match[1].trim() : raw;
                        const sc = match && match[1].trim() ? match[2].trim() : '';
                        return (
                          <span className="inline-flex items-center gap-1.5 max-w-[220px] px-2.5 py-1 rounded-full bg-[#e5c158] text-[#140f04] border border-[#f4f6f8] font-label text-[11px] font-bold">
                            <span className="truncate min-w-0">{txt}</span>
                            {sc && (
                              <span className="shrink-0 pr-1.5 border-r border-[#140f04]/25 tabular-nums">
                                {sc}
                              </span>
                            )}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="آدرس کامل" name="street-address" autoComplete="organization street-address"
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                  />
                  <select
                    disabled={!canEdit}
                    value={statusVal}
                    onChange={(e) => setStatusVal(e.target.value as 'active' | 'pending' | 'suspended')}
                    className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                  >
                    <option value="active">وضعیت: فعال</option>
                    <option value="pending">وضعیت: در انتظار تأیید</option>
                    <option value="suspended">وضعیت: معلق‌شده</option>
                  </select>
                </div>

                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="توضیحات معرفی آرایشگاه..."
                  className="p-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl"
                />

                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-label-sm text-pearl">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={isOpen}
                      onChange={(e) => setIsOpen(e.target.checked)}
                      className="w-4 h-4 accent-[#19e6e6]"
                    />
                    <span>سالن در حال حاضر باز و آماده پذیرش است</span>
                  </label>
                  {canVerify && (
                    <label className="inline-flex items-center gap-2 cursor-pointer text-label-sm text-[#E5C158]">
                      <input
                        type="checkbox"
                        checked={isVerified}
                        onChange={(e) => setIsVerified(e.target.checked)}
                        className="w-4 h-4 accent-[#E5C158]"
                      />
                      <span>نشان تأیید طلایی آرایشگاه‌یار</span>
                    </label>
                  )}
                </div>

                <SalonMapPicker
                  lat={lat}
                  lng={lng}
                  neighborhood={neighborhood}
                  heightClass="h-52"
                  onChange={({ lat: nextLat, lng: nextLng }) => {
                    setLat(nextLat);
                    setLng(nextLng);
                  }}
                />

                {canEdit && (
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                    >
                      {busy ? 'در حال ذخیره...' : 'ذخیره تغییرات مشخصات و نقشه'}
                    </button>
                  </div>
                )}

                {canDelete && (
                  <div className="mt-2 p-4 rounded-xl bg-error/5 border border-error/30 flex flex-col gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="font-title text-title-md text-error">حذف آرایشگاه</h3>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          اگر این سالن اشتباهی ثبت شده یا دیگر فعالیت ندارد، می‌توانید آن را به‌طور کامل از سایت حذف کنید.
                        </p>
                      </div>
                      {!confirmDeleteOpen && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteOpen(true)}
                          className="min-h-[42px] px-4 rounded-xl bg-surface-container-low border border-error/50 text-error font-label text-label-sm hover:bg-error/10 shrink-0 whitespace-nowrap"
                        >
                          حذف این آرایشگاه
                        </button>
                      )}
                    </div>

                    {confirmDeleteOpen && (
                      <div className="pt-3 border-t border-error/25 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label text-label-sm text-pearl">
                          لطفاً نوع حذف را تأیید کنید:
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteSalon('soft')}
                            className="min-h-[40px] px-4 rounded-xl bg-error text-on-primary font-label text-label-sm disabled:opacity-50"
                          >
                            حذف از سایت و فهرست‌ها
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteSalon('permanent')}
                              className="min-h-[40px] px-4 rounded-xl bg-surface-container-low border border-error text-error font-label text-label-sm hover:bg-error/15 disabled:opacity-50"
                            >
                              پاک‌سازی دائمی (بدون سابقه)
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteOpen(false)}
                            className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm"
                          >
                            انصراف
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </form>
            )}

            {tab === 'media' && (
              <div className="flex flex-col gap-5">
                <MediaUploader
                  entityType="salon_logo"
                  entityId={String(detail?.salon.id || salonId)}
                  label="لوگوی آرایشگاه"
                  currentUrl={logoKey.startsWith('/') ? logoKey : undefined}
                  onUploaded={() => onChanged('لوگوی آرایشگاه ذخیره شد.')}
                />
                <MediaUploader
                  entityType="salon_cover"
                  entityId={String(detail?.salon.id || salonId)}
                  label="تصویر کاور اصلی آرایشگاه"
                  currentUrl={coverKey.startsWith('/') ? coverKey : undefined}
                  onUploaded={() => onChanged('تصویر کاور آرایشگاه ذخیره شد.')}
                />
                <MediaUploader
                  entityType="salon_gallery"
                  entityId={String(detail?.salon.id || salonId)}
                  label="گالری تصاویر محیط و نمونه‌کار سالن"
                  multiple
                  onUploaded={() => onChanged('تصاویر گالری سالن به‌روزرسانی شد.')}
                  onDeleted={() => onChanged('تصویر از گالری حذف شد.')}
                />
              </div>
            )}

            {tab === 'barbers' && detail && (
              <div className="flex flex-col gap-4">
                {canAssignBarbers && (
                  <form
                    onSubmit={handleAssignBarber}
                    className="bg-surface-container-low border border-primary/35 rounded-xl p-4 flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-title text-title-md text-pearl">
                        افزودن آرایشگر یا تعیین مالک سالن
                      </h3>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setBarberAddMode('direct')}
                          className={`min-h-[34px] px-3 rounded-lg border font-label text-label-sm ${
                            barberAddMode === 'direct'
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-pearl'
                          }`}
                        >
                          افزودن سریع با نام
                        </button>
                        <button
                          type="button"
                          onClick={() => setBarberAddMode('account')}
                          className={`min-h-[34px] px-3 rounded-lg border font-label text-label-sm ${
                            barberAddMode === 'account'
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-pearl'
                          }`}
                        >
                          اتصال به حساب کاربری
                        </button>
                      </div>
                    </div>

                    <p className="font-body text-body-sm text-on-surface-variant">
                      برای فعال شدن نوبت‌دهی آنلاین هر سالن، حداقل یک آرایشگر فعال و بازه زمانی آزاد لازم است.
                    </p>

                    {barberAddMode === 'direct' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={directBarberName}
                          onChange={(e) => setDirectBarberName(e.target.value)}
                          placeholder="نام کامل آرایشگر (مثلاً علی محمدی)"
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                        />
                        <input
                          type="text"
                          value={assignSpecialty}
                          onChange={(e) => setAssignSpecialty(e.target.value)}
                          placeholder="تخصص (مثلاً فید و ریش)"
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                        />
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={assignExp}
                          onChange={(e) => setAssignExp(e.target.value)}
                          placeholder="سابقه کاری (سال)"
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl tabular-nums"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="search"
                          value={userSearchQ}
                          onChange={(e) => setUserSearchQ(e.target.value)}
                          placeholder="جست‌وجوی کاربر با نام، موبایل یا ایمیل..."
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                        />
                        <select
                          value={selectedUserId}
                          onChange={(e) => setSelectedUserId(e.target.value)}
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                        >
                          <option value="">انتخاب کاربر از فهرست...</option>
                          {searchedUsers.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.full_name} ({u.phone || u.email})
                            </option>
                          ))}
                        </select>
                        <select
                          value={assignRole}
                          onChange={(e) => setAssignRole(e.target.value as 'barber' | 'salon_manager')}
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                        >
                          <option value="barber">نقش: آرایشگر سالن</option>
                          <option value="salon_manager">نقش: مدیر داخلی سالن</option>
                        </select>
                        <input
                          type="text"
                          value={assignSpecialty}
                          onChange={(e) => setAssignSpecialty(e.target.value)}
                          placeholder="تخصص (مثلاً فید و ریش)"
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                        />
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={assignExp}
                          onChange={(e) => setAssignExp(e.target.value)}
                          placeholder="سابقه کاری (سال)"
                          className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl tabular-nums"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 justify-end">
                      {barberAddMode === 'account' && (
                        <button
                          type="button"
                          disabled={busy || !selectedUserId}
                          onClick={() => void handleAssignOwner()}
                          className="min-h-[42px] px-4 rounded-xl bg-surface-container border border-primary/50 text-primary font-label text-label-sm disabled:opacity-50"
                        >
                          ثبت به عنوان مالک اصلی این سالن
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={
                          busy ||
                          (barberAddMode === 'direct'
                            ? directBarberName.trim().length < 2
                            : !selectedUserId)
                        }
                        className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                      >
                        {busy ? 'در حال ثبت...' : 'افزودن به کادر آرایشگران سالن'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-col gap-3">
                  <h3 className="font-title text-title-md text-pearl">آرایشگران فعال سالن</h3>
                  {detail.barbers.length === 0 ? (
                    <p className="text-body-sm text-on-surface-variant">هنوز آرایشگری به این سالن متصل نشده است.</p>
                  ) : (
                    detail.barbers.map((b) => (
                      <div
                        key={b.id}
                        className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-3"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <p className="font-title text-title-md text-pearl">{b.name}</p>
                            <p className="font-label text-label-sm text-on-surface-variant">
                              {b.specialty} · {toFaDigits(b.experience_years)} سال سابقه
                              {b.user_phone ? ` · ${b.user_phone}` : ''}
                            </p>
                          </div>
                          {canAssignBarbers && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveBarber(b.id)}
                              className="min-h-[38px] px-3.5 rounded-xl bg-surface-container border border-error/40 text-error font-label text-label-sm"
                            >
                              حذف از سالن
                            </button>
                          )}
                        </div>
                        <MediaUploader
                          entityType="barber_avatar"
                          entityId={b.id}
                          label={`تصویر پروفایل ${b.name}`}
                          currentUrl={b.avatar_image_key?.startsWith('/') ? b.avatar_image_key : undefined}
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'services' && detail && (
              <div className="flex flex-col gap-5">
                {canEdit && (
                  <form
                    onSubmit={handleAddService}
                    className="bg-surface-container-low border border-outline-variant rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center"
                  >
                    <input
                      type="text"
                      required
                      value={svcName}
                      onChange={(e) => setSvcName(e.target.value)}
                      placeholder="نام خدمت (مثلاً گریم داماد)"
                      className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl sm:col-span-2"
                    />
                    <input
                      type="number"
                      min={10}
                      max={360}
                      value={svcDuration}
                      onChange={(e) => setSvcDuration(e.target.value)}
                      placeholder="مدت (دقیقه)"
                      className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl tabular-nums"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={0}
                        value={svcPrice}
                        onChange={(e) => setSvcPrice(e.target.value)}
                        placeholder="قیمت (تومان)"
                        className="flex-1 min-w-0 min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="min-h-[42px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0"
                      >
                        افزودن
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-col gap-2">
                  <h3 className="font-title text-title-md text-pearl">فهرست خدمات سالن</h3>
                  {detail.services.map((svc) => (
                    <div
                      key={svc.id}
                      className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2"
                    >
                      <span className="font-label text-label-md text-pearl">
                        {svc.name} · {toFaDigits(svc.duration_mins)} دقیقه ·{' '}
                        <span className="text-primary tabular-nums">{formatToman(svc.price)}</span>
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteService(svc.id)}
                          className="min-h-[36px] px-3 rounded-lg border border-error/40 text-error font-label text-label-sm"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-title text-title-md text-pearl">برنامه ساعات کاری هفتگی</h3>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveWorkingHours()}
                        className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                      >
                        ذخیره ساعات کاری
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    {hoursDraft.map((row, idx) => (
                      <div
                        key={row.weekday}
                        className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center p-2 rounded-lg bg-surface-container border border-outline-variant/60"
                      >
                        <span className="font-label text-label-md text-pearl">{WEEKDAYS_FA[row.weekday]}</span>
                        <label className="inline-flex items-center gap-1.5 text-label-sm text-on-surface-variant cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={row.isClosed}
                            onChange={(e) => {
                              const next = [...hoursDraft];
                              next[idx] = { ...row, isClosed: e.target.checked };
                              setHoursDraft(next);
                            }}
                            className="accent-[#EF6A75]"
                          />
                          <span>تعطیل</span>
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          disabled={!canEdit || row.isClosed}
                          value={row.openTime}
                          onChange={(e) => {
                            const next = [...hoursDraft];
                            next[idx] = { ...row, openTime: e.target.value };
                            setHoursDraft(next);
                          }}
                          className="min-h-[38px] px-2 text-center bg-surface-container-low border border-outline-variant rounded-lg text-pearl tabular-nums disabled:opacity-40"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          disabled={!canEdit || row.isClosed}
                          value={row.closeTime}
                          onChange={(e) => {
                            const next = [...hoursDraft];
                            next[idx] = { ...row, closeTime: e.target.value };
                            setHoursDraft(next);
                          }}
                          className="min-h-[38px] px-2 text-center bg-surface-container-low border border-outline-variant rounded-lg text-pearl tabular-nums disabled:opacity-40"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'slots' && detail && (
              <div className="flex flex-col gap-4">
                {detail.barbers.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#F4B860]/10 border border-[#F4B860]/40 text-[#F4B860] font-body text-body-sm flex items-center justify-between flex-wrap gap-3">
                    <span>
                      هنوز آرایشگری برای این سالن ثبت نشده است. برای فعال‌سازی نوبت‌دهی آنلاین ابتدا حداقل یک آرایشگر اضافه کنید.
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab('barbers')}
                      className="min-h-[36px] px-4 rounded-lg bg-[#F4B860] text-[#140f04] font-label text-label-sm"
                    >
                      افزودن آرایشگر
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleBulkGenerateSlots}
                    className="bg-surface-container-low border border-primary/35 rounded-xl p-4 flex flex-col gap-3"
                  >
                    <div>
                      <h3 className="font-title text-title-md text-pearl">
                        ساخت گروهی بازه‌های زمانی رزرو آنلاین
                      </h3>
                      <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                        با یک کلیک برای روزهای آینده بر اساس ساعت کاری سالن (به وقت ایران)، بازه‌های آزاد رزرو تولید کنید.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <select
                        value={slotBarberId || detail.barbers[0]?.id || ''}
                        onChange={(e) => setSlotBarberId(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl col-span-2 sm:col-span-1"
                      >
                        {detail.barbers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={slotDaysAhead}
                        onChange={(e) => setSlotDaysAhead(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                      >
                        <option value="3">۳ روز آینده</option>
                        <option value="5">۵ روز آینده</option>
                        <option value="7">۷ روز آینده</option>
                        <option value="14">۱۴ روز آینده</option>
                      </select>
                      <input
                        type="text"
                        dir="ltr"
                        value={slotStartTime}
                        onChange={(e) => setSlotStartTime(e.target.value)}
                        placeholder="10:00"
                        className="min-h-[42px] px-3 text-center bg-surface-container border border-outline-variant rounded-lg text-pearl tabular-nums"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={slotEndTime}
                        onChange={(e) => setSlotEndTime(e.target.value)}
                        placeholder="20:00"
                        className="min-h-[42px] px-3 text-center bg-surface-container border border-outline-variant rounded-lg text-pearl tabular-nums"
                      />
                      <select
                        value={slotDurationMins}
                        onChange={(e) => setSlotDurationMins(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-lg text-pearl"
                      >
                        <option value="30">هر ۳۰ دقیقه</option>
                        <option value="45">هر ۴۵ دقیقه</option>
                        <option value="60">هر ۶۰ دقیقه</option>
                        <option value="90">هر ۹۰ دقیقه</option>
                      </select>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                      >
                        {busy ? 'در حال تولید...' : 'ایجاد خودکار بازه‌های آزاد'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-title text-title-sm text-pearl">
                      بازه‌های آینده ({toFaDigits(slots.length)})
                    </h4>
                    <button
                      type="button"
                      disabled={loadingSlots}
                      onClick={() => void loadSlots()}
                      className="min-h-[34px] px-3 rounded-lg bg-surface-container-low border border-outline-variant text-pearl font-label text-label-sm"
                    >
                      به‌روزرسانی
                    </button>
                  </div>
                  {loadingSlots ? (
                    <p className="font-body text-body-sm text-on-surface-variant py-3">
                      در حال دریافت بازه‌های نوبت‌دهی...
                    </p>
                  ) : slots.length === 0 ? (
                    <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant text-center text-on-surface-variant font-body text-body-sm">
                      هنوز بازه زمانی آزادی برای این سالن ایجاد نشده است.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pl-1">
                      {slots.map((sl) => (
                        <div
                          key={sl.id}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-label text-label-sm text-pearl tabular-nums truncate">
                              {formatJalaliDateTime(sl.start_at)}
                            </p>
                            <p className="font-body text-[11px] text-on-surface-variant truncate">
                              {sl.barber_name} ·{' '}
                              {sl.status === 'available'
                                ? 'آزاد'
                                : sl.status === 'booked'
                                  ? 'رزروشده'
                                  : sl.status === 'held'
                                    ? 'در حال رزرو'
                                    : 'مسدود'}
                            </p>
                          </div>
                          {sl.status !== 'booked' && sl.status !== 'held' && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleToggleSlotStatus(
                                    sl.id,
                                    sl.status === 'blocked' ? 'available' : 'blocked'
                                  )
                                }
                                className="min-h-[30px] px-2 rounded-lg bg-surface-container border border-outline-variant text-[11px] text-pearl"
                              >
                                {sl.status === 'blocked' ? 'باز کردن' : 'مسدود'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteSlot(sl.id)}
                                className="min-h-[30px] px-2 rounded-lg bg-error/10 border border-error/30 text-[11px] text-error"
                              >
                                حذف
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'claim' && canEdit && (
              <div className="flex flex-col gap-4">
                <div className="rounded-xl bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3">
                  <div>
                    <h3 className="font-title text-title-md text-pearl">صدور کد اختصاصی واگذاری آرایشگاه</h3>
                    <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                      با صدور کد جدید، کدهای قبلی استفاده‌نشده به‌طور خودکار ابطال می‌شوند. پس از استفاده، کد دیگر اعتبار ندارد و مالک وارد پنل تکمیل سالن می‌شود.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="tel" name="tel" autoComplete="tel" inputMode="tel"
                      dir="ltr"
                      value={claimTargetPhone}
                      onChange={(e) => setClaimTargetPhone(e.target.value)}
                      placeholder="موبایل صاحب سالن (اختیاری)"
                      className="min-h-[42px] px-3 text-right rounded-xl bg-surface-container border border-outline-variant text-pearl tabular-nums"
                    />
                    <input
                      type="text"
                      value={claimRecipientNote}
                      onChange={(e) => setClaimRecipientNote(e.target.value)}
                      placeholder="یادداشت گیرنده (اختیاری)"
                      className="min-h-[42px] px-3 rounded-xl bg-surface-container border border-outline-variant text-pearl"
                    />
                    <select
                      value={claimExpiryDays}
                      onChange={(e) => setClaimExpiryDays(e.target.value)}
                      className="min-h-[42px] px-3 rounded-xl bg-surface-container border border-outline-variant text-pearl"
                    >
                      <option value="7">اعتبار ۷ روزه</option>
                      <option value="14">اعتبار ۱۴ روزه</option>
                      <option value="30">اعتبار ۳۰ روزه</option>
                      <option value="90">اعتبار ۹۰ روزه</option>
                    </select>
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setErr('');
                        try {
                          const res = await apiFetch<{ claimInvite: ClaimInviteData }>(
                            `/api/v1/admin/salons/${encodeURIComponent(salonId)}/claim-code`,
                            {
                              method: 'POST',
                              body: JSON.stringify({
                                targetPhone: claimTargetPhone.trim(),
                                recipientNote: claimRecipientNote.trim(),
                                expiresInDays: Number(claimExpiryDays) || 14,
                              }),
                            }
                          );
                          setFreshInvite(res.claimInvite);
                          setClaimTargetPhone('');
                          setClaimRecipientNote('');
                          const list = await apiFetch<{ claimCodes: typeof claimCodes }>(
                            `/api/v1/admin/salons/${encodeURIComponent(salonId)}/claim-codes`
                          );
                          setClaimCodes(list.claimCodes || []);
                          onChanged('کد اختصاصی جدید صادر شد.');
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : 'صدور کد جدید ناموفق بود.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                    >
                      {busy ? 'در حال صدور...' : 'ساخت کد یک‌بارمصرف جدید'}
                    </button>
                  </div>
                </div>

                {freshInvite && (
                  <AdminSalonClaimInviteCard
                    salonName={String(detail?.salon?.name || 'آرایشگاه')}
                    invite={freshInvite}
                  />
                )}

                <div className="flex flex-col gap-2">
                  <h4 className="font-title text-title-sm text-pearl">سابقه کدهای صادرشده</h4>
                  {loadingClaimCodes ? (
                    <div className="text-on-surface-variant font-body text-body-sm py-3">
                      در حال دریافت سابقه...
                    </div>
                  ) : claimCodes.length === 0 ? (
                    <div className="rounded-xl bg-surface-container-low border border-outline-variant p-4 text-center text-on-surface-variant font-body text-body-sm">
                      هنوز کدی برای این آرایشگاه صادر نشده است.
                    </div>
                  ) : (
                    claimCodes.map((cc) => (
                      <div
                        key={cc.id}
                        className="rounded-xl bg-surface-container-low border border-outline-variant p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span dir="ltr" className="font-label text-label-md text-pearl tabular-nums">
                              {cc.code_hint}
                            </span>
                            <span
                              className={`font-label text-label-sm ${
                                cc.status === 'active'
                                  ? 'text-primary'
                                  : cc.status === 'claimed'
                                    ? 'text-[#32C48D]'
                                    : cc.status === 'expired'
                                      ? 'text-[#F4B860]'
                                      : 'text-on-surface-variant'
                              }`}
                            >
                              {cc.status === 'active'
                                ? 'فعال'
                                : cc.status === 'claimed'
                                  ? 'تحویل‌داده‌شده'
                                  : cc.status === 'expired'
                                    ? 'منقضی‌شده'
                                    : 'ابطال‌شده'}
                            </span>
                          </div>
                          <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                            اعتبار تا: {formatJalaliDateTime(cc.expires_at)}
                            {cc.target_phone_masked ? ` · قفل شماره: ${cc.target_phone_masked}` : ''}
                            {cc.recipient_note ? ` · ${cc.recipient_note}` : ''}
                          </span>
                          {cc.claimed_by_name && (
                            <span className="font-label text-label-sm text-[#32C48D]">
                              فعال‌شده توسط: {cc.claimed_by_name}
                              {cc.claimed_by_phone ? ` (${cc.claimed_by_phone})` : ''}
                              {cc.claimed_at ? ` · ${formatJalaliDateTime(cc.claimed_at)}` : ''}
                            </span>
                          )}
                        </div>
                        {cc.status === 'active' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setErr('');
                              try {
                                await apiFetch(
                                  `/api/v1/admin/salons/${encodeURIComponent(salonId)}/claim-codes/${encodeURIComponent(cc.id)}`,
                                  { method: 'DELETE' }
                                );
                                setClaimCodes((prev) =>
                                  prev.map((row) =>
                                    row.id === cc.id ? { ...row, status: 'revoked' } : row
                                  )
                                );
                                onChanged('کد اختصاصی با موفقیت ابطال شد.');
                              } catch (e) {
                                setErr(e instanceof Error ? e.message : 'ابطال کد ناموفق بود.');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="min-h-[36px] px-3 rounded-xl bg-error/10 border border-error/40 text-error font-label text-label-sm shrink-0 hover:bg-error/20"
                          >
                            ابطال کد
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
