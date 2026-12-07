import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/mockData';
import { apiFetch, type AuthUser } from '../lib/api';

type AuthTab = 'login' | 'register' | 'guest';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { authUser, needsOwnerSetup, refreshAuth, logout } = useApp();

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

  const handleBootstrapOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/v1/auth/bootstrap-owner', {
        method: 'POST',
        body: JSON.stringify({
          full_name: ownerName.trim(),
          email: ownerEmail.trim(),
          phone: ownerPhone.trim(),
          password: ownerPassword,
        }),
      });
      await refreshAuth();
      navigateAfterAuth(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت حساب مالک انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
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
        }),
      });

      if (res.requires2FA && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        return;
      }

      if (res.user) {
        await refreshAuth();
        navigateAfterAuth(res.user);
      }
    } catch (err) {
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
        }),
      });
      await refreshAuth();
      if (res.devVerificationHint) {
        setInfoMsg(`حساب کاربری ساخته شد. کد آزمایشی تأیید ایمیل: ${res.devVerificationHint}`);
      }
      navigateAfterAuth(res.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ثبت‌نام ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      await apiFetch('/api/v1/auth/guest-session', {
        method: 'PUT',
        body: JSON.stringify({
          customerName: guestName.trim() || undefined,
          customerPhone: guestPhone.trim() || undefined,
        }),
      });
      await refreshAuth();
      navigate(returnTo && returnTo !== '/login' ? returnTo : '/salons', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ایجاد نشست مهمان انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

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
              <input
                type="password"
                required
                minLength={10}
                dir="ltr"
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
                placeholder="رمز عبور قوی مالک (حداقل ۱۰ کاراکتر)"
                className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface"
              />
              <button
                type="submit"
                disabled={loading}
                className="min-h-[48px] rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
              >
                {loading ? 'در حال ثبت مالک...' : 'ثبت نهایی مالک و ورود به پنل'}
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
              <div className="grid grid-cols-3 gap-2 p-1 rounded-full bg-surface-container-low border border-outline-variant">
                {(
                  [
                    { id: 'login', label: 'ورود' },
                    { id: 'register', label: 'ثبت‌نام مشتری' },
                    { id: 'guest', label: 'ورود مهمان' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setErrorMsg(null);
                    }}
                    className={`min-h-[40px] rounded-full font-label text-label-md transition-colors ${
                      tab === item.id
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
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
                    ایمیل
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    dir="ltr"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="login-password" className="font-label text-label-md text-on-surface">
                    رمز عبور
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    dir="ltr"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                >
                  {loading ? 'در حال ورود...' : 'ورود به حساب کاربری'}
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
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="رضا کریمی"
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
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
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="09171234567"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
                    />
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
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="reza@example.com"
                      className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="reg-pass" className="font-label text-label-md text-on-surface">
                    رمز عبور (حداقل ۸ کاراکتر)
                  </label>
                  <input
                    id="reg-pass"
                    type="password"
                    required
                    minLength={8}
                    dir="ltr"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                >
                  {loading ? 'در حال ثبت‌نام...' : 'ایجاد حساب کاربری'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleGuestContinue} className="flex flex-col gap-4">
                <p className="font-body text-body-md text-on-surface-variant">
                  بدون نیاز به ساخت حساب می‌توانید نوبت رزرو کنید و خرید انجام دهید. در صورت ثبت‌نام بعدی، سبد خرید و نوبت‌های مهمان به حساب شما منتقل می‌شوند.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="نام شما (اختیاری)"
                    className="min-h-[48px] px-3.5 bg-surface-container-low border border-outline rounded-md text-on-surface"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="شماره تماس (اختیاری)"
                    className="min-h-[48px] px-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[48px] rounded-full bg-primary bg-gradient-to-l from-primary to-primary-deep text-on-primary font-label text-label-lg disabled:opacity-60"
                >
                  {loading ? 'در حال آماده‌سازی...' : 'ادامه به‌عنوان مهمان'}
                </button>
              </form>
            )}
          </section>
        )}
      </main>
    </Layout>
  );
}
