import React, { useEffect, useRef, useState } from 'react';
import {
  applyTheme,
  readThemePreference,
  saveThemePreference,
  type ThemePreference,
} from '../lib/theme';

const OPTIONS: { value: ThemePreference; label: string; hint: string }[] = [
  { value: 'auto', label: 'خودکار', hint: 'هماهنگ با دستگاه' },
  { value: 'dark', label: 'تیره', hint: 'همیشه تیره' },
  { value: 'light', label: 'روشن', hint: 'همیشه روشن' },
];

function ThemeIcon({ preference }: { preference: ThemePreference }) {
  if (preference === 'light') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </svg>
    );
  }
  if (preference === 'dark') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ThemeToggle({ variant = 'icon' }: { variant?: 'icon' | 'row' } = {}) {
  const [preference, setPreference] = useState<ThemePreference>(() => readThemePreference());
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    applyTheme(preference);
    if (preference !== 'auto') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('auto');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preference]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const choose = (value: ThemePreference) => {
    setPreference(value);
    saveThemePreference(value);
    setOpen(false);
  };

  const current = OPTIONS.find((option) => option.value === preference);

  return (
    <div ref={rootRef} className={variant === 'row' ? 'relative w-full' : 'relative shrink-0'}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`تم سایت: ${current?.label ?? 'خودکار'}؛ برای تغییر بزنید`}
        title="تم سایت"
        className={variant === 'row'
          ? 'flex w-full min-h-[52px] items-center gap-2.5 px-3 rounded-xl bg-surface-container/60 border border-outline-variant/70 text-pearl hover:border-primary transition-colors font-label text-label-md'
          : 'inline-flex items-center justify-center w-11 h-11 rounded-xl bg-surface-container border border-outline text-pearl hover:border-primary hover:bg-surface-container-high transition-colors'}
      >
        <ThemeIcon preference={preference} />
        {variant === 'row' && (<>
          <span className="flex-1 text-right">تم سایت</span>
          <span className="text-on-surface-variant">{current?.label}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-on-surface-variant"><path d="m14.5 5.5-6 6.5 6 6.5" /></svg>
        </>)}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="انتخاب تم سایت"
          className={`absolute ${variant === 'row' ? 'right-0 w-full' : 'left-0 w-52'} top-[calc(100%+8px)] z-50 max-w-[calc(100vw-24px)] rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5`}
        >
          {OPTIONS.map((option) => {
            const selected = option.value === preference;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => choose(option.value)}
                className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-right font-label text-label-md ${
                  selected
                    ? 'bg-primary/12 text-primary border border-primary/45'
                    : 'text-on-surface hover:bg-surface-container border border-transparent'
                }`}
              >
                <ThemeIcon preference={option.value} />
                <span className="flex-1">
                  <span className="block">{option.label}</span>
                  <span className="block text-label-sm text-on-surface-variant">{option.hint}</span>
                </span>
                {selected && <span aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
