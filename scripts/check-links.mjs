#!/usr/bin/env node
/**
 * Static internal-link checker for ArayeshgahYar (no dependencies).
 *
 * What it does:
 *  1. Reads the route manifest (src/lib/routes.ts: ROUTES + PORTAL_ROUTES)
 *     and every <Route path=...> declared in src/App.tsx, including legacy
 *     alias/redirect routes (e.g. /about-us, /signin, /index.html) and
 *     parametric routes (e.g. /salon/:id, /legal/:tab, portal /:section).
 *     The catch-all "*" route is intentionally NOT a match target, otherwise
 *     every broken link would look valid.
 *  2. Extracts internal links from every .ts/.tsx file under src/:
 *       to="..." / href="..." literals, to={...} / href={...} expressions
 *       (string & template literals inside ternaries), navigate(...),
 *       object props `to: '...'` / `href: '...'`, ROUTES.x / PORTAL_ROUTES.x
 *       references, `${PORTAL_ROUTES.x}/section` templates and the known
 *       URL builders from src/lib/routes.ts (buildSalonDetailUrl, ...).
 *     Query strings and hashes are stripped before matching; a template
 *     interpolation `${...}` becomes a single `:param` segment.
 *  3. Validates public/sitemap.xml: every <loc> must be on the canonical
 *     origin, match a defined route, not be a private/alias route and not
 *     be duplicated. Also checks the canonical/og:url origin in index.html.
 *  4. Flags empty/placeholder links (href="", href="#", example.com, ...)
 *     and malformed literal external/social URLs.
 *
 * Fully dynamic targets (to={item.to}, navigate(returnTo), href={signedUrl})
 * cannot be resolved statically; they are counted as "skipped", not errors.
 * Backend paths (/api/...) and static files that exist under public/ are
 * accepted; missing public files are errors.
 *
 * Usage:  node scripts/check-links.mjs [--json]
 * Exit:   0 = no broken links, 1 = at least one error (CI-friendly).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SITE_ORIGIN = 'https://arayeshgahyar.ir';
const JSON_OUT = process.argv.includes('--json');

// Routes that must never appear in the sitemap (private or legacy aliases
// whose canonical URL is a different path). Portal slugs are matched via
// PORTAL_ROUTES values read from routes.ts, so they are never hardcoded here.
const SITEMAP_FORBIDDEN = new Set([
  '/login', '/register', '/forgot-password', '/account', '/claim',
  '/signin', '/signup', '/auth', '/reset-password', '/claim-salon',
  '/salon-panel', '/about-us', '/contact-us', '/support', '/index.html',
]);

// Known URL builders in src/lib/routes.ts -> route pattern they produce.
const BUILDERS = {
  buildSalonsUrl: '/salons',
  buildSalonDetailUrl: '/salon/:param',
  buildBookingUrl: '/booking/:param', // also valid without arg (/booking)
  buildProductDetailUrl: '/product/:param',
  buildLegalUrl: '/legal/:param', // also valid without arg (/legal)
  buildClaimSalonUrl: '/claim/:param', // also valid without arg (/claim)
};

const errors = [];
const warnings = [];
let checkedLinks = 0;
let skippedDynamic = 0;

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}
function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}
function report(file, index, text, message) {
  errors.push({ file: rel(file), line: lineOf(text, index), message });
}

// ---------------------------------------------------------------- routes ---
function parseRouteManifest() {
  const file = path.join(SRC, 'lib', 'routes.ts');
  const text = fs.readFileSync(file, 'utf8');
  const manifest = { ROUTES: {}, PORTAL_ROUTES: {} };
  for (const name of Object.keys(manifest)) {
    const block = text.match(new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const`));
    if (!block) throw new Error(`Cannot find ${name} in src/lib/routes.ts`);
    for (const m of block[1].matchAll(/(\w+):\s*'([^']+)'/g)) {
      manifest[name][m[1]] = m[2];
    }
  }
  return manifest;
}

const MANIFEST = parseRouteManifest();

function resolveManifestRef(expr) {
  const m = expr.trim().match(/^(ROUTES|PORTAL_ROUTES)\.(\w+)$/);
  if (!m) return null;
  return MANIFEST[m[1]][m[2]] ?? null;
}

/** Replace ${ROUTES.x}/${PORTAL_ROUTES.x} with their value, other ${...} with :param. */
function templateToPattern(raw) {
  return raw.replace(/\$\{([^}]*)\}/g, (_all, expr) => {
    const resolved = resolveManifestRef(expr);
    return resolved ?? ':param';
  });
}

function parseDefinedRoutes() {
  const file = path.join(SRC, 'App.tsx');
  const text = fs.readFileSync(file, 'utf8');
  const routes = [];
  // path="..." | path={ROUTES.x} | path={`${PORTAL_ROUTES.x}/:section`}
  // (balancedBlock is needed: the template form contains its own braces)
  for (const m of text.matchAll(/<Route\s+path=/g)) {
    const at = m.index + m[0].length;
    let routePath = null;
    if (text[at] === '"' || text[at] === "'") {
      const end = text.indexOf(text[at], at + 1);
      routePath = text.slice(at + 1, end);
    } else if (text[at] === '{') {
      const expr = balancedBlock(text, at).trim();
      routePath = resolveManifestRef(expr);
      if (routePath === null && expr.startsWith('`')) {
        routePath = templateToPattern(expr.slice(1, -1));
      }
    }
    if (!routePath) {
      report(file, m.index, text, `Unresolvable <Route> path at offset ${at}`);
      continue;
    }
    if (routePath === '*') continue; // catch-all must not mask broken links
    routes.push(routePath);
  }
  return [...new Set(routes)];
}

const DEFINED_ROUTES = parseDefinedRoutes();

function normalizePathname(p) {
  let out = p.split(/[?#]/)[0];
  if (out.length > 1) out = out.replace(/\/+$/, '');
  return out || '/';
}

function segments(p) {
  return normalizePathname(p).split('/').filter(Boolean);
}

/** Does a concrete/pattern link path match any defined route? */
function matchesRoute(linkPath) {
  const linkSegs = segments(linkPath);
  return DEFINED_ROUTES.some((route) => {
    const routeSegs = segments(route);
    if (routeSegs.length !== linkSegs.length) return false;
    return routeSegs.every((seg, i) => {
      const linkSeg = linkSegs[i];
      if (seg.startsWith(':')) return linkSeg.length > 0;
      // A dynamic segment in the link (e.g. /legal/${doc.id}) is fine as
      // long as the route has a segment in that position.
      if (linkSeg === ':param' || linkSeg.startsWith(':')) return true;
      return seg === linkSeg;
    });
  });
}

// ------------------------------------------------------------- extraction ---
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Extract a balanced {...} or (...) block starting at `start` (the opener). */
function balancedBlock(text, start) {
  const open = text[start];
  const close = open === '{' ? '}' : ')';
  let depth = 0;
  let quote = null;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      else if (quote === '`' && ch === '$' && text[i + 1] === '{') {
        // Template interpolation: skip its balanced braces.
        let d = 1;
        i += 2;
        while (i < text.length && d > 0) {
          if (text[i] === '{') d++;
          else if (text[i] === '}') d--;
          i++;
        }
        i--;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return text.slice(start + 1, i);
    }
  }
  return text.slice(start + 1);
}

/** All candidate link targets inside an expression (ternaries included). */
function targetsInExpression(expr) {
  const targets = [];
  // String literals
  for (const m of expr.matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)) {
    targets.push(m[1] ?? m[2]);
  }
  // Template literals
  for (const m of expr.matchAll(/`([^`]*)`/g)) {
    targets.push(templateToPattern(m[1]));
  }
  // ROUTES.x / PORTAL_ROUTES.x references (not already inside a template)
  const withoutTemplates = expr.replace(/`[^`]*`/g, '');
  for (const m of withoutTemplates.matchAll(/\b(ROUTES|PORTAL_ROUTES)\.(\w+)/g)) {
    const value = MANIFEST[m[1]][m[2]];
    if (value) targets.push(value);
    else targets.push(`__unknown_ref__:${m[1]}.${m[2]}`);
  }
  // Known URL builders
  for (const [fn, pattern] of Object.entries(BUILDERS)) {
    if (new RegExp(`\\b${fn}\\s*\\(`).test(expr)) targets.push(pattern);
  }
  return targets;
}

const PLACEHOLDER_RE = /(example\.(com|org|net)|placeholder|your[-_](domain|site|handle|username)|localhost|127\.0\.0\.1)/i;
const SOCIAL_RE = /^https:\/\/(t\.me|telegram\.me|instagram\.com|ble\.ir|eitaa\.com|rubika\.ir)\/[A-Za-z0-9_.-]+\/?$/;

function checkTarget(file, index, text, rawTarget) {
  const target = String(rawTarget).trim();
  if (target.startsWith('__unknown_ref__:')) {
    report(file, index, text, `Unknown route reference ${target.slice(16)} (not in src/lib/routes.ts)`);
    return;
  }
  if (target === '' || target === '#') {
    report(file, index, text, `Empty/placeholder link target "${target}"`);
    return;
  }
  if (target.startsWith('#')) return; // in-page anchor, checked separately
  if (/^(mailto:|tel:|sms:|otpauth:)/i.test(target)) {
    if (/^(mailto:|tel:)\s*$/.test(target) || PLACEHOLDER_RE.test(target)) {
      report(file, index, text, `Broken contact link "${target}"`);
    }
    checkedLinks++;
    return;
  }
  if (/^https?:\/\//i.test(target)) {
    checkedLinks++;
    let url;
    try {
      url = new URL(target);
    } catch {
      report(file, index, text, `Malformed external URL "${target}"`);
      return;
    }
    if (PLACEHOLDER_RE.test(url.hostname)) {
      report(file, index, text, `Placeholder external URL "${target}"`);
    }
    // A bare social-domain root (https://t.me/ with no handle) is a dead link.
    if (/^(t\.me|telegram\.me|instagram\.com|ble\.ir|eitaa\.com|rubika\.ir)$/.test(url.hostname)
        && url.pathname.replace(/\//g, '') === '') {
      report(file, index, text, `Social link without a handle "${target}"`);
    }
    return;
  }
  if (!target.startsWith('/')) return; // relative/dynamic fragment, not a route
  checkedLinks++;
  const pathname = normalizePathname(target);
  if (pathname.startsWith('/api/')) return; // backend endpoint, not a page route
  // Static file under public/ (assets, fonts, robots.txt, sitemap.xml, ...)
  if (/\.[a-z0-9]{2,5}$/i.test(pathname) && pathname !== '/index.html') {
    if (!fs.existsSync(path.join(PUBLIC_DIR, pathname))) {
      report(file, index, text, `Link to missing public file "${target}"`);
    }
    return;
  }
  if (!matchesRoute(pathname)) {
    report(file, index, text, `Broken internal link "${target}" — no matching route in src/App.tsx`);
  }
}

function checkFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  const seenSpans = [];

  // 1) JSX literal attributes: to="..." href='...'
  for (const m of text.matchAll(/\b(?:to|href)=(?:"([^"]*)"|'([^']*)')/g)) {
    checkTarget(file, m.index, text, m[1] ?? m[2]);
    seenSpans.push([m.index, m.index + m[0].length]);
  }
  // 2) JSX expression attributes: to={...} href={...}
  for (const m of text.matchAll(/\b(?:to|href)=\{/g)) {
    const braceAt = m.index + m[0].length - 1;
    const expr = balancedBlock(text, braceAt);
    const targets = targetsInExpression(expr);
    if (targets.length === 0) skippedDynamic++;
    for (const t of targets) checkTarget(file, m.index, text, t);
    seenSpans.push([m.index, braceAt + expr.length + 1]);
  }
  // 3) navigate(...)
  for (const m of text.matchAll(/\bnavigate\(/g)) {
    const parenAt = m.index + m[0].length - 1;
    const expr = balancedBlock(text, parenAt);
    // Only the first argument is the target; options object may hold strings.
    const firstArg = expr.split(/,\s*\{/)[0];
    const targets = targetsInExpression(firstArg);
    if (targets.length === 0) skippedDynamic++;
    for (const t of targets) checkTarget(file, m.index, text, t);
  }
  // 4) Object props: to: '/...' / href: `/...` / to: PORTAL_ROUTES.x
  //    (nav item arrays, PAGE_PREVIEW_ROUTES, panel shortcuts, ...)
  for (const m of text.matchAll(/\b(?:to|href):\s*(?:'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`|((?:ROUTES|PORTAL_ROUTES)\.\w+))/g)) {
    if (seenSpans.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const target = m[1] ?? m[2]
      ?? (m[3] !== undefined ? templateToPattern(m[3]) : resolveManifestRef(m[4]) ?? `__unknown_ref__:${m[4]}`);
    checkTarget(file, m.index, text, target);
  }
  // 5) Every ROUTES.x / PORTAL_ROUTES.x reference anywhere must exist.
  for (const m of text.matchAll(/\b(ROUTES|PORTAL_ROUTES)\.(\w+)/g)) {
    if (!MANIFEST[m[1]][m[2]]) {
      report(file, m.index, text, `Unknown route reference ${m[1]}.${m[2]} (not in src/lib/routes.ts)`);
    }
  }
  // 6) Literal social URLs anywhere in src (defaults in AppContext, bot
  //    buttons, ...) must be well-formed official-domain URLs with a handle.
  for (const m of text.matchAll(/https:\/\/(?:t\.me|telegram\.me|instagram\.com|ble\.ir|eitaa\.com|rubika\.ir)[^\s'"`)<]*/g)) {
    const url = m[0].replace(/[.,;]+$/, '');
    // t.me/share/url?... is Telegram's share endpoint, not a handle link.
    // Template-built URLs (`https://t.me/${handle}`) are validated at
    // runtime by resolveSocialUrl/resolveTelegramBotUrl, not statically.
    if (url.startsWith('https://t.me/share/') || url.includes('${')) continue;
    if (!SOCIAL_RE.test(url)) {
      report(file, m.index, text, `Malformed social URL "${url}"`);
    }
  }
  // 7) Tuple nav arrays: ['label', '/path', ...] (GlobalSearch PAGES etc.)
  for (const m of text.matchAll(/\[\s*'[^'\n]*'\s*,\s*'((?:\/[A-Za-z0-9_\-./?=&%]*)|#cart)'/g)) {
    checkTarget(file, m.index, text, m[1]);
  }
  // 8) supportEmail-style literals: the public contact mailbox must stay set.
  for (const m of text.matchAll(/supportEmail:\s*'([^']*)'/g)) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m[1])) {
      report(file, m.index, text, `Invalid supportEmail default "${m[1]}"`);
    }
  }
}

// ------------------------------------------------------- sitemap & meta ---
function checkSitemap() {
  const file = path.join(PUBLIC_DIR, 'sitemap.xml');
  const text = fs.readFileSync(file, 'utf8');
  const locs = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (locs.length === 0) {
    report(file, 0, text, 'sitemap.xml contains no <loc> entries');
    return;
  }
  const seen = new Set();
  for (const loc of locs) {
    checkedLinks++;
    if (seen.has(loc)) report(file, text.indexOf(loc), text, `Duplicate sitemap URL "${loc}"`);
    seen.add(loc);
    if (!loc.startsWith(`${SITE_ORIGIN}/`) && loc !== `${SITE_ORIGIN}/`) {
      report(file, text.indexOf(loc), text, `Sitemap URL not on canonical origin: "${loc}"`);
      continue;
    }
    const pathname = normalizePathname(new URL(loc).pathname);
    const isPortal = Object.values(MANIFEST.PORTAL_ROUTES).some(
      (p) => pathname === p || pathname.startsWith(`${p}/`)
    );
    if (isPortal || SITEMAP_FORBIDDEN.has(pathname) || pathname.startsWith('/claim/')) {
      report(file, text.indexOf(loc), text, `Private/alias URL must not be in sitemap: "${loc}"`);
    } else if (!matchesRoute(pathname)) {
      report(file, text.indexOf(loc), text, `Sitemap URL has no matching route: "${loc}"`);
    }
  }
  // lastmod, when present, must be a real date and not in the future.
  for (const m of text.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
    const d = new Date(m[1].trim());
    if (Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 24 * 3600 * 1000) {
      report(file, m.index, text, `Invalid/future sitemap <lastmod> "${m[1]}"`);
    }
  }
}

function checkIndexHtml() {
  const file = path.join(ROOT, 'index.html');
  const text = fs.readFileSync(file, 'utf8');
  for (const [label, re] of [
    ['canonical', /<link rel="canonical" href="([^"]+)"/],
    ['og:url', /<meta property="og:url" content="([^"]+)"/],
    ['og:image', /<meta property="og:image" content="([^"]+)"/],
    ['twitter:image', /<meta name="twitter:image" content="([^"]+)"/],
  ]) {
    const m = text.match(re);
    if (!m) {
      report(file, 0, text, `index.html is missing ${label}`);
    } else if (!m[1].startsWith(`${SITE_ORIGIN}/`)) {
      report(file, m.index, text, `index.html ${label} is not on the canonical origin: "${m[1]}"`);
    }
  }
  for (const m of text.matchAll(/\b(?:href|src)="(\/[^"]*)"/g)) {
    const p = normalizePathname(m[1]);
    if (p.startsWith('/src/')) continue; // Vite entry, bundled at build time
    if (/\.[a-z0-9]{2,5}$/i.test(p) && !fs.existsSync(path.join(PUBLIC_DIR, p))) {
      report(file, m.index, text, `index.html references missing public file "${m[1]}"`);
    }
  }
}

function checkRobots() {
  const file = path.join(PUBLIC_DIR, 'robots.txt');
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`)) {
    report(file, 0, text, 'robots.txt does not declare the canonical sitemap URL');
  }
  // Portal slugs must never be published in robots.txt.
  for (const slug of Object.values(MANIFEST.PORTAL_ROUTES)) {
    if (text.includes(slug)) {
      report(file, text.indexOf(slug), text, 'robots.txt leaks a private portal path');
    }
  }
}

// ------------------------------------------------------------------- run ---
for (const file of walk(SRC)) {
  if (file === path.join(SRC, 'lib', 'routes.ts')) continue; // manifest itself
  checkFile(file);
}
// Backend-built site links (bot buttons, payment return): `${origin}/path`
// and literal site-origin URLs in api/ must match a real page route.
for (const file of walk(path.join(ROOT, 'api', 'src'))) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\$\{origin\}(\/[A-Za-z0-9_\-./?=&%${}]*)/g)) {
    let target = m[1].replace(/\$\{[^}]*\}/g, ':param');
    if (target.includes('${')) { const before = target.split('${')[0]; target = before.endsWith('/') ? `${before}:param` : before; }
    checkTarget(file, m.index, text, target || '/');
  }
  for (const m of text.matchAll(/https:\/\/arayeshgahyar\.ir(\/[A-Za-z0-9_\-./?=&%]*)/g)) {
    if (m[1].startsWith('/api/')) continue;
    checkTarget(file, m.index, text, m[1]);
  }
}
checkSitemap();
checkIndexHtml();
checkRobots();

// De-duplicate identical reports (a bad ref can be seen by two passes).
const uniqueErrors = [...new Map(errors.map((e) => [`${e.file}:${e.line}:${e.message}`, e])).values()];

if (JSON_OUT) {
  console.log(JSON.stringify({
    ok: uniqueErrors.length === 0,
    routes: DEFINED_ROUTES,
    checkedLinks,
    skippedDynamic,
    errors: uniqueErrors,
    warnings,
  }, null, 2));
} else {
  console.log(`check-links: ${DEFINED_ROUTES.length} defined routes, ${checkedLinks} links checked, ${skippedDynamic} dynamic targets skipped`);
  for (const w of warnings) console.log(`  WARN ${w}`);
  if (uniqueErrors.length === 0) {
    console.log('check-links: OK — no broken internal links, sitemap and meta origins are consistent.');
  } else {
    for (const e of uniqueErrors) console.error(`  ERROR ${e.file}:${e.line} ${e.message}`);
    console.error(`check-links: FAILED with ${uniqueErrors.length} error(s).`);
  }
}
process.exit(uniqueErrors.length === 0 ? 0 : 1);
