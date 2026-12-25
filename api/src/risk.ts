import { newUlid, nowUtcIso, type D1DatabaseLike } from './db/client';

/**
 * Multi-signal benefit anti-abuse (discounts / perks).
 *
 * One signal never blocks: a shared IP (family, office, NAT), a shared or
 * brand-new device, or a fresh browser alone stays low risk. Reuse across
 * different emails/IPs/devices is caught by identity-grade signals that do
 * not change with the device: normalized email, mobile, Telegram account,
 * recipient+address, card/receipt fingerprint, plus velocity and history.
 * Changing device/browser/incognito/clearing storage only resets the weak
 * device signal; the strong signals still match.
 *
 * Privacy: only HMAC hashes of signals are stored, never raw values.
 * Decisions store reason codes only, for a clear user explanation/appeal.
 */

export interface RiskSignals {
  email?: string | null;
  phone?: string | null;
  ip?: string | null;
  deviceId?: string | null;
  userAgent?: string | null;
  address?: string | null;
  recipientName?: string | null;
  telegramUserId?: string | null;
  cardFingerprint?: string | null;
  receiptFingerprint?: string | null;
}

export type RiskLevel = 'low' | 'medium' | 'high';
export interface RiskDecision {
  score: number;
  level: RiskLevel;
  reasons: string[];
  verified: boolean;
}

const DISPOSABLE = new Set([
  'mailinator.com', 'tempmail.com', 'temp-mail.org', 'guerrillamail.com',
  '10minutemail.com', 'yopmail.com', 'throwawaymail.com', 'getnada.com',
  'sharklasers.com', 'dispostable.com', 'fakeinbox.com', 'maildrop.cc',
]);

export function normalizeEmail(raw: string): { normalized: string; disposable: boolean; aliased: boolean } {
  const email = raw.trim().toLowerCase();
  const [localRaw, domainRaw] = email.split('@');
  if (!localRaw || !domainRaw) return { normalized: email, disposable: false, aliased: false };
  let domain = domainRaw.replace(/\.$/, '');
  let local = localRaw;
  const aliased = local.includes('+');
  local = local.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return { normalized: `${local}@${domain}`, disposable: DISPOSABLE.has(domain), aliased };
}

export function normalizePhoneFa(raw: string): string {
  const digits = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^0-9]/g, '');
  if (digits.startsWith('98') && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith('9') && digits.length === 10) return `0${digits}`;
  return digits;
}

function normalizeText(raw: string): string {
  return raw.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u064B-\u065F\u0670]/g, '').replace(/\u200c/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

async function hmacHex(pepper: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pepper || 'risk-pepper'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Signal { type: string; value: string; weight: number; reason: string }

function buildSignals(s: RiskSignals): { signals: Signal[]; intrinsic: number; reasons: string[] } {
  const signals: Signal[] = [];
  const reasons: string[] = [];
  let intrinsic = 0;
  if (s.email) {
    const e = normalizeEmail(s.email);
    if (e.normalized.includes('@')) signals.push({ type: 'email', value: e.normalized, weight: 45, reason: 'email_reuse' });
    if (e.disposable) { intrinsic += 25; reasons.push('disposable_email'); }
    if (e.aliased) { intrinsic += 5; reasons.push('email_alias'); }
  }
  const phone = s.phone ? normalizePhoneFa(s.phone) : '';
  if (/^09\d{9}$/.test(phone)) signals.push({ type: 'phone', value: phone, weight: 45, reason: 'phone_reuse' });
  if (s.telegramUserId) signals.push({ type: 'telegram', value: String(s.telegramUserId), weight: 45, reason: 'telegram_reuse' });
  if (s.cardFingerprint) signals.push({ type: 'card', value: s.cardFingerprint, weight: 45, reason: 'card_reuse' });
  if (s.receiptFingerprint) signals.push({ type: 'receipt', value: s.receiptFingerprint, weight: 45, reason: 'receipt_reuse' });
  // Device/browser are WEAK signals by design: shared family devices and
  // new devices must not block a real user, and clearing storage/incognito
  // must not be the thing that grants a repeat benefit either.
  if (s.deviceId && /^[A-Za-z0-9-]{8,80}$/.test(s.deviceId)) {
    signals.push({ type: 'device', value: s.deviceId, weight: 20, reason: 'device_reuse' });
  }
  if (s.ip && s.userAgent) {
    signals.push({ type: 'ip_ua', value: `${s.ip}|${s.userAgent.slice(0, 160)}`, weight: 10, reason: 'ip_browser_reuse' });
  }
  if (s.ip) signals.push({ type: 'ip', value: s.ip, weight: 5, reason: 'ip_reuse' });
  const address = s.address ? normalizeText(s.address) : '';
  const recipient = s.recipientName ? normalizeText(s.recipientName) : '';
  if (address.length >= 12 && recipient.length >= 3) {
    signals.push({ type: 'recipient_address', value: `${recipient}|${address}`, weight: 35, reason: 'recipient_address_reuse' });
  } else if (address.length >= 20) {
    signals.push({ type: 'address', value: address, weight: 20, reason: 'address_reuse' });
  }
  return { signals, intrinsic, reasons };
}

async function hashSignals(pepper: string, signals: Signal[]) {
  return Promise.all(signals.map(async (s) => ({ ...s, hash: await hmacHex(pepper, `${s.type}:${s.value}`) })));
}

/**
 * Atomically lock this code's signals for ~10 minutes so two identities
 * racing at the same moment cannot both pass evaluation before either is
 * recorded. Returns signal types already locked by a different subject.
 */
export async function claimRiskLocks(
  db: D1DatabaseLike, codeId: string, subjectKey: string,
  signals: RiskSignals, pepper: string
): Promise<{ lockedByOther: Set<string>; hashed: Awaited<ReturnType<typeof hashSignals>> }> {
  const { signals: built } = buildSignals(signals);
  const hashed = await hashSignals(pepper, built);
  const now = nowUtcIso();
  const expires = new Date(Date.now() + 10 * 60_000).toISOString();
  await db.prepare(`DELETE FROM benefit_risk_locks WHERE expires_at <= ?`).bind(now).run().catch(() => undefined);
  const lockedByOther = new Set<string>();
  for (const s of hashed) {
    const ins = await db.prepare(
      `INSERT OR IGNORE INTO benefit_risk_locks (discount_code_id, signal_type, signal_hash, subject_key, expires_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(codeId, s.type, s.hash, subjectKey, expires).run();
    if (ins.meta.changes !== 1) {
      const owner = await db.prepare(
        `SELECT subject_key FROM benefit_risk_locks WHERE discount_code_id = ? AND signal_type = ? AND signal_hash = ?`
      ).bind(codeId, s.type, s.hash).first<{ subject_key: string }>();
      if (owner && owner.subject_key !== subjectKey) lockedByOther.add(s.type);
    }
  }
  return { lockedByOther, hashed };
}

export async function releaseRiskLocks(db: D1DatabaseLike, codeId: string, subjectKey: string): Promise<void> {
  await db.prepare(`DELETE FROM benefit_risk_locks WHERE discount_code_id = ? AND subject_key = ?`)
    .bind(codeId, subjectKey).run().catch(() => undefined);
}

export async function evaluateBenefitRisk(
  db: D1DatabaseLike,
  params: {
    codeId: string; subjectKey: string; userId?: string | null;
    signals: RiskSignals; pepper: string; lockedByOther?: Set<string>;
    hashed?: Awaited<ReturnType<typeof hashSignals>>;
  }
): Promise<RiskDecision> {
  const built = buildSignals(params.signals);
  const hashed = params.hashed ?? await hashSignals(params.pepper, built.signals);
  let score = built.intrinsic;
  const reasons = [...built.reasons];
  const counted = new Set<string>();

  for (const s of hashed) {
    if (counted.has(s.type)) continue;
    if (s.type === 'ip' && counted.has('ip_ua')) continue;
    const prior = await db.prepare(
      `SELECT COUNT(DISTINCT subject_key) AS n FROM benefit_risk_signals
        WHERE discount_code_id = ? AND signal_type = ? AND signal_hash = ? AND subject_key != ?`
    ).bind(params.codeId, s.type, s.hash, params.subjectKey).first<{ n: number }>().catch(() => null);
    const locked = params.lockedByOther?.has(s.type);
    if ((prior?.n ?? 0) > 0 || locked) {
      score += s.weight;
      reasons.push(s.reason);
      counted.add(s.type);
      if ((prior?.n ?? 0) >= 3 && s.weight >= 35) { score += 15; reasons.push('many_identities'); }
    }
  }

  // Account history / verification lowers risk; brand-new accounts claiming
  // benefits at velocity raise it. Shared IP alone never reaches medium.
  let verified = false;
  if (params.userId) {
    const user = await db.prepare(
      `SELECT email_verified_at, phone_verified_at, created_at,
              (SELECT COUNT(*) FROM order_groups g WHERE g.customer_user_id = users.id AND g.payment_status = 'paid') AS paid_orders,
              (SELECT COUNT(*) FROM telegram_users t WHERE t.linked_user_id = users.id) AS tg_linked
         FROM users WHERE id = ?`
    ).bind(params.userId).first<{
      email_verified_at: string | null; phone_verified_at: string | null;
      created_at: string; paid_orders: number; tg_linked: number;
    }>().catch(() => null);
    if (user) {
      verified = Boolean(user.email_verified_at || user.phone_verified_at || user.tg_linked > 0);
      const ageMs = Date.now() - new Date(user.created_at).getTime();
      if (ageMs < 60 * 60_000) { score += 10; reasons.push('new_account'); }
      if (user.paid_orders > 0) score -= 15;
      if (verified) score -= 10;
    }
  }
  if (params.signals.telegramUserId) verified = true;

  // Velocity: many distinct subjects claiming this code in the last hour
  // from matching weak signals (device/IP) is a farm pattern.
  const velocity = await db.prepare(
    `SELECT COUNT(DISTINCT subject_key) AS n FROM benefit_risk_signals
      WHERE discount_code_id = ? AND last_seen_at >= datetime('now','-1 hour') AND subject_key != ?`
  ).bind(params.codeId, params.subjectKey).first<{ n: number }>().catch(() => null);
  if ((velocity?.n ?? 0) >= 20) { score += 10; reasons.push('claim_velocity'); }

  score = Math.max(0, Math.min(100, score));
  const level: RiskLevel = score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low';
  await db.prepare(
    `INSERT INTO benefit_risk_decisions (id, discount_code_id, subject_key, score, level, reasons_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(newUlid(), params.codeId, params.subjectKey, score, level, JSON.stringify(reasons), nowUtcIso())
    .run().catch(() => undefined);
  return { score, level, reasons, verified };
}

/** Record hashed signals after a successful benefit claim. */
export async function recordBenefitSignals(
  db: D1DatabaseLike, codeId: string, subjectKey: string,
  hashed: Awaited<ReturnType<typeof hashSignals>>
): Promise<void> {
  const now = nowUtcIso();
  if (!hashed.length) return;
  await db.batch(hashed.map((s) => db.prepare(
    `INSERT INTO benefit_risk_signals
       (discount_code_id, signal_type, signal_hash, subject_key, claim_count, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(discount_code_id, signal_type, signal_hash, subject_key) DO UPDATE SET
       claim_count = claim_count + 1, last_seen_at = excluded.last_seen_at`
  ).bind(codeId, s.type, s.hash, subjectKey, now, now))).catch(() => undefined);
}

/** Record a receipt/card fingerprint against the group's discount code. */
export async function recordReceiptRiskSignal(
  db: D1DatabaseLike, orderGroupId: string, receiptFingerprint: string, pepper: string
): Promise<void> {
  const group = await db.prepare(
    `SELECT discount_code_id, customer_user_id, guest_session_id FROM order_groups WHERE id = ?`
  ).bind(orderGroupId).first<{ discount_code_id: string | null; customer_user_id: string | null; guest_session_id: string | null }>()
    .catch(() => null);
  if (!group?.discount_code_id) return;
  const subject = group.customer_user_id ? `user:${group.customer_user_id}` : `guest:${group.guest_session_id ?? 'unknown'}`;
  const hashed = await hashSignals(pepper, [{ type: 'receipt', value: receiptFingerprint, weight: 45, reason: 'receipt_reuse' }]);
  await recordBenefitSignals(db, group.discount_code_id, subject, hashed);
}
