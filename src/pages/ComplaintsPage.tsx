import React, { useState } from 'react';
import { Layout } from '../components/Layout';
import { PlatformLogo } from '../components/PlatformLogo';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES, toFaDigits } from '../data/mockData';

type MsgType = 'complaint' | 'review' | 'feedback';

export default function ComplaintsPage() {
  const { salons, complaints, addComplaint } = useApp();
  const [msgType, setMsgType] = useState<MsgType>('complaint');
  const [submitted, setSubmitted] = useState(false);
  const [trackingCode, setTrackingCode] = useState('AY-4829');
  const [copied, setCopied] = useState(false);

  // Complaint state
  const [cmpSalon, setCmpSalon] = useState('باربرشاپ آریا (معالی‌آباد)');
  const [cmpApptCode, setCmpApptCode] = useState('');
  const [cmpTopic, setCmpTopic] = useState('برخورد نامناسب');
  const [cmpDesc, setCmpDesc] = useState('');
  const [cmpFile, setCmpFile] = useState<string>('');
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

  // Feedback state
  const [fbSubject, setFbSubject] = useState('');
  const [fbBody, setFbBody] = useState('');
  const [fbContact, setFbContact] = useState('');

  // Tracking lookup
  const [lookupInput, setLookupInput] = useState('AY-4829');
  const [activeLookupCode, setActiveLookupCode] = useState('AY-4829');
  const [lookupStep, setLookupStep] = useState<number>(2);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = addComplaint({
      type: msgType,
      salonName:
        msgType === 'complaint'
          ? cmpSalon
          : msgType === 'review'
            ? revSalon
            : 'پیشنهاد کلی پلتفرم',
      topic:
        msgType === 'complaint'
          ? cmpTopic
          : msgType === 'review'
            ? `نظر با امتیاز ${toFaDigits(revStars)}`
            : fbSubject || 'پیشنهاد کاربر',
      description:
        msgType === 'complaint'
          ? cmpDesc || 'ثبت شده توسط کاربر'
          : msgType === 'review'
            ? revText || 'نظر ثبت‌شده توسط مشتری'
            : fbBody || 'پیشنهاد ثبت‌شده',
      senderName: cmpHideName ? 'کاربر ناشناس' : cmpName || 'کاربر سایت',
      senderPhone: cmpPhone || fbContact || '09170000000',
    });
    setTrackingCode(code);
    setLookupInput(code);
    setActiveLookupCode(code);
    setLookupStep(1);
    setSubmitted(true);
    setCopied(false);
  };

  const handleCopyCode = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(trackingCode).catch(() => {});
    }
    setCopied(true);
  };

  const handleLookup = () => {
    const clean = lookupInput.trim() || 'AY-4829';
    setActiveLookupCode(clean);
    const matched = complaints.find((c) => c.trackingCode === clean);
    if (matched) {
      setLookupStep(matched.status === 'resolved' ? 4 : matched.status === 'investigating' ? 2 : 1);
    } else if (clean === 'AY-4829') {
      setLookupStep(2);
    } else if (clean.length > 4) {
      setLookupStep(3);
    } else {
      setLookupStep(1);
    }
  };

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

        {/* 3 Large Message-Type Selection Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          <button
            type="button"
            onClick={() => {
              setMsgType('complaint');
              setSubmitted(false);
            }}
            className={`text-right bg-surface-container rounded-xl p-gutter-lg flex flex-col gap-3 transition-transform hover:-translate-y-1 ${
              msgType === 'complaint'
                ? 'border-2 border-primary'
                : 'border border-outline-variant hover:border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-headline-md text-primary" aria-hidden="true">
              report_problem
            </span>
            <h2 className="font-title text-title-lg text-pearl">ثبت شکایت از یک آرایشگاه یا فروشنده</h2>
          </button>

          <button
            type="button"
            onClick={() => {
              setMsgType('review');
              setSubmitted(false);
            }}
            className={`text-right bg-surface-container rounded-xl p-gutter-lg flex flex-col gap-3 transition-transform hover:-translate-y-1 ${
              msgType === 'review'
                ? 'border-2 border-primary'
                : 'border border-outline-variant hover:border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-headline-md text-primary" aria-hidden="true">
              star
            </span>
            <h2 className="font-title text-title-lg text-pearl">ثبت نظر و امتیاز</h2>
          </button>

          <button
            type="button"
            onClick={() => {
              setMsgType('feedback');
              setSubmitted(false);
            }}
            className={`text-right bg-surface-container rounded-xl p-gutter-lg flex flex-col gap-3 transition-transform hover:-translate-y-1 ${
              msgType === 'feedback'
                ? 'border-2 border-primary'
                : 'border border-outline-variant hover:border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-headline-md text-primary" aria-hidden="true">
              lightbulb
            </span>
            <h2 className="font-title text-title-lg text-pearl">انتقاد یا پیشنهاد درباره سایت</h2>
          </button>
        </section>

        {/* Dynamic Form Container or Success State */}
        {!submitted ? (
          <section className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg">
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
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cmp-code" className="font-label text-label-md text-on-surface">
                      کد پیگیری نوبت (برای شکایت از نوبت‌ها)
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
                    value={cmpDesc}
                    onChange={(e) => setCmpDesc(e.target.value)}
                    className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>

                <label className="cursor-pointer rounded-lg border border-dashed border-outline bg-surface-container-low p-4 flex items-center justify-center gap-2 text-on-surface-variant hover:border-primary">
                  <span className="material-symbols-outlined text-primary" aria-hidden="true">
                    add_photo_alternate
                  </span>
                  <span className="font-label text-label-md">
                    {cmpFile ? `فایل انتخاب‌شده: ${cmpFile}` : 'پیوست عکس (اختیاری و نمایشی)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setCmpFile(e.target.files?.[0]?.name || '')}
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                  <input
                    type="text"
                    required
                    placeholder="نام شما"
                    value={cmpName}
                    onChange={(e) => setCmpName(e.target.value)}
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="شماره تماس"
                    dir="ltr"
                    value={cmpPhone}
                    onChange={(e) => setCmpPhone(e.target.value)}
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="آیدی تلگرام"
                    dir="ltr"
                    value={cmpTelegram}
                    onChange={(e) => setCmpTelegram(e.target.value)}
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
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
                      قوانین و حریم خصوصی را می‌پذیرم
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="self-start min-h-[48px] px-8 rounded-full bg-primary text-on-primary font-label text-label-lg"
                >
                  ثبت شکایت
                </button>
              </form>
            )}

            {msgType === 'review' && (
              <form onSubmit={handleFormSubmit} className="flex flex-col gap-gutter-md">
                <h3 className="font-title text-title-lg text-pearl">ثبت نظر و امتیاز</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <select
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
                  <input
                    type="text"
                    required
                    placeholder="کد پیگیری نوبت (اجباری)"
                    dir="ltr"
                    value={revCode}
                    onChange={(e) => setRevCode(e.target.value)}
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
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
                <textarea
                  rows={3}
                  required
                  placeholder="متن نظر شما..."
                  value={revText}
                  onChange={(e) => setRevText(e.target.value)}
                  className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <p className="font-label text-label-sm text-primary">
                  فقط مشتریانی که از طریق آرایشگاه‌یار نوبت گرفته‌اند می‌توانند نظر ثبت کنند.
                </p>
                <button
                  type="submit"
                  className="self-start min-h-[48px] px-8 rounded-full bg-primary text-on-primary font-label text-label-lg"
                >
                  ثبت نظر
                </button>
              </form>
            )}

            {msgType === 'feedback' && (
              <form onSubmit={handleFormSubmit} className="flex flex-col gap-gutter-md">
                <h3 className="font-title text-title-lg text-pearl">انتقاد یا پیشنهاد درباره سایت</h3>
                <input
                  type="text"
                  required
                  placeholder="موضوع"
                  value={fbSubject}
                  onChange={(e) => setFbSubject(e.target.value)}
                  className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <textarea
                  rows={3}
                  required
                  placeholder="متن پیام..."
                  value={fbBody}
                  onChange={(e) => setFbBody(e.target.value)}
                  className="p-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="راه ارتباطی (اختیاری)"
                  value={fbContact}
                  onChange={(e) => setFbContact(e.target.value)}
                  className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <button
                  type="submit"
                  className="self-start min-h-[48px] px-8 rounded-full bg-primary text-on-primary font-label text-label-lg"
                >
                  ارسال پیشنهاد
                </button>
              </form>
            )}
          </section>
        ) : (
          <section className="bg-surface-container border border-primary/50 rounded-xl p-8 text-center flex flex-col items-center gap-4">
            <span className="material-symbols-outlined text-display-lg text-primary" aria-hidden="true">
              check_circle
            </span>
            <h2 className="font-headline text-headline-md text-pearl">پیام شما ثبت شد</h2>
            <div
              className="px-6 py-3 rounded-lg bg-surface-container-low border border-outline font-title text-title-lg text-primary tabular-nums"
              dir="ltr"
            >
              {trackingCode}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleCopyCode}
                className="min-h-[44px] px-6 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-md"
              >
                {copied ? 'کد پیگیری کپی شد' : 'کپی کد پیگیری'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setTrackingCode('AY-4829');
                }}
                className="min-h-[44px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
              >
                ثبت پیام جدید
              </button>
            </div>
          </section>
        )}

        {/* Tracking by Code Box */}
        <section className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-title text-title-lg text-pearl">پیگیری با کد</h2>
            <span className="font-label text-label-sm text-primary" dir="ltr">
              {activeLookupCode}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              dir="ltr"
              placeholder="کد پیگیری را وارد کنید"
              className="flex-1 min-h-[48px] px-3.5 text-right bg-surface-container border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={handleLookup}
              className="min-h-[48px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg shrink-0"
            >
              مشاهده وضعیت
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-center font-label text-label-md">
            {[
              { step: 1, label: '۱. ثبت‌شده' },
              { step: 2, label: '۲. در حال بررسی' },
              { step: 3, label: '۳. پاسخ آرایشگاه' },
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
                href="https://t.me/arayeshgahyar"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-full bg-surface-container border border-outline text-label-sm text-primary inline-flex items-center gap-1.5 hover:border-primary"
              >
                <PlatformLogo platform="telegram" size="xs" />
                <span>تلگرام</span>
              </a>
              <a
                href="mailto:arayeshgahyar@gmail.com"
                className="px-3 py-1.5 rounded-full bg-surface-container border border-outline text-label-sm text-primary inline-flex items-center gap-1.5 hover:border-primary"
              >
                <PlatformLogo platform="email" size="xs" />
                <span>ایمیل</span>
              </a>
              <a
                href="https://t.me/ArayeshgahyarStoreBot"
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
      </main>
    </Layout>
  );
}
