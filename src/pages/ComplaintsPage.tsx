import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES, toFaDigits } from '../data/mockData';
import {
  apiFetch,
  formatJalaliDateTime,
  type BotProtectionPayload,
  type ComplaintTrackResult,
} from '../lib/api';

type MsgType = 'complaint' | 'review' | 'feedback';
type PageMode = 'submit' | 'track';

export default function ComplaintsPage() {
  const { salons, authUser, siteSettings, openLegalModal } = useApp();
  const [pageMode, setPageMode] = useState<PageMode>('submit');
  const [msgType, setMsgType] = useState<MsgType>('complaint');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);
  const [trackingCode, setTrackingCode] = useState('');
  const [copied, setCopied] = useState(false);

  // Complaint state
  const [cmpSalon, setCmpSalon] = useState('باربرشاپ آریا (معالی‌آباد)');
  const [cmpApptCode, setCmpApptCode] = useState('');
  const [cmpTopic, setCmpTopic] = useState('برخورد نامناسب');
  const [cmpDesc, setCmpDesc] = useState('');
  const [cmpName, setCmpName] = useState('');
  const [cmpPhone, setCmpPhone] = useState('');
  const [cmpTelegram, setCmpTelegram] = useState('');
  const [cmpHideName, setCmpHideName] = useState(false);
  const [cmpAcceptRules, setCmpAcceptRules] = useState(true);

  // Review state
  const [revSalon, setRevSalon] = useState('باربرشاپ آریا');
  const [revCode, setRevCode] = useState('');
  const [revStars, setRevStars] = useState(5);
  const [revText, setRevText] = useState('');
  const [revName, setRevName] = useState('');
  const [revPhone, setRevPhone] = useState('');

  // Feedback state
  const [fbSubject, setFbSubject] = useState('');
  const [fbBody, setFbBody] = useState('');
  const [fbName, setFbName] = useState('');
  const [fbPhone, setFbPhone] = useState('');

  // Tracking lookup
  const [lookupInput, setLookupInput] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<ComplaintTrackResult | null>(null);

  useEffect(() => {
    if (authUser) {
      setCmpName((p) => p || authUser.full_name || '');
      setCmpPhone((p) => p || authUser.phone || '');
      setRevName((p) => p || authUser.full_name || '');
      setRevPhone((p) => p || authUser.phone || '');
      setFbName((p) => p || authUser.full_name || '');
      setFbPhone((p) => p || authUser.phone || '');
    }
  }, [authUser]);

  useEffect(() => {
    if (salons.length > 0) {
      setCmpSalon((p) => p || `${salons[0].name} (${salons[0].neighborhood})`);
      setRevSalon((p) => p || salons[0].name);
    }
  }, [salons]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const payload =
        msgType === 'complaint'
          ? {
              type: 'complaint',
              salonName: cmpSalon,
              appointmentCode: cmpApptCode.trim() || undefined,
              topic: cmpTopic,
              description: cmpTelegram.trim()
                ? `${cmpDesc.trim()} | تلگرام: ${cmpTelegram.trim()}`
                : cmpDesc.trim(),
              senderName: cmpHideName ? 'کاربر ناشناس' : cmpName.trim() || 'کاربر سایت',
              senderPhone: cmpPhone.trim(),
              hideName: cmpHideName,
            }
          : msgType === 'review'
            ? {
                type: 'review',
                salonName: revSalon,
                appointmentCode: revCode.trim() || undefined,
                topic: `نظر و امتیاز (${toFaDigits(revStars)} از ۵)`,
                description: revText.trim(),
                senderName: revName.trim() || 'مشتری سایت',
                senderPhone: revPhone.trim(),
                hideName: false,
              }
            : {
                type: 'feedback',
                salonName: 'پیشنهاد درباره سایت',
                topic: fbSubject.trim(),
                description: fbBody.trim(),
                senderName: fbName.trim() || 'کاربر سایت',
                senderPhone: fbPhone.trim(),
                hideName: false,
              };

      const res = await apiFetch<{ id: string; trackingCode: string; status: string }>(
        '/api/v1/complaints',
        {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            ...botPayload,
          }),
        }
      );

      setTrackingCode(res.trackingCode);
      setLookupInput(res.trackingCode);
      setLookupPhone(payload.senderPhone);
      setSubmitted(true);
      setBotResetKey((k) => k + 1);
      setCopied(false);

      // Immediately fetch tracking record using both tracking code and registered phone
      try {
        const qs = new URLSearchParams({
          code: res.trackingCode,
          phone: payload.senderPhone,
        });
        const tr = await apiFetch<ComplaintTrackResult>(
          `/api/v1/complaints/track?${qs.toString()}`
        );
        setTrackResult(tr);
      } catch {
        // Ignore auto-lookup failure
      }
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setFormError(err instanceof Error ? err.message : 'ثبت پیام ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = () => {
    if (navigator.clipboard && trackingCode) {
      navigator.clipboard.writeText(trackingCode).catch(() => {});
    }
    setCopied(true);
  };

  const handleLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = lookupInput.trim().toUpperCase();
    const phone = lookupPhone.trim();
    if (!clean || !/^09\d{9}$/.test(phone)) {
      setLookupError('برای حفظ محرمانگی، وارد کردن کد پیگیری و شماره تماس ۱۱ رقمی ثبت‌شده الزامی است.');
      return;
    }
    setLookupError(null);
    setLookupLoading(true);
    try {
      const qs = new URLSearchParams({ code: clean, phone });
      const res = await apiFetch<ComplaintTrackResult>(`/api/v1/complaints/track?${qs.toString()}`);
      setTrackResult(res);
    } catch (err) {
      setTrackResult(null);
      setLookupError(err instanceof Error ? err.message : 'گزارشی با این مشخصات یافت نشد.');
    } finally {
      setLookupLoading(false);
    }
  };

  const lookupStep = trackResult
    ? trackResult.complaint.status === 'resolved'
      ? 4
      : trackResult.complaint.status === 'investigating'
        ? 2
        : 1
    : 0;

  return (
    <Layout>
      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-14 flex flex-col gap-12">
        {/* Hero + Glass Trust Note */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-3 max-w-2xl">
            <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-pearl">
              صدای شما، بخش مهم آرایشگاه‌یار است
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant text-balance">
              شکایت، نظر یا پیشنهادی دارید؟ اینجا ثبت کنید تا بررسی شود.
            </p>
          </div>
          <div className="bg-surface-container/80 backdrop-blur-md border border-primary/40 rounded-lg p-gutter-md max-w-xs flex items-center gap-3">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-11 h-11 rounded-full object-cover border border-primary/50 shrink-0"
            />
            <p className="font-label text-label-md text-pearl">
              شکایات و نظرات با احترام و بی‌طرفانه بررسی می‌شوند.
            </p>
          </div>
        </section>

        {/* Top Page Mode Switch: Submit vs Track */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-surface-container border border-outline-variant">
            <button
              type="button"
              onClick={() => setPageMode('submit')}
              className={`flex-1 min-h-[46px] px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                pageMode === 'submit'
                  ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                edit_note
              </span>
              <span>ثبت شکایت، نظر یا پیشنهاد جدید</span>
            </button>
            <button
              type="button"
              onClick={() => setPageMode('track')}
              className={`flex-1 min-h-[46px] px-4 rounded-xl font-label text-label-md inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                pageMode === 'track'
                  ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.2)]'
                  : 'text-on-surface-variant hover:text-pearl'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                manage_search
              </span>
              <span>پیگیری وضعیت پرونده و روند رسیدگی</span>
            </button>
          </div>
          <p className="font-label text-label-sm text-on-surface-variant">
            برای ثبت پیام جدید نوع درخواست را در همین صفحه انتخاب کنید؛ اگر قبلاً پیامی فرستاده‌اید و کد پیگیری دارید، وارد بخش «پیگیری وضعیت پرونده» شوید.
          </p>
        </section>

        {pageMode === 'submit' && (
          <>
            {/* 3 Message-Type Selection Cards */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <button
                type="button"
                onClick={() => {
                  setMsgType('complaint');
                  setSubmitted(false);
                  setFormError(null);
                  setBotResetKey((k) => k + 1);
                }}
                className={`text-right bg-surface-container rounded-xl p-gutter-md flex items-center gap-3 transition-transform hover:-translate-y-0.5 ${
                  msgType === 'complaint'
                    ? 'border-2 border-primary'
                    : 'border border-outline-variant hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-headline-md text-primary shrink-0" aria-hidden="true">
                  report_problem
                </span>
                <div>
                  <h2 className="font-title text-title-md text-pearl">ثبت شکایت از سالن یا فروشگاه</h2>
                  <p className="font-body text-body-sm text-on-surface-variant">بررسی تخلف تعرفه، تأخیر یا مشکل سفارش</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMsgType('review');
                  setSubmitted(false);
                  setFormError(null);
                  setBotResetKey((k) => k + 1);
                }}
                className={`text-right bg-surface-container rounded-xl p-gutter-md flex items-center gap-3 transition-transform hover:-translate-y-0.5 ${
                  msgType === 'review'
                    ? 'border-2 border-primary'
                    : 'border border-outline-variant hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-headline-md text-primary shrink-0" aria-hidden="true">
                  star
                </span>
                <div>
                  <h2 className="font-title text-title-md text-pearl">ثبت نظر و امتیاز مشتری</h2>
                  <p className="font-body text-body-sm text-on-surface-variant">ثبت تجربه واقعی با کد نوبت</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMsgType('feedback');
                  setSubmitted(false);
                  setFormError(null);
                  setBotResetKey((k) => k + 1);
                }}
                className={`text-right bg-surface-container rounded-xl p-gutter-md flex items-center gap-3 transition-transform hover:-translate-y-0.5 ${
                  msgType === 'feedback'
                    ? 'border-2 border-primary'
                    : 'border border-outline-variant hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-headline-md text-primary shrink-0" aria-hidden="true">
                  lightbulb
                </span>
                <div>
                  <h2 className="font-title text-title-md text-pearl">انتقاد یا پیشنهاد درباره سایت</h2>
                  <p className="font-body text-body-sm text-on-surface-variant">پیشنهاد برای بهتر شدن امکانات سایت</p>
                </div>
              </button>
            </section>

        {/* Dynamic Form Container or Success State */}
        {!submitted ? (
          <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg">
            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-error/15 border border-error/40 text-error font-label text-label-md">
                {formError}
              </div>
            )}

            {msgType === 'complaint' && (
              <form onSubmit={handleFormSubmit} className="flex flex-col gap-gutter-md">
                <h3 className="font-title text-title-lg text-pearl">فرم ثبت شکایت</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-salon" className="font-label text-label-md text-on-surface">
                      آرایشگاه یا فروشنده
                    </label>
                    <select
                      id="cmp-salon"
                      value={cmpSalon}
                      onChange={(e) => setCmpSalon(e.target.value)}
                      className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    >
                      {salons.map((s) => (
                        <option key={s.id} value={`${s.name} (${s.neighborhood})`}>
                          {s.name} ({s.neighborhood})
                        </option>
                      ))}
                      <option value="فروشگاه / انبار مرکزی آرایشگاه‌یار">
                        فروشگاه / انبار مرکزی آرایشگاه‌یار
                      </option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-code" className="font-label text-label-md text-on-surface">
                      کد پیگیری نوبت یا سفارش (اختیاری)
                    </label>
                    <input
                      id="cmp-code"
                      type="text"
                      dir="ltr"
                      placeholder="مثلاً AY-1042"
                      value={cmpApptCode}
                      onChange={(e) => setCmpApptCode(e.target.value)}
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      اگر کد نوبت یا سفارش را دارید بنویسید تا بررسی سریع‌تر انجام شود.
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor="cmp-topic" className="font-label text-label-md text-on-surface">
                      موضوع شکایت
                    </label>
                    <select
                      id="cmp-topic"
                      value={cmpTopic}
                      onChange={(e) => setCmpTopic(e.target.value)}
                      className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    >
                      <option>برخورد نامناسب</option>
                      <option>قیمت متفاوت با سایت</option>
                      <option>مشکل بهداشتی</option>
                      <option>تأخیر یا لغو نوبت</option>
                      <option>مشکل کالا یا سفارش</option>
                      <option>سایر</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cmp-desc" className="font-label text-label-md text-on-surface">
                    توضیح کامل
                  </label>
                  <textarea
                    id="cmp-desc"
                    rows={3}
                    required
                    minLength={4}
                    placeholder="جزئیات اتفاق یا مشکل را به‌طور خلاصه و واضح بنویسید..."
                    value={cmpDesc}
                    onChange={(e) => setCmpDesc(e.target.value)}
                    className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                  <span className="font-label text-label-sm text-on-surface-variant">
                    زمان مراجعه یا جزئیات سفارش را ذکر کنید تا دقیق‌تر بررسی شود.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-name" className="font-label text-label-md text-on-surface">
                      نام شما
                    </label>
                    <input
                      id="cmp-name"
                      type="text"
                      required
                      placeholder="نام و نام خانوادگی"
                      value={cmpName}
                      onChange={(e) => setCmpName(e.target.value)}
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل
                    </label>
                    <input
                      id="cmp-phone"
                      type="tel"
                      required
                      placeholder="09170000000"
                      dir="ltr"
                      value={cmpPhone}
                      onChange={(e) => setCmpPhone(e.target.value)}
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      برای پیگیری نتیجه پرونده با ۱۱ رقم و شروع با ۰۹ وارد کنید.
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-telegram" className="font-label text-label-md text-on-surface">
                      آیدی تلگرام (اختیاری)
                    </label>
                    <input
                      id="cmp-telegram"
                      type="text"
                      placeholder="@username"
                      dir="ltr"
                      value={cmpTelegram}
                      onChange={(e) => setCmpTelegram(e.target.value)}
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      در صورت تمایل به پاسخ‌گویی در تلگرام بنویسید.
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cmpHideName}
                      onChange={(e) => setCmpHideName(e.target.checked)}
                      className="w-4 h-4 rounded border-outline bg-surface-container-low text-primary accent-[#19e6e6]"
                    />
                    <span className="font-body text-body-md text-on-surface-variant">
                      نام من برای آرایشگاه نمایش داده نشود
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={cmpAcceptRules}
                      onChange={(e) => setCmpAcceptRules(e.target.checked)}
                      className="w-4 h-4 rounded border-outline bg-surface-container-low text-primary accent-[#19e6e6]"
                    />
                    <span className="font-body text-body-md text-on-surface-variant">
                      <button
                        type="button"
                        onClick={() => openLegalModal('privacy')}
                        className="text-primary hover:underline"
                      >
                        قوانین و حریم خصوصی
                      </button>{' '}
                      را می‌پذیرم
                    </span>
                  </label>
                </div>

                <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />

                <button
                  type="submit"
                  disabled={submitting}
                  className="self-start min-h-[48px] px-8 rounded-full bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
                >
                  {submitting ? 'در حال ثبت...' : 'ثبت شکایت'}
                </button>
              </form>
            )}

            {msgType === 'review' && (
              <form onSubmit={handleFormSubmit} className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="font-title text-title-lg text-pearl">ثبت نظر و امتیاز</h3>
                  <Link to="/account" className="font-label text-label-sm text-primary hover:underline">
                    ثبت نظر مستقیم روی نوبت‌های انجام‌شده در حساب من
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rev-salon" className="font-label text-label-md text-on-surface">
                      نام آرایشگاه
                    </label>
                    <select
                      id="rev-salon"
                      value={revSalon}
                      onChange={(e) => setRevSalon(e.target.value)}
                      className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    >
                      {salons.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rev-code" className="font-label text-label-md text-on-surface">
                      کد پیگیری نوبت
                    </label>
                    <input
                      id="rev-code"
                      type="text"
                      required
                      placeholder="مثلاً AY-1042"
                      dir="ltr"
                      value={revCode}
                      onChange={(e) => setRevCode(e.target.value)}
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      کد نوبت را از بخش «حساب من» یا پیامک رزرو وارد کنید.
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rev-name" className="font-label text-label-md text-on-surface">
                      نام شما
                    </label>
                    <input
                      id="rev-name"
                      type="text"
                      required
                      placeholder="نام و نام خانوادگی"
                      value={revName}
                      onChange={(e) => setRevName(e.target.value)}
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rev-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل
                    </label>
                    <input
                      id="rev-phone"
                      type="tel"
                      required
                      dir="ltr"
                      placeholder="09170000000"
                      value={revPhone}
                      onChange={(e) => setRevPhone(e.target.value)}
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      شماره‌ای که هنگام رزرو ثبت کرده‌اید (۱۱ رقم با ۰۹).
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-label text-label-md text-on-surface">امتیاز شما:</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRevStars(star)}
                        aria-label={`امتیاز ${toFaDigits(star)} ستاره`}
                        className={`p-1 rounded transition-colors ${
                          star <= revStars ? 'text-primary' : 'text-on-surface-variant/30'
                        }`}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          star
                        </span>
                      </button>
                    ))}
                  </div>
                  <span className="font-label text-label-sm text-primary tabular-nums">
                    ({toFaDigits(revStars)} از ۵)
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="rev-text" className="font-label text-label-md text-on-surface">
                    متن نظر
                  </label>
                  <textarea
                    id="rev-text"
                    rows={3}
                    required
                    minLength={4}
                    placeholder="تجربه خود از برخورد، بهداشت و کیفیت کار را بنویسید..."
                    value={revText}
                    onChange={(e) => setRevText(e.target.value)}
                    className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>
                <p className="font-label text-label-sm text-primary">
                  فقط مشتریانی که از طریق آرایشگاه‌یار نوبت گرفته‌اند می‌توانند نظر تأییدشده ثبت کنند.
                </p>
                <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={submitting}
                  className="self-start min-h-[48px] px-8 rounded-full bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
                >
                  {submitting ? 'در حال ثبت...' : 'ثبت نظر'}
                </button>
              </form>
            )}

            {msgType === 'feedback' && (
              <form onSubmit={handleFormSubmit} className="flex flex-col gap-gutter-md">
                <h3 className="font-title text-title-lg text-pearl">انتقاد یا پیشنهاد درباره سایت</h3>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="fb-subject" className="font-label text-label-md text-on-surface">
                    موضوع پیام
                  </label>
                  <input
                    id="fb-subject"
                    type="text"
                    required
                    placeholder="مثلاً پیشنهاد برای بخش جست‌وجوی سالن‌ها"
                    value={fbSubject}
                    onChange={(e) => setFbSubject(e.target.value)}
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="fb-body" className="font-label text-label-md text-on-surface">
                    متن پیام
                  </label>
                  <textarea
                    id="fb-body"
                    rows={3}
                    required
                    minLength={4}
                    placeholder="نظر یا پیشنهاد خود را بنویسید..."
                    value={fbBody}
                    onChange={(e) => setFbBody(e.target.value)}
                    className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="fb-name" className="font-label text-label-md text-on-surface">
                      نام شما
                    </label>
                    <input
                      id="fb-name"
                      type="text"
                      required
                      placeholder="نام و نام خانوادگی"
                      value={fbName}
                      onChange={(e) => setFbName(e.target.value)}
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="fb-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل
                    </label>
                    <input
                      id="fb-phone"
                      type="tel"
                      required
                      dir="ltr"
                      placeholder="09170000000"
                      value={fbPhone}
                      onChange={(e) => setFbPhone(e.target.value)}
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      برای پیگیری یا پاسخ به پیشنهاد شما (۱۱ رقم با ۰۹).
                    </span>
                  </div>
                </div>
                <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={submitting}
                  className="self-start min-h-[48px] px-8 rounded-xl bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
                >
                  {submitting ? 'در حال ارسال...' : 'ارسال پیشنهاد به پشتیبانی'}
                </button>
              </form>
            )}
          </section>
        ) : (
          <section className="bg-surface-container border border-primary/50 rounded-xl p-8 text-center flex flex-col items-center gap-4">
            <span className="material-symbols-outlined text-display-lg text-primary" aria-hidden="true">
              check_circle
            </span>
            <h2 className="font-headline text-headline-md text-pearl">پیام شما با موفقیت در سامانه ثبت شد</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              کد پیگیری زیر را نگه دارید تا در هر زمان بتوانید وضعیت پاسخ را بررسی کنید:
            </p>
            <div
              className="px-6 py-3 rounded-xl bg-surface-container-low border border-outline font-title text-title-lg text-primary tabular-nums"
              dir="ltr"
            >
              {trackingCode}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleCopyCode}
                className="min-h-[44px] px-5 rounded-xl bg-primary/15 border border-primary/50 text-primary font-label text-label-md"
              >
                {copied ? 'کد پیگیری کپی شد' : 'کپی کد پیگیری'}
              </button>
              <button
                type="button"
                onClick={() => setPageMode('track')}
                className="min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md"
              >
                مشاهده وضعیت همین پرونده
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setTrackingCode('');
                }}
                className="min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                ثبت پیام جدید
              </button>
            </div>
          </section>
        )}
          </>
        )}

        {/* Tracking by Code & Process (shown in Track tab) */}
        {pageMode === 'track' && (
        <>
        <section className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="font-title text-title-lg text-pearl">پیگیری وضعیت پرونده با کد پیگیری</h2>
              <p className="font-label text-label-sm text-on-surface-variant mt-0.5">
                برای حفظ محرمانگی، کد پرونده را همراه با شماره تماس ثبت‌شده وارد کنید.
              </p>
            </div>
            {trackResult && (
              <span className="font-label text-label-sm text-primary" dir="ltr">
                {trackResult.complaint.tracking_code}
              </span>
            )}
          </div>
          <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
            <div className="sm:col-span-5 flex flex-col gap-1">
              <label htmlFor="track-code" className="font-label text-label-sm text-on-surface">
                کد پیگیری پرونده
              </label>
              <input
                id="track-code"
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                dir="ltr"
                placeholder="مثلاً AY-4829"
                className="min-h-[48px] px-3.5 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
              />
              <span className="font-label text-label-sm text-on-surface-variant">
                کدی که پس از ثبت شکایت دریافت کردید.
              </span>
            </div>
            <div className="sm:col-span-4 flex flex-col gap-1">
              <label htmlFor="track-phone" className="font-label text-label-sm text-on-surface">
                شماره موبایل ثبت‌شده
              </label>
              <input
                id="track-phone"
                type="tel"
                required
                value={lookupPhone}
                onChange={(e) => setLookupPhone(e.target.value)}
                dir="ltr"
                placeholder="09170000000"
                className="min-h-[48px] px-3.5 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none tabular-nums"
              />
              <span className="font-label text-label-sm text-on-surface-variant">
                همان شماره ۱۱ رقمی ثبت‌شده در فرم (با ۰۹).
              </span>
            </div>
            <button
              type="submit"
              disabled={lookupLoading}
              className="sm:col-span-3 sm:mt-6 min-h-[48px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
            >
              {lookupLoading ? 'در حال جست‌وجو...' : 'مشاهده وضعیت'}
            </button>
          </form>

          {lookupError && (
            <div className="p-3 rounded-md bg-error/15 border border-error/40 text-error font-label text-label-sm">
              {lookupError}
            </div>
          )}

          {trackResult && (
            <div className="flex flex-col gap-4 pt-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-label text-label-md">
                {[
                  { step: 1, label: '۱. ثبت‌شده' },
                  { step: 2, label: '۲. در حال بررسی' },
                  { step: 3, label: '۳. پاسخ‌دهی' },
                  { step: 4, label: '۴. نتیجه نهایی' },
                ].map((item) => {
                  const active = item.step <= lookupStep;
                  return (
                    <div
                      key={item.step}
                      className={`p-3 rounded-md border ${
                        active
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-surface-container border-outline-variant text-on-surface-variant'
                      }`}
                    >
                      {item.label}
                    </div>
                  );
                })}
              </div>

              <div className="bg-surface-container border border-outline-variant rounded-lg p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-title text-title-md text-pearl">
                    {trackResult.complaint.salon_name} — {trackResult.complaint.topic}
                  </span>
                  <span className="font-label text-label-sm text-on-surface-variant">
                    ثبت در: {formatJalaliDateTime(trackResult.complaint.created_at)}
                  </span>
                </div>
                {trackResult.complaint.admin_reply && (
                  <p className="font-body text-body-md text-primary bg-primary/10 border border-primary/30 rounded p-3">
                    پاسخ پشتیبانی: {trackResult.complaint.admin_reply}
                  </p>
                )}
                {trackResult.events.length > 0 && (
                  <div className="border-t border-outline-variant pt-2 flex flex-col gap-1.5">
                    {trackResult.events.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between text-label-sm text-on-surface-variant">
                        <span>• {ev.note}</span>
                        <span className="tabular-nums">{formatJalaliDateTime(ev.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Handling Process & Our Commitment */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
          <div className="lg:col-span-7 bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
            <h2 className="font-title text-title-lg text-pearl">روند رسیدگی</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-body-md text-on-surface-variant">
              <div className="p-3 rounded-md bg-surface-container-low">
                <span className="text-primary font-label block">۱. ثبت پیام</span>دریافت کد پیگیری
              </div>
              <div className="p-3 rounded-md bg-surface-container-low">
                <span className="text-primary font-label block">۲. بررسی تیم</span>راستی‌آزمایی بی‌طرفانه
              </div>
              <div className="p-3 rounded-md bg-surface-container-low">
                <span className="text-primary font-label block">۳. پاسخ آرایشگاه</span>استعلام از مرکز
              </div>
              <div className="p-3 rounded-md bg-surface-container-low">
                <span className="text-primary font-label block">۴. اعلام نتیجه</span>ثبت نتیجه نهایی
              </div>
            </div>
          </div>
          <div className="lg:col-span-5 bg-surface-container-low border border-primary/40 rounded-xl p-gutter-lg flex flex-col justify-between gap-3">
            <h2 className="font-title text-title-lg text-pearl">تعهد ما</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              بررسی بی‌طرفانه، حفظ محرمانگی اطلاعات شما و اینکه پرداخت پول هرگز باعث حذف یا تغییر نظر و شکایت واقعی نمی‌شود.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <a
                href={siteSettings.supportTelegram}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-full bg-surface-container border border-outline text-label-sm text-primary inline-flex items-center gap-1.5 hover:border-primary"
              >
                <PlatformLogo platform="telegram" size="xs" />
                <span>تلگرام</span>
              </a>
              <a
                href={siteSettings.storeBotHandle}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-full bg-surface-container border border-outline text-label-sm text-primary inline-flex items-center gap-1.5 hover:border-primary"
              >
                <PlatformLogo platform="telegram" size="xs" />
                <span>ربات تلگرام</span>
              </a>
            </div>
          </div>
        </section>
        </>
        )}
      </main>
    </Layout>
  );
}
