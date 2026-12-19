import type { D1DatabaseLike } from './client';
import { nowUtcIso } from './client';

export interface DeleteSalonResult {
  ok: true;
  mode: 'soft' | 'permanent';
  salonId: string;
  salonName: string;
}

export interface DeleteSalonConflict {
  ok: false;
  code: 'not_found' | 'salon_has_records';
  message: string;
  counts?: {
    appointments: number;
    orders: number;
    ledger: number;
    products: number;
  };
}

export async function deleteSalonSafely(
  db: D1DatabaseLike,
  salonKey: string,
  mode: 'soft' | 'permanent'
): Promise<DeleteSalonResult | DeleteSalonConflict> {
  const salon = await db
    .prepare(`SELECT id, name FROM salons WHERE (id = ? OR slug = ?) AND deleted_at IS NULL`)
    .bind(salonKey, salonKey)
    .first<{ id: string; name: string }>();

  if (!salon) {
    return {
      ok: false,
      code: 'not_found',
      message: 'آرایشگاه مورد نظر یافت نشد یا قبلاً حذف شده است.',
    };
  }

  const now = nowUtcIso();

  if (mode === 'permanent') {
    const [apptCount, orderCount, ledgerCount, prodCount] = await Promise.all([
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM appointments WHERE salon_id = ?`)
        .bind(salon.id)
        .first<{ cnt: number }>(),
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM store_orders WHERE seller_salon_id = ?`)
        .bind(salon.id)
        .first<{ cnt: number }>(),
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM financial_ledger WHERE salon_id = ?`)
        .bind(salon.id)
        .first<{ cnt: number }>(),
      db
        .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE seller_salon_id = ?`)
        .bind(salon.id)
        .first<{ cnt: number }>(),
    ]);

    const counts = {
      appointments: Number(apptCount?.cnt ?? 0),
      orders: Number(orderCount?.cnt ?? 0),
      ledger: Number(ledgerCount?.cnt ?? 0),
      products: Number(prodCount?.cnt ?? 0),
    };

    if (counts.appointments > 0 || counts.orders > 0 || counts.ledger > 0 || counts.products > 0) {
      return {
        ok: false,
        code: 'salon_has_records',
        message:
          'این آرایشگاه دارای نوبت، سفارش، سند مالی یا محصول ثبت‌شده است و برای حفظ سوابق قابل پاک‌سازی کامل نیست. لطفاً از گزینه «حذف از سایت» استفاده کنید تا به‌طور کامل از سایت و فهرست‌ها حذف شود.',
        counts,
      };
    }

    await db.batch([
      db.prepare(`DELETE FROM saved_salons WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM salon_memberships WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM time_slots WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM reviews WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM salon_gallery WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM salon_working_hours WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM salon_services WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`DELETE FROM salon_barbers WHERE salon_id = ?`).bind(salon.id),
      db.prepare(`UPDATE complaints SET salon_id = NULL WHERE salon_id = ?`).bind(salon.id),
      db
        .prepare(`UPDATE partner_applications SET approved_salon_id = NULL WHERE approved_salon_id = ?`)
        .bind(salon.id),
      db.prepare(`UPDATE users SET salon_id = NULL, updated_at = ? WHERE salon_id = ?`).bind(now, salon.id),
      db.prepare(`DELETE FROM salons WHERE id = ?`).bind(salon.id),
    ]);

    return { ok: true, mode: 'permanent', salonId: salon.id, salonName: salon.name };
  }

  // Safe soft delete: hides completely from site & all panels while preserving historical integrity
  await db.batch([
    db
      .prepare(
        `UPDATE salons
         SET deleted_at = ?, is_archived = 1, archived_at = COALESCE(archived_at, ?),
             is_open = 0, status = 'suspended', updated_at = ?
         WHERE id = ?`
      )
      .bind(now, now, now, salon.id),
    db
      .prepare(`UPDATE salon_services SET is_active = 0, deleted_at = ?, updated_at = ? WHERE salon_id = ? AND deleted_at IS NULL`)
      .bind(now, now, salon.id),
    db
      .prepare(`UPDATE salon_barbers SET is_active = 0, deleted_at = ?, updated_at = ? WHERE salon_id = ? AND deleted_at IS NULL`)
      .bind(now, now, salon.id),
    db
      .prepare(`UPDATE products SET is_active = 0, deleted_at = ?, updated_at = ? WHERE seller_salon_id = ? AND deleted_at IS NULL`)
      .bind(now, now, salon.id),
    db
      .prepare(`UPDATE salon_memberships SET is_active = 0, updated_at = ? WHERE salon_id = ?`)
      .bind(now, salon.id),
    db.prepare(`DELETE FROM saved_salons WHERE salon_id = ?`).bind(salon.id),
    db
      .prepare(`DELETE FROM time_slots WHERE salon_id = ? AND status IN ('available', 'held')`)
      .bind(salon.id),
    db
      .prepare(`UPDATE users SET salon_id = NULL, updated_at = ? WHERE salon_id = ?`)
      .bind(now, salon.id),
  ]);

  return { ok: true, mode: 'soft', salonId: salon.id, salonName: salon.name };
}
