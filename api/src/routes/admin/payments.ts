import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  readJsonBody,
  requireOwner,
  requirePermission,
  writeAuditLog,
} from '../../security';
import {
  DiscountError,
  getDiscountCodeView,
  listDiscountCodeViews,
  parseDiscountInput,
  type DiscountCodeRow,
  type DiscountListFilter,
} from '../../discounts';
import {
  expireStalePendingOrders,
  getCardPaymentSettings,
  reviewPaymentReceipt,
  sendTelegramFile,
  sendTelegramMessage,
  claimDigitalDelivery,
  revertDigitalDelivery,
} from '../../payments';
import type { AppContext } from '../../types';
import { invalidateBotCaches } from '../telegram/shared';
import { createSupportInvite, listSupportAdmins, parsePermissions, revokeSupportAdmin } from '../telegram/support';
import type { AdminRouter } from './shared';
import { decryptTracking } from '../../textReceipt';
import { encryptPii } from '../../pii';

export function registerAdminPaymentRoutes(router: AdminRouter): void {
  // --- Discount codes (کد تخفیف): shared by site checkout and the bot ---
  // Audit snapshots deliberately exclude the code text itself: the audit log
  // must never become a place where live codes can be harvested from.
  const discountAuditSnapshot = (v: {
    kind: string; value: number; maxDiscountAmount: number | null;
    minOrderAmount: number; startsAt: string | null; endsAt: string | null;
    maxUses: number | null; maxUsesPerUser: number | null; isActive: boolean;
    category: string | null; productId: string | null; occasion: string;
  }) => ({
    kind: v.kind, value: v.value, maxDiscountAmount: v.maxDiscountAmount,
    minOrderAmount: v.minOrderAmount, startsAt: v.startsAt, endsAt: v.endsAt,
    maxUses: v.maxUses, maxUsesPerUser: v.maxUsesPerUser, isActive: v.isActive,
    category: v.category, productId: v.productId, occasion: v.occasion,
  });
  const discountRowSnapshot = (r: DiscountCodeRow) =>
    discountAuditSnapshot({
      kind: r.kind, value: r.value, maxDiscountAmount: r.max_discount_amount,
      minOrderAmount: r.min_order_amount, startsAt: r.starts_at, endsAt: r.ends_at,
      maxUses: r.max_uses, maxUsesPerUser: r.max_uses_per_user,
      isActive: r.is_active === 1, category: r.category, productId: r.product_id,
      occasion: r.occasion,
    });
  const discountErrorResponse = (c: AppContext, err: unknown) => {
    if (err instanceof DiscountError) {
      return c.json({ error: err.code, message: err.message }, err.status as 400);
    }
    throw err;
  };

  router.get('/discount-codes', requirePermission('discounts.manage'), async (c: AppContext) => {
    const rawFilter = c.req.query('filter') ?? 'all';
    const filter: DiscountListFilter = (
      ['all', 'active', 'expired', 'exhausted', 'inactive'] as const
    ).includes(rawFilter as DiscountListFilter)
      ? (rawFilter as DiscountListFilter)
      : 'all';
    return c.json({ codes: await listDiscountCodeViews(c.env.DB, filter) });
  });

  router.post('/discount-codes', requirePermission('discounts.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    try {
      const input = parseDiscountInput(await readJsonBody(c));
      if (input.productId) {
        const product = await c.env.DB.prepare(
          `SELECT id FROM products WHERE id = ? AND deleted_at IS NULL`
        )
          .bind(input.productId)
          .first<{ id: string }>();
        if (!product) {
          return c.json({ error: 'product_not_found', message: 'محصول انتخاب‌شده یافت نشد.' }, 400);
        }
      }
      const taken = await c.env.DB.prepare(`SELECT id FROM discount_codes WHERE code = ?`)
        .bind(input.code)
        .first<{ id: string }>();
      if (taken) {
        return c.json(
          { error: 'code_taken', message: 'این کد تخفیف قبلاً ثبت شده است؛ کد دیگری انتخاب کنید.' },
          409
        );
      }
      const id = newUlid();
      const now = nowUtcIso();
      try {
        await c.env.DB.prepare(
          `INSERT INTO discount_codes
             (id, code, kind, value, max_discount_amount, min_order_amount,
              starts_at, ends_at, max_uses, max_uses_per_user, used_count,
              is_active, category, product_id, occasion, created_by,
              created_at, updated_at, archived_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
          .bind(
            id,
            input.code,
            input.kind,
            input.value,
            input.maxDiscountAmount,
            input.minOrderAmount,
            input.startsAt,
            input.endsAt,
            input.maxUses,
            input.maxUsesPerUser,
            input.isActive ? 1 : 0,
            input.category,
            input.productId,
            input.occasion,
            user.id,
            now,
            now
          )
          .run();
      } catch {
        return c.json(
          { error: 'code_taken', message: 'این کد تخفیف قبلاً ثبت شده است؛ کد دیگری انتخاب کنید.' },
          409
        );
      }
      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'DISCOUNT_CODE_CREATED',
        targetType: 'discount_codes',
        targetId: id,
        metadata: { before: null, after: discountAuditSnapshot(input) },
      });
      return c.json({ code: await getDiscountCodeView(c.env.DB, id) }, 201);
    } catch (err) {
      return discountErrorResponse(c, err);
    }
  });

  router.patch('/discount-codes/:id', requirePermission('discounts.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const existing = await c.env.DB.prepare(`SELECT * FROM discount_codes WHERE id = ?`)
      .bind(id)
      .first<DiscountCodeRow>();
    if (!existing) {
      return c.json({ error: 'not_found', message: 'کد تخفیف یافت نشد.' }, 404);
    }
    if (existing.archived_at) {
      return c.json(
        { error: 'discount_archived', message: 'این کد تخفیف بایگانی شده و قابل ویرایش نیست.' },
        400
      );
    }
    try {
      const input = parseDiscountInput(await readJsonBody(c), existing);
      if (input.productId) {
        const product = await c.env.DB.prepare(
          `SELECT id FROM products WHERE id = ? AND deleted_at IS NULL`
        )
          .bind(input.productId)
          .first<{ id: string }>();
        if (!product) {
          return c.json({ error: 'product_not_found', message: 'محصول انتخاب‌شده یافت نشد.' }, 400);
        }
      }
      if (input.code !== existing.code) {
        const taken = await c.env.DB.prepare(
          `SELECT id FROM discount_codes WHERE code = ? AND id != ?`
        )
          .bind(input.code, id)
          .first<{ id: string }>();
        if (taken) {
          return c.json(
            { error: 'code_taken', message: 'این کد تخفیف قبلاً ثبت شده است؛ کد دیگری انتخاب کنید.' },
            409
          );
        }
      }
      const now = nowUtcIso();
      try {
        await c.env.DB.prepare(
          `UPDATE discount_codes
              SET code = ?, kind = ?, value = ?, max_discount_amount = ?,
                  min_order_amount = ?, starts_at = ?, ends_at = ?,
                  max_uses = ?, max_uses_per_user = ?, is_active = ?,
                  category = ?, product_id = ?, occasion = ?, updated_at = ?
            WHERE id = ? AND archived_at IS NULL`
        )
          .bind(
            input.code,
            input.kind,
            input.value,
            input.maxDiscountAmount,
            input.minOrderAmount,
            input.startsAt,
            input.endsAt,
            input.maxUses,
            input.maxUsesPerUser,
            input.isActive ? 1 : 0,
            input.category,
            input.productId,
            input.occasion,
            now,
            id
          )
          .run();
      } catch {
        return c.json(
          { error: 'code_taken', message: 'این کد تخفیف قبلاً ثبت شده است؛ کد دیگری انتخاب کنید.' },
          409
        );
      }
      // Keep a code already applied to a Telegram cart in sync with renames /
      // deactivation is re-validated at order time either way.
      await c.env.DB.prepare(
        `UPDATE telegram_cart_discounts SET code = ?, updated_at = ? WHERE discount_code_id = ?`
      )
        .bind(input.code, now, id)
        .run();
      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'DISCOUNT_CODE_UPDATED',
        targetType: 'discount_codes',
        targetId: id,
        metadata: { before: discountRowSnapshot(existing), after: discountAuditSnapshot(input) },
      });
      return c.json({ code: await getDiscountCodeView(c.env.DB, id) });
    } catch (err) {
      return discountErrorResponse(c, err);
    }
  });

  router.delete('/discount-codes/:id', requirePermission('discounts.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const existingFull = await c.env.DB.prepare(`SELECT * FROM discount_codes WHERE id = ?`)
      .bind(id)
      .first<DiscountCodeRow>();
    const existing = existingFull;
    if (!existing) {
      return c.json({ error: 'not_found', message: 'کد تخفیف یافت نشد.' }, 404);
    }
    if (!existing.archived_at) {
      const now = nowUtcIso();
      await c.env.DB.batch([
        c.env.DB.prepare(
          `UPDATE discount_codes SET archived_at = ?, is_active = 0, updated_at = ?
            WHERE id = ? AND archived_at IS NULL`
        ).bind(now, now, id),
        c.env.DB.prepare(`DELETE FROM telegram_cart_discounts WHERE discount_code_id = ?`).bind(id),
      ]);
      await writeAuditLog(c, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'DISCOUNT_CODE_ARCHIVED',
        targetType: 'discount_codes',
        targetId: id,
        metadata: { before: discountRowSnapshot(existingFull), after: { archived: true } },
      });
    }
    return c.json({ ok: true });
  });

  // --- Card-to-card payment settings & receipt review (Telegram bot) ---
  router.get('/card-payment-settings', requireOwner(), async (c: AppContext) => {
    const settings = await getCardPaymentSettings(c.env.DB, c.env);
    const isOwner = true;
    return c.json({
      enabled: settings.enabled,
      // Full card number only for the owner; other admins see it masked.
      cardNumber: isOwner
        ? settings.cardNumber
        : settings.cardNumber
          ? `************${settings.cardNumber.slice(-4)}`
          : '',
      cardHolderName: settings.cardHolderName,
      cardBankName: settings.cardBankName,
      expiryMinutes: settings.expiryMinutes,
      telegramAdminChatId: settings.telegramAdminChatId,
    });
  });

  router.put('/card-payment-settings', requireOwner(), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const body = await readJsonBody(c);
    const cardNumber = String(body?.cardNumber ?? '').replace(/\D/g, '');
    const enabled = body?.enabled === true;
    if (enabled && cardNumber.length !== 16) {
      return c.json({ error: 'invalid_card', message: 'شماره کارت باید ۱۶ رقم باشد.' }, 400);
    }
    const previous = await getCardPaymentSettings(c.env.DB, c.env);
    const expiryRaw = Number(body?.expiryMinutes ?? 120);
    const expiryMinutes = Number.isFinite(expiryRaw)
      ? Math.max(5, Math.min(10080, Math.floor(expiryRaw)))
      : 120;
    const cardNumberEnc = await encryptPii(c.env, cardNumber || null).catch(() => null);
    await c.env.DB.prepare(
      `UPDATE site_settings
          SET card_to_card_enabled = ?, card_number = ?, card_number_enc = ?, card_holder_name = ?,
              card_bank_name = ?, payment_expiry_minutes = ?, telegram_admin_chat_id = ?,
              updated_at = ?, updated_by = ?
        WHERE id = 'default'`
    )
      .bind(
        enabled ? 1 : 0,
        cardNumberEnc ? '' : cardNumber,
        cardNumberEnc,
        String(body?.cardHolderName ?? '').trim().slice(0, 100),
        String(body?.cardBankName ?? '').trim().slice(0, 100),
        expiryMinutes,
        String(body?.telegramAdminChatId ?? '').replace(/[^\d-]/g, '').slice(0, 32),
        nowUtcIso(),
        user.id
      )
      .run();
    invalidateBotCaches();
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'CARD_PAYMENT_SETTINGS_UPDATED',
      targetType: 'site_settings',
      targetId: 'default',
      // Never log the full card number.
      metadata: {
        enabled,
        cardLast4: cardNumber.slice(-4),
        previousCardLast4: previous.cardNumber.slice(-4),
        cardHolderChanged: previous.cardHolderName !== String(body?.cardHolderName ?? '').trim(),
        telegramAdminChanged:
          previous.telegramAdminChatId !==
          String(body?.telegramAdminChatId ?? '').replace(/[^\d-]/g, '').slice(0, 32),
        expiryMinutes,
      },
    });
    return c.json({ ok: true });
  });


  // Bot managers (مدیر ربات): owner-only invite/list/revoke. Managers get
  // only tickets/orders/receipts; card settings, stats, broadcast and
  // creating managers stay with the single owner.
  router.get('/telegram-managers', requireOwner(), async (c: AppContext) => {
    const settings = await getCardPaymentSettings(c.env.DB, c.env);
    return c.json({
      ownerTelegramId: settings.telegramAdminChatId,
      managers: (await listSupportAdmins(c)).map((m) => ({
        telegramUserId: m.telegram_user_id,
        permissions: parsePermissions(m.permissions_json),
        isActive: m.is_active === 1,
        createdAt: m.created_at,
        lastActionAt: m.last_action_at,
      })),
    });
  });

  router.post('/telegram-managers/invite', requireOwner(), async (c: AppContext) => {
    const settings = await getCardPaymentSettings(c.env.DB, c.env);
    if (!settings.telegramAdminChatId) {
      return c.json({ error: 'owner_telegram_id_missing', message: 'ابتدا شناسه عددی تلگرام مالک را در همین بخش ذخیره کنید.' }, 409);
    }
    const body = await readJsonBody(c);
    const requested = Array.isArray(body?.permissions) ? body.permissions.map(String) : [];
    const permissions = parsePermissions(JSON.stringify(requested));
    if (!permissions.length) {
      return c.json({ error: 'permissions_required', message: 'دست‌کم یک دسترسی محدود برای مدیر ربات انتخاب کنید.' }, 400);
    }
    const code = await createSupportInvite(c, settings.telegramAdminChatId, permissions);
    return c.json({ code, permissions, expiresInMinutes: 15, instruction: `/join_support ${code}` }, 201);
  });

  router.post('/telegram-managers/revoke', requireOwner(), async (c: AppContext) => {
    const settings = await getCardPaymentSettings(c.env.DB, c.env);
    const body = await readJsonBody(c);
    const target = String(body?.telegramUserId ?? '').replace(/[^\d-]/g, '').slice(0, 32);
    if (!target || target === settings.telegramAdminChatId) {
      return c.json({ error: 'invalid_manager', message: 'مدیر ربات معتبر نیست؛ مالک قابل لغو نیست.' }, 400);
    }
    const done = await revokeSupportAdmin(c, settings.telegramAdminChatId, target);
    return done ? c.json({ ok: true }) : c.json({ error: 'not_found', message: 'مدیر فعال ربات با این شناسه یافت نشد.' }, 404);
  });

  router.get('/payment-receipts', requirePermission('orders.manage'), async (c: AppContext) => {
    await expireStalePendingOrders(c.env.DB).catch(() => undefined);
    const status = c.req.query('status') ?? 'pending';
    const rows = await c.env.DB.prepare(
      `SELECT r.id, r.order_group_id, r.telegram_user_id, r.status, r.receipt_type,
              r.text_tracking_ciphertext, r.text_tracking_masked, r.text_amount_toman,
              r.text_paid_at, r.text_card_last4, r.text_risk_score, r.text_risk_reasons,
              r.reviewed_by, r.reviewed_at, r.review_note, r.created_at,
              g.group_code, g.total_amount, g.customer_name, g.customer_phone,
              (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code
         FROM payment_receipts r
         JOIN order_groups g ON g.id = r.order_group_id
        WHERE (? = 'all' OR r.status = ?)
        ORDER BY r.created_at DESC
        LIMIT 100`
    )
      .bind(status, status)
      .all();
    // Text-claim tracking numbers are decrypted only for this
    // orders.manage queue; ciphertext/hash/file ids never leave server.
    const receipts = await Promise.all((rows.results as Array<Record<string, unknown>>).map(async (r) => {
      const { text_tracking_ciphertext, ...rest } = r;
      return {
        ...rest,
        text_tracking: r.receipt_type === 'text'
          ? await decryptTracking(c.env.SESSION_PEPPER, String(text_tracking_ciphertext ?? ''))
          : null,
      };
    }));
    return c.json({ receipts });
  });

  // Receipt image proxy: Telegram file_ids are only resolvable with the bot
  // token, which stays server-side. Admins view the receipt in the panel.
  router.get('/payment-receipts/:id/image', requirePermission('orders.manage'), async (c: AppContext) => {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!token) {
      return c.json(
        { error: 'bot_token_missing', message: 'برای نمایش تصویر رسید، سکرت توکن ربات باید روی Worker تنظیم شود.' },
        503
      );
    }
    const receipt = await c.env.DB.prepare(
      `SELECT file_id, stored_filename, stored_mime, receipt_type FROM payment_receipts WHERE id = ?`
    )
      .bind(c.req.param('id') ?? '')
      .first<{ file_id: string; stored_filename: string | null; stored_mime: string | null; receipt_type: string | null }>();
    if (!receipt) return c.json({ error: 'not_found' }, 404);
    if (receipt.receipt_type === 'text') return c.json({ error: 'text_receipt_no_image', message: 'رسید متنی عکس ندارد؛ شماره پیگیری را با صورت‌حساب بانک تطبیق دهید.' }, 404);
    // Sanitized server copy first: validated content, metadata stripped,
    // random filename. Legacy receipts fall back to the Telegram proxy.
    if (receipt.stored_filename && ['image/jpeg','image/png','image/webp'].includes(receipt.stored_mime ?? '')) {
      const chunks = await c.env.DB.prepare(
        `SELECT data_b64 FROM payment_receipt_chunks WHERE receipt_id = ? ORDER BY chunk_index`
      ).bind(c.req.param('id') ?? '').all<{ data_b64: string }>();
      if (chunks.results.length) {
        const parts = chunks.results.map((ch) => Uint8Array.from(atob(ch.data_b64), (x) => x.charCodeAt(0)));
        const total = parts.reduce((n, x) => n + x.length, 0);
        const out = new Uint8Array(total); let pos = 0;
        for (const part of parts) { out.set(part, pos); pos += part.length; }
        return new Response(out as BodyInit, { headers: {
          'Content-Type': receipt.stored_mime as string,
          'Content-Disposition': `attachment; filename="${receipt.stored_filename.replace(/[^A-Za-z0-9._-]/g, '')}"`,
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
        } });
      }
    }
    const metaRes = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(receipt.file_id)}`
    );
    const meta = (await metaRes.json().catch(() => null)) as {
      ok?: boolean;
      result?: { file_path?: string };
    } | null;
    const filePath = meta?.result?.file_path;
    if (!meta?.ok || !filePath || !/^[A-Za-z0-9_\-./]+$/.test(filePath) || filePath.includes('..')) {
      return c.json({ error: 'file_unavailable' }, 502);
    }
    const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
    if (!fileRes.ok || !fileRes.body) return c.json({ error: 'file_unavailable' }, 502);
    // Receipts are attacker-supplied files: never serve a scriptable type
    // inline in the site origin.
    const upstreamType = (fileRes.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
    const safeType = ['image/jpeg', 'image/png', 'image/webp'].includes(upstreamType)
      ? upstreamType
      : 'application/octet-stream';
    return new Response(fileRes.body, {
      headers: {
        'Content-Type': safeType,
        'Content-Disposition': `attachment; filename="receipt.${safeType === 'application/pdf' ? 'pdf' : safeType === 'image/png' ? 'png' : safeType === 'image/webp' ? 'webp' : 'jpg'}"`,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  router.post('/payment-receipts/:id/review', requirePermission('orders.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const receiptId = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const decision = body?.decision === 'approved' ? 'approved' : body?.decision === 'rejected' ? 'rejected' : null;
    if (!decision) {
      return c.json({ error: 'invalid_decision', message: 'تصمیم بررسی معتبر نیست.' }, 400);
    }
    const note = String(body?.note ?? '').trim().slice(0, 300);
    const result = await reviewPaymentReceipt(c.env.DB, receiptId, user.id, decision, note, c.env.SESSION_PEPPER);
    if (!result.ok) {
      return c.json(
        { error: result.error, message: result.error === 'already_reviewed' ? 'این رسید قبلاً بررسی شده است.' : 'رسید یافت نشد.' },
        result.error === 'already_reviewed' ? 409 : 404
      );
    }
    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: decision === 'approved' ? 'PAYMENT_RECEIPT_APPROVED' : 'PAYMENT_RECEIPT_REJECTED',
      targetType: 'payment_receipts',
      targetId: receiptId,
      metadata: { orderCodes: result.orderCodes, note },
    });
    // Notify the customer in Telegram (needs bot-token secret; best effort).
    if (result.telegramUserId) {
      const tg = await c.env.DB.prepare(
        `SELECT chat_id FROM telegram_users WHERE telegram_user_id = ?`
      )
        .bind(result.telegramUserId)
        .first<{ chat_id: string }>();
      if (tg?.chat_id) {
        const codes = (result.orderCodes ?? []).join('، ');
        // Digital product delivery on approval (legacy bot parity).
        let digitalDelivered = false;
        if (decision === 'approved' && result.orderGroupId) {
          const digitals = await c.env.DB.prepare(
            `SELECT o.id AS order_id, p.digital_file_id, p.digital_file_type, p.name
               FROM store_orders o JOIN products p ON p.id = o.product_id
              WHERE o.order_group_id = ? AND p.delivery_type = 'digital'
                AND p.digital_file_id IS NOT NULL AND o.deleted_at IS NULL AND o.status != 'canceled'`
          )
            .bind(result.orderGroupId)
            .all<{ order_id: string; digital_file_id: string; digital_file_type: string | null; name: string }>()
            .catch(() => ({ results: [] as { order_id: string; digital_file_id: string; digital_file_type: string | null; name: string }[] }));
          for (const digital of digitals.results) {
            if (!(await claimDigitalDelivery(c.env.DB, digital.order_id))) continue;
            const sent = await sendTelegramFile(
              c.env,
              tg.chat_id,
              digital.digital_file_id,
              digital.digital_file_type,
              `✅ پرداخت سفارش ${codes} تأیید شد. فایل «${digital.name}» تقدیم شما:`
            );
            if (sent) digitalDelivered = true;
            else await revertDigitalDelivery(c.env.DB, digital.order_id);
          }
        }
        if (!digitalDelivered) await sendTelegramMessage(
          c.env,
          tg.chat_id,
          decision === 'approved'
            ? `✅ پرداخت سفارش ${codes} تأیید شد. سفارش شما در حال آماده‌سازی است.`
            : `❌ رسید پرداخت سفارش ${codes} تأیید نشد.${note ? ` دلیل: ${note}` : ''}\nلطفاً رسید معتبر را دوباره در ربات ارسال کنید یا از بخش «سفارش‌های من» پرداخت را ادامه دهید.`
        );
      }
    }
    return c.json({ ok: true, decision });
  });
}
