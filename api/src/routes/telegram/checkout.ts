import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  createPaymentForOrderGroup,
  isPaymentConfigured,
  sendTelegramMessage,
} from '../../payments';
import { writeAuditLog } from '../../security';
import {
  DiscountError,
  discountAttemptsAllowed,
  recordFailedDiscountAttempt,
  redemptionInsertStatement,
  reserveDiscountUsage,
  rollbackDiscountReservation,
  writeDiscountAudit,
  type DiscountReservation,
} from '../../discounts';
import type { AppContext } from '../../types';
import { generateUniqueCode } from '../../codes';
import {
  checkoutGuardDelete, checkoutGuardInsert, stockAvailableCondition,
} from '../../checkoutGuard';
import { linkedUserId, savedAddresses } from './account';
import { cartLines, getCartDiscount, evaluateCartDiscount } from './cart';
import {
  mainMenu,
  cardPaymentInstructions,
  SHIPPING_FEE_TOMAN,
  STATUS_FA,
  homeRow,
  PAYMENT_FA,
  effectivePrice,
  FREE_SHIPPING_FROM_TOMAN,
  reply,
  confirmationReply,
  errorReply,
  processingNotice,
  faNum,
  cachedCardSettings,
  IRAN_PROVINCES,
  PHONE_RE,
  setState,
} from './shared';
import type { BotState, InlineButton, ProductRow, ReplyMarkup } from './shared';

export async function showMyOrders(
  c: AppContext,
  chatId: string,
  telegramUserId: string,
  callbackQueryId?: string
) {
  const rows = await c.env.DB.prepare(
    `SELECT order_code, order_group_id, product_name, quantity, total_price,
            payment_status, status, created_at
       FROM store_orders
      WHERE telegram_user_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT 8`
  )
    .bind(telegramUserId)
    .all<{
      order_code: string;
      order_group_id: string | null;
      product_name: string;
      quantity: number;
      total_price: number;
      payment_status: string;
      status: string;
      created_at: string;
    }>();
  if (rows.results.length === 0) {
    return reply(c, chatId, 'هنوز سفارشی با این حساب تلگرام ثبت نشده است.', mainMenu(c), callbackQueryId);
  }
  const lines = rows.results.map(
    (o) =>
      `• ${o.order_code} — ${o.product_name} × ${faNum(o.quantity)}\n  مبلغ: ${faNum(o.total_price)} تومان | وضعیت: ${STATUS_FA[o.status] ?? o.status} | پرداخت: ${PAYMENT_FA[o.payment_status] ?? o.payment_status}`
  );
  const buttons: InlineButton[][] = [];
  const card = await cachedCardSettings(c.env.DB, c.env);
  if (card.enabled) {
    for (const o of rows.results) {
      if (o.payment_status !== 'paid' && o.status !== 'canceled' && o.order_group_id) {
        buttons.push([{ text: `پرداخت کارت‌به‌کارت ${o.order_code}`, callback_data: `cardpay:${o.order_group_id}` }]);
      }
    }
  }
  if (isPaymentConfigured(c.env)) {
    for (const o of rows.results) {
      if (o.payment_status !== 'paid' && o.order_group_id) {
        buttons.push([{ text: `پرداخت ${o.order_code}`, callback_data: `pay:${o.order_group_id}` }]);
      }
    }
  }
  const seenGroups = new Set<string>();
  for (const o of rows.results) {
    if (o.order_group_id && !seenGroups.has(o.order_group_id) && seenGroups.size < 4) {
      seenGroups.add(o.order_group_id);
      buttons.push([{ text: `سفارش مجدد ${o.order_code}`, callback_data: `reorder:${o.order_group_id}` }]);
    }
  }
  buttons.push([{ text: 'محصولات', callback_data: 'products' }], homeRow);
  return reply(c, chatId, `آخرین سفارش‌های شما:\n\n${lines.join('\n\n')}`, { inline_keyboard: buttons }, callbackQueryId);
}

/** Province keyboard (31 provinces, 3 per row) for physical delivery. */
export function provinceKeyboard(): ReplyMarkup {
  const rows: InlineButton[][] = [];
  for (let i = 0; i < IRAN_PROVINCES.length; i += 3) {
    rows.push(IRAN_PROVINCES.slice(i, i + 3).map((name, j) => ({
      text: name, callback_data: `prov:${i + j}`,
    })));
  }
  rows.push([{ text: 'انصراف از ثبت سفارش', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
}

export async function startCheckout(
  c: AppContext,
  chatId: string,
  telegramUserId: string,
  productId: string,
  quantity: number,
  callbackQueryId?: string
) {
  const p = await c.env.DB.prepare(
    `SELECT id, name, price, discount_price, stock_qty, delivery_type FROM products
      WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
  )
    .bind(productId)
    .first<{
      id: string; name: string; price: number; discount_price: number | null;
      stock_qty: number; delivery_type: 'physical' | 'digital' | 'service';
    }>();
  if (p && p.delivery_type !== 'physical') quantity = 1;
  if (!p || (p.delivery_type === 'physical' && p.stock_qty < quantity)) {
    return errorReply(c, chatId, 'ثبت سفارش شروع نشد؛ موجودی این محصول برای تعداد انتخابی کافی نیست.', mainMenu(c), callbackQueryId);
  }
  return beginCheckoutFlow(c, chatId, telegramUserId,
    { mode: 'single', productId, quantity },
    [{ name: p.name, quantity, total: effectivePrice(p) * quantity, delivery_type: p.delivery_type }],
    callbackQueryId);
}

export async function beginCheckoutFlow(
  c: AppContext, chatId: string, telegramUserId: string,
  state: BotState,
  items: Array<{ name: string; quantity: number; total: number; delivery_type: string }>,
  callbackQueryId?: string
) {
  state = { ...state, checkoutNonce: state.checkoutNonce ?? newUlid() };
  const subtotal = items.reduce((sum, i) => sum + i.total, 0);
  const hasPhysical = items.some((i) => i.delivery_type === 'physical');
  const hasService = items.some((i) => i.delivery_type === 'service');
  const shipping = !hasPhysical || subtotal >= FREE_SHIPPING_FROM_TOMAN ? 0 : SHIPPING_FEE_TOMAN;
  const discount = state.mode === 'cart'
    ? await evaluateCartDiscount(c, telegramUserId, await cartLines(c, telegramUserId))
    : null;
  const discountAmount = discount && !discount.error ? discount.discountAmount : 0;
  const summary = [
    ...items.map((i) => `• ${i.name} × ${faNum(i.quantity)} — ${faNum(i.total)} تومان`),
    `هزینه ارسال: ${shipping === 0 ? 'رایگان' : `${faNum(shipping)} تومان`}`,
    ...(discount && !discount.error
      ? [`کد تخفیف ${discount.code}${discount.occasion ? ` (${discount.occasion})` : ''}: −${faNum(discountAmount)} تومان`]
      : []),
    ...(discount?.error ? [`️ کد تخفیف ${discount.code}: ${discount.error}`] : []),
    `قابل پرداخت: ${faNum(subtotal + shipping - discountAmount)} تومان`,
  ].join('\n');
  const user = await c.env.DB.prepare(
    `SELECT phone, display_name FROM telegram_users WHERE telegram_user_id = ?`
  ).bind(telegramUserId).first<{ phone: string | null; display_name: string | null }>();
  if (!user?.phone || !PHONE_RE.test(user.phone)) {
    await setState(c, telegramUserId, { ...state, step: 'awaiting_contact' });
    return reply(c, chatId,
      `${summary}\n\nبرای ثبت سفارش، شماره تماس خود را با دکمه زیر به اشتراک بگذارید.`,
      { keyboard: [[{ text: 'ارسال شماره تماس', request_contact: true }]],
        resize_keyboard: true, one_time_keyboard: true },
      callbackQueryId);
  }
  if (!hasPhysical && !hasService) {
    return createBotOrder(c, chatId, telegramUserId, user.display_name ?? '', user.phone,
      'تحویل دیجیتال', state, '', callbackQueryId);
  }
  if (hasPhysical) {
    await setState(c, telegramUserId, { ...state, step: 'awaiting_province' });
    const saved = await savedAddresses(c, telegramUserId);
    if (saved.length) {
      return reply(c, chatId,
        `${summary}\n\nنشانی ذخیره‌شده را انتخاب کنید یا نشانی جدید وارد کنید:`,
        { inline_keyboard: [
          ...saved.map((a) => [{ text: `${a.title} — ${a.address.slice(0, 40)}`,
            callback_data: `addr:${a.id}` }]),
          [{ text: 'نشانی جدید', callback_data: 'newaddr' }],
          [{ text: 'انصراف از ثبت سفارش', callback_data: 'menu' }],
        ] }, callbackQueryId);
    }
    return reply(c, chatId, `${summary}\n\nاستان تحویل را انتخاب کنید:`,
      provinceKeyboard(), callbackQueryId);
  }
  await setState(c, telegramUserId, { ...state, step: 'awaiting_details' });
  return reply(c, chatId,
    `${summary}\n\nجزئیات موردنیاز برای انجام خدمت را بنویسید و بفرستید.`,
    { inline_keyboard: [[{ text: 'انصراف از ثبت سفارش', callback_data: 'menu' }]] }, callbackQueryId);
}

export async function createBotOrder(
  c: AppContext,
  chatId: string,
  telegramUserId: string,
  customerName: string,
  phone: string,
  address: string,
  state: BotState,
  details = '',
  callbackQueryId?: string
) {
  await processingNotice(c, chatId, 'ثبت سفارش و رزرو موجودی', callbackQueryId);
  if (!customerName.trim()) customerName = 'کاربر تلگرام';
  const pendingCount = await c.env.DB.prepare(
    `SELECT COUNT(DISTINCT g.id) AS n FROM order_groups g
      WHERE g.payment_status IN ('unpaid', 'pending')
        AND EXISTS (SELECT 1 FROM store_orders o
                     WHERE o.order_group_id = g.id AND o.telegram_user_id = ?
                       AND o.deleted_at IS NULL AND o.status != 'canceled')`
  ).bind(telegramUserId).first<{ n: number }>();
  if ((pendingCount?.n ?? 0) >= 3) {
    await setState(c, telegramUserId, {});
    return errorReply(c, chatId,
      'سفارش تازه ثبت نشد؛ چند سفارش پرداخت‌نشده دارید. اول از «سفارش‌های من» آن‌ها را پرداخت کنید، سپس سفارش تازه ثبت کنید.',
      mainMenu(c), callbackQueryId);
  }

  // Resolve the item list server-side; prices/stock are never trusted
  // from callback data or conversation state.
  const wanted: Array<{ productId: string; quantity: number }> =
    state.mode === 'cart'
      ? (await cartLines(c, telegramUserId)).map((l) => ({
          productId: l.product_id,
          quantity: l.delivery_type === 'physical' ? l.quantity : 1,
        }))
      : [{ productId: state.productId ?? '', quantity: Math.max(1, Math.min(50, Math.floor(state.quantity ?? 1))) }];
  if (!wanted.length) {
    await setState(c, telegramUserId, {});
    return errorReply(c, chatId, 'سفارش ثبت نشد؛ سبد خرید شما خالی است.', mainMenu(c), callbackQueryId);
  }
  const products: Array<{ p: ProductRow; quantity: number }> = [];
  for (const w of wanted) {
    const p = await c.env.DB.prepare(
      `SELECT id, name, category, price, discount_price, supply_type, commission_rate,
              seller_salon_id, seller_name, description, stock_qty,
              delivery_type, brand, telegram_photo_file_id, digital_file_id, digital_file_type
         FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
    ).bind(w.productId).first<ProductRow>();
    if (!p) {
      await setState(c, telegramUserId, {});
      return errorReply(c, chatId, 'سفارش ثبت نشد؛ یکی از محصولات سبد دیگر در دسترس نیست. آن را از سبد حذف کنید و دوباره تلاش کنید.', mainMenu(c), callbackQueryId);
    }
    products.push({ p, quantity: p.delivery_type === 'physical' ? w.quantity : 1 });
  }

  // Double-click / duplicate-message guard: exactly one request may move
  // this checkout nonce from its waiting state to processing.
  if (state.checkoutNonce) {
    const claim = await c.env.DB.prepare(
      `UPDATE telegram_users SET state_json = ?, updated_at = ?
        WHERE telegram_user_id = ? AND instr(state_json, ?) > 0
          AND instr(state_json, '"step":"processing"') = 0`
    ).bind(JSON.stringify({ ...state, step: 'processing', at: Date.now() }), nowUtcIso(),
      telegramUserId, state.checkoutNonce).run();
    if (claim.meta.changes !== 1) {
      return reply(c, chatId, '⏳ سفارش شما در حال ثبت است؛ دوباره کلیک نکنید تا سفارش تکراری ساخته نشود. نتیجه همین پایین چت می‌آید.', mainMenu(c), callbackQueryId, { fresh: true });
    }
  }
  const now = nowUtcIso();
  // Claim the applied cart code atomically BEFORE touching stock. If it
  // became invalid meanwhile, no order is created at all: the user must
  // remove the code (or fix the cart) and retry — never silently charge
  // the full price.
  let discountReservation: DiscountReservation | null = null;
  if (state.mode === 'cart') {
    const applied = await getCartDiscount(c, telegramUserId);
    if (applied) {
      const attemptIds = [`tg:${telegramUserId}`];
      if (!(await discountAttemptsAllowed(c, attemptIds))) {
        await setState(c, telegramUserId, {});
        return errorReply(c, chatId,
          'سفارش ثبت نشد؛ تلاش‌های ناموفق زیادی برای کد تخفیف ثبت شده است. کمی بعد دوباره تلاش کنید.',
          { inline_keyboard: [
            [{ text: 'حذف کد تخفیف', callback_data: 'discountdel' },
             { text: 'سبد خرید', callback_data: 'cart' }],
            homeRow,
          ] });
      }
      try {
        const linkedId = await linkedUserId(c, telegramUserId);
        discountReservation = await reserveDiscountUsage(c.env.DB, {
          rawCode: applied.code,
          lines: products.map(({ p, quantity }) => ({
            productId: p.id,
            category: p.category,
            lineTotal: effectivePrice(p) * quantity,
          })),
          userKey: linkedId ? `user:${linkedId}` : `tg:${telegramUserId}`,
          userId: linkedId,
          telegramUserId,
          preciseErrors: true,
          risk: {
            pepper: c.env.SESSION_PEPPER,
            phone, telegramUserId, address, recipientName: customerName,
          },
        });
      } catch (err) {
        if (err instanceof DiscountError) {
          await recordFailedDiscountAttempt(c, attemptIds);
          await setState(c, telegramUserId, {});
          return errorReply(c, chatId,
            `سفارش ثبت نشد؛ ${err.message} کد تخفیف را حذف کنید یا سبد را اصلاح کنید و دوباره تلاش کنید.`,
            { inline_keyboard: [
              [{ text: 'حذف کد تخفیف', callback_data: 'discountdel' },
               { text: 'سبد خرید', callback_data: 'cart' }],
              homeRow,
            ] });
        }
        throw err;
      }
    }
  }
  const discountAmount = discountReservation?.discountAmount ?? 0;
  // Stock decrement + order creation commit in ONE batch below
  // (checkoutGuard.ts): no crash window can leak inventory without
  // an order, and no order can exist without its stock claim.
  let subtotal = 0;
  let hasPhysical = false;
  const lines = products.map(({ p, quantity }) => {
    const unitPrice = effectivePrice(p);
    const lineTotal = unitPrice * quantity;
    subtotal += lineTotal;
    if (p.delivery_type === 'physical') hasPhysical = true;
    const commRate = p.supply_type === 'warehouse' ? 0 : p.commission_rate;
    const commAmount = p.supply_type === 'warehouse' ? 0 : Math.round((lineTotal * commRate) / 100);
    return {
      p, quantity, unitPrice, lineTotal, commRate, commAmount,
      platformNet: p.supply_type === 'warehouse' ? lineTotal : commAmount,
      sellerPayout: p.supply_type === 'warehouse' ? 0 : lineTotal - commAmount,
      orderId: newUlid(),
      orderCode: '',
    };
  });
  const shippingFee = !hasPhysical || subtotal >= FREE_SHIPPING_FROM_TOMAN ? 0 : SHIPPING_FEE_TOMAN;
  const total = subtotal + shippingFee - discountAmount;
  const cardSettings = await cachedCardSettings(c.env.DB, c.env);
  const paymentExpiresAt = new Date(Date.now() + cardSettings.expiryMinutes * 60_000).toISOString();
  const groupId = newUlid();
  const groupCode = await generateUniqueCode(c.env.DB, 'order_groups.group_code', 'GRP');
  for (const l of lines) {
    l.orderCode = await generateUniqueCode(c.env.DB, 'store_orders.order_code', 'ORD');
  }
  const linked = await c.env.DB.prepare(
    `SELECT linked_user_id FROM telegram_users WHERE telegram_user_id = ?`
  ).bind(telegramUserId).first<{ linked_user_id: string | null }>();
  const guestSessionId = linked?.linked_user_id ? null : `tg:${telegramUserId}`;

  const stockCond = stockAvailableCondition(
    lines.filter((l) => l.p.delivery_type === 'physical')
      .map((l) => ({ productId: l.p.id, quantity: l.quantity })));
  try {
    const statements = [
      c.env.DB.prepare(
        `INSERT INTO order_groups
           (id, group_code, customer_user_id, guest_session_id, subtotal_amount, shipping_fee,
            discount_amount, total_amount, delivery_method, delivery_address,
            customer_name, customer_phone, payment_status, payment_expires_at, created_at,
            discount_code_id, discount_code_text)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'city_courier', ?, ?, ?, 'unpaid', ?, ?, ?, ?
          WHERE ${stockCond.sql}`
      ).bind(groupId, groupCode, linked?.linked_user_id ?? null, guestSessionId,
        subtotal, shippingFee, discountAmount, total, address, customerName, phone,
        paymentExpiresAt, now,
        discountReservation?.discountCodeId ?? null,
        discountReservation?.code ?? null, ...stockCond.binds),
      // Aborts (rolls back) the whole batch if the group was skipped
      // because stock ran out; deleted again at the end of the batch.
      checkoutGuardInsert(c.env.DB, groupId),
      ...lines.filter((l) => l.p.delivery_type === 'physical').map((l) =>
        c.env.DB.prepare(
          `UPDATE products SET stock_qty = stock_qty - ?, popularity = popularity + 1, updated_at = ?
            WHERE id = ? AND is_active = 1 AND deleted_at IS NULL AND stock_qty >= ?`
        ).bind(l.quantity, now, l.p.id, l.quantity)),
    ];
    for (const l of lines) {
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO store_orders (
             id, order_code, idempotency_key, order_group_id, product_id, product_name,
             customer_user_id, guest_session_id, quantity, unit_price, total_price,
             supply_type, commission_rate, commission_amount, platform_net_share, seller_payout,
             seller_salon_id, seller_name, customer_name, customer_phone, telegram_user_id,
             delivery_address, delivery_method, channel, payment_status, status, fulfillment_stage,
             tracking_note, customer_details, status_history_json, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'city_courier',
                     'telegram_bot', 'unpaid', 'pending', 'pending', ?, ?, ?, ?, ?)`
        ).bind(
          l.orderId, l.orderCode, state.checkoutNonce ? `tgcheckout:${state.checkoutNonce}:${l.p.id}` : `tg:${telegramUserId}:${l.orderId}`, groupId, l.p.id, l.p.name,
          linked?.linked_user_id ?? null, guestSessionId, l.quantity, l.unitPrice, l.lineTotal,
          l.p.supply_type, l.commRate, l.commAmount, l.platformNet, l.sellerPayout,
          l.p.seller_salon_id, l.p.seller_name, customerName, phone, telegramUserId, address,
          l.p.supply_type === 'warehouse'
            ? 'سفارش ربات تلگرام ثبت شد و در انتظار تأیید انبار مرکزی است'
            : `سفارش ربات تلگرام ثبت شد و در انتظار تأیید توسط ${l.p.seller_name} است`,
          details.slice(0, 1000),
          JSON.stringify([{ from: null, to: 'pending', at: now }]), now, now
        ),
        c.env.DB.prepare(
          `INSERT INTO financial_ledger
             (id, entry_type, order_id, salon_id, gross_amount, commission_amount,
              net_platform_amount, seller_payout_amount, status, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?)`
        ).bind(
          newUlid(),
          l.p.supply_type === 'warehouse' ? 'warehouse_sale' : 'partner_commission',
          l.orderId, l.p.seller_salon_id, l.lineTotal, l.commAmount, l.platformNet,
          l.sellerPayout, `ثبت سفارش ربات تلگرام ${l.orderCode}`
        )
      );
    }
    if (discountReservation) {
      statements.push(redemptionInsertStatement(c.env.DB, discountReservation, groupId));
    }
    if (state.mode === 'cart') {
      statements.push(
        c.env.DB.prepare(`DELETE FROM telegram_cart_items WHERE telegram_user_id = ?`)
          .bind(telegramUserId),
        c.env.DB.prepare(`DELETE FROM telegram_cart_discounts WHERE telegram_user_id = ?`)
          .bind(telegramUserId)
      );
    }
    statements.push(checkoutGuardDelete(c.env.DB, groupId));
    await c.env.DB.batch(statements);
  } catch (err) {
    // One transaction: stock/order either all committed or all rolled
    // back. Only the pre-batch discount reservation is handed back.
    if (discountReservation) {
      await rollbackDiscountReservation(c.env.DB, discountReservation);
    }
    await setState(c, telegramUserId, {}).catch(() => undefined);
    for (const l of lines) {
      if (l.p.delivery_type !== 'physical') continue;
      const fresh = await c.env.DB.prepare(
        `SELECT stock_qty, is_active, deleted_at FROM products WHERE id = ?`
      ).bind(l.p.id).first<{ stock_qty: number; is_active: number; deleted_at: string | null }>()
        .catch(() => null);
      if (!fresh || fresh.is_active !== 1 || fresh.deleted_at || fresh.stock_qty < l.quantity) {
        return errorReply(c, chatId, `سفارش ثبت نشد؛ موجودی «${l.p.name}» هم‌اکنون کافی نیست و کاربر دیگری همین لحظه آن را رزرو کرد. مبلغی از شما کم نشد.`, mainMenu(c), callbackQueryId);
      }
    }
    return errorReply(c, chatId, 'سفارش ثبت نشد؛ موجودی کم نشد، کد تخفیف برگردانده شد و مبلغی کم نشد. دوباره تلاش کنید.', mainMenu(c), callbackQueryId);
  }

  await writeAuditLog(c, {
    actorRole: 'system', action: 'TELEGRAM_ORDER_CREATED',
    targetType: 'order_groups', targetId: groupId,
    metadata: { orderCode: lines[0].orderCode, items: lines.length, total },
  });
  if (discountReservation) {
    await writeDiscountAudit(c.env.DB, {
      actorUserId: linked?.linked_user_id ?? null,
      actorRole: 'customer',
      action: 'DISCOUNT_CODE_REDEEMED',
      discountCodeId: discountReservation.discountCodeId,
      metadata: { orderGroupId: groupId, discountAmount, channel: 'telegram_bot' },
    });
  }

  const adminChat = cardSettings.telegramAdminChatId;
  if (adminChat && adminChat !== telegramUserId) {
    await sendTelegramMessage(c.env, adminChat,
      `سفارش جدید ${lines[0].orderCode} — ${faNum(total)} تومان (${faNum(lines.length)} قلم)`,
      { inline_keyboard: [[{ text: '🚚 سفارش‌های در انتظار ارسال', style: 'primary', callback_data: 'adm_orders' }]] }
    ).catch(() => undefined);
  }
  const summary = [
    'سفارش شما ثبت شد.',
    `کد سفارش: ${lines[0].orderCode}`,
    ...lines.map((l) => `• ${l.p.name} × ${faNum(l.quantity)} — ${faNum(l.lineTotal)} تومان`),
    `هزینه ارسال: ${shippingFee === 0 ? 'رایگان' : `${faNum(shippingFee)} تومان`}`,
    ...(discountReservation
      ? [`کد تخفیف ${discountReservation.code}${discountReservation.occasion ? ` (${discountReservation.occasion})` : ''}: −${faNum(discountAmount)} تومان`]
      : []),
    `مبلغ قابل پرداخت: ${faNum(total)} تومان`,
  ].join('\n');

  if (isPaymentConfigured(c.env)) {
    const payment = await createPaymentForOrderGroup(c.env.DB, c.env, groupId, 'telegram_bot');
    if (payment.ok && payment.payUrl) {
      await setState(c, telegramUserId, {});
      return confirmationReply(c, chatId, `${summary}\n\nبرای پرداخت سفارش روی دکمه زیر بزنید:`, {
        inline_keyboard: [
          [{ text: 'پرداخت آنلاین سفارش', url: payment.payUrl }],
          [{ text: 'سفارش‌های من', callback_data: 'myorders' }],
        ],
      });
    }
  }
  const cardText = await cardPaymentInstructions(c, groupId, total, lines[0].orderCode);
  if (cardText) {
    await setState(c, telegramUserId, { step: 'awaiting_receipt', groupId });
    return confirmationReply(c, chatId, `${summary}\n\n${cardText.text}`, cardText.markup);
  }
  await setState(c, telegramUserId, {});
  return confirmationReply(c, chatId,
    `${summary}\n\nپرداخت در این ربات هنوز فعال نیست؛ سفارش ثبت شده است. کد سفارش را نگه دارید و برای هماهنگی پرداخت از بخش «تماس با ما» در سایت اقدام کنید.`,
    mainMenu(c));
}
