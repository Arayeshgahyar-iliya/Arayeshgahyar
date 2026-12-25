import { hashWithPepper } from './auth';
import type { Env } from './types';

/**
 * Application-level encryption for recoverable sensitive data.
 * AES-256-GCM with a key derived only from a Worker secret
 * (DATA_ENCRYPTION_KEY preferred; SESSION_PEPPER domain-separated
 * fallback so existing deployments keep working). Ciphertext is
 * versioned (`v1.`); DATA_ENCRYPTION_KEY_PREVIOUS is accepted for
 * decryption during rotation, new writes always use the current key.
 * Searchable identifiers additionally get a peppered HMAC fingerprint
 * of the normalized value — never a reversible copy.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

export function piiSecrets(env: Env): { current: string; previous?: string } {
  const current = env.DATA_ENCRYPTION_KEY?.trim() || env.SESSION_PEPPER;
  return { current, previous: env.DATA_ENCRYPTION_KEY_PREVIOUS?.trim() || undefined };
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest(
    'SHA-256', enc.encode(`arayeshgahyar-pii-v1:${secret}`));
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (value: string) => {
  const bin = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export async function encryptPii(env: Env, plaintext: string | null | undefined): Promise<string | null> {
  if (plaintext == null || plaintext === '') return null;
  const { current } = piiSecrets(env);
  if (!current || current.length < 32) throw new Error('PII encryption secret missing');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, await aesKey(current), enc.encode(plaintext));
  return `v1.${b64(iv)}.${b64(new Uint8Array(cipher))}`;
}

export async function decryptPii(env: Env, stored: string | null | undefined): Promise<string | null> {
  if (!stored?.startsWith('v1.')) return null;
  const [, ivPart, cipherPart] = stored.split('.');
  if (!ivPart || !cipherPart) return null;
  const { current, previous } = piiSecrets(env);
  for (const secret of [current, previous]) {
    if (!secret) continue;
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: unb64(ivPart) as BufferSource },
        await aesKey(secret), unb64(cipherPart) as BufferSource);
      return dec.decode(plain);
    } catch { /* try previous key during rotation */ }
  }
  return null;
}

export const normalizeEmail = (v: string) => v.trim().toLowerCase();
export const normalizePhone = (v: string) => v
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/\D/g, '').replace(/^98(?=9\d{9}$)/, '0');

export async function piiFingerprint(env: Env, kind: 'email' | 'phone', value: string): Promise<string> {
  const normalized = kind === 'email' ? normalizeEmail(value) : normalizePhone(value);
  return hashWithPepper(`pii-fp:${kind}:${normalized}`, piiSecrets(env).current);
}

/** Encrypted + fingerprint columns for one user identity row. */
export async function userPiiColumns(env: Env, user: {
  email?: string | null; phone?: string | null; fullName?: string | null;
}) {
  return {
    emailEnc: await encryptPii(env, user.email ?? null),
    emailFp: user.email ? await piiFingerprint(env, 'email', user.email) : null,
    phoneEnc: await encryptPii(env, user.phone ?? null),
    phoneFp: user.phone ? await piiFingerprint(env, 'phone', user.phone) : null,
    fullNameEnc: await encryptPii(env, user.fullName ?? null),
  };
}

/** Dual-write encrypted identity columns (phased migration; best-effort
 *  so a pre-0034 database never breaks registration/login). */
export async function syncUserPii(
  db: { prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown> } } },
  env: Env, id: string,
  user: { email?: string | null; phone?: string | null; fullName?: string | null }
): Promise<void> {
  try {
    const cols = await userPiiColumns(env, user);
    await db.prepare(
      `UPDATE users SET email_enc = COALESCE(?, email_enc), email_fp = COALESCE(?, email_fp),
              phone_enc = COALESCE(?, phone_enc), phone_fp = COALESCE(?, phone_fp),
              full_name_enc = COALESCE(?, full_name_enc) WHERE id = ?`
    ).bind(cols.emailEnc, cols.emailFp, cols.phoneEnc, cols.phoneFp, cols.fullNameEnc, id).run();
  } catch { /* migration not applied yet */ }
}
