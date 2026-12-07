import { D1DatabaseLike, newUlid, nowUtcIso } from './client';
import { DbAppointment, DbSalonService } from './types';

export interface BookSlotInput {
  salonId: string;
  barberId: string;
  slotId: string;
  customerUserId: string;
  customerName: string;
  customerPhone: string;
  customerTelegram?: string | null;
  notifyTelegram?: boolean;
  customerNote?: string | null;
  serviceIds: string[];
}

export type BookSlotResult =
  | { ok: true; appointment: DbAppointment }
  | { ok: false; code: 'INVALID_SERVICES' | 'SLOT_UNAVAILABLE'; message: string };

/**
 * Reserves an available time slot and inserts the appointment inside a single
 * D1 batch transaction. Double booking is blocked at three layers:
 *   1. Conditional UPDATE (`status = 'available'`)
 *   2. UNIQUE(salon_id, barber_id, start_at) on `time_slots`
 *   3. Partial unique index `idx_appointments_active_slot` on `appointments(slot_id)`
 *
 * Total price and duration are calculated strictly from DB `salon_services`.
 */
export async function bookTimeSlotAtomic(
  db: D1DatabaseLike,
  input: BookSlotInput
): Promise<BookSlotResult> {
  if (input.serviceIds.length === 0) {
    return { ok: false, code: 'INVALID_SERVICES', message: 'حداقل یک خدمت باید انتخاب شود.' };
  }

  // Deduplicate requested service IDs
  const uniqueServiceIds = Array.from(new Set(input.serviceIds));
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
      `SELECT ts.id, ts.salon_id, ts.barber_id, ts.start_at, ts.status, sb.name AS barber_name
       FROM time_slots ts
       JOIN salon_barbers sb ON sb.id = ts.barber_id
       WHERE ts.id = ? AND ts.salon_id = ? AND ts.barber_id = ?
         AND ts.deleted_at IS NULL AND sb.deleted_at IS NULL AND sb.is_active = 1`
    )
    .bind(input.slotId, input.salonId, input.barberId)
    .first<{
      id: string;
      salon_id: string;
      barber_id: string;
      start_at: string;
      status: string;
      barber_name: string;
    }>();

  if (!slotRow || slotRow.status !== 'available') {
    return {
      ok: false,
      code: 'SLOT_UNAVAILABLE',
      message: 'این بازه زمانی دیگر آزاد نیست.',
    };
  }

  const totalPrice = servicesRes.results.reduce((sum, s) => sum + s.price, 0);
  const totalDurationMins = servicesRes.results.reduce((sum, s) => sum + s.duration_mins, 0);
  const servicesText = servicesRes.results.map((s) => s.name).join('، ');
  const now = nowUtcIso();
  const appointmentId = newUlid();
  const randomDigits = new Uint32Array(1);
  crypto.getRandomValues(randomDigits);
  const bookingCode = `AY-${1000 + (randomDigits[0] % 9000)}`;
  const statusHistoryJson = JSON.stringify([{ status: 'pending', at: now }]);
  const serviceIdsJson = JSON.stringify(uniqueServiceIds);

  // Guarded atomic batch inside one D1 transaction:
  // 1. INSERT only if the slot is still 'available' (and no active appointment holds slot_id)
  // 2. UPDATE transitions the slot from 'available' -> 'booked'
  const insertAppointmentStmt = db
    .prepare(
      `INSERT INTO appointments (
        id, booking_code, salon_id, barber_id, slot_id, customer_user_id,
        customer_name, customer_phone, customer_telegram, notify_telegram, customer_note,
        service_ids_json, services_text, barber_name, start_at, duration_mins, price,
        status, status_history_json, reviewed, created_at, updated_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 0, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM time_slots
        WHERE id = ? AND salon_id = ? AND barber_id = ? AND status = 'available' AND deleted_at IS NULL
      )`
    )
    .bind(
      appointmentId,
      bookingCode,
      input.salonId,
      input.barberId,
      input.slotId,
      input.customerUserId,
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
      input.barberId
    );

  const claimSlotStmt = db
    .prepare(
      `UPDATE time_slots
       SET status = 'booked', updated_at = ?
       WHERE id = ? AND salon_id = ? AND barber_id = ? AND status = 'available' AND deleted_at IS NULL`
    )
    .bind(now, input.slotId, input.salonId, input.barberId);

  const [insertResult, claimResult] = await db.batch([insertAppointmentStmt, claimSlotStmt]);

  if (insertResult.meta.changes !== 1 || claimResult.meta.changes !== 1) {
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
