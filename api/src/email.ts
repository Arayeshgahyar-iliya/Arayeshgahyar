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
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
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

  const digitCells = params.code.split('').map((digit) => `<td align="center" valign="middle" width="42" height="52" style="width:42px;height:52px;background:#07131c;border:1px solid #1e4a56;border-bottom:3px solid #c9a94e;border-radius:11px;font-family:Consolas,Menlo,monospace;font-size:26px;font-weight:700;color:#5ff2f2;white-space:nowrap;">${escapeHtml(digit)}</td>`).join('');
  const html = `<div dir="rtl" style="display:none;max-height:0;overflow:hidden;opacity:0;">کد ${escapeHtml(actionLabel)} شما: ${escapeHtml(params.code)} — تا ۱۰ دقیقه معتبر است.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="background:#04070d;background-image:radial-gradient(ellipse 90% 300px at 50% -90px,rgba(229,193,88,0.22),rgba(229,193,88,0.05) 48%,transparent 72%),radial-gradient(ellipse 60% 240px at 88% 0,rgba(25,230,230,0.08),transparent 70%);padding:30px 12px 34px;font-family:Tahoma,Arial,sans-serif;"><tr><td align="center"><table role="presentation" width="460" cellpadding="0" cellspacing="0" style="max-width:460px;width:100%;background:#0a141f;background-image:linear-gradient(180deg,#0d1b29 0%,#08111a 58%,#070e16 100%);border:1px solid #27465a;border-radius:20px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.5);"><tr><td style="height:6px;line-height:6px;font-size:0;background:#19e6e6;background-image:linear-gradient(90deg,#19e6e6 0%,#0e8f9d 34%,#e5c158 62%,#b98a1e 100%);">&nbsp;</td></tr><tr><td align="center" style="padding:30px 28px 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" width="56" height="56" style="width:56px;height:56px;border:2px solid #e5c158;border-radius:50%;background:#0a1622;background-image:radial-gradient(circle at 50% 32%,rgba(229,193,88,0.28),transparent 68%);font-size:25px;font-weight:700;color:#f4da88;">آ</td></tr></table></td></tr><tr><td style="padding:14px 28px 0;text-align:center;font-size:23px;font-weight:700;color:#f2f7fa;letter-spacing:-0.2px;">آرایشگاه<span style="color:#19e6e6;">‌یار</span></td></tr><tr><td style="padding:6px 28px 0;text-align:center;font-size:12px;color:#c9a94e;">پیدا کن، مقایسه کن، نوبت بگیر</td></tr><tr><td align="center" style="padding:18px 28px 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="72" style="border-top:1px solid #27465a;font-size:0;line-height:0;">&nbsp;</td><td style="padding:0 10px;color:#e5c158;font-size:11px;line-height:1;">◆</td><td width="72" style="border-top:1px solid #27465a;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr><tr><td style="padding:18px 32px 0;text-align:center;font-size:14.5px;line-height:2;color:#b7c9d4;">${escapeHtml(safeName)} سلام،<br>کد یکبار مصرف شما برای <span style="color:#f2f7fa;font-weight:700;">${escapeHtml(actionLabel)}</span>:</td></tr><tr><td align="center" style="padding:18px 16px 0;"><table role="presentation" dir="ltr" cellpadding="0" cellspacing="6" style="margin:0 auto;"><tr>${digitCells}</tr></table></td></tr><tr><td align="center" style="padding:12px 28px 0;"><span style="display:inline-block;border:1px solid #4a3a14;background:#171106;color:#e5c158;border-radius:999px;padding:5px 14px;font-size:12px;">تا ۱۰ دقیقه معتبر است · فقط یک بار</span></td></tr><tr><td style="padding:18px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#0d1a24;border:1px solid #1e3646;border-radius:12px;padding:12px 16px;text-align:center;font-size:12.5px;line-height:1.95;color:#93aebc;">کد را با هیچ‌کس به اشتراک نگذارید؛ حتی پشتیبانی آرایشگاه‌یار از شما درخواست این کد را نخواهد کرد. اگر این درخواست از شما نبوده، پیام را نادیده بگیرید.</td></tr></table></td></tr><tr><td style="padding:22px 28px 24px;text-align:center;font-size:12px;line-height:2;color:#6d8796;"><a href="https://arayeshgahyar.ir" style="color:#19e6e6;text-decoration:none;font-weight:700;">arayeshgahyar.ir</a><br><a href="mailto:arayeshgahyar@atomicmail.io" style="color:#93aebc;text-decoration:none;">arayeshgahyar@atomicmail.io</a></td></tr><tr><td style="height:4px;line-height:4px;font-size:0;background:#e5c158;background-image:linear-gradient(90deg,#b98a1e 0%,#e5c158 38%,#0e8f9d 72%,#19e6e6 100%);">&nbsp;</td></tr></table></td></tr></table>`;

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
        redirect: 'manual',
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

      // Apps Script answers with a redirect to script.googleusercontent.com.
      // Follow it manually and only over HTTPS to that exact Google host:
      // a downgrade or off-host redirect (MITM / compromised relay) is refused
      // and the OTP secret is never re-sent to the redirect target.
      let finalRes = res;
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location') ?? '';
        let target: URL | null = null;
        try { target = new URL(location); } catch { target = null; }
        if (!target || target.protocol !== 'https:' || target.hostname !== 'script.googleusercontent.com') {
          return { sent: false, provider, reason: 'provider_error', messageFa: 'مسیر پاسخ سرویس ایمیل امن نیست؛ پیام ارسال نشد.' };
        }
        finalRes = await fetch(target.toString(), { method: 'GET', redirect: 'manual' });
      }
      if (!finalRes.ok) {
        return {
          sent: false,
          provider,
          reason: 'provider_error',
          messageFa: 'سرویس ایمیل گوگل نتوانست پیام را ارسال کند.',
        };
      }

      const raw = await finalRes.text();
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
