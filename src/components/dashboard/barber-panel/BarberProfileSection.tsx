import React from 'react';
import { MediaUploader } from '../../MediaUploader';
import { WEEKDAYS_FA, type WorkingHourDraft } from './shared';
import { Link } from 'react-router-dom';

interface BarberProfileSectionProps {
  refreshBootstrap: () => Promise<void>;
  profName: string;
  setProfName: React.Dispatch<React.SetStateAction<string>>;
  profShortLabel: string;
  setProfShortLabel: React.Dispatch<React.SetStateAction<string>>;
  profAddress: string;
  setProfAddress: React.Dispatch<React.SetStateAction<string>>;
  profDesc: string;
  setProfDesc: React.Dispatch<React.SetStateAction<string>>;
  profPhone: string;
  setProfPhone: React.Dispatch<React.SetStateAction<string>>;
  profHours: string;
  setProfHours: React.Dispatch<React.SetStateAction<string>>;
  profInsta: string;
  setProfInsta: React.Dispatch<React.SetStateAction<string>>;
  profTg: string;
  setProfTg: React.Dispatch<React.SetStateAction<string>>;
  profOpen: boolean;
  setProfOpen: React.Dispatch<React.SetStateAction<boolean>>;
  workingHoursDraft: WorkingHourDraft[];
  setWorkingHoursDraft: React.Dispatch<React.SetStateAction<WorkingHourDraft[]>>;
  savingProfile: boolean;
  savingHours: boolean;
  loadDashboard: () => Promise<void>;
  handleSaveProfile: (e: React.FormEvent) => Promise<void>;
  handleSaveWorkingHours: (e: React.FormEvent) => Promise<void>;
  salonId: string;
  salonSlug: string;
  salonLogoUrl: string;
  salonCoverUrl: string;
}

export function BarberProfileSection({
  refreshBootstrap,
  profName,
  setProfName,
  profShortLabel,
  setProfShortLabel,
  profAddress,
  setProfAddress,
  profDesc,
  setProfDesc,
  profPhone,
  setProfPhone,
  profHours,
  setProfHours,
  profInsta,
  setProfInsta,
  profTg,
  setProfTg,
  profOpen,
  setProfOpen,
  workingHoursDraft,
  setWorkingHoursDraft,
  savingProfile,
  savingHours,
  loadDashboard,
  handleSaveProfile,
  handleSaveWorkingHours,
  salonId,
  salonSlug,
  salonLogoUrl,
  salonCoverUrl,
}: BarberProfileSectionProps) {
  return (
    <section className="flex flex-col gap-gutter-lg">
      <h2 className="font-headline text-headline-md text-pearl">
        پروفایل، تصاویر و ساعات کاری سالن
      </h2>

      {salonId && (
        <div className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-5">
          <h3 className="font-title text-title-md text-pearl">هویت بصری و گالری تصاویر</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MediaUploader
              entityType="salon_logo"
              entityId={salonId}
              label="لوگوی آرایشگاه"
              currentUrl={salonLogoUrl || undefined}
              onUploaded={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
              onDeleted={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
            />
            <MediaUploader
              entityType="salon_cover"
              entityId={salonId}
              label="تصویر کاور سالن"
              currentUrl={salonCoverUrl || undefined}
              onUploaded={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
              onDeleted={() => void Promise.all([loadDashboard(), refreshBootstrap()])}
            />
          </div>
          <MediaUploader
            entityType="salon_gallery"
            entityId={salonId}
            label="گالری نمونه کارها و فضای داخلی"
            multiple
            onUploaded={() => void refreshBootstrap()}
            onDeleted={() => void refreshBootstrap()}
          />
        </div>
      )}

      <form
        onSubmit={handleSaveProfile}
        className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-4"
      >
        <h3 className="font-title text-title-md text-pearl">مشخصات و اطلاعات تماس</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-name" className="font-label text-label-sm text-on-surface">
              نام آرایشگاه
            </label>
            <input
              id="barber-prof-name" name="name" autoComplete="name"
              type="text"
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-short-label" className="font-label text-label-sm text-on-surface">
              نام نمایشی روی نقشه (کوتاه)
            </label>
            <input
              id="barber-prof-short-label"
              type="text"
              maxLength={60}
              value={profShortLabel}
              onChange={(e) => setProfShortLabel(e.target.value)}
              placeholder="مثال: امیرکبیر ۴٫۸"
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-phone" className="font-label text-label-sm text-on-surface">
              تلفن سالن
            </label>
            <input
              id="barber-prof-phone" name="tel" autoComplete="tel" inputMode="tel"
              type="text"
              dir="ltr"
              value={profPhone}
              onChange={(e) => setProfPhone(e.target.value)}
              className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-address" className="font-label text-label-sm text-on-surface">
              نشانی دقیق
            </label>
            <input
              id="barber-prof-address" name="street-address" autoComplete="street-address"
              type="text"
              value={profAddress}
              onChange={(e) => setProfAddress(e.target.value)}
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-hours" className="font-label text-label-sm text-on-surface">
              برچسب خلاصه ساعات کاری
            </label>
            <input
              id="barber-prof-hours"
              type="text"
              value={profHours}
              onChange={(e) => setProfHours(e.target.value)}
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-insta" className="font-label text-label-sm text-on-surface">
              شناسه اینستاگرام
            </label>
            <input
              id="barber-prof-insta"
              type="text"
              dir="ltr"
              value={profInsta}
              onChange={(e) => setProfInsta(e.target.value)}
              className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="barber-prof-tg" className="font-label text-label-sm text-on-surface">
              شناسه تلگرام
            </label>
            <input
              id="barber-prof-tg"
              type="text"
              dir="ltr"
              value={profTg}
              onChange={(e) => setProfTg(e.target.value)}
              className="min-h-[44px] px-3 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="barber-prof-desc" className="font-label text-label-sm text-on-surface">
            توضیحات سالن
          </label>
          <textarea
            id="barber-prof-desc"
            rows={3}
            value={profDesc}
            onChange={(e) => setProfDesc(e.target.value)}
            className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={profOpen}
            onChange={(e) => setProfOpen(e.target.checked)}
            className="accent-[#19e6e6]"
          />
          <span className="font-label text-label-md text-pearl">سالن هم‌اکنون باز است</span>
        </label>
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
          >
            {savingProfile ? 'در حال ذخیره...' : 'ذخیره تغییرات پروفایل'}
          </button>
          {salonSlug && (
            <Link
              to={`/salon/${salonSlug}`}
              className="inline-flex min-h-[44px] px-5 rounded-full bg-surface-container-low border border-outline text-primary font-label text-label-md items-center hover:border-primary"
            >
              مشاهده صفحه عمومی سالن
            </Link>
          )}
        </div>
      </form>

      <form
        onSubmit={handleSaveWorkingHours}
        className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-4"
      >
        <h3 className="font-title text-title-md text-pearl">برنامه هفتگی ساعات کاری</h3>
        <div className="flex flex-col gap-2.5">
          {workingHoursDraft.map((item) => (
            <div
              key={item.weekday}
              className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-center p-2.5 rounded-lg bg-surface-container-low border border-outline-variant"
            >
              <span className="font-label text-label-md text-pearl">
                {WEEKDAYS_FA[item.weekday]}
              </span>
              <label className="inline-flex items-center gap-2 text-label-sm text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.isClosed}
                  onChange={(e) =>
                    setWorkingHoursDraft((prev) =>
                      prev.map((d) =>
                        d.weekday === item.weekday ? { ...d, isClosed: e.target.checked } : d
                      )
                    )
                  }
                  className="accent-[#19e6e6]"
                />
                <span>تعطیل</span>
              </label>
              <input
                type="time"
                dir="ltr"
                disabled={item.isClosed}
                value={item.openTime}
                onChange={(e) =>
                  setWorkingHoursDraft((prev) =>
                    prev.map((d) =>
                      d.weekday === item.weekday ? { ...d, openTime: e.target.value } : d
                    )
                  )
                }
                className="min-h-[40px] px-2 bg-surface border border-outline-variant rounded text-on-surface disabled:opacity-40"
              />
              <input
                type="time"
                dir="ltr"
                disabled={item.isClosed}
                value={item.closeTime}
                onChange={(e) =>
                  setWorkingHoursDraft((prev) =>
                    prev.map((d) =>
                      d.weekday === item.weekday ? { ...d, closeTime: e.target.value } : d
                    )
                  )
                }
                className="min-h-[40px] px-2 bg-surface border border-outline-variant rounded text-on-surface disabled:opacity-40"
              />
            </div>
          ))}
        </div>
        <div>
          <button
            type="submit"
            disabled={savingHours}
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
          >
            {savingHours ? 'در حال ذخیره...' : 'ذخیره ساعات کاری هفتگی'}
          </button>
        </div>
      </form>
    </section>
  );
}
