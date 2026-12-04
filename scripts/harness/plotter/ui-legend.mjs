// npm run ui, area "legend": the legend list of the Figure & code tab (StyleAndAxesPanel). The legend is found as
// the pixels that differ between the canvas with the legend hidden and shown; the quadrant holding most of them is
// where it is drawn. F1 (fixed in B1): the list offers the LegendPosition values themselves, and a workspace saved
// with the old names (`bottom-left`, …, `hidden`) loads with the new ones. F14 (fixed in B1): in stacked lanes one
// legend lists every lane's traces, lane by lane, so its box is taller than the overlaid one.

import { expect, section } from './lib.mjs';
import { closeArea, diffBox, frames, openArea, openFiles, readState, settle, snap } from './ui-lib.mjs';

// A tall viewport, so the list, the canvas and the toolbar are all on screen and choosing never scrolls the page.
const VIEW = { width: 1440, height: 1800 };

export async function runLegend(browser, base) {
  section('legend');
  const { context, page } = await openArea(browser, base, 'legend', { viewport: VIEW });
  try {
    await page.getByRole('tab', { name: 'Figure & code' }).click();
    const list = page.locator('[data-testid=plotter-legend-position]').first();
    await list.waitFor({ timeout: 5000 });
    const choose = async (value, shot) => {
      const before = await readState(page);
      await list.selectOption(value);
      const st = await settle(page, before, (s) => (value === 'none' ? !s.figure.showLegend : s.figure.showLegend && s.figure.legendPos === value));
      await frames(page);
      await snap(page, shot);
      return st.state.figure;
    };
    const values = await list.evaluate((el) => [...el.options].map((o) => o.value));
    const want = ['upper-right', 'upper-left', 'lower-right', 'lower-left', 'outside-top', 'none'];
    expect('legend list offers the LegendPosition values', [values.join(',') === want.join(',') ? '' : `offers ${values.join(', ')}`], values.join(', '));
    await choose('none', 'hidden');
    const corners = [['upper-right', 'tr'], ['upper-left', 'tl'], ['lower-right', 'br'], ['lower-left', 'bl']];
    let overlayBox = null;
    for (const [value, quadrant] of corners) {
      const fig = await choose(value, value);
      const d = await diffBox(page, 'hidden', value);
      if (value === 'upper-right') overlayBox = d;
      expect(`legend "${value}" is drawn at that corner`, [
        d.count < 200 ? `no legend drawn (${d.count} px differ from hidden)` : '',
        d.quadrant !== quadrant ? `legend drawn in quadrant ${d.quadrant} (${Math.round(d.share * 100)} % of ${d.count} px), not ${quadrant}; figure.legendPos is '${fig.legendPos}'` : '',
      ], `quadrant ${d.quadrant}, ${d.count} px`);
    }
    const out = await choose('outside-top', 'outside-top');
    const d = await diffBox(page, 'hidden', 'outside-top');
    expect('legend "outside-top" is drawn above the plot', [d.count < 200 ? `no legend drawn (${d.count} px)` : '', d.y0 > 60 ? `topmost changed pixel at y ${d.y0}` : ''], `rows ${d.y0}–${d.y1}, legendPos '${out.legendPos}'`);
    await choose('upper-right', 'shown-again');
    const fig = await choose('none', 'hidden-again');
    const h = await diffBox(page, 'hidden', 'hidden-again');
    expect('legend "Hidden" hides the legend', [h.count > 50 ? `${h.count} px still differ from the first hidden canvas` : '', fig.showLegend ? 'showLegend still true' : ''], 'showLegend false, canvas equals the hidden one');
    await choose('upper-right', 'before-ws');

    // F1: workspaces saved by older versions carry the old names; they load as the new ones (lib/plotter/legend.ts).
    for (const [old, now, quadrant] of [['bottom-left', 'lower-left', 'bl'], ['hidden', 'none', null]]) {
      const autosave = await page.evaluate(() => localStorage.getItem('ys.plotter.autosave.v1'));
      const w = JSON.parse(autosave);
      w.figure = { ...w.figure, legendPos: old, showLegend: true, legendOffset: null };
      const before = await readState(page);
      const r = await openFiles(page, [{ name: `legend-${old}.ysplot.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(w)) }], 20000);
      const st = await settle(page, before, (s) => s.figure.legendPos === now || (now === 'none' && !s.figure.showLegend));
      await page.getByRole('tab', { name: 'Figure & code' }).click();
      await frames(page);
      await snap(page, `ws-${old}`);
      const shown = await list.inputValue();
      const problems = [
        r.done?.ok ? '' : `not loaded: ${r.done ? r.done.error : 'no answer within 20 s'}`,
        st.state.figure.legendPos === now || (now === 'none' && !st.state.figure.showLegend) ? '' : `figure.legendPos '${st.state.figure.legendPos}', showLegend ${st.state.figure.showLegend}`,
        shown === now ? '' : `the list shows '${shown}'`,
      ];
      if (quadrant) {
        const q = await diffBox(page, 'hidden', `ws-${old}`);
        if (q.quadrant !== quadrant) problems.push(`legend drawn in quadrant ${q.quadrant} (${q.count} px), not ${quadrant}`);
      } else {
        const q = await diffBox(page, 'hidden', `ws-${old}`);
        if (q.count > 50) problems.push(`${q.count} px differ from the hidden canvas`);
      }
      expect(`workspace with the old legend value "${old}" loads as "${now}"`, problems, `legendPos '${st.state.figure.legendPos}', showLegend ${st.state.figure.showLegend}, list '${shown}'`);
    }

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
    await choose('upper-right', 'st-shown');
    await choose('none', 'st-hidden');
    const s = await diffBox(page, 'st-hidden', 'st-shown');
    const hOverlay = overlayBox.y1 - overlayBox.y0, hStacked = s.count ? s.y1 - s.y0 : 0;
    expect("stacked lanes: the legend lists every lane's traces", [hStacked >= hOverlay ? '' : `legend ${hStacked} px tall stacked, ${hOverlay} px overlaid with the same four traces`], `${hStacked} px tall stacked (with the lane separator), ${hOverlay} px overlaid`);
  } finally {
    await closeArea('legend', context, page);
  }
}
