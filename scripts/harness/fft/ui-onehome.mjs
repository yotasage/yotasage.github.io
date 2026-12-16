// Area `onehome` of `npm run ui` (U1c-2c, after the plotter's ui-onehome.mjs; milestones.md U1c "Done when": every
// setting reachable, every setting and metric in one place). The Analyzer at 1440×900 with both panels and the dock
// open and every setup section expanded is walked: each plot view, the Show menu (E1d-1: Export opens a dialog), each dock tab, Paste
// data, and the settings that ask for more fields (Welch, CZT, the windows with a parameter, single-ended, a record that
// needs resampling), each undone after. Every visible control in the shell is listed by test id, element id or
// accessible name with its place (title bar, toolbar, a menu, a setup section, Results, the dock, the status line), and
// every metric shown (the Results rows, the cycles in the coherence line and the status summary, HD2/HD3 in the
// Harmonics table, ENBW in the conditions line and the Window figures). A control or a metric in two places is a
// duplicate: the known ones were XFAIL rows naming their finding (P1 left in U4b-1, P59 and P60 in U4b-2, P2 in U4c-1:
// `KNOWN` is empty now), any other is a FAIL. Then, on a first visit, every listed control is visible at once or after one opening click (a section's
// header, a menu, the dock, Paste data, a plot view), and each field a setting asks for appears when it is chosen. The
// presets are also counted over the Analyzer and the Compare dock tab (P3: U1c-3b gave them one home, the Datasets
// section, when the Examples workspace went). U1c-3a: the Compare dock tab is walked like the others (with a second
// dataset open it holds each row's remove button too, P60). U1c-3b: the Theory (U7: the Theory tab) is walked (opened from the title
// bar); its citations and reference links are the text's, not controls, and are left out. U4b-1 (D35, P1): every
// figure has one row in the results rail (the headline rows are no longer repeated in the full list), and a
// measurement chip is a pointer to its rail row, not a second home: it counts as none when it shows exactly that row's
// value and a click on it opens and flashes that very row (checked on its own); a chip whose value differs from its
// row's, or whose metric has no row in the rail, counts as a second place of the metric, and a metric shown anywhere
// else still counts there. U4b-2 (D36, P59, P60): the cycles M, HD2/HD3, ENBW and removing a dataset left `KNOWN`;
// each is now a plain row that wants it in its chosen home only (HOMES): M in the rail's Cycles row (the f₀ row's
// coherence line and the status summary count as places again as soon as they show any number of cycles), HD2/HD3 in
// the dock's Harmonics table (the rail has no HD row), ENBW in the Window figures (the conditions count as a place when
// they name ENBW), and each dataset's remove button in the Datasets section (the Compare table has none).
// U4c-1 (D37, P2): Snap, Coherent setup… and the Simulation setup link are the coherence home's (Setup: record), and
// the f₀ row's coherence line is a pointer to it: the same words, a click opens Data & Setup and Record and flashes it.
// U4d-1 (D38): the headline strip's tiles replace the five metric chips. A tile is a pointer by D35's rule: it counts
// as no place only when its value equals its home's (the rail row's value, or one part of the row's sub-line for a
// unit or a part such as THD in % or f₀'s level; HD2 and HD3 the Harmonics table's level) and a click on it opens and
// flashes that very home (tilesOpenTheirHomes); any other copy still counts as a place of its metric.
// X2d-2 (D35, notes-X2d-2.md): the automatic choices' chips on the plot (`fft-auto-chip-*`), the Auto marks under their
// Setup fields (`fft-auto-mark-*`) and their menus' Keep, Back to Auto and Show in Setup (`fft-auto-keep|back|show`) are
// pointers to the Setup field the choice is about (its home), each in its one place (autoPointers); they are not
// counted as second homes. The menus' items are kept out of the walk's inventory (opened only by autoPointers).
// E1d-2: the Export dialog (portalled into the shell) is walked with the spectrum view, as its own place "Export dialog";
// each of its controls must be there only, once (`exportDialogHome`).
// R1a: the status note's toggle (`fft-status-note-more`) in its place "Status note" (in the title bar), a HOMES row.
import { check, closeArea, closeExport, idle, note, openArea, openExport, openMenu, pick, waitFor } from './ui-lib.mjs';

const A = 'onehome';
const VIEW = { width: 1440, height: 900 };
export const VIEWS = ['spectrum', 'time', 'harmonics', 'window', 'intnoise'];
// Compare last: the tab left open when the SPICE record is opened at the end, so its table is seen with two datasets
// (U4b-2, P60: none of its rows has a remove button; the Datasets section holds them).
export const DOCK_TABS = ['harmonics', 'spurs', 'window', 'markers', 'compare'];
/** Settings that ask for more fields: [list, value, what it shows]. Each is undone after. */
export const CONDITIONS = [['fft-est', 'welch', 'Welch'], ['fft-est', 'czt', 'CZT'], ['fft-window', 'kaiser', 'Kaiser'], ['fft-window', 'chebyshev', 'Chebyshev'],
  ['fft-window', 'gaussian', 'Gaussian'], ['fft-window', 'tukey', 'Tukey'], ['fft-sig-mode', 'single', 'single-ended']];

/**
 * Known duplicates, each with its finding and the step that fixes it (docs/fft/findings-page.md). `keys` are the
 * inventory's keys of one setting or metric; together they must be in one place.
 */
const KNOWN = [];

/**
 * U4b-2 (D36): duplicates given one home, each a plain row: every key in exactly one place, and that place the one
 * chosen (`home`). `match`: one control per dataset (each its own key), at least one found.
 */
const HOMES = [
  { kind: 'metric', finding: 'P59', name: 'the cycles in the record M: the rail\'s "Cycles in record (M)" row (not the f₀ row\'s coherence line, not the status summary)', keys: ['M-CYCLES'], home: 'Results: full list' },
  { kind: 'metric', finding: 'P59', name: 'HD2 and HD3: the dock\'s Harmonics table (no HD row in the rail)', keys: ['M-HD2'], home: 'Dock: Harmonics table' },
  { kind: 'metric', finding: 'P59', name: 'ENBW: the dock\'s Window figures (not the conditions under Results)', keys: ['ENBW'], home: 'Dock: Window figures' },
  { kind: 'control', finding: 'P60', name: 'removing a dataset: the Datasets section\'s × (none in the Compare dock tab\'s table)', match: /^button "Remove /, home: 'Setup: datasets' },
  // U4c-1 (D37, P2): Snap, Coherent setup… and the Simulation setup link in the coherence home under N; the f₀ row's
  // coherence line is a pointer to it (coherencePointer), not a fourth entry point.
  { kind: 'control', finding: 'P2', name: 'coherence: "Snap to integer cycles", "Coherent setup…" and the Simulation setup link in the coherence home in Record', keys: ['fft-snap', 'fft-open-coherent', 'fft-simsetup-link'], home: 'Setup: record' },
  // U8d-2b (D43): the notes' tools in the plot's view bar, and the Notes list (a home, listed by its test id) under the
  // Markers table in the dock.
  { kind: 'control', finding: 'D43', name: 'the Text tool: the plot’s view bar in the toolbar', keys: ['fft-tool-text'], home: 'Toolbar' },
  { kind: 'control', finding: 'D43', name: 'the Arrow tool: the plot’s view bar in the toolbar', keys: ['fft-tool-arrow'], home: 'Toolbar' },
  { kind: 'control', finding: 'D43', name: 'the Notes list: the dock’s Markers tab, under the markers table', keys: ['fft-notes-list'], home: 'Dock: Markers' },
  // E1e (P4): the results' and the comparison's files are the Export dialog's Data group; each card keeps one link to
  // it, and the settings link and the saved setups are in the Setup panel's head.
  { kind: 'control', finding: 'P4', name: 'the results’ files: the Results card’s one "Export…" link (no CSV, JSON, LaTeX or Markdown button there)', keys: ['fft-results-export'], home: 'Results' },
  { kind: 'control', finding: 'P4', name: 'the comparison’s files: the Compare dock’s one "Export…" link (no CSV or LaTeX button there)', keys: ['fft-compare-export'], home: 'Dock: Compare' },
  { kind: 'control', finding: 'P4', name: 'Copy settings link, a setup’s name and Save setup: the Setup panel’s head', keys: ['fft-copy-link', 'fft-setup-name', 'fft-save-setup'], home: 'Setup' },
  // R1a: the status note's "What is checked" under the title bar, its one place.
  { kind: 'control', finding: 'R1a', name: 'the status note’s "What is checked": the note in the title bar (its own row under it below 1360 px)', keys: ['fft-status-note-more'], home: 'Status note' },
];

/** In the page: every visible control inside the shell as [key, place]; with `active` (U6b-1's keyboard walk) only the
 *  element that has the focus, wherever it is, by the same rule. */
export function controlsInPage(active = false) {
  const PLACES = { 'fft-show-menu-panel': 'Show menu', 'fft-results-list': 'Results list', 'fft-checks': 'Checks',
    'fft-results-pane': 'Results', 'fft-dock': 'Dock', 'fft-toolbar-row': 'Toolbar', 'fft-status-line': 'Status line', 'fft-title-bar': 'Title bar',
    'fft-left-pane': 'Setup', 'fft-stage': 'Plot', 'fft-legend': 'Plot legend', 'fft-compare': 'Dock: Compare', 'fft-cursors-tab': 'Dock: Cursors', 'fft-markers-tab': 'Dock: Markers', 'fft-chips': 'Plot chips', 'fft-strip': 'Headline strip', 'fft-theory': 'Theory', 'fft-export-dialog': 'Export dialog', 'fft-status-note': 'Status note' };
  const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const txt = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const shell = document.querySelector('[data-testid=fft-shell]');
  const out = [];
  for (const e of active ? [document.activeElement].filter((x) => x && x !== document.body) : shell.querySelectorAll('button, input, select, textarea, a[href], [role=button], [role=tab], [role=combobox], [role=switch], [role=checkbox], [role=slider], [role=radio], [data-testid=fft-notes-list]')) {
    if (e.closest('[role=listbox]') || e.type === 'file' || (!active && !vis(e))) continue; // a list's options; the file input is opened by its drop zone
    if (e.closest('[data-testid=fft-theory-content]')) continue; // the Theory text's citations and reference links (U1c-3b)
    let key = e.dataset.testid || e.id || '';
    if (key === 'fft-dataset-name') key += ` "${e.title}"`;
    if (!key) {
      const name = txt(e.getAttribute('aria-label')) || txt(e.labels?.[0]?.textContent) || txt(e.textContent) || e.title || e.placeholder || '';
      if (/^(Smaller|Larger)$/.test(name)) {
        let p = e.parentElement;
        while (p && !p.querySelector('input')) p = p.parentElement;
        key = `${p?.querySelector('input')?.id || '?'} ${name}`;
      } else if (e.tagName === 'A') key = `link ${new URL(e.href).pathname}`;
      else key = `${e.getAttribute('role') || e.tagName.toLowerCase()} "${name.slice(0, 60)}"`;
    }
    let place = 'Page';
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      const id = p.dataset?.testid;
      if (!id) continue;
      if (id.startsWith('fft-setup-section-')) { place = `Setup: ${id.slice(18)}`; break; }
      if (PLACES[id]) { place = PLACES[id]; break; }
    }
    out.push([key, place]);
  }
  return out;
}

/** In the page: every metric shown as [key, place]. */
function metricsInPage() {
  const vis = (e) => e && e.getClientRects().length > 0;
  const q = (s) => document.querySelector(`[data-testid=${s}]`);
  const out = [];
  for (const r of document.querySelectorAll('[data-testid=fft-result-row]')) {
    if (vis(r)) out.push([r.dataset.metric, r.dataset.headline ? 'Results: headline' : 'Results: full list']);
  }
  // U4b-2: the coherence line and the status summary are places of M as soon as they show any number of cycles (the
  // summary's other parts hold N and the window, so its coherence part, the last, is read).
  if (vis(q('fft-coherence-badge')) && /\d/.test(q('fft-coherence-badge').textContent)) out.push(['M-CYCLES', 'Results: f₀ row']);
  const sum = vis(q('fft-status-summary')) ? q('fft-status-summary').textContent : '';
  const sumLast = sum.split('·').pop() ?? '';
  if (/M\s*=\s*\d|\d\s*(cycles|cyc|perioder)\b/.test(sum) || (/coheren|koheren/i.test(sumLast) && /\d/.test(sumLast))) out.push(['M-CYCLES', 'Status line']);
  const harm = q('fft-harmonics-table');
  if (vis(harm) && [...harm.querySelectorAll('tbody tr')].some((tr) => /^H[23]$/.test(tr.cells[0]?.textContent.trim()))) out.push(['M-HD2', 'Dock: Harmonics table']);
  if (vis(q('fft-conditions')) && /ENBW/.test(q('fft-conditions').textContent)) out.push(['ENBW', 'Results: conditions']);
  for (const f of document.querySelectorAll('[data-testid=fft-window-figures] [data-fig]')) if (vis(f)) out.push([f.dataset.fig === 'enbw' ? 'ENBW' : `window ${f.dataset.fig}`, 'Dock: Window figures']);
  // U4d-1 (D38, D35): a tile that shows exactly its home's value points at that home and is no home of its own (that it
  // opens that home is checked by tilesOpenTheirHomes); any other tile is a second place of its metric. Its metric is
  // its home row's (HD2 and HD3: M-HD2, the Harmonics table's); a "—" tile shows no value. A band tile is the Cursors
  // tab's band, not a metric of the inventory.
  const norm = (x) => (x ?? '').replace(/\s+/g, '');
  for (const c of document.querySelectorAll('[data-testid=fft-strip] [data-figure]')) {
    if (!vis(c) || c.dataset.empty) continue;
    const fig = c.dataset.figure;
    if (fig.startsWith('C-')) continue;
    const metric = fig.startsWith('H-') ? 'M-HD2' : fig.split('.')[0];
    const home = c.dataset.home ? document.querySelector(c.dataset.home) : null;
    const valueEl = home?.querySelector('[data-part=value]');
    const parts = (home?.querySelector('[data-part=sub]')?.textContent ?? '').split(/\s·\s|:\s/).map(norm);
    const same = !!valueEl && (c.dataset.match === 'part' ? parts.includes(norm(c.dataset.value)) : norm(valueEl.textContent) === norm(c.dataset.value));
    if (!same) out.push([metric, 'Headline strip']);
  }
  return out;
}

/** Adds a state's [key, place] pairs to `inv` (key → its places, and the most copies of it at once in one place). */
function add(inv, pairs) {
  const here = new Map(); // key → place → copies in this state
  for (const [k, p] of pairs) {
    const e = inv.get(k) ?? { places: new Set(), most: 0 };
    e.places.add(p);
    inv.set(k, e);
    const at = here.get(k) ?? new Map();
    at.set(p, (at.get(p) ?? 0) + 1);
    here.set(k, at);
  }
  for (const [k, at] of here) inv.get(k).most = Math.max(inv.get(k).most, ...at.values());
}
/** How many homes `e` has: its places, plus the extra copies shown at once in one place. */
const homes = (e) => (e ? e.places.size + Math.max(0, e.most - 1) : 0);

const isOpen = (page, sel) => page.evaluate((s) => document.querySelector('[data-testid=fft-shell]').hasAttribute(s), sel);
export async function expandSections(page) {
  for (const b of await page.locator('[data-testid^=fft-setup-toggle-][aria-expanded=false]').all()) await b.click();
}
async function closeMenus(page) {
  await page.keyboard.press('Escape');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid$=-menu-panel]')), 2000);
}
async function undo(page) {
  await page.locator('[data-testid=fft-undo]').click();
  await idle(page);
}

/** U8d-2b: the Markers tab's Notes list is a lazy chunk of its own: waited for up to 5 s once the tab shows. */
const notesListIn = (page, tab) => (tab === 'markers' ? page.waitForSelector('[data-testid=fft-notes-list]', { timeout: 5000 }).catch(() => {}) : null);

/** The state the Export dialog's controls are first seen in (the phone and keyboard walks reach them in theirs). */
export const EXPORT_STATE = 'view spectrum, the Export dialog';
/** E2c-2: the dialog at Report (PDF): the paper choice. */
const REPORT_STATE = 'view spectrum, the Export dialog at Report (PDF)';
const REPORT_READY = '[data-testid=fft-export-report][data-format=report-pdf][data-preview=ready]:not([data-file=""])';
/** Opens the dialog at Report (PDF), and back to PNG before it closes (the toolbar opens it at the format chosen last). */
const openReport = async (p) => { await openExport(p); await p.locator('[data-testid=fft-export-fmt-report-pdf]').click(); await p.waitForSelector(REPORT_READY, { timeout: 60_000 }); };
const closeReport = async (p) => { await p.locator('[data-testid=fft-export-fmt-png]').click(); await closeExport(p); };

/** The walk: the inventory of controls (with the state each was first seen in) and of metrics. */
async function walk(page) {
  const controls = new Map();
  const metrics = new Map();
  const seen = new Map(); // key → the state it was first seen in
  const take = async (state) => {
    const c = await page.evaluate(controlsInPage);
    for (const [k] of c) if (!seen.has(k)) seen.set(k, state);
    add(controls, c);
    add(metrics, await page.evaluate(metricsInPage));
  };
  if (!(await isOpen(page, 'data-dock-open'))) await page.locator('[data-testid=fft-toggle-dock]').click();
  await expandSections(page);
  await page.getByRole('button', { name: 'Paste data', exact: true }).click();
  for (const v of VIEWS) {
    await page.locator(`[data-testid=fft-plot-tab-${v}]`).click();
    await page.waitForTimeout(150);
    await take(`view ${v}`);
    for (const m of v === 'spectrum' ? ['fft-show-menu'] : []) {
      await openMenu(page, m);
      await take(`view ${v}, ${m}`);
      await closeMenus(page);
    }
    // E1d-2: the Export dialog's controls join the inventory (the Default setup, PNG chosen: every field shown).
    if (v === 'spectrum') {
      await openExport(page);
      await take(EXPORT_STATE);
      await closeExport(page);
      await openReport(page);
      await take(REPORT_STATE);
      await closeReport(page);
    }
  }
  await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
  for (const d of DOCK_TABS) {
    await page.locator(`[data-testid=fft-dock-tab-${d}]`).click();
    await waitFor(page, () => page.evaluate((t) => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === t, d), 3000);
    await notesListIn(page, d);
    await take(`dock ${d}`);
  }
  // U7 (D40): the Theory tab, opened from the title bar (a metric's "i" opens the same view).
  await page.locator('[data-testid=fft-ws-tab-theory]').click();
  await page.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 });
  await take('Theory tab');
  await page.keyboard.press('Escape');
  await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-theory]')), 3000);
  for (const [id, value, what] of CONDITIONS) {
    await pick(page, id, value);
    await idle(page);
    await take(`condition ${what}`);
    await undo(page);
  }
  // A record on a non-uniform time grid asks for the resampling method.
  await page.getByRole('button', { name: 'SPICE Var-Step', exact: true }).click();
  await idle(page);
  await take('condition SPICE record');
  await undo(page);
  return { controls, metrics, seen };
}

/**
 * U5a: the inventory of controls (key → the state it was first seen in) at 1440×900, for the phone area: the one
 * `runOneHome` walked in this run, else a walk of its own.
 */
let walked = null;
export async function deskInventory(browser, base) {
  if (walked) return walked;
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  try {
    walked = (await walk(page)).seen;
  } finally {
    await closeArea(A, context, page);
  }
  return walked;
}

/**
 * X2d-2 (D35): the automatic choices' pointers and their places: the chips and the Setup marks as the page shows them,
 * then the window chip's menu, the estimator mark's menu and, with a window of the visitor's own, the window mark's
 * menu (Back to Auto); the window put back by Undo. Key -> its places.
 */
async function autoPointers(page) {
  const at = new Map();
  const take = async () => {
    for (const [k, p] of await page.evaluate(controlsInPage)) if (k.startsWith('fft-auto-')) (at.get(k) ?? at.set(k, new Set()).get(k)).add(p);
  };
  const menuOf = async (sel, menu) => {
    await page.locator(sel).click();
    await page.locator(menu).waitFor({ timeout: 5000 });
    await take();
    await page.keyboard.press('Escape');
    await waitFor(page, () => page.evaluate((m) => !document.querySelector(m), menu), 2000);
  };
  await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
  if (!(await isOpen(page, 'data-left-open'))) await page.locator('[data-testid=fft-toggle-left]').click();
  await expandSections(page);
  await page.locator('[data-testid=fft-auto-mark-window]').waitFor({ timeout: 10_000 });
  await take();
  await menuOf('[data-testid=fft-auto-chip-window]', '[data-testid=fft-auto-menu][data-id=window]');
  await menuOf('[data-testid=fft-auto-mark-estimator]', '[data-testid=fft-auto-mark-menu][data-id=estimator]');
  await pick(page, 'fft-window', 'hann');
  await idle(page);
  await menuOf('[data-testid=fft-auto-mark-window][data-state=own]', '[data-testid=fft-auto-mark-menu][data-id=window]');
  await undo(page);
  return at;
}

/** On a first visit: each control the walk found visible at once, or after one opening click; a setting's fields when it is chosen. */
async function reach(page, controls, seen) {
  const keysNow = async () => new Set((await page.evaluate(controlsInPage)).map(([k]) => k));
  const want = new Set(controls.keys());
  const how = new Map();
  for (const k of await keysNow()) if (want.has(k)) how.set(k, 'at once');
  const openers = [];
  for (const id of await page.evaluate(() => [...document.querySelectorAll('[data-testid^=fft-setup-toggle-][aria-expanded=false]')].map((b) => b.dataset.testid))) {
    openers.push([id, (p) => p.locator(`[data-testid=${id}]`).click(), (p) => p.locator(`[data-testid=${id}]`).click()]);
  }
  openers.push(['fft-show-menu', (p) => openMenu(p, 'fft-show-menu'), closeMenus]);
  // E1d-2: the Export dialog's controls, one click on Export… away.
  openers.push(['fft-export-open', openExport, closeExport]);
  openers.push(['fft-export-fmt-report-pdf', openReport, closeReport]);
  openers.push(['fft-toggle-dock', (p) => p.locator('[data-testid=fft-toggle-dock]').click(), (p) => p.locator('[data-testid=fft-toggle-dock]').click()]);
  // The closed dock's tabs on the status line open it at their tab (U1c-3a: Compare's toggle and exports).
  for (const d of DOCK_TABS) openers.push([`fft-status-tab-${d}`, (p) => p.locator(`[data-testid=fft-status-tab-${d}]`).click(), (p) => p.locator('[data-testid=fft-toggle-dock]').click()]);
  // Paste data sits in Datasets: open that section first if it is closed (its header is then the opening click).
  openers.push(['Paste data', async (p) => { await expandSections(p); await p.getByRole('button', { name: 'Paste data', exact: true }).click(); }, (p) => p.getByRole('button', { name: 'Paste data', exact: true }).click()]);
  // U7: the Theory view's own controls, from the title bar's Theory tab, left by the Analyzer tab.
  openers.push(['fft-ws-tab-theory', async (p) => { await p.locator('[data-testid=fft-ws-tab-theory]').click(); await p.waitForSelector('[data-testid=fft-theory-content]', { timeout: 15_000 }); },
    (p) => p.locator('[data-testid=fft-ws-tab-analyzer]').click()]);
  for (const v of VIEWS.slice(1)) openers.push([`fft-plot-tab-${v}`, (p) => p.locator(`[data-testid=fft-plot-tab-${v}]`).click(), (p) => p.locator('[data-testid=fft-plot-tab-spectrum]').click()]);
  for (const [name, open, close] of openers) {
    await open(page);
    await page.waitForTimeout(150);
    if (name === 'fft-status-tab-markers') await notesListIn(page, 'markers');
    for (const k of await keysNow()) if (want.has(k) && !how.has(k)) how.set(k, name);
    await close(page);
  }
  // A setting's own fields: they appear when it is chosen (no click more).
  await expandSections(page);
  for (const [id, value, what] of CONDITIONS) {
    await pick(page, id, value);
    await idle(page);
    for (const k of await keysNow()) if (want.has(k) && !how.has(k)) how.set(k, `choosing ${what}`);
    await undo(page);
  }
  await page.getByRole('button', { name: 'SPICE Var-Step', exact: true }).click();
  await idle(page);
  for (const k of await keysNow()) if (want.has(k) && !how.has(k)) how.set(k, 'opening a non-uniform record');
  // The Paste data box and the second dataset's own buttons are reached by their own clicks above; the dataset list's
  // entries follow the files open.
  const missing = [...want].filter((k) => !how.has(k) && !/^fft-dataset-name |^input "Show .* on the plot"$|^button "Remove /.test(k));
  return { how, missing };
}

/**
 * U4d-1 (D38, D35): each tile of the headline strip (the default ADC preset's six) opens the results rail at its own
 * row and flashes it (the Results pane closed first, so the tile has to open it), with the tile's value exactly that
 * row's.
 */
async function tilesOpenTheirHomes(page) {
  await page.locator('[data-testid=fft-plot-tab-spectrum]').click();
  await idle(page);
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-strip] button[data-figure]')].map((c) => c.dataset.figure));
  const bad = [];
  for (const id of ids) {
    if (await isOpen(page, 'data-right-open')) await page.locator('[data-testid=fft-toggle-right]').click();
    await page.locator(`[data-testid=fft-strip] button[data-figure="${id}"]`).click();
    const got = await waitFor(page, () => page.evaluate(() => {
      const r = document.querySelector('[data-testid=fft-results-list] [data-testid=fft-result-row][data-flash]');
      return r ? r.dataset.metric : null;
    }), 3000);
    const same = await page.evaluate((m) => {
      const norm = (x) => (x ?? '').replace(/\s+/g, '');
      const c = document.querySelector(`[data-testid=fft-strip] button[data-figure="${m}"]`);
      const v = document.querySelector(`[data-testid=fft-results-list] [data-testid=fft-result-row][data-metric="${m}"] [data-part=value]`);
      return !!c && !!v && c.dataset.match === 'value' && norm(c.dataset.value) === norm(v.textContent);
    }, id);
    if (got !== id || !same) bad.push(`${id}: flashed ${got ?? 'nothing'}, same value ${same}`);
    await waitFor(page, () => page.evaluate(() => !document.querySelector('[data-testid=fft-results-list] [data-flash]')), 3000);
  }
  return { ids, bad };
}

/**
 * U4c-1 (D37, P2): the f₀ row's coherence line points at the coherence home: it says exactly the home's state, and a
 * click (with Data & Setup closed and the Record section collapsed first) opens both and flashes the home.
 */
async function coherencePointer(page) {
  const text = (id) => page.locator(`[data-testid=${id}]`).textContent().then((x) => (x ?? '').trim());
  if (await page.locator('[data-testid=fft-setup-toggle-record][aria-expanded=true]').count()) await page.locator('[data-testid=fft-setup-toggle-record]').click();
  if (await isOpen(page, 'data-left-open')) await page.locator('[data-testid=fft-toggle-left]').click();
  await page.waitForTimeout(150);
  const badge = await text('fft-coherence-badge');
  await page.locator('[data-testid=fft-coherence-badge]').click();
  const flashed = await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-coherence][data-flash]')), 3000);
  const left = await isOpen(page, 'data-left-open');
  const home = await text('fft-coherence-state');
  return { ok: !!flashed && left && badge !== '' && badge === home, detail: `line "${badge}", home "${home}", Setup open ${left}, home flashed ${!!flashed}` };
}

export async function runOneHome(browser, base) {
  // 1. The inventory.
  let { context, page } = await openArea(browser, base, A, { viewport: VIEW });
  let inv;
  try {
    inv = await walk(page);
    walked = inv.seen;
    const tiles = await tilesOpenTheirHomes(page);
    check(A, `each tile of the headline strip points at its own row in the results rail: the same value, and a click opens and flashes that row (${tiles.ids.length} tiles of the ADC preset; D38, D35, P1)`,
      tiles.ids.join(' ') === 'M-SNR M-SNDR M-ENOB M-SFDR M-THD M-FUND' && tiles.bad.length === 0, tiles.bad.join('; ') || tiles.ids.join(' '));
    const ptr = await coherencePointer(page);
    check(A, 'the f₀ row\'s coherence line points at the coherence home: the same words, and a click opens Data & Setup and Record and flashes the home (D37, P2)', ptr.ok, ptr.detail);
    // X2d-2 (D35): the automatic choices' pointers, each in its one place.
    const at = await autoPointers(page);
    const where = (re) => [...at].filter(([k]) => re.test(k)).map(([k, p]) => `${k} in ${[...p].join(' and ')}`);
    const only = (k, places) => !!at.get(k) && [...at.get(k)].sort().join('|') === [...places].sort().join('|');
    const marks = { window: 'Setup: window', estimator: 'Setup: estimator', fs: 'Setup: record', n: 'Setup: record' };
    const chipKeys = [...at.keys()].filter((k) => k.startsWith('fft-auto-chip-'));
    check(A, 'pointers (D35): the automatic choices\' chips are on the plot only, and the Auto marks under the window, the estimator, fs and N each in its own Setup section; both point at the Setup field, the choice\'s home',
      chipKeys.length > 0 && chipKeys.every((k) => only(k, ['Plot'])) && Object.entries(marks).every(([id, p]) => only(`fft-auto-mark-${id}`, [p])), where(/^fft-auto-(chip|mark)-/).join('; ') || 'none found');
    check(A, 'pointers (D35): Keep, Back to Auto and Show in Setup in the chip\'s menu (Plot) and the marks\' menus (their section) act on the field they name, so they are no second home: Keep in both, Back to Auto in a mark\'s menu, Show in Setup on the plot only',
      only('fft-auto-keep', ['Plot', 'Setup: estimator']) && only('fft-auto-back', ['Setup: window']) && only('fft-auto-show', ['Plot']), where(/^fft-auto-(keep|back|show)$/).join('; ') || 'none found');
  } finally {
    await closeArea(A, context, page);
  }
  const { controls, metrics, seen } = inv;
  const places = (m) => [...m.values()].reduce((a, e) => { for (const p of e.places) a[p] = (a[p] ?? 0) + 1; return a; }, {});
  note(A, 'controls listed by place', Object.entries(places(controls)).map(([p, n]) => `${p} ${n}`).join(', ') + ` (${controls.size} controls)`);
  note(A, 'metrics listed by place', Object.entries(places(metrics)).map(([p, n]) => `${p} ${n}`).join(', ') + ` (${metrics.size} metrics)`);

  const known = new Set();
  // X2d-2 (D35): the automatic choices' chips and marks are pointers (checked above), not homes.
  for (const k of controls.keys()) if (/^fft-auto-(chip|mark|more|phone)/.test(k)) known.add(`control ${k}`);
  for (const g of KNOWN) {
    const inv2 = g.kind === 'control' ? controls : metrics;
    // `match`: one control per dataset (each its own key), each to be in one place.
    const keys = g.match ? [...inv2.keys()].filter((k) => g.match.test(k)) : g.keys;
    const where = keys.flatMap((k) => (inv2.get(k) ? [...inv2.get(k).places].map((p) => `${k} in ${p}${inv2.get(k).most > 1 ? ` ×${inv2.get(k).most}` : ''}`) : []));
    keys.forEach((k) => known.add(`${g.kind} ${k}`));
    const ok = g.match ? keys.length > 0 && keys.every((k) => homes(inv2.get(k)) === 1) : keys.reduce((n, k) => n + homes(inv2.get(k)), 0) === 1;
    check(A, `one place: ${g.name}`, ok, where.join('; ') || 'not found', g.finding);
  }
  for (const g of HOMES) {
    const inv2 = g.kind === 'control' ? controls : metrics;
    const keys = g.match ? [...inv2.keys()].filter((k) => g.match.test(k)) : g.keys;
    const where = keys.flatMap((k) => (inv2.get(k) ? [...inv2.get(k).places].map((p) => `${k} in ${p}${inv2.get(k).most > 1 ? ` ×${inv2.get(k).most}` : ''}`) : []));
    keys.forEach((k) => known.add(`${g.kind} ${k}`));
    const ok = keys.length > 0 && keys.every((k) => homes(inv2.get(k)) === 1 && inv2.get(k).places.has(g.home));
    check(A, `one place (${g.finding}${g.finding === 'D43' || g.finding === 'P4' ? '' : g.finding === 'P2' ? ', D37' : ', D36'}): ${g.name}`, ok, where.join('; ') || 'not found');
  }
  // E1d-2: the Export dialog's controls, each in the dialog only and once.
  const dlg = [...seen].filter(([, st]) => st === EXPORT_STATE).map(([k]) => k);
  const elsewhere = dlg.filter((k) => homes(controls.get(k)) !== 1 || !controls.get(k).places.has('Export dialog'));
  check(A, `one place (E1d-2): each of the Export dialog's controls is in the dialog only, once (${dlg.length} controls: the name, the six formats, the setup's fields, the caption switch and Copy, Copy PNG, Download, close)`,
    dlg.length >= 14 && elsewhere.length === 0 && ['fft-export-name', 'fft-export-caption', 'fft-export-caption-copy', 'fft-export-download'].every((k) => dlg.includes(k)),
    elsewhere.length ? elsewhere.map((k) => `${k} in ${[...controls.get(k).places].join(' and ')}${controls.get(k).most > 1 ? ` ×${controls.get(k).most}` : ''}`).join('; ') : dlg.join(', '));
  // E2c-2: the report's paper, in the dialog only and once.
  const paper = ['fft-export-paper-a4', 'fft-export-paper-letter'];
  const paperAt = paper.map((k) => (controls.get(k) ? `${k} in ${[...controls.get(k).places].join(' and ')}${controls.get(k).most > 1 ? ` ×${controls.get(k).most}` : ''} (first seen in ${seen.get(k)})` : `${k} not found`));
  check(A, "one place (E2c-2): the report's paper (A4, Letter) is in the Export dialog only, once, shown with Report (PDF)",
    paper.every((k) => controls.get(k) && homes(controls.get(k)) === 1 && controls.get(k).places.has('Export dialog') && seen.get(k) === REPORT_STATE), paperAt.join('; '));
  const twice = (m, kind) => [...m].filter(([k, e]) => !known.has(`${kind} ${k}`) && homes(e) > 1).map(([k, e]) => `${k} in ${[...e.places].join(' and ')}${e.most > 1 ? ` (×${e.most} at once)` : ''}`);
  const tc = twice(controls, 'control');
  check(A, `every other control in one place (${controls.size} listed over the views, menus, dock tabs and settings)`, tc.length === 0, tc.join('; ') || 'none twice');
  const tm = twice(metrics, 'metric');
  check(A, `every other metric in one place (${metrics.size} listed)`, tm.length === 0, tm.join('; ') || 'none twice');

  // 2. Every control reachable on a first visit.
  ({ context, page } = await openArea(browser, base, A, { viewport: VIEW }));
  try {
    const { how, missing } = await reach(page, controls, seen);
    const by = {};
    for (const v of how.values()) by[v] = (by[v] ?? 0) + 1;
    check(A, 'every setting reachable on a first visit: visible at once or after one opening click (a section, a menu, the dock, Paste data, a view)',
      missing.length === 0, missing.length ? `not reached: ${missing.map((k) => `${k} (seen in ${seen.get(k)})`).join('; ')}` : Object.entries(by).map(([w, n]) => `${w} ${n}`).join(', '));

    // 3. The presets (P3): U1c-3a took Compare's "+" chips away and U1c-3b the Examples workspace, so the Datasets section
    // is their one home; the Compare dock tab is counted too (its rows name the open datasets, not the presets).
    const label = 'SPICE Var-Step';
    // The Compare dock tab is counted inside the dock only (the Datasets section stays beside it).
    let scope = 'body';
    const count = async () => page.evaluate(([l, sc]) => [...document.querySelector(sc).querySelectorAll('button, [role=button]')].filter((b) => b.getClientRects().length && b.textContent.replace(/^\+\s*/, '').includes(l)).length, [label, scope]);
    let n = 0;
    const where = [];
    for (const ws of ['Analyzer', 'Compare dock tab']) {
      if (ws === 'Compare dock tab') await page.locator('[data-testid=fft-status-tab-compare], [data-testid=fft-dock-tab-compare]:visible').first().click();
      await page.waitForTimeout(400);
      if (ws === 'Analyzer') await expandSections(page);
      scope = ws === 'Compare dock tab' ? '[data-testid=fft-dock]' : 'body';
      const c = ws === 'Compare dock tab' ? await count() : await waitFor(page, count, 5000);
      if (c) where.push(`${ws} ×${c}`);
      n += c || 0;
    }
    // U7 (D40): the title bar's tabs are Analyzer and Theory only (no Examples or Compare workspace).
    const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-title-bar] [role=tab]')].map((b) => b.dataset.testid).join(','));
    check(A, `one place: the example records (${label} as the sample), the Datasets section; the title bar's tabs are Analyzer and Theory only`, n === 1 && tabs === 'fft-ws-tab-analyzer,fft-ws-tab-theory',
      `${where.join(', ')}; title bar tabs ${tabs || 'none'}`);
  } finally {
    await closeArea(A, context, page);
  }
}
