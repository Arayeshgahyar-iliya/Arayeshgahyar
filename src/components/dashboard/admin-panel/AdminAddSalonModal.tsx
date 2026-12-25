import React from 'react';
import { SHIRAZ_NEIGHBORHOOD_COORDS } from '../../../data/shirazCoords';
import { SalonMapPicker } from './shared';

interface AdminAddSalonModalProps {
  neighborhoodCoords: Record<string, [number, number]>;
  setAddSalonOpen: React.Dispatch<React.SetStateAction<boolean>>;
  newSalonName: string;
  setNewSalonName: React.Dispatch<React.SetStateAction<string>>;
  newSalonShortLabel: string;
  setNewSalonShortLabel: React.Dispatch<React.SetStateAction<string>>;
  newSalonNh: string;
  setNewSalonNh: React.Dispatch<React.SetStateAction<string>>;
  newSalonAddr: string;
  setNewSalonAddr: React.Dispatch<React.SetStateAction<string>>;
  newSalonPrice: string;
  setNewSalonPrice: React.Dispatch<React.SetStateAction<string>>;
  newSalonHours: string;
  setNewSalonHours: React.Dispatch<React.SetStateAction<string>>;
  newSalonPhone: string;
  setNewSalonPhone: React.Dispatch<React.SetStateAction<string>>;
  newSalonTg: string;
  setNewSalonTg: React.Dispatch<React.SetStateAction<string>>;
  newSalonGender: 'both' | 'men' | 'women';
  setNewSalonGender: React.Dispatch<React.SetStateAction<'both' | 'men' | 'women'>>;
  newSalonVerified: boolean;
  setNewSalonVerified: React.Dispatch<React.SetStateAction<boolean>>;
  newSalonLat: number;
  setNewSalonLat: React.Dispatch<React.SetStateAction<number>>;
  newSalonLng: number;
  setNewSalonLng: React.Dispatch<React.SetStateAction<number>>;
  newSalonOwnerPhone: string;
  setNewSalonOwnerPhone: React.Dispatch<React.SetStateAction<string>>;
  newSalonOwnerNote: string;
  setNewSalonOwnerNote: React.Dispatch<React.SetStateAction<string>>;
  adminNeighborhoodNames: string[];
  handleCreateSalon: (e: React.FormEvent) => Promise<void>;
}

export function AdminAddSalonModal({
  neighborhoodCoords,
  setAddSalonOpen,
  newSalonName,
  setNewSalonName,
  newSalonShortLabel,
  setNewSalonShortLabel,
  newSalonNh,
  setNewSalonNh,
  newSalonAddr,
  setNewSalonAddr,
  newSalonPrice,
  setNewSalonPrice,
  newSalonHours,
  setNewSalonHours,
  newSalonPhone,
  setNewSalonPhone,
  newSalonTg,
  setNewSalonTg,
  newSalonGender,
  setNewSalonGender,
  newSalonVerified,
  setNewSalonVerified,
  newSalonLat,
  setNewSalonLat,
  newSalonLng,
  setNewSalonLng,
  newSalonOwnerPhone,
  setNewSalonOwnerPhone,
  newSalonOwnerNote,
  setNewSalonOwnerNote,
  adminNeighborhoodNames,
  handleCreateSalon,
}: AdminAddSalonModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="افزودن آرایشگاه روی نقشه"
    >
      <form
        onSubmit={handleCreateSalon}
        className="w-full max-w-xl max-h-[92dvh] overflow-y-auto bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-3 my-auto"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-title text-title-lg text-pearl">افزودن آرایشگاه جدید روی نقشه</h2>
          <button
            type="button"
            onClick={() => setAddSalonOpen(false)}
            aria-label="بستن پنجره"
            className="w-11 h-11 rounded-full bg-surface-container-low border border-outline text-secondary hover:text-primary flex items-center justify-center"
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
          placeholder="آدرس کامل (خیابان، کوچه، پلاک)" name="street-address" autoComplete="organization street-address"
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
            type="tel" name="tel" autoComplete="tel" inputMode="tel"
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
            type="tel" name="tel" autoComplete="tel" inputMode="tel"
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
  );
}
