import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  mode: 'turnstile' | 'captcha';
  turnstileSiteKey: string | null;
  challengeToken?: string;
  imageDataUrl?: string;
  powSalt?: string;
  powPrefix?: string;
  codeLength?: number;
  expiresInSeconds?: number;
}

interface BotProtectionWidgetProps {
  onChange: (payload: BotProtectionPayload) => void;
  resetKey?: number;
  compact?: boolean;
  label?: string;
}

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
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('turnstile_load_failed')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('turnstile_load_failed'));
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
    // Fast hex prefix check for '000' (first byte == 0 and high nibble of second byte == 0)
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

function normalizeCaptchaInput(val: string): string {
  return val
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
}

export function BotProtectionWidget({
  onChange,
  resetKey = 0,
  compact = false,
  label = 'سپر امنیتی ضدربات',
}: BotProtectionWidgetProps) {
  const { securityConfig } = useApp();
  const [challengeToken, setChallengeToken] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [powNonce, setPowNonce] = useState('');
  const [powReady, setPowReady] = useState(false);
  const [answer, setAnswer] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const challengeReqRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const isTurnstile =
    securityConfig.mode === 'turnstile' && Boolean(securityConfig.turnstileSiteKey);

  const loadCaptchaChallenge = useCallback(async () => {
    const reqId = ++challengeReqRef.current;
    setLoading(true);
    setLoadError(null);
    setAnswer('');
    setPowNonce('');
    setPowReady(false);
    onChangeRef.current({});
    try {
      const data = await apiFetch<ChallengeResponse>('/api/v1/security/challenge');
      if (reqId !== challengeReqRef.current) return;
      if (data.mode === 'captcha' && data.challengeToken && data.imageDataUrl) {
        setChallengeToken(data.challengeToken);
        setImageDataUrl(data.imageDataUrl);
        setLoading(false);

        const nonce = await solveLightweightPow(data.powSalt || '', data.powPrefix || '000');
        if (reqId !== challengeReqRef.current) return;
        setPowNonce(nonce);
        setPowReady(true);
      } else {
        setLoadError('پاسخ امنیتی نامعتبر از سرور دریافت شد.');
        setLoading(false);
      }
    } catch {
      if (reqId === challengeReqRef.current) {
        setLoadError('بارگذاری کد امنیتی انجام نشد.');
        setLoading(false);
      }
    }
  }, []);

  // Turnstile mode setup & reset handling
  useEffect(() => {
    if (!isTurnstile || !securityConfig.turnstileSiteKey) return;
    let cancelled = false;
    setLoadError(null);

    void ensureTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current && window.turnstile.remove) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
        onChangeRef.current({});
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: securityConfig.turnstileSiteKey!,
          theme: 'dark',
          language: 'fa',
          callback: (token: string) => {
            onChangeRef.current({ turnstile_token: token, hp_website: honeypot });
          },
          'expired-callback': () => {
            onChangeRef.current({});
          },
          'error-callback': () => {
            onChangeRef.current({});
            setLoadError('بارگذاری ویجت Cloudflare Turnstile ناموفق بود.');
          },
        });
        setTurnstileReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('اتصال به سرویس Cloudflare Turnstile برقرار نشد.');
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
  }, [isTurnstile, securityConfig.turnstileSiteKey, honeypot]);

  // Reset Turnstile or reload CAPTCHA whenever resetKey increments
  useEffect(() => {
    if (isTurnstile) {
      if (resetKey > 0 && widgetIdRef.current && window.turnstile?.reset) {
        window.turnstile.reset(widgetIdRef.current);
        onChangeRef.current({});
      }
      return;
    }
    void loadCaptchaChallenge();
  }, [isTurnstile, resetKey, loadCaptchaChallenge]);

  // Propagate changes once user types answer OR pow completes
  useEffect(() => {
    if (isTurnstile) return;
    onChangeRef.current({
      captcha_token: challengeToken,
      captcha_answer: answer,
      pow_nonce: powNonce,
      hp_website: honeypot,
    });
  }, [isTurnstile, challengeToken, answer, powNonce, honeypot]);

  const handleAnswerChange = (nextVal: string) => {
    setAnswer(normalizeCaptchaInput(nextVal));
  };

  return (
    <div
      className={`rounded-xl bg-surface-container border border-outline-variant ${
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
        <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-primary">
          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
            shield_lock
          </span>
          {label}
        </span>
        <span className="font-label text-label-sm text-on-surface-variant inline-flex items-center gap-1">
          {isTurnstile ? (
            'Cloudflare Turnstile'
          ) : (
            <>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  powReady ? 'bg-primary' : 'bg-secondary animate-pulse'
                }`}
              />
              <span>{powReady ? 'تصویر یک‌بارمصرف + اثبات مرورگر' : 'در حال تولید سپر امنیتی...'}</span>
            </>
          )}
        </span>
      </div>

      {isTurnstile ? (
        <div className="flex flex-col gap-2">
          <div ref={containerRef} className="min-h-[65px] flex items-center justify-center" />
          {!turnstileReady && !loadError && (
            <span className="font-body text-body-sm text-on-surface-variant text-center">
              در حال آماده‌سازی سپر امنیتی کلودفلر...
            </span>
          )}
          {loadError && (
            <span className="font-label text-label-sm text-danger text-center">{loadError}</span>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative h-[54px] min-w-[196px] rounded-lg border border-outline bg-surface flex items-center justify-center overflow-hidden shrink-0">
              {loading ? (
                <span className="font-label text-label-sm text-on-surface-variant">در حال تولید کد...</span>
              ) : imageDataUrl ? (
                <img
                  src={imageDataUrl}
                  alt="کد امنیتی تصویری حروف و اعداد"
                  className="h-[52px] w-auto select-none"
                  draggable={false}
                />
              ) : (
                <span className="font-label text-label-sm text-danger">خطا در تصویر</span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void loadCaptchaChallenge()}
              disabled={loading}
              title="تولید کد امنیتی جدید"
              aria-label="تولید کد امنیتی جدید"
              className="w-11 h-[54px] rounded-lg bg-surface border border-outline text-pearl hover:border-primary hover:text-primary flex items-center justify-center shrink-0 transition-colors"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                refresh
              </span>
            </button>

            <input
              type="text"
              dir="ltr"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={6}
              value={answer}
              onChange={(e) => handleAnswerChange(e.target.value)}
              placeholder="کد ۶ کاراکتری"
              aria-label="پاسخ کد امنیتی ۶ کاراکتری"
              className="flex-1 min-w-[130px] min-h-[54px] px-3 rounded-lg bg-surface border border-outline text-pearl text-center tracking-[0.22em] font-title text-title-md uppercase focus:outline-none focus:border-primary"
            />
          </div>

          <span className="font-label text-label-sm text-on-surface-variant">
            ترکیب تصادفی ۶ کاراکتری حروف انگلیسی و اعداد داخل تصویر را وارد کنید (هر کد فقط یک بار معتبر است).
          </span>

          {loadError && (
            <span className="font-label text-label-sm text-danger">{loadError}</span>
          )}
        </div>
      )}
    </div>
  );
}
