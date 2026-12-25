// npm run ui, area "keyburst" (BL465): edit keys that come faster than the page gets a turn do not stop it. After the
// steps the fault was found with (on the first example: Remove of the second dataset, Ctrl+Z, Ctrl+Y, Ctrl+Z, G), keys
// are sent with nothing between them (every press handed to the browser before the first is answered, so the page
// handles them back to back, as it does keys that queued up behind slow work): 150 × G, 150 × Ctrl+Z and Ctrl+Y in
// turn, 100 × Ctrl+Z. The page must throw nothing (React's "Maximum update depth exceeded", error #185, stopped it
// after 50 such keys: an effect set state after every edit, see usePlotterSession.ts), keep the plot, show "Saved"
// again, and still answer a key and Ctrl+Z with its status line.

import { expect, section } from './lib.mjs';
import { CANVAS, closeArea, frames, openArea, readState, settle, waitFor } from './ui-lib.mjs';

const REMOVE = '[data-testid=plotter-data-panel] button[title="Remove run"]';
const SAVE = '[data-testid=plotter-save-state]';

export async function runKeyBurst(browser, base) {
  section('keyburst');
  const { context, page } = await openArea(browser, base, 'keyburst');
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    const key = async (k, pred) => {
      await page.evaluate(() => document.activeElement?.blur?.());
      const b = await readState(page);
      await page.keyboard.press(k);
      return settle(page, b, pred);
    };
    const hasTraces = (s, id) => (s?.traces ?? []).some((tr) => tr.datasetId === id);
    const alive = async () => (await page.locator(CANVAS).isVisible().catch(() => false)) && (await page.locator('[data-testid=plotter-undo]').first().isVisible().catch(() => false));
    const saved = () => waitFor(page, async () => (await page.locator(SAVE).getAttribute('data-state').catch(() => null)) === 'saved', 8000);
    let seen = 0;
    /** The errors since the last call, shortened. */
    const fresh = () => {
      const list = errors.slice(seen).map((e) => e.split('\n')[0].slice(0, 200));
      seen = errors.length;
      return list;
    };
    /** `keys` in turn, `n` presses in all, every one sent before the first is answered. */
    const burst = async (keys, n) => {
      await page.evaluate(() => document.activeElement?.blur?.());
      const t0 = Date.now();
      await Promise.all(Array.from({ length: n }, (_, i) => page.keyboard.press(keys[i % keys.length])));
      const ms = Date.now() - t0;
      await frames(page);
      return ms;
    };

    // The steps before the bursts.
    await page.click('[data-testid=sidebar-tab-data]');
    await page.waitForSelector(REMOVE, { timeout: 5000 });
    const s0 = await readState(page);
    const ids0 = [...new Set(s0.traces.map((tr) => tr.datasetId))];
    await page.locator(REMOVE).nth(1).click();
    const r1 = await settle(page, s0, (s) => s.traces.length < s0.traces.length);
    const gone = ids0.find((id) => !hasTraces(r1.state, id)) ?? '';
    const u1 = await key('Control+z', (s) => hasTraces(s, gone));
    const y1 = await key('Control+y', (s) => !hasTraces(s, gone));
    const u2 = await key('Control+z', (s) => hasTraces(s, gone));
    const g0 = (await readState(page)).figure.showGrid;
    const g1 = await key('g', (s) => s.figure.showGrid === !g0);
    expect('BL465 setup: Remove, Ctrl+Z, Ctrl+Y, Ctrl+Z and G on the first example', [
      gone ? '' : 'Remove took no dataset',
      u1.ok && y1.ok && u2.ok ? '' : `undo ${u1.ok}, redo ${y1.ok}, undo ${u2.ok}`,
      g1.ok ? '' : 'G did not toggle the grid',
      ...fresh(),
    ]);

    const msG = await burst(['g'], 150);
    expect('BL465 150 presses of G with nothing between them: no page error, the plot is still there', [...fresh(), (await alive()) ? '' : 'the plot is gone'], `150 presses in ${msG} ms`);
    const okSaved = await saved();
    expect('BL465 after the burst the status line says "Saved" again', [okSaved ? '' : `the save state is "${await page.locator(SAVE).getAttribute('data-state').catch(() => null)}"`]);

    const msZY = await burst(['Control+z', 'Control+y'], 150);
    expect('BL465 150 presses of Ctrl+Z and Ctrl+Y in turn: no page error, the plot is still there', [...fresh(), (await alive()) ? '' : 'the plot is gone'], `150 presses in ${msZY} ms`);
    const msZ = await burst(['Control+z'], 100);
    const undoLeft = !(await page.locator('[data-testid=plotter-undo]').first().isDisabled());
    expect('BL465 100 presses of Ctrl+Z: no page error, the plot is still there, the history is at its start', [
      ...fresh(),
      (await alive()) ? '' : 'the plot is gone',
      undoLeft ? 'Undo is still enabled' : '',
    ], `100 presses in ${msZ} ms`);

    // The page still answers: Ctrl+Y redoes a step with its status line, a G toggles the grid and Ctrl+Z takes it back.
    await saved();
    const before = await readState(page);
    await page.keyboard.press('Control+y');
    const status = await waitFor(page, async () => ((await page.locator('[data-testid=plotter-undo-status]').first().textContent().catch(() => '')) ?? '').trim(), 3000);
    await settle(page, before);
    await saved();
    const g2 = (await readState(page))?.figure.showGrid;
    const k = await key('g', (s) => s.figure.showGrid === !g2);
    const z = await key('Control+z', (s) => s.figure.showGrid === g2);
    expect('BL465 after the bursts Ctrl+Y shows its status line, a G toggles the grid and Ctrl+Z takes it back', [
      status ? '' : 'no status line after Ctrl+Y',
      k.ok ? '' : `G left the grid ${k.state?.figure.showGrid ? 'on' : 'off'}`,
      z.ok ? '' : `Ctrl+Z left the grid ${z.state?.figure.showGrid ? 'on' : 'off'}`,
      errors.length === 0 ? '' : `${errors.length} error(s) in all`,
    ], `status "${status || ''}"`);
    // KEYBURST_ERRORS=1: the full text of what the page threw (a development build names the component).
    if (process.env.KEYBURST_ERRORS && errors.length) console.log(errors.map((e) => e.slice(0, 6000)).join('\n---\n'));
  } finally {
    await closeArea('keyburst', context, page);
  }
}
