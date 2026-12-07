// T3 on the plotter (research.md §6): two captures of the same signal (t3-capture-a/b.csv), aligned on the rising
// edge, their difference shown. Since N4 a person opens capture B's Inspector (Traces tab, its Inspect button),
// clicks "Align to…" (the dialog moves B onto the trace of the other file, on an edge, by default), Apply, then "Add
// difference" and Done. The page's work is timed from each click to what it shows: the preview's shift, the applied
// offset, the difference trace. Returns the actions, the work, the shift applied and the difference trace's RMS from
// the Statistics tab (read for the check only, not counted).

import { join } from 'node:path';
import { openArea, readState, waitFor } from '../ui-lib.mjs';
import { BENCH, T3 } from './data.mjs';
import { TILE_HAS_VALUE, clickCounted, newSession, openThroughDialog, parseSi, tileText } from './session.mjs';

export async function plotterT3(browser, base) {
  const { context, page } = await openArea(browser, base, 'bench:T3');
  const s = newSession(page);
  const tw = performance.now();
  try {
    await openThroughDialog(s, T3.files.map((f) => join(BENCH, f)), 'open both captures and draw them');

    await clickCounted(s, page.locator('[data-testid=sidebar-tab-traces]'), 'Traces tab');
    await clickCounted(s, page.locator('[data-testid=plotter-trace-inspect]').nth(1), 'Inspect capture B');
    const align = page.locator('[data-testid=plotter-inspector-align]');
    await align.waitFor({ timeout: 10000 });
    const preview = () => {
      const e = document.querySelector('[data-testid=plotter-align-preview]');
      return !!e && (e.dataset.state === 'done' || e.dataset.state === 'failed');
    };
    await s.timed('align preview (shift on the edge)', () => clickCounted(s, align, 'Align to… in the Inspector'), preview);
    const pv = await page.evaluate(() => {
      const e = document.querySelector('[data-testid=plotter-align-preview]');
      return { state: e.dataset.state, shift: Number(e.dataset.shift), offset: Number(e.dataset.offset), reason: e.dataset.reason, text: e.textContent };
    });
    if (pv.state !== 'done') throw new Error(`the Align dialog could not align: ${pv.reason} "${pv.text}"`);

    await s.timed('apply the alignment', () => clickCounted(s, page.locator('[data-testid=plotter-align-apply]'), 'Apply'),
      () => !!document.querySelector('[data-testid=plotter-align-applied]'));
    const nTraces = await page.locator('[data-testid=plotter-trace-row]').count();
    await s.timed('difference trace', () => clickCounted(s, page.locator('[data-testid=plotter-align-diff]'), 'Add difference'),
      (n) => document.querySelectorAll('[data-testid=plotter-trace-row]').length > n, nTraces);
    await clickCounted(s, page.locator('[data-testid=plotter-align-close]'), 'Done');

    // For the check only (not counted): B's offset as saved, and the difference trace's RMS from the Statistics tab.
    const st = (await waitFor(page, async () => {
      const x = await readState(page);
      return x?.traces?.some((t) => t.expression) && x.traces.some((t) => Math.abs((t.xOffset ?? 0) - pv.offset) < 1e-15) ? x : null;
    }, 5000)) || (await readState(page));
    const b = st.traces[1];
    await page.locator('[data-testid=plotter-trace-row]', { has: page.locator('[class*=fxTag]') }).first().click();
    await page.click('[data-testid=plotter-status-tab-stats]');
    await page.waitForFunction(TILE_HAS_VALUE, 'RMS', { timeout: 10000 }).catch(() => {});
    const rms = parseSi(await tileText(page, 'RMS'));
    const delay = -(b.xOffset ?? 0);
    const traces = st.traces.map((t) => ({ label: t.label, xOffset: t.xOffset ?? 0, expression: t.expression ?? null }));
    return { s, wallMs: performance.now() - tw, delayText: `shift ${(pv.shift * 1e9).toFixed(2)} ns`, delay, rms, traces, preview: pv };
  } finally {
    await context.close().catch(() => {});
  }
}
