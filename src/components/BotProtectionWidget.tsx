import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import type { BotProtectionPayload } from '../lib/api';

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
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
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

const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAGyij5MlJMhNwZa6';
const TURNSTILE_PREVIEW_SITE_KEY = '1x00000000000000000000AA';
const TURNSTILE_NORMAL_WIDTH = 300;
const SCRIPT_TIMEOUT_MS = 10000;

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

  const isPreviewHost =
    typeof window !== 'undefined' && isPreviewOrLocalHostname(window.location.hostname);

  // Stabilize initial site key so async bootstrap resolving to the same key never destroys the live widget
  const rawConfiguredKey = (securityConfig?.turnstileSiteKey || '').trim();
  const [stableSiteKey] = useState<string>(() => rawConfiguredKey || DEFAULT_TURNSTILE_SITE_KEY);
  const resolvedConfiguredKey =
    rawConfiguredKey && rawConfiguredKey !== stableSiteKey ? rawConfiguredKey : stableSiteKey;

  const siteKey =
    forcePreviewTestKey || isPreviewHost ? TURNSTILE_PREVIEW_SITE_KEY : resolvedConfiguredKey;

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
    let cancelled = false;
    setWidgetStatus('loading');

    const stallTimer = window.setTimeout(() => {
      if (!cancelled) {
        setWidgetStatus((prev) => (prev === 'loading' ? 'error' : prev));
      }
    }, SCRIPT_TIMEOUT_MS + 1500);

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
            callback: (token: string) => {
              if (cancelled) return;
              window.clearTimeout(stallTimer);
              setWidgetStatus('verified');
              onChangeRef.current({
                turnstile_token: token,
                hp_website: honeypotRef.current,
              });
            },
            'expired-callback': () => {
              if (cancelled) return;
              setWidgetStatus('ready');
              onChangeRef.current({ hp_website: honeypotRef.current });
            },
            'error-callback': (errorCode?: string | number) => {
              if (cancelled) return;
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
              setWidgetStatus('error');
              return true;
            },
          });
          // Mark widget mounted so the placeholder clears cleanly as soon as iframe attaches
          window.clearTimeout(stallTimer);
          setWidgetStatus('ready');
        } catch {
          setWidgetStatus('error');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWidgetStatus('error');
        }
      });

    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isPreviewHost, retryCount]);

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    onChangeRef.current({ hp_website: honeypotRef.current });
    if (resetKey > 0 && widgetIdRef.current && window.turnstile?.reset) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        setWidgetStatus('ready');
      } catch {
        setRetryCount((c) => c + 1);
      }
    }
  }, [resetKey]);

  const handleRetry = () => {
    turnstileScriptPromise = null;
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

      <div
        className="relative w-full min-h-[68px] flex items-center justify-center overflow-hidden"
        style={scale < 1 ? { height: `${Math.ceil(68 * scale)}px` } : undefined}
      >
        <div
          ref={containerRef}
          dir="ltr"
          style={{
            width: `${TURNSTILE_NORMAL_WIDTH}px`,
            ...(scale < 1 ? { transform: `scale(${scale})`, transformOrigin: 'center center' } : {}),
          }}
          className={`min-h-[65px] mx-auto flex items-center justify-center transition-opacity ${
            widgetStatus === 'error' ? 'opacity-0 pointer-events-none absolute' : 'opacity-100'
          }`}
        />

        {widgetStatus === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-label text-label-sm px-3 max-w-[300px] mx-auto h-[65px]">
            <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
            <span>در حال آماده‌سازی بررسی امنیتی...</span>
          </div>
        )}

        {widgetStatus === 'error' && (
          <div className="w-full max-w-[300px] min-h-[65px] px-3 py-2 rounded-xl bg-surface-container-low border border-outline flex items-center justify-between gap-2.5">
            <span className="font-body text-body-sm text-on-surface-variant leading-snug">
              بارگذاری بررسی امنیتی طول کشید.
            </span>
            <button
              type="button"
              onClick={handleRetry}
              className="min-h-[36px] px-3 rounded-lg bg-primary/15 border border-primary/45 text-primary font-label text-label-sm shrink-0 hover:bg-primary hover:text-on-primary transition-colors"
            >
              تلاش مجدد
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
