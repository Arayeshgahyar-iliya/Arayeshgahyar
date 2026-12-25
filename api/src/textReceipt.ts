import { hashWithPepper } from './auth';
import { newUlid, nowUtcIso } from './db/client';
import { getPayableGroup, hasLiveGatewayAttempt } from './payments';
import { parseTextReceipt } from './routes/telegram/guard';
import type { D1DatabaseLike } from './db/client';

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function unb64(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function trackingKey(pepper: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest(
    'SHA-256', enc.encode(`arayeshgahyar-text-receipt:${pepper}`));
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** AES-GCM encrypt the bank tracking number; only the review queue reads it. */
export async function encryptTracking(pepper: string, tracking: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, await trackingKey(pepper), enc.encode(tracking));
  return `${b64(iv)}.${b64(new Uint8Array(cipher))}`;
}

export async function decryptTracking(pepper: string, stored: string | null): Promise<string | null> {
  if (!stored || !pepper) return null;
  try {
    const [ivPart, cipherPart] = stored.split('.');
    if (!ivPart || !cipherPart) return null;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(ivPart) as BufferSource },
      await trackingKey(pepper), unb64(cipherPart) as BufferSource);
    return dec.decode(plain);
  } catch { return null; }
}

export type TextReceiptResult =
  | { ok: true; receiptId: string; orderCode: string; riskScore: number; maskedTracking: string }
  | { ok: false; message: string; duplicate?: boolean };

/**
 * Register a typed receipt as a pending CLAIM for the owner/authorized
 * manager queue. It never marks anything paid: approval still goes
 * through reviewPaymentReceipt after the reviewer matches the bank
 * statement. One live claim per tracking number (peppered hash +
 * partial unique index), one pending receipt per order, atomic insert.
 */
export async function submitTextReceiptClaim(
  db: D1DatabaseLike,
  pepper: string,
  params: {
    groupId: string;
    telegramUserId: string;
    rawText: string;
    destinationCardLast4?: string;
    linkedUserId?: string | null;
  }
): Promise<TextReceiptResult> {
  if (!pepper || pepper.length < 16)
    return { ok: false, message: 'ثبت رسید متنی موقتاً ممکن نیست؛ عکس رسید را بفرستید.' };
  const group = await db.prepare(
    `SELECT g.total_amount, g.payment_status, g.created_at,
            (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code
       FROM order_groups g
      WHERE g.id = ?
        AND EXISTS (SELECT 1 FROM store_orders o
                     WHERE o.order_group_id = g.id
                       AND (o.telegram_user_id = ? OR (? IS NOT NULL AND o.customer_user_id = ?))
                       AND o.deleted_at IS NULL AND o.status != 'canceled')`
  ).bind(params.groupId, params.telegramUserId, params.linkedUserId ?? null, params.linkedUserId ?? null)
    .first<{ total_amount: number; payment_status: string; created_at: string; order_code: string }>();
  if (!group || group.payment_status === 'paid')
    return { ok: false, message: 'این سفارش قبلاً پرداخت شده یا یافت نشد.' };
  const payable = await getPayableGroup(db, params.groupId);
  if (!payable?.payable)
    return { ok: false, message: 'مهلت پرداخت این سفارش گذشته یا سفارش لغو شده است؛ رسید برای آن ثبت نمی‌شود.' };
  if (await hasLiveGatewayAttempt(db, params.groupId))
    return { ok: false, message: 'پرداخت درگاهی این سفارش در حال انجام است؛ رسید هم‌زمان پذیرفته نمی‌شود.' };

  const parsed = parseTextReceipt(params.rawText, group.total_amount, group.created_at);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const claim = parsed.value;
  const trackingHash = await hashWithPepper(`text-receipt:${claim.tracking}`, pepper);
  const masked = `••${claim.tracking.slice(-4)}`;

  const duplicate = await db.prepare(
    `SELECT id FROM payment_receipts
      WHERE text_tracking_hash = ? AND status IN ('pending', 'approved') LIMIT 1`
  ).bind(trackingHash).first().catch(() => null);
  if (duplicate)
    return { ok: false, duplicate: true, message: '⛔ این شماره پیگیری قبلاً ثبت شده است؛ هر واریز فقط برای یک سفارش قابل استفاده است.' };
  const pending = await db.prepare(
    `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
  ).bind(params.groupId).first();
  if (pending)
    return { ok: false, message: 'یک رسید برای این سفارش در انتظار بررسی است؛ نتیجه آن به شما اطلاع داده می‌شود.' };

  // Layered risk: text alone is weaker than a photo, so the baseline is
  // visible to the reviewer; combined signals raise it. Nothing here
  // auto-approves or auto-rejects a plausible claim.
  const reasons: string[] = ['text_claim'];
  let risk = 25;
  const paidAgeMin = (Date.now() - Date.parse(claim.paidAtIso)) / 60_000;
  if (paidAgeMin > 24 * 60) { risk += 15; reasons.push('paid_over_24h_ago'); }
  if (params.destinationCardLast4 && claim.cardLast4 === params.destinationCardLast4) {
    risk += 20; reasons.push('payer_last4_equals_destination');
  }
  const history = await db.prepare(
    `SELECT
       SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
       SUM(CASE WHEN created_at > datetime('now', '-1 hour') THEN 1 ELSE 0 END) AS recent
       FROM payment_receipts WHERE telegram_user_id = ?`
  ).bind(params.telegramUserId).first<{ rejected: number | null; recent: number | null }>()
    .catch(() => null);
  if ((history?.rejected ?? 0) >= 2) { risk += 20; reasons.push('repeated_rejected_receipts'); }
  if ((history?.recent ?? 0) >= 2) { risk += 15; reasons.push('receipt_velocity'); }
  risk = Math.min(100, risk);

  const receiptId = newUlid();
  const now = nowUtcIso();
  const ciphertext = await encryptTracking(pepper, claim.tracking);
  try {
    const batch = await db.batch([
      db.prepare(
        `INSERT INTO payment_receipts
           (id, order_group_id, telegram_user_id, file_id, file_unique_id, status,
            receipt_type, created_at, text_tracking_hash, text_tracking_ciphertext,
            text_tracking_masked, text_amount_toman, text_paid_at, text_card_last4,
            text_risk_score, text_risk_reasons)
         SELECT ?, ?, ?, ?, ?, 'pending', 'text', ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM payment_attempts pa
                            WHERE pa.order_group_id = ? AND pa.status = 'pending'
                              AND pa.created_at >= datetime('now','-30 minutes'))
           AND NOT EXISTS (SELECT 1 FROM payment_receipts pr
                            WHERE pr.order_group_id = ? AND pr.status = 'pending')
           AND NOT EXISTS (SELECT 1 FROM payment_receipts pr2
                            WHERE pr2.text_tracking_hash = ? AND pr2.status IN ('pending', 'approved'))`
      ).bind(
        receiptId, params.groupId, params.telegramUserId,
        `text:${receiptId}`, `text:${receiptId}`, now,
        trackingHash, ciphertext, masked, claim.amountToman, claim.paidAtIso,
        claim.cardLast4, risk, reasons.join(','), params.groupId, params.groupId, trackingHash
      ),
      db.prepare(
        `UPDATE order_groups SET payment_status = 'pending'
          WHERE id = ? AND payment_status = 'unpaid'
            AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
      ).bind(params.groupId, receiptId),
      db.prepare(
        `UPDATE store_orders SET payment_status = 'pending', updated_at = ?
          WHERE order_group_id = ? AND payment_status = 'unpaid' AND deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
      ).bind(now, params.groupId, receiptId),
    ]);
    if (batch[0].meta.changes !== 1) {
      const dupNow = await db.prepare(
        `SELECT id FROM payment_receipts
          WHERE text_tracking_hash = ? AND status IN ('pending', 'approved') LIMIT 1`
      ).bind(trackingHash).first().catch(() => null);
      return dupNow
        ? { ok: false, duplicate: true, message: '⛔ این شماره پیگیری قبلاً ثبت شده است؛ هر واریز فقط برای یک سفارش قابل استفاده است.' }
        : { ok: false, message: 'یک رسید برای این سفارش در انتظار بررسی است؛ نتیجه آن به شما اطلاع داده می‌شود.' };
    }
  } catch {
    return { ok: false, duplicate: true, message: '⛔ این شماره پیگیری قبلاً ثبت شده است؛ هر واریز فقط برای یک سفارش قابل استفاده است.' };
  }
  return { ok: true, receiptId, orderCode: group.order_code, riskScore: risk, maskedTracking: masked };
}
