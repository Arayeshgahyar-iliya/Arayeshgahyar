import {
  hashWithPepper,
  timingSafeEqualStr,
} from '../../auth';
import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import {
  createPaymentForOrderGroup,
  getPayableGroup,
  hasLiveGatewayAttempt,
  isPaymentConfigured,
  sendTelegramMessage,
} from '../../payments';
import { checkRateLimit } from '../../security';
import {
  DiscountError,
  discountAttemptsAllowed,
  evaluateDiscount,
  recordFailedDiscountAttempt,
} from '../../discounts';
import { linkedUserId, redeemLinkCode, redeemLinkDeepLink, showAppointments, showNotifications } from './account';
import { loadAppointmentChat, sendAppointmentMessage } from '../../appointmentMessages';
import { isBotAdmin, ownerPanelMarkup, ownerPanelText } from './botAdmin';
import {
  auditSupportAction,
  botRole,
  createSupportInvite,
  isBotOwner,
  mainMenuFor,
  hasSupportPermission,
  listSupportAdmins,
  redeemSupportInvite,
  revokeSupportAdmin,
  supportPermissions,
  type SupportPermission,
} from './support';
import { cartLines, discountUserKey, cartDiscountLines, showCart } from './cart';
import { isCardPaymentSearch, showProducts, showCategories, showFavorites, showProduct } from './catalog';
import { showMyOrders, createBotOrder, startCheckout } from './checkout';
import { syncBotCommands } from './commands';
import { ENTRY_SOURCE_FA, entryReturnUrl, verifyBotEntry } from '../../telegramEntry';
import {
  mainMenu,
  MAIN_MENU_TEXT,
  cardPaymentInstructions,
  STATUS_FA,
  homeRow,
  PAYMENT_FA,
  reply,
  confirmationReply,
  faNum,
  cachedCardSettings,
  PHONE_RE,
  setState,
  removeReplyKeyboard,
  miniAppUrl,
} from './shared';
import type { WebhookContext } from './shared';
import { generateUniqueCode } from '../../codes';
import { validateName, validateAddress, validateFreeText, validateSearch, validateDiscountInput, validateCode, validateReceiptText, normalizeFa } from './guard';

export async function handleTextMessage(ctx: WebhookContext): Promise<Response> {
  const { c, msg, from, telegramUserId, chatId, tgUser, state, customerName } = ctx;
  const text = typeof msg?.text === 'string' ? msg.text.trim() : '';
  const command = text.split(/\s+/)[0]?.split('@')[0]?.toLowerCase() ?? '';


  // Card-to-card words always land somewhere useful per role: owner panel
  // (with the receipt queue), permitted support queue, or own orders.
  const replyCardPaymentSearch = async (): Promise<Response> => {
    const role = await botRole(c, telegramUserId);
    if (role === 'owner') return reply(c, chatId, await ownerPanelText(c), ownerPanelMarkup());
    if (role === 'support') {
      const perms = await supportPermissions(c, telegramUserId);
      const buttons = [];
      if (perms.includes('receipts')) buttons.push([{ text: '🧾 صف رسیدهای کارت‌به‌کارت', callback_data: 'adm_receipts' }]);
      if (perms.includes('orders')) buttons.push([{ text: '🚚 سفارش‌های در انتظار ارسال', callback_data: 'adm_orders' }]);
      buttons.push(homeRow);
      return reply(c, chatId, '🧾 رسیدها و سفارش‌های مجاز شما:', { inline_keyboard: buttons });
    }
    return showMyOrders(c, chatId, telegramUserId);
  };

  if (command === '/cancel') {
    await setState(c, telegramUserId, {});
    return reply(c, chatId, 'عملیات لغو شد.', mainMenu(c));
  }
  if (command === '/start' || command === '/help' || command === '/menu') {
    const payload = text.split(/\s+/)[1] ?? '';
    if (payload.startsWith('link_')) {
      return redeemLinkDeepLink(
        c, chatId, telegramUserId,
        from.username ? String(from.username) : null,
        payload.slice('link_'.length)
      );
    }

    if (/^e[pcahdsmb]_/.test(payload)) {
      // Signed entry context: route by where the user actually clicked,
      // like a real payment gateway. Forged/tampered/expired is rejected.
      const entry = await verifyBotEntry(c.env.SESSION_PEPPER, payload);
      if (!entry) {
        return reply(c, chatId, '⛔ این لینک ورود نامعتبر یا منقضی شده است؛ از همان صفحه‌ای که بودید دوباره روی دکمه ربات بزنید.', await mainMenuFor(c, telegramUserId), undefined, { fresh: true });
      }
      const origin = (c.env.APP_ORIGIN || 'https://arayeshgahyar.ir').replace(/\/$/, '');
      const returnUrl = entryReturnUrl(origin, entry);
      const returnRow = [{ text: '↩️ بازگشت به جای قبلی', style: 'danger' as const, url: returnUrl }];
      await setState(c, telegramUserId, { entrySource: entry.source, entryTarget: entry.targetId ?? undefined });
      const head = `📍 ورود از ${ENTRY_SOURCE_FA[entry.source]}`;
      if (entry.source === 'direct' || entry.source === 'bot') {
        return reply(c, chatId, `${head}\n${MAIN_MENU_TEXT}`, await mainMenuFor(c, telegramUserId), undefined, { fresh: true });
      }
      if (entry.source === 'channel' && !entry.targetId) {
        return reply(c, chatId, `${head}\n🛍️ به فروشگاه آرایشگاه‌یار خوش آمدید؛ محصول را انتخاب کنید و مراحل خرید مستقیم همین‌جا یکی‌یکی انجام می‌شود.`, { inline_keyboard: [
          [{ text: '🛍️ مشاهده محصولات', style: 'primary', callback_data: 'products' }, { text: '🗂️ دسته‌بندی‌ها', style: 'primary', callback_data: 'cats' }],
          [{ text: '🔍 جستجوی محصول', style: 'primary', callback_data: 'search' }],
          returnRow, homeRow,
        ] }, undefined, { fresh: true });
      }
      if (entry.source === 'cart' && !entry.targetId) {
        return reply(c, chatId, `${head}\n🧺 نام، موبایل و آدرس در سایت گرفته می‌شود؛ پس از ثبت سفارش در سایت، خلاصه همان سفارش و پرداخت اینجا نمایش داده می‌شود و اطلاعات تکراری خواسته نمی‌شود.`, { inline_keyboard: [
          [{ text: '🌐 ادامه تسویه در سایت', style: 'success', url: returnUrl }],
          [{ text: '📦 سفارش‌های من', style: 'primary', callback_data: 'myorders' }],
          homeRow,
        ] }, undefined, { fresh: true });
      }
      if (entry.source === 'search' && !entry.targetId) {
        await setState(c, telegramUserId, { step: 'awaiting_search', entrySource: entry.source });
        return reply(c, chatId, `${head}\n🔍 نام محصول یا برند را بنویسید تا همان نتیجه اینجا نمایش داده شود.`, { inline_keyboard: [returnRow, homeRow] }, undefined, { fresh: true });
      }
      if (entry.source === 'miniapp' && !entry.targetId) {
        return reply(c, chatId, `${head}\n✨ فروشگاه، رزرو و سفارش‌ها داخل مینی‌اپ در دسترس است.`, { inline_keyboard: [
          [{ text: '✨ باز کردن مینی‌اپ', style: 'primary', web_app: { url: miniAppUrl(c) } }],
          [{ text: '🛍️ خرید مستقیم در ربات', style: 'primary', callback_data: 'products' }],
          homeRow,
        ] }, undefined, { fresh: true });
      }
      if (entry.source === 'account' || (entry.source === 'cart' && entry.targetId)) {
        const groupId = entry.targetId ?? '';
        const siteUserId = await linkedUserId(c, telegramUserId);
        const group = groupId ? await c.env.DB.prepare(
          `SELECT g.id, g.customer_user_id AS user_id, g.total_amount, g.shipping_fee, g.discount_amount, g.customer_name, g.delivery_address, g.payment_status,
                  (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code,
                  (SELECT telegram_user_id FROM store_orders WHERE order_group_id = g.id AND telegram_user_id IS NOT NULL LIMIT 1) AS linked_tg
             FROM order_groups g WHERE g.id = ?`
        ).bind(groupId).first<{ id: string; user_id: string | null; total_amount: number; shipping_fee: number; discount_amount: number; customer_name: string; delivery_address: string; payment_status: string; order_code: string; linked_tg: string | null }>() : null;
        const owns = !!group && (group.linked_tg === telegramUserId || (!!siteUserId && group.user_id === siteUserId));
        if (!group || !owns) {
          return reply(c, chatId, '⛔ این سفارش یافت نشد یا به حساب دیگری متصل است.', await mainMenuFor(c, telegramUserId), undefined, { fresh: true });
        }
        const items = await c.env.DB.prepare(
          `SELECT product_name, quantity, total_price FROM store_orders WHERE order_group_id = ? AND deleted_at IS NULL ORDER BY created_at`
        ).bind(groupId).all<{ product_name: string; quantity: number; total_price: number }>();
        const summary = [head, `🛍️ سفارش ${group.order_code}`,
          ...items.results.map((i) => `• ${i.product_name} × ${faNum(i.quantity)} — ${faNum(i.total_price)} تومان`),
          `مبلغ قابل پرداخت: ${faNum(group.total_amount)} تومان`,
          `👤 گیرنده: ${group.customer_name}`, `📍 آدرس ثبت‌شده در سایت: ${group.delivery_address}`,
          '', 'اطلاعات دیگری لازم نیست.'].join('\n');
        if (group.payment_status === 'paid') {
          return confirmationReply(c, chatId, `${summary}\nاین سفارش قبلاً پرداخت شده است.`, { inline_keyboard: [returnRow, homeRow] });
        }
        const payable = await getPayableGroup(c.env.DB, groupId);
        if (!payable?.payable) return reply(c, chatId, `${summary}\nمهلت پرداخت گذشته یا سفارش لغو شده است.`, { inline_keyboard: [returnRow, homeRow] }, undefined, { fresh: true });
        const cardText = await cardPaymentInstructions(c, groupId, group.total_amount, group.order_code);
        if (cardText) {
          await setState(c, telegramUserId, { step: 'awaiting_receipt', groupId, entrySource: entry.source, entryTarget: groupId });
          return confirmationReply(c, chatId, `${summary}\n\n${cardText.text}`, { inline_keyboard: [...('inline_keyboard' in cardText.markup ? cardText.markup.inline_keyboard : []), returnRow] });
        }
        return reply(c, chatId, `${summary}\nپرداخت در حال حاضر فعال نیست.`, { inline_keyboard: [returnRow, homeRow] }, undefined, { fresh: true });
      }
      // product / search / miniapp / channel with a product target.
      const product = entry.targetId ? await c.env.DB.prepare(
        `SELECT id, name, price, discount_price, stock_qty, delivery_type FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
      ).bind(entry.targetId).first<{ id: string; name: string; price: number; discount_price: number | null; stock_qty: number; delivery_type: string }>() : null;
      if (!product) return reply(c, chatId, 'این محصول دیگر در دسترس نیست.', { inline_keyboard: [returnRow, homeRow] }, undefined, { fresh: true });
      const unit = product.discount_price && product.discount_price > 0 && product.discount_price < product.price ? product.discount_price : product.price;
      const lines = [head, `🛍️ ${product.name} × ${faNum(entry.quantity)} — ${faNum(unit * entry.quantity)} تومان`];
      if (entry.source === 'channel' || entry.source === 'miniapp') {
        lines.push('', 'مراحل خرید مستقیم داخل ربات یکی‌یکی انجام می‌شود؛ برای شروع روی خرید بزنید.');
        return reply(c, chatId, lines.join('\n'), { inline_keyboard: [
          [{ text: '🛒 خرید همین محصول', style: 'success', callback_data: `buy:${product.id}:${entry.quantity}` }],
          [{ text: '👁️ جزئیات محصول', style: 'primary', callback_data: `p:${product.id}` }],
          returnRow, homeRow,
        ] }, undefined, { fresh: true });
      }
      lines.push('', 'نام، موبایل و آدرس در سایت گرفته می‌شود؛ بعد از ثبت سفارش، همین محصول و تعداد اینجا نمایش داده می‌شود و فقط پرداخت می‌ماند.');
      return reply(c, chatId, lines.join('\n'), { inline_keyboard: [
        [{ text: '🌐 ثبت اطلاعات و سفارش در سایت', style: 'success', url: returnUrl }],
        [{ text: '👁️ جزئیات محصول در ربات', style: 'primary', callback_data: `p:${product.id}` }],
        homeRow,
      ] }, undefined, { fresh: true });
    }
    if (payload.startsWith('product_')) {
      // Fast pay path from the website: product_<id>_<qty> lands directly
      // on the checkout summary for that exact product and quantity; the
      // user never re-picks the product or re-enters known information.
      const rest = payload.slice('product_'.length);
      const qtyMatch = rest.match(/^(.*)_(\d{1,2})$/);
      if (qtyMatch) {
        const qty = Math.max(1, Math.min(50, Number(qtyMatch[2]) || 1));
        const product = await c.env.DB.prepare(
          `SELECT id, name, price, discount_price FROM products
            WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
        ).bind(qtyMatch[1]).first<{ id: string; name: string; price: number; discount_price: number | null }>();
        if (!product) return reply(c, chatId, 'این محصول دیگر در دسترس نیست.', await mainMenuFor(c, telegramUserId));
        const unit = product.discount_price && product.discount_price > 0 && product.discount_price < product.price
          ? product.discount_price : product.price;
        const origin = (c.env.APP_ORIGIN || 'https://arayeshgahyar.ir').replace(/\/$/, '');
        return confirmationReply(c, chatId, [
          '🛍️ محصول انتخابی شما از سایت',
          `• ${product.name} × ${faNum(qty)} — ${faNum(unit * qty)} تومان`,
          '',
          'نام، موبایل و آدرس را در سایت ثبت کنید؛ بعد از ثبت سفارش، همین محصول و تعداد در ربات نمایش داده می‌شود و فقط پرداخت را انجام می‌دهید.',
        ].join('\n'), { inline_keyboard: [
          [{ text: '🌐 ثبت اطلاعات و سفارش در سایت', style: 'success', url: `${origin}/product/${encodeURIComponent(product.id)}` }],
          homeRow,
        ] });
      }
      return showProduct(c, chatId, rest);
    }
    if (payload.startsWith('order_')) {
      // Deep link from website checkout: link that order group to this
      // Telegram user so it can be paid here. The group id is an
      // unguessable ULID; an order already linked to someone else or
      // already paid/canceled is never reassigned.
      // Signed, expiring claim payload from website checkout:
      // order_<groupId>_<exp36>_<hmac16>. A bare group id is not enough.
      const parts = payload.slice('order_'.length).split('_');
      const groupId = parts[0] ?? '';
      const exp36 = parts[1] ?? '';
      const sig = parts[2] ?? '';
      const expSec = Number.parseInt(exp36, 36);
      let claimOk = false;
      if (groupId && exp36 && sig && Number.isFinite(expSec) && expSec > Math.floor(Date.now() / 1000)) {
        const expected = (await hashWithPepper(`telegram-order-claim:${groupId}:${exp36}`, c.env.SESSION_PEPPER)).slice(0, 16);
        claimOk = timingSafeEqualStr(sig, expected);
      }
      if (!claimOk) {
        return reply(c, chatId, 'این لینک پرداخت منقضی یا نامعتبر است؛ از سایت دوباره وارد شوید یا از «سفارش‌های من» پیگیری کنید.', mainMenu(c));
      }
      const group = await c.env.DB.prepare(
        `SELECT g.id, g.total_amount, g.subtotal_amount, g.shipping_fee, g.discount_amount, g.customer_name, g.delivery_address, g.payment_status,
                (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code,
                (SELECT telegram_user_id FROM store_orders
                  WHERE order_group_id = g.id AND telegram_user_id IS NOT NULL LIMIT 1) AS linked_tg
           FROM order_groups g WHERE g.id = ?`
      )
        .bind(groupId)
        .first<{
          id: string;
          total_amount: number; subtotal_amount: number; shipping_fee: number; discount_amount: number;
          customer_name: string; delivery_address: string; payment_status: string;
          order_code: string;
          linked_tg: string | null;
        }>();
      if (!group || (group.linked_tg && group.linked_tg !== telegramUserId)) {
        return reply(c, chatId, 'این سفارش یافت نشد یا به حساب دیگری متصل است.', mainMenu(c));
      }
      if (group.payment_status === 'paid') {
        return reply(c, chatId, `سفارش ${group.order_code} قبلاً پرداخت شده است. ✅`, mainMenu(c));
      }
      const payableClaim = await getPayableGroup(c.env.DB, groupId);
      if (!payableClaim?.payable) {
        return reply(c, chatId, 'مهلت پرداخت این سفارش گذشته یا سفارش لغو شده است.', mainMenu(c));
      }
      const orderItems = await c.env.DB.prepare(
        `SELECT product_name, quantity, total_price FROM store_orders
          WHERE order_group_id = ? AND deleted_at IS NULL ORDER BY created_at`
      ).bind(groupId).all<{ product_name: string; quantity: number; total_price: number }>();
      const orderSummary = [
        '🛍️ سفارش شما از سایت',
        `کد سفارش: ${group.order_code}`,
        ...orderItems.results.map((item) => `• ${item.product_name} × ${faNum(item.quantity)} — ${faNum(item.total_price)} تومان`),
        `هزینه ارسال: ${group.shipping_fee === 0 ? 'رایگان' : `${faNum(group.shipping_fee)} تومان`}`,
        ...(group.discount_amount > 0 ? [`تخفیف: −${faNum(group.discount_amount)} تومان`] : []),
        `مبلغ قابل پرداخت: ${faNum(group.total_amount)} تومان`,
        `👤 گیرنده: ${group.customer_name}`,
        `📍 آدرس ثبت‌شده در سایت: ${group.delivery_address}`,
        '',
        'اطلاعات دیگری لازم نیست؛ فقط پرداخت و ارسال رسید در همین ربات انجام می‌شود.',
      ].join('\n');
      await c.env.DB.prepare(
        `UPDATE store_orders SET telegram_user_id = ?, updated_at = ?
          WHERE order_group_id = ? AND telegram_user_id IS NULL AND deleted_at IS NULL`
      )
        .bind(telegramUserId, nowUtcIso(), groupId)
        .run();
      if (isPaymentConfigured(c.env)) {
        const payment = await createPaymentForOrderGroup(c.env.DB, c.env, groupId, 'telegram_bot');
        if (payment.ok && payment.payUrl) {
          return confirmationReply(c, chatId, `${orderSummary}\n\nبرای پرداخت روی دکمه زیر بزنید:`, {
            inline_keyboard: [[{ text: 'پرداخت آنلاین', url: payment.payUrl }]],
          });
        }
      }
      const cardText = await cardPaymentInstructions(c, groupId, group.total_amount, group.order_code);
      if (cardText) {
        await setState(c, telegramUserId, { step: 'awaiting_receipt', groupId });
        return confirmationReply(c, chatId, `${orderSummary}\n\n${cardText.text}`, cardText.markup);
      }
      return confirmationReply(
        c,
        chatId,
        `${orderSummary}\n\nپرداخت در حال حاضر فعال نیست؛ از «سفارش‌های من» می‌توانید آن را پیگیری کنید.`,
        mainMenu(c)
      );
    }
    // In-chat panel (inline buttons inside the message) is back at the
    // owner's request, the / command list stays, and only the fixed
    // keyboard under the text box stays removed: close it for users who
    // still have it, then show the panel. Awaited, not fire-and-forget,
    // so the Worker cannot be torn down before Telegram applies it.
    await syncBotCommands(c, telegramUserId).catch(() => false);
    if (command === '/start' && c.env.TELEGRAM_BOT_TOKEN?.trim()) {
      await sendTelegramMessage(c.env, chatId, '✂️ پنل آرایشگاه‌یار 👇', removeReplyKeyboard())
        .catch(() => undefined);
    }
    return reply(c, chatId, MAIN_MENU_TEXT, await mainMenuFor(c, telegramUserId));
  }

  // Legacy bot reply-keyboard labels and old website prefilled texts:
  // never dead-end the user or tell them to pick from a picture menu.
  const legacyMap: Record<string, () => Promise<Response>> = {
    'محصولات': () => showProducts(c, chatId),
    '🛍 محصولات': () => showProducts(c, chatId),
    'مشاهده محصولات': () => showProducts(c, chatId),
    'دسته‌بندی‌ها': () => showCategories(c, chatId),
    'سبد خرید': () => showCart(c, chatId, telegramUserId),
    '🛒 سبد خرید': () => showCart(c, chatId, telegramUserId),
    'سفارش‌های من': () => showMyOrders(c, chatId, telegramUserId),
    'پیگیری سفارش': () => showMyOrders(c, chatId, telegramUserId),
    'پشتیبانی': async () => {
      await setState(c, telegramUserId, { step: 'awaiting_support' });
      return reply(c, chatId, '✍️ پیام پشتیبانی خود را همین‌جا بنویسید و بفرستید (متن، عکس یا فایل).', { inline_keyboard: [[{ text: '❌ انصراف', style: 'danger', callback_data: 'menu' }]] });
    },
    'منوی اصلی': async () => reply(c, chatId, MAIN_MENU_TEXT, await mainMenuFor(c, telegramUserId)),
    'خانه': async () => reply(c, chatId, MAIN_MENU_TEXT, await mainMenuFor(c, telegramUserId)),
    'علاقه‌مندی‌ها': () => showFavorites(c, chatId, telegramUserId),
    'محصولات فروشگاه': () => showProducts(c, chatId),
    'رزرو نوبت': async () => reply(c, chatId, 'رزرو نوبت در مینی‌اپ:', { inline_keyboard: [[{ text: 'باز کردن رزرو', web_app: { url: miniAppUrl(c, 'booking') } }], homeRow] }),
    'نوبت‌های من': () => showAppointments(c, chatId, telegramUserId),
    'جستجو': async () => { await setState(c, telegramUserId, { step: 'awaiting_search' }); return reply(c, chatId, '🔍 نام محصول، برند یا کلمه‌ای مثل «کارت به کارت» را بنویسید و بفرستید.', { inline_keyboard: [[{ text: '❌ انصراف', style: 'danger', callback_data: 'menu' }]] }); },
    'دسته بندی ها': () => showCategories(c, chatId),
    'سفارش های من': () => showMyOrders(c, chatId, telegramUserId),
    'نوبت های من': () => showAppointments(c, chatId, telegramUserId),
  };
  if (legacyMap[text] && state.step !== 'awaiting_receipt') {
    if (state.step) await setState(c, telegramUserId, {});
    return legacyMap[text]();
  }
  if (!state.step && /^پرداخت (محصول|سفارش)/.test(text)) {
    return reply(c, chatId,
      'برای پرداخت سریع، محصول را از فهرست زیر انتخاب کنید تا مستقیم به مرحله پرداخت بروید:',
      { inline_keyboard: [[{ text: 'محصولات', callback_data: 'products' }],
        [{ text: 'سفارش‌های من', callback_data: 'myorders' }], homeRow] });
  }
  if (command === '/app' || command === '/miniapp') {
    return reply(c, chatId, 'مینی‌اپ آرایشگاه‌یار؛ فروشگاه و رزرو داخل تلگرام:', {
      inline_keyboard: [
        [{ text: 'باز کردن مینی‌اپ', web_app: { url: miniAppUrl(c) } }],
        [{ text: 'رزرو نوبت', web_app: { url: miniAppUrl(c, 'booking') } }],
        homeRow,
      ],
    });
  }
  if (command === '/products' || command === '/shop') return showProducts(c, chatId);
  if (command === '/orders' || command === '/myorders') {
    return showMyOrders(c, chatId, telegramUserId);
  }

  if (command === '/appointments') return showAppointments(c, chatId, telegramUserId);
  if (command === '/notifications') return showNotifications(c, chatId, telegramUserId);
  if (command === '/cart') return showCart(c, chatId, telegramUserId);
  if (command === '/categories') return showCategories(c, chatId);
  if (command === '/favorites') return showFavorites(c, chatId, telegramUserId);
  if (command === '/search') {
    const q = text.split(/\s+/).slice(1).join(' ').trim();
    if (q.length >= 2 && isCardPaymentSearch(q)) return replyCardPaymentSearch();
    const qv = validateSearch(q); if (q && !qv.ok) return reply(c, chatId, qv.message, mainMenu(c));
    if (qv.ok) return showProducts(c, chatId, undefined, 0, { query: qv.value });
    await setState(c, telegramUserId, { step: 'awaiting_search' });
    return reply(c, chatId, 'نام محصول یا برند را بنویسید و بفرستید. برای انصراف /cancel را بزنید.');
  }
  if (command === '/name') {
    await setState(c, telegramUserId, { step: 'awaiting_name' });
    return reply(c, chatId, 'نام و نام خانوادگی خود را بنویسید و بفرستید. برای انصراف /cancel را بزنید.');
  }
  if (command === '/link') {
    const code = (text.split(/\s+/)[1] ?? '').trim().toUpperCase();
    if (!code) {
      await setState(c, telegramUserId, { step: 'awaiting_link' });
      return reply(c, chatId,
        'کد اتصال را که در سایت گرفته‌اید بفرستید. کد فقط ۱۰ دقیقه اعتبار دارد. برای انصراف /cancel را بزنید.');
    }
    const cv = validateCode(code, 'کد اتصال'); if (!cv.ok) return reply(c, chatId, cv.message, mainMenu(c));
    return redeemLinkCode(c, chatId, telegramUserId, cv.value);
  }
  if (command === '/support') {
    await setState(c, telegramUserId, { step: 'awaiting_support' });
    return reply(c, chatId, '✍️ پیام پشتیبانی خود را همین‌جا بنویسید و بفرستید (متن، عکس یا فایل).', { inline_keyboard: [[{ text: '❌ انصراف', style: 'danger', callback_data: 'menu' }]] });
  }
  if (command === '/track') {
    await setState(c, telegramUserId, { step: 'awaiting_track' });
    return reply(c, chatId, '📦 کد سفارش را بفرستید.', { inline_keyboard: [[{ text: '❌ انصراف', style: 'danger', callback_data: 'menu' }]] });
  }
  if (command === '/book' || command === '/booking') {
    return reply(c, chatId, '📅 رزرو نوبت در مینی‌اپ ربات:', { inline_keyboard: [
      [{ text: '📅 باز کردن رزرو نوبت', web_app: { url: miniAppUrl(c, 'booking') } }],
      [{ text: '🗓️ نوبت‌های من', callback_data: 'appointments' }], homeRow] });
  }
  if (command === '/message' || command === '/barber') {
    return reply(c, chatId, '💬 برای پیام به آرایشگر، نوبت مربوطه را انتخاب کنید:', { inline_keyboard: [
      [{ text: '🗓️ نوبت‌های من و پیام به آرایشگر', callback_data: 'appointments' }], homeRow] });
  }
  if (command === '/checkout' || command === '/pay') return showCart(c, chatId, telegramUserId);
  if (command === '/discount') {
    await setState(c, telegramUserId, { step: 'awaiting_discount' });
    return reply(c, chatId, '🎟️ کد تخفیف را بفرستید تا روی سبد خرید اعمال شود. برای انصراف /cancel را بزنید.');
  }
  if (command === '/profile' || command === '/account') {
    const userId = await linkedUserId(c, telegramUserId);
    return reply(c, chatId, userId
      ? '👤 حساب تلگرام شما به حساب سایت متصل است.'
      : '👤 حساب تلگرام هنوز به سایت متصل نیست؛ با /link کد اتصال را وارد کنید.',
      { inline_keyboard: [
        [{ text: '🗓️ نوبت‌های من', callback_data: 'appointments' },
         { text: '📦 سفارش‌های من', callback_data: 'myorders' }],
        [{ text: '🔔 اعلان‌ها', callback_data: 'notifications' }, homeRow[0]],
      ] });
  }
  if (command === '/unlink') {
    await c.env.DB.prepare(
      `UPDATE telegram_users SET linked_user_id = NULL, updated_at = ? WHERE telegram_user_id = ?`
    ).bind(nowUtcIso(), telegramUserId).run();
    return reply(c, chatId, 'اتصال حساب سایت قطع شد.', mainMenu(c));
  }
  if (command === '/channel') {
    return reply(c, chatId, '📣 کانال رسمی آرایشگاه‌یار:', { inline_keyboard: [
      [{ text: '📣 باز کردن کانال', url: 'https://t.me/arayeshgahyar' }], homeRow] });
  }
  if (command === '/website' || command === '/site') {
    return reply(c, chatId, '🌐 وب‌سایت آرایشگاه‌یار:', { inline_keyboard: [
      [{ text: '🌐 باز کردن وب‌سایت', url: c.env.APP_ORIGIN || 'https://arayeshgahyar.ir' }], homeRow] });
  }
  if (command === '/address') {
    return reply(c, chatId, '📍 نشانی‌های ذخیره‌شده هنگام پرداخت در ربات نمایش داده می‌شوند؛ برای مدیریت نشانی از حساب سایت استفاده کنید.',
      { inline_keyboard: [[{ text: '🧺 سبد خرید و پرداخت', callback_data: 'cart' }], homeRow] });
  }
  if (command === '/forget') {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE telegram_users SET phone = NULL, state_json = '{}', linked_user_id = NULL,
                username = NULL, first_name = NULL, display_name = NULL, updated_at = ?
          WHERE telegram_user_id = ?`
      ).bind(nowUtcIso(), telegramUserId),
      c.env.DB.prepare(`DELETE FROM telegram_cart_items WHERE telegram_user_id = ?`)
        .bind(telegramUserId),
      c.env.DB.prepare(`DELETE FROM telegram_favorites WHERE telegram_user_id = ?`)
        .bind(telegramUserId),
      c.env.DB.prepare(`DELETE FROM telegram_cart_discounts WHERE telegram_user_id = ?`)
        .bind(telegramUserId),
    ]);
    return reply(c, chatId, 'شماره تماس، وضعیت مکالمه و اتصال حساب شما در ربات حذف شد. سوابق سفارش برای حسابداری بدون اتصال به این حساب نگه داشته می‌شود.', mainMenu(c));
  }
  if (command === '/stop') {
    await c.env.DB.prepare(
      `UPDATE telegram_users SET broadcast_opt_out = 1, updated_at = ? WHERE telegram_user_id = ?`
    ).bind(nowUtcIso(), telegramUserId).run();
    return reply(c, chatId, 'دریافت پیام‌های همگانی برای شما غیرفعال شد. برای فعال‌سازی /subscribe را بزنید.', mainMenu(c));
  }
  if (command === '/subscribe') {
    await c.env.DB.prepare(
      `UPDATE telegram_users SET broadcast_opt_out = 0, updated_at = ? WHERE telegram_user_id = ?`
    ).bind(nowUtcIso(), telegramUserId).run();
    return reply(c, chatId, 'دریافت پیام‌های همگانی فعال شد. ✅', mainMenu(c));
  }

  if (command === '/support_code') {
    if (!(await isBotOwner(c, telegramUserId))) {
      return reply(c, chatId, 'فقط مالک ربات می‌تواند کد پشتیبان بسازد.', mainMenu(c));
    }
    const withReceipts = /receipts|رسید/.test(text);
    const permissions: SupportPermission[] = withReceipts
      ? ['tickets', 'orders', 'receipts']
      : ['tickets', 'orders'];
    const code = await createSupportInvite(c, telegramUserId, permissions);
    return reply(c, chatId, [
      'کد دعوت پشتیبان ربات (یک‌بارمصرف، ۱۵ دقیقه اعتبار):',
      code,
      '',
      `دسترسی‌ها: تیکت پشتیبانی و سفارش‌ها${withReceipts ? ' و بررسی رسیدها' : ''}.`,
      'این کد را فقط به همان شخص بدهید؛ او در ربات بنویسد:',
      '/join_support ' + code,
      '',
      'پشتیبان به پنل سایت، دیتابیس، تنظیمات کارت و سکرت‌ها دسترسی ندارد.',
      'برای ساخت کد با دسترسی رسید: /support_code receipts',
    ].join('\n'), mainMenu(c));
  }
  if (command === '/support_list') {
    if (!(await isBotOwner(c, telegramUserId))) {
      return reply(c, chatId, 'این بخش فقط برای مالک ربات است.', mainMenu(c));
    }
    const admins = await listSupportAdmins(c);
    if (!admins.length) return reply(c, chatId, 'هنوز پشتیبانی اضافه نشده است. با /support_code کد بسازید.', mainMenu(c));
    return reply(c, chatId, [
      'پشتیبان‌های ربات:',
      ...admins.map((a) => `${a.is_active ? '' : ''} ${a.telegram_user_id} — ${a.permissions_json}`),
      '',
      'لغو فوری: /support_revoke شناسه',
    ].join('\n'), mainMenu(c));
  }
  if (command === '/support_revoke') {
    if (!(await isBotOwner(c, telegramUserId))) {
      return reply(c, chatId, 'این بخش فقط برای مالک ربات است.', mainMenu(c));
    }
    const target = text.split(/\s+/)[1]?.replace(/[^\d-]/g, '') ?? '';
    if (!target) return reply(c, chatId, 'شناسه پشتیبان را بنویسید: /support_revoke شناسه', mainMenu(c));
    const done = await revokeSupportAdmin(c, telegramUserId, target);
    return reply(c, chatId, done ? `دسترسی پشتیبان ${target} لغو شد. ⛔` : 'پشتیبان فعالی با این شناسه یافت نشد.', mainMenu(c));
  }
  if (command === '/join_support') {
    const code = text.split(/\s+/)[1] ?? '';
    if (!code) {
      const perms = await supportPermissions(c, telegramUserId);
      return reply(c, chatId, perms.length && !(await isBotAdmin(c, telegramUserId))
        ? `شما مدیر ربات هستید، نه مالک. دسترسی‌ها: ${perms.join('، ')}. با /admin ابزارها را ببینید.`
        : 'اگر مالک ربات به شما کد دعوت داده است، بنویسید:\n/support کد', mainMenu(c));
    }
    const jv = validateCode(code, 'کد دعوت'); if (!jv.ok) return reply(c, chatId, jv.message, mainMenu(c));
    const result = await redeemSupportInvite(c, telegramUserId, jv.value);
    if (!result.ok) {
      return reply(c, chatId, result.error === 'rate_limited'
        ? 'تلاش‌های ناموفق زیاد است؛ کمی بعد دوباره تلاش کنید.'
        : result.error === 'already_owner'
          ? 'شما مالک ربات هستید و نیازی به کد پشتیبان ندارید.'
          : 'این کد معتبر نیست یا منقضی شده است.', mainMenu(c));
    }
    return reply(c, chatId, [
      '🛡️ شما مدیر ربات شدید، نه مالک.',
      `دسترسی‌ها: ${result.permissions.join('، ')}`,
      'با /admin ابزارهای پشتیبانی را ببینید. اقدام‌های شما ثبت و به مالک گزارش می‌شود.',
    ].join('\n'), mainMenu(c));
  }
  if (command === '/owner' || command === '/admin' || command === '/stats') {
    const role = await botRole(c, telegramUserId);
    if (role === 'owner') {
      await auditSupportAction(c, telegramUserId, 'OWNER_PANEL_OPENED', 'پنل مالک ربات باز شد', { sensitive: true });
      return reply(c, chatId, await ownerPanelText(c), ownerPanelMarkup());
    }
    if (command === '/owner' || command === '/stats') {
      await auditSupportAction(c, telegramUserId, 'OWNER_PANEL_DENIED', 'تلاش برای ورود به پنل مالک', { failed: true });
      return reply(c, chatId, '👑 این بخش فقط برای مالک ربات است؛ مدیر ربات به آن دسترسی ندارد.', await mainMenuFor(c, telegramUserId));
    }
    const perms = await supportPermissions(c, telegramUserId);
    if (role !== 'support' || !perms.length) {
      return reply(c, chatId, '🛡️ این بخش فقط برای مدیر مجاز ربات است.', mainMenu(c));
    }
    const buttons = [];
    if (perms.includes('receipts')) buttons.push([{ text: '🧾 صف رسیدهای کارت‌به‌کارت', callback_data: 'adm_receipts' }]);
    if (perms.includes('orders')) buttons.push([{ text: '🚚 سفارش‌های در انتظار ارسال', callback_data: 'adm_orders' }]);
    if (perms.includes('tickets')) buttons.push([{ text: '💬 تیکت‌های باز', callback_data: 'adm_tickets' }]);
    buttons.push(homeRow);
    return reply(c, chatId, `🛡️ پنل مدیر ربات (دسترسی محدود)\nشما مدیر ربات هستید، نه مالک؛ دسترسی شما: ${perms.join('، ')}\nتنظیمات کارت، آمار مالک، پیام همگانی و ساخت مدیر ربات فقط دست مالک است.`,
      { inline_keyboard: buttons });
  }
  if (command === '/broadcast') {
    if (!(await isBotOwner(c, telegramUserId))) {
      await auditSupportAction(c, telegramUserId, 'BROADCAST_DENIED', 'تلاش برای پیام همگانی بدون نقش مالک', { failed: true });
      return reply(c, chatId, '📣 پیام همگانی فقط دست مالک ربات است.', await mainMenuFor(c, telegramUserId));
    }
    await setState(c, telegramUserId, { step: 'awaiting_broadcast' });
    return reply(c, chatId, 'متن پیام همگانی را بفرستید؛ پیش‌نمایش و تأیید قبل از ارسال نمایش داده می‌شود. /cancel برای انصراف.');
  }

  if (state.step === 'awaiting_appt_message' && text && !text.startsWith('/') && state.appointmentId) {
    const userId = await linkedUserId(c, telegramUserId);
    const appt = await loadAppointmentChat(c, state.appointmentId);
    await setState(c, telegramUserId, {});
    if (!appt || !userId || appt.customer_user_id !== userId) {
      return reply(c, chatId, 'این نوبت یافت نشد.', mainMenu(c));
    }
    const mv = validateFreeText(text, 2, 1000, 'پیام'); if (!mv.ok) return reply(c, chatId, mv.message, mainMenu(c));
    const result = await sendAppointmentMessage(c, appt, userId, 'customer', mv.value);
    return reply(c, chatId, result.ok
      ? `💬 پیام شما برای ${appt.barber_name} ثبت و ارسال شد. پاسخ او همین‌جا و در مینی‌اپ می‌آید.`
      : (result.message ?? 'ارسال پیام انجام نشد.'),
      { inline_keyboard: [[{ text: '🗓️ نوبت‌های من', callback_data: 'appointments' }], homeRow] });
  }
  if (state.step === 'awaiting_discount' && text && !text.startsWith('/')) {
    const attemptIds = [`tg:${telegramUserId}`];
    if (!(await discountAttemptsAllowed(c, attemptIds))) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId,
        'تلاش‌های ناموفق زیادی برای کد تخفیف ثبت شده است؛ کمی بعد دوباره تلاش کنید.',
        mainMenu(c));
    }
    const lines = await cartLines(c, telegramUserId);
    if (!lines.length) {
      await setState(c, telegramUserId, {});
      return showCart(c, chatId, telegramUserId);
    }
    const dv = validateDiscountInput(text);
    if (!dv.ok) { await recordFailedDiscountAttempt(c, attemptIds); return reply(c, chatId, dv.message, { inline_keyboard: [[{ text: 'سبد خرید', callback_data: 'cart' }], homeRow] }); }
    try {
      const evaluated = await evaluateDiscount(
        c.env.DB,
        dv.value,
        cartDiscountLines(lines),
        await discountUserKey(c, telegramUserId),
        { preciseErrors: true }
      );
      await c.env.DB.prepare(
        `INSERT INTO telegram_cart_discounts (telegram_user_id, discount_code_id, code, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(telegram_user_id) DO UPDATE SET
           discount_code_id = excluded.discount_code_id,
           code = excluded.code,
           updated_at = excluded.updated_at`
      ).bind(telegramUserId, evaluated.row.id, evaluated.code, nowUtcIso()).run();
      await setState(c, telegramUserId, {});
      return showCart(c, chatId, telegramUserId, undefined,
        `کد تخفیف اعمال شد: −${faNum(evaluated.discountAmount)} تومان`);
    } catch (err) {
      if (err instanceof DiscountError) {
        await recordFailedDiscountAttempt(c, attemptIds);
        // Stay in the step so another code can be typed right away.
        await setState(c, telegramUserId, { step: 'awaiting_discount' });
        return reply(c, chatId,
          `️ ${err.message}\nکد دیگری بفرستید یا برای انصراف /cancel را بزنید.`,
          { inline_keyboard: [[{ text: 'سبد خرید', callback_data: 'cart' }], homeRow] });
      }
      throw err;
    }
  }
  if (state.step === 'awaiting_search' && text && !text.startsWith('/')) {
    await setState(c, telegramUserId, {});
    const sv = validateSearch(text);
    if (!sv.ok) return reply(c, chatId, sv.message, await mainMenuFor(c, telegramUserId), undefined, { fresh: true });
    if (isCardPaymentSearch(sv.value)) return replyCardPaymentSearch();
    return showProducts(c, chatId, undefined, 0, { query: sv.value });
  }
  if (state.step === 'awaiting_name' && text && !text.startsWith('/')) {
    const nv = validateName(text);
    if (!nv.ok) return reply(c, chatId, `${nv.message} برای انصراف /cancel را بزنید.`, undefined, undefined, { fresh: true });
    const name = nv.value;
    await c.env.DB.prepare(
      `UPDATE telegram_users SET display_name = ?, updated_at = ? WHERE telegram_user_id = ?`
    ).bind(name, nowUtcIso(), telegramUserId).run();
    await setState(c, telegramUserId, {});
    return reply(c, chatId, `نام شما به «${name}» تغییر کرد. ✅`, mainMenu(c));
  }
  if (state.step === 'awaiting_link' && text && !text.startsWith('/')) {
    const lv = validateCode(text, 'کد اتصال'); if (!lv.ok) return reply(c, chatId, lv.message, mainMenu(c));
    return redeemLinkCode(c, chatId, telegramUserId, lv.value);
  }
  if (state.step === 'awaiting_ticket_reply' && text && state.ticketId) {
    if (!(await hasSupportPermission(c, telegramUserId, 'tickets'))) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId, 'این عملیات برای نقش شما مجاز نیست.', await mainMenuFor(c, telegramUserId));
    }
    const ticket = await c.env.DB.prepare(
      `SELECT ticket_code, telegram_user_id, status FROM support_tickets WHERE id = ?`
    ).bind(state.ticketId).first<{ ticket_code: string; telegram_user_id: string; status: string }>();
    await setState(c, telegramUserId, {});
    if (!ticket || ticket.status !== 'open') {
      return reply(c, chatId, 'این تیکت دیگر باز نیست.', mainMenu(c));
    }
    const av = validateFreeText(text, 2, 2000, 'پاسخ'); if (!av.ok) return reply(c, chatId, av.message, mainMenu(c));
    const answer = av.value;
    await c.env.DB.prepare(
      `UPDATE support_tickets SET reply_text = ?, replied_at = ?, updated_at = ?
        WHERE id = ? AND status = 'open'`
    ).bind(answer, nowUtcIso(), nowUtcIso(), state.ticketId).run();
    await auditSupportAction(c, telegramUserId, 'TICKET_REPLIED',
      `پاسخ به تیکت ${ticket.ticket_code} ارسال شد`);
    await sendTelegramMessage(c.env, ticket.telegram_user_id,
      `پاسخ پشتیبانی به تیکت ${ticket.ticket_code}:\n${answer}`);
    return confirmationReply(c, chatId, `پاسخ تیکت ${ticket.ticket_code} ارسال شد.`,
      { inline_keyboard: [[{ text: 'تیکت‌های باز', callback_data: 'adm_tickets' }], homeRow] });
  }
  if (state.step === 'awaiting_support' && text) {
    const tv = validateFreeText(text, 5, 2000, 'پیام پشتیبانی');
    if (!tv.ok) return reply(c, chatId, tv.message, undefined, undefined, { fresh: true });
    if (!(await checkRateLimit(c, 'support_dup', `${telegramUserId}:${tv.value.slice(0, 120)}`, 2, 3600))) {
      return reply(c, chatId, 'این پیام تکراری است و قبلاً ثبت شده است.', mainMenu(c), undefined, { fresh: true });
    }
    if (!(await checkRateLimit(c, 'support_ticket', telegramUserId, 5, 3600))) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId, 'تعداد تیکت‌های پشتیبانی شما زیاد است؛ کمی بعد دوباره تلاش کنید.', mainMenu(c));
    }
    const ticketCode = await generateUniqueCode(c.env.DB, 'support_tickets.ticket_code', 'T', 1, 8);
    const ticketNow = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO support_tickets
         (id, ticket_code, telegram_user_id, username, message_type, message_text, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'text', ?, 'open', ?, ?)`
    )
      .bind(
        newUlid(), ticketCode, telegramUserId,
        from.username ? String(from.username) : null,
        tv.value, ticketNow, ticketNow
      )
      .run();
    await setState(c, telegramUserId, {});
    const card = await cachedCardSettings(c.env.DB);
    if (card.telegramAdminChatId) {
      await sendTelegramMessage(
        c.env,
        card.telegramAdminChatId,
        `تیکت پشتیبانی جدید ${ticketCode}:\n${tv.value.slice(0, 500)}`
      );
    }
    return confirmationReply(c, chatId, `پیام شما ثبت شد. کد پیگیری پشتیبانی: ${ticketCode}`, mainMenu(c));
  }
  if (state.step === 'awaiting_track' && text) {
    const kv = validateCode(text, 'کد سفارش'); if (!kv.ok) { await setState(c, telegramUserId, {}); return reply(c, chatId, kv.message, mainMenu(c)); }
    const code = kv.value;
    const order = await c.env.DB.prepare(
      `SELECT order_code, product_name, quantity, total_price, payment_status, status
         FROM store_orders
        WHERE telegram_user_id = ? AND deleted_at IS NULL
          AND (UPPER(order_code) = ? OR UPPER(COALESCE(legacy_order_code, '')) = ?)
        LIMIT 1`
    )
      .bind(telegramUserId, code, code)
      .first<{
        order_code: string; product_name: string; quantity: number;
        total_price: number; payment_status: string; status: string;
      }>();
    await setState(c, telegramUserId, {});
    if (!order) return reply(c, chatId, 'سفارشی با این کد برای حساب شما یافت نشد.', mainMenu(c));
    return reply(
      c,
      chatId,
      `سفارش ${order.order_code}\n${order.product_name} × ${faNum(order.quantity)}\nمبلغ: ${faNum(order.total_price)} تومان\nوضعیت: ${STATUS_FA[order.status] ?? order.status} | پرداخت: ${PAYMENT_FA[order.payment_status] ?? order.payment_status}`,
      mainMenu(c)
    );
  }
  if (state.step === 'awaiting_broadcast' && text) {
    if (!(await isBotAdmin(c, telegramUserId))) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId, 'این بخش فقط برای مالک ربات است.', await mainMenuFor(c, telegramUserId));
    }
    const bv = validateFreeText(text, 5, 3000, 'متن پیام همگانی'); if (!bv.ok) return reply(c, chatId, bv.message, mainMenu(c));
    const broadcastNonce = newUlid().slice(-12);
    await setState(c, telegramUserId, { broadcastText: bv.value, broadcastNonce });
    return reply(c, chatId, `پیش‌نمایش پیام همگانی:\n\n${bv.value}\n\n⚠️ فقط با دکمه تأیید ارسال می‌شود.`, {
      inline_keyboard: [[
        { text: 'ارسال به کاربران', callback_data: `broadcast_confirm:${broadcastNonce}` },
        { text: 'لغو', callback_data: 'menu' },
      ]],
    });
  }
  if (state.step === 'awaiting_receipt' && state.groupId && text && !text.startsWith('/')) {
    const rv = validateReceiptText(text);
    if (!rv.ok) return reply(c, chatId, rv.message, mainMenu(c), undefined, { fresh: true });
    if (!(await checkRateLimit(c, 'telegram_receipt', telegramUserId, 5, 3600))) {
      return reply(c, chatId, 'تعداد رسیدهای ارسالی زیاد است؛ کمی بعد دوباره تلاش کنید.', mainMenu(c), undefined, { fresh: true });
    }
    // Text receipt (legacy parity) with duplicate protection by hash.
    const normalized = text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
    const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    const uniqueId = `text:${hash}`;
    const owned = await c.env.DB.prepare(
      `SELECT g.total_amount, g.payment_status,
              (SELECT order_code FROM store_orders WHERE order_group_id = g.id LIMIT 1) AS order_code
         FROM order_groups g
        WHERE g.id = ?
          AND EXISTS (SELECT 1 FROM store_orders o
                       WHERE o.order_group_id = g.id AND o.telegram_user_id = ?
                         AND o.deleted_at IS NULL)`
    )
      .bind(state.groupId, telegramUserId)
      .first<{ total_amount: number; payment_status: string; order_code: string }>();
    if (!owned || owned.payment_status === 'paid') {
      return reply(c, chatId, 'این سفارش قبلاً پرداخت شده یا یافت نشد.', mainMenu(c));
    }
    const payableText = await getPayableGroup(c.env.DB, state.groupId);
    if (!payableText?.payable) {
      await setState(c, telegramUserId, {});
      return reply(c, chatId, 'مهلت پرداخت این سفارش گذشته یا سفارش لغو شده است.', mainMenu(c));
    }
    const pendingText = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
    )
      .bind(state.groupId)
      .first();
    if (pendingText) {
      return reply(c, chatId, 'یک رسید برای این سفارش در انتظار بررسی است.', mainMenu(c));
    }
    if (await hasLiveGatewayAttempt(c.env.DB, state.groupId)) {
      return reply(c, chatId, 'پرداخت درگاهی این سفارش در حال انجام است؛ رسید هم‌زمان پذیرفته نمی‌شود.', mainMenu(c));
    }
    const duplicate = await c.env.DB.prepare(
      `SELECT id FROM payment_receipts WHERE file_unique_id = ?`
    ).bind(uniqueId).first();
    if (duplicate) {
      return reply(c, chatId, 'این متن رسید قبلاً ثبت شده است؛ رسید جدید را ارسال کنید.', mainMenu(c));
    }
    const receiptId = newUlid();
    const receiptNow = nowUtcIso();
    try {
      const receiptBatch = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO payment_receipts
           (id, order_group_id, telegram_user_id, file_id, file_unique_id, status,
            receipt_type, receipt_text, created_at)
         SELECT ?, ?, ?, '', ?, 'pending', 'text', ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM payment_attempts pa WHERE pa.order_group_id = ? AND pa.status = 'pending' AND pa.created_at >= datetime('now','-30 minutes'))
           AND NOT EXISTS (SELECT 1 FROM payment_receipts pr WHERE pr.order_group_id = ? AND pr.status = 'pending')`
      ).bind(receiptId, state.groupId, telegramUserId, uniqueId, text.slice(0, 1000), receiptNow, state.groupId, state.groupId),
      c.env.DB.prepare(
        `UPDATE order_groups SET payment_status = 'pending' WHERE id = ? AND payment_status = 'unpaid' AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
      ).bind(state.groupId, receiptId),
      c.env.DB.prepare(
        `UPDATE store_orders SET payment_status = 'pending', updated_at = ?
          WHERE order_group_id = ? AND payment_status = 'unpaid' AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM payment_receipts WHERE id = ?)`
        ).bind(receiptNow, state.groupId, receiptId),
      ]);
      if (receiptBatch[0].meta.changes !== 1) {
        return reply(c, chatId, 'پرداخت دیگری برای این سفارش در حال انجام است؛ رسید هم‌زمان پذیرفته نمی‌شود.', mainMenu(c));
      }
    } catch {
      const dup = await c.env.DB.prepare(
        `SELECT id FROM payment_receipts WHERE file_unique_id = ?`
      ).bind(uniqueId).first().catch(() => null);
      if (dup) {
        return reply(c, chatId, 'این متن رسید قبلاً ثبت شده است؛ رسید جدید را ارسال کنید.', mainMenu(c));
      }
      const pendingNow = await c.env.DB.prepare(
        `SELECT id FROM payment_receipts WHERE order_group_id = ? AND status = 'pending' LIMIT 1`
      ).bind(state.groupId).first().catch(() => null);
      if (pendingNow) return reply(c, chatId, 'یک رسید برای این سفارش در انتظار بررسی است.', mainMenu(c));
      throw new Error('receipt_insert_failed');
    }
    await setState(c, telegramUserId, {});
    const card = await cachedCardSettings(c.env.DB);
    if (card.telegramAdminChatId) {
      await sendTelegramMessage(
        c.env,
        card.telegramAdminChatId,
        `رسید متنی جدید\nسفارش: ${owned.order_code}\nمبلغ: ${faNum(owned.total_amount)} تومان\nمتن رسید: ${text.slice(0, 500)}`,
        {
          inline_keyboard: [[
            { text: 'تأیید پرداخت', callback_data: `adm_ok:${receiptId}` },
            { text: 'رد رسید', callback_data: `adm_no:${receiptId}` },
          ]],
        }
      );
    }
    return confirmationReply(
      c,
      chatId,
      `رسید متنی شما برای سفارش ${owned.order_code} ثبت شد و در انتظار بررسی است. 🧾`,
      mainMenu(c)
    );
  }
  if (state.step === 'awaiting_details' && (state.productId || state.mode === 'cart')) {
    const dtv = validateFreeText(text, 5, 1000, 'جزئیات خدمت');
    if (!dtv.ok) return reply(c, chatId, `${dtv.message} برای انصراف /cancel را بزنید.`, undefined, undefined, { fresh: true });
    const phone = tgUser?.phone ?? '';
    if (!PHONE_RE.test(phone)) {
      await setState(c, telegramUserId, { ...state, step: 'awaiting_contact' });
      return reply(c, chatId, 'ابتدا شماره تماس خود را با دکمه زیر به اشتراک بگذارید.', {
        keyboard: [[{ text: 'ارسال شماره تماس', request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      });
    }
    return createBotOrder(
      c, chatId, telegramUserId, customerName, phone, 'خدمت حضوری/توافقی', state, dtv.value
    );
  }

  if (state.step === 'awaiting_address' && (state.productId || state.mode === 'cart')) {
    const adv = validateAddress(text);
    if (!adv.ok) return reply(c, chatId, `${adv.message} برای انصراف /cancel را بزنید.`, undefined, undefined, { fresh: true });
    const phone = tgUser?.phone ?? '';
    if (!PHONE_RE.test(phone)) {
      await setState(c, telegramUserId, { ...state, step: 'awaiting_contact' });
      return reply(c, chatId, 'ابتدا شماره تماس خود را با دکمه زیر به اشتراک بگذارید.', {
        keyboard: [[{ text: 'ارسال شماره تماس', request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      });
    }
    return createBotOrder(c, chatId, telegramUserId, customerName, phone,
      state.province ? `استان ${state.province}، ${adv.value}` : adv.value, state);
  }
  if (state.step === 'awaiting_contact') {
    return reply(c, chatId, 'برای ادامه، شماره تماس خود را با دکمه «ارسال شماره تماس» به اشتراک بگذارید یا /cancel را بزنید.');
  }

  if (!state.step && text && !text.startsWith('/') && isCardPaymentSearch(text)) {
    return replyCardPaymentSearch();
  }

  if (text && !text.startsWith('/') && !(await checkRateLimit(c, 'telegram_freetext', telegramUserId, 10, 600))) {
    return reply(c, chatId, 'پیام‌های زیادی ارسال شده است؛ از منوی زیر انتخاب کنید.', mainMenu(c), undefined, { fresh: true });
  }
  return reply(c, chatId,
    'این پیام را متوجه نشدم. با تایپ / همه دستورها را می‌بینید؛ مثلاً /products برای محصولات و /orders برای سفارش‌ها. یا از منوی زیر انتخاب کنید:',
    mainMenu(c));
}
