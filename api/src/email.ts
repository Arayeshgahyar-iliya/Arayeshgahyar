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
  const html = [
    `<div dir="rtl" style="display:none;max-height:0;overflow:hidden;opacity:0;">کد ${escapeHtml(actionLabel)} شما: ${escapeHtml(params.code)} — تا ۱۰ دقیقه معتبر است.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="background:#04070b;background:radial-gradient(720px 420px at 50% -80px,#0d2b33 0%,#04070b 62%);padding:28px 12px;font-family:Tahoma,Arial,sans-serif;"><tr><td align="center"><table role="presentation" w`,
    `idth="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;background:#0a1119;background:linear-gradient(165deg,#0d1622 0%,#070d14 55%,#0a141c 100%);border-radius:22px;overflow:hidden;border:1px solid #1e3a42;box-shadow:0 18px 50px rgba(0,0,0,.55),0 0 0 1px rgba(25,230,230,.05),0 0 42px rgba(25,230,230,.07);"><tr><td style="height:6px;line-height:6px;font-size:0;background:#19e6e6;background:repeati`,
    `ng-linear-gradient(45deg,#19e6e6 0 14px,#0a1119 14px 22px,#e5c158 22px 36px,#0a1119 36px 44px);">&nbsp;</td></tr><tr><td style="padding:34px 32px 6px;text-align:center;"><table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td align="center" valign="middle" style="width:62px;height:62px;border-radius:50%;border:1.5px solid #e5c158;background:#0d1b26;background:radial-gradient(circle at 32% 28`,
    `%,#14303d 0%,#0a141c 70%);font-size:27px;font-weight:700;color:#f4da88;box-shadow:0 0 22px rgba(229,193,88,.22),inset 0 0 0 4px rgba(229,193,88,.08);">آ</td></tr></table><div style="margin-top:16px;font-size:27px;font-weight:700;color:#f2f7f8;">آرایشگاه<span style="color:#19e6e6;">‌یار</span></div><div style="margin-top:7px;font-size:12px;letter-spacing:.4px;color:#8fa8b5;">پیدا کن، مقایسه کن، نوبت بگیر</div><table r`,
    `ole="presentation" cellpadding="0" cellspacing="0" align="center" style="margin-top:18px;"><tr><td style="width:52px;height:1px;background:#26434d;line-height:1px;font-size:0;">&nbsp;</td><td style="padding:0 10px;color:#e5c158;font-size:10px;">◆</td><td style="width:52px;height:1px;background:#26434d;line-height:1px;font-size:0;">&nbsp;</td></tr></table></td></tr><tr><td style="padding:22px 36px 4px;text-align:cente`,
    `r;"><p style="margin:0 0 8px;font-size:16px;font-weight:700;color:#f2f7f8;">${escapeHtml(safeName)} سلام،</p><p style="margin:0;font-size:14px;line-height:2;color:#a9bfc9;">کد یکبار مصرف شما برای <strong style="color:#f4da88;">${escapeHtml(actionLabel)}</strong>:</p></td></tr><tr><td style="padding:18px 36px 8px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td dir="ltr" align="center" style="background:#06131a;backgroun`,
    `d:linear-gradient(180deg,#0a2029 0%,#06131a 100%);border:1.5px solid #19e6e6;border-radius:16px;padding:22px 10px 18px;font-size:40px;font-weight:700;letter-spacing:7px;color:#19e6e6;font-family:Consolas,Menlo,monospace;text-shadow:0 0 18px rgba(25,230,230,.45);box-shadow:inset 0 0 26px rgba(25,230,230,.08),0 0 24px rgba(25,230,230,.14);">${escapeHtml(spacedCode)}</td></tr></table><p style="margin:14px 0 0;text-align:center;font-size`,
    `:12.5px;color:#8fa8b5;">تا <strong style="color:#19e6e6;">۱۰ دقیقه</strong> معتبر است و فقط یک بار قابل استفاده است.</p></td></tr><tr><td style="padding:18px 36px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#171207;background:linear-gradient(180deg,#1c1608 0%,#141005 100%);border:1px solid #57451a;border-right:3px solid #e5c158;border-radius:12px;padding:13`,
    `px 16px;font-size:12.5px;line-height:1.95;color:#e8d5a3;text-align:right;">اگر شما این درخواست را ثبت نکرده‌اید، این پیام را نادیده بگیرید. کد را با هیچ‌کس، حتی پشتیبانی آرایشگاه‌یار، به اشتراک نگذارید.</td></tr></table></td></tr><tr><td style="background:#060b11;border-top:1px solid #1a2f38;padding:20px 32px 24px;text-align:center;"><a href="https://arayeshgahyar.ir" style="font-size:13.5px;font-weight:700;color:#19`,
    `e6e6;text-decoration:none;letter-spacing:.3px;">arayeshgahyar.ir</a><div style="margin-top:7px;font-size:12px;color:#718a96;">پشتیبانی: <a href="mailto:arayeshgahyar@atomicmail.io" style="color:#a9bfc9;text-decoration:none;">arayeshgahyar@atomicmail.io</a></div></td></tr><tr><td style="height:6px;line-height:6px;font-size:0;background:#19e6e6;background:repeating-linear-gradient(45deg,#19e6e6 0 14px,#0a1119 14px 22px`,
    `,#e5c158 22px 36px,#0a1119 36px 44px);">&nbsp;</td></tr></table></td></tr></table>`,
  ].join('');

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
