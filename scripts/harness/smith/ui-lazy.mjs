// Drives /smith-chart/main in the installed Edge (or Chrome) and checks the parts that load when they are needed
// (BL727): the first load asks for none of them (their text is in no script the page has fetched), and each works when
// its chunk comes late or not at all:
// - the Export tab: a wait of over 150 ms says so, then the panel is there; a chunk that fails says so, and Try again
//   loads it; a project dropped on a page whose Export tab was never opened sets the panel's settings;
// - the derivation dialog: the same wait and failure, and the dialog then opens with the focus on Next step;
// - the Norwegian words, which come after the language has changed: once they are there, no text or label anywhere on
//   the page (the hidden parts too) is still one of the English words that Norwegian writes otherwise.
//   tsx ui-lazy.mjs [-] [base URL]      (part of npm run ui; the page must be a production build: `next dev` cuts its
//                                        chunks otherwise)

import { chromium } from 'playwright-core';

import * as importedTranslations from '../../../lib/ui/translations.ts';
import * as importedProject from '../../../lib/smith/export/project.ts';
import * as importedState from '../../../lib/smith/state.ts';
import * as importedValues from '../../../lib/smith/values.ts';
import { waitFor } from '../kit/index.mjs';
import { launchEdge } from './edge.mjs';
import { openTab } from './tabs.mjs';

const TR = importedTranslations.default ?? importedTranslations;
const P = importedProject.default ?? importedProject;
const S = importedState.default ?? importedState;
const V = importedValues.default ?? importedValues;
const base = process.argv[3] ?? 'http://localhost:3021';

let passed = 0, failed = 0;
const failures = [];
const ok = (condition, what) => { if (condition) passed++; else if (failed++ < 60) failures.push(typeof what === 'function' ? what() : what); };

const browser = await launchEdge(chromium);
if (!browser) { console.error('Neither Edge nor Chrome could be started.'); process.exit(1); }

/** What only the script of a part holds: how a chunk is recognised, whatever its file is called. */
const MARKS = {
  'the export panel': 'data-export-area',
  'the figure, TikZ and project writers': 'smith-chart-project',
  'the derivation dialog': 'data-derive-goal',
  'the Norwegian words': 'Utledningen ble ikke lastet',
};
/** A page whose scripts are kept (`page.scripts`: URL to text); `hold(mark)` makes the chunks with that text late or fail. */
async function open({ query = '', lang = 'en', hold = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (lang !== 'en') await context.addInitScript((l) => { try { localStorage.setItem('site.lang', l); } catch { /* about:blank */ } }, lang);
  const page = await context.newPage();
  page.errors = [];
  page.scripts = new Map();
  page.hold = hold;
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.route('**/_next/static/**/*.js', async (route) => {
    // A page closed with a script on its way ends the fetch: nothing to answer then.
    const r = await route.fetch().catch(() => null), text = await r?.text().catch(() => null) ?? null, h = page.hold;
    if (text === null) return;
    if (h && text.includes(MARKS[h.part])) {
      h.seen = (h.seen ?? 0) + 1;
      if (h.fail) { await route.abort().catch(() => {}); return; }
      await new Promise((done) => setTimeout(done, h.ms));
    }
    page.scripts.set(route.request().url(), text);
    await route.fulfill({ response: r, body: text }).catch(() => {});
  });
  await page.goto(`${base}/smith-chart/main${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.location.search.includes('v=1'), null, { timeout: 15000 });
  return page;
}
const has = (page, part) => [...page.scripts.values()].some((t) => t.includes(MARKS[part]));
const until = (what, f, timeout = 10000) => waitFor(what, f, { timeout }).then(() => true, () => false);

try {
  // ---------- the first load ----------
  {
    const page = await open();
    await page.waitForLoadState('networkidle');
    for (const part of Object.keys(MARKS)) ok(!has(page, part), `first load: ${part} is not asked for`);
    ok(page.scripts.size > 5, () => `first load: the page's scripts were read (${page.scripts.size})`);
    await openTab(page, 'export');
    ok(await until('the export panel', () => page.evaluate(() => (document.querySelector('[data-export]')?.smithExport?.builds ?? 0) > 0)), 'Export: the panel comes with its tab and draws its preview');
    ok(has(page, 'the export panel') && has(page, 'the figure, TikZ and project writers'), 'Export: its scripts came with the tab (the marks are right)');
    ok(!has(page, 'the derivation dialog') && !has(page, 'the Norwegian words'), 'Export: nothing else came with it');
    ok(page.errors.length === 0, () => `first load: no errors (${page.errors.join(' | ')})`);
    await page.context().close();
  }

  // ---------- the Export tab, late and failing ----------
  {
    const page = await open({ hold: { part: 'the export panel', ms: 1500 } });
    await openTab(page, 'export', { content: false });
    ok(await until('the wait', () => page.evaluate(() => /Loading the export tools/.test(document.querySelector('#export [role="status"]')?.textContent ?? '')), 1400), 'Export, 1.5 s late: the wait says so');
    ok(await until('the panel', () => page.evaluate(() => !!document.querySelector('[data-export]') && !document.querySelector('[data-export-wait]'))), 'Export, 1.5 s late: the panel takes the wait\'s place');
    await page.context().close();
  }
  {
    const hold = { part: 'the export panel', fail: true };
    const page = await open({ hold });
    await openTab(page, 'export', { content: false });
    ok(await until('the failure', () => page.evaluate(() => /did not load/.test(document.querySelector('[data-export-wait="failed"]')?.textContent ?? ''))), 'Export, chunk fails: the tab says it did not load');
    page.hold = null;
    await page.click('[data-export-wait="failed"] button', { timeout: 5000 }).catch(() => {});
    ok(await until('the panel', () => page.evaluate(() => !!document.querySelector('[data-export]'))), 'Export, chunk fails: Try again loads the panel');
    await page.context().close();
  }

  // ---------- a project dropped on a page whose Export tab was never opened ----------
  {
    const circuit = S.decodeCircuit('?v=1&z0=50&f0=1e8&zl=30,40').circuit;
    const exports = { ...P.defaultExportSettings(), colour: 'grey', view: { x0: -0.25, y0: -0.25, x1: 0.25, y1: 0.25 } };
    const text = P.projectJson({ circuit, sweep: null, lists: V.defaultChoice(), exports });
    const page = await open();
    const before = await page.evaluate((z) => document.querySelector('[aria-label="' + z + '"]')?.textContent ?? '', TR.en['sm.chart.zoomAria']);
    await page.evaluate((body) => {
      const dt = new DataTransfer();
      dt.items.add(new File([body], 'a.smith.json', { type: 'application/json' }));
      for (const type of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, text);
    ok(await until('the message', () => page.evaluate(() => /Opened the project a\.smith\.json/.test(document.querySelector('[data-file-note="opened"]')?.textContent ?? ''))), 'a dropped project opens on a page that never showed Export');
    ok(await until('the panel', () => page.evaluate(() => document.querySelector('[data-export-colour="grey"]')?.getAttribute('aria-pressed') === 'true')), 'a dropped project: its export settings are set, the tab still closed');
    ok(await page.evaluate(() => !!document.querySelector('[data-export]')?.closest('[hidden]')), 'a dropped project: the Export tab stays closed');
    ok(await until('the view', async () => { const z = await page.evaluate((z) => document.querySelector('[aria-label="' + z + '"]')?.textContent ?? '', TR.en['sm.chart.zoomAria']); return z !== before && parseFloat(z) > 2; }), () => `a dropped project: the chart shows its window at once (zoom was ${before})`);
    ok(page.errors.length === 0, () => `dropped project: no errors (${page.errors.join(' | ')})`);
    await page.context().close();
  }

  // ---------- the derivation dialog, late and failing ----------
  for (const fail of [false, true]) {
    const what = fail ? 'derivation, chunk fails' : 'derivation, 1.5 s late';
    const hold = { part: 'the derivation dialog', ms: 1500, fail };
    const page = await open({ hold });
    await openTab(page, 'equations');
    const button = page.locator('[data-tab-panel="equations"] [data-derive-open]').first();
    await button.click();
    if (fail) {
      ok(await until('the failure', () => page.evaluate(() => /did not load/.test(document.querySelector('[data-derive-wait="failed"]')?.textContent ?? ''))), `${what}: the page says it did not load`);
      page.hold = null;
      await button.click();
    } else ok(await until('the wait', () => page.evaluate(() => /Loading the derivation/.test(document.querySelector('[data-derive-wait="slow"]')?.textContent ?? '')), 1400), `${what}: the wait says so`);
    ok(await until('the dialog', () => page.evaluate(() => !!document.querySelector('dialog[data-derive][open]') && document.activeElement?.hasAttribute('data-derive-next') && !document.querySelector('[data-derive-wait]'))), `${what}: the dialog then opens with the focus on Next step`);
    await page.keyboard.press('Escape');
    ok(await until('the focus', () => page.evaluate(() => !document.querySelector('dialog[open]') && document.activeElement?.hasAttribute('data-derive-open'))), `${what}: Escape closes it and gives the button its focus back`);
    await page.context().close();
  }

  // ---------- Norwegian, its words 1.5 s after the language ----------
  {
    // Every English text of the Smith chart's own that Norwegian writes otherwise and that has no number put in.
    const EN = TR.en, NB = TR.nb;
    const nbAll = new Set(Object.values(NB));
    const words = new Set(Object.keys(EN).filter((k) => /^(sm|smith)\./.test(k) && EN[k] !== NB[k] && !EN[k].includes('{') && EN[k].trim().length >= 8 && !nbAll.has(EN[k])).map((k) => EN[k].trim()));
    ok(words.size > 800, () => `Norwegian: ${words.size} English texts to look for`);
    const left = (page) => page.evaluate((list) => {
      const set = new Set(list), found = new Set();
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement.closest('script, style') && set.has(n.data.trim())) found.add(n.data.trim());
      for (const e of document.querySelectorAll('[aria-label], [title], [placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) { const v = e.getAttribute(a)?.trim(); if (v && set.has(v)) found.add(`${a}: ${v}`); }
      return [...found];
    }, [...words]);
    const english = await open({ query: '?v=1&z0=50&f0=1e8&zl=30,40&sw=50e6:150e6:101' });
    await openTab(english, 'export');
    await english.waitForSelector('[data-export]');
    const seen = (await left(english)).length;
    ok(seen > 300, () => `English: the page shows ${seen} of these texts (the search finds them)`);
    await english.context().close();
    for (const how of ['stored', 'pressed']) {
      const hold = { part: 'the Norwegian words', ms: 1500 };
      const page = await open({ query: '?v=1&z0=50&f0=1e8&zl=30,40&sw=50e6:150e6:101', lang: how === 'stored' ? 'nb' : 'en', hold });
      await openTab(page, 'export');
      await page.waitForSelector('[data-export]');
      if (how === 'pressed') { ok(!has(page, 'the Norwegian words') && !hold.seen, 'Norwegian pressed: its words were not asked for before'); await page.getByRole('button', { name: EN['header.switchToNb'] }).first().click(); }
      ok(await until('the words', () => page.evaluate((w) => document.body.textContent.includes(w), NB['sm.ex.note'])), `Norwegian ${how}: its words come`);
      ok(await page.evaluate(() => document.documentElement.lang) === 'nb', `Norwegian ${how}: the page says it is Norwegian`);
      let rest = [];
      ok(await until('no English left', async () => { rest = await left(page); return rest.length === 0; }, 5000), () => `Norwegian ${how}: ${rest.length} English texts are left: ${rest.slice(0, 8).join(' | ')}`);
      ok(page.errors.length === 0, () => `Norwegian ${how}: no errors (${page.errors.join(' | ')})`);
      await page.context().close();
    }
  }
} catch (e) {
  ok(false, `crashed: ${e.message.split('\n')[0]}`);
} finally {
  await browser.close();
}
for (const f of failures) console.log(`FAIL ${f}`);
console.log(`parts loaded on demand: ${passed} of ${passed + failed} checks passed`);
process.exitCode = failed ? 1 : 0;
