import React from 'react';
import { assessPassword } from '../lib/password';

const COLORS = ['#ef6a75', '#ef6a75', '#f4b860', '#32c48d', '#19e6e6'];

/** Beautiful live password status: four segments fill with a soft
 * gradient, label and one clear Persian hint underneath. */
export function PasswordStrength({ password, minLength = 8 }: { password: string; minLength?: number }) {
  if (!password) return null;
  const a = assessPassword(password, minLength);
  return (
    <div className="flex flex-col gap-1.5" aria-live="polite">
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
      <p className={`font-label text-label-sm ${a.valid ? 'text-success' : 'text-on-surface-variant'}`}>
        {a.valid ? '✓ ' : ''}{a.message}
      </p>
    </div>
  );
}
