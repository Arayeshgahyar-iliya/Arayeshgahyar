import { timingSafeEqualStr } from '../../auth';
import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import { expireStalePendingOrders } from '../../payments';
import {
  checkRateLimit,
  cleanupExpiredSecurityData,
  getClientIp,
  readJsonBody,
} from '../../security';
import type { AppContext } from '../../types';
import { maybeSendAppointmentReminders } from './account';
import { channelGate } from './botAdmin';
import { handleCallback } from './callbacks';
import { handleMediaUploads } from './media';
import { errorReply, setState, telegramWebhookSecretToken } from './shared';
import type { BotState, TelegramRouter, WebhookContext } from './shared';
import { handleTextMessage } from './textCommands';

let lastMaintenanceAt = 0;

export function registerTelegramWebhook(router: TelegramRouter): void {
  router.post('/webhook', async (c: AppContext) => {
    const secretHeader = c.req.header('X-Telegram-Bot-Api-Secret-Token') || '';
    // The secret is a full-impersonation key (forge any from.id, incl.
    // admin), so in production require a long random value and throttle
    // failed attempts per IP. The wire value is derived inside the Worker
    // (Telegram restricts secret_token characters).
    const webhookSecret = await telegramWebhookSecretToken(c.env);
    const secretOk =
      webhookSecret.length > 0 && timingSafeEqualStr(secretHeader, webhookSecret);
    if (!secretOk) {
      const failAllowed = await checkRateLimit(c, 'telegram_secret_fail', getClientIp(c), 30, 600);
      return c.json({ error: 'unauthorized' }, failAllowed ? 401 : 429);
    }
    if (c.env.TELEGRAM_ENABLED === 'false') {
      return c.json({ ok: true, ignored: 'telegram_disabled' });
    }

    const [flagRow, integrationRow] = await Promise.all([
      c.env.DB.prepare(`SELECT is_enabled FROM feature_flags WHERE key = 'telegram_bot'`).first<{ is_enabled: number }>(),
      c.env.DB.prepare(`SELECT status FROM integrations WHERE provider = 'telegram_bot'`).first<{ status: string }>(),
    ]);
    if (flagRow?.is_enabled !== 1 || integrationRow?.status !== 'active') {
      return c.json({ ok: true, ignored: 'telegram_bot_disabled' });
    }

    const body = await readJsonBody(c);
    const updateId = body?.update_id !== undefined ? String(body.update_id) : null;
    if (!updateId) return c.json({ error: 'missing_update_id' }, 400);

    // Atomic dedupe: Telegram retries deliveries; a duplicate update must
    // never create a second order or double-decrement stock.
    const inserted = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO telegram_updates (update_id, received_at) VALUES (?, ?)`
    )
      .bind(updateId, nowUtcIso())
      .run();
    if (inserted.meta.changes !== 1) {
      return c.json({ ok: true, duplicate: true });
    }

    // Lazy stock-reservation expiry (no cron), coalesced to once a minute
    // per isolate: under a 100-user burst every webhook must not repeat
    // the same maintenance scans. Timestamp is claimed before awaiting,
    // so concurrent updates share one run.
    if (Date.now() - lastMaintenanceAt > 60_000) {
      lastMaintenanceAt = Date.now();
      await expireStalePendingOrders(c.env.DB).catch(() => undefined);
      await cleanupExpiredSecurityData(c).catch(() => undefined);
    }

    const callback = body?.callback_query as Record<string, unknown> | undefined;
    const msg =
      (body?.message as Record<string, unknown> | undefined) ??
      (callback?.message as Record<string, unknown> | undefined);
    // For callback queries, message.from is the BOT; the acting user is
    // callback.from. Reading message.from first would collapse every
    // button press into the bot's own identity.
    const from =
      (callback?.from as Record<string, unknown> | undefined) ??
      (msg?.from as Record<string, unknown> | undefined);
    const chat = msg?.chat as Record<string, unknown> | undefined;
    if (!from?.id || !chat?.id) return c.json({ ok: true, ignored: 'no_chat' });

    const telegramUserId = String(from.id);
    const chatId = String(chat.id);
    // Store flows expose card numbers, order data and delivery addresses,
    // and proactive delivery uses the stored chat_id. Never operate in
    // group/supergroup/channel chats.
    if (chat.type !== 'private') {
      return c.json({ ok: true, ignored: 'non_private_chat' });
    }
    const now = nowUtcIso();
    const existingTg = await c.env.DB.prepare(
      `SELECT phone, state_json, is_blocked, display_name FROM telegram_users WHERE telegram_user_id = ?`
    )
      .bind(telegramUserId)
      .first<{ phone: string | null; state_json: string; is_blocked: number; display_name: string | null }>();
    // Blocked users get no profile/chat refresh and no processing at all.
    if (existingTg?.is_blocked === 1) return c.json({ ok: true, ignored: 'blocked' });
    await c.env.DB.prepare(
      `INSERT INTO telegram_users (id, telegram_user_id, chat_id, username, first_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(telegram_user_id) DO UPDATE SET
         chat_id = excluded.chat_id,
         username = excluded.username,
         first_name = excluded.first_name,
         updated_at = excluded.updated_at`
    )
      .bind(
        newUlid(), telegramUserId, chatId,
        from.username ? String(from.username).slice(0, 64) : null,
        from.first_name ? String(from.first_name).slice(0, 64) : null,
        now, now
      )
      .run();
    const tgUser = existingTg;

    // Anti-spam: burst + sustained caps per user (100 real users in
    // parallel are unaffected; one flooding account is throttled).
    if (!(await checkRateLimit(c, 'telegram_burst', telegramUserId, 60, 10))
      || !(await checkRateLimit(c, 'telegram', telegramUserId, 90, 60))) {
      return errorReply(c, chatId, 'درخواست شما انجام نشد؛ درخواست‌های زیادی در زمان کوتاه ارسال شده است. کمی صبر کنید و دوباره تلاش کنید.');
    }

    await maybeSendAppointmentReminders(c, telegramUserId).catch(() => undefined);
    const earlyText = typeof msg?.text === 'string' ? msg.text.trim() : '';
    const earlyCommand = earlyText.split(/\s+/)[0]?.split('@')[0]?.toLowerCase() ?? '';
    // Opting out / canceling must always work, even after leaving the channel.
    // A one-time site link deep-link must also land (it expires in 10 min);
    // the gate still applies to every following interaction.
    const isLinkStart =
      earlyCommand === '/start' && (earlyText.split(/\s+/)[1] ?? '').startsWith('link_');
    if (!isLinkStart && !['/stop', '/subscribe', '/cancel', '/forget'].includes(earlyCommand)) {
      const gateReply = await channelGate(c, chatId, telegramUserId, typeof callback?.data === 'string' && callback.data === 'channel_check');
      if (gateReply) return gateReply;
    }

    let state: BotState = {};
    try {
      state = JSON.parse(tgUser?.state_json || '{}') as BotState;
    } catch {
      state = {};
    }
    // Abandoned flows expire: a months-old awaiting_address/receipt state
    // must not turn the next ordinary message into an order or a receipt.
    if (state.step && (!state.at || Date.now() - state.at > 30 * 60_000)) {
      state = {};
      await setState(c, telegramUserId, {});
    }
    const customerName =
      existingTg?.display_name?.trim() ||
      [from.first_name, from.last_name].filter(Boolean).map(String).join(' ').trim() ||
      'کاربر تلگرام';

    const rawText = typeof msg?.text === 'string' ? msg.text : '';
    const rawCaption = typeof msg?.caption === 'string' ? msg.caption : '';
    const rawCb = typeof callback?.data === 'string' ? callback.data : '';
    if (rawText.length > 4000 || rawCaption.length > 1000 || rawCb.length > 128
      || (rawCb && !/^[A-Za-z0-9_:\-\.]+$/.test(rawCb))) {
      return errorReply(c, chatId, 'کاری انجام نشد؛ این پیام یا دکمه معتبر نیست. از منوی ربات دوباره انتخاب کنید.');
    }
    const ctx: WebhookContext = {
      c, callback, msg, from, telegramUserId, chatId, tgUser, state, customerName,
    };
    const callbackReply = await handleCallback(ctx);
    if (callbackReply) return callbackReply;
    const mediaReply = await handleMediaUploads(ctx);
    if (mediaReply) return mediaReply;
    return handleTextMessage(ctx);
  });
}
