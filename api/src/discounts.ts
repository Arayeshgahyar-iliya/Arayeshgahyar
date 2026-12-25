import { newUlid, nowUtcIso, type D1DatabaseLike, type D1PreparedStatementLike } from './db/client';
import type { AppContext } from './types';
import {
  claimRiskLocks, evaluateBenefitRisk, recordBenefitSignals, releaseRiskLocks,
  type RiskSignals,
} from './risk';

/**
 * Shared discount-code (کد تخفیف) module for the website checkout AND the
 * Telegram store bot: one discount_codes table in D1, one validation /
 * calculation path, one atomic reservation path.
 *
 * Money rules (agreed contract):
 * - Amounts are Toman integers. The discount applies to eligible item lines
 *   only, never to the shipping fee; the free-shipping threshold is judged
 *   on the pre-discount subtotal by the callers.
 * - The discount is a platform cost: seller commission/payout per order row
 *   is computed by callers on the full line total, unchanged.
 * - min_order_amount is judged on the ELIGIBLE subtotal (lines matching the
 *   category/product restriction), which equals the whole subtotal when the
 *   code has no restriction.
 *
 * Reservation safety:
 * - reserveDiscountUsage() claims capacity with conditional UPDATEs (global
 *   cap + active window, then a conditional per-user upsert), so concurrent
 *   checkouts cannot overshoot max_uses / max_uses_per_user.
 * - The redemption row itself is inserted by the caller in the same batch as
 *   the order group (FK order); if that batch fails the caller must call
 *   rollbackDiscountReservation() exactly once.
 * - Usage is given back exactly once via the conditional
 *   reserved -> released transition, and only when the WHOLE unpaid order
 *   group is canceled/expired (maybeReleaseDiscountForCanceledGroup).
 */

export type DiscountKind = 'percent' | 'fixed';
export type DiscountStatus =
  | 'active'
  | 'scheduled'
  | 'expired'
  | 'exhausted'
  | 'inactive'
  | 'archived';

export interface DiscountCodeRow {
  id: string;
  code: string;
  kind: DiscountKind;
  value: number;
  max_discount_amount: number | null;
  min_order_amount: number;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  max_uses_per_user: number | null;
  used_count: number;
  is_active: number;
  category: string | null;
  product_id: string | null;
  occasion: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface DiscountLine {
  productId: string;
  category: string | null;
  lineTotal: number;
}

export class DiscountError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const DISCOUNT_MESSAGES = {
  invalid: 'کد تخفیف معتبر نیست.',
  inactive: 'این کد تخفیف غیرفعال است.',
  notStarted: 'مهلت استفاده از این کد تخفیف هنوز شروع نشده است.',
  expired: 'مهلت استفاده از این کد تخفیف به پایان رسیده است.',
  exhausted: 'ظرفیت استفاده از این کد تخفیف تمام شده است.',
  userLimit: 'شما قبلاً از این کد تخفیف به تعداد مجاز استفاده کرده‌اید.',
  notApplicable: 'این کد تخفیف برای کالاهای سبد شما قابل استفاده نیست.',
  zero: 'این کد تخفیف برای سبد فعلی مبلغی کم نمی‌کند.',
} as const;

function faNum(value: number): string {
  return Math.round(value).toLocaleString('fa-IR');
}

export function minOrderMessage(minOrderAmount: number): string {
  return `حداقل مبلغ سفارش برای این کد تخفیف ${faNum(minOrderAmount)} تومان است.`;
}

/**
 * Canonical form stored in discount_codes.code: Persian/Arabic digits become
 * ASCII, all whitespace (incl. ZWNJ) is removed, Latin letters uppercase.
 */
export function normalizeDiscountCode(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s‌]+/g, '')
    .toUpperCase();
}

export function isValidDiscountCodeFormat(code: string): boolean {
  // Owner security rule: 3..32 chars, Latin letters/digits/hyphen/underscore
  // only (after normalization). Anything else is uniformly "invalid".
  return /^[A-Z0-9_-]{3,32}$/.test(code);
}

export function discountStatus(row: DiscountCodeRow, nowIso = nowUtcIso()): DiscountStatus {
  if (row.archived_at) return 'archived';
  if (row.is_active !== 1) return 'inactive';
  if (row.ends_at && row.ends_at <= nowIso) return 'expired';
  if (row.max_uses !== null && row.used_count >= row.max_uses) return 'exhausted';
  if (row.starts_at && row.starts_at > nowIso) return 'scheduled';
  return 'active';
}

export function eligibleSubtotal(row: DiscountCodeRow, lines: DiscountLine[]): number {
  return lines
    .filter(
      (l) =>
        (!row.product_id || l.productId === row.product_id) &&
        (!row.category || l.category === row.category)
    )
    .reduce((sum, l) => sum + l.lineTotal, 0);
}

export function computeDiscountAmount(row: DiscountCodeRow, eligible: number): number {
  let amount =
    row.kind === 'percent' ? Math.floor((eligible * row.value) / 100) : row.value;
  if (row.max_discount_amount !== null) amount = Math.min(amount, row.max_discount_amount);
  return Math.max(0, Math.min(amount, eligible));
}

export interface EvaluatedDiscount {
  row: DiscountCodeRow;
  code: string;
  discountAmount: number;
  eligibleSubtotal: number;
  subtotal: number;
  occasion: string;
}

async function findDiscountByCode(
  db: D1DatabaseLike,
  normalizedCode: string
): Promise<DiscountCodeRow | null> {
  return db
    .prepare(`SELECT * FROM discount_codes WHERE code = ?`)
    .bind(normalizedCode)
    .first<DiscountCodeRow>();
}

/**
 * Validate a code against the current server-side cart lines WITHOUT
 * reserving anything. Throws DiscountError with a precise Persian message.
 */
export async function evaluateDiscount(
  db: D1DatabaseLike,
  rawCode: unknown,
  lines: DiscountLine[],
  userKey: string,
  opts: { preciseErrors?: boolean } = {}
): Promise<EvaluatedDiscount> {
  // Anti-enumeration: invalid / nonexistent / inactive / archived always get
  // the SAME error so code existence never leaks. Precise reasons (expired,
  // not started, exhausted, min order, not applicable, per-user limit) are
  // only revealed to an identified user (site account or Telegram user)
  // after the failed-attempt rate limit; guests always get the uniform one.
  const precise = opts.preciseErrors === true;
  const uniform = () => new DiscountError('discount_invalid', DISCOUNT_MESSAGES.invalid);
  const fail = (code: string, message: string) => {
    throw precise ? new DiscountError(code, message) : uniform();
  };
  const code = normalizeDiscountCode(rawCode);
  if (!code || !isValidDiscountCodeFormat(code)) {
    throw new DiscountError('discount_invalid', DISCOUNT_MESSAGES.invalid);
  }
  const row = await findDiscountByCode(db, code);
  if (!row || row.archived_at) {
    throw new DiscountError('discount_invalid', DISCOUNT_MESSAGES.invalid);
  }
  const now = nowUtcIso();
  if (row.is_active !== 1) {
    throw uniform();
  }
  if (row.starts_at && row.starts_at > now) {
    fail('discount_not_started', DISCOUNT_MESSAGES.notStarted);
  }
  if (row.ends_at && row.ends_at <= now) {
    fail('discount_expired', DISCOUNT_MESSAGES.expired);
  }
  if (row.max_uses !== null && row.used_count >= row.max_uses) {
    fail('discount_exhausted', DISCOUNT_MESSAGES.exhausted);
  }
  if (row.max_uses_per_user !== null) {
    const usage = await db
      .prepare(
        `SELECT used_count FROM discount_code_user_usage
          WHERE discount_code_id = ? AND user_key = ?`
      )
      .bind(row.id, userKey)
      .first<{ used_count: number }>();
    if ((usage?.used_count ?? 0) >= row.max_uses_per_user) {
      fail('discount_user_limit', DISCOUNT_MESSAGES.userLimit);
    }
  }
  const eligible = eligibleSubtotal(row, lines);
  if ((row.category || row.product_id) && eligible <= 0) {
    fail('discount_not_applicable', DISCOUNT_MESSAGES.notApplicable);
  }
  if (eligible < row.min_order_amount) {
    fail('discount_min_order', minOrderMessage(row.min_order_amount));
  }
  const discountAmount = computeDiscountAmount(row, eligible);
  if (discountAmount <= 0) {
    fail('discount_zero', DISCOUNT_MESSAGES.zero);
  }
  return {
    row,
    code: row.code,
    discountAmount,
    eligibleSubtotal: eligible,
    subtotal: lines.reduce((sum, l) => sum + l.lineTotal, 0),
    occasion: row.occasion ?? '',
  };
}

export interface DiscountReservation {
  discountCodeId: string;
  code: string;
  discountAmount: number;
  occasion: string;
  redemptionId: string;
  userKey: string;
  userId: string | null;
  telegramUserId: string | null;
}

/**
 * Atomically claim one use of the code (global cap + window + per-user cap).
 * On success the caller MUST either insert the redemption row (see
 * redemptionInsertStatement) together with the order group, or call
 * rollbackDiscountReservation() exactly once.
 */
export async function reserveDiscountUsage(
  db: D1DatabaseLike,
  params: {
    rawCode: unknown;
    lines: DiscountLine[];
    userKey: string;
    userId?: string | null;
    telegramUserId?: string | null;
    preciseErrors?: boolean;
    risk?: RiskSignals & { pepper: string };
  }
): Promise<DiscountReservation> {
  const evaluated = await evaluateDiscount(db, params.rawCode, params.lines, params.userKey, {
    preciseErrors: params.preciseErrors,
  });
  const row = evaluated.row;
  const now = nowUtcIso();

  // Multi-signal anti-abuse: repeat benefit across different emails/IPs/
  // devices is scored, never blocked on one weak signal. High risk loses
  // only the benefit (normal purchase stays open); medium needs a verified
  // identity (verified email/phone or linked Telegram).
  let riskHashed: Awaited<ReturnType<typeof claimRiskLocks>>['hashed'] | null = null;
  if (params.risk) {
    try {
      const { lockedByOther, hashed } = await claimRiskLocks(
        db, row.id, params.userKey, params.risk, params.risk.pepper);
      riskHashed = hashed;
      const decision = await evaluateBenefitRisk(db, {
        codeId: row.id, subjectKey: params.userKey, userId: params.userId,
        signals: params.risk, pepper: params.risk.pepper, lockedByOther, hashed,
      });
      if (decision.level === 'high') {
        await releaseRiskLocks(db, row.id, params.userKey);
        throw new DiscountError('discount_risk_high',
          'این امتیاز قبلاً با مشخصات مشابه استفاده شده است و دوباره قابل استفاده نیست. خرید عادی بدون کد همچنان ممکن است؛ اگر اشتباه می‌دانید، از پشتیبانی درخواست بررسی کنید.');
      }
      if (decision.level === 'medium' && !decision.verified) {
        await releaseRiskLocks(db, row.id, params.userKey);
        throw new DiscountError('discount_risk_verification',
          'برای استفاده از این امتیاز، ابتدا ایمیل یا موبایل حساب را تأیید کنید یا حساب تلگرام را متصل کنید. خرید عادی بدون کد همچنان ممکن است؛ اگر اشتباه می‌دانید، از پشتیبانی درخواست بررسی کنید.');
      }
    } catch (err) {
      if (err instanceof DiscountError) throw err;
      // Risk tables unavailable (migration pending): do not break checkout.
      riskHashed = null;
    }
  }

  const claim = await db
    .prepare(
      `UPDATE discount_codes
          SET used_count = used_count + 1, updated_at = ?
        WHERE id = ? AND archived_at IS NULL AND is_active = 1
          AND (starts_at IS NULL OR starts_at <= ?)
          AND (ends_at IS NULL OR ends_at > ?)
          AND (max_uses IS NULL OR used_count < max_uses)`
    )
    .bind(now, row.id, now, now)
    .run();
  if (claim.meta.changes !== 1) {
    if (params.risk) await releaseRiskLocks(db, row.id, params.userKey);
    // Lost a race (or the code changed under us): re-evaluate for the
    // precise Persian reason; if it somehow still passes, it is exhausted.
    await evaluateDiscount(db, params.rawCode, params.lines, params.userKey, {
      preciseErrors: params.preciseErrors,
    });
    throw params.preciseErrors
      ? new DiscountError('discount_exhausted', DISCOUNT_MESSAGES.exhausted)
      : new DiscountError('discount_invalid', DISCOUNT_MESSAGES.invalid);
  }

  const rollbackGlobal = async () => {
    await db
      .prepare(
        `UPDATE discount_codes SET used_count = used_count - 1, updated_at = ?
          WHERE id = ? AND used_count > 0`
      )
      .bind(nowUtcIso(), row.id)
      .run()
      .catch(() => undefined);
  };

  if (row.max_uses_per_user !== null) {
    const usage = await db
      .prepare(
        `INSERT INTO discount_code_user_usage (discount_code_id, user_key, used_count)
         VALUES (?, ?, 1)
         ON CONFLICT(discount_code_id, user_key) DO UPDATE
           SET used_count = used_count + 1
           WHERE discount_code_user_usage.used_count < ?`
      )
      .bind(row.id, params.userKey, row.max_uses_per_user)
      .run();
    if (usage.meta.changes !== 1) {
      if (params.risk) await releaseRiskLocks(db, row.id, params.userKey);
      await rollbackGlobal();
      throw params.preciseErrors
        ? new DiscountError('discount_user_limit', DISCOUNT_MESSAGES.userLimit)
        : new DiscountError('discount_invalid', DISCOUNT_MESSAGES.invalid);
    }
  } else {
    await db
      .prepare(
        `INSERT INTO discount_code_user_usage (discount_code_id, user_key, used_count)
         VALUES (?, ?, 1)
         ON CONFLICT(discount_code_id, user_key) DO UPDATE
           SET used_count = used_count + 1`
      )
      .bind(row.id, params.userKey)
      .run()
      .catch(async (err) => {
        if (params.risk) await releaseRiskLocks(db, row.id, params.userKey);
        await rollbackGlobal();
        throw err;
      });
  }

  if (riskHashed) {
    await recordBenefitSignals(db, row.id, params.userKey, riskHashed);
    await releaseRiskLocks(db, row.id, params.userKey);
  }
  return {
    discountCodeId: row.id,
    code: row.code,
    discountAmount: evaluated.discountAmount,
    occasion: evaluated.occasion,
    redemptionId: newUlid(),
    userKey: params.userKey,
    userId: params.userId ?? null,
    telegramUserId: params.telegramUserId ?? null,
  };
}

/** Redemption insert; include in the same batch that creates the order group. */
export function redemptionInsertStatement(
  db: D1DatabaseLike,
  reservation: DiscountReservation,
  orderGroupId: string
): D1PreparedStatementLike {
  return db
    .prepare(
      `INSERT INTO discount_code_redemptions
         (id, discount_code_id, order_group_id, user_id, telegram_user_id,
          user_key, discount_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'reserved', ?)`
    )
    .bind(
      reservation.redemptionId,
      reservation.discountCodeId,
      orderGroupId,
      reservation.userId,
      reservation.telegramUserId,
      reservation.userKey,
      reservation.discountAmount,
      nowUtcIso()
    );
}

/**
 * Undo a reservation whose order was never created. Call exactly once, only
 * when the redemption row was not inserted.
 */
export async function rollbackDiscountReservation(
  db: D1DatabaseLike,
  reservation: DiscountReservation
): Promise<void> {
  const now = nowUtcIso();
  await db
    .batch([
      db
        .prepare(
          `UPDATE discount_codes SET used_count = used_count - 1, updated_at = ?
            WHERE id = ? AND used_count > 0`
        )
        .bind(now, reservation.discountCodeId),
      db
        .prepare(
          `UPDATE discount_code_user_usage SET used_count = used_count - 1
            WHERE discount_code_id = ? AND user_key = ? AND used_count > 0`
        )
        .bind(reservation.discountCodeId, reservation.userKey),
      db
        .prepare(`DELETE FROM benefit_risk_signals WHERE discount_code_id = ? AND subject_key = ?`)
        .bind(reservation.discountCodeId, reservation.userKey),
    ])
    .catch(() => undefined);
}

export async function writeDiscountAudit(
  db: D1DatabaseLike,
  params: {
    actorUserId?: string | null;
    actorRole: string;
    action: string;
    discountCodeId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs
           (id, actor_user_id, actor_role, action, target_type, target_id, metadata_json)
         VALUES (?, ?, ?, ?, 'discount_codes', ?, ?)`
      )
      .bind(
        newUlid(),
        params.actorUserId ?? null,
        params.actorRole,
        params.action,
        params.discountCodeId,
        JSON.stringify(params.metadata ?? {})
      )
      .run();
  } catch (err) {
    console.error('Discount audit insert failed:', err instanceof Error ? err.name : 'unknown');
  }
}

/**
 * Give the usage back for an order group, exactly once. Returns true only
 * when this call performed the reserved -> released transition.
 */
export async function releaseDiscountForOrderGroup(
  db: D1DatabaseLike,
  orderGroupId: string,
  actor: { actorUserId?: string | null; actorRole: string } = { actorRole: 'system' }
): Promise<boolean> {
  const redemption = await db
    .prepare(
      `SELECT id, discount_code_id, user_key, discount_amount
         FROM discount_code_redemptions
        WHERE order_group_id = ? AND status = 'reserved'`
    )
    .bind(orderGroupId)
    .first<{
      id: string;
      discount_code_id: string;
      user_key: string;
      discount_amount: number;
    }>();
  if (!redemption) return false;
  const now = nowUtcIso();
  const gate = await db
    .prepare(
      `UPDATE discount_code_redemptions
          SET status = 'released', released_at = ?
        WHERE id = ? AND status = 'reserved'`
    )
    .bind(now, redemption.id)
    .run();
  if (gate.meta.changes !== 1) return false;
  await db.batch([
    db
      .prepare(
        `UPDATE discount_codes SET used_count = used_count - 1, updated_at = ?
          WHERE id = ? AND used_count > 0`
      )
      .bind(now, redemption.discount_code_id),
    db
      .prepare(
        `UPDATE discount_code_user_usage SET used_count = used_count - 1
          WHERE discount_code_id = ? AND user_key = ? AND used_count > 0`
      )
      .bind(redemption.discount_code_id, redemption.user_key),
    db
      .prepare(`DELETE FROM benefit_risk_signals WHERE discount_code_id = ? AND subject_key = ?`)
      .bind(redemption.discount_code_id, redemption.user_key),
  ]);
  await writeDiscountAudit(db, {
    actorUserId: actor.actorUserId ?? null,
    actorRole: actor.actorRole,
    action: 'DISCOUNT_CODE_RELEASED',
    discountCodeId: redemption.discount_code_id,
    metadata: { orderGroupId, discountAmount: redemption.discount_amount },
  });
  return true;
}

/**
 * Release only when the WHOLE group is canceled (no active line left) and it
 * was never paid. Canceling one line of a multi-line group must not refund
 * the code while the rest of the order still stands.
 */
export async function maybeReleaseDiscountForCanceledGroup(
  db: D1DatabaseLike,
  orderGroupId: string | null | undefined,
  actor: { actorUserId?: string | null; actorRole: string } = { actorRole: 'system' }
): Promise<boolean> {
  if (!orderGroupId) return false;
  const group = await db
    .prepare(
      `SELECT g.payment_status,
              (SELECT COUNT(*) FROM store_orders o
                WHERE o.order_group_id = g.id AND o.deleted_at IS NULL
                  AND COALESCE(NULLIF(o.fulfillment_stage, ''), o.status) != 'canceled'
                  AND o.status != 'canceled') AS active_orders,
              (SELECT COUNT(*) FROM store_orders o
                WHERE o.order_group_id = g.id AND o.deleted_at IS NULL
                  AND o.payment_status = 'paid') AS paid_orders
         FROM order_groups g WHERE g.id = ?`
    )
    .bind(orderGroupId)
    .first<{ payment_status: string; active_orders: number; paid_orders: number }>();
  if (!group) return false;
  if (group.payment_status === 'paid' || group.paid_orders > 0) return false;
  if (group.active_orders > 0) return false;
  return releaseDiscountForOrderGroup(db, orderGroupId, actor);
}


/* ------------------------------------------------------------------ */
/* Failed-attempt rate limit (anti code-guessing / enumeration)        */
/* ------------------------------------------------------------------ */

export const DISCOUNT_MAX_FAILED_ATTEMPTS = 8;
export const DISCOUNT_FAIL_WINDOW_SECONDS = 600;

const discountFailMemory = new Map<string, { count: number; resetAt: number }>();

async function readFailEntry(
  c: AppContext,
  identifier: string
): Promise<{ count: number; resetAt: number } | null> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (c.env.KV) {
    try {
      const raw = await c.env.KV.get(`rl:discount_fail:${identifier}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { count?: unknown; resetAt?: unknown };
        if (
          typeof parsed.count === 'number' &&
          typeof parsed.resetAt === 'number' &&
          parsed.resetAt > nowSec
        ) {
          return { count: parsed.count, resetAt: parsed.resetAt };
        }
      }
      return null;
    } catch {
      // fall through to isolate memory
    }
  }
  const entry = discountFailMemory.get(identifier);
  return entry && entry.resetAt > nowSec ? entry : null;
}

/**
 * True while the caller may still try a code. Identifiers are checked
 * independently (site: user/guest id AND ip; bot: telegram id), so rotating
 * one of them does not reset the other. Only FAILED attempts are recorded.
 */
export async function discountAttemptsAllowed(
  c: AppContext,
  identifiers: string[]
): Promise<boolean> {
  for (const identifier of identifiers) {
    const entry = await readFailEntry(c, identifier);
    if (entry && entry.count >= DISCOUNT_MAX_FAILED_ATTEMPTS) return false;
  }
  return true;
}

export async function recordFailedDiscountAttempt(
  c: AppContext,
  identifiers: string[]
): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const identifier of identifiers) {
    const existing = await readFailEntry(c, identifier);
    const entry = existing
      ? { count: existing.count + 1, resetAt: existing.resetAt }
      : { count: 1, resetAt: nowSec + DISCOUNT_FAIL_WINDOW_SECONDS };
    if (c.env.KV) {
      try {
        await c.env.KV.put(`rl:discount_fail:${identifier}`, JSON.stringify(entry), {
          expirationTtl: Math.max(60, entry.resetAt - nowSec),
        });
        continue;
      } catch {
        // fall through to isolate memory
      }
    }
    discountFailMemory.set(identifier, entry);
  }
}

/* ------------------------------------------------------------------ */
/* Admin input parsing / presentation                                  */
/* ------------------------------------------------------------------ */

export interface DiscountCodeInput {
  code: string;
  kind: DiscountKind;
  value: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  maxUsesPerUser: number | null;
  isActive: boolean;
  category: string | null;
  productId: string | null;
  occasion: string;
}

function parseOptionalInt(
  raw: unknown,
  field: string,
  opts: { min: number; max: number; label: string }
): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < opts.min || n > opts.max) {
    throw new DiscountError(
      'invalid_discount',
      `${opts.label} باید عدد صحیح بین ${faNum(opts.min)} تا ${faNum(opts.max)} باشد.`
    );
  }
  void field;
  return n;
}

function parseOptionalDate(raw: unknown, label: string): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const ms = Date.parse(String(raw));
  if (!Number.isFinite(ms)) {
    throw new DiscountError('invalid_discount', `${label} معتبر نیست.`);
  }
  return new Date(ms).toISOString();
}

function parseOptionalText(raw: unknown, maxLen: number): string | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim().slice(0, maxLen);
  return text ? text : null;
}

/**
 * Validate admin create/patch input. With `existing`, absent fields keep
 * their current values (PATCH); without it, defaults apply (POST).
 */
export function parseDiscountInput(
  body: Record<string, unknown> | null,
  existing?: DiscountCodeRow
): DiscountCodeInput {
  const b = body ?? {};
  const has = (key: string) => b[key] !== undefined;

  const code = has('code') || !existing ? normalizeDiscountCode(b.code) : existing.code;
  if (!isValidDiscountCodeFormat(code)) {
    throw new DiscountError(
      'invalid_code',
      'کد تخفیف باید ۳ تا ۳۲ نویسه (حرف لاتین، عدد، خط تیره یا زیرخط) باشد.'
    );
  }

  const kindRaw = has('kind') || !existing ? String(b.kind ?? '') : existing.kind;
  if (kindRaw !== 'percent' && kindRaw !== 'fixed') {
    throw new DiscountError('invalid_discount', 'نوع کد تخفیف باید درصدی یا مبلغ ثابت باشد.');
  }
  const kind = kindRaw as DiscountKind;

  const value =
    has('value') || !existing
      ? parseOptionalInt(b.value, 'value', {
          min: 1,
          max: kind === 'percent' ? 100 : 100_000_000,
          label: kind === 'percent' ? 'درصد تخفیف' : 'مبلغ تخفیف',
        })
      : existing.value;
  if (value === null) {
    throw new DiscountError('invalid_discount', 'مقدار تخفیف را وارد کنید.');
  }
  if (kind === 'percent' && value > 100) {
    throw new DiscountError('invalid_discount', 'درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد.');
  }

  const maxDiscountAmount = has('maxDiscountAmount')
    ? parseOptionalInt(b.maxDiscountAmount, 'maxDiscountAmount', {
        min: 1,
        max: 100_000_000,
        label: 'سقف مبلغ تخفیف',
      })
    : (existing?.max_discount_amount ?? null);

  const minOrderAmount = has('minOrderAmount')
    ? (parseOptionalInt(b.minOrderAmount, 'minOrderAmount', {
        min: 0,
        max: 1_000_000_000,
        label: 'حداقل مبلغ سفارش',
      }) ?? 0)
    : (existing?.min_order_amount ?? 0);

  const startsAt = has('startsAt')
    ? parseOptionalDate(b.startsAt, 'تاریخ شروع')
    : (existing?.starts_at ?? null);
  const endsAt = has('endsAt')
    ? parseOptionalDate(b.endsAt, 'تاریخ پایان')
    : (existing?.ends_at ?? null);
  if (startsAt && endsAt && endsAt <= startsAt) {
    throw new DiscountError('invalid_discount', 'تاریخ پایان باید بعد از تاریخ شروع باشد.');
  }

  const maxUses = has('maxUses')
    ? parseOptionalInt(b.maxUses, 'maxUses', { min: 1, max: 1_000_000, label: 'سقف تعداد استفاده' })
    : (existing?.max_uses ?? null);
  const maxUsesPerUser = has('maxUsesPerUser')
    ? parseOptionalInt(b.maxUsesPerUser, 'maxUsesPerUser', {
        min: 1,
        max: 100_000,
        label: 'سقف استفاده هر کاربر',
      })
    : (existing?.max_uses_per_user ?? null);

  const isActive = has('isActive')
    ? b.isActive === true || b.isActive === 1 || b.isActive === 'true'
    : existing
      ? existing.is_active === 1
      : true;

  const category = has('category')
    ? parseOptionalText(b.category, 80)
    : (existing?.category ?? null);
  const productId = has('productId')
    ? parseOptionalText(b.productId, 64)
    : (existing?.product_id ?? null);
  const occasion = has('occasion')
    ? (parseOptionalText(b.occasion, 120) ?? '')
    : (existing?.occasion ?? '');

  return {
    code,
    kind,
    value,
    maxDiscountAmount,
    minOrderAmount,
    startsAt,
    endsAt,
    maxUses,
    maxUsesPerUser,
    isActive,
    category,
    productId,
    occasion,
  };
}

export interface DiscountCodeView {
  id: string;
  code: string;
  kind: DiscountKind;
  value: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number;
  startsAt: string | null;
  endsAt: string | null;
  maxUses: number | null;
  maxUsesPerUser: number | null;
  usedCount: number;
  isActive: boolean;
  category: string | null;
  productId: string | null;
  productName: string | null;
  occasion: string;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  status: DiscountStatus;
  redemptionCount: number;
  totalDiscountGiven: number;
}

interface DiscountViewRow extends DiscountCodeRow {
  product_name: string | null;
  created_by_name: string | null;
  redemption_count: number;
  total_discount_given: number;
}

const DISCOUNT_VIEW_SELECT = `
  SELECT d.*,
         p.name AS product_name,
         u.full_name AS created_by_name,
         (SELECT COUNT(*) FROM discount_code_redemptions r
           WHERE r.discount_code_id = d.id AND r.status = 'reserved') AS redemption_count,
         (SELECT COALESCE(SUM(r.discount_amount), 0) FROM discount_code_redemptions r
           WHERE r.discount_code_id = d.id AND r.status = 'reserved') AS total_discount_given
    FROM discount_codes d
    LEFT JOIN products p ON p.id = d.product_id
    LEFT JOIN users u ON u.id = d.created_by`;

function toDiscountView(row: DiscountViewRow): DiscountCodeView {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    value: row.value,
    maxDiscountAmount: row.max_discount_amount,
    minOrderAmount: row.min_order_amount,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    maxUses: row.max_uses,
    maxUsesPerUser: row.max_uses_per_user,
    usedCount: row.used_count,
    isActive: row.is_active === 1,
    category: row.category,
    productId: row.product_id,
    productName: row.product_name ?? null,
    occasion: row.occasion ?? '',
    createdByName: row.created_by_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
    status: discountStatus(row),
    redemptionCount: Number(row.redemption_count ?? 0),
    totalDiscountGiven: Number(row.total_discount_given ?? 0),
  };
}

export async function getDiscountCodeView(
  db: D1DatabaseLike,
  id: string
): Promise<DiscountCodeView | null> {
  const row = await db
    .prepare(`${DISCOUNT_VIEW_SELECT} WHERE d.id = ?`)
    .bind(id)
    .first<DiscountViewRow>();
  return row ? toDiscountView(row) : null;
}

export type DiscountListFilter = 'all' | 'active' | 'expired' | 'exhausted' | 'inactive';

/**
 * Filter semantics: 'active' also includes scheduled (enabled, not started
 * yet); 'inactive' also includes archived. Status precedence is
 * archived > inactive > expired > exhausted > scheduled > active.
 */
export async function listDiscountCodeViews(
  db: D1DatabaseLike,
  filter: DiscountListFilter
): Promise<DiscountCodeView[]> {
  const rows = await db
    .prepare(`${DISCOUNT_VIEW_SELECT} ORDER BY d.created_at DESC LIMIT 500`)
    .all<DiscountViewRow>();
  const views = rows.results.map(toDiscountView);
  switch (filter) {
    case 'active':
      return views.filter((v) => v.status === 'active' || v.status === 'scheduled');
    case 'expired':
      return views.filter((v) => v.status === 'expired');
    case 'exhausted':
      return views.filter((v) => v.status === 'exhausted');
    case 'inactive':
      return views.filter((v) => v.status === 'inactive' || v.status === 'archived');
    default:
      return views;
  }
}
