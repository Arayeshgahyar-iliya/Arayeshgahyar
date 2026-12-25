import {
  newUlid,
  nowUtcIso,
} from '../../db/client';
import { recordOrderStatusEvent } from '../../db/salonAccess';
import {
  ensureProductCatalogEnhancements,
  generateNextProductSku,
  getDefaultCommissionRate,
  listProductCategories,
  normalizeSearchKeywords,
} from '../../db/storeCatalog';
import {
  readJsonBody,
  requireAnyAdminPermission,
  requirePermission,
  writeAuditLog,
} from '../../security';
import { maybeReleaseDiscountForCanceledGroup } from '../../discounts';
import type { AppContext } from '../../types';
import { normalizeProductName, productNameError } from '../../../../shared/productName';
import { invalidateBotCaches } from '../telegram/shared';
import type { AdminRouter } from './shared';

const VALID_ORDER_STAGES = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'canceled'] as const;
type OrderStage = (typeof VALID_ORDER_STAGES)[number];
const ORDER_TRANSITIONS: Record<OrderStage, OrderStage[]> = {
  pending: ['pending', 'confirmed', 'canceled'],
  confirmed: ['confirmed', 'preparing', 'shipped', 'canceled'],
  preparing: ['preparing', 'shipped', 'canceled'],
  shipped: ['shipped', 'delivered'],
  delivered: ['delivered'],
  canceled: ['canceled'],
};


const ORDER_STAGE_LABELS_FA: Record<OrderStage, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال‌شده',
  delivered: 'تحویل‌شده',
  canceled: 'لغوشده',
};

export function registerAdminStoreRoutes(router: AdminRouter): void {
  // Products CRUD
  router.post('/products', requirePermission('products.create'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const body = await readJsonBody(c);
    const name = normalizeProductName(body?.name);
    const category = String(body?.category ?? 'مراقبت مو و ریش').trim().slice(0, 80);
    const priceRaw = Number(body?.price ?? 0);
    const price = Number.isFinite(priceRaw) ? Math.max(10_000, Math.min(10_000_000_000, Math.floor(priceRaw))) : 0;
    const rawDiscount = body?.discountPrice !== undefined && body?.discountPrice !== null && body?.discountPrice !== ''
      ? Math.floor(Number(body.discountPrice))
      : null;
    const discountPrice = rawDiscount && rawDiscount > 0 && rawDiscount < price ? rawDiscount : null;
    const discountPercent = discountPrice ? Math.round(((price - discountPrice) / price) * 100) : 0;
    // SKU is always automatic and atomic; user input never sets it.
    const sku = await generateNextProductSku(c.env.DB);
    const stockRaw = Number(body?.stockQty ?? 20);
    const stockQty = Number.isFinite(stockRaw) ? Math.max(0, Math.min(1_000_000, Math.floor(stockRaw))) : 0;
    const supplyType = body?.supplyType === 'partner' ? 'partner' : 'warehouse';
    const sellerSalonId = supplyType === 'partner' ? String(body?.sellerSalonId ?? '').trim() : null;
    const defaultCommRate = await getDefaultCommissionRate(c.env.DB);
    const hasExplicitComm =
      body?.commissionRate !== undefined &&
      body?.commissionRate !== null &&
      body?.commissionRate !== '' &&
      Number.isFinite(Number(body.commissionRate));
    const commRate =
      supplyType === 'warehouse'
        ? 0
        : hasExplicitComm
          ? Math.max(0, Math.min(50, Math.floor(Number(body.commissionRate))))
          : defaultCommRate;
    const searchKeywords = normalizeSearchKeywords(body?.searchKeywords);
    const brand = String(body?.brand ?? '').trim().slice(0, 80);
    const deliveryType = ['physical', 'digital', 'service'].includes(String(body?.deliveryType))
      ? String(body?.deliveryType)
      : 'physical';

    const nameError = productNameError(name);
    if (nameError) return c.json({ error: 'invalid_name', message: nameError }, 400);

    let sellerName = 'انبار مرکزی آرایشگاه‌یار';
    let resolvedSalonId: string | null = null;
    if (supplyType === 'partner') {
      const salon = await c.env.DB.prepare(`SELECT id, name FROM salons WHERE id = ? OR slug = ?`)
        .bind(sellerSalonId ?? '', sellerSalonId ?? '')
        .first<{ id: string; name: string }>();
      if (!salon) return c.json({ error: 'seller_salon_not_found', message: 'سالن فروشنده پیدا نشد.' }, 404);
      resolvedSalonId = salon.id;
      sellerName = salon.name;
    }

    // Ensure category is registered in product_categories
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 100, 1, ?, ?)`
    )
      .bind(`cat-${newUlid().toLowerCase().slice(-8)}`, category, category, now, now)
      .run();

    const id = newUlid();
    const slug = `${supplyType}-${id.toLowerCase().slice(-8)}`;
    await c.env.DB.prepare(
      `INSERT INTO products (
        id, slug, sku, name, category, price, discount_price, discount_percent,
        supply_type, commission_rate, seller_salon_id, seller_name, description, search_keywords, stock_qty, brand, delivery_type, popularity, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 50, 1)`
    )
      .bind(
        id,
        slug,
        sku,
        name,
        category,
        price,
        discountPrice,
        discountPercent,
        supplyType,
        commRate,
        resolvedSalonId,
        sellerName,
        String(body?.description ?? `${name} عرضه‌شده توسط ${sellerName}`),
        searchKeywords,
        stockQty,
        brand,
        deliveryType
      )
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_PRODUCT_CREATED',
      targetType: 'products',
      targetId: id,
    });

    return c.json({ id, slug, sku, commissionRate: commRate, searchKeywords }, 201);
  });

  router.patch('/products/:id', requirePermission('products.edit'), async (c: AppContext) => {
    await ensureProductCatalogEnhancements(c.env.DB);
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const prod = await c.env.DB.prepare(`SELECT id, name, price, supply_type FROM products WHERE id = ? OR slug = ?`)
      .bind(id, id)
      .first<{ id: string; name: string; price: number; supply_type: string }>();
    if (!prod) return c.json({ error: 'not_found' }, 404);
    const requestedName = typeof body?.name === 'string' ? normalizeProductName(body.name) : null;
    // Existing long names keep working; only a new/changed name must be short.
    if (requestedName !== null && requestedName !== normalizeProductName(prod.name)) {
      const nameError = productNameError(requestedName);
      if (nameError) return c.json({ error: 'invalid_name', message: nameError }, 400);
    }

    const nextPrice =
      typeof body?.price === 'number' && Number.isFinite(body.price)
        ? Math.max(1000, Math.floor(body.price))
        : null;
    const effectivePrice = nextPrice ?? Number(prod.price);

    let nextDiscountPrice: number | null = null;
    let nextDiscountPercent = 0;
    const hasDiscountField = body?.discountPrice !== undefined;
    if (hasDiscountField) {
      const rawDisc = Number(body?.discountPrice);
      if (Number.isFinite(rawDisc) && rawDisc > 0 && rawDisc < effectivePrice) {
        nextDiscountPrice = Math.floor(rawDisc);
        nextDiscountPercent = Math.round(((effectivePrice - nextDiscountPrice) / effectivePrice) * 100);
      }
    }

    const nextComm =
      prod.supply_type === 'warehouse'
        ? 0
        : typeof body?.commissionRate === 'number'
          ? Math.max(0, Math.min(50, Math.floor(body.commissionRate)))
          : null;

    const nextCategory =
      typeof body?.category === 'string' && body.category.trim().length >= 2
        ? body.category.trim().slice(0, 80)
        : null;
    const nextDescription =
      typeof body?.description === 'string'
        ? body.description.trim().slice(0, 2000)
        : null;
    const hasSearchKeywords = body?.searchKeywords !== undefined;
    const nextSearchKeywords = hasSearchKeywords ? normalizeSearchKeywords(body?.searchKeywords) : null;

    if (nextCategory) {
      const now = nowUtcIso();
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 100, 1, ?, ?)`
      )
        .bind(`cat-${newUlid().toLowerCase().slice(-8)}`, nextCategory, nextCategory, now, now)
        .run();
    }

    if (hasDiscountField) {
      await c.env.DB.prepare(
        `UPDATE products
         SET name = COALESCE(?, name),
             category = COALESCE(?, category),
             description = COALESCE(?, description),
             search_keywords = CASE WHEN ? = 1 THEN ? ELSE search_keywords END,
             sku = COALESCE(?, sku),
             price = COALESCE(?, price),
             discount_price = ?,
             discount_percent = ?,
             stock_qty = COALESCE(?, stock_qty),
             commission_rate = COALESCE(?, commission_rate),
             is_active = COALESCE(?, is_active),
             updated_at = ?
         WHERE id = ?`
      )
        .bind(
          requestedName && requestedName.length >= 2 ? requestedName : null,
          nextCategory,
          nextDescription,
          hasSearchKeywords ? 1 : 0,
          nextSearchKeywords ?? '',
          null, // SKU immutable after creation
          nextPrice,
          nextDiscountPrice,
          nextDiscountPercent,
          typeof body?.stockQty === 'number' ? Math.max(0, Math.floor(body.stockQty)) : null,
          nextComm,
          typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
          nowUtcIso(),
          prod.id
        )
        .run();
    } else {
      await c.env.DB.prepare(
        `UPDATE products
         SET name = COALESCE(?, name),
             category = COALESCE(?, category),
             description = COALESCE(?, description),
             search_keywords = CASE WHEN ? = 1 THEN ? ELSE search_keywords END,
             sku = COALESCE(?, sku),
             price = COALESCE(?, price),
             stock_qty = COALESCE(?, stock_qty),
             commission_rate = COALESCE(?, commission_rate),
             is_active = COALESCE(?, is_active),
             updated_at = ?
         WHERE id = ?`
      )
        .bind(
          requestedName && requestedName.length >= 2 ? requestedName : null,
          nextCategory,
          nextDescription,
          hasSearchKeywords ? 1 : 0,
          nextSearchKeywords ?? '',
          null, // SKU immutable after creation
          nextPrice,
          typeof body?.stockQty === 'number' ? Math.max(0, Math.floor(body.stockQty)) : null,
          nextComm,
          typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : null,
          nowUtcIso(),
          prod.id
        )
        .run();
    }

    return c.json({ ok: true });
  });

  // Store Product Categories CRUD
  router.get('/store/categories', requireAnyAdminPermission(), async (c: AppContext) => {
    const categories = await listProductCategories(c.env.DB, false);
    return c.json({ categories });
  });

  router.post('/store/categories', requirePermission('products.create'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const body = await readJsonBody(c);
    const name = String(body?.name ?? '').trim().slice(0, 80);
    const shortLabel = String(body?.shortLabel ?? name).trim().slice(0, 80) || name;
    const sortOrder = Number.isFinite(Number(body?.sortOrder))
      ? Math.max(0, Math.min(9999, Math.floor(Number(body?.sortOrder))))
      : 70;

    if (name.length < 2) {
      return c.json({ error: 'invalid_name', message: 'نام دسته‌بندی باید حداقل ۲ حرف باشد.' }, 400);
    }

    const exists = await c.env.DB.prepare(
      `SELECT id FROM product_categories WHERE name = ?`
    )
      .bind(name)
      .first<{ id: string }>();
    if (exists) {
      return c.json({ error: 'duplicate_category', message: 'این دسته‌بندی قبلاً ثبت شده است.' }, 409);
    }

    const id = `cat-${newUlid().toLowerCase().slice(-8)}`;
    const now = nowUtcIso();
    await c.env.DB.prepare(
      `INSERT INTO product_categories (id, name, short_label, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    )
      .bind(id, name, shortLabel, sortOrder, now, now)
      .run();
    invalidateBotCaches();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_CATEGORY_CREATED',
      targetType: 'product_categories',
      targetId: id,
      metadata: { name },
    });

    return c.json({ ok: true, id, name, shortLabel, sortOrder }, 201);
  });

  router.patch('/store/categories/:id', requirePermission('products.edit'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const id = c.req.param('id') ?? '';
    const existing = await c.env.DB.prepare(
      `SELECT id, name, short_label, sort_order, is_active FROM product_categories WHERE id = ?`
    )
      .bind(id)
      .first<{ id: string; name: string; short_label: string; sort_order: number; is_active: number }>();

    if (!existing) {
      return c.json({ error: 'not_found', message: 'دسته‌بندی مورد نظر پیدا نشد.' }, 404);
    }

    const body = await readJsonBody(c);
    const nextName =
      typeof body?.name === 'string' && body.name.trim().length >= 2
        ? body.name.trim().slice(0, 80)
        : existing.name;
    const nextShortLabel =
      typeof body?.shortLabel === 'string' && body.shortLabel.trim().length >= 2
        ? body.shortLabel.trim().slice(0, 80)
        : nextName === existing.name
          ? existing.short_label
          : nextName;
    const nextSortOrder =
      body?.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
        ? Math.max(0, Math.min(9999, Math.floor(Number(body.sortOrder))))
        : existing.sort_order;
    const nextActive =
      typeof body?.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.is_active;

    if (nextName !== existing.name) {
      const conflict = await c.env.DB.prepare(
        `SELECT id FROM product_categories WHERE name = ? AND id != ?`
      )
        .bind(nextName, existing.id)
        .first<{ id: string }>();
      if (conflict) {
        return c.json({ error: 'duplicate_category', message: 'دسته‌بندی دیگری با این نام وجود دارد.' }, 409);
      }
    }

    const now = nowUtcIso();
    const stmts = [
      c.env.DB.prepare(
        `UPDATE product_categories SET name = ?, short_label = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`
      ).bind(nextName, nextShortLabel, nextSortOrder, nextActive, now, existing.id),
    ];

    if (nextName !== existing.name) {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET category = ?, updated_at = ? WHERE category = ?`
        ).bind(nextName, now, existing.name)
      );
    }

    await c.env.DB.batch(stmts);
    invalidateBotCaches();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_CATEGORY_UPDATED',
      targetType: 'product_categories',
      targetId: existing.id,
      metadata: { oldName: existing.name, newName: nextName, isActive: nextActive === 1 },
    });

    return c.json({ ok: true });
  });

  router.delete('/store/categories/:id', requirePermission('products.delete'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    await ensureProductCatalogEnhancements(c.env.DB);
    const id = c.req.param('id') ?? '';
    const reassignTo = (c.req.query('reassignTo') || '').trim().slice(0, 80);

    const existing = await c.env.DB.prepare(
      `SELECT id, name FROM product_categories WHERE id = ?`
    )
      .bind(id)
      .first<{ id: string; name: string }>();
    if (!existing) {
      return c.json({ error: 'not_found', message: 'دسته‌بندی مورد نظر پیدا نشد.' }, 404);
    }

    const countRow = await c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM products WHERE category = ? AND deleted_at IS NULL`
    )
      .bind(existing.name)
      .first<{ cnt: number }>();
    const productCount = Number(countRow?.cnt ?? 0);

    if (productCount > 0 && !reassignTo) {
      return c.json(
        {
          error: 'category_in_use',
          productCount,
          message: `این دسته‌بندی دارای ${productCount} محصول فعال است. ابتدا یک دسته‌بندی جایگزین انتخاب کنید.`,
        },
        409
      );
    }

    const now = nowUtcIso();
    const stmts = [];
    if (productCount > 0 && reassignTo) {
      if (reassignTo === existing.name) {
        return c.json({ error: 'invalid_reassign', message: 'دسته‌بندی جایگزین نباید با همین دسته یکسان باشد.' }, 400);
      }
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET category = ?, updated_at = ? WHERE category = ? AND deleted_at IS NULL`
        ).bind(reassignTo, now, existing.name)
      );
    }
    stmts.push(c.env.DB.prepare(`DELETE FROM product_categories WHERE id = ?`).bind(existing.id));
    await c.env.DB.batch(stmts);
    invalidateBotCaches();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_CATEGORY_DELETED',
      targetType: 'product_categories',
      targetId: existing.id,
      metadata: { name: existing.name, reassignedTo: reassignTo || null, movedProducts: productCount },
    });

    return c.json({ ok: true });
  });

  router.delete('/products/:id', requirePermission('products.delete'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    await c.env.DB.prepare(`UPDATE products SET is_active = 0, deleted_at = ?, updated_at = ? WHERE id = ? OR slug = ?`)
      .bind(nowUtcIso(), nowUtcIso(), id, id)
      .run();

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_PRODUCT_DELETED',
      targetType: 'products',
      targetId: id,
    });
    return c.json({ ok: true });
  });

  // Orders management with full lifecycle state machine & stock restoration on cancel
  router.patch('/orders/:id/status', requirePermission('orders.manage'), async (c: AppContext) => {
    const user = c.get('authUser')!;
    const id = c.req.param('id') ?? '';
    const body = await readJsonBody(c);
    const nextStage = String(body?.status ?? '') as OrderStage;
    if (!VALID_ORDER_STAGES.includes(nextStage)) {
      return c.json({ error: 'invalid_status', message: 'وضعیت انتخاب‌شده برای سفارش معتبر نیست.' }, 400);
    }

    const order = await c.env.DB.prepare(
      `SELECT id, order_code, order_group_id, product_id, quantity, customer_user_id,
              COALESCE(NULLIF(fulfillment_stage, ''), status) AS current_stage,
              status_history_json
       FROM store_orders WHERE id = ? AND deleted_at IS NULL`
    )
      .bind(id)
      .first<{
        id: string;
        order_code: string;
        order_group_id: string | null;
        product_id: string;
        quantity: number;
        customer_user_id: string | null;
        current_stage: OrderStage;
        status_history_json: string;
      }>();

    if (!order) return c.json({ error: 'not_found', message: 'سفارش یافت نشد.' }, 404);

    if (!ORDER_TRANSITIONS[order.current_stage]?.includes(nextStage)) {
      return c.json(
        { error: 'invalid_transition', message: 'این تغییر وضعیت برای سفارش مجاز نیست.' },
        400
      );
    }

    const trackingNote = body?.trackingNote !== undefined ? String(body.trackingNote).trim() : null;
    const trackingCodePost = body?.trackingCodePost !== undefined ? String(body.trackingCodePost).trim().slice(0, 64) : null;
    const rejectionReason = body?.rejectionReason !== undefined ? String(body.rejectionReason).trim().slice(0, 240) : null;
    const dbStatus = nextStage === 'preparing' ? 'confirmed' : nextStage;
    const now = nowUtcIso();

    let history: unknown[] = [];
    try {
      history = JSON.parse(order.status_history_json || '[]');
    } catch {
      history = [];
    }
    history.push({
      from: order.current_stage,
      to: nextStage,
      at: now,
      by: user.id,
      note: rejectionReason || trackingNote || trackingCodePost || '',
    });

    const stmts = [
      c.env.DB.prepare(
        `UPDATE store_orders
         SET status = ?,
             fulfillment_stage = ?,
             tracking_note = COALESCE(?, tracking_note),
             tracking_code_post = COALESCE(?, tracking_code_post),
             rejection_reason = COALESCE(?, rejection_reason),
             status_history_json = ?,
             updated_at = ?
         WHERE id = ? AND COALESCE(NULLIF(fulfillment_stage, ''), status) = ?`
      ).bind(
        dbStatus,
        nextStage,
        trackingNote,
        trackingCodePost,
        rejectionReason,
        JSON.stringify(history),
        now,
        order.id,
        order.current_stage
      ),
    ];

    if (nextStage === 'canceled' && order.current_stage !== 'canceled') {
      stmts.push(
        c.env.DB.prepare(
          `UPDATE products SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ? AND delivery_type = 'physical'`
        ).bind(order.quantity, now, order.product_id),
        c.env.DB.prepare(
          `UPDATE financial_ledger SET status = 'reversed' WHERE order_id = ?`
        ).bind(order.id)
      );
    }

    if (order.customer_user_id) {
      stmts.push(
        c.env.DB.prepare(
          `INSERT INTO notifications (id, user_id, channel, type, title, body, status, created_by)
           VALUES (?, ?, 'in_app', 'order_status', ?, ?, 'sent', ?)`
        ).bind(
          newUlid(),
          order.customer_user_id,
          'تغییر وضعیت سفارش',
          `وضعیت سفارش ${order.order_code} به «${ORDER_STAGE_LABELS_FA[nextStage]}» تغییر یافت.${trackingCodePost ? ` کد رهگیری پستی: ${trackingCodePost}` : ''}`,
          user.id
        )
      );
    }

    const [gateStmt, ...restStmts] = stmts;
    const gate = await gateStmt.run();
    if (gate.meta.changes !== 1) {
      return c.json(
        { error: 'invalid_transition', message: 'وضعیت سفارش هم‌زمان تغییر کرده است؛ صفحه را تازه‌سازی کنید.' },
        409
      );
    }
    if (restStmts.length) await c.env.DB.batch(restStmts);
    if (nextStage === 'canceled' && order.current_stage !== 'canceled') {
      // Refund the discount usage only if this was the last active line of
      // an unpaid group (no-op otherwise).
      await maybeReleaseDiscountForCanceledGroup(c.env.DB, order.order_group_id, {
        actorUserId: user.id,
        actorRole: user.role,
      });
    }
    await recordOrderStatusEvent(c.env.DB, {
      orderId: order.id,
      fromStatus: order.current_stage,
      toStatus: nextStage,
      actorUserId: user.id,
      actorRole: user.role,
      note: rejectionReason || trackingNote || trackingCodePost || ORDER_STAGE_LABELS_FA[nextStage],
    });

    await writeAuditLog(c, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'ADMIN_ORDER_STATUS',
      targetType: 'store_orders',
      targetId: order.id,
      metadata: { from: order.current_stage, to: nextStage, trackingCodePost },
    });

    return c.json({ ok: true, status: nextStage });
  });
}
