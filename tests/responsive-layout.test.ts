import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('header is compact: prominent search, category rail, no theme toggle', () => {
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /<GlobalSearch variant="bar" autoOpen/);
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
  assert.match(home, /grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4/);
  assert.match(store, /grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/);
  assert.match(home, /aria-label=\{`مشاهده \$\{salon\.name\}`\}/);
  assert.match(salons, /aria-label=\{`مشاهده \$\{salon\.name\}`\}/);
  assert.doesNotMatch(store, /مشخصات و بررسی/);
});

test('responsive CSS caps panels, buttons and dialogs on mobile', () => {
  const css = read('src/index.css');
  assert.match(css, /\.ay-rail/);
  assert.match(css, /max-width: calc\(100dvw - 24px\)/);
  assert.match(css, /@media \(max-width: 767px\)/);
  assert.match(css, /overflow-wrap: break-word/);
});

test('mini-app bottom nav fits 6-7 tabs and tablet grids are 3 columns', () => {
  const mini = read('src/pages/MiniAppPage.tsx');
  assert.match(mini, /grid-cols-7/);
  assert.match(mini, /grid-cols-6/);
  assert.doesNotMatch(mini, /grid gap-1 \$\{/);
  assert.match(mini, /grid grid-cols-2 md:grid-cols-3/);
  const home = read('src/pages/HomePage.tsx');
  assert.match(home, /grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4/);
  assert.match(home, /h-\[198px\]/);
});

test('overlays lazy-load on open; secondary fonts wait for idle', () => {
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /lazy.*import.*CartDrawer/);
  assert.match(layout, /lazy.*import.*GlobalSearch/);
  assert.match(layout, /lazy.*import.*LegalPolicyModal/);
  assert.doesNotMatch(layout, /import \{ CartDrawer \}/);
  const main = read('src/main.tsx');
  assert.match(main, /requestIdleCallback/);
  const indexHtml = read('index.html');
  assert.doesNotMatch(indexHtml, /rel="preconnect" href="https:\/\/challenges\.cloudflare\.com"/);
  assert.match(indexHtml, /rel=\"icon\" type=\"image\/png\" sizes=\"64x64\" href=\"data:image\/png;base64,/);
});

test('dialog CSS keeps sheets full-width and caps centered panels', () => {
  const css = read('src/index.css');
  assert.match(css, /\[role="dialog"\] > div:not\(\[class~="w-full"\]\)/);
  assert.match(css, /max-height: 100dvh/);
});
