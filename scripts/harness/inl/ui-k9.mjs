// K9 of the backlog sweep (docs/inl-dnl/notes-K9.md): the charts. Run by the area results (BL290: the predicted-DNL
// ticks on the carry bars and the pair's Bits as P and N side by side; BL436: the named major carry looked at on A0/B0;
// BL460: whole-code ticks; BL425: a zoomed chart draws only the codes about the view) and the area compare (BL269:
// the Runs map on a fixed scale and in Dark and High Contrast; BL429: the map takes no y wheel; BL426: the lines
// still drawn when zoomed, their markers by the points in view in lib/inl/k9.test.ts). BL423 and BL424 are checked in the area overview (ui-sweep.mjs) and by
// lib/inl/k9.test.ts. Saves k9-<what>-<theme>.png (≤ 1 000 px wide) in Light, Dark and High Contrast.
import { chartShow, chartTab, offered } from './ui-strip.mjs';
import { waitBox } from './ui-compare.mjs';
import { openFor } from './ui-k11.mjs';
import { panelsOf, ready, wheelAt } from './ui-plotview.mjs';

const THEMES = ['light', 'dark', 'hc'];
const CHART = '[data-testid=inl-chart]';

/** A screenshot of `sel` per theme, downscaled to at most 1 000 px wide. */
async function shots(page, sel, name, h) {
  const { OUT, join } = h;
  for (const theme of THEMES) {
    await page.evaluate((th) => {
      document.documentElement.dataset.dsTheme = th;
    }, theme);
    await page.waitForTimeout(300);
    const el = page.locator(sel).first();
    const bb = await el.boundingBox();
    const scale = bb && bb.width > 1000 ? 1000 / bb.width : 1;
    await page.evaluate((s) => {
      document.body.style.zoom = String(s);
    }, scale);
    await page.waitForTimeout(200);
    await el.screenshot({ path: join(OUT, `k9-${name}-${theme}.png`) });
    await page.evaluate(() => {
      document.body.style.zoom = '';
    });
  }
  await page.evaluate(() => {
    document.documentElement.dataset.dsTheme = 'light';
  });
}

const chartData = (page) => page.evaluate((sel) => ({ ...document.querySelector(sel)?.dataset }), CHART);

/** Waits until the results chart shows `kind` with its frame written; its dataset. */
async function kindShown(page, kind) {
  await chartTab(page, kind);
  return page
    .waitForFunction(([sel, k]) => {
      const d = document.querySelector(sel)?.dataset;
      return d && d.kind === k && d.plotW ? { ...d } : null;
    }, [CHART, kind], { timeout: 15000 })
    .then((v) => v.jsonValue(), () => null);
}

/** The owner's A0/B0 (their DNL has the carries and BL436's major carry), the example when they are absent. */
async function openOwner(h, browser, base) {
  const { openPage, waitSummary, dropFiles, ownerDir, join, existsSync, readFileSync } = h;
  const a0p = join(ownerDir, 'A0.CSV');
  const b0p = join(ownerDir, 'B0.CSV');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  if (existsSync(a0p) && existsSync(b0p)) {
    await dropFiles(o.page, [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }]);
    await waitSummary(o.page, { logs: 2 });
    return { o, what: 'owner' };
  }
  console.log(`NOTE K9: the owner's A0.CSV and B0.CSV are not in ${ownerDir}: the example instead (no carries there)`);
  await o.page.click('[data-testid=inl-start-example]');
  await waitSummary(o.page, { logs: 2, chip: false });
  return { o, what: 'example' };
}

/** The results area's part: BL290, BL436, BL460, BL425. */
export async function areaResultsK9(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K9 results (BL290, BL436, BL460, BL425)');
  const w = await openOwner(h, browser, base);
  const page = w.o.page;
  await page.setViewportSize({ width: 1440, height: 900 });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.click('[data-testid=inl-pair-accept]');
    await h.waitSummary(page, { logs: 2, pair: true }).catch(() => {});
  }
  // BL290: every carry bar in view has its predicted tick.
  let d = await kindShown(page, 'dnl');
  // The carries come with the architecture results, after the DNL is first drawn.
  d = (await page.waitForFunction((sel) => {
    const q = document.querySelector(sel)?.dataset;
    return q && q.kind === 'dnl' && +q.carries > 0 ? { ...q } : null;
  }, CHART, { timeout: 30000 }).then((v) => v.jsonValue(), () => null)) ?? d;
  ok(!!d && +d.carries > 0 && +d.predicted > 0 && +d.predicted <= +d.carries, `K9 DNL (${w.what}): the bit weights' predicted DNL drawn as a tick on the carry bars`, d && `carries ${d.carries}, predicted ticks ${d.predicted}, labels ${d.carryLabels}`);
  // BL436: look only (the named major carry on the pair's DNL at 1440 px).
  await shots(page, CHART, `dnl-${w.what}`, h);
  // BL460 and BL425: zoomed in to a few codes, the code axis keeps whole codes (at least two) and the chart draws
  // only the codes about the view.
  d = await kindShown(page, 'inl');
  const all = d ? +d.marks : NaN;
  const S = await ready(page, CHART);
  let r = null;
  for (let k = 0; k < 8 && S; k++) {
    r = await wheelAt(page, CHART, 'main', 0.5, 0.5, ['Control'], -480);
    const z = r?.q2;
    if (z && z.x1 - z.x0 < 4.5) break;
  }
  d = await chartData(page);
  const ticks = (d.codeTicks ?? '').split('|').filter(Boolean);
  const z = r?.q2;
  ok(!!z && ticks.length >= 2 && ticks.every((t) => /^−?\d+$/.test(t)), `K9 INL (${w.what}): zoomed to ${z ? (z.x1 - z.x0).toFixed(2) : '?'} codes, the code axis shows whole codes only, at least two`, `ticks ${ticks.join(' ')}`);
  const shown = z ? Math.floor(z.x1) - Math.ceil(z.x0) + 1 : NaN;
  ok(Number.isFinite(all) && +d.marks < all && +d.marks <= shown + 2, `K9 INL (${w.what}): zoomed, the chart draws only the codes about the view`, `${d.marks} of ${all} points, ${shown} codes in view`);
  await shots(page, CHART, `inl-zoom-${w.what}`, h);
  // BL290: the pair's Bits as P and N side by side.
  const pairBits = await offered(page, 'bits');
  if (pairBits) {
    await chartTab(page, 'bits');
    const b0 = await waitBox(page, (c) => c.kind === 'bits' && !!c.series, 15000);
    const hasPn = await page.evaluate(() => {
      const s = document.querySelector('[data-testid=inl-chart-source]');
      return s ? s.dataset.value ?? '' : '';
    });
    let pn = null;
    try {
      await chartShow(page, 'bits-pn', true);
      pn = await waitBox(page, (c) => c.kind === 'bits' && c.series === 'p|n', 15000);
    } catch {
      pn = null;
    }
    ok(!!pn?.ok && +pn.c.bars > 0 && pn.c.strip === '0', `K9 Bits (${w.what}, ${hasPn}): Show ▾ "P and N side by side" draws P's and N's own weight errors as two bars per bit`, pn?.c ? `series ${pn.c.series}, bars ${pn.c.bars}, cats ${pn.c.cats}` : `before: ${b0.c?.series}`);
    if (pn?.ok) await shots(page, CHART, `bits-pn-${w.what}`, h);
    await chartShow(page, 'bits-pn', false).catch(() => {});
    const back = await waitBox(page, (c) => c.kind === 'bits' && c.series !== 'p|n', 8000);
    ok(back.ok && back.c.series === b0.c?.series, `K9 Bits (${w.what}): off again, the differential's weights come back`, back.c?.series);
  } else console.log(`NOTE K9: Bits is not offered for ${w.what}'s pair: the P and N check skipped`);
  ok(w.o.rec.errors.length === 0, 'K9 results: no page errors', w.o.rec.errors.join(' | '));
  await w.o.context.close();
}

/** The compare area's part: BL269 (fixed map scale, Dark and HC), BL429 (no y wheel on the map), BL426 (markers by view). */
export async function areaCompareK9(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n--- K9 compare (BL269, BL429, BL426)');
  const w = await openFor(h, browser, base, ['runs'], { viewport: { width: 1280, height: 860 } });
  if (!w) return;
  const page = w.o.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  await chartTab(page, 'runs');
  await chartShow(page, 'diff', true);
  let r = await waitBox(page, (c) => c.kind === 'runs' && c.diffView === 'true' && c.mapScale !== undefined && c.mapScale !== '', 15000);
  const own = r.c ? +r.c.mapScale : NaN;
  ok(r.ok && Math.abs(own - +r.c.maxAbs) < 1e-15, `K9 Runs (${w.what}): the map's scale is its own largest difference by default`, r.c && `scale ${r.c.mapScale}, largest ${r.c.maxAbs}`);
  await chartShow(page, 'map-fixed', true);
  r = await waitBox(page, (c) => c.kind === 'runs' && c.mapScale === '0.01');
  ok(r.ok, `K9 Runs (${w.what}): Show ▾ "Map on ±0.01 LSB" puts the map on the fixed scale`, r.c?.mapScale);
  await shots(page, CHART, `runs-map-${w.what}`, h);
  // BL269: in Dark and High Contrast the map's middle is the plot's own colour (a cell of no difference).
  const mids = {};
  for (const theme of THEMES) {
    await page.evaluate((th) => {
      document.documentElement.dataset.dsTheme = th;
    }, theme);
    await page.waitForTimeout(300);
    mids[theme] = await page.evaluate((sel) => {
      const c = document.querySelector(`${sel} canvas`);
      const b = document.querySelector(sel).dataset;
      if (!c || !b.viewPanels) return null;
      const map = b.viewPanels.split(';').map((s) => s.split(',')).find((p) => p[0] === 'map');
      if (!map) return null;
      const [x, y, w2, h2] = map.slice(1, 5).map(Number);
      const k = c.width / c.clientWidth;
      const g = c.getContext('2d');
      // The legend bar's middle cell, under the map.
      const lx = x + w2 - Math.min(180, w2 * 0.5) / 2;
      const px = g.getImageData(Math.round(lx * k), Math.round((y + h2 + 12) * k), 1, 1).data;
      const bg = g.getImageData(Math.round((x + 2) * k), Math.round((y + h2 + 30) * k), 1, 1).data;
      return { mid: [px[0], px[1], px[2]], bg: [bg[0], bg[1], bg[2]] };
    }, CHART);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.dsTheme = 'light';
  });
  const lum = (c) => (c ? 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] : NaN);
  ok(lum(mids.light?.mid) > 200 && lum(mids.dark?.mid) < 110 && lum(mids.hc?.mid) < 110, 'K9 Runs: the map\'s middle is light in Light and dark in Dark and High Contrast', JSON.stringify(mids));
  // BL429: a y wheel over the map changes nothing; an x wheel there still zooms the codes.
  const S = await panelsOf(page, CHART);
  const mapP = S?.panels.find((p) => p.id === 'map');
  if (mapP) {
    const y = await wheelAt(page, CHART, 'map', 0.5, 0.5, ['Control', 'Shift'], -480);
    const y2 = await wheelAt(page, CHART, 'map', 0.5, 0.5, ['Alt'], 200);
    ok(!y.T && !y2.T, `K9 Runs (${w.what}): Ctrl+Shift+wheel and Alt+wheel over the map change no view`, `${y.T ? 'moved' : 'same'}, ${y2.T ? 'moved' : 'same'}`);
    const back = await page.locator('[data-testid=inl-view-back]').isDisabled().catch(() => null);
    ok(back !== false, `K9 Runs (${w.what}): no view entry recorded for them (Back stays disabled)`, `back disabled: ${back}`);
    const x = await wheelAt(page, CHART, 'map', 0.5, 0.5, ['Control'], -480);
    const m2 = x.T?.panels.find((p) => p.id === 'main');
    ok(!!m2 && m2.x1 - m2.x0 < mapP.x1 - mapP.x0, `K9 Runs (${w.what}): Ctrl+wheel over the map still zooms the codes`, m2 && `${(m2.x1 - m2.x0).toFixed(2)} of ${(mapP.x1 - mapP.x0).toFixed(2)} codes`);
    // BL426 (with lib/inl/k9.test.ts): zoomed in, every line is still drawn.
    const before = await page.evaluate((sel) => document.querySelector(sel)?.dataset.marks ?? '', CHART);
    for (let k = 0; k < 6; k++) await wheelAt(page, CHART, 'main', 0.5, 0.5, ['Control'], -480);
    const after = await page.evaluate((sel) => document.querySelector(sel)?.dataset.marks ?? '', CHART);
    ok(before !== '' && after === before, `K9 Runs (${w.what}): zoomed in, every run's line is still drawn`, `lines ${before} → ${after}`);
  } else ok(false, 'K9 Runs: the map panel is listed', S?.sig);
  ok(w.o.rec.errors.length === 0, 'K9 compare: no page errors', w.o.rec.errors.join(' | '));
  await w.o.context.close();
}
