import assert from 'node:assert/strict';
import test from 'node:test';
import { filterPanelTools, type PanelToolItem } from '../src/lib/panelToolSearch';
import { compactSearchText, matchesSearch, normalizeSearchText } from '../src/lib/search';

const TOOLS: PanelToolItem[] = [
  { id: 'orders', label: 'سفارش‌ها و رسیدها', group: 'فروشگاه', keywords: 'ارسال پیک پرداخت کارت به کارت' },
  { id: 'ledger', label: 'مالی و کمیسیون', group: 'مالی', keywords: 'تسویه درآمد دفتر حساب' },
  { id: 'bookings', label: 'نوبت‌ها', group: 'کار روزانه', keywords: 'رزرو تقویم مشتری' },
  { id: 'security', label: 'رمز و امنیت', group: 'حساب من', keywords: 'ورود دو مرحله‌ای نشست' },
];

test('normalizeSearchText unifies Arabic letters, half-space and digits', () => {
  assert.equal(normalizeSearchText('كميسيون'), 'کمیسیون');
  assert.equal(normalizeSearchText('دو‌مرحله‌ای'), 'دو مرحله ای');
  assert.equal(normalizeSearchText('کد ۱۲٣'), 'کد 123');
  assert.equal(compactSearchText('کارت‌به‌کارت'), 'کارتبهکارت');
});

test('filterPanelTools matches synonyms and Arabic-script queries', () => {
  assert.deepEqual(filterPanelTools(TOOLS, 'رسید').map((t) => t.id), ['orders']);
  assert.deepEqual(filterPanelTools(TOOLS, 'كميسيون').map((t) => t.id), ['ledger']);
  assert.deepEqual(filterPanelTools(TOOLS, 'کارتبهکارت').map((t) => t.id), ['orders']);
  assert.deepEqual(filterPanelTools(TOOLS, 'دو مرحله ای').map((t) => t.id), ['security']);
});

test('filterPanelTools requires every token and ranks label matches first', () => {
  assert.deepEqual(filterPanelTools(TOOLS, 'سفارش پیک').map((t) => t.id), ['orders']);
  assert.deepEqual(filterPanelTools(TOOLS, 'سفارش کمیسیون'), []);
  const ranked = filterPanelTools(
    [
      { id: 'kw', label: 'گزارش‌ها', group: 'مالی', keywords: 'نوبت' },
      { id: 'label', label: 'نوبت‌ها', group: 'کار روزانه' },
    ],
    'نوبت'
  );
  assert.deepEqual(ranked.map((t) => t.id), ['label', 'kw']);
});

test('filterPanelTools only returns items the panel exposed (permissions)', () => {
  const visibleForBarber = TOOLS.filter((t) => t.id === 'bookings');
  assert.deepEqual(filterPanelTools(visibleForBarber, 'کمیسیون'), []);
  assert.deepEqual(filterPanelTools(visibleForBarber, '').map((t) => t.id), ['bookings']);
  assert.deepEqual(filterPanelTools([], 'نوبت'), []);
});

test('card-to-card search finds receipts in every spelling and synonym', () => {
  const ownerTools: PanelToolItem[] = [
    { id: 'receipts', label: '💳 کارت‌به‌کارت و رسیدها', group: 'پنل مالک', keywords: 'رسید پرداخت واریز شماره کارت' },
    { id: 'appearance', label: '🎨 ظاهر سایت', group: 'پنل مالک', keywords: 'تم رنگ نور زرد' },
  ];
  for (const q of ['کارت به کارت', 'کارت‌به‌کارت', 'كارت به كارت', 'کارتبهکارت', 'رسید', 'رسيد', 'پرداخت', 'واریز', 'شماره کارت']) {
    assert.deepEqual(filterPanelTools(ownerTools, q).map((t) => t.id), ['receipts'], q);
  }
  assert.equal(matchesSearch('کارت به کارت', ['سفارش‌ها و رسیدها']), true);
  assert.equal(matchesSearch('كارت به كارت', ['پرداخت سفارش']), true);
  assert.equal(matchesSearch('ظاهر سایت', ['تم و رنگ و نور زرد']), true);
  // Customer-visible items never include owner tools.
  const customerTools = TOOLS.filter((t) => t.id === 'orders');
  assert.deepEqual(filterPanelTools(customerTools, 'ظاهر سایت'), []);
});
