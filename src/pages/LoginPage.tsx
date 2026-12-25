import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BotProtectionWidget, preloadTurnstileScript } from '../components/BotProtectionWidget';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { Layout } from '../components/Layout';
import { PasswordInput } from '../components/PasswordInput';
import { PasswordStrength } from '../components/PasswordStrength';
import { assessPassword } from '../lib/password';
import { SafeImage } from '../components/SafeImage';
import { StatusAlert } from '../components/StatusAlert';
import { OtpCodeInput } from '../components/OtpCodeInput';
import { useApp } from '../context/AppContext';
import { apiFetch, type AuthUser, type BotProtectionPayload, type UserRole } from '../lib/api';
import { PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

type ViewMode = 'signin' | 'register' | 'forgot' | 'guest';
type SignInMethod = 'password' | 'otp';

const ROLE_LABEL_FA: Record<UserRole, string> = {
  owner: 'مالک پلتفرم',
  admin: 'مدیر سامانه',
  barber: 'آرایشگر و مدیر سالن',
  customer: 'مشتری',
};

function getDefaultDestinationForRole(role: UserRole): string {
  if (role === 'owner') return PORTAL_ROUTES.owner;
  if (role === 'admin') return PORTAL_ROUTES.admin;
  if (role === 'barber') return PORTAL_ROUTES.barber;
  return '/account';
}

interface LoginPageProps {
  initialView?: ViewMode;
}

export function LoginPage({ initialView = 'signin' }: LoginPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const {
    authUser,
    needsOwnerSetup,
    refreshAuth,
    logout,
    openLegalModal,
    cookieConsent,
    saveCookieConsent,
    securityConfig,
    siteSettings,
  } = useApp();

  const nextParam = searchParams.get('next');
  const safeNextParam =
    nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : undefined;
  const returnTo = (location.state as { from?: string } | null)?.from || safeNextParam;
  const queryMode = searchParams.get('mode');
  const resolvedInitialView: ViewMode =
    queryMode === 'forgot' || queryMode === 'guest' || queryMode === 'signin' || queryMode === 'register'
      ? queryMode
      : initialView;

  const [viewMode, setViewMode] = useState<ViewMode>(resolvedInitialView);
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('password');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // First-run owner bootstrap
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  // Sign-in state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');

  // Forgot password recovery state
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [devResetHint, setDevResetHint] = useState<string | null>(null);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Guest entry state
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  // Mandatory legal consent + anti-bot state
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [botPayload, setBotPayload] = useState<BotProtectionPayload>({});
  const [botResetKey, setBotResetKey] = useState(0);

  useEffect(() => {
    void preloadTurnstileScript().catch(() => undefined);
  }, []);

  useEffect(() => {
    const modeParam = searchParams.get('mode');
    const targetView: ViewMode =
      modeParam === 'forgot' || modeParam === 'guest' || modeParam === 'signin' || modeParam === 'register'
        ? modeParam
        : initialView;
    setViewMode(targetView);
    setErrorMsg(null);
    setInfoMsg(null);
  }, [initialView, searchParams, location.pathname]);

  const switchView = (next: ViewMode) => {
    setViewMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setOtpSent(false);
    setEmailOtpCode('');
    setDevOtpHint(null);
    if (next === 'forgot') {
      setResetEmail((prev) => loginEmail.trim() || prev);
      setResetSent(false);
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setDevResetHint(null);
    }
    setBotResetKey((k) => k + 1);
  };

  const navigateAfterAuth = (user: AuthUser) => {
    if (
      returnTo &&
      returnTo !== '/login' &&
      returnTo !== '/register' &&
      returnTo !== '/signup' &&
      returnTo !== '/signin'
    ) {
      navigate(returnTo, { replace: true });
      return;
    }
    navigate(getDefaultDestinationForRole(user.role), { replace: true });
  };

  const ensurePolicyChecked = () => {
    if (!acceptedPolicies) {
      setErrorMsg('برای ساخت حساب، پذیرش شرایط استفاده و حریم خصوصی لازم است.');
      return false;
    }
    return true;
  };

  const handleGoogleSuccess = async (user: AuthUser) => {
    setErrorMsg(null);
    await refreshAuth();
    navigateAfterAuth(user);
  };

  const handleGoogleRequires2FA = (token: string, message?: string) => {
    setErrorMsg(null);
    setInfoMsg(message || 'حساب شما دارای ورود دومرحله‌ای است؛ کد ۶ رقمی را وارد کنید.');
    setChallengeToken(token);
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

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (/\s/.test(loginPassword) || loginPassword.length < 6) {
      setErrorMsg('رمز عبور کمتر از ۶ کاراکتر یا دارای فاصله پذیرفته نمی‌شود.');
      return;
    }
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
      setInfoMsg(res.message || 'کد ورود ۶ رقمی به ایمیل شما ارسال شد.');
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد ورود انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmailOtp = async (e?: React.FormEvent, codeOverride?: string) => {
    e?.preventDefault();
    if (loading) return;
    setErrorMsg(null);
    setInfoMsg(null);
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
          code: (codeOverride ?? emailOtpCode).trim(),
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
      setErrorMsg(err instanceof Error ? err.message : 'کد واردشده نادرست یا منقضی شده است.');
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

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        message?: string;
        devResetHint?: string;
      }>('/api/v1/auth/password/forgot', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail.trim(),
          ...botPayload,
        }),
      });
      setResetSent(true);
      setResetCode('');
      setDevResetHint(res.devResetHint || null);
      setInfoMsg(res.message || 'کد ۶ رقمی بازیابی به ایمیل ثبت‌شده ارسال شد.');
    } catch (err) {
      setBotResetKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد بازیابی انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const resetPw = assessPassword(resetNewPassword, 6);
    if (!resetPw.valid) { setErrorMsg(resetPw.message); return; }
    if (resetNewPassword !== resetConfirmPassword) {
      setErrorMsg('رمز عبور جدید و تکرار آن یکسان نیستند.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>('/api/v1/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail.trim(),
          code: resetCode.trim(),
          new_password: resetNewPassword,
        }),
      });
      setViewMode('signin');
      setSignInMethod('password');
      setLoginEmail(resetEmail.trim());
      setLoginPassword('');
      setResetSent(false);
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setDevResetHint(null);
      setBotResetKey((k) => k + 1);
      setInfoMsg(res.message || 'رمز عبور شما تغییر یافت. اکنون با رمز جدید وارد شوید.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تغییر رمز عبور انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const pw = assessPassword(regPassword, 6);
    if (!pw.valid) { setErrorMsg(pw.message); return; }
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
      setErrorMsg(err instanceof Error ? err.message : 'ثبت‌نام انجام نشد.');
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

  const legalConsentRow = (prefix: string) => (
    <label htmlFor="login-legal-consent" className="flex items-start gap-2.5 px-1 py-1 cursor-pointer">
      <input
        id="login-legal-consent"
        type="checkbox"
        required
        checked={acceptedPolicies}
        onChange={(e) => {
          setAcceptedPolicies(e.target.checked);
          if (e.target.checked) setErrorMsg(null);
        }}
        className="mt-1 w-4 h-4 accent-[#19e6e6] rounded shrink-0 cursor-pointer"
      />
      <span className="font-body text-body-sm text-on-surface-variant leading-relaxed">
        {prefix}{' '}
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); openLegalModal('terms'); }}
          className="text-primary hover:underline"
        >
          شرایط استفاده
        </button>{' '}
        و{' '}
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); openLegalModal('privacy'); }}
          className="text-primary hover:underline"
        >
          حریم خصوصی
        </button>{' '}
        آرایشگاه‌یار را می‌پذیرم.
      </span>
    </label>
  );

  const implicitConsentNote = (
    <p className="font-label text-label-sm text-on-surface-variant text-center leading-relaxed">
      با ورود،{' '}
      <button type="button" onClick={() => openLegalModal('terms')} className="text-primary hover:underline">
        شرایط استفاده
      </button>{' '}
      و{' '}
      <button type="button" onClick={() => openLegalModal('privacy')} className="text-primary hover:underline">
        حریم خصوصی
      </button>{' '}
      را می‌پذیرید.
    </p>
  );

  const headingText = challengeToken
    ? 'تأیید دو مرحله‌ای'
    : viewMode === 'signin'
      ? 'ورود به حساب'
      : viewMode === 'register'
        ? 'ساخت حساب کاربری'
        : viewMode === 'forgot'
          ? 'بازیابی رمز عبور'
          : 'ورود سریع مهمان';

  const subtitleText = challengeToken
    ? 'کد یک‌بارمصرف برنامه تأیید هویت را وارد کنید.'
    : viewMode === 'signin'
      ? 'ایمیل و رمز عبور خود را وارد کنید.'
      : viewMode === 'register'
        ? 'در کمتر از یک دقیقه حساب بسازید.'
        : viewMode === 'forgot'
          ? 'کد تأیید به ایمیل ثبت‌شده در حساب شما ارسال می‌شود.'
          : 'بدون ساخت حساب، سریع نوبت بگیرید یا سفارش خود را ثبت کنید.';

  return (
    <Layout withAmbientGlow>
      <main id="main-content" className="ay-auth-shell">
        {authUser ? (
          <section className="bg-surface-container/90 backdrop-blur-md border border-primary/40 rounded-2xl p-5 sm:p-gutter-xl flex flex-col gap-5 text-center items-center shadow-2xl">
            {!siteSettings.appearance.hideSiteLogo && (
              <SafeImage
                src={resolveSiteLogo(siteSettings)}
                alt="لوگوی آرایشگاه‌یار"
                className="w-16 h-16 rounded-full object-cover border border-gold-verified/50"
              />
            )}
            <div className="flex flex-col gap-1.5">
              <span className="inline-block self-center px-3 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                {ROLE_LABEL_FA[authUser.role]}
              </span>
              <h1 className="font-headline text-headline-md text-pearl mt-1">
                خوش آمدید، {authUser.full_name}
              </h1>
              <p className="font-body text-body-md text-on-surface-variant" dir="ltr">
                {authUser.email || authUser.phone}
              </p>
            </div>

            <div className="flex flex-col gap-2.5 w-full pt-1">
              <Link
                to={getDefaultDestinationForRole(authUser.role)}
                className="btn-press min-h-[48px] px-6 rounded-xl bg-primary text-on-primary font-label text-label-lg inline-flex items-center justify-center"
              >
                {authUser.role === 'owner'
                  ? 'ورود به پنل مالک'
                  : authUser.role === 'admin'
                    ? 'ورود به پنل مدیریت'
                    : authUser.role === 'barber'
                      ? 'ورود به پنل سالن و آرایشگر'
                      : 'مشاهده حساب کاربری و نوبت‌ها'}
              </Link>

              {authUser.role !== 'customer' && (
                <Link
                  to="/account"
                  className="btn-press min-h-[46px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md inline-flex items-center justify-center hover:border-primary"
                >
                  حساب کاربری، اطلاعات و امنیت
                </Link>
              )}

              <button
                type="button"
                onClick={() => void logout()}
                className="btn-press min-h-[44px] px-5 rounded-xl bg-surface-container-low border border-error/40 text-error font-label text-label-md hover:bg-error/10"
              >
                خروج از حساب کاربری
              </button>
            </div>
          </section>
        ) : needsOwnerSetup ? (
          <section className="bg-surface-container/90 backdrop-blur-md border border-primary/50 rounded-2xl p-5 sm:p-gutter-xl flex flex-col gap-5 shadow-2xl">
            <div className="flex items-center gap-3">
              {!siteSettings.appearance.hideSiteLogo && (
                <SafeImage
                  src={resolveSiteLogo(siteSettings)}
                  alt="لوگوی آرایشگاه‌یار"
                  className="w-12 h-12 rounded-full object-cover border border-gold-verified/50 shrink-0"
                />
              )}
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-primary/15 text-primary font-label text-label-sm mb-1">
                  راه‌اندازی اولیه
                </span>
                <h1 className="font-headline text-headline-sm text-pearl">ساخت حساب مالک پلتفرم</h1>
              </div>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              این صفحه فقط یک بار برای ایجاد حساب مالک اصلی سایت فعال است و بلافاصله بسته می‌شود.
            </p>
            {errorMsg && (
              <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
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
                  name="name" autoComplete="name" placeholder="نام کامل خود را بنویسید"
                  className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-email" className="font-label text-label-md text-on-surface">
                  ایمیل ورود مالک
                </label>
                <input
                  id="owner-email"
                  type="email" name="email" autoComplete="email"
                  required
                  dir="ltr"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-phone" className="font-label text-label-md text-on-surface">
                  شماره موبایل
                </label>
                <input
                  id="owner-phone"
                  type="tel" name="tel" autoComplete="tel" inputMode="tel"
                  required
                  dir="ltr"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="09170000001"
                  className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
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
                  placeholder="حداقل ۱۰ کاراکتر"
                />
              </div>
              {legalConsentRow('با ساخت حساب،')}
              <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} />
              <button
                type="submit"
                disabled={loading}
                className="btn-cta-primary btn-press min-h-[48px] px-6 rounded-xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-60"
              >
                {loading ? 'در حال ثبت...' : 'ساخت حساب مالک و ورود'}
              </button>
            </form>
          </section>
        ) : (
          <section className="ay-auth-card">
            <div className="ay-auth-head">
              {!siteSettings.appearance.hideSiteLogo && (
                <SafeImage
                  src={resolveSiteLogo(siteSettings)}
                  alt="لوگوی آرایشگاه‌یار"
                  className="ay-auth-logo"
                />
              )}
              <div className="flex flex-col items-center gap-1">
                <h1 className="ay-auth-title">{headingText}</h1>
                <p className="ay-auth-subtitle">{subtitleText}</p>
              </div>
            </div>

            
            {errorMsg && (
              <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
            )}
            {infoMsg && (
              <StatusAlert variant="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
            )}

            {challengeToken ? (
              <form onSubmit={handleVerify2FA} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="login-2fa-code" className="font-label text-label-md text-on-surface">
                    کد ۶ رقمی یا کد پشتیبان حساب
                  </label>
                  <input
                    id="login-2fa-code"
                    type="text"
                    required
                    dir="ltr"
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="min-h-[48px] px-4 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setChallengeToken(null);
                      setTotpCode('');
                      setErrorMsg(null);
                    }}
                    className="btn-press min-h-[46px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                  >
                    بازگشت
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-press flex-1 min-h-[46px] rounded-xl bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
                  >
                    {loading ? 'در حال بررسی...' : 'تأیید و ورود'}
                  </button>
                </div>
              </form>
            ) : viewMode === 'signin' ? (
              <div className="flex flex-col gap-4">
                <GoogleSignInButton
                  clientId={securityConfig.googleClientId}
                  onSuccess={handleGoogleSuccess}
                  onRequires2FA={handleGoogleRequires2FA}
                  onError={(msg) => {
                    setInfoMsg(null);
                    setErrorMsg(msg);
                  }}
                  disabled={loading}
                />
                <div className="ay-auth-divider"><span>یا</span></div>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-low border border-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      setSignInMethod('password');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setOtpSent(false);
                      setDevOtpHint(null);
                      setBotResetKey((k) => k + 1);
                    }}
                    className={`min-h-[38px] px-3 rounded-lg font-label text-label-sm transition-colors ${
                      signInMethod === 'password'
                        ? 'bg-surface-container border border-primary/50 text-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    ورود با رمز عبور
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignInMethod('otp');
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setOtpSent(false);
                      setDevOtpHint(null);
                      setBotResetKey((k) => k + 1);
                    }}
                    className={`min-h-[38px] px-3 rounded-lg font-label text-label-sm transition-colors ${
                      signInMethod === 'otp'
                        ? 'bg-surface-container border border-primary/50 text-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    کد یک‌بارمصرف ایمیل
                  </button>
                </div>

                {signInMethod === 'password' ? (
                  <form onSubmit={handlePasswordLogin} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="login-email" className="font-label text-label-md text-on-surface">
                        ایمیل
                      </label>
                      <input
                        id="login-email" name="username"
                        type="email"
                        required
                        dir="ltr"
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="login-password" className="font-label text-label-md text-on-surface">
                          رمز عبور
                        </label>
                        <button
                          type="button"
                          onClick={() => switchView('forgot')}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          فراموشی رمز عبور؟
                        </button>
                      </div>
                      <PasswordInput
                        id="login-password"
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="رمز عبور خود را وارد کنید"
                        inputClassName="rounded-xl"
                      />
                    </div>

                    <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} compact />

                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-cta-primary btn-press min-h-[48px] px-6 rounded-xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-60"
                    >
                      {loading ? 'در حال بررسی...' : 'ورود'}
                    </button>
                    {implicitConsentNote}
                    <p className="font-label text-label-md text-on-surface-variant text-center">
                      حساب ندارید؟{' '}
                      <button
                        type="button"
                        onClick={() => navigate({ pathname: '/register', search: location.search })}
                        className="text-primary font-bold hover:underline"
                      >
                        ساخت حساب
                      </button>
                    </p>
                  </form>
                ) : !otpSent ? (
                  <form onSubmit={handleRequestEmailOtp} className="flex flex-col gap-4">
                    {securityConfig?.emailOtpReady === false && (
                      <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm">
                        ورود با کد یک‌بارمصرف ایمیل در حال حاضر فعال نیست؛ لطفاً با رمز عبور وارد شوید.
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="otp-login-email" className="font-label text-label-md text-on-surface">
                        ایمیل ثبت‌شده حساب
                      </label>
                      <input
                        id="otp-login-email" name="username"
                        type="email"
                        required
                        dir="ltr"
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} compact />
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-press min-h-[48px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg inline-flex items-center justify-center disabled:opacity-60"
                    >
                      {loading ? 'در حال ارسال کد...' : 'ارسال کد یک‌بارمصرف به ایمیل'}
                    </button>
                    {implicitConsentNote}
                    <p className="font-label text-label-md text-on-surface-variant text-center">
                      حساب ندارید؟{' '}
                      <button
                        type="button"
                        onClick={() => navigate({ pathname: '/register', search: location.search })}
                        className="text-primary font-bold hover:underline"
                      >
                        ساخت حساب
                      </button>
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyEmailOtp} className="flex flex-col gap-4">
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant">
                      کد ۶ رقمی برای <strong dir="ltr" className="text-pearl">{loginEmail}</strong> ارسال شد. در صورت نیافتن، پوشه هرزنامه را نیز بررسی کنید.
                    </div>
                    {devOtpHint && (
                      <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                        کد آزمایشی محیط توسعه: <strong dir="ltr">{devOtpHint}</strong>
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="otp-login-code" className="font-label text-label-md text-on-surface">
                        کد ۶ رقمی ارسال‌شده به ایمیل
                      </label>
                      <OtpCodeInput id="otp-login-code" value={emailOtpCode} disabled={loading}
                        onChange={setEmailOtpCode}
                        onComplete={(code) => void handleVerifyEmailOtp(undefined, code)} />
                      <p className="font-label text-label-sm text-on-surface-variant text-center">کد را بچسبانید یا تایپ کنید؛ با رقم ششم خودکار بررسی می‌شود.</p>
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
                        className="btn-press min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                      >
                        تغییر ایمیل
                      </button>
                      <button
                        type="submit"
                        disabled={loading || emailOtpCode.length !== 6}
                        className="btn-press flex-1 min-h-[46px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                      >
                        {loading ? 'در حال تأیید...' : 'تأیید و ورود'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : viewMode === 'forgot' ? (
              !resetSent ? (
                <form onSubmit={handleForgotRequest} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reset-email" className="font-label text-label-md text-on-surface">
                      ایمیل ثبت‌شده در حساب کاربری
                    </label>
                    <input
                      id="reset-email" name="email"
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} compact />
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => switchView('signin')}
                      className="btn-press min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                    >
                      بازگشت به ورود
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="btn-press flex-1 min-h-[46px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                    >
                      {loading ? 'در حال ارسال...' : 'ارسال کد بازیابی'}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleForgotConfirm} className="flex flex-col gap-4">
                  {/* Lets Google Password Manager offer a strong password for this account. */}
                  <input type="hidden" name="username" autoComplete="username" value={resetEmail} readOnly />
                  <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant">
                    کد بازیابی به <strong dir="ltr" className="text-pearl">{resetEmail}</strong> ارسال شد. کد ۶ رقمی و رمز عبور جدید خود را وارد کنید.
                  </div>
                  {devResetHint && (
                    <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                      کد آزمایشی محیط توسعه: <strong dir="ltr">{devResetHint}</strong>
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reset-code" className="font-label text-label-md text-on-surface">
                      کد بازیابی ۶ رقمی
                    </label>
                    <input
                      id="reset-code"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      dir="ltr"
                      autoComplete="one-time-code"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="min-h-[48px] px-4 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reset-new-pass" className="font-label text-label-md text-on-surface">
                      رمز عبور جدید (حداقل ۶ کاراکتر)
                    </label>
                    <PasswordInput
                      id="reset-new-pass"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="رمز عبور جدید را وارد کنید"
                      inputClassName="rounded-xl"
                    />
                    <PasswordStrength password={resetNewPassword} minLength={6} guide />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reset-confirm-pass" className="font-label text-label-md text-on-surface">
                      تکرار رمز عبور جدید
                    </label>
                    <PasswordInput
                      id="reset-confirm-pass"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      placeholder="تکرار رمز عبور جدید"
                      inputClassName="rounded-xl"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setResetSent(false);
                        setResetCode('');
                        setDevResetHint(null);
                        setErrorMsg(null);
                        setBotResetKey((k) => k + 1);
                      }}
                      className="btn-press min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                    >
                      ارسال مجدد
                    </button>
                    <button
                      type="submit"
                      disabled={loading || resetCode.length !== 6}
                      className="btn-press flex-1 min-h-[46px] px-6 rounded-xl bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                    >
                      {loading ? 'در حال ثبت...' : 'تغییر رمز و ورود'}
                    </button>
                  </div>
                </form>
              )
            ) : viewMode === 'register' ? (
              <form onSubmit={handleRegister} className="flex flex-col gap-4">
                <GoogleSignInButton
                  clientId={securityConfig.googleClientId}
                  label="ورود با google"
                  onSuccess={handleGoogleSuccess}
                  onRequires2FA={handleGoogleRequires2FA}
                  onError={(msg) => {
                    setInfoMsg(null);
                    setErrorMsg(msg);
                  }}
                  disabled={loading}
                />
                <div className="ay-auth-divider"><span>یا</span></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reg-name" className="font-label text-label-md text-on-surface">
                      نام و نام خانوادگی
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      name="name" autoComplete="name"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="نام کامل"
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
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
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-email" className="font-label text-label-md text-on-surface">
                    ایمیل
                  </label>
                  <input
                    id="reg-email" name="username"
                    type="email"
                    required
                    dir="ltr"
                    autoComplete="username"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-pass" className="font-label text-label-md text-on-surface">
                    رمز عبور (حداقل ۶ کاراکتر)
                  </label>
                  <PasswordInput
                    id="reg-pass"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="حداقل ۶ کاراکتر، بدون فاصله"
                    inputClassName="rounded-xl"
                  />
                  <PasswordStrength password={regPassword} minLength={6} guide />
                </div>
                {legalConsentRow('با ساخت حساب،')}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} compact />
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-cta-primary btn-press min-h-[48px] px-6 rounded-xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-60"
                >
                  {loading ? 'در حال ساخت حساب...' : 'ساخت حساب'}
                </button>
                <p className="font-label text-label-md text-on-surface-variant text-center">
                  حساب دارید؟{' '}
                  <button
                    type="button"
                    onClick={() => navigate({ pathname: '/login', search: location.search })}
                    className="text-primary font-bold hover:underline"
                  >
                    ورود
                  </button>
                </p>
              </form>
            ) : (
              <form onSubmit={handleGuestContinue} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="guest-name" className="font-label text-label-md text-on-surface">
                      نام شما (اختیاری)
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      name="name" autoComplete="name" value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="نام کامل"
                      className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="guest-phone" className="font-label text-label-md text-on-surface">
                      شماره موبایل (اختیاری)
                    </label>
                    <input
                      id="guest-phone"
                      type="tel" name="tel" autoComplete="tel" inputMode="tel"
                      dir="ltr"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="09171234567"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
                {legalConsentRow('با ادامه،')}
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} compact />
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => switchView('signin')}
                    className="btn-press min-h-[46px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                  >
                    بازگشت به ورود
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-cta-primary btn-press flex-1 min-h-[46px] px-6 rounded-xl font-label text-label-lg disabled:opacity-60"
                  >
                    {loading ? 'در حال آماده‌سازی...' : 'ادامه به‌عنوان مهمان'}
                  </button>
                </div>
              </form>
            )}

            {!challengeToken && (viewMode === 'signin' || viewMode === 'register') && (
              <div className="pt-3 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2 font-label text-label-sm">
                <button
                  type="button"
                  onClick={() => switchView('guest')}
                  className="text-on-surface-variant hover:text-primary transition-colors"
                >
                  ورود سریع به‌عنوان مهمان
                </button>
                <Link to="/partner-register" className="text-primary hover:underline">
                  همکاری آرایشگاه‌ها و ثبت سالن
                </Link>
              </div>
            )}
          </section>
        )}
        <p className="ay-auth-foot mt-5">🔒 ورود امن آرایشگاه‌یار · اطلاعات شما رمزنگاری‌شده نگهداری می‌شود</p>
      </main>
    </Layout>
  );
}
