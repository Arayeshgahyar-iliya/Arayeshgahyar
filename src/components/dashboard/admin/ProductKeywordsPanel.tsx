import React, { useMemo, useState } from 'react';
import { toFaDigits } from '../../../data/mockData';
import { parseKeywordList, suggestSearchKeywords } from '../../../lib/search';

interface ProductKeywordsPanelProps {
  productName: string;
  productCategory?: string;
  value: string[];
  onChange: (keywords: string[]) => void;
}

const MAX_KEYWORDS = 40;

/** Inline search-keywords panel: add/remove/suggest in place, no modal. */
export function ProductKeywordsPanel({
  productName,
  productCategory,
  value,
  onChange,
}: ProductKeywordsPanelProps) {
  const [input, setInput] = useState('');

  const suggestions = useMemo(() => {
    const existing = new Set(value.map((k) => k.trim().toLowerCase()));
    return suggestSearchKeywords(productName, productCategory)
      .filter((s) => !existing.has(s.trim().toLowerCase()))
      .slice(0, 12);
  }, [productName, productCategory, value]);

  const add = (terms: string[]) => {
    if (!terms.length) return;
    onChange(parseKeywordList([...value, ...terms]).slice(0, MAX_KEYWORDS));
  };

  const submit = () => {
    add(parseKeywordList(input));
    setInput('');
  };

  return (
    <div className="rounded-xl bg-surface-container-low border border-primary/35 p-3.5 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm text-pearl">کلمات کلیدی جستجو</span>
        <span className="font-label text-label-sm text-on-surface-variant">
          {toFaDigits(value.length)} از {toFaDigits(MAX_KEYWORDS)}
        </span>
      </div>
      <p className="font-body text-[12px] text-on-surface-variant">
        نام‌های جایگزین و مدل‌های انگلیسی را اضافه کنید تا مشتری محصول را راحت‌تر پیدا کند.
      </p>
      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="مثلاً: موزر، ماشین اصلاح مو، trimmer"
          aria-label="افزودن کلمه کلیدی جستجو"
          className="flex-1 min-h-[44px] px-3.5 bg-surface-container border border-outline rounded-xl text-on-surface focus:border-primary focus:outline-none"
        />
        <button
          type="button"
          onClick={submit}
          className="min-h-[44px] px-4 rounded-xl bg-primary text-on-primary font-label text-label-sm shrink-0"
        >
          افزودن
        </button>
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((kw) => (
            <span
              key={kw}
              className="inline-flex items-center gap-1 ps-2.5 pe-1 py-1 rounded-lg bg-surface-container border border-outline-variant text-pearl font-body text-[12px]"
            >
              {kw}
              <button
                type="button"
                aria-label={`حذف کلمه کلیدی ${kw}`}
                onClick={() => onChange(value.filter((item) => item !== kw))}
                className="w-6 h-6 rounded-md text-on-surface-variant hover:text-error"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant">پیشنهاد:</span>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => add([suggestion])}
              className="px-2.5 py-1.5 rounded-lg border border-dashed border-primary/45 text-primary font-body text-[12px] hover:bg-primary/10"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
