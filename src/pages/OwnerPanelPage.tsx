import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GoogleLogo } from '../components/GoogleLogo';
import { OwnerAdminsSection } from '../components/dashboard/owner-panel/OwnerAdminsSection';
import { OwnerOverviewSection } from '../components/dashboard/owner-panel/OwnerOverviewSection';
import { OwnerSupervisionSection } from '../components/dashboard/owner-panel/OwnerSupervisionSection';
import {
  StoreManagementPanel,
  SiteAppearanceManager,
  AdminSalonDetailModal,
  type OwnerSectionId,
  OWNER_NAV_GROUPS,
  OWNER_NAV,
  ROLE_LABELS_FA,
  PermissionMatrixEditor,
} from '../components/dashboard/owner-panel/shared';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AdminBarbersDirectoryPanel } from '../components/dashboard/admin/AdminBarbersDirectoryPanel';
import { CustomerSupportPanel } from '../components/dashboard/admin/CustomerSupportPanel';
import { DiscountCodesPanel } from '../components/dashboard/admin/DiscountCodesPanel';
import { SeoPanel } from '../components/dashboard/seo/SeoPanel';
import { PartnerApplicationsPanel } from '../components/dashboard/admin/PartnerApplicationsPanel';
import { OwnerUsersPanel } from '../components/dashboard/owner/OwnerUsersPanel';
import { PanelToolSearch } from '../components/dashboard/PanelToolSearch';
import { PanelHeading, PanelMobileMenu, PanelStat, SettingsGroup } from '../components/dashboard/PanelSettings';
import {
  PANEL_IDENTITY_META,
  PanelSwitcherBar,
} from '../components/dashboard/PanelIdentityBanner';
import { PageControlsManager } from '../components/PageControlsManager';
import { PasswordInput } from '../components/PasswordInput';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { LoadingState } from '../components/ui';
import { useApp } from '../context/AppContext';
import { formatToman, SHIRAZ_NEIGHBORHOODS, toFaDigits } from '../data/mockData';
import {
  ADMIN_ROLE_PRESETS,
  detectAdminPreset,
  PERM_LABELS,
  type AdminRolePreset,
} from '../lib/adminRoles';
import {
  apiFetch,
  formatJalaliDateTime,
  type AdminDashboardPayload,
  type IntegrationItem,
  type OwnerDashboardPayload,
} from '../lib/api';
import { buildOwnerToolItems } from '../lib/panelNav';
import { PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

export default function OwnerPanelPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { authUser, siteSettings, neighborhoodOptions, refreshBootstrap, logout } = useApp();

  const activeSection: OwnerSectionId = OWNER_NAV.some((item) => item.id === section)
    ? (section as OwnerSectionId)
    : 'overview';

  const [data, setData] = useState<OwnerDashboardPayload | null>(null);
  const [ledgerRows, setLedgerRows] = useState<AdminDashboardPayload['ledger']>([]);
  const [pendingPartnersCount, setPendingPartnersCount] = useState<number>(0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);
  const [openSupportCount, setOpenSupportCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Commission state
  const [commissionRateInput, setCommissionRateInput] = useState<number>(12);
  const [applyToExistingPartner, setApplyToExistingPartner] = useState(false);
  const [savingCommission, setSavingCommission] = useState(false);

  // Supervision filters & actions
  const [supervisionTab, setSupervisionTab] = useState<'salons' | 'users' | 'orders'>('salons');
  const [supervisionQuery, setSupervisionQuery] = useState('');
  const [userEmailFilter, setUserEmailFilter] = useState<'all' | 'verified' | 'unverified' | 'missing'>('all');
  const [detailSalonId, setDetailSalonId] = useState<string | null>(null);
  const [confirmDeleteSalonId, setConfirmDeleteSalonId] = useState<string | null>(null);
  const [busySalonId, setBusySalonId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Audit filters
  const [auditQuery, setAuditQuery] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState('');
  const [filteredAuditLogs, setFilteredAuditLogs] = useState<OwnerDashboardPayload['auditLogs'] | null>(null);

  // Admin filters
  const [adminSearch, setAdminSearch] = useState('');
  const [adminPresetFilter, setAdminPresetFilter] = useState<string>('all');
  const [confirmDeleteAdminId, setConfirmDeleteAdminId] = useState<string | null>(null);

  // Create Admin Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPerms, setNewPerms] = useState<string[]>(
    ADMIN_ROLE_PRESETS[0].permissions
  );
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Edit Admin Permissions Modal
  const [editingAdminId, setEditingAdminId] = useState<string | null>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ownerRes, adminRes] = await Promise.all([
        apiFetch<OwnerDashboardPayload>('/api/v1/owner/dashboard'),
        apiFetch<AdminDashboardPayload>('/api/v1/admin/dashboard').catch(() => null),
      ]);
      setData(ownerRes);
      setCommissionRateInput(ownerRes.stats.defaultCommissionRate ?? 12);
      setFilteredAuditLogs(null);
      if (adminRes?.ledger) {
        setLedgerRows(adminRes.ledger);
      }
      if (typeof ownerRes.stats.pendingPartnersCount === 'number') {
        setPendingPartnersCount(ownerRes.stats.pendingPartnersCount);
      } else if (adminRes?.partnerApplications) {
        setPendingPartnersCount(
          adminRes.partnerApplications.filter((p) => String(p.status || 'pending') === 'pending').length
        );
      }
      if (typeof ownerRes.stats.pendingOrdersCount === 'number') {
        setPendingOrdersCount(ownerRes.stats.pendingOrdersCount);
      } else if (adminRes?.orders) {
        setPendingOrdersCount(
          adminRes.orders.filter((o) => String(o.status || 'pending') === 'pending').length
        );
      }
      if (
        typeof ownerRes.stats.openComplaintsCount === 'number' ||
        typeof ownerRes.stats.unreadMessagesCount === 'number'
      ) {
        setOpenSupportCount(
          Number(ownerRes.stats.openComplaintsCount ?? 0) +
            Number(ownerRes.stats.unreadMessagesCount ?? 0)
        );
      } else if (adminRes) {
        const openCmp = (adminRes.complaints ?? []).filter(
          (c) => c.status === 'new' || c.status === 'investigating'
        ).length;
        const unreadMsg = (adminRes.contactMessages ?? []).filter(
          (m) => Number(m.is_read) !== 1
        ).length;
        setOpenSupportCount(openCmp + unreadMsg);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات پنل مالک');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const openCreateModalWithPreset = (presetId?: AdminRolePreset['id']) => {
    const preset = ADMIN_ROLE_PRESETS.find((p) => p.id === presetId) ?? ADMIN_ROLE_PRESETS[0];
    const avail = data?.health.availablePermissions ?? Object.keys(PERM_LABELS);
    if (preset.id === 'executive_manager') {
      setNewPerms([...avail]);
    } else if (preset.id !== 'custom') {
      setNewPerms(preset.permissions.filter((p) => avail.includes(p)));
    }
    setCreateOpen(true);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPerms.length === 0) {
      setErrorMsg('لطفاً حداقل یک مجوز برای مدیر جدید انتخاب کنید.');
      return;
    }
    setSavingAdmin(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/owner/admins', {
        method: 'POST',
        body: JSON.stringify({
          full_name: newFullName.trim(),
          email: newEmail.trim(),
          phone: newPhone.trim(),
          password: newPassword,
          permissions: newPerms,
        }),
      });
      setCreateOpen(false);
      setNewFullName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewPerms(ADMIN_ROLE_PRESETS[0].permissions);
      await loadDashboard();
      showToast('حساب مدیر جدید با دسترسی‌های انتخاب‌شده ساخته شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ساخت حساب مدیر ناموفق بود.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!editingAdminId) return;
    setSavingAdmin(true);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/owner/admins/${editingAdminId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: editPerms }),
      });
      setEditingAdminId(null);
      await loadDashboard();
      showToast('نقش و مجوزهای مدیر با موفقیت به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی مجوزها ناموفق بود.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (adminId: string) => {
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/users/${adminId}/toggle-active`, { method: 'PATCH' });
      await loadDashboard();
      showToast('وضعیت فعالیت حساب مدیر تغییر یافت.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود.');
    }
  };

  const handleDeleteAdmin = async (adminId: string) => {
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/owner/admins/${encodeURIComponent(adminId)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteAdminId(null);
      await loadDashboard();
      showToast('حساب مدیر با موفقیت حذف و نشست‌های آن بسته شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف حساب مدیر انجام نشد.');
    }
  };

  const handleToggleFlag = async (key: string, currentEnabled: boolean) => {
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/owner/feature-flags/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !currentEnabled }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      if (key === 'women_section') {
        showToast(
          !currentEnabled
            ? 'بخش آرایشگاه‌های زنانه فعال شد و در فهرست سالن‌ها نمایش داده می‌شود.'
            : 'بخش آرایشگاه‌های زنانه غیرفعال شد و سایت روی نسخه مردانه قرار گرفت.'
        );
      } else {
        showToast('وضعیت امکان موردنظر به‌روزرسانی شد.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود.');
    }
  };

  const handleUpdateIntegration = async (
    provider: string,
    status: IntegrationItem['status']
  ) => {
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/owner/integrations/${encodeURIComponent(provider)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('وضعیت سرویس خارجی ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت سرویس ناموفق بود.');
    }
  };

  const handleSaveCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCommission(true);
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/owner/commission', {
        method: 'PUT',
        body: JSON.stringify({
          defaultCommissionRate: commissionRateInput,
          applyToExistingPartnerProducts: applyToExistingPartner,
        }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast('نرخ کمیسیون پلتفرم با موفقیت ذخیره شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ذخیره نرخ کمیسیون ناموفق بود.');
    } finally {
      setSavingCommission(false);
    }
  };

  const handleSearchAuditLogs = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (auditQuery.trim()) qs.set('q', auditQuery.trim());
      if (auditRoleFilter) qs.set('actorRole', auditRoleFilter);
      const res = await apiFetch<{ auditLogs: OwnerDashboardPayload['auditLogs'] }>(
        `/api/v1/owner/audit-logs?${qs.toString()}`
      );
      setFilteredAuditLogs(res.auditLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در جست‌وجوی گزارش فعالیت‌ها.');
    }
  };

  const handleToggleSalonOpen = async (salonId: string, currentlyOpen: boolean) => {
    setBusySalonId(salonId);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/salons/${encodeURIComponent(salonId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOpen: !currentlyOpen }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(currentlyOpen ? 'وضعیت سالن روی بسته تنظیم شد.' : 'وضعیت سالن روی باز تنظیم شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت سالن انجام نشد.');
    } finally {
      setBusySalonId(null);
    }
  };

  const handleToggleSalonArchive = async (salonId: string, currentlyArchived: boolean) => {
    setBusySalonId(salonId);
    setErrorMsg(null);
    try {
      await apiFetch(
        `/api/v1/admin/salons/${encodeURIComponent(salonId)}/${currentlyArchived ? 'restore' : 'archive'}`,
        { method: 'POST' }
      );
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(
        currentlyArchived
          ? 'آرایشگاه از بایگانی خارج شد و دوباره در سایت نمایش داده می‌شود.'
          : 'آرایشگاه بایگانی شد و از نمایش عمومی مخفی گردید.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت بایگانی انجام نشد.');
    } finally {
      setBusySalonId(null);
    }
  };

  const handleDeleteSalon = async (salonId: string, mode: 'soft' | 'permanent') => {
    setBusySalonId(salonId);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/owner/salons/${encodeURIComponent(salonId)}?mode=${mode}`, {
        method: 'DELETE',
      });
      setConfirmDeleteSalonId(null);
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      showToast(
        mode === 'permanent'
          ? 'آرایشگاه به‌صورت کامل و دائمی از پایگاه داده حذف شد.'
          : 'آرایشگاه با موفقیت از سایت و فهرست‌های مدیریت حذف شد.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حذف آرایشگاه انجام نشد.');
    } finally {
      setBusySalonId(null);
    }
  };

  const handleToggleUserActive = async (userId: string) => {
    setBusyUserId(userId);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/admin/users/${encodeURIComponent(userId)}/toggle-active`, {
        method: 'PATCH',
      });
      await loadDashboard();
      showToast('وضعیت فعالیت حساب کاربر تغییر یافت.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت کاربر ناموفق بود.');
    } finally {
      setBusyUserId(null);
    }
  };

  const totalUsers = useMemo(
    () => data?.stats.usersByRole.reduce((s, r) => s + Number(r.cnt || 0), 0) ?? 0,
    [data]
  );

  const availablePerms = useMemo(
    () => data?.health.availablePermissions ?? Object.keys(PERM_LABELS),
    [data]
  );

  const womenSectionFlag = useMemo(
    () => data?.featureFlags.find((f) => f.key === 'women_section') ?? null,
    [data]
  );
  const womenSectionEnabled = womenSectionFlag?.is_enabled === 1;

  const filteredAdmins = useMemo(() => {
    const list = data?.admins ?? [];
    const q = adminSearch.trim().toLowerCase();
    return list.filter((adm) => {
      const preset = detectAdminPreset(adm.permissions, availablePerms);
      if (adminPresetFilter === 'inactive' && adm.is_active === 1) return false;
      if (
        adminPresetFilter !== 'all' &&
        adminPresetFilter !== 'inactive' &&
        preset.id !== adminPresetFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        adm.full_name.toLowerCase().includes(q) ||
        (adm.email ?? '').toLowerCase().includes(q) ||
        (adm.phone ?? '').includes(q)
      );
    });
  }, [data, adminSearch, adminPresetFilter, availablePerms]);

  const editingAdmin = useMemo(
    () => data?.admins.find((a) => a.id === editingAdminId) ?? null,
    [data, editingAdminId]
  );

  return (
    <div className="ay-owner-console min-h-dvh flex flex-col bg-surface text-on-surface ay-page-bottom-pad">
      <header className="sticky top-0 z-40 w-full bg-surface sm:bg-surface/92 sm:backdrop-blur-md border-b border-[#e5c158]/35">
        <div className={`h-1 w-full ${PANEL_IDENTITY_META.owner.accentBarClass}`} aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-2.5 min-[400px]:px-3 sm:px-gutter-md md:px-gutter-lg h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl shrink-0">
              <SafeImage
                src={resolveSiteLogo(siteSettings)}
                alt="لوگوی آرایشگاه‌یار"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover border-2 border-[#e5c158]/70 shrink-0"
              />
              <span className="hidden sm:inline">آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline hidden sm:inline">|</span>
            <div className="min-w-0 flex flex-col">
              <span className="font-title text-[13px] sm:text-title-sm text-[#f0d680] inline-flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-[#e5c158] shrink-0" aria-hidden="true" />
                <span className="truncate min-w-0">پنل اصلی مالک</span>
              </span>
              <span className="font-label text-[11px] text-on-surface-variant truncate hidden md:inline">
                {authUser?.full_name}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
            <span className="hidden sm:inline-flex"><PanelSwitcherBar
              currentPanel="owner"
              items={[
                { kind: 'owner', to: PORTAL_ROUTES.owner, label: 'پنل اصلی مالک' },
                { kind: 'admin', to: PORTAL_ROUTES.admin, label: 'پنل کارمندان' },
                { kind: 'barber', to: PORTAL_ROUTES.barber, label: 'پنل آرایشگاه' },
              ]}
            /></span>
            <Link
              to="/"
              aria-label="بازگشت به سایت"
              className="min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-[#e5c158]/14 border border-[#e5c158]/70 text-[#f0d680] font-label text-label-sm font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px]" aria-hidden="true"><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></svg>
              <span className="hidden min-[400px]:inline">بازگشت به سایت</span>
              <span className="min-[400px]:hidden">سایت</span>
            </Link>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="min-h-[44px] px-2.5 sm:px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error inline-flex items-center whitespace-nowrap shrink-0"
            >
              خروج
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-3 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-gutter-lg items-start">
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-3 bg-surface-container-low border border-[#e5c158]/30 rounded-2xl p-3 sticky top-24">
          <div className="px-3 py-2 rounded-xl bg-[#e5c158]/10 border border-[#e5c158]/35 flex items-center justify-between gap-2">
            <p className="font-title text-title-sm text-[#f0d680] truncate">کنسول مالک اصلی</p>
            <span className="material-symbols-outlined text-[18px] text-[#f0d680]" aria-hidden="true">check</span>
          </div>
          {OWNER_NAV_GROUPS.map((group) => {
            const items = OWNER_NAV.filter((n) => n.category === group.id);
            return (
              <div key={group.id} className="flex flex-col gap-1">
                <span className="px-3 pt-1 pb-0.5 font-label text-[11px] text-on-surface-variant/85">
                  {group.title}
                </span>
                {items.map((item) => {
                  const active = activeSection === item.id;
                  const badgeCount =
                    item.id === 'admins'
                      ? data?.admins.length
                      : item.id === 'supervision'
                        ? data?.salonsOverview?.length
                        : item.id === 'users'
                          ? data?.customersOverview?.length
                          : item.id === 'partners'
                            ? pendingPartnersCount
                            : item.id === 'orders'
                              ? pendingOrdersCount
                              : item.id === 'support'
                                ? openSupportCount
                                : item.id === 'flags'
                                  ? data?.featureFlags.filter((f) => f.is_enabled === 1).length
                                  : undefined;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        navigate(
                          item.id === 'overview'
                            ? PORTAL_ROUTES.owner
                            : `${PORTAL_ROUTES.owner}/${item.id}`
                        )
                      }
                      aria-current={active ? 'page' : undefined}
                      className={`ay-nav-item ${active ? 'ay-nav-item-active' : ''}`}
                    >
                      <span className="inline-flex items-center gap-2.5 truncate">
                        {item.id === 'seo' ? (
                            <GoogleLogo size={20} />
                          ) : (
                            <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                                                      {item.icon}
                                                    </span>
                          )}
                        <span className="truncate">{item.shortLabel}</span>
                      </span>
                      {typeof badgeCount === 'number' && badgeCount > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-lg font-label text-[11px] tabular-nums shrink-0 ${
                            item.id === 'support' || item.id === 'partners' || item.id === 'orders'
                              ? 'bg-[#e5596a]/20 text-[#f59ea8]'
                              : 'text-[#f0d680]'
                          }`}
                        >
                          {toFaDigits(badgeCount)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </aside>

        <main id="main-content" className="lg:col-span-9 min-w-0 flex flex-col gap-3 lg:gap-gutter-lg">
          <PanelToolSearch
            items={buildOwnerToolItems()}
            onSelect={(id, item) =>
              navigate(item.to ?? (id === 'overview' ? PORTAL_ROUTES.owner : `${PORTAL_ROUTES.owner}/${id}`))
            }
          />
          {loading && data && (
            <p role="status" aria-live="polite" className="self-start px-3 py-1.5 rounded-full bg-primary/12 border border-primary/35 font-label text-label-sm text-primary">
              ⏳ در حال به‌روزرسانی اطلاعات پنل مالک…
            </p>
          )}
          {notice && (
            <StatusAlert variant="success" message={notice} onDismiss={() => setNotice(null)} />
          )}
          {errorMsg && (
            <StatusAlert
              variant="error"
              message={
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>{errorMsg}</span>
                  {!data && (
                    <button
                      type="button"
                      onClick={() => void loadDashboard()}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary shrink-0"
                    >
                      دوباره اطلاعات پنل را بگیر
                    </button>
                  )}
                </div>
              }
              onDismiss={() => setErrorMsg(null)}
            />
          )}

          {loading && !data ? (
            <LoadingState label="در حال بارگذاری پنل…" />
          ) : data ? (
            <>
              {/* 1. OVERVIEW & HEALTH */}
              {activeSection === 'overview' && (
                <OwnerOverviewSection
                  navigate={navigate}
                  data={data}
                  loadDashboard={loadDashboard}
                  openCreateModalWithPreset={openCreateModalWithPreset}
                  handleToggleFlag={handleToggleFlag}
                  totalUsers={totalUsers}
                  womenSectionEnabled={womenSectionEnabled}
                />
              )}

              {/* SUPERVISION: ACTIONABLE SALONS, USERS & ORDERS */}
              {activeSection === 'supervision' && (
                <OwnerSupervisionSection
                  navigate={navigate}
                  data={data}
                  supervisionTab={supervisionTab}
                  setSupervisionTab={setSupervisionTab}
                  supervisionQuery={supervisionQuery}
                  setSupervisionQuery={setSupervisionQuery}
                  userEmailFilter={userEmailFilter}
                  setUserEmailFilter={setUserEmailFilter}
                  setDetailSalonId={setDetailSalonId}
                  confirmDeleteSalonId={confirmDeleteSalonId}
                  setConfirmDeleteSalonId={setConfirmDeleteSalonId}
                  busySalonId={busySalonId}
                  busyUserId={busyUserId}
                  handleToggleSalonOpen={handleToggleSalonOpen}
                  handleToggleSalonArchive={handleToggleSalonArchive}
                  handleDeleteSalon={handleDeleteSalon}
                  handleToggleUserActive={handleToggleUserActive}
                />
              )}

              {/* 1.4. PARTNER APPLICATIONS & SECURE DOCUMENTS */}
              {activeSection === 'partners' && (
                <PartnerApplicationsPanel
                  onChanged={() => void loadDashboard()}
                  onOpenSalonDetail={(id) => setDetailSalonId(id)}
                />
              )}

              {/* 1.5. GROUPED & CATEGORIZED BARBERS DIRECTORY */}
              {activeSection === 'barbers' && (
                <AdminBarbersDirectoryPanel onOpenSalonDetail={(id) => setDetailSalonId(id)} />
              )}

              {/* 1.6. DEDICATED STORE & ORDERS MANAGEMENT PANEL */}
              {activeSection === 'store' && (
                <StoreManagementPanel initialTab="overview" onDataChanged={() => void loadDashboard()} />
              )}
              {activeSection === 'discounts' && <DiscountCodesPanel />}
              {activeSection === 'seo' && <SeoPanel />}
              {activeSection === 'orders' && (
                <StoreManagementPanel initialTab={searchParams.get('tab') === 'receipts' ? 'receipts' : 'orders'} onDataChanged={() => void loadDashboard()} />
              )}

              {/* 1.7. CUSTOMER MESSAGES, COMPLAINTS & REVIEWS */}
              {activeSection === 'support' && (
                <CustomerSupportPanel
                  initialTab="complaints"
                  onChanged={() => void loadDashboard()}
                />
              )}

              {/* 1.8. OWNER USERS PERSONAL INFO & SAFE PASSWORD/ACCOUNT RECOVERY */}
              {activeSection === 'users' && (
                <OwnerUsersPanel
                  users={data.customersOverview ?? []}
                  onChanged={() => void loadDashboard()}
                />
              )}

              {/* 2. ADMINS & PERMISSIONS MATRIX */}
              {activeSection === 'admins' && (
                <OwnerAdminsSection
                  data={data}
                  adminSearch={adminSearch}
                  setAdminSearch={setAdminSearch}
                  adminPresetFilter={adminPresetFilter}
                  setAdminPresetFilter={setAdminPresetFilter}
                  confirmDeleteAdminId={confirmDeleteAdminId}
                  setConfirmDeleteAdminId={setConfirmDeleteAdminId}
                  setEditingAdminId={setEditingAdminId}
                  setEditPerms={setEditPerms}
                  openCreateModalWithPreset={openCreateModalWithPreset}
                  handleToggleAdminActive={handleToggleAdminActive}
                  handleDeleteAdmin={handleDeleteAdmin}
                  availablePerms={availablePerms}
                  filteredAdmins={filteredAdmins}
                />
              )}

              {/* 3. SITE APPEARANCE, LOGO, THEME & LINKS */}
              {activeSection === 'appearance' && (
                <SiteAppearanceManager onSaved={showToast} />
              )}

              {/* 4. SITE PAGES ENABLE / DISABLE & MAINTENANCE */}
              {activeSection === 'pages' && (
                <PageControlsManager endpoint="/api/v1/owner/page-controls" onSaved={showToast} />
              )}

              {/* 4. FEATURE FLAGS */}
              {activeSection === 'flags' && (
                <section className="flex flex-col gap-3">
                  <PanelHeading
                    title="امکانات سایت"
                    value={`${toFaDigits(data.featureFlags.filter((f) => f.is_enabled === 1).length)} فعال از ${toFaDigits(data.featureFlags.length)}`}
                  />
                  <SettingsGroup title="روشن و خاموش‌کردن بخش‌ها">
                    {data.featureFlags.map((flag) => {
                      const enabled = flag.is_enabled === 1;
                      return (
                        <div key={flag.key} className="ay-settings-row !px-3.5 !py-2.5 gap-2.5">
                          <span className="min-w-0 flex-1">
                            <span className="block font-label text-[14px] text-pearl">{flag.label_fa}</span>
                            {flag.description && (
                              <span className="block font-body text-[12px] leading-snug text-on-surface-variant line-clamp-2">
                                {flag.description}
                              </span>
                            )}
                          </span>
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded-full font-label text-[11.5px] ${
                              enabled ? 'bg-primary/15 text-primary' : 'bg-surface-container-low text-on-surface-variant'
                            }`}
                          >
                            {enabled ? 'فعال' : 'غیرفعال'}
                          </span>
                          <button
                            type="button"
                            aria-pressed={enabled}
                            onClick={() => void handleToggleFlag(flag.key, enabled)}
                            className={`min-h-[44px] px-3 rounded-xl font-label text-label-sm shrink-0 whitespace-nowrap ${
                              enabled
                                ? 'bg-surface-container-low border border-error/40 text-error'
                                : 'bg-primary text-on-primary'
                            }`}
                          >
                            {enabled ? 'خاموش' : 'روشن'}
                          </button>
                        </div>
                      );
                    })}
                  </SettingsGroup>
                </section>
              )}

              {/* 5. INTEGRATIONS */}
              {activeSection === 'integrations' && (
                <section className="flex flex-col gap-3">
                  <PanelHeading title="درگاه و سرویس‌های خارجی" />
                  <SettingsGroup title="وضعیت هر سرویس">
                    {data.integrations.map((item) => {
                      const current =
                        item.status === 'active'
                          ? 'فعال'
                          : item.status === 'pending_approval'
                            ? 'در انتظار تأیید'
                            : 'غیرفعال';
                      return (
                        <div key={item.provider} className="px-3.5 py-3 border-t border-outline-variant/60 first:border-t-0 flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <h2 className="font-label text-[14px] text-pearl truncate">{item.display_name}</h2>
                            <span className="ay-settings-value !mr-0 shrink-0 text-[12.5px]">{current}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-container-low border border-outline-variant" role="group" aria-label={`وضعیت ${item.display_name}`}>
                            {(
                              [
                                { val: 'disabled', label: 'غیرفعال' },
                                { val: 'pending_approval', label: 'در انتظار' },
                                { val: 'active', label: 'فعال' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                aria-pressed={item.status === opt.val}
                                onClick={() => void handleUpdateIntegration(item.provider, opt.val)}
                                className={`min-h-[44px] px-1 rounded-lg font-label text-label-sm ${
                                  item.status === opt.val
                                    ? 'bg-primary text-on-primary font-bold'
                                    : 'text-on-surface-variant hover:text-pearl'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </SettingsGroup>
                </section>
              )}

              {/* 6. FINANCIAL LEDGER & COMMISSIONS */}
              {activeSection === 'ledger' && (
                <section className="flex flex-col gap-gutter-md">
                  <PanelHeading title="دفتر کل و کمیسیون" value={`${toFaDigits(commissionRateInput)}٪ کمیسیون`} />

                  <form
                    onSubmit={handleSaveCommission}
                    className="bg-surface-container border border-primary/35 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-end justify-between gap-3"
                  >
                    <div className="flex-1 flex flex-col gap-2">
                      <label htmlFor="owner-comm-rate" className="font-title text-title-md text-pearl">
                        نرخ پیش‌فرض کمیسیون فروش همکاران (درصد)
                      </label>
                      <div className="flex items-center gap-3 flex-wrap">
                        <input
                          id="owner-comm-rate"
                          type="number"
                          min={0}
                          max={50}
                          value={commissionRateInput}
                          onChange={(e) => setCommissionRateInput(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                          className="w-28 min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-lg text-pearl tabular-nums focus:border-primary focus:outline-none"
                        />
                        <span className="font-label text-label-md text-primary tabular-nums">
                          {toFaDigits(commissionRateInput)}٪ سهم پلتفرم
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 text-label-sm text-on-surface-variant cursor-pointer">
                        <input
                          type="checkbox"
                          checked={applyToExistingPartner}
                          onChange={(e) => setApplyToExistingPartner(e.target.checked)}
                          className="w-4 h-4 accent-[#19e6e6] rounded"
                        />
                        <span>اعمال هم‌زمان روی همه محصولات فعال آرایشگاه‌های همکار</span>
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={savingCommission}
                      className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md shrink-0 disabled:opacity-50"
                    >
                      {savingCommission ? 'در حال ذخیره...' : 'ذخیره نرخ کمیسیون'}
                    </button>
                  </form>

                  <div className="grid grid-cols-3 gap-2">
                    <PanelStat label="مجموع فروش" value={formatToman(Number(data.stats.orders?.gross ?? 0))} />
                    <PanelStat label="سهم سایت" tone="text-primary" value={formatToman(Number(data.stats.orders?.net_platform ?? 0))} />
                    <PanelStat label="قابل تسویه" value={formatToman(Number(data.stats.orders?.seller_payout ?? 0))} />
                  </div>
                  {ledgerRows.length === 0 ? (
                    <p className="rounded-2xl border border-outline-variant bg-surface-container p-6 text-center text-on-surface-variant">
                      هنوز سند مالی ثبت نشده است.
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-col gap-2 sm:hidden">
                        {ledgerRows.map((row) => (
                          <article key={row.id} className="rounded-2xl border border-outline-variant bg-surface-container p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <h2 className="font-label text-[14px] text-pearl min-w-0">{row.note}</h2>
                              <span className="font-title text-title-sm text-primary tabular-nums shrink-0">
                                {formatToman(row.net_platform_amount)}
                              </span>
                            </div>
                            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-label text-[12px] tabular-nums">
                              <div className="flex justify-between gap-2"><dt className="text-on-surface-variant">مبلغ کل</dt><dd className="text-pearl">{formatToman(row.gross_amount)}</dd></div>
                              <div className="flex justify-between gap-2"><dt className="text-on-surface-variant">کمیسیون</dt><dd className="text-pearl">{formatToman(row.commission_amount)}</dd></div>
                              <div className="flex justify-between gap-2"><dt className="text-on-surface-variant">سهم فروشنده</dt><dd className="text-pearl">{formatToman(row.seller_payout_amount)}</dd></div>
                              <div className="flex justify-between gap-2"><dt className="text-on-surface-variant">تاریخ</dt><dd className="text-pearl">{formatJalaliDateTime(row.created_at)}</dd></div>
                            </dl>
                          </article>
                        ))}
                      </div>
                      <div className="hidden sm:block bg-surface-container border border-outline-variant rounded-2xl overflow-x-auto">
                        <table className="w-full min-w-[640px] text-right text-body-md">
                          <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                            <tr>
                              <th className="p-3">نوع سند</th><th className="p-3">مبلغ کل</th><th className="p-3">کمیسیون</th>
                              <th className="p-3">سهم سایت</th><th className="p-3">سهم فروشنده</th><th className="p-3">تاریخ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant tabular-nums">
                            {ledgerRows.map((row) => (
                              <tr key={row.id} className="hover:bg-surface-container-low">
                                <td className="p-3 text-pearl">{row.note}</td>
                                <td className="p-3 text-pearl">{formatToman(row.gross_amount)}</td>
                                <td className="p-3 text-on-surface-variant">{formatToman(row.commission_amount)}</td>
                                <td className="p-3 text-primary">{formatToman(row.net_platform_amount)}</td>
                                <td className="p-3 text-pearl">{formatToman(row.seller_payout_amount)}</td>
                                <td className="p-3 text-on-surface-variant whitespace-nowrap">{formatJalaliDateTime(row.created_at)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </section>
              )}

              {/* 7. AUDIT LOGS & TELEGRAM */}
              {activeSection === 'audit' && (
                <section className="flex flex-col gap-gutter-md">
                  <PanelHeading
                    title="رویدادهای امنیتی و تلگرام"
                    value={`${toFaDigits(data.stats.telegramUpdatesCount)} رویداد · ${toFaDigits(data.telegramUsers.length)} کاربر`}
                  />

                  <form onSubmit={handleSearchAuditLogs} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="search"
                      value={auditQuery}
                      onChange={(e) => setAuditQuery(e.target.value)}
                      placeholder="جست‌وجوی رویداد…"
                      className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-pearl font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <select
                      value={auditRoleFilter}
                      onChange={(e) => setAuditRoleFilter(e.target.value)}
                      className="min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-pearl font-label text-label-sm focus:border-primary focus:outline-none"
                    >
                      <option value="">همه نقش‌ها</option>
                      <option value="owner">مالک اصلی</option>
                      <option value="admin">مدیر</option>
                      <option value="barber">آرایشگر همکار</option>
                      <option value="customer">مشتری</option>
                      <option value="system">سیستم</option>
                    </select>
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0"
                    >
                      فیلتر
                    </button>
                  </form>

                  {(filteredAuditLogs ?? data.auditLogs).length === 0 ? (
                    <p className="rounded-2xl border border-outline-variant bg-surface-container p-6 text-center text-on-surface-variant">
                      رویدادی با این فیلتر یافت نشد.
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-col gap-2 sm:hidden">
                        {(filteredAuditLogs ?? data.auditLogs).map((log) => (
                          <article key={log.id} className="rounded-2xl border border-outline-variant bg-surface-container p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-label text-label-sm text-primary break-all" dir="ltr">{log.action}</span>
                              <span className="shrink-0 px-2 py-0.5 rounded-full bg-surface-container-low font-label text-[11.5px] text-pearl">
                                {ROLE_LABELS_FA[log.actor_role] || log.actor_role}
                              </span>
                            </div>
                            <p className="mt-1.5 font-label text-[12px] text-on-surface-variant tabular-nums">
                              {formatJalaliDateTime(log.created_at)}
                              {log.ip_address ? <span dir="ltr"> · {log.ip_address}</span> : null}
                            </p>
                            <p className="font-label text-[12px] text-on-surface-variant break-all" dir="ltr">
                              {log.target_type} {log.target_id ? `(${log.target_id.slice(-6)})` : ''}
                            </p>
                          </article>
                        ))}
                      </div>
                      <div className="hidden sm:block bg-surface-container border border-outline-variant rounded-2xl overflow-x-auto">
                        <table className="w-full min-w-[600px] text-right text-body-md">
                          <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                            <tr><th className="p-3">عملیات</th><th className="p-3">نقش</th><th className="p-3">هدف</th><th className="p-3">آی‌پی</th><th className="p-3">زمان</th></tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant">
                            {(filteredAuditLogs ?? data.auditLogs).map((log) => (
                              <tr key={log.id} className="hover:bg-surface-container-low">
                                <td className="p-3 text-primary font-label text-label-sm" dir="ltr">{log.action}</td>
                                <td className="p-3 text-pearl">{ROLE_LABELS_FA[log.actor_role] || log.actor_role}</td>
                                <td className="p-3 text-on-surface-variant" dir="ltr">{log.target_type} {log.target_id ? `(${log.target_id.slice(-6)})` : ''}</td>
                                <td className="p-3 text-on-surface-variant tabular-nums" dir="ltr">{log.ip_address || '—'}</td>
                                <td className="p-3 text-on-surface-variant tabular-nums whitespace-nowrap">{formatJalaliDateTime(log.created_at)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </section>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Create Admin Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/85 p-4 overflow-y-auto overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="ایجاد حساب مدیر جدید"
        >
          <form
            onSubmit={handleCreateAdmin}
            className="w-full max-w-3xl bg-surface-container border border-outline rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-3 my-4 sm:my-8 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
              <div>
                <h2 className="font-title text-title-lg text-pearl">افزودن مدیر جدید و تعیین دسترسی</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  بخش مدیریتی را انتخاب کنید تا مجوزها خودکار بیایند.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="بستن"
                className="w-11 h-11 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="new-admin-name" className="font-label text-label-sm text-on-surface">
                  نام و نام خانوادگی مدیر
                </label>
                <input
                  id="new-admin-name"
                  type="text"
                  required
                  placeholder="مثلاً محمد کریمی"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="new-admin-email" className="font-label text-label-sm text-on-surface">
                  ایمیل ورود مدیر
                </label>
                <input
                  id="new-admin-email"
                  type="email" name="email" autoComplete="email"
                  required
                  dir="ltr"
                  placeholder="name@arayeshgahyar.ir"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  با حروف انگلیسی و علامت @ وارد کنید.
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="new-admin-phone" className="font-label text-label-sm text-on-surface">
                  شماره موبایل
                </label>
                <input
                  id="new-admin-phone"
                  type="tel" name="tel" autoComplete="tel" inputMode="tel"
                  required
                  dir="ltr"
                  placeholder="09170000000"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  ۱۱ رقم با شروع ۰۹ وارد کنید.
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="new-admin-pass" className="font-label text-label-sm text-on-surface">
                  رمز عبور اولیه
                </label>
                <PasswordInput
                  id="new-admin-pass"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="حداقل ۸ کاراکتر"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  inputClassName="min-h-[44px]"
                />
              </div>
            </div>

            <PermissionMatrixEditor
              selectedPerms={newPerms}
              availablePerms={availablePerms}
              onChange={setNewPerms}
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                مدیر ساخته نشود
              </button>
              <button
                type="submit"
                disabled={savingAdmin}
                className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
              >
                {savingAdmin ? 'در حال ایجاد حساب...' : 'ثبت و ایجاد مدیر'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Permissions Modal */}
      {editingAdminId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/85 p-4 overflow-y-auto overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="ویرایش بخش و مجوزهای مدیر"
        >
          <div className="w-full max-w-3xl bg-surface-container border border-outline rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-3 my-4 sm:my-8 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
              <div>
                <h2 className="font-title text-title-lg text-pearl">
                  تنظیم بخش و مجوزهای {editingAdmin?.full_name || 'مدیر'}
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  بخش یا مجوزها را تغییر دهید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdminId(null)}
                aria-label="بستن"
                className="w-11 h-11 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary shrink-0"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <PermissionMatrixEditor
              selectedPerms={editPerms}
              availablePerms={availablePerms}
              onChange={setEditPerms}
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-outline-variant">
              <button
                type="button"
                onClick={() => setEditingAdminId(null)}
                className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                مجوزها تغییر نکند
              </button>
              <button
                type="button"
                disabled={savingAdmin}
                onClick={() => void handleSavePermissions()}
                className="min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
              >
                {savingAdmin ? 'در حال ذخیره...' : 'ذخیره تغییرات مجوزها'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Salon Detail Modal directly inside Owner Panel */}
      {detailSalonId && (
        <AdminSalonDetailModal
          salonId={detailSalonId}
          neighborhoodNames={neighborhoodOptions.length > 0 ? neighborhoodOptions : [...SHIRAZ_NEIGHBORHOODS]}
          canEdit
          canArchive
          canVerify
          canAssignBarbers
          canDelete
          isOwner
          onClose={() => setDetailSalonId(null)}
          onChanged={(msg) => {
            showToast(msg);
            void Promise.all([loadDashboard(), refreshBootstrap()]);
          }}
          onDeleted={(msg) => {
            showToast(msg);
            void Promise.all([loadDashboard(), refreshBootstrap()]);
          }}
        />
      )}

      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-surface/85 flex items-end overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="فهرست کامل بخش‌های پنل مالک"
          onClick={() => setMobileMenuOpen(false)}
        >
          <PanelMobileMenu
            title="بخش‌های کنسول مالک"
            onClose={() => setMobileMenuOpen(false)}
            onLogout={() => void logout().then(() => navigate('/login'))}
            groups={OWNER_NAV_GROUPS.map((group) => ({
              title: group.title,
              items: OWNER_NAV.filter((n) => n.category === group.id).map((item) => {
                const badgeCount =
                  item.id === 'admins'
                    ? data?.admins.length
                    : item.id === 'supervision'
                      ? data?.salonsOverview?.length
                      : item.id === 'users'
                        ? data?.customersOverview?.length
                        : item.id === 'partners'
                          ? pendingPartnersCount
                          : item.id === 'orders'
                            ? pendingOrdersCount
                            : item.id === 'support'
                              ? openSupportCount
                              : item.id === 'flags'
                                ? data?.featureFlags.filter((f) => f.is_enabled === 1).length
                                : undefined;
                return {
                  id: item.id,
                  label: item.shortLabel,
                  icon: item.id === 'seo' ? undefined : item.icon,
                  iconNode: item.id === 'seo' ? <GoogleLogo size={20} /> : undefined,
                  active: activeSection === item.id,
                  value:
                    typeof badgeCount === 'number' && badgeCount > 0
                      ? toFaDigits(badgeCount)
                      : undefined,
                  onClick: () => {
                    setMobileMenuOpen(false);
                    navigate(
                      item.id === 'overview'
                        ? PORTAL_ROUTES.owner
                        : `${PORTAL_ROUTES.owner}/${item.id}`
                    );
                  },
                };
              }),
            }))}
          />
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="منوی پنل مالک"
        className="ay-bottom-bar lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t border-outline"
      >
        <div className="grid grid-cols-5 h-16 px-1 gap-1 items-center">
          {OWNER_NAV.filter((n) => ['overview', 'supervision', 'orders', 'support'].includes(n.id)).map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  navigate(
                    item.id === 'overview'
                      ? PORTAL_ROUTES.owner
                      : `${PORTAL_ROUTES.owner}/${item.id}`
                  )
                }
                aria-current={active ? 'page' : undefined}
                className={`min-h-[52px] px-1 rounded-2xl font-label text-[11px] flex flex-col items-center justify-center gap-0.5 ${
                  active ? 'bg-primary text-on-primary font-bold' : 'text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-current={
              !['overview', 'supervision', 'orders', 'support'].includes(activeSection)
                ? 'page'
                : undefined
            }
            className={`min-h-[52px] px-1 rounded-2xl font-label text-[11px] flex flex-col items-center justify-center gap-0.5 ${
              !['overview', 'supervision', 'orders', 'support'].includes(activeSection)
                ? 'bg-primary text-on-primary font-bold'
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
