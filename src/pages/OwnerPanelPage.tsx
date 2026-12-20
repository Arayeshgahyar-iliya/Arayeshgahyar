import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminBarbersDirectoryPanel } from '../components/dashboard/admin/AdminBarbersDirectoryPanel';
import { AdminSalonDetailModal } from '../components/dashboard/admin/AdminSalonDetailModal';
import { CustomerSupportPanel } from '../components/dashboard/admin/CustomerSupportPanel';
import { PartnerApplicationsPanel } from '../components/dashboard/admin/PartnerApplicationsPanel';
import { StoreManagementPanel } from '../components/dashboard/admin/StoreManagementPanel';
import { OwnerUsersPanel } from '../components/dashboard/owner/OwnerUsersPanel';
import {
  PANEL_IDENTITY_META,
  PanelIdentityBanner,
  PanelSwitcherBar,
} from '../components/dashboard/PanelIdentityBanner';
import { PageControlsManager } from '../components/PageControlsManager';
import { PasswordInput } from '../components/PasswordInput';
import { SafeImage } from '../components/SafeImage';
import { SiteAppearanceManager } from '../components/SiteAppearanceManager';
import { StatusAlert } from '../components/StatusAlert';
import { useApp } from '../context/AppContext';
import { formatToman, SHIRAZ_NEIGHBORHOODS, toFaDigits } from '../data/mockData';
import {
  ADMIN_ROLE_PRESETS,
  detectAdminPreset,
  PERMISSION_GROUPS,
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
import { PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

type OwnerSectionId =
  | 'overview'
  | 'admins'
  | 'supervision'
  | 'partners'
  | 'barbers'
  | 'store'
  | 'orders'
  | 'support'
  | 'users'
  | 'appearance'
  | 'pages'
  | 'flags'
  | 'integrations'
  | 'ledger'
  | 'audit';

type OwnerNavCategory = 'operations' | 'commerce' | 'support' | 'security' | 'system';

const OWNER_NAV_GROUPS: { id: OwnerNavCategory; title: string }[] = [
  { id: 'operations', title: 'سالن‌ها و عملیات روزانه' },
  { id: 'commerce', title: 'فروشگاه و سفارش‌ها' },
  { id: 'support', title: 'پیام‌ها و پشتیبانی مشتریان' },
  { id: 'security', title: 'کاربران، مدیران و امنیت' },
  { id: 'system', title: 'مالی، ظاهر و تنظیمات سایت' },
];

const OWNER_NAV: {
  id: OwnerSectionId;
  category: OwnerNavCategory;
  label: string;
  shortLabel: string;
  icon: string;
}[] = [
  { id: 'overview', category: 'operations', label: 'نمای کلی و سلامت سیستم', shortLabel: 'نمای کلی', icon: 'shield_person' },
  { id: 'supervision', category: 'operations', label: 'مدیریت سالن‌ها و نوبت‌ها', shortLabel: 'سالن‌ها', icon: 'storefront' },
  { id: 'partners', category: 'operations', label: 'درخواست‌های همکاری و مدارک', shortLabel: 'همکاری', icon: 'verified_user' },
  { id: 'barbers', category: 'operations', label: 'بانک دسته‌بندی‌شده آرایشگران', shortLabel: 'آرایشگران', icon: 'content_cut' },
  { id: 'store', category: 'commerce', label: 'مدیریت فروشگاه و محصولات', shortLabel: 'فروشگاه', icon: 'shopping_bag' },
  { id: 'orders', category: 'commerce', label: 'مدیریت سفارش‌ها و پیگیری ارسال', shortLabel: 'سفارش‌ها', icon: 'local_shipping' },
  { id: 'support', category: 'support', label: 'پیام‌های مشتریان، شکایات و نظرات', shortLabel: 'پیام‌ها و شکایات', icon: 'support_agent' },
  { id: 'users', category: 'security', label: 'کاربران، اطلاعات و بازیابی حساب', shortLabel: 'کاربران و رمزها', icon: 'manage_accounts' },
  { id: 'admins', category: 'security', label: 'مدیران و سطح دسترسی', shortLabel: 'مدیران', icon: 'admin_panel_settings' },
  { id: 'audit', category: 'security', label: 'گزارش فعالیت‌ها و تلگرام', shortLabel: 'گزارش فعالیت‌ها', icon: 'history' },
  { id: 'ledger', category: 'system', label: 'دفتر کل مالی و کمیسیون', shortLabel: 'دفتر کل مالی', icon: 'account_balance' },
  { id: 'appearance', category: 'system', label: 'ظاهر، لوگو و لینک‌های سایت', shortLabel: 'ظاهر سایت', icon: 'palette' },
  { id: 'pages', category: 'system', label: 'مدیریت صفحات سایت', shortLabel: 'صفحات سایت', icon: 'web_asset' },
  { id: 'flags', category: 'system', label: 'امکانات و کلیدهای سایت', shortLabel: 'امکانات سایت', icon: 'toggle_on' },
  { id: 'integrations', category: 'system', label: 'درگاه‌ها و سرویس‌های خارجی', shortLabel: 'درگاه‌ها', icon: 'hub' },
];

const ROLE_LABELS_FA: Record<string, string> = {
  owner: 'مالک اصلی',
  admin: 'مدیر',
  barber: 'آرایشگر همکار',
  customer: 'مشتری',
  system: 'سیستم',
  anonymous: 'ناشناس',
};

const SALON_STATUS_FA: Record<string, string> = {
  active: 'تأییدشده و فعال',
  approved: 'تأییدشده و فعال',
  pending: 'در انتظار تأیید',
  suspended: 'معلق‌شده',
  rejected: 'ردشده',
};

const ORDER_STAGE_FA: Record<string, string> = {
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
  canceled: 'لغوشده',
  cancelled: 'لغوشده',
  rejected: 'ردشده',
};

interface PermissionMatrixProps {
  selectedPerms: string[];
  availablePerms: string[];
  onChange: (next: string[]) => void;
}

function PermissionMatrixEditor({
  selectedPerms,
  availablePerms,
  onChange,
}: PermissionMatrixProps) {
  const activePreset = useMemo(
    () => detectAdminPreset(selectedPerms, availablePerms),
    [selectedPerms, availablePerms]
  );

  const applyPreset = (preset: AdminRolePreset) => {
    if (preset.id === 'custom') return;
    if (preset.id === 'executive_manager') {
      onChange([...availablePerms]);
      return;
    }
    onChange(preset.permissions.filter((p) => availablePerms.includes(p)));
  };

  const togglePerm = (perm: string) => {
    onChange(
      selectedPerms.includes(perm)
        ? selectedPerms.filter((p) => p !== perm)
        : [...selectedPerms, perm]
    );
  };

  const toggleGroup = (groupPerms: string[]) => {
    const valid = groupPerms.filter((p) => availablePerms.includes(p));
    const allSelected = valid.length > 0 && valid.every((p) => selectedPerms.includes(p));
    if (allSelected) {
      onChange(selectedPerms.filter((p) => !valid.includes(p)));
    } else {
      const merged = new Set([...selectedPerms, ...valid]);
      onChange(Array.from(merged));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-label text-label-md text-pearl">
            ۱. انتخاب سریع بخش مدیریتی (مجوزها خودکار انتخاب می‌شوند):
          </span>
          <span className="font-label text-label-sm text-primary tabular-nums">
            {toFaDigits(selectedPerms.length)} از {toFaDigits(availablePerms.length)} مجوز انتخاب‌شده
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {ADMIN_ROLE_PRESETS.map((preset) => {
            const isSelected = activePreset.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`p-3 rounded-xl border text-right flex flex-col gap-1 transition-all ${
                  isSelected
                    ? 'bg-primary/15 border-primary text-pearl shadow-[0_4px_14px_rgba(25,230,230,0.12)]'
                    : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-primary/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-pearl">
                    {preset.shortLabel}
                  </span>
                  {isSelected && (
                    <span className="font-label text-label-sm text-primary">
                      انتخاب‌شده
                    </span>
                  )}
                </div>
                <span className="font-body text-body-sm text-on-surface-variant leading-snug">
                  {preset.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-label text-label-md text-pearl">
            ۲. تنظیم جزئی مجوزها (در صورت نیاز کم یا زیاد کنید):
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange([...availablePerms])}
              className="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant text-label-sm text-primary hover:border-primary"
            >
              انتخاب همه
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="px-2.5 py-1 rounded-lg bg-surface-container-low border border-outline-variant text-label-sm text-on-surface-variant hover:border-error hover:text-error"
            >
              پاک کردن همه
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto pl-1">
          {PERMISSION_GROUPS.map((group) => {
            const validPerms = group.permissions.filter((p) => availablePerms.includes(p));
            if (validPerms.length === 0) return null;
            const selectedCount = validPerms.filter((p) => selectedPerms.includes(p)).length;
            const allGroupSelected = selectedCount === validPerms.length;

            return (
              <div
                key={group.id}
                className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-outline-variant/70">
                  <span className="font-label text-label-md text-pearl">
                    {group.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleGroup(validPerms)}
                    className="font-label text-label-sm text-primary hover:underline"
                  >
                    {allGroupSelected ? 'برداشتن تیک‌ها' : 'انتخاب این بخش'}
                  </button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {validPerms.map((perm) => {
                    const checked = selectedPerms.includes(perm);
                    return (
                      <label
                        key={perm}
                        className="inline-flex items-center gap-2 cursor-pointer text-label-sm py-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePerm(perm)}
                          className="w-4 h-4 accent-[#19e6e6] rounded shrink-0"
                        />
                        <span className={checked ? 'text-pearl' : 'text-on-surface-variant'}>
                          {PERM_LABELS[perm] || perm}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function OwnerPanelPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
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
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-20 lg:pb-0">
      <header className="sticky top-0 z-40 w-full bg-surface/92 backdrop-blur-md border-b border-[#e5c158]/35">
        <div className={`h-1 w-full ${PANEL_IDENTITY_META.owner.accentBarClass}`} aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[72px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl shrink-0">
              <SafeImage
                src={resolveSiteLogo(siteSettings)}
                alt="لوگوی آرایشگاه‌یار"
                className="w-9 h-9 rounded-full object-cover border-2 border-[#e5c158]/70 shrink-0"
              />
              <span className="hidden sm:inline">آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline hidden sm:inline">|</span>
            <div className="min-w-0 flex flex-col">
              <span className="font-title text-title-sm text-[#f0d680] inline-flex items-center gap-1.5 truncate">
                <span className="w-2 h-2 rounded-full bg-[#e5c158] shrink-0" aria-hidden="true" />
                <span>کنسول مالک اصلی</span>
              </span>
              <span className="font-label text-[11px] text-on-surface-variant truncate hidden md:inline">
                {authUser?.full_name} • کنترل کامل کل سامانه
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 overflow-x-auto">
            <PanelSwitcherBar
              currentPanel="owner"
              items={[
                { kind: 'owner', to: PORTAL_ROUTES.owner, label: 'کنسول مالک' },
                { kind: 'admin', to: PORTAL_ROUTES.admin, label: 'پنل عملیات' },
                { kind: 'barber', to: PORTAL_ROUTES.barber, label: 'پنل آرایشگاه' },
              ]}
            />
            <Link
              to="/"
              className="min-h-[38px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hidden md:inline-flex items-center hover:border-[#e5c158] whitespace-nowrap"
            >
              سایت
            </Link>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="min-h-[38px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error inline-flex items-center whitespace-nowrap"
            >
              خروج
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-3 bg-surface-container-low border border-[#e5c158]/30 rounded-2xl p-3 sticky top-24">
          <div className="px-3 py-2.5 rounded-xl bg-[#e5c158]/10 border border-[#e5c158]/35">
            <p className="font-title text-title-sm text-[#f0d680] truncate">کنسول مالک اصلی</p>
            <p className="font-label text-[11px] text-on-surface-variant truncate">
              تمام امکانات سایت یکجا در این پنل
            </p>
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
                      className={`min-h-[42px] px-3 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right transition-colors ${
                        active
                          ? 'bg-[#e5c158]/18 text-[#f0d680] border border-[#e5c158]/55'
                          : 'border border-transparent text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 truncate">
                        <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                          {item.icon}
                        </span>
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

        <main className="lg:col-span-9 min-w-0 flex flex-col gap-gutter-lg">
          <PanelIdentityBanner kind="owner" actorName={authUser?.full_name} />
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
                      className="min-h-[34px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary shrink-0"
                    >
                      تلاش مجدد
                    </button>
                  )}
                </div>
              }
              onDismiss={() => setErrorMsg(null)}
            />
          )}

          {loading && !data ? (
            <div className="h-72 rounded-2xl bg-surface-container border border-outline-variant animate-pulse" />
          ) : data ? (
            <>
              {/* 1. OVERVIEW & HEALTH */}
              {activeSection === 'overview' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <h1 className="font-headline text-headline-md text-pearl">
                        وضعیت سلامت سیستم و مدیریت کلی
                      </h1>
                      <p className="font-body text-body-md text-on-surface-variant mt-0.5">
                        گزارش لحظه‌ای وضعیت سرور، فروش، مدیران و تنظیمات اصلی سایت
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openCreateModalWithPreset('store_manager')}
                        className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm inline-flex items-center"
                      >
                        افزودن مدیر جدید
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadDashboard()}
                        className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary inline-flex items-center"
                      >
                        به‌روزرسانی
                      </button>
                    </div>
                  </div>

                  {/* Health Status Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'دیتابیس اصلی', ok: data.health.dbOk },
                      {
                        label: `ذخیره مدارک (${data.health.storageProvider === 'r2' ? 'ابری' : 'داخلی'})`,
                        ok: data.health.storageReady ?? (data.health.dbOk || data.health.r2Bound),
                      },
                      { label: 'حافظه سریع', ok: data.health.kvBound },
                      {
                        label: `محیط: ${data.health.environment === 'production' ? 'اصلی' : data.health.environment}`,
                        ok: true,
                      },
                    ].map((h) => (
                      <div
                        key={h.label}
                        className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-label text-label-sm text-pearl">{h.label}</span>
                        <span className={`font-label text-label-sm ${h.ok ? 'text-primary' : 'text-error'}`}>
                          {h.ok ? 'متصل' : 'غیرمتصل'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* KPI Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-variant">کل کاربران فعال</span>
                      <p className="font-display text-headline-md text-pearl tabular-nums">
                        {toFaDigits(totalUsers)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-variant">مدیران ثبت‌شده</span>
                      <p className="font-display text-headline-md text-primary tabular-nums">
                        {toFaDigits(data.admins.length)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-variant">فروش کل سفارش‌ها</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums">
                        {formatToman(Number(data.stats.orders?.gross ?? 0))}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-1">
                      <span className="font-label text-label-sm text-on-surface-variant">سهم خالص سایت</span>
                      <p className="font-title text-title-lg text-primary tabular-nums">
                        {formatToman(Number(data.stats.orders?.net_platform ?? 0))}
                      </p>
                    </div>
                  </div>

                  {/* Quick Section Presets for Adding Managers */}
                  <div className="bg-surface-container border border-outline-variant rounded-2xl p-5 flex flex-col gap-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h2 className="font-title text-title-md text-pearl">
                          انتصاب سریع مدیر برای بخش‌های مختلف
                        </h2>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          روی هر بخش بزنید تا فرم ساخت مدیر با مجوزهای همان بخش باز شود؛ سپس می‌توانید مجوزها را کم یا زیاد کنید.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`${PORTAL_ROUTES.owner}/admins`)}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        مشاهده همه مدیران
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {ADMIN_ROLE_PRESETS.filter((p) => p.id !== 'custom' && p.id !== 'executive_manager').map(
                        (preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => openCreateModalWithPreset(preset.id)}
                            className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant hover:border-primary text-right flex flex-col gap-1.5 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label text-label-md text-pearl">
                                {preset.shortLabel}
                              </span>
                              <span className="font-label text-label-sm text-primary">+ ایجاد</span>
                            </div>
                            <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                              {toFaDigits(preset.permissions.length)} مجوز پیش‌فرض
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Quick Gender Section Control */}
                  <div className="bg-surface-container border border-primary/35 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-title text-title-md text-pearl">
                          کنترل نمایش بخش آرایشگاه‌های زنانه
                        </h2>
                        <span className="font-label text-label-sm text-primary">
                          · {womenSectionEnabled ? 'فعال' : 'فقط نسخه مردانه فعال است'}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-variant">
                        {womenSectionEnabled
                          ? 'هم‌اکنون هر دو بخش آرایشگاه‌های مردانه و زنانه در فهرست سالن‌ها، نوبت‌دهی و فرم ثبت همکاری فعال هستند.'
                          : 'در حال حاضر بخش آرایشگاه‌های زنانه غیرفعال است و کاربران فقط آرایشگاه‌های مردانه را می‌بینند.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => void handleToggleFlag('women_section', womenSectionEnabled)}
                        className={`min-h-[44px] px-5 rounded-xl font-label text-label-md inline-flex items-center whitespace-nowrap transition-colors ${
                          womenSectionEnabled
                            ? 'bg-surface-container-low border border-error/50 text-error hover:bg-error/10'
                            : 'bg-primary text-on-primary shadow-[0_6px_18px_rgba(25,230,230,0.2)]'
                        }`}
                      >
                        {womenSectionEnabled
                          ? 'غیرفعال‌سازی بخش زنانه'
                          : 'فعال‌سازی بخش زنانه'}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`${PORTAL_ROUTES.owner}/pages`)}
                        className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary whitespace-nowrap"
                      >
                        مدیریت وضعیت صفحات
                      </button>
                      <Link
                        to={`${PORTAL_ROUTES.admin}/salons`}
                        className="min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
                      >
                        افزودن آرایشگاه روی نقشه
                      </Link>
                      <Link
                        to={`${PORTAL_ROUTES.admin}/salons?open=neighborhoods`}
                        className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary transition-colors whitespace-nowrap"
                      >
                        مدیریت محله‌های شیراز
                      </Link>
                    </div>
                  </div>

                  {/* Role / Status breakdowns & Top Salons + Revenue Trend */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">کاربران به تفکیک نقش</h2>
                      {data.stats.usersByRole.map((r) => (
                        <div key={r.role} className="flex justify-between text-label-md">
                          <span className="text-on-surface-variant">
                            {ROLE_LABELS_FA[r.role] || r.role}
                          </span>
                          <span className="text-primary tabular-nums">{toFaDigits(r.cnt)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">وضعیت آرایشگاه‌ها</h2>
                      {data.stats.salonsByStatus.map((s) => (
                        <div key={s.status} className="flex justify-between text-label-md">
                          <span className="text-on-surface-variant">
                            {SALON_STATUS_FA[s.status] || s.status}
                          </span>
                          <span className="text-primary tabular-nums">{toFaDigits(s.cnt)}</span>
                        </div>
                      ))}
                      {(data.stats.archivedSalonsCount ?? 0) > 0 && (
                        <div className="flex justify-between text-label-md pt-1 border-t border-outline-variant/60">
                          <span className="text-on-surface-variant">بایگانی‌شده</span>
                          <span className="text-[#F4B860] tabular-nums">
                            {toFaDigits(data.stats.archivedSalonsCount ?? 0)}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">وضعیت نوبت‌ها</h2>
                      {data.stats.appointmentsByStatus.map((a) => (
                        <div key={a.status} className="flex justify-between text-label-md">
                          <span className="text-on-surface-variant">
                            {APPT_STATUS_FA[a.status] || a.status}
                          </span>
                          <span className="text-primary tabular-nums">{toFaDigits(a.cnt)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Top Salons & Revenue Trend */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-title text-title-md text-pearl">پرمراجعه‌ترین آرایشگاه‌ها</h2>
                        <button
                          type="button"
                          onClick={() => navigate(`${PORTAL_ROUTES.owner}/supervision`)}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          مشاهده همه
                        </button>
                      </div>
                      {!data.topSalons?.length ? (
                        <p className="text-body-sm text-on-surface-variant">اطلاعاتی ثبت نشده است.</p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {data.topSalons.slice(0, 5).map((s) => (
                            <div
                              key={s.id}
                              className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/60 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-label text-label-md text-pearl truncate">
                                  {s.name} {s.is_archived === 1 ? '· بایگانی‌شده' : ''}
                                </p>
                                <p className="font-label text-label-sm text-on-surface-variant">
                                  {s.neighborhood} · امتیاز {toFaDigits(s.rating)}
                                </p>
                              </div>
                              <span className="font-label text-label-sm text-primary tabular-nums shrink-0">
                                {toFaDigits(s.appointment_count)} نوبت
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
                      <h2 className="font-title text-title-md text-pearl">روند فروش روزانه</h2>
                      {!data.revenueTrend?.length ? (
                        <p className="text-body-sm text-on-surface-variant">هنوز سفارشی برای نمایش روند فروش ثبت نشده است.</p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {(() => {
                            const maxGross = Math.max(
                              1,
                              ...data.revenueTrend.map((d) => Number(d.gross || 0))
                            );
                            return data.revenueTrend.slice(0, 6).map((row) => {
                              const pct = Math.max(6, Math.round((Number(row.gross || 0) / maxGross) * 100));
                              return (
                                <div key={row.day} className="flex flex-col gap-1">
                                  <div className="flex items-center justify-between text-label-sm tabular-nums">
                                    <span className="text-on-surface-variant" dir="ltr">
                                      {row.day}
                                    </span>
                                    <span className="text-pearl">
                                      {toFaDigits(row.order_count)} سفارش · {formatToman(row.gross)}
                                    </span>
                                  </div>
                                  <div className="h-2 rounded-full bg-surface-container-low overflow-hidden">
                                    <div
                                      className="h-full bg-primary rounded-full"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* SUPERVISION: ACTIONABLE SALONS, USERS & ORDERS */}
              {activeSection === 'supervision' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <h1 className="font-headline text-headline-md text-pearl">
                        مدیریت و نظارت آرایشگاه‌ها، کاربران و سفارش‌ها
                      </h1>
                      <p className="font-body text-body-md text-on-surface-variant mt-0.5">
                        ویرایش پرونده سالن، بایگانی، حذف سالن‌های اشتباه، فعال‌سازی کاربران و پیگیری سفارش‌ها
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {(
                        [
                          { id: 'salons', label: `آرایشگاه‌ها (${toFaDigits(data.salonsOverview?.length ?? 0)})` },
                          { id: 'users', label: `کاربران (${toFaDigits(data.customersOverview?.length ?? 0)})` },
                          { id: 'orders', label: `سفارش‌ها (${toFaDigits(data.recentOrders?.length ?? 0)})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSupervisionTab(tab.id)}
                          className={`min-h-[40px] px-4 rounded-xl font-label text-label-sm border whitespace-nowrap transition-colors ${
                            supervisionTab === tab.id
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                      <Link
                        to={`${PORTAL_ROUTES.admin}/salons`}
                        className="min-h-[40px] px-4 rounded-xl bg-surface-container-low border border-primary/40 text-primary font-label text-label-sm inline-flex items-center whitespace-nowrap hover:bg-primary hover:text-on-primary transition-colors"
                      >
                        افزودن سالن روی نقشه
                      </Link>
                    </div>
                  </div>

                  <input
                    type="search"
                    value={supervisionQuery}
                    onChange={(e) => setSupervisionQuery(e.target.value)}
                    placeholder="جست‌وجو در نام، محله، شماره تماس یا کد سفارش..."
                    className="w-full min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />

                  {supervisionTab === 'salons' && (() => {
                    const filteredSalons = (data.salonsOverview ?? []).filter((s) => {
                      const q = supervisionQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.name.toLowerCase().includes(q) ||
                        s.neighborhood.toLowerCase().includes(q) ||
                        (s.phone ?? '').includes(q)
                      );
                    });

                    if (filteredSalons.length === 0) {
                      return (
                        <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center text-on-surface-variant">
                          آرایشگاهی مطابق جست‌وجوی شما یافت نشد.
                        </div>
                      );
                    }

                    return (
                      <div className="flex flex-col gap-3">
                        {filteredSalons.map((s) => {
                          const isArchived = s.is_archived === 1;
                          const isOpen = s.is_open === 1;
                          const isConfirming = confirmDeleteSalonId === s.id;
                          const busy = busySalonId === s.id;
                          return (
                            <article
                              key={s.id}
                              className={`bg-surface-container border rounded-xl p-4 flex flex-col gap-3 ${
                                isArchived ? 'border-[#F4B860]/45' : 'border-outline-variant'
                              }`}
                            >
                              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <h2 className="font-title text-title-md text-pearl truncate">
                                    {s.name}
                                  </h2>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-label text-label-sm text-on-surface-variant mt-0.5">
                                    <span>{s.neighborhood}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className={isArchived ? 'text-[#F4B860]' : 'text-primary'}>
                                      {isArchived ? 'بایگانی‌شده' : SALON_STATUS_FA[s.status] || s.status}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{s.is_verified === 1 ? 'تأیید طلایی' : 'معمولی'}</span>
                                    {s.phone && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span dir="ltr" className="tabular-nums">
                                          {s.phone}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setDetailSalonId(s.id)}
                                    className="min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
                                  >
                                    پرونده و ویرایش
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleToggleSalonOpen(s.id, isOpen)}
                                    className={`min-h-[38px] px-3 rounded-xl border font-label text-label-sm whitespace-nowrap ${
                                      isOpen
                                        ? 'border-outline text-pearl bg-surface-container-low'
                                        : 'border-error/40 text-error bg-error/10'
                                    }`}
                                  >
                                    {isOpen ? 'باز' : 'بسته'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleToggleSalonArchive(s.id, isArchived)}
                                    className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary whitespace-nowrap"
                                  >
                                    {isArchived ? 'بازگردانی' : 'بایگانی'}
                                  </button>
                                  {!isConfirming && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmDeleteSalonId(s.id)}
                                      className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm hover:bg-error/10 whitespace-nowrap"
                                    >
                                      حذف
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isConfirming && (
                                <div className="pt-3 border-t border-error/25 flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-label text-label-sm text-pearl">
                                    روش حذف «{s.name}» را انتخاب کنید:
                                  </span>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleDeleteSalon(s.id, 'soft')}
                                      className="min-h-[38px] px-3.5 rounded-xl bg-error text-on-primary font-label text-label-sm disabled:opacity-50"
                                    >
                                      حذف از سایت
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleDeleteSalon(s.id, 'permanent')}
                                      className="min-h-[38px] px-3.5 rounded-xl bg-surface-container-low border border-error text-error font-label text-label-sm hover:bg-error/15 disabled:opacity-50"
                                    >
                                      پاک‌سازی دائمی
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmDeleteSalonId(null)}
                                      className="min-h-[38px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                                    >
                                      انصراف
                                    </button>
                                  </div>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {supervisionTab === 'users' && (() => {
                    const allUsers = data.customersOverview ?? [];
                    const verifiedCount = allUsers.filter((u) => Boolean(u.email && u.email_verified_at)).length;
                    const unverifiedCount = allUsers.filter((u) => Boolean(u.email && !u.email_verified_at)).length;
                    const missingCount = allUsers.filter((u) => !u.email).length;
                    const filteredUsers = allUsers.filter((u) => {
                      if (userEmailFilter === 'verified' && (!u.email || !u.email_verified_at)) return false;
                      if (userEmailFilter === 'unverified' && (!u.email || Boolean(u.email_verified_at))) return false;
                      if (userEmailFilter === 'missing' && Boolean(u.email)) return false;
                      const q = supervisionQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        u.full_name.toLowerCase().includes(q) ||
                        (u.email ?? '').toLowerCase().includes(q) ||
                        (u.phone ?? '').includes(q)
                      );
                    });

                    return (
                      <>
                        <div className="flex flex-wrap gap-2 items-center">
                          <span className="font-label text-label-sm text-on-surface-variant ml-1">وضعیت ایمیل:</span>
                          {(
                            [
                              { id: 'all', label: `همه (${toFaDigits(allUsers.length)})` },
                              { id: 'verified', label: `تأییدشده (${toFaDigits(verifiedCount)})` },
                              { id: 'unverified', label: `تأییدنشده (${toFaDigits(unverifiedCount)})` },
                              { id: 'missing', label: `بدون ایمیل (${toFaDigits(missingCount)})` },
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

                        {/* Mobile cards */}
                        <div className="flex flex-col gap-2.5 md:hidden">
                          {filteredUsers.map((u) => (
                            <article
                              key={u.id}
                              className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex flex-col gap-1">
                                <p className="font-title text-title-sm text-pearl truncate">{u.full_name}</p>
                                <p className="font-label text-label-sm text-on-surface-variant truncate">
                                  {ROLE_LABELS_FA[u.role] || u.role} · {u.phone || u.email || '—'}
                                </p>
                                <span
                                  className={`self-start font-label text-label-sm px-2 py-0.5 rounded-md border ${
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
                              </div>
                              <button
                                type="button"
                                disabled={busyUserId === u.id}
                                onClick={() => void handleToggleUserActive(u.id)}
                                className={`min-h-[36px] px-3 rounded-xl border font-label text-label-sm shrink-0 whitespace-nowrap ${
                                  u.is_active === 1
                                    ? 'border-outline text-on-surface bg-surface-container-low'
                                    : 'border-primary/45 text-primary bg-primary/10'
                                }`}
                              >
                                {u.is_active === 1 ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                              </button>
                            </article>
                          ))}
                        </div>

                        {/* Desktop table */}
                        <div className="hidden md:block bg-surface-container border border-outline-variant rounded-xl overflow-x-auto">
                          <table className="w-full text-right text-body-md">
                            <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                              <tr>
                                <th className="p-3">نام و نام خانوادگی</th>
                                <th className="p-3">نقش</th>
                                <th className="p-3">شماره تماس</th>
                                <th className="p-3">ایمیل و تأیید</th>
                                <th className="p-3">وضعیت</th>
                                <th className="p-3">مدیریت</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-outline-variant">
                              {filteredUsers.map((u) => (
                                <tr key={u.id}>
                                  <td className="p-3 text-pearl">{u.full_name}</td>
                                  <td className="p-3 text-primary">{ROLE_LABELS_FA[u.role] || u.role}</td>
                                  <td className="p-3 text-on-surface-variant tabular-nums" dir="ltr">
                                    {u.phone || '—'}
                                  </td>
                                  <td className="p-3">
                                    <div className="flex flex-col gap-0.5 items-start">
                                      <span className="text-on-surface-variant" dir="ltr">
                                        {u.email || '—'}
                                      </span>
                                      <span
                                        className={`font-label text-label-sm ${
                                          !u.email
                                            ? 'text-on-surface-variant'
                                            : u.email_verified_at
                                              ? 'text-[#32C48D]'
                                              : 'text-[#F4B860]'
                                        }`}
                                      >
                                        {!u.email
                                          ? 'ثبت‌نشده'
                                          : u.email_verified_at
                                            ? 'تأییدشده'
                                            : 'تأییدنشده'}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="p-3">
                                    <span className={u.is_active === 1 ? 'text-[#32C48D]' : 'text-[#EF6A75]'}>
                                      {u.is_active === 1 ? 'فعال' : 'غیرفعال'}
                                    </span>
                                  </td>
                                  <td className="p-3">
                                    <button
                                      type="button"
                                      disabled={busyUserId === u.id}
                                      onClick={() => void handleToggleUserActive(u.id)}
                                      className="min-h-[34px] px-3 rounded-lg bg-surface-container-low border border-outline-variant text-pearl font-label text-label-sm hover:border-primary whitespace-nowrap"
                                    >
                                      {u.is_active === 1 ? 'مسدود / غیرفعال' : 'فعال کردن'}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    );
                  })()}

                  {supervisionTab === 'orders' && (() => {
                    const filteredOrders = (data.recentOrders ?? []).filter((o) => {
                      const q = supervisionQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        o.order_code.toLowerCase().includes(q) ||
                        o.product_name.toLowerCase().includes(q) ||
                        o.customer_name.toLowerCase().includes(q) ||
                        o.seller_name.toLowerCase().includes(q)
                      );
                    });

                    return (
                      <div className="flex flex-col gap-3">
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => navigate(`${PORTAL_ROUTES.owner}/orders`)}
                            className="min-h-[38px] px-4 rounded-xl bg-surface-container border border-primary/40 text-primary font-label text-label-sm inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors"
                          >
                            مدیریت کامل سفارش‌ها و پیگیری ارسال
                          </button>
                        </div>
                        {/* Mobile cards */}
                        <div className="flex flex-col gap-2.5 md:hidden">
                          {filteredOrders.map((o) => (
                            <article
                              key={o.id}
                              className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex flex-col gap-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-label text-label-sm text-primary" dir="ltr">
                                  {o.order_code}
                                </span>
                                <span className="font-label text-label-sm text-pearl tabular-nums">
                                  {formatToman(o.total_price)}
                                </span>
                              </div>
                              <p className="font-title text-title-sm text-pearl">
                                {o.product_name} ({toFaDigits(o.quantity)})
                              </p>
                              <p className="font-label text-label-sm text-on-surface-variant">
                                {o.customer_name} · {ORDER_STAGE_FA[o.status] || o.status}
                              </p>
                            </article>
                          ))}
                        </div>
                        {/* Desktop table */}
                        <div className="hidden md:block bg-surface-container border border-outline-variant rounded-xl overflow-x-auto">
                          <table className="w-full text-right text-body-md">
                            <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                              <tr>
                                <th className="p-3">کد سفارش</th>
                                <th className="p-3">محصول و فروشنده</th>
                                <th className="p-3">مشتری</th>
                                <th className="p-3">مبلغ</th>
                                <th className="p-3">مرحله سفارش</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-outline-variant tabular-nums">
                              {filteredOrders.map((o) => (
                                <tr key={o.id}>
                                  <td className="p-3 text-primary font-label" dir="ltr">
                                    {o.order_code}
                                  </td>
                                  <td className="p-3 text-pearl">
                                    {o.product_name} ({toFaDigits(o.quantity)}) · {o.seller_name}
                                  </td>
                                  <td className="p-3 text-on-surface-variant">
                                    {o.customer_name} · {o.customer_phone}
                                  </td>
                                  <td className="p-3 text-pearl">{formatToman(o.total_price)}</td>
                                  <td className="p-3 text-primary">
                                    {ORDER_STAGE_FA[o.status] || o.status}
                                    {o.tracking_code_post ? ` · کد رهگیری: ${o.tracking_code_post}` : ''}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}
                </section>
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
              {activeSection === 'orders' && (
                <StoreManagementPanel initialTab="orders" onDataChanged={() => void loadDashboard()} />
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
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <h1 className="font-headline text-headline-md text-pearl">
                        مدیران و سطح دسترسی بخش‌ها
                      </h1>
                      <p className="font-body text-body-md text-on-surface-variant">
                        ایجاد مدیر برای هر بخش (فروشگاه، سالن‌ها، پشتیبانی و...) و تغییر آسان مجوزها در هر زمان
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateModalWithPreset('store_manager')}
                      className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center shadow-[0_6px_18px_rgba(25,230,230,0.18)]"
                    >
                      افزودن مدیر جدید
                    </button>
                  </div>

                  {/* Quick-Create Departmental Buttons */}
                  <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-2.5">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      انتخاب سریع بخش برای ساخت مدیر جدید:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {ADMIN_ROLE_PRESETS.filter((p) => p.id !== 'custom').map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => openCreateModalWithPreset(preset.id)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant hover:border-primary text-pearl font-label text-label-sm inline-flex items-center transition-colors"
                        >
                          + {preset.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Search & Filter */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="flex-1 relative">
                      <input
                        type="search"
                        value={adminSearch}
                        onChange={(e) => setAdminSearch(e.target.value)}
                        placeholder="جست‌وجوی مدیر (نام، ایمیل یا موبایل)..."
                        className="w-full min-h-[44px] px-3.5 bg-surface-container border border-outline-variant rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all', label: 'همه' },
                        ...ADMIN_ROLE_PRESETS.map((p) => ({ id: p.id, label: p.shortLabel })),
                        { id: 'inactive', label: 'غیرفعال' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setAdminPresetFilter(tab.id)}
                          className={`min-h-[38px] px-3 rounded-lg font-label text-label-sm border transition-colors whitespace-nowrap ${
                            adminPresetFilter === tab.id
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-pearl'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredAdmins.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-8 text-center flex flex-col items-center gap-3">
                      <p className="font-title text-title-md text-pearl">
                        {data.admins.length === 0
                          ? 'هنوز مدیری غیر از مالک اصلی ایجاد نشده است'
                          : 'مدیری با این فیلتر پیدا نشد'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (data.admins.length === 0) {
                            openCreateModalWithPreset('store_manager');
                          } else {
                            setAdminSearch('');
                            setAdminPresetFilter('all');
                          }
                        }}
                        className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                      >
                        {data.admins.length === 0 ? 'ایجاد اولین مدیر' : 'نمایش همه مدیران'}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {filteredAdmins.map((adm) => {
                        const detectedPreset = detectAdminPreset(adm.permissions, availablePerms);
                        const isConfirmDelete = confirmDeleteAdminId === adm.id;

                        return (
                          <article
                            key={adm.id}
                            className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3"
                          >
                            <div className="flex items-start justify-between flex-wrap gap-3">
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h2 className="font-title text-title-md text-pearl">{adm.full_name}</h2>
                                  <span className="font-label text-label-sm text-primary">
                                    · {detectedPreset.label}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap font-label text-label-sm text-on-surface-variant">
                                  <span dir="ltr">{adm.email}</span>
                                  <span aria-hidden="true">·</span>
                                  <span dir="ltr" className="tabular-nums">
                                    {adm.phone}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    وضعیت: {adm.is_active === 1 ? 'فعال' : 'غیرفعال'}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    ورود دو مرحله‌ای: {adm.totp_enabled ? 'فعال' : 'غیرفعال'}
                                  </span>
                                  {adm.last_login_at && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">
                                        آخرین ورود: {formatJalaliDateTime(adm.last_login_at)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAdminId(adm.id);
                                    setEditPerms(adm.permissions);
                                  }}
                                  className="min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors"
                                >
                                  تغییر بخش و مجوزها ({toFaDigits(adm.permissions.length)})
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleAdminActive(adm.id)}
                                  className={`min-h-[38px] px-3.5 rounded-xl border font-label text-label-sm ${
                                    adm.is_active === 1
                                      ? 'border-outline text-on-surface hover:border-error hover:text-error bg-surface-container-low'
                                      : 'border-primary/40 text-primary bg-primary/10'
                                  }`}
                                >
                                  {adm.is_active === 1 ? 'غیرفعال کردن' : 'فعال کردن'}
                                </button>

                                {isConfirmDelete ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteAdmin(adm.id)}
                                      className="min-h-[38px] px-3 rounded-xl bg-error text-on-primary font-label text-label-sm"
                                    >
                                      تأیید حذف
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteAdminId(null)}
                                      className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                                    >
                                      انصراف
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAdminId(adm.id)}
                                    className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-error/35 text-error font-label text-label-sm hover:bg-error/10"
                                  >
                                    حذف
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="pt-2 border-t border-outline-variant/60 flex flex-wrap gap-x-3 gap-y-1 font-label text-label-sm text-on-surface-variant">
                              {adm.permissions.length === 0 ? (
                                <span className="text-error">بدون مجوز فعال</span>
                              ) : (
                                adm.permissions.map((perm, idx) => (
                                  <span key={perm} className="inline-flex items-center gap-1 text-on-surface">
                                    {idx > 0 && (
                                      <span className="text-outline pl-1" aria-hidden="true">
                                        /
                                      </span>
                                    )}
                                    <span>{PERM_LABELS[perm] || perm}</span>
                                  </span>
                                ))
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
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
                <section className="flex flex-col gap-gutter-md">
                  <div>
                    <h1 className="font-headline text-headline-md text-pearl">
                      کلیدهای کنترل امکانات سایت
                    </h1>
                    <p className="font-body text-body-md text-on-surface-variant mt-1">
                      از این بخش می‌توانید بخش آرایشگاه‌های زنانه، فروشگاه، نظرات و سایر امکانات سایت را بدون تغییر کد فعال یا غیرفعال کنید.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    {data.featureFlags.map((flag) => {
                      const enabled = flag.is_enabled === 1;
                      const isWomenFlag = flag.key === 'women_section';
                      return (
                        <article
                          key={flag.key}
                          className={`bg-surface-container rounded-xl p-4 flex items-center justify-between gap-4 border ${
                            isWomenFlag ? 'border-primary/45' : 'border-outline-variant'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h2 className="font-title text-title-md text-pearl">{flag.label_fa}</h2>
                              {isWomenFlag && (
                                <span className="font-label text-label-sm text-primary">
                                  · تنظیم نسخه مردانه / زنانه
                                </span>
                              )}
                            </div>
                            <p className="font-body text-body-md text-on-surface-variant">{flag.description}</p>
                            <span dir="ltr" className="font-label text-label-sm text-primary">
                              {flag.key}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleToggleFlag(flag.key, enabled)}
                            className={`min-h-[42px] px-4 rounded-xl font-label text-label-sm shrink-0 whitespace-nowrap ${
                              enabled
                                ? 'bg-primary text-on-primary'
                                : 'bg-surface-container-low border border-outline text-on-surface-variant hover:border-primary hover:text-pearl'
                            }`}
                          >
                            {enabled ? 'فعال (غیرفعال شود)' : 'غیرفعال (فعال شود)'}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 5. INTEGRATIONS */}
              {activeSection === 'integrations' && (
                <section className="flex flex-col gap-gutter-md">
                  <div>
                    <h1 className="font-headline text-headline-md text-pearl">
                      مدیریت درگاه پرداخت و سرویس‌های خارجی
                    </h1>
                    <p className="font-body text-body-md text-on-surface-variant">
                      تا زمان تنظیم کلیدهای واقعی در تنظیمات کلودفلر، سرویس‌ها در حالت ایمن غیرفعال نگه داشته می‌شوند.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    {data.integrations.map((item) => (
                      <article
                        key={item.provider}
                        className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3"
                      >
                        <div className="flex items-center justify-between">
                          <h2 className="font-title text-title-md text-pearl">{item.display_name}</h2>
                          <span dir="ltr" className="font-label text-label-sm text-primary">
                            {item.provider}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(
                            [
                              { val: 'disabled', label: 'غیرفعال' },
                              { val: 'pending_approval', label: 'در انتظار تأیید' },
                              { val: 'active', label: 'فعال (تأیید مالک)' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() => void handleUpdateIntegration(item.provider, opt.val)}
                              className={`min-h-[36px] px-3 rounded-xl border font-label text-label-sm ${
                                item.status === opt.val
                                  ? 'bg-primary text-on-primary border-primary'
                                  : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:border-primary'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* 6. FINANCIAL LEDGER & COMMISSIONS */}
              {activeSection === 'ledger' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">
                    دفتر کل مالی و تنظیم نرخ کمیسیون
                  </h1>

                  <form
                    onSubmit={handleSaveCommission}
                    className="bg-surface-container border border-primary/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4">
                      <span className="text-label-sm text-on-surface-variant">مجموع فروش</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums mt-1">
                        {formatToman(Number(data.stats.orders?.gross ?? 0))}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4">
                      <span className="text-label-sm text-on-surface-variant">سهم خالص آرایشگاه‌یار</span>
                      <p className="font-title text-title-lg text-primary tabular-nums mt-1">
                        {formatToman(Number(data.stats.orders?.net_platform ?? 0))}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-xl p-4">
                      <span className="text-label-sm text-on-surface-variant">سهم قابل تسویه آرایشگاه‌ها</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums mt-1">
                        {formatToman(Number(data.stats.orders?.seller_payout ?? 0))}
                      </p>
                    </div>
                  </div>
                  <div className="bg-surface-container border border-outline-variant rounded-xl overflow-x-auto">
                    <table className="w-full text-right text-body-md">
                      <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                        <tr>
                          <th className="p-3">نوع سند</th>
                          <th className="p-3">مبلغ کل</th>
                          <th className="p-3">کمیسیون</th>
                          <th className="p-3">سهم سایت</th>
                          <th className="p-3">سهم فروشنده</th>
                          <th className="p-3">تاریخ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant tabular-nums">
                        {ledgerRows.map((row) => (
                          <tr key={row.id}>
                            <td className="p-3 text-pearl">{row.note}</td>
                            <td className="p-3 text-pearl">{formatToman(row.gross_amount)}</td>
                            <td className="p-3 text-on-surface-variant">{formatToman(row.commission_amount)}</td>
                            <td className="p-3 text-primary">{formatToman(row.net_platform_amount)}</td>
                            <td className="p-3 text-pearl">{formatToman(row.seller_payout_amount)}</td>
                            <td className="p-3 text-on-surface-variant">{formatJalaliDateTime(row.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* 7. AUDIT LOGS & TELEGRAM */}
              {activeSection === 'audit' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h1 className="font-headline text-headline-md text-pearl">
                      گزارش رویدادهای امنیتی و تلگرام
                    </h1>
                    <span className="font-label text-label-sm text-primary tabular-nums">
                      {toFaDigits(data.stats.telegramUpdatesCount)} رویداد تلگرام ·{' '}
                      {toFaDigits(data.telegramUsers.length)} کاربر تلگرام
                    </span>
                  </div>

                  <form onSubmit={handleSearchAuditLogs} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="search"
                      value={auditQuery}
                      onChange={(e) => setAuditQuery(e.target.value)}
                      placeholder="جست‌وجو در عملیات، شناسه هدف یا جزئیات..."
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
                      فیلتر گزارش‌ها
                    </button>
                  </form>

                  <div className="bg-surface-container border border-outline-variant rounded-xl overflow-x-auto">
                    <table className="w-full text-right text-body-md">
                      <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                        <tr>
                          <th className="p-3">عملیات</th>
                          <th className="p-3">نقش</th>
                          <th className="p-3">هدف</th>
                          <th className="p-3">آی‌پی</th>
                          <th className="p-3">زمان</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {(filteredAuditLogs ?? data.auditLogs).map((log) => (
                          <tr key={log.id}>
                            <td className="p-3 text-primary font-label text-label-sm" dir="ltr">
                              {log.action}
                            </td>
                            <td className="p-3 text-pearl">{ROLE_LABELS_FA[log.actor_role] || log.actor_role}</td>
                            <td className="p-3 text-on-surface-variant" dir="ltr">
                              {log.target_type} {log.target_id ? `(${log.target_id.slice(-6)})` : ''}
                            </td>
                            <td className="p-3 text-on-surface-variant tabular-nums" dir="ltr">
                              {log.ip_address || '—'}
                            </td>
                            <td className="p-3 text-on-surface-variant tabular-nums">
                              {formatJalaliDateTime(log.created_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Create Admin Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="ایجاد حساب مدیر جدید"
        >
          <form
            onSubmit={handleCreateAdmin}
            className="w-full max-w-3xl bg-surface-container border border-outline rounded-2xl p-gutter-lg flex flex-col gap-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
              <div>
                <h2 className="font-title text-title-lg text-pearl">افزودن مدیر جدید و تعیین دسترسی</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  مشخصات مدیر را وارد کنید، بخش مدیریتی را بزنید تا مجوزها خودکار انتخاب شوند و در صورت نیاز تغییرشان دهید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="بستن"
                className="w-10 h-10 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary shrink-0"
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
                  type="email"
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
                  type="tel"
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
                className="min-h-[42px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={savingAdmin}
                className="min-h-[42px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="ویرایش بخش و مجوزهای مدیر"
        >
          <div className="w-full max-w-3xl bg-surface-container border border-outline rounded-2xl p-gutter-lg flex flex-col gap-4 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
              <div>
                <h2 className="font-title text-title-lg text-pearl">
                  تنظیم بخش و مجوزهای {editingAdmin?.full_name || 'مدیر'}
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  بخش مدیریتی جدید را انتخاب کنید یا تیک مجوزها را به‌صورت دستی تغییر دهید.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdminId(null)}
                aria-label="بستن"
                className="w-10 h-10 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-center text-secondary hover:text-primary shrink-0"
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
                className="min-h-[42px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={savingAdmin}
                onClick={() => void handleSavePermissions()}
                className="min-h-[42px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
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

      {/* Mobile Slide-Up Menu Drawer (Categorized) */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-surface/80 backdrop-blur-sm flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="فهرست کامل بخش‌های پنل مالک"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-surface-container border-t border-outline rounded-t-2xl p-4 flex flex-col gap-3 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-outline-variant">
              <span className="font-title text-title-md text-pearl">بخش‌های کنسول مالک</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] px-3 rounded-xl text-on-surface-variant hover:text-pearl"
              >
                بستن
              </button>
            </div>
            {OWNER_NAV_GROUPS.map((group) => (
              <div key={group.id} className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-on-surface-variant px-1">
                  {group.title}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {OWNER_NAV.filter((n) => n.category === group.id).map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          navigate(
                            item.id === 'overview'
                              ? PORTAL_ROUTES.owner
                              : `${PORTAL_ROUTES.owner}/${item.id}`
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
                        <span className="truncate">{item.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="منوی پنل مالک"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-md border-t border-outline"
      >
        <div className="grid grid-cols-5 h-16 px-1 gap-1 items-center">
          {OWNER_NAV.slice(0, 4).map((item) => {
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
                className={`min-h-[44px] px-1 rounded-xl font-label text-[11px] flex flex-col items-center justify-center gap-0.5 ${
                  active ? 'text-primary bg-primary/15' : 'text-on-surface-variant'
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
            className={`min-h-[44px] px-1 rounded-xl font-label text-[11px] flex flex-col items-center justify-center gap-0.5 ${
              OWNER_NAV.slice(4).some((i) => i.id === activeSection)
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
