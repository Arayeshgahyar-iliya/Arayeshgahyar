import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { toFaDigits } from '../data/mockData';
import { apiFetch, type BotProtectionPayload } from '../lib/api';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          theme?: 'dark' | 'light' | 'auto';
          language?: string;
          size?: 'normal' | 'compact' | 'flexible';
          appearance?: 'always' | 'execute' | 'interaction-only';
          retry?: 'auto' | 'never';
          'refresh-expired'?: 'auto' | 'manual' | 'never';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'timeout-callback'?: () => void;
          'error-callback'?: (errorCode?: string | number) => boolean | void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove?: (widgetId?: string) => void;
    };
    __ayTurnstileOnLoad?: () => void;
  }
}

export interface BotProtectionWidgetProps {
  onChange: (payload: BotProtectionPayload) => void;
  resetKey?: number;
  label?: string;
  compact?: boolean;
}

interface FallbackChallengeData {
  mode: 'fallback_math';
  challengeToken: string;
  powSalt: string;
  powPrefix: string;
  questionFa: string;
  options: number[];
}

const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAGyij5MlJMhNwZa6';
const TURNSTILE_PREVIEW_SITE_KEY = '1x00000000000000000000AA';
const TURNSTILE_NORMAL_WIDTH = 300;
const SCRIPT_TIMEOUT_MS = 2500;
const QUICK_SWITCH_HINT_MS = 1200;
const TURNSTILE_VERIFY_TIMEOUT_MS = 4000;

function isPreviewOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (host === 'arayeshgahyar.ir' || host.endsWith('.arayeshgahyar.ir')) {
    return false;
  }
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio') ||
    host.endsWith('.googleusercontent.com') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.workers.dev')
  );
}

// Lightweight SHA-256 helper using WebCrypto (with graceful pure-JS fallback for older mobile WebViews)
async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Pure JS SHA-256 fallback
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rrot = (v: number, n: number) => (v >>> n) | (v << (32 - n));
  const msgLen = bytes.length;
  const paddedLen = Math.ceil((msgLen + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[msgLen] = 0x80;
  const bitLen = msgLen * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let i = 0; i < paddedLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rrot(w[j - 15], 7) ^ rrot(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rrot(w[j - 2], 17) ^ rrot(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

async function solvePowNonce(salt: string, prefix: string): Promise<string> {
  const targetPrefix = prefix || '000';
  for (let nonce = 0; nonce < 250_000; nonce++) {
    const hash = await sha256Hex(`${salt}:${nonce}`);
    if (hash.startsWith(targetPrefix)) {
      return String(nonce);
    }
    if (nonce > 0 && nonce % 800 === 0) {
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }
  return '0';
}

let turnstileScriptPromise: Promise<void> | null = null;

export function preloadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const staleScripts = document.querySelectorAll<HTMLScriptElement>(
      'script[data-ay-turnstile="true"]'
    );
    staleScripts.forEach((node) => {
      if (node.dataset.loaded !== 'true') {
        node.remove();
      }
    });

    if (window.turnstile) {
      resolve();
      return;
    }

    let settled = false;
    let pollId: number | null = null;
    const clearPoll = () => {
      if (pollId !== null) {
        window.clearInterval(pollId);
        pollId = null;
      }
    };

    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      clearPoll();
      turnstileScriptPromise = null;
      document
        .querySelectorAll<HTMLScriptElement>('script[data-ay-turnstile="true"]')
        .forEach((n) => {
          if (n.dataset.loaded !== 'true') n.remove();
        });
      reject(new Error('turnstile_timeout'));
    }, SCRIPT_TIMEOUT_MS);

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      clearPoll();
      window.clearTimeout(timeoutId);
      resolve();
    };

    const finishError = () => {
      if (settled) return;
      settled = true;
      clearPoll();
      window.clearTimeout(timeoutId);
      turnstileScriptPromise = null;
      document
        .querySelectorAll<HTMLScriptElement>('script[data-ay-turnstile="true"]')
        .forEach((n) => {
          if (n.dataset.loaded !== 'true') n.remove();
        });
      reject(new Error('turnstile_load_failed'));
    };

    window.__ayTurnstileOnLoad = () => {
      const tag = document.querySelector<HTMLScriptElement>('script[data-ay-turnstile="true"]');
      if (tag) tag.dataset.loaded = 'true';
      if (window.turnstile) {
        finishSuccess();
      }
    };

    // Preconnect only here, where a form actually needs Turnstile.
    if (!document.querySelector('link[data-ay-turnstile-preconnect="true"]')) {
      const preconnect = document.createElement('link');
      preconnect.rel = 'preconnect';
      preconnect.href = 'https://challenges.cloudflare.com';
      preconnect.crossOrigin = 'anonymous';
      preconnect.dataset.ayTurnstilePreconnect = 'true';
      document.head.appendChild(preconnect);
    }
    const script = document.createElement('script');
    script.src =
      'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__ayTurnstileOnLoad';
    script.async = true;
    script.defer = true;
    script.dataset.ayTurnstile = 'true';
    script.onload = () => {
      script.dataset.loaded = 'true';
      if (window.turnstile) {
        finishSuccess();
        return;
      }
      let checks = 0;
      pollId = window.setInterval(() => {
        if (window.turnstile) {
          finishSuccess();
        } else if (checks++ > 40) {
          finishError();
        }
      }, 50);
    };
    script.onerror = finishError;
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

type WidgetStatus = 'loading' | 'ready' | 'verified' | 'error';

export function BotProtectionWidget({
  onChange,
  resetKey = 0,
}: BotProtectionWidgetProps) {
  const { securityConfig } = useApp();
  const honeypotId = useId();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [honeypot, setHoneypot] = useState('');
  const honeypotRef = useRef(honeypot);
  honeypotRef.current = honeypot;

  const prevResetKeyRef = useRef(resetKey);
  const [forcePreviewTestKey, setForcePreviewTestKey] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [widgetStatus, setWidgetStatus] = useState<WidgetStatus>('loading');
  const [scale, setScale] = useState(1);

  // Resilient local fallback state (zero external Cloudflare dependency for Iranian mobile networks)
  const [useFallback, setUseFallback] = useState(false);
  const [showQuickSwitch, setShowQuickSwitch] = useState(false);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [fallbackError, setFallbackError] = useState<string | null>(null);
  const [fallbackData, setFallbackData] = useState<FallbackChallengeData | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [fallbackSolving, setFallbackSolving] = useState(false);
  const [fallbackVerified, setFallbackVerified] = useState(false);

  const isPreviewHost =
    typeof window !== 'undefined' && isPreviewOrLocalHostname(window.location.hostname);

  const rawConfiguredKey = (securityConfig?.turnstileSiteKey || '').trim();
  const [stableSiteKey] = useState<string>(() => rawConfiguredKey || DEFAULT_TURNSTILE_SITE_KEY);
  const resolvedConfiguredKey =
    rawConfiguredKey && rawConfiguredKey !== stableSiteKey ? rawConfiguredKey : stableSiteKey;

  const siteKey =
    forcePreviewTestKey || isPreviewHost ? TURNSTILE_PREVIEW_SITE_KEY : resolvedConfiguredKey;

  const loadFallbackChallenge = useCallback(async () => {
    setFallbackLoading(true);
    setFallbackError(null);
    setFallbackData(null);
    setSelectedAnswer(null);
    setFallbackVerified(false);
    setFallbackSolving(false);
    onChangeRef.current({ hp_website: honeypotRef.current });
    try {
      const data = await apiFetch<FallbackChallengeData>('/api/v1/security/challenge?fallback=1');
      if (data?.challengeToken && data?.powSalt && Array.isArray(data.options)) {
        setFallbackData(data);
      } else {
        setFallbackError('دریافت سؤال امنیتی ممکن نشد؛ دوباره تلاش کنید.');
      }
    } catch (err) {
      setFallbackError(
        err instanceof Error ? err.message : 'دریافت سؤال امنیتی با خطا مواجه شد.'
      );
    } finally {
      setFallbackLoading(false);
    }
  }, []);

  const activateFallback = useCallback(() => {
    setUseFallback(true);
    setShowQuickSwitch(false);
    if (widgetIdRef.current && window.turnstile?.remove) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        // ignore
      }
      widgetIdRef.current = null;
    }
    void loadFallbackChallenge();
  }, [loadFallbackChallenge]);

  const handleSelectFallbackOption = async (opt: number) => {
    if (!fallbackData || fallbackSolving) return;
    setSelectedAnswer(opt);
    setFallbackSolving(true);
    setFallbackVerified(false);
    setFallbackError(null);
    try {
      const nonce = await solvePowNonce(fallbackData.powSalt, fallbackData.powPrefix);
      setFallbackVerified(true);
      onChangeRef.current({
        captcha_token: fallbackData.challengeToken,
        pow_nonce: nonce,
        math_answer: opt,
        hp_website: honeypotRef.current,
      });
    } catch {
      setFallbackError('محاسبه تأیید امنیتی ناموفق بود؛ دوباره تلاش کنید.');
    } finally {
      setFallbackSolving(false);
    }
  };

  useEffect(() => {
    const updateScale = () => {
      const available = wrapperRef.current?.clientWidth || 0;
      if (available > 0 && available < TURNSTILE_NORMAL_WIDTH) {
        setScale(Math.max(0.8, Number((available / (TURNSTILE_NORMAL_WIDTH + 4)).toFixed(3))));
      } else {
        setScale(1);
      }
    };

    updateScale();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && wrapperRef.current) {
      observer = new ResizeObserver(updateScale);
      observer.observe(wrapperRef.current);
    }
    window.addEventListener('resize', updateScale);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  useEffect(() => {
    if (useFallback) return;

    let cancelled = false;
    let verifiedLocal = false;
    setWidgetStatus('loading');
    setShowQuickSwitch(false);

    const hintTimer = window.setTimeout(() => {
      if (!cancelled && !verifiedLocal) {
        setShowQuickSwitch(true);
      }
    }, QUICK_SWITCH_HINT_MS);

    const stallTimer = window.setTimeout(() => {
      if (!cancelled && !verifiedLocal) {
        activateFallback();
      }
    }, SCRIPT_TIMEOUT_MS + 1000);

    let verifyWatchdog: number | null = null;

    void preloadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;

        if (widgetIdRef.current && window.turnstile.remove) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore
          }
          widgetIdRef.current = null;
        }
        containerRef.current.innerHTML = '';

        try {
          widgetIdRef.current = window.turnstile.render(containerRef.current, {
            sitekey: siteKey,
            theme: 'dark',
            language: 'fa',
            size: 'normal',
            retry: 'never',
            'refresh-expired': 'manual',
            callback: (token: string) => {
              if (cancelled) return;
              verifiedLocal = true;
              window.clearTimeout(stallTimer);
              window.clearTimeout(hintTimer);
              if (verifyWatchdog !== null) window.clearTimeout(verifyWatchdog);
              setShowQuickSwitch(false);
              setWidgetStatus('verified');
              onChangeRef.current({
                turnstile_token: token,
                hp_website: honeypotRef.current,
              });
            },
            'expired-callback': () => {
              if (cancelled) return;
              verifiedLocal = false;
              setWidgetStatus('ready');
              setShowQuickSwitch(true);
              onChangeRef.current({ hp_website: honeypotRef.current });
            },
            'timeout-callback': () => {
              if (cancelled || verifiedLocal) return;
              activateFallback();
            },
            'error-callback': (errorCode?: string | number) => {
              if (cancelled) return true;
              onChangeRef.current({ hp_website: honeypotRef.current });
              const codeStr = errorCode !== undefined ? String(errorCode) : '';
              if (
                codeStr === '110200' &&
                isPreviewHost &&
                siteKey !== TURNSTILE_PREVIEW_SITE_KEY
              ) {
                setForcePreviewTestKey(true);
                return true;
              }
              if (verifyWatchdog !== null) window.clearTimeout(verifyWatchdog);
              activateFallback();
              return true;
            },
          });
          window.clearTimeout(stallTimer);
          setWidgetStatus('ready');

          // challenges.cloudflare.com is slow or unreachable on many
          // Iranian networks: if the widget has not verified quickly,
          // switch automatically to the own-server fallback challenge
          // (signed math + proof-of-work, verified server-side) instead
          // of leaving the user staring at a spinner.
          verifyWatchdog = window.setTimeout(() => {
            if (!cancelled && !verifiedLocal) {
              activateFallback();
            }
          }, TURNSTILE_VERIFY_TIMEOUT_MS);
        } catch {
          activateFallback();
        }
      })
      .catch(() => {
        if (!cancelled) {
          activateFallback();
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(hintTimer);
      window.clearTimeout(stallTimer);
      if (verifyWatchdog !== null) window.clearTimeout(verifyWatchdog);
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isPreviewHost, retryCount, useFallback, activateFallback]);

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    onChangeRef.current({ hp_website: honeypotRef.current });

    if (useFallback) {
      void loadFallbackChallenge();
      return;
    }

    if (resetKey > 0 && widgetIdRef.current && window.turnstile?.reset) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        setWidgetStatus('ready');
      } catch {
        setRetryCount((c) => c + 1);
      }
    }
  }, [resetKey, useFallback, loadFallbackChallenge]);

  const handleSwitchBackToTurnstile = () => {
    turnstileScriptPromise = null;
    setUseFallback(false);
    setFallbackData(null);
    setFallbackVerified(false);
    setSelectedAnswer(null);
    onChangeRef.current({ hp_website: honeypotRef.current });
    setRetryCount((c) => c + 1);
  };

  return (
    <div ref={wrapperRef} className="w-full flex flex-col items-center justify-center gap-2">
      {/* Hidden anti-spam trap field (invisible to real users) */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor={honeypotId}>وب‌سایت</label>
        <input
          id={honeypotId}
          name="hp_website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => {
            const val = e.target.value;
            setHoneypot(val);
            honeypotRef.current = val;
            onChangeRef.current({ hp_website: val });
          }}
        />
      </div>

      {useFallback ? (
        <div className="w-full max-w-[340px] rounded-xl bg-surface-container-low border border-outline-variant p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm text-pearl flex items-center gap-1.5">
              <span
                className="material-symbols-outlined text-title-sm text-primary"
                aria-hidden="true"
              >
                verified_user
              </span>
              <span>تأیید امنیتی سریع</span>
            </span>
            <button
              type="button"
              onClick={handleSwitchBackToTurnstile}
              className="font-label text-label-sm text-on-surface-variant hover:text-primary transition-colors"
            >
              تلاش با بررسی اصلی
            </button>
          </div>

          {fallbackLoading ? (
            <div className="flex items-center justify-center gap-2 py-3 text-on-surface-variant font-label text-label-sm">
              <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
              <span>در حال دریافت سؤال امنیتی...</span>
            </div>
          ) : fallbackError ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <p className="font-body text-body-sm text-error text-center">{fallbackError}</p>
              <button
                type="button"
                onClick={() => void loadFallbackChallenge()}
                className="min-h-[36px] px-4 rounded-lg bg-primary/15 border border-primary/45 text-primary font-label text-label-sm"
              >
                دریافت سؤال جدید
              </button>
            </div>
          ) : fallbackData ? (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-body text-body-md text-pearl tabular-nums">
                  {fallbackData.questionFa}
                </p>
                <button
                  type="button"
                  disabled={fallbackSolving}
                  onClick={() => void loadFallbackChallenge()}
                  className="font-label text-label-sm text-on-surface-variant hover:text-primary shrink-0"
                >
                  سؤال دیگر
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {fallbackData.options.map((opt) => {
                  const isSelected = selectedAnswer === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={fallbackSolving}
                      onClick={() => void handleSelectFallbackOption(opt)}
                      className={`min-h-[42px] rounded-xl border font-title text-title-sm tabular-nums transition-colors ${
                        isSelected && fallbackVerified
                          ? 'bg-[#32C48D]/20 border-[#32C48D] text-[#32C48D]'
                          : isSelected
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface-container border-outline-variant text-pearl hover:border-primary'
                      }`}
                    >
                      {toFaDigits(opt)}
                    </button>
                  );
                })}
              </div>
              {fallbackSolving && (
                <p className="font-label text-label-sm text-on-surface-variant text-center">
                  در حال تأیید...
                </p>
              )}
              {fallbackVerified && !fallbackSolving && (
                <p className="font-label text-label-sm text-[#32C48D] text-center">
                  پاسخ انتخاب شد — می‌توانید فرم را ارسال کنید.
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div
            className="relative w-full min-h-[68px] flex items-center justify-center overflow-hidden"
            style={scale < 1 ? { height: `${Math.ceil(68 * scale)}px` } : undefined}
          >
            <div
              ref={containerRef}
              dir="ltr"
              style={{
                width: `${TURNSTILE_NORMAL_WIDTH}px`,
                ...(scale < 1
                  ? { transform: `scale(${scale})`, transformOrigin: 'center center' }
                  : {}),
              }}
              className={`min-h-[65px] mx-auto flex items-center justify-center transition-opacity ${
                widgetStatus === 'error'
                  ? 'opacity-0 pointer-events-none absolute'
                  : 'opacity-100'
              }`}
            />

            {widgetStatus === 'loading' && (
              <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm px-3 max-w-[300px] mx-auto h-[65px]">
                <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
                <span>در حال آماده‌سازی بررسی امنیتی...</span>
              </div>
            )}
          </div>

          {showQuickSwitch && widgetStatus !== 'verified' && (
            <button
              type="button"
              onClick={activateFallback}
              className="font-label text-label-sm text-primary hover:underline px-2 py-1"
            >
              تکمیل نشد؟ استفاده از تأیید امنیتی سریع
            </button>
          )}
        </>
      )}
    </div>
  );
}
