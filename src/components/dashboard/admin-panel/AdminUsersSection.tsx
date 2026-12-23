import React from 'react';
import { toFaDigits } from '../../../data/mockData';

interface AdminUsersSectionProps {
  userRoleFilter: 'admin' | 'all' | 'barber' | 'customer';
  setUserRoleFilter: React.Dispatch<React.SetStateAction<'admin' | 'all' | 'barber' | 'customer'>>;
  userEmailFilter: 'all' | 'missing' | 'unverified' | 'verified';
  setUserEmailFilter: React.Dispatch<React.SetStateAction<'all' | 'missing' | 'unverified' | 'verified'>>;
  userQuery: string;
  setUserQuery: React.Dispatch<React.SetStateAction<string>>;
  userEmailStats: {
          total: number;
          verified: number;
          unverified: number;
          missing: number;
      };
  filteredUsers: {
          id: string;
          email: string | null;
          phone: string | null;
          full_name: string;
          role: import('../../../lib/api').UserRole;
          salon_id: string | null;
          is_active: number;
          totp_enabled: number;
          email_verified_at?: string | null;
          last_login_at: string | null;
          created_at: string;
      }[];
  handleToggleUserActive: (id: string) => Promise<void>;
}

export function AdminUsersSection({
  userRoleFilter,
  setUserRoleFilter,
  userEmailFilter,
  setUserEmailFilter,
  userQuery,
  setUserQuery,
  userEmailStats,
  filteredUsers,
  handleToggleUserActive,
}: AdminUsersSectionProps) {
  return (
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
  );
}
