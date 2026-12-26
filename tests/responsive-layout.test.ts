import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('header is compact: prominent search, desktop-only menu, no theme toggle', () => {
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /<GlobalSearch variant="bar" autoOpen/);
  assert.match(layout, /aria-label="دسته‌بندی‌های اصلی" className="hidden lg:block"/);
  assert.doesNotMatch(layout, /ay-header-nav/);
  assert.doesNotMatch(layout, /<ThemeToggle \/>/);
  assert.match(layout, /<ThemeToggle variant="row" \/>/);
  assert.match(layout, /<SupportFab docked hidden=\{false\} \/>/);
  // Frozen mobile dock on every public page, booking included: no
  // page may hide it and strand the user without navigation.
  assert.doesNotMatch(layout, /hideMobileBar/);
  for (const page of ['src/pages/BookingPage.tsx', 'src/pages/SalonDetailPage.tsx', 'src/components/PageGate.tsx']) {
    assert.doesNotMatch(read(page), /hideMobileBar/, page);
  }
  assert.match(read('src/pages/SalonDetailPage.tsx'), /bottom-\[calc\(4\.375rem\+env\(safe-area-inset-bottom,0px\)\)\]/);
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
  assert.match(store, /ay-product-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4/);
  const detail = read('src/pages/ProductDetailPage.tsx');
  assert.match(detail, /ay-product-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4/);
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
  assert.match(home, /h-\[360px\]/);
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

test('fluid sizing math fits every width 280-1920 without clipping', () => {
  const clamp = (min: number, vw: number, max: number, w: number) =>
    Math.min(max, Math.max(min, (vw * w) / 100));
  let prevGutter = 0;
  for (const w of [280, 320, 344, 360, 375, 390, 412, 430, 480, 540, 640, 768, 820, 1024, 1280, 1440, 1920]) {
    const gutter = clamp(10, 3.4, 24, w);
    const touch = clamp(44, 12, 48, w);
    const controlH = clamp(44, 12.5, 52, w);
    const drawer = Math.min(0.88 * w, 320);
    assert.ok(gutter >= prevGutter && gutter <= 24, `gutter monotonic at ${w}`);
    prevGutter = gutter;
    assert.ok(touch >= 44 && touch <= 48, `touch target at ${w}`);
    assert.ok(controlH >= 44 && controlH <= 52, `control height at ${w}`);
    assert.ok(drawer < w, `drawer leaves backdrop visible at ${w}`);
    assert.ok((w - 2 * gutter - 12) / 2 >= 110 || w >= 768, `2-col card usable at ${w}`);
    assert.ok((Math.min(w, 576) - 8) / 4 >= 56 || w >= 1024, `bottom tab at ${w}`);
  }
  const css = read('src/index.css');
  assert.match(css, /--ay-page-gutter: clamp\(10px, 3\.4dvw, 24px\)/);
  assert.match(css, /--ay-control-h: clamp\(44px, 12\.5dvw, 52px\)/);
  assert.match(css, /\.ay-support-fab \{ left: calc\(\.375rem \+ var\(--ay-safe-left\)\); \}/);
  assert.match(css, /\[role="dialog"\]:has\(> \.ay-tools-drawer\) \{ padding-inline: 0; \}/);
  assert.doesNotMatch(read('src/components/SupportFab.tsx'), /100vw/);
  assert.doesNotMatch(read('src/components/ThemeToggle.tsx'), /100vw/);
});

test('mobile dock is a blurred rounded rectangle that compacts on scroll, support beside it', () => {
  const layout = read('src/components/Layout.tsx');
  const fab = read('src/components/SupportFab.tsx');
  const css = read('src/index.css');
  assert.match(layout, /ay-bottom-bar ay-mobile-dock lg:hidden fixed z-40/);
  assert.match(layout, /ay-mobile-dock-inner grid grid-cols-5/);
  for (const label of ['خانه', 'سالن‌ها', 'فروشگاه', 'نوبت', 'حساب']) {
    assert.match(layout, new RegExp(`<span className="ay-dock-label">[^<]*${label}`));
  }
  assert.match(layout, /chromeHidden \? 'ay-dock-compact' : ''/);
  assert.match(fab, /<span className="hidden lg:inline">پشتیبانی<\/span>/);
  assert.match(fab, /h-\[48px\] w-\[48px\]/);
  assert.match(fab, /ay-support-fab-docked bottom-\[calc\(0\.375rem\+env\(safe-area-inset-bottom,0px\)\)\]/);
  // Narrower (capped width, right breathing room) and taller (54px)
  // dock, with the larger 54px support circle beside it.
  // Centre-anchored and measured per screen: width from live dvw,
  // left on the dock's own centre, translateX(-50%) so compacting
  // shrinks toward the middle from both sides, never from one edge.
  assert.match(css, /--ay-dock-w: min\(calc\(100dvw - 5\.25rem - var\(--ay-safe-left\) - var\(--ay-safe-right\)\), 400px\);/);
  assert.match(css, /left: calc\(100dvw - 1rem - var\(--ay-safe-right\) - var\(--ay-dock-w\) \/ 2\);[\s\S]*?width: var\(--ay-dock-w\);[\s\S]*?transform: translateX\(-50%\);[\s\S]*?bottom: calc\(\.375rem \+ env\(safe-area-inset-bottom, 0px\)\);/);
  assert.match(css, /transition: width 560ms cubic-bezier\(\.22,1,\.36,1\)/);
  assert.match(css, /\.ay-mobile-dock-inner \{\s+height: 58px;/);
  assert.match(css, /\.ay-mobile-dock \{[\s\S]*?border-radius: 24px;/);
  assert.match(css, /backdrop-filter: blur\(16px\) saturate\(145%\);/);
  // Scrolling down: whole dock shrinks in width/height and labels fade
  // up under their icons; scrolling up restores them.
  assert.match(css, /\.ay-mobile-dock\.ay-dock-compact \{[\s\S]*?width: calc\(var\(--ay-dock-w\) \* \.86\);/);
  assert.match(css, /\.ay-mobile-dock\.ay-dock-compact \.ay-mobile-dock-inner \{ height: 48px;/);
  assert.match(css, /\.ay-mobile-dock\.ay-dock-compact \.ay-dock-label \{[\s\S]*?height: 0;[\s\S]*?opacity: 0;[\s\S]*?translateY\(-9px\)/);
  assert.match(css, /\.ay-mobile-dock \.ay-bottom-link::before \{[\s\S]*?opacity: 0;[\s\S]*?transition: opacity 340ms ease, transform 420ms/);
  // Normal state: white, delicate line-only icons, minimal labels.
  assert.match(css, /\.ay-mobile-dock \.ay-bottom-link \{[\s\S]*?color: #ffffff;/);
  assert.match(css, /\.ay-mobile-dock \.ay-bottom-link svg \{[\s\S]*?fill: none;\s+stroke-width: 1\.35;/);
  assert.match(css, /\.ay-mobile-dock \.ay-dock-label \{[\s\S]*?font-weight: 500;/);
  // Clear brand border (theme tokens, so dark and light both separate
  // from the page) instead of the faint hairline.
  assert.match(css, /\.ay-mobile-dock \{[\s\S]*?linear-gradient\(180deg, rgba\(31,58,88,\.78\)[\s\S]*?rgba\(13,32,54,\.86\)/);
  assert.match(css, /\.ay-mobile-dock \{[\s\S]*?border: none;/);
  assert.match(css, /html\[data-theme="light"\] \.ay-mobile-dock \{[\s\S]*?border: none;/);
  // Top bar stays proportionate, not oversized: 48/56px row, calmer
  // glyphs and search, while touch targets stay at least 44px.
  assert.match(layout, /h-12 sm:h-14 flex items-center/);
  assert.match(css, /--ay-header-icon: clamp\(24px, 6\.8dvw, 27px\);/);
  assert.match(css, /\.ay-shell-header \.ay-search-trigger \{ height: clamp\(44px, 12dvw, 46px\); \}/);
  for (const w of [280, 320, 360, 390, 430, 768, 1023]) {
    // Dock width is capped at 400 and reserves 90px for the 54px
    // support circle, its gap and the right breathing room.
    const dock = Math.min(w - 84, 400);
    assert.ok((dock - 8) / 5 >= (w <= 280 ? 36 : 44), `icon target at ${w}`);
    assert.ok(dock + 48 + 6 + 16 <= w, `support beside dock at ${w}`);
  }
});

test('search placeholder never slides under the magnifier icon', () => {
  const css = read('src/index.css');
  // Specificity must beat the #main-content fluid padding rule.
  assert.match(css, /#main-content input\[class~="pr-10"\][^{]*\{ padding-right: 2\.9rem; \}/);
  assert.match(css, /#main-content input\[class~="pr-11"\][^{]*\{ padding-right: 3\.15rem; \}/);
  assert.match(css, /#main-content input\[class~="pl-12"\][^{]*\{ padding-left: 3\.4rem; \}/);
  assert.match(css, /\.ay-search-field input \{ width: auto; padding-inline: 0; \}/);
});

test('header cart framed like hamburger, map emoji-free, store category dropdown', () => {
  const css = read('src/index.css');
  assert.match(read('src/components/Layout.tsx'), /ay-icon-btn ay-cart-btn/);
  assert.match(css, /\.ay-cart-btn \{[^}]*border: 1.5px solid/);
  assert.match(css, /\.ay-icon-btn\.ay-cart-btn svg \{ width: clamp\(25px/);
  assert.match(css, /\.ay-cart-btn \{[\s\S]*?color: var\(--color-surface-container-high\)/);
  const salons = read('src/pages/SalonsPage.tsx');
  assert.doesNotMatch(salons, /🧭|📍|💈|⭐|📅|✂️/);
  assert.match(salons, /near_me/);
  const store = read('src/pages/StorePage.tsx');
  assert.match(store, /aria-label="انتخاب دسته‌بندی کالا"/);
  assert.match(store, /role="listbox" aria-label="دسته‌بندی کالا"/);
  assert.doesNotMatch(store, /Dynamic Managed Category Strip/);
});

test('home dropdown labels short and service categories expanded', () => {
  const home = read('src/pages/HomePage.tsx');
  assert.match(home, /\{ value: 'all', label: 'همه محله‌ها' \}/);
  assert.match(home, /\{ value: 'all', label: 'همه خدمات' \}/);
  assert.match(home, /aria-label="جستجوی آرایشگاه"/);
  assert.match(home, /function HomeFilterDropdown/);
  assert.match(home, /role="listbox"/);
  assert.doesNotMatch(home, /<select[\s\S]*?همه محله‌ها/);
  assert.doesNotMatch(home, /همه محله‌های شیراز|همه خدمات آرایشی/);
  const cats = read('src/lib/barberCategories.ts');
  for (const id of ['styling', 'brows', 'nails', 'massage']) assert.match(cats, new RegExp(`id: '${id}'`));
  assert.match(cats, /SERVICE_FILTER_OPTIONS/);
  assert.match(read('src/pages/SalonsPage.tsx'), /matchesServiceFilter\(s\.name, serviceFilter\)/);
});

test('home CTAs attractive, showcase tabs one line, dropdown chevron unified', () => {
  const home = read('src/pages/HomePage.tsx');
  assert.match(home, /همین حالا نوبت بگیر/);
  assert.match(home, /آرایشگاه نزدیک من/);
  assert.doesNotMatch(home, /رزرو آنلاین نوبت.*←|همه آرایشگاه‌ها ←/);
  assert.match(home, /آرایشگاه‌ها<span className="inline-flex items-center justify-center min-w-\[22px\]/);
  const css = read('src/index.css');
  assert.match(css, /select \{[^}]*appearance: none;/);
  assert.match(css, /background-position: left 0\.7rem center;/);
  assert.match(css, /#main-content select, \[role="dialog"\] select, select\.ay-input \{ padding-left: 2\.3rem; \}/);
});

test('mobile product card actions stack by colour priority', () => {
  const store = read('src/pages/StorePage.tsx');
  const cart = store.indexOf('data-product-action="cart"');
  const payment = store.indexOf('data-product-action="telegram-payment"');
  const quick = store.indexOf('data-product-action="quick-order"');
  assert.ok(cart > 0 && cart < payment && payment < quick, 'cart, then telegram payment, then quick order');
  const actions = store.slice(cart, quick + 900);
  assert.doesNotMatch(actions, /grid-cols-2/);
  assert.match(actions, /btn-cta-primary'\} ay-add-cart-btn pointer-events-auto relative z-\[2\] w-full[^"]*min-h-\[48px\][^"]*font-bold/);
  assert.match(actions, /btn-cta-telegram pointer-events-auto relative z-\[2\] w-full[^"]*min-h-\[46px\]/);
  assert.match(actions, /w-full[^"]*min-h-\[44px\][^"]*border-outline-variant bg-surface-container-low text-on-surface-variant/);
  assert.doesNotMatch(actions, /border-\[#10b981\][^"]*bg-\[#10b981\]/);
  assert.match(actions, /h-\[30px\] w-\[30px\][\s\S]*?rounded-full[\s\S]*?text-\[23px\]/);
  const detail = read('src/pages/ProductDetailPage.tsx');
  assert.doesNotMatch(detail, /flyHeart/);
  assert.match(detail, /bg-\[#e11d63\] text-white/);
  assert.match(read('src/lib/heartBurst.ts'), /#e11d63/);
  assert.match(detail, /ay-cart-icon text-\[27px\]/);
  const css = read('src/index.css');
  assert.match(css, /\.ay-heart-fly \{/);
  assert.match(css, /66%, 100% \{ clip-path: inset\(0 0 0 0\); \}/);
  assert.match(css, /100% \{ opacity: 0; transform: translate\(-50%, -50%\) scale\(\.5\); \}/);
  const fly = read('src/lib/flyToCart.ts');
  assert.match(fly, /prefers-reduced-motion: reduce/);
  assert.match(fly, /data-cart-target="header"/);
  assert.match(fly, /window.innerWidth/);
  assert.match(read('src/lib/animationMath.ts'), /CART_FLIGHT_DURATION_MS = 1500/);
  assert.match(fly, /const duration = plan\.duration;/);
  assert.match(read('src/lib/animationMath.ts'), /heartFlight/);
  assert.match(fly, /ay-cart-target-pulse/);
  assert.match(read('src/components/Layout.tsx'), /data-cart-target="header"/);
  assert.match(read('src/lib/useCartToggle.ts'), /flyCartIconToHeader\(source, removing \? 'remove' : 'add'\)/);
  assert.match(store, /ay-cart-success ay-cart-added/);
  assert.match(detail, /cartToggle\.toggle\(product, source, ordQty, openDrawerAfter\)/);
  assert.match(css, /\.ay-fly-cart \{[\s\S]*?#1e2a44/);
  assert.match(css, /\.ay-cart-success \{[\s\S]*?#0a3d5c/);
  assert.doesNotMatch(css, /\.ay-fly-cart \{ display: none/);
  assert.match(store, /function CategoryIcon/);
  assert.match(store, /<CategoryIcon \/>/);
  assert.match(store, /<CategoryIcon active=\{active\} compact \/>/);
  assert.doesNotMatch(store, />category<\/span>/);
  assert.doesNotMatch(store, /data-no-card-link/);
  assert.match(css, /\.ay-support-btn \{[\s\S]*?linear-gradient\(145deg, #162038[\s\S]*?#1e3a5f[\s\S]*?#0e7490/);
  assert.match(css, /html\[data-theme="light"\] \.ay-support-btn \{[\s\S]*?#0369a1[\s\S]*?#0891b2/);
  assert.doesNotMatch(read('src/components/SupportFab.tsx'), /fuchsia|emerald-300/);
  assert.doesNotMatch(css, /\.ay-support-btn::after/);
  assert.match(read('src/pages/SalonsPage.tsx'), /searchParams\.get\('q'\)/);
  const migration = read('migrations/0036_current_product_names_specs.sql');
  for (const name of ['پیش‌بند اصلاح هاوایی مدل 03', 'قیچی اصلاح کوبالت مدل XZ', 'ماشین اصلاح وال Vapor Edition', 'واکس مو ردوان مدل S020', 'سشوار حرفه‌ای فیلیپس BHD274']) {
    assert.match(migration, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(store, /line-clamp-2 break-words min-h-\[48px\] sm:min-h-\[56px\]/);
  assert.match(store, /font-title font-bold text-\[15px\][^"]*sm:text-\[19px\]/);
  assert.doesNotMatch(store, /line-clamp-3 break-words min-h-\[60px\]/);
  const layout = read('src/components/Layout.tsx');
  assert.doesNotMatch(layout, /el\.scrollIntoView/);
  assert.match(read('src/App.tsx'), /if \(pageChanged\) window\.scrollTo/);
  assert.doesNotMatch(css, /scroll-snap-type/);
  assert.match(read('src/components/useDialogFocus.ts'), /preventScroll: true/);
  assert.match(read('src/pages/ProductDetailPage.tsx'), /mx-auto w-fit max-w-full overflow-hidden rounded-2xl/);
  assert.match(read('src/components/ProductImage.tsx'), /relative mx-auto block h-auto/);
  assert.match(css, /transition: transform 380ms/);
});

test('whole product card links to details, only action buttons intercept', async () => {
  for (const file of ['src/pages/StorePage.tsx', 'src/pages/HomePage.tsx', 'src/pages/ProductDetailPage.tsx', 'src/pages/SalonDetailPage.tsx']) {
    const src = read(file);
    assert.match(src, /absolute inset-0 z-\[1\]/, file);
    assert.match(src, /pointer-events-none/, file);
    if (file.includes('ProductDetailPage')) assert.match(src, /pointer-events-auto relative z-\[2\] w-full min-h-\[48px\]/, file);
    else assert.match(src, /ay-add-cart-btn pointer-events-auto relative z-\[2\]/, file);
  }
  const store = read('src/pages/StorePage.tsx');
  assert.match(store, /relative z-\[2\] pointer-events-none p-2\.5/);
  assert.match(store, /btn-cta-telegram pointer-events-auto/);
});

test('second tap decrements and rapid taps queue in click order', async () => {
  const { nextCartToggle } = await import('../src/lib/useCartToggle.ts');
  assert.deepEqual(nextCartToggle(0), { removing: false, target: 1 });
  assert.deepEqual(nextCartToggle(1), { removing: true, target: 0 });
  assert.deepEqual(nextCartToggle(3), { removing: true, target: 2 });
  assert.deepEqual(nextCartToggle(1, 1, true), { removing: false, target: 2 });
  const hook = read('src/lib/useCartToggle.ts');
  assert.match(hook, /queueRef/);
  assert.match(hook, /previous\.catch\(\(\) => undefined\)\.then/);
  assert.match(hook, /never lock the button/);
  const store = read('src/pages/StorePage.tsx');
  assert.doesNotMatch(store, /disabled=\{[^}]*busyHere/);
  const fly = read('src/lib/flyToCart.ts');
  assert.match(fly, /iconRect\.width >= 8 && iconRect\.height >= 8/);
});

test('return flight survives the add flight finishing and lands beside the label', () => {
  const fly = read('src/lib/flyToCart.ts');
  // Token guard: the older flight must not cancel the return flight.
  assert.match(fly, /const token = \+\+flightToken/);
  assert.match(fly, /cancelActiveFlight\(\);[\s\S]*const token = \+\+flightToken;/);
  assert.match(fly, /if \(token !== flightToken\) return;/);
  // Landing beside the label from the committed (new) label width.
  assert.match(fly, /requestAnimationFrame/);
  assert.match(fly, /ay-add-cart-label/);
  assert.match(fly, /\(labelRect\.width \+ 7\) \/ 2/);
  assert.match(fly, /direction === 'remove'[\s\S]*?end = sourcePoint\(\)/);
  const hook = read('src/lib/useCartToggle.ts');
  assert.match(hook, /animationPromise\.then\(clearDirection, clearDirection\)/);
  for (const file of ['src/pages/StorePage.tsx', 'src/pages/HomePage.tsx', 'src/pages/SalonDetailPage.tsx']) {
    assert.match(read(file), /const iconGone = animHere \? false : inCart;/, file);
  }
  assert.match(read('src/pages/ProductDetailPage.tsx'), /const iconGone = cartAnim \? false : cartAdded;/);
});

test('add-to-cart is chic minimal deep navy and salon cards are full-width on phones', () => {
  const css = read('src/index.css');
  assert.match(css, /\.ay-add-cart-btn:not\(\.ay-cart-success\):not\(\.ay-cart-busy\) \{[\s\S]*?background-image: linear-gradient\(135deg, #1e2a44, #162038\) !important;[\s\S]*?background-color: #1e2a44 !important;/);
  const home = read('src/pages/HomePage.tsx');
  assert.match(home, /ay-salon-card[^"]*flex flex-col/);
  assert.match(home, /w-full h-44 min-\[400px\]:h-52/);
  const salons = read('src/pages/SalonsPage.tsx');
  assert.match(salons, /ay-salon-card[^"]*flex flex-col sm:flex-row/);
  assert.match(salons, /w-full h-44 min-\[400px\]:h-52 sm:w-56 lg:w-64/);
  assert.match(css, /#main-content\.ay-salons-main \{ padding-inline: 8px !important; \}/);
});

test('desktop cart flight cannot silently no-op; salon cards equal on desktop; details chevron unified', () => {
  const fly = read('src/lib/flyToCart.ts');
  assert.match(fly, /querySelectorAll<HTMLElement>\('\[data-cart-target="header"\]'\)/);
  assert.match(fly, /rect\.width > 0 && rect\.height > 0/);
  assert.match(fly, /z-index:2147483000/);
  assert.match(fly, /position:fixed/);
  assert.doesNotMatch(fly, /if \(window\.matchMedia.*\) return;/);
  assert.match(fly, /const duration = plan\.duration;/);
  const home = read('src/pages/HomePage.tsx');
  assert.match(home, /auto-rows-fr/);
  assert.match(home, /ay-salon-card h-full md:h-\[424px\]/);
  const salons = read('src/pages/SalonsPage.tsx');
  assert.match(salons, /ay-salon-card sm:h-\[216px\] lg:h-\[224px\]/);
  assert.match(salons, /sm:w-56 lg:w-64 sm:h-full/);
  const detail = read('src/pages/ProductDetailPage.tsx');
  assert.match(detail, /material-symbols-outlined text-\[20px\][^>]*>expand_more<\/span>/);
  assert.doesNotMatch(detail, />\^<\/span>/);
});

test('favorite button label is one complete line on phones', () => {
  const detail = read('src/pages/ProductDetailPage.tsx');
  assert.match(detail, /ay-favorite-btn min-w-0/);
  assert.match(detail, /<span className="whitespace-nowrap">\{favorited \? 'در علاقه‌مندی‌ها' : 'علاقه‌مندی'\}<\/span>/);
  assert.match(read('src/index.css'), /\.ay-favorite-btn \{ padding-inline: \.5rem !important; white-space: nowrap; \}/);
});


test('quick order without cart is one stable portalled sheet on phone and desktop', () => {
  const dialog = read('src/components/QuickOrderDialog.tsx');
  const store = read('src/pages/StorePage.tsx');
  const detail = read('src/pages/ProductDetailPage.tsx');
  const css = read('src/index.css');
  assert.match(dialog, /createPortal\([\s\S]*document\.body/);
  assert.match(dialog, /ay-quick-order-backdrop fixed inset-0 z-\[80\]/);
  assert.doesNotMatch(dialog, /backdrop-blur/);
  assert.match(dialog, /max-h-\[100dvh\][\s\S]*sm:max-h-\[min\(92dvh,880px\)\]/);
  assert.match(dialog, /min-h-0 flex-1 overflow-y-auto overscroll-contain/);
  assert.match(dialog, /<footer className="shrink-0[\s\S]*مبلغ نهایی[\s\S]*ثبت سفارش سریع/);
  assert.match(dialog, /مشخصات گیرنده[\s\S]*تعداد و روش تحویل/);
  assert.match(dialog, /autoComplete="shipping name"[\s\S]*autoComplete="shipping tel"[\s\S]*autoComplete="shipping street-address"/);
  assert.match(dialog, /normalizeIranMobile/);
  assert.match(store, /<QuickOrderDialog[\s\S]*product=\{orderingProduct\}/);
  assert.match(detail, /<QuickOrderDialog[\s\S]*initialQuantity=\{ordQty\}/);
  assert.doesNotMatch(store, /Quick Order Modal/);
  assert.doesNotMatch(detail, /Quick order bottom sheet/);
  assert.match(css, /\.ay-quick-order-sheet \{[\s\S]*width: min\(100%, 680px\);/);
  for (const width of [280, 320, 360, 390, 430, 640, 768, 1024, 1440]) {
    const sheet = Math.min(width, 680);
    assert.ok(sheet <= width, `quick-order sheet fits ${width}`);
    assert.ok(sheet - 32 >= 248, `quick-order fields usable at ${width}`);
  }
});


test('cart buttons use one proportionate size system on phone and desktop', () => {
  const css = read('src/index.css');
  assert.match(css, /\.ay-add-cart-btn \{[\s\S]*min-height: 48px !important;/);
  assert.match(css, /\[data-product-action="telegram-payment"\] \{ min-height: 46px !important;/);
  assert.match(css, /\[data-product-action="quick-order"\] \{ min-height: 44px !important;/);
  assert.match(css, /\.ay-cart-cta\.ay-add-cart-btn \{ min-height: 54px !important;/);
  assert.match(css, /\.ay-cart-checkout-btn \{ min-height: 54px !important;/);
  assert.match(css, /@media \(min-width: 640px\) \{[\s\S]*\.ay-add-cart-btn \{ min-height: 50px !important; \}[\s\S]*\.ay-cart-checkout-btn \{ min-height: 56px !important; \}/);
  assert.match(read('src/pages/HomePage.tsx'), /ay-cart-telegram-icon-btn/);
  assert.match(read('src/components/CartDrawer.tsx'), /ay-cart-checkout-btn/);
  assert.match(read('src/pages/MiniAppPage.tsx'), /ay-mini-add-cart/);
});


test('mobile cart return flight is created synchronously and lands beside label', async () => {
  const fly = read('src/lib/flyToCart.ts');
  assert.match(fly, /document\.body\.appendChild\(flyer\)/);
  assert.doesNotMatch(fly, /\.animate\(/);
  assert.doesNotMatch(fly, /await new Promise[\s\S]{0,160}requestAnimationFrame/);
  assert.match(fly, /direction === 'remove'[\s\S]*end = sourcePoint\(\)/);
  assert.match(fly, /progress >= 0\.86[\s\S]*icon\.style\.opacity = '1'/);
  assert.match(fly, /cancelActiveFlight\(\);[\s\S]*const token = \+\+flightToken;/);
  const { cartFlightPoint } = await import('../src/lib/animationMath.ts');
  const start = { x: 350, y: 30 };
  const control = { x: 200, y: 48 };
  const end = { x: 120, y: 620 };
  assert.deepEqual(cartFlightPoint(0, start, control, end), start);
  assert.deepEqual(cartFlightPoint(1, start, control, end), end);
  const middle = cartFlightPoint(0.5, start, control, end);
  assert.ok(middle.y < (start.y + end.y) / 2, 'return flight arcs upward');
});


test('desktop login button sits beside header cart, coordinated and clear', () => {
  const layout = read('src/components/Layout.tsx');
  const cart = layout.indexOf('data-cart-target="header"');
  const login = layout.indexOf('ay-header-login-btn');
  assert.ok(cart > 0 && login > cart && login - cart < 1200, 'login immediately after cart in header actions');
  const css = read('src/index.css');
  assert.match(css, /@media \(min-width: 1024px\) \{[\s\S]*\.ay-header-login-btn \{[\s\S]*min-height: 48px;/);
});

test('every upload button says uploading and panel menu scroll is locked and stable', () => {
  const uploader = read('src/components/MediaUploader.tsx');
  assert.match(uploader, /uploading \? 'در حال آپلود…' :/);
  assert.match(uploader, /aria-busy=\{uploading\}/);
  assert.match(read('src/components/SiteAppearanceManager.tsx'), /logoUploading \? 'در حال آپلود…'/);
  assert.match(read('src/pages/PartnerRegisterPage.tsx'), /در حال آپلود امن فایل/);
  assert.match(read('src/components/dashboard/admin/StoreManagementPanel.tsx'), /در حال آپلود تصویر اصلی محصول/);
  const menu = read('src/components/dashboard/PanelSettings.tsx');
  assert.match(menu, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(menu, /h-\[86dvh\][\s\S]*?overflow-hidden/);
  assert.match(menu, /ay-panel-mobile-menu-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3/);
  assert.doesNotMatch(menu, /ay-panel-mobile-menu-scroll[^\"]*flex flex-col/);
  assert.match(menu, /SettingsGroup key=\{group\.title\} title=\{group\.title\} className="shrink-0"/);
  assert.doesNotMatch(menu, /max-h-\[86dvh\] overflow-y-auto/);
});

test('site header is truly frozen while scrolling', () => {
  const layout = read('src/components/Layout.tsx');
  assert.match(layout, /className="ay-fixed-top"/);
  assert.match(layout, /topBarHeight/);
  assert.doesNotMatch(layout, /ay-shell-header sticky/);
  const css = read('src/index.css');
  assert.match(css, /\.ay-fixed-top \{[\s\S]*?position: fixed;[\s\S]*?border-radius: 0;/);
});

test('selected dock item uses the header menu button sample, not a turquoise slab', () => {
  const css = read('src/index.css');
  // Translucent primary pill + hairline inset ring, exactly the old
  // header menu buttons under the search.
  assert.match(css, /\.ay-mobile-dock \.ay-bottom-link::before \{[\s\S]*?background-color: rgba\(0,0,0,\.3\);[\s\S]*?box-shadow: inset 0 0 0 1px color-mix\(in srgb, var\(--color-primary\) 65%, transparent\);/);
  assert.doesNotMatch(css, /\.ay-mobile-dock \.ay-bottom-link::before \{[^}]*#19e6e6/);
  assert.match(css, /\.ay-mobile-dock \.ay-bottom-link\.text-primary::before \{ opacity: 1; transform: scale\(1\); \}/);
  assert.doesNotMatch(css, /\.ay-mobile-dock \.ay-bottom-link::before \{[^}]*#e5c158/);
  // Header menu returns on desktop only, never on mobile.
  assert.match(read('src/components/Layout.tsx'), /aria-label="دسته‌بندی‌های اصلی" className="hidden lg:block"/);
});

test('security tab: backup codes expand like product details, email code named clearly, placeholders spelled right', () => {
  const sec = read('src/components/account/AccountSecuritySection.tsx');
  assert.match(sec, /کدهای پشتیبان[\s\S]*?AccountIcon name=\"expand\"/);
  assert.match(sec, /ay-details-panel flex flex-col gap-2\.5/); assert.match(sec, /line-through decoration-current/); assert.match(sec, /ساخت کدهای تازه/);
  assert.match(sec, /کد تأیید ایمیل/);
  assert.doesNotMatch(sec, /سوئیچ OTP/);
  assert.match(sec, /ay-2fa-activate-btn/);
  assert.match(sec, /placeholder="رمز عبور فعلی"/);
  assert.doesNotMatch(sec, /placeholder="مز عبور/);
});
