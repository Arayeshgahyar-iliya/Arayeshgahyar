import assert from 'node:assert/strict';
import test from 'node:test';
import { filterPanelTools, type PanelToolItem } from '../src/lib/panelToolSearch';
import { buildAdminToolItems, buildOwnerToolItems, OWNER_NAV } from '../src/lib/panelNav';
import { compactSearchText, isPaymentSearchIntent, matchesSearch, normalizeSearchText } from '../src/lib/search';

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

test('real OWNER_NAV search: payment words rank receipts first with ?tab=receipts', () => {
  assert.ok(OWNER_NAV.some((item) => item.id === 'orders'));
  const items = buildOwnerToolItems();
  for (const q of ['کارت به کارت', 'کارت‌به‌کارت', 'كارت به كارت', 'کارتبهکارت', 'رسید', 'رسيد', 'پرداخت', 'تراکنش', 'واریز', 'شماره کارت']) {
    const first = filterPanelTools(items, q)[0];
    assert.equal(first?.id, 'orders-receipts', q);
    assert.match(first?.to ?? '', /\/orders\?tab=receipts$/, q);
  }
  // Orders and integrations keep their own words.
  assert.equal(filterPanelTools(items, 'سفارش')[0]?.id, 'orders');
  assert.equal(filterPanelTools(items, 'درگاه')[0]?.id, 'integrations');
});

test('real ADMIN search: receipts first only when orders is permitted', () => {
  const withOrders = buildAdminToolItems([
    { id: 'overview', label: '📊 نمای کلی و کارهای امروز', icon: 'dashboard' },
    { id: 'orders', label: '📦 سفارش‌ها و ارسال', icon: 'local_shipping' },
    { id: 'store', label: '🛍️ محصولات فروشگاه', icon: 'shopping_bag' },
  ]);
  for (const q of ['کارت به کارت', 'رسید', 'پرداخت', 'تراکنش']) {
    const first = filterPanelTools(withOrders, q)[0];
    assert.equal(first?.id, 'orders-receipts', q);
    assert.match(first?.to ?? '', /\/orders\?tab=receipts$/, q);
  }
  const withoutOrders = buildAdminToolItems([
    { id: 'store', label: '🛍️ محصولات فروشگاه', icon: 'shopping_bag' },
  ]);
  assert.deepEqual(filterPanelTools(withoutOrders, 'کارت به کارت'), []);
});

test('payment intent is recognised for store/mini-app shortcuts', () => {
  for (const q of ['پرداخت', 'کارت به کارت', 'کارت‌به‌کارت', 'كارت به كارت', 'رسید', 'تراکنش', 'کارت', 'شماره کارت']) {
    assert.equal(isPaymentSearchIntent(q), true, q);
  }
  for (const q of ['ماشین اصلاح', 'شامپو', '']) {
    assert.equal(isPaymentSearchIntent(q), false, q);
  }
});
