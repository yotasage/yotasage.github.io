// npm run ui, areas "onehome" and "race" (U2b, design.md §5). onehome: every control of the consolidation map has one
// home. In each state that shows controls (nothing selected in the line, eye, histogram and X-Y modes with the dock
// open on its Python code tab; a trace inspected; a marker, a text box and a span selected, with the floating bar) the
// mounted copies of each control are counted by data-testid, its earlier homes' ids included, and more than one fails;
// a control the state should show must be there once, and a mode's settings must be absent in the other modes; no
// native list or colour input is left in the panels (F27; the toolbar's lists are U3's). race: the reload race (F53):
// with the restore slowed down (`__plotterRestoreDelay`), a trace picked and edited right after a reload keeps the edit
// and the selection, and the restore still brings back the saved figure.

import { expect, section } from './lib.mjs';
import { CANVAS, choose, closeArea, hover, openArea, readState, settle, waitFor, whenIdle } from './ui-lib.mjs';

const INS = '[data-testid=plotter-right-inspector]';

/** Each control of design.md §5 with the ids of every place it has been (its one home first). */
const CONTROLS = {
  'trace width': ['plotter-inspector-linewidth', 'trace-width-slider'],
  'trace line style': ['plotter-inspector-linestyle'],
  'trace opacity': ['trace-opacity-input', 'trace-opacity-slider'],
  'trace markers': ['plotter-inspector-marker'],
  'trace marker size': ['trace-marker-size-input', 'trace-marker-size-slider'],
  'trace axis (Y1/Y2)': ['plotter-inspector-yaxis'],
  'trace lane': ['plotter-inspector-lane'],
  'deskew': ['plotter-inspector-xoffset'],
  'Y gain': ['plotter-inspector-ygain'],
  'Y offset': ['plotter-inspector-yoffset'],
  'fill between': ['plotter-inspector-fill'],
  'slice to digital': ['plotter-inspector-slice'],
  'item colour': ['plotter-inspector-color', 'plotter-cursor-color-input', 'plotter-float-cursor-color'],
  'marker label': ['plotter-inspector-label', 'inline-annot-text'],
  'marker badge': ['marker-show-label-toggle', 'inline-marker-show-label'],
  'text box text': ['textbox-props-textarea'],
  'span label': ['span-label-input'],
  'span follows A–B': ['span-follow-cursors-toggle', 'inline-span-follow-ab'],
  'item delete': ['plotter-inspector-delete', 'inline-annot-delete'],
  'X min': ['plotter-figure-xmin', 'quick-xmin'],
  'X max': ['plotter-figure-xmax', 'quick-xmax'],
  'Y min': ['plotter-figure-ymin', 'quick-ymin'],
  'Y max': ['plotter-figure-ymax', 'quick-ymax'],
  'clear limits': ['plotter-figure-clear-limits', 'quick-clear-limits'],
  'figure title': ['plotter-figure-title'],
  'legend': ['plotter-legend-position'],
  'base font size': ['plotter-figure-fontsize'],
  'mode trace (eye, histogram)': ['plotter-mode-trace'],
  'eye render style': ['plotter-eye-render-style'],
  'histogram bins': ['plotter-hist-bins'],
  'X-Y source': ['plotter-xy-source'],
  'mini-FFT': ['plotter-mini-fft-toggle', 'plotter-toggle-minifft'],
  'waterfall offset': ['plotter-waterfall-offset'],
  'protocol decoders': ['plotter-add-decoder'],
  'snap': ['plotter-snap-select', 'plotter-snap-toggle'],
  'view bookmarks': ['plotter-bookmarks', 'plotter-save-bookmark'],
  'plot theme': ['plotter-theme-select'],
  'fit view': ['plotter-reset-view', 'quick-reset-limits'],
  'plot type': ['plotter-mode-select'],
  'box zoom tool': ['plotter-tool-zoom'],
  'Python code': ['plotter-style-python-code'],
};
/** Mode settings by mode (lib/plotter/inspectorState.ts `modeSettingGroups`). */
const MODE_CONTROLS = {
  line: ['mini-FFT', 'waterfall offset', 'protocol decoders'],
  eye: ['mode trace (eye, histogram)', 'eye render style'],
  histogram: ['mode trace (eye, histogram)', 'histogram bins'],
  xy: ['X-Y source'],
};
const ALL_MODE = [...new Set(Object.values(MODE_CONTROLS).flat())];
const FIGURE = ['X min', 'X max', 'Y min', 'Y max', 'figure title', 'legend', 'base font size', 'plot theme'];
/** The toolbar's controls (U3a), there in every state: snap, the bookmarks' popover, Fit (the readout bar's Reset is gone), the plot type, the tools (the rail is gone). */
const TOOLBAR = ['snap', 'view bookmarks', 'fit view', 'plot type', 'box zoom tool'];
/** The panels and the toolbar (U3a): no native list or colour input may be left there (F27). */
const PANELS = ['[data-testid=plotter-toolbar]', INS, '[data-testid=plotter-traces-sidebar]', '[data-testid=plotter-data-panel]', '#plotter-dock', '[data-testid=plotter-status-line]', '[data-testid=plotter-floating-selection-bar]'];

async function counts(page) {
  return page.evaluate(([controls, panels]) => {
    const out = {};
    for (const [name, ids] of Object.entries(controls)) out[name] = ids.reduce((n, id) => n + document.querySelectorAll(`[data-testid="${id}"]`).length, 0);
    // The active trace's one home is the selection in Data & Layers: no picker for it on the status line or in the dock.
    out['active trace picker'] = document.querySelectorAll('[data-testid=plotter-status-line] :is(select,[role=combobox]), [data-testid=plotter-analysis-trace] :is(select,[role=combobox])').length;
    out['native lists and colour inputs in the panels'] = panels.reduce((n, p) => n + [...document.querySelectorAll(p)].reduce((m, el) => m + el.querySelectorAll('select, input[type=color]').length, 0), 0);
    return out;
  }, [CONTROLS, PANELS]);
}

/** One state: no control mounted twice; `present` there once; `absent` not there; no native list in the panels. */
async function judge(page, state, present, absent = []) {
  const c = await counts(page);
  const twice = Object.entries(c).filter(([k, n]) => n > 1 && k !== 'native lists and colour inputs in the panels' && k !== 'active trace picker').map(([k, n]) => `${k} ×${n}`);
  const missing = present.filter((k) => c[k] !== 1).map((k) => `${k} ×${c[k]}`);
  const extra = absent.filter((k) => c[k] > 0).map((k) => `${k} shown`);
  expect(`one home: ${state}`, [
    twice.length ? `mounted more than once: ${twice.join(', ')}` : '',
    missing.length ? `not there once: ${missing.join(', ')}` : '',
    extra.length ? `out of its mode: ${extra.join(', ')}` : '',
    c['active trace picker'] ? `${c['active trace picker']} active-trace picker(s) outside Data & Layers` : '',
    c['native lists and colour inputs in the panels'] ? `${c['native lists and colour inputs in the panels']} native list(s) or colour input(s) in the panels` : '',
  ], `${Object.values(c).reduce((a, b) => a + b, 0)} controls counted, none twice`);
}

async function figureTarget(page) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Escape');
  await page.waitForSelector(`${INS}[data-target=figure] [data-testid=plotter-legend-position]`, { timeout: 8000 }).catch(() => {});
}

export async function runOneHome(browser, base) {
  section('onehome');
  const { context, page } = await openArea(browser, base, 'onehome');
  try {
    // The dock open on its Python code tab (the Figure & code tab held a second Style panel before, F16).
    await page.getByRole('tab', { name: 'Python code' }).click();
    await page.waitForSelector('[data-testid=plotter-style-python-code]', { timeout: 8000 }).catch(() => {});
    for (const mode of ['eye', 'histogram', 'xy', 'line']) {
      const b = await readState(page);
      await choose(page.locator('[data-testid=plotter-mode-select]'), mode);
      await settle(page, b, (s) => s.figure.mode === mode);
      await figureTarget(page);
      await page.waitForSelector(`${INS} [data-testid=plotter-figure-mode][data-groups]`, { timeout: 8000 }).catch(() => {});
      const here = MODE_CONTROLS[mode];
      await judge(page, `nothing selected, ${mode} mode (Figure)`, [...FIGURE, 'Python code', ...TOOLBAR, ...here], ALL_MODE.filter((k) => !here.includes(k)));
    }

    // A trace, from the Traces list's Inspect button.
    await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
    await page.locator('[data-testid=plotter-trace-inspect]').first().click();
    await page.waitForSelector(`${INS}[data-target=trace] [data-testid=plotter-inspector-ygain]`, { timeout: 8000 }).catch(() => {});
    await judge(page, 'a trace inspected', ['trace width', 'trace line style', 'trace opacity', 'trace markers', 'trace marker size', 'trace axis (Y1/Y2)', 'trace lane', 'Y gain', 'item colour', ...TOOLBAR], [...FIGURE, ...ALL_MODE]);

    // A marker (Marker tool), selected: Inspector and floating bar.
    await page.click('[data-testid=plotter-tool-marker]');
    const pm = await hover(page, 0.5, 0.5);
    let b = await readState(page);
    await page.mouse.click(pm.x, pm.y);
    let st = await settle(page, b, (s) => s.figure.markers.length > b.figure.markers.length);
    await page.click('[data-testid=plotter-tool-cursors]');
    const marker = st.state.figure.markers.at(-1);
    if (marker) {
      await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
      await page.click(`[data-testid=sidebar-marker-item-${marker.id}]`);
      await page.waitForSelector(`${INS}[data-target=marker] [data-testid=marker-show-label-toggle]`, { timeout: 8000 }).catch(() => {});
      await page.waitForSelector('[data-testid=plotter-floating-selection-bar]', { timeout: 4000 }).catch(() => {});
      await judge(page, 'a marker selected (Inspector and floating bar)', ['item colour', 'marker label', 'marker badge', 'item delete', ...TOOLBAR], ['figure title', 'trace width']);
      // The bar's swatch opens the Inspector's colour list (it holds no colour field of its own).
      await page.click('[data-testid=plotter-float-color]').catch(() => {});
      const opened = await waitFor(page, () => page.evaluate((s) => document.querySelector(`${s} [data-testid=plotter-inspector-color]`)?.getAttribute('aria-expanded') === 'true', INS), 3000);
      expect('the floating bar keeps quick actions: its colour swatch opens the Inspector\'s colour list', [opened ? '' : 'the Inspector\'s colour list did not open']);
      await page.keyboard.press('Escape');
    } else expect('one home: setup, the Marker tool places a marker', ['no marker added']);

    // A text box (Text box tool): the Inspector's text field gets the focus (the footer's copy is gone).
    await page.click('[data-testid=plotter-tool-textbox]');
    const pa = await hover(page, 0.3, 0.3);
    b = await readState(page);
    await page.mouse.click(pa.x, pa.y);
    st = await settle(page, b, (s) => s.figure.annotations.length > b.figure.annotations.length);
    const focused = await waitFor(page, () => page.evaluate(() => document.activeElement?.dataset?.testid === 'textbox-props-textarea'), 3000);
    expect('a new text box puts the focus in the Inspector\'s text field', [focused ? '' : `focus on ${await page.evaluate(() => document.activeElement?.dataset?.testid || document.activeElement?.tagName)}`]);
    await judge(page, 'a text box selected', ['text box text', 'item colour', 'item delete', ...TOOLBAR], ['figure title', 'marker badge']);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.click('[data-testid=plotter-tool-cursors]');

    // A span, added from the Figure's Advanced section (which selects it).
    await figureTarget(page);
    const adv = page.locator(`${INS} [data-testid=plotter-inspector-section-advanced]`);
    await adv.locator('input[aria-label]').nth(0).fill('2u');
    await adv.locator('input[aria-label]').nth(1).fill('5u');
    b = await readState(page);
    await page.click('[data-testid=plotter-figure-add-vspan]');
    st = await settle(page, b, (s) => s.figure.spans.length > b.figure.spans.length);
    await page.waitForSelector(`${INS}[data-target=span] [data-testid=span-label-input]`, { timeout: 8000 }).catch(() => {});
    await judge(page, 'a span selected', ['span label', 'span follows A–B', 'item colour', 'item delete', ...TOOLBAR], ['figure title']);
  } finally {
    await closeArea('onehome', context, page);
  }
}

export async function runRace(browser, base) {
  section('race');
  const { context, page } = await openArea(browser, base, 'race');
  try {
    // The saved session: a figure title only the autosave has, and its own selected trace.
    await figureTarget(page);
    const title = page.locator(`${INS} [data-testid=plotter-figure-title]`);
    let b = await readState(page);
    await title.fill('Restored by the autosave');
    await page.evaluate(() => document.activeElement?.blur?.());
    await settle(page, b, (s) => s.figure.title === 'Restored by the autosave');
    await whenIdle(page);
    const saved = await readState(page);
    const savedSel = saved.selectedTraceId;
    const pickIdx = saved.traces.findIndex((t) => t.id !== savedSel && t.visible !== false);
    const pick = saved.traces[pickIdx];
    if (!pick) { expect('race: setup, a second trace to pick', ['the example has one trace']); return; }

    // Reload with the restore held back 2.5 s; pick the other trace and type its Y gain at once.
    await page.evaluate(() => { window.name = 'race'; });
    await context.addInitScript(() => { if (window.name === 'race') window.__plotterRestoreDelay = 2500; });
    const t0 = Date.now();
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector(CANVAS, { timeout: 20000 });
    await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
    await page.locator('[data-testid=plotter-trace-inspect]').nth(pickIdx).click();
    const gain = page.locator(`${INS} [data-testid=plotter-inspector-ygain]`);
    await gain.waitFor({ timeout: 8000 });
    await gain.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('3');
    await gain.press('Enter');
    const editedAfter = Date.now() - t0;
    // Then wait for the restore and its autosave.
    const st = await waitFor(page, async () => {
      const s = await readState(page);
      return s?.figure?.title === 'Restored by the autosave' && s.traces.find((t) => t.id === pick.id)?.yGain === 3 ? s : false;
    }, 15000);
    const last = st || (await readState(page));
    const header = await page.locator('[data-testid=plotter-inspector-title]').innerText().catch(() => '');
    expect('race (F53): a trace picked and edited during the restore after a reload keeps the edit and the selection', [
      editedAfter < 2500 ? '' : `the edit took ${editedAfter} ms, after the restore (the race was not reached)`,
      last?.figure?.title === 'Restored by the autosave' ? '' : `the restore was lost (title "${last?.figure?.title}")`,
      last?.traces.find((t) => t.id === pick.id)?.yGain === 3 ? '' : `Y gain of the picked trace is ${last?.traces.find((t) => t.id === pick.id)?.yGain}`,
      (last?.traces.find((t) => t.id === savedSel)?.yGain ?? 1) === 1 ? '' : 'the restored selection got the edit',
      last?.selectedTraceId === pick.id ? '' : `selected ${last?.selectedTraceId}, picked ${pick.id}`,
      header.endsWith(pick.label) ? '' : `Inspector header "${header}"`,
    ], `edited ${editedAfter} ms after the reload, restore held 2500 ms; ${pick.label} has Y gain 3, the title came back`);
  } finally {
    await closeArea('race', context, page);
  }
}
