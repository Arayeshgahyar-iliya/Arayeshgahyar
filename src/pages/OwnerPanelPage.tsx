import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageControlsManager } from '../components/PageControlsManager';
import { PasswordInput } from '../components/PasswordInput';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { formatToman, IMAGES, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type AdminDashboardPayload,
  type IntegrationItem,
  type OwnerDashboardPayload,
} from '../lib/api';

type OwnerSectionId = 'overview' | 'admins' | 'pages' | 'flags' | 'integrations' | 'ledger' | 'audit';

const OWNER_NAV: { id: OwnerSectionId; label: string; icon: string }[] = [
  { id: 'overview', label: 'سلامت سیستم و داشبورد مالک', icon: 'shield_person' },
  { id: 'admins', label: 'مدیران و ماتریس مجوزها', icon: 'admin_panel_settings' },
  { id: 'pages', label: 'مدیریت صفحات سایت', icon: 'web_asset' },
  { id: 'flags', label: 'کلیدهای امکانات سایت', icon: 'toggle_on' },
  { id: 'integrations', label: 'درگاه‌ها و سرویس‌های خارجی', icon: 'hub' },
  { id: 'ledger', label: 'دفتر کل مالی و کمیسیون', icon: 'account_balance' },
  { id: 'audit', label: 'گزارش‌های امنیتی و تلگرام', icon: 'history' },
];

const PERM_LABELS: Record<string, string> = {
  'products.view': 'مشاهده محصولات',
  'products.create': 'افزودن محصول',
  'products.edit': 'ویرایش قیمت/موجودی/کمیسیون',
  'products.delete': 'حذف محصول',
  'orders.view': 'مشاهده سفارشات',
  'orders.manage': 'مدیریت وضعیت سفارشات',
  'reviews.moderate': 'تأیید و رد نظرات',
  'salons.manage': 'مدیریت سالن‌ها و مدارک همکار',
  'appointments.manage': 'مدیریت نوبت‌ها',
  'complaints.manage': 'رسیدگی به شکایات و پیام‌ها',
  'notifications.send': 'ارسال اعلان سیستمی',
  'reports.view': 'مشاهده داشبورد و گزارشات کل',
  'integrations.manage': 'مدیریت اتصالات',
  'settings.manage': 'تنظیمات و لینک‌های سایت',
  'users.manage': 'مدیریت وضعیت کاربران',
};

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

  // Create Admin Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPerms, setNewPerms] = useState<string[]>([
    'reports.view',
    'orders.view',
    'orders.manage',
    'complaints.manage',
  ]);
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
    setTimeout(() => setNotice(null), 3500);
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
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
      await loadDashboard();
      showToast('حساب مدیر جدید با مجوزهای انتخابی ساخته شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ساخت مدیر ناموفق بود.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleSavePermissions = async () => {
    if (!editingAdminId) return;
    setSavingAdmin(true);
    try {
      await apiFetch(`/api/v1/owner/admins/${editingAdminId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: editPerms }),
      });
      setEditingAdminId(null);
      await loadDashboard();
      showToast('مجوزهای مدیر به‌روزرسانی شد.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'به‌روزرسانی مجوزها ناموفق بود.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (adminId: string) => {
    try {
      await apiFetch(`/api/v1/admin/users/${adminId}/toggle-active`, { method: 'PATCH' });
      await loadDashboard();
      showToast('وضعیت حساب مدیر تغییر یافت.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر وضعیت ناموفق بود.');
    }
  };

  const handleToggleFlag = async (key: string, currentEnabled: boolean) => {
    try {
      await apiFetch(`/api/v1/owner/feature-flags/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !currentEnabled }),
      });
      await Promise.all([loadDashboard(), refreshBootstrap()]);
      if (key === 'women_section') {
        showToast(
          !currentEnabled
            ? 'بخش آرایشگاه‌های زنانه فعال شد و در فهرست سالن‌ها و ثبت همکاری نمایش داده می‌شود.'
            : 'بخش آرایشگاه‌های زنانه غیرفعال شد و سایت روی نسخه مردانه قرار گرفت.'
        );
      } else {
        showToast('کلید قابلیت سایت به‌روزرسانی شد.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر قابلیت ناموفق بود.');
    }
  };

  const handleUpdateIntegration = async (
    provider: string,
    status: IntegrationItem['status']
  ) => {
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

  const availablePerms = data?.health.availablePermissions ?? Object.keys(PERM_LABELS);
  const womenSectionFlag = useMemo(
    () => data?.featureFlags.find((f) => f.key === 'women_section') ?? null,
    [data]
  );
  const womenSectionEnabled = womenSectionFlag?.is_enabled === 1;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface pb-20 lg:pb-0">
      <header className="sticky top-0 z-40 w-full bg-surface/85 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[68px] flex items-center justify-between gap-4">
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
              کنسول اختصاصی مالک پلتفرم ({authUser?.full_name})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/admin"
              className="min-h-[38px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors"
            >
              پنل مدیریت کل
            </Link>
            <Link
              to="/"
              className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm hidden sm:inline-flex items-center hover:border-primary"
            >
              مشاهده سایت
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
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-1.5 bg-surface-container-low border border-outline-variant rounded-xl p-3 sticky top-24">
          <div className="px-3 py-2 border-b border-outline-variant mb-1 flex items-center gap-2.5">
            <span className="material-symbols-outlined text-primary text-headline-md" aria-hidden="true">
              verified_user
            </span>
            <div className="min-w-0">
              <p className="font-title text-title-md text-pearl truncate">مالک اصلی سیستم</p>
              <p className="font-label text-label-sm text-primary truncate">دسترسی کامل زیرساخت و RBAC</p>
            </div>
          </div>
          {OWNER_NAV.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id === 'overview' ? '/owner' : `/owner/${item.id}`)}
                className={`min-h-[44px] px-3.5 rounded-md font-label text-label-md flex items-center gap-2.5 text-right transition-colors ${
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-pearl'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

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
          ) : data ? (
            <>
              {/* 1. OVERVIEW & HEALTH */}
              {activeSection === 'overview' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <h1 className="font-headline text-headline-md text-pearl">
                      وضعیت سلامت سرور و خلاصه پلتفرم
                    </h1>
                    <button
                      type="button"
                      onClick={() => void loadDashboard()}
                      className="min-h-[40px] px-4 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-sm hover:border-primary"
                    >
                      به‌روزرسانی زنده
                    </button>
                  </div>

                  {/* Health Badges */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'دیتابیس D1 / SQL', ok: data.health.dbOk },
                      {
                        label: `ذخیره مدارک (${data.health.storageProvider === 'r2' ? 'R2' : 'D1 امن'})`,
                        ok: data.health.storageReady ?? (data.health.dbOk || data.health.r2Bound),
                      },
                      { label: 'حافظه سریع KV', ok: data.health.kvBound },
                      { label: `محیط: ${data.health.environment}`, ok: true },
                    ].map((h) => (
                      <div
                        key={h.label}
                        className="bg-surface-container border border-outline-variant rounded-lg p-3.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-label text-label-sm text-pearl">{h.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                            h.ok ? 'bg-primary/15 text-primary' : 'bg-error/15 text-error'
                          }`}
                        >
                          {h.ok ? 'متصل' : 'غیرمتصل'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* KPI Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="font-label text-label-sm text-on-surface-variant">کل کاربران فعال</span>
                      <p className="font-display text-headline-md text-pearl tabular-nums mt-1">
                        {toFaDigits(totalUsers)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="font-label text-label-sm text-on-surface-variant">مدیران ثبت‌شده</span>
                      <p className="font-display text-headline-md text-primary tabular-nums mt-1">
                        {toFaDigits(data.admins.length)}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="font-label text-label-sm text-on-surface-variant">فروش ناخالص سفارشات</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums mt-1">
                        {formatToman(Number(data.stats.orders?.gross ?? 0))}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="font-label text-label-sm text-on-surface-variant">درآمد خالص پلتفرم</span>
                      <p className="font-title text-title-lg text-primary tabular-nums mt-1">
                        {formatToman(Number(data.stats.orders?.net_platform ?? 0))}
                      </p>
                    </div>
                  </div>

                  {/* Quick Gender Section Control */}
                  <div className="bg-surface-container border border-primary/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="material-symbols-outlined text-primary text-title-lg" aria-hidden="true">
                          tune
                        </span>
                        <h2 className="font-title text-title-md text-pearl">
                          کنترل نمایش بخش آرایشگاه‌های زنانه (مردانه / زنانه)
                        </h2>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                            womenSectionEnabled
                              ? 'bg-primary/15 text-primary border border-primary/40'
                              : 'bg-surface-container-low text-secondary border border-outline-variant'
                          }`}
                        >
                          {womenSectionEnabled ? 'بخش زنانه فعال است' : 'فقط نسخه مردانه فعال است'}
                        </span>
                      </div>
                      <p className="font-body text-body-md text-on-surface-variant">
                        {womenSectionEnabled
                          ? 'هم‌اکنون هر دو بخش آرایشگاه‌های مردانه و زنانه در فهرست سالن‌ها، نوبت‌دهی و فرم ثبت همکاری فعال هستند.'
                          : 'در فاز اول، بخش آرایشگاه‌های زنانه غیرفعال است و کاربران فقط آرایشگاه‌های مردانه را مشاهده و رزرو می‌کنند. هر زمان آماده بودید می‌توانید از همینجا فعال کنید.'}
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
                            ? 'غیرفعالسازی بخش آرایشگاه‌های زنانه'
                            : 'فعالسازی بخش آرایشگاه‌های زنانه'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/owner/flags')}
                        className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary whitespace-nowrap"
                      >
                        همه کلیدهای سایت
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/owner/pages')}
                        className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary whitespace-nowrap"
                      >
                        مدیریت وضعیت صفحات
                      </button>
                      <Link
                        to="/admin/salons"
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
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">کاربران به تفکیک نقش</h2>
                      {data.stats.usersByRole.map((r) => (
                        <div key={r.role} className="flex justify-between text-label-md">
                          <span className="text-on-surface-variant">{r.role}</span>
                          <span className="text-primary tabular-nums">{toFaDigits(r.cnt)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">وضعیت آرایشگاه‌ها</h2>
                      {data.stats.salonsByStatus.map((s) => (
                        <div key={s.status} className="flex justify-between text-label-md">
                          <span className="text-on-surface-variant">{s.status}</span>
                          <span className="text-primary tabular-nums">{toFaDigits(s.cnt)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2">
                      <h2 className="font-title text-title-md text-pearl">وضعیت نوبت‌ها</h2>
                      {data.stats.appointmentsByStatus.map((a) => (
                        <div key={a.status} className="flex justify-between text-label-md">
                          <span className="text-on-surface-variant">{a.status}</span>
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
                        مدیریت ادمین‌ها و دسترسی‌های جزئی
                      </h1>
                      <p className="font-body text-body-md text-on-surface-variant">
                        ایجاد مدیر جدید و تعیین مجوزهای دقیق برای هر بخش پنل مدیریت کل
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        person_add
                      </span>
                      <span>افزودن مدیر جدید</span>
                    </button>
                  </div>

                  {data.admins.length === 0 ? (
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-8 text-center text-on-surface-variant">
                      هنوز مدیری غیر از مالک اصلی ایجاد نشده است.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {data.admins.map((adm) => (
                        <article
                          key={adm.id}
                          className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-3">
                            <div>
                              <h2 className="font-title text-title-md text-pearl">{adm.full_name}</h2>
                              <p className="font-label text-label-sm text-on-surface-variant" dir="ltr">
                                {adm.email} • {adm.phone}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                                  adm.totp_enabled
                                    ? 'bg-primary/15 text-primary'
                                    : 'bg-surface-container-low text-on-surface-variant'
                                }`}
                              >
                                {adm.totp_enabled ? '2FA فعال' : '2FA غیرفعال'}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAdminId(adm.id);
                                  setEditPerms(adm.permissions);
                                }}
                                className="min-h-[36px] px-4 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm"
                              >
                                ویرایش مجوزها ({toFaDigits(adm.permissions.length)})
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleAdminActive(adm.id)}
                                className={`min-h-[36px] px-4 rounded-full border font-label text-label-sm ${
                                  adm.is_active === 1
                                    ? 'border-error/40 text-error bg-surface-container-low'
                                    : 'border-primary/40 text-primary bg-primary/10'
                                }`}
                              >
                                {adm.is_active === 1 ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {adm.permissions.map((perm) => (
                              <span
                                key={perm}
                                className="px-2.5 py-1 rounded-md bg-surface-container-low border border-outline-variant font-label text-label-sm text-pearl"
                              >
                                {PERM_LABELS[perm] || perm}
                              </span>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 2.5 SITE PAGES ENABLE / DISABLE & MAINTENANCE */}
              {activeSection === 'pages' && (
                <PageControlsManager endpoint="/api/v1/owner/page-controls" onSaved={showToast} />
              )}

              {/* 3. FEATURE FLAGS */}
              {activeSection === 'flags' && (
                <section className="flex flex-col gap-gutter-md">
                  <div>
                    <h1 className="font-headline text-headline-md text-pearl">
                      کلیدهای کنترل قابلیت‌های سایت
                    </h1>
                    <p className="font-body text-body-md text-on-surface-variant mt-1">
                      از این بخش می‌توانید بخش آرایشگاه‌های زنانه، فروشگاه، نظرات و سایر امکانات پلتفرم را بدون تغییر کد فعال یا غیرفعال کنید.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    {data.featureFlags.map((flag) => {
                      const enabled = flag.is_enabled === 1;
                      const isWomenFlag = flag.key === 'women_section';
                      return (
                        <article
                          key={flag.key}
                          className={`bg-surface-container rounded-lg p-4 flex items-center justify-between gap-4 border ${
                            isWomenFlag ? 'border-primary/45' : 'border-outline-variant'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h2 className="font-title text-title-md text-pearl">{flag.label_fa}</h2>
                              {isWomenFlag && (
                                <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                                  تنظیم نسخه مردانه / زنانه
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
                            {enabled ? 'فعال (کلیک برای غیرفعالسازی)' : 'غیرفعال (کلیک برای فعالسازی)'}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 4. INTEGRATIONS */}
              {activeSection === 'integrations' && (
                <section className="flex flex-col gap-gutter-md">
                  <div>
                    <h1 className="font-headline text-headline-md text-pearl">
                      مدیریت درگاه پرداخت و سرویس‌های خارجی
                    </h1>
                    <p className="font-body text-body-md text-on-surface-variant">
                      تا زمان تنظیم کلیدهای واقعی در Cloudflare Secrets، سرویس‌ها در حالت ایمن غیرفعال یا آزمایشی نگه داشته می‌شوند.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                    {data.integrations.map((item) => (
                      <article
                        key={item.provider}
                        className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-3"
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
                              className={`min-h-[36px] px-3 rounded-full border font-label text-label-sm ${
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

              {/* 5. FINANCIAL LEDGER */}
              {activeSection === 'ledger' && (
                <section className="flex flex-col gap-gutter-md">
                  <h1 className="font-headline text-headline-md text-pearl">
                    دفتر کل مالی و تسویه کمیسیون‌ها
                  </h1>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">مجموع فروش</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums">
                        {formatToman(Number(data.stats.orders?.gross ?? 0))}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">سهم خالص آرایشگاه‌یار</span>
                      <p className="font-title text-title-lg text-primary tabular-nums">
                        {formatToman(Number(data.stats.orders?.net_platform ?? 0))}
                      </p>
                    </div>
                    <div className="bg-surface-container border border-outline-variant rounded-lg p-4">
                      <span className="text-label-sm text-on-surface-variant">سهم قابل تسویه آرایشگاه‌ها</span>
                      <p className="font-title text-title-lg text-pearl tabular-nums">
                        {formatToman(Number(data.stats.orders?.seller_payout ?? 0))}
                      </p>
                    </div>
                  </div>
                  <div className="bg-surface-container border border-outline-variant rounded-lg overflow-x-auto">
                    <table className="w-full text-right text-body-md">
                      <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                        <tr>
                          <th className="p-3">نوع سند</th>
                          <th className="p-3">مبلغ کل</th>
                          <th className="p-3">کمیسیون</th>
                          <th className="p-3">سهم پلتفرم</th>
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

              {/* 6. AUDIT LOGS & TELEGRAM */}
              {activeSection === 'audit' && (
                <section className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h1 className="font-headline text-headline-md text-pearl">
                      گزارش ممیزی امنیت و کاربران تلگرام
                    </h1>
                    <span className="px-3 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm tabular-nums">
                      {toFaDigits(data.stats.telegramUpdatesCount)} رویداد تلگرام •{' '}
                      {toFaDigits(data.telegramUsers.length)} کاربر تلگرام
                    </span>
                  </div>
                  <div className="bg-surface-container border border-outline-variant rounded-lg overflow-x-auto">
                    <table className="w-full text-right text-body-md">
                      <thead className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label text-label-sm">
                        <tr>
                          <th className="p-3">عملیات</th>
                          <th className="p-3">نقش</th>
                          <th className="p-3">هدف</th>
                          <th className="p-3">IP</th>
                          <th className="p-3">زمان</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {data.auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="p-3 text-primary font-label text-label-sm" dir="ltr">
                              {log.action}
                            </td>
                            <td className="p-3 text-pearl">{log.actor_role}</td>
                            <td className="p-3 text-on-surface-variant" dir="ltr">
                              {log.target_type} {log.target_id ? `(${log.target_id.slice(-6)})` : ''}
                            </td>
                            <td className="p-3 text-on-surface-variant tabular-nums" dir="ltr">
                              {log.ip_address || '—'}
                            </td>
                            <td className="p-3 text-on-surface-variant">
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
        >
          <form
            onSubmit={handleCreateAdmin}
            className="w-full max-w-xl bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4 my-8"
          >
            <h2 className="font-title text-title-lg text-pearl">ایجاد حساب مدیر جدید</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="نام و نام خانوادگی"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="min-h-[42px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
              <input
                type="email"
                required
                dir="ltr"
                placeholder="admin@arayeshgahyar.ir"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              />
              <input
                type="tel"
                required
                dir="ltr"
                placeholder="09170000000"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="min-h-[42px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
              <PasswordInput
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="رمز عبور (حداقل ۸ کاراکتر)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                inputClassName="min-h-[42px]"
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-pearl">انتخاب مجوزهای مدیر:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto p-2 bg-surface-container-low rounded-lg border border-outline-variant">
                {availablePerms.map((perm) => {
                  const checked = newPerms.includes(perm);
                  return (
                    <label key={perm} className="inline-flex items-center gap-2 cursor-pointer text-label-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewPerms((prev) =>
                            checked ? prev.filter((p) => p !== perm) : [...prev, perm]
                          )
                        }
                        className="accent-[#19e6e6]"
                      />
                      <span className="text-on-surface">{PERM_LABELS[perm] || perm}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[42px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={savingAdmin}
                className="min-h-[42px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
              >
                {savingAdmin ? 'در حال ساخت...' : 'ایجاد مدیر'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Permissions Modal */}
      {editingAdminId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4">
            <h2 className="font-title text-title-lg text-pearl">ویرایش مجوزهای مدیر</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto p-3 bg-surface-container-low rounded-lg border border-outline-variant">
              {availablePerms.map((perm) => {
                const checked = editPerms.includes(perm);
                return (
                  <label key={perm} className="inline-flex items-center gap-2 cursor-pointer text-label-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setEditPerms((prev) =>
                          checked ? prev.filter((p) => p !== perm) : [...prev, perm]
                        )
                      }
                      className="accent-[#19e6e6]"
                    />
                    <span className="text-on-surface">{PERM_LABELS[perm] || perm}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAdminId(null)}
                className="min-h-[42px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={savingAdmin}
                onClick={() => void handleSavePermissions()}
                className="min-h-[42px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
              >
                ذخیره مجوزها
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
                onClick={() => navigate(item.id === 'overview' ? '/owner' : `/owner/${item.id}`)}
                className={`px-3 py-1.5 rounded-full font-label text-label-sm inline-flex items-center gap-1 ${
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
