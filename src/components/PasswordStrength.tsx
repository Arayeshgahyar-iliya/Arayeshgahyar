import React from 'react';
import { assessPassword } from '../lib/password';

const COLORS = ['#ef6a75', '#ef6a75', '#f4b860', '#32c48d', '#19e6e6'];

/**
 * Live password status like professional sites: four segments, label,
 * one clear sentence and a checklist that ticks off as the user types.
 * With `guide`, the checklist and the Google strong-password hint show
 * even before typing (account creation / password reset). The hint is
 * only text: the suggestion itself comes from Google Password Manager
 * through the standard new-password autocomplete, and the password is
 * never sent anywhere by this component.
 */
export function PasswordStrength({
  password,
  minLength = 6,
  guide = false,
}: {
  password: string;
  minLength?: number;
  guide?: boolean;
}) {
  if (!password && !guide) return null;
  const a = assessPassword(password, minLength);
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
      {password && (
        <div className="flex items-center gap-1.5" role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={a.score} aria-label={`قدرت رمز عبور: ${a.label}`}>
          {[1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="h-1.5 flex-1 rounded-full transition-all duration-300"
              style={{
                backgroundColor: i <= a.score ? COLORS[a.score] : 'var(--color-outline-variant)',
                boxShadow: i <= a.score ? `0 2px 10px ${COLORS[a.score]}66` : 'none',
              }}
            />
          ))}
          <span className="font-label text-label-sm font-bold shrink-0" style={{ color: COLORS[a.score] }}>
            {a.label}
          </span>
        </div>
      )}
      {password && (
        <p className={`font-label text-label-sm ${a.valid ? 'text-success' : 'text-on-surface-variant'}`}>
          {a.valid ? '✓ ' : ''}{a.message}
        </p>
      )}
      {guide && (
        <>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
            {a.tips.map((tip) => (
              <li
                key={tip.text}
                className={`font-label text-label-sm flex items-center gap-1.5 ${tip.done ? 'text-success' : 'text-on-surface-variant'}`}
              >
                <span aria-hidden="true">{tip.done ? '✓' : '○'}</span>
                {tip.text}
              </li>
            ))}
          </ul>
          <p className="font-label text-label-sm text-on-surface-variant">
            💡 اگر گوگل «رمز قوی» پیشنهاد داد، همان را انتخاب کنید؛ در حساب گوگل شما ذخیره می‌شود.
          </p>
        </>
      )}
    </div>
  );
}
