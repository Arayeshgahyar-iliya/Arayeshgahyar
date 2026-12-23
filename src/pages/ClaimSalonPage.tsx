import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BotProtectionWidget, preloadTurnstileScript } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { useApp } from '../context/AppContext';
import { apiFetch, formatJalaliDateTime, type BotProtectionPayload } from '../lib/api';
import { PORTAL_ROUTES, buildSalonDetailUrl } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

interface ClaimPreviewPayload {
  ok: true;
  salon: {
    id: string;
    slug: string;
    name: string;
    neighborhood: string;
    address: string;
    hoursLabel: string;
    genderTarget: string;
    logoUrl: string;
    alreadyHasOwner: boolean;
  };
  codeHint: string;
  expiresAt: string;
  recipientNote: string;
  phoneLocked: boolean;
  targetPhoneMasked: string;
}

export default function ClaimSalonPage() {
  const { code: routeCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { authUser, refreshAuth, refreshBootstrap, siteSettings } = useApp();

  const [codeInput, setCodeInput] = useState(routeCode || '');
  const [preview, setPreview] = useState<ClaimPreviewPayload | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [phoneConfirmLast4, setPhoneConfirmLast4] = useState('');
  const [previewBot, setPreviewBot] = useState<BotProtectionPayload>({ hp_website: '' });
  const [previewBotReset, setPreviewBotReset] = useState(0);
  const [claimBot, setClaimBot] = useState<BotProtectionPayload>({ hp_website: '' });
  const [claimBotReset, setClaimBotReset] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [claimedResult, setClaimedResult] = useState<{
    salonId: string;
    salonSlug: string;
    salonName: string;
  } | null>(null);

  useEffect(() => {
    void preloadTurnstileScript();
  }, []);

  useEffect(() => {
    if (routeCode) {
      setCodeInput(routeCode);
    }
  }, [routeCode]);

  const handlePreview = useCallback(
    async (raw: string) => {
      const clean = raw.trim();
      if (!clean) {
        setErrorMsg('لطفاً کد اختصاصی آرایشگاه خود را وارد کنید.');
        return;
      }
      setLoadingPreview(true);
      setErrorMsg(null);
      setPreview(null);
      setPhoneConfirmLast4('');
      try {
        const res = await apiFetch<ClaimPreviewPayload>('/api/v1/salons/claim/preview', {
          method: 'POST',
          body: JSON.stringify({
            code: clean,
            ...previewBot,
          }),
        });
        setPreview(res);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'بررسی کد انجام نشد.');
      } finally {
        setLoadingPreview(false);
        setPreviewBotReset((n) => n + 1);
      }
    },
    [previewBot]
  );

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || !preview || claiming) return;
    if (!acceptedRules) {
      setErrorMsg('برای فعال‌سازی پنل آرایشگاه، پذیرش قوانین مدیریت سالن الزامی است.');
      return;
    }
    if (preview.phoneLocked && phoneConfirmLast4.replace(/\D/g, '').length !== 4) {
      setErrorMsg('لطفاً چهار رقم پایانی شماره موبایل ثبت‌شده را برای تأیید هویت وارد کنید.');
      return;
    }
    setClaiming(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        ok: true;
        salonId: string;
        salonSlug: string;
        salonName: string;
      }>('/api/v1/salons/claim', {
        method: 'POST',
        body: JSON.stringify({
          code: codeInput.trim(),
          acceptedRules: true,
          phoneConfirmLast4: preview.phoneLocked ? phoneConfirmLast4.trim() : '',
          ...claimBot,
        }),
      });
      await Promise.all([refreshAuth(), refreshBootstrap()]);
      setClaimedResult({
        salonId: res.salonId,
        salonSlug: res.salonSlug,
        salonName: res.salonName,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'فعال‌سازی پنل آرایشگاه انجام نشد.');
    } finally {
      setClaiming(false);
      setClaimBotReset((n) => n + 1);
    }
  };

  const targetNextPath = codeInput.trim()
    ? `/claim/${encodeURIComponent(codeInput.trim().toUpperCase())}`
    : '/claim';

  return (
    <Layout>
      <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-gutter-md py-10 lg:py-16 flex flex-col gap-6">
        <header className="text-center flex flex-col items-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              verified_user
            </span>
          </div>
          <h1 className="font-headline text-headline-md sm:text-headline-lg text-pearl">
            تحویل امن و فعال‌سازی پنل آرایشگاه
          </h1>
          <p className="font-body text-body-md text-on-surface-variant max-w-lg">
            این صفحه مخصوص صاحبان آرایشگاهی است که از طرف مدیریت کد اختصاصی ۱۲ کاراکتری یک‌بارمصرف دریافت کرده‌اند. تمامی درخواست‌ها با بررسی امنیتی ضد ربات، محدودیت تلاش و قفل مالکیت محافظت می‌شوند.
          </p>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
          <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2.5">
            <span className="font-label text-[11px] text-primary block">کد ۱۲ کاراکتری</span>
            <span className="font-body text-[11px] text-on-surface-variant">یک‌بارمصرف و رمزنگاری‌شده</span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2.5">
            <span className="font-label text-[11px] text-primary block">قفل شماره و ضد ربات</span>
            <span className="font-body text-[11px] text-on-surface-variant">محدودیت تلاش و تأیید دومرحله‌ای</span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2.5">
            <span className="font-label text-[11px] text-primary block">محافظت از مالک فعلی</span>
            <span className="font-body text-[11px] text-on-surface-variant">غیرقابل جایگزینی خودکار مالکیت</span>
          </div>
        </section>

        {claimedResult ? (
          <section className="bg-surface-container border border-[#10b981]/50 rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center gap-4 shadow-[0_14px_38px_-18px_rgba(16,185,129,0.45)]">
            <div className="w-14 h-14 rounded-full bg-[#10b981]/15 border border-[#34d399]/40 text-[#34d399] flex items-center justify-center">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                verified
              </span>
            </div>
            <h2 className="font-headline text-headline-sm text-[#86efac]">
              تبریک! مدیریت «{claimedResult.salonName}» برای شما فعال شد
            </h2>
            <p className="font-body text-body-md text-on-surface-variant max-w-md">
              کد یک‌بارمصرف با موفقیت مصرف و باطل شد و به مدیریت سایت هم اطلاع داده شد. اکنون می‌توانید لوگو، عکس‌های سالن، آرایشگران، خدمات و ساعات رزرو خودتان را در پنل تکمیل کنید.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate(`${PORTAL_ROUTES.barber}?onboarding=1`)}
                className="btn-press min-h-[46px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md"
              >
                ورود به پنل آرایشگاه و تکمیل اطلاعات
              </button>
              <Link
                to={buildSalonDetailUrl(claimedResult.salonSlug || claimedResult.salonId)}
                className="min-h-[46px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center hover:border-primary"
              >
                مشاهده صفحه عمومی سالن
              </Link>
            </div>
          </section>
        ) : (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handlePreview(codeInput);
              }}
              className="bg-surface-container border border-outline-variant rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <label htmlFor="claim-code-input" className="font-label text-label-md text-pearl">
                  کد اختصاصی آرایشگاه
                </label>
                <input
                  id="claim-code-input"
                  type="text"
                  dir="ltr"
                  required
                  autoComplete="off"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="AY-XXXX-XXXX-XXXX"
                  className="w-full min-h-[48px] px-4 text-center rounded-xl bg-surface-container-low border border-outline text-pearl font-title text-title-lg tracking-widest uppercase focus:border-primary focus:outline-none"
                />
              </div>

              <BotProtectionWidget
                onChange={setPreviewBot}
                resetKey={previewBotReset}
                label="تأیید امنیتی پیش از بررسی کد"
                compact
              />

              <button
                type="submit"
                disabled={loadingPreview}
                className="btn-press min-h-[48px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {loadingPreview ? 'در حال بررسی امنیتی کد...' : 'بررسی اعتبار کد'}
              </button>

              {errorMsg && (
                <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
              )}
            </form>

            {preview && (
              <section className="bg-surface-container border border-primary/45 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex items-center gap-3.5">
                  <SafeImage
                    src={preview.salon.logoUrl || resolveSiteLogo(siteSettings)}
                    alt={preview.salon.name}
                    className="w-16 h-16 rounded-2xl object-cover border border-outline bg-surface-container-low shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="font-label text-label-sm text-primary">کد معتبر است · آماده تحویل امن</span>
                    <h2 className="font-headline text-headline-sm text-pearl truncate">
                      {preview.salon.name}
                    </h2>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      {preview.salon.neighborhood} · {preview.salon.hoursLabel}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-body-sm text-on-surface-variant bg-surface-container-low border border-outline-variant rounded-xl p-3.5">
                  <div>
                    <span className="font-label text-label-sm text-pearl">نشانی: </span>
                    {preview.salon.address}
                  </div>
                  <div className="tabular-nums">
                    <span className="font-label text-label-sm text-pearl">اعتبار کد تا: </span>
                    {formatJalaliDateTime(preview.expiresAt)}
                  </div>
                  {preview.phoneLocked && (
                    <div className="sm:col-span-2 text-primary font-label text-label-sm tabular-nums">
                      این کد روی شماره موبایل ثبت‌شده ({preview.targetPhoneMasked}) قفل شده است.
                    </div>
                  )}
                  {preview.recipientNote && (
                    <div className="sm:col-span-2">
                      <span className="font-label text-label-sm text-pearl">گیرنده: </span>
                      {preview.recipientNote}
                    </div>
                  )}
                </div>

                {!authUser ? (
                  <div className="flex flex-col gap-3 pt-1">
                    <p className="font-body text-body-md text-on-surface-variant">
                      برای فعال‌سازی امن پنل آرایشگاه، ابتدا با شماره موبایل مالک سالن وارد حساب کاربری شوید یا ثبت‌نام کنید.
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      <Link
                        to={`/login?next=${encodeURIComponent(targetNextPath)}`}
                        className="btn-press min-h-[46px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md inline-flex items-center"
                      >
                        ورود به حساب
                      </Link>
                      <Link
                        to={`/register?next=${encodeURIComponent(targetNextPath)}`}
                        className="min-h-[46px] px-6 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center hover:border-primary"
                      >
                        ثبت‌نام رایگان و ادامه
                      </Link>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleClaim} className="flex flex-col gap-4 pt-1">
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant">
                      شما با حساب <strong className="text-pearl">{authUser.full_name}</strong> ({authUser.phone || authUser.email}) وارد شده‌اید.
                    </div>

                    {preview.phoneLocked && (
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="claim-phone-last4"
                          className="font-label text-label-sm text-pearl"
                        >
                          تأیید دومرحله‌ای: چهار رقم پایانی شماره موبایل مالک ({preview.targetPhoneMasked})
                        </label>
                        <input
                          id="claim-phone-last4"
                          type="text"
                          dir="ltr"
                          inputMode="numeric"
                          maxLength={4}
                          required
                          value={phoneConfirmLast4}
                          onChange={(e) => setPhoneConfirmLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="مثلاً 1234"
                          className="w-full sm:w-48 min-h-[44px] px-4 text-center rounded-xl bg-surface-container-low border border-outline text-pearl font-title tracking-widest tabular-nums focus:border-primary focus:outline-none"
                        />
                      </div>
                    )}

                    <label className="flex items-start gap-2.5 cursor-pointer font-body text-body-sm text-pearl">
                      <input
                        type="checkbox"
                        checked={acceptedRules}
                        onChange={(e) => setAcceptedRules(e.target.checked)}
                        className="mt-1 accent-[#19e6e6] w-4 h-4 shrink-0"
                      />
                      <span>
                        تأیید می‌کنم که مالک یا مدیر مجاز آرایشگاه «{preview.salon.name}» هستم و اطلاعات، تعرفه‌ها و نوبت‌های سالن را صحیح و به‌روز نگه می‌دارم.
                      </span>
                    </label>

                    <BotProtectionWidget
                      onChange={setClaimBot}
                      resetKey={claimBotReset}
                      label="تأیید امنیتی نهایی برای تحویل پنل"
                      compact
                    />

                    <button
                      type="submit"
                      disabled={claiming || !acceptedRules}
                      className="btn-press min-h-[48px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                    >
                      {claiming ? 'در حال فعال‌سازی امن پنل...' : 'تأیید و فعال‌سازی پنل آرایشگاه من'}
                    </button>
                  </form>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </Layout>
  );
}
