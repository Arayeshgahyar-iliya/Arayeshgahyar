import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  getPayableGroup,
  hasLiveGatewayAttempt,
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
  confirmationReply,
  errorReply,
  processingNotice,
  faNum,
  cachedCardSettings,
  PHONE_RE,
  setState,
  removeReplyKeyboard,
} from './shared';
import type { WebhookContext } from './shared';
import { generateUniqueCode } from '../../codes';
import { sanitizeReceiptImage, bytesToBase64, MAX_RECEIPT_BYTES, validateFreeText } from './guard';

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
        return errorReply(c, chatId, 'پیام پشتیبانی ثبت نشد؛ فقط عکس (JPG/PNG/WebP) یا PDF حداکثر ۱۰ مگابایت پذیرفته می‌شود.', mainMenu(c));
      }
    }
    if (!(await checkRateLimit(c, 'support_ticket', telegramUserId, 5, 3600))) {
      await setState(c, telegramUserId, {});
      return errorReply(c, chatId, 'پیام پشتیبانی ثبت نشد؛ تعداد تیکت‌های شما زیاد است. کمی بعد دوباره تلاش کنید.', mainMenu(c));
    }
    const file = sizes?.length ? sizes[sizes.length - 1] : doc;
    const ticketCode = await generateUniqueCode(c.env.DB, 'support_tickets.ticket_code', 'T', 1, 8);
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
        typeof msg.caption === 'string' && validateFreeText(msg.caption, 0, 1000, 'توضیح').ok ? msg.caption.slice(0, 1000) : '',
        file?.file_id ? String(file.file_id) : null,
        ticketNow, ticketNow
      )
      .run();
    await setState(c, telegramUserId, {});
    const card = await cachedCardSettings(c.env.DB, c.env);
    if (card.telegramAdminChatId) {
      await sendTelegramMessage(
        c.env,
        card.telegramAdminChatId,
        `تیکت پشتیبانی جدید ${ticketCode} از کاربر ${telegramUserId}`,
        { inline_keyboard: [[{ text: '💬 مشاهده تیکت‌ها', style: 'primary', callback_data: 'adm_tickets' }]] }
      );
    }
    return confirmationReply(c, chatId, `پیام پشتیبانی شما ثبت شد. کد پیگیری: ${ticketCode}؛ پاسخ همین‌جا می‌آید.`, mainMenu(c));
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
    await processingNotice(c, chatId, 'بررسی عکس رسید و ثبت آن برای بررسی پرداخت');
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
      return errorReply(c, chatId, 'رسید ثبت نشد؛ سفارش پرداخت‌نشده‌ای برای این رسید پیدا نشد.', mainMenu(c));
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
      return errorReply(c, chatId, 'رسید ثبت نشد؛ این سفارش قبلاً پرداخت شده یا یافت نشد.', mainMenu(c));
    }
    const payableReceipt = await getPayableGroup(c.env.DB, groupId);
    if (!payableReceipt?.payable) {
      await setState(c, telegramUserId, {});
      return errorReply(c, chatId, 'رسید ثبت نشد؛ مهلت پرداخت این سفارش گذشته یا سفارش لغو شده است.', mainMenu(c));
    }
    // Receipt is an image only: genuine PNG/JPG/WebP, verified by content
    // on the server below. PDF/document/executable/fake files are rejected.
    if (document) {
      const mime = String(document.mime_type ?? '');
      const size = Number(document.file_size ?? 0);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime) || size <= 0 || size > MAX_RECEIPT_BYTES) {
        return errorReply(c, chatId, 'رسید ثبت نشد؛ فقط عکس واقعی رسید با قالب JPG یا PNG یا WebP و حداکثر ۵ مگابایت پذیرفته می‌شود، نه PDF یا فایل دیگر.', mainMenu(c));
      }
    }
    if (!(await checkRateLimit(c, 'telegram_receipt', telegramUserId, 5, 3600))) {
      return errorReply(c, chatId, 'رسید ثبت نشد؛ تعداد رسیدهای ارسالی زیاد است. کمی بعد دوباره تلاش کنید.', mainMenu(c));
    }
    // Open the real file on the server, validate content, strip metadata,
    // rename randomly. Fail closed: no token / download / bad content.
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
    let sanitized: ReturnType<typeof sanitizeReceiptImage> = null;
    if (token) {
      try {
        const metaRes = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(String(receiptFile.file_id))}`);
        const meta = (await metaRes.json().catch(() => null)) as { ok?: boolean; result?: { file_path?: string; file_size?: number } } | null;
        const fp = meta?.result?.file_path;
        if (meta?.ok && fp && /^[A-Za-z0-9_\-./]+$/.test(fp) && !fp.includes('..')
          && Number(meta.result?.file_size ?? 0) <= MAX_RECEIPT_BYTES) {
          const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${fp}`);
          if (fileRes.ok) {
            const buf = new Uint8Array(await fileRes.arrayBuffer());
            sanitized = sanitizeReceiptImage(buf);
          }
        }
      } catch { sanitized = null; }
    }
    if (!sanitized) {
      return errorReply(c, chatId, 'رسید ثبت نشد؛ این فایل عکس واقعی رسید (JPG/PNG/WebP) نیست یا قابل بررسی نبود. عکس رسید را دوباره به‌صورت عکس بفرستید.', mainMenu(c));
    }
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', sanitized.bytes as BufferSource)))
      .map((b) => b.toString(16).padStart(2, '0')).join('');
    // Duplicate protection is by image CONTENT (sanitized sha256), not
    // just Telegram's file id: the same receipt photo re-uploaded as a
    // new file, or sent for another order/by another user, is blocked
    // while a pending/approved claim exists. A REJECTED receipt does
    // not block a legitimate new attempt with the same image.
    const duplicate = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts
        WHERE status IN ('pending', 'approved')
          AND (file_unique_id = ? OR stored_sha256 = ?)
        LIMIT 1`
    )
      .bind(String(receiptFile.file_unique_id), sha)
      .first();
    if (duplicate) {
      return errorReply(
        c,
        chatId,
        'رسید تازه ثبت نشد؛ این عکس رسید قبلاً ثبت شده و هر رسید فقط برای یک سفارش قابل استفاده است. اگر واریز تازه‌ای انجام داده‌اید، عکس رسید تازه را بفرستید.',
        mainMenu(c)
      );
    }
    // file_unique_id still has a legacy global UNIQUE: if this exact
    // Telegram file was rejected before, store the new attempt under a
    // suffixed id so the rejection does not block it forever. The
    // sha256 partial unique index (0032) remains the real guard.
    const rejectedSameFile = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts WHERE file_unique_id = ? AND status = 'rejected' LIMIT 1`
    ).bind(String(receiptFile.file_unique_id)).first();
    const storedFileUniqueId = rejectedSameFile
      ? `${String(receiptFile.file_unique_id)}#retry-${newUlid()}`
      : String(receiptFile.file_unique_id);
    const pendingReceipt = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
    )
      .bind(groupId)
      .first();
    if (pendingReceipt) {
      return errorReply(c, chatId, 'رسید تازه ثبت نشد؛ یک رسید برای این سفارش در انتظار بررسی است و نتیجه آن همین‌جا اطلاع داده می‌شود.', mainMenu(c));
    }
    if (await hasLiveGatewayAttempt(c.env.DB, groupId)) {
      return errorReply(c, chatId, 'رسید کارت‌به‌کارت ثبت نشد؛ پرداخت درگاهی این سفارش در حال انجام است. اول نتیجه درگاه مشخص شود.', mainMenu(c));
    }
    const receiptId = newUlid();
    const receiptNow = nowUtcIso();
    try {
      const receiptBatch = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO payment_receipts
           (id, order_group_id, telegram_user_id, file_id, file_unique_id, status,
            receipt_type, created_at, stored_filename, stored_mime, stored_size,
            stored_sha256, image_width, image_height)
         SELECT ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM payment_attempts pa WHERE pa.order_group_id = ? AND pa.status = 'pending' AND pa.created_at >= datetime('now','-30 minutes'))
           AND NOT EXISTS (SELECT 1 FROM payment_receipts pr WHERE pr.order_group_id = ? AND pr.status = 'pending')
           AND NOT EXISTS (SELECT 1 FROM payment_receipts pr2 WHERE pr2.stored_sha256 = ? AND pr2.status IN ('pending', 'approved'))`
      ).bind(
        receiptId, groupId, telegramUserId,
        String(receiptFile.file_id), storedFileUniqueId,
        'photo', receiptNow, sanitized.filename, sanitized.mime,
        sanitized.bytes.length, sha, sanitized.width, sanitized.height, groupId, groupId, sha
      ),
      ...Array.from({ length: Math.ceil(sanitized.bytes.length / (192 * 1024)) }, (_, i) =>
        c.env.DB.prepare(
          `INSERT INTO payment_receipt_chunks (receipt_id, chunk_index, data_b64) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
        ).bind(receiptId, i, bytesToBase64(sanitized.bytes.subarray(i * 192 * 1024, (i + 1) * 192 * 1024)), receiptId)
      ),
      c.env.DB.prepare(
        `UPDATE order_groups SET payment_status = 'pending' WHERE id = ? AND payment_status = 'unpaid' AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
      ).bind(groupId, receiptId),
        c.env.DB.prepare(
          `UPDATE store_orders SET payment_status = 'pending', updated_at = ?
            WHERE order_group_id = ? AND payment_status = 'unpaid' AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
        ).bind(receiptNow, groupId, receiptId),
      ]);
      if (receiptBatch[0].meta.changes !== 1) {
        // Exactly one concurrent claim wins; say which guard stopped us.
        const dupNow = await c.env.DB.prepare(
          `SELECT id FROM payment_receipts
            WHERE stored_sha256 = ? AND status IN ('pending', 'approved') LIMIT 1`
        ).bind(sha).first().catch(() => null);
        if (dupNow) {
          return errorReply(c, chatId, 'رسید تازه ثبت نشد؛ این عکس رسید قبلاً ثبت شده و هر رسید فقط برای یک سفارش قابل استفاده است. اگر واریز تازه‌ای انجام داده‌اید، عکس رسید تازه را بفرستید.', mainMenu(c));
        }
        const pendingNow = await c.env.DB.prepare(
          `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
        ).bind(groupId).first().catch(() => null);
        if (pendingNow) return errorReply(c, chatId, 'رسید تازه ثبت نشد؛ یک رسید برای این سفارش در انتظار بررسی است و نتیجه آن همین‌جا اطلاع داده می‌شود.', mainMenu(c));
        return errorReply(c, chatId, 'رسید ثبت نشد؛ پرداخت دیگری برای این سفارش در حال انجام است و رسید هم‌زمان پذیرفته نمی‌شود.', mainMenu(c));
      }
    } catch {
      // Concurrent duplicate: the stored_sha256 partial UNIQUE index
      // (0032) is the atomic backstop; answer as duplicate instead of a
      // 500 that Telegram would retry into the update-dedupe void.
      const dup = await c.env.DB.prepare(
        `SELECT id FROM payment_receipts
          WHERE status IN ('pending', 'approved')
            AND (file_unique_id = ? OR stored_sha256 = ?)
          LIMIT 1`
      )
        .bind(String(receiptFile.file_unique_id), sha)
        .first()
        .catch(() => null);
      if (dup) {
        return errorReply(
          c,
          chatId,
          'رسید تازه ثبت نشد؛ این عکس رسید قبلاً ثبت شده و هر رسید فقط برای یک سفارش قابل استفاده است. اگر واریز تازه‌ای انجام داده‌اید، عکس رسید تازه را بفرستید.',
          mainMenu(c)
        );
      }
      const pendingNow = await c.env.DB.prepare(
        `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
      ).bind(groupId).first().catch(() => null);
      if (pendingNow) return errorReply(c, chatId, 'رسید تازه ثبت نشد؛ یک رسید برای این سفارش در انتظار بررسی است و نتیجه آن همین‌جا اطلاع داده می‌شود.', mainMenu(c));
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
    const card = await cachedCardSettings(c.env.DB, c.env);
    if (card.telegramAdminChatId) {
      const adminMarkup = {
        inline_keyboard: [[
          { text: '✅ پرداخت را تأیید کن', style: 'success', callback_data: `adm_ok:${receiptId}` },
          { text: '⛔ رسید را رد کن', style: 'danger', callback_data: `adm_no:${receiptId}` },
        ]],
      };
      const caption = `🧾 رسید کارت‌به‌کارت تازه\nسفارش: ${owned.order_code}\nمبلغ: ${faNum(owned.total_amount)} تومان\n⚠️ با «پرداخت را تأیید کن» سفارش پرداخت‌شده ثبت می‌شود؛ با «رسید را رد کن» مشتری باید رسید صحیح بفرستد. پیش از انتخاب، مبلغ و شماره کارت مقصد روی رسید را با سفارش و حساب بانکی تطبیق دهید.`;
      // The admin must SEE the receipt before approving; fall back to a
      // text notice (panel review) if media forwarding fails.
      let forwarded = false;
      try {
        const form = new FormData();
        form.append('chat_id', card.telegramAdminChatId);
        form.append('caption', caption);
        form.append('reply_markup', JSON.stringify(adminMarkup));
        form.append('photo', new Blob([sanitized.bytes as BlobPart], { type: sanitized.mime }), sanitized.filename);
        const up = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
        forwarded = up.ok;
      } catch { forwarded = false; }
      if (!forwarded) forwarded = await sendTelegramMedia(c.env, card.telegramAdminChatId, String(receiptFile.file_id), 'photo', caption, adminMarkup);
      if (!forwarded) {
        await sendTelegramMessage(
          c.env,
          card.telegramAdminChatId,
          `${caption}\nرسید در پنل مدیریت سایت قابل مشاهده است.`,
          adminMarkup
        );
      }
    }
    return confirmationReply(
      c,
      chatId,
      `عکس رسید سفارش ${owned.order_code} ثبت شد؛ پرداخت هنوز تأیید نشده و در انتظار بررسی است.\nنتیجه تأیید یا رد پرداخت همین پایین چت اطلاع داده می‌شود.`,
      mainMenu(c)
    );
  }


  // --- Shared contact (phone) ---
  const contact = msg?.contact as Record<string, unknown> | undefined;
  if (contact?.phone_number) {
    if (String(contact.user_id ?? '') !== telegramUserId) {
      return errorReply(c, chatId, 'شماره تماس ثبت نشد؛ شماره تماس خودتان را با دکمه «ارسال شماره تماس» به اشتراک بگذارید.');
    }
    const phone = normalizePhone(String(contact.phone_number));
    if (!PHONE_RE.test(phone)) {
      return errorReply(c, chatId, 'شماره تماس ثبت نشد؛ شماره موبایل ایرانی معتبر خود را به اشتراک بگذارید.');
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
        return reply(c, chatId, '✅ شماره تماس شما ثبت شد.\nاستان تحویل را انتخاب کنید:',
          provinceKeyboard());
      }
      await setState(c, telegramUserId, { ...state, step: 'awaiting_details' });
      return reply(c, chatId,
        '✅ شماره تماس شما ثبت شد.\nجزئیات موردنیاز برای انجام خدمت را بنویسید و بفرستید.',
        removeReplyKeyboard());
    }
    return confirmationReply(c, chatId, 'شماره تماس شما ثبت شد.', mainMenu(c));
  }
  return null;
}
