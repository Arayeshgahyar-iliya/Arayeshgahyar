import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageControlsManager } from '../components/PageControlsManager';
import { PasswordInput } from '../components/PasswordInput';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, toFaDigits } from '../data/mockData';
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

type OwnerSectionId = 'overview' | 'admins' | 'pages' | 'flags' | 'integrations' | 'ledger' | 'audit';

const OWNER_NAV: { id: OwnerSectionId; label: string; icon: string }[] = [
  { id: 'overview', label: 'نمای کلی و سلامت سیستم', icon: 'shield_person' },
  { id: 'admins', label: 'مدیران و سطح دسترسی', icon: 'admin_panel_settings' },
  { id: 'pages', label: 'مدیریت صفحات سایت', icon: 'web_asset' },
  { id: 'flags', label: 'امکانات و کلیدهای سایت', icon: 'toggle_on' },
  { id: 'integrations', label: 'درگاه‌ها و سرویس‌های خارجی', icon: 'hub' },
  { id: 'ledger', label: 'دفتر کل مالی و کمیسیون', icon: 'account_balance' },
  { id: 'audit', label: 'گزارش فعالیت‌ها و تلگرام', icon: 'history' },
];

const ROLE_LABELS_FA: Record<string, string> = {
  owner: 'مالک اصلی',
  admin: 'مدیر',
  barber: 'آرایشگر همکار',
  customer: 'مشتری',
};

const SALON_STATUS_FA: Record<string, string> = {
  approved: 'تأییدشده و فعال',
  pending: 'در انتظار تأیید',
  suspended: 'معلق‌شده',
  rejected: 'ردشده',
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
                  <span className="inline-flex items-center gap-1.5 font-label text-label-md text-pearl">
                    <span
                      className={`material-symbols-outlined text-[18px] ${
                        isSelected ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                      aria-hidden="true"
                    >
                      {preset.icon}
                    </span>
                    <span>{preset.shortLabel}</span>
                  </span>
                  {isSelected && (
                    <span className="material-symbols-outlined text-primary text-[18px]" aria-hidden="true">
                      check_circle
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
                  <span className="inline-flex items-center gap-1.5 font-label text-label-md text-pearl">
                    <span className="material-symbols-outlined text-primary text-[18px]" aria-hidden="true">
                      {group.icon}
                    </span>
                    <span>{group.title}</span>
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
  const { authUser, refreshBootstrap, logout } = useApp();

  const activeSection: OwnerSectionId = OWNER_NAV.some((item) => item.id === section)
    ? (section as OwnerSectionId)
    : 'overview';

  const [data, setData] = useState<OwnerDashboardPayload | null>(null);
  const [ledgerRows, setLedgerRows] = useState<AdminDashboardPayload['ledger']>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
      if (adminRes?.ledger) {
        setLedgerRows(adminRes.ledger);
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
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[72px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-title text-title-md text-pearl shrink-0">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-9 h-9 rounded-full object-cover border border-primary/50 shrink-0"
              />
              <span>آرایشگاه‌یار</span>
            </Link>
            <span className="text-outline">|</span>
            <span className="font-label text-label-lg text-primary truncate">
              کنسول مدیریت مالک ({authUser?.full_name})
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={PORTAL_ROUTES.admin}
              className="min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                dashboard
              </span>
              <span>پنل مدیریت کل</span>
            </Link>
            <Link
              to="/"
              className="min-h-[38px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hidden sm:inline-flex items-center gap-1.5 hover:border-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                public
              </span>
              <span>مشاهده سایت</span>
            </Link>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="min-h-[38px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                logout
              </span>
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-6 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-1.5 bg-surface-container-low border border-outline-variant rounded-2xl p-3 sticky top-24">
          <div className="px-3 py-2.5 border-b border-outline-variant mb-1 flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/35 flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                verified_user
              </span>
            </div>
            <div className="min-w-0">
              <p className="font-title text-title-md text-pearl truncate">مالک اصلی سیستم</p>
              <p className="font-label text-label-sm text-primary truncate">کنترل کامل بخش‌ها و مدیران</p>
            </div>
          </div>
          {OWNER_NAV.map((item) => {
            const active = activeSection === item.id;
            const badgeCount =
              item.id === 'admins'
                ? data?.admins.length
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
                className={`min-h-[44px] px-3.5 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right transition-colors ${
                  active
                    ? 'bg-primary/15 text-primary border border-primary/35'
                    : 'border border-transparent text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof badgeCount === 'number' && (
                  <span className="font-label text-label-sm tabular-nums text-primary">
                    {toFaDigits(badgeCount)}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        <main className="lg:col-span-9 min-w-0 flex flex-col gap-gutter-lg">
          {notice && (
            <div className="p-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-md flex items-center gap-2">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                check_circle
              </span>
              <span>{notice}</span>
            </div>
          )}
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-md flex items-center gap-2">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                error
              </span>
              <span>{errorMsg}</span>
            </div>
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
                        className="min-h-[40px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm inline-flex items-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          person_add
                        </span>
                        <span>افزودن مدیر جدید</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadDashboard()}
                        className="min-h-[40px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary inline-flex items-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          refresh
                        </span>
                        <span>به‌روزرسانی</span>
                      </button>
                    </div>
                  </div>

                  {/* Health Status Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'دیتابیس اصلی', ok: data.health.dbOk, icon: 'database' },
                      {
                        label: `ذخیره مدارک (${data.health.storageProvider === 'r2' ? 'ابری' : 'داخلی'})`,
                        ok: data.health.storageReady ?? (data.health.dbOk || data.health.r2Bound),
                        icon: 'folder_managed',
                      },
                      { label: 'حافظه سریع', ok: data.health.kvBound, icon: 'bolt' },
                      {
                        label: `محیط: ${data.health.environment === 'production' ? 'اصلی' : data.health.environment}`,
                        ok: true,
                        icon: 'dns',
                      },
                    ].map((h) => (
                      <div
                        key={h.label}
                        className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex items-center justify-between gap-2"
                      >
                        <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-pearl">
                          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                            {h.icon}
                          </span>
                          <span>{h.label}</span>
                        </span>
                        <span
                          className={`font-label text-label-sm inline-flex items-center gap-1 ${
                            h.ok ? 'text-primary' : 'text-error'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            {h.ok ? 'check_circle' : 'cancel'}
                          </span>
                          <span>{h.ok ? 'متصل' : 'غیرمتصل'}</span>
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
                              <span className="inline-flex items-center gap-1.5 font-label text-label-md text-pearl">
                                <span className="material-symbols-outlined text-primary text-[19px]" aria-hidden="true">
                                  {preset.icon}
                                </span>
                                <span>{preset.shortLabel}</span>
                              </span>
                              <span className="material-symbols-outlined text-primary text-[18px]" aria-hidden="true">
                                add
                              </span>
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
                        <span className="material-symbols-outlined text-primary text-title-lg" aria-hidden="true">
                          tune
                        </span>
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
                        className={`min-h-[44px] px-5 rounded-xl font-label text-label-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          womenSectionEnabled
                            ? 'bg-surface-container-low border border-error/50 text-error hover:bg-error/10'
                            : 'bg-primary text-on-primary shadow-[0_6px_18px_rgba(25,230,230,0.2)]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {womenSectionEnabled ? 'toggle_off' : 'toggle_on'}
                        </span>
                        <span>
                          {womenSectionEnabled
                            ? 'غیرفعال‌سازی بخش زنانه'
                            : 'فعال‌سازی بخش زنانه'}
                        </span>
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
                        className="min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1.5 hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          add_location_alt
                        </span>
                        <span>افزودن آرایشگاه روی نقشه</span>
                      </Link>
                    </div>
                  </div>

                  {/* Role / Status breakdowns */}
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
                </section>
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
                      className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5 shadow-[0_6px_18px_rgba(25,230,230,0.18)]"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        person_add
                      </span>
                      <span>افزودن مدیر جدید</span>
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
                          className="min-h-[40px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant hover:border-primary text-pearl font-label text-label-sm inline-flex items-center gap-1.5 transition-colors"
                        >
                          <span className="material-symbols-outlined text-primary text-[18px]" aria-hidden="true">
                            {preset.icon}
                          </span>
                          <span>+ {preset.shortLabel}</span>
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
                      <span className="material-symbols-outlined text-4xl text-on-surface-variant" aria-hidden="true">
                        group_off
                      </span>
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
                                  <span className="font-label text-label-sm text-primary inline-flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                      {detectedPreset.icon}
                                    </span>
                                    <span>{detectedPreset.label}</span>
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
                                  className="min-h-[38px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center gap-1 hover:bg-primary hover:text-on-primary transition-colors"
                                >
                                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                                    edit
                                  </span>
                                  <span>تغییر بخش و مجوزها ({toFaDigits(adm.permissions.length)})</span>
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

              {/* 3. SITE PAGES ENABLE / DISABLE & MAINTENANCE */}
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

              {/* 6. FINANCIAL LEDGER */}
              {activeSection === 'ledger' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">
                    دفتر کل مالی و تسویه کمیسیون‌ها
                  </h1>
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
                        {data.auditLogs.map((log) => (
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

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="منوی پنل مالک"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/90 backdrop-blur-md border-t border-outline overflow-x-auto"
      >
        <div className="flex items-center justify-around min-w-max px-2 h-16 gap-2">
          {OWNER_NAV.map((item) => {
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
                className={`px-3 py-1.5 rounded-xl font-label text-label-sm inline-flex items-center gap-1 whitespace-nowrap ${
                  active ? 'text-primary bg-primary/15' : 'text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
