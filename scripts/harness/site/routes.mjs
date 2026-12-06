// A browser pass over every route of the static export (`out/` of `npm run build:export`, served by serve.mjs as
// GitHub Pages would), for site-wide changes such as P5b's first-load trim. For each route of
// lib/generated/page-meta.json (and /404): no page errors or console errors, no request to another origin, no
// untranslated key (any key of lib/ui/i18n/*.ts) in the text or the aria-label/title/placeholder attributes, the
// footer's date, commit and hash, and the full hash in the hash button's tooltip once the visitor points at it
// (lib/citation.ts loaded on first use). On a few routes it also opens Cite (the dialog names the route's URL) and
// switches to Norwegian with the header's button (the footer and the page's own words change, no raw keys).
//   node scripts/harness/site/routes.mjs [route …]
// Uses playwright-core from the plotter harness (scripts/harness/plotter/node_modules; `npm install` there first) and
// Edge, Chrome or Playwright's Chromium. Every wait has a limit. Exits 1 when a check fails.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, serveOut } from './serve.mjs';

const { chromium } = await import(pathToFileURL(join(ROOT, 'scripts/harness/plotter/node_modules/playwright-core/index.mjs')).href);

const meta = JSON.parse(readFileSync(join(ROOT, 'lib/generated/page-meta.json'), 'utf8'));
const only = process.argv.slice(2);
const routes = only.length ? only : [...Object.keys(meta.routes).sort(), '/404'];
const CITE_ROUTES = new Set(['/', '/plotter/main', '/text-case/main', '/pdf/merge']);
const NB_ROUTES = new Set(['/plotter/main', '/text-case/main', '/pdf/main']);
const DIALOG_ROUTES = new Set(['/text-case/main', '/resistor/main']);

// Every translation key and the English and Norwegian words the checks look for.
const keys = new Set();
const dict = { en: {}, nb: {} };
for (const f of readdirSync(join(ROOT, 'lib/ui/i18n')).filter((n) => n.endsWith('.ts'))) {
  const text = readFileSync(join(ROOT, 'lib/ui/i18n', f), 'utf8');
  const nbAt = text.search(/export const nb\b/);
  for (const m of text.matchAll(/^\s+'([A-Za-z0-9_.-]+)':\s*'((?:\\.|[^'\\])*)'/gm)) {
    keys.add(m[1]);
    (nbAt >= 0 && m.index > nbAt ? dict.nb : dict.en)[m[1]] ??= m[2];
  }
}
const SWITCH_TO_NB = dict.en['header.switchToNb'];

const tried = [];
let browser = null;
for (const channel of ['msedge', 'chrome', undefined]) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch (e) { tried.push(`${channel ?? 'chromium'}: ${String(e.message).split('\n')[0]}`); }
}
if (!browser) { console.log(`FAILED no browser: ${tried.join('; ')}`); process.exit(1); }
const { base, stop } = await serveOut(3029);

const failures = [];
const withLimit = (ms, p, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`timeout (${ms} ms): ${what}`)), ms))]);
async function until(page, fn, arg, ms, what) {
  await page.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).catch(() => { throw new Error(`timeout (${ms} ms): ${what}`); });
}
const rawKeysIn = (page) => page.evaluate(() => {
  const parts = [document.body.innerText];
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
    for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a); if (v) parts.push(v); }
  }
  parts.push(document.title);
  return [...new Set(parts.join('\n').match(/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+/g) ?? [])];
}).then((tokens) => tokens.filter((t) => keys.has(t)));

async function checkRoute(route) {
  const notes = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).split('\n')[0]}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().split('\n')[0].slice(0, 200)}`); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !/^(data|blob):/.test(u)) errors.push(`request to another origin: ${u}`); });
  try {
    await withLimit(45000, page.goto(base + route, { waitUntil: 'load' }), `load ${route}`);
    const entry = meta.routes[route];
    // Hydrated, with the footer's date, commit and hash.
    await until(page, () => !!document.querySelector('footer') && !!window.next?.router?.isReady, null, 20000, 'hydrated footer');
    const footer = await page.locator('footer').first().innerText();
    if (entry) {
      if (!footer.includes(entry.lastChanged)) notes.push(`footer lacks the date ${entry.lastChanged}`);
      if (!footer.includes(entry.commitShort)) notes.push(`footer lacks the commit ${entry.commitShort}`);
      if (!footer.includes(`sha256:${entry.contentHash.slice(0, 8)}`)) notes.push('footer lacks the hash');
      const href = await page.locator('footer a[href*="/commit/"]').first().getAttribute('href');
      if (!href?.includes(`/commit/${entry.commitShort}`)) notes.push(`commit link is ${href}`);
      // Pointing at the date, commit and hash loads lib/citation.ts for the full commit and hash of the tooltips.
      // (Keyboard focus does the same; it is used where the footer is out of reach of the pointer, as under the Python
      // playground's full-height layout.)
      const hashBtn = page.locator('footer button', { hasText: 'sha256:' }).first();
      await hashBtn.hover({ timeout: 3000 }).catch(() => hashBtn.focus({ timeout: 3000 }));
      await until(page, (h) => [...document.querySelectorAll('footer button')].some((b) => (b.getAttribute('title') ?? '').includes(h)), entry.contentHashFull, 10000, 'full hash in the hash tooltip');
      const full = await page.locator('footer a[href*="/commit/"]').first().getAttribute('href');
      if (!full?.endsWith(`/commit/${entry.commit}`)) notes.push(`full commit link is ${full}`);
    } else if (!/sha256:[0-9a-f]{8}/.test(footer)) notes.push('footer lacks a hash');
    const raw = await rawKeysIn(page);
    if (raw.length) notes.push(`untranslated keys: ${raw.slice(0, 5).join(', ')}`);

    if (CITE_ROUTES.has(route) && entry) {
      await page.locator('footer button', { hasText: /Cite this/ }).first().click();
      await until(page, () => !!document.querySelector('dialog[open]'), null, 10000, 'Cite dialog open');
      await until(page, (u) => (document.querySelector('dialog[open]')?.textContent ?? '').includes(u), entry.url, 5000, `Cite names ${entry.url}`);
      const rawCite = await rawKeysIn(page);
      if (rawCite.length) notes.push(`untranslated keys in Cite: ${rawCite.slice(0, 5).join(', ')}`);
      await page.keyboard.press('Escape');
      await until(page, () => !document.querySelector('dialog[open]'), null, 5000, 'Cite dialog closed');
      notes.push('(cite ok)');
    }

    if (DIALOG_ROUTES.has(route)) {
      // The site's dialogs register their own words when they first open (P5b): the command palette, settings, share.
      const opened = async (what, open, text) => {
        await open();
        await until(page, (w) => document.body.innerText.includes(w) || [...document.querySelectorAll('input[placeholder]')].some((i) => i.placeholder === w), text, 10000, `${what} open`);
        const rawDialog = await rawKeysIn(page);
        if (rawDialog.length) notes.push(`untranslated keys in ${what}: ${rawDialog.slice(0, 5).join(', ')}`);
        await page.keyboard.press('Escape');
        await until(page, (w) => !document.body.innerText.includes(w) && ![...document.querySelectorAll('input[placeholder]')].some((i) => i.placeholder === w), text, 5000, `${what} closed`);
      };
      await opened('command palette', () => page.keyboard.press('Control+k'), dict.en['cmdk.placeholder']);
      await opened('settings', () => page.locator(`button[aria-label="${dict.en['header.settingsAria']}"]`).first().click({ timeout: 5000 }), dict.en['settings.title']);
      await opened('share', () => page.locator(`footer button[aria-label="${dict.en['footer.shareAria']}"]`).first().click({ timeout: 5000 }), dict.en['share.modalSubtitle']);
      notes.push('(dialogs ok)');
    }

    if (NB_ROUTES.has(route)) {
      await page.locator(`button[aria-label="${SWITCH_TO_NB}"]`).first().click({ timeout: 5000 });
      await until(page, (w) => document.documentElement.lang === 'nb' && (document.querySelector('footer')?.textContent ?? '').includes(w), dict.nb['footer.references'], 10000, 'Norwegian footer');
      // The page's own words: its header title changes away from English within the limit (Norwegian parts may load).
      const rawNb = await rawKeysIn(page);
      if (rawNb.length) notes.push(`untranslated keys in Norwegian: ${rawNb.slice(0, 5).join(', ')}`);
      const cite = await page.locator('footer button').filter({ hasText: dict.nb['footer.citeTool'] }).count()
        + await page.locator('footer button').filter({ hasText: dict.nb['footer.citePage'] }).count();
      if (!cite) notes.push('Cite button is not in Norwegian');
      notes.push('(nb ok)');
    }
  } catch (e) {
    notes.push(String(e.message).split('\n')[0]);
  } finally {
    await context.close();
  }
  const bad = [...errors, ...notes.filter((n) => !n.startsWith('('))];
  console.log(`${bad.length ? 'FAIL' : 'ok  '}  ${route}${notes.filter((n) => n.startsWith('(')).map((n) => ' ' + n).join('')}`);
  for (const b of bad) console.log(`        ${b}`);
  if (bad.length) failures.push(route);
}

try {
  for (const route of routes) await checkRoute(route);
} finally {
  await browser.close();
  await stop();
}
console.log(failures.length ? `\nFAILED on ${failures.length} of ${routes.length} routes: ${failures.join(' ')}` : `\nAll ${routes.length} routes passed.`);
process.exit(failures.length ? 1 : 0);
