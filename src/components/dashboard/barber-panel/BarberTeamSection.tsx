import React from 'react';
import { formatToman, toFaDigits } from '../../../data/mockData';
import { type BarberDashboardPayload } from '../../../lib/api';
import { classifyBarberCategory } from '../../../lib/barberCategories';
import { MediaUploader } from '../../MediaUploader';
import { SafeImage } from '../../SafeImage';

interface BarberTeamSectionProps {
  data: NonNullable<BarberDashboardPayload | null>;
  userSearchQ: string;
  setUserSearchQ: React.Dispatch<React.SetStateAction<string>>;
  searchingUsers: boolean;
  foundUsers: {
          id: string;
          full_name: string;
          phone: string | null;
          email: string | null;
      }[];
  pickedUserId: string;
  setPickedUserId: React.Dispatch<React.SetStateAction<string>>;
  newBarberName: string;
  setNewBarberName: React.Dispatch<React.SetStateAction<string>>;
  newBarberSpecialty: string;
  setNewBarberSpecialty: React.Dispatch<React.SetStateAction<string>>;
  newBarberExp: string;
  setNewBarberExp: React.Dispatch<React.SetStateAction<string>>;
  newMemberRole: 'barber' | 'salon_manager';
  setNewMemberRole: React.Dispatch<React.SetStateAction<'barber' | 'salon_manager'>>;
  savingBarber: boolean;
  teamQuery: string;
  setTeamQuery: React.Dispatch<React.SetStateAction<string>>;
  teamFilter: 'all' | 'linked' | 'manager' | 'manual';
  setTeamFilter: React.Dispatch<React.SetStateAction<'all' | 'linked' | 'manager' | 'manual'>>;
  busyBarberId: string | null;
  loadDashboard: () => Promise<void>;
  handleSearchUsers: (e: React.FormEvent) => Promise<void>;
  handleAddBarber: (e: React.FormEvent) => Promise<void>;
  handleRemoveBarber: (memberId: string) => Promise<void>;
}

export function BarberTeamSection({
  data,
  userSearchQ,
  setUserSearchQ,
  searchingUsers,
  foundUsers,
  pickedUserId,
  setPickedUserId,
  newBarberName,
  setNewBarberName,
  newBarberSpecialty,
  setNewBarberSpecialty,
  newBarberExp,
  setNewBarberExp,
  newMemberRole,
  setNewMemberRole,
  savingBarber,
  teamQuery,
  setTeamQuery,
  teamFilter,
  setTeamFilter,
  busyBarberId,
  loadDashboard,
  handleSearchUsers,
  handleAddBarber,
  handleRemoveBarber,
}: BarberTeamSectionProps) {
  return (
    <section className="flex flex-col gap-gutter-md">
      <h2 className="font-headline text-headline-md text-pearl">مدیریت آرایشگران و اعضای سالن</h2>

      <div className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-4">
        <form onSubmit={handleSearchUsers} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder="جست‌وجوی کاربر ثبت‌نام‌شده با موبایل، ایمیل یا نام..."
            value={userSearchQ}
            onChange={(e) => setUserSearchQ(e.target.value)}
            className="flex-1 min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
          />
          <button
            type="submit"
            disabled={searchingUsers}
            className="min-h-[44px] px-5 rounded-full bg-surface-container-high border border-outline text-pearl font-label text-label-sm hover:border-primary"
          >
            {searchingUsers ? 'در حال جست‌وجو...' : 'جست‌وجوی کاربر'}
          </button>
        </form>

        {foundUsers.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="font-label text-label-sm text-primary">نتایج یافت‌شده (برای اتصال انتخاب کنید):</p>
            <div className="flex flex-wrap gap-2">
              {foundUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setPickedUserId(u.id);
                    setNewBarberName(u.full_name);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-full border font-label text-label-sm ${
                    pickedUserId === u.id
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low border-outline-variant text-pearl'
                  }`}
                >
                  {u.full_name} · {u.phone || u.email}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleAddBarber} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-on-surface-variant">
              نام نمایشی آرایشگر
            </label>
            <input
              type="text"
              value={newBarberName}
              onChange={(e) => setNewBarberName(e.target.value)}
              placeholder="مثلاً علیرضا رضایی"
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label-sm text-on-surface-variant">تخصص</label>
            <input
              type="text"
              value={newBarberSpecialty}
              onChange={(e) => setNewBarberSpecialty(e.target.value)}
              className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-on-surface-variant">سابقه (سال)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={newBarberExp}
                onChange={(e) => setNewBarberExp(e.target.value)}
                className="min-h-[44px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-on-surface-variant">نقش</label>
              <select
                value={newMemberRole}
                onChange={(e) => setNewMemberRole(e.target.value as 'barber' | 'salon_manager')}
                className="min-h-[44px] px-2 bg-surface-container-low border border-outline-variant rounded-md text-on-surface"
              >
                <option value="barber">آرایشگر</option>
                <option value="salon_manager">مدیر سالن</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingBarber}
            className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
          >
            {savingBarber ? 'در حال ثبت...' : 'افزودن به تیم'}
          </button>
        </form>
      </div>

      <div className="bg-surface-container border border-outline-variant rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <input
          type="search"
          value={teamQuery}
          onChange={(e) => setTeamQuery(e.target.value)}
          placeholder="جست‌وجوی نام، تخصص یا شماره تماس اعضای تیم..."
          className="flex-1 min-h-[40px] px-3 rounded-lg bg-surface-container-low border border-outline-variant text-pearl"
        />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'همه' },
              { id: 'manager', label: 'مدیران' },
              { id: 'linked', label: 'متصل به حساب' },
              { id: 'manual', label: 'پروفایل دستی' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTeamFilter(f.id)}
              className={`min-h-[36px] px-3 rounded-full font-label text-[11px] border transition-colors ${
                teamFilter === f.id
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {data.barbers
          .filter((barber) => {
            const isMgr =
              barber.membership_role === 'salon_owner' ||
              barber.membership_role === 'salon_manager';
            if (teamFilter === 'manager' && !isMgr) return false;
            if (teamFilter === 'linked' && !barber.user_id) return false;
            if (teamFilter === 'manual' && barber.user_id) return false;
            const q = teamQuery.trim().toLowerCase();
            if (q) {
              const cat = classifyBarberCategory(barber.specialty);
              const hay = [
                barber.name,
                barber.specialty,
                cat.label,
                barber.user_phone || '',
                barber.user_email || '',
              ]
                .join(' ')
                .toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          })
          .map((barber) => {
            const category = classifyBarberCategory(barber.specialty);
            const roleBadge =
              barber.membership_role === 'salon_owner'
                ? 'مالک سالن'
                : barber.membership_role === 'salon_manager'
                  ? 'مدیر سالن'
                  : barber.user_id
                    ? 'آرایشگر متصل به حساب'
                    : 'پروفایل دستی';
            return (
              <article
                key={barber.id}
                className="bg-surface-container border border-outline-variant rounded-xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    {barber.avatar_image_key ? (
                      <SafeImage
                        src={barber.avatar_image_key}
                        alt={barber.name}
                        className="w-12 h-12 rounded-full object-cover border border-primary/40 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-primary/15 text-primary flex items-center justify-center font-title shrink-0">
                        {barber.initial}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-title text-title-md text-pearl truncate">
                        {barber.name}
                      </h3>
                      <p className="font-label text-label-sm text-on-surface-variant truncate">
                        {barber.specialty} · {toFaDigits(barber.experience_years)} سال سابقه
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyBarberId === barber.id}
                    onClick={() => void handleRemoveBarber(barber.id)}
                    className="min-h-[38px] px-3 rounded-full bg-surface-container-low border border-outline-variant text-error font-label text-label-sm hover:border-error shrink-0"
                  >
                    {busyBarberId === barber.id ? 'در حال حذف آرایشگر…' : 'حذف آرایشگر'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 font-label text-[11px]">
                  <span className="px-2.5 py-0.5 rounded-lg bg-surface-container-low border border-outline-variant text-primary inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                      {category.icon}
                    </span>
                    {category.label}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-surface-container-low border border-outline-variant text-[#e5c158]">
                    {roleBadge}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center rounded-xl bg-surface-container-low border border-outline-variant/70 p-2.5 text-[11px]">
                  <div>
                    <span className="text-on-surface-variant block">کل نوبت</span>
                    <strong className="text-pearl tabular-nums">
                      {toFaDigits(barber.total_appointments ?? 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block">تکمیل‌شده</span>
                    <strong className="text-[#32c48d] tabular-nums">
                      {toFaDigits(barber.completed_appointments ?? 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block">بازه آزاد</span>
                    <strong className="text-primary tabular-nums">
                      {toFaDigits(barber.available_slots ?? 0)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-on-surface-variant block">درآمد سالن</span>
                    <strong className="text-[#e5c158] tabular-nums truncate block">
                      {(barber.revenue_total ?? 0) > 0
                        ? formatToman(barber.revenue_total ?? 0)
                        : '۰'}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-on-surface-variant px-1">
                  <span>
                    شماره هماهنگی:{' '}
                    {barber.user_phone ? (
                      <a
                        href={`tel:${barber.user_phone}`}
                        dir="ltr"
                        className="text-pearl hover:text-primary tabular-nums"
                      >
                        {barber.user_phone}
                      </a>
                    ) : (
                      'ثبت‌نشده'
                    )}
                  </span>
                  {barber.user_email && (
                    <span dir="ltr" className="truncate max-w-[200px]">
                      {barber.user_email}
                    </span>
                  )}
                </div>

                <MediaUploader
                  entityType="barber_avatar"
                  entityId={barber.id}
                  label="تصویر آرایشگر"
                  currentUrl={barber.avatar_image_key || undefined}
                  onUploaded={() => void loadDashboard()}
                  onDeleted={() => void loadDashboard()}
                />
              </article>
            );
          })}
      </div>
    </section>
  );
}
