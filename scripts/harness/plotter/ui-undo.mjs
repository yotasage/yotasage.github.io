// npm run ui, areas "undo" and "undo-items": the document history around gestures (findings F2, F3; step B2b).
// "undo": a marker placed with M is dragged and Ctrl+Z brings it back where it was, Ctrl+Y redoes the drag, the
// Undo tooltip and the D37 status line name the step; Escape during a drag cancels it; a click without movement
// adds no entry; a zoom (Ctrl+wheel) or a pan (Pan tool drag) stays out of the document history, so Ctrl+Z after one
// undoes the edit before it (G here), and Alt+[ / Alt+] walk the view instead. "undo-items": the same drag, Undo,
// Redo for an annotation, the legend and a lane divider; a workspace saved before B2 (ysplot-v1) loads; the
// tooltip and status line in Norwegian.

import { expect, section } from './lib.mjs';
import { autosaveText, canvasBox, closeArea, diffBox, frames, hover, openArea, openFiles, readState, settle, snap } from './ui-lib.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Helpers bound to one page. */
function tools(page) {
  const key = async (k, pred) => {
    await page.evaluate(() => document.activeElement?.blur?.());
    const b = await readState(page);
    await page.keyboard.press(k);
    return settle(page, b, pred);
  };
  const drag = async (from, dx, dy, { escape = false } = {}) => {
    const b = await readState(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + (dx * i) / 8, from.y + (dy * i) / 8);
    if (escape) await page.keyboard.press('Escape');
    await page.mouse.up();
    return b;
  };
  const cursorAt = async (x, y) => {
    await page.mouse.move(x, y);
    return page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() =>
      r(getComputedStyle(document.querySelector('[data-testid=plotter-canvas]')).cursor)))));
  };
  const undoTitle = () => page.getAttribute('[data-testid=plotter-undo]', 'title');
  const redoTitle = () => page.getAttribute('[data-testid=plotter-redo]', 'title');
  /** The D37 status line after Undo/Redo: its text and the items it flashed, or null within `ms`. */
  const status = async (ms = 1500) => {
    const loc = page.locator('[data-testid=plotter-undo-status]');
    try { await loc.waitFor({ timeout: ms }); } catch { return null; }
    return { text: (await loc.innerText()).trim(), flashed: (await loc.getAttribute('data-flashed')) ?? '' };
  };
  const statusGone = async (ms = 3500) => {
    try { await page.locator('[data-testid=plotter-undo-status]').waitFor({ state: 'detached', timeout: ms }); return true; } catch { return false; }
  };
  return { key, drag, cursorAt, undoTitle, redoTitle, status, statusGone };
}

/** Drag, Ctrl+Z (back where it was), Ctrl+Y (the drag again) for one item; `read` picks the item's position. */
async function dragUndoRedo(page, T, what, from, dx, dy, read, label) {
  const b = await T.drag(from, dx, dy);
  const start = read(b);
  const moved = await settle(page, b, (s) => !same(read(s), start));
  if (!moved.ok) { expect(`${what}: setup, the drag moves it`, [`stayed at ${JSON.stringify(start)}`]); return; }
  const end = read(moved.state);
  const title = await T.undoTitle();
  const undone = await T.key('Control+z', (s) => same(read(s), start));
  const st = await T.status();
  expect(`${what}: drag, Ctrl+Z once: back where it started`, [
    undone.ok ? '' : `at ${JSON.stringify(read(undone.state))} after one undo (start ${JSON.stringify(start)}, dragged ${JSON.stringify(end)})`,
    title === `Undo: ${label} · Ctrl+Z` ? '' : `Undo tooltip before was "${title}"`,
    st?.text === `Undone: ${label}` ? '' : `status line "${st?.text ?? '(none)'}"`,
  ], `tooltip "${title}", status "${st?.text}"`);
  const redone = await T.key('Control+y', (s) => same(read(s), end));
  const st2 = await T.status();
  expect(`${what}: then Ctrl+Y: the drag again`, [
    redone.ok ? '' : `at ${JSON.stringify(read(redone.state))} after redo (dragged ${JSON.stringify(end)})`,
    st2?.text === `Redone: ${label}` ? '' : `status line "${st2?.text ?? '(none)'}"`,
  ]);
  return { start, end, flashed: st?.flashed ?? '' };
}

export async function runUndo(browser, base) {
  section('undo');
  const { context, page } = await openArea(browser, base, 'undo');
  const T = tools(page);
  try {
    // Setup: a marker M1 where the pointer is (snap Free: exactly there).
    const p = await hover(page, 0.4, 0.5);
    const made = await T.key('m', (s) => s.figure.markers.length === 1);
    if (!made.ok) { expect('drag setup: M places a marker at the pointer', ['no marker after M']); return; }
    const x0 = made.state.figure.markers[0].x;

    // Drag it 80 px to the right with the Cursors tool, Ctrl+Z (back at x0), Ctrl+Y (at x1 again).
    const r = await dragUndoRedo(page, T, 'marker (F2)', p, 80, 0, (s) => s.figure.markers[0]?.x, 'Move marker M1');
    if (!r) return;
    const x1 = r.end;
    expect('after Undo the moved marker flashes its selection outline (D37)', [/^marker:/.test(r.flashed) ? '' : `flashed "${r.flashed}"`], r.flashed);
    expect('the status line goes away after 2 s', [(await T.statusGone()) ? '' : 'still shown after 3.5 s']);

    // Escape during a drag: the marker goes back to where it was at pointer-down, and no entry is added.
    const t0 = await T.undoTitle();
    const be = await T.drag({ x: p.x + 80, y: p.y }, 60, 0, { escape: true });
    await page.waitForTimeout(300);
    const esc = await settle(page, be, (s) => s.figure.markers[0]?.x === x1, 1200);
    const t1 = await T.undoTitle();
    expect('Escape during a drag cancels it (back at pointer-down, no undo entry)', [
      esc.state.figure.markers[0]?.x === x1 ? '' : `marker at ${esc.state.figure.markers[0]?.x}, before the drag ${x1}`,
      t1 === t0 ? '' : `Undo tooltip changed from "${t0}" to "${t1}"`,
    ]);

    // A click on the marker without movement adds no entry: G (recorded), click, then Ctrl+Z undoes G.
    const g0 = (await readState(page)).figure.showGrid;
    await T.key('g', (s) => s.figure.showGrid === !g0);
    let b = await readState(page);
    await page.mouse.click(p.x + 80, p.y);
    await settle(page, b);
    const afterClick = await T.key('Control+z', (s) => s.figure.showGrid === g0);
    expect('a click without movement adds no history entry (Ctrl+Z after G then a click undoes G) (F2)', [afterClick.ok ? '' : 'the grid stayed toggled: Ctrl+Z undid an empty entry the click added']);

    // F3, zoom: G, Ctrl+wheel over the plot, Ctrl+Z must undo G and keep the zoom.
    const z0 = await readState(page);
    const gz = z0.figure.showGrid;
    await T.key('g', (s) => s.figure.showGrid === !gz);
    await hover(page, 0.5, 0.5);
    b = await readState(page);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -240);
    await page.keyboard.up('Control');
    const zoomed = await settle(page, b, (s) => s.figure.xLim && !same(s.figure.xLim, z0.figure.xLim));
    if (!zoomed.ok) { expect('F3 setup: Ctrl+wheel zooms X', ['xLim did not change']); return; }
    const uz = await T.key('Control+z', (s) => s.figure.showGrid === gz && same(s.figure.xLim, zoomed.state.figure.xLim));
    expect('Ctrl+Z after a Ctrl+wheel zoom undoes the edit before it, not the zoom (F3)', [uz.ok ? '' : `after Ctrl+Z: grid ${uz.state.figure.showGrid === gz ? 'undone' : 'still toggled'}, xLim ${same(uz.state.figure.xLim, zoomed.state.figure.xLim) ? 'kept' : `back to ${JSON.stringify(uz.state.figure.xLim)}`}`]);

    // F3, pan: G, Pan tool (3) drag, Ctrl+Z must undo G and keep the pan.
    const p0 = await readState(page);
    const gp = p0.figure.showGrid;
    await T.key('Escape');
    await T.key('g', (s) => s.figure.showGrid === !gp);
    await page.click('[data-testid=plotter-tool-pan]');
    const c = await hover(page, 0.5, 0.6);
    b = await T.drag(c, -90, 0);
    const panned = await settle(page, b, (s) => s.figure.xLim && !same(s.figure.xLim, p0.figure.xLim));
    if (!panned.ok) { expect('F3 setup: a Pan tool drag pans', ['xLim did not change']); return; }
    const up = await T.key('Control+z', (s) => s.figure.showGrid === gp && same(s.figure.xLim, panned.state.figure.xLim));
    expect('Ctrl+Z after a pan undoes the edit before it, not the pan (F3)', [up.ok ? '' : `after Ctrl+Z: grid ${up.state.figure.showGrid === gp ? 'undone' : 'still toggled'}, xLim ${same(up.state.figure.xLim, panned.state.figure.xLim) ? 'kept' : 'moved back'}`]);

    // Back and forward walk the view (zoom history), not the document.
    const back = await T.key('Alt+BracketLeft', (s) => same(s.figure.xLim, zoomed.state.figure.xLim));
    const fwd = await T.key('Alt+BracketRight', (s) => same(s.figure.xLim, panned.state.figure.xLim));
    expect('Alt+[ goes back to the view before the pan, Alt+] forward to it again; the document stays', [
      back.ok ? '' : `after Alt+[ xLim ${JSON.stringify(back.state.figure.xLim)}, zoomed ${JSON.stringify(zoomed.state.figure.xLim)}`,
      fwd.ok ? '' : `after Alt+] xLim ${JSON.stringify(fwd.state.figure.xLim)}, panned ${JSON.stringify(panned.state.figure.xLim)}`,
      fwd.state.figure.showGrid === gp ? '' : 'the grid changed',
    ]);
  } finally {
    await closeArea('undo', context, page);
  }
}

export async function runUndoItems(browser, base) {
  section('undo');
  const { context, page } = await openArea(browser, base, 'undo-items', { viewport: { width: 1440, height: 1800 } });
  const T = tools(page);
  try {
    const box = await canvasBox(page);
    const scale = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=plotter-canvas-stage] canvas');
      return c.width / c.getBoundingClientRect().width;
    });

    // Annotation: a text box placed with the Text box tool, dragged with the Cursors tool.
    await page.click('[data-testid=plotter-tool-textbox]');
    const a = await hover(page, 0.3, 0.35);
    let b = await readState(page);
    await page.mouse.click(a.x, a.y);
    const placed = await settle(page, b, (s) => s.figure.annotations.length > b.figure.annotations.length);
    if (!placed.ok) expect('annotation: setup, the Text box tool places one', ['no annotation added']);
    else {
      const id = placed.state.figure.annotations[placed.state.figure.annotations.length - 1].id;
      await page.click('[data-testid=plotter-tool-cursors]');
      const r = await dragUndoRedo(page, T, 'annotation', { x: a.x + 20, y: a.y }, 70, 40, (s) => {
        const an = s.figure.annotations.find((x) => x.id === id);
        return an ? [an.x, an.y] : null;
      }, 'Move annotation');
      if (r) expect('after Undo the moved annotation flashes (D37)', [r.flashed.includes(`annotation:${id}`) ? '' : `flashed "${r.flashed}"`]);
    }

    // Legend: found as the pixels that differ between the legend hidden and shown (Figure & code tab).
    await page.getByRole('tab', { name: 'Figure & code' }).click();
    const list = page.locator('[data-testid=plotter-legend-position]').first();
    await list.waitFor({ timeout: 5000 });
    const choose = async (value, shot) => {
      const bb = await readState(page);
      await list.selectOption(value);
      await settle(page, bb, (s) => (value === 'none' ? !s.figure.showLegend : s.figure.showLegend && s.figure.legendPos === value));
      await frames(page);
      await snap(page, shot);
    };
    await choose('none', 'u-hidden');
    await choose('upper-right', 'u-shown');
    const d = await diffBox(page, 'u-hidden', 'u-shown');
    if (d.count < 200) expect('legend: setup, the legend is found on the canvas', [`only ${d.count} px differ`]);
    else {
      const at = { x: box.x + ((d.x0 + d.x1) / 2) / scale, y: box.y + ((d.y0 + d.y1) / 2) / scale };
      const cur = await T.cursorAt(at.x, at.y);
      if (cur !== 'move' && cur !== 'pointer') expect('legend: setup, the pointer is over the legend', [`cursor "${cur}" at the middle of the legend box`]);
      else await dragUndoRedo(page, T, 'legend', at, -120, 60, (s) => s.figure.legendOffset ?? { x: 0, y: 0 }, 'Move legend');
    }

    // Divider: V(out) — TT moved to lane 2 in the right Inspector stacks the plot; the divider is found by the
    // row-resize pointer down the middle of the canvas.
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Escape'); // deselects the legend's items, so the Inspector shows the selected trace
    const lane = page.locator('[data-testid=plotter-right-inspector] select:has(option[value="0"]):has(option[value="3"])').first();
    b = await readState(page);
    await lane.selectOption('1');
    await settle(page, b, (st) => st.traces.some((t) => t.subplot === 1));
    b = await readState(page);
    if (b.figure.subplotMode !== 'stacked') await page.locator('[data-testid=plotter-toggle-stacked]').click();
    const stacked = await settle(page, b, (st) => st.figure.subplotMode === 'stacked' && st.traces.some((t) => t.subplot === 1));
    let divY = null;
    if (stacked.ok) {
      await frames(page);
      for (let y = box.y + box.height * 0.25; y < box.y + box.height * 0.85 && divY === null; y += 3) {
        if ((await T.cursorAt(box.x + box.width * 0.5, y)) === 'row-resize') divY = y;
      }
    }
    if (divY === null) expect('divider: setup, stacked lanes with a divider', [stacked.ok ? 'no row-resize pointer down the middle' : 'not stacked']);
    else {
      const weights = (s) => [s.figure.subplotConfigs?.[0]?.heightWeight ?? 1, s.figure.subplotConfigs?.[1]?.heightWeight ?? 1];
      await dragUndoRedo(page, T, 'divider', { x: box.x + box.width * 0.5, y: divY }, 0, 60, weights, 'Resize lanes');
    }

    // A workspace saved before B2 (ysplot-v1: one figure, limits in the figure) loads, its limits as the view.
    const v1 = JSON.parse(await autosaveText(page));
    const xs = v1.datasets[0].x;
    const lim = [xs[Math.floor(xs.length * 0.2)], xs[Math.floor(xs.length * 0.6)]];
    v1.figure = { ...v1.figure, title: 'Saved before B2', xLim: lim };
    b = await readState(page);
    const op = await openFiles(page, [{ name: 'pre-b2.ysplot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1)) }], 20000);
    const ld = await settle(page, b, (s) => s.figure.title === 'Saved before B2');
    const raw = await page.evaluate(() => JSON.parse(localStorage.getItem('ys.plotter.autosave.v1')));
    const f2 = raw?.figures?.[0];
    expect('a workspace saved before B2 (ysplot-v1) loads; its limits become the view, the autosave is ysplot-v2', [
      op.done?.ok ? '' : `not loaded: ${op.done ? op.done.error : 'no answer within 20 s'}`,
      ld.ok ? '' : `title "${ld.state.figure.title}"`,
      same(ld.state.figure.xLim, lim) ? '' : `xLim ${JSON.stringify(ld.state.figure.xLim)}, saved ${JSON.stringify(lim)}`,
      raw?.schema === 'ysplot-v2' ? '' : `autosave schema ${raw?.schema}`,
      f2 && f2.figure.xLim === null && same(f2.view?.xLim, lim) ? '' : 'the limits are not in the view of the v2 autosave',
      (await page.isDisabled('[data-testid=plotter-undo]')) ? '' : 'Undo is enabled right after loading a workspace',
    ]);

    // Norwegian: the tooltip and the status line of an edit (G: "Endre figuren").
    await page.evaluate(() => localStorage.setItem('site.lang', 'nb'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=plotter-canvas]', { timeout: 20000 });
    await page.waitForTimeout(1200);
    const g0 = (await readState(page)).figure.showGrid;
    await T.key('g', (s) => s.figure.showGrid === !g0);
    const tNb = await T.undoTitle();
    await T.key('Control+z', (s) => s.figure.showGrid === g0);
    const sNb = await T.status();
    const rNb = await T.redoTitle();
    expect('Norwegian: Undo tooltip, status line and Redo tooltip', [
      tNb === 'Angre: Endre figuren · Ctrl+Z' ? '' : `Undo tooltip "${tNb}"`,
      sNb?.text === 'Angret: Endre figuren' ? '' : `status "${sNb?.text ?? '(none)'}"`,
      rNb === 'Gjør om: Endre figuren · Ctrl+Y' ? '' : `Redo tooltip "${rNb}"`,
    ], `"${tNb}", "${sNb?.text}"`);
  } finally {
    await closeArea('undo-items', context, page);
  }
}
