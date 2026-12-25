import React, { useEffect, useRef, useState } from 'react';

/**
 * Minimal six-cell verification code backed by ONE real input.
 *
 * Mobile operating systems only offer the code from Mail/Messages when
 * they see a single focused field with autocomplete="one-time-code".
 * Six separate inputs break that suggestion on iOS and Android, so the
 * cells below are purely visual and the transparent input spans them.
 */
export function OtpCodeInput({ id, value, onChange, onComplete, disabled, state = 'idle', autoFocus = true, ariaLabel = 'کد تأیید ۶ رقمی' }: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  disabled?: boolean;
  /** Per-state feedback: wrong code turns red, verified turns green. */
  state?: 'idle' | 'error' | 'success';
  autoFocus?: boolean;
  ariaLabel?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const completedRef = useRef<string | null>(null);
  const [focused, setFocused] = useState(false);

  const normalize = (raw: string) => raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '').slice(0, 6);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    // Focus after paint so the mobile keyboard and the OS one-time-code
    // suggestion appear together when the code form opens.
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocus, disabled]);

  useEffect(() => {
    if (value.length < 6) completedRef.current = null;
  }, [value]);

  const applyValue = (raw: string) => {
    const next = normalize(raw);
    onChange(next);
    if (next.length === 6 && completedRef.current !== next) {
      completedRef.current = next;
      onComplete?.(next);
    }
  };

  return (
    <div dir="ltr" className="relative mx-auto w-full max-w-[21rem]" role="group" aria-label={ariaLabel}>
      {/* ONE real, visible input: a transparent overlay input is skipped
          by mobile one-time-code autofill heuristics, so the digits are
          shown by the field itself with wide letter spacing. */}
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        enterKeyHint="done"
        name="one-time-code"
        autoComplete="one-time-code"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={ariaLabel}
        aria-invalid={state === 'error'}
        disabled={disabled}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onPaste={(e) => {
          e.preventDefault();
          applyValue(e.clipboardData.getData('text'));
        }}
        onChange={(e) => applyValue(e.target.value)}
        placeholder="------"
        className={`h-14 w-full rounded-2xl border bg-surface-container-low text-center font-title text-[24px] tabular-nums tracking-[0.55em] indent-[0.55em] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-on-surface-variant/50 disabled:opacity-50 ${
          state === 'error'
            ? 'border-error text-error'
            : state === 'success'
              ? 'border-[#32C48D] text-[#32C48D]'
              : focused
                ? 'border-primary text-pearl shadow-[0_0_0_3px_rgba(25,230,230,0.16)]'
                : 'border-outline text-pearl'
        }`}
      />
    </div>
  );
}
