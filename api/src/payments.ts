import { newUlid, nowUtcIso, type D1DatabaseLike } from './db/client';
import { recordReceiptRiskSignal } from './risk';
import type { Env } from './types';
import { maybeReleaseDiscountForCanceledGroup } from './discounts';
import { decryptPii } from './pii';

/**
 * Shared online-payment module for the website checkout AND the Telegram
 * store bot: one order_groups/store_orders source of truth in D1, one
 * payment_attempts ledger, one gateway integration.
 *
 * Safety properties:
 * - Inert unless PAYMENT_ENABLED === 'true' AND ZARINPAL_MERCHANT_ID is set
 *   as a Worker secret. Nothing here enables payment by itself.
 * - Amounts are read from order_groups.total_amount (Toman, server-computed
 *   at checkout) and converted to Rial (x10) only at the gateway boundary,
 *   with currency 'IRR' sent explicitly. Verification reuses the amount
 *   stored on payment_attempts — a callback-supplied amount is never used.
 * - Verification is idempotent: an already-verified attempt returns success
 *   without re-calling the gateway or double-marking orders.
 */

export type PaymentChannel = 'online_web' | 'telegram_bot';

export function isPaymentConfigured(env: Env): boolean {
  return env.PAYMENT_ENABLED === 'true' && Boolean(env.ZARINPAL_MERCHANT_ID?.trim());
}

function gatewayBase(env: Env): string {
  return env.ZARINPAL_SANDBOX === 'true'
    ? 'https://sandbox.zarinpal.com'
    : 'https://payment.zarinpal.com';
}

interface ZarinpalResponse {
  data?: { code?: number; authority?: string; ref_id?: number | string };
  errors?: { code?: number; message?: string } | unknown[];
}

async function zarinpalPost(
  env: Env,
  path: 'request.json' | 'verify.json',
  payload: Record<string, unknown>
): Promise<ZarinpalResponse> {
  const res = await fetch(`${gatewayBase(env)}/pg/v4/payment/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  return (await res.json().catch(() => ({}))) as ZarinpalResponse;
}

export interface CreatePaymentResult {
  ok: boolean;
  payUrl?: string;
  authority?: string;
  alreadyPaid?: boolean;
  error?: string;
}

/**
 * Single source of truth for "can this order group still be paid?".
 * A canceled/expired/failed/refunded group must never accept money or a
 * receipt again: its stock was already returned and may have been resold,
 * so approving payment would oversell and deliver digital goods for free.
 * A group with a pending receipt inside the review grace window stays
 * payable even past the original deadline.
 */
export async function getPayableGroup(
  db: D1DatabaseLike,
  orderGroupId: string
): Promise<{ payable: boolean; reason: string; paymentStatus: string; totalAmount: number } | null> {
  const group = await db
    .prepare(
      `SELECT g.payment_status, g.total_amount, g.payment_expires_at,
              (SELECT COUNT(*) FROM store_orders o
                WHERE o.order_group_id = g.id AND o.deleted_at IS NULL
                  AND o.status != 'canceled') AS active_orders,
              (SELECT COUNT(*) FROM payment_receipts r
                WHERE r.order_group_id = g.id AND r.status = 'pending'
                  AND r.created_at > ?) AS fresh_pending_receipts
         FROM order_groups g WHERE g.id = ?`
    )
    .bind(new Date(Date.now() - 48 * 3600_000).toISOString(), orderGroupId)
    .first<{
      payment_status: string;
      total_amount: number;
      payment_expires_at: string | null;
      active_orders: number;
      fresh_pending_receipts: number;
    }>();
  if (!group) return null;
  const base = { paymentStatus: group.payment_status, totalAmount: group.total_amount };
  if (group.payment_status === 'paid') return { ...base, payable: false, reason: 'already_paid' };
  if (!['unpaid', 'pending'].includes(group.payment_status)) {
    return { ...base, payable: false, reason: 'not_payable' };
  }
  if (group.active_orders === 0) return { ...base, payable: false, reason: 'canceled' };
  if (
    group.payment_expires_at &&
    group.payment_expires_at < nowUtcIso() &&
    group.fresh_pending_receipts === 0
  ) {
    return { ...base, payable: false, reason: 'expired' };
  }
  return { ...base, payable: true, reason: 'ok' };
}

export async function createPaymentForOrderGroup(
  db: D1DatabaseLike,
  env: Env,
  orderGroupId: string,
  channel: PaymentChannel
): Promise<CreatePaymentResult> {
  if (!isPaymentConfigured(env)) return { ok: false, error: 'payment_disabled' };

  const group = await db
    .prepare(
      `SELECT id, group_code, total_amount, payment_status, customer_phone
         FROM order_groups WHERE id = ?`
    )
    .bind(orderGroupId)
    .first<{
      id: string;
      group_code: string;
      total_amount: number;
      payment_status: string;
      customer_phone: string;
    }>();
  if (!group) return { ok: false, error: 'order_not_found' };
  if (group.payment_status === 'paid') return { ok: true, alreadyPaid: true };
  const payable = await getPayableGroup(db, orderGroupId);
  if (!payable?.payable) return { ok: false, error: payable?.reason ?? 'not_payable' };
  // Double-click returns the same live gateway attempt; a pending card
  // receipt blocks a second payment path for the same finite order.
  await db.prepare(
    `UPDATE payment_attempts SET status = 'failed', updated_at = ?
      WHERE order_group_id = ? AND status = 'pending' AND created_at < datetime('now', '-30 minutes')`
  ).bind(nowUtcIso(), orderGroupId).run().catch(() => undefined);
  const liveAttempt = await db.prepare(
    `SELECT authority FROM payment_attempts WHERE order_group_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`
  ).bind(orderGroupId).first<{ authority: string }>().catch(() => null);
  if (liveAttempt?.authority) {
    return { ok: true, authority: liveAttempt.authority, payUrl: `${gatewayBase(env)}/pg/StartPay/${liveAttempt.authority}` };
  }
  const liveReceipt = await db.prepare(
    `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
  ).bind(orderGroupId).first().catch(() => null);
  if (liveReceipt) return { ok: false, error: 'receipt_pending' };
  if (!Number.isInteger(group.total_amount) || group.total_amount <= 0) {
    return { ok: false, error: 'invalid_amount' };
  }

  const callbackUrl = `${env.APP_ORIGIN.replace(/\/$/, '')}/api/v1/payments/zarinpal/callback`;
  const response = await zarinpalPost(env, 'request.json', {
    merchant_id: env.ZARINPAL_MERCHANT_ID!.trim(),
    amount: group.total_amount * 10, // Toman -> Rial
    currency: 'IRR',
    callback_url: callbackUrl,
    description: `پرداخت سفارش ${group.group_code} آرایشگاه‌یار`,
    metadata: { mobile: group.customer_phone, order_id: group.group_code },
  });

  const authority = response.data?.authority;
  if (response.data?.code !== 100 || !authority) {
    return { ok: false, error: 'gateway_request_failed' };
  }

  const now = nowUtcIso();
  // Authority is stored on payment_attempts only: store_orders.zarinpal_authority
  // is UNIQUE per row and cannot hold one group authority across several orders.
  try {
  await db.batch([
    db
      .prepare(
        `INSERT INTO payment_attempts
           (id, order_group_id, provider, authority, amount_toman, status, channel, created_at, updated_at)
         VALUES (?, ?, 'zarinpal', ?, ?, 'pending', ?, ?, ?)`
      )
      .bind(newUlid(), group.id, authority, group.total_amount, channel, now, now),
    db
      .prepare(
        `UPDATE store_orders SET payment_status = 'pending', updated_at = ?
          WHERE order_group_id = ? AND payment_status != 'paid' AND deleted_at IS NULL`
      )
      .bind(now, group.id),
    db
      .prepare(
        `UPDATE order_groups SET payment_status = 'pending' WHERE id = ? AND payment_status != 'paid'`
      )
      .bind(group.id),
  ]);
  } catch {
    const winner = await db.prepare(
      `SELECT authority FROM payment_attempts WHERE order_group_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`
    ).bind(group.id).first<{ authority: string }>().catch(() => null);
    if (winner?.authority) {
      return { ok: true, authority: winner.authority, payUrl: `${gatewayBase(env)}/pg/StartPay/${winner.authority}` };
    }
    return { ok: false, error: 'payment_claim_conflict' };
  }

  return { ok: true, authority, payUrl: `${gatewayBase(env)}/pg/StartPay/${authority}` };
}

export interface VerifyPaymentResult {
  ok: boolean;
  alreadyVerified?: boolean;
  refId?: string;
  orderGroupId?: string;
  error?: string;
}

export async function verifyPaymentCallback(
  db: D1DatabaseLike,
  env: Env,
  authority: string,
  status: string
): Promise<VerifyPaymentResult> {
  if (!authority) return { ok: false, error: 'missing_authority' };

  const attempt = await db
    .prepare(
      `SELECT id, order_group_id, amount_toman, status, ref_id
         FROM payment_attempts WHERE authority = ? AND provider = 'zarinpal'`
    )
    .bind(authority)
    .first<{
      id: string;
      order_group_id: string;
      amount_toman: number;
      status: string;
      ref_id: string | null;
    }>();
  if (!attempt) return { ok: false, error: 'unknown_authority' };
  if (attempt.status === 'verified') {
    return {
      ok: true,
      alreadyVerified: true,
      refId: attempt.ref_id ?? undefined,
      orderGroupId: attempt.order_group_id,
    };
  }

  const now = nowUtcIso();
  if (status !== 'OK') {
    // Buyer cancelled/failed at the gateway: keep the order unpaid so a new
    // payment attempt can be created; only this attempt is failed.
    await db.batch([
      db
        .prepare(`UPDATE payment_attempts SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'`)
        .bind(now, attempt.id),
      db
        .prepare(
          `UPDATE store_orders SET payment_status = 'unpaid', updated_at = ?
            WHERE order_group_id = ? AND payment_status = 'pending' AND deleted_at IS NULL`
        )
        .bind(now, attempt.order_group_id),
      db
        .prepare(
          `UPDATE order_groups SET payment_status = 'unpaid' WHERE id = ? AND payment_status = 'pending'`
        )
        .bind(attempt.order_group_id),
    ]);
    return { ok: false, error: 'payment_cancelled', orderGroupId: attempt.order_group_id };
  }

  if (!isPaymentConfigured(env)) return { ok: false, error: 'payment_disabled' };

  const response = await zarinpalPost(env, 'verify.json', {
    merchant_id: env.ZARINPAL_MERCHANT_ID!.trim(),
    amount: attempt.amount_toman * 10, // stored Toman -> Rial, never callback input
    authority,
  });

  const code = response.data?.code;
  if (code !== 100 && code !== 101) {
    await db
      .prepare(`UPDATE payment_attempts SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(now, attempt.id)
      .run();
    return { ok: false, error: 'verify_failed', orderGroupId: attempt.order_group_id };
  }

  const refId = response.data?.ref_id !== undefined ? String(response.data.ref_id) : null;
  const payableNow = await getPayableGroup(db, attempt.order_group_id);
  if (!payableNow?.payable && payableNow?.reason !== 'already_paid') {
    // Gateway took the money but the order expired/was canceled meanwhile.
    // Record the verified attempt for manual refund; do NOT mark orders
    // paid or deliver anything against returned stock.
    await db
      .prepare(
        `UPDATE payment_attempts SET status = 'verified', ref_id = ?, verified_at = ?, updated_at = ?
          WHERE id = ? AND status != 'verified'`
      )
      .bind(refId, now, now, attempt.id)
      .run();
    return {
      ok: false,
      error: 'paid_for_canceled_order',
      refId: refId ?? undefined,
      orderGroupId: attempt.order_group_id,
    };
  }
  const results = await db.batch([
    db
      .prepare(
        `UPDATE payment_attempts SET status = 'verified', ref_id = ?, verified_at = ?, updated_at = ?
          WHERE id = ? AND status != 'verified'`
      )
      .bind(refId, now, now, attempt.id),
    db
      .prepare(
        `UPDATE store_orders
            SET payment_status = 'paid', zarinpal_ref_id = ?, paid_at = ?, updated_at = ?
          WHERE order_group_id = ? AND payment_status IN ('unpaid', 'pending')
            AND deleted_at IS NULL AND status != 'canceled'`
      )
      .bind(refId, now, now, attempt.order_group_id),
    db
      .prepare(
        `UPDATE order_groups SET payment_status = 'paid', payment_expires_at = NULL
          WHERE id = ? AND payment_status IN ('unpaid', 'pending')
            AND EXISTS (SELECT 1 FROM store_orders o WHERE o.order_group_id = order_groups.id
                          AND o.deleted_at IS NULL AND o.status != 'canceled')`
      )
      .bind(attempt.order_group_id),
  ]);
  if (results[2].meta.changes !== 1) {
    const groupNow = await db.prepare(`SELECT payment_status FROM order_groups WHERE id = ?`)
      .bind(attempt.order_group_id).first<{ payment_status: string }>().catch(() => null);
    if (groupNow?.payment_status !== 'paid') {
      return { ok: false, error: 'paid_for_canceled_order', refId: refId ?? undefined, orderGroupId: attempt.order_group_id };
    }
  }

  return { ok: true, refId: refId ?? undefined, orderGroupId: attempt.order_group_id };
}

/* ------------------------------------------------------------------ */
/* Card-to-card payment (current shop method, inside the Telegram bot) */
/* ------------------------------------------------------------------ */

export interface CardPaymentSettings {
  enabled: boolean;
  cardNumber: string;
  cardHolderName: string;
  cardBankName: string;
  expiryMinutes: number;
  telegramAdminChatId: string;
}

export async function getCardPaymentSettings(db: D1DatabaseLike, env?: Env): Promise<CardPaymentSettings> {
  const row = await db
    .prepare(
      `SELECT card_to_card_enabled, card_number, card_number_enc, card_holder_name, card_bank_name,
              payment_expiry_minutes, telegram_admin_chat_id
         FROM site_settings WHERE id = 'default'`
    )
    .first<{
      card_to_card_enabled: number;
      card_number: string;
      card_number_enc: string | null;
      card_holder_name: string;
      card_bank_name: string;
      payment_expiry_minutes: number;
      telegram_admin_chat_id: string;
    }>();
  const decrypted = env ? await decryptPii(env, row?.card_number_enc).catch(() => null) : null;
  const cardNumber = (decrypted ?? row?.card_number ?? '').replace(/\D/g, '');
  return {
    // A card number must be admin-configured; nothing is hard-coded.
    enabled: row?.card_to_card_enabled === 1 && cardNumber.length === 16,
    cardNumber,
    cardHolderName: row?.card_holder_name ?? '',
    cardBankName: row?.card_bank_name ?? '',
    expiryMinutes: row?.payment_expiry_minutes ?? 120,
    telegramAdminChatId: row?.telegram_admin_chat_id ?? '',
  };
}

export function formatCardNumber(cardNumber: string): string {
  return cardNumber.replace(/(\d{4})(?=\d)/g, '$1-');
}

/** Best-effort proactive Telegram message; requires the bot-token secret. */
export async function sendTelegramMessage(
  env: Env,
  chatId: string,
  text: string,
  replyMarkup?: unknown
): Promise<boolean> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Like sendTelegramMessage but reports Telegram 403 (user blocked bot). */
export async function sendTelegramMessageDetailed(
  env: Env,
  chatId: string,
  text: string
): Promise<'sent' | 'blocked' | 'failed'> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId) return 'failed';
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (res.ok) return 'sent';
    return res.status === 403 ? 'blocked' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Send a Telegram photo/document by file_id, optionally with buttons. */
export async function sendTelegramMedia(
  env: Env,
  chatId: string,
  fileId: string,
  kind: 'photo' | 'document',
  caption: string,
  replyMarkup?: unknown
): Promise<boolean> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId || !fileId) return false;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/${kind === 'photo' ? 'sendPhoto' : 'sendDocument'}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          [kind]: fileId,
          caption: caption.slice(0, 1000),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/** Send a previously uploaded Telegram file (digital product delivery). */
export async function sendTelegramFile(
  env: Env,
  chatId: string,
  fileId: string,
  fileType: string | null,
  caption: string
): Promise<boolean> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId || !fileId) return false;
  const method =
    fileType === 'photo' ? 'sendPhoto' : fileType === 'video' ? 'sendVideo' : 'sendDocument';
  const field = method === 'sendPhoto' ? 'photo' : method === 'sendVideo' ? 'video' : 'document';
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, [field]: fileId, caption }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Lazy expiry for unpaid orders whose payment deadline passed: cancel the
 * orders, return reserved stock and reverse ledger entries. Called from the
 * bot webhook and the admin receipt list (no cron/deployment change).
 * Orders with a pending receipt awaiting review are NOT expired.
 */
export async function expireStalePendingOrders(db: D1DatabaseLike): Promise<number> {
  const now = nowUtcIso();
  const stale = await db
    .prepare(
      `SELECT g.id AS group_id
         FROM order_groups g
        WHERE g.payment_status IN ('unpaid', 'pending')
          AND g.payment_expires_at IS NOT NULL
          AND g.payment_expires_at < ?
          AND NOT EXISTS (
            SELECT 1 FROM payment_receipts r
             WHERE r.order_group_id = g.id AND r.status = 'pending'
               AND r.created_at > ?
          )
        LIMIT 50`
    )
    .bind(now, new Date(Date.now() - 48 * 3600_000).toISOString())
    .all<{ group_id: string }>();

  let expired = 0;
  for (const { group_id: groupId } of stale.results) {
    const orders = await db
      .prepare(
        `SELECT o.id, o.product_id, o.quantity,
                COALESCE(p.delivery_type, 'physical') AS delivery_type
           FROM store_orders o
           LEFT JOIN products p ON p.id = o.product_id
          WHERE o.order_group_id = ? AND o.deleted_at IS NULL
            AND o.payment_status != 'paid' AND o.status != 'canceled'`
      )
      .bind(groupId)
      .all<{ id: string; product_id: string; quantity: number; delivery_type: string }>();
    if (orders.results.length === 0) continue;
    // Atomic claim: only the winner restores stock. Concurrent webhook/admin
    // calls and receipt approval race on this conditional update.
    const claim = await db
      .prepare(
        `UPDATE order_groups SET payment_status = 'failed'
          WHERE id = ? AND payment_status IN ('unpaid', 'pending')
            AND payment_expires_at IS NOT NULL AND payment_expires_at < ?
            AND NOT EXISTS (SELECT 1 FROM payment_receipts r
                             WHERE r.order_group_id = order_groups.id AND r.status = 'pending'
                               AND r.created_at > ?)`
      )
      .bind(groupId, now, new Date(Date.now() - 48 * 3600_000).toISOString())
      .run();
    if (claim.meta.changes !== 1) continue;
    const stmts = [
      db
        .prepare(
          `UPDATE store_orders
              SET status = 'canceled', fulfillment_stage = 'canceled',
                  payment_status = 'failed',
                  tracking_note = 'سفارش به دلیل عدم پرداخت در مهلت مقرر لغو شد',
                  updated_at = ?
            WHERE order_group_id = ? AND payment_status != 'paid' AND deleted_at IS NULL`
        )
        .bind(now, groupId),
    ];
    // Stale pending receipts on an expiring group are closed with it, so
    // they can never be approved later against returned stock.
    stmts.push(
      db
        .prepare(
          `UPDATE payment_receipts
              SET status = 'rejected', reviewed_at = ?,
                  review_note = 'مهلت بررسی رسید و پرداخت سفارش منقضی شد'
            WHERE order_group_id = ? AND status = 'pending'`
        )
        .bind(now, groupId)
    );
    for (const order of orders.results) {
      // Only physical products had stock reserved; restoring digital/service
      // quantities would inflate inventory.
      if (order.delivery_type === 'physical') {
        stmts.push(
          db
            .prepare(`UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ? AND delivery_type = 'physical'`)
            .bind(order.quantity, now, order.product_id)
        );
      }
      stmts.push(
        db
          .prepare(`UPDATE financial_ledger SET status = 'reversed' WHERE order_id = ?`)
          .bind(order.id)
      );
    }
    await db.batch(stmts);
    // The whole unpaid group just expired: give the discount usage back
    // (conditional, exactly once; paid groups never reach this path).
    await maybeReleaseDiscountForCanceledGroup(db, groupId, { actorRole: 'system' });
    expired += 1;
  }
  return expired;
}

export interface ReceiptReviewResult {
  ok: boolean;
  error?: string;
  orderGroupId?: string;
  telegramUserId?: string;
  orderCodes?: string[];
}

/** Admin approve/reject of a card-to-card receipt, with full audit fields. */
export async function reviewPaymentReceipt(
  db: D1DatabaseLike,
  receiptId: string,
  reviewerUserId: string | null,
  decision: 'approved' | 'rejected',
  note: string,
  pepper?: string
): Promise<ReceiptReviewResult> {
  const receipt = await db
    .prepare(
      `SELECT id, order_group_id, telegram_user_id, status, file_unique_id, stored_sha256, text_tracking_hash FROM payment_receipts WHERE id = ?`
    )
    .bind(receiptId)
    .first<{ id: string; order_group_id: string; telegram_user_id: string; status: string; file_unique_id: string | null; stored_sha256: string | null; text_tracking_hash: string | null }>();
  if (!receipt) return { ok: false, error: 'not_found' };
  if (receipt.status !== 'pending') return { ok: false, error: 'already_reviewed' };
  if (decision === 'approved') {
    const payable = await getPayableGroup(db, receipt.order_group_id);
    if (!payable?.payable) return { ok: false, error: 'order_not_payable' };
  }

  const now = nowUtcIso();
  const codes = await db
    .prepare(`SELECT order_code FROM store_orders WHERE order_group_id = ? AND deleted_at IS NULL`)
    .bind(receipt.order_group_id)
    .all<{ order_code: string }>();

  // Gate-first: claim the receipt transition atomically before any order
  // side effects, so concurrent approve+reject cannot mark a rejected
  // receipt's order paid.
  const gate = await db
    .prepare(
      `UPDATE payment_receipts
          SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?
        WHERE id = ? AND status = 'pending'
          AND (? = 'rejected' OR EXISTS (
            SELECT 1 FROM order_groups g
             WHERE g.id = payment_receipts.order_group_id
               AND g.payment_status IN ('unpaid', 'pending')
               AND EXISTS (SELECT 1 FROM store_orders o
                            WHERE o.order_group_id = g.id AND o.deleted_at IS NULL
                              AND o.status != 'canceled')
               AND (g.payment_expires_at IS NULL OR g.payment_expires_at >= ?
                    OR EXISTS (SELECT 1 FROM payment_receipts fresh
                                WHERE fresh.order_group_id = g.id AND fresh.status = 'pending'
                                  AND fresh.created_at > ?))
          ))`
    )
    .bind(decision, reviewerUserId, now, note, receiptId, decision, now, new Date(Date.now() - 48 * 3600_000).toISOString())
    .run();
  if (gate.meta.changes !== 1) return { ok: false, error: decision === 'approved' ? 'order_not_payable' : 'already_reviewed' };

  if (decision === 'approved') {
    await db.batch([
      db
        .prepare(
          `UPDATE store_orders
              SET payment_status = 'paid', paid_at = ?,
                  status = CASE WHEN status = 'pending' THEN 'confirmed' ELSE status END,
                  updated_at = ?
            WHERE order_group_id = ? AND payment_status != 'paid'
              AND deleted_at IS NULL AND status != 'canceled'`
        )
        .bind(now, now, receipt.order_group_id),
      db
        .prepare(
          `UPDATE order_groups SET payment_status = 'paid', payment_expires_at = NULL
            WHERE id = ? AND payment_status IN ('unpaid', 'pending')`
        )
        .bind(receipt.order_group_id),
    ]);
    if (pepper && (receipt.stored_sha256 || receipt.text_tracking_hash || receipt.file_unique_id)) {
      await recordReceiptRiskSignal(db, receipt.order_group_id,
        receipt.stored_sha256 || receipt.text_tracking_hash || receipt.file_unique_id!, pepper).catch(() => undefined);
    }
  } else {
    await db.batch([
      db
        .prepare(
          `UPDATE store_orders SET payment_status = 'unpaid', updated_at = ?
            WHERE order_group_id = ? AND payment_status = 'pending' AND deleted_at IS NULL`
        )
        .bind(now, receipt.order_group_id),
      db
        .prepare(
          `UPDATE order_groups
              SET payment_status = 'unpaid',
                  payment_expires_at = CASE
                    WHEN payment_expires_at IS NOT NULL AND payment_expires_at < ?
                    THEN ? ELSE payment_expires_at END
            WHERE id = ? AND payment_status = 'pending'`
        )
        .bind(now, new Date(Date.now() + 120 * 60_000).toISOString(), receipt.order_group_id),
    ]);
  }

  return {
    ok: true,
    orderGroupId: receipt.order_group_id,
    telegramUserId: receipt.telegram_user_id,
    orderCodes: codes.results.map((r) => r.order_code),
  };
}

/** Atomically claim one digital delivery so duplicate approvals/retries
 * cannot send the file twice. Caller reverts to confirmed on send failure. */
export async function claimDigitalDelivery(db: D1DatabaseLike, orderId: string): Promise<boolean> {
  const r = await db.prepare(
    `UPDATE store_orders SET status = 'delivered', updated_at = ?
      WHERE id = ? AND status != 'delivered' AND status != 'canceled' AND deleted_at IS NULL`
  ).bind(nowUtcIso(), orderId).run();
  return r.meta.changes === 1;
}
export async function revertDigitalDelivery(db: D1DatabaseLike, orderId: string): Promise<void> {
  await db.prepare(
    `UPDATE store_orders SET status = 'confirmed', updated_at = ? WHERE id = ? AND status = 'delivered'`
  ).bind(nowUtcIso(), orderId).run().catch(() => undefined);
}
export async function hasLiveGatewayAttempt(db: D1DatabaseLike, orderGroupId: string): Promise<boolean> {
  const row = await db.prepare(
    `SELECT id FROM payment_attempts WHERE order_group_id = ? AND status = 'pending'
       AND created_at >= datetime('now', '-30 minutes') LIMIT 1`
  ).bind(orderGroupId).first().catch(() => null);
  return Boolean(row);
}
