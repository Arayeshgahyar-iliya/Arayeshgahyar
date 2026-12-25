// Password hashing (PBKDF2), session tokens, TOTP 2FA, and signed token helpers using Web Crypto only.

const ITERATIONS = 210_000;
const LEGACY_MAX_ITERATIONS = 210_000;
const enc = new TextEncoder();
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) {
    throw new Error('Invalid hexadecimal value');
  }
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toArrayBufferCopy(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  copy.set(bytes);
  return copy;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: toArrayBufferCopy(salt), iterations },
    key,
    256
  );
}

/**
 * Passwords are never stored reversibly. v2 = PBKDF2-HMAC-SHA256 with a
 * per-user random salt over an HMAC of the password keyed by the server
 * pepper (SESSION_PEPPER secret, never in code/repo/DB): a database leak
 * alone cannot be brute-forced offline. Legacy v1 hashes still verify
 * and are transparently upgraded on next successful login.
 */
export async function hashPassword(password: string, pepper?: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  if (pepper && pepper.length >= 32) {
    const pre = await hashWithPepper(`password-v2:${password}`, pepper);
    const hash = await pbkdf2(pre, salt, ITERATIONS);
    return `pbkdf2v2$${ITERATIONS}$${toHex(salt)}$${toHex(hash)}`;
  }
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toHex(salt)}$${toHex(hash)}`;
}

export function passwordNeedsUpgrade(stored: string | null | undefined): boolean {
  return Boolean(stored) && !stored!.startsWith('pbkdf2v2$');
}

export async function verifyPassword(password: string, stored: string, pepper?: string): Promise<boolean> {
  try {
    const parts = stored.split('$');
    if (parts.length !== 4 || (parts[0] !== 'pbkdf2' && parts[0] !== 'pbkdf2v2')) return false;
    if (parts[0] === 'pbkdf2v2' && (!pepper || pepper.length < 32)) return false;
    const iterations = Number.parseInt(parts[1], 10);
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > LEGACY_MAX_ITERATIONS) return false;
    const salt = fromHex(parts[2]);
    const expected = fromHex(parts[3]);
    if (salt.length !== 16 || expected.length !== 32) return false;
    const material = parts[0] === 'pbkdf2v2'
      ? await hashWithPepper(`password-v2:${password}`, pepper!)
      : password;
    const actual = new Uint8Array(await pbkdf2(material, salt, iterations));
    if (expected.length !== actual.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= expected[i] ^ actual[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export const DUMMY_HASH =
  'pbkdf2$210000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000';

export function newSessionToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashWithPepper(value: string, pepper: string): Promise<string> {
  if (!pepper || pepper.length < 32) {
    throw new Error('Cryptographic pepper is missing or shorter than 32 characters');
  }
  const key = await crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(value)));
}

export async function hashSessionToken(token: string, pepper: string): Promise<string> {
  return hashWithPepper(token, pepper);
}

export function generateNumericOtp(digits = 6): string {
  const maxValid = Math.floor(0x1_0000_0000 / 10) * 10;
  let out = '';
  const buf = new Uint32Array(1);
  while (out.length < digits) {
    crypto.getRandomValues(buf);
    if (buf[0] < maxValid) {
      out += String(buf[0] % 10);
    }
  }
  return out;
}

export function generateTotpSecretBase32(byteLength = 20): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function decodeBase32(base32: string): Uint8Array<ArrayBuffer> {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const buf = new Uint8Array(new ArrayBuffer(out.length));
  buf.set(out);
  return buf;
}

/** Returns the matched 30s time-step so callers can burn it (replay guard). */
export async function verifyTotpCodeStep(
  secretBase32: string,
  code: string,
  windowSteps = 1
): Promise<number | null> {
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) return null;
  const keyBytes = decodeBase32(secretBase32);
  if (keyBytes.length === 0) return null;
  const hmacKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const counter = Math.floor(Date.now() / 1000 / 30);

  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const step = counter + offset;
    const msg = new Uint8Array(8);
    let tmp = step;
    for (let i = 7; i >= 0; i--) {
      msg[i] = tmp & 0xff;
      tmp = Math.floor(tmp / 256);
    }
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, msg));
    const dynOffset = sig[sig.length - 1] & 0x0f;
    const binary =
      ((sig[dynOffset] & 0x7f) << 24) |
      ((sig[dynOffset + 1] & 0xff) << 16) |
      ((sig[dynOffset + 2] & 0xff) << 8) |
      (sig[dynOffset + 3] & 0xff);
    const otp = String(binary % 1_000_000).padStart(6, '0');
    if (timingSafeEqualStr(otp, cleanCode)) {
      return step;
    }
  }
  return null;
}

export async function verifyTotpCode(secretBase32: string, code: string, windowSteps = 1): Promise<boolean> {
  return (await verifyTotpCodeStep(secretBase32, code, windowSteps)) !== null;
}

async function deriveAesKey(rawSecret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(rawSecret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(plaintext: string, encryptionSecret: string): Promise<string> {
  const key = await deriveAesKey(encryptionSecret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return `${toHex(iv)}:${toHex(encrypted)}`;
}

export async function decryptSecret(payload: string, encryptionSecret: string): Promise<string> {
  const [ivHex, cipherHex] = payload.split(':');
  if (!ivHex || !cipherHex) throw new Error('Malformed encrypted payload');
  const key = await deriveAesKey(encryptionSecret);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromHex(ivHex) },
    key,
    fromHex(cipherHex)
  );
  return new TextDecoder().decode(plain);
}

export function generateRecoveryCodes(count = 8): string[] {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const rnd = crypto.getRandomValues(new Uint8Array(8));
    let part = '';
    for (let j = 0; j < 8; j++) {
      part += chars[rnd[j] % chars.length];
      if (j === 3) part += '-';
    }
    codes.push(part);
  }
  return codes;
}

export async function signDocumentToken(
  docId: string,
  expiresUnixSec: number,
  secret: string
): Promise<string> {
  return hashWithPepper(`${docId}:${expiresUnixSec}`, secret);
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const buf = data instanceof Uint8Array ? toArrayBufferCopy(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return toHex(digest);
}
