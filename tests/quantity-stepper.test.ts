import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clampQuantity, holdRepeatDelay, HOLD_INITIAL_DELAY_MS, HOLD_MIN_INTERVAL_MS } from '../src/lib/holdRepeat';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('hold repeat: ~400ms pause, then accelerating to a floor', () => {
  assert.equal(HOLD_INITIAL_DELAY_MS, 400);
  assert.equal(holdRepeatDelay(0), 400);
  const delays = [1, 2, 3, 4, 5, 6, 7, 8].map(holdRepeatDelay);
  for (let i = 1; i < delays.length; i += 1) {
    assert.ok(delays[i] < delays[i - 1], `delay ${i} accelerates`);
  }
  assert.equal(holdRepeatDelay(50), HOLD_MIN_INTERVAL_MS);
  assert.ok(HOLD_MIN_INTERVAL_MS >= 40, 'floor stays controllable');
});

test('quantity clamp respects min/max', () => {
  assert.equal(clampQuantity(0, 1, 10), 1);
  assert.equal(clampQuantity(11, 1, 10), 10);
  assert.equal(clampQuantity(5, 1, 10), 5);
  assert.equal(clampQuantity(0, 0, 100000), 0);
});

test('every quantity counter uses the press-and-hold stepper', () => {
  for (const file of [
    'src/components/CartDrawer.tsx',
    'src/pages/ProductDetailPage.tsx',
    'src/components/QuickOrderDialog.tsx',
    'src/pages/MiniAppPage.tsx',
    'src/components/dashboard/admin/store/StoreProductsSection.tsx',
  ]) {
    assert.match(read(file), /<QuantityStepper/, file);
  }
  const stepper = read('src/components/QuantityStepper.tsx');
  for (const needle of [
    'onPointerDown',
    'onPointerUp: stop',
    'onPointerLeave: stop',
    'onPointerCancel: stop',
    'releasePointerCapture',
    'holdRepeatDelay(0)',
    'aria-live="polite"',
  ]) {
    assert.ok(stepper.includes(needle), needle);
  }
});

test('cart quantity paints optimistically and coalesces server writes', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /cartQtyDesiredRef/);
  assert.match(ctx, /applyCartQty\(cartRef\.current, productId, target\)/);
  assert.match(ctx, /lineTotal: item\.unitPrice \* quantity/);
});

test('header booking pill removed; footer booking stays; champagne gold restored', () => {
  const layout = read('src/components/Layout.tsx');
  assert.doesNotMatch(layout, /ay-header-booking-btn/);
  assert.match(layout, /aria-label="رزرو نوبت"[\s\S]*ay-dock-label">نوبت/);
  const css = read('src/index.css');
  assert.match(css, /--color-gold-champagne: #f4da88/);
  assert.match(css, /\.ay-qty-stepper \{/);
  assert.match(read('src/lib/themeColors.ts'), /secondary: '#f0d680'/);
  assert.match(read('src/components/SiteAppearanceManager.tsx'), /طلایی شامپایی/);
});
