import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  getPayableGroup,
  sendTelegramMedia,
  sendTelegramMessage,
} from '../../payments';
import {
  checkRateLimit,
  writeAuditLog,
} from '../../security';
import { cartLines } from './cart';
import { provinceKeyboard, createBotOrder } from './checkout';
import {
  mainMenu,
  normalizePhone,
  reply,
  faNum,
  cachedCardSettings,
  PHONE_RE,
  setState,
  removeReplyKeyboard,
} from './shared';
import type { WebhookContext } from './shared';

export async function handleMediaUploads(ctx: WebhookContext): Promise<Response | null> {
  const { c, msg, from, telegramUserId, chatId, state, customerName } = ctx;
  // --- Support ticket (text handled below, media here) ---
  if (state.step === 'awaiting_support' && (msg?.photo || msg?.document)) {
    const sizes = Array.isArray(msg.photo) ? (msg.photo as Array<Record<string, unknown>>) : null;
    const doc = msg.document as Record<string, unknown> | undefined;
    if (doc && !sizes?.length) {
      const mime = String(doc.mime_type ?? '');
      const size = Number(doc.file_size ?? 0);
      if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mime) || (size > 0 && size > 10 * 1024 * 1024)) {
        return reply(c, chatId, 'فقط عکس (JPG/PNG/WebP) یا PDF حداکثر ۱۰ مگابایت برای پشتیبانی قابل قبول است.', mainMenu(c));
      }
    }
    if (!(await checkRateLimit(c, 'support_ticket', telegramUserId, 5, 3600))) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId, 'تعداد تیکت‌های پشتیبانی شما زیاد است؛ کمی بعد دوباره تلاش کنید.', mainMenu(c));
    }
    const file = sizes?.length ? sizes[sizes.length - 1] : doc;
    const ticketCode = `T-${newUlid().slice(-8)}`;
    const ticketNow = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO support_tickets
         (id, ticket_code, telegram_user_id, username, message_type, message_text, file_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    )
      .bind(
        newUlid(), ticketCode, telegramUserId,
        from.username ? String(from.username) : null,
        sizes?.length ? 'photo' : 'document',
        typeof msg.caption === 'string' ? msg.caption.slice(0, 1000) : '',
        file?.file_id ? String(file.file_id) : null,
        ticketNow, ticketNow
      )
      .run();
    await setState(c, telegramUserId, {});
    const card = await cachedCardSettings(c.env.DB);
    if (card.telegramAdminChatId) {
      await sendTelegramMessage(
        c.env,
        card.telegramAdminChatId,
        `تیکت پشتیبانی جدید ${ticketCode} از کاربر ${telegramUserId}`,
        { inline_keyboard: [[{ text: 'مشاهده تیکت‌ها', callback_data: 'adm_tickets' }]] }
      );
    }
    return reply(c, chatId, `پیام شما ثبت شد. کد پیگیری پشتیبانی: ${ticketCode}`, mainMenu(c));
  }


  // --- Card-to-card receipt upload (photo or document) ---
  const photoSizes = Array.isArray(msg?.photo) ? (msg.photo as Array<Record<string, unknown>>) : null;
  const document = msg?.document as Record<string, unknown> | undefined;
  const receiptFile = photoSizes?.length
    ? photoSizes[photoSizes.length - 1]
    : document?.file_id
      ? document
      : null;
  if (receiptFile?.file_id && receiptFile?.file_unique_id) {
    let groupId = state.step === 'awaiting_receipt' ? state.groupId : undefined;
    if (!groupId) {
      const latest = await c.env.DB.prepare(
        `SELECT g.id FROM order_groups g
          WHERE g.payment_status IN ('unpaid', 'pending')
            AND EXISTS (SELECT 1 FROM store_orders o
                         WHERE o.order_group_id = g.id AND o.telegram_user_id = ?
                           AND o.deleted_at IS NULL AND o.status != 'canceled')
          ORDER BY g.created_at DESC LIMIT 1`
      )
        .bind(telegramUserId)
        .first<{ id: string }>();
      groupId = latest?.id;
    }
    if (!groupId) {
      return reply(c, chatId, 'سفارش پرداخت‌نشده‌ای برای ثبت رسید پیدا نشد.', mainMenu(c));
    }
    const owned = await c.env.DB.prepare(
      `SELECT g.total_amount, g.payment_status,
              (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code
         FROM order_groups g
        WHERE g.id = ?
          AND EXISTS (SELECT 1 FROM store_orders o
                       WHERE o.order_group_id = g.id AND o.telegram_user_id = ?
                         AND o.deleted_at IS NULL)`
    )
      .bind(groupId, telegramUserId)
      .first<{ total_amount: number; payment_status: string; order_code: string }>();
    if (!owned || owned.payment_status === 'paid') {
      return reply(c, chatId, 'این سفارش قبلاً پرداخت شده یا یافت نشد.', mainMenu(c));
    }
    const payableReceipt = await getPayableGroup(c.env.DB, groupId);
    if (!payableReceipt?.payable) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId, 'مهلت پرداخت این سفارش گذشته یا سفارش لغو شده است؛ رسید برای آن ثبت نمی‌شود.', mainMenu(c));
    }
    if (document) {
      const mime = String(document.mime_type ?? '');
      const size = Number(document.file_size ?? 0);
      const mimeOk = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mime);
      if (!mimeOk || (size > 0 && size > 10 * 1024 * 1024)) {
        return reply(c, chatId, 'فقط عکس رسید (JPG/PNG/WebP) یا PDF حداکثر ۱۰ مگابایت قابل قبول است.', mainMenu(c));
      }
    }
    const duplicate = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts WHERE file_unique_id = ?`
    )
      .bind(String(receiptFile.file_unique_id))
      .first();
    if (duplicate) {
      return reply(
        c,
        chatId,
        'این رسید قبلاً ثبت شده است و نمی‌توان آن را دوباره ارسال کرد. اگر واریز جدیدی انجام داده‌اید، عکس رسید جدید را بفرستید.',
        mainMenu(c)
      );
    }
    const pendingReceipt = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
    )
      .bind(groupId)
      .first();
    if (pendingReceipt) {
      return reply(c, chatId, 'یک رسید برای این سفارش در انتظار بررسی است؛ نتیجه آن به شما اطلاع داده می‌شود.', mainMenu(c));
    }
    const receiptId = newUlid();
    const receiptNow = nowUtcIso();
    try {
      await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO payment_receipts
           (id, order_group_id, telegram_user_id, file_id, file_unique_id, status,
            receipt_type, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`
      ).bind(
        receiptId, groupId, telegramUserId,
        String(receiptFile.file_id), String(receiptFile.file_unique_id),
        photoSizes?.length ? 'photo' : 'document', receiptNow
      ),
      c.env.DB.prepare(
        `UPDATE order_groups SET payment_status = 'pending' WHERE id = ? AND payment_status = 'unpaid'`
      ).bind(groupId),
        c.env.DB.prepare(
          `UPDATE store_orders SET payment_status = 'pending', updated_at = ?
            WHERE order_group_id = ? AND payment_status = 'unpaid' AND deleted_at IS NULL`
        ).bind(receiptNow, groupId),
      ]);
    } catch {
      // Concurrent duplicate (same file_unique_id): UNIQUE constraint is
      // the real guard; answer as duplicate instead of a 500 that
      // Telegram would retry into the update-dedupe void.
      const dup = await c.env.DB.prepare(
        `SELECT id FROM payment_receipts WHERE file_unique_id = ?`
      )
        .bind(String(receiptFile.file_unique_id))
        .first()
        .catch(() => null);
      if (dup) {
        return reply(
          c,
          chatId,
          'این رسید قبلاً ثبت شده است و نمی‌توان آن را دوباره ارسال کرد. اگر واریز جدیدی انجام داده‌اید، عکس رسید جدید را بفرستید.',
          mainMenu(c)
        );
      }
      throw new Error('receipt_insert_failed');
    }
    await setState(c, telegramUserId, {});
    await writeAuditLog(c, {
      actorRole: 'system',
      action: 'TELEGRAM_RECEIPT_UPLOADED',
      targetType: 'payment_receipts',
      targetId: receiptId,
      metadata: { orderCode: owned.order_code, total: owned.total_amount },
    });
    const card = await cachedCardSettings(c.env.DB);
    if (card.telegramAdminChatId) {
      const adminMarkup = {
        inline_keyboard: [[
          { text: 'تأیید پرداخت', callback_data: `adm_ok:${receiptId}` },
          { text: 'رد رسید', callback_data: `adm_no:${receiptId}` },
        ]],
      };
      const caption = `رسید کارت‌به‌کارت جدید\nسفارش: ${owned.order_code}\nمبلغ: ${faNum(owned.total_amount)} تومان\nقبل از تأیید، مبلغ و شماره کارت مقصد روی رسید را با سفارش تطبیق دهید.`;
      // The admin must SEE the receipt before approving; fall back to a
      // text notice (panel review) if media forwarding fails.
      const forwarded = await sendTelegramMedia(
        c.env,
        card.telegramAdminChatId,
        String(receiptFile.file_id),
        photoSizes?.length ? 'photo' : 'document',
        caption,
        adminMarkup
      );
      if (!forwarded) {
        await sendTelegramMessage(
          c.env,
          card.telegramAdminChatId,
          `${caption}\nرسید در پنل مدیریت سایت قابل مشاهده است.`,
          adminMarkup
        );
      }
    }
    return reply(
      c,
      chatId,
      `رسید شما برای سفارش ${owned.order_code} ثبت شد و در انتظار بررسی است. 🧾\nنتیجه تأیید یا رد پرداخت در همین ربات به شما اطلاع داده می‌شود.`,
      mainMenu(c)
    );
  }


  // --- Shared contact (phone) ---
  const contact = msg?.contact as Record<string, unknown> | undefined;
  if (contact?.phone_number) {
    if (String(contact.user_id ?? '') !== telegramUserId) {
      return reply(c, chatId, 'لطفاً شماره تماس خودتان را با دکمه ارسال شماره به اشتراک بگذارید.');
    }
    const phone = normalizePhone(String(contact.phone_number));
    if (!PHONE_RE.test(phone)) {
      return reply(c, chatId, 'شماره تماس معتبر نیست؛ شماره موبایل ایرانی خود را به اشتراک بگذارید.');
    }
    await c.env.DB.prepare(
      `UPDATE telegram_users SET phone = ?, updated_at = ? WHERE telegram_user_id = ?`
    )
      .bind(phone, nowUtcIso(), telegramUserId)
      .run();
    if (state.step === 'awaiting_contact' && (state.productId || state.mode === 'cart')) {
      const types = state.mode === 'cart'
        ? (await cartLines(c, telegramUserId)).map((l) => l.delivery_type)
        : [await c.env.DB.prepare(`SELECT delivery_type FROM products WHERE id = ?`)
            .bind(state.productId ?? '').first<{ delivery_type: string }>()
            .then((r) => r?.delivery_type ?? 'physical')];
      if (types.length && types.every((t) => t === 'digital')) {
        return createBotOrder(c, chatId, telegramUserId, customerName, phone,
          'تحویل دیجیتال', state);
      }
      if (types.includes('physical')) {
        await setState(c, telegramUserId, { ...state, step: 'awaiting_province' });
        return reply(c, chatId, 'شماره شما ثبت شد. ✅\nاستان تحویل را انتخاب کنید:',
          provinceKeyboard());
      }
      await setState(c, telegramUserId, { ...state, step: 'awaiting_details' });
      return reply(c, chatId,
        'شماره شما ثبت شد. ✅\nجزئیات موردنیاز برای انجام خدمت را بنویسید و بفرستید. برای انصراف /cancel را بزنید.',
        removeReplyKeyboard());
    }
    return reply(c, chatId, 'شماره تماس شما ثبت شد. ✅', mainMenu(c));
  }
  return null;
}
