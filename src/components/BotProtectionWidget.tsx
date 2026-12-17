import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiFetch, type BotProtectionPayload } from '../lib/api';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'dark' | 'light' | 'auto';
          size?: 'normal' | 'flexible' | 'compact';
          language?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset?: (widgetId: string) => void;
      remove?: (widgetId: string) => void;
    };
  }
}

interface ChallengeResponse {
  mode: 'turnstile' | 'click_verify';
  turnstileSiteKey: string | null;
  challengeToken?: string;
  powSalt?: string;
  powPrefix?: string;
  expiresInSeconds?: number;
}

interface BotProtectionWidgetProps {
  onChange: (payload: BotProtectionPayload) => void;
  resetKey?: number;
  compact?: boolean;
  label?: string;
}

type ClickVerifyState = 'idle' | 'verifying' | 'verified' | 'error';

let turnstileScriptPromise: Promise<void> | null = null;

function ensureTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="challenges.cloudflare.com/turnstile"]'
    );
    if (existing) {
      const waitCheck = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(waitCheck);
          resolve();
        }
      }, 120);
      existing.addEventListener(
        'load',
        () => {
          window.clearInterval(waitCheck);
          resolve();
        },
        { once: true }
      );
      existing.addEventListener(
        'error',
        () => {
          window.clearInterval(waitCheck);
          turnstileScriptPromise = null;
          existing.remove();
          reject(new Error('turnstile_load_failed'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      script.remove();
      reject(new Error('turnstile_load_failed'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

async function solveLightweightPow(salt: string, prefix: string): Promise<string> {
  if (!salt || typeof crypto === 'undefined' || !crypto.subtle) return '';
  const enc = new TextEncoder();
  const targetPrefix = prefix || '000';
  for (let nonce = 0; nonce < 200_000; nonce++) {
    const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${salt}:${nonce}`));
    const bytes = new Uint8Array(digest);
    if (targetPrefix === '000') {
      if (bytes[0] === 0 && (bytes[1] >> 4) === 0) {
        return String(nonce);
      }
    } else {
      const hex = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      if (hex.startsWith(targetPrefix)) {
        return String(nonce);
      }
    }
  }
  return '';
}

export function BotProtectionWidget({
  onChange,
  resetKey = 0,
  compact = false,
  label = 'بررسی امنیتی ضدربات',
}: BotProtectionWidgetProps) {
  const { securityConfig } = useApp();
  const [clickState, setClickState] = useState<ClickVerifyState>('idle');
  const [honeypot, setHoneypot] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [mountAttempt, setMountAttempt] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const challengeReqRef = useRef(0);
  const latestPayloadRef = useRef<BotProtectionPayload>({});
  const honeypotRef = useRef(honeypot);
  honeypotRef.current = honeypot;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const isTurnstile =
    securityConfig?.mode === 'turnstile' && Boolean(securityConfig?.turnstileSiteKey);

  // Official Cloudflare Turnstile widget setup
  useEffect(() => {
    if (!isTurnstile || !securityConfig?.turnstileSiteKey) return;
    let cancelled = false;
    setLoadError(null);
    setTurnstileReady(false);

    void ensureTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current && window.turnstile.remove) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
        latestPayloadRef.current = {};
        onChangeRef.current({});
        const turnstileSize =
          typeof window !== 'undefined' && window.innerWidth < 380 ? 'compact' : 'flexible';
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: securityConfig.turnstileSiteKey!,
          theme: 'dark',
          size: turnstileSize,
          language: 'fa',
          callback: (token: string) => {
            const payload: BotProtectionPayload = {
              turnstile_token: token,
              hp_website: honeypotRef.current,
            };
            latestPayloadRef.current = payload;
            onChangeRef.current(payload);
          },
          'expired-callback': () => {
            latestPayloadRef.current = {};
            onChangeRef.current({});
          },
          'error-callback': () => {
            latestPayloadRef.current = {};
            onChangeRef.current({});
            setLoadError('تأیید امنیتی کلودفلر کامل نشد؛ لطفاً دوباره تلاش کنید.');
          },
        });
        setTurnstileReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('دریافت ویجت رسمی کلودفلر با خطا مواجه شد.');
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup error
        }
        widgetIdRef.current = null;
      }
    };
  }, [isTurnstile, securityConfig?.turnstileSiteKey, mountAttempt]);

  // Reset widget cleanly whenever resetKey increments
  useEffect(() => {
    challengeReqRef.current += 1;
    setLoadError(null);
    latestPayloadRef.current = {};
    onChangeRef.current({});

    if (isTurnstile) {
      if (resetKey > 0 && widgetIdRef.current && window.turnstile?.reset) {
        window.turnstile.reset(widgetIdRef.current);
      }
      return;
    }

    setClickState('idle');
  }, [isTurnstile, resetKey]);

  // Update honeypot if touched without remounting Turnstile iframe
  useEffect(() => {
    if (!honeypot) return;
    if (Object.keys(latestPayloadRef.current).length > 0) {
      const updated = { ...latestPayloadRef.current, hp_website: honeypot };
      latestPayloadRef.current = updated;
      onChangeRef.current(updated);
    }
  }, [honeypot]);

  const handleClickVerify = async () => {
    if (clickState === 'verifying' || clickState === 'verified') return;
    const reqId = ++challengeReqRef.current;
    setClickState('verifying');
    setLoadError(null);
    latestPayloadRef.current = {};
    onChangeRef.current({});

    const startedAt = Date.now();
    try {
      const data = await apiFetch<ChallengeResponse>('/api/v1/security/challenge');
      if (reqId !== challengeReqRef.current) return;

      if (!data.challengeToken) {
        throw new Error('challenge_missing');
      }

      const nonce = await solveLightweightPow(data.powSalt || '', data.powPrefix || '000');
      if (reqId !== challengeReqRef.current) return;

      // Ensure human interaction timing window (>= 500ms) expected by server verification
      const elapsed = Date.now() - startedAt;
      if (elapsed < 560) {
        await new Promise((r) => setTimeout(r, 560 - elapsed));
      }
      if (reqId !== challengeReqRef.current) return;

      const payload: BotProtectionPayload = {
        captcha_token: data.challengeToken,
        pow_nonce: nonce,
        hp_website: honeypotRef.current,
      };
      latestPayloadRef.current = payload;
      onChangeRef.current(payload);
      setClickState('verified');
    } catch {
      if (reqId === challengeReqRef.current) {
        setClickState('error');
        setLoadError('بررسی امنیتی کامل نشد؛ لطفاً دوباره کلیک کنید.');
        latestPayloadRef.current = {};
        onChangeRef.current({});
      }
    }
  };

  return (
    <div
      className={`rounded-xl bg-surface-container-low border border-outline-variant ${
        compact ? 'p-3' : 'p-3.5'
      } flex flex-col gap-2.5 relative`}
    >
      {/* Invisible Honeypot field to catch automated bots */}
      <input
        type="text"
        name="website_url"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="absolute -left-[9999px] w-px h-px opacity-0 pointer-events-none"
      />

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant">
          <span className="material-symbols-outlined text-body-md text-primary" aria-hidden="true">
            shield_lock
          </span>
          {label}
        </span>
        <span className="font-label text-label-sm text-on-surface-variant">
          {isTurnstile ? 'کلودفلر ترنستایل' : 'بررسی داخلی موقت'}
        </span>
      </div>

      {isTurnstile ? (
        <div className="flex flex-col gap-2">
          <div className="w-full overflow-x-auto flex justify-center">
            <div ref={containerRef} className="min-h-[65px] w-full flex items-center justify-center" />
          </div>
          {!turnstileReady && !loadError && (
            <span className="font-body text-body-sm text-on-surface-variant text-center">
              در حال بارگذاری ویجت رسمی کلودفلر...
            </span>
          )}
          {loadError && (
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="font-label text-label-sm text-error">{loadError}</span>
              <button
                type="button"
                onClick={() => {
                  setLoadError(null);
                  if (widgetIdRef.current && window.turnstile?.reset) {
                    window.turnstile.reset(widgetIdRef.current);
                  } else {
                    turnstileScriptPromise = null;
                    setMountAttempt((n) => n + 1);
                  }
                }}
                className="font-label text-label-sm text-primary hover:underline"
              >
                تلاش مجدد
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => void handleClickVerify()}
            disabled={clickState === 'verifying'}
            aria-pressed={clickState === 'verified'}
            className={`w-full min-h-[54px] px-4 rounded-xl border flex items-center justify-between gap-3 transition-all duration-200 ${
              clickState === 'verified'
                ? 'bg-primary/10 border-primary/50 text-pearl cursor-default'
                : clickState === 'error'
                  ? 'bg-error/10 border-error/50 text-pearl hover:border-primary'
                  : 'bg-surface-container border-outline text-pearl hover:border-primary/70 active:scale-[0.995]'
            }`}
          >
            <span className="flex items-center gap-3">
              <span
                className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors shrink-0 ${
                  clickState === 'verified'
                    ? 'bg-primary border-primary text-on-primary'
                    : clickState === 'verifying'
                      ? 'bg-surface border-primary/60 text-primary'
                      : 'bg-surface border-outline-variant'
                }`}
              >
                {clickState === 'verified' ? (
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    check
                  </span>
                ) : clickState === 'verifying' ? (
                  <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                ) : null}
              </span>
              <span className="font-label text-label-md text-right">
                {clickState === 'verified'
                  ? 'تأیید امنیتی فرم انجام شد'
                  : clickState === 'verifying'
                    ? 'در حال بررسی امنیتی مرورگر...'
                    : 'تأیید کنید ربات نیستید (کلیک کنید)'}
              </span>
            </span>

            <span className="flex items-center gap-1.5 text-on-surface-variant shrink-0">
              <span
                className={`material-symbols-outlined text-title-md ${
                  clickState === 'verified' ? 'text-primary' : 'text-on-surface-variant'
                }`}
                aria-hidden="true"
              >
                {clickState === 'verified' ? 'verified_user' : 'touch_app'}
              </span>
            </span>
          </button>

          <span className="font-label text-label-sm text-on-surface-variant">
            تا زمان اتصال کلیدهای رسمی کلودفلر، فرم با بررسی امنیتی داخلی محافظت می‌شود.
          </span>
          {loadError && <span className="font-label text-label-sm text-error">{loadError}</span>}
        </div>
      )}
    </div>
  );
}
