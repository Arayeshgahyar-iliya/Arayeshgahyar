import { useEffect, useMemo, useRef, useState } from 'react';

export interface SearchableSelectOption {
  value: string;
  label: string;
}

/** Persian/Arabic-insensitive matching so «معالي» finds «معالی‌آباد». */
function normalizeFa(text: string): string {
  return text
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[‌\s]+/g, '')
    .toLowerCase();
}

/**
 * In-site dropdown with search: long lists (245 Shiraz neighbourhoods)
 * are findable by typing instead of scrolling a native select.
 */
export function SearchableSelect({
  id,
  value,
  options,
  onChange,
  placeholder = 'انتخاب کنید',
  searchPlaceholder = 'جست‌وجو…',
  ariaLabel,
}: {
  id: string;
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = normalizeFa(query.trim());
    if (!q) return options;
    return options.filter((o) => normalizeFa(o.label).includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        id={id}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => { setOpen((v) => !v); setQuery(''); }}
        className={`w-full min-h-[44px] px-3 rounded-xl border bg-surface-container-low text-on-surface flex items-center justify-between gap-2 text-right transition-colors ${open ? 'border-primary ring-1 ring-primary' : 'border-outline hover:border-primary'}`}
      >
        <span className="truncate">{selected?.label || placeholder}</span>
        <span className={`material-symbols-outlined text-[20px] shrink-0 text-primary transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
      </button>
      {open && (
        <div className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-50 rounded-2xl border border-outline bg-surface-container-low shadow-2xl p-1.5 flex flex-col gap-1.5">
          <div className="relative">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full min-h-[44px] ps-10 pe-3 rounded-xl bg-surface-container border border-outline-variant text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <span className="material-symbols-outlined text-[20px] text-primary absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">search</span>
          </div>
          <div role="listbox" aria-label={ariaLabel} className="max-h-60 overflow-y-auto overscroll-contain flex flex-col">
            {filtered.length === 0 ? (
              <p className="px-3 py-3 font-label text-label-sm text-on-surface-variant text-center">گزینه‌ای با این جست‌وجو پیدا نشد.</p>
            ) : filtered.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(option.value); setOpen(false); setQuery(''); }}
                  className={`w-full min-h-[44px] px-2.5 rounded-xl font-label text-label-md flex items-center justify-between gap-2 text-right shrink-0 ${active ? 'bg-primary text-on-primary font-bold' : 'text-pearl hover:bg-surface-container'}`}
                >
                  <span className="truncate">{option.label}</span>
                  {active && <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">check</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
