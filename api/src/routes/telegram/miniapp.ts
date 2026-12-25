import { timingSafeEqualStr } from '../../auth';
import { newUlid, nowUtcIso } from '../../db/client';
import { checkRateLimit, createUserSession, readJsonBody } from '../../security';
import type { AppContext } from '../../types';
import type { TelegramRouter } from './shared';
import { botRole, listSupportAdmins, supportPermissions } from './support';
import { checkChannelMembership, REQUIRED_CHANNEL_URL } from './botAdmin';
import { cachedCardSettings } from './shared';
import { validateFreeText } from './guard';
import { generateUniqueCode } from '../../codes';
import { sendTelegramMessage } from '../../payments';
import { writeAuditLog } from '../../security';
import { submitTextReceiptClaim } from '../../textReceipt';

const enc = new TextEncoder();
function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

/** Verify Telegram WebApp initData exactly as Telegram documents it. */
export async function verifyMiniAppInitData(initData: string, botToken: string) {
  if (!initData || initData.length > 8192 || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash') ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hash)) return null;
  params.delete('hash');
  const pairs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  if (!pairs.length) return null;
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = await hmac(enc.encode('WebAppData'), botToken);
  const expected = hex(await hmac(secretKey, dataCheckString));
  if (!timingSafeEqualStr(expected, hash.toLowerCase())) return null;
  const authDate = Number(params.get('auth_date') ?? 0);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate > now + 300 || now - authDate > 3600) return null;
  try {
    const user = JSON.parse(params.get('user') ?? '{}') as Record<string, unknown>;
    const id = String(user.id ?? '');
    if (!/^\d{5,20}$/.test(id)) return null;
    return {
      id,
      firstName: String(user.first_name ?? '').slice(0, 80),
      lastName: String(user.last_name ?? '').slice(0, 80),
      username: user.username ? String(user.username).slice(0, 64) : null,
    };
  } catch { return null; }
}

export function registerMiniAppRoutes(router: TelegramRouter) {
  router.post('/miniapp/auth', async (c: AppContext) => {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    if (!token) return c.json({ error: 'telegram_not_configured' }, 503);
    const body = await readJsonBody(c);
    const initData = typeof body?.initData === 'string' ? body.initData : '';
    const tg = await verifyMiniAppInitData(initData, token);
    if (!tg) return c.json({ error: 'invalid_telegram_data' }, 401);
    if (!(await checkRateLimit(c, 'telegram_miniapp_auth', tg.id, 30, 3600))) {
      return c.json({ error: 'rate_limited' }, 429);
    }
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO telegram_users (id, telegram_user_id, chat_id, username, first_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(telegram_user_id) DO UPDATE SET
         username = excluded.username, first_name = excluded.first_name, updated_at = excluded.updated_at`
    ).bind(newUlid(), tg.id, tg.id, tg.username, tg.firstName || null, now, now).run();
    const row = await c.env.DB.prepare(
      `SELECT tu.linked_user_id, tu.is_blocked, u.role, u.totp_enabled, u.otp_2fa_enabled, u.full_name
         FROM telegram_users tu LEFT JOIN users u ON u.id = tu.linked_user_id AND u.deleted_at IS NULL
        WHERE tu.telegram_user_id = ?`
    ).bind(tg.id).first<{ linked_user_id: string | null; is_blocked: number; role: string | null; totp_enabled: number | null; otp_2fa_enabled: number | null; full_name: string | null }>();
    if (row?.is_blocked) return c.json({ error: 'blocked' }, 403);
    // Same mandatory real channel membership as the bot; the mini-app is
    // not a side door around the gate. Owner bypasses inside the check.
    if (body?.channelRecheck === true &&
        !(await checkRateLimit(c, 'telegram_channel_check', tg.id, 5, 60))) {
      return c.json({ error: 'rate_limited', message: 'عضویت شما هنوز بررسی نشد؛ یک دقیقه صبر کنید، عضویت واقعی در کانال را کامل کنید و دوباره بررسی کنید.', channelUrl: REQUIRED_CHANNEL_URL }, 429);
    }
    const membership = await checkChannelMembership(c, tg.id, body?.channelRecheck === true);
    if (membership.state !== 'member') {
      return c.json({
        error: membership.state === 'unavailable' ? 'channel_check_unavailable' : 'channel_required',
        message: membership.state === 'unavailable'
          ? 'بررسی عضویت کانال موقتاً ممکن نیست؛ برای امنیت ورود بسته است. کمی بعد دوباره بررسی کنید.'
          : 'برای استفاده از مینی‌اپ ابتدا در کانال رسمی آرایشگاه‌یار عضو شوید؛ عضویت واقعاً از تلگرام بررسی می‌شود.',
        channelUrl: REQUIRED_CHANNEL_URL,
      }, 403);
    }
    let sessionCreated = false;
    let sessionReason: string | null = null;
    if (row?.linked_user_id && row.role) {
      if (row.role !== 'customer') sessionReason = 'privileged_role';
      else if (row.totp_enabled === 1 || row.otp_2fa_enabled === 1) sessionReason = 'totp_required';
      else {
        await createUserSession(c, { id: row.linked_user_id, role: 'customer' });
        sessionCreated = true;
      }
    }
    const role = await botRole(c, tg.id);
    return c.json({
      ok: true,
      botRole: role,
      supportPermissions: role === 'support' ? await supportPermissions(c, tg.id) : [],
      telegramUser: { firstName: tg.firstName, username: tg.username },
      linked: Boolean(row?.linked_user_id),
      sessionCreated,
      sessionReason,
      siteName: row?.full_name ?? null,
    });
  });

// Mini-app support: same support_tickets queue as the bot. Identity
  // comes only from verified initData; channel membership, blocked
  // state, free-text validation and rate limits match the bot path, so
  // the mini-app is not a side door around any of them. The identical
  // message can create exactly one ticket per hour (shared support_dup
  // bucket with the bot), even under concurrent double-submit.
  router.post('/miniapp/support', async (c: AppContext) => {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    if (!token) return c.json({ error: 'telegram_not_configured' }, 503);
    const body = await readJsonBody(c);
    const tg = await verifyMiniAppInitData(
      typeof body?.initData === 'string' ? body.initData : '', token);
    if (!tg) return c.json({ error: 'invalid_telegram_data', message: 'داده ورود تلگرام معتبر نیست.' }, 401);
    if (!(await checkRateLimit(c, 'telegram_miniapp_support', tg.id, 10, 3600))) {
      return c.json({ error: 'rate_limited', message: 'درخواست‌های زیادی ارسال شده است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }
    const rawMessage = typeof body?.message === 'string' ? body.message
      : typeof body?.text === 'string' ? body.text : '';
    const mv = validateFreeText(rawMessage, 5, 2000, 'پیام پشتیبانی');
    if (!mv.ok) return c.json({ error: 'invalid_message', message: mv.message }, 400);

    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO telegram_users (id, telegram_user_id, chat_id, username, first_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(telegram_user_id) DO UPDATE SET
         username = excluded.username, first_name = excluded.first_name, updated_at = excluded.updated_at`
    ).bind(newUlid(), tg.id, tg.id, tg.username, tg.firstName || null, now, now).run();
    const row = await c.env.DB.prepare(
      `SELECT is_blocked FROM telegram_users WHERE telegram_user_id = ?`
    ).bind(tg.id).first<{ is_blocked: number }>();
    if (row?.is_blocked) return c.json({ error: 'blocked', message: 'حساب شما مسدود است.' }, 403);

    const membership = await checkChannelMembership(c, tg.id);
    if (membership.state !== 'member') {
      return c.json({
        error: membership.state === 'unavailable' ? 'channel_check_unavailable' : 'channel_required',
        message: membership.state === 'unavailable'
          ? 'بررسی عضویت کانال موقتاً ممکن نیست؛ برای امنیت ارسال تیکت بسته است. کمی بعد دوباره تلاش کنید.'
          : 'برای ارسال تیکت ابتدا در کانال رسمی آرایشگاه‌یار عضو شوید؛ عضویت واقعاً از تلگرام بررسی می‌شود.',
        channelUrl: REQUIRED_CHANNEL_URL,
      }, 403);
    }

    if (!(await checkRateLimit(c, 'support_dup', `${tg.id}:${mv.value.slice(0, 120)}`, 1, 3600))) {
      return c.json({ error: 'duplicate_message', message: 'این پیام تکراری است و قبلاً ثبت شده است؛ کد پیگیری همان تیکت را نگه دارید.' }, 409);
    }
    if (!(await checkRateLimit(c, 'support_ticket', tg.id, 5, 3600))) {
      return c.json({ error: 'rate_limited', message: 'تعداد تیکت‌های پشتیبانی شما زیاد است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }

    const ticketCode = await generateUniqueCode(c.env.DB, 'support_tickets.ticket_code', 'T', 1, 8);
    const ticketNow = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO support_tickets
         (id, ticket_code, telegram_user_id, username, message_type, message_text, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'text', ?, 'open', ?, ?)`
    ).bind(newUlid(), ticketCode, tg.id, tg.username, mv.value, ticketNow, ticketNow).run();
    await writeAuditLog(c, { actorRole: 'customer', action: 'TELEGRAM_MINIAPP_SUPPORT_TICKET',
      targetType: 'support_tickets', targetId: ticketCode, metadata: { telegramUserId: tg.id } })
      .catch(() => undefined);

    const card = await cachedCardSettings(c.env.DB, c.env);
    if (card.telegramAdminChatId) {
      await sendTelegramMessage(
        c.env,
        card.telegramAdminChatId,
        `تیکت پشتیبانی جدید ${ticketCode} (مینی‌اپ):\n${mv.value.slice(0, 500)}`,
        { inline_keyboard: [[{ text: '💬 مشاهده تیکت‌ها', style: 'primary', callback_data: 'adm_tickets' }]] }
      ).catch(() => false);
    }
    return c.json({
      ok: true,
      ticketCode,
      message: `✅ پیام پشتیبانی شما ثبت شد. کد پیگیری: ${ticketCode}؛ پاسخ در تلگرام می‌آید.`,
    }, 201);
  });

  // Mini-app text receipt: same claim queue and guards as the bot.
  // Identity only from verified initData + real channel membership;
  // the claim never marks the order paid by itself.
  router.post('/miniapp/text-receipt', async (c: AppContext) => {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    if (!token) return c.json({ error: 'telegram_not_configured' }, 503);
    const body = await readJsonBody(c);
    const tg = await verifyMiniAppInitData(
      typeof body?.initData === 'string' ? body.initData : '', token);
    if (!tg) return c.json({ error: 'invalid_telegram_data', message: 'داده ورود تلگرام معتبر نیست.' }, 401);
    if (!(await checkRateLimit(c, 'telegram_text_receipt', tg.id, 5, 3600))) {
      return c.json({ error: 'rate_limited', message: 'تعداد رسیدهای متنی زیاد است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    }
    const row = await c.env.DB.prepare(
      `SELECT linked_user_id, is_blocked FROM telegram_users WHERE telegram_user_id = ?`
    ).bind(tg.id).first<{ linked_user_id: string | null; is_blocked: number }>();
    if (row?.is_blocked) return c.json({ error: 'blocked', message: 'حساب شما مسدود است.' }, 403);
    const membership = await checkChannelMembership(c, tg.id);
    if (membership.state !== 'member') {
      return c.json({ error: 'channel_required', message: 'برای ثبت رسید ابتدا عضویت کانال رسمی را کامل کنید.', channelUrl: REQUIRED_CHANNEL_URL }, 403);
    }
    const groupId = typeof body?.orderGroupId === 'string' ? body.orderGroupId.slice(0, 64) : '';
    const rawText = typeof body?.text === 'string' ? body.text.slice(0, 600) : '';
    if (!groupId || !rawText) return c.json({ error: 'invalid_input', message: 'سفارش و متن رسید لازم است.' }, 400);
    const card = await cachedCardSettings(c.env.DB, c.env);
    const result = await submitTextReceiptClaim(c.env.DB, c.env.SESSION_PEPPER, {
      groupId, telegramUserId: tg.id, rawText,
      destinationCardLast4: card.cardNumber ? card.cardNumber.slice(-4) : undefined,
      linkedUserId: row?.linked_user_id ?? null,
    });
    if (!result.ok) return c.json({ error: result.duplicate ? 'duplicate' : 'invalid_receipt', message: result.message }, result.duplicate ? 409 : 400);
    await writeAuditLog(c, { actorRole: 'customer', action: 'TEXT_RECEIPT_CLAIM_MINIAPP',
      targetType: 'payment_receipts', targetId: result.receiptId,
      metadata: { orderCode: result.orderCode, riskScore: result.riskScore } }).catch(() => undefined);
    if (card.telegramAdminChatId) {
      await sendTelegramMessage(c.env, card.telegramAdminChatId,
        `🧾 رسید متنی تازه (مینی‌اپ) برای سفارش ${result.orderCode} ثبت شد (پیگیری ${result.maskedTracking}، خطر ${result.riskScore} از ۱۰۰). پرداخت تأیید نشده است؛ با بانک تطبیق دهید.`,
        { inline_keyboard: [[
          { text: '✅ پرداخت را تأیید کن', style: 'success', callback_data: `adm_ok:${result.receiptId}` },
          { text: '⛔ رسید را رد کن', style: 'danger', callback_data: `adm_no:${result.receiptId}` },
        ]] }).catch(() => false);
    }
    return c.json({ ok: true, message: `✅ رسید متنی سفارش ${result.orderCode} برای بررسی ثبت شد؛ پرداخت هنوز تأیید نشده و نتیجه در تلگرام اطلاع داده می‌شود.` }, 201);
  });

  // Owner-only mini-app section. Verified from Telegram initData and the
  // registered owner id; managers/support/customers get 403 and no data.
  router.post('/miniapp/owner', async (c: AppContext) => {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
    if (!token) return c.json({ error: 'telegram_not_configured' }, 503);
    const body = await readJsonBody(c);
    const tg = await verifyMiniAppInitData(typeof body?.initData === 'string' ? body.initData : '', token);
    if (!tg) return c.json({ error: 'invalid_telegram_data' }, 401);
    if ((await botRole(c, tg.id)) !== 'owner') {
      await writeAuditLog(c, { actorRole: 'system', action: 'TELEGRAM_MINIAPP_OWNER_DENIED',
        targetType: 'telegram_users', targetId: tg.id, metadata: {} });
      return c.json({ error: 'owner_only', message: 'این بخش فقط برای مالک ربات است.' }, 403);
    }
    const [users, pendingReceipts, openTickets, paid, support, card] = await Promise.all([
      c.env.DB.prepare(`SELECT COUNT(*) AS n FROM telegram_users`).first<{ n: number }>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS n FROM payment_receipts WHERE status = 'pending'`).first<{ n: number }>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open'`).first<{ n: number }>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(total_amount),0) AS total FROM order_groups WHERE payment_status='paid'`).first<{ n: number; total: number }>(),
      listSupportAdmins(c).catch(() => []),
      cachedCardSettings(c.env.DB, c.env),
    ]);
    await writeAuditLog(c, { actorRole: 'owner', action: 'TELEGRAM_MINIAPP_OWNER_OPENED',
      targetType: 'telegram_users', targetId: tg.id, metadata: {} });
    return c.json({ ok: true, stats: {
      users: users?.n ?? 0, pendingReceipts: pendingReceipts?.n ?? 0,
      openTickets: openTickets?.n ?? 0, paidOrders: paid?.n ?? 0, paidTotal: paid?.total ?? 0,
      activeSupport: support.filter((x) => x.is_active === 1).length,
      cardEnabled: Boolean(card.enabled && card.cardNumber),
      cardLast4: card.cardNumber ? card.cardNumber.slice(-4) : '',
      cardHolderName: card.cardHolderName,
    }});
  });
}
