import { D1DatabaseLike, newUlid, nowUtcIso } from './client';
import { generateUniqueCode } from '../codes';
import { DbAppointment, DbSalonService } from './types';

export interface BookSlotInput {
  salonId: string;
  barberId: string;
  slotId: string;
  customerUserId: string | null;
  guestSessionId: string | null;
  customerName: string;
  customerPhone: string;
  customerTelegram?: string | null;
  notifyTelegram?: boolean;
  customerNote?: string | null;
  serviceIds: string[];
}

export type BookSlotResult =
  | { ok: true; appointment: DbAppointment }
  | { ok: false; code: 'INVALID_SERVICES' | 'SLOT_UNAVAILABLE' | 'AUTH_OR_GUEST_REQUIRED'; message: string };

/**
 * Reserves an available (or expired-held / caller-held) time slot and inserts the
 * appointment inside a single D1 batch transaction.
 * Total price and duration are calculated strictly from DB `salon_services`.
 */
export async function bookTimeSlotAtomic(
  db: D1DatabaseLike,
  input: BookSlotInput
): Promise<BookSlotResult> {
  if (!input.customerUserId && !input.guestSessionId) {
    return {
      ok: false,
      code: 'AUTH_OR_GUEST_REQUIRED',
      message: 'شناسه کاربری یا نشست مهمان برای ثبت نوبت الزامی است.',
    };
  }

  if (input.serviceIds.length === 0) {
    return { ok: false, code: 'INVALID_SERVICES', message: 'حداقل یک خدمت باید انتخاب شود.' };
  }

  const uniqueServiceIds = Array.from(new Set(input.serviceIds));
  if (uniqueServiceIds.length > 10) {
    return { ok: false, code: 'INVALID_SERVICES', message: 'حداکثر ۱۰ خدمت در هر نوبت قابل انتخاب است.' };
  }
  const placeholders = uniqueServiceIds.map(() => '?').join(', ');

  const servicesRes = await db
    .prepare(
      `SELECT id, salon_id, code, name, duration_mins, price, is_active, sort_order, created_at, updated_at, deleted_at
       FROM salon_services
       WHERE salon_id = ? AND is_active = 1 AND deleted_at IS NULL AND id IN (${placeholders})`
    )
    .bind(input.salonId, ...uniqueServiceIds)
    .all<DbSalonService>();

  if (servicesRes.results.length !== uniqueServiceIds.length) {
    return {
      ok: false,
      code: 'INVALID_SERVICES',
      message: 'یک یا چند خدمت انتخاب‌شده معتبر یا فعال نیست.',
    };
  }

  const slotRow = await db
    .prepare(
      `SELECT ts.id, ts.salon_id, ts.barber_id, ts.start_at, ts.end_at, ts.status,
              ts.held_until, ts.held_by_user_id, ts.held_by_guest_id,
              sb.name AS barber_name
       FROM time_slots ts
       JOIN salon_barbers sb ON sb.id = ts.barber_id
       JOIN salons s ON s.id = ts.salon_id
       WHERE ts.id = ? AND ts.salon_id = ? AND ts.barber_id = ?
         AND ts.deleted_at IS NULL AND sb.deleted_at IS NULL AND sb.is_active = 1
         AND s.deleted_at IS NULL AND s.status = 'active'
         AND COALESCE(s.is_archived, 0) = 0 AND s.archived_at IS NULL`
    )
    .bind(input.slotId, input.salonId, input.barberId)
    .first<{
      id: string;
      salon_id: string;
      barber_id: string;
      start_at: string;
      end_at: string;
      status: string;
      held_until: string | null;
      held_by_user_id: string | null;
      held_by_guest_id: string | null;
      barber_name: string;
    }>();

  const now = nowUtcIso();
  if (slotRow && slotRow.start_at <= now) {
    return {
      ok: false,
      code: 'SLOT_UNAVAILABLE',
      message: 'این بازه زمانی گذشته است؛ بازه دیگری انتخاب کنید.',
    };
  }
  const isAvailable =
    slotRow &&
    (slotRow.status === 'available' ||
      (slotRow.status === 'held' &&
        ((slotRow.held_until && slotRow.held_until <= now) ||
          (input.customerUserId && slotRow.held_by_user_id === input.customerUserId) ||
          (input.guestSessionId && slotRow.held_by_guest_id === input.guestSessionId))));

  if (!slotRow || !isAvailable) {
    return {
      ok: false,
      code: 'SLOT_UNAVAILABLE',
      message: 'این بازه زمانی دیگر آزاد نیست.',
    };
  }

  const totalPrice = servicesRes.results.reduce((sum, s) => sum + s.price, 0);
  const totalDurationMins = servicesRes.results.reduce((sum, s) => sum + s.duration_mins, 0);
  const slotMinutes =
    (new Date(slotRow.end_at).getTime() - new Date(slotRow.start_at).getTime()) / 60_000;
  if (Number.isFinite(slotMinutes) && totalDurationMins > slotMinutes) {
    return {
      ok: false,
      code: 'INVALID_SERVICES',
      message: 'مجموع مدت خدمات انتخابی از مدت این بازه زمانی بیشتر است؛ بازه طولانی‌تر یا خدمات کمتری انتخاب کنید.',
    };
  }
  const servicesText = servicesRes.results.map((s) => s.name).join('، ');
  const appointmentId = newUlid();
  const bookingCode = await generateUniqueCode(db as never, 'appointments.booking_code', 'AY');
  const statusHistoryJson = JSON.stringify([{ status: 'pending', at: now }]);
  const serviceIdsJson = JSON.stringify(uniqueServiceIds);

  const claimCondition = `(
    status = 'available'
    OR (status = 'held' AND (held_until <= ? OR held_by_user_id = ? OR held_by_guest_id = ?))
  )`;

  const insertAppointmentStmt = db
    .prepare(
      `INSERT INTO appointments (
        id, booking_code, salon_id, barber_id, slot_id, customer_user_id, guest_session_id,
        customer_name, customer_phone, customer_telegram, notify_telegram, customer_note,
        service_ids_json, services_text, barber_name, start_at, duration_mins, price,
        status, status_history_json, reviewed, created_at, updated_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM time_slots
        WHERE id = ? AND salon_id = ? AND barber_id = ? AND deleted_at IS NULL AND ${claimCondition}
      )
      AND NOT EXISTS (
        SELECT 1 FROM appointments a
         WHERE a.barber_id = ? AND a.deleted_at IS NULL
           AND a.status IN ('pending', 'approved', 'upcoming', 'completed')
           AND datetime(a.start_at) < datetime(?, '+' || ? || ' minutes')
           AND datetime(?) < datetime(a.start_at, '+' || a.duration_mins || ' minutes')
      )`
    )
    .bind(
      appointmentId,
      bookingCode,
      input.salonId,
      input.barberId,
      input.slotId,
      input.customerUserId,
      input.guestSessionId,
      input.customerName.trim(),
      input.customerPhone.trim(),
      input.customerTelegram ? input.customerTelegram.trim() : null,
      input.notifyTelegram === false ? 0 : 1,
      input.customerNote ? input.customerNote.trim() : null,
      serviceIdsJson,
      servicesText,
      slotRow.barber_name,
      slotRow.start_at,
      totalDurationMins,
      totalPrice,
      statusHistoryJson,
      now,
      now,
      input.slotId,
      input.salonId,
      input.barberId,
      now,
      input.customerUserId ?? '__none__',
      input.guestSessionId ?? '__none__',
      input.barberId,
      slotRow.start_at,
      totalDurationMins,
      slotRow.start_at
    );

  const claimSlotStmt = db
    .prepare(
      `UPDATE time_slots
       SET status = 'booked', held_until = NULL, held_by_user_id = NULL, held_by_guest_id = NULL, updated_at = ?
       WHERE id = ? AND salon_id = ? AND barber_id = ? AND deleted_at IS NULL AND ${claimCondition}
         AND NOT EXISTS (
           SELECT 1 FROM appointments a
            WHERE a.id <> ? AND a.barber_id = ? AND a.deleted_at IS NULL
              AND a.status IN ('pending', 'approved', 'upcoming', 'completed')
              AND datetime(a.start_at) < datetime(?, '+' || ? || ' minutes')
              AND datetime(?) < datetime(a.start_at, '+' || a.duration_mins || ' minutes')
         )`
    )
    .bind(
      now,
      input.slotId,
      input.salonId,
      input.barberId,
      now,
      input.customerUserId ?? '__none__',
      input.guestSessionId ?? '__none__',
      appointmentId,
      input.barberId,
      slotRow.start_at,
      totalDurationMins,
      slotRow.start_at
    );

  let insertResult; let claimResult;
  try {
    [insertResult, claimResult] = await db.batch([insertAppointmentStmt, claimSlotStmt]);
  } catch {
    return { ok: false, code: 'SLOT_UNAVAILABLE', message: 'این زمان با نوبت دیگری هم‌پوشانی دارد؛ زمان دیگری انتخاب کنید.' };
  }

  if (insertResult.meta.changes !== 1 || claimResult.meta.changes !== 1) {
    // Mismatched batch outcome: never leave an orphan behind. If the
    // appointment landed but the slot claim did not, delete exactly
    // that appointment (by its own id only). If the slot was claimed
    // but no appointment landed, release exactly that slot. Both are
    // guarded so a concurrent legitimate booking is never touched.
    if (insertResult.meta.changes === 1) {
      await db
        .prepare(`DELETE FROM appointments WHERE id = ?`)
        .bind(appointmentId)
        .run()
        .catch(() => undefined);
    }
    if (claimResult.meta.changes === 1 && insertResult.meta.changes !== 1) {
      await db
        .prepare(
          `UPDATE time_slots
              SET status = 'available', held_until = NULL,
                  held_by_user_id = NULL, held_by_guest_id = NULL, updated_at = ?
            WHERE id = ? AND status = 'booked'
              AND NOT EXISTS (SELECT 1 FROM appointments
                               WHERE slot_id = time_slots.id AND deleted_at IS NULL
                                 AND status IN ('pending', 'approved', 'upcoming', 'completed'))`
        )
        .bind(nowUtcIso(), input.slotId)
        .run()
        .catch(() => undefined);
    }
    return {
      ok: false,
      code: 'SLOT_UNAVAILABLE',
      message: 'بازه زمانی انتخاب‌شده هم‌زمان توسط کاربر دیگری رزرو شد.',
    };
  }

  return {
    ok: true,
    appointment: {
      id: appointmentId,
      booking_code: bookingCode,
      salon_id: input.salonId,
      barber_id: input.barberId,
      slot_id: input.slotId,
      customer_user_id: input.customerUserId,
      guest_session_id: input.guestSessionId,
      customer_name: input.customerName.trim(),
      customer_phone: input.customerPhone.trim(),
      customer_telegram: input.customerTelegram ? input.customerTelegram.trim() : null,
      notify_telegram: input.notifyTelegram === false ? 0 : 1,
      customer_note: input.customerNote ? input.customerNote.trim() : null,
      service_ids_json: serviceIdsJson,
      services_text: servicesText,
      barber_name: slotRow.barber_name,
      start_at: slotRow.start_at,
      duration_mins: totalDurationMins,
      price: totalPrice,
      status: 'pending',
      status_history_json: statusHistoryJson,
      reviewed: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  };
}
