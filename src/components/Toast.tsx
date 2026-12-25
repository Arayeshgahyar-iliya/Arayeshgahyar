import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

export type ToastKind = 'success' | 'error' | 'warning';
interface ToastItem { id: number; kind: ToastKind; text: string; count: number }
const ToastContext = createContext<(kind: ToastKind, text: string) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

/**
 * Toast rules from the video notes: float above content (no layout
 * shift), stack instead of replace, identical repeats collapse into one
 * toast with a count, success auto-dismisses, errors stay until closed,
 * hover/focus pauses the timer.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) window.clearTimeout(t);
    timers.current.delete(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const schedule = useCallback((item: ToastItem) => {
    if (item.kind === 'error') return; // errors stay until closed
    const old = timers.current.get(item.id);
    if (old) window.clearTimeout(old);
    const ms = Math.min(9000, 3500 + item.text.length * 45);
    timers.current.set(item.id, window.setTimeout(() => dismiss(item.id), ms));
  }, [dismiss]);

  const push = useCallback((kind: ToastKind, text: string) => {
    setItems((prev) => {
      const existing = prev.find((x) => x.kind === kind && x.text === text);
      if (existing) {
        const bumped = { ...existing, count: existing.count + 1 };
        schedule(bumped);
        return prev.map((x) => (x.id === existing.id ? bumped : x));
      }
      const item = { id: nextId.current++, kind, text, count: 1 };
      schedule(item);
      return [...prev.slice(-3), item];
    });
  }, [schedule]);

  const pause = (item: ToastItem) => {
    const t = timers.current.get(item.id);
    if (t) window.clearTimeout(t);
  };

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="fixed z-[120] bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 inset-x-3 sm:inset-x-auto sm:left-6 sm:w-[380px] flex flex-col gap-2 pointer-events-none"
        aria-live="polite">
        {items.map((item) => (
          <div key={item.id} role={item.kind === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => pause(item)} onMouseLeave={() => schedule(item)}
            onFocus={() => pause(item)} onBlur={() => schedule(item)}
            className={`ay-toast pointer-events-auto ay-alert ${item.kind === 'success' ? 'ay-alert-success' : item.kind === 'error' ? 'ay-alert-error' : 'ay-alert-warning'}`}>
            <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
              {item.kind === 'success' ? 'check_circle' : item.kind === 'error' ? 'error' : 'warning'}
            </span>
            <p className="flex-1 min-w-0 font-label text-label-md leading-relaxed">
              {item.text}
              {item.count > 1 && <span className="ay-nav-badge mr-2">×{item.count.toLocaleString('fa-IR')}</span>}
            </p>
            <button type="button" aria-label="بستن پیام" onClick={() => dismiss(item.id)}
              className="w-11 h-11 -m-2 rounded-lg inline-flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
