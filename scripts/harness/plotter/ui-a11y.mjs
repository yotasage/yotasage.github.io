// npm run ui, areas "a11y" and "axe" (U6a, ux.md §11, D31). `axe`: axe-core (harness only, MPL-2.0, never served)
// scans the page in the matrix states — empty, example, a canvas item in the Inspector, the dock open, a toolbar menu
// open, the export dialog, the shortcut sheet, a phone with the Data sheet open — in Light and Dark, and the example
// and the dock once in Norwegian: no serious or critical violation; moderate and minor ones are NOTEs by rule id.
// `a11y`: keyboard only. The tab order runs toolbar → Data & Layers → canvas → Inspector → dock → status line, every
// stop shows a visible focus outline; one action per toolbar group and each overflow menu works by keys alone; with
// the canvas focused Tab cycles its items (cursors, markers, annotations, spans) and Enter opens the Inspector on the
// one reached; arrow keys move a selected cursor (not undoable, D3) and a selected marker (one undo entry per burst);
// Escape clears the selection; the canvas names the figure and its traces with their ranges; the polite live region
// follows cursor moves at most once a second.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, note, section } from './lib.mjs';
import { CANVAS, activeTool, closeArea, hover, openArea, readState, settle, waitFor } from './ui-lib.mjs';

const require = createRequire(import.meta.url);
const AXE_SRC = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SHELL = '[data-testid=plotter-shell]';

const jsClick = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);

/** axe-core on the whole document (page.evaluate, so the page's CSP and the L1 request check never see it). */
async function axeScan(page) {
  await page.evaluate(AXE_SRC);
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    // Contrast failures by colour pair (the token to change) with one element each; others by their first three nodes.
    const pairs = (v) => [...new Map(v.nodes.map((n) => {
      const d = n.any[0]?.data ?? {};
      const k = `${d.fgColor} on ${d.bgColor} ${d.contrastRatio}:1`;
      return [k, `${k} (${n.target.join(' ').slice(-50)})`];
    })).values()];
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, where: v.id === 'color-contrast' ? pairs(v) : v.nodes.slice(0, 3).map((n) => n.target.join(' ') + (n.failureSummary ? ' — ' + n.failureSummary.split('\n').slice(1, 2).join('').trim().slice(0, 140) : '')) }));
  });
}

/** name → how the state is reached (after the page opened; `phone` states open at 390×844). */
const STATES = {
  empty: async (page) => {
    await jsClick(page, '[data-testid=sidebar-tab-data]');
    await page.waitForSelector('[data-testid=plotter-data-panel]', { state: 'attached', timeout: 5000 });
    const before = await readState(page);
    await page.evaluate(() => document.querySelectorAll('[data-testid=plotter-data-panel] button[aria-label^="Remove "]').forEach((b) => b.click()));
    if (!(await settle(page, before, (s) => s.traces.length === 0)).ok) throw new Error('traces left after Remove run');
  },
  example: async () => {},
  item: async (page) => {
    // Cursor A selected from the keyboard (the canvas's Tab cycle), its settings in the Inspector.
    if ((await page.locator('[data-testid=plotter-toggle-ab]').getAttribute('aria-pressed')) !== 'true') await jsClick(page, '[data-testid=plotter-toggle-ab]');
    await page.focus(CANVAS);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid=plotter-right-inspector]', { state: 'attached', timeout: 5000 });
  },
  dock: async (page) => {
    if (!(await jsClick(page, '[data-testid=plotter-status-tab-measurements]'))) throw new Error('no dock tab');
    await page.waitForSelector(`${SHELL}[data-dock-open]`, { state: 'attached', timeout: 5000 });
    await page.waitForTimeout(400);
  },
  menu: async (page) => {
    await page.locator('[data-testid=plotter-tb-file-more]').first().click();
    await page.waitForSelector('[role=menu]', { timeout: 3000 });
  },
  dialog: async (page) => {
    if (!(await jsClick(page, '[data-testid=plotter-open-export]'))) throw new Error('no export button');
    await page.waitForSelector('[data-testid=plotter-export-modal]', { timeout: 5000 });
  },
  shortcuts: async (page) => {
    await jsClick(page, '[data-testid=plotter-open-shortcuts]');
    await page.waitForSelector('[role=dialog]', { timeout: 5000 });
  },
  phone: async (page) => {
    await jsClick(page, '[data-testid=plotter-toggle-left-drawer]');
    await waitFor(page, () => page.evaluate(() => (document.querySelector('[data-testid=plotter-shell]')?.dataset.sheet ? true : null)), 3000);
    await page.waitForTimeout(300);
  },
};

/** One fresh page per (state, theme, language): scanned once the state is reached. */
async function scan(browser, base, state, theme, lang) {
  const area = `axe ${state} ${theme}${lang === 'nb' ? ' nb' : ''}`;
  const phone = state === 'phone';
  const { context, page } = await openArea(browser, base, 'axe', {
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    mobile: phone,
    prepare: async (p) => p.evaluate(([th, lg]) => { localStorage.setItem('site.theme', th); localStorage.setItem('site.lang', lg); }, [theme, lang]),
  });
  try {
    await STATES[state](page);
    await page.waitForTimeout(200);
    const v = await axeScan(page);
    const bad = v.filter((x) => x.impact === 'serious' || x.impact === 'critical');
    const soft = v.filter((x) => !bad.includes(x));
    expect(`${area}: no serious or critical axe violation`, bad.map((x) => `${x.impact} ${x.id} ×${x.n}: ${x.where.join(' | ')}`), `${v.length} violations in all`);
    if (soft.length) note(`${area}: moderate/minor`, soft.map((x) => `${x.id} ×${x.n} (${x.impact})`).join(', '));
  } finally {
    await closeArea('axe', context, page);
  }
}

export async function runAxe(browser, base) {
  section('axe');
  for (const theme of ['light', 'dark']) {
    for (const state of Object.keys(STATES)) await scan(browser, base, state, theme, 'en');
  }
  for (const state of ['example', 'dock']) await scan(browser, base, state, 'light', 'nb');
}

// --- keyboard only ------------------------------------------------------------------------------------------------

const REGIONS = [
  ['toolbar', '[data-testid=plotter-toolbar-row]'], ['left', '#plotter-left-pane'], ['canvas', '[data-testid=plotter-canvas]'],
  ['stage', '[data-testid=plotter-canvas-stage]'], ['right', '#plotter-right-pane'], ['dock', '#plotter-dock'],
  ['status', '[data-testid=plotter-status-line]'], ['title', '[data-testid=plotter-title-bar]'],
];
/** The focused element: its region, a short name, and whether a focus indicator is drawn (outline or ring). */
const focusInfo = (page) => page.evaluate((regions) => {
  const el = document.activeElement;
  if (!el || el === document.body) return { region: 'body', name: 'body', visible: false };
  const region = regions.find(([, sel]) => el.closest(sel))?.[0] ?? 'other';
  const cs = getComputedStyle(el);
  const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1;
  const ring = cs.boxShadow && cs.boxShadow !== 'none';
  const name = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.id || `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0].slice(0, 30) : ''}`;
  return { region, name, visible: outline || !!ring };
}, REGIONS);
const pressKey = async (page, key, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };
const activeTestId = (page) => page.evaluate(() => document.activeElement?.closest('[data-testid]')?.getAttribute('data-testid') ?? null);
const isOpen = (page, sel) => page.evaluate((s) => !!document.querySelector(s), sel);

/** The tab order from the top of the page until it wraps, collapsed to regions, with every stop's focus indicator. */
async function tabOrder(page, want, tag) {
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  const stops = [];
  for (let i = 0; i < 400; i++) {
    await page.keyboard.press('Tab');
    const f = await focusInfo(page);
    if (stops.some((x) => x.region === 'canvas') && (f.region === 'title' || f.region === 'body')) break; // wrapped
    stops.push(f);
  }
  const order = [];
  for (const f of stops) if (f.region !== 'stage' && order.at(-1) !== f.region) order.push(f.region);
  const seen = order.filter((r) => want.includes(r));
  const hidden = stops.filter((f) => !f.visible).map((f) => `${f.region}:${f.name}`);
  expect(`tab order (${tag}): ${want.join(' → ')}, each once`, JSON.stringify(seen) === JSON.stringify(want) ? [] : [`order ${order.join(' → ')}`], `${stops.length} stops`);
  expect(`every tab stop shows a focus outline or ring (${tag})`, [...new Set(hidden)].slice(0, 12), `${stops.filter((f) => f.visible).length} of ${stops.length} stops`);
}

/** A toolbar menu opened by Enter on its button; ArrowDown to `item`; Enter. */
async function menuChoose(page, button, item) {
  await page.focus(`[data-testid=${button}]`);
  await page.keyboard.press('Enter');
  if (!(await waitFor(page, () => isOpen(page, '[role=menu]'), 2000))) return `${button}: no menu on Enter`;
  for (let i = 0; i < 20 && (await activeTestId(page)) !== item; i++) await page.keyboard.press('ArrowDown');
  if ((await activeTestId(page)) !== item) return `${button}: ArrowDown never reached ${item}`;
  await page.keyboard.press('Enter');
  return '';
}

/** A dialog opened from the keyboard: focus inside, Tab kept inside, Escape closes, focus back on `back`. */
async function dialogKeys(page, sel, back) {
  if (!(await waitFor(page, () => isOpen(page, sel), 3000))) return [`${sel} did not open`];
  await page.waitForTimeout(100);
  const out = [];
  const inside = () => page.evaluate((s) => !!document.querySelector(s)?.contains(document.activeElement), sel);
  if (!(await inside())) out.push(`${sel}: focus not inside on open`);
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab');
    if (!(await inside())) { out.push(`${sel}: Tab left the dialog after ${i + 1} presses`); break; }
  }
  await page.keyboard.press('Escape');
  if (!(await waitFor(page, async () => !(await isOpen(page, sel)), 2000))) out.push(`${sel}: Escape did not close it`);
  const at = await activeTestId(page);
  if (back && at !== back) out.push(`${sel}: focus back on ${at}, not ${back}`);
  return out;
}

async function toolbarKeys(page) {
  const out = [];
  let st = await readState(page);
  // View: Stacked by Space.
  await page.focus('[data-testid=plotter-toggle-stacked]');
  await page.keyboard.press('Space');
  let r = await settle(page, st, (s) => s.figure.subplotMode !== st.figure.subplotMode);
  if (!r.ok) out.push('View: Space on Stacked changed nothing');
  await page.keyboard.press('Space');
  st = (await settle(page, r.state, (s) => s.figure.subplotMode === st.figure.subplotMode)).state ?? st;
  // Tools: Enter on Box zoom.
  await page.focus('[data-testid=plotter-tool-zoom]');
  await page.keyboard.press('Enter');
  if ((await activeTool(page)) !== 'zoom') out.push(`Tools: Enter on Box zoom left ${await activeTool(page)}`);
  await page.focus('[data-testid=plotter-tool-cursors]');
  await page.keyboard.press('Enter');
  // Cursors and grid: Space on Grid.
  await page.focus('[data-testid=plotter-toggle-grid]');
  await page.keyboard.press('Space');
  r = await settle(page, st, (s) => s.figure.showGrid !== st.figure.showGrid);
  if (!r.ok) out.push('Cursors: Space on Grid changed nothing');
  else st = r.state;
  // Scale menu: Log X by the menu keys, then back.
  out.push(await menuChoose(page, 'plotter-tb-scale-menu', 'plotter-log-x'));
  r = await settle(page, st, (s) => s.figure.xScale !== st.figure.xScale);
  if (!r.ok) out.push('Scale menu: Log X changed nothing');
  else { out.push(await menuChoose(page, 'plotter-tb-scale-menu', 'plotter-log-x')); st = (await settle(page, r.state, (s) => s.figure.xScale === st.figure.xScale)).state ?? st; }
  // File menu: the data table, a dialog with its focus kept inside and given back.
  out.push(await menuChoose(page, 'plotter-tb-file-more', 'plotter-tb-data-table'));
  out.push(...(await dialogKeys(page, '[data-testid=plotter-data-table-modal]', 'plotter-tb-file-more')));
  // More menu: the command palette.
  out.push(await menuChoose(page, 'plotter-tb-more', 'plotter-open-palette'));
  out.push(...(await dialogKeys(page, '[data-testid=plotter-command-palette]', 'plotter-tb-more')));
  // Help: the shortcut sheet by Enter on its button.
  await page.focus('[data-testid=plotter-open-shortcuts]');
  await page.keyboard.press('Enter');
  out.push(...(await dialogKeys(page, '[data-testid=plotter-shortcuts-modal]', 'plotter-open-shortcuts')));
  // Export by its button: the export dialog.
  await page.focus('[data-testid=plotter-open-export]');
  await page.keyboard.press('Enter');
  out.push(...(await dialogKeys(page, '[data-testid=plotter-export-modal]', 'plotter-open-export')));
  // The plotter's own select by keys: the legend's position in the Inspector's Figure.
  const legend = (f) => `${f.legendPos}/${f.showLegend}`;
  const before = legend(st.figure);
  await page.focus('[data-testid=plotter-legend-position]');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  r = await settle(page, st, (s) => legend(s.figure) !== before);
  if (!r.ok) out.push('PlSelect: ArrowDown, ArrowDown, Enter on the legend position changed nothing');
  expect('every toolbar group and overflow menu works by keys alone (View, Tools, Cursors, Scale, File, More, Help, Export, a select); dialogs keep the focus and give it back', out.filter(Boolean), 'Stacked, Box zoom, Grid, Log X twice, Data table, Command palette, Shortcuts, Export, legend position');
}

async function canvasKeys(page) {
  // A and B on, then the canvas by focus: Tab walks its items, Enter opens the Inspector on the one reached.
  let st = await readState(page);
  if (!st.cursors?.enabled) {
    await page.focus('[data-testid=plotter-toggle-ab]');
    await page.keyboard.press('Space');
    st = (await settle(page, st, (s) => s.cursors?.enabled)).state ?? st;
  }
  const summary = await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=plotter-canvas-summary]')?.textContent || null), 3000);
  const names = (st.traces ?? []).filter((tr) => tr.visible).map((tr) => tr.label);
  const label = await page.getAttribute(CANVAS, 'aria-label');
  const desc = await page.evaluate(() => { const c = document.querySelector('[data-testid=plotter-canvas]'); return document.getElementById(c?.getAttribute('aria-describedby') ?? '')?.textContent ?? ''; });
  expect('the canvas has a name and a description: its traces with their X and Y ranges and how the keys work', [
    label ? '' : 'no aria-label',
    summary && desc === summary ? '' : 'aria-describedby does not point at the summary',
    ...names.filter((n) => !String(summary).includes(n)).map((n) => `trace ${n} not in the summary`),
    /X from .+ to .+/.test(String(summary)) && /Y from .+ to .+/.test(String(summary)) ? '' : 'no X / Y ranges',
    /Tab moves through the \d+ items/.test(String(summary)) ? '' : 'no key help',
  ], `"${label}"; "${String(summary).slice(0, 110)}…"`);

  // The live region: a recorder of its changes (time and text).
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid=plotter-canvas-live]');
    window.__live = [];
    new MutationObserver(() => window.__live.push({ t: performance.now(), text: el.textContent })).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await page.focus(CANVAS);
  await page.keyboard.press('Tab');
  const first = await waitFor(page, () => isOpen(page, '[data-testid=plotter-floating-selection-bar]'), 2000);
  await page.keyboard.press('Tab');
  const stay = (await activeTestId(page)) === 'plotter-canvas';
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  const insp = await waitFor(page, () => page.evaluate(() => {
    const r = document.querySelector('[data-testid=plotter-right-inspector]');
    return r?.dataset.target === 'cursor' && r.contains(document.activeElement) ? r.dataset.target : null;
  }), 4000);
  expect('Tab on the focused canvas selects its first item and the next (the focus stays), Enter opens the Inspector on it with the focus', [
    first ? '' : 'no selection after Tab', stay ? '' : 'the focus left the canvas on the second Tab', insp ? '' : 'the Inspector did not take the focus on a cursor',
  ], `Inspector on ${insp || '—'}`);

  // Arrow keys move cursor A (not undoable, D3): one step, then ten with Shift.
  await page.focus(CANVAS);
  st = await readState(page);
  const a0 = st.cursors.a;
  await page.keyboard.press('ArrowRight');
  let r = await settle(page, st, (s) => s.cursors.a !== a0);
  const a1 = r.state?.cursors.a;
  await page.keyboard.press('Shift+ArrowRight');
  r = await settle(page, r.state ?? st, (s) => s.cursors.a !== a1);
  const a2 = r.state?.cursors.a;
  const ratio = (a2 - a1) / (a1 - a0);
  expect('ArrowRight moves the selected cursor A one pixel step, Shift+ArrowRight ten', [
    a1 > a0 ? '' : `A ${a0} → ${a1}`, Math.abs(ratio - 10) < 0.5 ? '' : `Shift step ${ratio.toFixed(2)}× the step`,
  ], `A ${a0.toPrecision(5)} → ${a1?.toPrecision(5)} → ${a2?.toPrecision(5)}`);

  // Live region: 15 cursor steps in 0.75 s, then 1.5 s quiet: it changes, at most once per second, and ends on A's value.
  await page.evaluate(() => { window.__live.length = 0; });
  const tStart = await page.evaluate(() => performance.now());
  for (let i = 0; i < 15; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(50); }
  await page.waitForTimeout(1500);
  const live = await page.evaluate(() => window.__live);
  const gaps = live.slice(1).map((x, i) => x.t - live[i].t);
  const lastText = live.at(-1)?.text ?? '';
  expect('the live region announces the cursor while it moves, at most once per second, and ends on its value', [
    live.length >= 1 ? '' : 'no change',
    gaps.every((g) => g >= 950) ? '' : `gaps ${gaps.map((g) => g.toFixed(0)).join(', ')} ms`,
    /Cursor A at /.test(lastText) && /ΔX/.test(lastText) ? '' : `text "${lastText}"`,
  ], `${live.length} changes in ${(((live.at(-1)?.t ?? tStart) - tStart) / 1000).toFixed(1)} s: "${lastText}"`);

  // A marker (M over the plot) moved by a held ArrowUp is one undo entry; Ctrl+Z puts it back.
  st = await readState(page);
  await hover(page, 0.45, 0.4);
  await page.keyboard.press('m');
  r = await settle(page, st, (s) => s.figure.markers.length === st.figure.markers.length + 1);
  const mk = r.state?.figure.markers.at(-1);
  await page.focus(CANVAS);
  for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowUp');
  await page.keyboard.up('ArrowUp');
  const moved = await settle(page, r.state ?? st, (s) => s.figure.markers.find((m) => m.id === mk?.id)?.y > mk?.y);
  await page.keyboard.press('Control+z');
  const back = await settle(page, moved.state ?? st, (s) => s.figure.markers.find((m) => m.id === mk?.id)?.y === mk?.y);
  expect('a held ArrowUp moves the selected marker up as one undo entry; Ctrl+Z puts it back', [
    mk ? '' : 'no marker from M', moved.ok ? '' : 'the marker did not move', back.ok ? '' : 'Ctrl+Z did not restore it in one step',
  ], mk ? `y ${mk.y.toPrecision(4)} → ${moved.state?.figure.markers.find((m) => m.id === mk.id)?.y.toPrecision(4)} → back` : '');

  // Escape clears the selection; with nothing selected Right pans and + zooms the view.
  await page.focus(CANVAS);
  await page.keyboard.press('Escape');
  const cleared = await waitFor(page, async () => !(await isOpen(page, '[data-testid=plotter-floating-selection-bar]')), 2000);
  st = await readState(page);
  await page.keyboard.press('ArrowRight');
  const panned = await settle(page, st, (s) => JSON.stringify(s.view) !== JSON.stringify(st.view), 3000);
  await page.keyboard.press('+');
  const zoomed = await settle(page, panned.state ?? st, (s) => JSON.stringify(s.view) !== JSON.stringify(panned.state?.view), 3000);
  expect('Escape clears the selection; then Right pans and + zooms the view in X', [
    cleared ? '' : 'the floating bar stayed', panned.ok ? '' : 'Right did not pan', zoomed.ok ? '' : '+ did not zoom',
  ]);
}

/** The swatch picker by keys: Enter opens it on the chosen colour, arrows move, Enter picks, the focus comes back. */
async function swatchKeys(page) {
  const sel = '[data-testid=plotter-right-inspector] [data-testid=plotter-cursor-color-input]';
  if (!(await isOpen(page, sel))) {
    await page.focus(CANVAS);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await waitFor(page, () => page.evaluate((s0) => (document.querySelector(s0) && document.querySelector('[data-testid=plotter-right-inspector]')?.contains(document.activeElement) ? true : null), sel), 3000);
  }
  const st = await readState(page);
  await page.focus(sel);
  await page.keyboard.press('Enter');
  const inGrid = await waitFor(page, () => page.evaluate(() => document.activeElement?.closest('[role=dialog]') ? true : null), 2000);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const r = await settle(page, st, (s) => s.cursors.aColor !== st.cursors.aColor);
  expect('the colour picker by keys: Enter opens it with the focus on a swatch, arrows move, Enter picks, the focus is back on its button', [
    inGrid ? '' : 'no focus in the swatches', r.ok ? '' : 'the colour did not change', (await activeTestId(page)) === 'plotter-cursor-color-input' ? '' : `focus on ${await activeTestId(page)}`,
  ], r.ok ? `A ${st.cursors.aColor ?? 'default'} → ${r.state.cursors.aColor}` : '');
}

export async function runA11y(browser, base) {
  section('a11y');
  const { context, page } = await openArea(browser, base, 'a11y');
  try {
    // Dock closed: its tabs are on the status line; open: the dock comes before the status line (which then has none).
    await tabOrder(page, ['title', 'toolbar', 'left', 'canvas', 'right', 'status'], 'dock closed');
    await jsClick(page, '[data-testid=plotter-status-tab-measurements]');
    await page.waitForSelector(`${SHELL}[data-dock-open]`, { state: 'attached', timeout: 5000 });
    await tabOrder(page, ['title', 'toolbar', 'left', 'canvas', 'right', 'dock'], 'dock open');
    // The walk selected the canvas's items: Escape on the canvas clears that, so the Inspector shows the Figure.
    await page.focus(CANVAS);
    await page.keyboard.press('Escape');
    await toolbarKeys(page);
    await canvasKeys(page);
    await swatchKeys(page);
  } finally {
    await closeArea('a11y', context, page);
  }
}
