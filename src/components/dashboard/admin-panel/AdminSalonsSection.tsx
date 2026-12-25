import React from 'react';
import { formatToman, SHIRAZ_NEIGHBORHOODS, toFaDigits } from '../../../data/mockData';
import {
  DEFAULT_SHIRAZ_COORDS,
  SHIRAZ_NEIGHBORHOOD_COORDS,
  isValidIranCoords,
} from '../../../data/shirazCoords';
import { type NeighborhoodItem } from '../../../lib/api';
import { VerifiedBadge } from '../../VerifiedBadge';
import { SalonMapPicker } from './shared';
import { Link } from 'react-router-dom';

interface AdminSalonsSectionProps {
  neighborhoodCoords: Record<string, [number, number]>;
  salonQuery: string;
  setSalonQuery: React.Dispatch<React.SetStateAction<string>>;
  salonStatusFilter: 'active' | 'all' | 'archived';
  setSalonStatusFilter: React.Dispatch<React.SetStateAction<'active' | 'all' | 'archived'>>;
  setDetailSalonId: React.Dispatch<React.SetStateAction<string | null>>;
  confirmDeleteSalonId: string | null;
  setConfirmDeleteSalonId: React.Dispatch<React.SetStateAction<string | null>>;
  busySalonId: string | null;
  editingSalonId: string | null;
  setEditingSalonId: React.Dispatch<React.SetStateAction<string | null>>;
  editName: string;
  setEditName: React.Dispatch<React.SetStateAction<string>>;
  editShortLabel: string;
  setEditShortLabel: React.Dispatch<React.SetStateAction<string>>;
  editNh: string;
  setEditNh: React.Dispatch<React.SetStateAction<string>>;
  editAddr: string;
  setEditAddr: React.Dispatch<React.SetStateAction<string>>;
  editPrice: string;
  setEditPrice: React.Dispatch<React.SetStateAction<string>>;
  editHours: string;
  setEditHours: React.Dispatch<React.SetStateAction<string>>;
  editPhone: string;
  setEditPhone: React.Dispatch<React.SetStateAction<string>>;
  editTg: string;
  setEditTg: React.Dispatch<React.SetStateAction<string>>;
  editGender: 'both' | 'men' | 'women';
  setEditGender: React.Dispatch<React.SetStateAction<'both' | 'men' | 'women'>>;
  editVerified: boolean;
  setEditVerified: React.Dispatch<React.SetStateAction<boolean>>;
  editLat: number;
  setEditLat: React.Dispatch<React.SetStateAction<number>>;
  editLng: number;
  setEditLng: React.Dispatch<React.SetStateAction<number>>;
  setAddSalonOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newSalonNh: string;
  setNewSalonNh: React.Dispatch<React.SetStateAction<string>>;
  setNewSalonLat: React.Dispatch<React.SetStateAction<number>>;
  setNewSalonLng: React.Dispatch<React.SetStateAction<number>>;
  setNeighborhoodsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setNhModalError: React.Dispatch<React.SetStateAction<string | null>>;
  salons: Record<string, unknown>[];
  adminNeighborhoods: NeighborhoodItem[];
  adminNeighborhoodNames: string[];
  canDeleteSalons: boolean;
  isOwnerUser: boolean;
  filteredSalons: Record<string, unknown>[];
  handleToggleSalonOpen: (id: string, currentlyOpen: boolean) => Promise<void>;
  handleToggleSalonArchive: (id: string, currentlyArchived: boolean) => Promise<void>;
  handleDeleteSalon: (id: string, mode: 'soft' | 'permanent') => Promise<void>;
  handleSaveSalonEdit: (id: string) => Promise<void>;
}

export function AdminSalonsSection({
  neighborhoodCoords,
  salonQuery,
  setSalonQuery,
  salonStatusFilter,
  setSalonStatusFilter,
  setDetailSalonId,
  confirmDeleteSalonId,
  setConfirmDeleteSalonId,
  busySalonId,
  editingSalonId,
  setEditingSalonId,
  editName,
  setEditName,
  editShortLabel,
  setEditShortLabel,
  editNh,
  setEditNh,
  editAddr,
  setEditAddr,
  editPrice,
  setEditPrice,
  editHours,
  setEditHours,
  editPhone,
  setEditPhone,
  editTg,
  setEditTg,
  editGender,
  setEditGender,
  editVerified,
  setEditVerified,
  editLat,
  setEditLat,
  editLng,
  setEditLng,
  setAddSalonOpen,
  newSalonNh,
  setNewSalonNh,
  setNewSalonLat,
  setNewSalonLng,
  setNeighborhoodsOpen,
  setNhModalError,
  salons,
  adminNeighborhoods,
  adminNeighborhoodNames,
  canDeleteSalons,
  isOwnerUser,
  filteredSalons,
  handleToggleSalonOpen,
  handleToggleSalonArchive,
  handleDeleteSalon,
  handleSaveSalonEdit,
}: AdminSalonsSectionProps) {
  return (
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
                    می‌خواهید آرایشگاه «{String(s.name)}» را از سایت حذف کنید؟ دیگر در فهرست عمومی دیده نمی‌شود.{isOwnerUser && ' پاک‌سازی دائمی فقط وقتی ممکن است که سالن هیچ نوبت یا سفارشی نداشته باشد.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteSalon(sid, 'soft')}
                      className="min-h-[44px] px-3.5 rounded-xl bg-error text-white font-label text-label-sm disabled:opacity-50"
                    >
                      حذف از سایت
                    </button>
                    {isOwnerUser && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteSalon(sid, 'permanent')}
                        className="min-h-[44px] px-3.5 rounded-xl bg-surface-container border border-error text-error font-label text-label-sm disabled:opacity-50"
                      >
                        پاک‌سازی دائمی
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteSalonId(null)}
                      className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                    >
                      سالن حذف نشود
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
                      placeholder="آدرس کامل" name="street-address" autoComplete="street-address"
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
                      سالن حذف نشود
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
  );
}
