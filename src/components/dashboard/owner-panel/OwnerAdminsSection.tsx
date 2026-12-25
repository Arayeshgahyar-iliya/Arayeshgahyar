import React from 'react';
import { toFaDigits } from '../../../data/mockData';
import {
  ADMIN_ROLE_PRESETS,
  detectAdminPreset,
  PERM_LABELS,
  type AdminRolePreset,
} from '../../../lib/adminRoles';
import { formatJalaliDateTime, type OwnerDashboardPayload } from '../../../lib/api';

interface OwnerAdminsSectionProps {
  data: NonNullable<OwnerDashboardPayload | null>;
  adminSearch: string;
  setAdminSearch: React.Dispatch<React.SetStateAction<string>>;
  adminPresetFilter: string;
  setAdminPresetFilter: React.Dispatch<React.SetStateAction<string>>;
  confirmDeleteAdminId: string | null;
  setConfirmDeleteAdminId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditingAdminId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditPerms: React.Dispatch<React.SetStateAction<string[]>>;
  openCreateModalWithPreset: (presetId?: AdminRolePreset['id']) => void;
  handleToggleAdminActive: (adminId: string) => Promise<void>;
  handleDeleteAdmin: (adminId: string) => Promise<void>;
  availablePerms: string[];
  filteredAdmins: {
          id: string;
          email: string | null;
          phone: string | null;
          full_name: string;
          role: 'admin';
          is_active: number;
          totp_enabled: number;
          last_login_at: string | null;
          created_at: string;
          permissions: string[];
      }[];
}

export function OwnerAdminsSection({
  data,
  adminSearch,
  setAdminSearch,
  adminPresetFilter,
  setAdminPresetFilter,
  confirmDeleteAdminId,
  setConfirmDeleteAdminId,
  setEditingAdminId,
  setEditPerms,
  openCreateModalWithPreset,
  handleToggleAdminActive,
  handleDeleteAdmin,
  availablePerms,
  filteredAdmins,
}: OwnerAdminsSectionProps) {
  return (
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
              className={`min-h-[44px] px-3 rounded-lg font-label text-label-sm border transition-colors whitespace-nowrap ${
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
                      className="min-h-[44px] px-3.5 rounded-xl bg-primary/15 border border-primary/40 text-primary font-label text-label-sm inline-flex items-center hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      تغییر بخش و مجوزها ({toFaDigits(adm.permissions.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleAdminActive(adm.id)}
                      className={`min-h-[44px] px-3.5 rounded-xl border font-label text-label-sm ${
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
                          className="min-h-[44px] px-3.5 rounded-xl bg-error text-white font-label text-label-sm"
                        >
                          حذف مدیر {adm.full_name}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAdminId(null)}
                          className="min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                        >
                          مدیر حذف نشود
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAdminId(adm.id)}
                        className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-error/35 text-error font-label text-label-sm hover:bg-error/10"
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
  );
}
