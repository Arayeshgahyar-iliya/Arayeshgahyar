import { compactSearchText, normalizeSearchText } from './search';

export interface PanelToolItem {
  id: string;
  label: string;
  group: string;
  icon?: string;
  /** Persian synonyms so users find the tool with their own words. */
  keywords?: string;
}

function scorePanelTool(item: PanelToolItem, query: string): number | null {
  const normQ = normalizeSearchText(query);
  if (!normQ) return 0;
  const compactQ = compactSearchText(query);
  const label = normalizeSearchText(item.label);
  const haystack = normalizeSearchText(`${item.label} ${item.group} ${item.keywords ?? ''}`);
  const haystackCompact = haystack.replace(/\s+/g, '');

  const tokens = normQ.split(' ').filter(Boolean);
  const allTokensMatch = tokens.every(
    (token) => haystack.includes(token) || haystackCompact.includes(token)
  );
  if (!allTokensMatch && !haystackCompact.includes(compactQ)) return null;

  if (label === normQ) return 100;
  if (label.startsWith(normQ)) return 90;
  if (label.includes(normQ)) return 80;
  if (haystackCompact.includes(compactQ)) return 70;
  return 50;
}

/**
 * Filters/ranks the tools a panel chose to expose. Permission filtering is
 * the caller's job: only items passed in can ever appear in results.
 * Persian-friendly matching (ي/ی, ك/ک, half-space, diacritics, digits)
 * reuses the storefront search normalizer.
 */
export function filterPanelTools(items: PanelToolItem[], query: string): PanelToolItem[] {
  const scored = items
    .map((item, index) => ({ item, index, score: scorePanelTool(item, query) }))
    .filter((row): row is { item: PanelToolItem; index: number; score: number } => row.score !== null);
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((row) => row.item);
}
