import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BotProtectionWidget } from '../components/BotProtectionWidget';
import { Layout } from '../components/Layout';
import { PasswordInput } from '../components/PasswordInput';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/mockData';
import { apiFetch, type AuthUser, type BotProtectionPayload } from '../lib/api';

type AuthTab = 'login' | 'register' | 'guest';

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
  } = useApp();

  const returnTo = (location.state as { from?: string } | null)?.from;

  const [tab, setTab] = useState<AuthTab>('login');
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
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);

  const navigateAfterAuth = (user: AuthUser) => {
    if (returnTo && returnTo !== '/login') {
      navigate(returnTo, { replace: true });
      return;
    }
    if (user.role === 'owner') {
      navigate('/owner', { replace: true });
    } else if (user.role === 'admin') {
      navigate('/admin', { replace: true });
    } else if (user.role === 'barber') {
      navigate('/barber-panel', { replace: true });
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
        setInfoMsg(`حساب کاربری ساخته شد. کد آزمایشی تأیید ایمیل: ${res.devVerificationHint}`);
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
                  to="/owner"
                  className="min-h-[46px] px-6 rounded-full bg-primary text-on-primary font-label text-label-lg inline-flex items-center"
                >
                  ورود به پنل مالک
                </Link>
              )}
              {(authUser.role === 'admin' || authUser.role === 'owner') && (
                <Link
                  to="/admin"
                  className="min-h-[46px] px-6 rounded-full bg-primary/15 border border-primary text-primary font-label text-label-lg inline-flex items-center"
                >
                  پنل مدیریت
                </Link>
              )}
              {authUser.role === 'barber' && (
                <Link
                  to="/barber-panel"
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
                  راه‌اندازی یک‌باره مالک پلتفرم
                </span>
                <h1 className="font-headline text-headline-md text-pearl">
                  ایجاد حساب مالک (Owner)
                </h1>
              </div>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              هنوز هیچ مالکی برای سامانه ثبت نشده است. این فرم فقط یک‌بار برای صاحب اصلی پلتفرم قابل استفاده است و پس از ثبت به‌صورت دائمی قفل می‌شود.
            </p>
            {errorMsg && (
              <div className="p-3 rounded-lg bg-error/15 border border-error/40 text-error font-body text-body-md">
                {errorMsg}
              </div>
            )}
            <form onSubmit={handleBootstrapOwner} className="flex flex-col gap-4">
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="نام و نام خانوادگی مالک"
                className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
              />
              <input
                type="email"
                required
                dir="ltr"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@arayeshgahyar.ir"
                className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface"
              />
              <input
                type="tel"
                required
                dir="ltr"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="09170000001"
                className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-password" className="font-label text-label-md text-on-surface">
                  رمز عبور امن مالک (حداقل ۱۰ کاراکتر)
                </label>
                <PasswordInput
                  id="owner-password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="حداقل ۱۰ کاراکتر ترکیبی از حروف و عدد"
                  showStrengthHint
                />
              </div>
              {policyConsentBlock}
              <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  verified_user
                </span>
                <span>{loading ? 'در حال ثبت نهایی مالک...' : 'تأیید، ثبت حساب مالک و ورود به پنل'}</span>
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
                    ? 'راهنما: اگر پیش‌تر حساب ساخته‌اید، با ایمیل و رمز عبور وارد شوید تا به نوبت‌ها و سبد خرید خود دسترسی داشته باشید.'
                    : tab === 'register'
                      ? 'راهنما: با ساخت حساب دائمی، سابقه نوبت‌ها، سفارش‌ها و امکان ثبت نظر پس از مراجعه برای شما فعال می‌شود.'
                      : 'راهنما: برای رزرو سریع یا خرید بدون ساخت حساب دائمی از ورود مهمان استفاده کنید.'}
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
                <h2 className="font-title text-title-md text-pearl">تأیید دو مرحله‌ای (2FA)</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  کد ۶ رقمی برنامه Authenticator یا یکی از کدهای بازیابی حساب خود را وارد کنید.
                </p>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456 یا کد بازیابی"
                  className="min-h-[48px] px-4 text-center bg-surface-container-low border border-outline rounded-md text-on-surface tracking-widest tabular-nums"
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
              <form onSubmit={handleLogin} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="login-email" className="font-label text-label-md text-on-surface">
                    ایمیل ثبت‌شده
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
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface focus:border-primary focus:outline-none"
                  />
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
                    placeholder="••••••••"
                    showStrengthHint
                  />
                </div>
                {policyConsentBlock}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    login
                  </span>
                  <span>{loading ? 'در حال بررسی اطلاعات...' : 'تأیید و ورود به حساب کاربری'}</span>
                </button>
              </form>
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
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل (۱۱ رقمی)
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
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-email" className="font-label text-label-md text-on-surface">
                      ایمیل معتبر
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="reza@example.com"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface focus:border-primary focus:outline-none"
                    />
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
                    placeholder="حداقل ۸ کاراکتر ترکیبی"
                    showStrengthHint
                  />
                </div>
                {policyConsentBlock}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    person_add
                  </span>
                  <span>{loading ? 'در حال ساخت حساب...' : 'ثبت‌نام و ورود به حساب'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleGuestContinue} className="flex flex-col gap-4">
                <p className="font-body text-body-md text-on-surface-variant">
                  در حالت مهمان، نشست شما در همین مرورگر ثبت می‌شود تا بدون ساخت حساب کاربری بتوانید نوبت رزرو کنید یا خرید انجام دهید.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="نام نمایشی شما (اختیاری)"
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface focus:border-primary focus:outline-none"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="شماره تماس برای هماهنگی (اختیاری)"
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
                {policyConsentBlock}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 transition-transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    arrow_back
                  </span>
                  <span>{loading ? 'در حال آماده‌سازی...' : 'ورود سریع به‌عنوان مهمان'}</span>
                </button>
              </form>
            )}
          </section>
        )}
      </main>
    </Layout>
  );
}
