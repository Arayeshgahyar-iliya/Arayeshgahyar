import type { Env } from '../types';

const ensuredDbs = new WeakSet<object>();

interface GoogleJwk {
  kty: string;
  alg?: string;
  use?: string;
  kid?: string;
  n?: string;
  e?: string;
}

interface GoogleJwksCache {
  keys: GoogleJwk[];
  expiresAt: number;
}

let cachedJwks: GoogleJwksCache | null = null;
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const VALID_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  picture?: string;
}

/**
 * Ensures `google_sub` column and index exist on `users` idempotently
 * so older D1 databases without migration 0013 continue working cleanly.
 */
export async function ensureGoogleSubColumn(db: Env['DB']): Promise<void> {
  if (ensuredDbs.has(db as object)) return;
  try {
    const cols = await db.prepare(`PRAGMA table_info(users)`).all<{ name?: string }>();
    const hasCol = (cols.results ?? []).some((c) => c.name === 'google_sub');
    if (!hasCol) {
      await db.prepare(`ALTER TABLE users ADD COLUMN google_sub TEXT`).run();
    }
    await db
      .prepare(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE deleted_at IS NULL AND google_sub IS NOT NULL`
      )
      .run();
    ensuredDbs.add(db as object);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('duplicate column')) {
      ensuredDbs.add(db as object);
      return;
    }
    throw err;
  }
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function decodeJwtSegmentJson<T>(segment: string): T | null {
  try {
    const bytes = base64UrlToBytes(segment);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function fetchGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }
  const res = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('google_certs_unavailable');
  }
  const data = (await res.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error('google_certs_empty');
  }
  // Cache for 1 hour (Google rotates certs infrequently; also force-refresh on unknown kid)
  cachedJwks = { keys, expiresAt: now + 3600_000 };
  return keys;
}

/**
 * Cryptographically verifies a Google Identity Services ID token (JWT RS256)
 * against Google's official public JWKS keys using Web Crypto API.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string
): Promise<VerifiedGoogleIdentity | null> {
  const cleanToken = idToken.trim();
  const cleanClientId = expectedClientId.trim();
  if (!cleanToken || !cleanClientId) return null;

  const parts = cleanToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  const header = decodeJwtSegmentJson<{ alg?: string; kid?: string; typ?: string }>(headerB64);
  if (!header || header.alg !== 'RS256' || !header.kid) return null;

  const payload = decodeJwtSegmentJson<{
    iss?: string;
    aud?: string;
    exp?: number;
    iat?: number;
    nbf?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean | string;
    name?: string;
    given_name?: string;
    picture?: string;
  }>(payloadB64);

  if (!payload) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.iss || !VALID_ISSUERS.has(payload.iss)) return null;
  if (payload.aud !== cleanClientId) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 60) return null;
  if (!payload.sub || typeof payload.sub !== 'string') return null;

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  if (!email || !emailVerified) return null;

  let keys = await fetchGoogleJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  }
  if (!jwk || !jwk.n || !jwk.e) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = base64UrlToBytes(signatureB64);
  const validSig = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes,
    signingInput
  );
  if (!validSig) return null;

  const fullNameRaw = (payload.name || payload.given_name || email.split('@')[0] || 'کاربر گوگل').trim();
  const fullName = fullNameRaw.slice(0, 120);
  const picture =
    typeof payload.picture === 'string' && payload.picture.startsWith('https://')
      ? payload.picture
      : undefined;

  return {
    sub: payload.sub,
    email,
    emailVerified: true,
    fullName,
    picture,
  };
}
