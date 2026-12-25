import React, { useEffect, useRef } from 'react';

export type StatusAlertVariant = 'success' | 'error' | 'warning';

interface StatusAlertProps {
  variant: StatusAlertVariant;
  message: React.ReactNode;
  title?: string;
  onDismiss?: () => void;
  className?: string;
}

const VARIANT_META: Record<
  StatusAlertVariant,
  { container: string; icon: string; iconColor: string; role: 'status' | 'alert' }
> = {
  success: {
    container: 'ay-alert ay-alert-success',
    icon: 'check_circle',
    iconColor: 'text-[#34d399]',
    role: 'status',
  },
  error: {
    container: 'ay-alert ay-alert-error',
    icon: 'error',
    iconColor: 'text-[#fb7185]',
    role: 'alert',
  },
  warning: {
    container: 'ay-alert ay-alert-warning',
    icon: 'warning',
    iconColor: 'text-[#fbbf24]',
    role: 'alert',
  },
};

export function StatusAlert({
  variant,
  message,
  title,
  onDismiss,
  className = '',
}: StatusAlertProps) {
  const meta = VARIANT_META[variant];
  const timer = useRef<number | null>(null);
  const text = typeof message === 'string' ? message : '';
  const schedule = () => {
    if (!onDismiss || variant === 'error') return; // errors stay until closed
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(onDismiss, Math.min(9000, 4000 + text.length * 45));
  };
  useEffect(() => {
    schedule();
    return () => { if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant, text]);
  return (
    <div
      onMouseEnter={() => { if (timer.current) window.clearTimeout(timer.current); }}
      onMouseLeave={schedule}
      onFocus={() => { if (timer.current) window.clearTimeout(timer.current); }}
      onBlur={schedule}
      role={meta.role}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`${meta.container} ay-status-alert ${className}`.trim()}
    >
      <span
        className={`material-symbols-outlined text-[20px] shrink-0 mt-0.5 ${meta.iconColor}`}
        aria-hidden="true"
      >
        {meta.icon}
      </span>
      <div className="flex-1 min-w-0 font-label text-label-md leading-relaxed">
        {title && <p className="font-title text-title-sm mb-0.5">{title}</p>}
        <div>{message}</div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="بستن پیام"
          className="w-11 h-11 -m-2 rounded-lg inline-flex items-center justify-center opacity-75 hover:opacity-100 hover:bg-white/10 transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            close
          </span>
        </button>
      )}
    </div>
  );
}
