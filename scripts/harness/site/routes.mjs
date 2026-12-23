// A browser pass over every route of the static export (`out/` of `npm run build:export`, served as GitHub Pages
// would), for site-wide changes such as P5b's first-load trim. For each route of lib/generated/page-meta.json (and
// /404): no page errors or console errors, no request to another origin, no untranslated key (any key of
// lib/ui/i18n/*.ts) in the text or the aria-label/title/placeholder attributes, the footer's date, commit and hash,
// and the full hash in the hash button's tooltip once the visitor points at it (lib/citation.ts loaded on first use).
// On a few routes it also opens Cite (the dialog names the route's URL) and switches to Norwegian with the header's
// button (the footer and the page's own words change, no raw keys).
//   node scripts/harness/site/routes.mjs [route …]      (in Git Bash with MSYS_NO_PATHCONV=1, or /hash/main becomes a path)
// One check per route. Browser, server, waits, presses and the count come from the shared kit (scripts/harness/kit:
// Edge signed out, playwright-core from the plotter harness, `npm install` there first). Exits 1 when a check fails
// or when fewer routes were checked than asked for.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { click, desktop, harness, key, launch, ROOT, waitFor, watchPage } from '../kit/index.mjs';
import { serveOut } from './serve.mjs';

const meta = JSON.parse(readFileSync(join(ROOT, 'lib/generated/page-meta.json'), 'utf8'));
const only = process.argv.slice(2);
const routes = only.length ? only : [...Object.keys(meta.routes).sort(), '/404'];
const CITE_ROUTES = new Set(['/', '/plotter/main', '/text-case/main', '/pdf/merge']);
const NB_ROUTES = new Set(['/plotter/main', '/text-case/main', '/pdf/main']);
const DIALOG_ROUTES = new Set(['/text-case/main', '/resistor/main']);
// The Python playground's old addresses forward to its own site, so they ask another origin on purpose; before the
// kit they were counted as two failed routes. Their check is `npm run handover` in scripts/harness/python.
const HANDED_OVER = new Set(['/python/main', '/python/harness']);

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

const h = harness('site-routes', { alone: (route) => `node scripts/harness/site/routes.mjs ${route}`, expect: routes.filter((r) => !HANDED_OVER.has(r)).length });
const { base } = await serveOut();
const { browser } = await launch();

/** Waits until `fn(arg)` holds in the page. */
const until = (page, fn, arg, ms, what) => waitFor(what, () => page.evaluate(fn, arg), { timeout: ms, every: 100 });
const rawKeysIn = (page) => page.evaluate(() => {
  const parts = [document.body.innerText];
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
    for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a); if (v) parts.push(v); }
  }
  parts.push(document.title);
  return [...new Set(parts.join('\n').match(/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+/g) ?? [])];
}).then((tokens) => tokens.filter((t) => keys.has(t)));

async function checkRoute(route) {
  const notes = []; // what is wrong; a note in brackets says which extra part was done
  const context = await desktop(browser);
  const page = await context.newPage();
  const watch = watchPage(page, { base });
  try {
    await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
    const entry = meta.routes[route];
    // Hydrated, with the footer's date, commit and hash.
    await until(page, () => !!document.querySelector('footer') && !!window.next?.router?.isReady, null, 20_000, 'the hydrated footer');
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
      await until(page, (full) => [...document.querySelectorAll('footer button')].some((b) => (b.getAttribute('title') ?? '').includes(full)), entry.contentHashFull, 10_000, 'the full hash in the hash tooltip');
      const full = await page.locator('footer a[href*="/commit/"]').first().getAttribute('href');
      if (!full?.endsWith(`/commit/${entry.commit}`)) notes.push(`full commit link is ${full}`);
    } else if (!/sha256:[0-9a-f]{8}/.test(footer)) notes.push('footer lacks a hash');
    const raw = await rawKeysIn(page);
    if (raw.length) notes.push(`untranslated keys: ${raw.slice(0, 5).join(', ')}`);

    if (CITE_ROUTES.has(route) && entry) {
      await click(page, page.locator('footer button', { hasText: /Cite this/ }).first());
      await until(page, () => !!document.querySelector('dialog[open]'), null, 10_000, 'the Cite dialog to open');
      await until(page, (u) => (document.querySelector('dialog[open]')?.textContent ?? '').includes(u), entry.url, 5000, `Cite to name ${entry.url}`);
      const rawCite = await rawKeysIn(page);
      if (rawCite.length) notes.push(`untranslated keys in Cite: ${rawCite.slice(0, 5).join(', ')}`);
      await key(page, 'Escape');
      await until(page, () => !document.querySelector('dialog[open]'), null, 5000, 'the Cite dialog to close');
      notes.push('(cite ok)');
    }

    if (DIALOG_ROUTES.has(route)) {
      // The site's dialogs register their own words when they first open (P5b): the command palette, settings, share.
      const opened = async (what, open, text) => {
        await open();
        await until(page, (w) => document.body.innerText.includes(w) || [...document.querySelectorAll('input[placeholder]')].some((i) => i.placeholder === w), text, 10_000, `${what} to open`);
        const rawDialog = await rawKeysIn(page);
        if (rawDialog.length) notes.push(`untranslated keys in ${what}: ${rawDialog.slice(0, 5).join(', ')}`);
        await key(page, 'Escape');
        await until(page, (w) => !document.body.innerText.includes(w) && ![...document.querySelectorAll('input[placeholder]')].some((i) => i.placeholder === w), text, 5000, `${what} to close`);
      };
      await opened('the command palette', () => key(page, 'Control+k'), dict.en['cmdk.placeholder']);
      await opened('settings', () => click(page, `button[aria-label="${dict.en['header.settingsAria']}"]`), dict.en['settings.title']);
      await opened('share', () => click(page, `footer button[aria-label="${dict.en['footer.shareAria']}"]`), dict.en['share.modalSubtitle']);
      notes.push('(dialogs ok)');
    }

    if (NB_ROUTES.has(route)) {
      await click(page, `button[aria-label="${SWITCH_TO_NB}"]`);
      await until(page, (w) => document.documentElement.lang === 'nb' && (document.querySelector('footer')?.textContent ?? '').includes(w), dict.nb['footer.references'], 10_000, 'the Norwegian footer');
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
  const bad = [...watch.problems(), ...notes.filter((n) => !n.startsWith('('))];
  h.check(route, bad.length === 0, bad.length ? bad : notes.join(' '));
}

try {
  for (const route of routes) {
    if (HANDED_OVER.has(route)) h.skip(route, 'forwards to python.yotasage.com: checked by `npm run handover` in scripts/harness/python');
    else await checkRoute(route);
  }
} finally {
  await h.exit(); // the summary, the results line, then the browser and the server are ended
}
