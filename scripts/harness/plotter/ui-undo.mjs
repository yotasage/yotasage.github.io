// npm run ui, area "undo": the document history around gestures (findings F2, F3). A marker is placed with M at
// the pointer, dragged, and Ctrl+Z must bring back where it was; a click without movement must not add a history
// entry; a zoom (Ctrl+wheel) or a pan (Pan tool drag) must not go into the document history, so Ctrl+Z after one
// undoes the edit before it (the grid key G here), not the view.

import { expect, expectFail, section } from './lib.mjs';
import { closeArea, hover, openArea, readState, settle } from './ui-lib.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function runUndo(browser, base) {
  section('undo');
  const { context, page } = await openArea(browser, base, 'undo');
  try {
    const key = async (k, pred) => {
      await page.evaluate(() => document.activeElement?.blur?.());
      const b = await readState(page);
      await page.keyboard.press(k);
      return settle(page, b, pred);
    };

    // Setup: a marker M1 where the pointer is (snap Free: exactly there).
    const p = await hover(page, 0.4, 0.5);
    const made = await key('m', (s) => s.figure.markers.length === 1);
    if (!made.ok) { expect('drag setup: M places a marker at the pointer', ['no marker after M']); return; }
    const x0 = made.state.figure.markers[0].x;

    // Drag it 80 px to the right with the Cursors tool, then Ctrl+Z once.
    let b = await readState(page);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(p.x + i * 10, p.y);
    await page.mouse.up();
    const dragged = await settle(page, b, (s) => s.figure.markers[0]?.x !== x0);
    if (!dragged.ok) { expect('drag setup: the marker follows a drag', [`marker x stayed ${x0}`]); return; }
    const x1 = dragged.state.figure.markers[0].x;
    const undone = await key('Control+z', (s) => s.figure.markers[0]?.x === x0);
    const xu = undone.state.figure.markers[0]?.x;
    expectFail('F2', 'drag a marker, Ctrl+Z once: back where it was', [undone.ok ? '' : `marker x ${xu === x1 ? 'still at the dragged place' : xu} after one undo (before ${x0}, dragged ${x1})`]);

    // A click on the marker without movement must not add an entry: G (recorded), click, then Ctrl+Z undoes G.
    const g0 = (await readState(page)).figure.showGrid;
    await key('g', (s) => s.figure.showGrid === !g0);
    const at = (await readState(page)).figure.markers[0];
    // Where the marker is now: the undo left it at x1 or x0; click the place it is drawn.
    const cx = at.x === x1 ? p.x + 80 : p.x;
    b = await readState(page);
    await page.mouse.click(cx, p.y);
    await settle(page, b);
    const afterClick = await key('Control+z', (s) => s.figure.showGrid === g0);
    expectFail('F2', 'a click without movement adds no history entry (Ctrl+Z after G then a click undoes G)', [afterClick.ok ? '' : 'the grid stayed toggled: Ctrl+Z undid an empty entry the click added']);

    // F3, zoom: G, Ctrl+wheel over the plot, Ctrl+Z must undo G and keep the zoom.
    const z0 = await readState(page);
    const gz = z0.figure.showGrid;
    await key('g', (s) => s.figure.showGrid === !gz);
    await hover(page, 0.5, 0.5);
    b = await readState(page);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -240);
    await page.keyboard.up('Control');
    const zoomed = await settle(page, b, (s) => s.figure.xLim && !same(s.figure.xLim, z0.figure.xLim));
    if (!zoomed.ok) { expect('F3 setup: Ctrl+wheel zooms X', ['xLim did not change']); return; }
    const uz = await key('Control+z', (s) => s.figure.showGrid === gz && same(s.figure.xLim, zoomed.state.figure.xLim));
    expectFail('F3', 'Ctrl+Z after a Ctrl+wheel zoom undoes the edit before it, not the zoom', [uz.ok ? '' : `after Ctrl+Z: grid ${uz.state.figure.showGrid === gz ? 'undone' : 'still toggled'}, xLim ${same(uz.state.figure.xLim, zoomed.state.figure.xLim) ? 'kept' : `back to ${JSON.stringify(uz.state.figure.xLim)}`}`]);

    // F3, pan: G, Pan tool (3) drag, Ctrl+Z must undo G and keep the pan.
    const p0 = await readState(page);
    const gp = p0.figure.showGrid;
    // Escape first: it deselects the marker (its floating bar can lie over the plot) and picks the Cursors tool.
    await key('Escape');
    await key('g', (s) => s.figure.showGrid === !gp);
    await page.click('[data-testid=plotter-tool-pan]');
    const c = await hover(page, 0.5, 0.6);
    b = await readState(page);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(c.x - i * 15, c.y);
    await page.mouse.up();
    const panned = await settle(page, b, (s) => s.figure.xLim && !same(s.figure.xLim, p0.figure.xLim));
    if (!panned.ok) { expect('F3 setup: a Pan tool drag pans', ['xLim did not change']); return; }
    const up = await key('Control+z', (s) => s.figure.showGrid === gp && same(s.figure.xLim, panned.state.figure.xLim));
    expectFail('F3', 'Ctrl+Z after a pan undoes the edit before it, not the pan', [up.ok ? '' : `after Ctrl+Z: grid ${up.state.figure.showGrid === gp ? 'undone' : 'still toggled'}, xLim ${same(up.state.figure.xLim, panned.state.figure.xLim) ? 'kept' : 'moved back'}`]);
  } finally {
    await closeArea('undo', context, page);
  }
}
