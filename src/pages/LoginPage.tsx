import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PasswordInput } from '../components/PasswordInput';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/mockData';
import { PORTAL_ROUTES } from '../lib/routes';
import { apiFetch, type AuthUser, type BotProtectionPayload } from '../lib/api';

type AuthTab = 'login' | 'register' | 'guest';
type LoginMethod = 'password' | 'otp';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    authUser,
    needsOwnerSetup,
    refreshAuth,
    logout,
    openLegalModal,
    cookieConsent,
    saveCookieConsent,
    securityConfig,
  } = useApp();

  const returnTo = (location.state as { from?: string } | null)?.from;

  const [tab, setTab] = useState<AuthTab>('login');
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('password');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Owner Bootstrap Setup state
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Guest state
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  // Security & Mandatory Policy Acceptance state
  const [acceptedPolicies, setAcceptedPolicies] = useState(() => Boolean(cookieConsent?.accepted));
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);

  useEffect(() => {
    if (cookieConsent?.accepted) {
      setAcceptedPolicies(true);
    }
  }, [cookieConsent?.accepted]);

  const navigateAfterAuth = (user: AuthUser) => {
    if (returnTo && returnTo !== '/login') {
      navigate(returnTo, { replace: true });
      return;
    }
    if (user.role === 'owner') {
      navigate(PORTAL_ROUTES.owner, { replace: true });
    } else if (user.role === 'admin') {
      navigate(PORTAL_ROUTES.admin, { replace: true });
    } else if (user.role === 'barber') {
      navigate(PORTAL_ROUTES.barber, { replace: true });
    } else {
      navigate('/account', { replace: true });
    }
  };

  const ensurePolicyChecked = () => {
    if (!acceptedPolicies) {
      setErrorMsg('لطفاً ابتدا قوانین، حریم خصوصی، کوکی‌ها و مقررات پرداخت را مطالعه کرده و تیک پذیرش را فعال کنید.');
      return false;
    }
    return true;
  };

  const handleBootstrapOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!ensurePolicyChecked()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/v1/auth/bootstrap-owner', {
        method: 'POST',
        body: JSON.stringify({
          full_name: ownerName.trim(),
          email: ownerEmail.trim(),
          phone: ownerPhone.trim(),
          password: ownerPassword,
          accept_policies: true,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          ...botPayload,
        }),
      });
      await saveCookieConsent({
        cookiesPreferences: cookieConsent?.cookiesPreferences ?? true,
        syncServer: false,
      });
      await refreshAuth();
      navigateAfterAuth(res.user);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ثبت حساب مالک انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!ensurePolicyChecked()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        requires2FA?: boolean;
        challengeToken?: string;
        user?: AuthUser;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          accept_policies: true,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          ...botPayload,
        }),
      });

      if (res.requires2FA && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        return;
      }

      if (res.user) {
        await saveCookieConsent({
          cookiesPreferences: cookieConsent?.cookiesPreferences ?? true,
          syncServer: false,
        });
        await refreshAuth();
        navigateAfterAuth(res.user);
      }
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ورود با خطا مواجه شد.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!ensurePolicyChecked()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        message?: string;
        devOtpHint?: string;
      }>('/api/v1/auth/email-otp/request', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          accept_policies: true,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          ...botPayload,
        }),
      });
      setOtpSent(true);
      setEmailOtpCode('');
      setDevOtpHint(res.devOtpHint || null);
      setInfoMsg(res.message || 'کد یکبار مصرف ۶ رقمی به ایمیل شما ارسال شد.');
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد یکبار مصرف انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!ensurePolicyChecked()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        requires2FA?: boolean;
        challengeToken?: string;
        user?: AuthUser;
      }>('/api/v1/auth/email-otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          code: emailOtpCode.trim(),
          accept_policies: true,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
        }),
      });

      if (res.requires2FA && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        return;
      }

      if (res.user) {
        await saveCookieConsent({
          cookiesPreferences: cookieConsent?.cookiesPreferences ?? true,
          syncServer: false,
        });
        await refreshAuth();
        navigateAfterAuth(res.user);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'کد یکبار مصرف نادرست یا منقضی شده است.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/v1/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken,
          code: totpCode.trim(),
        }),
      });
      await saveCookieConsent({
        cookiesPreferences: cookieConsent?.cookiesPreferences ?? true,
        syncServer: false,
      });
      await refreshAuth();
      navigateAfterAuth(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'کد دو مرحله‌ای نامعتبر است.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!ensurePolicyChecked()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        user: AuthUser;
        devVerificationHint?: string;
      }>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: regName.trim(),
          phone: regPhone.trim(),
          email: regEmail.trim(),
          password: regPassword,
          accept_policies: true,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          ...botPayload,
        }),
      });
      await saveCookieConsent({
        cookiesPreferences: cookieConsent?.cookiesPreferences ?? true,
        syncServer: false,
      });
      await refreshAuth();
      if (res.devVerificationHint) {
        setInfoMsg(`حساب کاربری ساخته شد. کد تأیید ایمیل: ${res.devVerificationHint}`);
      }
      navigateAfterAuth(res.user);
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ثبت‌نام ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!ensurePolicyChecked()) return;
    setLoading(true);
    try {
      await apiFetch('/api/v1/auth/guest-session', {
        method: 'PUT',
        body: JSON.stringify({
          guestEntry: true,
          accept_policies: true,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          customerName: guestName.trim() || undefined,
          customerPhone: guestPhone.trim() || undefined,
          ...botPayload,
        }),
      });
      await saveCookieConsent({
        cookiesPreferences: cookieConsent?.cookiesPreferences ?? true,
        syncServer: false,
      });
      await refreshAuth();
      navigate(returnTo && returnTo !== '/login' ? returnTo : '/salons', { replace: true });
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ایجاد نشست مهمان انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const policyConsentBlock = (
    <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-1.5 font-label text-label-sm">
        <span className="text-on-surface-variant">مطالعه پیش از ورود:</span>
        <button type="button" onClick={() => openLegalModal('terms')} className="text-primary hover:underline">
          شرایط استفاده
        </button>
        <span className="text-outline">•</span>
        <button type="button" onClick={() => openLegalModal('privacy')} className="text-primary hover:underline">
          حریم خصوصی
        </button>
        <span className="text-outline">•</span>
        <button type="button" onClick={() => openLegalModal('cookies')} className="text-primary hover:underline">
          سیاست کوکی‌ها
        </button>
        <span className="text-outline">•</span>
        <button type="button" onClick={() => openLegalModal('payment')} className="text-primary hover:underline">
          قوانین پرداخت و مرجوعی
        </button>
      </div>
      <label className="inline-flex items-start gap-2.5 cursor-pointer select-none">
        <input
          type="checkbox"
          required
          checked={acceptedPolicies}
          onChange={(e) => {
            setAcceptedPolicies(e.target.checked);
            if (e.target.checked) setErrorMsg(null);
          }}
          className="mt-1 w-4 h-4 accent-[#19e6e6] rounded shrink-0"
        />
        <span className="font-body text-body-sm text-pearl leading-relaxed">
          تمامی قوانین استفاده، سیاست حریم خصوصی، کوکی‌ها و مقررات پرداخت آرایشگاه‌یار را مطالعه کرده و می‌پذیرم.
        </span>
      </label>
    </div>
  );

  return (
    <Layout withAmbientGlow>
      <main className="flex-1 max-w-2xl w-full mx-auto px-gutter-md md:px-gutter-lg py-10 lg:py-16">
        {authUser ? (
          <section className="bg-surface-container/90 backdrop-blur-md border border-primary/40 rounded-xl p-gutter-xl flex flex-col gap-5 text-center items-center">
            <SafeImage
              src={IMAGES.logo}
              alt="لوگوی آرایشگاه‌یار"
              className="w-16 h-16 rounded-full object-cover border border-primary/60"
            />
            <div>
              <h1 className="font-headline text-headline-md text-pearl">
                خوش آمدید، {authUser.full_name}
              </h1>
              <p className="font-body text-body-md text-on-surface-variant mt-1">
                {authUser.email || authUser.phone} •{' '}
                {authUser.role === 'owner'
                  ? 'مالک پلتفرم'
                  : authUser.role === 'admin'
                    ? 'مدیر'
                    : authUser.role === 'barber'
                      ? 'آرایشگر همکار'
                      : 'مشتری'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 w-full">
              {authUser.role === 'owner' && (
                <Link
                  to={PORTAL_ROUTES.owner}
                  className="min-h-[46px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
                >
                  ورود به پنل مالک
                </Link>
              )}
              {(authUser.role === 'admin' || authUser.role === 'owner') && (
                <Link
                  to={PORTAL_ROUTES.admin}
                  className="min-h-[46px] px-6 rounded-full bg-primary/15 border border-primary text-primary font-label text-label-lg inline-flex items-center"
                >
                  پنل مدیریت
                </Link>
              )}
              {authUser.role === 'barber' && (
                <Link
                  to={PORTAL_ROUTES.barber}
                  className="min-h-[46px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
                >
                  پنل آرایشگر
                </Link>
              )}
              <Link
                to="/account"
                className="min-h-[46px] px-6 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-lg inline-flex items-center"
              >
                حساب کاربری، نوبت‌ها و امنیت
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-[46px] px-5 rounded-full bg-surface-container-low border border-error/40 text-error font-label text-label-md"
              >
                خروج از حساب
              </button>
            </div>
          </section>
        ) : needsOwnerSetup ? (
          <section className="bg-surface-container/90 backdrop-blur-md border border-primary/50 rounded-xl p-gutter-xl flex flex-col gap-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-12 h-12 rounded-full object-cover border border-primary/50 shrink-0"
              />
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm mb-1">
                  راه‌اندازی اولیه
                </span>
                <h1 className="font-headline text-headline-md text-pearl">
                  ساخت حساب مالک سایت
                </h1>
              </div>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              این بخش فقط یک بار برای ثبت حساب مالک اصلی سایت باز است و بعد از ثبت کامل، برای همیشه بسته می‌شود.
            </p>
            {errorMsg && (
              <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-body text-body-md">
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleBootstrapOwner} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-name" className="font-label text-label-md text-on-surface">
                  نام و نام خانوادگی مالک
                </label>
                <input
                  id="owner-name"
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="مثلاً علیرضا رضایی"
                  className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  نامی که در پنل مدیریت نمایش داده می‌شود.
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-email" className="font-label text-label-md text-on-surface">
                  ایمیل ورود مالک
                </label>
                <input
                  id="owner-email"
                  type="email"
                  required
                  dir="ltr"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  ایمیل خود را با حروف انگلیسی و بدون فاصله وارد کنید؛ برای ورود به پنل مالک از همین ایمیل استفاده می‌شود.
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-phone" className="font-label text-label-md text-on-surface">
                  شماره موبایل
                </label>
                <input
                  id="owner-phone"
                  type="tel"
                  required
                  dir="ltr"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="09170000001"
                  className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
                <span className="font-label text-label-sm text-on-surface-variant">
                  ۱۱ رقم با ۰۹ شروع شود (فقط عدد و بدون خط تیره).
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-password" className="font-label text-label-md text-on-surface">
                  رمز عبور (حداقل ۱۰ کاراکتر)
                </label>
                <PasswordInput
                  id="owner-password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="ترکیب حروف انگلیسی و عدد"
                  showStrengthHint
                />
              </div>
              {policyConsentBlock}
              <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
              >
                <span>{loading ? 'در حال ثبت نهایی مالک...' : 'ساخت حساب مالک و ورود به پنل'}</span>
              </button>
            </form>
          </section>
        ) : (
          <section className="bg-surface-container/90 backdrop-blur-md border border-outline rounded-xl p-gutter-xl flex flex-col gap-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <SafeImage
                src={IMAGES.logo}
                alt="لوگوی آرایشگاه‌یار"
                className="w-12 h-12 rounded-full object-cover border border-primary/50 shrink-0"
              />
              <div>
                <h1 className="font-headline text-headline-md text-pearl">
                  ورود و ثبت‌نام آرایشگاه‌یار
                </h1>
                <p className="font-body text-body-md text-on-surface-variant">
                  نوبت‌دهی آنلاین، پیگیری سفارش و مدیریت سالن
                </p>
              </div>
            </div>

            {!challengeToken && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-xl bg-surface-container-low border border-outline-variant">
                  {(
                    [
                      { id: 'login', label: 'ورود به حساب' },
                      { id: 'register', label: 'ثبت‌نام جدید' },
                      { id: 'guest', label: 'ورود مهمان' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setOtpSent(false);
                        setDevOtpHint(null);
                        setBotResetKey((k) => k + 1);
                      }}
                      className={`min-h-[44px] px-2 rounded-lg font-label text-label-md whitespace-nowrap transition-colors ${
                        tab === item.id
                          ? 'bg-primary text-on-primary shadow-sm'
                          : 'text-on-surface-variant hover:text-pearl'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="font-body text-body-md text-on-surface-variant px-1">
                  {tab === 'login'
                    ? loginMethod === 'otp'
                      ? 'بدون نیاز به رمز عبور، با کد ۶ رقمی ارسال‌شده به ایمیل وارد شوید.'
                      : 'اگر قبلاً ثبت‌نام کرده‌اید، با ایمیل و رمز عبور یا کد یکبار مصرف ایمیل وارد شوید.'
                    : tab === 'register'
                      ? 'با ساخت حساب کاربری می‌توانید نوبت‌ها و سفارش‌های خود را دنبال کنید و پس از مراجعه نظر بدهید.'
                      : 'بدون ثبت‌نام هم می‌توانید سریع نوبت بگیرید یا خرید انجام دهید.'}
                </p>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-body text-body-md">
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div className="p-3 rounded-lg bg-primary/15 border border-primary/40 text-primary font-body text-body-md">
                {infoMsg}
              </div>
            )}

            {challengeToken ? (
              <form onSubmit={handleVerify2FA} className="flex flex-col gap-4">
                <h2 className="font-title text-title-md text-pearl">تأیید دو مرحله‌ای</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  کد ۶ رقمی برنامه تأیید هویت (یا یکی از کدهای پشتیبان حساب) را وارد کنید.
                </p>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="کد ۶ رقمی"
                  className="min-h-[48px] px-4 text-center bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setChallengeToken(null);
                      setTotpCode('');
                    }}
                    className="min-h-[46px] px-5 rounded-full bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                  >
                    بازگشت
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 min-h-[46px] rounded-full bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
                  >
                    {loading ? 'در حال بررسی...' : 'تأیید و ورود'}
                  </button>
                </div>
              </form>
            ) : tab === 'login' ? (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-surface-container-low border border-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMethod('password');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setOtpSent(false);
                      setDevOtpHint(null);
                      setBotResetKey((k) => k + 1);
                    }}
                    className={`min-h-[38px] px-3 rounded-md font-label text-label-sm transition-colors ${
                      loginMethod === 'password'
                        ? 'bg-surface-container border border-primary/50 text-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    ورود با رمز عبور
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMethod('otp');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setOtpSent(false);
                      setDevOtpHint(null);
                      setBotResetKey((k) => k + 1);
                    }}
                    className={`min-h-[38px] px-3 rounded-md font-label text-label-sm transition-colors ${
                      loginMethod === 'otp'
                        ? 'bg-surface-container border border-primary/50 text-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    کد یکبار مصرف ایمیل
                  </button>
                </div>

                {loginMethod === 'password' ? (
                  <form onSubmit={handleLogin} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="login-email" className="font-label text-label-md text-on-surface">
                        ایمیل
                      </label>
                      <input
                        id="login-email"
                        type="email"
                        required
                        dir="ltr"
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        آدرس ایمیل را با حروف انگلیسی و بدون فاصله بنویسید (مثلاً name@example.com).
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="login-password" className="font-label text-label-md text-on-surface">
                        رمز عبور
                      </label>
                      <PasswordInput
                        id="login-password"
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="رمز عبور خود را وارد کنید"
                        showStrengthHint
                      />
                    </div>
                    {policyConsentBlock}
                    <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                    <button
                      type="submit"
                      disabled={loading}
                      className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                    >
                      <span>{loading ? 'در حال بررسی...' : 'ورود به حساب کاربری'}</span>
                    </button>
                  </form>
                ) : !otpSent ? (
                  <form onSubmit={handleRequestEmailOtp} className="flex flex-col gap-4">
                    {securityConfig?.emailOtpReady === false && (
                      <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm">
                        توجه: ارسال کد ایمیل در سرور اصلی نیازمند تنظیم کلید رایگان ارسال ایمیل در پنل کلودفلر است.
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="otp-login-email" className="font-label text-label-md text-on-surface">
                        ایمیل ثبت‌شده حساب
                      </label>
                      <input
                        id="otp-login-email"
                        type="email"
                        required
                        dir="ltr"
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        کد ورود ۶ رقمی به این ایمیل فرستاده می‌شود و تا ۱۰ دقیقه معتبر است.
                      </span>
                    </div>
                    {policyConsentBlock}
                    <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                    <button
                      type="submit"
                      disabled={loading}
                      className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                    >
                      <span>{loading ? 'در حال ارسال کد...' : 'ارسال کد یکبار مصرف به ایمیل'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyEmailOtp} className="flex flex-col gap-4">
                    <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant">
                      کد ۶ رقمی برای <strong dir="ltr" className="text-pearl">{loginEmail}</strong> ارسال شد. پوشه اسپم یا هرزنامه را نیز بررسی کنید.
                    </div>
                    {devOtpHint && (
                      <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                        کد آزمایشی محیط لوکال: <strong dir="ltr">{devOtpHint}</strong>
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="otp-login-code" className="font-label text-label-md text-on-surface">
                        کد یکبار مصرف ۶ رقمی
                      </label>
                      <input
                        id="otp-login-code"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        dir="ltr"
                        autoComplete="one-time-code"
                        value={emailOtpCode}
                        onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="min-h-[48px] px-4 text-center bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-lg tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <span className="font-label text-label-sm text-on-surface-variant">
                        کد ۶ رقمی ارسال‌شده به ایمیل را بدون فاصله وارد کنید.
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setEmailOtpCode('');
                          setDevOtpHint(null);
                          setErrorMsg(null);
                          setInfoMsg(null);
                          setBotResetKey((k) => k + 1);
                        }}
                        className="min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                      >
                        تغییر ایمیل / ارسال مجدد
                      </button>
                      <button
                        type="submit"
                        disabled={loading || emailOtpCode.length !== 6}
                        className="flex-1 min-h-[46px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                      >
                        {loading ? 'در حال تأیید...' : 'تأیید کد و ورود'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : tab === 'register' ? (
              <form onSubmit={handleRegister} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-name" className="font-label text-label-md text-on-surface">
                    نام و نام خانوادگی
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="مثلاً رضا کریمی"
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                  <span className="font-label text-label-sm text-on-surface-variant">
                    این نام روی برگه نوبت و فاکتور سفارش شما ثبت می‌شود.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      required
                      dir="ltr"
                      autoComplete="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="09171234567"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      ۱۱ رقم و شروع با ۰۹ (بدون فاصله)
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-email" className="font-label text-label-md text-on-surface">
                      ایمیل
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      با حروف انگلیسی و علامت @ وارد کنید
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-pass" className="font-label text-label-md text-on-surface">
                    انتخاب رمز عبور (حداقل ۸ کاراکتر)
                  </label>
                  <PasswordInput
                    id="reg-pass"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="ترکیب حروف انگلیسی و عدد"
                    showStrengthHint
                  />
                </div>
                {policyConsentBlock}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                >
                  <span>{loading ? 'در حال ساخت حساب...' : 'ثبت‌نام و ورود به حساب'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleGuestContinue} className="flex flex-col gap-4">
                <p className="font-body text-body-md text-on-surface-variant">
                  در حالت مهمان، اطلاعات شما موقتاً در همین مرورگر نگهداری می‌شود تا سریع‌تر نوبت بگیرید یا خرید کنید.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="guest-name" className="font-label text-label-md text-on-surface">
                      نام شما (اختیاری)
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="مثلاً علی رضایی"
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="guest-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل (اختیاری)
                    </label>
                    <input
                      id="guest-phone"
                      type="tel"
                      dir="ltr"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="09171234567"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                    <span className="font-label text-label-sm text-on-surface-variant">
                      برای هماهنگی نوبت یا پیگیری سفارش (۱۱ رقم با ۰۹)
                    </span>
                  </div>
                </div>
                {policyConsentBlock}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                >
                  <span>{loading ? 'در حال آماده‌سازی...' : 'ادامه به‌عنوان مهمان'}</span>
                </button>
              </form>
            )}
          </section>
        )}
      </main>
    </Layout>
  );
}
