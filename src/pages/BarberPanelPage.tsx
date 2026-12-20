import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MediaUploader } from '../components/MediaUploader';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, STORE_CATEGORIES, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  formatJalaliTime,
  type BarberDashboardPayload,
} from '../lib/api';
import {
  PANEL_IDENTITY_META,
  PanelIdentityBanner,
  PanelSwitcherBar,
} from '../components/dashboard/PanelIdentityBanner';
import { classifyBarberCategory } from '../lib/barberCategories';
import { PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

type PanelTab =
  | 'appointments'
  | 'slots'
  | 'team'
  | 'services'
  | 'products'
  | 'orders'
  | 'reviews'
  | 'analytics'
  | 'profile'
  | 'verification';

interface TabItem {
  id: PanelTab;
  label: string;
  mobileLabel: string;
  icon: string;
  managerOnly?: boolean;
}

const ALL_TABS: TabItem[] = [
  { id: 'appointments', label: 'نوبت‌ها و درخواست‌ها', mobileLabel: 'نوبت‌ها', icon: 'calendar_today' },
  { id: 'slots', label: 'زمان‌بندی و بازه‌های آزاد', mobileLabel: 'بازه‌ها', icon: 'schedule' },
  { id: 'team', label: 'تیم و آرایشگران', mobileLabel: 'آرایشگران', icon: 'group', managerOnly: true },
  { id: 'services', label: 'مدیریت خدمات و قیمت', mobileLabel: 'خدمات', icon: 'content_cut', managerOnly: true },
  { id: 'products', label: 'مدیریت کالاها', mobileLabel: 'کالاها', icon: 'inventory_2', managerOnly: true },
  { id: 'orders', label: 'سفارش‌های فروشگاه', mobileLabel: 'سفارش‌ها', icon: 'local_shipping', managerOnly: true },
  { id: 'reviews', label: 'نظرات و شکایات', mobileLabel: 'نظرات', icon: 'star' },
  { id: 'analytics', label: 'آمار و گزارش', mobileLabel: 'آمار', icon: 'bar_chart' },
  { id: 'profile', label: 'پروفایل، تصاویر و ساعت کاری', mobileLabel: 'پروفایل', icon: 'storefront', managerOnly: true },
  { id: 'verification', label: 'وضعیت تأیید مرکز', mobileLabel: 'تأیید', icon: 'verified_user', managerOnly: true },
];

const WEEKDAYS_FA = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
];

const ORDER_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
};

const APPT_STATUS_FA: Record<string, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  upcoming: 'پیش‌رو',
  completed: 'انجام‌شده',
  rejected: 'ردشده',
  canceled: 'لغوشده',
};

interface EditableProductDraft {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: string;
  discountPrice: string;
  stockQty: string;
  description: string;
  isActive: boolean;
  coverUrl?: string;
}

interface WorkingHourDraft {
  weekday: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

export default function BarberPanelPage() {
  const { authUser, siteSettings, refreshBootstrap, logout } = useApp();
  const navigate = useNavigate();

  const [selectedSalonId, setSelectedSalonId] = useState<string>('');
  const [data, setData] = useState<BarberDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PanelTab>('appointments');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Services drafts + new service form
  const [serviceDrafts, setServiceDrafts] = useState<Record<string, { name: string; mins: string; price: string }>>({});
  const [newSvcName, setNewSvcName] = useState('');
  const [newSvcMins, setNewSvcMins] = useState('45');
  const [newSvcPrice, setNewSvcPrice] = useState('250000');
  const [addingService, setAddingService] = useState(false);

  // Team management
  const [userSearchQ, setUserSearchQ] = useState('');
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [foundUsers, setFoundUsers] = useState<{ id: string; full_name: string; phone: string | null; email: string | null }[]>([]);
  const [pickedUserId, setPickedUserId] = useState('');
  const [newBarberName, setNewBarberName] = useState('');
  const [newBarberSpecialty, setNewBarberSpecialty] = useState('اصلاح کلاسیک و فید تخصصی');
  const [newBarberExp, setNewBarberExp] = useState('4');
  const [newMemberRole, setNewMemberRole] = useState<'barber' | 'salon_manager'>('barber');
  const [savingBarber, setSavingBarber] = useState(false);
  const [teamQuery, setTeamQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState<'all' | 'manager' | 'linked' | 'manual'>('all');

  // Slot creation state
  const [slotBarberId, setSlotBarberId] = useState('');
  const [slotDate, setSlotDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [slotTime, setSlotTime] = useState('17:00');
  const [slotDuration, setSlotDuration] = useState(45);
  const [creatingSlot, setCreatingSlot] = useState(false);

  // Add / Edit Product modal state
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdDiscountPrice, setNewProdDiscountPrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('10');
  const [newProdCategory, setNewProdCategory] = useState(STORE_CATEGORIES[1].id);
  const [newProdDesc, setNewProdDesc] = useState('');
  const [editProd, setEditProd] = useState<EditableProductDraft | null>(null);

  // Orders drafts (tracking code + rejection reason)
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Review replies
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Profile + working hours form state
  const [profName, setProfName] = useState('');
  const [profShortLabel, setProfShortLabel] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profDesc, setProfDesc] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profHours, setProfHours] = useState('');
  const [profInsta, setProfInsta] = useState('');
  const [profTg, setProfTg] = useState('');
  const [profOpen, setProfOpen] = useState(true);
  const [workingHoursDraft, setWorkingHoursDraft] = useState<WorkingHourDraft[]>(() =>
    WEEKDAYS_FA.map((_, idx) => ({
      weekday: idx,
      openTime: '09:00',
      closeTime: '21:00',
      isClosed: idx === 6,
    }))
  );

  // Per-action double-submit guards
  const [busyApptId, setBusyApptId] = useState<string | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [busyBarberId, setBusyBarberId] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingHours, setSavingHours] = useState(false);

  const isManager = data?.membershipRole?.isManager !== false;

  const visibleTabs = useMemo(
    () => ALL_TABS.filter((t) => !t.managerOnly || isManager),
    [isManager]
  );

  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab('appointments');
    }
  }, [visibleTabs, activeTab]);

  useEffect(() => {
    if (!addProdOpen && !editProd && !mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddProdOpen(false);
        setEditProd(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addProdOpen, editProd, mobileMenuOpen]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const withSalonQs = useCallback(
    (path: string) => {
      const targetId = selectedSalonId || String(data?.salon?.id ?? '');
      if (!targetId) return path;
      const sep = path.includes('?') ? '&' : '?';
      return `${path}${sep}salonId=${encodeURIComponent(targetId)}`;
    },
    [selectedSalonId, data?.salon?.id]
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = selectedSalonId ? `?salonId=${encodeURIComponent(selectedSalonId)}` : '';
      const res = await apiFetch<BarberDashboardPayload>(`/api/v1/barber/dashboard${qs}`);
      setData(res);
      const currentId = String(res.salon?.id || '');
      if (!selectedSalonId && currentId) {
        setSelectedSalonId(currentId);
      }
      setServiceDrafts(
        Object.fromEntries(
          res.services.map((s) => [
            s.id,
            { name: s.name, mins: String(s.duration_mins), price: String(s.price) },
          ])
        )
      );
      if (res.barbers.length > 0) {
        const ownBarber = res.membershipRole?.barberProfileId;
        setSlotBarberId((prev) => {
          if (ownBarber && !res.membershipRole?.isManager) return ownBarber;
          if (prev && res.barbers.some((b) => b.id === prev)) return prev;
          return res.barbers[0].id;
        });
      }
      setProfName(String(res.salon?.name || ''));
      setProfShortLabel(String(res.salon?.short_label || ''));
      setProfAddress(String(res.salon?.address || ''));
      setProfDesc(String(res.salon?.description || ''));
      setProfPhone(String(res.salon?.phone || ''));
      setProfHours(String(res.salon?.hours_label || ''));
      setProfInsta(String(res.salon?.instagram_handle || ''));
      setProfTg(String(res.salon?.telegram_handle || ''));
      setProfOpen(Number(res.salon?.is_open) === 1);

      const whMap = new Map(res.workingHours.map((w) => [w.weekday, w]));
      setWorkingHoursDraft(
        WEEKDAYS_FA.map((_, idx) => {
          const row = whMap.get(idx);
          return {
            weekday: idx,
            openTime: row?.open_time || '09:00',
            closeTime: row?.close_time || '21:00',
            isClosed: row ? Number(row.is_closed) === 1 : idx === 6,
          };
        })
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات پنل سالن');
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
      await apiFetch(withSalonQs(`/api/v1/barber/appointments/${id}/status`), {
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
      await apiFetch(withSalonQs('/api/v1/barber/slots'), {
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
      await apiFetch(withSalonQs(`/api/v1/barber/slots/${slotId}`), {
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

  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userSearchQ.trim().length < 2) return;
    setSearchingUsers(true);
    try {
      const res = await apiFetch<{
        users: { id: string; full_name: string; phone: string | null; email: string | null }[];
      }>(withSalonQs(`/api/v1/barber/team/users-search?q=${encodeURIComponent(userSearchQ.trim())}`));
      setFoundUsers(res.users);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'جست‌وجوی کاربر ناموفق بود.');
    } finally {
      setSearchingUsers(false);
    }
  };

  const handleAddBarber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBarber) return;
    if (!pickedUserId && newBarberName.trim().length < 2) {
      setErrorMsg('لطفاً یک کاربر ثبت‌نام‌شده را انتخاب کنید یا نام آرایشگر را بنویسید.');
      return;
    }
    setSavingBarber(true);
    setErrorMsg(null);
    try {
      await apiFetch(withSalonQs('/api/v1/barber/team/barbers'), {
        method: 'POST',
        body: JSON.stringify({
          userId: pickedUserId || undefined,
          name: newBarberName.trim() || undefined,
          specialty: newBarberSpecialty.trim(),
          experienceYears: parseInt(newBarberExp, 10) || 3,
          role: newMemberRole,
        }),
      });
      setPickedUserId('');
      setNewBarberName('');
      setFoundUsers([]);
      setUserSearchQ('');
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('عضو جدید به تیم سالن اضافه شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'افزودن آرایشگر ناموفق بود.');
    } finally {
      setSavingBarber(false);
    }
  };

  const handleRemoveBarber = async (memberId: string) => {
    if (busyBarberId === memberId) return;
    setBusyBarberId(memberId);
    try {
      await apiFetch(withSalonQs(`/api/v1/barber/team/barbers/${memberId}`), { method: 'DELETE' });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('آرایشگر از فهرست فعال سالن حذف شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف آرایشگر ناموفق بود.');
    } finally {
      setBusyBarberId(null);
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingService || newSvcName.trim().length < 2) return;
    setAddingService(true);
    try {
      await apiFetch(withSalonQs('/api/v1/barber/services'), {
        method: 'POST',
        body: JSON.stringify({
          name: newSvcName.trim(),
          durationMins: parseInt(newSvcMins, 10) || 45,
          price: parseInt(newSvcPrice, 10) || 0,
        }),
      });
      setNewSvcName('');
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('خدمت جدید با موفقیت اضافه شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت خدمت ناموفق بود.');
    } finally {
      setAddingService(false);
    }
  };

  const handleSaveService = async (id: string) => {
    if (busyServiceId === id) return;
    const draft = serviceDrafts[id];
    if (!draft) return;
    setBusyServiceId(id);
    try {
      await apiFetch(withSalonQs(`/api/v1/barber/services/${id}`), {
        method: 'PUT',
        body: JSON.stringify({
          name: draft.name.trim(),
          durationMins: Math.max(5, parseInt(draft.mins, 10) || 30),
          price: Math.max(0, parseInt(draft.price, 10) || 0),
        }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('تعرفه خدمت ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره خدمت ناموفق بود.');
    } finally {
      setBusyServiceId(null);
    }
  };

  const handleDeleteService = async (id: string) => {
    if (busyServiceId === id) return;
    setBusyServiceId(id);
    try {
      await apiFetch(withSalonQs(`/api/v1/barber/services/${id}`), { method: 'DELETE' });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('خدمت حذف شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف خدمت ناموفق بود.');
    } finally {
      setBusyServiceId(null);
    }
  };

  const handleAddProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProduct) return;
    const cleanName = newProdName.trim();
    const numericPrice = parseInt(newProdPrice.replace(/[^\d]/g, ''), 10) || 0;
    const numericDiscount = parseInt(newProdDiscountPrice.replace(/[^\d]/g, ''), 10) || 0;
    const stockQty = parseInt(newProdStock, 10) || 10;
    if (!cleanName || numericPrice < 10_000) return;

    setSavingProduct(true);
    try {
      await apiFetch(withSalonQs('/api/v1/barber/products'), {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          sku: newProdSku.trim() || undefined,
          price: numericPrice,
          discountPrice: numericDiscount > 0 && numericDiscount < numericPrice ? numericDiscount : undefined,
          category: newProdCategory,
          stockQty,
          description: newProdDesc.trim() || undefined,
        }),
      });
      setNewProdName('');
      setNewProdSku('');
      setNewProdPrice('');
      setNewProdDiscountPrice('');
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

  const handleUpdateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProd || savingProduct) return;
    const numericPrice = parseInt(editProd.price.replace(/[^\d]/g, ''), 10) || 10_000;
    const numericDiscount = parseInt(editProd.discountPrice.replace(/[^\d]/g, ''), 10) || 0;
    setSavingProduct(true);
    try {
      await apiFetch(withSalonQs(`/api/v1/barber/products/${editProd.id}`), {
        method: 'PATCH',
        body: JSON.stringify({
          name: editProd.name.trim(),
          sku: editProd.sku.trim(),
          category: editProd.category,
          price: numericPrice,
          discountPrice: numericDiscount > 0 && numericDiscount < numericPrice ? numericDiscount : null,
          stockQty: Math.max(0, parseInt(editProd.stockQty, 10) || 0),
          description: editProd.description.trim(),
          isActive: editProd.isActive,
        }),
      });
      setEditProd(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('مشخصات کالا ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ویرایش کالا ناموفق بود.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (prodId: string) => {
    setSavingProduct(true);
    try {
      await apiFetch(withSalonQs(`/api/v1/barber/products/${prodId}`), { method: 'DELETE' });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('کالا از فروشگاه سالن حذف شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف کالا ناموفق بود.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleOrderStatus = async (
    orderId: string,
    status: string,
    trackingNote: string,
    trackingCodePost?: string,
    rejectionReason?: string
  ) => {
    if (busyOrderId === orderId) return;
    setBusyOrderId(orderId);
    setErrorMsg(null);
    try {
      await apiFetch(withSalonQs(`/api/v1/barber/orders/${orderId}/status`), {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          trackingNote,
          trackingCodePost: trackingCodePost || undefined,
          rejectionReason: rejectionReason || undefined,
        }),
      });
      setCancelOrderId(null);
      setCancelReason('');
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
      await apiFetch(withSalonQs(`/api/v1/barber/reviews/${reviewId}/reply`), {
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
      await apiFetch(withSalonQs('/api/v1/barber/profile'), {
        method: 'PUT',
        body: JSON.stringify({
          name: profName.trim(),
          shortLabel: profShortLabel.trim() || undefined,
          address: profAddress.trim(),
          description: profDesc.trim(),
          phone: profPhone.trim(),
          hoursLabel: profHours.trim(),
          instagramHandle: profInsta.trim(),
          telegramHandle: profTg.trim(),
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

  const handleSaveWorkingHours = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingHours) return;
    setSavingHours(true);
    try {
      await apiFetch(withSalonQs('/api/v1/barber/working-hours'), {
        method: 'PUT',
        body: JSON.stringify({ days: workingHoursDraft }),
      });
      await loadDashboard();
      showToast('ساعات کاری هفتگی سالن ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره ساعات کاری ناموفق بود.');
    } finally {
      setSavingHours(false);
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

  const salonId = String(data?.salon?.id || '');
  const salonName = String(data?.salon?.name || 'پنل سالن');
  const salonSlug = String(data?.salon?.slug || salonId);
  const salonLogoUrl = String(data?.salon?.logo_image_key || '');
  const salonCoverUrl = String(data?.salon?.cover_image_key || '');
  const isVerified = Number(data?.salon?.is_verified) === 1;
  const isArchived = Number(data?.salon?.is_archived) === 1;
  const accessibleSalons = data?.accessibleSalons ?? [];
  const quickMobileTabs = visibleTabs.slice(0, 4);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-24 lg:pb-0 overflow-x-hidden">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 w-full bg-surface/92 backdrop-blur-md border-b border-[#32c48d]/35">
        <div className={`h-1 w-full ${PANEL_IDENTITY_META.barber.accentBarClass}`} aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-3 sm:px-gutter-md md:px-gutter-lg h-[68px] flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2 font-title text-title-md text-pearl shrink-0">
              <SafeImage
                src={salonLogoUrl || resolveSiteLogo(siteSettings)}
                alt={`لوگوی ${salonName}`}
                className="w-9 h-9 rounded-full object-cover border-2 border-[#32c48d]/70 shrink-0"
              />
              <span className="hidden sm:inline">آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline hidden sm:inline">|</span>
            <div className="min-w-0 flex flex-col">
              <span className="font-title text-title-sm text-[#6ee7b7] inline-flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-[#32c48d] shrink-0" aria-hidden="true" />
                <span>پنل آرایشگاه: {salonName}</span>
              </span>
              <span className="font-label text-[11px] text-on-surface-variant truncate">
                {isManager ? 'مدیریت کامل سالن' : 'دسترسی آرایشگر'}
                {isArchived ? ' • بایگانی‌شده' : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 overflow-x-auto">
            {accessibleSalons.length > 1 && (
              <select
                value={selectedSalonId || salonId}
                onChange={(e) => setSelectedSalonId(e.target.value)}
                aria-label="انتخاب سالن فعال"
                className="min-h-[38px] max-w-[150px] sm:max-w-[200px] px-2.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm truncate"
              >
                {accessibleSalons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.isArchived ? ' (بایگانی)' : ''}
                  </option>
                ))}
              </select>
            )}
            {(authUser?.role === 'owner' || authUser?.role === 'admin') && (
              <PanelSwitcherBar
                currentPanel="barber"
                items={[
                  ...(authUser?.role === 'owner'
                    ? [{ kind: 'owner' as const, to: PORTAL_ROUTES.owner, label: 'کنسول مالک' }]
                    : []),
                  { kind: 'admin', to: PORTAL_ROUTES.admin, label: 'پنل عملیات' },
                  { kind: 'barber', to: PORTAL_ROUTES.barber, label: 'پنل آرایشگاه' },
                ]}
              />
            )}
            {isVerified && <VerifiedBadge className="hidden xl:inline-flex" />}
            <Link
              to="/"
              className="min-h-[38px] px-3 sm:px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hidden md:inline-flex items-center hover:border-[#32c48d]"
            >
              سایت
            </Link>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error"
            >
              خروج
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-5 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-1.5 bg-surface-container-low border border-outline-variant rounded-xl p-3 sticky top-24">
          <div className="px-3 py-2.5 border-b border-outline-variant mb-1 flex items-center gap-2.5">
            <SafeImage
              src={salonLogoUrl || resolveSiteLogo(siteSettings)}
              alt={salonName}
              className="w-9 h-9 rounded-full object-cover border border-primary/50 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-title text-title-md text-pearl truncate">{salonName}</p>
              <p className="font-label text-label-sm text-primary truncate">
                {isManager ? 'پنل مدیر و مالک سالن' : 'پنل کاری آرایشگر'}
              </p>
            </div>
          </div>
          {visibleTabs.map((tab) => {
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
          <PanelIdentityBanner
            kind="barber"
            actorName={salonName}
            customSubtitle={
              isManager
                ? 'مدیریت کامل تیم، خدمات، ساعات کاری، نوبت‌ها و محصولات همین آرایشگاه'
                : 'مشاهده و مدیریت نوبت‌ها و برنامه کاری اختصاصی شما در این آرایشگاه'
            }
          />
          {isArchived && (
            <StatusAlert
              variant="warning"
              message="این آرایشگاه هم‌اکنون در حالت بایگانی قرار دارد و در فهرست عمومی نمایش داده نمی‌شود؛ سوابق نوبت‌ها و سفارش‌ها همچنان در دسترس است."
            />
          )}

          {notice && (
            <StatusAlert variant="success" message={notice} onDismiss={() => setNotice(null)} />
          )}
          {errorMsg && (
            <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
          )}

          {loading && !data ? (
            <div className="h-72 rounded-xl bg-surface-container border border-outline-variant animate-pulse" />
          ) : data ? (
            <>
              {/* Guided Onboarding Checklist for Salon Owners / Managers */}
              {isManager && (() => {
                const salonRec = data.salon || {};
                const hasLogoOrCover = Boolean(
                  String(salonRec.logo_image_key || '').trim() ||
                    String(salonRec.cover_image_key || '').trim()
                );
                const hasContactAndDesc = Boolean(
                  String(salonRec.phone || '').trim() &&
                    String(salonRec.description || '').trim().length >= 10
                );
                const hasBarbers = (data.barbers?.length ?? 0) >= 1;
                const hasServices = (data.services?.length ?? 0) >= 2;
                const hasSlots = (data.slots?.length ?? 0) >= 1;

                const steps: { id: string; label: string; done: boolean; tab: PanelTab }[] = [
                  { id: 'media', label: 'بارگذاری لوگو یا عکس سالن', done: hasLogoOrCover, tab: 'profile' },
                  { id: 'desc', label: 'تکمیل تلفن و توضیحات معرفی', done: hasContactAndDesc, tab: 'profile' },
                  { id: 'barbers', label: 'ثبت آرایشگران و اعضای تیم', done: hasBarbers, tab: 'team' },
                  { id: 'services', label: 'تعریف خدمات و تعرفه‌ها', done: hasServices, tab: 'services' },
                  { id: 'slots', label: 'باز کردن بازه‌های زمانی رزرو', done: hasSlots, tab: 'slots' },
                ];
                const completed = steps.filter((s) => s.done).length;
                if (completed === steps.length) return null;
                const pct = Math.round((completed / steps.length) * 100);
                return (
                  <section className="bg-surface-container border border-primary/40 rounded-xl p-4 sm:p-5 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-title text-title-md text-pearl">
                          چک‌لیست تکمیل و آماده‌سازی آرایشگاه
                        </h2>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          با تکمیل این مراحل، صفحه سالن شما حرفه‌ای‌تر دیده می‌شود و مشتریان راحت‌تر نوبت می‌گیرند.
                        </p>
                      </div>
                      <span className="font-label text-label-md text-primary tabular-nums">
                        {toFaDigits(completed)} از {toFaDigits(steps.length)} ({toFaDigits(pct)}٪)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-surface-container-low overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {steps.map((step) => (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => setActiveTab(step.tab)}
                          className={`min-h-[42px] px-3 rounded-xl border font-label text-label-sm flex items-center gap-2 text-right transition-colors ${
                            step.done
                              ? 'bg-primary/10 border-primary/35 text-primary'
                              : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                          }`}
                        >
                          <span className="material-symbols-outlined text-title-sm shrink-0" aria-hidden="true">
                            {step.done ? 'check_circle' : 'radio_button_unchecked'}
                          </span>
                          <span className="truncate">{step.label}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })()}

              {/* Regular barber self-avatar quick uploader when not manager */}
              {!isManager && data.membershipRole?.barberProfileId && activeTab === 'appointments' && (
                <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                  <MediaUploader
                    entityType="barber_avatar"
                    entityId={data.membershipRole.barberProfileId}
                    label="تصویر پروفایل آرایشگر"
                    helperText="فرمت‌های مجاز: JPG، PNG، WebP"
                    onUploaded={() => void loadDashboard()}
                  />
                </div>
              )}

              {/* 1. Appointments & Requests */}
              {activeTab === 'appointments' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h1 className="font-headline text-headline-md text-pearl">
                      نوبت‌ها و درخواست‌های رزرو
                    </h1>
                    <span className="font-label text-label-sm text-primary tabular-nums">
                      {toFaDigits(data.appointments.length)} نوبت · {toFaDigits(stats.pendingAppts)} در انتظار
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
                            <div className="min-w-0">
                              <h2 className="font-title text-title-md text-pearl truncate">{req.customer_name}</h2>
                              <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                                {req.booking_code} · {req.customer_phone}
                              </span>
                            </div>
                            <span className="font-label text-label-sm text-primary shrink-0">
                              {APPT_STATUS_FA[req.status] ?? 'پیش‌رو'}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                            {req.services_text} · {formatJalaliDateTime(req.start_at)}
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
                                  className="flex-1 min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  {busyApptId === req.id ? '...' : 'تأیید نوبت'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyApptId === req.id}
                                  onClick={() => void handleApptStatus(req.id, 'rejected')}
                                  className="flex-1 min-h-[44px] rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm disabled:opacity-60"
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
                                  className="flex-1 min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                                >
                                  {busyApptId === req.id ? '...' : 'ثبت انجام نوبت'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyApptId === req.id}
                                  onClick={() => void handleApptStatus(req.id, 'canceled')}
                                  className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm disabled:opacity-60"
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
                        disabled={!isManager && Boolean(data.membershipRole?.barberProfileId)}
                        className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface disabled:opacity-70"
                      >
                        {data.barbers.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-label-sm text-on-surface-variant">تاریخ</label>
                      <input
                        type="date"
                        dir="ltr"
                        required
                        value={slotDate}
                        onChange={(e) => setSlotDate(e.target.value)}
                        className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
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
                        className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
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
                        className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={creatingSlot}
                      className="min-h-[44px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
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
                            {slot.barber_name} · تا {formatJalaliTime(slot.end_at)}
                          </p>
                        </div>
                        {slot.status === 'booked' || slot.status === 'held' ? (
                          <span className="font-label text-label-sm text-primary">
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
                            className={`min-h-[44px] px-3 rounded-full border font-label text-label-sm disabled:opacity-60 ${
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

              {/* 3. Team & Barbers (Manager Only) */}
              {activeTab === 'team' && isManager && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">مدیریت آرایشگران و اعضای سالن</h2>

                  <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-4">
                    <form onSubmit={handleSearchUsers} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="جست‌وجوی کاربر ثبت‌نام‌شده با موبایل، ایمیل یا نام..."
                        value={userSearchQ}
                        onChange={(e) => setUserSearchQ(e.target.value)}
                        className="flex-1 min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                      <button
                        type="submit"
                        disabled={searchingUsers}
                        className="min-h-[44px] px-5 rounded-full bg-surface-container-high border border-outline text-pearl font-label text-label-sm hover:border-primary"
                      >
                        {searchingUsers ? 'در حال جست‌وجو...' : 'جست‌وجوی کاربر'}
                      </button>
                    </form>

                    {foundUsers.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <p className="font-label text-label-sm text-primary">نتایج یافت‌شده (برای اتصال انتخاب کنید):</p>
                        <div className="flex flex-wrap gap-2">
                          {foundUsers.map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => {
                                setPickedUserId(u.id);
                                setNewBarberName(u.full_name);
                              }}
                              className={`min-h-[40px] px-3.5 rounded-full border font-label text-label-sm ${
                                pickedUserId === u.id
                                  ? 'bg-primary text-on-primary border-primary'
                                  : 'bg-surface-container-low border-outline-variant text-pearl'
                              }`}
                            >
                              {u.full_name} · {u.phone || u.email}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleAddBarber} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                      <div className="flex flex-col gap-1">
                        <label className="font-label text-label-sm text-on-surface-variant">
                          نام نمایشی آرایشگر
                        </label>
                        <input
                          type="text"
                          value={newBarberName}
                          onChange={(e) => setNewBarberName(e.target.value)}
                          placeholder="مثلاً علیرضا رضایی"
                          className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-label text-label-sm text-on-surface-variant">تخصص</label>
                        <input
                          type="text"
                          value={newBarberSpecialty}
                          onChange={(e) => setNewBarberSpecialty(e.target.value)}
                          className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex flex-col gap-1">
                          <label className="font-label text-label-sm text-on-surface-variant">سابقه (سال)</label>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={newBarberExp}
                            onChange={(e) => setNewBarberExp(e.target.value)}
                            className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label className="font-label text-label-sm text-on-surface-variant">نقش</label>
                          <select
                            value={newMemberRole}
                            onChange={(e) => setNewMemberRole(e.target.value as 'barber' | 'salon_manager')}
                            className="min-h-[44px] px-2 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                          >
                            <option value="barber">آرایشگر</option>
                            <option value="salon_manager">مدیر سالن</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={savingBarber}
                        className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                      >
                        {savingBarber ? 'در حال ثبت...' : 'افزودن به تیم'}
                      </button>
                    </form>
                  </div>

                  <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="search"
                      value={teamQuery}
                      onChange={(e) => setTeamQuery(e.target.value)}
                      placeholder="جست‌وجوی نام، تخصص یا شماره تماس اعضای تیم..."
                      className="flex-1 min-h-[40px] px-3 rounded-lg bg-surface-container-low border border-outline-variant text-pearl"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'همه' },
                          { id: 'manager', label: 'مدیران' },
                          { id: 'linked', label: 'متصل به حساب' },
                          { id: 'manual', label: 'پروفایل دستی' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTeamFilter(f.id)}
                          className={`min-h-[36px] px-3 rounded-full font-label text-[11px] border transition-colors ${
                            teamFilter === f.id
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    {data.barbers
                      .filter((barber) => {
                        const isMgr =
                          barber.membership_role === 'salon_owner' ||
                          barber.membership_role === 'salon_manager';
                        if (teamFilter === 'manager' && !isMgr) return false;
                        if (teamFilter === 'linked' && !barber.user_id) return false;
                        if (teamFilter === 'manual' && barber.user_id) return false;
                        const q = teamQuery.trim().toLowerCase();
                        if (q) {
                          const cat = classifyBarberCategory(barber.specialty);
                          const hay = [
                            barber.name,
                            barber.specialty,
                            cat.label,
                            barber.user_phone || '',
                            barber.user_email || '',
                          ]
                            .join(' ')
                            .toLowerCase();
                          if (!hay.includes(q)) return false;
                        }
                        return true;
                      })
                      .map((barber) => {
                        const category = classifyBarberCategory(barber.specialty);
                        const roleBadge =
                          barber.membership_role === 'salon_owner'
                            ? 'مالک سالن'
                            : barber.membership_role === 'salon_manager'
                              ? 'مدیر سالن'
                              : barber.user_id
                                ? 'آرایشگر متصل به حساب'
                                : 'پروفایل دستی';
                        return (
                          <article
                            key={barber.id}
                            className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-3 min-w-0">
                                {barber.avatar_image_key ? (
                                  <SafeImage
                                    src={barber.avatar_image_key}
                                    alt={barber.name}
                                    className="w-12 h-12 rounded-full object-cover border border-primary/40 shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-full bg-primary/15 text-primary flex items-center justify-center font-title shrink-0">
                                    {barber.initial}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <h3 className="font-title text-title-md text-pearl truncate">
                                    {barber.name}
                                  </h3>
                                  <p className="font-label text-label-sm text-on-surface-variant truncate">
                                    {barber.specialty} · {toFaDigits(barber.experience_years)} سال سابقه
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busyBarberId === barber.id}
                                onClick={() => void handleRemoveBarber(barber.id)}
                                className="min-h-[38px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error shrink-0"
                              >
                                {busyBarberId === barber.id ? '...' : 'حذف'}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 font-label text-[11px]">
                              <span className="px-2.5 py-0.5 rounded-lg bg-surface-container-low border border-outline-variant text-primary inline-flex items-center gap-1">
                                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                                  {category.icon}
                                </span>
                                {category.label}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-lg bg-surface-container-low border border-outline-variant text-[#e5c158]">
                                {roleBadge}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center rounded-xl bg-surface-container-low border border-outline-variant/70 p-2.5 text-[11px]">
                              <div>
                                <span className="text-on-surface-variant block">کل نوبت</span>
                                <strong className="text-pearl tabular-nums">
                                  {toFaDigits(barber.total_appointments ?? 0)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-on-surface-variant block">تکمیل‌شده</span>
                                <strong className="text-[#32c48d] tabular-nums">
                                  {toFaDigits(barber.completed_appointments ?? 0)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-on-surface-variant block">بازه آزاد</span>
                                <strong className="text-primary tabular-nums">
                                  {toFaDigits(barber.available_slots ?? 0)}
                                </strong>
                              </div>
                              <div>
                                <span className="text-on-surface-variant block">درآمد سالن</span>
                                <strong className="text-[#e5c158] tabular-nums truncate block">
                                  {(barber.revenue_total ?? 0) > 0
                                    ? formatToman(barber.revenue_total ?? 0)
                                    : '۰'}
                                </strong>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-on-surface-variant px-1">
                              <span>
                                شماره هماهنگی:{' '}
                                {barber.user_phone ? (
                                  <a
                                    href={`tel:${barber.user_phone}`}
                                    dir="ltr"
                                    className="text-pearl hover:text-primary tabular-nums"
                                  >
                                    {barber.user_phone}
                                  </a>
                                ) : (
                                  'ثبت‌نشده'
                                )}
                              </span>
                              {barber.user_email && (
                                <span dir="ltr" className="truncate max-w-[200px]">
                                  {barber.user_email}
                                </span>
                              )}
                            </div>

                            <MediaUploader
                              entityType="barber_avatar"
                              entityId={barber.id}
                              label="تصویر آرایشگر"
                              currentUrl={barber.avatar_image_key || undefined}
                              onUploaded={() => void loadDashboard()}
                              onDeleted={() => void loadDashboard()}
                            />
                          </article>
                        );
                      })}
                  </div>
                </section>
              )}

              {/* 4. Services & Prices Table (Manager Only) */}
              {activeTab === 'services' && isManager && (
                <section className="flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-pearl">مدیریت خدمات و قیمت</h2>

                  <form
                    onSubmit={handleAddService}
                    className="bg-surface-container border border-outline-variant rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                  >
                    <div className="flex flex-col gap-1 sm:col-span-2">
                      <label className="font-label text-label-sm text-on-surface-variant">عنوان خدمت جدید</label>
                      <input
                        type="text"
                        required
                        placeholder="مثلاً کراتین و احیای مو"
                        value={newSvcName}
                        onChange={(e) => setNewSvcName(e.target.value)}
                        className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-1">
                        <label className="font-label text-label-sm text-on-surface-variant">مدت (دقیقه)</label>
                        <input
                          type="number"
                          min={5}
                          max={480}
                          value={newSvcMins}
                          onChange={(e) => setNewSvcMins(e.target.value)}
                          className="min-h-[44px] px-2.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="font-label text-label-sm text-on-surface-variant">قیمت (تومان)</label>
                        <input
                          type="number"
                          step={10000}
                          value={newSvcPrice}
                          onChange={(e) => setNewSvcPrice(e.target.value)}
                          className="min-h-[44px] px-2.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={addingService}
                      className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                    >
                      {addingService ? 'در حال ثبت...' : 'افزودن خدمت'}
                    </button>
                  </form>

                  <div className="bg-surface-container border border-outline-variant rounded-lg overflow-x-auto">
                    <table className="w-full text-right text-body-md min-w-[600px]">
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
                            name: svc.name,
                            mins: String(svc.duration_mins),
                            price: String(svc.price),
                          };
                          return (
                            <tr key={svc.id}>
                              <td className="p-3">
                                <input
                                  type="text"
                                  aria-label={`عنوان ${svc.name}`}
                                  value={draft.name}
                                  onChange={(e) =>
                                    setServiceDrafts((prev) => ({
                                      ...prev,
                                      [svc.id]: { ...draft, name: e.target.value },
                                    }))
                                  }
                                  className="w-full min-w-[140px] bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 text-pearl focus:border-primary focus:outline-none"
                                />
                              </td>
                              <td className="p-3">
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
                                  className="w-20 bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 text-pearl focus:border-primary focus:outline-none"
                                />
                              </td>
                              <td className="p-3">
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
                                  className="w-32 bg-surface-container-low border border-outline-variant rounded px-2.5 py-2 text-primary focus:border-primary focus:outline-none"
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyServiceId === svc.id}
                                    onClick={() => void handleSaveService(svc.id)}
                                    className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors disabled:opacity-60"
                                  >
                                    {busyServiceId === svc.id ? '...' : 'ذخیره'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyServiceId === svc.id}
                                    onClick={() => void handleDeleteService(svc.id)}
                                    className="min-h-[40px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error disabled:opacity-60"
                                  >
                                    حذف
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* 5. Products Management (Manager Only) */}
              {activeTab === 'products' && isManager && (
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
                      data.products.map((prod) => {
                        const prodId = String(prod.id);
                        const price = Number(prod.price || 0);
                        const discountPrice = Number(prod.discount_price || 0);
                        const hasDiscount = discountPrice > 0 && discountPrice < price;
                        return (
                          <div
                            key={prodId}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <SafeImage
                                src={String(prod.cover_image_key || IMAGES.productSkincare)}
                                alt={String(prod.name)}
                                className="w-12 h-12 rounded-lg object-cover border border-outline-variant shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-title text-title-md text-pearl truncate">
                                  {String(prod.name)}
                                </p>
                                <p className="text-label-sm text-on-surface-variant tabular-nums">
                                  <span className="text-primary">
                                    {formatToman(hasDiscount ? discountPrice : price)}
                                  </span>
                                  {hasDiscount && (
                                    <span className="line-through opacity-70 mr-2">{formatToman(price)}</span>
                                  )}{' '}
                                  · {String(prod.category)} · موجودی: {toFaDigits(Number(prod.stock_qty ?? 0))}
                                  {prod.sku ? ` · کد: ${String(prod.sku)}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditProd({
                                    id: prodId,
                                    name: String(prod.name || ''),
                                    sku: String(prod.sku || ''),
                                    category: String(prod.category || STORE_CATEGORIES[1].id),
                                    price: String(prod.price || 0),
                                    discountPrice: prod.discount_price ? String(prod.discount_price) : '',
                                    stockQty: String(prod.stock_qty ?? 0),
                                    description: String(prod.description || ''),
                                    isActive: Number(prod.is_active ?? 1) === 1,
                                    coverUrl: prod.cover_image_key ? String(prod.cover_image_key) : undefined,
                                  })
                                }
                                className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary"
                              >
                                ویرایش و تصاویر
                              </button>
                              <button
                                type="button"
                                disabled={savingProduct}
                                onClick={() => void handleDeleteProduct(prodId)}
                                className="min-h-[40px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error"
                              >
                                حذف
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              )}

              {/* 6. Salon Orders Management (Manager Only) */}
              {activeTab === 'orders' && isManager && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="font-headline text-headline-md text-pearl">سفارش‌های فروشگاه سالن</h2>
                    <span className="font-label text-label-sm text-primary tabular-nums">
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
                              <span className="text-outline">·</span>
                              <h3 className="font-title text-title-md text-pearl">{ord.customer_name}</h3>
                            </div>
                            <span className="font-label text-label-sm text-primary">
                              {ORDER_STATUS_FA[ord.status] ?? ord.status}
                            </span>
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant">
                            {ord.product_name} ({toFaDigits(ord.quantity)} عدد) · مبلغ کل:{' '}
                            <span className="text-pearl tabular-nums">{formatToman(ord.total_price)}</span> · سهم
                            خالص سالن:{' '}
                            <span className="text-primary tabular-nums">{formatToman(ord.seller_payout)}</span> (کسر{' '}
                            {toFaDigits(ord.commission_rate)}٪ کمیسیون) ·{' '}
                            {ord.delivery_method === 'salon_pickup' ? 'تحویل حضوری در سالن' : 'پیک شهری شیراز'}
                          </p>
                          <p className="font-label text-label-sm text-on-surface-variant">
                            {ord.delivery_address} · {ord.customer_phone}
                            {ord.tracking_code_post ? ` · کد رهگیری: ${ord.tracking_code_post}` : ''}
                            {ord.rejection_reason ? ` · دلیل لغو: ${ord.rejection_reason}` : ''}
                          </p>

                          {ord.status !== 'delivered' && ord.status !== 'canceled' && (
                            <div className="flex flex-col gap-2 pt-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                {ord.status === 'pending' && (
                                  <button
                                    type="button"
                                    disabled={busyOrderId === ord.id}
                                    onClick={() =>
                                      void handleOrderStatus(ord.id, 'confirmed', 'سفارش توسط سالن تأیید شد')
                                    }
                                    className="min-h-[42px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                                  >
                                    تأیید سفارش
                                  </button>
                                )}
                                {(ord.status === 'pending' || ord.status === 'confirmed') && (
                                  <button
                                    type="button"
                                    disabled={busyOrderId === ord.id}
                                    onClick={() =>
                                      void handleOrderStatus(ord.id, 'preparing', 'بسته‌بندی و آماده‌سازی در حال انجام است')
                                    }
                                    className="min-h-[42px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                                  >
                                    در حال آماده‌سازی
                                  </button>
                                )}
                                {(ord.status === 'confirmed' || ord.status === 'preparing') && (
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <input
                                      type="text"
                                      placeholder="کد رهگیری یا نام پیک (اختیاری)"
                                      value={trackingDrafts[ord.id] || ''}
                                      onChange={(e) =>
                                        setTrackingDrafts((prev) => ({ ...prev, [ord.id]: e.target.value }))
                                      }
                                      className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-full text-label-sm text-on-surface"
                                    />
                                    <button
                                      type="button"
                                      disabled={busyOrderId === ord.id}
                                      onClick={() =>
                                        void handleOrderStatus(
                                          ord.id,
                                          'shipped',
                                          'ارسال با پیک انجام شد',
                                          trackingDrafts[ord.id]?.trim()
                                        )
                                      }
                                      className="min-h-[42px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                                    >
                                      ارسال با پیک
                                    </button>
                                  </div>
                                )}
                                {ord.status === 'shipped' && (
                                  <button
                                    type="button"
                                    disabled={busyOrderId === ord.id}
                                    onClick={() =>
                                      void handleOrderStatus(ord.id, 'delivered', 'به مشتری تحویل داده شد')
                                    }
                                    className="min-h-[42px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm disabled:opacity-60"
                                  >
                                    ثبت تحویل
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancelOrderId(cancelOrderId === ord.id ? null : ord.id);
                                    setCancelReason('');
                                  }}
                                  className="min-h-[42px] px-4 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm"
                                >
                                  رد / لغو سفارش
                                </button>
                              </div>

                              {cancelOrderId === ord.id && (
                                <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-lg bg-surface-container-low border border-error/40">
                                  <input
                                    type="text"
                                    placeholder="دلیل رد یا لغو سفارش را برای مشتری بنویسید (الزامی)..."
                                    value={cancelReason}
                                    onChange={(e) => setCancelReason(e.target.value)}
                                    className="flex-1 min-h-[42px] px-3 bg-surface border border-outline-variant rounded-md text-on-surface"
                                  />
                                  <button
                                    type="button"
                                    disabled={busyOrderId === ord.id || cancelReason.trim().length < 3}
                                    onClick={() =>
                                      void handleOrderStatus(
                                        ord.id,
                                        'canceled',
                                        'لغو توسط سالن',
                                        undefined,
                                        cancelReason.trim()
                                      )
                                    }
                                    className="min-h-[42px] px-5 rounded-full bg-error text-white font-label text-label-sm disabled:opacity-50"
                                  >
                                    تأیید لغو و بازگشت موجودی
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 7. Reviews & Complaints */}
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
                          امتیاز {toFaDigits(rev.rating)} از ۵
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
                            className="flex-1 min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                          />
                          <button
                            type="button"
                            disabled={busyReviewId === rev.id}
                            onClick={() => void handleReplyReview(rev.id)}
                            className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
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
                              {cmp.tracking_code} · {cmp.topic}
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

              {/* 8. Real Analytics */}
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

              {/* 9. Profile, Media & Working Hours (Manager Only) */}
              {activeTab === 'profile' && isManager && (
                <section className="flex flex-col gap-gutter-lg">
                  <h2 className="font-headline text-headline-md text-pearl">
                    پروفایل، تصاویر و ساعات کاری سالن
                  </h2>

                  {salonId && (
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-5">
                      <h3 className="font-title text-title-md text-pearl">هویت بصری و گالری تصاویر</h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <MediaUploader
                          entityType="salon_logo"
                          entityId={salonId}
                          label="لوگوی آرایشگاه"
                          currentUrl={salonLogoUrl || undefined}
                          onUploaded={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
                          onDeleted={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
                        />
                        <MediaUploader
                          entityType="salon_cover"
                          entityId={salonId}
                          label="تصویر کاور سالن"
                          currentUrl={salonCoverUrl || undefined}
                          onUploaded={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
                          onDeleted={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
                        />
                      </div>
                      <MediaUploader
                        entityType="salon_gallery"
                        entityId={salonId}
                        label="گالری نمونه کارها و فضای داخلی"
                        multiple
                        onUploaded={() => void refreshBootstrap()}
                        onDeleted={() => void refreshBootstrap()}
                      />
                    </div>
                  )}

                  <form
                    onSubmit={handleSaveProfile}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-4"
                  >
                    <h3 className="font-title text-title-md text-pearl">مشخصات و اطلاعات تماس</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-name" className="font-label text-label-sm text-on-surface">
                          نام آرایشگاه
                        </label>
                        <input
                          id="barber-prof-name"
                          type="text"
                          value={profName}
                          onChange={(e) => setProfName(e.target.value)}
                          className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-short-label" className="font-label text-label-sm text-on-surface">
                          نام نمایشی روی نقشه (کوتاه)
                        </label>
                        <input
                          id="barber-prof-short-label"
                          type="text"
                          maxLength={60}
                          value={profShortLabel}
                          onChange={(e) => setProfShortLabel(e.target.value)}
                          placeholder="مثال: امیرکبیر ۴٫۸"
                          className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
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
                          className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-address" className="font-label text-label-sm text-on-surface">
                          نشانی دقیق
                        </label>
                        <input
                          id="barber-prof-address"
                          type="text"
                          value={profAddress}
                          onChange={(e) => setProfAddress(e.target.value)}
                          className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-hours" className="font-label text-label-sm text-on-surface">
                          برچسب خلاصه ساعات کاری
                        </label>
                        <input
                          id="barber-prof-hours"
                          type="text"
                          value={profHours}
                          onChange={(e) => setProfHours(e.target.value)}
                          className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-insta" className="font-label text-label-sm text-on-surface">
                          شناسه اینستاگرام
                        </label>
                        <input
                          id="barber-prof-insta"
                          type="text"
                          dir="ltr"
                          value={profInsta}
                          onChange={(e) => setProfInsta(e.target.value)}
                          className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="barber-prof-tg" className="font-label text-label-sm text-on-surface">
                          شناسه تلگرام
                        </label>
                        <input
                          id="barber-prof-tg"
                          type="text"
                          dir="ltr"
                          value={profTg}
                          onChange={(e) => setProfTg(e.target.value)}
                          className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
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
                        className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                      >
                        {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات پروفایل'}
                      </button>
                      {salonSlug && (
                        <Link
                          to={`/salon/${salonSlug}`}
                          className="inline-flex min-h-[44px] px-5 rounded-full bg-surface-container-low border border-outline text-primary font-label text-label-md items-center hover:border-primary"
                        >
                          مشاهده صفحه عمومی سالن
                        </Link>
                      )}
                    </div>
                  </form>

                  <form
                    onSubmit={handleSaveWorkingHours}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-4"
                  >
                    <h3 className="font-title text-title-md text-pearl">برنامه هفتگی ساعات کاری</h3>
                    <div className="flex flex-col gap-2.5">
                      {workingHoursDraft.map((item) => (
                        <div
                          key={item.weekday}
                          className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center p-2.5 rounded-lg bg-surface-container-low border border-outline-variant"
                        >
                          <span className="font-label text-label-md text-pearl">
                            {WEEKDAYS_FA[item.weekday]}
                          </span>
                          <label className="inline-flex items-center gap-2 text-label-sm text-on-surface-variant cursor-pointer">
                            <input
                              type="checkbox"
                              checked={item.isClosed}
                              onChange={(e) =>
                                setWorkingHoursDraft((prev) =>
                                  prev.map((d) =>
                                    d.weekday === item.weekday ? { ...d, isClosed: e.target.checked } : d
                                  )
                                )
                              }
                              className="accent-[#19e6e6]"
                            />
                            <span>تعطیل</span>
                          </label>
                          <input
                            type="time"
                            dir="ltr"
                            disabled={item.isClosed}
                            value={item.openTime}
                            onChange={(e) =>
                              setWorkingHoursDraft((prev) =>
                                prev.map((d) =>
                                  d.weekday === item.weekday ? { ...d, openTime: e.target.value } : d
                                )
                              )
                            }
                            className="min-h-[40px] px-2 bg-surface border border-outline-variant rounded text-on-surface disabled:opacity-40"
                          />
                          <input
                            type="time"
                            dir="ltr"
                            disabled={item.isClosed}
                            value={item.closeTime}
                            onChange={(e) =>
                              setWorkingHoursDraft((prev) =>
                                prev.map((d) =>
                                  d.weekday === item.weekday ? { ...d, closeTime: e.target.value } : d
                                )
                              )
                            }
                            className="min-h-[40px] px-2 bg-surface border border-outline-variant rounded text-on-surface disabled:opacity-40"
                          />
                        </div>
                      ))}
                    </div>
                    <div>
                      <button
                        type="submit"
                        disabled={savingHours}
                        className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                      >
                        {savingHours ? 'در حال ذخیره...' : 'ذخیره ساعات کاری هفتگی'}
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* 10. Verification Status (Manager Only) */}
              {activeTab === 'verification' && isManager && (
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
                          وضعیت پرونده سالن:{' '}
                          {data.salon.status === 'active'
                            ? 'فعال'
                            : data.salon.status === 'pending'
                              ? 'در انتظار بررسی'
                              : 'تعلیق‌شده'}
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
            className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-lg text-pearl">افزودن کالای جدید سالن</h3>
              <button
                type="button"
                onClick={() => setAddProdOpen(false)}
                aria-label="بستن"
                className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                aria-label="شناسه کالا"
                placeholder="کد کالا (اختیاری)"
                value={newProdSku}
                onChange={(e) => setNewProdSku(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="number"
                required
                min={10000}
                aria-label="قیمت کالا به تومان"
                placeholder="قیمت اصلی (تومان)"
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="number"
                min={0}
                aria-label="قیمت با تخفیف به تومان"
                placeholder="قیمت با تخفیف (اختیاری)"
                value={newProdDiscountPrice}
                onChange={(e) => setNewProdDiscountPrice(e.target.value)}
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

      {/* Edit Product + Images Modal */}
      {editProd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ویرایش کالا و تصاویر"
        >
          <form
            onSubmit={handleUpdateProduct}
            className="w-full max-w-lg bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-lg text-pearl">ویرایش کالا و تصاویر</h3>
              <button
                type="button"
                onClick={() => setEditProd(null)}
                aria-label="بستن"
                className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <MediaUploader
              entityType="product_cover"
              entityId={editProd.id}
              label="تصویر اصلی کالا"
              currentUrl={editProd.coverUrl}
              onUploaded={(item) => {
                setEditProd((prev) => (prev ? { ...prev, coverUrl: item.url } : null));
                void loadDashboard();
              }}
              onDeleted={() => void loadDashboard()}
            />
            <MediaUploader
              entityType="product_gallery"
              entityId={editProd.id}
              label="گالری تصاویر کالا"
              multiple
              onUploaded={() => void refreshBootstrap()}
              onDeleted={() => void refreshBootstrap()}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={editProd.name}
                onChange={(e) => setEditProd({ ...editProd, name: e.target.value })}
                placeholder="نام کالا"
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
              <input
                type="text"
                value={editProd.sku}
                onChange={(e) => setEditProd({ ...editProd, sku: e.target.value })}
                placeholder="کد کالا"
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
              <input
                type="number"
                required
                min={10000}
                value={editProd.price}
                onChange={(e) => setEditProd({ ...editProd, price: e.target.value })}
                placeholder="قیمت (تومان)"
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="number"
                min={0}
                value={editProd.discountPrice}
                onChange={(e) => setEditProd({ ...editProd, discountPrice: e.target.value })}
                placeholder="قیمت با تخفیف (اختیاری)"
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="number"
                required
                min={0}
                value={editProd.stockQty}
                onChange={(e) => setEditProd({ ...editProd, stockQty: e.target.value })}
                placeholder="موجودی"
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <select
                value={editProd.category}
                onChange={(e) => setEditProd({ ...editProd, category: e.target.value })}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              >
                {STORE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={editProd.description}
              onChange={(e) => setEditProd({ ...editProd, description: e.target.value })}
              className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editProd.isActive}
                onChange={(e) => setEditProd({ ...editProd, isActive: e.target.checked })}
                className="accent-[#19e6e6]"
              />
              <span className="font-label text-label-sm text-pearl">کالا در فروشگاه فعال باشد</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditProd(null)}
                className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                بستن
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingProduct ? 'در حال ذخیره...' : 'ذخیره تغییرات کالا'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Slide-Up Menu Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-surface/75 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-surface-container border-t border-outline rounded-t-2xl p-4 flex flex-col gap-2 max-h-[75vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-outline-variant">
              <span className="font-title text-title-md text-pearl">بخش‌های پنل سالن</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[40px] px-3 rounded-full text-on-surface-variant"
              >
                بستن
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {visibleTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[46px] px-3 rounded-lg border flex items-center gap-2 font-label text-label-sm text-right ${
                      active
                        ? 'bg-primary/15 border-primary/50 text-primary'
                        : 'bg-surface-container-low border-outline-variant text-pearl'
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {tab.icon}
                    </span>
                    <span className="truncate">{tab.mobileLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Bar (Zero Overflow 5-Slot Layout) */}
      <nav
        aria-label="منوی پنل موبایل"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-outline"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {quickMobileTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 font-label text-[11px] ${
                  active ? 'text-primary' : 'text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {tab.icon}
                </span>
                <span className="truncate max-w-full px-1">{tab.mobileLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 font-label text-[11px] ${
              mobileMenuOpen ? 'text-primary' : 'text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              apps
            </span>
            <span>منو</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
