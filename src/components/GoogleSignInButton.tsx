import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, type AuthUser } from '../lib/api';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            ux_mode?: 'popup' | 'redirect';
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
              shape?: 'rectangular' | 'pill' | 'circle' | 'square';
              logo_alignment?: 'left' | 'center';
              width?: number;
              locale?: string;
            }
          ) => void;
          prompt: () => void;
        };
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no_window'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => {
        gisScriptPromise = null;
        reject(new Error('gis_load_failed'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('gis_load_failed'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

interface GoogleSignInButtonProps {
  clientId?: string | null;
  onSuccess: (user: AuthUser, isNewAccount: boolean) => void | Promise<void>;
  onRequires2FA: (challengeToken: string, message?: string, twoFactor?: { methods: { totp: boolean; emailOtp: boolean }; maskedEmail: string | null }) => void;
  onError: (message: string) => void;
  label?: string;
  disabled?: boolean;
  acceptPolicies?: boolean;
}

export function GoogleSignInButton({
  clientId,
  onSuccess,
  onRequires2FA,
  onError,
  label = 'ورود با google',
  disabled = false,
  acceptPolicies = false,
}: GoogleSignInButtonProps) {
  const effectiveClientId = (clientId || import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const [busy, setBusy] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const hiddenBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!effectiveClientId) return;
    let active = true;

    loadGoogleIdentityScript()
      .then(() => {
        if (!active || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: effectiveClientId,
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: async (response) => {
            const credential = response?.credential;
            if (!credential) {
              onError('اعتبارنامه گوگل دریافت نشد. لطفاً دوباره تلاش کنید.');
              return;
            }
            setBusy(true);
            try {
              const res = await apiFetch<{
                ok?: boolean;
                isNewAccount?: boolean;
                user?: AuthUser;
                requires2FA?: boolean;
                challengeToken?: string;
                message?: string;
                twoFactor?: { methods: { totp: boolean; emailOtp: boolean }; maskedEmail: string | null };
              }>('/api/v1/auth/google', {
                method: 'POST',
                body: JSON.stringify({ credential, accept_policies: acceptPolicies }),
              });
              if (res.requires2FA && res.challengeToken) {
                onRequires2FA(res.challengeToken, res.message, res.twoFactor);
                return;
              }
              if (res.user) {
                await onSuccess(res.user, Boolean(res.isNewAccount));
              } else {
                onError('ورود با گوگل تکمیل نشد؛ لطفاً دوباره تلاش کنید.');
              }
            } catch (err) {
              onError(
                err instanceof Error ? err.message : 'ورود با حساب گوگل ناموفق بود.'
              );
            } finally {
              setBusy(false);
            }
          },
        });

        if (hiddenBtnRef.current) {
          hiddenBtnRef.current.replaceChildren();
          window.google.accounts.id.renderButton(hiddenBtnRef.current, {
            theme: 'filled_blue',
            size: 'large',
            text: 'continue_with',
            shape: 'pill',
            locale: 'fa',
            width: 320,
          });
        }
        setGisReady(true);
      })
      .catch(() => {
        if (active) setGisReady(false);
      });

    return () => {
      active = false;
    };
  }, [effectiveClientId, onError, onRequires2FA, onSuccess, acceptPolicies]);

  const handleClick = () => {
    if (disabled || busy) return;
    if (!effectiveClientId) {
      onError(
        'ورود با حساب گوگل هنوز روی سرور فعال نشده است. مدیر سایت باید شناسه کلاینت گوگل را در تنظیمات سرور قرار دهد.'
      );
      return;
    }

    const officialClickable =
      hiddenBtnRef.current?.querySelector<HTMLElement>('[role="button"], div[tabindex], iframe');
    if (gisReady && officialClickable) {
      // Trigger Google's real popup flow when available
      try {
        window.google?.accounts?.id?.prompt();
      } catch {
        officialClickable.click();
      }
      return;
    }

    onError('سرویس ورود گوگل هنوز بارگذاری نشده است. لطفاً چند لحظه بعد دوباره تلاش کنید یا از ایمیل استفاده نمایید.');
  };

  return (
    <div className="relative w-full">
      {/* Real Google GIS overlay sits on top cleanly when configured & ready so click always launches official popup */}
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || busy}
        className="w-full min-h-[52px] px-6 rounded-xl bg-gradient-to-l from-[#4285F4] to-[#3367D6] hover:from-[#4a90f5] hover:to-[#3b74e0] active:scale-[.99] text-white border border-[#3367D6] shadow-[0_6px_20px_rgba(66,133,244,0.35)] font-label text-label-lg flex items-center justify-center gap-3 transition disabled:opacity-60"
      >
        <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center shrink-0">
          <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.5-5.5 3.5-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 2.7 14.7 1.8 12 1.8 6.4 1.8 1.9 6.3 1.9 11.9S6.4 22 12 22c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z"
            />
            <path
              fill="#4285F4"
              d="M21.4 10.2H12v3.9h5.5c-.3 1.3-1 2.4-2.1 3.1l3.3 2.6c1.9-1.8 3-4.4 3-7.6 0-.7-.1-1.3-.3-2z"
            />
            <path
              fill="#FBBC05"
              d="M6 14.2l-.7.5-2.6 2C4.4 20 7.9 22 12 22c2.9 0 5.3-1 7.1-2.6l-3.3-2.6c-.9.6-2.1 1-3.8 1-2.9 0-5.4-2-6.3-4.7z"
            />
            <path
              fill="#34A853"
              d="M2.7 7.1C2 8.5 1.6 10.1 1.6 11.9s.4 3.4 1.1 4.8l3.3-2.5c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L2.7 7.1z"
            />
          </svg>
        </span>
        <span className="font-semibold tracking-tight">
          {busy ? 'در حال تأیید حساب گوگل...' : label}
        </span>
      </button>

      {effectiveClientId && (
        <div
          ref={hiddenBtnRef}
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl ${
            gisReady && !busy && !disabled ? 'opacity-[0.015] cursor-pointer' : 'pointer-events-none opacity-0'
          }`}
        />
      )}
    </div>
  );
}
