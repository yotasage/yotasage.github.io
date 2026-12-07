// T1 on the plotter (research.md §6): open gen-raw-50MB.raw, show V(out), read its 10–90 % rise time.
// The measurement chips along the bottom of the plot (U4b) show the active trace's Rise (10–90%) (median over every
// edge of the full trace, levels from the page's own histogram estimate). A person makes V(out) the active trace by
// clicking its row in the Traces tab and reads the chip; when V(out) is already active those two clicks are not
// needed and not counted. The Overshoot tile of the closed dock is read for the check only (not counted): the bench
// works out the levels the page used from it. Returns the counted actions, the page's work and the value read.

import { openArea } from '../ui-lib.mjs';
import { clickCounted, newSession, openThroughDialog, parseSi, tileText } from './session.mjs';
import { T1 } from './data.mjs';

/** In-page: the chips measure trace `id`, are not busy, and show a rise time. */
const MEASURED = (id) => {
  const g = document.querySelector('[data-testid=plotter-meas-chips]');
  return !!g && g.dataset.trace === id && g.getAttribute('aria-busy') !== 'true' && !!g.querySelector('[data-testid=plotter-chip-rise]');
};

export async function plotterT1(browser, base) {
  const { context, page } = await openArea(browser, base, 'bench:T1');
  const s = newSession(page);
  const tw = performance.now();
  try {
    await openThroughDialog(s, [T1.file], 'open the .raw and draw it');
    const chips = page.locator('[data-testid=plotter-meas-chips]');
    await chips.waitFor({ timeout: 30000 });
    // The chips' group is labelled "… · <active trace>".
    let vout = (await chips.getAttribute('aria-label')).endsWith('· V(out)') ? await chips.getAttribute('data-trace') : null;
    if (!vout) {
      await clickCounted(s, page.locator('[data-testid=sidebar-tab-traces]'), 'Traces tab');
      const row = page.locator('[data-testid=plotter-trace-row]', { has: page.locator('[class*=traceLabel]', { hasText: /^V\(out\)$/ }) }).first();
      vout = await row.getAttribute('data-trace-id', { timeout: 10000 });
      if (!vout) throw new Error('no V(out) row in the trace list');
      await s.timed('measure V(out)', () => clickCounted(s, row, 'V(out) in the trace list'), MEASURED, vout);
    } else {
      await s.timed('measure V(out)', async () => {}, MEASURED, vout);
    }
    const riseText = (await page.locator('[data-testid=plotter-chip-rise] [class*=measChipValue]').textContent()).trim();

    // For the check only (not counted): the Overshoot tile in the dock's Measurements tab.
    await page.click('[data-testid=plotter-status-tab-measurements]');
    await page.waitForFunction((id) => {
      const b = document.querySelector('[data-testid=plotter-analysis-trace]');
      const busy = document.querySelector('[data-testid=plotter-meas-jobs]')?.getAttribute('aria-busy') === 'true';
      return !!b?.offsetParent && !busy && !!document.querySelector('[data-meas=rise]');
    }, vout, { timeout: 30000 });
    const overshoot = await tileText(page, 'Overshoot');
    const dockRise = await tileText(page, 'Rise (10–90%)');
    return { s, wallMs: performance.now() - tw, riseText, rise: parseSi(riseText), dockRise, overshootPct: parseFloat(overshoot) };
  } finally {
    await context.close().catch(() => {});
  }
}
