import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useApp } from '../context/AppContext';
import { formatToman, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  formatJalaliTime,
  getJalaliDayKey,
  type BotProtectionPayload,
  type TimeSlotItem,
} from '../lib/api';
import { resolveSiteLogo, resolveTelegramHandleUrl } from '../lib/telegram';

export default function BookingPage() {
  const { salonId } = useParams<{ salonId?: string }>();
  const [searchParams] = useSearchParams();
  const { salons, bootstrapLoading, bootstrapError, refreshBootstrap, authUser, openNavigation, openLegalModal, siteSettings } = useApp();

  // Never silently book the first salon: without an explicit salon the
  // user picks one below. Legacy ?salon= links are honoured too.
  const requestedSalonKey = salonId || searchParams.get('salon') || '';
  const salon = useMemo(
    () =>
      requestedSalonKey
        ? salons.find(
            (s) => s.id === requestedSalonKey || s.dbId === requestedSalonKey || s.slug === requestedSalonKey
          ) || null
        : null,
    [salons, requestedSalonKey]
  );

  const initialServiceParam = searchParams.get('service');
  const initialBarberParam = searchParams.get('barber');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedBarberId, setSelectedBarberId] = useState<string>('any');

  const [slots, setSlots] = useState<TimeSlotItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string>('');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');

  const [custName, setCustName] = useState<string>('');
  const [custPhone, setCustPhone] = useState<string>('');
  const [custTelegram, setCustTelegram] = useState<string>('');
  const [tgNotify, setTgNotify] = useState<boolean>(true);
  const [custNote, setCustNote] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);
  const [confirmedBooking, setConfirmedBooking] = useState<{
    booking_code: string;
    start_at: string;
    barber_name: string;
    services_text: string;
    price: number;
  } | null>(null);

  useEffect(() => {
    if (authUser) {
      setCustName((prev) => prev || authUser.full_name);
      setCustPhone((prev) => prev || authUser.phone || '');
    }
  }, [authUser]);

  const activeSalonKey = salon?.dbId || salon?.id || '';

  useEffect(() => {
    if (!salon) return;
    setSelectedSlotId('');
    setConfirmedBooking(null);
    setErrorMsg(null);
    setStep(1);

    if (initialServiceParam) {
      const matched = salon.services.find(
        (s) => s.id === initialServiceParam || s.code === initialServiceParam || s.name === initialServiceParam
      );
      setSelectedServiceIds(matched ? [matched.id] : salon.services[0] ? [salon.services[0].id] : []);
    } else {
      setSelectedServiceIds(salon.services[0] ? [salon.services[0].id] : []);
    }

    if (initialBarberParam) {
      const matchedBarber = salon.barbers.find(
        (b) => b.id === initialBarberParam || b.name === initialBarberParam
      );
      setSelectedBarberId(matchedBarber ? matchedBarber.id : 'any');
    } else {
      setSelectedBarberId('any');
    }
  }, [activeSalonKey, initialServiceParam, initialBarberParam, salon]);

  const loadSlots = useCallback(async () => {
    if (!salon) return;
    setSlotsLoading(true);
    setSlotsError(null);
    try {
      const data = await apiFetch<{ slots: TimeSlotItem[] }>(
        `/api/v1/salons/${encodeURIComponent(salon.id)}/slots`
      );
      setSlots(data.slots || []);
    } catch {
      setSlots([]);
      setSlotsError('ساعت‌های آزاد دریافت نشد؛ اتصال اینترنت را بررسی کنید و دوباره دریافت کنید.');
    } finally {
      setSlotsLoading(false);
    }
  }, [salon]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const filteredSlots = useMemo(() => {
    if (selectedBarberId === 'any') return slots;
    return slots.filter((s) => s.barber_id === selectedBarberId);
  }, [slots, selectedBarberId]);

  const dayGroups = useMemo(() => {
    const groups: { key: string; items: TimeSlotItem[] }[] = [];
    for (const slot of filteredSlots) {
      const key = getJalaliDayKey(slot.start_at);
      const found = groups.find((g) => g.key === key);
      if (found) found.items.push(slot);
      else groups.push({ key, items: [slot] });
    }
    return groups;
  }, [filteredSlots]);

  useEffect(() => {
    if (dayGroups.length > 0 && !dayGroups.some((g) => g.key === selectedDayKey)) {
      setSelectedDayKey(dayGroups[0].key);
    }
  }, [dayGroups, selectedDayKey]);

  const activeDaySlots = useMemo(
    () => dayGroups.find((g) => g.key === selectedDayKey)?.items || [],
    [dayGroups, selectedDayKey]
  );

  useEffect(() => {
    if (selectedSlotId && !filteredSlots.some((s) => s.id === selectedSlotId)) {
      setSelectedSlotId('');
    }
  }, [filteredSlots, selectedSlotId]);

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id === selectedSlotId) || null,
    [slots, selectedSlotId]
  );

  const selectedServices = useMemo(
    () => (salon ? salon.services.filter((s) => selectedServiceIds.includes(s.id)) : []),
    [salon, selectedServiceIds]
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

  if (bootstrapLoading && !salon) {
    return (
      <Layout hideMobileBar>
        <main id="main-content" aria-busy="true" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md py-6 flex flex-col gap-4">
          <div className="h-24 rounded-2xl bg-surface-container border border-outline-variant animate-pulse" />
          <div className="h-64 rounded-2xl bg-surface-container border border-outline-variant animate-pulse" />
          <p className="text-center font-body text-body-md text-on-surface-variant" role="status">
            در حال دریافت اطلاعات رزرو…
          </p>
        </main>
      </Layout>
    );
  }

  if (!salon && bootstrapError && salons.length === 0) {
    return (
      <Layout hideMobileBar>
        <main id="main-content" className="flex-1 max-w-3xl w-full mx-auto px-gutter-md py-12 flex flex-col items-center gap-4 text-center">
          <h1 className="font-headline text-headline-md text-pearl">دریافت اطلاعات رزرو ناموفق بود</h1>
          <p className="font-body text-body-md text-on-surface-variant">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => void refreshBootstrap()}
            className="min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label text-label-md"
          >
            دریافت دوباره اطلاعات رزرو
          </button>
        </main>
      </Layout>
    );
  }

  if (!salon) {
    return (
      <Layout hideMobileBar>
        <main id="main-content" className="flex-1 max-w-3xl w-full mx-auto px-3 sm:px-gutter-md py-6 sm:py-12 flex flex-col gap-5">
          <div className="text-center flex flex-col gap-2">
            <h1 className="font-headline text-headline-md text-pearl">
              {requestedSalonKey ? 'سالن یافت نشد' : 'برای رزرو نوبت، آرایشگاه را انتخاب کنید'}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              {requestedSalonKey
                ? 'آرایشگاه انتخاب‌شده پیدا نشد؛ از فهرست زیر یکی را انتخاب کنید.'
                : 'نوبت در همان سالنی ثبت می‌شود که انتخاب می‌کنید.'}
            </p>
          </div>
          {salons.length === 0 ? (
            <p className="text-center font-body text-body-md text-on-surface-variant">
              در حال حاضر سالنی برای رزرو ثبت نشده است.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {salons.map((item) => (
                <li key={item.id}>
                  <Link
                    to={`/booking/${encodeURIComponent(item.id)}`}
                    className="flex items-center justify-between gap-3 min-h-[64px] px-4 py-3 rounded-2xl bg-surface-container border border-outline-variant hover:border-primary transition-colors active:scale-[0.99]"
                  >
                    <span className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-title text-[15px] sm:text-title-md text-pearl truncate">{item.name}</span>
                      <span className="font-label text-label-sm text-on-surface-variant truncate">
                        {item.neighborhood} · ⭐ {item.ratingFa}
                      </span>
                    </span>
                    <span className="font-label text-label-md text-gold-verified tabular-nums shrink-0 whitespace-nowrap">
                      از {formatToman(item.basePrice)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link to="/salons" className="self-center min-h-[44px] px-6 rounded-full bg-primary text-on-primary font-label inline-flex items-center">
            مشاهده و مقایسه همه آرایشگاه‌ها
          </Link>
        </main>
      </Layout>
    );
  }

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedBarberLabel =
    selectedSlot?.barber_name ||
    (selectedBarberId === 'any'
      ? 'هر آرایشگر'
      : salon.barbers.find((b) => b.id === selectedBarberId)?.name || 'هر آرایشگر');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!selectedSlot) {
      setErrorMsg('لطفاً ابتدا یک بازه زمانی آزاد انتخاب کنید.');
      setStep(3);
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        appointment: {
          booking_code: string;
          start_at: string;
          barber_name: string;
          services_text: string;
          price: number;
        };
      }>('/api/v1/bookings', {
        method: 'POST',
        body: JSON.stringify({
          salonId: salon.dbId || salon.id,
          barberId: selectedSlot.barber_id,
          slotId: selectedSlot.id,
          serviceIds: selectedServiceIds,
          customerName: custName.trim(),
          customerPhone: custPhone.trim(),
          customerTelegram: custTelegram.trim() || undefined,
          notifyTelegram: tgNotify,
          customerNote: custNote.trim() || undefined,
          ...botPayload,
        }),
      });
      setConfirmedBooking(res.appointment);
      setBotResetKey((k) => k + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setBotResetKey((k) => k + 1);
      const message = err instanceof Error ? err.message : 'ثبت نوبت انجام نشد.';
      setErrorMsg(message);
      await loadSlots();
    } finally {
      setSubmitting(false);
    }
  };

  const salonTelegramUrl = resolveTelegramHandleUrl(salon.telegramHandle);
  const telegramMessage = salonTelegramUrl
    ? confirmedBooking
      ? `${salonTelegramUrl}?text=${encodeURIComponent(
          `سلام، نوبت ${confirmedBooking.booking_code} از آرایشگاه‌یار ثبت شد:\n` +
            `نام: ${custName}\n` +
            `خدمت: ${confirmedBooking.services_text}\n` +
            `آرایشگر: ${confirmedBooking.barber_name}\n` +
            `زمان: ${formatJalaliDateTime(confirmedBooking.start_at)}`
        )}`
      : salonTelegramUrl
    : '';

  return (
    <Layout hideMobileBar>
      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-gutter-md md:px-gutter-lg py-3 sm:py-8 lg:py-12">
        {!authUser ? (
          <div className="py-6">
            <AuthRequiredGate
              title={`برای رزرو نوبت در ${salon.name} ابتدا وارد حساب کاربری شوید`}
              description="با ثبت نوبت از طریق حساب کاربری، کد رزرو، ساعت حضور، امکان تغییر زمان و یادآوری‌ها برای همیشه ذخیره می‌ماند و هیچ نوبتی گم نمی‌شود."
              benefits={[
                'نگهداری کامل تاریخچه نوبت‌ها و کدهای پیگیری در حساب کاربری',
                'امکان تغییر ساعت یا لغو نوبت به‌صورت آنلاین بدون تماس تلفنی',
                'دریافت فوری تأییدیه آرایشگر در صندوق اعلان‌های حساب شما',
              ]}
            />
          </div>
        ) : !confirmedBooking ? (
          <div id="booking-wizard">
            {/* Header & Progress */}
            <div className="mb-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="mb-2">
                    <Link
                      to={`/salon/${salon.id}`}
                      className="inline-flex items-center min-h-[44px] text-label-md font-label text-primary hover:underline underline-offset-4"
                    >
                      بازگشت به {salon.name}
                    </Link>
                  </div>
                  <div className="flex items-center gap-3">
                    {!siteSettings.appearance.hideSiteLogo && (
                      <SafeImage
                        src={resolveSiteLogo(siteSettings)}
                        alt="لوگوی آرایشگاه‌یار"
                        className="hidden sm:block w-11 h-11 rounded-full object-cover border border-gold-verified/50 shrink-0"
                      />
                    )}
                    <div>
                      <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
                        رزرو نوبت در {salon.name}
                      </h1>
                      <p className="font-body text-body-sm sm:text-body-md text-on-surface-variant truncate">
                        {salon.neighborhood}، شیراز · ⭐ {salon.ratingFa}
                      </p>
                    </div>
                  </div>
                </div>
                {salon.isVerified && <VerifiedBadge />}
              </div>

              <div className="bg-surface-container-low border border-outline-variant rounded-2xl p-2.5 sm:p-gutter-md">
                <ol className="grid grid-cols-4 gap-1 mb-2.5 text-center font-label text-label-sm sm:text-label-md" aria-label="مراحل رزرو">
                  {([
                    { n: 1, label: 'خدمت' },
                    { n: 2, label: 'آرایشگر' },
                    { n: 3, label: 'ساعت' },
                    { n: 4, label: 'مشخصات' },
                  ] as const).map((item) => (
                    <li key={item.n}>
                      <button
                        type="button"
                        onClick={() => setStep(item.n)}
                        aria-current={step === item.n ? 'step' : undefined}
                        className={`w-full min-h-[44px] rounded-xl flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 transition-colors ${
                          step === item.n
                            ? 'bg-primary/15 text-primary'
                            : step > item.n
                              ? 'text-pearl'
                              : 'text-on-surface-variant'
                        }`}
                      >
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] tabular-nums shrink-0 ${step >= item.n ? 'bg-primary text-on-primary' : 'bg-surface-container-high'}`} aria-hidden="true">
                          {step > item.n ? '✓' : toFaDigits(item.n)}
                        </span>
                        {item.label}
                      </button>
                    </li>
                  ))}
                </ol>
                <div
                  className="h-2 w-full rounded-full bg-surface-container overflow-hidden"
                  role="progressbar"
                  aria-label={`مرحله ${toFaDigits(step)} از ۴`}
                  aria-valuemin={1}
                  aria-valuemax={4}
                  aria-valuenow={step}
                >
                  <div
                    style={{ transform: `scaleX(${step / 4})` }}
                    className="h-full w-full origin-right bg-gradient-to-l from-primary to-primary-deep rounded-full transition-transform duration-300"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <StatusAlert
                variant="error"
                message={errorMsg}
                onDismiss={() => setErrorMsg(null)}
                className="mb-6"
              />
            )}

            <div
              className="lg:hidden mb-3 rounded-2xl border border-primary/35 bg-surface-container px-3.5 py-2.5 flex items-center justify-between gap-3"
              aria-live="polite"
            >
              <span className="font-label text-label-sm text-on-surface-variant truncate min-w-0">
                {servicesText}
                {selectedSlot ? ` · ${formatJalaliDateTime(selectedSlot.start_at)}` : ''}
              </span>
              <span className="font-label text-label-md text-primary tabular-nums whitespace-nowrap shrink-0">
                {formatToman(totalPrice)}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-gutter-xl items-start">
              <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
                {/* STEP 1 */}
                {step === 1 && (
                  <section className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-4">
                    <div>
                      <h2 className="font-title text-title-md sm:text-title-lg text-pearl">
                        خدمت را انتخاب کنید
                      </h2>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {salon.services.map((svc) => {
                        const checked = selectedServiceIds.includes(svc.id);
                        return (
                          <label
                            key={svc.id}
                            className={`cursor-pointer min-h-[64px] p-3.5 sm:p-gutter-md rounded-2xl bg-surface-container-low border flex items-center justify-between gap-3 transition-colors active:scale-[0.99] ${
                              checked ? 'border-primary bg-primary/8 ring-1 ring-primary/50' : 'border-outline-variant hover:border-outline'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleService(svc.id)}
                                className="w-6 h-6 rounded border-outline bg-surface-container text-primary focus:ring-primary accent-[#19e6e6] shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-title text-[15px] sm:text-title-md text-pearl leading-snug">{svc.name}</p>
                                <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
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
                    {selectedServices.length === 0 && (
                      <p role="status" className="font-label text-label-sm text-on-surface-variant">
                        برای ادامه، دست‌کم یک خدمت انتخاب کنید.
                      </p>
                    )}
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={selectedServices.length === 0}
                        onClick={() => setStep(2)}
                        className="btn-cta-primary w-full sm:w-auto min-h-[52px] px-7 rounded-2xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-50 active:scale-[0.98] transition-transform"
                      >
                        ادامه: انتخاب آرایشگر
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 2 */}
                {step === 2 && (
                  <section className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-4">
                    <div>
                      <h2 className="font-title text-title-md sm:text-title-lg text-pearl">آرایشگر را انتخاب کنید</h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-gutter-md">
                      <button
                        type="button"
                        onClick={() => setSelectedBarberId('any')}
                        className={`text-right min-h-[64px] p-3.5 sm:p-gutter-md rounded-2xl bg-surface-container-low border flex items-center gap-3 transition-colors active:scale-[0.99] ${
                          selectedBarberId === 'any'
                            ? 'border-primary bg-primary/8 ring-1 ring-primary/50'
                            : 'border-outline-variant hover:border-outline'
                        }`}
                      >
                        <div className="w-11 h-11 rounded-full bg-primary/15 text-primary flex items-center justify-center font-label text-label-sm shrink-0">
                          همه
                        </div>
                        <div>
                          <p className="font-title text-title-md text-pearl">هر آرایشگر</p>
                          <p className="font-body text-body-md text-on-surface-variant">
                            نمایش تمام نوبت‌های آزاد سالن
                          </p>
                        </div>
                      </button>

                      {salon.barbers.map((barber) => {
                        const active = selectedBarberId === barber.id;
                        return (
                          <button
                            key={barber.id}
                            type="button"
                            onClick={() => setSelectedBarberId(barber.id)}
                            className={`text-right min-h-[64px] p-3.5 sm:p-gutter-md rounded-2xl bg-surface-container-low border flex items-center gap-3 transition-colors active:scale-[0.99] ${
                              active
                                ? 'border-primary bg-primary/8 ring-1 ring-primary/50'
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
                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between pt-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="w-full sm:w-auto min-h-[48px] px-5 rounded-2xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center active:scale-[0.98] transition-transform"
                      >
                        بازگشت
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="btn-cta-primary w-full sm:w-auto min-h-[52px] px-7 rounded-2xl font-label text-label-lg inline-flex items-center justify-center active:scale-[0.98] transition-transform"
                      >
                        ادامه: روز و ساعت
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 3: LIVE SERVER SLOTS */}
                {step === 3 && (
                  <section className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-title text-title-md sm:text-title-lg text-pearl">روز و ساعت آزاد</h2>
                      </div>
                      <button
                        type="button"
                        disabled={slotsLoading}
                        aria-busy={slotsLoading}
                        onClick={() => void loadSlots()}
                        className="min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-primary font-label text-label-sm whitespace-nowrap active:scale-[0.97] transition-transform disabled:opacity-60"
                      >
                        {slotsLoading ? 'در حال دریافت…' : 'دریافت دوباره ساعت‌ها'}
                      </button>
                    </div>

                    {slotsError && dayGroups.length > 0 && (
                      <StatusAlert variant="error" message={slotsError} onDismiss={() => setSlotsError(null)} />
                    )}
                    {slotsLoading && dayGroups.length === 0 ? (
                      <p className="font-body text-body-md text-on-surface-variant py-6 text-center flex items-center justify-center gap-2" role="status" aria-busy="true">
                        <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" aria-hidden="true" />
                        در حال دریافت ساعت‌های آزاد…
                      </p>
                    ) : slotsError && dayGroups.length === 0 ? (
                      <div className="flex flex-col gap-3">
                        <StatusAlert variant="error" message={slotsError} />
                        <button
                          type="button"
                          onClick={() => void loadSlots()}
                          className="self-center min-h-[44px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md"
                        >
                          دریافت دوباره ساعت‌های آزاد
                        </button>
                      </div>
                    ) : dayGroups.length === 0 ? (
                      <div className="p-6 rounded-lg bg-surface-container-low border border-outline text-center flex flex-col gap-2">
                        <p className="font-title text-title-md text-pearl">
                          بازه زمانی آزادی برای این انتخاب ثبت نشده است
                        </p>
                        <p className="font-body text-body-md text-on-surface-variant">
                          می‌توانید گزینه «هر آرایشگر» را انتخاب کنید تا نوبت‌های سایر استادکاران نمایش داده شود.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="ay-rail flex gap-2 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 pb-1" role="group" aria-label="انتخاب روز">
                          {dayGroups.map((group) => (
                            <button
                              key={group.key}
                              type="button"
                              aria-pressed={selectedDayKey === group.key}
                              onClick={() => setSelectedDayKey(group.key)}
                              className={`shrink-0 min-h-[44px] px-4 rounded-full border font-label text-label-md whitespace-nowrap transition-colors active:scale-[0.97] ${
                                selectedDayKey === group.key
                                  ? 'bg-primary text-on-primary border-primary'
                                  : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                              }`}
                            >
                              {group.key}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 min-[430px]:grid-cols-4 gap-2 pt-1" role="group" aria-label="ساعت‌های آزاد">
                          {activeDaySlots.map((slot) => {
                            const active = selectedSlotId === slot.id;
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                onClick={() => setSelectedSlotId(slot.id)}
                                aria-pressed={active}
                                className={`min-h-[56px] px-1.5 py-2 rounded-2xl border text-center transition-colors flex flex-col items-center justify-center active:scale-[0.97] ${
                                  active
                                    ? 'bg-primary text-on-primary border-primary'
                                    : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary'
                                }`}
                              >
                                <span className="font-label text-label-lg tabular-nums">
                                  {formatJalaliTime(slot.start_at)}
                                </span>
                                <span className={`font-body text-[11px] truncate max-w-full ${active ? 'text-on-primary/85' : 'text-on-surface-variant'}`}>
                                  {slot.barber_name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {!selectedSlot && dayGroups.length > 0 && (
                      <p role="status" className="font-label text-label-sm text-on-surface-variant">
                        برای ادامه، یک ساعت آزاد انتخاب کنید.
                      </p>
                    )}
                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between pt-1 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="w-full sm:w-auto min-h-[48px] px-5 rounded-2xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center active:scale-[0.98] transition-transform"
                      >
                        بازگشت
                      </button>
                      <button
                        type="button"
                        disabled={!selectedSlot}
                        onClick={() => setStep(4)}
                        className="btn-cta-primary w-full sm:w-auto min-h-[52px] px-7 rounded-2xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-50 active:scale-[0.98] transition-transform"
                      >
                        ادامه: مشخصات
                      </button>
                    </div>
                  </section>
                )}

                {/* STEP 4 */}
                {step === 4 && (
                  <section className="bg-surface-container border border-outline-variant rounded-2xl p-4 sm:p-gutter-lg flex flex-col gap-4">
                    <div>
                      <h2 className="font-title text-title-md sm:text-title-lg text-pearl">مشخصات و تأیید نوبت</h2>
                    </div>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="cust-name" className="font-label text-label-md text-on-surface">
                            نام و نام خانوادگی
                          </label>
                          <input
                            id="cust-name" name="name" autoComplete="name"
                            type="text"
                            required
                            value={custName}
                            onChange={(e) => setCustName(e.target.value)}
                            placeholder="مثلاً رضا کریمی"
                            className="min-h-[52px] px-3.5 bg-surface-container-low border border-outline-variant rounded-2xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor="cust-phone" className="font-label text-label-md text-on-surface">
                            شماره موبایل
                          </label>
                          <input
                            id="cust-phone"
                            type="tel" name="tel" autoComplete="tel" inputMode="tel"
                            required
                            dir="ltr"
                            value={custPhone}
                            onChange={(e) => setCustPhone(e.target.value)}
                            placeholder="09171234567"
                            className="min-h-[52px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-2xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                          <span className="font-label text-label-sm text-on-surface-variant">
                            ۱۱ رقم با ۰۹، بدون فاصله
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="cust-telegram" className="font-label text-label-md text-on-surface">
                          آیدی تلگرام (اختیاری)
                        </label>
                        <input
                          id="cust-telegram"
                          type="text"
                          dir="ltr"
                          placeholder="@username"
                          value={custTelegram}
                          onChange={(e) => setCustTelegram(e.target.value)}
                          className="min-h-[52px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-2xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={tgNotify}
                            onChange={(e) => setTgNotify(e.target.checked)}
                            className="w-4 h-4 rounded border-outline bg-surface-container-low text-primary focus:ring-primary accent-[#19e6e6]"
                          />
                          <span className="font-body text-body-md text-on-surface-variant">
                            تمایل به دریافت یادآوری نوبت در زمان فعال‌سازی ربات تلگرام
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

                      <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant flex flex-wrap items-center justify-between gap-2">
                        <span>رزرو نوبت رایگان است و هزینه خدمات پس از انجام کار در سالن تسویه می‌شود.</span>
                        <button
                          type="button"
                          onClick={() => openLegalModal('payment')}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          مطالعه قوانین پرداخت و لغو
                        </button>
                      </div>

                      <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />

                      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between pt-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="w-full sm:w-auto min-h-[48px] px-5 rounded-2xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center active:scale-[0.98] transition-transform"
                        >
                          بازگشت
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          aria-busy={submitting}
                          className="btn-cta-gold w-full sm:w-auto min-h-[52px] px-7 rounded-2xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-60 active:scale-[0.98] transition-transform"
                        >
                          {submitting ? 'در حال ثبت…' : `ثبت نوبت · ${formatToman(totalPrice)}`}
                        </button>
                      </div>
                    </form>
                  </section>
                )}
              </div>

              {/* Order Summary Aside */}
              <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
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
                      <span className="text-pearl">{selectedBarberLabel}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">زمان:</span>
                      <span className="text-pearl tabular-nums">
                        {selectedSlot ? formatJalaliDateTime(selectedSlot.start_at) : 'انتخاب نشده'}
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
          <section className="max-w-2xl mx-auto flex flex-col gap-gutter-lg">
            <div className="bg-surface-container/90 backdrop-blur-md border border-[#10b981]/50 rounded-3xl p-5 sm:p-8 text-center flex flex-col items-center gap-4 shadow-[0_14px_40px_-18px_rgba(16,185,129,0.45)]">
              <div className="w-16 h-16 rounded-full bg-[#10b981]/15 border border-[#34d399]/50 flex items-center justify-center text-[#34d399]">
                <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                  check_circle
                </span>
              </div>
              <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-[#86efac]">
                نوبت شما با کد {confirmedBooking.booking_code} ثبت شد
              </h1>
              <p className="font-body text-body-sm sm:text-body-md text-on-surface-variant">
                ساعت شما رزرو شد و در انتظار تأیید آرایشگر است.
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
                  <span className="text-pearl">{confirmedBooking.services_text}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">آرایشگر:</span>
                  <span className="text-pearl">{confirmedBooking.barber_name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">زمان:</span>
                  <span className="text-pearl tabular-nums">
                    {formatJalaliDateTime(confirmedBooking.start_at)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">مبلغ:</span>
                  <span className="text-primary tabular-nums">{formatToman(confirmedBooking.price)}</span>
                </div>
              </div>

              <div className="w-full flex flex-col gap-3 pt-2">
                <Link
                  to="/account"
                  className="btn-cta-gold w-full min-h-[48px] px-6 rounded-xl font-label text-label-lg flex items-center justify-center gap-2"
                >
                  مشاهده و پیگیری در حساب کاربری
                </Link>
                {telegramMessage && (
                <a
                  href={telegramMessage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg flex items-center justify-center gap-2 hover:border-primary"
                >
                  <PlatformLogo platform="telegram" size="sm" />
                  <span>ارسال پیام به تلگرام آرایشگر</span>
                </a>
                )}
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
                  className="w-full min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline-variant text-secondary font-label text-label-lg flex items-center justify-center hover:border-primary hover:text-primary"
                >
                  مسیریابی تا مغازه
                </button>
              </div>
            </div>
          </section>
        )}
      </main>
    </Layout>
  );
}
