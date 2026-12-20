import React, { useMemo, useState } from 'react';
import { PasswordInput } from '../../PasswordInput';
import { StatusAlert } from '../../StatusAlert';
import { toFaDigits } from '../../../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type OwnerDashboardPayload,
} from '../../../lib/api';

type OwnerUserRow = NonNullable<OwnerDashboardPayload['customersOverview']>[number];

interface DetailedUserProfile {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: string;
  salon_id: string | null;
  salon_name: string | null;
  is_active: number;
  totp_enabled: number;
  email_verified_at: string | null;
  phone_verified_at: string | null;
  failed_login_count: number;
  locked_until: string | null;
  password_changed_at: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  has_password: number;
  active_sessions_count: number;
  appointments_count: number;
  orders_count: number;
  complaints_count: number;
  permissions: string[];
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'مالک اصلی',
  admin: 'مدیر عملیات',
  barber: 'آرایشگر / صاحب سالن',
  customer: 'مشتری',
};

interface OwnerUsersPanelProps {
  users: OwnerUserRow[];
  onChanged: () => Promise<void> | void;
}

export function OwnerUsersPanel({ users, onChanged }: OwnerUsersPanelProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'barber' | 'admin'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'totp' | 'unverified'>('all');
  const [query, setQuery] = useState('');

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<DetailedUserProfile | null>(null);

  const [manualPassword, setManualPassword] = useState('');
  const [tempPasswordShown, setTempPasswordShown] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [confirm2faReset, setConfirm2faReset] = useState(false);
  const [confirmSuspend, setConfirmSuspend] = useState(false);

  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelSuccess, setPanelSuccess] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  const stats = useMemo(() => {
    const customers = users.filter((u) => u.role === 'customer').length;
    const barbers = users.filter((u) => u.role === 'barber').length;
    const admins = users.filter((u) => u.role === 'admin').length;
    const totpOn = users.filter((u) => Number(u.totp_enabled) === 1).length;
    const suspended = users.filter((u) => Number(u.is_active) === 0).length;
    return { total: users.length, customers, barbers, admins, totpOn, suspended };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && Number(u.is_active) !== 1) return false;
      if (statusFilter === 'suspended' && Number(u.is_active) !== 0) return false;
      if (statusFilter === 'totp' && Number(u.totp_enabled) !== 1) return false;
      if (statusFilter === 'unverified' && (!u.email || Boolean(u.email_verified_at))) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.phone ?? '').includes(q)
      );
    });
  }, [users, roleFilter, statusFilter, query]);

  const openUserDetail = async (userId: string) => {
    setSelectedUserId(userId);
    setDetail(null);
    setTempPasswordShown(null);
    setManualPassword('');
    setModalError(null);
    setModalSuccess(null);
    setConfirm2faReset(false);
    setConfirmSuspend(false);
    setDetailLoading(true);
    try {
      const res = await apiFetch<{ user: DetailedUserProfile }>(
        `/api/v1/owner/users/${encodeURIComponent(userId)}/details`
      );
      setDetail(res.user);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'دریافت پرونده کاربر ناموفق بود.');
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (userId: string) => {
    const res = await apiFetch<{ user: DetailedUserProfile }>(
      `/api/v1/owner/users/${encodeURIComponent(userId)}/details`
    );
    setDetail(res.user);
    await onChanged();
  };

  const handleGenerateTempPassword = async () => {
    if (!detail) return;
    setActionBusy('temp');
    setModalError(null);
    setModalSuccess(null);
    setTempPasswordShown(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        temporaryPassword: string | null;
        revokedSessions: number;
      }>(`/api/v1/owner/users/${encodeURIComponent(detail.id)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ generateTemp: true }),
      });
      setTempPasswordShown(res.temporaryPassword);
      setModalSuccess(
        `رمز موقت جدید ساخته شد و ${toFaDigits(res.revokedSessions)} نشست فعال کاربر لغو گردید. این رمز فقط همین یک بار نمایش داده می‌شود.`
      );
      await refreshDetail(detail.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'ساخت رمز موقت ناموفق بود.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleSetManualPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    if (manualPassword.length < 8) {
      setModalError('رمز عبور جدید باید حداقل ۸ نویسه باشد.');
      return;
    }
    setActionBusy('manual');
    setModalError(null);
    setModalSuccess(null);
    setTempPasswordShown(null);
    try {
      const res = await apiFetch<{ ok: boolean; revokedSessions: number }>(
        `/api/v1/owner/users/${encodeURIComponent(detail.id)}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({ newPassword: manualPassword }),
        }
      );
      setManualPassword('');
      setModalSuccess(
        `رمز عبور جدید ثبت شد و ${toFaDigits(res.revokedSessions)} نشست قبلی کاربر خارج گردید.`
      );
      await refreshDetail(detail.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'تنظیم رمز عبور جدید ناموفق بود.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleRevokeSessions = async () => {
    if (!detail) return;
    setActionBusy('sessions');
    setModalError(null);
    setModalSuccess(null);
    try {
      const res = await apiFetch<{ ok: boolean; revokedSessions: number }>(
        `/api/v1/owner/users/${encodeURIComponent(detail.id)}/revoke-sessions`,
        { method: 'POST' }
      );
      setModalSuccess(
        `${toFaDigits(res.revokedSessions)} نشست فعال این حساب لغو و کاربر از همه دستگاه‌ها خارج شد.`
      );
      await refreshDetail(detail.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'لغو نشست‌ها ناموفق بود.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleReset2fa = async () => {
    if (!detail) return;
    setActionBusy('2fa');
    setModalError(null);
    setModalSuccess(null);
    try {
      await apiFetch(`/api/v1/owner/users/${encodeURIComponent(detail.id)}/reset-2fa`, {
        method: 'POST',
      });
      setConfirm2faReset(false);
      setModalSuccess(
        'ورود دومرحله‌ای این کاربر بازنشانی و غیرفعال شد تا بتواند دوباره آن را روی گوشی جدید فعال کند.'
      );
      await refreshDetail(detail.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'بازنشانی ورود دومرحله‌ای ناموفق بود.');
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleStatus = async (nextActive: boolean) => {
    if (!detail) return;
    setActionBusy('status');
    setModalError(null);
    setModalSuccess(null);
    try {
      await apiFetch(`/api/v1/owner/users/${encodeURIComponent(detail.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
      });
      setConfirmSuspend(false);
      setPanelSuccess(
        nextActive ? 'حساب کاربر دوباره فعال شد.' : 'حساب کاربر مسدود و از همه دستگاه‌ها خارج شد.'
      );
      setModalSuccess(nextActive ? 'حساب کاربری فعال شد.' : 'حساب کاربری مسدود شد.');
      await refreshDetail(detail.id);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'تغییر وضعیت حساب ناموفق بود.');
    } finally {
      setActionBusy(null);
    }
  };

  const copyTempPassword = async () => {
    if (!tempPasswordShown) return;
    try {
      await navigator.clipboard.writeText(tempPasswordShown);
      setModalSuccess('رمز موقت در حافظه کپی شد. لطفاً آن را امن در اختیار کاربر قرار دهید.');
    } catch {
      setModalError('کپی خودکار انجام نشد؛ لطفاً رمز را به‌صورت دستی انتخاب و کپی کنید.');
    }
  };

  return (
    <section className="flex flex-col gap-gutter-md">
      <div>
        <h1 className="font-headline text-headline-md text-pearl">
          مدیریت کاربران، اطلاعات شخصی و بازیابی امن حساب
        </h1>
        <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
          دسته‌بندی کامل مشتریان، آرایشگران و مدیران همراه با ابزارهای بازیابی رمز، خروج از دستگاه‌ها و مدیریت وضعیت حساب
        </p>
      </div>

      {/* Security Transparency Banner */}
      <div className="rounded-2xl border border-[#e5c158]/40 bg-[#e5c158]/10 px-4 py-3 flex items-start gap-3">
        <span className="material-symbols-outlined text-title-md text-[#f0d680] shrink-0 mt-0.5" aria-hidden="true">
          verified_user
        </span>
        <p className="font-body text-body-sm text-pearl/90 leading-relaxed">
          برای حفاظت از حریم خصوصی کاربران، رمز عبورهای قبلی به‌صورت رمزنگاری یک‌طرفه ذخیره می‌شوند و حتی برای مالک قابل مشاهده نیستند. اما از همین بخش می‌توانید برای هر حساب <strong>رمز موقت یا جدید تنظیم کنید</strong>، نشست‌های فعال را لغو نمایید یا ورود دومرحله‌ای را بازنشانی کنید.
        </p>
      </div>

      {panelSuccess && (
        <StatusAlert variant="success" message={panelSuccess} onDismiss={() => setPanelSuccess(null)} />
      )}
      {panelError && (
        <StatusAlert variant="error" message={panelError} onDismiss={() => setPanelError(null)} />
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="p-3 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-[12px] text-on-surface-variant">کل حساب‌ها</span>
          <span className="font-title text-title-lg text-pearl tabular-nums">{toFaDigits(stats.total)}</span>
        </div>
        <div className="p-3 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-[12px] text-on-surface-variant">مشتریان</span>
          <span className="font-title text-title-lg text-primary tabular-nums">{toFaDigits(stats.customers)}</span>
        </div>
        <div className="p-3 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-[12px] text-on-surface-variant">آرایشگران</span>
          <span className="font-title text-title-lg text-[#6ee7b7] tabular-nums">{toFaDigits(stats.barbers)}</span>
        </div>
        <div className="p-3 rounded-xl bg-surface-container border border-outline-variant flex flex-col gap-0.5">
          <span className="font-label text-[12px] text-on-surface-variant">مدیران</span>
          <span className="font-title text-title-lg text-[#f0d680] tabular-nums">{toFaDigits(stats.admins)}</span>
        </div>
        <div className="p-3 rounded-xl bg-surface-container border border-[#32c48d]/30 flex flex-col gap-0.5">
          <span className="font-label text-[12px] text-[#6ee7b7]">ورود دومرحله‌ای</span>
          <span className="font-title text-title-lg text-[#6ee7b7] tabular-nums">{toFaDigits(stats.totpOn)}</span>
        </div>
        <div className="p-3 rounded-xl bg-surface-container border border-[#e5596a]/30 flex flex-col gap-0.5">
          <span className="font-label text-[12px] text-[#f59ea8]">مسدودشده</span>
          <span className="font-title text-title-lg text-[#f59ea8] tabular-nums">{toFaDigits(stats.suspended)}</span>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجو بر اساس نام، شماره موبایل یا ایمیل..."
            className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'suspended' | 'totp' | 'unverified')
            }
            aria-label="فیلتر وضعیت امنیتی"
            className="min-h-[42px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl font-label text-label-sm"
          >
            <option value="all">همه وضعیت‌ها</option>
            <option value="active">فقط فعال</option>
            <option value="suspended">فقط مسدودشده</option>
            <option value="totp">دارای ورود دومرحله‌ای</option>
            <option value="unverified">ایمیل تأییدنشده</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {([
            { id: 'all', label: 'همه نقش‌ها' },
            { id: 'customer', label: 'مشتریان' },
            { id: 'barber', label: 'آرایشگران و صاحبان سالن' },
            { id: 'admin', label: 'مدیران عملیات' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`min-h-[36px] px-3.5 rounded-xl border font-label text-label-sm ${
                roleFilter === tab.id
                  ? 'bg-[#e5c158]/20 border-[#e5c158] text-[#f0d680]'
                  : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-pearl'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Directory List */}
      {filteredUsers.length === 0 ? (
        <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center text-on-surface-variant">
          کاربری با این مشخصات یافت نشد.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredUsers.map((u) => {
            const isActive = Number(u.is_active) === 1;
            const totpOn = Number(u.totp_enabled) === 1;
            return (
              <article
                key={u.id}
                className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#e5c158]/45 transition-colors"
              >
                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-title text-title-md text-pearl">{u.full_name}</span>
                    <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant text-[11px] font-label text-on-surface-variant">
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-label ${
                        isActive ? 'ay-badge-success' : 'ay-badge-error'
                      }`}
                    >
                      {isActive ? 'فعال' : 'مسدود'}
                    </span>
                    {totpOn && (
                      <span className="px-2 py-0.5 rounded-md bg-[#32c48d]/15 text-[#6ee7b7] text-[11px] font-label">
                        دومرحله‌ای فعال
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-label text-label-sm text-on-surface-variant">
                    {u.phone && <span dir="ltr" className="tabular-nums text-pearl/90">{u.phone}</span>}
                    {u.email && (
                      <span dir="ltr" className="text-primary truncate max-w-[260px]">
                        {u.email}
                        {u.email_verified_at ? ' ✓' : ' (تأییدنشده)'}
                      </span>
                    )}
                    {u.last_login_at && (
                      <span className="text-[12px]">
                        آخرین ورود: {formatJalaliDateTime(u.last_login_at)}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void openUserDetail(u.id)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#e5c158]/15 border border-[#e5c158]/50 text-[#f0d680] font-label text-label-sm hover:bg-[#e5c158] hover:text-black transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    manage_accounts
                  </span>
                  <span>اطلاعات و بازیابی حساب</span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Detailed Modal */}
      {selectedUserId && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="پرونده و بازیابی امن حساب کاربر"
        >
          <div className="bg-surface-container border border-[#e5c158]/40 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 flex flex-col gap-5 shadow-[0_20px_60px_rgba(0,0,0,0.55)]">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant pb-3">
              <div>
                <h2 className="font-headline text-headline-sm text-pearl">
                  {detail ? detail.full_name : 'در حال بارگذاری پرونده...'}
                </h2>
                {detail && (
                  <p className="font-label text-label-sm text-[#f0d680] mt-0.5">
                    {ROLE_LABELS[detail.role] || detail.role}
                    {detail.salon_name ? ` • سالن: ${detail.salon_name}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedUserId(null);
                  setTempPasswordShown(null);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl hover:border-primary"
              >
                بستن
              </button>
            </div>

            {modalSuccess && (
              <StatusAlert variant="success" message={modalSuccess} onDismiss={() => setModalSuccess(null)} />
            )}
            {modalError && (
              <StatusAlert variant="error" message={modalError} onDismiss={() => setModalError(null)} />
            )}

            {detailLoading || !detail ? (
              <div className="py-10 text-center text-on-surface-variant">
                در حال دریافت اطلاعات کامل کاربر...
              </div>
            ) : (
              <>
                {/* Personal & Activity Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-surface-container-low border border-outline-variant rounded-xl p-4 font-body text-body-sm">
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">شماره موبایل</span>
                    <span dir="ltr" className="text-pearl font-label tabular-nums">
                      {detail.phone || 'ثبت نشده'}
                    </span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">نشانی ایمیل</span>
                    <span dir="ltr" className="text-pearl font-label break-all">
                      {detail.email || 'ثبت نشده'}
                    </span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">وضعیت تأیید ایمیل</span>
                    <span className={detail.email_verified_at ? 'text-[#6ee7b7]' : 'text-[#f0d680]'}>
                      {detail.email_verified_at ? 'تأییدشده' : 'تأییدنشده'}
                    </span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">وضعیت ورود دومرحله‌ای</span>
                    <span className={detail.totp_enabled === 1 ? 'text-[#6ee7b7]' : 'text-on-surface-variant'}>
                      {detail.totp_enabled === 1 ? 'فعال' : 'غیرفعال'}
                    </span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">تاریخ عضویت</span>
                    <span className="text-pearl">{formatJalaliDateTime(detail.created_at)}</span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">آخرین ورود</span>
                    <span className="text-pearl">
                      {detail.last_login_at ? formatJalaliDateTime(detail.last_login_at) : 'ثبت نشده'}
                    </span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">آخرین تغییر رمز عبور</span>
                    <span className="text-pearl">
                      {detail.password_changed_at
                        ? formatJalaliDateTime(detail.password_changed_at)
                        : 'بدون تغییر پس از ثبت‌نام'}
                    </span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block text-[12px]">سوابق فعالیت</span>
                    <span className="text-pearl tabular-nums">
                      {toFaDigits(detail.appointments_count)} نوبت • {toFaDigits(detail.orders_count)} سفارش •{' '}
                      {toFaDigits(detail.complaints_count)} پرونده • {toFaDigits(detail.active_sessions_count)} نشست فعال
                    </span>
                  </div>
                </div>

                {/* One-time generated temporary password display */}
                {tempPasswordShown && (
                  <div className="rounded-xl border-2 border-[#32c48d]/60 bg-[#32c48d]/12 p-4 flex flex-col gap-2">
                    <span className="font-label text-label-sm text-[#6ee7b7]">
                      رمز عبور موقت (فقط همین یک بار نمایش داده می‌شود):
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code
                        dir="ltr"
                        className="px-3 py-2 rounded-lg bg-black/40 border border-[#32c48d]/40 text-[#6ee7b7] font-mono text-title-md select-all"
                      >
                        {tempPasswordShown}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyTempPassword()}
                        className="ay-btn-success min-h-[40px] px-4 rounded-xl font-label text-label-sm inline-flex items-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">content_copy</span>
                        <span>کپی رمز</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Safe Password Reset Section */}
                <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col gap-3">
                  <div>
                    <h3 className="font-title text-title-md text-pearl">
                      بازیابی و تنظیم رمز عبور جدید
                    </h3>
                    <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                      رمز قبلی به‌صورت یک‌طرفه رمزنگاری شده و قابل مشاهده نیست. پس از تنظیم رمز جدید یا موقت، همه نشست‌های قبلی کاربر خودکار بسته می‌شوند.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleGenerateTempPassword()}
                      className="min-h-[42px] px-4 rounded-xl bg-[#e5c158]/20 border border-[#e5c158]/60 text-[#f0d680] font-label text-label-sm hover:bg-[#e5c158] hover:text-black transition-colors disabled:opacity-60"
                    >
                      {actionBusy === 'temp' ? 'در حال ساخت...' : 'ساخت رمز موقت یک‌بارنمایش'}
                    </button>
                  </div>

                  <form onSubmit={handleSetManualPassword} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-outline-variant/60">
                    <div className="flex-1">
                      <PasswordInput
                        id="owner-manual-pw"
                        value={manualPassword}
                        onChange={(e) => setManualPassword(e.target.value)}
                        placeholder="رمز جدید دلخواه (حداقل ۸ نویسه)"
                        className="min-h-[42px] w-full px-3 rounded-xl bg-surface-container border border-outline-variant text-on-surface font-body text-body-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={actionBusy !== null || manualPassword.length < 8}
                      className="min-h-[42px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-50 shrink-0"
                    >
                      {actionBusy === 'manual' ? 'در حال ثبت...' : 'ذخیره رمز جدید'}
                    </button>
                  </form>
                </div>

                {/* Security Actions */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => void handleRevokeSessions()}
                    className="min-h-[40px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm hover:border-primary disabled:opacity-60"
                  >
                    خروج اجباری از همه دستگاه‌ها ({toFaDigits(detail.active_sessions_count)})
                  </button>

                  {detail.totp_enabled === 1 && (
                    confirm2faReset ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={actionBusy !== null}
                          onClick={() => void handleReset2fa()}
                          className="ay-btn-danger min-h-[40px] px-4 rounded-xl font-label text-label-sm disabled:opacity-60"
                        >
                          تأیید بازنشانی دومرحله‌ای
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirm2faReset(false)}
                          className="min-h-[40px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm"
                        >
                          انصراف
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirm2faReset(true)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#e5c158]/15 border border-[#e5c158]/50 text-[#f0d680] font-label text-label-sm"
                      >
                        بازنشانی ورود دومرحله‌ای
                      </button>
                    )
                  )}

                  {detail.is_active === 1 ? (
                    confirmSuspend ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={actionBusy !== null}
                          onClick={() => void handleToggleStatus(false)}
                          className="ay-btn-danger min-h-[40px] px-4 rounded-xl font-label text-label-sm disabled:opacity-60"
                        >
                          تأیید مسدودسازی حساب
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSuspend(false)}
                          className="min-h-[40px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm"
                        >
                          انصراف
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSuspend(true)}
                        className="ay-btn-danger min-h-[40px] px-4 rounded-xl font-label text-label-sm"
                      >
                        مسدود کردن حساب
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleToggleStatus(true)}
                      className="ay-btn-success min-h-[40px] px-4 rounded-xl font-label text-label-sm disabled:opacity-60"
                    >
                      فعال‌سازی دوباره حساب
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
