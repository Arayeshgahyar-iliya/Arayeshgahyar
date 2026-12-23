import { newUlid, nowUtcIso } from './db/client';
import { sendTelegramMessage } from './payments';
import { checkRateLimit } from './security';
import type { AppContext } from './types';

/**
 * Secure coordination chat for one appointment: the customer and the
 * appointment's barber (or salon manager) message each other inside the
 * platform. Phone numbers / personal identifiers in the text are masked
 * so contact details are never exchanged, every message is stored, both
 * sides get an in-app notification and a Telegram notice when linked,
 * and sending is rate-limited against spam.
 */

export interface AppointmentChat {
  id: string;
  booking_code: string;
  salon_id: string;
  salon_name: string;
  barber_id: string | null;
  barber_name: string;
  barber_user_id: string | null;
  customer_user_id: string | null;
  services_text: string;
  start_at: string;
  status: string;
}

export async function loadAppointmentChat(c: AppContext, apptId: string) {
  return c.env.DB.prepare(
    `SELECT a.id, a.booking_code, a.salon_id, s.name AS salon_name, a.barber_id,
            a.barber_name, sb.user_id AS barber_user_id, a.customer_user_id,
            a.services_text, a.start_at, a.status
       FROM appointments a
       JOIN salons s ON s.id = a.salon_id
       LEFT JOIN salon_barbers sb ON sb.id = a.barber_id
      WHERE a.id = ? AND a.deleted_at IS NULL`
  ).bind(apptId).first<AppointmentChat>();
}

/** Returns 'customer' | 'barber' when the user may use this chat, else null. */
export async function appointmentChatRole(
  c: AppContext, appt: AppointmentChat, userId: string, userRole: string
): Promise<'customer' | 'barber' | null> {
  if (appt.customer_user_id && appt.customer_user_id === userId) return 'customer';
  if (appt.barber_user_id && appt.barber_user_id === userId) return 'barber';
  if (userRole === 'owner' || userRole === 'admin') return 'barber';
  const member = await c.env.DB.prepare(
    `SELECT role FROM salon_memberships
      WHERE salon_id = ? AND user_id = ? AND is_active = 1
        AND role IN ('salon_owner', 'salon_manager') LIMIT 1`
  ).bind(appt.salon_id, userId).first<{ role: string }>().catch(() => null);
  return member ? 'barber' : null;
}

/** Mask phone numbers and long digit runs so personal data is not shared. */
export function maskPersonalData(text: string): string {
  return text
    .replace(/(?:\+?98|0)?9\d{9}/g, '•••')
    .replace(/\b\d{10,16}\b/g, '•••')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '•••');
}

export async function listAppointmentMessages(c: AppContext, apptId: string) {
  const rows = await c.env.DB.prepare(
    `SELECT id, sender_role, body, created_at, read_at
       FROM appointment_messages
      WHERE appointment_id = ? AND deleted_at IS NULL
      ORDER BY created_at ASC LIMIT 200`
  ).bind(apptId).all<{ id: string; sender_role: string; body: string; created_at: string; read_at: string | null }>()
    .catch(() => ({ results: [] as Array<{ id: string; sender_role: string; body: string; created_at: string; read_at: string | null }> }));
  return rows.results;
}

export async function sendAppointmentMessage(
  c: AppContext, appt: AppointmentChat, senderUserId: string | null,
  senderRole: 'customer' | 'barber', rawBody: string
): Promise<{ ok: boolean; error?: string; message?: string }> {
  const body = maskPersonalData(rawBody.replace(/\s+/g, ' ').trim());
  if (body.length < 2 || body.length > 1000) {
    return { ok: false, error: 'invalid_message', message: 'پیام باید بین ۲ تا ۱۰۰۰ نویسه باشد.' };
  }
  if (!['pending', 'approved', 'upcoming'].includes(appt.status)) {
    return { ok: false, error: 'appointment_closed', message: 'این نوبت بسته شده و پیام هماهنگی برای آن فعال نیست.' };
  }
  const rateKey = senderUserId ?? `tg:${appt.id}:${senderRole}`;
  if (!(await checkRateLimit(c, 'appointment_message', rateKey, 20, 3600))) {
    return { ok: false, error: 'rate_limited', message: 'پیام‌های زیادی فرستاده‌اید؛ کمی بعد دوباره تلاش کنید.' };
  }
  const id = newUlid();
  const now = nowUtcIso();
  await c.env.DB.prepare(
    `INSERT INTO appointment_messages (id, appointment_id, sender_user_id, sender_role, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(id, appt.id, senderUserId, senderRole, body, now).run();

  // Notify the other side in-app and on Telegram when linked.
  const otherUserId = senderRole === 'customer' ? appt.barber_user_id : appt.customer_user_id;
  const title = senderRole === 'customer'
    ? `پیام مشتری برای نوبت ${appt.booking_code}`
    : `پیام آرایشگر برای نوبت ${appt.booking_code}`;
  if (otherUserId) {
    await c.env.DB.prepare(
      `INSERT INTO notifications (id, user_id, channel, type, title, body, status, sent_at)
       VALUES (?, ?, 'in_app', 'appointment_message', ?, ?, 'sent', ?)`
    ).bind(newUlid(), otherUserId, title, body.slice(0, 300), now).run().catch(() => undefined);
    const tg = await c.env.DB.prepare(
      `SELECT telegram_user_id FROM telegram_users WHERE linked_user_id = ? LIMIT 1`
    ).bind(otherUserId).first<{ telegram_user_id: string }>().catch(() => null);
    if (tg?.telegram_user_id) {
      await sendTelegramMessage(c.env, tg.telegram_user_id,
        `💬 ${title}\n${body.slice(0, 500)}\n\nبرای پاسخ، در ربات «نوبت‌های من» را باز کنید.`).catch(() => undefined);
    }
  }
  return { ok: true };
}
