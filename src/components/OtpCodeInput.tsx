import React, { useRef } from 'react';

/**
 * Six-box verification code: proportionate boxes in one row, Persian/
 * Arabic digits forgiven, paste fills all boxes, auto-submit on the
 * last digit, one-time-code autofill, clear per-box state.
 */
export function OtpCodeInput({ id, value, onChange, onComplete, disabled, state = 'idle' }: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  disabled?: boolean;
  /** Per-state feedback: wrong code turns red, verified turns green. */
  state?: 'idle' | 'error' | 'success';
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const normalize = (raw: string) => raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '').slice(0, 6);

  const setValue = (next: string, focusIndex?: number) => {
    onChange(next);
    if (next.length === 6) onComplete?.(next);
    if (focusIndex != null) refs.current[Math.min(5, Math.max(0, focusIndex))]?.focus();
  };

  return (
    <div dir="ltr" className="flex gap-1.5 min-[400px]:gap-2 justify-center" role="group" aria-label="کد تأیید ۶ رقمی">
      {Array.from({ length: 6 }, (_, i) => (
        <input
          key={i}
          id={i === 0 ? id : undefined}
          ref={(el) => { refs.current[i] = el; }}
          type="text"
          inputMode="numeric"
          name={i === 0 ? 'one-time-code' : undefined}
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label={`رقم ${i + 1} کد تأیید`}
          disabled={disabled}
          value={value[i] ?? ''}
          onFocus={(e) => e.target.select()}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = normalize(e.clipboardData.getData('text'));
            if (pasted) setValue(pasted, Math.min(5, pasted.length));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
          }}
          onChange={(e) => {
            const digits = normalize(e.target.value);
            if (!digits) {
              setValue((value.slice(0, i) + value.slice(i + 1)).slice(0, 6));
              return;
            }
            if (digits.length > 1) { setValue(digits, Math.min(5, digits.length)); return; }
            const next = (value.padEnd(i, ' ').slice(0, i) + digits + value.slice(i + 1))
              .replace(/ /g, '').slice(0, 6);
            setValue(next, i + 1);
          }}
          aria-invalid={state === 'error'}
          className={`w-10 h-12 min-[380px]:w-11 min-[400px]:h-14 sm:w-12 text-center rounded-2xl border bg-surface-container-low text-pearl font-title text-[22px] tabular-nums outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/30 disabled:opacity-50 ${state === 'error' ? 'border-error text-error' : state === 'success' ? 'border-[#32C48D] text-[#32C48D]' : value[i] ? 'border-primary/70' : 'border-outline'}`}
        />
      ))}
    </div>
  );
}
