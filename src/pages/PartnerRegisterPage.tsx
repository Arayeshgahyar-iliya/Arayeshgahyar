import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES, SHIRAZ_NEIGHBORHOODS } from '../data/mockData';

export default function PartnerRegisterPage() {
  const { addPartnerApplication } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitted, setSubmitted] = useState(false);

  // Step 1 fields
  const [salonName, setSalonName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [neighborhood, setNeighborhood] = useState(SHIRAZ_NEIGHBORHOODS[0]);
  const [address, setAddress] = useState('');

  // Step 2 fields
  const [telegramId, setTelegramId] = useState('');
  const [instagramId, setInstagramId] = useState('');

  // Step 3 files
  const [files, setFiles] = useState<Record<string, string>>({
    license: '',
    deed: '',
    nationalId: '',
    photos: '',
  });

  const handleFileChange = (key: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFiles((prev) => ({
      ...prev,
      [key]: fileList.length > 1 ? `${fileList.length} فایل انتخاب شد` : fileList[0].name,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addPartnerApplication({
      salonName: salonName.trim() || 'آرایشگاه جدید',
      ownerName: ownerName.trim() || 'مالک سالن',
      phone: phone.trim() || '09170000000',
      neighborhood,
      address: address.trim() || `شیراز، ${neighborhood}`,
      telegramId: telegramId.trim() || '@arayeshgahyar',
      instagramId: instagramId.trim() || '@arayeshgahyar',
      docsSummary:
        Object.values(files).filter(Boolean).join(' + ') || 'مدارک ارسالی آنلاین',
    });
    setSubmitted(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <Layout>
      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-14 flex flex-col gap-12">
        {/* Hero */}
        <section className="bg-surface-container-low border border-outline rounded-xl p-gutter-lg md:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex flex-col gap-4">
            <span className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-md">
              دوره راه‌اندازی شیراز
            </span>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-pearl">
              ثبت آرایشگاه در دوره اولیه رایگان است
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant max-w-prose">
              بدون هزینه عضویت اولیه، نوبت‌های خود را آنلاین مدیریت کنید، در نقشه شیراز دیده شوید و محصولات خود را در فروشگاه آرایشگاه‌یار عرضه نمایید.
            </p>
          </div>
          <SafeImage
            src={IMAGES.logo}
            alt="لوگوی آرایشگاه‌یار"
            className="w-20 h-20 md:w-24 md:h-24 rounded-full object-cover border-2 border-primary/50 shadow-[0_0_28px_rgba(25,230,230,0.2)] shrink-0"
          />
        </section>

        {/* Multi-Step Registration Form or Success State */}
        {!submitted ? (
          <section className="flex flex-col gap-gutter-lg">
            {/* Step Progress */}
            <div className="bg-surface-container-low border border-outline-variant rounded-lg p-gutter-md">
              <div className="grid grid-cols-3 gap-2 mb-2 text-center font-label text-label-sm sm:text-label-md">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={step >= 1 ? 'text-primary' : 'text-on-surface-variant'}
                >
                  ۱. مشخصات مرکز
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className={step >= 2 ? 'text-primary' : 'text-on-surface-variant'}
                >
                  ۲. راه‌های ارتباطی
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className={step >= 3 ? 'text-primary' : 'text-on-surface-variant'}
                >
                  ۳. بارگذاری مدارک
                </button>
              </div>
              <div className="h-2 rounded-full bg-surface-container overflow-hidden">
                <div
                  style={{ width: `${(step / 3) * 100}%` }}
                  className="h-full bg-gradient-to-l from-primary to-primary-deep rounded-full transition-all duration-300"
                />
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-lg"
            >
              {/* Step 1 */}
              {step === 1 && (
                <div className="flex flex-col gap-gutter-md">
                  <h2 className="font-title text-title-lg text-pearl">اطلاعات پایه آرایشگاه</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-salon" className="font-label text-label-md text-on-surface">
                        نام مرکز
                      </label>
                      <input
                        id="p-salon"
                        type="text"
                        required
                        placeholder="مثلاً باربرشاپ آریا"
                        value={salonName}
                        onChange={(e) => setSalonName(e.target.value)}
                        className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-owner" className="font-label text-label-md text-on-surface">
                        نام مدیر
                      </label>
                      <input
                        id="p-owner"
                        type="text"
                        required
                        placeholder="نام و نام خانوادگی"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-phone" className="font-label text-label-md text-on-surface">
                        شماره تماس
                      </label>
                      <input
                        id="p-phone"
                        type="tel"
                        required
                        dir="ltr"
                        placeholder="09170000000"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-city" className="font-label text-label-md text-on-surface">
                        شهر
                      </label>
                      <input
                        id="p-city"
                        type="text"
                        readOnly
                        value="شیراز"
                        className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-primary font-label text-body-md"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-nh" className="font-label text-label-md text-on-surface">
                        محله
                      </label>
                      <select
                        id="p-nh"
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        className="min-h-[48px] px-3 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      >
                        {SHIRAZ_NEIGHBORHOODS.map((nh) => (
                          <option key={nh} value={nh}>
                            {nh}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-on-surface">نوع مرکز</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          className="min-h-[48px] rounded-md bg-primary/15 border border-primary text-primary font-label text-label-md"
                        >
                          مردانه
                        </button>
                        <button
                          type="button"
                          disabled
                          className="min-h-[48px] rounded-md bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-not-allowed"
                        >
                          زنانه (به‌زودی)
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="p-addr" className="font-label text-label-md text-on-surface">
                      آدرس کامل
                    </label>
                    <input
                      id="p-addr"
                      type="text"
                      required
                      placeholder="خیابان، کوچه، پلاک"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="min-h-[48px] px-7 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center gap-2"
                    >
                      <span>مرحله بعد</span>
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        arrow_back
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2 */}
              {step === 2 && (
                <div className="flex flex-col gap-gutter-md">
                  <h2 className="font-title text-title-lg text-pearl">
                    راه‌های ارتباطی و دریافت نوبت
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-tg" className="font-label text-label-md text-on-surface">
                        آیدی تلگرام برای دریافت درخواست نوبت
                      </label>
                      <input
                        id="p-tg"
                        type="text"
                        required
                        dir="ltr"
                        placeholder="@AriaBarbershopShiraz"
                        value={telegramId}
                        onChange={(e) => setTelegramId(e.target.value)}
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-ig" className="font-label text-label-md text-on-surface">
                        آیدی اینستاگرام
                      </label>
                      <input
                        id="p-ig"
                        type="text"
                        dir="ltr"
                        placeholder="@aria_barbershop"
                        value={instagramId}
                        onChange={(e) => setInstagramId(e.target.value)}
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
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
                      <span>مرحله بعد: مدارک</span>
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        arrow_back
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3: Demo Document Upload */}
              {step === 3 && (
                <div className="flex flex-col gap-gutter-md">
                  <h2 className="font-title text-title-lg text-pearl">
                    بارگذاری مدارک اعتبارسنجی (نمایشی)
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    {[
                      {
                        key: 'license',
                        title: 'پروانه کسب معتبر',
                        sub: 'فایل را بکشید و رها کنید یا کلیک نمایید',
                        multiple: false,
                      },
                      {
                        key: 'deed',
                        title: 'اجاره‌نامه یا سند مالکیت',
                        sub: 'فایل را بکشید و رها کنید یا کلیک نمایید',
                        multiple: false,
                      },
                      {
                        key: 'nationalId',
                        title: 'کارت ملی صاحب مرکز',
                        sub: 'فایل را بکشید و رها کنید یا کلیک نمایید',
                        multiple: false,
                      },
                      {
                        key: 'photos',
                        title: 'عکس مغازه و محیط کار',
                        sub: 'حداقل ۲ تصویر از فضای داخلی و تابلو',
                        multiple: true,
                      },
                    ].map((doc) => (
                      <label
                        key={doc.key}
                        className={`cursor-pointer rounded-lg border-2 border-dashed p-6 flex flex-col items-center text-center gap-2 transition-colors ${
                          files[doc.key]
                            ? 'border-primary bg-primary/5'
                            : 'border-outline hover:border-primary bg-surface-container-low'
                        }`}
                      >
                        <span
                          className="material-symbols-outlined text-headline-md text-primary"
                          aria-hidden="true"
                        >
                          {files[doc.key] ? 'task_alt' : 'cloud_upload'}
                        </span>
                        <span className="font-title text-title-md text-pearl">{doc.title}</span>
                        <span className="font-label text-label-sm text-on-surface-variant">
                          {files[doc.key] ? files[doc.key] : doc.sub}
                        </span>
                        <input
                          type="file"
                          multiple={doc.multiple}
                          className="hidden"
                          onChange={(e) => handleFileChange(doc.key, e.target.files)}
                        />
                      </label>
                    ))}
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
                      type="submit"
                      className="min-h-[48px] px-8 rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center gap-2"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        check_circle
                      </span>
                      <span>ارسال درخواست ثبت آرایشگاه</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          </section>
        ) : (
          <section className="bg-surface-container border border-primary/50 rounded-xl p-10 text-center flex flex-col items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-primary/15 border border-primary flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                check_circle
              </span>
            </div>
            <h2 className="font-headline text-headline-md text-pearl">
              درخواست ثبت آرایشگاه شما دریافت شد
            </h2>
            <p className="font-body text-body-md text-on-surface-variant max-w-lg">
              تیم ارزیابی آرایشگاه‌یار مدارک شما را در کمتر از ۲۴ ساعت کاری بررسی کرده و نتیجه را از طریق تلگرام اطلاع‌رسانی می‌کند.
            </p>
            <Link
              to="/barber-panel"
              className="min-h-[48px] px-7 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
            >
              ورود به پیش‌نمایش پنل آرایشگر
            </Link>
          </section>
        )}

        {/* Step by Step to Verified Badge */}
        <section className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-4">
          <h2 className="font-title text-title-lg text-pearl">قدم‌به‌قدم تا نشان تأییدشده</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md text-body-md text-on-surface-variant">
            <div className="p-gutter-md rounded-lg bg-surface-container border border-outline-variant">
              <span className="text-primary font-label block mb-1">۱. تکمیل فرم و مدارک</span>
              ارسال مشخصات صنفی و تصاویر واقعی سالن
            </div>
            <div className="p-gutter-md rounded-lg bg-surface-container border border-outline-variant">
              <span className="text-primary font-label block mb-1">۲. بررسی تخصصی</span>
              راستی‌آزمایی مدارک و موقعیت مکانی در شیراز
            </div>
            <div className="p-gutter-md rounded-lg bg-surface-container border border-outline-variant">
              <span className="text-primary font-label block mb-1">۳. فعال‌سازی نشان</span>
              نمایش نشان تأییدشده و شروع دریافت نوبت
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
