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
  const [caret, setCaret] = useState(0);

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
    setCaret(next.length);
    if (next.length === 6 && completedRef.current !== next) {
      completedRef.current = next;
      onComplete?.(next);
    }
  };

  const activeIndex = Math.min(5, Math.max(0, caret));

  return (
    <div dir="ltr" className="relative mx-auto w-full max-w-[21rem]" role="group" aria-label={ariaLabel}>
      <div aria-hidden="true" className="grid grid-cols-6 gap-1.5 min-[400px]:gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={`flex h-12 min-[400px]:h-14 items-center justify-center rounded-2xl border bg-surface-container-low font-title text-[22px] tabular-nums transition-[border-color,box-shadow,transform] duration-150 ${
              state === 'error'
                ? 'border-error text-error'
                : state === 'success'
                  ? 'border-[#32C48D] text-[#32C48D]'
                  : focused && i === activeIndex
                    ? 'border-primary text-pearl shadow-[0_0_0_3px_rgba(25,230,230,0.16)]'
                    : value[i]
                      ? 'border-primary/60 text-pearl'
                      : 'border-outline text-pearl'
            } ${disabled ? 'opacity-50' : ''}`}
          >
            {value[i] ?? ''}
          </span>
        ))}
      </div>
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
        onFocus={(e) => {
          setFocused(true);
          setCaret(e.currentTarget.selectionStart ?? value.length);
        }}
        onBlur={() => setFocused(false)}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? value.length)}
        onPaste={(e) => {
          e.preventDefault();
          applyValue(e.clipboardData.getData('text'));
        }}
        onChange={(e) => applyValue(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-center text-[16px] tracking-[1em] text-transparent caret-transparent outline-none selection:bg-transparent selection:text-transparent disabled:cursor-not-allowed"
      />
    </div>
  );
}
