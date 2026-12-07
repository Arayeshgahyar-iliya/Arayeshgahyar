import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { Appointment, formatToman, IMAGES, toFaDigits } from '../data/mockData';

export default function LoginPage() {
  const navigate = useNavigate();
  const { customerAppointments, storeOrders, markCustomerAppointmentReviewed } = useApp();

  const [step, setStep] = useState<'role' | 'otp' | 'appointments'>('role');
  const [customerTab, setCustomerTab] = useState<'bookings' | 'orders'>('bookings');
  const [role, setRole] = useState<'customer' | 'barber' | 'admin'>('customer');
  const [phone, setPhone] = useState('09171234567');
  const [code, setCode] = useState('1234');

  // Review Modal
  const [reviewingAppt, setReviewingAppt] = useState<Appointment | null>(null);
  const [reviewText, setReviewText] = useState('');

  const handleSelectRole = (selected: 'customer' | 'barber' | 'admin') => {
    setRole(selected);
    setStep('otp');
  };

  const handleOtpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (role === 'barber') {
      navigate('/barber-panel');
    } else if (role === 'admin') {
      navigate('/admin');
    } else {
      setStep('appointments');
    }
  };

  const handleSubmitReview = () => {
    if (reviewingAppt) {
      markCustomerAppointmentReviewed(reviewingAppt.id);
    }
    setReviewingAppt(null);
    setReviewText('');
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {/* Simplified Login Navbar matching design */}
      <header className="sticky top-0 z-40 w-full bg-surface/75 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-gutter-lg h-[72px] flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0 rounded-md">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-10 h-10 rounded-full object-cover border border-primary/40 shrink-0"
            />
            <div className="flex flex-col">
              <span className="font-title text-title-md text-pearl">آرایشگاه‌یار</span>
              <span className="font-label text-label-sm text-primary tracking-wider">
                ARAYESHGAHYAR
              </span>
            </div>
          </Link>
          <Link
            to="/"
            className="min-h-[44px] px-5 py-2 rounded-full bg-surface-container border border-outline text-pearl font-label text-label-lg inline-flex items-center gap-1.5 hover:border-primary"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_forward
            </span>
            <span>بازگشت به خانه</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-gutter-md md:px-gutter-lg py-12 flex flex-col justify-center gap-8">
        {/* Step 1: Role Selection Cards */}
        {step === 'role' && (
          <section className="flex flex-col gap-6">
            <div className="text-center flex flex-col items-center gap-3">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-20 h-20 rounded-full object-cover border-2 border-primary/50 shadow-[0_0_28px_rgba(25,230,230,0.2)]"
              />
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                ورود به حساب کاربری
              </h1>
              <p className="font-body text-body-md text-on-surface-variant">
                ابتدا نقش خود را انتخاب کنید
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg">
              <button
                type="button"
                onClick={() => handleSelectRole('customer')}
                className="text-right bg-surface-container/80 backdrop-blur-md border border-outline hover:border-primary rounded-xl p-7 flex flex-col gap-4 transition-transform duration-card-hover hover:-translate-y-1"
              >
                <div className="w-14 h-14 rounded-lg bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                    person
                  </span>
                </div>
                <div>
                  <h2 className="font-title text-title-lg text-pearl mb-1">مشتری هستم</h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    مشاهده نوبت‌های من، پیگیری رزروها و ثبت نظر
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectRole('barber')}
                className="text-right bg-surface-container/80 backdrop-blur-md border border-outline hover:border-primary rounded-xl p-7 flex flex-col gap-4 transition-transform duration-card-hover hover:-translate-y-1"
              >
                <div className="w-14 h-14 rounded-lg bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                    content_cut
                  </span>
                </div>
                <div>
                  <h2 className="font-title text-title-lg text-pearl mb-1">آرایشگر هستم</h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ورود به پنل مدیریت نوبت‌ها، خدمات و فروشگاه آرایشگاه
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectRole('admin')}
                className="text-right bg-surface-container/80 backdrop-blur-md border border-primary/45 hover:border-primary rounded-xl p-7 flex flex-col gap-4 transition-transform duration-card-hover hover:-translate-y-1"
              >
                <div className="w-14 h-14 rounded-lg bg-primary/20 border border-primary/50 flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                    admin_panel_settings
                  </span>
                </div>
                <div>
                  <h2 className="font-title text-title-lg text-pearl mb-1">مدیر پلتفرم هستم</h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ورود به پنل مدیریت کل، تأیید سالن‌ها، شکایات و فروشگاه
                  </p>
                </div>
              </button>
            </div>
          </section>
        )}

        {/* Step 2: Demo OTP Form */}
        {step === 'otp' && (
          <section className="max-w-md w-full mx-auto bg-surface-container/85 backdrop-blur-md border border-outline rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <SafeImage
                  src={IMAGES.logo}
                  alt="لوگوی آرایشگاه‌یار"
                  className="w-9 h-9 rounded-full object-cover border border-primary/40 shrink-0"
                />
                <h2 className="font-title text-title-lg text-pearl">
                  {role === 'barber' ? 'ورود آرایشگر' : role === 'admin' ? 'ورود مدیر کل' : 'ورود مشتری'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setStep('role')}
                className="text-label-md text-primary hover:underline"
              >
                تغییر نقش
              </button>
            </div>
            <form onSubmit={handleOtpSubmit} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-phone" className="font-label text-label-md text-on-surface">
                  شماره موبایل
                </label>
                <input
                  id="login-phone"
                  type="tel"
                  required
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-code" className="font-label text-label-md text-on-surface">
                  کد تأیید (نمایشی)
                </label>
                <input
                  id="login-code"
                  type="text"
                  required
                  dir="ltr"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="min-h-[48px] px-3.5 text-center tracking-widest bg-surface-container-low border border-outline-variant rounded-md text-primary font-title text-title-lg tabular-nums focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[48px] rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg"
              >
                ورود به حساب
              </button>
            </form>
          </section>
        )}

        {/* Step 3: Customer Portal (Appointments & Orders) */}
        {step === 'appointments' && (
          <section className="flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h2 className="font-headline text-headline-md text-pearl">
                  {customerTab === 'bookings' ? 'نوبت‌های من' : 'سفارش‌های فروشگاه من'}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  خوش آمدید، رضا کریمی
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="inline-flex p-1 rounded-full bg-surface-container border border-outline-variant">
                  <button
                    type="button"
                    onClick={() => setCustomerTab('bookings')}
                    className={`min-h-[38px] px-4 rounded-full font-label text-label-md ${
                      customerTab === 'bookings'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    نوبت‌ها ({toFaDigits(customerAppointments.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerTab('orders')}
                    className={`min-h-[38px] px-4 rounded-full font-label text-label-md ${
                      customerTab === 'orders'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant'
                    }`}
                  >
                    سفارشات ({toFaDigits(storeOrders.length)})
                  </button>
                </div>
                <Link
                  to={customerTab === 'bookings' ? '/salons' : '/store'}
                  className="min-h-[42px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                >
                  {customerTab === 'bookings' ? 'رزرو نوبت جدید' : 'خرید از فروشگاه'}
                </Link>
              </div>
            </div>

            {customerTab === 'orders' ? (
              <div className="flex flex-col gap-gutter-md">
                {storeOrders.map((ord) => (
                  <article
                    key={ord.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="font-label text-label-sm text-primary tabular-nums">
                          {ord.orderCode}
                        </span>
                        <h3 className="font-title text-title-md text-pearl">{ord.productName}</h3>
                      </div>
                      <span className="px-3 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                        {ord.status === 'pending'
                          ? 'در انتظار تأیید'
                          : ord.status === 'confirmed'
                            ? 'در حال آماده‌سازی'
                            : ord.status === 'shipped'
                              ? 'ارسال‌شده با پیک'
                              : ord.status === 'delivered'
                                ? 'تحویل داده شد'
                                : 'لغوشده'}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">
                      فروشنده: {ord.sellerName} • {toFaDigits(ord.quantity)} عدد •{' '}
                      <span className="text-primary tabular-nums">{formatToman(ord.totalPrice)}</span>
                    </p>
                    {ord.trackingNote && (
                      <p className="font-label text-label-sm text-on-surface">
                        وضعیت پیگیری: {ord.trackingNote}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
            <div className="flex flex-col gap-gutter-md">
              {customerAppointments.map((appt) => {
                if (appt.status === 'upcoming' || appt.status === 'approved' || appt.status === 'pending') {
                  const statusLabel =
                    appt.status === 'approved'
                      ? 'تأییدشده توسط سالن'
                      : appt.status === 'pending'
                        ? 'در انتظار تأیید سالن'
                        : 'نوبت آینده';
                  return (
                    <article
                      key={appt.id}
                      className="bg-surface-container border border-primary/40 rounded-lg p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                          {statusLabel}
                        </span>
                        <h3 className="font-title text-title-lg text-pearl mt-2">
                          {appt.salonName}
                        </h3>
                        <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                          {appt.servicesText} • {appt.dateTimeText}
                        </p>
                      </div>
                      <span className="font-label text-label-lg text-primary tabular-nums">
                        {formatToman(appt.price)}
                      </span>
                    </article>
                  );
                }

                if (appt.status === 'completed') {
                  return (
                    <article
                      key={appt.id}
                      className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-secondary font-label text-label-sm">
                          انجام‌شده
                        </span>
                        <h3 className="font-title text-title-lg text-pearl mt-2">
                          {appt.salonName}
                        </h3>
                        <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                          {appt.servicesText} • {appt.dateTimeText}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={appt.reviewed}
                        onClick={() => setReviewingAppt(appt)}
                        className={`min-h-[44px] px-5 rounded-full font-label text-label-md transition-colors ${
                          appt.reviewed
                            ? 'bg-primary/15 border border-primary/50 text-primary cursor-default'
                            : 'bg-primary/15 border border-primary/50 text-primary hover:bg-primary hover:text-on-primary'
                        }`}
                      >
                        {appt.reviewed ? 'نظر شما ثبت شد' : 'ثبت نظر'}
                      </button>
                    </article>
                  );
                }

                return (
                  <article
                    key={appt.id}
                    className="bg-surface-container border border-outline-variant rounded-lg p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <span className="px-2.5 py-0.5 rounded-full bg-error/15 text-error font-label text-label-sm">
                        {appt.status === 'rejected' ? 'ردشده توسط سالن' : 'لغوشده'}
                      </span>
                      <h3 className="font-title text-title-lg text-pearl mt-2">
                        {appt.salonName}
                      </h3>
                      <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                        {appt.servicesText} • {appt.dateTimeText}
                      </p>
                    </div>
                    <span className="font-label text-label-md text-on-surface-variant">
                      {appt.status === 'rejected' ? 'نیاز به انتخاب زمان دیگر' : 'لغو توسط کاربر یا مدیر'}
                    </span>
                  </article>
                );
              })}
            </div>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-low py-4 px-gutter-md">
        <div className="max-w-7xl mx-auto flex items-center justify-between flex-wrap gap-2 text-on-surface-variant">
          <div className="flex items-center gap-2">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-7 h-7 rounded-full object-cover border border-primary/40"
            />
            <span className="font-label text-label-sm text-pearl">آرایشگاه‌یار • ورود امن حساب کاربری</span>
          </div>
          <span className="font-label text-label-sm">پیدا کن • مقایسه کن • نوبت بگیر</span>
        </div>
      </footer>

      {/* Review Modal */}
      {reviewingAppt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ثبت نظر مشتری"
        >
          <div className="w-full max-w-md bg-surface-container border border-outline rounded-xl p-gutter-lg flex flex-col gap-4">
            <h3 className="font-title text-title-lg text-pearl">
              ثبت نظر برای {reviewingAppt.salonName.split('•')[0].trim()}
            </h3>
            <textarea
              rows={3}
              placeholder="تجربه خود را بنویسید..."
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              className="p-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewingAppt(null)}
                className="min-h-[44px] px-4 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleSubmitReview}
                className="min-h-[44px] px-5 rounded-full bg-primary text-on-primary font-label text-label-md"
              >
                ثبت نظر
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
