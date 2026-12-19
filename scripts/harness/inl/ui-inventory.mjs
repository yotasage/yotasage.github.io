// Area `inventory` of npm run ui (step V1d of docs/inl-dnl/milestones-2.md; notes-V0.md §2 and §7): every control and
// readout of R1's page (each test id its components rendered at commit 0ddd8dfb, and the Results tiles' rows by
// `data-k`) is found in its new place after phase 5's moves: the title bar, the toolbar, Logs & Setup, the stage,
// the Results rail, the dock, the status line, the Theory tab (P3; the Theory panel until then), the key map, a menu,
// or the phone bar (E6: the Export tab, its Save ▾ and File ▾ for the Export menu's items). P3 (D49) also lists the workspace tabs and the Theory tab's own ids. Each item is
// revealed the way a visitor reaches it (a menu, a tab, a dock tab, Show ▾, the Sweep tab, the ADC or drift fixture,
// a phone); the ids that were merged away (two in V1d, the Sweep's Show all, + and − in V6a) name their replacement. Items that only show in a passing state (a
// wait, an error, a failed file, a hover, the recent logs) are found in the components' source and name the area
// that sees them on screen. Prints the count per place; FAILs list what was not found. Called by ui.mjs.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { showSweep } from './ui-overview.mjs';
import { chartTab, offered } from './ui-strip.mjs';
import { openTheory } from './ui-theory.mjs';
import { openAllInPage, openAllSections, openSection, openTarget, pickChoice, showResults } from './ui-insp.mjs';
import { chartToTab, toAnalyser, toExport } from './ui-exports.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The places, by the test id of their region (null: anywhere on the page, as an open menu's popover). */
const PLACES = {
  title: 'inl-title-bar',
  toolbar: 'inl-toolbar',
  left: 'inl-left',
  stage: 'inl-stage',
  rail: 'inl-results',
  dock: 'inl-dock',
  status: 'inl-status-line',
  theory: 'inl-theory-view',
  keys: 'inl-keys',
  phone: 'inl-phone-nav',
  shell: 'inl-shell',
  page: null,
  menu: null,
  export: 'inl-export-view',
};

// [R1's test id (a trailing "-" is a prefix of several), its place now, the stage that shows it, optional selector]
const ITEMS = [
  // The start, before anything is open.
  ...['inl-start', 'inl-start-example', 'inl-start-open', 'inl-start-paste'].map((id) => [id, 'stage', 'start']),
  ['inl-paste-text', 'stage', 'paste'],
  ['inl-shell', 'page', 'start'],
  ...['inl-file-input', 'inl-status-note', 'inl-status-note-more', 'inl-splitter-', 'inl-dock'].map((id) => [id, 'shell', 'start']),
  ['inl-status-note-detail', 'shell', 'note'],
  ...['inl-home', 'inl-lang', 'inl-ws-analyser', 'inl-ws-theory'].map((id) => [id, 'title', 'start']),
  ['inl-title-bar', 'shell', 'start'],
  ...['inl-file-menu', 'inl-export-open', 'inl-session-input', 'inl-undo', 'inl-redo', 'inl-keys-open', 'inl-toggle-left', 'inl-toggle-right'].map((id) => [id, 'toolbar', 'start']),
  ...['inl-toolbar', 'inl-stage', 'inl-status-line'].map((id) => [id, 'shell', 'start']),
  ['inl-toggle-dock', 'status', 'start'],
  ...['inl-menu-example', 'inl-menu-close'].map((id) => [id, 'menu', 'file']),
  // E6 (D93): the session items, from the Export menu (gone) to File ▾.
  ...['inl-menu-session-save', 'inl-menu-session-open', 'inl-menu-link', 'inl-menu-link-logs'].map((id) => [id, 'menu', 'file']),
  // The pair offered, before it is accepted.
  ...['inl-pair', 'inl-pair-accept', 'inl-pair-dismiss'].map((id) => [id, 'left', 'offer']),
  // The example paired, a DNL limit typed, the dock open, every Inspector section and "More figures" open.
  ...['inl-logs', 'inl-logs-open', 'inl-log', 'inl-log-role', 'inl-part', 'inl-pair-swap', 'inl-pair-unpair', 'inl-clock-chip'].map((id) => [id, 'left', 'main']),
  // W4b-1 (D61): the Inspector is the right panel's second tab.
  ...['inl-inspector', 'inl-insp-clock', 'inl-insp-clock-edit', 'inl-insp-codes', 'inl-insp-steps', 'inl-insp-pair', 'inl-insp-swap', 'inl-insp-linearity', 'inl-insp-advanced', 'inl-insp-links', 'inl-set-', 'inl-set-codes', 'inl-codes-levels', 'inl-ideal-lsb', 'inl-settling', 'inl-steps-edges', 'inl-steps-used', 'inl-steps-off'].map((id) => [id, 'rail', 'main']),
  ...['inl-summary', 'inl-hints', 'inl-hint-link', 'inl-theory-link'].map((id) => [id, 'rail', 'main']),
  ...['inl-charts', 'inl-chart', 'inl-chart-tab-', 'inl-chart-note'].map((id) => [id, 'stage', 'main']),
  ['inl-chart-source', 'toolbar', 'main'],
  ...['inl-chips', 'inl-undo-label'].map((id) => [id, 'status', 'main']),
  ...['inl-dock-body', 'inl-dock-tab-', 'inl-codes', 'inl-codes-copy', 'inl-codes-source', 'inl-codes-table'].map((id) => [id, 'dock', 'main']),
  ...['inl-log-menu', 'inl-part-menu'].map((id) => [id, 'left', 'main']),
  ['inl-part-sha', 'menu', 'part-menu'],
  ['inl-runs-list', 'rail', 'runs-list'],
  ['inl-pick', 'status', 'pick'],
  ['inl-chart-hover', 'stage', 'hover'],
  // The Sweep tab (the overview, moved from above the charts).
  ['inl-ov-colour', 'stage', 'show:sweep'],
  ...['inl-overview', 'inl-overview-canvas', 'inl-ov-flags', 'inl-ov-from', 'inl-ov-to', 'inl-ov-fullscreen', 'inl-ov-mode-', 'inl-ov-used', 'inl-ov-whole'].map((id) => [id, 'stage', 'sweep']),
  // V6a: the Sweep's band colours in its Show ▾; its Show all, + and − merged into the strip's view tools (Fit; the
  // Zoom box beside the + and − keys).
  // W1 (D57): the view tools are the toolbar row's.
  ['inl-ov-fit', 'toolbar', 'sweep', '[data-testid=inl-view-tools] [data-testid=inl-fit]'],
  ...['inl-ov-zoom-in', 'inl-ov-zoom-out'].map((id) => [id, 'toolbar', 'sweep', '[data-testid=inl-view-tools] [data-testid=inl-tool-z]']),
  ['inl-overview-tip', 'stage', 'sweep-hover'],
  // The chart's check boxes, now in Show ▾ of the chart they belong to.
  ['inl-chart-half', 'stage', 'show:dnl'],
  ['inl-chart-one', 'stage', 'show:dnl'],
  ['inl-chart-poly', 'stage', 'show:inl'],
  ['inl-chart-diff', 'stage', 'show:runs'],
  ['inl-chart-side', 'stage', 'show:pair'],
  ['inl-chart-change', 'stage', 'show:bits'],
  // The dock's other tabs.
  ...['inl-visits', 'inl-visits-table', 'inl-visits-info', 'inl-visit-show', 'inl-visit-exclude', 'inl-visit-split', 'inl-visit-split-at', 'inl-visit-merge', 'inl-dock-log'].map((id) => [id, 'dock', 'dock:visits']),
  ...['inl-runs', 'inl-runs-table', 'inl-run-counts'].map((id) => [id, 'dock', 'dock:runs']),
  ...['inl-levels', 'inl-levels-table'].map((id) => [id, 'dock', 'dock:levels']),
  // E6 (D93): the Export menu is gone; its tables, report and script are the Export tab's Data and documents (E5c's
  // rows, each with its own source and Save, the Codes and ADC tables also TSV; listed by the item's old id, found by
  // its row), its figures the tab's Save, Save all ▾ and Copy ▾ (the chart's button opens the tab), the session and the
  // link File ▾'s (above).
  ...['codes-csv', 'visits-csv', 'runs-csv', 'levels-csv', 'report-pdf', 'report-html', 'numpy-script'].map((k) => [`inl-xt-data-${k}`, 'export', 'export-tab', `[data-testid=inl-xt-data-row][data-kind="${k}"] [data-testid=inl-xt-data-save]`]),
  ['inl-xt-data-codes-csv-tsv', 'export', 'export-tab', '[data-testid=inl-xt-data-row][data-kind="codes-csv"] [data-testid=inl-xt-data-save-tsv]'],
  ...['inl-xt-data-source', 'inl-xt-save', 'inl-xt-save-all', 'inl-xt-copy'].map((id) => [id, 'export', 'export-tab']),
  ...['png', 'svg', 'python', 'tikz', 'data'].map((f) => [`inl-xt-copy-${f}`, 'menu', 'xt-copy']),
  ['inl-xt-replace', 'export', 'xt-replace'],
  ['inl-export-msg', 'toolbar', 'export-msg'],
  // The key map and the theory.
  ['inl-keys', 'shell', 'keys'],
  ...['inl-theory', 'inl-theory-eq', 'inl-theory-refs', 'inl-theory-back', 'inl-theory-toc', 'inl-theory-column'].map((id) => [id, 'theory', 'theory']),
  ['inl-theory-view', 'shell', 'theory'],
  // The ADC fixture: the ADC log's charts on the stage, its figures in the rail, its settings and codes.
  ['inl-adc', 'stage', 'adc', '[data-testid=inl-charts][data-adc]'],
  ['inl-adc-log', 'toolbar', 'adc', '[data-testid=inl-chart-source] option[data-adc]'],
  ...['inl-adc-chart', 'inl-adc-tab-', 'inl-adc-note'].map((id) => [id, 'stage', 'adc']),
  ['inl-adc-export', 'toolbar', 'adc'],
  ...['inl-adc-tiles', 'inl-adc-notes'].map((id) => [id, 'rail', 'adc']),
  ...['inl-adc-test', 'inl-adc-reason', 'inl-adc-codehint', 'inl-adc-input-reason', 'inl-adc-needcode'].map((id) => [id, 'rail', 'adc']),
  ...['inl-adc-codes', 'inl-adc-codes-table'].map((id) => [id, 'dock', 'adc']),
  ...['adc-codes-csv', 'adc-hist-csv'].map((k) => [`inl-xt-data-${k}`, 'export', 'adc-export', `[data-testid=inl-xt-data-row][data-kind="${k}"] [data-testid=inl-xt-data-save]`]),
  ['inl-xt-data-adc-codes-csv-tsv', 'export', 'adc-export', '[data-testid=inl-xt-data-row][data-kind="adc-codes-csv"] [data-testid=inl-xt-data-save-tsv]'],
  ['inl-adc-hover', 'stage', 'adc-hover'],
  // The drift fixture: linked logs and the drift model.
  ...['inl-insp-drift', 'inl-link-chip', 'inl-drift-models'].map((id) => [id, 'rail', 'drift']),
  ['inl-link-unuse', 'rail', 'drift-ref'],
  ['inl-summary-drift', 'rail', 'drift'],
  ['inl-chart-afterdrift', 'stage', 'show:afterdrift'],
  // A phone.
  ...['inl-phone-nav', 'inl-sheet-'].map((id) => [id, 'shell', 'phone']),
];

// Shown only in a passing state: found in the components' source; the named area sees them on screen.
const STATE = {
  'inl-wait': 'a job over 150 ms (areas shell, memory)',
  'inl-wait-cancel': 'a long job (area shell)',
  'inl-error': 'a failed analysis (area settings)',
  'inl-failed': 'a file that cannot be read (area shell)',
  'inl-reason': 'a file that cannot be read (area shell)',
  'inl-summary-busy': 'an analysis running (area results)',
  'inl-summary-chip': 'a pair matched with assumptions (area results)',
  'inl-adc-error': 'an ADC test that fails (area adc)',
  'inl-mem': 'logs opened on an earlier visit (area memory)',
  'inl-mem-item': 'logs opened on an earlier visit (area memory)',
  'inl-mem-forget': 'logs opened on an earlier visit (area memory)',
  'inl-mem-clear': 'logs opened on an earlier visit (area memory)',
  'inl-mem-usage': 'logs opened on an earlier visit (area memory)',
  'inl-mem-keep': 'logs opened on an earlier visit, with the browser\'s storage estimate (area memory)',
  'inl-mem-keep-ask': 'recent logs past 64 MiB the browser did not agree to keep (area memory)',
  'inl-pair-make': 'two logs not paired (area settings)',
  'inl-clock-earlier': 'a clock being set (area settings)',
  'inl-clock-later': 'a clock being set (area settings)',
  'inl-clock-field': 'a clock being set (area settings)',
  'inl-clock-fitted': 'a fitted clock (area settings)',
  'inl-clock-header': 'a clock from the file header (area settings)',
  'inl-clock-type': 'a clock being set (area settings)',
  'inl-ideal-assumed': 'an assumed ideal line (area results)',
  'inl-ideal-assumed-diff': 'an assumed ideal line on a pair (area results)',
  'inl-ideal-note': 'the ideal line chosen without its sides (area settings)',
  'inl-ov-exclusion': 'a time range excluded (area overview)',
  'inl-ov-exclusions': 'a time range excluded (area overview)',
  'inl-visit-edits': 'a visit split or merged (area tables)',
  'inl-warn': 'a warning on the status line (area shell)',
  'inl-warnings': 'a warning on the status line (area shell)',
  'inl-drift-remains': 'a drift model that leaves a spread (area drift)',
  'inl-link-codelike': 'a linked log that looks like codes (area drift)',
  'inl-link-error': 'a linked log that cannot be used (area drift)',
};

// The Results tiles' rows of R1 (notes-V0.md §2), by `data-k`, in the rail's groups (folded rows kept in the page).
const DAC_ROWS = ['lsb', 'zero', 'offset', 'gain', 'dnl', 'inl', 'rms', 'resolution', 'limits', 'mono', 'runs', 'readings', 'levels', 'cm', 'pick'];
const ADC_ROWS = ['input', 'max-dnl', 'max-inl', 'missing', 'amplitude', 'offset', 'range', 'steps', 'lsb', 'overdrive', 'rms', 'beta', 'samples'];

const sourceIds = (() => {
  let cache = null;
  return () => {
    if (cache) return cache;
    const dir = join(ROOT, 'components', 'Inl');
    cache = readdirSync(dir).filter((f) => f.endsWith('.tsx')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    return cache;
  };
})();

/** For each item of the stage: whether it is in the page, and whether one is inside its place. */
const findAll = (page, items) =>
  page.evaluate(({ items, places }) => {
    const out = {};
    for (const [id, place, , sel] of items) {
      const q = sel ?? (id.endsWith('-') ? `[data-testid^="${id}"]` : `[data-testid="${id}"]`);
      const els = [...document.querySelectorAll(q)];
      const region = places[place] ? document.querySelector(`[data-testid="${places[place]}"]`) : null;
      out[id] = { n: els.length, inPlace: els.some((e) => (places[place] ? !!region && region.contains(e) && e !== region : true)) };
    }
    return out;
  }, { items, places: PLACES });

async function settle(page, ms = 200) {
  await page.waitForTimeout(ms);
}

async function openDockTab(page, tab) {
  if (!(await page.locator('[data-testid=inl-dock-body]').count())) await page.click('[data-testid=inl-toggle-dock]');
  await page.click(`[data-testid=inl-dock-tab-${tab}]`);
  await settle(page, 300);
}

async function openShow(page, kind) {
  if (!(await offered(page, kind))) return false;
  await chartTab(page, kind);
  await settle(page, 300);
  const show = page.locator('[data-testid=inl-chart-show]');
  if (!(await show.count()) || !(await show.isVisible())) return false;
  await show.click();
  await settle(page, 200);
  return true;
}

async function closePop(page) {
  await page.keyboard.press('Escape');
  await settle(page, 150);
}

export async function areaInventory(browser, base, flags, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('\n=== area inventory');
  const found = new Map();
  const note = (res) => {
    for (const [id, r] of Object.entries(res)) {
      const was = found.get(id);
      if (!was || (!was.inPlace && r.inPlace) || (!was.n && r.n)) found.set(id, r);
    }
  };
  const run = async (page, stage) => note(await findAll(page, ITEMS.filter((i) => i[2] === stage)));
  const rows = { dac: new Set(), adc: new Set() };
  const readRows = async (page) => {
    const r = await page.evaluate(() => ({
      dac: [...document.querySelectorAll('[data-testid=inl-results] [data-testid=inl-summary] [data-k]')].map((e) => e.dataset.k),
      adc: [...document.querySelectorAll('[data-testid=inl-results] [data-testid=inl-adc-rail] [data-k]')].map((e) => e.dataset.k),
    }));
    r.dac.forEach((k) => rows.dac.add(k));
    r.adc.forEach((k) => rows.adc.add(k));
  };

  // 1440×900: the start, then the example.
  const { context, page: p } = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  await run(p, 'start');
  await p.click('[data-testid=inl-status-note-more]');
  await run(p, 'note');
  await p.click('[data-testid=inl-file-menu]');
  await settle(p);
  await run(p, 'file');
  await closePop(p);
  await p.click('[data-testid=inl-start-paste]');
  await run(p, 'paste');
  await p.click('[data-testid=inl-start-example]');
  await waitSummary(p, { logs: 2 });
  await run(p, 'offer');
  await p.click('[data-testid=inl-pair-accept]');
  await waitSummary(p, { logs: 2, pair: true });
  await p.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click()); // V2b (D30): accepting shows the sweep once; back to INL
  // A DNL limit, so the limits row is there (and the undo label).
  await openSection(p, 'linearity');
  const lim = p.locator('[data-testid=inl-set-limit-dnl]');
  await lim.scrollIntoViewIfNeeded();
  await lim.fill('0.15');
  await lim.press('Enter');
  await lim.blur();
  await waitSummary(p, { logs: 2, pair: true });
  await openAllSections(p);
  await showResults(p);
  await p.click('[data-testid=inl-results] [data-shown] [data-testid=inl-rail-more] > summary').catch(() => {});
  await openDockTab(p, 'codes');
  await settle(p, 400);
  await run(p, 'main');
  // W4b-1: the pair's own section (Pair) shows with the pair opened.
  await openTarget(p, 'pair');
  await p.evaluate(openAllInPage);
  await settle(p, 400);
  await run(p, 'main');
  await openAllSections(p);
  await p.click('[data-testid=inl-part-menu] >> nth=0');
  await settle(p);
  await run(p, 'part-menu');
  await closePop(p);
  await pickChoice(p, 'inl-set-runs', 'list');
  await settle(p, 300);
  await run(p, 'runs-list');
  await p.click('[data-testid=inl-undo]');
  await waitSummary(p, { logs: 2, pair: true });
  await readRows(p);
  // A pick: the max |INL| value picks its code.
  await showResults(p);
  await p.locator('[data-testid=inl-results] [data-shown] [data-k=inl] [data-testid=inl-rail-go]').click();
  await settle(p, 300);
  await run(p, 'pick');
  await readRows(p);
  const cb = await p.locator('[data-testid=inl-chart] canvas').boundingBox();
  if (cb) {
    await p.mouse.move(cb.x + cb.width * 0.5, cb.y + cb.height * 0.5);
    await settle(p, 250);
  }
  await run(p, 'hover');
  for (const kind of ['dnl', 'inl', 'runs', 'pair', 'bits', 'drift']) {
    if (await openShow(p, kind)) {
      await run(p, `show:${kind}`);
      await closePop(p);
    }
  }
  for (const tab of ['visits', 'runs', 'levels']) {
    await openDockTab(p, tab);
    if (tab === 'visits') await p.locator('[data-testid=inl-visits-table] tbody tr').first().click().catch(() => {});
    await settle(p, 200);
    await run(p, `dock:${tab}`);
  }
  // E6: File ▾'s Copy settings link and its message; the Export tab from the chart's button (its Data and documents,
  // Copy ▾ open), then a second press of the button: the like figure selected, Replace offered.
  await p.click('[data-testid=inl-file-menu]');
  await p.click('[data-testid=inl-menu-link]').catch(() => {});
  await settle(p, 400);
  await run(p, 'export-msg');
  await chartToTab(p, 'inl-chart-export').catch(() => {});
  await settle(p, 300);
  await run(p, 'export-tab');
  await p.click('[data-testid=inl-xt-copy]').catch(() => {});
  await settle(p, 300);
  await run(p, 'xt-copy');
  await closePop(p);
  await toAnalyser(p);
  await chartToTab(p, 'inl-chart-export', { replace: false }).catch(() => {});
  await run(p, 'xt-replace');
  await toAnalyser(p);
  await showSweep(p);
  await settle(p, 400);
  await run(p, 'sweep');
  await p.click('[data-testid=inl-chart-show]').catch(() => {});
  await settle(p, 200);
  await run(p, 'show:sweep');
  await closePop(p);
  const ob = await p.locator('[data-testid=inl-overview-canvas]').boundingBox();
  if (ob) {
    await p.mouse.move(ob.x + ob.width * 0.4, ob.y + ob.height * 0.3);
    await settle(p, 300);
  }
  await run(p, 'sweep-hover');
  await p.click('[data-testid=inl-keys-open]');
  await settle(p);
  await run(p, 'keys');
  await closePop(p);
  await openTheory(p);
  await run(p, 'theory');
  await context.close();

  // The ADC fixture with its first ADC log shown.
  const ad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  const a = ad.page;
  const v = await a.waitForFunction(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]')?.value ?? null, null, { timeout: 90000 }).then((x) => x.jsonValue(), () => null);
  await run(a, 'adc');
  if (v) await a.selectOption('[data-testid=inl-chart-source]', v);
  await a.waitForSelector('[data-testid=inl-adc-rail][data-shown] [data-k]', { timeout: 30000 }).catch(() => {});
  await openAllSections(a);
  await showResults(a);
  await a.click('[data-testid=inl-adc-rail][data-shown] [data-testid=inl-rail-more] > summary').catch(() => {});
  await openDockTab(a, 'codes');
  await run(a, 'adc');
  await readRows(a);
  // The other ADC logs too (a sine and a stepped test have different rows).
  const others = await a.evaluate(() => [...document.querySelectorAll('[data-testid=inl-chart-source] option[data-adc]')].map((o) => o.value));
  for (const id of others) {
    await a.selectOption('[data-testid=inl-chart-source]', id);
    await settle(a, 500);
    await openAllSections(a);
    await run(a, 'adc');
    await readRows(a);
  }
  // adc-in as an ADC stepped test: first without its code log (the Test section asks for one), then linked to adc-code
  // (the hint), then stepped with it (the stepped test's rows: steps and LSB).
  const logId = (name) => a.evaluate((name) => document.querySelector(`[data-testid=inl-log][data-name="${name}"]`)?.dataset.logId ?? null, name);
  const ids = { input: await logId('adc-in'), code: await logId('adc-code') };
  await a.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="adc-in"]')?.querySelector('[data-testid=inl-log-name]')?.click());
  await settle(a, 400);
  await openAllSections(a);
  if (ids.code) {
    await pickChoice(a, 'inl-set-link-codeLog', ids.code).catch(() => {});
    await a.waitForSelector('[data-testid=inl-adc-codehint]', { timeout: 15000 }).catch(() => {});
    await run(a, 'adc');
    await pickChoice(a, 'inl-set-adc-mode', 'adc-stepped').catch(() => {});
    await settle(a, 400);
    if (ids.input) await a.selectOption('[data-testid=inl-chart-source]', ids.input).catch(() => {});
    await a.waitForSelector('[data-testid=inl-adc-rail][data-shown] [data-k=steps]', { state: 'attached', timeout: 30000 }).catch(() => {});
    await readRows(a);
    await pickChoice(a, 'inl-set-link-codeLog', '').catch(() => {});
    await a.waitForSelector('[data-testid=inl-adc-needcode]', { timeout: 15000 }).catch(() => {});
    await run(a, 'adc');
  }
  // The sine's histogram again: its hover and its Export menu (the histogram CSV).
  const sine = await logId('adc-sine');
  if (sine) await a.selectOption('[data-testid=inl-chart-source]', sine).catch(() => {});
  await settle(a, 500);
  const ab = await a.locator('[data-testid=inl-adc-chart]').first().boundingBox().catch(() => null);
  if (ab) {
    await a.mouse.move(ab.x + ab.width * 0.5, ab.y + ab.height * 0.5);
    await settle(a, 250);
  }
  await run(a, 'adc-hover');
  await toExport(a);
  await settle(a, 300);
  await run(a, 'adc-export');
  await toAnalyser(a);
  await ad.context.close();

  // The drift fixture.
  const dr = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=drift');
  const d = dr.page;
  await d.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 90000 }).catch(() => {});
  await d.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="D"]')?.querySelector('[data-testid=inl-log-name]')?.click());
  await settle(d, 300);
  await d.waitForSelector('[data-testid=inl-inspector]', { state: 'attached', timeout: 8000 }).catch(() => {});
  await d.evaluate(openAllInPage);
  const ref = await d.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="R"]')?.dataset.logId ?? null);
  if (ref) await pickChoice(d, 'inl-set-link-reference', ref).catch(() => {});
  await pickChoice(d, 'inl-set-combine', 'drift').catch(() => {});
  await d.waitForSelector('[data-testid=inl-drift-models]', { timeout: 30000 }).catch(() => {});
  await settle(d, 400);
  await run(d, 'drift');
  // The pooled table again: "After drift correction" is offered on the INL chart.
  await d.click('[data-testid=inl-undo]');
  await d.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 30000 }).catch(() => {});
  if (await openShow(d, 'inl')) {
    await run(d, 'show:afterdrift');
    await closePop(d);
  }
  // The reference log, used by D: its Inspector says so and offers to stop.
  await d.evaluate(() => document.querySelector('[data-testid=inl-log][data-name="R"]')?.querySelector('[data-testid=inl-log-name]')?.click());
  await settle(d, 300);
  await d.waitForSelector('[data-testid=inl-inspector]', { state: 'attached', timeout: 8000 }).catch(() => {});
  await d.evaluate(openAllInPage);
  await run(d, 'drift-ref');
  await dr.context.close();

  // A phone.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await run(ph.page, 'phone');
  await ph.context.close();

  // The result, per place.
  const src = sourceIds();
  const missing = [];
  const misplaced = [];
  const per = {};
  for (const [id, place] of ITEMS) {
    const r = found.get(id);
    if (!r || !r.n) missing.push(id);
    else if (!r.inPlace) misplaced.push(`${id} (not in ${place})`);
    else per[place] = (per[place] ?? 0) + 1;
  }
  const stateMissing = Object.keys(STATE).filter((id) => !src.includes(`"${id}"`) && !src.includes(`'${id}'`));
  console.log(`inventory: ${ITEMS.length} controls and readouts on screen: ${Object.entries(per).map(([k, n]) => `${k} ${n}`).join(', ')}; ${Object.keys(STATE).length} shown in a passing state`);
  ok(missing.length === 0 && misplaced.length === 0, `every control and readout of R1's page (${ITEMS.length}) is found in its new place`, [...missing.map((m) => `not found: ${m}`), ...misplaced].slice(0, 12).join('; ') || Object.entries(per).map(([k, n]) => `${k} ${n}`).join(', '));
  ok(stateMissing.length === 0, `the ${Object.keys(STATE).length} that show only in a passing state are still rendered (each seen by its area)`, stateMissing.join(', ') || 'all in the components');
  const noDac = DAC_ROWS.filter((k) => !rows.dac.has(k));
  const noAdc = ADC_ROWS.filter((k) => !rows.adc.has(k));
  ok(noDac.length === 0, `every Results tile of R1 for a DAC source (${DAC_ROWS.length}) is a row in the rail`, noDac.length ? `missing: ${noDac.join(', ')}` : [...rows.dac].join(' '));
  ok(noAdc.length === 0, `every ADC tile of R1 (${ADC_ROWS.length}) is a row in the rail`, noAdc.length ? `missing: ${noAdc.join(', ')}` : [...rows.adc].join(' '));
  const all = new Set([...ITEMS.map((i) => i[0]), ...Object.keys(STATE)]);
  const r1 = R1_IDS.filter((id) => !all.has(id));
  ok(r1.length === 0, `the inventory lists all ${R1_IDS.length} test ids of R1's page`, r1.join(', ') || 'all listed');
}

// The test ids R1's components rendered (commit 0ddd8dfb, components/Inl/*.tsx; a trailing "-" is a prefix). E6 (D93)
// removed R1's Export menu (its button and its fifteen items): they are left out here; their replacements (the toolbar's
// Export, File ▾'s session items, the Export tab's Data and documents, Save and Copy ▾) are listed in ITEMS.
const R1_IDS = `inl-adc inl-adc-chart inl-adc-codehint inl-adc-codes inl-adc-codes-table inl-adc-error inl-adc-export inl-adc-hover
inl-adc-input-reason inl-adc-log inl-adc-needcode inl-adc-note inl-adc-notes inl-adc-reason inl-adc-tab- inl-adc-test inl-adc-tiles
inl-chart inl-chart-afterdrift inl-chart-change inl-chart-diff inl-chart-half inl-chart-hover inl-chart-note inl-chart-one inl-chart-poly
inl-chart-side inl-chart-source inl-chart-tab- inl-charts inl-chips inl-clock-chip inl-clock-earlier inl-clock-field inl-clock-fitted
inl-clock-header inl-clock-later inl-clock-type inl-codes inl-codes-copy inl-codes-levels inl-codes-source inl-codes-table inl-dock
inl-dock-body inl-dock-log inl-dock-tab- inl-drift-models inl-drift-remains inl-error inl-export-msg inl-failed inl-file-input
inl-file-menu inl-hint-link inl-hints inl-home inl-ideal-assumed inl-ideal-assumed-diff inl-ideal-lsb inl-ideal-note inl-insp-advanced
inl-insp-clock inl-insp-clock-edit inl-insp-codes inl-insp-drift inl-insp-linearity inl-insp-links inl-insp-pair inl-insp-steps
inl-insp-swap inl-inspector inl-keys inl-keys-open inl-lang inl-levels inl-levels-table inl-link-chip inl-link-codelike inl-link-error
inl-link-unuse inl-log inl-log-menu inl-log-role inl-logs inl-logs-open inl-mem inl-mem-clear inl-mem-forget inl-mem-item inl-mem-usage
inl-menu-close inl-menu-example inl-ov-colour inl-ov-exclusion inl-ov-exclusions inl-ov-fit inl-ov-flags inl-ov-from inl-ov-fullscreen
inl-ov-mode- inl-ov-to inl-ov-used inl-ov-whole inl-ov-zoom-in inl-ov-zoom-out inl-overview inl-overview-canvas inl-overview-tip inl-pair
inl-pair-accept inl-pair-dismiss inl-pair-make inl-pair-swap inl-pair-unpair inl-part inl-part-menu inl-part-sha inl-paste-text
inl-phone-nav inl-pick inl-reason inl-redo inl-run-counts inl-runs inl-runs-list inl-runs-table inl-session-input inl-set- inl-set-codes
inl-settling inl-sheet- inl-shell inl-splitter- inl-stage inl-start inl-start-example inl-start-open inl-start-paste inl-status-line
inl-status-note inl-status-note-detail inl-status-note-more inl-steps-edges inl-steps-off inl-steps-used inl-summary inl-summary-busy
inl-summary-chip inl-summary-drift inl-theory inl-theory-eq inl-theory-link inl-theory-refs inl-title-bar inl-toggle-dock
inl-toggle-left inl-toggle-right inl-toolbar inl-undo inl-undo-label inl-visit-edits inl-visit-exclude inl-visit-merge inl-visit-show
inl-visit-split inl-visit-split-at inl-visits inl-visits-info inl-visits-table inl-wait inl-wait-cancel inl-warn inl-warnings`.split(/\s+/);
