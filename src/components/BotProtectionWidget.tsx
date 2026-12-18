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

function loadTurnstileScript(): Promise<void> {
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
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      turnstileScriptPromise = null;
      document
        .querySelectorAll<HTMLScriptElement>('script[data-ay-turnstile="true"]')
        .forEach((n) => {
          if (n.dataset.loaded !== 'true') n.remove();
        });
      reject(new Error('turnstile_timeout'));
    }, 12000);

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve();
    };

    const finishError = () => {
      if (settled) return;
      settled = true;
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
      const poll = window.setInterval(() => {
        if (window.turnstile) {
          window.clearInterval(poll);
          finishSuccess();
        } else if (checks++ > 40) {
          window.clearInterval(poll);
          finishError();
        }
      }, 60);
    };
    script.onerror = finishError;
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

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
  const [scale, setScale] = useState(1);

  const configuredKey =
    (securityConfig?.turnstileSiteKey || '').trim() || DEFAULT_TURNSTILE_SITE_KEY;
  const isPreviewHost =
    typeof window !== 'undefined' && isPreviewOrLocalHostname(window.location.hostname);
  const siteKey =
    forcePreviewTestKey || isPreviewHost ? TURNSTILE_PREVIEW_SITE_KEY : configuredKey;

  useEffect(() => {
    const updateScale = () => {
      const available = wrapperRef.current?.clientWidth || 0;
      if (available > 0 && available < TURNSTILE_NORMAL_WIDTH) {
        setScale(Math.max(0.8, Number((available / (TURNSTILE_NORMAL_WIDTH + 2)).toFixed(3))));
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

    void loadTurnstileScript()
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
              onChangeRef.current({
                turnstile_token: token,
                hp_website: honeypotRef.current,
              });
            },
            'expired-callback': () => {
              onChangeRef.current({ hp_website: honeypotRef.current });
            },
            'error-callback': (errorCode?: string | number) => {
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
              return true;
            },
          });
        } catch {
          // ignore render failure cleanly without rendering fallback UI text
        }
      })
      .catch(() => {
        // ignore script load interruption cleanly without rendering extra messages
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isPreviewHost]);

  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    onChangeRef.current({ hp_website: honeypotRef.current });
    if (resetKey > 0 && widgetIdRef.current && window.turnstile?.reset) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore
      }
    }
  }, [resetKey]);

  return (
    <div ref={wrapperRef} className="w-full flex flex-col items-center justify-center">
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
        ref={containerRef}
        dir="ltr"
        style={{
          width: `${TURNSTILE_NORMAL_WIDTH}px`,
          ...(scale < 1 ? { zoom: scale } : {}),
        }}
        className="min-h-[65px] mx-auto flex items-center justify-center"
      />
    </div>
  );
}
