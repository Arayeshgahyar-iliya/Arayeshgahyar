import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
const logo = readFileSync(new URL('../src/components/PlatformLogo.tsx', import.meta.url), 'utf8');
test('header menu desktop-only; dock keeps active state', () => {
  assert.doesNotMatch(layout, /ay-header-nav|ay-nav-indicator|pendingNav|navItems/);
  assert.match(layout, /aria-label="دسته‌بندی‌های اصلی" className="hidden lg:block"/);
  assert.match(layout, /aria-current/);
  assert.match(css, /ay-page-enter/);
  // Desktop header selected item mirrors the mobile dock: darker shade
  // only, glass-blue hairline border and icon, never a blue fill.
  assert.match(layout, /ay-nav-link-active text-pearl font-bold/);
  assert.match(css, /\.ay-nav-link-active \{[\s\S]*?background-color: rgba\(0,0,0,\.3\);[\s\S]*?box-shadow: inset 0 0 0 1px color-mix\(in srgb, var\(--color-primary\) 65%, transparent\);/);
  assert.match(css, /\.ay-nav-link-active svg \{ color: color-mix\(in srgb, var\(--color-primary\) 70%, #ffffff\); \}/);
  assert.match(css, /html\[data-theme="light"\] \.ay-nav-link-active \{[\s\S]*?background-color: rgba\(18,38,58,\.1\);/);
});
test('official Atomic Mail logo file and articles icon', () => {
  // Real logo file from atomicmail.io/press-kit, embedded — no redrawn shape.
  assert.match(logo, /ATOMIC_MAIL_LOGO/);
  assert.match(logo, /لوگوی رسمی Atomic Mail/);
  assert.doesNotMatch(logo, /Five-pointed asterisk|atomic-grad/);
  const logos = readFileSync(new URL('../src/assets/platformLogos.ts', import.meta.url), 'utf8');
  assert.match(logos, /ATOMIC_MAIL_LOGO = "data:image\/png;base64,/);
  assert.match(layout, /ArticlesIcon/);
});
test('mobile: buttons complete, wrap, touch target, no page overflow', () => {
  assert.match(css, /Mobile completeness pass/);
  assert.match(css, /white-space: normal/);
  assert.doesNotMatch(css, /scroll-snap-type/);
  assert.match(css, /overscroll-behavior-x: contain/);
  const layoutSrc = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  assert.match(layoutSrc, /name="cart" className="w-9 h-9"/);
});

test('login default, register link, password rules and consent', async () => {
  const { assessPassword } = await import('../src/lib/password');
  assert.equal(assessPassword('abc').valid, false);
  assert.equal(assessPassword('abc def1').valid, false);
  assert.equal(assessPassword('12345678').valid, false);
  // Longer than 6 characters is accepted even when weak, with guidance.
  const weak = assessPassword('abcdefg');
  assert.equal(weak.valid, true);
  assert.equal(weak.label, 'ضعیف');
  assert.ok(weak.tips.some((t) => !t.done));
  assert.match(weak.message, /قابل قبول است/);
  assert.equal(assessPassword('Strong1!pass').valid, true);
  const login = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  // Default view is sign-in; no-account prompt goes to the register page.
  assert.match(login, /initialView = 'signin'/);
  assert.match(login, /ورود به حساب/);
  assert.match(login, /حساب ندارید؟/);
  assert.match(login, /pathname: '\/register'/);
  assert.match(login, /حساب دارید؟/);
  assert.doesNotMatch(login, /showRegisterFields/);
  assert.doesNotMatch(login, /ay-auth-tabs/);
  // Google strong-password suggestion via standard autocomplete.
  assert.match(login, /autoComplete="new-password"/);
  assert.match(login, /autoComplete="username"/);
  const strength = readFileSync(new URL('../src/components/PasswordStrength.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(strength, /اگر گوگل/);
  // Short professional consent with terms + privacy links only.
  assert.match(login, /با ساخت حساب،/);
  assert.match(login, /شرایط استفاده/);
  assert.match(login, /حریم خصوصی/);
  assert.doesNotMatch(login, /قوانین پرداخت/);
  const auth = readFileSync(new URL('../api/src/routes/auth.ts', import.meta.url), 'utf8');
  assert.match(auth, /passwordProblem\(password, 6\)/);
  assert.match(auth, /کمتر از ۶ کاراکتر یا دارای فاصله/);
});

test('hamburger tools menu: grouped settings rows on mobile and desktop', () => {
  assert.match(layout, /aria-controls="ay-tools-menu"/);
  assert.doesNotMatch(layout, /lg:hidden inline-flex items-center justify-center w-10 h-10/);
  for (const title of ['حساب کاربری', 'خدمات', 'پشتیبانی و ارتباط', 'قوانین', 'ظاهر و تنظیمات']) {
    assert.match(layout, new RegExp(title));
  }
  // Current value in row + chevron + active state + red logout last.
  assert.match(layout, /authUser\.full_name/);
  assert.match(layout, /اعلان تازه/);
  assert.match(layout, /name="chevron"/);
  assert.match(layout, /aria-current=\{active \? 'page'/);
  assert.match(layout, /text-red-400[\s\S]*خروج از حساب/);
  // Extra tools left the header rail for the menu.
  assert.doesNotMatch(layout, /to="\/articles"\n              data-nav-active/);
  // Minimal chic hamburger: 48px target, delicate lines, hairline
  // circle; drawer mounts only while open so no always-on full-screen
  // blur layer crashes/janks mobile GPUs.
  assert.match(layout, /aria-label="باز کردن منوی ابزارها"[\s\S]*?w-12 h-12/);
  assert.match(layout, /className="ay-menu-lines"/);
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(css, /\.ay-menu-btn \{[\s\S]*?border-radius: 999px;[\s\S]*?border: 1px solid[\s\S]*?box-shadow: none;/);
  assert.match(css, /\.ay-menu-lines span \{[\s\S]*?height: 1\.5px;/);
  assert.match(css, /\.ay-menu-lines span:nth-child\(2\) \{ width: 12px; \}/);
  assert.match(layout, /\{drawerOpen && \(/);
  assert.doesNotMatch(layout, /backdrop-blur-sm|aria-hidden=\{!drawerOpen\}/);
});

test('consent tick only for first-time account creation', () => {
  const login = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  assert.match(login, /useState\(false\);\n  const \[botPayload/);
  assert.doesNotMatch(login, /legalConsentRow\('با ورود،'\)/);
  assert.match(login, /legalConsentRow\('با ساخت حساب،'\)/);
  assert.doesNotMatch(login, /implicitConsentNote/);
  assert.doesNotMatch(login, /accept_policies: true/);
  assert.match(login, /accept_policies: acceptedPolicies/);
  assert.ok((login.match(/disabled=\{loading \|\| !acceptedPolicies\}/g) ?? []).length >= 3);
  const google = readFileSync(new URL('../src/components/GoogleSignInButton.tsx', import.meta.url), 'utf8');
  assert.match(google, /accept_policies: acceptPolicies/);
  const auth = readFileSync(new URL('../api/src/routes/auth.ts', import.meta.url), 'utf8');
  assert.ok((auth.match(/accept_policies !== true/g) ?? []).length >= 4);
  assert.match(auth, /First-time account creation requires the consent tick/);
  const strength = readFileSync(new URL('../src/components/PasswordStrength.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(strength, /اگر گوگل/);
});

test('turnstile runs for real; fallback only on real error', () => {
  const w = readFileSync(new URL('../src/components/BotProtectionWidget.tsx', import.meta.url), 'utf8');
  assert.match(w, /SCRIPT_TIMEOUT_MS = 12000/);
  assert.doesNotMatch(w, /verifyWatchdog|stallTimer|TURNSTILE_VERIFY_TIMEOUT_MS/);
  assert.match(w, /retry: 'auto'/);
  assert.match(w, /'error-callback'/);
  const g = readFileSync(new URL('../src/components/GoogleSignInButton.tsx', import.meta.url), 'utf8');
  assert.match(g, /#4285F4/);
  const login = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  assert.match(login, /label="ورود با google"/);
  assert.match(login, /label="ثبت نام با google"/);
});

test('no secure-login footer claim; address plaintext cleared', () => {
  const login = readFileSync(new URL('../src/pages/LoginPage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(login, /ورود امن آرایشگاه‌یار/);
  const owner = readFileSync(new URL('../api/src/routes/owner.ts', import.meta.url), 'utf8');
  assert.match(owner, /recipient_name = '', phone = '', address = ''/);
  assert.match(owner, /plaintextRemaining/);
});

test('shiraz neighborhoods alphabetical with real coordinates', async () => {
  const { DEFAULT_SHIRAZ_NEIGHBORHOODS } = await import('../api/src/neighborhoods');
  assert.ok(DEFAULT_SHIRAZ_NEIGHBORHOODS.length >= 240);
  const names = DEFAULT_SHIRAZ_NEIGHBORHOODS.map((n) => n.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'fa')));
  for (const n of DEFAULT_SHIRAZ_NEIGHBORHOODS) {
    assert.ok(n.lat > 29.4 && n.lat < 29.9 && n.lng > 52.3 && n.lng < 52.7, n.name);
  }
  const mig = readFileSync(new URL('../migrations/0035_shiraz_neighborhoods_osm.sql', import.meta.url), 'utf8');
  assert.match(mig, /OpenStreetMap/);
  assert.match(mig, /SET is_active = 0/);
  assert.doesNotMatch(mig, /DROP TABLE|DELETE FROM shiraz_neighborhoods/);
  // A neighborhood the owner adds by hand later lands in its Persian
  // alphabetical place automatically — server and display both sort.
  const hoods = readFileSync(new URL('../api/src/neighborhoods.ts', import.meta.url), 'utf8');
  assert.match(hoods, /localeCompare\([\s\S]*?'fa'\)/);
  const appCtx = readFileSync(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  assert.match(appCtx, /a\.name\.localeCompare\(b\.name, 'fa'\)/);
});

test('mobile root causes: layered globals, real links, one primary action', () => {
  // Unlayered globals used to beat Tailwind utilities and crush icons.
  assert.match(css, /@layer base \{\s*:where\(button, a\[class\*="min-h-"\]\) \{ padding-inline/);
  assert.match(css, /@layer base \{\s*#main-content button/);
  assert.doesNotMatch(css, /#main-content table \{ display: block/);
  assert.doesNotMatch(css, /:where\(\.flex\):has\(> button\)/);
  const search = readFileSync(new URL('../src/components/GlobalSearch.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(search, /'\/cart'/);
  assert.match(search, /action: 'cart'/);
  assert.match(search, /openCartDrawer\(\)/);
  const callbacks = readFileSync(new URL('../api/src/routes/telegram/callbacks.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(callbacks, /\/owner\/store/);
  assert.match(callbacks, /ay-console-9f4k\/orders\?tab=receipts/);
  const checker = readFileSync(new URL('../scripts/check-links.mjs', import.meta.url), 'utf8');
  assert.match(checker, /Tuple nav arrays/);
  assert.match(checker, /Backend-built site links/);
  const account = readFileSync(new URL('../src/pages/AccountPage.tsx', import.meta.url), 'utf8');
  assert.match(account, /searchParams\.get\('payment'\)/);
  assert.match(layout, /دسترسی اصلی/);
  assert.doesNotMatch(layout, /navItems/);
});

test('salons mobile: full sort label, specialty dropdown, no auto-scroll, map search', () => {
  const salons = readFileSync(new URL('../src/pages/SalonsPage.tsx', import.meta.url), 'utf8');
  assert.match(salons, /grid-cols-\[6\.5rem_minmax\(0,1fr\)\]/);
  assert.match(salons, /مرتب‌سازی: پیشنهادی/);
  assert.match(salons, /aria-haspopup="listbox"/);
  assert.match(salons, /تخصص: \{barberCategory/);
  assert.doesNotMatch(salons, /Barber Specialty Category Filter Strip/);
  // Map initializes only while visible and never flies on filter/scroll.
  assert.match(salons, /mobileShowMap \|\| isDesktopMap/);
  assert.match(salons, /!selectedPinId \|\| !selectedSalon/);
  // No floating map button over salon photos; in-flow switch instead.
  assert.doesNotMatch(salons, /setMobileShowMap\(\(v\) => !v\)/);
  assert.match(salons, /نقشه و انتخاب سالن/);
  assert.match(salons, /جستجو و انتخاب آرایشگاه روی نقشه/);
  assert.match(salons, /mapSalonOptions/);
  assert.doesNotMatch(salons, /absolute bottom-3 inset-x-3/);
  // Minimal hamburger hairline visible in both themes.
  assert.match(layout, /ay-icon-btn ay-menu-btn/);
  assert.match(css, /\.ay-menu-btn \{[^}]*border: 1px solid/);
});

test('fluid responsive sizing and left-attached drawer', () => {
  assert.match(css, /--ay-page-gutter: clamp\(10px, 3\.4dvw, 24px\)/);
  assert.match(css, /--ay-touch: clamp\(44px, 12dvw, 48px\)/);
  assert.match(css, /--ay-drawer-w: min\(88dvw, 20rem\)/);
  assert.match(css, /safe-area-inset-left/);
  assert.match(layout, /ay-tools-drawer absolute left-0 top-0 bottom-0/);
  assert.doesNotMatch(layout, /ay-drawer-enter relative mr-auto/);
  assert.match(css, /\[role="dialog"\] > \.ay-tools-drawer \{ max-width: none; margin: 0; \}/);
});

test('responsive math checked across phone tablet desktop widths', () => {
  const widths = [320, 340, 360, 390, 414, 430, 480, 640, 768, 820, 1024, 1280, 1440];
  for (const w of widths) {
    const gutter = Math.min(24, Math.max(10, 3.4 * w / 100));
    const touch = Math.min(48, Math.max(44, 12 * w / 100));
    const drawer = Math.min(0.88 * w, 320);
    assert.ok(w - 2 * gutter > 280, `content at ${w}`);
    assert.ok(touch >= 44 && touch <= 48, `touch at ${w}`);
    assert.ok(drawer <= w - 24, `drawer leaves backdrop at ${w}`);
  }
  assert.doesNotMatch(css, /calc\(100vw -/);
  assert.match(css, /#main-content\[class\*="px-"\] \{ padding-inline:/);
});

test('buttons forms and text boxes scale proportionally together', () => {
  assert.match(css, /--ay-control-h: clamp\(44px, 12\.5dvw, 52px\)/);
  assert.match(css, /--ay-control-pad: clamp\(11px, 3\.6dvw, 18px\)/);
  assert.match(css, /--ay-control-font: clamp\(13px, 3\.7dvw, 15px\)/);
  assert.match(css, /input:not\(\[type="checkbox"\]\)[\s\S]*?min-height: var\(--ay-control-h\)/);
  assert.match(css, /textarea \{ min-height: calc\(var\(--ay-control-h\) \* 2\)/);
});

test('cart icons, calm stable fly animation, drawer hierarchy, full add label', () => {
  const fly = readFileSync(new URL('../src/lib/flyToCart.ts', import.meta.url), 'utf8');
  const store = readFileSync(new URL('../src/pages/StorePage.tsx', import.meta.url), 'utf8');
  const drawer = readFileSync(new URL('../src/components/CartDrawer.tsx', import.meta.url), 'utf8');
  const icons = readFileSync(new URL('../src/components/HeaderIcon.tsx', import.meta.url), 'utf8');
  // Quick-order icon is inline SVG, never the icon font.
  assert.match(icons, /bolt:/);
  assert.doesNotMatch(store, /name="bolt"/);
  assert.doesNotMatch(store, />bolt</);
  // Header cart glyph is not squeezed by global button padding.
  assert.match(css, /\.ay-icon-btn \{[^}]*padding: 0 !important/);
  assert.match(css, /ay-cart-btn svg \{ width: clamp\(25px/);
  // Calm flight, clone always removed, icon restored, promise settles.
  assert.match(fly, /cartFlight/);
  assert.match(fly, /duration \+ 500/);
  // Cart badge stays inside the button (never clipped by the frozen
  // header top) and scales with the phone width.
  assert.match(layout, /className="ay-cart-badge"/);
  assert.doesNotMatch(layout, /-top-2 -left-2/);
  assert.match(css, /\.ay-cart-badge, \.ay-notification-badge \{[\s\S]*?top: 2px; left: 2px;/);
  assert.match(css, /\.ay-cart-badge \{[\s\S]*?min-width: clamp\(18px, 5dvw, 22px\);/);
  // Phone and desktop flights: one fixed 1.5s, gentle sine easing,
  // clock starts on the first painted frame at any refresh rate.
  assert.match(fly, /const duration = plan\.duration;/);
  assert.doesNotMatch(fly, /reducedMotion \? 320/);
  assert.match(fly, /Math\.cos\(Math\.PI \* progress\)/);
  assert.match(fly, /if \(startedAt === null\) startedAt = now;/);
  assert.match(fly, /flyer\.remove\(\);/);
  assert.match(fly, /restoreIcon\(icon\);/);
  // Blue/gold identity, no orange.
  assert.doesNotMatch(css, /#f97316|249, 115, 22/);
  assert.match(css, /ay-fly-cart \{[\s\S]*?#1e2a44/);
  // Drawer hierarchy + full add-to-cart label on mobile.
  assert.match(drawer, /ay-cart-drawer/);
  assert.match(css, /\.ay-cart-total \{ font-size: 18px/);
  assert.match(store, /ay-add-cart-btn/);
  assert.match(store, /ay-add-cart-label/);
  assert.match(css, /\.ay-add-cart-label \{ white-space: normal/);
});

test('abandoned cart reminder shows at most twice', () => {
  assert.match(layout, /ay-cart-reminder/);
  assert.match(layout, /count >= 2/);
  assert.match(layout, /cartReminderShow/);
});

test('animation calculation system: live coordinates, 1.5s cart, scaled heart', async () => {
  const { cartFlight, heartFlight } = await import('../src/lib/animationMath.ts');
  for (const w of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
    const vp = { width: w, height: Math.round(w * 1.8) };
    const plan = cartFlight(vp, { left: w / 2, top: 600, width: 40, height: 40 }, { left: w - 60, top: 8, width: 48, height: 48 });
    assert.equal(plan.duration, 1500, `cart 1.5s at ${w}`);
    assert.equal(plan.to.x, w - 36);
    assert.ok(plan.size >= 46 && plan.size <= 60);
    const heart = heartFlight(vp, { left: w / 2, top: 500, width: 24, height: 24 });
    assert.ok(heart.jump >= 24 && heart.jump <= 190, `heart jump at ${w}`);
    assert.ok(heart.size >= 40 && heart.size <= 52, `heart size at ${w}`);
    assert.ok(heart.from.y - heart.jump >= 24, 'heart stays on screen');
  }
  const fly = readFileSync(new URL('../src/lib/flyToCart.ts', import.meta.url), 'utf8');
  assert.match(fly, /cartFlight\(/);
  const heart = readFileSync(new URL('../src/lib/heartBurst.ts', import.meta.url), 'utf8');
  assert.match(heart, /heartFlight\(/);
  assert.match(css, /\.ay-heart-fly \{/);
});

test('animation math detailed matrix: every device, corner, bad input', async () => {
  const { cartFlight, heartFlight } = await import('../src/lib/animationMath.ts');
  const widths = [280, 320, 340, 360, 390, 414, 430, 480, 640, 768, 820, 1024, 1280, 1440, 1920];
  for (const w of widths) {
    for (const h of [480, 700, 900, 1200]) {
      const vp = { width: w, height: h };
      for (const src of [
        { left: 0, top: 0, width: 44, height: 44 },
        { left: w - 44, top: h - 44, width: 44, height: 44 },
        { left: w / 2, top: h / 2, width: 40, height: 40 },
        { left: -80, top: h + 80, width: 40, height: 40 },
      ]) {
        const plan = cartFlight(vp, src, { left: w - 56, top: 6, width: 48, height: 48 });
        assert.equal(plan.duration, 1500);
        for (const v of [plan.from.x, plan.from.y, plan.to.x, plan.to.y, plan.midX, plan.liftY, plan.size, plan.peakScale]) {
          assert.ok(Number.isFinite(v), `finite at ${w}x${h}`);
        }
        assert.ok(plan.from.x >= 24 && plan.from.x <= w - 24 + 1, `from x in viewport ${w}`);
        assert.ok(plan.liftY >= 48, 'lift stays on screen');
        assert.ok(plan.size >= 46 && plan.size <= 60);
        const heart = heartFlight(vp, src);
        assert.ok(heart.jump >= 24 && heart.jump <= 190);
        assert.ok(heart.from.y - heart.jump >= 8, `heart on screen ${w}x${h}`);
        assert.ok(heart.size >= 40 && heart.size <= 52);
      }
    }
  }
  // Bad input never produces NaN.
  const bad = cartFlight({ width: NaN, height: Infinity }, { left: NaN, top: NaN, width: -5, height: 0 }, { left: 0, top: 0, width: 0, height: 0 });
  assert.ok(Number.isFinite(bad.from.x) && Number.isFinite(bad.liftY));
});


test('owner console mobile scroll: dvh, solid sticky bars, contained nested scroll', () => {
  const owner = readFileSync(new URL('../src/pages/OwnerPanelPage.tsx', import.meta.url), 'utf8');
  const menu = readFileSync(new URL('../src/components/dashboard/PanelSettings.tsx', import.meta.url), 'utf8');
  assert.match(owner, /ay-owner-console min-h-dvh/);
  assert.doesNotMatch(owner, /min-h-screen flex flex-col bg-surface text-on-surface ay-page-bottom-pad/);
  assert.match(owner, /bg-surface sm:bg-surface\/92 sm:backdrop-blur-md/);
  assert.match(owner, /ay-bottom-bar[^"]*bg-surface border-t/);
  assert.match(css, /\.ay-owner-console #main-content \{[^}]*overflow-anchor: none/);
  assert.match(css, /\.ay-owner-console \[class\*="overflow-x-auto"\] \{[^}]*touch-action: pan-x pan-y/);
  assert.match(menu, /ay-panel-mobile-menu[^"]*overscroll-contain/);
});

test('account panel: every section visible in one simple menu', () => {
  const src = readFileSync(new URL('../src/pages/AccountPage.tsx', import.meta.url), 'utf8');
  for (const label of ['نوبت‌های من', 'سفارش‌ها', 'اعلان‌ها', 'ذخیره‌شده‌ها', 'مشخصات من', 'نشانی‌ها', 'نظرات و شکایات', 'امنیت و حریم خصوصی']) {
    assert.ok(src.includes(label), label);
  }
  // Grouped side-menu management, exactly like the hamburger drawer:
  // titled groups, flat ay-menu-row rows with icon, current value and
  // chevron; sticky side column on desktop, same rows above content
  // on mobile.
  assert.ok(src.includes("title: 'رزرو و خرید'"));
  assert.ok(src.includes("title: 'حساب من'"));
  assert.ok(src.includes('accountNavGroups.map((group)'));
  assert.ok(src.includes('ay-account-side-menu'));
  assert.ok(src.includes('lg:grid-cols-[19rem_minmax(0,1fr)]'));
  assert.ok(src.includes('lg:sticky lg:top-36'));
  assert.ok(src.includes('ay-menu-group'));
  assert.ok(src.includes('ay-menu-row text-right'));
  assert.ok(src.includes('ay-menu-row-active'));
  assert.ok(src.includes('item.value'));
  assert.ok(src.includes('name="chevron-left"'));
  assert.ok(!src.includes('ay-rail flex items-center gap-1.5 overflow-x-auto'));
  assert.ok(!src.includes('grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4'));
  assert.ok(!src.includes('aria-label="خلاصه حساب"'));
  for (const tab of ['profile', 'bookings', 'orders', 'activity', 'saved', 'addresses', 'notifications', 'security']) {
    assert.ok(src.includes(`activeTab === '${tab}'`), tab);
  }
  // Permanent deletion asks exactly this, with «بله»/«خیر» and «خیر»
  // as the default (ConfirmDialog auto-focuses the cancel button).
  assert.ok(src.includes('title="آیا از حذف حساب کاربری خود اطمینان دارید؟"'));
  assert.ok(src.includes('confirmLabel="بله" cancelLabel="خیر"'));
  const dialog = readFileSync(new URL('../src/components/ConfirmDialog.tsx', import.meta.url), 'utf8');
  assert.match(dialog, /autoFocus[^>]*onClick=\{onCancel\}/);
  // Logout is handy in the account header, quiet neutral with red
  // text only, and far from the delete-account card inside security.
  assert.ok(src.includes('aria-label="خروج از حساب؛ حساب و داده‌های شما می‌ماند"'));
  assert.ok(src.includes('border-outline-variant bg-surface-container-low text-error'));
  // Bookings status filter is an in-site dropdown under the
  // description, not a row of buttons.
  const bookings = readFileSync(new URL('../src/components/account/AccountBookingsSection.tsx', import.meta.url), 'utf8');
  assert.ok(bookings.includes('نمایش نوبت‌ها: {selectedFilter.label}'));
  assert.ok(bookings.includes('aria-haspopup="listbox"'));
  assert.ok(!bookings.includes('overflow-x-auto pb-0.5'));
  const orders = readFileSync(new URL('../src/components/account/AccountOrdersSection.tsx', import.meta.url), 'utf8');
  assert.ok(orders.includes('نمایش سفارش‌ها: {selectedFilter.label}'));
  assert.ok(!orders.includes('overflow-x-auto pb-0.5'));
});

test('header shows the logged-in name beside the account button', () => {
  assert.ok(layout.includes('max-w-[64px] min-[400px]:max-w-[96px] min-[640px]:max-w-[140px] lg:max-w-[180px] truncate'));
  assert.ok(layout.includes('حساب من'));
  assert.ok(layout.includes('title={authUser ? authUser.full_name : undefined}'));
});

test('mobile header stays frozen while scrolling', () => {
  assert.match(css, /\.ay-fixed-top \{[^}]*position: fixed;[^}]*z-index: 50;[^}]*border-radius: 0;/s);
  assert.match(layout, /className=\"ay-fixed-top\"/);
});

test('clear cart: exact consequence, server endpoint, responsive button', () => {
  const drawer = readFileSync(new URL('../src/components/CartDrawer.tsx', import.meta.url), 'utf8');
  const pub = readFileSync(new URL('../api/src/routes/public.ts', import.meta.url), 'utf8');
  assert.ok(drawer.includes('خالی‌کردن سبد'));
  assert.ok(drawer.includes('همه محصولات سبد خرید حذف شوند؟'));
  assert.ok(drawer.includes('بله، تمام سبد را خالی کن'));
  assert.ok(drawer.includes('سبد خرید بماند'));
  assert.ok(pub.includes("router.delete('/cart'"));
});

test('account page: global simple pattern, green only for success, internal icons, minimal toggle button', () => {
  const security = readFileSync(new URL('../src/components/account/AccountSecuritySection.tsx', import.meta.url), 'utf8');
  const shared = readFileSync(new URL('../src/components/account/shared.ts', import.meta.url), 'utf8');
  const orders = readFileSync(new URL('../src/components/account/AccountOrdersSection.tsx', import.meta.url), 'utf8');
  // No subset-font ligatures or emoji icons anywhere in the account:
  // every icon is an internal SVG that always renders.
  assert.doesNotMatch(security, /icon="(mail|send|devices|login|key)"/);
  assert.match(security, /iconNode=\{<AccountIcon name="mail"/);
  assert.match(security, /iconNode=\{<AccountIcon name="devices"/);
  assert.doesNotMatch(shared, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  // Global account pattern: neutral cards, navy primary action.
  // Glass green lives only in success messages, never decoration.
  assert.doesNotMatch(css, /--ay-glass-green/);
  assert.match(css, /\.ay-account-page button\.bg-primary,[\s\S]*?background-color: #1e2a44 !important/);
  const accountSrc = security + orders;
  assert.doesNotMatch(accountSrc, /32C48D|emerald/);
  assert.doesNotMatch(css, /ay-crescent/);
  // The old switch is gone entirely: a plain minimal pill button with a
  // status dot, and both second-factor method cards share one height.
  assert.doesNotMatch(css, /ay-account-switch/);
  assert.doesNotMatch(security, /ay-account-switch|role="switch"/);
  assert.match(css, /\.ay-2fa-toggle-btn \{/);
  assert.match(css, /\.ay-2fa-method-card \{ height: 9\.25rem; \}/);
  assert.equal((security.match(/ay-2fa-method-card/g) || []).length, 2);
  assert.match(security, /ay-2fa-toggle-btn/);
  assert.match(security, /ارسال کد به ایمیل/);
  assert.doesNotMatch(orders, /violet|cyan-400|blue-400/);
  assert.match(orders, /ay-account-status-positive/);
  assert.match(css, /\.ay-account-status-positive \{[\s\S]*?52 211 153/);
  assert.match(security, /ay-account-status-positive[^>]*>متصل/);
});

test('owner SEO icon is internal Google SVG on desktop, mobile menu and tool search', () => {
  const owner = readFileSync(new URL('../src/pages/OwnerPanelPage.tsx', import.meta.url), 'utf8');
  const admin = readFileSync(new URL('../src/pages/AdminPanelPage.tsx', import.meta.url), 'utf8');
  const settings = readFileSync(new URL('../src/components/dashboard/PanelSettings.tsx', import.meta.url), 'utf8');
  const search = readFileSync(new URL('../src/components/dashboard/PanelToolSearch.tsx', import.meta.url), 'utf8');
  const nav = readFileSync(new URL('../src/lib/panelNav.ts', import.meta.url), 'utf8');
  // travel_explore has no glyph in the subset icon font and leaked as raw
  // English/blank in the mobile menu; SEO always uses the internal SVG.
  assert.doesNotMatch(nav, /travel_explore/);
  assert.match(owner, /iconNode: item\.id === 'seo' \? <GoogleLogo size=\{20\} \/>/);
  assert.match(admin, /iconNode: item\.id === 'seo' \? <GoogleLogo size=\{20\} \/>/);
  assert.match(settings, /iconNode=\{item\.iconNode\}/);
  assert.match(search, /item\.id === 'seo' \? \(\s*<GoogleLogo size=\{20\} \/>/);
});
