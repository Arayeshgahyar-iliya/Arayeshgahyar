import React, { useState } from 'react';

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  inputClassName?: string;
  showStrengthHint?: boolean;
}

export function PasswordInput({
  className = '',
  inputClassName = '',
  showStrengthHint = false,
  ...rest
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <div className="relative flex items-center w-full">
        <input
          {...rest}
          type={visible ? 'text' : 'password'}
          dir="ltr"
          autoComplete={rest.autoComplete || 'current-password'}
          className={`w-full min-h-[48px] pl-14 pr-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md transition-colors focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none ${inputClassName}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
          aria-pressed={visible}
          title={visible ? 'مخفی کردن رمز عبور (نقطه‌ای)' : 'نمایش حروف رمز عبور'}
          className="absolute left-1.5 w-11 h-11 rounded-md flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {visible ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3.2" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6" aria-hidden="true"><path d="M3 3l18 18" /><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-2.7 3.1M6.6 7.2A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1" /><path d="M9.9 9.9a3.2 3.2 0 0 0 4.2 4.2" /></svg>
          )}
        </button>
      </div>
      {showStrengthHint && (
        <span className="font-label text-label-sm text-on-surface-variant">
          {visible
            ? 'نمایش رمز روشن است؛ برای مخفی شدن دوباره روی آیکون چشم بزنید.'
            : 'برای دیدن حروف رمز روی آیکون چشم بزنید.'}
        </span>
      )}
    </div>
  );
}
