// npm run ui, area "keys": every key of today's key map (docs/plotter/notes-S0.md "Key map"), one check per key,
// read from the tool rail's aria-pressed, the snap list, the dialogs and the page's autosave. V, H and M act on the
// pointer's place when it is over the plot and pick a tool otherwise (F29): recorded as NOTE lines.

import { expect, note, section, skip } from './lib.mjs';
import { BROWSER, STAGE, activeTool, choose, closeArea, hover, openArea, readState, settle, toasts, valueOf, waitFor } from './ui-lib.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function runKeys(browser, base) {
  section('keys');
  const { context, page } = await openArea(browser, base, 'keys');
  try {
    const blur = () => page.evaluate(() => document.activeElement?.blur?.());
    const press = async (k, pred, ms) => { await blur(); const b = await readState(page); await page.keyboard.press(k); return settle(page, b, pred, ms); };
    const toolBy = async (k, want, from) => {
      await page.click(`[data-testid=plotter-tool-${from}]`);
      await blur();
      await page.keyboard.press(k);
      const got = await waitFor(page, async () => ((await activeTool(page)) === want ? want : null), 2000);
      expect(`${k}: ${want} tool`, [got ? '' : `tool is ${await activeTool(page)}`]);
    };
    for (const [k, want] of [['1', 'cursors'], ['2', 'zoom'], ['z', 'zoom'], ['3', 'pan'], ['4', 'marker'], ['5', 'textbox'], ['t', 'textbox'], ['6', 'arrow'], ['a', 'arrow'], ['7', 'span']]) {
      await toolBy(k, want, want === 'cursors' ? 'pan' : 'cursors');
    }
    await page.click('[data-testid=plotter-tool-cursors]');

    const st0 = await readState(page);
    let r = await press('c', (s) => s.cursors.enabled === !st0.cursors.enabled);
    expect('C: A/B cursors on/off', [r.ok ? '' : `cursors.enabled stayed ${r.state.cursors.enabled}`]);
    await press('c', (s) => s.cursors.enabled === st0.cursors.enabled);
    r = await press('g', (s) => s.figure.showGrid === !st0.figure.showGrid);
    expect('G: grid on/off', [r.ok ? '' : `showGrid stayed ${r.state.figure.showGrid}`]);

    const snapSel = page.locator('[data-testid=plotter-snap-select]');
    const s0 = await valueOf(snapSel);
    await blur();
    await page.keyboard.press('s');
    const s1 = await waitFor(page, async () => { const v = await valueOf(snapSel); return v !== s0 ? v : null; }, 2000);
    expect('S: cycle snap', [s1 ? '' : `snap stayed ${s0}`], `${s0} → ${s1}`);

    const stage = page.locator(STAGE);
    const w0 = (await stage.boundingBox()).width;
    await blur();
    await page.keyboard.press('f');
    const wide = await waitFor(page, async () => ((await stage.boundingBox()).width > w0 + 100 ? true : null), 2000);
    expect('F: fullscreen', [wide ? '' : `stage stayed ${w0} px wide`]);
    await page.keyboard.press('f');
    await waitFor(page, async () => ((await stage.boundingBox()).width < w0 + 2 ? true : null), 2000);

    await blur();
    await page.keyboard.press('?');
    const sheet = await page.locator('[data-testid=plotter-shortcuts-modal]').waitFor({ timeout: 2000 }).then(() => true, () => false);
    expect('?: shortcuts sheet', [sheet ? '' : 'no shortcuts sheet']);
    await page.keyboard.press('Escape');
    await page.locator('[data-testid=plotter-shortcuts-modal]').waitFor({ state: 'detached', timeout: 2000 }).catch(() => {});

    await blur();
    await page.keyboard.press('Control+k');
    const pal = await page.locator('[data-testid=plotter-command-palette]').waitFor({ timeout: 2000 }).then(() => true, () => false);
    // The palette closes on Escape only from its search field (CommandPalette.tsx onKeyDown), which it focuses itself.
    const focused = await waitFor(page, () => page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'plotter-command-search'), 2000);
    await page.keyboard.press('Escape');
    const closed = await page.locator('[data-testid=plotter-command-palette]').waitFor({ state: 'detached', timeout: 2000 }).then(() => true, () => false);
    expect('Ctrl+K: plotter command palette (search focused, Escape closes it)', [pal ? '' : 'no plotter palette', focused ? '' : 'search field not focused', closed ? '' : 'Escape left it open']);
    if (!closed) await page.mouse.click(5, 5);

    if (BROWSER === 'webkit') {
      // Playwright's WebKit has no clipboard permission to grant (P3d): clipboard.write rejects with NotAllowedError,
      // so the page shows no toast. What the page does is checked: the ClipboardItem it writes holds the core's PNG.
      await page.evaluate(() => {
        const w = navigator.clipboard.write.bind(navigator.clipboard);
        navigator.clipboard.write = (items) => {
          window.__p3dPng = items[0]?.getType('image/png').then((b) => `${b.type} ${b.size}`, (e) => `error ${e}`);
          return w(items);
        };
      });
      await blur();
      await page.keyboard.press('Control+Shift+C');
      const png = await waitFor(page, () => page.evaluate(() => window.__p3dPng ?? null), 4000);
      const [type, size] = String(png).split(' ');
      expect('Ctrl+Shift+C: copy PNG writes the core\'s PNG to the clipboard (WebKit)', [type === 'image/png' && Number(size) > 1000 ? '' : `ClipboardItem: ${png || 'none written'}`], png);
      skip('Ctrl+Shift+C: copy PNG toast', 'Playwright\'s WebKit grants no clipboard permission, so clipboard.write is refused (NotAllowedError)');
    } else {
      await blur();
      await page.keyboard.press('Control+Shift+C');
      const copied = await waitFor(page, async () => ((await toasts(page)).includes('Copied') ? true : null), 4000);
      expect('Ctrl+Shift+C: copy PNG', [copied ? '' : `no "Copied" toast (${await toasts(page)})`]);
    }

    // Undo and redo on the grid key.
    const g = (await readState(page)).figure.showGrid;
    await press('g', (s) => s.figure.showGrid === !g);
    r = await press('Control+z', (s) => s.figure.showGrid === g);
    expect('Ctrl+Z: undo', [r.ok ? '' : 'grid change not undone']);
    r = await press('Control+Shift+z', (s) => s.figure.showGrid === !g);
    expect('Ctrl+Shift+Z: redo', [r.ok ? '' : 'grid change not redone']);
    await press('Control+z', (s) => s.figure.showGrid === g);
    r = await press('Control+y', (s) => s.figure.showGrid === !g);
    expect('Ctrl+Y: redo', [r.ok ? '' : 'grid change not redone']);

    // Two zooms, then zoom back and forward, then R.
    const home = (await readState(page)).figure.xLim;
    const zoom = async () => {
      await hover(page, 0.5, 0.5);
      const b = await readState(page);
      await page.keyboard.down('Control'); await page.mouse.wheel(0, -240); await page.keyboard.up('Control');
      return (await settle(page, b, (s) => !same(s.figure.xLim, b.figure.xLim))).state.figure.xLim;
    };
    const z1 = await zoom();
    const z2 = await zoom();
    for (const [k, want, label] of [['Alt+BracketLeft', z1, 'zoom back'], ['Alt+BracketRight', z2, 'zoom forward'], ['Alt+ArrowLeft', z1, 'zoom back'], ['Alt+ArrowRight', z2, 'zoom forward']]) {
      r = await press(k, (s) => same(s.figure.xLim, want));
      expect(`${k.replace('Bracket', '').replace('Left', '[').replace('Right', ']').replace('Arrow[', '←').replace('Arrow]', '→')}: ${label}`, [r.ok ? '' : `xLim ${JSON.stringify(r.state.figure.xLim)}, wanted ${JSON.stringify(want)}`]);
    }
    r = await press('r', (s) => same(s.figure.xLim, home));
    expect('R: reset view', [r.ok ? '' : `xLim ${JSON.stringify(r.state.figure.xLim)}, home ${JSON.stringify(home)}`]);

    // V, H, M by pointer place (F29): over the plot they act there; off the plot they pick a tool.
    await page.mouse.move(5, 5);
    for (const [k, label] of [['v', 'V'], ['h', 'H'], ['m', 'M']]) {
      await page.click('[data-testid=plotter-tool-zoom]');
      await page.mouse.move(5, 5);
      const b = await readState(page);
      await blur();
      await page.keyboard.press(k);
      const off = await waitFor(page, async () => ((await activeTool(page)) !== 'zoom' ? await activeTool(page) : null), 1500);
      await hover(page, 0.45 + 0.05 * 'vhm'.indexOf(k), 0.5);
      const before = await readState(page);
      await page.keyboard.press(k);
      const on = await settle(page, before, (s) => !same(s.cursors, before.cursors) || s.figure.markers.length !== before.figure.markers.length);
      const made = on.ok ? (on.state.figure.markers.length !== before.figure.markers.length ? 'adds a marker there' : 'adds a cursor there') : 'changes nothing';
      note(`${label} depends on the pointer (F29)`, `pointer off the plot: ${off ? `${off} tool` : 'nothing'}; over the plot: ${made}`);
      void b;
    }

    // Marker keys with a marker selected (M over the plot selects the new one). Snap to the closest trace first, so
    // the marker sits on a trace and [ ] can search it.
    await choose(page.locator('[data-testid=plotter-snap-select]'), 'closest');
    await page.click('[data-testid=plotter-tool-cursors]');
    await hover(page, 0.3, 0.5);
    const m = await press('m', (s) => s.figure.markers.length > 0);
    const markerX = () => readState(page).then((s) => s.figure.markers[s.figure.markers.length - 1]?.x);
    for (const k of ['BracketRight', 'BracketLeft', 'Shift+BracketRight', 'Shift+BracketLeft']) {
      const x = await markerX();
      const tBefore = await toasts(page);
      await blur();
      await page.keyboard.press(k);
      const moved = await waitFor(page, async () => ((await markerX()) !== x ? true : null), 2500);
      const label = { BracketRight: '] peak right', BracketLeft: '[ peak left', 'Shift+BracketRight': 'Shift+] pit right', 'Shift+BracketLeft': 'Shift+[ pit left' }[k];
      const t = await toasts(page);
      if (!moved && /No peak or pit/.test(t) && !/No peak or pit/.test(tBefore)) note(`${label}: marker jumps`, 'no extremum that way on this trace (toast); the key is handled');
      else expect(`${label}: marker jumps`, [moved ? '' : `marker x stayed ${x}`]);
    }
    let n = (await readState(page)).figure.markers.length;
    r = await press('Delete', (s) => s.figure.markers.length === n - 1);
    expect('Delete: delete selection', [m.ok && r.ok ? '' : `markers ${n} → ${r.state.figure.markers.length}`]);
    await hover(page, 0.6, 0.5);
    await press('m', (s) => s.figure.markers.length === n);
    n = (await readState(page)).figure.markers.length;
    r = await press('Backspace', (s) => s.figure.markers.length === n - 1);
    expect('Backspace: delete selection', [r.ok ? '' : `markers ${n} → ${r.state.figure.markers.length}`]);

    await page.click('[data-testid=plotter-tool-zoom]');
    await blur();
    await page.keyboard.press('Escape');
    const esc = await waitFor(page, async () => ((await activeTool(page)) === 'cursors' ? true : null), 2000);
    expect('Escape: Cursors tool, deselect', [esc ? '' : `tool ${await activeTool(page)}`]);
  } finally {
    await closeArea('keys', context, page);
  }
}
