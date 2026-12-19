import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AdminSalonClaimInviteCard,
  type ClaimInviteData,
} from '../components/dashboard/admin/AdminSalonClaimInviteCard';
import { AdminBarbersDirectoryPanel } from '../components/dashboard/admin/AdminBarbersDirectoryPanel';
import { AdminSalonDetailModal } from '../components/dashboard/admin/AdminSalonDetailModal';
import { MediaUploader } from '../components/MediaUploader';
import { PageControlsManager } from '../components/PageControlsManager';
import { SafeImage } from '../components/SafeImage';
import {
  DEFAULT_SHIRAZ_COORDS,
  SHIRAZ_NEIGHBORHOOD_COORDS,
  SalonMapPicker,
  isValidIranCoords,
} from '../components/SalonMapPicker';
import { SiteAppearanceManager } from '../components/SiteAppearanceManager';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import {
  formatToman,
  SHIRAZ_NEIGHBORHOODS,
  STORE_CATEGORIES,
  toFaDigits,
} from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type AdminDashboardPayload,
  type NeighborhoodItem,
  type StoreOrderRow,
} from '../lib/api';
import { PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

export type AdminSectionId =
  | 'overview'
  | 'salons'
  | 'barbers'
  | 'partners'
  | 'bookings'
  | 'orders'
  | 'store'
  | 'complaints'
  | 'messages'
  | 'users'
  | 'reports'
  | 'content'
  | 'pages'
  | 'settings';

const ADMIN_NAV: { id: AdminSectionId; label: string; icon: string; perm: string }[] = [
  { id: 'overview', label: 'داشبورد کل', icon: 'dashboard', perm: 'reports.view' },
  { id: 'salons', label: 'مدیریت آرایشگاه‌ها', icon: 'storefront', perm: 'salons.manage' },
  { id: 'barbers', label: 'آرایشگران و کادر', icon: 'content_cut', perm: 'barbers.assign' },
  { id: 'partners', label: 'درخواست‌های همکاری', icon: 'verified_user', perm: 'salons.manage' },
  { id: 'bookings', label: 'مدیریت نوبت‌ها', icon: 'calendar_month', perm: 'appointments.manage' },
  { id: 'orders', label: 'مدیریت سفارشات', icon: 'local_shipping', perm: 'orders.manage' },
  { id: 'store', label: 'مدیریت فروشگاه', icon: 'shopping_bag', perm: 'products.edit' },
  { id: 'reports', label: 'آمار و محله‌ها', icon: 'bar_chart', perm: 'reports.view' },
  { id: 'users', label: 'کاربران و آرایشگران', icon: 'group', perm: 'users.manage' },
  { id: 'complaints', label: 'شکایات و نظرات', icon: 'gavel', perm: 'complaints.manage' },
  { id: 'messages', label: 'پیام‌های تماس', icon: 'mail', perm: 'complaints.manage' },
  { id: 'content', label: 'محتوا و اطلاعیه‌ها', icon: 'campaign', perm: 'notifications.send' },
  { id: 'pages', label: 'مدیریت صفحات و به‌روزرسانی', icon: 'web_asset', perm: 'settings.manage' },
  { id: 'settings', label: 'ظاهر، لوگو و لینک‌های سایت', icon: 'palette', perm: 'settings.manage' },
];

const ADMIN_NAV_GROUPS: { title: string; ids: AdminSectionId[] }[] = [
  {
    title: 'مدیریت مجموعه و عملیات',
    ids: ['overview', 'salons', 'barbers', 'partners', 'bookings'],
  },
  {
    title: 'فروشگاه و گزارش‌ها',
    ids: ['orders', 'store', 'reports'],
  },
  {
    title: 'کاربران و پشتیبانی',
    ids: ['users', 'complaints', 'messages'],
  },
  {
    title: 'ظاهر، محتوا و کنترل صفحات',
    ids: ['content', 'pages', 'settings'],
  },
];

const PUBLIC_SITE_PAGES = [
  { to: '/', label: 'صفحه اصلی', icon: 'home' },
  { to: '/salons', label: 'فهرست و نقشه آرایشگاه‌ها', icon: 'map' },
  { to: '/booking', label: 'رزرو آنلاین نوبت', icon: 'calendar_month' },
  { to: '/store', label: 'فروشگاه تخصصی', icon: 'shopping_bag' },
  { to: '/verified', label: 'فرآیند نشان تأییدشده', icon: 'verified' },
  { to: '/about', label: 'درباره آرایشگاه‌یار', icon: 'info' },
  { to: '/contact', label: 'تماس با ما و سؤالات', icon: 'support_agent' },
  { to: '/complaints', label: 'ثبت و پیگیری شکایت', icon: 'report_problem' },
  { to: '/partner-register', label: 'ثبت آرایشگاه جدید', icon: 'add_business' },
  { to: '/account', label: 'حساب کاربری من', icon: 'person' },
  { to: PORTAL_ROUTES.barber, label: 'پنل اختصاصی آرایشگر', icon: 'content_cut' },
];

export default function AdminPanelPage() {
  const { section } = useParams<{ section?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    authUser,
    hasPermission,
    siteSettings,
    neighborhoods: appNeighborhoods,
    neighborhoodOptions,
    neighborhoodCoords,
    refreshBootstrap,
    logout,
  } = useApp();

  const visibleNav = useMemo(
    () =>
      ADMIN_NAV.filter((item) => {
        if (item.id === 'overview') return true;
        if (item.id === 'salons') {
          return (
            hasPermission('salons.view') ||
            hasPermission('salons.create') ||
            hasPermission('salons.edit') ||
            hasPermission('salons.archive') ||
            hasPermission('salons.manage') ||
            hasPermission('barbers.assign') ||
            hasPermission('barbers.manage')
          );
        }
        if (item.id === 'partners') {
          return hasPermission('salons.verify') || hasPermission('salons.manage');
        }
        if (item.id === 'bookings') {
          return hasPermission('appointments.manage') || hasPermission('appointments.view');
        }
        if (item.id === 'orders') return hasPermission('orders.manage') || hasPermission('orders.view');
        if (item.id === 'store') {
          return (
            hasPermission('products.edit') ||
            hasPermission('products.create') ||
            hasPermission('products.view')
          );
        }
        if (item.id === 'complaints') {
          return hasPermission('complaints.manage') || hasPermission('reviews.moderate');
        }
        if (item.id === 'users') {
          return hasPermission('users.manage') || hasPermission('customers.manage');
        }
        if (item.id === 'pages') {
          return hasPermission('pages.manage') || hasPermission('settings.manage');
        }
        if (item.id === 'content') {
          return hasPermission('notifications.send') || hasPermission('settings.manage');
        }
        return hasPermission(item.perm);
      }),
    [hasPermission]
  );

  const requestedSection = ADMIN_NAV.some((item) => item.id === section)
    ? (section as AdminSectionId)
    : visibleNav[0]?.id || 'overview';

  const activeSection: AdminSectionId = visibleNav.some((item) => item.id === requestedSection)
    ? requestedSection
    : visibleNav[0]?.id || 'overview';

  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Salons state
  const [salonQuery, setSalonQuery] = useState('');
  const [salonStatusFilter, setSalonStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [detailSalonId, setDetailSalonId] = useState<string | null>(null);
  const [confirmDeleteSalonId, setConfirmDeleteSalonId] = useState<string | null>(null);
  const [busySalonId, setBusySalonId] = useState<string | null>(null);
  const [editingSalonId, setEditingSalonId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editShortLabel, setEditShortLabel] = useState('');
  const [editNh, setEditNh] = useState(SHIRAZ_NEIGHBORHOODS[0]);
  const [editAddr, setEditAddr] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editTg, setEditTg] = useState('');
  const [editGender, setEditGender] = useState<'men' | 'women' | 'both'>('men');
  const [editVerified, setEditVerified] = useState(true);
  const [editLat, setEditLat] = useState<number>(DEFAULT_SHIRAZ_COORDS[0]);
  const [editLng, setEditLng] = useState<number>(DEFAULT_SHIRAZ_COORDS[1]);

  const [addSalonOpen, setAddSalonOpen] = useState(false);
  const [newSalonName, setNewSalonName] = useState('');
  const [newSalonShortLabel, setNewSalonShortLabel] = useState('');
  const [newSalonNh, setNewSalonNh] = useState(neighborhoodOptions[0] || SHIRAZ_NEIGHBORHOODS[0]);
  const [newSalonAddr, setNewSalonAddr] = useState('');
  const [newSalonPrice, setNewSalonPrice] = useState('180000');
  const [newSalonHours, setNewSalonHours] = useState('۱۰:۰۰ تا ۲۲:۰۰');
  const [newSalonPhone, setNewSalonPhone] = useState('');
  const [newSalonTg, setNewSalonTg] = useState('');
  const [newSalonGender, setNewSalonGender] = useState<'men' | 'women' | 'both'>('men');
  const [newSalonVerified, setNewSalonVerified] = useState(true);
  const [newSalonLat, setNewSalonLat] = useState<number>(SHIRAZ_NEIGHBORHOOD_COORDS[SHIRAZ_NEIGHBORHOODS[0]][0]);
  const [newSalonLng, setNewSalonLng] = useState<number>(SHIRAZ_NEIGHBORHOOD_COORDS[SHIRAZ_NEIGHBORHOODS[0]][1]);
  const [newSalonOwnerPhone, setNewSalonOwnerPhone] = useState('');
  const [newSalonOwnerNote, setNewSalonOwnerNote] = useState('');
  const [createdClaimModal, setCreatedClaimModal] = useState<{
    salonName: string;
    invite: ClaimInviteData;
  } | null>(null);

  // Neighborhoods manager state
  const [neighborhoodsOpen, setNeighborhoodsOpen] = useState(false);
  const [nhSaving, setNhSaving] = useState(false);
  const [nhModalError, setNhModalError] = useState<string | null>(null);
  const [newNhName, setNewNhName] = useState('');
  const [newNhSortOrder, setNewNhSortOrder] = useState('70');
  const [newNhLat, setNewNhLat] = useState<number>(DEFAULT_SHIRAZ_COORDS[0]);
  const [newNhLng, setNewNhLng] = useState<number>(DEFAULT_SHIRAZ_COORDS[1]);
  const [editingNhId, setEditingNhId] = useState<string | null>(null);
  const [editNhName, setEditNhName] = useState('');
  const [editNhSortOrder, setEditNhSortOrder] = useState('100');
  const [editNhLat, setEditNhLat] = useState<number>(DEFAULT_SHIRAZ_COORDS[0]);
  const [editNhLng, setEditNhLng] = useState<number>(DEFAULT_SHIRAZ_COORDS[1]);
  const [confirmDeleteNhId, setConfirmDeleteNhId] = useState<string | null>(null);

  // Store state
  const [productQuery, setProductQuery] = useState('');
  const [productSupplyFilter, setProductSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdDiscountPrice, setNewProdDiscountPrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('20');
  const [newProdCat, setNewProdCat] = useState(STORE_CATEGORIES[0].id);
  const [newProdSupplyType, setNewProdSupplyType] = useState<'warehouse' | 'partner'>('warehouse');
  const [newProdSeller, setNewProdSeller] = useState('');
  const [newProdCommission, setNewProdCommission] = useState(String(siteSettings.defaultCommissionRate));
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [editProdPrice, setEditProdPrice] = useState('');
  const [editProdDiscountPrice, setEditProdDiscountPrice] = useState('');
  const [editProdSku, setEditProdSku] = useState('');
  const [editProdStock, setEditProdStock] = useState('');
  const [editProdCommission, setEditProdCommission] = useState('');

  // Bookings state
  const [bookingFilter, setBookingFilter] = useState<'all' | 'pending' | 'active' | 'completed' | 'closed'>('all');
  const [bookingQuery, setBookingQuery] = useState('');

  // Orders state
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'closed'>('all');
  const [orderSupplyFilter, setOrderSupplyFilter] = useState<'all' | 'warehouse' | 'partner'>('all');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderNoteDrafts, setOrderNoteDrafts] = useState<Record<string, string>>({});
  const [orderPostCodeDrafts, setOrderPostCodeDrafts] = useState<Record<string, string>>({});

  // Complaints state
  const [cmpFilter, setCmpFilter] = useState<'all' | 'new' | 'investigating' | 'resolved'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Users filter
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'customer' | 'barber' | 'admin'>('all');
  const [userEmailFilter, setUserEmailFilter] = useState<'all' | 'verified' | 'unverified' | 'missing'>('all');
  const [userQuery, setUserQuery] = useState('');

  // Content & Notification broadcast state
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifUserId, setNotifUserId] = useState('');

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload = await apiFetch<AdminDashboardPayload>('/api/v1/admin/dashboard');
      setData(payload);
      if (payload.salons.length > 0) {
        setNewProdSeller((prev) => prev || String(payload.salons[0].id));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'خطا در دریافت داده‌های پنل مدیریت کل'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (searchParams.get('open') === 'neighborhoods' && activeSection === 'salons') {
      setNhModalError(null);
      setNeighborhoodsOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, activeSection]);

  const salons = data?.salons ?? [];
  const partners = data?.partnerApplications ?? [];
  const partnerDocs = data?.partnerDocuments ?? [];
  const appointments = data?.appointments ?? [];
  const orders = data?.orders ?? [];
  const products = data?.products ?? [];
  const reviews = data?.reviews ?? [];
  const complaints = data?.complaints ?? [];
  const contactMessages = data?.contactMessages ?? [];
  const users = data?.users ?? [];
  const ledger = data?.ledger ?? [];
  const adminNeighborhoods = data?.neighborhoods && data.neighborhoods.length > 0 ? data.neighborhoods : appNeighborhoods;

  const adminNeighborhoodNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const nh of adminNeighborhoods) {
      if (nh.isActive && nh.name && !seen.has(nh.name)) {
        seen.add(nh.name);
        list.push(nh.name);
      }
    }
    for (const s of salons) {
      const n = String(s.neighborhood || '').trim();
      if (n && !seen.has(n)) {
        seen.add(n);
        list.push(n);
      }
    }
    return list.length > 0 ? list : [...neighborhoodOptions];
  }, [adminNeighborhoods, salons, neighborhoodOptions]);

  const pendingPartnersCount = partners.filter((p) => p.status === 'pending').length;
  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const openComplaintsCount = complaints.filter((c) => c.status !== 'resolved').length;
  const unreadMessagesCount = contactMessages.filter((m) => Number(m.is_read) !== 1).length;

  const canDeleteSalons =
    authUser?.role === 'owner' ||
    hasPermission('salons.archive') ||
    hasPermission('salons.manage');
  const isOwnerUser = authUser?.role === 'owner';

  const visibleNavGroups = useMemo(
    () =>
      ADMIN_NAV_GROUPS.map((group) => ({
        title: group.title,
        items: group.ids
          .map((id) => visibleNav.find((item) => item.id === id))
          .filter((item): item is (typeof ADMIN_NAV)[number] => Boolean(item)),
      })).filter((group) => group.items.length > 0),
    [visibleNav]
  );

  const filteredSalons = useMemo(() => {
    const q = salonQuery.trim().toLowerCase();
    return salons.filter((s) => {
      const archived = Number(s.is_archived ?? 0) === 1;
      const matchesStatus =
        salonStatusFilter === 'all' ||
        (salonStatusFilter === 'active' && !archived) ||
        (salonStatusFilter === 'archived' && archived);
      const matchesQuery =
        !q ||
        String(s.name).toLowerCase().includes(q) ||
        String(s.neighborhood).toLowerCase().includes(q) ||
        String(s.address).toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [salons, salonQuery, salonStatusFilter]);

  const filteredBookings = useMemo(() => {
    const q = bookingQuery.trim().toLowerCase();
    return appointments.filter((item) => {
      const st = String(item.status);
      const matchesGroup =
        bookingFilter === 'all' ||
        (bookingFilter === 'pending' && st === 'pending') ||
        (bookingFilter === 'active' && (st === 'approved' || st === 'upcoming')) ||
        (bookingFilter === 'completed' && st === 'completed') ||
        (bookingFilter === 'closed' && (st === 'canceled' || st === 'rejected'));
      const matchesQuery =
        !q ||
        String(item.customer_name).toLowerCase().includes(q) ||
        String(item.customer_phone).includes(q) ||
        String(item.booking_code).toLowerCase().includes(q) ||
        String(item.salon_name).toLowerCase().includes(q);
      return matchesGroup && matchesQuery;
    });
  }, [appointments, bookingFilter, bookingQuery]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const matchesStatus =
        orderFilter === 'all' ||
        (orderFilter === 'pending' && o.status === 'pending') ||
        (orderFilter === 'confirmed' && o.status === 'confirmed') ||
        (orderFilter === 'preparing' && o.status === 'preparing') ||
        (orderFilter === 'shipped' && o.status === 'shipped') ||
        (orderFilter === 'closed' && (o.status === 'delivered' || o.status === 'canceled'));
      const matchesSupply = orderSupplyFilter === 'all' || o.supply_type === orderSupplyFilter;
      const matchesQuery =
        !q ||
        o.order_code.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.customer_phone.includes(q) ||
        o.product_name.toLowerCase().includes(q);
      return matchesStatus && matchesSupply && matchesQuery;
    });
  }, [orders, orderFilter, orderSupplyFilter, orderQuery]);

  const orderTotals = useMemo(() => {
    const active = orders.filter((o) => o.status !== 'canceled');
    return {
      gross: active.reduce((s, o) => s + o.total_price, 0),
      netPlatform: active.reduce((s, o) => s + o.platform_net_share, 0),
      sellerPayout: active.reduce((s, o) => s + o.seller_payout, 0),
    };
  }, [orders]);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesSupply = productSupplyFilter === 'all' || p.supply_type === productSupplyFilter;
      const matchesQuery =
        !q ||
        String(p.name).toLowerCase().includes(q) ||
        String(p.category).toLowerCase().includes(q) ||
        String(p.seller_name).toLowerCase().includes(q);
      return matchesSupply && matchesQuery;
    });
  }, [products, productQuery, productSupplyFilter]);

  const filteredComplaints = useMemo(() => {
    if (cmpFilter === 'all') return complaints;
    return complaints.filter((c) => c.status === cmpFilter);
  }, [complaints, cmpFilter]);

  const userEmailStats = useMemo(() => {
    let verified = 0;
    let unverified = 0;
    let missing = 0;
    for (const u of users) {
      if (!u.email) missing += 1;
      else if (u.email_verified_at) verified += 1;
      else unverified += 1;
    }
    return { total: users.length, verified, unverified, missing };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (userEmailFilter === 'verified' && (!u.email || !u.email_verified_at)) return false;
      if (userEmailFilter === 'unverified' && (!u.email || Boolean(u.email_verified_at))) return false;
      if (userEmailFilter === 'missing' && Boolean(u.email)) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.phone ?? '').includes(q)
      );
    });
  }, [users, userRoleFilter, userEmailFilter, userQuery]);

  const neighborhoodStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const nh of adminNeighborhoods) {
      counts.set(nh.name, 0);
    }
    for (const s of salons) {
      const nh = String(s.neighborhood || 'سایر');
      counts.set(nh, (counts.get(nh) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [salons, adminNeighborhoods]);

  // Action Handlers
  const handleToggleSalonOpen = async (id: string, currentlyOpen: boolean) => {
    setBusySalonId(id);
    try {
      await apiFetch(`/api/v1/admin/salons/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOpen: !currentlyOpen }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('وضعیت باز/بسته سالن تغییر کرد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود.');
    } finally {
      setBusySalonId(null);
    }
  };

  const handleToggleSalonArchive = async (id: string, currentlyArchived: boolean) => {
    setBusySalonId(id);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(id)}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !currentlyArchived }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(currentlyArchived ? 'آرایشگاه از بایگانی خارج شد.' : 'آرایشگاه بایگانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت بایگانی ناموفق بود.');
    } finally {
      setBusySalonId(null);
    }
  };

  const handleDeleteSalon = async (id: string, mode: 'soft' | 'permanent') => {
    setBusySalonId(id);
    setErrorMsg(null);
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(id)}${mode === 'permanent' ? '?mode=permanent' : ''}`,
        { method: 'DELETE' }
      );
      setConfirmDeleteSalonId(null);
      if (editingSalonId === id) setEditingSalonId(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(
        mode === 'permanent'
          ? 'آرایشگاه بدون سوابق به‌طور کامل و دائمی پاک شد.'
          : 'آرایشگاه با حفظ سوابق مالی و نوبت‌ها از سایت حذف شد.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف آرایشگاه انجام نشد.');
    } finally {
      setBusySalonId(null);
    }
  };

  const handleSaveSalonEdit = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/salons/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim() || undefined,
          shortLabel: editShortLabel.trim() || undefined,
          neighborhood: editNh,
          address: editAddr.trim() || undefined,
          basePrice: parseInt(editPrice, 10) || undefined,
          hoursLabel: editHours.trim() || undefined,
          phone: editPhone.trim(),
          telegramHandle: editTg.trim(),
          genderTarget: editGender,
          isVerified: editVerified,
          lat: isValidIranCoords(editLat, editLng) ? editLat : undefined,
          lng: isValidIranCoords(editLat, editLng) ? editLng : undefined,
        }),
      });
      setEditingSalonId(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('مشخصات و موقعیت نقشه سالن ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره ناموفق بود.');
    }
  };

  const handleCreateSalon = async (e: React.FormEvent) => {
    e.preventDefault();
    const createdName = newSalonName.trim();
    try {
      const res = await apiFetch<{
        id: string;
        slug: string;
        claimInvite?: ClaimInviteData | null;
      }>('/api/v1/admin/salons', {
        method: 'POST',
        body: JSON.stringify({
          name: createdName,
          shortLabel: newSalonShortLabel.trim() || undefined,
          neighborhood: newSalonNh,
          address: newSalonAddr.trim(),
          basePrice: parseInt(newSalonPrice, 10) || 180000,
          hoursLabel: newSalonHours.trim(),
          phone: newSalonPhone.trim(),
          telegramHandle: newSalonTg.trim(),
          genderTarget: newSalonGender,
          isVerified: newSalonVerified,
          lat: newSalonLat,
          lng: newSalonLng,
          ownerPhone: newSalonOwnerPhone.trim(),
          ownerNote: newSalonOwnerNote.trim(),
          generateClaimCode: true,
        }),
      });
      setAddSalonOpen(false);
      setNewSalonName('');
      setNewSalonShortLabel('');
      setNewSalonAddr('');
      setNewSalonPhone('');
      setNewSalonTg('');
      setNewSalonOwnerPhone('');
      setNewSalonOwnerNote('');
      setNewSalonGender('men');
      setNewSalonVerified(true);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      if (res.claimInvite) {
        setCreatedClaimModal({ salonName: createdName, invite: res.claimInvite });
      }
      showToast('آرایشگاه جدید ثبت شد و کد اختصاصی تحویل به مالک آماده است.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت آرایشگاه ناموفق بود.');
    }
  };

  const handleCreateNeighborhood = async (e: React.FormEvent) => {
    e.preventDefault();
    setNhModalError(null);
    const trimmed = newNhName.trim();
    if (trimmed.length < 2) {
      setNhModalError('نام محله باید حداقل ۲ کاراکتر باشد.');
      return;
    }
    setNhSaving(true);
    try {
      await apiFetch('/api/v1/admin/neighborhoods', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmed,
          lat: newNhLat,
          lng: newNhLng,
          sortOrder: parseInt(newNhSortOrder, 10) || 100,
        }),
      });
      setNewNhName('');
      setNewNhSortOrder(String((adminNeighborhoods.length + 1) * 10));
      setNewNhLat(DEFAULT_SHIRAZ_COORDS[0]);
      setNewNhLng(DEFAULT_SHIRAZ_COORDS[1]);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(`محله «${trimmed}» به فهرست محله‌های شیراز اضافه شد.`);
    } catch (err) {
      setNhModalError(err instanceof Error ? err.message : 'ثبت محله جدید ناموفق بود.');
    } finally {
      setNhSaving(false);
    }
  };

  const handleSaveNeighborhoodEdit = async (id: string) => {
    setNhModalError(null);
    const trimmed = editNhName.trim();
    if (trimmed.length < 2) {
      setNhModalError('نام محله باید حداقل ۲ کاراکتر باشد.');
      return;
    }
    setNhSaving(true);
    try {
      await apiFetch(`/api/v1/admin/neighborhoods/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: trimmed,
          lat: editNhLat,
          lng: editNhLng,
          sortOrder: parseInt(editNhSortOrder, 10) || 100,
        }),
      });
      setEditingNhId(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('اطلاعات محله و موقعیت مرکزی آن به‌روزرسانی شد.');
    } catch (err) {
      setNhModalError(err instanceof Error ? err.message : 'ویرایش محله ناموفق بود.');
    } finally {
      setNhSaving(false);
    }
  };

  const handleToggleNeighborhoodActive = async (nh: NeighborhoodItem) => {
    setNhModalError(null);
    setNhSaving(true);
    try {
      await apiFetch(`/api/v1/admin/neighborhoods/${encodeURIComponent(nh.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !nh.isActive }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(
        nh.isActive
          ? `محله «${nh.name}» از فهرست انتخاب جدید غیرفعال شد.`
          : `محله «${nh.name}» دوباره فعال شد.`
      );
    } catch (err) {
      setNhModalError(err instanceof Error ? err.message : 'تغییر وضعیت محله ناموفق بود.');
    } finally {
      setNhSaving(false);
    }
  };

  const handleDeleteNeighborhood = async (id: string) => {
    setNhModalError(null);
    setNhSaving(true);
    try {
      await apiFetch(`/api/v1/admin/neighborhoods/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteNhId(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('محله از فهرست حذف شد.');
    } catch (err) {
      setNhModalError(err instanceof Error ? err.message : 'حذف محله ناموفق بود.');
    } finally {
      setNhSaving(false);
    }
  };

  const handlePartnerAction = async (appId: string, action: 'approve' | 'reject') => {
    try {
      await apiFetch(`/api/v1/admin/partners/${appId}/${action}`, {
        method: 'POST',
        body: JSON.stringify(action === 'reject' ? { note: 'نیاز به تکمیل مدارک' } : {}),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(action === 'approve' ? 'درخواست همکاری تأیید و سالن ساخته شد.' : 'درخواست رد شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'عملیات ناموفق بود.');
    }
  };

  const handleAppointmentStatus = async (id: string, status: string) => {
    try {
      await apiFetch(`/api/v1/admin/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadDashboard();
      showToast('وضعیت نوبت تغییر کرد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت نوبت ناموفق بود.');
    }
  };

  const handleOrderStatus = async (id: string, status: StoreOrderRow['status']) => {
    try {
      const note = orderNoteDrafts[id]?.trim() || undefined;
      await apiFetch(`/api/v1/admin/orders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          trackingNote: note,
          trackingCodePost: orderPostCodeDrafts[id]?.trim() || undefined,
          rejectionReason: status === 'canceled' ? note || 'لغو توسط مدیریت' : undefined,
        }),
      });
      await loadDashboard();
      showToast('وضعیت سفارش به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت سفارش ناموفق بود.');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newProdName.trim(),
          sku: newProdSku.trim() || undefined,
          category: newProdCat,
          price: parseInt(newProdPrice, 10) || 100000,
          discountPrice: newProdDiscountPrice.trim() ? parseInt(newProdDiscountPrice, 10) : null,
          stockQty: parseInt(newProdStock, 10) || 20,
          supplyType: newProdSupplyType,
          sellerSalonId: newProdSupplyType === 'partner' ? newProdSeller : null,
          commissionRate: newProdSupplyType === 'warehouse' ? 0 : parseInt(newProdCommission, 10) || 12,
        }),
      });
      setAddProdOpen(false);
      setNewProdName('');
      setNewProdSku('');
      setNewProdPrice('');
      setNewProdDiscountPrice('');
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('کالای جدید در فروشگاه ثبت شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ایجاد محصول ناموفق بود.');
    }
  };

  const handleSaveProductEdit = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          sku: editProdSku.trim() || undefined,
          price: parseInt(editProdPrice, 10) || undefined,
          discountPrice: editProdDiscountPrice.trim() ? parseInt(editProdDiscountPrice, 10) : 0,
          stockQty: parseInt(editProdStock, 10),
          commissionRate: parseInt(editProdCommission, 10),
        }),
      });
      setEditingProdId(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('مشخصات کالا ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره کالا ناموفق بود.');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/products/${id}`, { method: 'DELETE' });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('کالا از فروشگاه حذف شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف کالا ناموفق بود.');
    }
  };

  const handleModerateReview = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/v1/admin/reviews/${id}/moderate`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(status === 'approved' ? 'نظر مشتری تأیید و منتشر شد.' : 'نظر رد شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت وضعیت نظر ناموفق بود.');
    }
  };

  const handleUpdateComplaint = async (id: string, status: 'new' | 'investigating' | 'resolved') => {
    try {
      await apiFetch(`/api/v1/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          adminReply: replyDrafts[id]?.trim() || undefined,
        }),
      });
      await loadDashboard();
      showToast('پرونده شکایت به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی شکایت ناموفق بود.');
    }
  };

  const handleMarkMessageRead = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/messages/${id}/read`, { method: 'POST' });
      await loadDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در علامت‌گذاری پیام');
    }
  };

  const handleToggleUserActive = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/users/${id}/toggle-active`, { method: 'PATCH' });
      await loadDashboard();
      showToast('وضعیت حساب کاربر تغییر کرد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت کاربر مجاز نیست یا ناموفق بود.');
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) return;
    try {
      await apiFetch('/api/v1/admin/notifications/send', {
        method: 'POST',
        body: JSON.stringify({
          title: notifTitle.trim(),
          body: notifBody.trim(),
          userId: notifUserId.trim() || null,
        }),
      });
      setNotifTitle('');
      setNotifBody('');
      setNotifUserId('');
      showToast('اعلان سیستمی با موفقیت ارسال شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال اعلان ناموفق بود.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-20 lg:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl shrink-0">
              <SafeImage
                src={resolveSiteLogo(siteSettings)}
                alt="لوگوی آرایشگاه‌یار"
                className="w-9 h-9 rounded-full object-cover border border-gold-verified/50 shrink-0"
              />
              <span>آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline">|</span>
            <span className="font-label text-label-lg text-primary truncate">
              پنل مدیریت کل ({authUser?.full_name})
            </span>
          </div>
          <div className="flex items-center gap-2">
            {authUser?.role === 'owner' && (
              <Link
                to={PORTAL_ROUTES.owner}
                className="min-h-[38px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center"
              >
                کنسول مالک
              </Link>
            )}
            <Link
              to={PORTAL_ROUTES.barber}
              className="hidden sm:inline-flex min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm items-center hover:border-primary"
            >
              پنل آرایشگر
            </Link>
            <Link
              to="/"
              className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary"
            >
              سایت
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
        {/* Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-3 bg-surface-container-low border border-outline-variant rounded-xl p-3 sticky top-24">
          {visibleNavGroups.map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <span className="px-3 pt-1 pb-0.5 font-label text-[11px] text-on-surface-variant">
                {group.title}
              </span>
              {group.items.map((item) => {
                const active = activeSection === item.id;
                const badge =
                  item.id === 'partners'
                    ? pendingPartnersCount
                    : item.id === 'orders'
                      ? pendingOrdersCount
                      : item.id === 'complaints'
                        ? openComplaintsCount
                        : item.id === 'messages'
                          ? unreadMessagesCount
                          : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      navigate(
                        item.id === 'overview'
                          ? PORTAL_ROUTES.admin
                          : `${PORTAL_ROUTES.admin}/${item.id}`
                      )
                    }
                    className={`min-h-[42px] px-3.5 rounded-md font-label text-label-md flex items-center justify-between gap-2 text-right transition-colors ${
                      active
                        ? 'bg-primary/15 text-primary'
                        : 'text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 truncate">
                      <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badge > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary font-label text-label-sm tabular-nums">
                        {toFaDigits(badge)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        {/* Main Content */}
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
          ) : (
            <>
              {/* 1. OVERVIEW */}
              {activeSection === 'overview' && (
                <section className="flex flex-col gap-gutter-lg">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <h1 className="font-headline text-headline-md text-pearl">داشبورد کل پلتفرم</h1>
                    <button
                      type="button"
                      onClick={() => void loadDashboard()}
                      className="min-h-[40px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary"
                    >
                      به‌روزرسانی داده‌ها
                    </button>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">آرایشگاه‌های فعال</span>
                      <p className="font-display text-headline-md text-pearl tabular-nums mt-1">
                        {toFaDigits(salons.length)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">همکاری در انتظار</span>
                      <p className="font-display text-headline-md text-primary tabular-nums mt-1">
                        {toFaDigits(pendingPartnersCount)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">کل نوبت‌ها</span>
                      <p className="font-display text-headline-md text-pearl tabular-nums mt-1">
                        {toFaDigits(appointments.length)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">سهم خالص فروشگاه</span>
                      <p className="font-title text-title-lg text-primary tabular-nums mt-1">
                        {formatToman(orderTotals.netPlatform)}
                      </p>
                    </div>
                  </div>

                  <div className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3">
                    <h2 className="font-title text-title-lg text-pearl">دسترسی سریع به صفحات سایت</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {PUBLIC_SITE_PAGES.map((pg) => (
                        <Link
                          key={pg.to}
                          to={pg.to}
                          className="p-3 rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary flex items-center gap-2.5 text-pearl font-label text-label-md"
                        >
                          <span className="material-symbols-outlined text-primary text-title-md" aria-hidden="true">
                            {pg.icon}
                          </span>
                          <span>{pg.label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 2. SALONS MANAGEMENT */}
              {activeSection === 'salons' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <h1 className="font-headline text-headline-md text-pearl">
                        مدیریت آرایشگاه‌ها و ثبت موقعیت روی نقشه
                      </h1>
                      <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                        افزودن آرایشگاه جدید با پین دقیق روی نقشه شیراز و پشتیبانی مستقیم از نشان، بلد و گوگل‌مپ.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        to="/salons"
                        className="min-h-[42px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm inline-flex items-center gap-1.5 hover:border-primary"
                      >
                        <span className="material-symbols-outlined text-title-sm text-primary" aria-hidden="true">
                          map
                        </span>
                        <span>مشاهده نقشه سایت</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setNhModalError(null);
                          setNeighborhoodsOpen(true);
                        }}
                        className="min-h-[42px] px-4 rounded-full bg-surface-container border border-primary/45 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary/15"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          location_city
                        </span>
                        <span>مدیریت محله‌های شیراز ({toFaDigits(adminNeighborhoods.length)})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const firstNh = adminNeighborhoodNames[0] || SHIRAZ_NEIGHBORHOODS[0];
                          const activeNh = newSalonNh || firstNh;
                          setNewSalonNh(activeNh);
                          const defaultCoords =
                            neighborhoodCoords[activeNh] ||
                            SHIRAZ_NEIGHBORHOOD_COORDS[activeNh] ||
                            DEFAULT_SHIRAZ_COORDS;
                          setNewSalonLat(defaultCoords[0]);
                          setNewSalonLng(defaultCoords[1]);
                          setAddSalonOpen(true);
                        }}
                        className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          add_location_alt
                        </span>
                        <span>افزودن آرایشگاه روی نقشه</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="search"
                      placeholder="جست‌وجوی نام، محله یا نشانی..."
                      value={salonQuery}
                      onChange={(e) => setSalonQuery(e.target.value)}
                      className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface"
                    />
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                      {(
                        [
                          { id: 'all', label: `همه (${toFaDigits(salons.length)})` },
                          {
                            id: 'active',
                            label: `فعال (${toFaDigits(salons.filter((s) => Number(s.is_archived ?? 0) !== 1).length)})`,
                          },
                          {
                            id: 'archived',
                            label: `بایگانی (${toFaDigits(salons.filter((s) => Number(s.is_archived ?? 0) === 1).length)})`,
                          },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSalonStatusFilter(f.id)}
                          className={`min-h-[42px] px-3.5 rounded-xl font-label text-label-sm border whitespace-nowrap shrink-0 transition-colors ${
                            salonStatusFilter === f.id
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-3">
                    {filteredSalons.length === 0 ? (
                      <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center text-on-surface-variant font-body text-body-md">
                        آرایشگاهی مطابق فیلتر فعلی یافت نشد.
                      </div>
                    ) : (
                      filteredSalons.map((s) => {
                      const sid = String(s.id);
                      const isOpen = Number(s.is_open) === 1;
                      const isVerified = Number(s.is_verified) === 1;
                      const isArchived = Number(s.is_archived ?? 0) === 1;
                      const editing = editingSalonId === sid;
                      const isBusy = busySalonId === sid;
                      const isConfirmingDelete = confirmDeleteSalonId === sid;
                      const sLat = Number(s.lat);
                      const sLng = Number(s.lng);
                      const targetLabel =
                        s.gender_target === 'women'
                          ? 'زنانه'
                          : s.gender_target === 'both'
                            ? 'مردانه و زنانه'
                            : 'مردانه';
                      return (
                        <article
                          key={sid}
                          className={`bg-surface-container border rounded-xl p-4 flex flex-col gap-3 ${
                            isArchived ? 'border-[#F4B860]/45 opacity-85' : 'border-outline-variant'
                          }`}
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <h2 className="font-title text-title-md text-pearl">{String(s.name)}</h2>
                              {isVerified && <VerifiedBadge compact />}
                              {isArchived && (
                                <span className="font-label text-label-sm text-[#F4B860]">· بایگانی‌شده</span>
                              )}
                              <span className="text-label-sm text-on-surface-variant">
                                ({String(s.neighborhood)} • {targetLabel})
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setDetailSalonId(sid)}
                                className="min-h-[40px] px-3.5 rounded-xl bg-primary/15 border border-primary/45 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors"
                              >
                                پرونده کامل و ویرایش
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleSalonOpen(sid, isOpen)}
                                className={`min-h-[40px] px-3 rounded-xl font-label text-label-sm disabled:opacity-50 ${
                                  isOpen ? 'bg-primary/15 text-primary' : 'bg-error/15 text-error'
                                }`}
                              >
                                {isOpen ? 'باز' : 'بسته'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editing) {
                                    setEditingSalonId(null);
                                  } else {
                                    setEditingSalonId(sid);
                                    setEditName(String(s.name || ''));
                                    setEditShortLabel(String(s.short_label || ''));
                                    setEditNh(String(s.neighborhood || SHIRAZ_NEIGHBORHOODS[0]));
                                    setEditAddr(String(s.address || ''));
                                    setEditPrice(String(s.base_price || 180000));
                                    setEditHours(String(s.hours_label || ''));
                                    setEditPhone(String(s.phone || ''));
                                    setEditTg(String(s.telegram_handle || ''));
                                    setEditGender(
                                      s.gender_target === 'women' || s.gender_target === 'both'
                                        ? s.gender_target
                                        : 'men'
                                    );
                                    setEditVerified(isVerified);
                                    setEditLat(
                                      isValidIranCoords(sLat, sLng) ? sLat : DEFAULT_SHIRAZ_COORDS[0]
                                    );
                                    setEditLng(
                                      isValidIranCoords(sLat, sLng) ? sLng : DEFAULT_SHIRAZ_COORDS[1]
                                    );
                                  }
                                }}
                                className="min-h-[40px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                              >
                                {editing ? 'بستن' : 'ویرایش سریع'}
                              </button>
                              {canDeleteSalons && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleToggleSalonArchive(sid, isArchived)}
                                    className="min-h-[40px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-label-sm disabled:opacity-50"
                                  >
                                    {isArchived ? 'بازگردانی' : 'بایگانی'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmDeleteSalonId(isConfirmingDelete ? null : sid)}
                                    className="min-h-[40px] px-3 rounded-xl bg-error/10 border border-error/40 text-error font-label text-label-sm hover:bg-error/20 disabled:opacity-50"
                                  >
                                    حذف
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          {isConfirmingDelete && (
                            <div className="p-3 rounded-xl bg-error/10 border border-error/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <p className="font-body text-body-sm text-pearl">
                                آرایشگاه «{String(s.name)}» از سایت حذف شود؟
                                {isOwnerUser && ' اگر این سالن هیچ نوبت یا سفارشی نداشته باشد، می‌توانید آن را کاملاً پاک کنید.'}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteSalon(sid, 'soft')}
                                  className="min-h-[38px] px-3.5 rounded-xl bg-error text-white font-label text-label-sm disabled:opacity-50"
                                >
                                  حذف از سایت
                                </button>
                                {isOwnerUser && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteSalon(sid, 'permanent')}
                                    className="min-h-[38px] px-3.5 rounded-xl bg-surface-container border border-error text-error font-label text-label-sm disabled:opacity-50"
                                  >
                                    پاک‌سازی دائمی
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteSalonId(null)}
                                  className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                                >
                                  انصراف
                                </button>
                              </div>
                            </div>
                          )}
                          <p className="text-body-md text-on-surface-variant">
                            پایه قیمت: {formatToman(Number(s.base_price))} • ساعت کاری: {String(s.hours_label)} •{' '}
                            {String(s.address)}
                            {isValidIranCoords(sLat, sLng) && (
                              <span className="text-primary font-label text-label-sm mr-2 tabular-nums">
                                ({toFaDigits(sLat.toFixed(4))}°, {toFaDigits(sLng.toFixed(4))}°)
                              </span>
                            )}
                          </p>
                          {editing && (
                            <div className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  placeholder="نام سالن"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                />
                                <input
                                  type="text"
                                  maxLength={60}
                                  value={editShortLabel}
                                  onChange={(e) => setEditShortLabel(e.target.value)}
                                  placeholder="نام نمایشی روی نقشه"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                />
                                <select
                                  value={editNh}
                                  onChange={(e) => setEditNh(e.target.value)}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                >
                                  {adminNeighborhoodNames.map((nh) => (
                                    <option key={nh} value={nh}>
                                      {nh}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={editGender}
                                  onChange={(e) => setEditGender(e.target.value as 'men' | 'women' | 'both')}
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                >
                                  <option value="men">مردانه</option>
                                  <option value="women">زنانه</option>
                                  <option value="both">مردانه و زنانه</option>
                                </select>
                                <input
                                  type="number"
                                  value={editPrice}
                                  onChange={(e) => setEditPrice(e.target.value)}
                                  placeholder="قیمت پایه"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                                />
                                <input
                                  type="text"
                                  value={editHours}
                                  onChange={(e) => setEditHours(e.target.value)}
                                  placeholder="ساعت کاری"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                />
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editPhone}
                                  onChange={(e) => setEditPhone(e.target.value)}
                                  placeholder="تلفن سالن (اختیاری)"
                                  className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                                />
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={editAddr}
                                  onChange={(e) => setEditAddr(e.target.value)}
                                  placeholder="آدرس کامل"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                />
                                <div className="flex items-center gap-3">
                                  <input
                                    type="text"
                                    dir="ltr"
                                    value={editTg}
                                    onChange={(e) => setEditTg(e.target.value)}
                                    placeholder="@telegram_handle"
                                    className="flex-1 min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                  />
                                  <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0 font-label text-label-sm text-pearl">
                                    <input
                                      type="checkbox"
                                      checked={editVerified}
                                      onChange={(e) => setEditVerified(e.target.checked)}
                                      className="accent-[#19e6e6]"
                                    />
                                    <span>نشان تأییدشده</span>
                                  </label>
                                </div>
                              </div>
                              <SalonMapPicker
                                lat={editLat}
                                lng={editLng}
                                neighborhood={editNh}
                                heightClass="h-52"
                                onChange={({ lat, lng }) => {
                                  setEditLat(lat);
                                  setEditLng(lng);
                                }}
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingSalonId(null)}
                                  className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                                >
                                  انصراف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSaveSalonEdit(sid)}
                                  className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm"
                                >
                                  ذخیره تغییرات و موقعیت نقشه
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })
                    )}
                  </div>
                </section>
              )}

              {/* 2.5. GROUPED & CATEGORIZED BARBERS DIRECTORY */}
              {activeSection === 'barbers' && (
                <AdminBarbersDirectoryPanel onOpenSalonDetail={(id) => setDetailSalonId(id)} />
              )}

              {/* 3. PARTNER APPLICATIONS + REAL SIGNED SECURE DOCS */}
              {activeSection === 'partners' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">
                    درخواست‌های همکاری و مدارک امن
                  </h1>
                  {partners.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-8 text-center text-on-surface-variant">
                      درخواستی ثبت نشده است.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {partners.map((req) => {
                        const appId = String(req.id);
                        const docs = partnerDocs.filter((d) => d.application_id === appId);
                        return (
                          <article
                            key={appId}
                            className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-3"
                          >
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div>
                                <h2 className="font-title text-title-md text-pearl">{String(req.salon_name)}</h2>
                                <p className="text-label-sm text-on-surface-variant">
                                  مدیر: {String(req.owner_name)} • تماس: {String(req.phone)} • محله:{' '}
                                  {String(req.neighborhood)}
                                </p>
                              </div>
                              <span
                                className={`px-3 py-1 rounded-full font-label text-label-sm ${
                                  req.status === 'approved'
                                    ? 'bg-primary/15 text-primary'
                                    : req.status === 'rejected'
                                      ? 'bg-error/15 text-error'
                                      : 'bg-surface-container-low text-pearl'
                                }`}
                              >
                                {req.status === 'approved'
                                  ? 'تأییدشده'
                                  : req.status === 'rejected'
                                    ? 'ردشده'
                                    : 'در انتظار بررسی'}
                              </span>
                            </div>
                            <p className="text-body-md text-on-surface-variant">
                              آدرس: {String(req.address)} • تلگرام: {String(req.telegram_id || '—')}
                            </p>

                            {docs.length > 0 && (
                              <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3 flex flex-col gap-2">
                                <span className="font-label text-label-sm text-primary">
                                  مدارک بارگذاری‌شده (لینک امضاشده ۵ دقیقه‌ای):
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {docs.map((doc) => (
                                    <a
                                      key={doc.id}
                                      href={doc.signedUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-3 py-1.5 rounded-full bg-surface-container border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors"
                                    >
                                      <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                                        description
                                      </span>
                                      <span>
                                        {doc.doc_type}: {doc.original_filename} (
                                        {toFaDigits(Math.max(1, Math.round(doc.size_bytes / 1024)))} KB)
                                      </span>
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {req.status === 'pending' && (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => void handlePartnerAction(appId, 'approve')}
                                  className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm"
                                >
                                  تأیید، ساخت سالن و اعطای نقش آرایشگر
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handlePartnerAction(appId, 'reject')}
                                  className="min-h-[40px] px-5 rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm"
                                >
                                  رد درخواست
                                </button>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* 4. BOOKINGS MANAGEMENT */}
              {activeSection === 'bookings' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت نوبت‌های رزروشده</h1>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'all', label: 'همه' },
                        { id: 'pending', label: 'در انتظار' },
                        { id: 'active', label: 'تأییدشده/پیش‌رو' },
                        { id: 'completed', label: 'انجام‌شده' },
                        { id: 'closed', label: 'لغو/ردشده' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setBookingFilter(f.id)}
                        className={`min-h-[36px] px-4 rounded-full border font-label text-label-sm ${
                          bookingFilter === f.id
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-container border-outline-variant text-pearl'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    placeholder="جست‌وجو با کد پیگیری، نام مشتری یا سالن..."
                    value={bookingQuery}
                    onChange={(e) => setBookingQuery(e.target.value)}
                    className="min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />
                  <div className="flex flex-col gap-3">
                    {filteredBookings.map((b) => {
                      const bid = String(b.id);
                      const status = String(b.status);
                      return (
                        <article
                          key={bid}
                          className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                              <span dir="ltr" className="font-label text-label-sm text-primary">
                                {String(b.booking_code)}
                              </span>
                              <span className="font-title text-title-md text-pearl">
                                {String(b.customer_name)} ({String(b.customer_phone)})
                              </span>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-surface-container-low font-label text-label-sm text-primary">
                              {status}
                            </span>
                          </div>
                          <p className="text-body-md text-on-surface-variant">
                            {String(b.salon_name)} • {String(b.services_text)} • آرایشگر:{' '}
                            {String(b.barber_name)} • {formatJalaliDateTime(String(b.start_at))} •{' '}
                            <span className="text-primary tabular-nums">
                              {formatToman(Number(b.price))}
                            </span>
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {['approved', 'completed', 'canceled', 'rejected'].map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => void handleAppointmentStatus(bid, st)}
                                className="min-h-[34px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                              >
                                {st === 'approved'
                                  ? 'تأیید'
                                  : st === 'completed'
                                    ? 'تکمیل شد'
                                    : st === 'canceled'
                                      ? 'لغو'
                                      : 'رد'}
                              </button>
                            ))}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 5. ORDERS + COMMISSION LEDGER */}
              {activeSection === 'orders' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">مدیریت سفارشات و کمیسیون</h1>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">فروش ناخالص کل</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums">
                        {formatToman(orderTotals.gross)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">سهم خالص آرایشگاه‌یار</span>
                      <p className="font-title text-title-lg text-primary tabular-nums">
                        {formatToman(orderTotals.netPlatform)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">تسویه با آرایشگاه‌ها</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums">
                        {formatToman(orderTotals.sellerPayout)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'all', label: 'همه منابع' },
                        { id: 'warehouse', label: 'انبار مرکزی (۰٪ کمیسیون)' },
                        { id: 'partner', label: 'فروشندگان همکار' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setOrderSupplyFilter(s.id)}
                        className={`min-h-[36px] px-4 rounded-full border font-label text-label-sm ${
                          orderSupplyFilter === s.id
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-container border-outline-variant text-pearl'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="search"
                      placeholder="جست‌وجوی کد سفارش یا خریدار..."
                      value={orderQuery}
                      onChange={(e) => setOrderQuery(e.target.value)}
                      className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                    />
                    <select
                      value={orderFilter}
                      onChange={(e) => setOrderFilter(e.target.value as typeof orderFilter)}
                      className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                    >
                      <option value="all">همه وضعیت‌ها</option>
                      <option value="pending">در انتظار</option>
                      <option value="confirmed">تأییدشده</option>
                      <option value="preparing">در حال آماده‌سازی</option>
                      <option value="shipped">ارسال‌شده</option>
                      <option value="closed">تحویل/لغو</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-3">
                    {filteredOrders.map((ord) => (
                      <article
                        key={ord.id}
                        className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2.5"
                      >
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <span dir="ltr" className="font-label text-label-sm text-primary">
                              {ord.order_code}
                            </span>
                            <span className="font-title text-title-md text-pearl">
                              {ord.product_name} ({toFaDigits(ord.quantity)} عدد)
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-surface-container-low text-primary font-label text-label-sm">
                            {ord.status === 'pending'
                              ? 'در انتظار'
                              : ord.status === 'confirmed'
                                ? 'تأییدشده'
                                : ord.status === 'preparing'
                                  ? 'در حال آماده‌سازی'
                                  : ord.status === 'shipped'
                                    ? 'ارسال‌شده'
                                    : ord.status === 'delivered'
                                      ? 'تحویل‌شده'
                                      : 'لغوشده'}
                          </span>
                        </div>
                        <p className="text-body-md text-on-surface-variant tabular-nums">
                          خریدار: {ord.customer_name} ({ord.customer_phone}) • کل:{' '}
                          <span className="text-pearl">{formatToman(ord.total_price)}</span> • سهم پلتفرم:{' '}
                          <span className="text-primary">{formatToman(ord.platform_net_share)}</span> • سهم
                          فروشنده: {formatToman(ord.seller_payout)}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="یادداشت پیگیری یا دلیل لغو سفارش..."
                            value={orderNoteDrafts[ord.id] ?? ord.tracking_note ?? ''}
                            onChange={(e) =>
                              setOrderNoteDrafts((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                          />
                          <input
                            type="text"
                            dir="ltr"
                            placeholder="کد رهگیری مرسوله پستی / پیک (اختیاری)"
                            value={orderPostCodeDrafts[ord.id] ?? ord.tracking_code_post ?? ''}
                            onChange={(e) =>
                              setOrderPostCodeDrafts((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            className="min-h-[40px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(['confirmed', 'preparing', 'shipped', 'delivered', 'canceled'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => void handleOrderStatus(ord.id, st)}
                              className={`min-h-[38px] px-3 rounded-xl border font-label text-label-sm ${
                                st === 'canceled'
                                  ? 'bg-surface-container-low border-error/40 text-error'
                                  : ord.status === st
                                    ? 'bg-primary text-on-primary border-primary'
                                    : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                              }`}
                            >
                              {st === 'confirmed'
                                ? 'تأیید سفارش'
                                : st === 'preparing'
                                  ? 'در حال آماده‌سازی'
                                  : st === 'shipped'
                                    ? 'ارسال شد'
                                    : st === 'delivered'
                                      ? 'تحویل داده شد'
                                      : 'لغو و بازگشت موجودی'}
                            </button>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* 6. STORE & INVENTORY MANAGEMENT */}
              {activeSection === 'store' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <h1 className="font-headline text-headline-md text-pearl">
                      مدیریت کالاها، موجودی و کمیسیون
                    </h1>
                    {hasPermission('products.create') && (
                      <button
                        type="button"
                        onClick={() => setAddProdOpen(true)}
                        className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          add
                        </span>
                        <span>افزودن کالا</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(['all', 'warehouse', 'partner'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setProductSupplyFilter(st)}
                        className={`min-h-[36px] px-4 rounded-full border font-label text-label-sm ${
                          productSupplyFilter === st
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-container border-outline-variant text-pearl'
                        }`}
                      >
                        {st === 'all' ? 'همه' : st === 'warehouse' ? 'انبار مرکزی' : 'همکار'}
                      </button>
                    ))}
                  </div>

                  <input
                    type="search"
                    placeholder="جست‌وجوی کالا..."
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                  />

                  <div className="flex flex-col gap-3">
                    {filteredProducts.map((p) => {
                      const pid = String(p.id);
                      const editing = editingProdId === pid;
                      return (
                        <article
                          key={pid}
                          className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div>
                              <h2 className="font-title text-title-md text-pearl">{String(p.name)}</h2>
                              <p className="text-label-sm text-on-surface-variant tabular-nums">
                                {String(p.seller_name)} • قیمت: {formatToman(Number(p.price))}
                                {p.discount_price ? ` · قیمت با تخفیف: ${formatToman(Number(p.discount_price))}` : ''}
                                {' '}• موجودی: {toFaDigits(Number(p.stock_qty))} • کمیسیون:{' '}
                                {toFaDigits(Number(p.commission_rate))}٪
                                {p.sku ? ` · کد کالا: ${String(p.sku)}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {hasPermission('products.edit') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editing) {
                                      setEditingProdId(null);
                                    } else {
                                      setEditingProdId(pid);
                                      setEditProdPrice(String(p.price));
                                      setEditProdDiscountPrice(p.discount_price ? String(p.discount_price) : '');
                                      setEditProdSku(String(p.sku || ''));
                                      setEditProdStock(String(p.stock_qty));
                                      setEditProdCommission(String(p.commission_rate));
                                    }
                                  }}
                                  className="min-h-[34px] px-3 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                                >
                                  {editing ? 'بستن' : 'ویرایش و تصاویر'}
                                </button>
                              )}
                              {hasPermission('products.delete') && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteProduct(pid)}
                                  className="min-h-[34px] px-3 rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm"
                                >
                                  حذف
                                </button>
                              )}
                            </div>
                          </div>

                          {editing && (
                            <div className="flex flex-col gap-3 pt-3 border-t border-outline-variant">
                              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                                <input
                                  type="text"
                                  value={editProdSku}
                                  onChange={(e) => setEditProdSku(e.target.value)}
                                  placeholder="کد کالا"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                                />
                                <input
                                  type="number"
                                  value={editProdPrice}
                                  onChange={(e) => setEditProdPrice(e.target.value)}
                                  placeholder="قیمت (تومان)"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                                />
                                <input
                                  type="number"
                                  value={editProdDiscountPrice}
                                  onChange={(e) => setEditProdDiscountPrice(e.target.value)}
                                  placeholder="قیمت با تخفیف"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                                />
                                <input
                                  type="number"
                                  value={editProdStock}
                                  onChange={(e) => setEditProdStock(e.target.value)}
                                  placeholder="موجودی"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                                />
                                <input
                                  type="number"
                                  disabled={p.supply_type === 'warehouse'}
                                  value={editProdCommission}
                                  onChange={(e) => setEditProdCommission(e.target.value)}
                                  placeholder="کمیسیون ٪"
                                  className="min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums disabled:opacity-50"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSaveProductEdit(pid)}
                                  className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                                >
                                  ذخیره کالا
                                </button>
                              </div>
                              <MediaUploader
                                entityType="product_cover"
                                entityId={pid}
                                label="تصویر اصلی محصول"
                                onUploaded={() => void loadDashboard()}
                              />
                              <MediaUploader
                                entityType="product_gallery"
                                entityId={pid}
                                label="گالری تصاویر محصول"
                                multiple
                                onUploaded={() => void loadDashboard()}
                              />
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 7. COMPLAINTS & REVIEWS MODERATION */}
              {activeSection === 'complaints' && (
                <section className="flex flex-col gap-gutter-lg">
                  <div className="flex flex-col gap-gutter-md">
                    <h1 className="font-headline text-headline-md text-pearl">
                      رسیدگی به شکایات و گزارش‌ها
                    </h1>
                    <div className="flex flex-wrap gap-2">
                      {(['all', 'new', 'investigating', 'resolved'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setCmpFilter(st)}
                          className={`min-h-[36px] px-4 rounded-full border font-label text-label-sm ${
                            cmpFilter === st
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-pearl'
                          }`}
                        >
                          {st === 'all'
                            ? 'همه'
                            : st === 'new'
                              ? 'جدید'
                              : st === 'investigating'
                                ? 'در حال بررسی'
                                : 'حل‌شده'}
                        </button>
                      ))}
                    </div>

                    {filteredComplaints.map((c) => {
                      const cid = String(c.id);
                      return (
                        <article
                          key={cid}
                          className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2.5"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <span className="font-title text-title-md text-pearl">
                              <span dir="ltr" className="text-primary ml-2">
                                {String(c.tracking_code)}
                              </span>
                              {String(c.salon_name)} • {String(c.topic)}
                            </span>
                            <span className="font-label text-label-sm text-primary">{String(c.status)}</span>
                          </div>
                          <p className="text-body-md text-on-surface-variant">{String(c.description)}</p>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              placeholder="پاسخ رسمی پشتیبانی..."
                              value={replyDrafts[cid] ?? String(c.admin_reply || '')}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [cid]: e.target.value }))
                              }
                              className="flex-1 min-h-[40px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                            />
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleUpdateComplaint(cid, 'investigating')}
                                className="min-h-[40px] px-3 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                              >
                                در حال بررسی
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleUpdateComplaint(cid, 'resolved')}
                                className="min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                              >
                                ثبت نتیجه نهایی
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {/* Reviews Moderation Queue */}
                  {hasPermission('reviews.moderate') && (
                    <div className="flex flex-col gap-gutter-md pt-4 border-t border-outline-variant">
                      <h2 className="font-headline text-headline-md text-pearl">
                        تأیید و پایش نظرات مشتریان ({toFaDigits(reviews.length)})
                      </h2>
                      {reviews.map((rev) => {
                        const rid = String(rev.id);
                        return (
                          <article
                            key={rid}
                            className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2"
                          >
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <span className="font-title text-title-md text-pearl">
                                {String(rev.author_name)} — {String(rev.salon_name)} ({toFaDigits(Number(rev.rating))} از ۵)
                              </span>
                              <span className="font-label text-label-sm text-primary">
                                {String(rev.moderation_status)}
                              </span>
                            </div>
                            <p className="text-body-md text-on-surface-variant">{String(rev.comment)}</p>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => void handleModerateReview(rid, 'approved')}
                                className="min-h-[36px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                              >
                                تأیید و انتشار
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleModerateReview(rid, 'rejected')}
                                className="min-h-[36px] px-4 rounded-full bg-surface-container-low border border-outline text-error font-label text-label-sm"
                              >
                                رد نظر
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* 8. CONTACT MESSAGES */}
              {activeSection === 'messages' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">پیام‌های تماس کاربران</h1>
                  {contactMessages.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-8 text-center text-on-surface-variant">
                      پیامی ثبت نشده است.
                    </div>
                  ) : (
                    contactMessages.map((m) => {
                      const mid = String(m.id);
                      const isRead = Number(m.is_read) === 1;
                      return (
                        <article
                          key={mid}
                          className={`bg-surface-container border rounded-lg p-4 flex flex-col gap-2 ${
                            isRead ? 'border-outline-variant' : 'border-primary/50'
                          }`}
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <span className="font-title text-title-md text-pearl">
                              {String(m.name)} ({String(m.phone)})
                            </span>
                            {!isRead && (
                              <button
                                type="button"
                                onClick={() => void handleMarkMessageRead(mid)}
                                className="min-h-[34px] px-3 rounded-full bg-primary text-on-primary font-label text-label-sm"
                              >
                                علامت به‌عنوان خوانده‌شده
                              </button>
                            )}
                          </div>
                          <p className="text-body-md text-on-surface-variant">{String(m.message)}</p>
                        </article>
                      );
                    })
                  )}
                </section>
              )}

              {/* 9. USERS MANAGEMENT */}
              {activeSection === 'users' && (
                <section className="flex flex-col gap-gutter-md">
                  <div>
                    <h1 className="font-headline text-headline-md text-pearl">مدیریت کاربران و اطلاعات حساب</h1>
                    <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                      دسته‌بندی کاربران بر اساس نقش و وضعیت تأیید ایمیل
                    </p>
                  </div>

                  {/* Summary Stats */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-0.5">
                      <span className="font-label text-label-sm text-on-surface-variant">کل کاربران</span>
                      <span className="font-title text-title-lg text-pearl tabular-nums">
                        {toFaDigits(userEmailStats.total)}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container border border-[#32C48D]/30 flex flex-col gap-0.5">
                      <span className="font-label text-label-sm text-[#32C48D]">ایمیل تأییدشده</span>
                      <span className="font-title text-title-lg text-pearl tabular-nums">
                        {toFaDigits(userEmailStats.verified)}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container border border-[#F4B860]/30 flex flex-col gap-0.5">
                      <span className="font-label text-label-sm text-[#F4B860]">در انتظار تأیید ایمیل</span>
                      <span className="font-title text-title-lg text-pearl tabular-nums">
                        {toFaDigits(userEmailStats.unverified)}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-0.5">
                      <span className="font-label text-label-sm text-on-surface-variant">بدون ایمیل</span>
                      <span className="font-title text-title-lg text-pearl tabular-nums">
                        {toFaDigits(userEmailStats.missing)}
                      </span>
                    </div>
                  </div>

                  <input
                    type="search"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="جست‌وجو در نام، ایمیل یا شماره موبایل..."
                    className="w-full min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />

                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="font-label text-label-sm text-on-surface-variant ml-1">نقش:</span>
                      {(['all', 'customer', 'barber', 'admin'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setUserRoleFilter(r)}
                          className={`min-h-[36px] px-4 rounded-xl border font-label text-label-sm ${
                            userRoleFilter === r
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                          }`}
                        >
                          {r === 'all'
                            ? 'همه'
                            : r === 'customer'
                              ? 'مشتریان'
                              : r === 'barber'
                                ? 'آرایشگران'
                                : 'مدیران'}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="font-label text-label-sm text-on-surface-variant ml-1">وضعیت ایمیل:</span>
                      {(
                        [
                          { id: 'all', label: 'همه' },
                          { id: 'verified', label: `تأییدشده (${toFaDigits(userEmailStats.verified)})` },
                          { id: 'unverified', label: `تأییدنشده (${toFaDigits(userEmailStats.unverified)})` },
                          { id: 'missing', label: `بدون ایمیل (${toFaDigits(userEmailStats.missing)})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setUserEmailFilter(f.id)}
                          className={`min-h-[34px] px-3.5 rounded-xl border font-label text-label-sm ${
                            userEmailFilter === f.id
                              ? 'bg-primary/20 text-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-on-surface-variant hover:border-primary'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredUsers.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center text-on-surface-variant">
                      کاربری مطابق فیلترهای انتخاب‌شده یافت نشد.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {filteredUsers.map((u) => (
                        <article
                          key={u.id}
                          className="bg-surface-container border border-outline-variant rounded-xl p-4 flex items-center justify-between flex-wrap gap-3"
                        >
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center flex-wrap gap-2">
                              <p className="font-title text-title-md text-pearl">{u.full_name}</p>
                              <span
                                className={`font-label text-label-sm px-2 py-0.5 rounded-md border ${
                                  !u.email
                                    ? 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                                    : u.email_verified_at
                                      ? 'bg-[#32C48D]/15 border-[#32C48D]/40 text-[#32C48D]'
                                      : 'bg-[#F4B860]/15 border-[#F4B860]/40 text-[#F4B860]'
                                }`}
                              >
                                {!u.email
                                  ? 'بدون ایمیل'
                                  : u.email_verified_at
                                    ? 'ایمیل تأییدشده'
                                    : 'ایمیل تأییدنشده'}
                              </span>
                              {u.totp_enabled === 1 && (
                                <span className="font-label text-label-sm px-2 py-0.5 rounded-md bg-primary/15 border border-primary/35 text-primary">
                                  دومرحله‌ای فعال
                                </span>
                              )}
                            </div>
                            <p className="font-label text-label-sm text-on-surface-variant flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {u.email && <span dir="ltr">{u.email}</span>}
                              {u.phone && (
                                <span dir="ltr" className="tabular-nums">
                                  {u.phone}
                                </span>
                              )}
                              <span>
                                · نقش:{' '}
                                {u.role === 'owner'
                                  ? 'مالک'
                                  : u.role === 'admin'
                                    ? 'مدیر'
                                    : u.role === 'barber'
                                      ? 'آرایشگر'
                                      : 'مشتری'}
                              </span>
                            </p>
                          </div>
                          {u.role !== 'owner' && (
                            <button
                              type="button"
                              onClick={() => void handleToggleUserActive(u.id)}
                              className={`min-h-[36px] px-4 rounded-xl border font-label text-label-sm shrink-0 ${
                                u.is_active === 1
                                  ? 'bg-surface-container-low border-error/40 text-error'
                                  : 'bg-primary/15 border-primary/40 text-primary'
                              }`}
                            >
                              {u.is_active === 1 ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                            </button>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 10. REPORTS & NEIGHBORHOODS */}
              {activeSection === 'reports' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <h1 className="font-headline text-headline-md text-pearl">آمار محله‌ها و دفتر کل</h1>
                    {hasPermission('salons.manage') && (
                      <button
                        type="button"
                        onClick={() => {
                          setNhModalError(null);
                          setNeighborhoodsOpen(true);
                        }}
                        className="min-h-[40px] px-4 rounded-full bg-primary/15 border border-primary/45 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          location_city
                        </span>
                        <span>افزودن یا ویرایش محله‌های شیراز</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">توزیع سالن‌ها در محله‌های شیراز</h2>
                      {neighborhoodStats.map(([nh, count]) => (
                        <div key={nh} className="flex justify-between text-body-md">
                          <span className="text-on-surface-variant">{nh}</span>
                          <span className="text-primary tabular-nums">{toFaDigits(count)} سالن</span>
                        </div>
                      ))}
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">آخرین اسناد دفتر کل مالی</h2>
                      {ledger.slice(0, 6).map((l) => (
                        <div key={l.id} className="flex justify-between text-label-sm border-b border-outline-variant pb-1.5">
                          <span className="text-pearl">{l.note}</span>
                          <span className="text-primary tabular-nums">{formatToman(l.net_platform_amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 11. CONTENT & BROADCAST NOTIFICATIONS */}
              {activeSection === 'content' && (
                <section className="flex flex-col gap-gutter-lg">
                  <h1 className="font-headline text-headline-md text-pearl">محتوا و ارسال اعلان</h1>

                  {hasPermission('notifications.send') && (
                    <form
                      onSubmit={handleSendNotification}
                      className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-3"
                    >
                      <h2 className="font-title text-title-md text-pearl">ارسال پیام / اعلان درون‌برنامه‌ای</h2>
                      <input
                        type="text"
                        required
                        placeholder="عنوان اعلان"
                        value={notifTitle}
                        onChange={(e) => setNotifTitle(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                      <textarea
                        rows={3}
                        required
                        placeholder="متن پیام برای همه کاربران یا کاربر مشخص..."
                        value={notifBody}
                        onChange={(e) => setNotifBody(e.target.value)}
                        className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      />
                      <select
                        value={notifUserId}
                        onChange={(e) => setNotifUserId(e.target.value)}
                        className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                      >
                        <option value="">ارسال همگانی به همه کاربران فعال</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.full_name} ({u.email || u.phone})
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="self-start min-h-[42px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md"
                      >
                        ارسال اعلان
                      </button>
                    </form>
                  )}
                </section>
              )}

              {/* 12. SITE PAGES ENABLE / DISABLE & MAINTENANCE */}
              {activeSection === 'pages' && (
                <PageControlsManager endpoint="/api/v1/admin/page-controls" onSaved={showToast} />
              )}

              {/* 13. FULL APPEARANCE, LOGO, THEME & LINKS */}
              {activeSection === 'settings' && (
                <SiteAppearanceManager onSaved={showToast} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Add Salon Modal with Interactive Map Picker */}
      {addSalonOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="افزودن آرایشگاه روی نقشه"
        >
          <form
            onSubmit={handleCreateSalon}
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-3 my-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-pearl">افزودن آرایشگاه جدید روی نقشه</h2>
              <button
                type="button"
                onClick={() => setAddSalonOpen(false)}
                aria-label="بستن پنجره"
                className="w-9 h-9 rounded-full bg-surface-container-low border border-outline text-secondary hover:text-primary flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="نام سالن"
                value={newSalonName}
                onChange={(e) => setNewSalonName(e.target.value)}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
              <select
                value={newSalonNh}
                onChange={(e) => {
                  const nh = e.target.value;
                  setNewSalonNh(nh);
                  const coords = neighborhoodCoords[nh] || SHIRAZ_NEIGHBORHOOD_COORDS[nh];
                  if (coords) {
                    setNewSalonLat(coords[0]);
                    setNewSalonLng(coords[1]);
                  }
                }}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              >
                {adminNeighborhoodNames.map((nh) => (
                  <option key={nh} value={nh}>
                    {nh}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              maxLength={60}
              placeholder="نام نمایشی روی نقشه (اختیاری — مثال: امیرکبیر ۴٫۸)"
              value={newSalonShortLabel}
              onChange={(e) => setNewSalonShortLabel(e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
            <input
              type="text"
              required
              placeholder="آدرس کامل (خیابان، کوچه، پلاک)"
              value={newSalonAddr}
              onChange={(e) => setNewSalonAddr(e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="number"
                value={newSalonPrice}
                onChange={(e) => setNewSalonPrice(e.target.value)}
                placeholder="قیمت پایه (تومان)"
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="text"
                value={newSalonHours}
                onChange={(e) => setNewSalonHours(e.target.value)}
                placeholder="ساعت کاری"
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
              <select
                value={newSalonGender}
                onChange={(e) => setNewSalonGender(e.target.value as 'men' | 'women' | 'both')}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              >
                <option value="men">آرایشگاه مردانه</option>
                <option value="women">آرایشگاه زنانه</option>
                <option value="both">مردانه و زنانه</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="tel"
                dir="ltr"
                value={newSalonPhone}
                onChange={(e) => setNewSalonPhone(e.target.value)}
                placeholder="شماره تماس سالن (اختیاری)"
                className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="text"
                dir="ltr"
                value={newSalonTg}
                onChange={(e) => setNewSalonTg(e.target.value)}
                placeholder="@telegram_handle"
                className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
            </div>

            <SalonMapPicker
              lat={newSalonLat}
              lng={newSalonLng}
              neighborhood={newSalonNh}
              heightClass="h-52"
              onChange={({ lat, lng }) => {
                setNewSalonLat(lat);
                setNewSalonLng(lng);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant">
              <div className="sm:col-span-2 flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-primary">
                  کد اختصاصی تحویل به صاحب آرایشگاه (خودکار ساخته می‌شود)
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  بلافاصله پس از ثبت، یک کد یک‌بارمصرف و لینک مستقیم دریافت می‌کنید تا به صاحب سالن بدهید.
                </span>
              </div>
              <input
                type="tel"
                dir="ltr"
                value={newSalonOwnerPhone}
                onChange={(e) => setNewSalonOwnerPhone(e.target.value)}
                placeholder="موبایل صاحب سالن برای قفل کد (اختیاری)"
                className="min-h-[42px] px-3 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="text"
                value={newSalonOwnerNote}
                onChange={(e) => setNewSalonOwnerNote(e.target.value)}
                placeholder="یادداشت گیرنده، مثلاً آقای رضایی (اختیاری)"
                className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
              />
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer font-label text-label-sm text-pearl">
              <input
                type="checkbox"
                checked={newSalonVerified}
                onChange={(e) => setNewSalonVerified(e.target.checked)}
                className="accent-[#19e6e6]"
              />
              <span>دریافت نشان تأییدشده آرایشگاه‌یار بلافاصله پس از ثبت</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddSalonOpen(false)}
                className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm"
              >
                ثبت سالن روی نقشه
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Newly Created Salon Claim Code Modal */}
      {createdClaimModal && (
        <div
          className="fixed inset-0 z-50 bg-surface/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="کد اختصاصی تحویل آرایشگاه"
        >
          <div className="w-full max-w-xl">
            <AdminSalonClaimInviteCard
              salonName={createdClaimModal.salonName}
              invite={createdClaimModal.invite}
              onClose={() => setCreatedClaimModal(null)}
            />
          </div>
        </div>
      )}

      {/* Shiraz Neighborhoods Manager Modal */}
      {neighborhoodsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="مدیریت محله‌های شیراز"
        >
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4 my-auto">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
              <div>
                <h2 className="font-title text-title-lg text-pearl">مدیریت محله‌های شیراز</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  محله‌های جدید را با مختصات روی نقشه اضافه کنید تا در صفحه اصلی، جست‌وجو، فرم ثبت سالن و پنل‌ها نمایش داده شوند.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNeighborhoodsOpen(false)}
                aria-label="بستن پنجره"
                className="w-9 h-9 rounded-full bg-surface-container-low border border-outline text-secondary hover:text-primary flex items-center justify-center shrink-0"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {nhModalError && (
              <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-sm">
                {nhModalError}
              </div>
            )}

            {/* Add New Neighborhood Form */}
            <form
              onSubmit={handleCreateNeighborhood}
              className="bg-surface-container-low border border-primary/35 rounded-xl p-4 flex flex-col gap-3"
            >
              <h3 className="font-title text-title-md text-pearl">افزودن محله جدید</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="نام محله (مثلاً قدوسی غربی، صدرا، عفیف‌آباد)"
                  value={newNhName}
                  onChange={(e) => setNewNhName(e.target.value)}
                  className="sm:col-span-2 min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  max={9999}
                  placeholder="ترتیب نمایش (مثلاً ۷۰)"
                  value={newNhSortOrder}
                  onChange={(e) => setNewNhSortOrder(e.target.value)}
                  className="min-h-[42px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
              </div>

              <SalonMapPicker
                lat={newNhLat}
                lng={newNhLng}
                heightClass="h-48"
                onChange={({ lat, lng }) => {
                  setNewNhLat(lat);
                  setNewNhLng(lng);
                }}
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={nhSaving}
                  className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                >
                  {nhSaving ? 'در حال ثبت...' : 'افزودن محله به شیراز'}
                </button>
              </div>
            </form>

            {/* Existing Neighborhoods List */}
            <div className="flex flex-col gap-2.5">
              <h3 className="font-title text-title-md text-pearl">
                محله‌های ثبت‌شده ({toFaDigits(adminNeighborhoods.length)})
              </h3>
              {adminNeighborhoods.map((nh) => {
                const isEditing = editingNhId === nh.id;
                const isConfirmDelete = confirmDeleteNhId === nh.id;
                const salonCount = salons.filter((s) => String(s.neighborhood) === nh.name).length;

                return (
                  <article
                    key={nh.id}
                    className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-title text-title-md text-pearl">{nh.name}</span>
                          <span className="font-label text-label-sm text-primary tabular-nums">
                            · {toFaDigits(salonCount)} سالن
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                              nh.isActive
                                ? 'bg-primary/15 text-primary'
                                : 'bg-surface-container text-on-surface-variant'
                            }`}
                          >
                            {nh.isActive ? 'فعال' : 'غیرفعال'}
                          </span>
                        </div>
                        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                          مرکز محله: {toFaDigits(Number(nh.lat).toFixed(4))}°, {toFaDigits(Number(nh.lng).toFixed(4))}°
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={nhSaving}
                          onClick={() => void handleToggleNeighborhoodActive(nh)}
                          className="min-h-[34px] px-3 rounded-full bg-surface-container border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                        >
                          {nh.isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingNhId(null);
                            } else {
                              setEditingNhId(nh.id);
                              setEditNhName(nh.name);
                              setEditNhSortOrder(String(nh.sortOrder ?? 100));
                              setEditNhLat(nh.lat);
                              setEditNhLng(nh.lng);
                            }
                          }}
                          className="min-h-[34px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary"
                        >
                          {isEditing ? 'بستن' : 'ویرایش'}
                        </button>

                        {isConfirmDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={nhSaving}
                              onClick={() => void handleDeleteNeighborhood(nh.id)}
                              className="min-h-[34px] px-3 rounded-full bg-error text-on-primary font-label text-label-sm"
                            >
                              تأیید حذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNhId(null)}
                              className="min-h-[34px] px-3 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
                            >
                              لغو
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={nhSaving || salonCount > 0}
                            title={
                              salonCount > 0
                                ? 'ابتدا محله آرایشگاه‌های متصل را تغییر دهید'
                                : 'حذف محله'
                            }
                            onClick={() => setConfirmDeleteNhId(nh.id)}
                            className="min-h-[34px] px-3 rounded-full bg-surface-container border border-error/40 text-error font-label text-label-sm disabled:opacity-40"
                          >
                            حذف
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing && (
                      <div className="flex flex-col gap-2.5 pt-2.5 border-t border-outline-variant">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={editNhName}
                            onChange={(e) => setEditNhName(e.target.value)}
                            placeholder="نام محله"
                            className="sm:col-span-2 min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface"
                          />
                          <input
                            type="number"
                            value={editNhSortOrder}
                            onChange={(e) => setEditNhSortOrder(e.target.value)}
                            placeholder="ترتیب نمایش"
                            className="min-h-[40px] px-3 bg-surface-container border border-outline-variant rounded-md text-on-surface tabular-nums"
                          />
                        </div>
                        <SalonMapPicker
                          lat={editNhLat}
                          lng={editNhLng}
                          heightClass="h-44"
                          onChange={({ lat, lng }) => {
                            setEditNhLat(lat);
                            setEditNhLng(lng);
                          }}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingNhId(null)}
                            className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm"
                          >
                            انصراف
                          </button>
                          <button
                            type="button"
                            disabled={nhSaving}
                            onClick={() => void handleSaveNeighborhoodEdit(nh.id)}
                            className="min-h-[38px] px-4 rounded-full bg-primary text-on-primary font-label text-label-sm"
                          >
                            ذخیره تغییرات محله
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Add Product Modal */}
      {addProdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateProduct}
            className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-4 sm:p-gutter-lg flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="font-title text-title-lg text-pearl">افزودن کالای جدید</h2>
            <input
              type="text"
              required
              placeholder="نام کالا"
              value={newProdName}
              onChange={(e) => setNewProdName(e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="number"
                required
                min={10000}
                placeholder="قیمت اصلی (تومان)"
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="number"
                min={0}
                placeholder="قیمت با تخفیف (اختیاری)"
                value={newProdDiscountPrice}
                onChange={(e) => setNewProdDiscountPrice(e.target.value)}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="number"
                required
                min={0}
                placeholder="موجودی"
                value={newProdStock}
                onChange={(e) => setNewProdStock(e.target.value)}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <input
                type="text"
                placeholder="کد اختصاصی کالا (اختیاری)"
                value={newProdSku}
                onChange={(e) => setNewProdSku(e.target.value)}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
            </div>
            <select
              value={newProdCat}
              onChange={(e) => setNewProdCat(e.target.value)}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            >
              {STORE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
            <select
              value={newProdSupplyType}
              onChange={(e) => setNewProdSupplyType(e.target.value as 'warehouse' | 'partner')}
              className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            >
              <option value="warehouse">انبار مرکزی آرایشگاه‌یار (۰٪ کمیسیون)</option>
              <option value="partner">فروشنده همکار (دارای کمیسیون)</option>
            </select>
            {newProdSupplyType === 'partner' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={newProdSeller}
                  onChange={(e) => setNewProdSeller(e.target.value)}
                  className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
                >
                  {salons.map((s) => (
                    <option key={String(s.id)} value={String(s.id)}>
                      {String(s.name)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={newProdCommission}
                  onChange={(e) => setNewProdCommission(e.target.value)}
                  placeholder="کمیسیون ٪"
                  className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddProdOpen(false)}
                className="min-h-[40px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 rounded-full bg-primary text-on-primary font-label text-label-sm"
              >
                ثبت کالا
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Comprehensive Salon Detail Modal (Images, Owner, Barber Assignment, Services, Working Hours, Archive) */}
      {detailSalonId && (
        <AdminSalonDetailModal
          salonId={detailSalonId}
          neighborhoodNames={adminNeighborhoodNames}
          canEdit={hasPermission('salons.edit') || hasPermission('salons.manage')}
          canArchive={hasPermission('salons.archive') || hasPermission('salons.manage')}
          canVerify={hasPermission('salons.verify') || hasPermission('salons.manage')}
          canAssignBarbers={
            hasPermission('barbers.assign') ||
            hasPermission('barbers.manage') ||
            hasPermission('salons.manage')
          }
          canDelete={canDeleteSalons}
          isOwner={isOwnerUser}
          onClose={() => setDetailSalonId(null)}
          onChanged={(msg) => {
            showToast(msg);
            void Promise.all([loadDashboard(), refreshBootstrap()]);
          }}
          onDeleted={(msg) => {
            setDetailSalonId(null);
            showToast(msg);
            void Promise.all([loadDashboard(), refreshBootstrap()]);
          }}
        />
      )}

      {/* Mobile Slide-Up Menu Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-surface/80 backdrop-blur-sm flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="فهرست کامل بخش‌های پنل مدیریت"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-surface-container border-t border-outline rounded-t-2xl p-4 flex flex-col gap-2 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-outline-variant">
              <span className="font-title text-title-md text-pearl">بخش‌های پنل مدیریت کل</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] px-3 rounded-xl text-on-surface-variant hover:text-pearl"
              >
                بستن
              </button>
            </div>
            <div className="flex flex-col gap-4">
              {visibleNavGroups.map((group) => (
                <div key={group.title} className="flex flex-col gap-2">
                  <span className="font-label text-label-sm text-on-surface-variant px-1">
                    {group.title}
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.map((item) => {
                      const active = activeSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            navigate(
                              item.id === 'overview'
                                ? PORTAL_ROUTES.admin
                                : `${PORTAL_ROUTES.admin}/${item.id}`
                            );
                          }}
                          className={`min-h-[46px] px-3 rounded-xl font-label text-label-sm flex items-center gap-2 text-right border ${
                            active
                              ? 'bg-primary/15 border-primary text-primary'
                              : 'bg-surface-container-low border-outline-variant text-pearl'
                          }`}
                        >
                          <span className="material-symbols-outlined text-title-sm shrink-0" aria-hidden="true">
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="منوی پنل مدیریت موبایل"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-outline"
      >
        <div className="grid grid-cols-5 h-16 px-1 gap-1 items-center">
          {visibleNav.slice(0, 4).map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  navigate(
                    item.id === 'overview'
                      ? PORTAL_ROUTES.admin
                      : `${PORTAL_ROUTES.admin}/${item.id}`
                  )
                }
                className={`min-h-[44px] px-1 rounded-xl font-label text-[11px] flex flex-col items-center justify-center gap-0.5 ${
                  active ? 'text-primary bg-primary/15' : 'text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[44px] px-1 rounded-xl font-label text-[11px] flex flex-col items-center justify-center gap-0.5 ${
              visibleNav.slice(4).some((i) => i.id === activeSection)
                ? 'text-primary bg-primary/15'
                : 'text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              apps
            </span>
            <span>سایر</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
