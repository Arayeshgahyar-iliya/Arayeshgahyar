import { AccountSectionIcon } from './AccountIcon';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { MediaUploader } from '../MediaUploader';
import { PasswordInput } from '../PasswordInput';
import { formatJalaliDateTime, type AuthUser } from '../../lib/api';
import { formatCountdownFa, normalizeOtpDigits, ROLE_LABEL_FA } from './shared';

export interface AccountProfileSectionProps {
  authUser: AuthUser;
  refreshAuth: () => Promise<void>;
  savingAction: boolean;
  emailActionBusy: boolean;
  profileName: string;
  setProfileName: Dispatch<SetStateAction<string>>;
  profilePhone: string;
  setProfilePhone: Dispatch<SetStateAction<string>>;
  newEmailInput: string;
  setNewEmailInput: Dispatch<SetStateAction<string>>;
  emailChangePassword: string;
  setEmailChangePassword: Dispatch<SetStateAction<string>>;
  emailChangeSentTo: string | null;
  setEmailChangeSentTo: Dispatch<SetStateAction<string | null>>;
  emailChangeCode: string;
  setEmailChangeCode: Dispatch<SetStateAction<string>>;
  devEmailChangeHint: string | null;
  setDevEmailChangeHint: Dispatch<SetStateAction<string | null>>;
  emailCode: string;
  setEmailCode: Dispatch<SetStateAction<string>>;
  devEmailHint: string | null;
  nowTick: number;
  emailOtpCooldownUntil: number;
  emailOtpExpiresAt: number;
  emailChangeCooldownUntil: number;
  setEmailChangeCooldownUntil: Dispatch<SetStateAction<number>>;
  emailChangeExpiresAt: number;
  setEmailChangeExpiresAt: Dispatch<SetStateAction<number>>;
  handleUpdateProfile: (e: FormEvent) => Promise<void>;
  handleRequestEmailChange: (e: FormEvent) => Promise<void>;
  handleConfirmEmailChange: (e: FormEvent) => Promise<void>;
  handleSendEmailOtp: () => Promise<void>;
  handleVerifyEmail: (e: FormEvent) => Promise<void>;
}

export function AccountProfileSection({
  authUser,
  refreshAuth,
  savingAction,
  emailActionBusy,
  profileName,
  setProfileName,
  profilePhone,
  setProfilePhone,
  newEmailInput,
  setNewEmailInput,
  emailChangePassword,
  setEmailChangePassword,
  emailChangeSentTo,
  setEmailChangeSentTo,
  emailChangeCode,
  setEmailChangeCode,
  devEmailChangeHint,
  setDevEmailChangeHint,
  emailCode,
  setEmailCode,
  devEmailHint,
  nowTick,
  emailOtpCooldownUntil,
  emailOtpExpiresAt,
  emailChangeCooldownUntil,
  setEmailChangeCooldownUntil,
  emailChangeExpiresAt,
  setEmailChangeExpiresAt,
  handleUpdateProfile,
  handleRequestEmailChange,
  handleConfirmEmailChange,
  handleSendEmailOtp,
  handleVerifyEmail,
}: AccountProfileSectionProps) {
  return (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Avatar Uploader */}
            <div className="lg:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg">
              <MediaUploader
                entityType="user_avatar"
                entityId={authUser.id}
                currentUrl={authUser.avatar_url || undefined}
                label="تصویر پروفایل کاربری"
                onUploaded={() => void refreshAuth()}
                onDeleted={() => void refreshAuth()}
              />
            </div>

            {/* Category 1: Identity & Contact Overview */}
            <div className="lg:col-span-2 bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="ay-account-heading"><AccountSectionIcon name="person" />اطلاعات هویتی و حساب</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    مشخصات پایه حساب، نقش کاربری و وضعیت تأیید قوانین در سامانه
                  </p>
                </div>
                <span className="font-label text-label-sm text-primary px-3 py-1 rounded-lg bg-primary/10 border border-primary/30">
                  {ROLE_LABEL_FA[authUser.role]}
                  {authUser.salon_name ? ` · ${authUser.salon_name}` : ''}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">نام و نام خانوادگی</span>
                  <span className="font-body text-body-md text-pearl">{authUser.full_name}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">شماره موبایل</span>
                  <span className="font-body text-body-md text-pearl tabular-nums" dir="ltr">
                    {authUser.phone || '—'}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">تاریخ عضویت</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.created_at)}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">تأیید قوانین و حریم خصوصی</span>
                  <span className="font-body text-body-md text-pearl tabular-nums">
                    {formatJalaliDateTime(authUser.accepted_terms_at)}
                  </span>
                </div>
              </div>
            </div>

            {/* Category 2: Edit Name & Phone */}
            <form
              onSubmit={handleUpdateProfile}
              className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-4"
            >
              <div>
                <h2 className="ay-account-heading"><AccountSectionIcon name="edit" />ویرایش نام و شماره موبایل</h2>
                <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                  نام نمایشی در نوبت‌ها و شماره هماهنگی سفارش‌ها از این بخش قابل ویرایش است.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-fullname" className="font-label text-label-md text-on-surface">
                  نام و نام خانوادگی
                </label>
                <input
                  id="profile-fullname" name="name" autoComplete="name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="min-h-[46px] px-3.5 bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="profile-phone" className="font-label text-label-md text-on-surface">
                  شماره موبایل
                </label>
                <input
                  id="profile-phone"
                  type="tel" name="tel" autoComplete="tel" inputMode="tel"
                  required
                  dir="ltr"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="09171234567"
                  className="min-h-[46px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md tabular-nums focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingAction}
                className="btn-press self-start min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
              >
                {savingAction ? 'در حال ذخیره...' : 'ذخیره تغییرات مشخصات'}
              </button>
            </form>

            {/* Category 3: Unified Email Verification & Management */}
            <div
              id="account-email-section"
              className="bg-surface-container border border-outline-variant rounded-2xl p-3.5 sm:p-gutter-lg flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="ay-account-heading"><AccountSectionIcon name="mail" />مدیریت و تأیید ایمیل</h2>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    ایمیل برای ورود یک‌بارمصرف، تأیید حساب، تغییر رمز عبور و بازیابی دسترسی استفاده می‌شود.
                  </p>
                </div>
                <span
                  className={`font-label text-label-sm px-2.5 py-1 rounded-lg border shrink-0 ${
                    !authUser.email
                      ? 'bg-surface-container-low border-outline-variant text-on-surface-variant'
                      : authUser.email_verified_at
                        ? 'bg-[#32C48D]/15 border-[#32C48D]/40 text-[#32C48D]'
                        : 'bg-[#F4B860]/15 border-[#F4B860]/40 text-[#F4B860]'
                  }`}
                >
                  {!authUser.email
                    ? 'ثبت‌نشده'
                    : authUser.email_verified_at
                      ? 'تأییدشده'
                      : 'در انتظار تأیید'}
                </span>
              </div>

              {/* Current Email Verification Sub-box */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-label text-label-sm text-on-surface-variant">نشانی ایمیل فعلی</span>
                  <span className="font-body text-body-md text-pearl" dir="ltr">
                    {authUser.email || '—'}
                  </span>
                </div>
                {authUser.email && !authUser.email_verified_at && (
                  <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-body text-body-sm text-[#F4B860]">
                        برای فعال‌شدن کامل امکانات امنیتی، کد تأیید ایمیل خود را ثبت کنید.
                      </span>
                      <button
                        type="button"
                        disabled={emailActionBusy || emailOtpCooldownUntil > nowTick}
                        onClick={() => void handleSendEmailOtp()}
                        className="btn-press min-h-[44px] px-3.5 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                      >
                        {emailActionBusy
                          ? 'در حال ارسال...'
                          : emailOtpCooldownUntil > nowTick
                            ? `ارسال مجدد تا ${formatCountdownFa(emailOtpCooldownUntil - nowTick)}`
                            : emailOtpExpiresAt > 0
                              ? 'ارسال مجدد کد'
                              : 'ارسال کد تأیید'}
                      </button>
                    </div>
                    {emailOtpExpiresAt > 0 && (
                      <p
                        className={`font-label text-label-sm tabular-nums ${
                          emailOtpExpiresAt > nowTick ? 'text-on-surface-variant' : 'text-error'
                        }`}
                      >
                        {emailOtpExpiresAt > nowTick
                          ? `مهلت اعتبار کد: ${formatCountdownFa(emailOtpExpiresAt - nowTick)}`
                          : 'مهلت کد به پایان رسید؛ لطفاً دوباره کد ارسال کنید.'}
                      </p>
                    )}
                    {devEmailHint && (
                      <p className="text-label-sm text-primary tabular-nums">
                        کد آزمایشی: <strong dir="ltr">{devEmailHint}</strong>
                      </p>
                    )}
                    <form onSubmit={handleVerifyEmail} className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
                        name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                        maxLength={6}
                        required
                        dir="ltr"
                        value={emailCode}
                        onChange={(e) => setEmailCode(normalizeOtpDigits(e.target.value))}
                        placeholder="کد ۶ رقمی"
                        className="flex-1 min-h-[44px] px-3 text-center bg-surface-container border border-outline rounded-xl text-on-surface font-body text-body-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={emailActionBusy || emailCode.length !== 6}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm disabled:opacity-60"
                      >
                        تأیید ایمیل
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Change Email Sub-box */}
              <div className="flex flex-col gap-3 pt-1 border-t border-outline-variant">
                <div>
                  <h3 className="font-title text-title-sm text-pearl">تغییر نشانی ایمیل</h3>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    کد تأیید ۶ رقمی به نشانی جدید ارسال می‌شود و فقط پس از تأیید کد، ایمیل جایگزین خواهد شد.
                  </p>
                </div>
                {!emailChangeSentTo ? (
                  <form onSubmit={handleRequestEmailChange} className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="new-email-input" className="font-label text-label-sm text-on-surface">
                        ایمیل جدید
                      </label>
                      <input
                        id="new-email-input"
                        type="email" name="email" autoComplete="email"
                        required
                        dir="ltr"
                        value={newEmailInput}
                        onChange={(e) => setNewEmailInput(e.target.value)}
                        placeholder="name@example.com"
                        className="min-h-[44px] px-3.5 text-right bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-body-md focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="email-change-pass" className="font-label text-label-sm text-on-surface">
                        رمز عبور فعلی (برای تأیید هویت)
                      </label>
                      <PasswordInput
                        id="email-change-pass"
                        required
                        autoComplete="current-password"
                        value={emailChangePassword}
                        onChange={(e) => setEmailChangePassword(e.target.value)}
                        placeholder="رمز عبور فعلی خود را وارد کنید"
                        inputClassName="rounded-xl"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingAction}
                      className="btn-press self-start min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm disabled:opacity-60"
                    >
                      {savingAction ? 'در حال ارسال...' : 'ارسال کد تأیید به ایمیل جدید'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmEmailChange} className="flex flex-col gap-3">
                    <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant flex flex-col gap-1.5 font-body text-body-sm text-on-surface-variant">
                      <span>
                        کد ۶ رقمی به <strong dir="ltr" className="text-pearl">{emailChangeSentTo}</strong> ارسال شد.
                      </span>
                      {emailChangeExpiresAt > 0 && (
                        <span
                          className={`font-label text-label-sm tabular-nums ${
                            emailChangeExpiresAt > nowTick ? 'text-primary' : 'text-error'
                          }`}
                        >
                          {emailChangeExpiresAt > nowTick
                            ? `مهلت اعتبار کد: ${formatCountdownFa(emailChangeExpiresAt - nowTick)}`
                            : 'مهلت کد به پایان رسید؛ لطفاً دوباره درخواست دهید.'}
                        </span>
                      )}
                    </div>
                    {devEmailChangeHint && (
                      <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/40 text-primary font-label text-label-md tabular-nums">
                        کد آزمایشی محیط توسعه: <strong dir="ltr">{devEmailChangeHint}</strong>
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="confirm-new-email-code" className="font-label text-label-sm text-on-surface">
                        کد تأیید ۶ رقمی
                      </label>
                      <input
                        id="confirm-new-email-code"
                        type="text"
                        inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
                        name="one-time-code" autoComplete="one-time-code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                        maxLength={6}
                        required
                        dir="ltr"
                        value={emailChangeCode}
                        onChange={(e) => setEmailChangeCode(normalizeOtpDigits(e.target.value))}
                        placeholder="123456"
                        className="min-h-[44px] px-3.5 text-center bg-surface-container-low border border-outline rounded-xl text-on-surface font-body text-title-md tracking-widest tabular-nums focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailChangeSentTo(null);
                          setEmailChangeCode('');
                          setEmailChangeCooldownUntil(0);
                          setEmailChangeExpiresAt(0);
                          setDevEmailChangeHint(null);
                        }}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-surface-container-low border border-outline text-pearl font-label text-label-sm"
                      >
                        انصراف
                      </button>
                      <button
                        type="button"
                        disabled={savingAction || emailChangeCooldownUntil > nowTick || !emailChangePassword}
                        onClick={(e) => void handleRequestEmailChange(e)}
                        className="btn-press min-h-[44px] px-4 rounded-xl bg-primary/15 border border-primary text-primary font-label text-label-sm tabular-nums disabled:opacity-60"
                      >
                        {emailChangeCooldownUntil > nowTick
                          ? `ارسال مجدد تا ${formatCountdownFa(emailChangeCooldownUntil - nowTick)}`
                          : 'ارسال مجدد کد'}
                      </button>
                      <button
                        type="submit"
                        disabled={savingAction || emailChangeCode.length !== 6}
                        className="btn-press min-h-[44px] px-5 rounded-xl bg-primary text-on-primary font-label text-label-md disabled:opacity-60"
                      >
                        {savingAction ? 'در حال ثبت...' : 'تأیید و تغییر ایمیل'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </section>
  );
}
