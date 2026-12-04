// npm run ui, area "legend": the legend list of the Figure & code tab (StyleAndAxesPanel). The legend is found as
// the pixels that differ between the canvas with the legend hidden and shown; the quadrant holding most of them is
// where it is drawn. F1: the corner values the list writes are not LegendPosition values, so every corner is drawn at
// the top right. F14: in stacked lanes the legend lists only the first lane's traces, so its box is shorter.

import { expect, expectFail, note, section } from './lib.mjs';
import { closeArea, diffBox, frames, openArea, readState, settle, snap } from './ui-lib.mjs';

// A tall viewport, so the list, the canvas and the toolbar are all on screen and choosing never scrolls the page.
const VIEW = { width: 1440, height: 1800 };

export async function runLegend(browser, base) {
  section('legend');
  const { context, page } = await openArea(browser, base, 'legend', { viewport: VIEW });
  try {
    await page.getByRole('tab', { name: 'Figure & code' }).click();
    const list = page.locator('select:has(option[value="outside-top"])').first();
    await list.waitFor({ timeout: 5000 });
    const choose = async (value, shot) => {
      const before = await readState(page);
      await list.selectOption(value);
      const st = await settle(page, before, (s) => (value === 'hidden' ? !s.figure.showLegend : s.figure.showLegend && s.figure.legendPos === value));
      await frames(page);
      await snap(page, shot);
      return st.state.figure;
    };
    await choose('hidden', 'hidden');
    const corners = [['top-right', 'tr'], ['top-left', 'tl'], ['bottom-right', 'br'], ['bottom-left', 'bl']];
    let overlayBox = null;
    for (const [value, quadrant] of corners) {
      const fig = await choose(value, value);
      const d = await diffBox(page, 'hidden', value);
      if (value === 'top-right') overlayBox = d;
      const problems = [
        d.count < 200 ? `no legend drawn (${d.count} px differ from hidden)` : '',
        d.quadrant !== quadrant ? `legend drawn in quadrant ${d.quadrant} (${Math.round(d.share * 100)} % of ${d.count} px), not ${quadrant}; figure.legendPos is '${fig.legendPos}'` : '',
      ];
      // 'top-right' is not a LegendPosition either, but the default branch of computeLegendBox draws at the top right.
      if (value === 'top-right') expect(`legend "${value}" is drawn at that corner`, problems, `quadrant ${d.quadrant}, ${d.count} px (by the default branch: legendPos '${fig.legendPos}')`);
      else expectFail('F1', `legend "${value}" is drawn at that corner`, problems);
    }
    const out = await choose('outside-top', 'outside-top');
    const d = await diffBox(page, 'hidden', 'outside-top');
    expect('legend "outside-top" is drawn above the plot', [d.count < 200 ? `no legend drawn (${d.count} px)` : '', d.y0 > 60 ? `topmost changed pixel at y ${d.y0}` : ''], `rows ${d.y0}–${d.y1}, legendPos '${out.legendPos}'`);
    await choose('top-right', 'shown-again');
    const fig = await choose('hidden', 'hidden-again');
    const h = await diffBox(page, 'hidden', 'hidden-again');
    // F1 says Hidden does nothing too; the handler maps 'hidden' to showLegend: false, which hides it.
    expect('legend "Hidden" hides the legend', [h.count > 50 ? `${h.count} px still differ from the first hidden canvas` : '', fig.showLegend ? 'showLegend still true' : ''], 'showLegend false, canvas equals the hidden one');

    // F14: stacked lanes. The overlaid legend lists the four preset traces; stacked, it should list them all too.
    // The right Inspector's lane list of the selected trace (V(out) — TT) moves it to lane 2, which stacks the plot.
    const lane = page.locator('[data-testid=plotter-right-inspector] select:has(option[value="0"]):has(option[value="3"])').first();
    const b0 = await readState(page);
    await lane.selectOption('1');
    await settle(page, b0, (st) => st.traces.some((t) => t.subplot === 1));
    // The lane list does not stack the plot by itself (handleMoveTraceToSubplot does; this list patches the trace).
    const b1 = await readState(page);
    if (b1.figure.subplotMode !== 'stacked') await page.locator('[data-testid=plotter-toggle-stacked]').click();
    const stacked = await settle(page, b1, (st) => st.figure.subplotMode === 'stacked' && st.traces.some((t) => t.subplot === 1));
    const lanes = stacked.state.traces.map((t) => `${t.label}: lane ${t.subplot + 1}`).join(', ');
    if (!stacked.ok) { expect('stacked lanes: setup', [`not stacked (${stacked.state.figure.subplotMode}; ${lanes})`]); return; }
    await choose('top-right', 'st-shown');
    await choose('hidden', 'st-hidden');
    const s = await diffBox(page, 'st-hidden', 'st-shown');
    const hOverlay = overlayBox.y1 - overlayBox.y0, hStacked = s.count ? s.y1 - s.y0 : 0;
    expectFail('F14', 'stacked lanes: the legend lists every lane\'s traces', [hStacked >= 0.9 * hOverlay ? '' : `legend ${hStacked} px tall stacked, ${hOverlay} px overlaid with the same four traces`]);
  } finally {
    await closeArea('legend', context, page);
  }
}
