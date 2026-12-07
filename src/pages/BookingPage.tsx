import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { IMAGES, formatToman, toFaDigits } from '../data/mockData';

const DAYS = [
  { label: 'دوشنبه', date: '۱۴ آذر', full: 'دوشنبه ۱۴ آذر', disabled: false },
  { label: 'سه‌شنبه', date: '۱۵ آذر', full: 'سه‌شنبه ۱۵ آذر', disabled: false },
  { label: 'چهارشنبه', date: '۱۶ آذر', full: 'چهارشنبه ۱۶ آذر', disabled: false },
  { label: 'پنج‌شنبه', date: '۱۷ آذر', full: 'پنج‌شنبه ۱۷ آذر', disabled: false },
  { label: 'جمعه', date: 'تعطیل', full: 'جمعه', disabled: true },
  { label: 'شنبه', date: '۱۹ آذر', full: 'شنبه ۱۹ آذر', disabled: false },
  { label: 'یکشنبه', date: '۲۰ آذر', full: 'یکشنبه ۲۰ آذر', disabled: false },
];

const TIME_SLOTS = [
  { time: '۱۶:۳۰', disabled: true },
  { time: '۱۷:۱۵', disabled: true },
  { time: '۱۸:۳۰', disabled: false },
  { time: '۱۹:۱۵', disabled: false },
  { time: '۲۰:۰۰', disabled: false },
  { time: '۲۰:۴۵', disabled: true },
  { time: '۲۱:۳۰', disabled: false },
];

export default function BookingPage() {
  const { salonId } = useParams<{ salonId?: string }>();
  const [searchParams] = useSearchParams();
  const { salons, addBooking, openNavigation } = useApp();

  const salon = useMemo(
    () => salons.find((s) => s.id === salonId) || salons[0],
    [salons, salonId]
  );

  const initialServiceParam = searchParams.get('service');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(() => {
    if (initialServiceParam) {
      const matched = salon.services.find(
        (s) => s.id === initialServiceParam || s.name === initialServiceParam
      );
      if (matched) return [matched.id];
    }
    return [salon.services[0]?.id || 'haircut'];
  });

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedBarber, setSelectedBarber] = useState<string>('هر آرایشگر');
  const [selectedDay, setSelectedDay] = useState<string>('دوشنبه ۱۴ آذر');
  const [selectedTime, setSelectedTime] = useState<string>('۱۸:۳۰');

  const [custName, setCustName] = useState<string>('رضا کریمی');
  const [custPhone, setCustPhone] = useState<string>('09171234567');
  const [custTelegram, setCustTelegram] = useState<string>('');
  const [tgNotify, setTgNotify] = useState<boolean>(true);
  const [custNote, setCustNote] = useState<string>('');
  const [submitted, setSubmitted] = useState<boolean>(false);

  const selectedServices = useMemo(
    () => salon.services.filter((s) => selectedServiceIds.includes(s.id)),
    [salon.services, selectedServiceIds]
  );

  const totalPrice = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.price, 0),
    [selectedServices]
  );

  const totalMins = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.durationMins, 0),
    [selectedServices]
  );

  const servicesText = useMemo(
    () => (selectedServices.length ? selectedServices.map((s) => s.name).join('، ') : 'انتخاب نشده'),
    [selectedServices]
  );

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = custName.trim() || 'مشتری گرامی';
    addBooking({
      salonId: salon.id,
      salonName: `${salon.name} • ${salon.neighborhood}`,
      neighborhood: salon.neighborhood,
      servicesText,
      barberName: selectedBarber,
      dateTimeText: `${selectedDay} ساعت ${selectedTime}`,
      price: totalPrice,
      customerName: finalName,
      customerPhone: custPhone.trim() || '09171234567',
    });
    setSubmitted(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const telegramMessage = useMemo(() => {
    const msg =
      `سلام، درخواست نوبت از آرایشگاه‌یار دارم:\n` +
      `نام: ${custName || 'مشتری گرامی'}\n` +
      `خدمت: ${servicesText}\n` +
      `آرایشگر: ${selectedBarber}\n` +
      `زمان: ${selectedDay} ساعت ${selectedTime}`;
    return `https://t.me/${salon.telegramHandle}?text=${encodeURIComponent(msg)}`;
  }, [custName, servicesText, selectedBarber, selectedDay, selectedTime, salon.telegramHandle]);

  return (
    <Layout hideMobileBar>
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-8 lg:py-12">
        {!submitted ? (
          <div id="booking-wizard">
            {/* Header & Progress */}
            <div className="mb-8 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="mb-2">
                    <Link
                      to={`/salon/${salon.id}`}
                      className="inline-flex items-center gap-1.5 text-label-md font-label text-primary hover:underline"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        arrow_forward
                      </span>
                      <span>بازگشت به {salon.name}</span>
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    <SafeImage
                      src={IMAGES.logo}
                      alt="لوگوی آرایشگاه‌یار"
                      className="w-11 h-11 rounded-full object-cover border border-primary/50 shrink-0"
                    />
                    <div>
                      <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                        رزرو نوبت در {salon.name}
                      </h1>
                      <p className="font-body text-body-md text-on-surface-variant">
                        {salon.neighborhood}، شیراز • مراحل زیر را تکمیل کنید
                      </p>
                    </div>
                  </div>
                </div>
                <VerifiedBadge />
              </div>

              {/* Progress Bar */}
              <div className="bg-surface-container-low border border-outline-variant rounded-lg p-gutter-md">
                <div className="grid grid-cols-4 gap-2 mb-2 text-center font-label text-label-sm sm:text-label-md">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className={step >= 1 ? 'text-primary' : 'text-on-surface-variant'}
                  >
                    ۱. انتخاب خدمت
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className={step >= 2 ? 'text-primary' : 'text-on-surface-variant'}
                  >
                    ۲. انتخاب آرایشگر
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className={step >= 3 ? 'text-primary' : 'text-on-surface-variant'}
                  >
                    ۳. روز و ساعت
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className={step >= 4 ? 'text-primary' : 'text-on-surface-variant'}
                  >
                    ۴. مشخصات
                  </button>
                </div>
                <div className="h-2 w-full rounded-full bg-surface-container overflow-hidden">
                  <div
                    style={{ width: `${step * 25}%` }}
                    className="h-full bg-gradient-to-l from-primary to-primary-deep rounded-full transition-all duration-300"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
              {/* Main Wizard Column */}
              <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
                {/* STEP 1 */}
                {step === 1 && (
                  <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                    <h2 className="font-title text-title-lg text-pearl">
                      ۱. انتخاب خدمت (امکان انتخاب چند خدمت)
                    </h2>
                    <div className="flex flex-col gap-3">
                      {salon.services.map((svc) => {
                        const checked = selectedServiceIds.includes(svc.id);
                        return (
                          <label
                            key={svc.id}
                            className={`cursor-pointer p-gutter-md rounded-md bg-surface-container-low border flex items-center justify-between gap-3 transition-colors ${
                              checked
                                ? 'border-primary/60 bg-primary/5'
                                : 'border-outline-variant hover:border-outline'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleService(svc.id)}
                                className="w-5 h-5 rounded border-outline bg-surface-container text-primary focus:ring-primary accent-[#19e6e6]"
                              />
                              <div>
                                <p className="font-title text-title-md text-pearl">{svc.name}</p>
                                <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                                  {toFaDigits(svc.durationMins)} دقیقه
                                </p>
                              </div>
                            </div>
                            <span className="font-label text-label-lg text-primary tabular-nums whitespace-nowrap">
                              {formatToman(svc.price)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        disabled={selectedServices.length === 0}
                        onClick={() => setStep(2)}
                        className="min-h-[48px] px-7 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <span>مرحله بعد: انتخاب آرایشگر</span>
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          arrow_back
                        </span>
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 2 */}
                {step === 2 && (
                  <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                    <h2 className="font-title text-title-lg text-pearl">۲. انتخاب آرایشگر (اختیاری)</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                      <button
                        type="button"
                        onClick={() => setSelectedBarber('هر آرایشگر')}
                        className={`text-right p-gutter-md rounded-md bg-surface-container-low border flex items-center gap-3 transition-colors ${
                          selectedBarber === 'هر آرایشگر'
                            ? 'border-primary bg-primary/5'
                            : 'border-outline-variant hover:border-outline'
                        }`}
                      >
                        <div className="w-11 h-11 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined" aria-hidden="true">
                            groups
                          </span>
                        </div>
                        <div>
                          <p className="font-title text-title-md text-pearl">هر آرایشگر</p>
                          <p className="font-body text-body-md text-on-surface-variant">
                            سریع‌ترین نوبت آزاد
                          </p>
                        </div>
                      </button>

                      {salon.barbers.map((barber) => {
                        const active = selectedBarber === barber.name;
                        return (
                          <button
                            key={barber.id}
                            type="button"
                            onClick={() => setSelectedBarber(barber.name)}
                            className={`text-right p-gutter-md rounded-md bg-surface-container-low border flex items-center gap-3 transition-colors ${
                              active
                                ? 'border-primary bg-primary/5'
                                : 'border-outline-variant hover:border-outline'
                            }`}
                          >
                            <div className="w-11 h-11 rounded-full bg-surface-container-high text-pearl flex items-center justify-center font-title shrink-0">
                              {barber.initial}
                            </div>
                            <div>
                              <p className="font-title text-title-md text-pearl">{barber.name}</p>
                              <p className="font-body text-body-md text-on-surface-variant">
                                {barber.specialty} • {toFaDigits(barber.experienceYears)} سال تجربه
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="min-h-[44px] px-5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg"
                      >
                        مرحله قبل
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="min-h-[48px] px-7 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center gap-2"
                      >
                        <span>مرحله بعد: روز و ساعت</span>
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          arrow_back
                        </span>
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 3 */}
                {step === 3 && (
                  <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                    <h2 className="font-title text-title-lg text-pearl">۳. انتخاب روز و ساعت آزاد</h2>

                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                      {DAYS.map((day) => {
                        if (day.disabled) {
                          return (
                            <button
                              key={day.full}
                              type="button"
                              disabled
                              className="py-2.5 px-2 rounded-md bg-surface-container-low/40 border border-outline-variant/40 text-on-surface-variant/40 text-center font-label text-label-sm cursor-not-allowed"
                            >
                              <span className="block">{day.label}</span>
                              <span>{day.date}</span>
                            </button>
                          );
                        }
                        const active = selectedDay === day.full;
                        return (
                          <button
                            key={day.full}
                            type="button"
                            onClick={() => setSelectedDay(day.full)}
                            className={`py-2.5 px-2 rounded-md border text-center font-label text-label-sm transition-colors ${
                              active
                                ? 'bg-primary/15 border-primary text-primary'
                                : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                            }`}
                          >
                            <span className="block">{day.label}</span>
                            <span className="tabular-nums">{day.date}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-2">
                      {TIME_SLOTS.map((slot) => {
                        if (slot.disabled) {
                          return (
                            <button
                              key={slot.time}
                              type="button"
                              disabled
                              className="min-h-[44px] rounded-md bg-surface-container-low/40 border border-outline-variant/40 text-on-surface-variant/40 font-label text-label-md tabular-nums cursor-not-allowed line-through"
                            >
                              {slot.time}
                            </button>
                          );
                        }
                        const active = selectedTime === slot.time;
                        return (
                          <button
                            key={slot.time}
                            type="button"
                            onClick={() => setSelectedTime(slot.time)}
                            className={`min-h-[44px] rounded-md border font-label text-label-md tabular-nums transition-colors ${
                              active
                                ? 'bg-primary/15 border-primary text-primary'
                                : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                            }`}
                          >
                            {slot.time}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="min-h-[44px] px-5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg"
                      >
                        مرحله قبل
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(4)}
                        className="min-h-[48px] px-7 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center gap-2"
                      >
                        <span>مرحله بعد: مشخصات شما</span>
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          arrow_back
                        </span>
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 4 */}
                {step === 4 && (
                  <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
                    <h2 className="font-title text-title-lg text-pearl">۴. مشخصات شما</h2>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="cust-name" className="font-label text-label-md text-on-surface">
                            نام و نام خانوادگی
                          </label>
                          <input
                            id="cust-name"
                            type="text"
                            required
                            value={custName}
                            onChange={(e) => setCustName(e.target.value)}
                            className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="cust-phone" className="font-label text-label-md text-on-surface">
                            شماره تماس
                          </label>
                          <input
                            id="cust-phone"
                            type="tel"
                            required
                            dir="ltr"
                            value={custPhone}
                            onChange={(e) => setCustPhone(e.target.value)}
                            className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <label htmlFor="cust-telegram" className="font-label text-label-md text-on-surface">
                          آیدی تلگرام
                        </label>
                        <input
                          id="cust-telegram"
                          type="text"
                          dir="ltr"
                          placeholder="@username"
                          value={custTelegram}
                          onChange={(e) => setCustTelegram(e.target.value)}
                          className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                        />
                        <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={tgNotify}
                            onChange={(e) => setTgNotify(e.target.checked)}
                            className="w-4 h-4 rounded border-outline bg-surface-container-low text-primary focus:ring-primary accent-[#19e6e6]"
                          />
                          <span className="font-body text-body-md text-on-surface-variant">
                            می‌خواهم اطلاعیه‌ها و یادآوری نوبت را در ربات تلگرام دریافت کنم
                          </span>
                        </label>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="cust-note" className="font-label text-label-md text-on-surface">
                          توضیحات اضافه (اختیاری)
                        </label>
                        <textarea
                          id="cust-note"
                          rows={2}
                          placeholder="نکته‌ای برای آرایشگر..."
                          value={custNote}
                          onChange={(e) => setCustNote(e.target.value)}
                          className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="min-h-[44px] px-5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg"
                        >
                          مرحله قبل
                        </button>
                        <button
                          type="submit"
                          className="min-h-[48px] px-8 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center gap-2"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            check_circle
                          </span>
                          <span>ثبت نهایی درخواست نوبت</span>
                        </button>
                      </div>
                    </form>
                  </section>
                )}
              </div>

              {/* Order Summary Aside */}
              <aside className="lg:col-span-4 lg:sticky lg:top-24">
                <div className="bg-surface-container/85 backdrop-blur-md border border-outline rounded-xl p-gutter-lg flex flex-col gap-gutter-md shadow-xl">
                  <div className="flex items-center justify-between border-b border-outline-variant pb-3">
                    <h3 className="font-title text-title-lg text-pearl">خلاصه سفارش</h3>
                    <span className="font-label text-label-md text-primary">{salon.name}</span>
                  </div>
                  <div className="flex flex-col gap-2.5 text-body-md">
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant shrink-0">خدمات:</span>
                      <span className="text-pearl text-left">{servicesText}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">آرایشگر:</span>
                      <span className="text-pearl">{selectedBarber}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">زمان:</span>
                      <span className="text-pearl tabular-nums">
                        {selectedDay} • {selectedTime}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">مدت‌زمان کل:</span>
                      <span className="text-pearl tabular-nums">{toFaDigits(totalMins)} دقیقه</span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-outline-variant flex items-center justify-between">
                    <span className="font-title text-title-md text-pearl">جمع قیمت:</span>
                    <span className="font-title text-title-lg text-primary tabular-nums">
                      {formatToman(totalPrice)}
                    </span>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        ) : (
          /* CONFIRMATION VIEW */
          <section className="max-w-2xl mx-auto flex flex-col gap-gutter-lg">
            <div className="bg-surface-container/90 backdrop-blur-md border border-primary/50 rounded-xl p-8 text-center flex flex-col items-center gap-gutter-md shadow-2xl">
              <div className="w-16 h-16 rounded-full bg-primary/15 border border-primary flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                  check_circle
                </span>
              </div>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                درخواست نوبت شما ثبت شد
              </h1>
              <p className="font-body text-body-md text-on-surface-variant">
                برای نهایی شدن هماهنگی با آرایشگر، درخواست آماده را به تلگرام آرایشگر ارسال کنید.
              </p>

              <div className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-gutter-md text-right flex flex-col gap-2 text-body-md">
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">مرکز:</span>
                  <span className="text-pearl">
                    {salon.name} ({salon.neighborhood})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">خدمت:</span>
                  <span className="text-pearl">{servicesText}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">زمان:</span>
                  <span className="text-pearl tabular-nums">
                    {selectedDay} • {selectedTime}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">نام شما:</span>
                  <span className="text-pearl">{custName || 'مشتری گرامی'}</span>
                </div>
              </div>

              <div className="w-full flex flex-col gap-3 pt-2">
                <a
                  href={telegramMessage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] px-6 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg flex items-center justify-center gap-2"
                >
                  <PlatformLogo platform="telegram" size="sm" />
                  <span>ارسال درخواست به تلگرام آرایشگر</span>
                </a>
                <a
                  href="https://t.me/ArayeshgahyarStoreBot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg flex items-center justify-center gap-2 hover:border-primary"
                >
                  <PlatformLogo platform="telegram" size="sm" />
                  <span>فعال‌سازی اطلاعیه‌ها در ربات</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    openNavigation({
                      salon: salon.name,
                      address: salon.address,
                      lat: salon.lat,
                      lng: salon.lng,
                    })
                  }
                  className="w-full min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline-variant text-secondary font-label text-label-lg flex items-center justify-center gap-2 hover:border-primary hover:text-primary"
                >
                  <span
                    className="material-symbols-outlined text-title-md text-primary"
                    aria-hidden="true"
                  >
                    near_me
                  </span>
                  <span>مسیریابی تا مغازه</span>
                </button>
              </div>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
              <h2 className="font-title text-title-lg text-pearl text-center">با ما در ارتباط باشید</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <a
                  href="https://t.me/ArayeshgahyarStoreBot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-gutter-md rounded-lg bg-surface-container border border-outline-variant hover:border-primary flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-title text-title-md text-pearl">کانال تلگرام آرایشگاه‌یار</p>
                    <p className="font-body text-body-md text-on-surface-variant">
                      تخفیف‌ها و معرفی مراکز جدید شیراز
                    </p>
                  </div>
                  <PlatformLogo platform="telegram" size="lg" />
                </a>
                <a
                  href="https://instagram.com/arayeshgahyar"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-gutter-md rounded-lg bg-surface-container border border-outline-variant hover:border-primary flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-title text-title-md text-pearl">اینستاگرام آرایشگاه‌یار</p>
                    <p className="font-body text-body-md text-on-surface-variant">
                      استایل‌ها و راهنمای مراقبت از مو
                    </p>
                  </div>
                  <PlatformLogo platform="instagram" size="lg" />
                </a>
              </div>
            </div>
          </section>
        )}
      </main>
    </Layout>
  );
}
