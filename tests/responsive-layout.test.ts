import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('header is compact: prominent search, category rail, no theme toggle', () => {
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /GlobalSearch variant="bar"/);
  assert.match(layout, /دسته‌بندی‌های اصلی/);
  assert.doesNotMatch(layout, /<ThemeToggle \/>/);
  assert.match(layout, /<ThemeToggle variant="row" \/>/);
  assert.match(layout, /<SupportFab \/>/);
});

test('floating support button links to real support routes', () => {
  const fab = read('src/components/SupportFab.tsx');
  assert.match(fab, /fixed z-40/);
  assert.match(fab, /to="\/contact"/);
  assert.match(fab, /resolveTelegramBotUrl/);
  assert.match(fab, /پشتیبانی/);
});

test('product and salon cards are compact and image-clickable', () => {
  const home = read('src/pages/HomePage.tsx');
  const store = read('src/pages/StorePage.tsx');
  const salons = read('src/pages/SalonsPage.tsx');
  assert.match(home, /grid grid-cols-2 lg:grid-cols-4/);
  assert.match(store, /grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/);
  assert.match(home, /aria-label=\{`مشاهده \$\{salon\.name\}`\}/);
  assert.match(salons, /aria-label=\{`مشاهده \$\{salon\.name\}`\}/);
  assert.doesNotMatch(store, /مشخصات و بررسی/);
});

test('responsive CSS caps panels, buttons and dialogs on mobile', () => {
  const css = read('src/index.css');
  assert.match(css, /\.ay-rail/);
  assert.match(css, /max-width: calc\(100vw - 24px\)/);
  assert.match(css, /@media \(max-width: 767px\)/);
  assert.match(css, /overflow-wrap: break-word/);
});
