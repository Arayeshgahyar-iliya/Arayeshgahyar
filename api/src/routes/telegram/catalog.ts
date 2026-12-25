import type { AppContext } from '../../types';
import { syncLinkedFavorites } from '../../favorites';
import { mainMenu, miniAppUrl, listCategories, homeRow, effectivePrice, reply, errorReply, faNum, styleButtons, shortText, chunkText } from './shared';
import type { InlineButton, ProductRow } from './shared';

interface ProductFilter { category?: string; categoryId?: string; query?: string }

const SEARCH_SYNONYMS: string[][] = [
  ['کارت به کارت', 'رسید', 'پرداخت', 'واریز', 'فیش', 'تراکنش', 'کارت'],
  ['ریش تراش', 'ریشتراش', 'ماشین اصلاح', 'تریمر', 'خط زن', 'کلیپر', 'موزر'],
  ['قیچی', 'پیتاژ'],
  ['سفارش', 'خرید', 'ارسال'],
  ['نوبت', 'رزرو'],
];
export function normalizeBotSearch(raw: string): string {
  return raw.replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0670]/g, '').replace(/\u200c/g, ' ')
    .replace(/[-_.,،;/\\()[\]{}|:!?«»"'`~]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}
function likePattern(raw: string): string {
  return `%${normalizeBotSearch(raw).replace(/[%_\\]/g, '\\$&')}%`;
}
export function isCardPaymentSearch(raw: string): boolean {
  const q = normalizeBotSearch(raw);
  const compact = q.replace(/\s+/g, '');
  // Bare «کارت» counts only as its own word, so unrelated words stay products.
  if (q.split(' ').includes('کارت')) return true;
  return ['کارت به کارت', 'رسید', 'پرداخت', 'واریز', 'فیش', 'تراکنش', 'شماره کارت', 'صاحب کارت', 'کارت بانکی']
    .some((t) => q.includes(t) || compact.includes(t.replace(/\s+/g, '')));
}

export async function showProducts(
  c: AppContext,
  chatId: string,
  callbackQueryId?: string,
  page = 0,
  filter: ProductFilter = {}
) {
  const pageSize = 8;
  const safePage = Math.min(1000, Math.max(0, Math.floor(Number.isFinite(page) ? page : 0) || 0));
  const where = ['is_active = 1', 'deleted_at IS NULL', "(delivery_type != 'physical' OR stock_qty > 0)"];
  const binds: Array<string | number> = [];
  if (filter.category) { where.push('category = ?'); binds.push(filter.category); }
  if (filter.query) {
    const norm = normalizeBotSearch(filter.query);
    const groups = SEARCH_SYNONYMS.filter((g) => g.some((t) => norm.includes(t)));
    const terms = groups.length ? [...new Set(groups.flat())] : norm.split(' ').filter(Boolean);
    const clauses = terms.map(() =>
      `(REPLACE(REPLACE(REPLACE(name,'ي','ی'),'ك','ک'),'‌',' ') LIKE ? ESCAPE '\\'
        OR REPLACE(REPLACE(COALESCE(brand,''),'ي','ی'),'ك','ک') LIKE ? ESCAPE '\\'
        OR REPLACE(REPLACE(category,'ي','ی'),'ك','ک') LIKE ? ESCAPE '\\'
        OR REPLACE(REPLACE(COALESCE(search_keywords,''),'ي','ی'),'ك','ک') LIKE ? ESCAPE '\\'
        OR REPLACE(REPLACE(COALESCE(description,''),'ي','ی'),'ك','ک') LIKE ? ESCAPE '\\')`);
    where.push(`(${clauses.join(groups.length ? ' OR ' : ' AND ')})`);
    for (const term of terms) { const pat = likePattern(term); binds.push(pat, pat, pat, pat, pat); }
  }
  const rows = await c.env.DB.prepare(
    `SELECT id, name, price, discount_price, stock_qty, delivery_type, telegram_photo_file_id, cover_image_key
       FROM products WHERE ${where.join(' AND ')}
      ORDER BY popularity DESC, created_at DESC
      LIMIT ? OFFSET ?`
  )
    .bind(...binds, pageSize + 1, safePage * pageSize)
    .all<{
      id: string; name: string; price: number; discount_price: number | null;
      stock_qty: number; delivery_type: string;
      telegram_photo_file_id: string | null; cover_image_key: string;
    }>();
  const hasNext = rows.results.length > pageSize;
  const items = rows.results.slice(0, pageSize);
  const title = filter.query
    ? `نتیجه جستجوی «${filter.query}»`
    : filter.category
      ? `دسته «${filter.category}»`
      : 'محصولات فروشگاه آرایشگاه‌یار';
  if (items.length === 0) {
    return errorReply(c, chatId, `${title}: محصولی پیدا نشد. دسته دیگری را ببینید یا جستجوی تازه‌ای انجام دهید.`, {
      inline_keyboard: [
        [{ text: 'دسته‌بندی‌ها', callback_data: 'cats' }, { text: 'جستجوی دیگر', callback_data: 'search' }],
        homeRow,
      ],
    }, callbackQueryId);
  }
  // Long names stay readable: clean word-boundary summary in the list,
  // full name and description on the product page itself.
  const buttons: InlineButton[][] = items.map((p) => [
    { text: `${shortText(p.name, 52)} — ${faNum(effectivePrice(p))} تومان`,
      callback_data: `p:${p.id}` },
  ]);
  const nav: InlineButton[] = [];
  const pageCb = (pg: number) =>
    filter.categoryId
      ? `cat:${filter.categoryId}:${pg}`
      : filter.query
        ? `searchpage:${pg}`
        : `products:${pg}`;
  if (safePage > 0) nav.push({ text: '⬅️ قبلی', callback_data: pageCb(safePage - 1) });
  if (hasNext) nav.push({ text: 'بعدی ➡️', callback_data: pageCb(safePage + 1) });
  if (nav.length) buttons.push(nav);
  buttons.push([
    { text: 'سبد خرید', callback_data: 'cart' },
    { text: 'همه در سایت', url: `${c.env.APP_ORIGIN.replace(/\/$/, '')}/store` },
  ]);
  buttons.push(homeRow);
  return reply(
    c, chatId,
    `${title} — صفحه ${faNum(safePage + 1)}\nقیمت و موجودی لحظه‌ای از سایت است:`,
    { inline_keyboard: buttons }, callbackQueryId
  );
}

export async function showCategories(c: AppContext, chatId: string, callbackQueryId?: string) {
  const cats = await listCategories(c);
  if (!cats.length) return showProducts(c, chatId, callbackQueryId);
  const buttons: InlineButton[][] = [];
  for (let i = 0; i < cats.length; i += 2) {
    buttons.push(cats.slice(i, i + 2).map((cat) => ({
      text: cat.name, callback_data: `cat:${cat.id}:0`,
    })));
  }
  buttons.push([{ text: 'همه محصولات', callback_data: 'products' }, { text: 'جستجو', callback_data: 'search' }]);
  buttons.push(homeRow);
  return reply(c, chatId, 'یک دسته را انتخاب کنید:', { inline_keyboard: buttons }, callbackQueryId);
}

export async function showFavorites(c: AppContext, chatId: string, telegramUserId: string, callbackQueryId?: string) {
  // Linked accounts share one favorites list with the site; unlinked
  // bot users are unaffected (sync is a no-op for them).
  await syncLinkedFavorites(c.env.DB, { telegramUserId });
  const rows = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.price, p.discount_price
       FROM telegram_favorites f JOIN products p ON p.id = f.product_id
      WHERE f.telegram_user_id = ? AND p.is_active = 1 AND p.deleted_at IS NULL
      ORDER BY f.created_at DESC LIMIT 20`
  ).bind(telegramUserId).all<{ id: string; name: string; price: number; discount_price: number | null }>();
  if (!rows.results.length) {
    return reply(c, chatId, '❤️ هنوز محصولی به علاقه‌مندی‌ها اضافه نکرده‌اید؛ روی صفحه هر محصول دکمه «علاقه‌مندی» را بزنید.', {
      inline_keyboard: [[{ text: 'محصولات', callback_data: 'products' }], homeRow],
    }, callbackQueryId);
  }
  const buttons: InlineButton[][] = rows.results.map((p) => [
    { text: `${shortText(p.name, 48)} — ${faNum(effectivePrice(p))} تومان`, callback_data: `p:${p.id}` },
    { text: '➕', callback_data: `cartadd:${p.id}` },
  ]);
  buttons.push([{ text: 'سبد خرید', callback_data: 'cart' }], homeRow);
  return reply(c, chatId, '❤️ علاقه‌مندی‌های شما:', { inline_keyboard: buttons }, callbackQueryId);
}

export async function showProduct(c: AppContext, chatId: string, productId: string, callbackQueryId?: string) {
  const p = await c.env.DB.prepare(
    `SELECT id, name, category, price, discount_price, supply_type, commission_rate,
            seller_salon_id, seller_name, description, stock_qty,
            delivery_type, brand, telegram_photo_file_id, digital_file_id, digital_file_type, cover_image_key, card_image_key, cover_focal_x, cover_focal_y, cover_zoom
       FROM products WHERE id = ? AND is_active = 1 AND deleted_at IS NULL`
  )
    .bind(productId)
    .first<ProductRow>();
  if (!p) return errorReply(c, chatId, 'محصول نمایش داده نشد؛ این محصول یافت نشد یا غیرفعال شده است.', mainMenu(c), callbackQueryId);

  const price = effectivePrice(p);
  const typeFa = { physical: 'فیزیکی', digital: 'دیجیتال', service: 'خدماتی' }[p.delivery_type];
  const lines = [
    p.name,
    p.brand ? `برند: ${p.brand}` : '',
    '',
    (p.description ?? '').trim(),
    '',
    `قیمت: ${faNum(price)} تومان`,
    `نوع تحویل: ${typeFa}`,
    `فروشنده: ${p.seller_name}`,
    p.delivery_type === 'physical'
      ? p.stock_qty > 0
        ? `موجودی: ${faNum(p.stock_qty)} عدد`
        : 'موجودی: ناموجود'
      : '',
  ].filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''));
  const buttons: InlineButton[][] = [];
  if (p.delivery_type !== 'physical') {
    buttons.push([{ text: 'خرید همین محصول', callback_data: `buy:${p.id}:1` }]);
  } else if (p.stock_qty > 0) {
    buttons.push([1, 2, 3].map((q) => ({ text: `خرید ${faNum(q)} عدد`, callback_data: `buy:${p.id}:${q}` })));
  }
  buttons.push([
    { text: 'افزودن به سبد', callback_data: `cartadd:${p.id}` },
    { text: 'علاقه‌مندی', callback_data: `fav:${p.id}` },
  ]);
  buttons.push([{ text: '✨ خرید همین محصول در مینی‌اپ', web_app: { url: miniAppUrl(c, 'shop', p.id) } }]);
  buttons.push([
    { text: 'بازگشت به محصولات', callback_data: 'products' },
    { text: 'مشاهده در سایت', url: `${c.env.APP_ORIGIN.replace(/\/$/, '')}/product/${encodeURIComponent(p.id)}` },
  ]);
  const fullText = lines.join('\n');
  // Photo captions cap at 1024 chars in Telegram: keep a clean summary
  // on the photo and send the complete text as follow-up message(s),
  // so long names/descriptions are never cut mid-word or lost.
  const caption = fullText.length <= 1024
    ? fullText
    : [shortText(p.name, 120), p.brand ? `برند: ${p.brand}` : '', `قیمت: ${faNum(price)} تومان`, 'توضیح کامل در پیام بعدی آمده است.']
        .filter(Boolean).join('\n');
  const coverKey = (p as ProductRow & { card_image_key?: string; cover_image_key?: string }).card_image_key || (p as ProductRow & { cover_image_key?: string }).cover_image_key || '';
  const origin = c.env.APP_ORIGIN.replace(/\/$/, '');
  const photoRef = (coverKey
      ? coverKey.startsWith('http') ? coverKey
        : coverKey.startsWith('/') ? `${origin}${coverKey}`
        : `${origin}/api/v1/media/${encodeURIComponent(coverKey)}`
      : '')
    || p.telegram_photo_file_id || '';
  if (photoRef) {
    const token = c.env.TELEGRAM_BOT_TOKEN?.trim();
    if (token) {
      if (callbackQueryId) {
        await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ callback_query_id: callbackQueryId }),
        }).catch(() => undefined);
      }
      await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          photo: photoRef,
          caption,
          ...(fullText.length <= 1024
            ? { reply_markup: styleButtons({ inline_keyboard: buttons }) }
            : {}),
        }),
      }).catch(() => undefined);
      if (fullText.length > 1024) {
        const chunks = chunkText(fullText);
        for (let i = 0; i < chunks.length; i += 1) {
          await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: chunks[i],
              ...(i === chunks.length - 1
                ? { reply_markup: styleButtons({ inline_keyboard: buttons }) }
                : {}),
            }),
          }).catch(() => undefined);
        }
      }
      return c.json({ ok: true });
    }
    return c.json({
      method: 'sendPhoto',
      chat_id: chatId,
      photo: photoRef,
      caption,
      reply_markup: styleButtons({ inline_keyboard: buttons }),
    });
  }
  const chunks = chunkText(`جای عکس «${shortText(p.name, 120)}»\nعکس این محصول هنوز ثبت نشده است.\n\n${fullText}`);
  let last: Response | undefined;
  for (let i = 0; i < chunks.length; i += 1) {
    last = await reply(c, chatId, chunks[i],
      i === chunks.length - 1 ? { inline_keyboard: buttons } : undefined,
      i === 0 ? callbackQueryId : undefined);
  }
  return last ?? reply(c, chatId, fullText, { inline_keyboard: buttons }, callbackQueryId);
}
