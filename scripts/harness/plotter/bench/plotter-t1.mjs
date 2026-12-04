// T1 on the plotter (research.md §6): open gen-raw-50MB.raw, show V(out), read its 10–90 % rise time.
// Today: the trace list shows every variable at once, so "show V(out)" means making it the Analysis card's active
// trace, whose Rise (10–90%) tile is the measurement (median over every edge of the full trace, levels from the
// page's own histogram estimate). Returns the counted actions, the page's work and the value read.

import { openArea } from '../ui-lib.mjs';
import { TILE_HAS_VALUE, card, newSession, openThroughDialog, parseSi, tileText } from './session.mjs';
import { T1 } from './data.mjs';

export async function plotterT1(browser, base) {
  const { context, page } = await openArea(browser, base, 'bench:T1');
  const s = newSession(page);
  const tw = performance.now();
  try {
    await openThroughDialog(s, [T1.file], 'open the .raw and draw it');
    await page.waitForFunction(TILE_HAS_VALUE, 'Rise (10–90%)', { timeout: 30000 });
    const c = card(page);
    await c.scrollIntoViewIfNeeded();
    s.act('scroll', 'down to the Analysis card');
    const active = c.locator('select').first();
    const vout = await active.evaluate((el) => [...el.options].find((o) => o.textContent.trim() === 'V(out)')?.value);
    s.act('click', 'Active trace list');
    s.act('click', 'V(out)');
    await s.timed('measure V(out)', () => active.selectOption(vout), () => {
      const l = [...document.querySelectorAll('section *')].find((e) => e.children.length === 0 && /^Cursor A \(V\(out\)\)$/.test(e.textContent.trim()));
      return !!l;
    });
    const riseText = await tileText(page, 'Rise (10–90%)');
    const overshoot = await tileText(page, 'Overshoot');
    return { s, wallMs: performance.now() - tw, riseText, rise: parseSi(riseText), overshootPct: parseFloat(overshoot) };
  } finally {
    await context.close().catch(() => {});
  }
}
