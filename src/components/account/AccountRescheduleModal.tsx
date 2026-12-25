import type { Dispatch, FormEvent, SetStateAction } from 'react';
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
            aria-label="تغییر زمان نوبت"
          >
            <div className="w-full max-w-lg bg-surface-container border border-outline rounded-2xl p-gutter-lg flex flex-col gap-4 max-h-[88dvh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-lg text-pearl">
                  تغییر زمان نوبت {rescheduleAppt.booking_code}
                </h2>
                <button
                  type="button"
                  onClick={() => setRescheduleAppt(null)}
                  aria-label="بستن"
                  className="w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant text-secondary hover:text-primary flex items-center justify-center"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>
              <p className="font-body text-body-md text-on-surface-variant">
                سالن: {rescheduleAppt.salon_name} · زمان فعلی: {formatJalaliDateTime(rescheduleAppt.start_at)}
              </p>

              {loadingRescheduleSlots ? (
                <p className="font-body text-body-md text-on-surface-variant py-6 text-center">
                  در حال دریافت بازه‌های زمانی آزاد...
                </p>
              ) : rescheduleError ? (
                <div className="flex flex-col items-center gap-3 py-4">
                  <p className="font-body text-body-md text-error text-center">
                    دریافت بازه‌های آزاد ناموفق بود: {rescheduleError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleOpenReschedule(rescheduleAppt)}
                    className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md"
                  >
                    تلاش مجدد
                  </button>
                </div>
              ) : rescheduleSlots.length === 0 ? (
                <p className="font-body text-body-md text-error py-4 text-center">
                  در حال حاضر بازه زمانی آزاد دیگری برای این سالن ثبت نشده است.
                </p>
              ) : (
                <form onSubmit={handleConfirmReschedule} className="flex flex-col gap-3">
                  <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                    {rescheduleSlots.map((slot) => (
                      <label
                        key={slot.id}
                        className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 ${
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
                      انصراف
                    </button>
                    <button
                      type="submit"
                      disabled={savingReschedule || !selectedNewSlotId}
                      className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                    >
                      {savingReschedule ? 'در حال ثبت...' : 'تأیید زمان جدید'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
  );
}
