import React from 'react';
import { toFaDigits } from '../data/mockData';

interface PaginationControlsProps {
  currentPage: number;
  totalPages: number;
  totalItems?: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
  className?: string;
}

export function PaginationControls({
  currentPage,
  totalPages,
  totalItems,
  itemLabel = 'مورد',
  onPageChange,
  className = '',
}: PaginationControlsProps) {
  if (totalPages <= 1 && (totalItems === undefined || totalItems === 0)) {
    return null;
  }

  const safePage = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));

  const pageNumbers: (number | 'ellipsis')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i += 1) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (safePage > 3) pageNumbers.push('ellipsis');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let i = start; i <= end; i += 1) pageNumbers.push(i);
    if (safePage < totalPages - 2) pageNumbers.push('ellipsis');
    pageNumbers.push(totalPages);
  }

  return (
    <nav
      aria-label="ناوبری صفحات"
      className={`bg-surface-container-low border border-outline-variant rounded-xl px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3 ${className}`}
    >
      <div className="font-label text-label-md text-on-surface-variant tabular-nums">
        صفحه <span className="text-primary font-title">{toFaDigits(safePage)}</span> از{' '}
        <span className="text-pearl">{toFaDigits(Math.max(1, totalPages))}</span>
        {typeof totalItems === 'number' && (
          <span className="text-on-surface-variant">
            {' '}
            • نمایش کل {toFaDigits(totalItems)} {itemLabel}
          </span>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="min-h-[42px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center gap-1 hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              chevron_right
            </span>
            <span>صفحه قبل</span>
          </button>

          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-2 text-on-surface-variant font-label text-label-md select-none"
              >
                ...
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                aria-current={item === safePage ? 'page' : undefined}
                className={`min-w-[42px] min-h-[42px] px-3 rounded-xl font-label text-label-md tabular-nums transition-colors whitespace-nowrap ${
                  item === safePage
                    ? 'bg-primary text-on-primary shadow-[0_4px_14px_rgba(25,230,230,0.22)]'
                    : 'bg-surface-container border border-outline-variant text-pearl hover:border-primary'
                }`}
              >
                {toFaDigits(item)}
              </button>
            )
          )}

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="min-h-[42px] px-3.5 rounded-xl bg-surface-container border border-outline text-pearl font-label text-label-md inline-flex items-center gap-1 hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
          >
            <span>صفحه بعد</span>
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              chevron_left
            </span>
          </button>
        </div>
      )}
    </nav>
  );
}
