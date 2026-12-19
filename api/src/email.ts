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
    return isValidAppsScriptUrl(env.EMAIL_WEBHOOK_URL);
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
  const subject = `کد ${actionLabel} در آرایشگاه‌یار`;
  const text = [
    `${safeName} سلام،`,
    `کد یکبار مصرف ۶ رقمی شما برای ${actionLabel} در آرایشگاه‌یار:`,
    '',
    params.code,
    '',
    'این کد تا ۱۰ دقیقه معتبر است. اگر شما این درخواست را ثبت نکرده‌اید، این پیام را نادیده بگیرید.',
  ].join('\n');

  const html = `
    <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#030b10;color:#eaf6f8;padding:28px;border-radius:14px;max-width:480px;margin:0 auto;border:1px solid #1f4552;">
      <h2 style="margin:0 0 12px;color:#19e6e6;font-size:18px;">آرایشگاه‌یار</h2>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.8;color:#eaf6f8;">
        ${escapeHtml(safeName)} سلام،<br/>
        کد یکبار مصرف شما برای <strong>${escapeHtml(actionLabel)}</strong>:
      </p>
      <div dir="ltr" style="background:#0a2530;border:1px solid #19e6e6;border-radius:10px;padding:14px;text-align:center;font-size:28px;font-weight:700;letter-spacing:8px;color:#19e6e6;margin:16px 0;">
        ${escapeHtml(params.code)}
      </div>
      <p style="margin:0;font-size:12px;line-height:1.7;color:#8fa8b0;">
        این کد تا ۱۰ دقیقه معتبر است. لطفاً این کد را در اختیار دیگران قرار ندهید.
      </p>
    </div>
  `.trim();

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
