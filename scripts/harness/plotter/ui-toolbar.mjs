// npm run ui, areas "toolbar" and "toolbarnb" (U3a, design.md §4): the one toolbar row. At 1440, 1280 and 1024 px
// every control of the toolbar sits on one row inside the window (bounding boxes, no sideways scroll) with the five
// groups File, View, Tools, Cursors and grid, Scale and the right end; every button with a key in the key table
// (lib/plotter/keys.ts) shows exactly its name and those keys as tooltip, and the shortcut sheet lists every row of
// the table. One action per group is clicked (Open asks for files, Save downloads the workspace, a plot type, the
// bookmarks popover saves a view and Ctrl+Z removes it, a tool, the grid, log X, Shortcuts); the File and More menus
// open by mouse and by keyboard (ArrowDown, Down/End, Escape returns the focus); the mode menu is chosen by keys. At
// 390 px the phone's top bar (U5a) holds Open, the plot type, Fit, A/B and More, and the grid switch in More works (ui-phone.mjs checks that every action is there). "toolbarnb": Norwegian labels
// and tooltips with the same keys, one row at 1024 and 1280.

import { expect, section } from './lib.mjs';
import { activeTool, closeArea, openArea, readState, settle, waitFor } from './ui-lib.mjs';
import { KEY_TABLE, keyHint, withKeys } from '../../../lib/plotter/keys.ts';

const BAR = '[data-testid=plotter-toolbar]';
const GROUPS = ['plotter-tb-file', 'plotter-tb-view', 'plotter-tools', 'plotter-tb-cursors', 'plotter-tb-scale'];
/** Buttons whose tooltip is their name and the key table's keys. */
const KEYED = {
  'plotter-tool-cursors': 'tool.cursors',
  'plotter-tool-pan': 'tool.pan',
  'plotter-tool-zoom': 'tool.zoom',
  'plotter-tool-marker': 'tool.marker',
  'plotter-tool-textbox': 'tool.textbox',
  'plotter-tool-arrow': 'tool.arrow',
  'plotter-tool-span': 'tool.span',
  'plotter-reset-view': 'view.fit',
  'plotter-zoom-back': 'view.back',
  'plotter-zoom-forward': 'view.forward',
  'plotter-toggle-ab': 'cursors.toggle',
  'plotter-toggle-grid': 'grid.toggle',
  'plotter-toggle-fullscreen': 'view.fullscreen',
  'plotter-open-shortcuts': 'help.shortcuts',
};

/** The toolbar's layout: one row (every shown control's top within 3 px), inside the window, no sideways scroll. */
function layout(page) {
  return page.evaluate(([bar, groups]) => {
    const b = document.querySelector(bar);
    if (!b) return { problems: ['no toolbar'] };
    const ctl = [...b.querySelectorAll('button')].filter((e) => e.getBoundingClientRect().width > 0);
    const tops = ctl.map((e) => e.getBoundingClientRect().top);
    const r = b.getBoundingClientRect();
    const problems = [];
    if (Math.max(...tops) - Math.min(...tops) > 3) problems.push(`controls on ${new Set(tops.map(Math.round)).size} rows (tops ${Math.min(...tops).toFixed(0)}–${Math.max(...tops).toFixed(0)})`);
    if (b.scrollWidth > b.clientWidth + 1) problems.push(`scrolls sideways by ${b.scrollWidth - b.clientWidth} px`);
    if (r.right > window.innerWidth + 1 || r.left < -1) problems.push(`toolbar ${r.left.toFixed(0)}–${r.right.toFixed(0)} outside the window`);
    if (r.height > 40) problems.push(`toolbar ${r.height.toFixed(0)} px high`);
    for (const g of groups) if (!b.querySelector(`[data-testid=${g}]`)) problems.push(`group ${g} missing`);
    const free = b.clientWidth - [...b.children].reduce((n, e) => n + e.getBoundingClientRect().width, 0);
    return { problems, count: ctl.length, height: r.height, seg: Boolean(b.querySelector('[data-testid=plotter-mode-line]')?.getBoundingClientRect().width), free };
  }, [BAR, GROUPS]);
}

async function titles(page) {
  return page.evaluate((keyed) => Object.fromEntries(Object.keys(keyed).map((id) => {
    const e = document.querySelector(`[data-testid=${id}]`);
    return [id, e ? { title: e.getAttribute('title'), label: e.getAttribute('aria-label') } : null];
  })), KEYED);
}

/** Opens a menu button and returns the menu's item texts and whether the focus is on its first item. */
async function menuState(page, testId) {
  return page.evaluate((id) => {
    const pop = document.querySelector(`[data-testid=${id}-pop]`);
    if (!pop) return null;
    const items = [...pop.querySelectorAll('[role^=menuitem]')];
    return { items: items.map((i) => i.textContent.trim()), focusFirst: document.activeElement === items[0], focus: document.activeElement?.textContent?.trim() ?? '' };
  }, testId);
}
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');

export async function runToolbar(browser, base) {
  section('toolbar');
  for (const [w, h] of [[1440, 900], [1280, 800], [1024, 768]]) {
    const { context, page } = await openArea(browser, base, `toolbar ${w}`, { viewport: { width: w, height: h } });
    try {
      const l = await layout(page);
      expect(`${w} px: one toolbar row with File, View, Tools, Cursors and grid, Scale and the right end`, l.problems, `${l.count} controls on one row, ${l.height.toFixed(0)} px high, ${l.free.toFixed(0)} px free; plot types ${l.seg ? 'segmented' : 'in their menu'}`);
      if (w !== 1440) continue;

      // Tooltips from the key table.
      const tt = await titles(page);
      const wrong = Object.entries(KEYED).filter(([id, k]) => !tt[id] || tt[id].title !== withKeys(tt[id].label, k)).map(([id]) => `${id}: "${tt[id]?.title}"`);
      const undoT = await page.getAttribute('[data-testid=plotter-undo]', 'title');
      const redoT = await page.getAttribute('[data-testid=plotter-redo]', 'title');
      const snapT = await page.getAttribute('[data-testid=plotter-snap-select]', 'title');
      expect('every keyed button\'s tooltip is its name and its keys from the key table', [
        ...wrong,
        undoT?.endsWith(keyHint('edit.undo')) ? '' : `undo "${undoT}"`,
        redoT?.endsWith(keyHint('edit.redo')) ? '' : `redo "${redoT}"`,
        snapT?.startsWith(withKeys('Snap', 'snap.cycle')) ? '' : `snap "${snapT}"`,
      ], `${Object.keys(KEYED).length + 3} tooltips, e.g. "${tt['plotter-tool-zoom']?.title}", "${tt['plotter-zoom-back']?.title}"`);

      // File: Open asks for files, Save downloads the workspace; the File menu by mouse.
      const chooser = page.waitForEvent('filechooser', { timeout: 4000 }).then(() => true, () => false);
      await page.click('[data-testid=plotter-tb-open]');
      const asked = await chooser;
      const dl = page.waitForEvent('download', { timeout: 6000 }).then((d) => d.suggestedFilename(), () => '');
      await page.click('[data-testid=plotter-tb-save]');
      const saved = await dl;
      await page.click('[data-testid=plotter-tb-file-more]');
      const fm = await menuState(page, 'plotter-tb-file-more');
      await page.keyboard.press('Escape');
      const back = await focused(page);
      expect('File: Open asks for files, Save downloads the workspace, the menu opens by mouse and Escape returns the focus', [
        asked ? '' : 'no file chooser',
        /\.ysplot\.json$/.test(saved) ? '' : `download "${saved}"`,
        fm?.items.length === 5 && /FFT/.test(fm.items[3]) && /FFT/.test(fm.items[4]) ? '' : `menu ${JSON.stringify(fm?.items)}`,
        fm?.focusFirst ? '' : 'focus not on the first item',
        back === 'plotter-tb-file-more' ? '' : `focus on "${back}" after Escape`,
      ], `${saved}; menu: ${fm?.items.join(', ')}`);

      // View: a plot type by the segmented control, the mode menu by keys, the bookmarks popover.
      let b = await readState(page);
      await page.click('[data-testid=plotter-mode-scatter]');
      let st = await settle(page, b, (s) => s.figure.mode === 'scatter');
      await page.focus('[data-testid=plotter-mode-select]');
      await page.keyboard.press('ArrowDown');
      const mm = await menuState(page, 'plotter-mode-select');
      b = await readState(page);
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      const st2 = await settle(page, b, (s) => s.figure.mode === 'line');
      expect('View: a click on "Scatter" sets the plot type; the mode menu opens with ArrowDown and Home, Enter choose "Line"', [
        st.ok ? '' : `mode ${st.state.figure.mode}`,
        mm?.items.length === 10 ? '' : `${mm?.items.length} plot types in the menu`,
        st2.ok ? '' : `mode ${st2.state.figure.mode} after the menu`,
      ], `${mm?.items.length} plot types listed`);

      b = await readState(page);
      const nBm = (s) => (s.figure.bookmarks ?? []).length;
      await page.click('[data-testid=plotter-bookmarks]');
      await page.click('[data-testid=plotter-save-bookmark]');
      st = await settle(page, b, (s) => nBm(s) === nBm(b) + 1);
      const listed = await page.locator('[data-testid=plotter-bookmark-apply]').count();
      await page.keyboard.press('Escape');
      const open = await page.locator('[data-testid=plotter-bookmarks-pop]').count();
      await page.evaluate(() => document.activeElement?.blur?.());
      const b2 = await readState(page);
      await page.keyboard.press('Control+z');
      const un = await settle(page, b2, (s) => nBm(s) === nBm(b));
      expect('View: the bookmarks popover saves the view and lists it, Escape closes it, Ctrl+Z removes the bookmark', [
        st.ok ? '' : `${nBm(st.state)} bookmarks`,
        listed === nBm(b) + 1 ? '' : `${listed} listed`,
        open === 0 ? '' : 'still open after Escape',
        un.ok ? '' : 'Ctrl+Z did not remove it',
      ]);

      // Tools: a click and the table's keys (X is new for the span).
      await page.click('[data-testid=plotter-tool-zoom]');
      const t1 = await activeTool(page);
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.keyboard.press('x');
      const t2 = await waitFor(page, async () => ((await activeTool(page)) === 'span' ? 'span' : null), 2000);
      await page.keyboard.press('1');
      const t3 = await waitFor(page, async () => ((await activeTool(page)) === 'cursors' ? 'cursors' : null), 2000);
      expect('Tools: a click picks Box zoom, X the span tool and 1 the Cursors (the rail is gone)', [
        t1 === 'zoom' ? '' : `tool ${t1} after the click`,
        t2 ? '' : 'X did not pick the span tool',
        t3 ? '' : '1 did not pick Cursors',
        (await page.locator('[data-testid=plotter-tool-rail]').count()) === 0 ? '' : 'the tool rail is still there',
      ]);

      // Cursors and grid, Scale.
      b = await readState(page);
      await page.click('[data-testid=plotter-toggle-grid]');
      st = await settle(page, b, (s) => s.figure.showGrid === !b.figure.showGrid);
      await page.click('[data-testid=plotter-toggle-grid]');
      b = await readState(page);
      await page.click('[data-testid=plotter-tb-scale-menu]');
      await page.click('[data-testid=plotter-log-x]');
      const lg = await settle(page, b, (s) => s.figure.xScale === 'log');
      await page.click('[data-testid=plotter-tb-scale-menu]');
      await page.click('[data-testid=plotter-log-x]');
      expect('Cursors and grid: the grid switch; Scale: log X from its menu', [st.ok ? '' : 'grid unchanged', lg.ok ? '' : `xScale ${lg.state.figure.xScale}`]);

      // Right end: the More menu by keyboard, the shortcut sheet from the table.
      await page.focus('[data-testid=plotter-tb-more]');
      await page.keyboard.press('ArrowDown');
      const more0 = await menuState(page, 'plotter-tb-more');
      await page.keyboard.press('End');
      const more1 = await menuState(page, 'plotter-tb-more');
      const copyKeys = await page.locator('[data-testid=plotter-copy-png] kbd').textContent().catch(() => '');
      await page.keyboard.press('Escape');
      const back2 = await focused(page);
      expect('Right end: the More menu opens with ArrowDown, End moves to its last item, Escape closes it and returns the focus', [
        more0?.focusFirst ? '' : 'focus not on the first item',
        more1?.focus === more1?.items.at(-1) ? '' : `focus on "${more1?.focus}" after End`,
        copyKeys === keyHint('file.copyPng') ? '' : `Copy PNG shows "${copyKeys}"`,
        back2 === 'plotter-tb-more' ? '' : `focus on "${back2}"`,
      ], more0?.items.join(', '));

      await page.click('[data-testid=plotter-open-shortcuts]');
      await page.waitForSelector('[data-testid=plotter-shortcuts-modal]', { timeout: 8000 }).catch(() => {});
      const rows = await page.locator('[data-testid=plotter-shortcuts-modal] [data-key-id]').evaluateAll((es) => es.map((e) => [e.getAttribute('data-key-id'), e.querySelector('kbd')?.textContent]));
      const bad = KEY_TABLE.filter((k) => !rows.some(([id, kb]) => id === k.id && kb === k.keys.join(' / '))).map((k) => k.id);
      await page.keyboard.press('Escape');
      expect('Shortcuts: the sheet lists every row of the key table with its keys', [bad.length ? `missing or different: ${bad.join(', ')}` : '', rows.length === KEY_TABLE.length ? '' : `${rows.length} rows for ${KEY_TABLE.length}`], `${rows.length} rows`);
    } finally {
      await closeArea(`toolbar ${w}`, context, page);
    }
  }

  // Phone width: the row scrolls, nothing is out of reach.
  const { context, page } = await openArea(browser, base, 'toolbar 390', { viewport: { width: 390, height: 844 } });
  try {
    const ids = await page.locator(`${BAR} > button[data-testid]`).evaluateAll((es) => es.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getAttribute('data-testid')));
    const unreachable = [];
    for (const id of ids) {
      const el = page.locator(`[data-testid=${id}]`).first();
      await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
      const r = await el.boundingBox();
      if (!r || r.x < -1 || r.x + r.width > 391) unreachable.push(id);
    }
    const scrolls = await page.evaluate((bar) => { const b = document.querySelector(bar); return b.scrollWidth > b.clientWidth; }, BAR);
    const b = await readState(page);
    await page.locator('[data-testid=plotter-tb-more]').click();
    await page.locator('[data-testid=plotter-toggle-grid]').click();
    const st = await settle(page, b, (s) => s.figure.showGrid === !b.figure.showGrid);
    expect('390 px: the phone top bar fits and every control in it can be pressed; More holds the grid switch', [unreachable.length ? `out of reach: ${unreachable.join(', ')}` : '', st.ok ? '' : 'the grid switch did not work'], `${ids.length} controls, ${scrolls ? 'scrolling' : 'fitting'}`);
  } finally {
    await closeArea('toolbar 390', context, page);
  }
}

export async function runToolbarNb(browser, base) {
  section('toolbar');
  const prepare = (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));
  for (const [w, h] of [[1280, 800], [1024, 768]]) {
    const { context, page } = await openArea(browser, base, `toolbarnb ${w}`, { viewport: { width: w, height: h }, prepare });
    try {
      await page.waitForFunction(() => document.querySelector('[data-testid=plotter-tb-open]')?.getAttribute('aria-label') === 'Åpne datafiler', null, { timeout: 8000 }).catch(() => {});
      const l = await layout(page);
      const tt = await titles(page);
      expect(`Norwegian, ${w} px: one row, Norwegian names with the key table's keys`, [
        ...l.problems,
        tt['plotter-tool-zoom']?.title === 'Rammezoom (Z / 2)' ? '' : `zoom tool "${tt['plotter-tool-zoom']?.title}"`,
        tt['plotter-reset-view']?.title === 'Tilpass visningen (R)' ? '' : `fit "${tt['plotter-reset-view']?.title}"`,
        (await page.getAttribute('[data-testid=plotter-tb-open]', 'aria-label')) === 'Åpne datafiler' ? '' : 'Open not in Norwegian',
      ], `${l.count} controls, ${l.free.toFixed(0)} px free`);
    } finally {
      await closeArea(`toolbarnb ${w}`, context, page);
    }
  }
}
