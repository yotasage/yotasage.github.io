// npm run ui, area "undoremove" (INL step W3b, BL462): "Remove …" in the Data tab is one undo entry that brings the
// dataset back. On the first example (3 datasets): remove the second, Ctrl+Z gives 3 datasets with the removed one's
// traces drawn as before (the canvas as it was, the autosave's samples of it), Ctrl+Y gives 2, Ctrl+Z 3 again. A new
// edit after that Undo keeps the dataset (the redo is gone). Removed again, the data core keeps it while the remove can
// be undone, and frees it once the remove has fallen off the history's cap (100 entries: 100 grid toggles with G).

import { expect, note, section } from './lib.mjs';
import { closeArea, diffBox, frames, openArea, readAutosave, readState, settle, snap, waitFor } from './ui-lib.mjs';

const REMOVE = '[data-testid=plotter-data-panel] button[title="Remove run"]';

export async function runUndoRemove(browser, base) {
  section('undoremove');
  const { context, page } = await openArea(browser, base, 'undoremove');
  try {
    const key = async (k, pred) => {
      await page.evaluate(() => document.activeElement?.blur?.());
      const b = await readState(page);
      await page.keyboard.press(k);
      return settle(page, b, pred);
    };
    const count = () => page.locator(REMOVE).count();
    const saved = async () => JSON.parse((await readAutosave(page)) ?? '{}').datasetKeys?.length ?? -1;
    // Whether the data core holds dataset `id`: a formula over it answers "no dataset …" once the core has dropped it.
    const coreHas = (id) => page.evaluate((id) => window.__plotter.formula('1', id, [id]).then(() => true, (e) => !/no dataset/.test(String(e?.message))), id);
    const hasTraces = (s, id) => (s?.traces ?? []).some((tr) => tr.datasetId === id);

    await page.click('[data-testid=sidebar-tab-data]');
    await page.waitForSelector(REMOVE, { timeout: 5000 });
    const s0 = await readState(page);
    const n0 = await count();
    await frames(page);
    const shot0 = await snap(page, 'w3b-before');
    // The second dataset's id: the one whose traces go with its Remove.
    const ids0 = [...new Set(s0.traces.map((tr) => tr.datasetId))];
    await page.locator(REMOVE).nth(1).click();
    const r1 = await settle(page, s0, (s) => s.traces.length < s0.traces.length);
    const gone = ids0.find((id) => !hasTraces(r1.state, id)) ?? '';
    await waitFor(page, async () => (await count()) === n0 - 1, 3000);
    const n1 = await count();
    expect('W3b setup: the first example has 3 datasets; Remove takes one and its traces', [
      n0 === 3 ? '' : `${n0} datasets at the start`,
      n1 === 2 ? '' : `${n1} datasets after Remove`,
      gone ? '' : 'no dataset lost its traces',
    ], `removed ${gone}, ${s0.traces.length - r1.state.traces.length} trace(s) with it`);
    expect('W3b while the remove can be undone, the data core keeps the dataset', [(await coreHas(gone)) ? '' : 'the core has dropped it']);

    // Undo: the dataset is back with its traces, drawing as before.
    const u1 = await key('Control+z', (s) => hasTraces(s, gone));
    await waitFor(page, async () => (await count()) === 3, 3000);
    await waitFor(page, async () => (await saved()) === 3, 3000);
    await frames(page);
    const shot1 = await snap(page, 'w3b-undone');
    const d = await diffBox(page, 'w3b-before', 'w3b-undone');
    const full = JSON.parse((await readAutosave(page, true)) ?? '{}');
    const back = (full.datasets ?? []).find((x) => x.id === gone);
    const samples = back ? Math.min(...back.channels.map((c) => c.values.length)) : 0;
    expect('W3b Ctrl+Z: 3 datasets, the removed one back with its traces drawing its data', [
      u1.ok ? '' : 'its traces are not back',
      (await count()) === 3 ? '' : `${await count()} datasets in the Data tab`,
      (await saved()) === 3 ? '' : `${await saved()} datasets in the autosave`,
      samples > 0 ? '' : `the autosave holds ${back ? 'no samples' : 'no copy'} of it`,
      d.count <= shot0.w * shot0.h * 0.002 ? '' : `the canvas differs from before the remove in ${d.count} px`,
    ], `${samples} samples per channel; canvas ${d.count} px off the picture before (chromatic ${shot0.chromatic} → ${shot1.chromatic})`);

    // Redo removes it again, Undo brings it back again.
    const y1 = await key('Control+y', (s) => !hasTraces(s, gone));
    await waitFor(page, async () => (await count()) === 2, 3000);
    const nRedo = await count();
    const u2 = await key('Control+z', (s) => hasTraces(s, gone));
    await waitFor(page, async () => (await count()) === 3, 3000);
    const nUndo2 = await count();
    expect('W3b Ctrl+Y gives 2 datasets, Ctrl+Z again 3', [
      y1.ok && nRedo === 2 ? '' : `after Ctrl+Y: ${nRedo} datasets, traces ${y1.ok ? 'gone' : 'still there'}`,
      u2.ok && nUndo2 === 3 ? '' : `after Ctrl+Z: ${nUndo2} datasets, traces ${u2.ok ? 'back' : 'missing'}`,
    ]);

    // A new edit after the Undo: the redo branch goes, the dataset stays.
    const g0 = (await readState(page)).figure.showGrid;
    await key('g', (s) => s.figure.showGrid === !g0);
    expect('W3b a new edit after the Undo keeps the dataset (in the list and in the core); Redo has nothing left', [
      (await count()) === 3 ? '' : `${await count()} datasets`,
      (await coreHas(gone)) ? '' : 'the core has dropped it',
      (await page.locator('[data-testid=plotter-redo]').first().isDisabled()) ? '' : 'Redo is still enabled',
    ]);

    // Removed again, then 100 more edits: the remove falls off the cap and the core frees the dataset.
    const s2 = await readState(page);
    await page.click('[data-testid=sidebar-tab-data]');
    // Undo put it back at its place: the second row again.
    await page.locator(REMOVE).nth(1).click();
    const r2 = await settle(page, s2, (s) => !hasTraces(s, gone));
    const removedAgain = r2.ok;
    const heldAfterRemove = await coreHas(gone);
    await page.evaluate(() => document.activeElement?.blur?.());
    const t0 = Date.now();
    // One press a frame: the key's action reads the figure of the last render.
    for (let i = 0; i < 100; i++) {
      await page.keyboard.press('g');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    const g1 = (await readState(page)).figure.showGrid;
    await settle(page, s2, (s) => s.figure.showGrid === g1, 5000);
    const freed = await waitFor(page, async () => !(await coreHas(gone)), 5000);
    expect('W3b removed again it is kept, and once the remove has fallen off the history (100 edits) the core frees it', [
      removedAgain ? '' : 'could not remove it again',
      heldAfterRemove ? '' : 'the core dropped it at once',
      freed ? '' : 'the core still holds it after 100 edits',
      (await count()) === 2 ? '' : `${await count()} datasets in the list`,
    ], `100 edits in ${Date.now() - t0} ms`);
    note('W3b', `dataset ${gone}`);
  } finally {
    await closeArea('undoremove', context, page);
  }
}
