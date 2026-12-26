import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { AccountIcon, AccountSectionIcon } from './AccountIcon';
import { PasswordInput } from '../PasswordInput';
import { toFaDigits } from '../../data/mockData';
import { formatJalaliDateTime, type AuthUser, type UserSessionItem } from '../../lib/api';
import { formatCountdownFa, normalizeOtpDigits, type AccountTab } from './shared';
import { AuthenticatorIcon, SettingsGroup, SettingsRow } from '../dashboard/PanelSettings';
import { OtpCodeInput } from '../OtpCodeInput';

export interface AccountSecuritySectionProps {
  authUser: AuthUser;
  setActiveTab: (tab: AccountTab) => void;
  setErrorMsg: Dispatch<SetStateAction<string | null>>;
  sessions: UserSessionItem[];
  savingAction: boolean;
  emailActionBusy: boolean;
  twoFaBusy: boolean;
  busySessionId: string | null;
  minPasswordLen: number;
  pwChangeMode: 'password' | 'email_otp';
  setPwChangeMode: Dispatch<SetStateAction<'password' | 'email_otp'>>;
  currentPassword: string;
  setCurrentPassword: Dispatch<SetStateAction<string>>;
  pwChangeOtpSent: boolean;
  pwChangeOtpCode: string;
  setPwChangeOtpCode: Dispatch<SetStateAction<string>>;
  pwChangeOtpBusy: boolean;
  devPwChangeHint: string | null;
  newPassword: string;
  setNewPassword: Dispatch<SetStateAction<string>>;
  confirmNewPassword: string;
  setConfirmNewPassword: Dispatch<SetStateAction<string>>;
  emailCode: string;
  setEmailCode: Dispatch<SetStateAction<string>>;
  devEmailHint: string | null;
  nowTick: number;
  emailOtpCooldownUntil: number;
  emailOtpExpiresAt: number;
  pwChangeOtpCooldownUntil: number;
  pwChangeOtpExpiresAt: number;
  totpSetupData: { secret: string; otpauthUrl: string } | null;
  setTotpSetupData: Dispatch<SetStateAction<{ secret: string; otpauthUrl: string } | null>>;
  totpQrDataUrl: string | null;
  setTotpQrDataUrl: Dispatch<SetStateAction<string | null>>;
  totpCopied: boolean;
  setTotpCopied: Dispatch<SetStateAction<boolean>>;
  totpConfirmCode: string;
  setTotpConfirmCode: Dispatch<SetStateAction<string>>;
  recoveryCodes: Array<{ code: string | null; used: boolean }> | null;
  handleViewRecoveryCodes: (password: string, code: string) => Promise<{ ok: boolean; message: string }>;
  handleRequestRecoveryCode: () => Promise<{ ok: boolean; message: string }>;
  handleRegenerateRecoveryCodes: (password: string, code: string) => Promise<{ ok: boolean; message: string }>;
  disablePassword: string;
  setDisablePassword: Dispatch<SetStateAction<string>>;
  disableCode: string;
  setDisableCode: Dispatch<SetStateAction<string>>;
  deletePassword: string;
  setDeletePassword: Dispatch<SetStateAction<string>>;
  deleteBusy: boolean;
  telegramLinked: boolean | null;
  telegramStatusError: boolean;
  telegramLinkCode: string | null;
  telegramBusy: boolean;
  telegramCopied: boolean;
  telegramIdentifier: string;
  setTelegramIdentifier: Dispatch<SetStateAction<string>>;
  telegramRequestState: { status: 'message_sent' } | { status: 'deep_link'; deepLink: string; reason?: string } | null;
  telegramConfirmCode: string;
  setTelegramConfirmCode: Dispatch<SetStateAction<string>>;
  handleRequestPwChangeOtp: () => Promise<void>;
  handleChangePassword: (e: FormEvent) => Promise<void>;
  handleSendEmailOtp: () => Promise<void>;
  handleVerifyEmail: (e: FormEvent) => Promise<void>;
  handleStart2FA: () => Promise<void>;
  handleEnable2FA: (e: FormEvent) => Promise<void>;
  handleDisable2FA: (e: FormEvent) => Promise<void>;
  emailOtp2faSent: boolean;
  emailOtp2faCode: string;
  setEmailOtp2faCode: Dispatch<SetStateAction<string>>;
  devEmailOtp2faHint: string | null;
  handleRequestEmailOtp2FA: () => Promise<void>;
  handleEnableEmailOtp2FA: (e?: FormEvent, codeOverride?: string) => Promise<void>;
  handleToggleEmailOtp2FA: (nextEnabled: boolean) => Promise<void>;
  loadTelegramLinkStatus: () => Promise<void>;
  handleCreateTelegramLinkCode: () => Promise<void>;
  handleCopyTelegramLinkCode: () => Promise<void>;
  handleTelegramLinkRequest: (e: FormEvent) => Promise<void>;
  handleTelegramLinkConfirm: (e: FormEvent) => Promise<void>;
  handleUnlinkTelegram: () => Promise<void>;
  handleDeleteAccount: (e: FormEvent) => Promise<void>;
  handleRevokeSession: (id: string) => Promise<void>;
  handleLogoutAll: () => Promise<void>;
}

/**
 * Backup (recovery) codes behind a click-to-open menu. Codes are stored
 * encrypted beside their hash, so they can be shown again after
 * reauthentication: password when the account has one, otherwise a
 * current second-factor code. Email-code accounts can request that code
 * right here instead of hitting a dead end.
 */
function RecoveryCodesMenu({
  codes,
  hasPassword,
  emailOtpEnabled,
  totpEnabled,
  onView,
  onRequestCode,
  onRegenerate,
}: {
  codes: Array<{ code: string | null; used: boolean }> | null;
  hasPassword: boolean;
  emailOtpEnabled: boolean;
  totpEnabled: boolean;
  onView: (password: string, code: string) => Promise<{ ok: boolean; message: string }>;
  onRequestCode: () => Promise<{ ok: boolean; message: string }>;
  onRegenerate: (password: string, code: string) => Promise<{ ok: boolean; message: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'view' | 'request' | 'regen' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setNotice({ ok: true, message: 'کپی شد.' });
      window.setTimeout(() => setCopied((v) => (v === key ? null : v)), 2000);
    } catch {
      setNotice({ ok: false, message: 'کپی خودکار انجام نشد؛ کد را دستی نگه دارید.' });
    }
  };
  const unused = (codes || []).filter((c) => !c.used && c.code).map((c) => c.code as string);
  const remaining = (codes || []).filter((c) => !c.used).length;
  const canView = hasPassword ? Boolean(password) : code.length === 6;
  const canRegenerate = code.length === 6 && (!hasPassword || Boolean(password));
  const run = async (kind: 'view' | 'request' | 'regen', fn: () => Promise<{ ok: boolean; message: string }>) => {
    if (busy) return;
    setBusy(kind);
    setNotice(null);
    try {
      const result = await fn();
      setNotice(result);
      if (result.ok && kind === 'regen') setCode('');
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="rounded-2xl border border-outline-variant bg-surface-container overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[48px] px-3.5 flex items-center gap-2.5 text-right hover:bg-surface-container-low active:scale-[0.99] transition-transform"
      >
        <AccountIcon name="key" size={21} className="text-primary" />
        <span className="flex-1 min-w-0 font-title text-[15px] text-pearl">کدهای پشتیبان</span>
        {codes && codes.length > 0 && (
          <span className="font-label text-[11.5px] text-on-surface-variant shrink-0">
            {toFaDigits(String(remaining))} کد باقی مانده
          </span>
        )}
        <AccountIcon name="expand" size={21} className={`text-primary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="ay-details-panel flex flex-col gap-2.5 p-3 pt-2.5 border-t border-outline-variant">
          {codes && codes.length === 0 && (
            <p className="font-label text-[12px] leading-6 text-on-surface-variant">
              هنوز کد پشتیبانی ساخته نشده است؛ پایین همین بخش کدهای تازه بسازید.
            </p>
          )}
          {codes && codes.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5" dir="ltr">
              {codes.map((item, i) => (
                <button
                  key={`${item.code || 'legacy'}-${i}`}
                  type="button"
                  disabled={!item.code || item.used}
                  onClick={() => item.code && void copy(item.code, item.code)}
                  aria-label={item.used ? 'کد پشتیبان استفاده‌شده' : `کپی کد پشتیبان ${item.code || ''}`}
                  className={`relative min-h-[40px] px-2 rounded-lg border flex items-center justify-center gap-1.5 font-mono text-[12.5px] tracking-wide ${
                    item.used
                      ? 'bg-surface-container-low/60 border-outline-variant text-on-surface-variant/70'
                      : 'bg-surface-container-low border-outline-variant text-pearl hover:border-primary/60'
                  }`}
                >
                  <span className={item.used ? 'line-through decoration-current decoration-2' : ''}>
                    {item.code || 'قابل نمایش نیست'}
                  </span>
                  {item.used ? (
                    <span className="font-label text-[10px] text-on-surface-variant" dir="rtl">استفاده‌شده</span>
                  ) : item.code ? (
                    <AccountIcon name={copied === item.code ? 'check' : 'copy'} size={15} className="text-primary" />
                  ) : null}
                </button>
              ))}
            </div>
          )}
          {codes?.some((item) => !item.code && !item.used) && (
            <p className="font-label text-[11.5px] leading-6 text-on-surface-variant">
              کدهای قدیمی قابل نمایش نیستند؛ برای دیدن و کپی‌کردن، کدهای تازه بسازید.
            </p>
          )}
          <div className="flex flex-col gap-2">
            {hasPassword && (
              <PasswordInput
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="رمز عبور فعلی"
                inputClassName="min-h-[42px] rounded-xl"
              />
            )}
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
                name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                maxLength={6}
                dir="ltr"
                value={code}
                onChange={(e) => setCode(normalizeOtpDigits(e.target.value))}
                placeholder="کد فعلی ۶ رقمی"
                aria-label="کد فعلی ورود دو مرحله‌ای"
                className="flex-1 min-w-0 min-h-[42px] px-3 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-sm tracking-widest tabular-nums focus:border-primary focus:outline-none"
              />
              {emailOtpEnabled && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void run('request', onRequestCode)}
                  className="btn-press min-h-[42px] px-3.5 rounded-xl border border-outline-variant text-on-surface font-label text-label-sm disabled:opacity-50 shrink-0"
                >
                  {busy === 'request' ? 'در حال ارسال…' : 'ارسال کد به ایمیل'}
                </button>
              )}
            </div>
            <p className="font-label text-[11.5px] leading-6 text-on-surface-variant">
              {totpEnabled && emailOtpEnabled
                ? 'کد برنامه کدساز یا کد ارسال‌شده به ایمیل را وارد کنید.'
                : emailOtpEnabled
                  ? 'اول «ارسال کد به ایمیل» را بزنید، بعد کد رسیده را وارد کنید.'
                  : 'کد فعلی برنامه کدساز را وارد کنید.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null || !canView}
                onClick={() => void run('view', () => onView(password, code))}
                className="btn-press min-h-[42px] px-3.5 rounded-xl border border-primary/60 text-primary font-label text-label-sm disabled:opacity-50"
              >
                {busy === 'view' ? 'در حال نمایش…' : 'نمایش کدها و وضعیتشان'}
              </button>
              <button
                type="button"
                disabled={busy !== null || !canRegenerate}
                onClick={() => void run('regen', () => onRegenerate(password, code))}
                className="btn-press min-h-[42px] px-3.5 rounded-xl ay-2fa-activate-btn font-label text-label-sm font-bold disabled:opacity-50"
              >
                {busy === 'regen' ? 'در حال ساخت…' : 'ساخت کدهای تازه'}
              </button>
              {unused.length > 0 && (
                <button
                  type="button"
                  onClick={() => void copy(unused.join('\n'), 'all')}
                  className="btn-press min-h-[42px] px-3.5 rounded-xl border border-outline-variant text-on-surface font-label text-label-sm inline-flex items-center gap-1.5"
                >
                  <AccountIcon name={copied === 'all' ? 'check' : 'copy'} size={17} />
                  {copied === 'all' ? 'کپی شدند' : 'کپی کدهای باقی‌مانده'}
                </button>
              )}
            </div>
            {notice && (
              <p role={notice.ok ? 'status' : 'alert'} className={`font-label text-[12px] leading-6 ${notice.ok ? 'text-[#34d399]' : 'text-rose-300'}`}>
                {notice.message}
              </p>
            )}
            <p className="font-label text-[11.5px] leading-6 text-on-surface-variant">
              هر کد یک‌بارمصرف است؛ کدهای تازه، قبلی‌ها را باطل می‌کنند.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function AccountSecuritySection({
  authUser,
  setActiveTab,
  setErrorMsg,
  sessions,
  savingAction,
  emailActionBusy,
  twoFaBusy,
  busySessionId,
  minPasswordLen,
  pwChangeMode,
  setPwChangeMode,
  currentPassword,
  setCurrentPassword,
  pwChangeOtpSent,
  pwChangeOtpCode,
  setPwChangeOtpCode,
  pwChangeOtpBusy,
  devPwChangeHint,
  newPassword,
  setNewPassword,
  confirmNewPassword,
  setConfirmNewPassword,
  emailCode,
  setEmailCode,
  devEmailHint,
  nowTick,
  emailOtpCooldownUntil,
  emailOtpExpiresAt,
  pwChangeOtpCooldownUntil,
  pwChangeOtpExpiresAt,
  totpSetupData,
  setTotpSetupData,
  totpQrDataUrl,
  setTotpQrDataUrl,
  totpCopied,
  setTotpCopied,
  totpConfirmCode,
  setTotpConfirmCode,
  recoveryCodes,
  handleViewRecoveryCodes,
  handleRequestRecoveryCode,
  handleRegenerateRecoveryCodes,
  disablePassword,
  setDisablePassword,
  disableCode,
  setDisableCode,
  deletePassword,
  setDeletePassword,
  deleteBusy,
  telegramLinked,
  telegramStatusError,
  telegramLinkCode,
  telegramBusy,
  telegramCopied,
  telegramIdentifier,
  setTelegramIdentifier,
  telegramRequestState,
  telegramConfirmCode,
  setTelegramConfirmCode,
  handleRequestPwChangeOtp,
  handleChangePassword,
  handleSendEmailOtp,
  handleVerifyEmail,
  handleStart2FA,
  handleEnable2FA,
  handleDisable2FA,
  emailOtp2faSent,
  emailOtp2faCode,
  setEmailOtp2faCode,
  devEmailOtp2faHint,
  handleRequestEmailOtp2FA,
  handleEnableEmailOtp2FA,
  handleToggleEmailOtp2FA,
  loadTelegramLinkStatus,
  handleCreateTelegramLinkCode,
  handleCopyTelegramLinkCode,
  handleTelegramLinkRequest,
  handleTelegramLinkConfirm,
  handleUnlinkTelegram,
  handleDeleteAccount,
  handleRevokeSession,
  handleLogoutAll,
}: AccountSecuritySectionProps) {
  return (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Security Snapshot: current value of every setting */}
            <div className="md:col-span-2">
              <SettingsGroup title="وضعیت فعلی امنیت">
                <SettingsRow
                  label="ایمیل"
                  iconNode={<AccountIcon name="mail" size={20} />}
                  value={!authUser.email ? 'ثبت‌نشده' : authUser.email_verified_at ? <span className="px-2.5 py-1 rounded-full ay-account-status-positive font-bold">تأییدشده</span> : 'نیاز به تأیید'}
                />
                <SettingsRow
                  label="ورود دو مرحله‌ای"
                  iconNode={<AuthenticatorIcon />}
                  value={(authUser.totp_enabled || authUser.otp_2fa_enabled) ? <span className="px-2.5 py-1 rounded-full ay-account-status-positive font-bold">{authUser.totp_enabled && authUser.otp_2fa_enabled ? 'برنامه و ایمیل' : authUser.totp_enabled ? 'برنامه کدساز' : 'کد ایمیل'}</span> : 'غیرفعال'}
                />
                <SettingsRow
                  label="اتصال تلگرام"
                  iconNode={<AccountIcon name="send" size={20} />}
                  value={telegramLinked
                    ? <span className="px-2.5 py-1 rounded-full ay-account-status-positive font-bold">متصل</span>
                    : 'متصل نیست'}
                />
                <SettingsRow
                  label="نشست‌های فعال"
                  iconNode={<AccountIcon name="devices" size={20} />}
                  value={toFaDigits(sessions.length)}
                />
                <SettingsRow
                  label="آخرین ورود"
                  iconNode={<AccountIcon name="login" size={20} />}
                  value={formatJalaliDateTime(authUser.last_login_at)}
                />
                <SettingsRow
                  label="آخرین تغییر رمز"
                  iconNode={<AccountIcon name="key" size={20} />}
                  value={formatJalaliDateTime(authUser.password_changed_at)}
                />
              </SettingsGroup>
            </div>

            {/* Change Password (Password OR Email OTP) */}
            <form
              onSubmit={handleChangePassword}
              className="md:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-4"
            >
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <h2 className="ay-account-heading"><AccountSectionIcon name="key" />تغییر رمز عبور حساب</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    حداقل {toFaDigits(minPasswordLen)} کاراکتر؛ بقیه دستگاه‌ها خارج می‌شوند.
                  </p>
                </div>
                <div className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPwChangeMode('password');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[44px] px-3 rounded-lg font-label text-label-sm transition-colors ${
                      pwChangeMode === 'password'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    با رمز فعلی
                  </button>
                  <button
                    type="button"
                    disabled={!authUser.email}
                    onClick={() => {
                      setPwChangeMode('email_otp');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[44px] px-3 rounded-lg font-label text-label-sm transition-colors disabled:opacity-50 ${
                      pwChangeMode === 'email_otp'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-pearl'
                    }`}
                  >
                    با کد ایمیل
                  </button>
                </div>
              </div>

              {pwChangeMode === 'email_otp' && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="font-body text-body-sm text-on-surface-variant">
                      ارسال کد ۶ رقمی یک‌بارمصرف به <strong dir="ltr" className="text-pearl">{authUser.email}</strong>
                    </span>
                    <button
                      type="button"
                      disabled={pwChangeOtpBusy || pwChangeOtpCooldownUntil > nowTick}
                      onClick={() => void handleRequestPwChangeOtp()}
                      className="btn-press min-h-[44px] px-3.5 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                    >
                      {pwChangeOtpBusy
                        ? 'در حال ارسال...'
                        : pwChangeOtpCooldownUntil > nowTick
                          ? `ارسال مجدد تا ${formatCountdownFa(pwChangeOtpCooldownUntil - nowTick)}`
                          : pwChangeOtpSent
                            ? 'ارسال مجدد کد'
                            : 'ارسال کد به ایمیل'}
                    </button>
                  </div>
                  {pwChangeOtpExpiresAt > 0 && (
                    <p
                      className={`font-label text-label-sm tabular-nums ${
                        pwChangeOtpExpiresAt > nowTick ? 'text-on-surface-variant' : 'text-error'
                      }`}
                    >
                      {pwChangeOtpExpiresAt > nowTick
                        ? `مهلت اعتبار کد: ${formatCountdownFa(pwChangeOtpExpiresAt - nowTick)}`
                        : 'مهلت کد به پایان رسید؛ لطفاً دوباره کد ارسال کنید.'}
                    </p>
                  )}
                  {devPwChangeHint && (
                    <p className="text-label-sm text-primary tabular-nums">
                      کد آزمایشی تغییر رمز: <strong dir="ltr">{devPwChangeHint}</strong>
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {pwChangeMode === 'password' ? (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sec-cur-pass" className="font-label text-label-sm text-on-surface">
                      رمز عبور فعلی
                    </label>
                    <PasswordInput
                      id="sec-cur-pass"
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="رمز عبور فعلی"
                      inputClassName="rounded-xl"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="sec-otp-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی ایمیل
                    </label>
                    <input
                      id="sec-otp-code"
                      type="text"
                      inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
                      name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                      maxLength={6}
                      required
                      dir="ltr"
                      value={pwChangeOtpCode}
                      onChange={(e) => setPwChangeOtpCode(normalizeOtpDigits(e.target.value))}
                      placeholder="123456"
                      className="min-h-[46px] px-3.5 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                    />
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sec-new-pass" className="font-label text-label-sm text-on-surface">
                    رمز عبور جدید
                  </label>
                  <PasswordInput
                    id="sec-new-pass"
                    required
                    minLength={minPasswordLen}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={`حداقل ${toFaDigits(minPasswordLen)} کاراکتر`}
                    inputClassName="rounded-xl"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="sec-confirm-pass" className="font-label text-label-sm text-on-surface">
                    تکرار رمز عبور جدید
                  </label>
                  <PasswordInput
                    id="sec-confirm-pass"
                    required
                    minLength={minPasswordLen}
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="تکرار رمز جدید"
                    inputClassName="rounded-xl"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingAction || (pwChangeMode === 'email_otp' && pwChangeOtpCode.length !== 6)}
                className="ay-2fa-activate-btn btn-press w-full sm:w-auto min-h-[50px] px-6 rounded-2xl font-label text-label-md font-bold disabled:opacity-60"
              >
                {savingAction ? 'در حال ثبت...' : 'به‌روزرسانی رمز عبور'}
              </button>
            </form>

            {/* Current Email Verification */}
            <div className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="ay-account-heading"><AccountSectionIcon name="mail" />تأیید و مدیریت ایمیل</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  تغییر نشانی ایمیل
                </button>
              </div>
              {authUser.email_verified_at ? (
                <p className="font-label text-label-md text-on-surface-variant">
                  ایمیل <span dir="ltr" className="text-pearl">({authUser.email})</span> تأیید شده است.
                </p>
              ) : !authUser.email ? (
                <p className="font-body text-body-md text-on-surface-variant">
                  ایمیلی ثبت نشده است؛ از «مشخصات من» اضافه کنید.
                </p>
              ) : (
                <>
                  <p className="font-body text-body-md text-on-surface-variant">
                    ایمیل <span dir="ltr" className="text-pearl">{authUser.email}</span> هنوز تأیید نشده است.
                  </p>
                  <div className="flex items-center flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={emailActionBusy || emailOtpCooldownUntil > nowTick}
                      onClick={() => void handleSendEmailOtp()}
                      className="btn-press self-start min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                    >
                      {emailActionBusy
                        ? 'در حال ارسال...'
                        : emailOtpCooldownUntil > nowTick
                          ? `ارسال مجدد تا ${formatCountdownFa(emailOtpCooldownUntil - nowTick)}`
                          : emailOtpExpiresAt > 0
                            ? 'ارسال مجدد کد تأیید'
                            : 'ارسال کد تأیید ایمیل'}
                    </button>
                    {emailOtpExpiresAt > 0 && (
                      <span
                        className={`font-label text-label-sm tabular-nums ${
                          emailOtpExpiresAt > nowTick ? 'text-on-surface-variant' : 'text-error'
                        }`}
                      >
                        {emailOtpExpiresAt > nowTick
                          ? `مهلت اعتبار کد: ${formatCountdownFa(emailOtpExpiresAt - nowTick)}`
                          : 'کد منقضی شده است؛ دوباره ارسال کنید.'}
                      </span>
                    )}
                  </div>
                  {devEmailHint && (
                    <p className="text-label-md text-primary tabular-nums">
                      کد آزمایشی: <strong dir="ltr">{devEmailHint}</strong>
                    </p>
                  )}
                  <form onSubmit={handleVerifyEmail} className="flex flex-col gap-1.5">
                    <label htmlFor="verify-email-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی تأیید ایمیل
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="verify-email-code"
                        type="text"
                        inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
                        name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                        maxLength={6}
                        required
                        dir="ltr"
                        value={emailCode}
                        onChange={(e) => setEmailCode(normalizeOtpDigits(e.target.value))}
                        placeholder="123456"
                        className="flex-1 min-h-[44px] px-3 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={emailActionBusy || emailCode.length !== 6}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        {emailActionBusy ? 'در حال تأیید ایمیل…' : 'تأیید ایمیل با این کد'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>

            {/* Two-Factor Authentication: grouped methods, current value
                on each row, danger action isolated at the bottom. */}
            <div className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-3">
              <h2 className="ay-account-heading"><AccountSectionIcon name="shield" />ورود دو مرحله‌ای</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-stretch" role="group" aria-label="روش‌های تأیید ورود دو مرحله‌ای">
                <div className={`ay-2fa-method-card rounded-2xl border p-3 flex flex-col gap-1.5 ${authUser.totp_enabled ? 'border-primary/60 bg-primary/10' : 'border-outline-variant bg-surface-container-low'}`}>
                  <div className="flex items-center gap-2.5">
                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${authUser.totp_enabled ? 'bg-primary/20 text-primary' : 'bg-surface-container text-on-surface-variant'}`} aria-hidden="true"><AuthenticatorIcon /></span>
                    <span className="flex-1 min-w-0 font-title text-[15px] text-pearl">برنامه کدساز</span>
                    <span className={`px-2.5 py-1 rounded-full font-label text-[11.5px] font-bold shrink-0 ${authUser.totp_enabled ? 'ay-account-status-positive' : 'bg-surface-container text-on-surface-variant border border-outline-variant'}`}>{authUser.totp_enabled ? 'فعال' : 'غیرفعال'}</span>
                  </div>
                  <p className="font-body text-[12.5px] leading-6 text-on-surface-variant">کد در برنامه روی گوشی شما ساخته می‌شود.</p>
                  <div className="flex items-center mt-auto min-h-[32px]">
                    <span className="font-label text-label-sm text-on-surface-variant">{authUser.totp_enabled ? 'روشن است' : 'خاموش است'}</span>
                  </div>
                </div>
                <div className={`ay-2fa-method-card rounded-2xl border p-3 flex flex-col gap-1.5 ${authUser.otp_2fa_enabled ? 'border-primary/60 bg-primary/10' : 'border-outline-variant bg-surface-container-low'}`}>
                  <div className="flex items-center gap-2.5">
                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${authUser.otp_2fa_enabled ? 'bg-primary/20 text-primary' : 'bg-surface-container text-on-surface-variant'}`} aria-hidden="true"><AccountIcon name="mail" size={22} /></span>
                    <span className="flex-1 min-w-0 font-title text-[15px] text-pearl">کد تأیید ایمیل</span>
                    <span className={`px-2.5 py-1 rounded-full font-label text-[11.5px] font-bold shrink-0 ${authUser.otp_2fa_enabled ? 'ay-account-status-positive' : 'bg-surface-container text-on-surface-variant border border-outline-variant'}`}>{authUser.otp_2fa_enabled ? 'فعال' : 'غیرفعال'}</span>
                  </div>
                  <p className="font-body text-[12.5px] leading-6 text-on-surface-variant">
                    {authUser.totp_enabled
                      ? 'همراه برنامه کدساز خودکار فعال است.'
                      : authUser.email_verified_at
                        ? 'کد به ایمیل حساب ارسال می‌شود.'
                        : 'اول ایمیل حساب را تأیید کنید تا این روش فعال شود.'}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-auto">
                    <span className="font-label text-label-sm text-on-surface-variant">{authUser.otp_2fa_enabled ? 'روشن است' : 'خاموش است'}</span>
                    <button
                      type="button"
                      aria-pressed={Boolean(authUser.otp_2fa_enabled)}
                      aria-label={authUser.otp_2fa_enabled ? 'خاموش‌کردن کد تأیید ایمیل' : 'روشن‌کردن کد تأیید ایمیل'}
                      disabled={twoFaBusy || (!authUser.otp_2fa_enabled && !authUser.email_verified_at)}
                      onClick={() => void handleToggleEmailOtp2FA(!authUser.otp_2fa_enabled)}
                      className={`ay-2fa-toggle-btn ${authUser.otp_2fa_enabled ? 'is-on' : ''}`}
                    >
                      <svg className="ay-2fa-toggle-power" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 3v8" /><path d="M6.3 6.5a8 8 0 1 0 11.4 0" /></svg>
                      <span className="ay-2fa-toggle-dot" aria-hidden="true" />
                      {twoFaBusy ? 'در حال انجام…' : authUser.otp_2fa_enabled ? 'خاموش‌کردن' : 'روشن‌کردن'}
                    </button>
                  </div>
                </div>
              </div>
              {totpSetupData && (
                <form onSubmit={handleEnable2FA} className="flex flex-col gap-3.5">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    با برنامه کدساز اسکن کنید:
                  </p>

                  {totpQrDataUrl && (
                    <div className="flex flex-col items-center gap-2.5 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant">
                      <div className="p-2.5 rounded-xl bg-white shadow-sm">
                        <img
                          src={totpQrDataUrl}
                          alt="کد تصویری فعال‌سازی ورود دو مرحله‌ای"
                          width={200}
                          height={200}
                          className="w-[184px] h-[184px] sm:w-[200px] sm:h-[200px] block"
                        />
                      </div>
                      {totpSetupData.otpauthUrl.startsWith('otpauth://totp/') && (
                        <a
                          href={totpSetupData.otpauthUrl}
                          className="font-label text-label-sm text-primary hover:underline"
                        >
                          باز کردن مستقیم در برنامه کدساز روی همین گوشی
                        </a>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-on-surface-variant">
                        یا کلید متنی را دستی وارد کنید:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(totpSetupData.secret);
                          setTotpCopied(true);
                          window.setTimeout(() => setTotpCopied(false), 2000);
                        }}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        {totpCopied ? 'کپی شد' : 'کپی کلید'}
                      </button>
                    </div>
                    <code
                      dir="ltr"
                      className="p-2.5 rounded-xl bg-surface-container-low border border-outline text-primary text-label-md break-all select-all text-center"
                    >
                      {totpSetupData.secret}
                    </code>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="totp-confirm-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی نمایش‌داده‌شده در برنامه
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="totp-confirm-code"
                        type="text"
                        inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
                        name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                        maxLength={6}
                        required
                        dir="ltr"
                        value={totpConfirmCode}
                        onChange={(e) => setTotpConfirmCode(normalizeOtpDigits(e.target.value))}
                        placeholder="123456"
                        className="flex-1 min-h-[44px] px-3 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={twoFaBusy || totpConfirmCode.length !== 6}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        {twoFaBusy ? 'در حال فعال‌کردن…' : 'فعال‌کردن ورود دو مرحله‌ای'}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTotpSetupData(null);
                      setTotpQrDataUrl(null);
                      setTotpCopied(false);
                      setTotpConfirmCode('');
                    }}
                    className="self-start font-label text-label-sm text-on-surface-variant hover:text-pearl"
                  >
                    انصراف از راه‌اندازی
                  </button>
                </form>)}
              {!authUser.totp_enabled && !totpSetupData && (
                <button
                  type="button"
                  disabled={twoFaBusy}
                  onClick={() => void handleStart2FA()}
                  className="ay-2fa-activate-btn btn-press w-full sm:w-auto min-h-[50px] px-6 rounded-2xl font-label text-label-md font-bold disabled:opacity-60"
                >
                  {twoFaBusy ? 'در حال آماده‌سازی…' : 'فعال‌کردن برنامه کدساز'}
                </button>
              )}
              {!authUser.otp_2fa_enabled && (
                emailOtp2faSent ? (
                  <form onSubmit={handleEnableEmailOtp2FA} className="flex flex-col gap-2.5">
                    <label htmlFor="email-otp-2fa-code" className="font-label text-label-sm text-on-surface">
                      کد ۶ رقمی ارسال‌شده به ایمیل حساب
                    </label>
                    {devEmailOtp2faHint && (
                      <p className="font-label text-label-md text-primary tabular-nums">
                        کد آزمایشی محیط توسعه: <strong dir="ltr">{devEmailOtp2faHint}</strong>
                      </p>
                    )}
                    <OtpCodeInput
                      id="email-otp-2fa-code"
                      value={emailOtp2faCode}
                      disabled={twoFaBusy}
                      onChange={setEmailOtp2faCode}
                      onComplete={(code) => void handleEnableEmailOtp2FA(undefined, code)}
                    />
                    <button
                      type="submit"
                      disabled={twoFaBusy || emailOtp2faCode.length !== 6}
                      className="ay-2fa-activate-btn btn-press w-full sm:w-auto min-h-[50px] px-6 rounded-2xl font-label text-label-md font-bold disabled:opacity-60"
                    >
                      {twoFaBusy ? 'در حال فعال‌کردن…' : 'فعال‌کردن کد تأیید ایمیل'}
                    </button>
                  </form>
                ) : null
              )}
              {(authUser.totp_enabled || authUser.otp_2fa_enabled || recoveryCodes) && (
                <RecoveryCodesMenu
                  codes={recoveryCodes}
                  hasPassword={authUser.has_password !== false}
                  emailOtpEnabled={Boolean(authUser.otp_2fa_enabled)}
                  totpEnabled={Boolean(authUser.totp_enabled)}
                  onView={handleViewRecoveryCodes}
                  onRequestCode={handleRequestRecoveryCode}
                  onRegenerate={handleRegenerateRecoveryCodes}
                />
              )}
              {(authUser.totp_enabled || authUser.otp_2fa_enabled) && (
                <form onSubmit={handleDisable2FA} className="flex flex-col gap-2.5 border-t border-outline-variant pt-3">
                  <p className="font-label text-label-md text-error">غیرفعال‌کردن هر دو روش</p>
                  <PasswordInput
                    required
                    autoComplete="current-password"
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                    placeholder="رمز عبور فعلی خود را وارد کنید"
                    inputClassName="min-h-[44px] rounded-xl"
                  />
                  <input
                    required
                    type="text"
                    name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                    dir="ltr"
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    placeholder="کد برنامه، کد ایمیل یا کد بازیابی"
                    aria-label="کد ورود دو مرحله‌ای یا کد بازیابی"
                    className="min-h-[44px] px-3 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest focus:border-primary focus:outline-none"
                  />
                  {authUser.otp_2fa_enabled && (
                    <button
                      type="button"
                      disabled={twoFaBusy}
                      onClick={() => void handleRequestEmailOtp2FA()}
                      className="self-start font-label text-label-md text-primary hover:underline disabled:opacity-60"
                    >
                      ارسال کد ایمیل برای غیرفعال‌کردن
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={twoFaBusy}
                    className="btn-press self-start min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                  >
                    {twoFaBusy ? 'در حال انجام…' : 'غیرفعال‌کردن ورود دو مرحله‌ای'}
                  </button>
                </form>
              )}
            </div>

            {/* Telegram Bot Link */}
            <div className="ay-card md:col-span-2 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="ay-account-heading"><AccountSectionIcon name="send" />اتصال به ربات تلگرام</h2>
                <span
                  className={`ay-badge ${
                    'ay-badge-neutral'
                  }`}
                >
                  {telegramStatusError
                    ? 'وضعیت نامشخص'
                    : telegramLinked === null
                      ? 'در حال بررسی…'
                      : telegramLinked
                        ? 'متصل است'
                        : 'متصل نیست'}
                </span>
              </div>

              {!telegramLinked && (
                <form onSubmit={handleTelegramLinkRequest} className="flex flex-col gap-2.5">
                  <label htmlFor="telegram-identifier" className="font-label text-label-md text-pearl">
                    آی‌دی یا نام کاربری تلگرام
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="telegram-identifier"
                      dir="ltr"
                      value={telegramIdentifier}
                      onChange={(e) => setTelegramIdentifier(e.target.value)}
                      placeholder="123456789 یا @username"
                      autoComplete="off"
                      className="ay-input min-h-[44px] flex-1 text-left"
                    />
                    <button
                      type="submit"
                      disabled={telegramBusy || !telegramIdentifier.trim()}
                      className="ay-btn ay-btn-primary ay-btn-sm min-h-[44px]"
                    >
                      {telegramBusy ? 'در حال ارسال…' : 'ارسال پیام ربات و اتصال'}
                    </button>
                  </div>
                  <p className="font-body text-body-sm text-on-surface-variant">
با آی‌دی عددی، ربات مستقیم پیام می‌فرستد؛ وگرنه لینک اتصال می‌گیرید.
                  </p>
                </form>
              )}

              {telegramRequestState?.status === 'message_sent' && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    دکمه «تأیید اتصال» در پیام ربات را بزنید یا کد آن را تا ۱۰ دقیقه اینجا وارد کنید:
                  </p>
                  <form onSubmit={handleTelegramLinkConfirm} className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      dir="ltr"
                      value={telegramConfirmCode}
                      onChange={(e) => setTelegramConfirmCode(e.target.value)}
                      placeholder="ABCD2345"
                      autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                      className="ay-input min-h-[44px] flex-1 text-left uppercase"
                    />
                    <button
                      type="submit"
                      disabled={telegramBusy || !telegramConfirmCode.trim()}
                      className="ay-btn ay-btn-primary ay-btn-sm min-h-[44px]"
                    >
                      تأیید کد و اتصال
                    </button>
                  </form>
                </div>
              )}

              {telegramRequestState?.status === 'deep_link' && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
                  <p className="font-body text-body-sm text-on-surface-variant">
روی دکمه زیر بزنید تا ربات باز و اتصال کامل شود؛ لینک ۱۰ دقیقه و یک بار اعتبار دارد.
                  </p>
                  <a
                    href={telegramRequestState.deepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ay-btn ay-btn-primary ay-btn-sm min-h-[44px] self-start"
                  >
                    بازکردن ربات و اتصال خودکار
                  </a>
                </div>
              )}

              {telegramLinkCode && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <code
                      dir="ltr"
                      className="font-mono text-title-md tracking-[0.3em] text-primary select-all"
                    >
                      {telegramLinkCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyTelegramLinkCode()}
                      className="ay-btn ay-btn-secondary ay-btn-sm"
                    >
                      {telegramCopied ? 'کپی شد' : 'کپی کد'}
                    </button>
                  </div>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    این کد را تا ۱۰ دقیقه در ربات{' '}
                    <span dir="ltr" className="text-pearl">@arayeshgahyarstorebot</span> با دستور{' '}
                    <code dir="ltr" className="text-pearl">/link</code> بفرستید.
                  </p>
                </div>
              )}

              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  disabled={telegramBusy}
                  onClick={() => void handleCreateTelegramLinkCode()}
                  className="ay-btn ay-btn-primary ay-btn-sm"
                >
                  {telegramBusy
                    ? 'در حال ساخت…'
                    : telegramLinked
                      ? 'ساخت کد اتصال مجدد'
                      : 'ساخت کد اتصال'}
                </button>
                <button
                  type="button"
                  disabled={telegramBusy}
                  onClick={() => void loadTelegramLinkStatus()}
                  className="ay-btn ay-btn-ghost ay-btn-sm"
                >
                  به‌روزرسانی وضعیت
                </button>
                {telegramLinked && (
                  <button
                    type="button"
                    disabled={telegramBusy}
                    onClick={() => void handleUnlinkTelegram()}
                    className="ay-btn ay-btn-danger ay-btn-sm"
                  >
                    قطع اتصال
                  </button>
                )}
              </div>
            </div>

            {/* Active Sessions */}
            <div className="md:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="ay-account-heading"><AccountSectionIcon name="devices" />نشست‌های فعال <span className="font-label text-label-sm text-primary tabular-nums">({toFaDigits(sessions.length)})</span></h2>
                <button
                  type="button"
                  disabled={Boolean(busySessionId)}
                  onClick={() => void handleLogoutAll()}
                  className="btn-press min-h-[44px] px-4 rounded-xl bg-error/15 border border-error/40 text-error font-label text-label-sm disabled:opacity-60"
                >
                  {busySessionId === 'all' ? 'در حال خروج...' : 'خروج از همه دستگاه‌ها'}
                </button>
              </div>
              <div className="divide-y divide-outline-variant">
                {sessions.map((s) => (
                  <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-label text-label-md text-pearl">
                        {s.isCurrent ? 'دستگاه فعلی' : 'نشست دیگر'} · نشانی شبکه:{' '}
                        <span dir="ltr">{s.ip_address || '—'}</span>
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant truncate max-w-xl">
                        {s.user_agent || 'مرورگر وب'}
                      </p>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        disabled={Boolean(busySessionId)}
                        onClick={() => void handleRevokeSession(s.id)}
                        className="btn-press min-h-[44px] px-3.5 rounded-xl bg-surface-container-low border border-outline text-error font-label text-label-sm self-start disabled:opacity-60"
                      >
                        {busySessionId === s.id ? 'در حال لغو...' : 'لغو نشست'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Delete Account */}
            <div className="md:col-span-2 bg-surface-container border border-error/40 rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-3">
              <h2 className="ay-account-heading !text-error"><AccountSectionIcon name="trash" />حذف حساب کاربری</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                اطلاعات شخصی حذف یا ناشناس می‌شود؛ برگشت‌پذیر نیست.
              </p>
              <form onSubmit={handleDeleteAccount} className="flex flex-col sm:flex-row gap-2.5">
                <PasswordInput
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="رمز عبور فعلی"
                  inputClassName="min-h-[48px] rounded-xl"
                />
                <button
                  type="submit"
                  disabled={deleteBusy}
                  className="btn-press min-h-[48px] px-5 rounded-xl bg-error text-white font-label text-label-md disabled:opacity-60"
                >
                  {deleteBusy ? 'در حال حذف...' : 'حذف همیشگی حساب'}
                </button>
              </form>
            </div>
          </section>
  );
}
