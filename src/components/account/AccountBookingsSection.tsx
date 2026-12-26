import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { AccountIcon } from './AccountIcon';
import { Link } from 'react-router-dom';
import { formatToman, toFaDigits } from '../../data/mockData';
import { formatJalaliDateTime, type AuthUser, type MyAppointmentRow } from '../../lib/api';
import { buildSalonDetailUrl } from '../../lib/routes';

export interface AccountBookingsSectionProps {
  authUser: AuthUser | null;
  bookingsPage: number;
  setBookingsPage: Dispatch<SetStateAction<number>>;
  bookingStatusFilter: 'all' | 'active' | 'completed' | 'closed';
  setBookingStatusFilter: Dispatch<SetStateAction<'all' | 'active' | 'completed' | 'closed'>>;
  bookings: MyAppointmentRow[];
  filteredBookings: MyAppointmentRow[];
  loadingData: boolean;
  busyBookingId: string | null;
  submittingReview: boolean;
  reviewApptId: string | null;
  setReviewApptId: Dispatch<SetStateAction<string | null>>;
  reviewRating: number;
  setReviewRating: Dispatch<SetStateAction<number>>;
  reviewComment: string;
  setReviewComment: Dispatch<SetStateAction<string>>;
  handleCancelBooking: (id: string) => Promise<void>;
  handleOpenReschedule: (appt: MyAppointmentRow) => Promise<void>;
  handleSubmitReview: (e: FormEvent) => Promise<void>;
}

export function AccountBookingsSection({
  authUser,
  bookingsPage,
  setBookingsPage,
  bookingStatusFilter,
  setBookingStatusFilter,
  bookings,
  filteredBookings,
  loadingData,
  busyBookingId,
  submittingReview,
  reviewApptId,
  setReviewApptId,
  reviewRating,
  setReviewRating,
  reviewComment,
  setReviewComment,
  handleCancelBooking,
  handleOpenReschedule,
  handleSubmitReview,
}: AccountBookingsSectionProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const filterOptions = [
    { id: 'all', label: `همه (${toFaDigits(bookings.length)})` },
    { id: 'active', label: `پیش‌رو (${toFaDigits(bookings.filter((b) => ['pending', 'approved', 'upcoming'].includes(b.status)).length)})` },
    { id: 'completed', label: `انجام‌شده (${toFaDigits(bookings.filter((b) => b.status === 'completed').length)})` },
    { id: 'closed', label: `لغو/رد (${toFaDigits(bookings.filter((b) => ['canceled', 'cancelled', 'rejected'].includes(b.status)).length)})` },
  ] as const;
  const selectedFilter = filterOptions.find((f) => f.id === bookingStatusFilter) ?? filterOptions[0];
  return (
          <section className="flex flex-col gap-3">
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-md text-on-surface-variant">
              وضعیت نوبت‌های شما اینجا نمایش داده می‌شود. پس از انجام کار می‌توانید به سالن امتیاز دهید و نظر بنویسید یا دوباره همان سالن را رزرو کنید.
            </div>
            {bookings.length > 0 && (
              <div className="relative w-full sm:max-w-xs">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={filterOpen}
                  aria-label="نمایش نوبت‌ها بر اساس وضعیت"
                  onClick={() => setFilterOpen((v) => !v)}
                  className={`btn-press w-full min-h-[44px] px-3 rounded-xl border font-label text-label-md flex items-center justify-between gap-2 transition-colors ${filterOpen ? 'bg-surface-container border-primary ring-1 ring-primary' : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'}`}
                >
                  <span className="truncate">نمایش نوبت‌ها: {selectedFilter.label}</span>
                  <AccountIcon name="expand" size={20} className={`transition-transform ${filterOpen ? 'rotate-180' : ''}`} />
                </button>
                {filterOpen && (
                  <>
                    <button type="button" aria-label="بستن منوی وضعیت نوبت‌ها" className="fixed inset-0 z-40 cursor-default" onClick={() => setFilterOpen(false)} />
                    <div role="listbox" aria-label="وضعیت نوبت‌ها" className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-50 rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5">
                      {filterOptions.map((f) => {
                        const active = bookingStatusFilter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => { setBookingStatusFilter(f.id); setBookingsPage(1); setFilterOpen(false); }}
                            className={`w-full min-h-[44px] px-2.5 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right ${active ? 'bg-primary text-on-primary' : 'text-pearl hover:bg-surface-container'}`}
                          >
                            <span className="truncate">{f.label}</span>
                            {active && <AccountIcon name="check" size={19} />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
            {loadingData ? (
              <div className="p-6 text-on-surface-variant">در حال بارگذاری نوبت‌ها...</div>
            ) : filteredBookings.length === 0 ? (
              <div className="bg-surface-container border border-outline-variant rounded-2xl p-8 text-center flex flex-col items-center gap-3">
                <p className="font-title text-title-md text-pearl">
                  {bookings.length === 0 ? 'هنوز نوبتی ثبت نکرده‌اید' : 'نوبتی در این دسته یافت نشد'}
                </p>
                <Link
                  to="/booking"
                  className="btn-press min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  انتخاب آرایشگاه و رزرو نوبت
                </Link>
              </div>
            ) : (
              <>
                {filteredBookings.slice((bookingsPage - 1) * 4, bookingsPage * 4).map((appt) => (
                  <article
                    key={appt.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-label text-label-sm text-primary" dir="ltr">
                          {appt.booking_code}
                        </span>
                        <h2 className="font-title text-title-md text-pearl mt-0.5">
                          {appt.salon_name} {appt.salon_neighborhood ? `· ${appt.salon_neighborhood}` : ''}
                        </h2>
                        <p className="font-body text-body-md text-on-surface-variant">
                          {appt.services_text} · آرایشگر: {appt.barber_name}
                        </p>
                        <p className="font-label text-label-md text-pearl mt-1 tabular-nums">
                          {formatJalaliDateTime(appt.start_at)} · {formatToman(appt.price)}
                        </p>
                      </div>
                      <span className={`px-3 py-1 rounded-full border text-label-sm font-bold ${['approved', 'upcoming', 'completed'].includes(appt.status) ? 'ay-account-status-positive' : appt.status === 'pending' ? 'ay-account-status-waiting' : 'ay-account-status-cancelled'}`}>
                        {appt.status === 'pending'
                          ? 'در انتظار تأیید'
                          : appt.status === 'approved' || appt.status === 'upcoming'
                            ? 'تأییدشده'
                            : appt.status === 'completed'
                              ? 'انجام‌شده'
                              : 'لغو یا ردشده'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant">
                      {['pending', 'approved', 'upcoming'].includes(appt.status) && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleOpenReschedule(appt)}
                            className="btn-press min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary/50 text-primary font-label text-label-sm"
                          >
                            تغییر زمان نوبت
                          </button>
                          <button
                            type="button"
                            disabled={busyBookingId === appt.id}
                            onClick={() => void handleCancelBooking(appt.id)}
                            className="btn-press min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                          >
                            {busyBookingId === appt.id ? 'در حال لغو...' : 'لغو نوبت'}
                          </button>
                        </>
                      )}
                      {authUser && appt.status === 'completed' && appt.reviewed === 0 && (
                        <button
                          type="button"
                          onClick={() => setReviewApptId(appt.id)}
                          className="btn-press min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm"
                        >
                          ثبت نظر و امتیاز
                        </button>
                      )}
                      <Link
                        to={`/booking/${encodeURIComponent(appt.salon_id)}`}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm inline-flex items-center hover:border-primary"
                      >
                        رزرو مجدد
                      </Link>
                      <Link
                        to={buildSalonDetailUrl(appt.salon_id)}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-pearl font-label text-label-sm inline-flex items-center"
                      >
                        مشاهده سالن
                      </Link>
                    </div>

                    {reviewApptId === appt.id && (
                      <form
                        onSubmit={handleSubmitReview}
                        className="mt-2 p-4 rounded-xl bg-surface-container-low border border-primary/40 flex flex-col gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <label htmlFor={`review-rating-${appt.id}`} className="font-label text-label-md text-pearl">
                            امتیاز:
                          </label>
                          <select
                            id={`review-rating-${appt.id}`}
                            value={reviewRating}
                            onChange={(e) => setReviewRating(Number(e.target.value))}
                            className="min-h-[44px] px-3 bg-surface-container border border-outline rounded-lg text-on-surface"
                          >
                            {[5, 4, 3, 2, 1].map((r) => (
                              <option key={r} value={r}>
                                {toFaDigits(r)} ستاره
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor={`review-text-${appt.id}`} className="font-label text-label-sm text-pearl">
                            نظر شما
                          </label>
                          <textarea
                            id={`review-text-${appt.id}`}
                            rows={2}
                            required
                            minLength={4}
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                            placeholder="تجربه خود از کیفیت کار و زمان‌بندی سالن را بنویسید..."
                            className="p-3 bg-surface-container border border-outline rounded-lg text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div className="flex gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => setReviewApptId(null)}
                            className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-secondary"
                          >
                            انصراف
                          </button>
                          <button
                            type="submit"
                            disabled={submittingReview}
                            className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                          >
                            {submittingReview ? 'در حال ارسال...' : 'ارسال نظر'}
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                ))}
                {filteredBookings.length > 4 && (
                  <div className="flex items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      disabled={bookingsPage <= 1}
                      onClick={() => setBookingsPage((p) => Math.max(1, p - 1))}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                    >
                      صفحه قبل
                    </button>
                    <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                      صفحه {toFaDigits(bookingsPage)} از {toFaDigits(Math.ceil(filteredBookings.length / 4))}
                    </span>
                    <button
                      type="button"
                      disabled={bookingsPage >= Math.ceil(filteredBookings.length / 4)}
                      onClick={() => setBookingsPage((p) => Math.min(Math.ceil(filteredBookings.length / 4), p + 1))}
                      className="min-h-[44px] px-4 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md disabled:opacity-40"
                    >
                      صفحه بعد
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
  );
}
