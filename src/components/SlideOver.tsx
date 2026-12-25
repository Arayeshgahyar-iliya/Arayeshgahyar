import React from 'react';
import { useDialogFocus } from './useDialogFocus';

/**
 * Detail slide-over: the list stays put behind it, the selected row
 * stays highlighted by the caller, and previous/next move through the
 * list without losing scroll/filter. Bottom sheet on phones.
 */
export function SlideOver({ title, onClose, onPrev, onNext, hasPrev, hasNext, children }: {
  title: string;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  children: React.ReactNode;
}) {
  const ref = useDialogFocus(true, onClose);
  return (
    <div className="fixed inset-0 z-[95] bg-black/55 flex items-end sm:items-stretch sm:justify-start"
      role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div ref={ref} tabIndex={-1} onClick={(e) => e.stopPropagation()}
        className="ay-slideover w-full sm:w-[430px] max-h-[88dvh] sm:max-h-none overflow-y-auto bg-surface-container-high border border-outline rounded-t-3xl sm:rounded-none p-5 grid gap-4 content-start shadow-2xl">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 min-w-0 font-title text-title-md text-pearl break-words">{title}</h2>
          {onPrev && (
            <button type="button" disabled={!hasPrev} onClick={onPrev} aria-label="مورد قبلی"
              className="w-11 h-11 rounded-xl border border-outline inline-flex items-center justify-center disabled:opacity-40">
              <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
            </button>
          )}
          {onNext && (
            <button type="button" disabled={!hasNext} onClick={onNext} aria-label="مورد بعدی"
              className="w-11 h-11 rounded-xl border border-outline inline-flex items-center justify-center disabled:opacity-40">
              <span className="material-symbols-outlined" aria-hidden="true">arrow_back</span>
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="بستن جزئیات"
            className="w-11 h-11 rounded-xl border border-outline inline-flex items-center justify-center">
            <span className="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
