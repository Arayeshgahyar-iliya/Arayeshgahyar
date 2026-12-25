import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';
import { apiFetch, apiUploadFormData, type BotProtectionPayload } from '../lib/api';
import { resolveSiteLogo } from '../lib/telegram';

type DocKey = 'license' | 'deed' | 'national_id' | 'salon_photo';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_BYTES = 5 * 1024 * 1024;

export default function PartnerRegisterPage() {
  const { authUser, featureFlags, neighborhoods, neighborhoodOptions, siteSettings } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submittedAppId, setSubmittedAppId] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);

  // Step 1 fields
  const [salonName, setSalonName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [neighborhood, setNeighborhood] = useState(neighborhoodOptions[0] || 'معالی‌آباد');
  const [customNeighborhood, setCustomNeighborhood] = useState('');
  const [genderTarget, setGenderTarget] = useState<'men' | 'women'>('men');
  const [address, setAddress] = useState('');

  useEffect(() => {
    if (neighborhoodOptions.length > 0 && neighborhood !== '__custom__' && !neighborhoodOptions.includes(neighborhood)) {
      setNeighborhood(neighborhoodOptions[0]);
    }
  }, [neighborhoodOptions, neighborhood]);

  useEffect(() => {
    if (!featureFlags.women_section && genderTarget === 'women') {
      setGenderTarget('men');
    }
  }, [featureFlags.women_section, genderTarget]);

  // Step 2 fields
  const [telegramId, setTelegramId] = useState('');
  const [instagramId, setInstagramId] = useState('');

  // Step 3 real File arrays
  const [selectedFiles, setSelectedFiles] = useState<Record<DocKey, File[]>>({
    license: [],
    deed: [],
    national_id: [],
    salon_photo: [],
  });

  useEffect(() => {
    if (authUser) {
      setOwnerName((prev) => prev || authUser.full_name || '');
      setPhone((prev) => prev || authUser.phone || '');
    }
  }, [authUser]);

  const handleFileChange = (key: DocKey, fileList: FileList | null) => {
    setErrorMsg(null);
    if (!fileList || fileList.length === 0) return;
    const valid: File[] = [];
    for (const file of Array.from(fileList)) {
      if (!ALLOWED_TYPES.has(file.type)) {
        setErrorMsg('فقط فایل‌های JPG، PNG، WebP و PDF مجاز هستند.');
        return;
      }
      if (file.size <= 0 || file.size > MAX_BYTES) {
        setErrorMsg(`حجم فایل «${file.name}» باید حداکثر ۵ مگابایت باشد.`);
        return;
      }
      valid.push(file);
    }
    setSelectedFiles((prev) => ({ ...prev, [key]: valid }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const resolvedNeighborhood =
      neighborhood === '__custom__' ? customNeighborhood.trim() : neighborhood.trim();

    if (
      salonName.trim().length < 2 ||
      ownerName.trim().length < 2 ||
      !address.trim() ||
      resolvedNeighborhood.length < 2
    ) {
      setErrorMsg('لطفاً مشخصات پایه، نام محله و نشانی آرایشگاه را به‌درستی تکمیل کنید.');
      setStep(1);
      return;
    }

    const totalFiles = Object.values(selectedFiles).reduce((sum, list) => sum + list.length, 0);
    const docsSummary =
      Object.entries(selectedFiles)
        .filter(([, list]) => list.length > 0)
        .map(([k, list]) => `${k}: ${list.map((f) => f.name).join(', ')}`)
        .join(' | ') || 'ارسال بدون پیوست';

    setSubmitting(true);
    try {
      setUploadStatus('در حال ثبت درخواست در سرور...');
      const appRes = await apiFetch<{ id: string; status: string; uploadToken?: string }>('/api/v1/partner-applications', {
        method: 'POST',
        body: JSON.stringify({
          salonName: salonName.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
          neighborhood: resolvedNeighborhood,
          genderTarget: featureFlags.women_section ? genderTarget : 'men',
          address: address.trim(),
          telegramId: telegramId.trim(),
          instagramId: instagramId.trim(),
          docsSummary,
          ...botPayload,
        }),
      });

      let count = 0;
      if (totalFiles > 0) {
        for (const [docType, fileArr] of Object.entries(selectedFiles) as [DocKey, File[]][]) {
          for (const file of fileArr) {
            setUploadStatus(`در حال آپلود امن فایل ${count + 1} از ${totalFiles}…`);
            const formData = new FormData();
            if (appRes.uploadToken) {
              formData.append('uploadToken', appRes.uploadToken);
            }
            formData.append('docType', docType);
            formData.append('file', file);
            await apiUploadFormData(`/api/v1/partner-applications/${appRes.id}/documents`, formData);
            count += 1;
          }
        }
      }

      setUploadedCount(count);
      setSubmittedAppId(appRes.id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ارسال درخواست همکاری');
    } finally {
      setSubmitting(false);
      setUploadStatus(null);
    }
  };

  return (
    <Layout>
      <main id="main-content" className="flex-1 max-w-5xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-14 flex flex-col gap-12">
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
          {!siteSettings.appearance.hideSiteLogo && (
            <SafeImage
              src={resolveSiteLogo(siteSettings)}
              alt="لوگوی آرایشگاه‌یار"
              className="w-20 h-20 md:w-24 md:h-24 rounded-full object-cover border-2 border-gold-verified/50 shadow-[0_0_28px_rgba(229,193,88,0.16)] shrink-0"
            />
          )}
        </section>

        {/* Require Account Before Detailed Partner Registration */}
        {!authUser ? (
          <AuthRequiredGate
            title="برای ثبت آرایشگاه و ارسال مدارک، ابتدا وارد حساب کاربری شوید"
            description="جهت جلوگیری از گم‌شدن مدارک، دریافت پیام تأیید یا رد از سوی مدیریت، و فعال‌سازی خودکار پنل اختصاصی آرایشگاه پس از تأیید، لطفاً یک حساب کاربری بسازید یا وارد شوید."
            benefits={[
              'مدارک ارسالی و وضعیت بررسی همیشه در حساب کاربری شما ذخیره می‌ماند',
              'پاسخ مدیریت و نتیجه تأیید یا نیاز به اصلاح مستقیماً برایتان ارسال می‌شود',
              'پس از تأیید همکاری، پنل مدیریت آرایشگاه بلافاصله روی همین حساب فعال می‌گردد',
            ]}
          />
        ) : !submittedAppId ? (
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
                  style={{ transform: `scaleX(${step / 3})` }}
                  className="h-full w-full origin-right bg-gradient-to-l from-primary to-primary-deep rounded-full transition-transform duration-300"
                />
              </div>
            </div>

            {errorMsg && (
              <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
            )}

            <form
              onSubmit={handleSubmit}
              className="bg-surface-container border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-lg"
            >
              {/* Step 1 */}
              {step === 1 && (
                <div className="flex flex-col gap-gutter-md">
                  <div>
                    <h2 className="font-title text-title-lg text-pearl">۱. اطلاعات پایه آرایشگاه</h2>
                    <p className="font-label text-label-sm text-primary mt-1">
                      نام دقیق سالن و نشانی کامل در شیراز را بنویسید تا مشتریان راحت‌تر پیدایتان کنند.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-salon" className="font-label text-label-md text-on-surface">
                        نام مرکز
                      </label>
                      <input
                        id="p-salon"
                        type="text"
                        required
                        placeholder="مثلاً پیرایش آریا"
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
                        id="p-owner" name="name" autoComplete="name"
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
                        type="tel" name="tel" autoComplete="tel" inputMode="tel"
                        required
                        dir="ltr"
                        placeholder="09170000000"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        ۱۱ رقم با ۰۹، مثلاً 09170000000
                      </span>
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
                        {neighborhoodOptions.map((nh) => {
                          const meta = neighborhoods.find((item) => item.name === nh);
                          return (
                            <option key={nh} value={nh}>
                              {meta?.cityType === 'nearby_city' ? `${nh} (شهر جدید)` : nh}
                            </option>
                          );
                        })}
                        <option value="__custom__">سایر محله‌های شیراز (وارد کردن نام)</option>
                      </select>
                      {neighborhood === '__custom__' && (
                        <input
                          type="text"
                          required
                          placeholder="نام محله خود در شیراز را بنویسید..."
                          value={customNeighborhood}
                          onChange={(e) => setCustomNeighborhood(e.target.value)}
                          className="min-h-[44px] px-3.5 mt-1 bg-surface-container-low border border-primary/50 rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                        />
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-on-surface">نوع مرکز</span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setGenderTarget('men')}
                          className={`min-h-[48px] rounded-md border font-label text-label-md transition-colors ${
                            genderTarget === 'men' || !featureFlags.women_section
                              ? 'bg-primary/15 border-primary text-primary'
                              : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:border-primary'
                          }`}
                        >
                          مردانه
                        </button>
                        <button
                          type="button"
                          disabled={!featureFlags.women_section}
                          onClick={() => featureFlags.women_section && setGenderTarget('women')}
                          className={`min-h-[48px] rounded-md border font-label text-label-sm transition-colors disabled:cursor-not-allowed ${
                            !featureFlags.women_section
                              ? 'bg-surface-container-low border-outline-variant text-on-surface-variant/75'
                              : genderTarget === 'women'
                                ? 'bg-primary/15 border-primary text-primary'
                                : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:border-primary'
                          }`}
                        >
                          {featureFlags.women_section ? 'زنانه' : 'زنانه (غیرفعال • به‌زودی)'}
                        </button>
                      </div>
                      {!featureFlags.women_section && (
                        <span className="font-label text-label-sm text-on-surface-variant">
                          ثبت‌نام در نسخه اول فقط برای آرایشگاه‌های مردانه فعال است.
                        </span>
                      )}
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
                      value={address} name="street-address" autoComplete="street-address"
                      onChange={(e) => setAddress(e.target.value)}
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      نام خیابان، کوچه و پلاک را دقیق بنویسید تا روی نقشه به‌درستی ثبت شود.
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="btn-cta-primary w-full sm:w-auto min-h-[48px] px-7 rounded-xl font-label text-label-md inline-flex items-center justify-center"
                    >
                      مرحله بعد: راه‌های ارتباطی
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2 */}
              {step === 2 && (
                <div className="flex flex-col gap-gutter-md">
                  <div>
                    <h2 className="font-title text-title-lg text-pearl">
                      ۲. راه‌های ارتباطی و دریافت نوبت
                    </h2>
                    <p className="font-label text-label-sm text-primary mt-1">
                      آیدی تلگرام برای هماهنگی سریع‌تر درخواست‌های نوبت و ارتباط با مشتریان استفاده می‌شود.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-tg" className="font-label text-label-md text-on-surface">
                        آیدی تلگرام
                      </label>
                      <input
                        id="p-tg"
                        type="text"
                        required
                        dir="ltr"
                        placeholder="@AriaBarberShiraz"
                        value={telegramId}
                        onChange={(e) => setTelegramId(e.target.value)}
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline-variant rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        با @ و با حروف انگلیسی بنویسید
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="p-ig" className="font-label text-label-md text-on-surface">
                        آیدی اینستاگرام (اختیاری)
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
                      <span className="font-label text-label-sm text-on-surface-variant">
                        با @ و حروف انگلیسی وارد کنید
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between pt-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center"
                    >
                      مرحله قبل: مشخصات مرکز
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="btn-cta-primary w-full sm:w-auto min-h-[48px] px-7 rounded-xl font-label text-label-md inline-flex items-center justify-center"
                    >
                      مرحله بعد: بارگذاری مدارک
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3: Real Private Document Upload */}
              {step === 3 && (
                <div className="flex flex-col gap-gutter-md">
                  <div>
                    <h2 className="font-title text-title-lg text-pearl">
                      بارگذاری مدارک اعتبارسنجی
                    </h2>
                    <p className="font-label text-label-sm text-on-surface-variant mt-1">
                      تصویر مدارک به‌صورت محرمانه نگهداری می‌شود و فقط برای بررسی و تأیید حساب آرایشگاه استفاده خواهد شد (حداکثر ۵ مگابایت، فرمت JPG، PNG، WebP یا PDF).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    {(
                      [
                        {
                          key: 'license',
                          title: 'پروانه کسب معتبر',
                          sub: 'کلیک کنید و فایل تصویر یا PDF را انتخاب کنید',
                          multiple: false,
                        },
                        {
                          key: 'deed',
                          title: 'اجاره‌نامه یا سند مالکیت',
                          sub: 'کلیک کنید و فایل تصویر یا PDF را انتخاب کنید',
                          multiple: false,
                        },
                        {
                          key: 'national_id',
                          title: 'کارت ملی صاحب مرکز',
                          sub: 'تصویر واضح کارت ملی',
                          multiple: false,
                        },
                        {
                          key: 'salon_photo',
                          title: 'عکس مغازه و محیط کار',
                          sub: 'انتخاب یک یا چند تصویر از فضای سالن',
                          multiple: true,
                        },
                      ] as const
                    ).map((doc) => {
                      const picked = selectedFiles[doc.key];
                      const hasFile = picked.length > 0;
                      const summaryText = hasFile
                        ? picked.length === 1
                          ? `${picked[0].name} (${toFaDigits(Math.max(1, Math.round(picked[0].size / 1024)))} کیلوبایت)`
                          : `${toFaDigits(picked.length)} فایل آماده ارسال`
                        : doc.sub;
                      return (
                        <label
                          key={doc.key}
                          className={`cursor-pointer rounded-lg border-2 border-dashed p-6 flex flex-col items-center text-center gap-2 transition-colors ${
                            hasFile
                              ? 'border-primary bg-primary/5'
                              : 'border-outline hover:border-primary bg-surface-container-low'
                          }`}
                        >
                          <span
                            className="material-symbols-outlined text-headline-md text-primary"
                            aria-hidden="true"
                          >
                            {hasFile ? 'task_alt' : 'cloud_upload'}
                          </span>
                          <span className="font-title text-title-md text-pearl">{doc.title}</span>
                          <span className="font-label text-label-sm text-on-surface-variant break-all">
                            {summaryText}
                          </span>
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                            multiple={doc.multiple}
                            className="hidden"
                            onChange={(e) => handleFileChange(doc.key, e.target.files)}
                          />
                        </label>
                      );
                    })}
                  </div>

                  {uploadStatus && (
                    <div className="p-3 rounded-lg bg-primary/10 border border-primary/40 text-primary font-label text-label-md text-center">
                      {uploadStatus}
                    </div>
                  )}

                  <BotProtectionWidget compact onChange={setBotPayload} resetKey={botResetKey} />

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between pt-2 gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setStep(2)}
                      className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center"
                    >
                      مرحله قبل: راه‌های ارتباطی
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-cta-indigo w-full sm:w-auto min-h-[48px] px-7 rounded-xl font-label text-label-md inline-flex items-center justify-center disabled:opacity-50"
                    >
                      {submitting ? (uploadStatus?.includes('آپلود') ? 'در حال آپلود…' : 'در حال ارسال مدارک…') : 'تکمیل و ارسال درخواست عضویت'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </section>
        ) : (
          <section className="bg-surface-container border border-[#10b981]/50 rounded-2xl p-10 text-center flex flex-col items-center gap-4 shadow-[0_14px_38px_-18px_rgba(16,185,129,0.42)]">
            <div className="w-16 h-16 rounded-full bg-[#10b981]/15 border border-[#34d399]/50 flex items-center justify-center text-[#34d399]">
              <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
                check_circle
              </span>
            </div>
            <h2 className="font-headline text-headline-md text-[#86efac]">
              درخواست ثبت آرایشگاه شما دریافت شد
            </h2>
            <p className="font-body text-body-md text-on-surface-variant max-w-lg">
              کد پرونده شما{' '}
              <span dir="ltr" className="text-[#6ee7b7] font-label">
                {submittedAppId}
              </span>{' '}
              است ({toFaDigits(uploadedCount)} فایل مدرک پیوست شد). پس از بررسی مدارک و تأیید مدیر سایت، پنل آرایشگاه شما فعال خواهد شد.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link
                to="/"
                className="min-h-[48px] px-7 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
              >
                بازگشت به صفحه اصلی
              </Link>
              <Link
                to="/account"
                className="min-h-[48px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center hover:border-primary"
              >
                مشاهده حساب کاربری
              </Link>
            </div>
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
