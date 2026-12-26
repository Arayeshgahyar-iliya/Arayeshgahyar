import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { filterPanelTools, type PanelToolItem } from '../../lib/panelToolSearch';
import { GoogleLogo } from '../GoogleLogo';

export type { PanelToolItem };

interface PanelToolSearchProps {
  items: PanelToolItem[];
  onSelect: (id: string, item: PanelToolItem) => void;
  placeholder?: string;
  ariaLabel?: string;
}

/**
 * Quick tool finder shared by owner/admin/barber/customer panels.
 * Persian-friendly matching (ي/ی, ك/ک, half-space, diacritics) reuses the
 * storefront search normalizer. Only items passed in are shown, so each
 * panel controls visibility by the user's real permissions.
 */
export function PanelToolSearch({
  items,
  onSelect,
  placeholder = 'جست‌وجوی ابزار… رسید، کارت‌به‌کارت، نوبت',
  ariaLabel = 'جستجوی سریع ابزارهای پنل',
}: PanelToolSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const results = useMemo(() => filterPanelTools(items, query), [items, query]);

  useEffect(() => {
    setHighlighted(0);
  }, [query, open]);

  // Permissions/data can shrink the list while the menu is open; never leave
  // the highlight (or aria-activedescendant) pointing past the last result.
  useEffect(() => {
    if (highlighted >= results.length) setHighlighted(0);
  }, [highlighted, results.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector(`[data-index="${highlighted}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [highlighted, open]);

  const choose = (item: PanelToolItem) => {
    setOpen(false);
    setQuery('');
    onSelect(item.id, item);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlighted((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlighted((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (event.key === 'Enter') {
      if (open && results[highlighted]) {
        event.preventDefault();
        choose(results[highlighted]);
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
      } else if (query) {
        setQuery('');
      }
    }
  };

  if (!items.length) return null;

  return (
    <div ref={rootRef} className="relative w-full" data-panel-tool-search>
      <div className="relative">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          className="w-5 h-5 absolute right-3.5 top-1/2 -translate-y-1/2 text-primary pointer-events-none"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.8-3.8" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && results[highlighted] ? `${listId}-${results[highlighted].id}` : undefined}
          aria-label={ariaLabel}
          autoComplete="off"
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="ay-input w-full !min-h-[52px] pr-11 pl-12 !rounded-2xl !border-primary/45 !bg-surface-container shadow-[0_6px_20px_-12px_rgba(0,0,0,0.7)] text-[15px] placeholder:text-on-surface-variant/80 focus:!border-primary"
        />
        {query && (
          <button
            type="button"
            aria-label="پاک‌کردن جستجو"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-lg text-on-surface-variant hover:text-pearl hover:bg-surface-container inline-flex items-center justify-center text-lg leading-none"
          >
            ×
          </button>
        )}
      </div>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute inset-x-0 top-full mt-2 z-50 max-h-[min(60vh,380px)] overflow-y-auto rounded-2xl bg-surface-container-low border border-outline shadow-2xl p-1.5 flex flex-col gap-0.5"
        >
          {results.length === 0 ? (
            <li className="px-3.5 py-3 font-body text-body-sm text-on-surface-variant">
              ابزاری پیدا نشد.
            </li>
          ) : (
            results.map((item, index) => {
              const active = index === highlighted;
              return (
                <li key={item.id} role="presentation">
                  <button
                    type="button"
                    id={`${listId}-${item.id}`}
                    data-index={index}
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setHighlighted(index)}
                    onClick={() => choose(item)}
                    className={`w-full min-h-[50px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-right transition-colors ${
                      active
                        ? 'bg-primary text-on-primary font-bold shadow-[0_6px_16px_-8px_var(--color-primary)]'
                        : 'text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    {item.id === 'seo' ? (
                      <GoogleLogo size={20} />
                    ) : item.icon ? (
                      <span
                        className="material-symbols-outlined text-title-md shrink-0"
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    ) : null}
                    <span className="flex-1 min-w-0 truncate font-label text-label-md">
                      {item.label}
                    </span>
                    <span
                      className={`shrink-0 max-w-[34%] truncate px-2 py-0.5 rounded-full font-label text-[11px] ${
                        active ? 'bg-on-primary/15 text-on-primary' : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {item.group}
                    </span>
                    <span
                      className={`material-symbols-outlined text-[18px] shrink-0 ${
                        active ? 'text-on-primary' : 'text-on-surface-variant'
                      }`}
                      aria-hidden="true"
                    >
                      chevron_left
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
