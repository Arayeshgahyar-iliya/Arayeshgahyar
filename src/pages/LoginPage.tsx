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
import { SettingsGroup, SettingsRow } from '../components/dashboard/PanelSettings';
import { useApp } from '../context/AppContext';
import { apiFetch, type AuthUser, type BotProtectionPayload, type UserRole } from '../lib/api';
import { PORTAL_ROUTES } from '../lib/routes';
import { resolveSiteLogo } from '../lib/telegram';

type ViewMode = 'signin' | 'register' | 'forgot' | 'guest';
type SignInMethod = 'password' | 'otp';
type TwoFactorInfo = { methods: { totp: boolean; emailOtp: boolean }; maskedEmail: string | null };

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
  const [twoFactor, setTwoFactor] = useState<TwoFactorInfo | null>(null);
  const [twoFaMethod, setTwoFaMethod] = useState<'totp' | 'email_otp'>('totp');
  const [twoFaEmailSent, setTwoFaEmailSent] = useState(false);
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [resendIn, setResendIn] = useState(0);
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
    if (resendIn <= 0) return;
    const t = window.setTimeout(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendIn]);

  const startTwoFactor = (token: string, info?: TwoFactorInfo) => {
    setChallengeToken(token);
    setTwoFactor(info ?? { methods: { totp: true, emailOtp: false }, maskedEmail: null });
    setTwoFaMethod(info && !info.methods.totp && info.methods.emailOtp ? 'email_otp' : 'totp');
    setTwoFaEmailSent(false);
    setUseRecoveryCode(false);
    setTotpCode('');
  };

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
      setErrorMsg('برای ادامه، تیک پذیرش شرایط استفاده و حریم خصوصی را بزنید.');
      return false;
    }
    return true;
  };

  const handleGoogleSuccess = async (user: AuthUser) => {
    setErrorMsg(null);
    await refreshAuth();
    navigateAfterAuth(user);
  };

  const handleGoogleRequires2FA = (token: string, message?: string, info?: TwoFactorInfo) => {
    setErrorMsg(null);
    setInfoMsg(message || 'حساب شما دارای ورود دو مرحله‌ای است؛ روش تأیید را انتخاب کنید.');
    startTwoFactor(token, info);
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
          accept_policies: acceptedPolicies,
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
        twoFactor?: TwoFactorInfo;
        user?: AuthUser;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          accept_policies: acceptedPolicies,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          ...botPayload,
        }),
      });

      if (res.requires2FA && res.challengeToken) {
        startTwoFactor(res.challengeToken, res.twoFactor);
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
          accept_policies: acceptedPolicies,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
          ...botPayload,
        }),
      });
      setOtpSent(true);
      setResendIn(60);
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
        twoFactor?: TwoFactorInfo;
        user?: AuthUser;
      }>('/api/v1/auth/email-otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          code: (codeOverride ?? emailOtpCode).trim(),
          accept_policies: acceptedPolicies,
          cookies_preferences: cookieConsent?.cookiesPreferences ?? true,
        }),
      });

      if (res.requires2FA && res.challengeToken) {
        startTwoFactor(res.challengeToken, res.twoFactor);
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

  const handleRequest2faEmailCode = async () => {
    if (!challengeToken || loading) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; maskedEmail?: string | null; devOtpHint?: string }>(
        '/api/v1/auth/2fa/email-otp/request-login',
        { method: 'POST', body: JSON.stringify({ challengeToken }) }
      );
      setTwoFaEmailSent(true);
      setTotpCode('');
      setResendIn(60);
      setInfoMsg(res.devOtpHint
        ? `کد آزمایشی محیط توسعه: ${res.devOtpHint}`
        : `کد ۶ رقمی به ${res.maskedEmail ?? 'ایمیل حساب'} ارسال شد؛ هرزنامه را هم ببینید.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ارسال کد ایمیل انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify2FA = async (e?: React.FormEvent, codeOverride?: string) => {
    e?.preventDefault();
    if (!challengeToken || loading) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/v1/auth/2fa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken,
          code: (codeOverride ?? totpCode).trim(),
          method: useRecoveryCode ? 'recovery' : twoFaMethod,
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
          accept_policies: acceptedPolicies,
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
          accept_policies: acceptedPolicies,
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
    <label htmlFor="login-legal-consent" className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant cursor-pointer hover:border-primary transition-colors">
      <input
        id="login-legal-consent"
        type="checkbox"
        required
        checked={acceptedPolicies}
        onChange={(e) => {
          setAcceptedPolicies(e.target.checked);
          if (e.target.checked) setErrorMsg(null);
        }}
        className="mt-0.5 w-5 h-5 accent-[#19e6e6] rounded shrink-0 cursor-pointer"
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
    ? 'روش تأیید را انتخاب کنید و کد ۶ رقمی را وارد کنید.'
    : viewMode === 'forgot'
      ? 'کد تأیید به ایمیل حساب ارسال می‌شود.'
      : viewMode === 'guest'
        ? 'بدون ساخت حساب ادامه دهید.'
        : '';

  return (
    <Layout withAmbientGlow>
      <main id="main-content" className="ay-auth-shell">
        {authUser ? (
          <section className="bg-surface-container/90 backdrop-blur-md border border-primary/40 rounded-3xl p-4 sm:p-gutter-xl flex flex-col gap-4 shadow-2xl w-full">
            <div className="flex items-center gap-3 min-w-0">
              {!siteSettings.appearance.hideSiteLogo && (
                <SafeImage
                  src={resolveSiteLogo(siteSettings)}
                  alt="لوگوی آرایشگاه‌یار"
                  className="w-12 h-12 rounded-full object-cover border border-gold-verified/50 shrink-0"
                />
              )}
              <div className="min-w-0">
                <h1 className="font-headline text-title-lg text-pearl truncate">
                  {authUser.full_name}
                </h1>
                <p className="font-label text-label-sm text-on-surface-variant truncate" dir="ltr">
                  {authUser.email || authUser.phone}
                </p>
              </div>
              <span className="mr-auto shrink-0 px-2.5 py-1 rounded-full bg-primary/15 text-primary font-label text-label-sm">
                {ROLE_LABEL_FA[authUser.role]}
              </span>
            </div>
            <SettingsGroup>
              <SettingsRow
                label={
                  authUser.role === 'owner'
                    ? 'پنل مالک'
                    : authUser.role === 'admin'
                      ? 'پنل مدیریت'
                      : authUser.role === 'barber'
                        ? 'پنل سالن و آرایشگر'
                        : 'حساب کاربری و نوبت‌ها'
                }
                icon="dashboard"
                value="بخش اصلی شما"
                to={getDefaultDestinationForRole(authUser.role)}
              />
              {authUser.role !== 'customer' && (
                <SettingsRow label="حساب کاربری و امنیت" icon="person" to="/account" />
              )}
            </SettingsGroup>
            <SettingsGroup className="!border-error/35">
              <SettingsRow label="خروج از حساب" icon="logout" danger onClick={() => void logout()} />
            </SettingsGroup>
          </section>
        ) : needsOwnerSetup ? (
          <section className="bg-surface-container/90 backdrop-blur-md border border-primary/50 rounded-3xl p-4 sm:p-gutter-xl flex flex-col gap-3 shadow-2xl w-full">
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
              فقط برای ساخت حساب مالک؛ یک‌بار فعال است.
            </p>
            {errorMsg && (
              <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
            )}
            <form onSubmit={handleBootstrapOwner} className="flex flex-col gap-3">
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
                {loading ? 'در حال ساخت حساب مالک…' : 'ساخت حساب مالک و ورود به حساب'}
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
              <div className="flex flex-col items-center lg:items-start gap-1">
                <h1 className="ay-auth-title">{headingText}</h1>
                {subtitleText && <p className="ay-auth-subtitle">{subtitleText}</p>}
              </div>
            </div>

            
            {errorMsg && (
              <StatusAlert variant="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
            )}
            {infoMsg && (
              <StatusAlert variant="success" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
            )}

            {challengeToken ? (
              <form onSubmit={handleVerify2FA} className="flex flex-col gap-3">
                <SettingsGroup title="روش تأیید">
                  {twoFactor?.methods.totp !== false && (
                    <SettingsRow
                      label="برنامه کدساز"
                      icon="phonelink_lock"
                      value={twoFaMethod === 'totp' ? 'انتخاب‌شده' : 'کد ۶ رقمی'}
                      active={twoFaMethod === 'totp'}
                      onClick={() => { setTwoFaMethod('totp'); setTotpCode(''); setErrorMsg(null); }}
                    />
                  )}
                  {twoFactor?.methods.emailOtp && (
                    <SettingsRow
                      label="کد ایمیل"
                      icon="mail"
                      value={twoFactor.maskedEmail ?? 'ایمیل حساب'}
                      active={twoFaMethod === 'email_otp'}
                      onClick={() => { setTwoFaMethod('email_otp'); setTotpCode(''); setErrorMsg(null); }}
                    />
                  )}
                </SettingsGroup>

                {twoFaMethod === 'email_otp' && !twoFaEmailSent ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleRequest2faEmailCode()}
                    className="btn-cta-primary btn-press min-h-[48px] px-6 rounded-xl font-label text-label-lg disabled:opacity-60"
                  >
                    {loading ? 'در حال ارسال کد…' : `ارسال کد به ${twoFactor?.maskedEmail ?? 'ایمیل حساب'}`}
                  </button>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="login-2fa-code" className="font-label text-label-md text-on-surface">
                      {twoFaMethod === 'email_otp' ? 'کد ۶ رقمی ایمیل' : 'کد ۶ رقمی برنامه یا کد پشتیبان'}
                    </label>
                    {useRecoveryCode ? (
                      <input
                        id="login-2fa-code"
                        type="text"
                        required
                        dir="ltr"
                        name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder="کد پشتیبان"
                        className="min-h-[48px] px-4 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest focus:border-primary focus:outline-none"
                      />
                    ) : (
                    <OtpCodeInput
                      id="login-2fa-code"
                      value={totpCode}
                      disabled={loading}
                      state={errorMsg ? 'error' : 'idle'}
                      onChange={(v) => { setTotpCode(v); if (errorMsg) setErrorMsg(null); }}
                      onComplete={(code) => void handleVerify2FA(undefined, code)}
                    />
                    )}
                    <p className="font-label text-label-sm text-on-surface-variant text-center">
                      {useRecoveryCode ? 'کد پشتیبان یک‌بارمصرف است.' : 'با رقم ششم خودکار بررسی می‌شود.'}
                    </p>
                    {twoFaMethod === 'totp' && (
                      <button
                        type="button"
                        onClick={() => { setUseRecoveryCode((v) => !v); setTotpCode(''); setErrorMsg(null); }}
                        className="self-center font-label text-label-md text-primary hover:underline"
                      >
                        {useRecoveryCode ? 'استفاده از کد برنامه کدساز' : 'کد پشتیبان دارم'}
                      </button>
                    )}
                    {twoFaMethod === 'email_otp' && (
                      <button
                        type="button"
                        disabled={loading || resendIn > 0}
                        onClick={() => void handleRequest2faEmailCode()}
                        className="self-center font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
                      >
                        {resendIn > 0 ? `ارسال دوباره کد تا ${resendIn} ثانیه دیگر` : 'ارسال دوباره کد به ایمیل'}
                      </button>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setChallengeToken(null);
                      setTwoFactor(null);
                      setTotpCode('');
                      setErrorMsg(null);
                    }}
                    className="btn-press min-h-[46px] px-5 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-md"
                  >
                    بازگشت به ورود
                  </button>
                  <button
                    type="submit"
                    disabled={loading || (twoFaMethod === 'email_otp' && !twoFaEmailSent)}
                    className="btn-press flex-1 min-h-[46px] rounded-xl bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
                  >
                    {loading ? 'در حال بررسی کد…' : 'تأیید کد و ورود به حساب'}
                  </button>
                </div>
              </form>
            ) : viewMode === 'signin' ? (
              <div className="flex flex-col gap-3">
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
                  acceptPolicies={true}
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
                    aria-pressed={signInMethod === 'password'}
                    className={`min-h-[44px] px-2 rounded-lg font-label text-label-sm transition-colors ${
                      signInMethod === 'password'
                        ? 'bg-primary text-on-primary font-bold'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    رمز عبور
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
                    aria-pressed={signInMethod === 'otp'}
                    className={`min-h-[44px] px-2 rounded-lg font-label text-label-sm transition-colors ${
                      signInMethod === 'otp'
                        ? 'bg-primary text-on-primary font-bold'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    کد ایمیل
                  </button>
                </div>

                {signInMethod === 'password' ? (
                  <form onSubmit={handlePasswordLogin} className="flex flex-col gap-3">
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
                      {loading ? 'در حال ورود به حساب…' : 'ورود به حساب'}
                    </button>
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
                  <form onSubmit={handleRequestEmailOtp} className="flex flex-col gap-3">
                    {securityConfig?.emailOtpReady === false && (
                      <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm">
                        کد ایمیل فعلاً فعال نیست؛ با رمز عبور وارد شوید.
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="otp-login-email" className="font-label text-label-md text-on-surface">
                        ایمیل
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
                      {loading ? 'در حال ارسال…' : 'ارسال کد به ایمیل'}
                    </button>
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
                  <form onSubmit={handleVerifyEmailOtp} className="flex flex-col gap-3">
                    <SettingsGroup title="کد ورود ایمیل">
                      <SettingsRow label="ایمیل مقصد" icon="mail" value={<span dir="ltr">{loginEmail}</span>} />
                      <SettingsRow label="اعتبار کد" icon="schedule" value="۱۰ دقیقه" />
                    </SettingsGroup>
                    <p className="font-label text-label-sm text-on-surface-variant text-center">هرزنامه را هم ببینید.</p>
                    {devOtpHint && (
                      <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                        کد آزمایشی محیط توسعه: <strong dir="ltr">{devOtpHint}</strong>
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="otp-login-code" className="font-label text-label-md text-on-surface">
                        کد ۶ رقمی
                      </label>
                      <OtpCodeInput id="otp-login-code" value={emailOtpCode} disabled={loading}
                        state={errorMsg ? 'error' : 'idle'}
                        onChange={(v) => { setEmailOtpCode(v); if (errorMsg) setErrorMsg(null); }}
                        onComplete={(code) => void handleVerifyEmailOtp(undefined, code)} />
                      <p className="font-label text-label-sm text-on-surface-variant text-center">با رقم ششم خودکار بررسی می‌شود.</p>
                      <button
                        type="button"
                        disabled={loading || resendIn > 0}
                        onClick={() => {
                          setOtpSent(false);
                          setEmailOtpCode('');
                          setDevOtpHint(null);
                          setErrorMsg(null);
                          setInfoMsg(null);
                          setBotResetKey((k) => k + 1);
                        }}
                        className="self-center font-label text-label-md text-primary hover:underline disabled:text-on-surface-variant disabled:no-underline"
                      >
                        {resendIn > 0 ? `ارسال دوباره کد تا ${resendIn} ثانیه دیگر` : 'ارسال دوباره کد به ایمیل'}
                      </button>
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
                        {loading ? 'در حال تأیید کد…' : 'تأیید کد و ورود به حساب'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : viewMode === 'forgot' ? (
              !resetSent ? (
                <form onSubmit={handleForgotRequest} className="flex flex-col gap-3">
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
                      {loading ? 'در حال ارسال کد بازیابی…' : 'ارسال کد بازیابی به ایمیل'}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleForgotConfirm} className="flex flex-col gap-3">
                  {/* Lets Google Password Manager offer a strong password for this account. */}
                  <input type="hidden" name="username" autoComplete="username" value={resetEmail} readOnly />
                  <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant">
                    کد بازیابی به <strong dir="ltr" className="text-pearl">{resetEmail}</strong> ارسال شد.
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
                      name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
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
                      {loading ? 'در حال تغییر رمز…' : 'تغییر رمز و ورود به حساب'}
                    </button>
                  </div>
                </form>
              )
            ) : viewMode === 'register' ? (
              <form onSubmit={handleRegister} className="flex flex-col gap-3">
                {legalConsentRow('با ساخت حساب،')}
                <GoogleSignInButton
                  clientId={securityConfig.googleClientId}
                  label="ثبت نام با google"
                  onSuccess={handleGoogleSuccess}
                  onRequires2FA={handleGoogleRequires2FA}
                  onError={(msg) => {
                    setInfoMsg(null);
                    setErrorMsg(msg);
                  }}
                  disabled={loading || !acceptedPolicies}
                  acceptPolicies={acceptedPolicies}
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
                <BotProtectionWidget onChange={setBotPayload} resetKey={botResetKey} compact />
                <button
                  type="submit"
                  disabled={loading || !acceptedPolicies}
                  className="btn-cta-primary btn-press min-h-[48px] px-6 rounded-xl font-label text-label-lg inline-flex items-center justify-center disabled:opacity-60"
                >
                  {loading ? 'در حال ساخت حساب…' : 'ساخت حساب و ورود'}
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
              <form onSubmit={handleGuestContinue} className="flex flex-col gap-3">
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
                    disabled={loading || !acceptedPolicies}
                    className="btn-cta-primary btn-press flex-1 min-h-[46px] px-6 rounded-xl font-label text-label-lg disabled:opacity-60"
                  >
                    {loading ? 'در حال ساخت نشست مهمان…' : 'ادامه به‌عنوان مهمان'}
                  </button>
                </div>
              </form>
            )}

            {!challengeToken && (viewMode === 'signin' || viewMode === 'register') && (
              <SettingsGroup title="راه‌های دیگر">
                <SettingsRow label="ورود سریع مهمان" icon="person" onClick={() => switchView('guest')} />
                <SettingsRow label="همکاری آرایشگاه‌ها و ثبت سالن" icon="storefront" to="/partner-register" />
              </SettingsGroup>
            )}
          </section>
        )}
      </main>
    </Layout>
  );
}
