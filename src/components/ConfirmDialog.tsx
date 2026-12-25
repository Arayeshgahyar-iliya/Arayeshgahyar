import React from 'react';
import { useDialogFocus } from './useDialogFocus';

export function ConfirmDialog({ title, body, confirmLabel, cancelLabel = 'نه، منصرف شدم', onConfirm, onCancel, danger = true, busy = false }: {
  title: string; body: string; confirmLabel: string; cancelLabel?: string;
  onConfirm: () => void; onCancel: () => void; danger?: boolean; busy?: boolean;
}) {
  const dialogRef = useDialogFocus(true, busy ? undefined : onCancel);
  return (
    <div className="fixed inset-0 z-[90] bg-black/65 flex items-end sm:items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body">
      <div ref={dialogRef} tabIndex={-1} className="ay-dialog w-full max-w-md rounded-3xl bg-surface-container-high border border-outline p-6 grid gap-4 shadow-2xl">
        <h2 id="confirm-title" className="font-title text-title-lg text-pearl">{title}</h2>
        <p id="confirm-body" className="font-body text-body-md text-on-surface-variant leading-7">{body}</p>
        <button type="button" disabled={busy} onClick={onConfirm} className={`min-h-[52px] px-6 rounded-full font-bold disabled:opacity-50 ${danger ? 'bg-red-500 text-white' : 'bg-primary text-on-primary'}`}>{busy ? 'در حال انجام…' : confirmLabel}</button>
        <button type="button" autoFocus disabled={busy} onClick={onCancel} className="min-h-[48px] px-6 rounded-full border border-outline text-pearl font-bold disabled:opacity-50">{cancelLabel}</button>
      </div>
    </div>
  );
}
