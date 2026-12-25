import {
  DiscountError,
  evaluateDiscount,
} from '../../discounts';
import type { AppContext } from '../../types';
import { linkedUserId } from './account';
import {
  SHIPPING_FEE_TOMAN,
  homeRow,
  effectivePrice,
  FREE_SHIPPING_FROM_TOMAN,
  reply,
  faNum,
} from './shared';
import type { CartLine, InlineButton } from './shared';

export async function cartLines(c: AppContext, telegramUserId: string): Promise<CartLine[]> {
  const rows = await c.env.DB.prepare(
    `SELECT ci.product_id, ci.quantity, p.name, p.category, p.price, p.discount_price,
            p.stock_qty, p.delivery_type, p.is_active, p.deleted_at
       FROM telegram_cart_items ci JOIN products p ON p.id = ci.product_id
      WHERE ci.telegram_user_id = ? ORDER BY ci.created_at`
  ).bind(telegramUserId).all<CartLine>();
  return rows.results;
}

export function cartTotals(lines: CartLine[]) {
  let subtotal = 0; let hasPhysical = false; let valid = true;
  for (const l of lines) {
    if (!l.is_active || l.deleted_at) valid = false;
    if (l.delivery_type === 'physical') {
      hasPhysical = true;
      if (l.stock_qty < l.quantity) valid = false;
    }
    subtotal += effectivePrice(l) * (l.delivery_type === 'physical' ? l.quantity : 1);
  }
  const shipping = !hasPhysical || subtotal >= FREE_SHIPPING_FROM_TOMAN ? 0 : SHIPPING_FEE_TOMAN;
  return { subtotal, shipping, total: subtotal + shipping, valid };
}

export async function discountUserKey(c: AppContext, telegramUserId: string): Promise<string> {
  const linked = await linkedUserId(c, telegramUserId);
  return linked ? `user:${linked}` : `tg:${telegramUserId}`;
}

export function cartDiscountLines(lines: CartLine[]) {
  return lines.map((l) => ({
    productId: l.product_id,
    category: l.category,
    lineTotal: effectivePrice(l) * (l.delivery_type === 'physical' ? l.quantity : 1),
  }));
}

export async function getCartDiscount(c: AppContext, telegramUserId: string) {
  return c.env.DB.prepare(
    `SELECT discount_code_id, code FROM telegram_cart_discounts WHERE telegram_user_id = ?`
  )
    .bind(telegramUserId)
    .first<{ discount_code_id: string; code: string }>();
}

export async function clearCartDiscount(c: AppContext, telegramUserId: string) {
  await c.env.DB.prepare(`DELETE FROM telegram_cart_discounts WHERE telegram_user_id = ?`)
    .bind(telegramUserId)
    .run();
}

/** Evaluate the applied cart code without reserving; null when none applied. */
export async function evaluateCartDiscount(c: AppContext, telegramUserId: string, lines: CartLine[]) {
  const applied = await getCartDiscount(c, telegramUserId);
  if (!applied) return null;
  try {
    const evaluated = await evaluateDiscount(
      c.env.DB,
      applied.code,
      cartDiscountLines(lines),
      await discountUserKey(c, telegramUserId),
      // Telegram users are identified (and failed attempts are rate
      // limited), so precise Persian reasons are safe here.
      { preciseErrors: true }
    );
    return {
      code: evaluated.code,
      discountAmount: evaluated.discountAmount,
      occasion: evaluated.occasion,
      error: null as string | null,
    };
  } catch (err) {
    if (err instanceof DiscountError) {
      return { code: applied.code, discountAmount: 0, occasion: '', error: err.message };
    }
    throw err;
  }
}

export async function showCart(c: AppContext, chatId: string, telegramUserId: string, callbackQueryId?: string, notice?: string) {
  const lines = await cartLines(c, telegramUserId);
  if (!lines.length) {
    // An emptied cart drops its applied code with it.
    await clearCartDiscount(c, telegramUserId);
    return reply(c, chatId, notice ? `${notice}\nسبد خرید شما خالی است.` : '🧺 سبد خرید شما خالی است.', {
      inline_keyboard: [[{ text: 'مشاهده محصولات', callback_data: 'products' }], homeRow],
    }, callbackQueryId);
  }
  const t = cartTotals(lines);
  const discount = await evaluateCartDiscount(c, telegramUserId, lines);
  const discountAmount = discount && !discount.error ? discount.discountAmount : 0;
  const text = [
    ...(notice ? [notice, ''] : []),
    'سبد خرید شما', '',
    ...lines.map((l) => {
      const qty = l.delivery_type === 'physical' ? l.quantity : 1;
      const warn = !l.is_active || l.deleted_at
        ? ' ⚠️ ناموجود'
        : l.delivery_type === 'physical' && l.stock_qty < l.quantity
          ? ` ⚠️ موجودی فقط ${faNum(l.stock_qty)}`
          : '';
      return `• ${l.name} × ${faNum(qty)} — ${faNum(effectivePrice(l) * qty)} تومان${warn}`;
    }),
    '',
    `جمع کالا: ${faNum(t.subtotal)} تومان`,
    `هزینه ارسال: ${t.shipping === 0 ? 'رایگان' : `${faNum(t.shipping)} تومان`}`,
    ...(discount && !discount.error
      ? [`کد تخفیف ${discount.code}${discount.occasion ? ` (${discount.occasion})` : ''}: −${faNum(discountAmount)} تومان`]
      : []),
    ...(discount?.error
      ? [`⚠️ کد تخفیف ${discount.code} اعمال نمی‌شود: ${discount.error} کد را حذف یا سبد را اصلاح کنید.`]
      : []),
    `قابل پرداخت: ${faNum(t.total - discountAmount)} تومان`,
  ].join('\n');
  const buttons: InlineButton[][] = [];
  for (const l of lines.slice(0, 10)) {
    const row: InlineButton[] = [{ text: l.name.slice(0, 24), callback_data: `p:${l.product_id}` }];
    if (l.delivery_type === 'physical') {
      row.push({ text: '➖', callback_data: `cartdec:${l.product_id}` });
      row.push({ text: faNum(l.quantity), callback_data: 'cart' });
      row.push({ text: '➕', callback_data: `cartinc:${l.product_id}` });
    }
    row.push({ text: '🗑', callback_data: `cartdel:${l.product_id}` });
    buttons.push(row);
  }
  if (discount) {
    buttons.push([
      { text: 'تغییر کد تخفیف', callback_data: 'discount' },
      { text: 'حذف کد تخفیف', callback_data: 'discountdel' },
    ]);
  } else {
    buttons.push([{ text: 'کد تخفیف', callback_data: 'discount' }]);
  }
  if (t.valid) buttons.push([{ text: 'ثبت سفارش و پرداخت', callback_data: 'checkout' }]);
  buttons.push([
    { text: 'ادامه خرید', callback_data: 'products' },
    { text: 'خالی‌کردن سبد خرید', callback_data: 'cartclear' },
  ]);
  buttons.push(homeRow);
  return reply(c, chatId, text, { inline_keyboard: buttons }, callbackQueryId);
}
