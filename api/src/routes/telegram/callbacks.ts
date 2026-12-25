import { timingSafeEqualStr } from '../../auth';
import { syncLinkedFavorites } from '../../favorites';
import { nowUtcIso } from '../../db/client';
import {
  createPaymentForOrderGroup,
  getPayableGroup,
  sendTelegramMessage,
  sendTelegramMessageDetailed,
} from '../../payments';
import { writeAuditLog } from '../../security';
import {
  linkedUserId,
  savedAddresses,
  faDateTime,
  showAppointments,
  showNotifications,
  handleLinkRequestButton,
} from './account';
import { isBotAdmin, ownerPanelMarkup, ownerPanelText, reviewReceipt } from './botAdmin';
import { auditSupportAction, botRole, hasSupportPermission, isBotOwner, mainMenuFor, supportPermissions } from './support';
import {
  cartLines,
  cartTotals,
  clearCartDiscount,
  evaluateCartDiscount,
  showCart,
} from './cart';
import { showProducts, showCategories, showFavorites, showProduct } from './catalog';
import {
  showMyOrders,
  provinceKeyboard,
  startCheckout,
  beginCheckoutFlow,
  createBotOrder,
} from './checkout';
import {
  mainMenu,
  MAIN_MENU_TEXT,
  cardPaymentInstructions,
  listCategories,
  STATUS_FA,
  editTargets,
  homeRow,
  effectivePrice,
  reply,
  confirmationReply,
  errorReply,
  processingNotice,
  progressNotice,
  faNum,
  IRAN_PROVINCES,
  PHONE_RE,
  setState,
} from './shared';
import type { InlineButton, WebhookContext } from './shared';

export async function handleCallback(ctx: WebhookContext): Promise<Response | null> {
  const { c, callback, telegramUserId, chatId, state, customerName } = ctx;
  // --- Inline button callbacks ---
  if (!callback?.data) return null;
  const data = String(callback.data);
  const cbMsg = callback.message as Record<string, unknown> | undefined;
  if (typeof cbMsg?.message_id === 'number' && !cbMsg.photo) {
    editTargets.set(c, { messageId: cbMsg.message_id, consumed: false });
  }
  const callbackId = callback.id ? String(callback.id) : undefined;
  if (data.startsWith('linkreq:') || data.startsWith('linkreq_no:')) {
    const approve = data.startsWith('linkreq:');
    return handleLinkRequestButton(
      c, chatId, telegramUserId,
      data.slice(approve ? 'linkreq:'.length : 'linkreq_no:'.length),
      approve, callbackId
    );
  }
  if (data === 'channel_check') {
    // Reaching here means the webhook gate rechecked real membership.
    return confirmationReply(c, chatId,
      'عضویت شما در کانال رسمی تأیید شد. حالا می‌توانید از ربات استفاده کنید.',
      await mainMenuFor(c, telegramUserId), callbackId);
  }
  if (data === 'products') return showProducts(c, chatId, callbackId);
  if (data.startsWith('products:')) {
    return showProducts(c, chatId, callbackId, Number(data.slice('products:'.length)) || 0);
  }
  if (data === 'guide') {
    return reply(
      c,
      chatId,
      [
        '📖 راهنمای خرید',
        '۱. محصول را انتخاب و به سبد خرید اضافه کنید.',
        '۲. سفارش را ثبت کنید؛ قیمت و موجودی لحظه‌ای سایت اعمال می‌شود.',
        '۳. مبلغ دقیق را کارت‌به‌کارت واریز و عکس رسید را همین‌جا بفرستید.',
        '۴. پس از تأیید پرداخت، سفارش آماده و ارسال می‌شود؛ محصول دیجیتال بلافاصله در همین ربات تحویل داده می‌شود.',
        'موجودی تا پایان مهلت پرداخت رزرو است؛ پس از آن سفارش پرداخت‌نشده لغو می‌شود.',
      ].join('\n'),
      mainMenu(c),
      callbackId
    );
  }
  if (data === 'support') {
    await setState(c, telegramUserId, { step: 'awaiting_support' });
    return reply(
      c,
      chatId,
      '✍️ پیام پشتیبانی خود را همین‌جا بنویسید و بفرستید (متن، عکس یا فایل).',
      { inline_keyboard: [[{ text: '❌ انصراف از پشتیبانی', style: 'danger', callback_data: 'menu' }]] },
      callbackId
    );
  }
  if (data === 'track') {
    await setState(c, telegramUserId, { step: 'awaiting_track' });
    return reply(
      c,
      chatId,
      '📦 کد سفارش را بفرستید تا وضعیت همان سفارش را نشان بدهم.',
      { inline_keyboard: [[{ text: '❌ انصراف از پیگیری سفارش', style: 'danger', callback_data: 'menu' }]] },
      callbackId
    );
  }

  if (data === 'cats') return showCategories(c, chatId, callbackId);
  if (data.startsWith('cat:')) {
    const [, catId, pageRaw] = data.split(':');
    const cats = await listCategories(c);
    const cat = cats.find((x) => x.id === catId);
    if (!cat) return showCategories(c, chatId, callbackId);
    return showProducts(c, chatId, callbackId, Number(pageRaw) || 0,
      { category: cat.name, categoryId: cat.id });
  }
  if (data === 'search') {
    await setState(c, telegramUserId, { step: 'awaiting_search' });
    return reply(c, chatId, '🔍 نام محصول یا برند را بنویسید و بفرستید.',
      { inline_keyboard: [[{ text: '❌ انصراف از جستجو', style: 'danger', callback_data: 'menu' }]] }, callbackId);
  }
  if (data === 'cart') {
    if (state.step === 'awaiting_discount') await setState(c, telegramUserId, {});
    return showCart(c, chatId, telegramUserId, callbackId);
  }
  if (data === 'discount') {
    const lines = await cartLines(c, telegramUserId);
    if (!lines.length) return showCart(c, chatId, telegramUserId, callbackId);
    await setState(c, telegramUserId, { step: 'awaiting_discount' });
    return reply(c, chatId,
      '🎟️ کد تخفیف را بنویسید و بفرستید تا روی سبد خرید اعمال شود.',
      { inline_keyboard: [[{ text: 'سبد خرید', callback_data: 'cart' }], homeRow] },
      callbackId);
  }
  if (data === 'discountdel') {
    await clearCartDiscount(c, telegramUserId);
    if (state.step === 'awaiting_discount') await setState(c, telegramUserId, {});
    return showCart(c, chatId, telegramUserId, callbackId, '✅ کد تخفیف حذف شد؛ مبلغ سبد بدون تخفیف محاسبه می‌شود.');
  }
  if (data === 'favorites') return showFavorites(c, chatId, telegramUserId, callbackId);
  if (data.startsWith('cartadd:') || data.startsWith('cartinc:') ||
      data.startsWith('cartdec:') || data.startsWith('cartdel:')) {
    const [op, productId] = data.split(':');
    const nowIso = nowUtcIso();
    if (op === 'cartdel') {
      await c.env.DB.prepare(
        `DELETE FROM telegram_cart_items WHERE telegram_user_id = ? AND product_id = ?`
      ).bind(telegramUserId, productId).run();
    } else if (op === 'cartdec') {
      const line = await c.env.DB.prepare(
        `SELECT quantity FROM telegram_cart_items WHERE telegram_user_id = ? AND product_id = ?`
      ).bind(telegramUserId, productId).first<{ quantity: number }>();
      if (line && line.quantity > 1) {
        await c.env.DB.prepare(
          `UPDATE telegram_cart_items SET quantity = quantity - 1, updated_at = ?
            WHERE telegram_user_id = ? AND product_id = ? AND quantity > 1`
        ).bind(nowIso, telegramUserId, productId).run();
      } else if (line) {
        await c.env.DB.prepare(
          `DELETE FROM telegram_cart_items WHERE telegram_user_id = ? AND product_id = ?`
        ).bind(telegramUserId, productId).run();
      }
    } else {
      const prod = await c.env.DB.prepare(
        `SELECT stock_qty, delivery_type FROM products
          WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
      ).bind(productId).first<{ stock_qty: number; delivery_type: string }>();
      if (!prod) return errorReply(c, chatId, 'محصول به سبد اضافه نشد؛ این محصول دیگر در دسترس نیست.', mainMenu(c), callbackId);
      const cap = prod.delivery_type === 'physical' ? Math.min(50, prod.stock_qty) : 1;
      if (cap < 1) return errorReply(c, chatId, 'محصول به سبد اضافه نشد؛ موجودی این محصول تمام شده است.', mainMenu(c), callbackId);
      const count = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM telegram_cart_items WHERE telegram_user_id = ?`
      ).bind(telegramUserId).first<{ n: number }>();
      const existing = await c.env.DB.prepare(
        `SELECT quantity FROM telegram_cart_items WHERE telegram_user_id = ? AND product_id = ?`
      ).bind(telegramUserId, productId).first<{ quantity: number }>();
      if (!existing && (count?.n ?? 0) >= 20) {
        return errorReply(c, chatId, 'محصول به سبد اضافه نشد؛ سبد خرید حداکثر ۲۰ محصول متفاوت دارد. اول یک محصول را از سبد حذف کنید.', mainMenu(c), callbackId);
      }
      await c.env.DB.prepare(
        `INSERT INTO telegram_cart_items (telegram_user_id, product_id, quantity, created_at, updated_at)
         VALUES (?, ?, 1, ?, ?)
         ON CONFLICT(telegram_user_id, product_id) DO UPDATE SET
           quantity = MIN(?, quantity + 1), updated_at = excluded.updated_at`
      ).bind(telegramUserId, productId, nowIso, nowIso, cap).run();
    }
    return showCart(c, chatId, telegramUserId, callbackId,
      op === 'cartdel' ? '✅ محصول از سبد خرید حذف شد.'
        : op === 'cartdec' ? '✅ تعداد محصول در سبد کم شد.'
        : '✅ محصول به سبد خرید اضافه شد.');
  }
  if (data === 'cartclear') {
    await c.env.DB.batch([
      c.env.DB.prepare(`DELETE FROM telegram_cart_items WHERE telegram_user_id = ?`)
        .bind(telegramUserId),
      c.env.DB.prepare(`DELETE FROM telegram_cart_discounts WHERE telegram_user_id = ?`)
        .bind(telegramUserId),
    ]);
    return showCart(c, chatId, telegramUserId, callbackId,
      '✅ سبد خرید و کد تخفیف آن حذف شد.');
  }
  if (data === 'checkout') {
    const lines = await cartLines(c, telegramUserId);
    if (!lines.length) return showCart(c, chatId, telegramUserId, callbackId);
    const t = cartTotals(lines);
    if (!t.valid) {
      return errorReply(c, chatId, 'ثبت سفارش شروع نشد؛ موجودی یکی از محصولات سبد کافی نیست. تعداد را کم یا محصول ناموجود را از سبد حذف کنید.',
        { inline_keyboard: [[{ text: 'سبد خرید', callback_data: 'cart' }], homeRow] }, callbackId);
    }
    const appliedDiscount = await evaluateCartDiscount(c, telegramUserId, lines);
    if (appliedDiscount?.error) {
      return errorReply(c, chatId,
        `ثبت سفارش شروع نشد؛ ${appliedDiscount.error} کد تخفیف را حذف کنید یا سبد را اصلاح کنید.`,
        { inline_keyboard: [
          [{ text: 'حذف کد تخفیف', callback_data: 'discountdel' },
           { text: 'سبد خرید', callback_data: 'cart' }],
          homeRow,
        ] }, callbackId);
    }
    return beginCheckoutFlow(c, chatId, telegramUserId, { mode: 'cart' },
      lines.map((l) => ({
        name: l.name,
        quantity: l.delivery_type === 'physical' ? l.quantity : 1,
        total: effectivePrice(l) * (l.delivery_type === 'physical' ? l.quantity : 1),
        delivery_type: l.delivery_type,
      })), callbackId);
  }
  if (data.startsWith('fav:')) {
    const productId = data.slice(4);
    // Union first so a site-side favorite toggles off here instead of
    // being re-added; then mirror the toggle to the linked site
    // account in the same batch. Unlinked bot users: bot table only.
    await syncLinkedFavorites(c.env.DB, { telegramUserId });
    const linkedId = await linkedUserId(c, telegramUserId);
    const existing = await c.env.DB.prepare(
      `SELECT product_id FROM telegram_favorites WHERE telegram_user_id = ? AND product_id = ?`
    ).bind(telegramUserId, productId).first();
    if (existing) {
      const stmts = [c.env.DB.prepare(
        `DELETE FROM telegram_favorites WHERE telegram_user_id = ? AND product_id = ?`
      ).bind(telegramUserId, productId)];
      if (linkedId) stmts.push(c.env.DB.prepare(
        `DELETE FROM user_product_favorites WHERE user_id = ? AND product_id = ?`
      ).bind(linkedId, productId));
      await c.env.DB.batch(stmts).catch(async () => {
        // Favorites migration pending: bot-side toggle must still work.
        await stmts[0].run();
      });
      return confirmationReply(c, chatId, 'محصول از علاقه‌مندی‌ها حذف شد.',
        { inline_keyboard: [[{ text: 'علاقه‌مندی‌ها', callback_data: 'favorites' }], homeRow] }, callbackId);
    }
    const nowFav = nowUtcIso();
    const stmts = [c.env.DB.prepare(
      `INSERT OR IGNORE INTO telegram_favorites (telegram_user_id, product_id, created_at)
       SELECT ?, id, ? FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
    ).bind(telegramUserId, nowFav, productId)];
    if (linkedId) stmts.push(c.env.DB.prepare(
      `INSERT OR IGNORE INTO user_product_favorites (user_id, product_id, created_at)
       SELECT ?, id, ? FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
    ).bind(linkedId, nowFav, productId));
    await c.env.DB.batch(stmts).catch(async () => { await stmts[0].run(); });
    return confirmationReply(c, chatId, 'محصول به علاقه‌مندی‌ها اضافه شد.',
      { inline_keyboard: [[{ text: 'علاقه‌مندی‌ها', callback_data: 'favorites' },
                           { text: 'سبد خرید', callback_data: 'cart' }], homeRow] }, callbackId);
  }
  if (data.startsWith('reorder:')) {
    const groupId = data.slice('reorder:'.length);
    const items = await c.env.DB.prepare(
      `SELECT o.product_id, o.quantity FROM store_orders o
        WHERE o.order_group_id = ? AND o.telegram_user_id = ? AND o.deleted_at IS NULL`
    ).bind(groupId, telegramUserId).all<{ product_id: string; quantity: number }>();
    if (!items.results.length) {
      return errorReply(c, chatId, 'سفارش مجدد ثبت نشد؛ این سفارش یافت نشد.', mainMenu(c), callbackId);
    }
    const nowIso = nowUtcIso();
    let added = 0;
    for (const item of items.results) {
      const prod = await c.env.DB.prepare(
        `SELECT stock_qty, delivery_type FROM products
          WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
      ).bind(item.product_id).first<{ stock_qty: number; delivery_type: string }>();
      if (!prod) continue;
      const cap = prod.delivery_type === 'physical' ? Math.min(50, prod.stock_qty) : 1;
      const qty = Math.min(item.quantity, cap);
      if (qty < 1) continue;
      await c.env.DB.prepare(
        `INSERT INTO telegram_cart_items (telegram_user_id, product_id, quantity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(telegram_user_id, product_id) DO UPDATE SET
           quantity = MIN(?, excluded.quantity), updated_at = excluded.updated_at`
      ).bind(telegramUserId, item.product_id, qty, nowIso, nowIso, cap).run();
      added += 1;
    }
    if (!added) {
      return errorReply(c, chatId, 'سفارش مجدد ثبت نشد؛ محصولات این سفارش در حال حاضر موجود نیستند.', mainMenu(c), callbackId);
    }
    return showCart(c, chatId, telegramUserId, callbackId,
      '✅ محصولات سفارش قبلی به سبد اضافه شد؛ قیمت و موجودی لحظه‌ای در سبد است.');
  }
  if (data.startsWith('prov:')) {
    const province = IRAN_PROVINCES[Number(data.slice(5))];
    if (!province || state.step !== 'awaiting_province') {
      return errorReply(c, chatId, 'استان انتخاب نشد؛ این دکمه دیگر معتبر نیست. ثبت سفارش را از سبد خرید دوباره شروع کنید.', mainMenu(c), callbackId);
    }
    await setState(c, telegramUserId, { ...state, step: 'awaiting_address', province });
    return reply(c, chatId,
      `✅ استان ${province} انتخاب شد.\nحالا نشانی کامل را بنویسید: شهر، محله، خیابان و کد پستی ۱۰ رقمی.`,
      { inline_keyboard: [[{ text: 'انصراف از ثبت سفارش', callback_data: 'menu' }]] }, callbackId);
  }
  if (data === 'profile') {
    const me = await c.env.DB.prepare(
      `SELECT phone, display_name, linked_user_id FROM telegram_users WHERE telegram_user_id = ?`
    ).bind(telegramUserId).first<{ phone: string | null; display_name: string | null; linked_user_id: string | null }>();
    return reply(c, chatId, [
      'حساب شما',
      `نام: ${me?.display_name || customerName}`,
      `شماره تماس: ${me?.phone ?? 'ثبت نشده'}`,
      `اتصال به حساب سایت: ${me?.linked_user_id ? 'متصل ✅' : 'متصل نیست'}`,
      me?.linked_user_id
        ? 'سفارش‌های ربات در حساب سایت شما هم دیده می‌شوند.'
        : 'برای اتصال، در سایت از «حساب من ← رمز و امنیت» کد بگیرید و اینجا وارد کنید.',
    ].join('\n'), {
      inline_keyboard: [
        [{ text: 'ویرایش نام', callback_data: 'rename' }],
        ...(me?.linked_user_id
          ? [[{ text: 'قطع اتصال حساب سایت', callback_data: 'unlink' }]]
          : [[{ text: 'واردکردن کد اتصال', callback_data: 'link' }]]),
        homeRow,
      ],
    }, callbackId);
  }
  if (data === 'rename') {
    await setState(c, telegramUserId, { step: 'awaiting_name' });
    return reply(c, chatId, '✏️ نام و نام خانوادگی تازه را بنویسید و بفرستید؛ نام نمایشی ربات عوض می‌شود.',
      { inline_keyboard: [homeRow] }, callbackId);
  }
  if (data === 'link') {
    await setState(c, telegramUserId, { step: 'awaiting_link' });
    return reply(c, chatId,
      '🔗 کد اتصال ۸ نویسه‌ای سایت را بفرستید؛ کد فقط ۱۰ دقیقه اعتبار دارد و پس از اتصال، سفارش‌ها و نوبت‌های سایت و ربات یکسان می‌شوند.',
      { inline_keyboard: [homeRow] }, callbackId);
  }
  if (data === 'unlink') {
    await c.env.DB.prepare(
      `UPDATE telegram_users SET linked_user_id = NULL, updated_at = ? WHERE telegram_user_id = ?`
    ).bind(nowUtcIso(), telegramUserId).run();
    return confirmationReply(c, chatId,
      'اتصال حساب سایت قطع شد. سفارش‌های قبلی حذف نمی‌شوند؛ برای دیدن نوبت‌ها و سفارش‌های سایت باید دوباره حساب را متصل کنید.',
      mainMenu(c), callbackId);
  }

  if (data === 'appointments') return showAppointments(c, chatId, telegramUserId, callbackId);
  if (data.startsWith('apptmsg:') || data.startsWith('apptrq:')) {
    const reschedule = data.startsWith('apptrq:');
    const apptId = data.split(':')[1];
    const userId = await linkedUserId(c, telegramUserId);
    const appt = userId ? await c.env.DB.prepare(
      `SELECT a.id, a.booking_code, a.barber_name, s.name AS salon_name
         FROM appointments a JOIN salons s ON s.id = a.salon_id
        WHERE a.id = ? AND a.customer_user_id = ? AND a.deleted_at IS NULL
          AND a.status IN ('pending','approved','upcoming')`
    ).bind(apptId, userId).first<{ id: string; booking_code: string; barber_name: string; salon_name: string }>() : null;
    if (!appt) return errorReply(c, chatId, 'پیام برای آرایشگر ثبت نشد؛ این نوبت یافت نشد یا بسته شده است.', mainMenu(c), callbackId);
    await setState(c, telegramUserId, { step: 'awaiting_appt_message', appointmentId: appt.id });
    return reply(c, chatId,
      reschedule
        ? `🔁 آیا می‌خواهی ساعت نوبت ${appt.booking_code} خود را عوض کنی؟\nزمان پیشنهادی تازه را برای ${appt.barber_name} در ${appt.salon_name} بنویس و بفرست. تا وقتی آرایشگر تأیید نکند، ساعت فعلی نوبت عوض نمی‌شود. شماره تماس نفرست؛ پیام داخل همین ربات می‌ماند.`
        : `💬 پیام هماهنگی برای ${appt.barber_name} در ${appt.salon_name} (نوبت ${appt.booking_code}) را بنویس و بفرست. شماره تماس نفرست؛ پیام داخل همین ربات می‌ماند و پاسخ آرایشگر همین‌جا می‌آید.`,
      { inline_keyboard: [[{ text: '🗓️ نوبت‌های من', callback_data: 'appointments' }], homeRow] }, callbackId);
  }
  if (data === 'notifications') return showNotifications(c, chatId, telegramUserId, callbackId);
  if (data.startsWith('apptcancel:') || data.startsWith('apptcancelok:')) {
    const confirm = data.startsWith('apptcancelok:');
    const apptId = data.split(':')[1];
    const userId = await linkedUserId(c, telegramUserId);
    const appt = userId ? await c.env.DB.prepare(
      `SELECT id, booking_code, slot_id, status, status_history_json, start_at
         FROM appointments
        WHERE id = ? AND customer_user_id = ? AND deleted_at IS NULL`
    ).bind(apptId, userId).first<{ id: string; booking_code: string;
      slot_id: string | null; status: string; status_history_json: string; start_at: string }>() : null;
    if (!appt) return errorReply(c, chatId, 'نوبت لغو نشد؛ این نوبت یافت نشد.', mainMenu(c), callbackId);
    if (!['pending', 'approved', 'upcoming'].includes(appt.status)) {
      return errorReply(c, chatId, 'نوبت لغو نشد؛ وضعیت فعلی این نوبت اجازه لغو نمی‌دهد.', mainMenu(c), callbackId);
    }
    if (!confirm) {
      return reply(c, chatId,
        `⚠️ آیا می‌خواهی نوبت ${appt.booking_code} در ${faDateTime(appt.start_at)} را لغو کنی؟\nبا لغو نوبت، این ساعت آزاد می‌شود و برای برگشتن باید نوبت تازه بگیری.`,
        { inline_keyboard: [[
          { text: 'نوبت را لغو کن', callback_data: `apptcancelok:${appt.id}` },
          { text: 'نوبت را نگه دار', callback_data: 'appointments' },
        ]] }, callbackId, { fresh: true });
    }
    let history: unknown[] = [];
    try { history = JSON.parse(appt.status_history_json || '[]') as unknown[]; } catch { history = []; }
    history.push({ status: 'canceled', at: nowUtcIso(), via: 'telegram' });
    const stmts = [
      c.env.DB.prepare(
        `UPDATE appointments SET status = 'canceled', status_history_json = ?, updated_at = ?
          WHERE id = ? AND customer_user_id = ? AND status IN ('pending','approved','upcoming')`
      ).bind(JSON.stringify(history), nowUtcIso(), appt.id, userId),
    ];
    if (appt.slot_id) {
      stmts.push(c.env.DB.prepare(
        `UPDATE time_slots SET status = 'available', updated_at = ?
          WHERE id = ? AND status = 'booked'
            AND EXISTS (SELECT 1 FROM appointments a WHERE a.id = ? AND a.slot_id = time_slots.id AND a.status = 'canceled')`
      ).bind(nowUtcIso(), appt.slot_id, appt.id));
    }
    const results = await c.env.DB.batch(stmts);
    if (results[0].meta.changes !== 1) {
      return errorReply(c, chatId, 'نوبت لغو نشد؛ وضعیت نوبت هم‌زمان تغییر کرده است. نوبت‌های خود را دوباره بررسی کنید.',
        mainMenu(c), callbackId);
    }
    await writeAuditLog(c, {
      actorUserId: userId, actorRole: 'customer', action: 'APPOINTMENT_CANCELED',
      targetType: 'appointments', targetId: appt.id,
      metadata: { bookingCode: appt.booking_code, via: 'telegram' },
    });
    return confirmationReply(c, chatId, `نوبت ${appt.booking_code} لغو شد و ساعت آن آزاد شد.`,
      { inline_keyboard: [[{ text: 'نوبت‌های من', callback_data: 'appointments' }], homeRow] },
      callbackId);
  }
  if (data === 'newaddr') {
    if (state.step !== 'awaiting_province') {
      return errorReply(c, chatId, 'نشانی تازه شروع نشد؛ این دکمه دیگر معتبر نیست. ثبت سفارش را از سبد خرید دوباره شروع کنید.', mainMenu(c), callbackId);
    }
    return reply(c, chatId, '📍 استان تحویل را انتخاب کنید:', provinceKeyboard(), callbackId);
  }
  if (data.startsWith('addr:')) {
    if (state.step !== 'awaiting_province' || !(state.productId || state.mode === 'cart')) {
      return errorReply(c, chatId, 'سفارش ثبت نشد؛ این دکمه نشانی دیگر معتبر نیست. ثبت سفارش را از سبد خرید دوباره شروع کنید.', mainMenu(c), callbackId);
    }
    const saved = await savedAddresses(c, telegramUserId);
    const addr = saved.find((a) => a.id === data.slice(5));
    if (!addr) return errorReply(c, chatId, 'سفارش ثبت نشد؛ این نشانی ذخیره‌شده یافت نشد. نشانی دیگری انتخاب کنید.', mainMenu(c), callbackId);
    const phoneRow = await c.env.DB.prepare(
      `SELECT phone FROM telegram_users WHERE telegram_user_id = ?`
    ).bind(telegramUserId).first<{ phone: string | null }>();
    const phone = PHONE_RE.test(addr.phone) ? addr.phone : (phoneRow?.phone ?? '');
    if (!PHONE_RE.test(phone)) {
      return errorReply(c, chatId, 'سفارش ثبت نشد؛ شماره تماس معتبر برای این نشانی ثبت نشده است.', mainMenu(c), callbackId);
    }
    const fullAddress = [addr.address, addr.postal_code ? `کد پستی ${addr.postal_code}` : '']
      .filter(Boolean).join('، ');
    return createBotOrder(c, chatId, telegramUserId,
      addr.recipient_name || customerName, phone, fullAddress, state, '', callbackId);
  }
  if (data === 'faq') {
    return reply(c, chatId, [
      'پرسش‌های پرتکرار', '',
      '• پرداخت چطور است؟ کارت‌به‌کارت؛ پس از ثبت سفارش شماره کارت و مبلغ دقیق نمایش داده می‌شود و عکس رسید را همین‌جا می‌فرستید.',
      '• هزینه ارسال؟ ۱۵۰٬۰۰۰ تومان و برای خریدهای بالای ۱٬۵۰۰٬۰۰۰ تومان رایگان است. محصول دیجیتال و خدماتی هزینه ارسال ندارد.',
      '• محصول دیجیتال کی می‌رسد؟ بلافاصله پس از تأیید رسید، در همین ربات.',
      '• موجودی رزرو می‌شود؟ بله، تا پایان مهلت پرداخت؛ پس از آن سفارش پرداخت‌نشده لغو و موجودی آزاد می‌شود.',
      '• سفارشم را چطور پیگیری کنم؟ از «سفارش‌های من» یا «پیگیری سفارش» با کد سفارش.',
      '• نوبت‌های سایتم را اینجا می‌بینم؟ بله، بعد از اتصال حساب سایت از بخش «حساب و اتصال سایت».',
      '',
      'پاسخ سؤالتان را پیدا نکردید؟ از «پشتیبانی» پیام بفرستید.',
    ].join('\n'), {
      inline_keyboard: [
        [{ text: 'پشتیبانی', callback_data: 'support' },
         { text: 'راهنمای خرید', callback_data: 'guide' }],
        homeRow,
      ],
    }, callbackId);
  }
  if (data === 'owner_panel' || data.startsWith('owner_')) {
    if (!(await isBotOwner(c, telegramUserId))) {
      await auditSupportAction(c, telegramUserId, 'OWNER_PANEL_DENIED', 'تلاش برای دکمه پنل مالک', { failed: true });
      return reply(c, chatId, '👑 این بخش فقط برای مالک ربات است.', await mainMenuFor(c, telegramUserId), callbackId);
    }
    if (data === 'owner_broadcast') {
      await setState(c, telegramUserId, { step: 'awaiting_broadcast' });
      return reply(c, chatId, '📣 متن پیام همگانی را بفرستید؛ پیش از ارسال، پیش‌نمایش را می‌بینید و خودتان ارسال به کاربران را انتخاب می‌کنید.', undefined, callbackId);
    }
    if (data === 'owner_support') {
      return reply(c, chatId, '🛡️ مدیریت مدیرهای ربات فقط دست مالک است:\n/support_code ساخت کد مدیر ربات\n/support_code receipts ساخت کد با دسترسی رسید\n/support_list فهرست مدیرهای ربات\n/support_revoke شناسه لغو فوری دسترسی', ownerPanelMarkup(), callbackId);
    }
    if (data === 'owner_card') {
      const origin = (c.env.APP_ORIGIN || 'https://arayeshgahyar.ir').replace(/\/$/, '');
      return reply(c, chatId, '💳 تنظیمات کارت و پرداخت فقط در پنل مالک سایت تغییر می‌کند؛ مدیر و پشتیبان به آن دسترسی ندارند.', {
        inline_keyboard: [[{ text: '👑 باز کردن پنل مالک سایت', url: `${origin}/ay-console-9f4k/orders?tab=receipts` }], homeRow],
      }, callbackId);
    }
    await auditSupportAction(c, telegramUserId, 'OWNER_PANEL_OPENED', 'پنل مالک ربات باز شد', { sensitive: true });
    return reply(c, chatId, await ownerPanelText(c), ownerPanelMarkup(), callbackId);
  }
  if (data === 'support_panel') {
    const role = await botRole(c, telegramUserId);
    if (role === 'owner') return reply(c, chatId, await ownerPanelText(c), ownerPanelMarkup(), callbackId);
    const perms = await supportPermissions(c, telegramUserId);
    if (role !== 'support' || !perms.length) {
      return reply(c, chatId, '🛡️ این بخش فقط برای پشتیبان مجاز ربات است.', mainMenu(c), callbackId);
    }
    const buttons = [];
    if (perms.includes('receipts')) buttons.push([{ text: '🧾 صف رسیدهای کارت‌به‌کارت', callback_data: 'adm_receipts' }]);
    if (perms.includes('orders')) buttons.push([{ text: '🚚 سفارش‌های در انتظار ارسال', callback_data: 'adm_orders' }]);
    if (perms.includes('tickets')) buttons.push([{ text: '💬 تیکت‌های باز', callback_data: 'adm_tickets' }]);
    buttons.push(homeRow);
    return reply(c, chatId, `🛡️ پنل پشتیبانی ربات\nدسترسی محدود شما: ${perms.join('، ')}`, { inline_keyboard: buttons }, callbackId);
  }
  if (data.startsWith('adm_ok:') || data.startsWith('adm_no:')) {
    if (!(await hasSupportPermission(c, telegramUserId, 'receipts'))) {
      await auditSupportAction(c, telegramUserId, 'RECEIPT_REVIEW_DENIED',
        'تلاش برای بررسی رسید بدون دسترسی رسیدها', { failed: true });
      return errorReply(c, chatId, data.startsWith('adm_ok:')
        ? 'پرداخت تأیید نشد؛ بررسی رسید برای نقش شما مجاز نیست.'
        : 'رسید رد نشد؛ بررسی رسید برای نقش شما مجاز نیست.',
        await mainMenuFor(c, telegramUserId), callbackId);
    }
    await processingNotice(c, chatId,
      data.startsWith('adm_ok:') ? 'تأیید پرداخت و آماده‌سازی سفارش' : 'رد رسید و اطلاع به مشتری',
      callbackId);
    const result = await reviewReceipt(c, data.slice(7), data.startsWith('adm_ok:'), telegramUserId);
    await auditSupportAction(c, telegramUserId, 'RECEIPT_REVIEW',
      `${data.startsWith('adm_ok:') ? 'تأیید' : 'رد'} رسید: ${result}`, { sensitive: true });
    return /تأیید شد|رد شد/.test(result) && !/نشد/.test(result)
      ? confirmationReply(c, chatId, result, mainMenu(c), callbackId)
      : errorReply(c, chatId, result, mainMenu(c), callbackId);
  }

  if (data.startsWith('adm_') && !data.startsWith('adm_ok:') && !data.startsWith('adm_no:')) {
    const needed = data === 'adm_receipts' ? 'receipts' as const
      : data.startsWith('adm_ticket') || data.startsWith('adm_reply') ||
        data.startsWith('adm_close') ? 'tickets' as const : 'orders' as const;
    if (!(await hasSupportPermission(c, telegramUserId, needed))) {
      await auditSupportAction(c, telegramUserId, 'ADMIN_ACTION_DENIED',
        `تلاش برای عملیات ${data.split(':')[0]} بدون دسترسی`, { failed: true });
      return errorReply(c, chatId, 'کاری انجام نشد؛ این بخش مدیریت برای نقش شما مجاز نیست.',
        await mainMenuFor(c, telegramUserId), callbackId);
    }
    if (data === 'adm_daily') {
      if (!(await isBotOwner(c, telegramUserId))) {
        await auditSupportAction(c, telegramUserId, 'OWNER_STATS_DENIED', 'تلاش برای آمار مالک', { failed: true });
        return reply(c, chatId, '📊 آمار و گزارش فقط دست مالک ربات است.', await mainMenuFor(c, telegramUserId), callbackId);
      }
      const dayStart = new Date();
      dayStart.setUTCHours(0, 0, 0, 0);
      const [orders, paid, receipts, tickets, appts] = await Promise.all([
        c.env.DB.prepare(
          `SELECT COUNT(*) AS n FROM order_groups WHERE created_at >= ?`
        ).bind(dayStart.toISOString()).first<{ n: number }>(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS total
             FROM order_groups WHERE payment_status = 'paid' AND created_at >= ?`
        ).bind(dayStart.toISOString()).first<{ n: number; total: number }>(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS n FROM payment_receipts WHERE status = 'pending'`
        ).first<{ n: number }>(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open'`
        ).first<{ n: number }>(),
        c.env.DB.prepare(
          `SELECT COUNT(*) AS n FROM appointments
            WHERE deleted_at IS NULL AND status IN ('pending','approved','upcoming')
              AND start_at >= ? AND start_at < ?`
        ).bind(dayStart.toISOString(),
          new Date(dayStart.getTime() + 86400_000).toISOString()).first<{ n: number }>(),
      ]);
      return reply(c, chatId, [
        'خلاصه امروز',
        `سفارش‌های ثبت‌شده: ${faNum(orders?.n ?? 0)}`,
        `سفارش‌های پرداخت‌شده: ${faNum(paid?.n ?? 0)} — ${faNum(paid?.total ?? 0)} تومان`,
        `رسیدهای در انتظار بررسی: ${faNum(receipts?.n ?? 0)}`,
        `تیکت‌های باز: ${faNum(tickets?.n ?? 0)}`,
        `نوبت‌های امروز: ${faNum(appts?.n ?? 0)}`,
      ].join('\n'), {
        inline_keyboard: [
          [{ text: 'سفارش‌های در انتظار', callback_data: 'adm_orders' },
           { text: 'تیکت‌های باز', callback_data: 'adm_tickets' }],
          homeRow,
        ],
      }, callbackId);
    }
    if (data === 'adm_receipts') {
      const rows = await c.env.DB.prepare(
        `SELECT r.id, r.created_at, r.receipt_type, r.text_risk_score, r.text_tracking_masked,
                (SELECT order_code FROM store_orders WHERE order_group_id = r.order_group_id LIMIT 1) AS order_code,
                (SELECT total_amount FROM order_groups WHERE id = r.order_group_id) AS total_amount
           FROM payment_receipts r
          WHERE r.status = 'pending'
          ORDER BY r.created_at ASC LIMIT 5`
      ).all<{ id: string; created_at: string; receipt_type: string | null; text_risk_score: number | null; text_tracking_masked: string | null; order_code: string | null; total_amount: number | null }>();
      if (!rows.results.length) {
        return reply(c, chatId, '🧾 رسیدی در صف بررسی نیست.',
          { inline_keyboard: [[{ text: '🚚 سفارش‌های در انتظار ارسال', callback_data: 'adm_orders' }], homeRow] }, callbackId);
      }
      const buttons: InlineButton[][] = [];
      for (const r of rows.results) {
        buttons.push([{ text: `${r.receipt_type === 'text' ? '✍️ رسید متنی' : '🧾 عکس رسید'} ${r.order_code ?? 'سفارش'} — ${faNum(r.total_amount ?? 0)} تومان${r.receipt_type === 'text' ? ` · خطر ${faNum(r.text_risk_score ?? 0)} · پیگیری ${r.text_tracking_masked ?? ''}` : ''}`, callback_data: 'adm_receipts' }]);
        buttons.push([
          { text: 'پرداخت را تأیید کن', callback_data: `adm_ok:${r.id}` },
          { text: 'رسید را رد کن', callback_data: `adm_no:${r.id}` },
        ]);
      }
      buttons.push(homeRow);
      return reply(c, chatId,
        '🧾 صف رسیدهای کارت‌به‌کارت (قدیمی‌ترین اول).\n⚠️ با «پرداخت را تأیید کن» سفارش پرداخت‌شده ثبت و آماده‌سازی شروع می‌شود؛ با «رسید را رد کن» مشتری باید رسید صحیح بفرستد. پیش از انتخاب، شماره پیگیری و مبلغ را با صورت‌حساب بانک تطبیق دهید؛ رسید متنی فقط ادعای پرداخت است.',
        { inline_keyboard: buttons }, callbackId);
    }
    if (data === 'adm_orders') {
      const rows = await c.env.DB.prepare(
        `SELECT id, order_code, product_name, quantity, status, telegram_user_id
           FROM store_orders
          WHERE deleted_at IS NULL AND payment_status = 'paid'
            AND status IN ('pending', 'confirmed', 'shipped')
          ORDER BY created_at DESC LIMIT 10`
      ).all<{ id: string; order_code: string; product_name: string; quantity: number;
              status: string; telegram_user_id: string | null }>();
      if (!rows.results.length) {
        return reply(c, chatId, 'سفارش پرداخت‌شده‌ای در انتظار ارسال نیست.',
          { inline_keyboard: [homeRow] }, callbackId);
      }
      const buttons: InlineButton[][] = rows.results.map((o) => [
        { text: `${o.order_code} — ${o.product_name.slice(0, 20)} (${STATUS_FA[o.status] ?? o.status})`,
          callback_data: 'adm_orders' },
        o.status === 'shipped'
          ? { text: 'ثبت تحویل سفارش', callback_data: `adm_deliver:${o.id}` }
          : { text: 'ثبت ارسال سفارش', callback_data: `adm_ship:${o.id}` },
      ]);
      buttons.push(homeRow);
      return reply(c, chatId, '🚚 سفارش‌های پرداخت‌شده:\nبا «ثبت ارسال سفارش» مشتری از ارسال باخبر می‌شود؛ با «ثبت تحویل سفارش» سفارش تحویل‌شده ثبت می‌شود.', { inline_keyboard: buttons }, callbackId);
    }
    if (data.startsWith('adm_ship:') || data.startsWith('adm_deliver:')) {
      const deliver = data.startsWith('adm_deliver:');
      const orderId = data.split(':')[1];
      const order = await c.env.DB.prepare(
        `SELECT order_code, status, telegram_user_id, status_history_json
           FROM store_orders WHERE id = ? AND deleted_at IS NULL`
      ).bind(orderId).first<{ order_code: string; status: string;
        telegram_user_id: string | null; status_history_json: string }>();
      if (!order) return errorReply(c, chatId, deliver ? 'تحویل سفارش ثبت نشد؛ سفارش یافت نشد.' : 'ارسال سفارش ثبت نشد؛ سفارش یافت نشد.', mainMenu(c), callbackId);
      const allowed = deliver ? ['shipped'] : ['pending', 'confirmed'];
      if (!allowed.includes(order.status)) {
        return errorReply(c, chatId, `${deliver ? 'تحویل' : 'ارسال'} سفارش ${order.order_code} ثبت نشد؛ وضعیت فعلی سفارش اجازه این تغییر را نمی‌دهد.`,
          mainMenu(c), callbackId);
      }
      const next = deliver ? 'delivered' : 'shipped';
      let history: unknown[] = [];
      try { history = JSON.parse(order.status_history_json || '[]') as unknown[]; } catch { history = []; }
      history.push({ from: order.status, to: next, at: nowUtcIso(), via: 'telegram_admin' });
      const upd = await c.env.DB.prepare(
        `UPDATE store_orders SET status = ?, fulfillment_stage = ?, status_history_json = ?,
                updated_at = ?
          WHERE id = ? AND status = ? AND deleted_at IS NULL`
      ).bind(next, next, JSON.stringify(history), nowUtcIso(), orderId, order.status).run();
      if (upd.meta.changes !== 1) {
        return errorReply(c, chatId, `${deliver ? 'تحویل' : 'ارسال'} سفارش ثبت نشد؛ وضعیت سفارش هم‌زمان تغییر کرده است. دوباره بررسی کنید.`,
          mainMenu(c), callbackId);
      }
      await writeAuditLog(c, {
        actorRole: 'system', action: deliver ? 'ORDER_DELIVERED' : 'ORDER_SHIPPED',
        targetType: 'store_orders', targetId: orderId,
        metadata: { orderCode: order.order_code, via: 'telegram', adminTelegramId: telegramUserId },
      });
      await auditSupportAction(c, telegramUserId, deliver ? 'ORDER_DELIVERED' : 'ORDER_SHIPPED',
        `سفارش ${order.order_code} ${deliver ? 'تحویل‌شده' : 'ارسال‌شده'} ثبت شد`, { sensitive: true });
      if (order.telegram_user_id) {
        await sendTelegramMessage(c.env, order.telegram_user_id, deliver
          ? `سفارش ${order.order_code} تحویل داده شد. از خرید شما سپاسگزاریم.`
          : `سفارش ${order.order_code} ارسال شد و در راه است.`);
      }
      return confirmationReply(c, chatId,
        deliver ? `سفارش ${order.order_code} تحویل‌شده ثبت شد. ✅`
                : `سفارش ${order.order_code} ارسال‌شده ثبت شد. 🚚`,
        { inline_keyboard: [[{ text: 'سفارش‌های در انتظار', callback_data: 'adm_orders' }], homeRow] },
        callbackId);
    }
    if (data === 'adm_tickets') {
      const rows = await c.env.DB.prepare(
        `SELECT id, ticket_code, message_text FROM support_tickets
          WHERE status = 'open' ORDER BY created_at DESC LIMIT 10`
      ).all<{ id: string; ticket_code: string; message_text: string }>();
      if (!rows.results.length) {
        return reply(c, chatId, 'تیکت بازی وجود ندارد.', { inline_keyboard: [homeRow] }, callbackId);
      }
      const buttons: InlineButton[][] = rows.results.map((t) => [
        { text: `${t.ticket_code} — ${(t.message_text || 'پیام رسانه‌ای').slice(0, 28)}`,
          callback_data: `adm_ticket:${t.id}` },
      ]);
      buttons.push(homeRow);
      return reply(c, chatId, 'تیکت‌های باز پشتیبانی:', { inline_keyboard: buttons }, callbackId);
    }
    if (data.startsWith('adm_ticket:') || data.startsWith('adm_reply:') ||
        data.startsWith('adm_close:')) {
      const [op, ticketId] = data.split(':');
      const ticket = await c.env.DB.prepare(
        `SELECT id, ticket_code, telegram_user_id, message_text, status, reply_text
           FROM support_tickets WHERE id = ?`
      ).bind(ticketId).first<{ id: string; ticket_code: string; telegram_user_id: string;
        message_text: string; status: string; reply_text: string | null }>();
      if (!ticket) return reply(c, chatId, 'تیکت یافت نشد.', mainMenu(c), callbackId);
      if (op === 'adm_reply') {
        if (ticket.status !== 'open') {
          return reply(c, chatId, 'این تیکت بسته شده است.', mainMenu(c), callbackId);
        }
        await setState(c, telegramUserId, { step: 'awaiting_ticket_reply', ticketId });
        return reply(c, chatId, `💬 پاسخ تیکت ${ticket.ticket_code} را بنویسید و بفرستید؛ پاسخ برای مشتری ارسال می‌شود.`,
          { inline_keyboard: [homeRow] }, callbackId);
      }
      if (op === 'adm_close') {
        const upd = await c.env.DB.prepare(
          `UPDATE support_tickets SET status = 'closed', closed_at = ?, updated_at = ?
            WHERE id = ? AND status = 'open'`
        ).bind(nowUtcIso(), nowUtcIso(), ticketId).run();
        if (upd.meta.changes === 1) {
          await auditSupportAction(c, telegramUserId, 'TICKET_CLOSED',
            `تیکت ${ticket.ticket_code} بسته شد`);
          await sendTelegramMessage(c.env, ticket.telegram_user_id,
            `تیکت پشتیبانی ${ticket.ticket_code} بسته شد. اگر نیاز دیگری دارید، تیکت جدید ثبت کنید.`);
        }
        return confirmationReply(c, chatId, `تیکت ${ticket.ticket_code} بسته شد و مشتری از بسته‌شدن آن باخبر شد.`,
          { inline_keyboard: [[{ text: 'تیکت‌های باز', callback_data: 'adm_tickets' }], homeRow] },
          callbackId);
      }
      return reply(c, chatId, [
        `تیکت ${ticket.ticket_code}`,
        `وضعیت: ${ticket.status === 'open' ? 'باز' : 'بسته'}`,
        '',
        ticket.message_text || '(پیام رسانه‌ای؛ در پنل سایت ببینید)',
        ticket.reply_text ? `\nپاسخ قبلی: ${ticket.reply_text}` : '',
        'با بستن تیکت، مشتری برای ادامه گفتگو باید تیکت تازه ثبت کند.',
      ].filter(Boolean).join('\n'), {
        inline_keyboard: [
          [{ text: 'پاسخ به تیکت', callback_data: `adm_reply:${ticket.id}` },
           { text: 'بستن تیکت', callback_data: `adm_close:${ticket.id}` }],
          [{ text: 'تیکت‌ها', callback_data: 'adm_tickets' }],
          homeRow,
        ],
      }, callbackId);
    }
    return errorReply(c, chatId, 'کاری انجام نشد؛ این دکمه دیگر معتبر نیست. از منوی زیر دوباره انتخاب کنید.', mainMenu(c), callbackId);
  }
  if (data.startsWith('broadcast_confirm')) {
    if (!(await isBotOwner(c, telegramUserId))) {
      await auditSupportAction(c, telegramUserId, 'BROADCAST_DENIED', 'تلاش برای تأیید پیام همگانی بدون نقش مالک', { failed: true });
      return reply(c, chatId, '📣 پیام همگانی فقط دست مالک ربات است.', await mainMenuFor(c, telegramUserId), callbackId);
    }
    const nonce = data.split(':')[1] ?? '';
    const textToSend = state.broadcastText ?? '';
    const expectedNonce = state.broadcastNonce ?? '';
    await setState(c, telegramUserId, {});
    // One-time nonce bound to the preview: an old confirm button from a
    // previous broadcast must not resend (or send a different text).
    if (!textToSend || !expectedNonce || !timingSafeEqualStr(nonce, expectedNonce)) {
      return errorReply(c, chatId, 'پیام همگانی ارسال نشد؛ این دکمه ارسال منقضی شده است. متن پیام را دوباره آماده کنید.', mainMenu(c), callbackId);
    }
    if (!c.env.TELEGRAM_BOT_TOKEN?.trim()) {
      return errorReply(c, chatId, 'پیام همگانی ارسال نشد؛ توکن ربات روی سرور تنظیم نشده است.', mainMenu(c), callbackId);
    }
    // Bounded rotating fan-out: least-recently-broadcast first, so
    // repeated sends reach beyond the first 100 users. Larger lists
    // still need a queue (documented).
    const recipients = await c.env.DB.prepare(
      `SELECT telegram_user_id FROM telegram_users
        WHERE is_blocked = 0 AND broadcast_opt_out = 0
        ORDER BY last_broadcast_at IS NOT NULL, last_broadcast_at ASC, created_at ASC LIMIT 100`
    ).all<{ telegram_user_id: string }>();
    const progressId = await processingNotice(c, chatId,
      `ارسال پیام همگانی برای ${faNum(recipients.results.length)} کاربر`, callbackId);
    let sent = 0;
    let blockedNow = 0;
    let processed = 0;
    for (const r of recipients.results) {
      processed += 1;
      const result = await sendTelegramMessageDetailed(c.env, r.telegram_user_id, textToSend);
      if (result === 'sent') {
        sent += 1;
        await c.env.DB.prepare(
          `UPDATE telegram_users SET last_broadcast_at = ? WHERE telegram_user_id = ?`
        ).bind(nowUtcIso(), r.telegram_user_id).run().catch(() => undefined);
      } else if (result === 'blocked') {
        blockedNow += 1;
        await c.env.DB.prepare(
          `UPDATE telegram_users SET is_blocked = 1, updated_at = ? WHERE telegram_user_id = ?`
        ).bind(nowUtcIso(), r.telegram_user_id).run().catch(() => undefined);
      }
      if (processed % 10 === 0 && processed < recipients.results.length) {
        await progressNotice(c, chatId, progressId, 'ارسال پیام همگانی',
          processed, recipients.results.length);
      }
    }
    await writeAuditLog(c, {
      actorUserId: null,
      actorRole: 'system',
      action: 'TELEGRAM_BROADCAST_SENT',
      targetType: 'telegram_users',
      metadata: { adminTelegramId: telegramUserId, recipients: recipients.results.length, sent, blockedNow },
    });
    return confirmationReply(
      c,
      chatId,
      `پیام همگانی برای ${faNum(sent)} از ${faNum(recipients.results.length)} کاربر ارسال شد.${blockedNow ? ` ${faNum(blockedNow)} کاربر ربات را مسدود کرده بودند.` : ''}${recipients.results.length >= 100 ? ' سقف هر ارسال ۱۰۰ کاربر است.' : ''}`,
      mainMenu(c),
      callbackId
    );
  }
  if (data === 'myorders') return showMyOrders(c, chatId, telegramUserId, callbackId);
  if (data === 'menu') {
    await setState(c, telegramUserId, {});
    return reply(c, chatId, MAIN_MENU_TEXT, await mainMenuFor(c, telegramUserId), callbackId);
  }
  if (data.startsWith('p:')) return showProduct(c, chatId, data.slice(2), callbackId);
  if (data.startsWith('buy:')) {
    const [, productId, qtyRaw] = data.split(':');
    const quantity = Math.max(1, Math.min(50, Math.floor(Number(qtyRaw ?? 1)) || 1));
    return startCheckout(c, chatId, telegramUserId, productId, quantity, callbackId);
  }
  if (data.startsWith('cardpay:')) {
    const groupId = data.slice('cardpay:'.length);
    const group = await c.env.DB.prepare(
      `SELECT g.id, g.total_amount, g.payment_status,
              (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code
         FROM order_groups g
        WHERE g.id = ?
          AND EXISTS (SELECT 1 FROM store_orders o
                       WHERE o.order_group_id = g.id AND o.telegram_user_id = ?
                         AND o.deleted_at IS NULL)`
    )
      .bind(groupId, telegramUserId)
      .first<{ id: string; total_amount: number; payment_status: string; order_code: string }>();
    if (!group) return errorReply(c, chatId, 'پرداخت شروع نشد؛ این سفارش یافت نشد.', mainMenu(c), callbackId);
    if (group.payment_status === 'paid') {
      return confirmationReply(c, chatId, `سفارش ${group.order_code} قبلاً پرداخت شده است؛ پرداخت تازه‌ای لازم نیست.`, mainMenu(c), callbackId);
    }
    const payable = await getPayableGroup(c.env.DB, groupId);
    if (!payable?.payable) {
      return errorReply(c, chatId, 'پرداخت شروع نشد؛ مهلت پرداخت این سفارش گذشته یا سفارش لغو شده است. سفارش تازه ثبت کنید.', mainMenu(c), callbackId);
    }
    const cardText = await cardPaymentInstructions(c, groupId, group.total_amount, group.order_code);
    if (!cardText) return errorReply(c, chatId, 'پرداخت کارت‌به‌کارت شروع نشد؛ این روش پرداخت در حال حاضر فعال نیست.', mainMenu(c), callbackId);
    await setState(c, telegramUserId, { step: 'awaiting_receipt', groupId });
    return reply(c, chatId, cardText.text, cardText.markup, callbackId);
  }
  if (data.startsWith('pay:')) {
    const groupId = data.slice(4);
    const owned = await c.env.DB.prepare(
      `SELECT id FROM store_orders WHERE order_group_id = ? AND telegram_user_id = ? AND deleted_at IS NULL LIMIT 1`
    )
      .bind(groupId, telegramUserId)
      .first();
    if (!owned) return errorReply(c, chatId, 'پرداخت آنلاین شروع نشد؛ این سفارش یافت نشد.', mainMenu(c), callbackId);
    await processingNotice(c, chatId, 'ساخت لینک پرداخت آنلاین سفارش', callbackId);
    const payment = await createPaymentForOrderGroup(c.env.DB, c.env, groupId, 'telegram_bot');
    if (payment.alreadyPaid) return confirmationReply(c, chatId, 'این سفارش قبلاً پرداخت شده است؛ پرداخت تازه‌ای لازم نیست.', mainMenu(c), callbackId);
    if (payment.ok && payment.payUrl) {
      return reply(c, chatId, '💳 لینک پرداخت آنلاین سفارش ساخته شد؛ برای پرداخت روی دکمه زیر بزنید:', {
        inline_keyboard: [[{ text: 'پرداخت آنلاین سفارش', url: payment.payUrl }]],
      }, callbackId, { fresh: true });
    }
    return errorReply(c, chatId, 'پرداخت آنلاین شروع نشد؛ درگاه پرداخت در حال حاضر فعال نیست و مبلغی کم نشد.', mainMenu(c), callbackId);
  }
  return errorReply(c, chatId, 'کاری انجام نشد؛ این دکمه دیگر معتبر نیست. از منوی زیر دوباره انتخاب کنید.', mainMenu(c), callbackId);
}
