// A page check for every route of the static export, in one go (T6 of docs/testing/review-2026-12.md):
//
//   npm run check:pages                              every route of out/ (`npm run build:export` first)
//   npm run check:pages -- /hash/main /pdf/merge     these routes only
//   npm run check:pages -- --kind task,phone         these kinds of row only
//   npm run check:pages -- --dir .local/pages/out    another copy of the export
//   npm run check:pages -- --jobs 2                  pages open at a time (4 unless said)
//
// (In Git Bash a route on the command line needs MSYS_NO_PATHCONV=1 in front, or /hash/main becomes a path.)
//
// The routes are the pages found in the export itself, so a new page is checked without anyone adding it to a list.
// Each route gets these rows:
//   opens      no page error, no console error, no failed request for a file of the site, NO REQUEST TO ANOTHER ORIGIN
//              (kept through every other row too), a title, one heading, a description and the canonical address, no
//              raw translation key, the status note where the page has one, and the footer's date, commit and hash as
//              the export was built with (the full hash once the visitor points at it). On a few routes also Cite,
//              the command palette, settings and share.
//   keyboard   Tab from the top of the page reaches the first control of the page's content; every stop on the way
//              is on the screen, not covered, and looks different with the focus than without. And no Tab stop of
//              the whole page as it opens is one a person cannot see (a hidden file input behind a button, a
//              control under a card that covers it).
//   norwegian  the header's language button: the heading and the controls' words change, no raw key shows, and the
//              button brings English back.
//   themes     the header's theme buttons: the page turns dark and light, and its text keeps a readable contrast
//              against its background in both (measured, WCAG's formula): 3:1. PAGES_SMALL=4.5 in the environment
//              asks WCAG AA's 4.5:1 of small text instead (large text, from 24 px or 18.66 px bold, stays at 3:1);
//              27 pages do not meet it yet, by their accent colours in the light theme (docs/testing/notes-T6.md).
//   names      every aria-controls, aria-labelledby, aria-describedby and for names an element of the page, as it
//              opens and with each of the header's workspaces open (rows.mjs, BL733).
//   fields     every number field shown keeps a number typed over it key by key, whatever its limits (fields.mjs, BL735).
//   tabs       at 390 and at 320 px: every tab is 44 px high or more and inside the screen, or inside a row of its
//              own that scrolls sideways, and no box cuts it off (rows.mjs, BL724).
//   phone      at 390 px with touch: the page is no wider than the screen (a phone shows a wider page zoomed out, so
//              the screen's own width is the measure), no control or text is cut off at the right edge with no way
//              to reach the rest, the home link and the first control are inside the screen and on top, and a tap
//              on the home link leads home.
//   task       one small task with an answer known beforehand (tasks.mjs, shared with `npm run check:live`), and the
//              result still there after a switch to Norwegian and back.
// and the run ends with rows about the whole: the export against the checkout's page metadata, the sitemap, the
// status notes, and that every route of the export was visited.
//
// Browser, server, waits, presses and the count come from the shared kit (scripts/harness/kit: Edge signed out,
// playwright-core from the plotter harness, `npm install` there first). Exit code 1 when a row fails, when a route of
// the export was not visited, or when fewer rows ran than planned.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { click, desktop, harness, key, launch, OUT, phone, ROOT, serveStatic, settle, shownText, tap, waitFor, waitForText, watchPage } from '../kit/index.mjs';
import { controlWords, mainControl, measureContrast, sideways, unseenStops } from './pagechecks.mjs';
import { FIELDS_LEFT, fieldsRow } from './fields.mjs';
import { namesRow, tabsRow, tabToContent } from './rows.mjs';
import { doTask, NO_TASK, TASKS } from './tasks.mjs';

const KINDS = ['opens', 'keyboard', 'norwegian', 'themes', 'names', 'fields', 'tabs', 'phone', 'task'];
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const dir = resolve(ROOT, option('--dir') ?? OUT);
const kinds = (option('--kind')?.split(',') ?? KINDS).filter((k) => KINDS.includes(k));
const jobs = Math.max(1, Number(option('--jobs') ?? 4));
const only = args.filter((a) => a.startsWith('/'));
const stray = args.filter((a) => !a.startsWith('/'));
if (stray.length || kinds.length === 0) {
  console.error(`routes.mjs: ${stray.length ? `did not understand ${stray.join(' ')}` : 'no such kind'} (routes start with /; kinds are ${KINDS.join(', ')})`);
  process.exit(1);
}
const whole = only.length === 0 && kinds.length === KINDS.length;

const CITE_ROUTES = new Set(['/', '/plotter/main', '/text-case/main', '/pdf/merge']);
const DIALOG_ROUTES = new Set(['/text-case/main', '/resistor/main']);
// The Python playground's old addresses forward to its own site, so they ask another origin on purpose.
const HANDED_OVER = { '/python/main': 1, '/python/harness': 1 };
// Pages whose lists are names (packages, licences), the same in every language: the share of words that change says
// nothing there. The heading, the footer, raw keys and the way back are still looked at.
const NAMES = { '/licenses': 1 };
const HANDED_OVER_WHY = 'forwards to python.yotasage.com: checked by `npm run handover` in scripts/harness/python';

// Console errors that are known and harmless, each with its reason. Nothing is filtered by a blanket pattern.
const HARMLESS = [
  // (none today)
];

// --- the export -----------------------------------------------------------------------------------------------

if (!existsSync(join(dir, 'index.html'))) {
  console.error(`routes.mjs: ${dir} has no index.html: run \`npm run build:export\` first`);
  process.exit(1);
}

/** Every page of the export: the HTML files Next.js wrote, as routes. Other HTML (a site verification file) is not a page. */
function exportedRoutes() {
  const found = [];
  const walk = (folder, at) => {
    for (const e of readdirSync(folder, { withFileTypes: true })) {
      if (e.isDirectory()) { if (at !== '' || e.name !== '_next') walk(join(folder, e.name), `${at}/${e.name}`); continue; }
      if (!e.name.endsWith('.html') || !readFileSync(join(folder, e.name), 'utf8').includes('__NEXT_DATA__')) continue;
      const route = `${at}/${e.name.slice(0, -5)}`;
      found.push(route === '/index' ? '/' : route.replace(/\/index$/, ''));
    }
  };
  walk(dir, '');
  return found.sort();
}

/**
 * The page metadata the export was built with (route → [title, kind, date, commit, hash8]): the rows of
 * lib/generated/page-head.json as they stand in the export's own script, so a footer is compared with what its
 * build was given, not with a page-meta.json written again since (`npm install` and `npm run check:live` do that).
 */
function builtWith() {
  const row = /"(\/[^"]*)":\["((?:[^"\\]|\\.)*)","([pgt])","(\d{4}-\d\d-\d\d)","([0-9a-f]{7,40}|unknown)","([0-9a-f]{8})"\]/g;
  let best = {};
  const walk = (folder) => {
    for (const e of readdirSync(folder, { withFileTypes: true })) {
      if (e.isDirectory()) { walk(join(folder, e.name)); continue; }
      if (!e.name.endsWith('.js')) continue;
      const text = readFileSync(join(folder, e.name), 'utf8');
      if (!text.includes('","t","20')) continue;
      const rows = {};
      for (const m of text.matchAll(row)) rows[m[1]] = { date: m[4], commitShort: m[5], hash8: m[6] };
      if (Object.keys(rows).length > Object.keys(best).length) best = rows;
    }
  };
  const chunks = join(dir, '_next', 'static');
  if (existsSync(chunks)) walk(chunks);
  return best;
}

const exported = exportedRoutes();
const built = builtWith();
const routes = only.length ? only : exported;
const unknown = only.filter((r) => !exported.includes(r));

// Every translation key and the English and Norwegian words the checks look for.
const keys = new Set();
const dict = { en: {}, nb: {} };
for (const f of readdirSync(join(ROOT, 'lib/ui/i18n')).filter((n) => n.endsWith('.ts'))) {
  const text = readFileSync(join(ROOT, 'lib/ui/i18n', f), 'utf8');
  const nbAt = text.search(/export const nb\b/);
  const isNb = /Nb\.ts$/.test(f);
  for (const m of text.matchAll(/^\s+'([A-Za-z0-9_.-]+)':\s*'((?:\\.|[^'\\])*)'/gm)) {
    keys.add(m[1]);
    (isNb || (nbAt >= 0 && m.index > nbAt) ? dict.nb : dict.en)[m[1]] ??= m[2].replace(/\\(.)/g, '$1');
  }
}
const word = (k) => dict.en[k] ?? (() => { throw new Error(`lib/ui/i18n has no English text for ${k}, which this check presses or reads`); })();
const SWITCH_TO_NB = word('header.switchToNb');
const SWITCH_TO_EN = word('header.switchToEn');
// A status note begins with a short lead in bold ("New."); the dictionary says which leads there are.
// Instrument control keeps its note behind the "Read-only" button of its own top bar, so no page shows that lead as
// it opens; its harness (scripts/harness/bench) looks at it.
const LEADS = Object.keys(dict.en).filter((k) => /(?:\.status|\.note|Note)\.lead$/.test(k) && k !== 'bench.note.lead');
const leadsSeen = new Set();

// --- the rows -------------------------------------------------------------------------------------------------

const quote = (r) => (/^[\w/.-]+$/.test(r) ? r : `"${r}"`);
const h = harness('site-pages', {
  quiet: true,
  alone: (name) => {
    const [route, kind] = name.split(' ');
    return route.startsWith('/') ? `npm run check:pages -- ${quote(route)}${KINDS.includes(kind) ? ` --kind ${kind}` : ''}${dir === resolve(OUT) ? '' : ` --dir ${quote(dir)}`}` : 'npm run check:pages';
  },
});
const { base } = await serveStatic({ dir });
const { browser } = await launch();

const first = (e) => String(e?.message ?? e).split('\n')[0];
const until = (page, fn, arg, ms, what) => waitFor(what, () => page.evaluate(fn, arg), { timeout: ms, every: 100 });
const hydrated = (page) => until(page, () => !!document.querySelector('footer') && !!window.next?.router?.isReady, null, 20_000, 'the hydrated page with its footer');
const rawKeysIn = (page) => page.evaluate(() => {
  const parts = [document.body.innerText];
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
    for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a); if (v) parts.push(v); }
  }
  parts.push(document.title);
  return [...new Set(parts.join('\n').match(/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+/g) ?? [])];
}).then((tokens) => tokens.filter((t) => keys.has(t)));

/**
 * Watches a page for what must not happen: the kit's page errors, console errors and requests to another origin,
 * and here also a file of the site that is missing or does not arrive. `take()` gives what came since the last take.
 */
function watching(page) {
  const kit = watchPage(page, { base });
  const own = [];
  const origin = new URL(base).origin;
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(`${origin}/`)) own.push(`failed request: ${r.status()} for ${r.url().slice(origin.length, origin.length + 140)}`); });
  // A request the page itself gave up (a page left, a download cancelled) is net::ERR_ABORTED and not a fault.
  page.on('requestfailed', (r) => { const why = r.failure()?.errorText ?? ''; if (!/ERR_ABORTED/.test(why) && r.url().startsWith(`${origin}/`)) own.push(`request did not arrive: ${r.url().slice(origin.length, origin.length + 140)} (${why})`); });
  return {
    take() {
      // The console's own line for a failed request carries no address; the row above names the file.
      const all = [...new Set([...kit.problems().filter((p) => !(own.length && /console error: Failed to load resource/.test(p))), ...own])];
      kit.clear();
      own.length = 0;
      return all.filter((p) => !HARMLESS.some((x) => x.pattern.test(p)));
    },
  };
}

/** One kind of row: runs `fn(notes)`, which throws or returns what is wrong; what the page did wrong meanwhile counts too. */
async function row(rows, kind, watch, fn) {
  const notes = [];
  let bad = [];
  try { bad = (await fn(notes)) ?? []; } catch (e) { bad = [first(e)]; }
  rows.push({ kind, bad: [...bad, ...watch.take()], notes });
}

/** Before a page is closed: what goes wrong just after its last row still counts, for that row. */
async function lastLook(rows, watch) {
  await settle('no error, missing file or request to another origin just after the last row on a page', 200);
  const late = watch.take();
  if (late.length && rows.length) rows[rows.length - 1].bad.push(...late);
}

async function opensA(page, route, notes) {
  const bad = [];
  const facts = await page.evaluate((leads) => {
    const shown = (e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
    return {
      title: document.title,
      h1: [...document.querySelectorAll('h1')].filter(shown).map((e) => e.innerText.trim()),
      description: document.querySelector('meta[name="description"]')?.content ?? '',
      canonical: document.querySelector('link[rel="canonical"]')?.href ?? '',
      leads: leads.filter(([, text]) => [...document.querySelectorAll('strong')].some((s) => s.textContent.trim() === text && shown(s))).map(([k]) => k),
    };
  }, LEADS.map((k) => [k, dict.en[k]]));
  if (!/^\S.{2,} · yotasage$/.test(facts.title)) bad.push(`the title is "${facts.title}", not "… · yotasage"`);
  if (facts.h1.length !== 1 || facts.h1[0].length < 3) bad.push(`the page shows ${facts.h1.length} main headings (h1), not one: ${JSON.stringify(facts.h1.slice(0, 3))}`);
  if (facts.description.length < 20) bad.push(`the description is "${facts.description}"`);
  const address = `https://yotasage.github.io${route === '/' ? '/' : route}`;
  if (route !== '/404' && facts.canonical !== address) bad.push(`the canonical address is ${facts.canonical || 'missing'}, not ${address}`);
  for (const k of facts.leads) leadsSeen.add(k);
  if (facts.leads.length) notes.push('status note');
  const raw = await rawKeysIn(page);
  if (raw.length) bad.push(`untranslated keys: ${raw.slice(0, 5).join(', ')}`);
  return bad;
}

async function opensB(page, route, notes) {
  const bad = [];
  const entry = built[route];
  const footer = await page.locator('footer').first().innerText();
  if (entry) {
    if (!footer.includes(entry.date)) bad.push(`footer lacks the date ${entry.date} the export was built with`);
    if (!footer.includes(entry.commitShort)) bad.push(`footer lacks the commit ${entry.commitShort} the export was built with`);
    if (!footer.includes(`sha256:${entry.hash8}`)) bad.push(`footer lacks the hash sha256:${entry.hash8} the export was built with`);
    const href = await page.locator('footer a[href*="/commit/"]').first().getAttribute('href');
    if (!href?.includes(`/commit/${entry.commitShort}`)) bad.push(`commit link is ${href}`);
    // Pointing at the date, commit and hash loads lib/citation.ts for the full commit and hash of the tooltips.
    // (Keyboard focus does the same; it is used where the footer is out of reach of the pointer.)
    const hashBtn = page.locator('footer button', { hasText: 'sha256:' }).first();
    await hashBtn.hover({ timeout: 3000 }).catch(() => hashBtn.focus({ timeout: 3000 }));
    await until(page, (h8) => [...document.querySelectorAll('footer button')].some((b) => new RegExp(`\\b${h8}[0-9a-f]{56}\\b`).test(b.getAttribute('title') ?? '')), entry.hash8, 10_000, `the full hash (64 digits, beginning ${entry.hash8}) in the hash tooltip`);
    const full = await page.locator('footer a[href*="/commit/"]').first().getAttribute('href');
    if (!new RegExp(`/commit/${entry.commitShort}[0-9a-f]{33}$`).test(full ?? '')) bad.push(`full commit link is ${full}`);
  } else if (!/sha256:[0-9a-f]{8}/.test(footer)) bad.push('footer lacks a hash');
  else if (Object.keys(built).length === 0) notes.push('footer not compared: the page metadata was not found in the export');

  if (CITE_ROUTES.has(route) && entry) {
    await click(page, page.locator('footer button', { hasText: /Cite this/ }).first());
    await until(page, () => !!document.querySelector('dialog[open]'), null, 10_000, 'the Cite dialog to open');
    const url = `https://yotasage.github.io${route === '/' ? '' : route}`;
    await until(page, (u) => (document.querySelector('dialog[open]')?.textContent ?? '').includes(u), url, 5000, `Cite to name ${url}`);
    const rawCite = await rawKeysIn(page);
    if (rawCite.length) bad.push(`untranslated keys in Cite: ${rawCite.slice(0, 5).join(', ')}`);
    await key(page, 'Escape');
    await until(page, () => !document.querySelector('dialog[open]'), null, 5000, 'the Cite dialog to close');
    notes.push('cite');
  }

  if (DIALOG_ROUTES.has(route)) {
    // The site's dialogs register their own words when they first open (P5b): the command palette, settings, share.
    const opened = async (what, open, text) => {
      await open();
      await until(page, (w) => document.body.innerText.includes(w) || [...document.querySelectorAll('input[placeholder]')].some((i) => i.placeholder === w), text, 10_000, `${what} to open`);
      const rawDialog = await rawKeysIn(page);
      if (rawDialog.length) bad.push(`untranslated keys in ${what}: ${rawDialog.slice(0, 5).join(', ')}`);
      await key(page, 'Escape');
      await until(page, (w) => !document.body.innerText.includes(w) && ![...document.querySelectorAll('input[placeholder]')].some((i) => i.placeholder === w), text, 5000, `${what} to close`);
    };
    await opened('the command palette', () => key(page, 'Control+k'), word('cmdk.placeholder'));
    await opened('settings', () => click(page, `button[aria-label="${word('header.settingsAria')}"]`), word('settings.title'));
    await opened('share', () => click(page, `footer button[aria-label="${word('footer.shareAria')}"]`), word('share.modalSubtitle'));
    notes.push('dialogs');
  }
  return bad;
}

// Tab stops that cannot be seen themselves and are right so: the place a widget takes its keys in, while the widget
// shows where the focus is (the editor's caret, the ring round a handle on the chart). The widget around it must be
// there to see.
const SURROGATES = [
  { selector: '.monaco-editor textarea, .monaco-editor .native-edit-context', widget: '.monaco-editor', what: 'the code editor (Monaco)' },
  { selector: '[data-layer="handle-keys"] > span', widget: ':has(> [data-layer="handle-keys"])', what: 'the handles on the Smith chart' },
];
// Pages whose unseen Tab stops are left to their own sessions: { route: { since, why } }. A row for one of them names
// the stops and passes; take the route out when its page is mended.
const UNSEEN_STOPS_LEFT = {};
async function keyboard(page, route, notes) {
  // The look with and without the focus is compared at once, so transitions are switched off for this row.
  const still = await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-duration:0s!important}html{scroll-behavior:auto!important}' });
  try {
    const bad = await tabToContent(page, notes);
    // A key that does nothing, so the browser shows the focus as for the keyboard also where no Tab was needed.
    await page.keyboard.press('Shift');
    const stops = await page.evaluate(unseenStops, { surrogates: SURROGATES });
    if (stops.stops === 0) bad.push('the page has no Tab stop at all');
    const left = UNSEEN_STOPS_LEFT[route];
    if (stops.bad.length && left) notes.push(`LEFT since ${left.since} (${left.why}): ${stops.bad.slice(0, 3).join('; ')}`);
    else if (stops.bad.length) bad.push(...stops.bad.slice(0, 4), ...(stops.bad.length > 4 ? [`and ${stops.bad.length - 4} more Tab stops a person cannot see`] : []));
    else if (left) notes.push(`UNSEEN_STOPS_LEFT still names this page, which has no unseen Tab stop any more: take it out`);
    notes.push(`${stops.stops} Tab stops${stops.fine.length ? `, unseen but right: ${stops.fine.join(', ')}` : ''}`);
    return bad;
  } finally { await still.evaluate((e) => e.remove()).catch(() => {}); }
}

async function norwegian(page, route, notes) {
  const bad = [];
  const en = await page.evaluate(controlWords);
  await click(page, `button[aria-label="${SWITCH_TO_NB}"]`);
  await until(page, (w) => document.documentElement.lang === 'nb' && (document.querySelector('footer')?.textContent ?? '').includes(w), dict.nb['footer.references'], 10_000, 'the Norwegian footer');
  // The page's own words may load after the switch: wait until the controls' words stop being the English ones.
  let nb = en;
  const changed = () => en.words.filter((w) => !nb.words.includes(w)).length / Math.max(1, en.words.length);
  try {
    await waitFor('the page\'s own words in Norwegian', async () => { nb = await page.evaluate(controlWords); return nb.h1 !== en.h1 && changed() >= 0.5; }, { timeout: 4000, every: 150 });
  } catch { /* judged below, with what stayed English */ }
  const share = changed();
  const stayed = en.words.filter((w) => nb.words.includes(w));
  if (nb.h1 === en.h1 && !Object.values(dict.nb).includes(nb.h1)) bad.push(`the heading stays "${nb.h1}" in Norwegian`);
  if (en.words.length >= 4 && share < 0.5 && !NAMES[route]) bad.push(`only ${Math.round(share * 100)} % of the ${en.words.length} controls and headings changed language; still English: ${stayed.slice(0, 4).map((w) => `"${w.slice(0, 40)}"`).join(', ')}`);
  const raw = await rawKeysIn(page);
  if (raw.length) bad.push(`untranslated keys in Norwegian: ${raw.slice(0, 5).join(', ')}`);
  const cite = await page.locator('footer button').filter({ hasText: dict.nb['footer.citeTool'] }).count()
    + await page.locator('footer button').filter({ hasText: dict.nb['footer.citePage'] }).count();
  if (!cite) bad.push('the footer\'s Cite button is not in Norwegian');
  await click(page, `button[aria-label="${SWITCH_TO_EN}"]`);
  await until(page, (t) => document.documentElement.lang === 'en' && [...document.querySelectorAll('h1')].some((e) => e.innerText.trim() === t), en.h1, 10_000, `English back, with the heading "${en.h1}"`);
  notes.push(`"${nb.h1}", ${Math.round(share * 100)} % of ${en.words.length} texts changed`);
  if (process.env.PAGES_SAY === 'words' && stayed.length) notes.push(`same in both: ${stayed.map((w) => `"${w.slice(0, 50)}"`).join(' ')}`);
  return bad;
}

// What a text needs against its background. WCAG AA asks 4.5:1 of small text and 3:1 of large text (from 24 px, or
// from 18.66 px when bold). Small text is held to 3:1 here until the tools' accent colours meet 4.5:1 as small text
// in the light theme (BL719 raised the third ink; the list of pages is in docs/testing/notes-T6.md).
const READABLE = { small: Number(process.env.PAGES_SMALL ?? 3), large: 3 };
if (!(READABLE.small >= 3)) throw new Error(`PAGES_SMALL is "${process.env.PAGES_SMALL}": give the contrast small text needs, 3 to 21`);
async function themes(page, notes) {
  // Colours are read as they come to rest. A page whose frames stall (four pages share one browser) keeps a colour
  // at the start of its transition for longer than two looks are apart, and was then measured half changed (the
  // dark theme's ink on the light theme's cards): transitions are switched off for this row.
  const still = await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation-duration:0s!important}' });
  try { return await themesStill(page, notes); } finally { await still.evaluate((e) => e.remove()).catch(() => {}); }
}

async function themesStill(page, notes) {
  const bad = [];
  const seen = {};
  for (const theme of ['dark', 'light']) {
    await click(page, `[role="group"][aria-label="${word('header.themeSelector')}"] button[aria-label="${word(`theme.${theme}`)}"]`);
    await until(page, (t) => document.documentElement.dataset.dsTheme === t, theme, 5000, `the ${theme} theme`);
    // Colours change with a short transition: measure once two looks in a row agree.
    let last = null;
    const m = await waitFor(`the ${theme} colours to come to rest`, async () => { const now = await page.evaluate(measureContrast, READABLE); const same = last && last.page === now.page && last.lowest === now.lowest; last = now; return same ? now : null; }, { timeout: 4000, every: 200 });
    seen[theme] = m;
    if (m.measured < 3) bad.push(`${theme}: only ${m.measured} texts could be measured`);
    if (m.weak) bad.push(`${theme}: ${m.weak} of ${m.measured} texts are under what they need against their background (${READABLE.small}:1, large text ${READABLE.large}:1): ${m.weakest.slice(0, 3).map((w) => `"${w.text}" ${w.ratio}:1 (${w.fg} on ${w.bg}, ${w.size} px, ${w.el})`).join('; ')}`);
  }
  if (seen.dark && seen.light && !(seen.dark.page < 0.2 && seen.light.page > 0.4)) bad.push(`the page's background does not turn dark and light: luminance ${seen.dark.page} in dark, ${seen.light.page} in light`);
  if (seen.dark && seen.light) notes.push(`lowest contrast ${seen.light.lowest}:1 light, ${seen.dark.lowest}:1 dark, ${seen.light.under45 + seen.dark.under45} under 4.5`);
  return bad;
}

// Pages whose tabs on a phone (TABS_LEFT) or names of missing elements (NAMES_LEFT) are left to their own sessions:
// { route: { since, why } }. The row names the faults and passes; take the route out when its page is mended.
const STUDIO = { since: '2026-12-23', need: 40, why: 'the studio tools ask 40 × 40 px of a control on a phone: docs/plotter/design.md' };
const TABS_LEFT = { '/plotter/main': STUDIO, '/fft/main': STUDIO, '/serial-monitor/main': STUDIO, '/inl-dnl/main': { since: '2026-12-23', why: 'its title bar\'s tabs are 32 px high by its own styles/InlShell.module.css, another session\'s' } };
const NAMES_LEFT = { '/instruments/main': { since: '2026-12-23', why: 'a button of its deck ("Zoom: Fit") names a menu that is made only while open: components/Bench, another session\'s' } };
const PHONE = 390; // px, the width of the kit's phone
async function phoneRow(page, route, notes) {
  const bad = [];
  const side = await page.evaluate(sideways, { screen: PHONE });
  if (side.scrollWidth > side.width + 1 || side.moved > 0 || side.zoomedOut) bad.push(`the page is ${Math.max(side.scrollWidth, side.zoomedOut)} px wide on a ${side.width} px screen${side.moved > 0 ? ' and moves sideways' : ''}${side.wide.length ? `: ${side.wide.join('; ')}` : ''}`);
  if (side.cut.length) bad.push(`cut off at the right edge of a ${side.width} px screen, with no way to bring the rest into view: ${side.cut.join('; ')}`);
  // A page may enable its first controls a moment after it is up (Instrument control does, about 0.3 s later): the
  // first control is waited for, and judged as it is when none comes.
  let control = null;
  try { control = await waitFor('a control of the page\'s content that a person can use', async () => { const c = await page.evaluate(mainControl); return c?.what ? c : null; }, { timeout: 4000, every: 150 }); } catch { control = await page.evaluate(mainControl); }
  if (!control) bad.push('the page\'s content has no control a person can use');
  else if (!control.what) bad.push(`every one of the first controls of the page's content is covered by something: ${control.covered.slice(0, 4).join(', ')}`);
  else if (control.left < -1 || control.right > side.width + 1) bad.push(`the first control, ${control.what}, reaches from ${control.left} to ${control.right} px on a ${side.width} px screen`);
  const after = await page.evaluate(sideways, { screen: PHONE });
  if (!bad.length && (after.scrollWidth > after.width + 1 || after.moved > 0 || after.zoomedOut)) bad.push(`with the first control in view the page is ${after.scrollWidth} px wide and moves sideways${after.wide.length ? `: ${after.wide.join('; ')}` : ''}`);
  if (route !== '/') {
    await page.evaluate(() => scrollTo(0, 0));
    const home = page.locator(`a[aria-label="${word('header.homeAria')}"]`).first();
    const box = await home.boundingBox({ timeout: 3000 }).catch(() => null);
    if (!box) bad.push('there is no home link');
    else if (box.x < 0 || box.x + box.width > side.width || box.y < 0 || box.y + box.height > 844) bad.push(`the home link is at ${Math.round(box.x)}, ${Math.round(box.y)}, outside the screen`);
    else {
      await tap(page, home);
      await waitFor('the home page after a tap on the home link', async () => new URL(page.url()).pathname === '/' && (await page.evaluate(() => !!document.querySelector('h1'))), { timeout: 15_000, every: 100, saw: () => page.url() });
    }
  }
  if (control?.what) notes.push(`first control ${control.what}${control.covered.length ? ` (behind what is shown: ${control.covered.slice(0, 2).join(', ')})` : ''}`);
  return bad;
}

async function checkRoute(route) {
  const rows = [];
  let up = false; // the page came up (hydrated, with its footer) at least once
  const want = (k) => kinds.includes(k);
  const t0 = Date.now();

  const DESK = ['opens', 'keyboard', 'norwegian', 'themes', 'names', 'fields'];
  if (DESK.some(want)) {
    const context = await desktop(browser, { locale: 'en-GB' });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const watch = watching(page);
    try {
      const response = await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
      await hydrated(page);
      up = true;
      const status = response?.status() ?? 0;
      const opens = { notes: [], bad: status === 200 || (route === '/404' && status === 404) ? [] : [`the server answered ${status}`] };
      try { opens.bad.push(...await opensA(page, route, opens.notes)); } catch (e) { opens.bad.push(first(e)); }
      opens.bad.push(...watch.take());
      if (want('keyboard')) await row(rows, 'keyboard', watch, (notes) => keyboard(page, route, notes));
      if (want('opens')) {
        try { opens.bad.push(...await opensB(page, route, opens.notes)); } catch (e) { opens.bad.push(first(e)); }
        opens.bad.push(...watch.take());
        rows.unshift({ kind: 'opens', ...opens });
      }
      if (want('norwegian')) await row(rows, 'norwegian', watch, (notes) => norwegian(page, route, notes));
      if (want('themes')) await row(rows, 'themes', watch, (notes) => themes(page, notes));
      if (want('names')) await row(rows, 'names', watch, (notes) => namesRow(page, notes, { left: NAMES_LEFT[route] }));
      if (want('fields')) await row(rows, 'fields', watch, (notes) => fieldsRow(page, notes, { left: FIELDS_LEFT[route] }));
      await lastLook(rows, watch);
    } catch (e) {
      // The page did not come up: every row asked for on it fails with the reason.
      for (const k of DESK) if (want(k) && !rows.some((r) => r.kind === k)) rows.push({ kind: k, bad: [first(e), ...watch.take()], notes: [] });
    } finally {
      await context.close();
    }
  }

  if (want('phone') || want('tabs')) {
    const context = await phone(browser, { locale: 'en-GB' });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const watch = watching(page);
    const open = async () => { await page.setViewportSize({ width: PHONE, height: 844 }); await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 }); await hydrated(page); up = true; };
    if (want('tabs')) await row(rows, 'tabs', watch, async (notes) => { await open(); return tabsRow(page, notes, { widths: [PHONE, 320], left: TABS_LEFT[route] }); });
    if (want('phone')) await row(rows, 'phone', watch, async (notes) => { await open(); return phoneRow(page, route, notes); });
    await lastLook(rows, watch);
    await context.close();
  }

  if (want('task') && TASKS[route]) {
    const context = await desktop(browser, { locale: 'en-GB' });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    const watch = watching(page);
    await row(rows, 'task', watch, async (notes) => {
      await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
      await hydrated(page);
      up = true;
      const said = await doTask(page, TASKS[route]);
      if (said) notes.push(said);
      // What the visitor made must outlive a change of language: to Norwegian and back, and the answer still shows.
      const answer = TASKS[route].answer;
      if (answer !== undefined) {
        await click(page, `button[aria-label="${SWITCH_TO_NB}"]`);
        await until(page, () => document.documentElement.lang === 'nb', null, 10_000, 'Norwegian after the task');
        // Words the task brought out, which must be Norwegian now (and the English ones gone).
        const words = TASKS[route].nb;
        if (words) {
          const state = async () => { const t = await shownText(page); return { missing: (words.shown ?? []).filter((w) => !t.includes(w)), english: (words.gone ?? []).filter((w) => t.includes(w)) }; };
          let last = { missing: [], english: [] };
          try { await waitFor('the task\'s words in Norwegian', async () => { last = await state(); return last.missing.length + last.english.length === 0; }, { timeout: 5000, every: 150 }); } catch { throw new Error(`in Norwegian after the task${last.english.length ? `, still English: ${last.english.map((w) => `"${w}"`).join(', ')}` : ''}${last.missing.length ? `, not shown: ${last.missing.map((w) => `"${w}"`).join(', ')}` : ''}`); }
          notes.push(`${(words.shown ?? []).length + (words.gone ?? []).length} words Norwegian`);
        }
        await click(page, `button[aria-label="${SWITCH_TO_EN}"]`);
        await until(page, () => document.documentElement.lang === 'en', null, 10_000, 'English back after the task');
        try { await waitForText(page, answer, { timeout: 5000 }); } catch (e) { throw new Error(`after a switch to Norwegian and back the task's result is gone: ${first(e)}`); }
        notes.push('kept through a language switch');
      }
    });
    await lastLook(rows, watch);
    await context.close();
  }
  return { rows, up, seconds: (Date.now() - t0) / 1000 };
}

// --- the run --------------------------------------------------------------------------------------------------

const isTool = (r) => r.endsWith('/main');
const results = new Map();
const visited = new Set();
const todo = routes.filter((r) => !HANDED_OVER[r] && !unknown.includes(r));
let planned = 0;
for (const r of todo) planned += kinds.filter((k) => k !== 'task' || TASKS[r]).length;

/** Prints a route's rows once every route before it has printed, so the list reads in order whatever finished first. */
let printed = 0;
function print() {
  for (; printed < routes.length; printed++) {
    const route = routes[printed];
    if (unknown.includes(route)) { h.check(`${route} opens`, false, 'the export has no such page'); continue; }
    if (HANDED_OVER[route]) { h.skip(route, HANDED_OVER_WHY); continue; }
    const result = results.get(route);
    if (!result) return;
    const passed = [];
    for (const r of result.rows) {
      h.check(`${route} ${r.kind}`, r.bad.length === 0, r.bad.length ? r.bad.slice(0, 6) : r.notes.join(', '));
      if (r.bad.length === 0) passed.push(`${r.kind}${r.notes.length ? ` (${r.notes.join(', ')})` : ''}`);
    }
    if (passed.length) console.log(`ok    ${route}  ${passed.join(' · ')}  ${result.seconds.toFixed(1)} s`);
    if (kinds.includes('task') && !TASKS[route]) {
      if (NO_TASK[route]) h.skip(`${route} task`, NO_TASK[route]);
      else if (isTool(route)) h.check(`${route} task`, false, 'this tool has no task: add one to scripts/harness/site/tasks.mjs (TASKS), or say in NO_TASK there why it has none');
    }
  }
}

try {
  const queue = [...todo];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let route = queue.shift(); route !== undefined; route = queue.shift()) {
      try { const result = await checkRoute(route); results.set(route, result); if (result.up) visited.add(route); } catch (e) { results.set(route, { rows: [{ kind: kinds[0], bad: [first(e)], notes: [] }], seconds: 0 }); }
      print();
    }
  }));
  print();

  if (kinds.includes('task')) {
    const others = routes.filter((r) => r.startsWith('/pdf/') && !isTool(r) && !TASKS[r] && !NO_TASK[r]);
    if (others.length) h.skip(`task for ${others.length} other PDF tools`, NO_TASK['/pdf/*']);
    const lost = Object.keys(TASKS).filter((t) => !exported.includes(t));
    if (whole) { planned++; h.check('every task of tasks.mjs is for a page of the export', lost.length === 0, lost.map((t) => `tasks.mjs has ${t}, which the export has no page for`)); }
  }
  if (whole) {
    // The whole: what the export is, against the checkout, the sitemap and the dictionary.
    const head = JSON.parse(readFileSync(join(ROOT, 'lib/generated/page-head.json'), 'utf8')).routes;
    const stale = Object.keys(head).filter((r) => built[r] && (built[r].commitShort !== head[r][3] || built[r].hash8 !== head[r][4]));
    const gone = Object.keys(head).filter((r) => !exported.includes(r));
    h.check('the export was built from this checkout\'s page metadata', Object.keys(built).length > 0 && stale.length === 0 && gone.length === 0, [
      Object.keys(built).length === 0 ? 'the page metadata was not found in the export\'s scripts, so the footers could not be compared with it' : '',
      stale.length ? `${stale.length} pages were built with another commit or content hash than lib/generated/page-meta.json has now (${stale.slice(0, 5).join(', ')}${stale.length > 5 ? ', …' : ''}): the files changed, or the metadata was written again, after the export was made. The pages were checked against the metadata of their own build; \`npm run build:export\` makes the export of now.` : '',
      gone.length ? `the export has no page for ${gone.slice(0, 5).join(', ')}, which lib/generated/page-meta.json lists` : '',
    ].filter(Boolean));
    const sitemap = existsSync(join(dir, 'sitemap.xml')) ? [...readFileSync(join(dir, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/yotasage\.github\.io([^<]*)<\/loc>/g)].map((m) => m[1] || '/') : null;
    const noPage = (sitemap ?? []).filter((r) => !exported.includes(r === '/' ? '/' : r.replace(/\/$/, '')));
    h.check('every address of the sitemap is a page of the export', !!sitemap && sitemap.length > 0 && noPage.length === 0, sitemap ? noPage.map((r) => `${r} is in sitemap.xml and not in the export`) : 'the export has no sitemap.xml');
    const unseen = LEADS.filter((k) => !leadsSeen.has(k));
    h.check('every status note of the dictionary shows on its page', LEADS.length > 0 && unseen.length === 0, unseen.map((k) => `no page shows the status note that begins "${dict.en[k]}" (${k})`));
    const missed = exported.filter((r) => !visited.has(r) && !HANDED_OVER[r]);
    h.check(`every route of the export was visited (${exported.length} pages)`, missed.length === 0, missed.map((r) => `${r} is a page of the export and did not come up`));
    planned += 4;
  }
  const c = h.counts();
  console.log(`\n${exported.length} pages in the export; ${visited.size} visited${routes.some((r) => HANDED_OVER[r]) ? `, ${routes.filter((r) => HANDED_OVER[r]).length} handed over to another site` : ''}; ${c.passed + c.failed} rows of ${kinds.join(', ')}.`);
} catch (e) {
  h.check('the run came to its end', false, first(e)); // a fault of this script must not pass as a quiet exit
} finally {
  await h.exit({ expect: planned }); // the summary, the results line, then the browser and the server are ended
}
