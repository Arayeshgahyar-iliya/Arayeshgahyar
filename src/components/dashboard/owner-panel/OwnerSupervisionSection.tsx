import React from 'react';
import { formatToman, toFaDigits } from '../../../data/mockData';
import { type OwnerDashboardPayload } from '../../../lib/api';
import { PORTAL_ROUTES } from '../../../lib/routes';
import { ROLE_LABELS_FA, SALON_STATUS_FA, ORDER_STAGE_FA } from './shared';
import { Link } from 'react-router-dom';

interface OwnerSupervisionSectionProps {
  navigate: import('react-router').NavigateFunction;
  data: NonNullable<OwnerDashboardPayload | null>;
  supervisionTab: 'orders' | 'salons' | 'users';
  setSupervisionTab: React.Dispatch<React.SetStateAction<'orders' | 'salons' | 'users'>>;
  supervisionQuery: string;
  setSupervisionQuery: React.Dispatch<React.SetStateAction<string>>;
  userEmailFilter: 'all' | 'missing' | 'unverified' | 'verified';
  setUserEmailFilter: React.Dispatch<React.SetStateAction<'all' | 'missing' | 'unverified' | 'verified'>>;
  setDetailSalonId: React.Dispatch<React.SetStateAction<string | null>>;
  confirmDeleteSalonId: string | null;
  setConfirmDeleteSalonId: React.Dispatch<React.SetStateAction<string | null>>;
  busySalonId: string | null;
  busyUserId: string | null;
  handleToggleSalonOpen: (salonId: string, currentlyOpen: boolean) => Promise<void>;
  handleToggleSalonArchive: (salonId: string, currentlyArchived: boolean) => Promise<void>;
  handleDeleteSalon: (salonId: string, mode: 'soft' | 'permanent') => Promise<void>;
  handleToggleUserActive: (userId: string) => Promise<void>;
}

export function OwnerSupervisionSection({
  navigate,
  data,
  supervisionTab,
  setSupervisionTab,
  supervisionQuery,
  setSupervisionQuery,
  userEmailFilter,
  setUserEmailFilter,
  setDetailSalonId,
  confirmDeleteSalonId,
  setConfirmDeleteSalonId,
  busySalonId,
  busyUserId,
  handleToggleSalonOpen,
  handleToggleSalonArchive,
  handleDeleteSalon,
  handleToggleUserActive,
}: OwnerSupervisionSectionProps) {
  return (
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
                        className="min-h-[44px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
                      >
                        پرونده و ویرایش
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleSalonOpen(s.id, isOpen)}
                        className={`min-h-[44px] px-3 rounded-xl border font-label text-label-sm whitespace-nowrap ${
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
                        className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary whitespace-nowrap"
                      >
                        {isArchived ? 'بازگردانی' : 'بایگانی'}
                      </button>
                      {!isConfirming && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteSalonId(s.id)}
                          className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-sm hover:bg-error/10 whitespace-nowrap"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="pt-3 border-t border-error/25 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-pearl">
                        می‌خواهید «{s.name}» را حذف کنید؟ حذف از سایت آن را از فهرست عمومی برمی‌دارد؛ پاک‌سازی دائمی برگشت‌پذیر نیست.
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteSalon(s.id, 'soft')}
                          className="min-h-[44px] px-3.5 rounded-xl bg-error text-on-primary font-label text-label-sm disabled:opacity-50"
                        >
                          حذف از سایت
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteSalon(s.id, 'permanent')}
                          className="min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-error text-error font-label text-label-sm hover:bg-error/15 disabled:opacity-50"
                        >
                          پاک‌سازی دائمی
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteSalonId(null)}
                          className="min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                        >
                          سالن حذف نشود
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
              <table className="w-full min-w-[720px] text-right text-body-md">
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
                className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-primary/40 text-primary font-label text-label-sm inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors"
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
              <table className="w-full min-w-[680px] text-right text-body-md">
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
  );
}
