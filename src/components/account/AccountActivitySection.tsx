import { AccountSectionIcon } from './AccountIcon';
import { Link } from 'react-router-dom';
import { toFaDigits } from '../../data/mockData';
import { formatJalaliDateTime, type MyComplaintItem, type MyReviewItem } from '../../lib/api';
import { buildSalonDetailUrl } from '../../lib/routes';

export interface AccountActivitySectionProps {
  myReviews: MyReviewItem[];
  myComplaints: MyComplaintItem[];
  handleCopyCode: (code: string, label: string) => Promise<void>;
}

export function AccountActivitySection({
  myReviews,
  myComplaints,
  handleCopyCode,
}: AccountActivitySectionProps) {
  return (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* My Reviews */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="ay-account-heading"><AccountSectionIcon name="star" />نظرات ثبت‌شده من ({toFaDigits(myReviews.length)})
                </h2>
                <Link
                  to="/salons"
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  مرور آرایشگاه‌ها
                </Link>
              </div>
              {myReviews.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-6 text-center text-on-surface-variant font-body text-body-md">
                  هنوز نظری ثبت نکرده‌اید. پس از انجام نوبت می‌توانید امتیاز و تجربه خود را بنویسید.
                </div>
              ) : (
                myReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <Link
                        to={buildSalonDetailUrl(rev.salon_slug || rev.salon_id)}
                        className="font-title text-title-md text-pearl hover:text-primary"
                      >
                        {rev.salon_name}
                      </Link>
                      <span className="font-label text-label-sm text-primary tabular-nums">
                        {toFaDigits(rev.rating)} از ۵ ستاره
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface">{rev.comment}</p>
                    <div className="flex items-center justify-between gap-2 flex-wrap text-label-sm text-on-surface-variant tabular-nums">
                      <span>{formatJalaliDateTime(rev.created_at)}</span>
                      <span
                        className={
                          rev.moderation_status === 'approved'
                            ? 'text-on-surface-variant'
                            : rev.moderation_status === 'rejected'
                              ? 'text-error'
                              : 'text-[#F4B860]'
                        }
                      >
                        {rev.moderation_status === 'approved'
                          ? 'منتشرشده'
                          : rev.moderation_status === 'rejected'
                            ? 'ردشده توسط ناظر'
                            : 'در انتظار تأیید'}
                      </span>
                    </div>
                    {rev.salon_reply && (
                      <div className="mt-1 p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                        <span className="font-label text-label-sm text-primary">پاسخ آرایشگاه:</span>
                        <p className="font-body text-body-sm text-on-surface-variant">{rev.salon_reply}</p>
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>

            {/* My Complaints */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="ay-account-heading"><AccountSectionIcon name="shield" />شکایات و پیگیری‌ها ({toFaDigits(myComplaints.length)})
                </h2>
                <Link
                  to="/complaints"
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  ثبت شکایت جدید
                </Link>
              </div>
              {myComplaints.length === 0 ? (
                <div className="bg-surface-container border border-outline-variant rounded-2xl p-6 text-center text-on-surface-variant font-body text-body-md">
                  هیچ پرونده شکایتی برای حساب شما ثبت نشده است.
                </div>
              ) : (
                myComplaints.map((cmp) => (
                  <article
                    key={cmp.id}
                    className="bg-surface-container border border-outline-variant rounded-2xl p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-sm text-primary" dir="ltr">
                        {cmp.tracking_code}
                      </span>
                      <span
                        className={`font-label text-label-sm ${
                          cmp.status === 'resolved'
                            ? 'text-on-surface-variant'
                            : cmp.status === 'investigating'
                              ? 'text-[#F4B860]'
                              : 'text-on-surface-variant'
                        }`}
                      >
                        {cmp.status === 'resolved'
                          ? 'پاسخ‌داده‌شده و مختومه'
                          : cmp.status === 'investigating'
                            ? 'در حال بررسی'
                            : 'ثبت‌شده'}
                      </span>
                    </div>
                    <h3 className="font-title text-title-md text-pearl">{cmp.topic}</h3>
                    {cmp.salon_name && (
                      <span className="font-label text-label-sm text-on-surface-variant">
                        سالن مرتبط: {cmp.salon_name}
                      </span>
                    )}
                    <p className="font-body text-body-md text-on-surface-variant">{cmp.description}</p>
                    {cmp.admin_reply && (
                      <div className="mt-1 p-3 rounded-xl bg-primary/10 border border-primary/35 flex flex-col gap-1">
                        <span className="font-label text-label-sm text-primary">پاسخ پشتیبانی:</span>
                        <p className="font-body text-body-sm text-pearl">{cmp.admin_reply}</p>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant flex-wrap">
                      <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                        {formatJalaliDateTime(cmp.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(cmp.tracking_code, 'کد پیگیری شکایت')}
                        className="min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline-variant text-pearl font-label text-label-sm hover:border-primary"
                      >
                        کپی کد پیگیری
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
  );
}
