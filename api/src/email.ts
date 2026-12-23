// Multi-provider transactional Email OTP sender (Google Apps Script / Brevo / Resend).
// Runs ONLY when EMAIL_ENABLED = "true" and provider credentials are configured via secrets.

export interface EmailEnv {
  EMAIL_ENABLED?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_WEBHOOK_URL?: string;
  EMAIL_WEBHOOK_SECRET?: string;
}

export type EmailProvider = 'apps_script' | 'brevo' | 'resend';

export interface SendOtpEmailParams {
  to: string;
  recipientName?: string;
  code: string;
  purpose: 'login' | 'verify' | 'reset' | 'email_change' | 'password_change';
}

export interface SendOtpEmailResult {
  sent: boolean;
  provider?: EmailProvider;
  reason?: 'disabled' | 'not_configured' | 'invalid_webhook_url' | 'provider_error';
  messageFa?: string;
}

export function resolveEmailProvider(env: EmailEnv): EmailProvider {
  const raw = (env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (raw === 'apps_script' || raw === 'gmail' || raw === 'script') return 'apps_script';
  if (raw === 'resend') return 'resend';
  if (raw === 'brevo') return 'brevo';
  if ((env.EMAIL_WEBHOOK_URL || '').trim()) return 'apps_script';
  return 'brevo';
}

export function isValidAppsScriptUrl(rawUrl: string | undefined): boolean {
  const clean = (rawUrl || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

export function isEmailOtpReady(env: EmailEnv): boolean {
  if (env.EMAIL_ENABLED !== 'true') return false;
  const provider = resolveEmailProvider(env);
  if (provider === 'apps_script') {
    // Fail closed: without a strong shared secret the relay must not send.
    const secret = (env.EMAIL_WEBHOOK_SECRET || env.EMAIL_API_KEY || '').trim();
    return isValidAppsScriptUrl(env.EMAIL_WEBHOOK_URL) && secret.length >= 32;
  }
  return Boolean((env.EMAIL_API_KEY || '').trim());
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildOtpEmailContent(params: SendOtpEmailParams): {
  subject: string;
  text: string;
  html: string;
} {
  const safeName = params.recipientName?.trim() || 'کاربر گرامی';
  const actionLabel =
    params.purpose === 'login'
      ? 'ورود به حساب کاربری'
      : params.purpose === 'reset'
        ? 'بازیابی رمز عبور'
        : params.purpose === 'password_change'
          ? 'تغییر رمز عبور حساب کاربری'
          : params.purpose === 'email_change'
            ? 'تغییر ایمیل حساب کاربری'
            : 'تأیید آدرس ایمیل';
  const subject = `کد ${actionLabel}: ${params.code} — آرایشگاه‌یار`;
  const text = [
    `${safeName} سلام،`,
    `کد یکبار مصرف شما برای ${actionLabel} در آرایشگاه‌یار:`,
    '',
    `    ${params.code}`,
    '',
    'این کد تا ۱۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.',
    'اگر شما این درخواست را ثبت نکرده‌اید، این پیام را نادیده بگیرید.',
    'کد را با هیچ‌کس، حتی پشتیبانی آرایشگاه‌یار، به اشتراک نگذارید.',
    '',
    'آرایشگاه‌یار — arayeshgahyar.ir',
    'پشتیبانی: arayeshgahyar@atomicmail.io',
  ].join('\n');

  const spacedCode = params.code.split('').join(' ');
  const html = `<div dir="rtl" style="display:none;max-height:0;overflow:hidden;opacity:0;">کد ${escapeHtml(actionLabel)} شما: ${escapeHtml(params.code)} — تا ۱۰ دقیقه معتبر است.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="background:#070d13;padding:36px 12px;font-family:Tahoma,Arial,sans-serif;"><tr><td align="center"><table role="presentation" width="440" cellpadding="0" cellspacing="0" style="max-width:440px;width:100%;background:#0d151d;border:1px solid #1c2b36;border-radius:16px;"><tr><td style="padding:30px 32px 0;text-align:center;font-size:19px;font-weight:700;color:#eef4f6;">آرایشگاه<span style="color:#19e6e6;">‌یار</span></td></tr><tr><td style="padding:20px 32px 0;text-align:center;font-size:14px;line-height:2;color:#9db4bf;">${escapeHtml(safeName)} سلام،<br>کد یکبار مصرف شما برای ${escapeHtml(actionLabel)}:</td></tr><tr><td style="padding:18px 32px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td dir="ltr" align="center" style="background:#08131a;border:1px solid #1e3a42;border-radius:12px;padding:18px 8px;font-size:38px;font-weight:700;letter-spacing:8px;color:#19e6e6;font-family:Consolas,Menlo,monospace;">${escapeHtml(spacedCode)}</td></tr></table></td></tr><tr><td style="padding:16px 32px 0;text-align:center;font-size:12.5px;line-height:1.9;color:#7d94a1;">تا ۱۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.<br>کد را با هیچ‌کس، حتی پشتیبانی، به اشتراک نگذارید.</td></tr><tr><td style="padding:22px 32px 26px;text-align:center;font-size:12px;color:#5f7683;"><a href="https://arayeshgahyar.ir" style="color:#19e6e6;text-decoration:none;">arayeshgahyar.ir</a></td></tr></table></td></tr></table>`;

  return { subject, text, html };
}

export async function sendOtpEmail(
  env: EmailEnv,
  params: SendOtpEmailParams
): Promise<SendOtpEmailResult> {
  if (env.EMAIL_ENABLED !== 'true') {
    return {
      sent: false,
      reason: 'disabled',
      messageFa: 'ارسال ایمیل روی سرور غیرفعال است.',
    };
  }

  const provider = resolveEmailProvider(env);
  const { subject, text, html } = buildOtpEmailContent(params);

  try {
    if (provider === 'apps_script') {
      const webhookUrl = (env.EMAIL_WEBHOOK_URL || '').trim();
      if (!isValidAppsScriptUrl(webhookUrl)) {
        return {
          sent: false,
          provider,
          reason: 'invalid_webhook_url',
          messageFa: 'نشانی سرویس ارسال ایمیل گوگل به‌درستی تنظیم نشده است.',
        };
      }

      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        redirect: 'follow',
        body: JSON.stringify({
          secret: (env.EMAIL_WEBHOOK_SECRET || env.EMAIL_API_KEY || '').trim(),
          to: params.to,
          // Structured fields for the hardened Apps Script relay v2, which
          // builds the email from a fixed template. Legacy subject/text/html
          // are kept so the old script keeps working during the transition.
          purpose: params.purpose,
          code: params.code,
          name: params.recipientName?.trim() || undefined,
          requestId: crypto.randomUUID(),
          subject,
          text,
          html,
        }),
      });

      if (!res.ok) {
        return {
          sent: false,
          provider,
          reason: 'provider_error',
          messageFa: 'سرویس ایمیل گوگل نتوانست پیام را ارسال کند.',
        };
      }

      const raw = await res.text();
      if (raw.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(raw) as {
            ok?: boolean;
            error?: unknown;
            reason?: unknown;
            message?: unknown;
          };
          if (parsed.ok === false) {
            const detail = [parsed.error, parsed.reason, parsed.message]
              .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
              .join(' ')
              .toLowerCase();
            let messageFa = 'سرویس ایمیل گوگل خطا برگرداند و پیام ارسال نشد.';
            if (
              detail.includes('secret') ||
              detail.includes('unauth') ||
              detail.includes('forbidden') ||
              detail.includes('token') ||
              detail.includes('mismatch') ||
              detail.includes('401') ||
              detail.includes('403')
            ) {
              messageFa =
                'تأیید رمز مشترک اسکریپت گوگل ناموفق بود. رمز وب‌هوک ایمیل در تنظیمات سرور باید با رمز اسکریپت گوگل یکسان باشد.';
            } else if (
              detail.includes('quota') ||
              detail.includes('limit') ||
              detail.includes('exceeded') ||
              detail.includes('too many')
            ) {
              messageFa = 'سهمیه ارسال ایمیل سرویس گوگل تکمیل شده است؛ کمی بعد دوباره تلاش کنید.';
            } else if (
              detail.includes('invalid email') ||
              detail.includes('recipient') ||
              detail.includes('address')
            ) {
              messageFa = 'نشانی ایمیل گیرنده معتبر نیست یا توسط سرویس ایمیل پذیرفته نشد.';
            } else if (!detail) {
              messageFa =
                'تأیید رمز مشترک اسکریپت گوگل ناموفق بود. لطفاً تطابق رمز وب‌هوک ایمیل در سرور و اسکریپت گوگل را بررسی کنید.';
            }
            return {
              sent: false,
              provider,
              reason: 'provider_error',
              messageFa,
            };
          }
        } catch {
          // Ignore non-JSON body when HTTP status is 2xx
        }
      }
      return { sent: true, provider };
    }

    const apiKey = (env.EMAIL_API_KEY || '').trim();
    if (!apiKey) {
      return {
        sent: false,
        provider,
        reason: 'not_configured',
        messageFa: 'کلید سرویس ارسال ایمیل در سرور تنظیم نشده است.',
      };
    }

    const fromEmail = (env.EMAIL_FROM || '').trim() || 'no-reply@arayeshgahyar.ir';

    if (provider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `آرایشگاه‌یار <${fromEmail}>`,
          to: [params.to],
          subject,
          text,
          html,
        }),
      });
      return res.ok
        ? { sent: true, provider }
        : {
            sent: false,
            provider,
            reason: 'provider_error',
            messageFa: 'ارسال ایمیل توسط سرویس ایمیل انجام نشد.',
          };
    }

    // Default: Brevo HTTP API
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'آرایشگاه‌یار', email: fromEmail },
        to: [{ email: params.to, name: params.recipientName || undefined }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });

    return res.ok
      ? { sent: true, provider }
      : {
          sent: false,
          provider,
          reason: 'provider_error',
          messageFa: 'ارسال ایمیل توسط سرویس ایمیل با خطا مواجه شد.',
        };
  } catch {
    return {
      sent: false,
      provider,
      reason: 'provider_error',
      messageFa: 'ارتباط با سرویس ارسال ایمیل برقرار نشد.',
    };
  }
}
