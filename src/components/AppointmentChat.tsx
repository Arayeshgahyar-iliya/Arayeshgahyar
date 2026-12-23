import React, { useState } from 'react';
import { apiFetch } from '../lib/api';

interface ChatMessage { id: string; sender_role: string; body: string; created_at: string }

/** Secure coordination chat for one appointment (customer <-> barber). */
export function AppointmentChat({ appointmentId, peerLabel }: { appointmentId: string; peerLabel: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const r = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/v1/my/bookings/${encodeURIComponent(appointmentId)}/messages`);
      setMessages(r.messages || []);
    } catch { setError('دریافت پیام‌ها انجام نشد.'); }
  };
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) await load();
  };
  const send = async () => {
    if (text.trim().length < 2) return;
    setBusy(true); setError('');
    try {
      const r = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/v1/my/bookings/${encodeURIComponent(appointmentId)}/messages`,
        { method: 'POST', body: JSON.stringify({ body: text.trim() }) });
      setMessages(r.messages || []);
      setText('');
    } catch (e) { setError(e instanceof Error ? e.message : 'ارسال پیام انجام نشد.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void toggle()}
        className="min-h-[44px] px-4 rounded-full border border-primary/50 text-primary font-label text-label-sm">
        💬 پیام هماهنگی با {peerLabel}
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-outline-variant pt-3">
          {messages.map((m) => (
            <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender_role === 'barber' ? 'bg-primary/15 self-start' : 'bg-surface-container-low self-end border border-outline-variant'}`}>
              <b>{m.sender_role === 'barber' ? '💈 آرایشگر' : '👤 مشتری'}:</b> {m.body}
            </div>
          ))}
          {!messages.length && <p className="text-sm text-on-surface-variant">هنوز پیامی نیست. شماره تماس نفرستید؛ پیام داخل همین سامانه می‌ماند.</p>}
          {error && <p className="text-sm text-error">{error}</p>}
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
            placeholder="✍️ پیام هماهنگی…" className="min-h-20 rounded-2xl bg-surface-container-low border border-outline-variant p-3" />
          <button type="button" disabled={busy || text.trim().length < 2} onClick={() => void send()}
            className="min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-50">
            📨 ارسال پیام
          </button>
        </div>
      )}
    </div>
  );
}
