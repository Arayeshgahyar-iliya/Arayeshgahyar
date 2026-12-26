import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { AccountIcon } from './AccountIcon';
import { formatJalaliDateTime, formatJalaliTime, getJalaliDayKey, type MyAppointmentRow, type TimeSlotItem } from '../../lib/api';

export interface AccountRescheduleModalProps {
  rescheduleAppt: MyAppointmentRow;
  setRescheduleAppt: Dispatch<SetStateAction<MyAppointmentRow | null>>;
  rescheduleSlots: TimeSlotItem[];
  loadingRescheduleSlots: boolean;
  rescheduleError: string | null;
  selectedNewSlotId: string;
  setSelectedNewSlotId: Dispatch<SetStateAction<string>>;
  savingReschedule: boolean;
  handleOpenReschedule: (appt: MyAppointmentRow) => Promise<void>;
  handleConfirmReschedule: (e: FormEvent) => Promise<void>;
}

export function AccountRescheduleModal({
  rescheduleAppt,
  setRescheduleAppt,
  rescheduleSlots,
  loadingRescheduleSlots,
  rescheduleError,
  selectedNewSlotId,
  setSelectedNewSlotId,
  savingReschedule,
  handleOpenReschedule,
  handleConfirmReschedule,
}: AccountRescheduleModalProps) {
  return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="عوض‌کردن ساعت نوبت"
          >
            <div className="w-full max-w-lg bg-surface-container border border-outline rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-4 max-h-[88dvh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-pearl">
                  می‌خواهید ساعت نوبت خود را عوض کنید؟
                </h2>
                <button
                  type="button"
                  onClick={() => setRescheduleAppt(null)}
                  aria-label="بستن"
                  className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
                >
                  <AccountIcon name="close" size={22} />
                </button>
              </div>
              <div className="ay-settings-group">
                <p className="ay-settings-row">سالن<span className="ay-settings-value">{rescheduleAppt.salon_name}</span></p>
                <p className="ay-settings-row">ساعت فعلی نوبت<span className="ay-settings-value">{formatJalaliDateTime(rescheduleAppt.start_at)}</span></p>
                <p className="ay-settings-row">کد نوبت<span className="ay-settings-value">{rescheduleAppt.booking_code}</span></p>
              </div>
              <p className="font-label text-label-sm text-on-surface-variant">
                ساعت تازه را انتخاب کنید؛ تا وقتی ثبت نکنید، ساعت فعلی نوبتتان سر جایش می‌ماند.
              </p>

              {loadingRescheduleSlots ? (
                <p role="status" aria-live="polite" className="font-body text-body-md text-primary py-6 text-center">
                  ⏳ در حال گرفتن ساعت‌های آزاد سالن…
                </p>
              ) : rescheduleError ? (
                <div className="flex flex-col items-center gap-3 py-4">
                  <p className="font-body text-body-md text-error text-center">
                    گرفتن ساعت‌های آزاد انجام نشد: {rescheduleError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleOpenReschedule(rescheduleAppt)}
                    className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md"
                  >
                    دوباره ساعت‌های آزاد را بگیر
                  </button>
                </div>
              ) : rescheduleSlots.length === 0 ? (
                <p className="font-body text-body-md text-error py-4 text-center">
                  ساعت آزاد دیگری برای این سالن نیست؛ ساعت فعلی نوبتتان سر جایش می‌ماند.
                </p>
              ) : (
                <form onSubmit={handleConfirmReschedule} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                    {rescheduleSlots.map((slot) => (
                      <label
                        key={slot.id}
                        className={`min-h-[52px] px-3 py-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
                          selectedNewSlotId === slot.id
                            ? 'bg-primary/15 border-primary text-pearl'
                            : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="reschedule-slot"
                            checked={selectedNewSlotId === slot.id}
                            onChange={() => setSelectedNewSlotId(slot.id)}
                          />
                          <span className="font-label text-label-md text-pearl">
                            {getJalaliDayKey(slot.start_at)} · ساعت {formatJalaliTime(slot.start_at)}
                          </span>
                        </span>
                        <span className="font-label text-label-sm text-primary">{slot.barber_name}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setRescheduleAppt(null)}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                    >
                      ساعت فعلی بماند
                    </button>
                    <button
                      type="submit"
                      disabled={savingReschedule || !selectedNewSlotId}
                      className="min-h-[48px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50" aria-busy={savingReschedule}
                    >
                      {savingReschedule ? 'در حال عوض‌کردن ساعت نوبت…' : 'عوض‌کردن ساعت نوبت'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
  );
}
