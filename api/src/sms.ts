// SMS infrastructure — READY BUT OFF. Nothing here runs unless SMS_ENABLED = "true".
// To turn on later: set SMS_ENABLED = "true" in wrangler.toml, then
//   npx wrangler secret put SMS_API_KEY
// and create a verify template in your provider's panel (e.g. Kavenegar).

export type SmsEnv = {
  SMS_ENABLED?: string; // "true" to enable; anything else = disabled
  SMS_PROVIDER?: string; // currently: "kavenegar"
  SMS_API_KEY?: string; // secret
};

export type SmsResult = { sent: boolean; reason?: 'disabled' | 'bad_phone' | 'not_configured' | 'provider_error' };

const PHONE_RE = /^09\d{9}$/;

export function smsEnabled(env: SmsEnv): boolean {
  return env.SMS_ENABLED === 'true';
}

// Sends a pattern/template SMS (e.g. an OTP code). Safe to call anywhere:
// while disabled it returns immediately and contacts no one.
export async function sendTemplateSms(
  env: SmsEnv,
  phone: string,
  template: string,
  tokens: string[]
): Promise<SmsResult> {
  if (!smsEnabled(env)) return { sent: false, reason: 'disabled' };
  if (!PHONE_RE.test(phone)) return { sent: false, reason: 'bad_phone' };
  if (!env.SMS_API_KEY || (env.SMS_PROVIDER ?? 'kavenegar') !== 'kavenegar') {
    return { sent: false, reason: 'not_configured' };
  }

  const params = new URLSearchParams({ receptor: phone, template });
  tokens.slice(0, 3).forEach((t, i) => params.set(i === 0 ? 'token' : `token${i + 1}`, t));
  try {
    const res = await fetch(
      `https://api.kavenegar.com/v1/${encodeURIComponent(env.SMS_API_KEY)}/verify/lookup.json?${params}`
    );
    const data = (await res.json()) as { return?: { status?: number } };
    return data.return?.status === 200 ? { sent: true } : { sent: false, reason: 'provider_error' };
  } catch {
    return { sent: false, reason: 'provider_error' };
  }
}
