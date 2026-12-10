// Step V6a of docs/inl-dnl/milestones-2.md, called by area plotview of npm run ui: the legend and what shares its room.
// The hover readout of a result chart moves under the legend where it would cover it (the legend in the top right, the
// pointer under it) and stays at the top elsewhere; a legend with more entries than half its room holds folds the rest
// into "+ n more" (BL430), which opens the Traces tab listing every trace (the 1M fixture's 13 runs on the Runs chart at
// 1440×560). Saves v6a-inl-hover-legend.png and v6a-runs-legend.png for the coordinator.
import { legendOf } from './ui-plotlooks.mjs';
import { chartTab } from './ui-strip.mjs';

const CHART = '[data-testid=inl-chart]';
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The readout's and the legend's rects in the chart box, and whether the readout was moved. */
const readoutRects = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-testid=inl-chart]');
    const ro = document.querySelector('[data-testid=inl-chart-hover]');
    if (!box || !ro || !box.dataset.legend) return null;
    const b = box.getBoundingClientRect();
    const r = ro.getBoundingClientRect();
    const L = JSON.parse(box.dataset.legend);
    return { ro: { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }, lg: { x: L.x, y: L.y, w: L.w, h: L.h }, corner: L.corner, avoid: ro.hasAttribute('data-avoid') };
  });

/** On the INL chart shown: the readout clear of a legend in the top right, and at the top away from it. */
export async function checkReadout(h, page, OUT, join) {
  const { ok } = h;
  let g = await legendOf(page, CHART);
  let moved = false;
  if (g && g.L.corner !== 'tr') {
    // Dragged by its padding to the top right (clamped there: fx 1, fy 0).
    await page.mouse.move(g.rect.x + g.L.x + 2, g.rect.y + g.L.y + 2);
    await page.mouse.down();
    await page.mouse.move(g.rect.x + g.L.x + 200, g.rect.y + g.L.y - 200, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    g = await legendOf(page, CHART);
    moved = true;
  }
  if (!g) return void ok(false, 'example INL: a legend to keep the readout clear of', 'no legend');
  // Under the legend's right end, well inside the plot: the readout (right-aligned at the pointer) reaches the legend.
  await page.mouse.move(g.rect.x + g.L.x + g.L.w - 6, g.rect.y + g.L.y + g.L.h + 60);
  await page.waitForSelector('[data-testid=inl-chart-hover]', { timeout: 4000 }).catch(() => null);
  await page.waitForTimeout(150);
  const under = await readoutRects(page);
  await page.screenshot({ path: join(OUT, 'v6a-inl-hover-legend.png'), clip: { x: Math.max(0, g.rect.x + g.L.x + g.L.w - 560), y: Math.max(0, g.rect.y - 10), width: 600, height: 200 } });
  ok(!!under && under.avoid && !overlap(under.ro, under.lg) && under.ro.y >= under.lg.y + under.lg.h,
    'example INL: with the legend in the top right and the pointer under it, the hover readout sits under the legend, not over it', JSON.stringify(under));
  // On the left of the plot: the readout at the top as before.
  const box = await page.locator(CHART).boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.waitForTimeout(150);
  const left = await readoutRects(page);
  ok(!!left && !left.avoid && !overlap(left.ro, left.lg) && left.ro.y < 10, 'example INL: away from the legend the readout stays at the top', JSON.stringify(left));
  await page.mouse.move(box.x - 20, box.y - 20);
  if (moved) {
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
  }
}

/** BL430: the 1M fixture's Runs chart at 1440×560: the legend folds into "+ n more", which opens the Traces tab. */
export async function checkLongLegend(h, browser, base, OUT, join) {
  const { ok, openPage } = h;
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 560 } }, '?inlFixture=1M');
  const page = o.page;
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false' && document.querySelector('[data-testid=inl-chart-more-wrap]'), null, { timeout: 90000 }).catch(() => null);
  const went = await chartTab(page, 'runs');
  const g = went
    ? await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid=inl-chart]');
      return e?.dataset.kind === 'runs' && e.dataset.legend ? JSON.parse(e.dataset.legend) : null;
    }, null, { timeout: 15000 }).then((x) => x.jsonValue(), () => null)
    : null;
  const count = await page.evaluate(() => +(document.querySelector('[data-testid=inl-chart-traces-wrap]')?.dataset.count ?? 0));
  const room = await page.evaluate(() => {
    const v = document.querySelector('[data-testid=inl-chart]')?.dataset.viewPanels ?? '';
    const ps = v.split(';').filter(Boolean).map((q) => q.split(',')).map((f) => ({ y: +f[2], h: +f[4] }));
    const y0 = Math.min(...ps.map((p) => p.y));
    const y1 = Math.max(...ps.map((p) => p.y + p.h));
    return y1 - y0;
  });
  await page.screenshot({ path: join(OUT, 'v6a-runs-legend.png') });
  ok(!!g && !!g.more && g.rows.length + g.more.n === count && count >= 13 && g.h <= room * 0.5 + 0.5,
    '1M fixture Runs at 1440×560: the legend takes at most half its room, the rest folded into "+ n more"', g ? `${g.rows.length} rows + ${g.more?.n ?? 0} more of ${count} traces, ${g.h} px of ${Math.round(room)} px; "${g.more?.label ?? ''}"` : 'no legend');
  if (g?.more) {
    const box = await page.locator(CHART).boundingBox();
    await page.mouse.click(box.x + g.more.rect.x + 8, box.y + g.more.rect.y + g.more.rect.h / 2);
    const listed = await page.waitForFunction(() => {
      const tab = document.querySelector('[data-testid=inl-left-panel-traces]:not([hidden]) [data-testid=inl-traces-list]');
      return tab ? tab.querySelectorAll('[data-testid=inl-trace-row]').length : 0;
    }, null, { timeout: 8000 }).then((x) => x.jsonValue(), () => 0);
    ok(listed === count, '1M fixture Runs: a click on "+ n more" opens the left panel’s Traces tab with every trace (W5b)', `${listed} of ${count}`);
  }
  ok(o.rec.errors.length === 0, '1M fixture Runs: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
