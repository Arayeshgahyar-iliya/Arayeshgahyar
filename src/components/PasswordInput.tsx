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
          className={`w-full min-h-[48px] pl-12 pr-3.5 text-right bg-surface-container-low border border-outline rounded-md text-on-surface font-body text-body-md transition-colors focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none ${inputClassName}`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
          aria-pressed={visible}
          title={visible ? 'مخفی کردن رمز عبور (نقطه‌ای)' : 'نمایش حروف رمز عبور'}
          className="absolute left-1.5 w-10 h-10 rounded-md flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            {visible ? 'visibility' : 'visibility_off'}
          </span>
        </button>
      </div>
      {showStrengthHint && (
        <span className="font-label text-label-sm text-on-surface-variant">
          {visible
            ? 'رمز عبور قابل مشاهده است؛ با کلیک روی چشم دوباره به حالت مخفی (نقطه‌ای) برمی‌گردد.'
            : 'رمز عبور در حالت مخفی (نقطه‌ای) است؛ برای بررسی حروف روی آیکون چشم بزنید.'}
        </span>
      )}
    </div>
  );
}
