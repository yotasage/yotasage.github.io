// V4b-2: area plotview's checks of the looks (useChartLegend.tsx, TracesMenu.tsx, plotLooks.ts). On a chart: the legend
// is in the canvas (`data-legend` on the box: the box, its corner, each row's id, label, hidden, colour and rects); a
// colour typed in the swatch's popover shows on the canvas and in the SVG export; a click on the name hides the trace
// (gone from the canvas outside the legend and from the SVG but for its faded swatch), the Traces tab agrees, undo brings
// both back; a dragged legend stays where put and undo puts it back. `looksSession` checks on the example's INL what
// D37 keeps: a session file (views, looks, legend place), a reload (looks and legend place, not the view) and a link
// (hidden and colour only), Show ▾'s guides as the same state as the legend, and saves the coordinator's screenshots.
// Called by ui-plotview.mjs with ui.mjs's helpers.
import { grab, grabFigure, text } from './ui-exports.mjs';
import { chartShow, chartTab } from './ui-strip.mjs';
import { openTraces } from './ui-insp.mjs';

const MAGENTA = '#ff00ff';
const CHART = '[data-testid=inl-chart]';
const SWEEP = '[data-testid=inl-overview-canvas]';

/** The legend as last drawn and the box's rect on the page. */
export const legendOf = (page, sel) =>
  page.evaluate((sel) => {
    let e = document.querySelector(sel);
    if (!e) return null;
    if (e.dataset.legend === undefined && e.parentElement?.dataset.legend !== undefined) e = e.parentElement;
    if (!e.dataset.legend) return null;
    const r = e.getBoundingClientRect();
    return { rect: { x: r.left, y: r.top }, L: JSON.parse(e.dataset.legend) };
  }, sel);

async function untilLegend(page, sel, pred, ms = 5000) {
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < ms) {
    g = await legendOf(page, sel);
    if (g && pred(g.L)) return g;
    await page.waitForTimeout(60);
  }
  return null;
}

/** Pixels near magenta on the chart's canvas outside the legend box. */
const magentaPx = (page, sel) =>
  page.evaluate((sel) => {
    let box = document.querySelector(sel);
    if (box.dataset.legend === undefined) box = box.parentElement;
    const c = box.tagName === 'CANVAS' ? box : box.querySelector('canvas');
    const L = box.dataset.legend ? JSON.parse(box.dataset.legend) : null;
    const s = c.width / c.clientWidth;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (255 - d[i] + d[i + 1] + 255 - d[i + 2] > 90) continue;
        const px = x / s;
        const py = y / s;
        if (L && px >= L.x - 1 && px <= L.x + L.w + 1 && py >= L.y - 1 && py <= L.y + L.h + 1) continue;
        n++;
      }
    }
    return n;
  }, sel);

/** The chart's SVG (E6: its export button, the Export tab with Replace, Save ▾). */
async function svgOf(page, sel) {
  const button = sel === SWEEP ? 'inl-sweep-export' : sel.includes('adc') ? 'inl-adc-export' : 'inl-chart-export';
  return text(await grabFigure(page, button, 'svg'));
}
const magentaSvg = (svg) => (svg.match(/#ff00ff/gi) ?? []).length;
const centre = (g, r) => ({ x: g.rect.x + r.x + r.w / 2, y: g.rect.y + r.y + r.h / 2 });

/** Types a colour into the picker of a legend entry (its swatch clicked), then closes the popover. */
async function legendColour(page, g, row, hex) {
  const p = centre(g, row.swatch);
  await page.mouse.click(p.x, p.y);
  const input = page.locator('[data-testid=inl-legend-pop] input[type=text]');
  const open = await input.waitFor({ timeout: 3000 }).then(() => true, () => false);
  if (open) {
    await input.fill(hex);
    await page.keyboard.press('Escape');
  }
  return open;
}

async function undo(page) {
  await page.click('[data-testid=inl-undo]');
}

/** The looks on one chart kind. */
export async function checkLooks(h, page, sel, label, opts = { svg: true }) {
  const { ok } = h;
  const g = await untilLegend(page, sel, (L) => L.rows.length > 0);
  if (!g) {
    ok(false, `${label}: the legend is drawn in the chart`, 'no data-legend');
    return;
  }
  const row = g.L.rows.find((r) => !r.hidden && (r.kind === 'line' || r.kind === 'points' || r.kind === 'bars')) ?? g.L.rows.find((r) => !r.hidden);
  if (!row) {
    ok(false, `${label}: a shown trace in the legend`);
    return;
  }
  const id = row.id;
  const own = row.colour;
  ok(g.L.rows.length >= 1 && g.L.corner !== null, `${label}: the legend lists ${g.L.rows.length} traces in the ${g.L.corner} corner`, g.L.rows.map((r) => r.id).join(' '));

  // A colour from the swatch: on the canvas and in the SVG.
  const typed = await legendColour(page, g, row, MAGENTA);
  const c1 = await untilLegend(page, sel, (L) => L.rows.find((r) => r.id === id)?.colour.toLowerCase() === MAGENTA);
  await page.waitForTimeout(120);
  const px1 = await magentaPx(page, sel);
  const svg1 = opts.svg ? magentaSvg(await svgOf(page, sel)) : 2;
  ok(typed && !!c1 && px1 > 0 && svg1 >= 2, `${label}: a colour set from the legend's swatch shows on the chart and in its SVG (${id})`, `popover ${typed}, ${px1} px, SVG ${svg1}×`);

  // Hidden from the legend: gone from the chart and the SVG, still listed (faded).
  // E6: the SVG is saved from the Export tab; back on the Analyser the box may sit elsewhere: read it again.
  const g1 = (await legendOf(page, sel)) ?? c1 ?? g;
  const r1 = g1.L.rows.find((r) => r.id === id);
  const n = centre(g1, r1.name);
  await page.mouse.click(n.x, n.y);
  const h1 = await untilLegend(page, sel, (L) => !!L.rows.find((r) => r.id === id)?.hidden);
  await page.waitForTimeout(120);
  const px2 = await magentaPx(page, sel);
  const svg2 = opts.svg ? magentaSvg(await svgOf(page, sel)) : 1;
  ok(!!h1 && px2 === 0 && svg2 >= 1 && svg2 < svg1, `${label}: a trace hidden from the legend is gone from the chart and its SVG and stays listed`, `${px2} px, SVG ${svg2}× (the faded swatch)`);

  // W5b: the Traces tab agrees.
  await openTraces(page);
  const tr = await page.evaluate((id) => {
    const row = document.querySelector(`[data-testid=inl-traces-list] [data-trace="${id}"]`);
    const eye = row?.querySelector(`[data-testid="inl-trace-${id}"]`);
    return row && eye ? { shown: eye.getAttribute('aria-pressed') === 'true', colour: row.dataset.colour ?? '' } : null;
  }, id);
  ok(!!tr && tr.shown === false && /#FF00FF/i.test(tr.colour), `${label}: the Traces tab shows the trace with its eye off and in its colour`, JSON.stringify(tr));

  // Undo brings both back.
  await undo(page);
  const u1 = await untilLegend(page, sel, (L) => L.rows.find((r) => r.id === id)?.hidden === false);
  await undo(page);
  const u2 = await untilLegend(page, sel, (L) => L.rows.find((r) => r.id === id)?.colour === own);
  await page.waitForTimeout(120);
  const px3 = await magentaPx(page, sel);
  const svg3 = opts.svg ? magentaSvg(await svgOf(page, sel)) : 0;
  ok(!!u1 && !!u2 && px3 === 0 && svg3 === 0, `${label}: undo shows the trace again, then gives it its own colour, on screen and in the SVG`, `${px3} px, SVG ${svg3}×`);

  // The legend dragged stays where put; undo puts it back in its corner.
  const gd = (await legendOf(page, sel)) ?? u2 ?? g;
  const L0 = gd.L;
  const from = { x: gd.rect.x + L0.x + L0.w - 4, y: gd.rect.y + L0.y + 3 };
  const dx = L0.corner?.[1] === 'l' ? 90 : -90;
  const dy = L0.corner?.[0] === 't' ? 40 : -40;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (dx * i) / 6, from.y + (dy * i) / 6);
  await page.mouse.up();
  const m1 = await untilLegend(page, sel, (L) => L.corner === null);
  await page.waitForTimeout(250);
  const m2 = await legendOf(page, sel);
  const moved = m2 && Math.hypot(m2.L.x - L0.x, m2.L.y - L0.y);
  ok(!!m1 && moved > 20 && m2.L.corner === null, `${label}: the legend dragged stays where it was put`, `moved ${moved?.toFixed(1)} px`);
  await undo(page);
  const back = await untilLegend(page, sel, (L) => L.corner !== null);
  ok(!!back, `${label}: undo puts the legend back in its corner`);
}

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

async function untilMsg(page, pred, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = await page.evaluate(() => {
      const e = document.querySelector('[data-testid=inl-export-msg]');
      return e ? { kind: e.dataset.kind, link: e.dataset.link ?? null, text: e.textContent } : null;
    });
    if (m && pred(m)) return m;
    await page.waitForTimeout(80);
  }
  return null;
}

async function example(h, page, pair = true) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (pair && (await page.locator('[data-testid=inl-pair-accept]').count())) {
    await page.click('[data-testid=inl-pair-accept]');
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
}

const viewSig = (page) => page.evaluate(() => document.querySelector('[data-testid=inl-chart]')?.dataset.viewPanels ?? '');
const rowOf = (g, id) => g?.L.rows.find((r) => r.id === id) ?? null;

/** Show ▾'s guides, the session file, a reload, the link and the screenshots, on the example's INL. */
export async function looksSession(h, browser, base) {
  const { ok, openPage, OUT, join } = h;
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  await chartTab(page, 'inl');
  await untilLegend(page, CHART, (L) => L.rows.length > 0);

  // Show ▾'s ±0.5 LSB and the legend are one state.
  await chartShow(page, 'half', true);
  const gh = await untilLegend(page, CHART, (L) => !!rowOf({ L }, 'half'));
  if (gh) {
    const n = centre(gh, rowOf(gh, 'half').name);
    await page.mouse.click(n.x, n.y);
    await untilLegend(page, CHART, (L) => !!rowOf({ L }, 'half')?.hidden);
    await page.click('[data-testid=inl-chart-show]');
    const off = await page.locator('[data-testid=inl-chart-show-pop] [data-testid=inl-chart-half]').isChecked();
    await page.locator('[data-testid=inl-chart-show-pop] [data-testid=inl-chart-half]').check();
    await page.click('[data-testid=inl-chart-show]');
    const on = await untilLegend(page, CHART, (L) => rowOf({ L }, 'half')?.hidden === false);
    ok(!off && !!on, 'example INL: ±0.5 LSB hidden from the legend is unticked in Show ▾, and ticked there it shows in the legend again');
  } else ok(false, 'example INL: ±0.5 LSB from Show ▾ is a trace of the legend');
  await chartShow(page, 'half', false);
  const hiddenHalf = await untilLegend(page, CHART, (L) => !!rowOf({ L }, 'half')?.hidden);
  ok(!!hiddenHalf, 'example INL: ±0.5 LSB unticked in Show ▾ is hidden in the legend (listed, faded)');
  await undo(page);

  // W5b: solo from the Traces tab (Alt-click on an eye), one undo entry each way.
  const tabbed = await openTraces(page);
  const hid = (L) => L.rows.map((r) => `${r.id}:${r.hidden ? 1 : 0}`).join(',');
  const before = await legendOf(page, CHART);
  await page.click('[data-testid="inl-trace-inl"]', { modifiers: ['Alt'] });
  const solo = await untilLegend(page, CHART, (L) => L.rows.every((r) => (r.id === 'inl') !== !!r.hidden));
  const soloUndo = await page.getAttribute('[data-testid=inl-undo]', 'aria-label');
  await page.click('[data-testid="inl-trace-inl"]', { modifiers: ['Alt'] });
  const all = await untilLegend(page, CHART, (L) => L.rows.every((r) => !r.hidden));
  await undo(page);
  const back1 = await untilLegend(page, CHART, (L) => L.rows.every((r) => (r.id === 'inl') !== !!r.hidden));
  await undo(page);
  const back0 = before && (await untilLegend(page, CHART, (L) => hid(L) === hid(before.L)));
  ok(tabbed && !!solo && /only/i.test(soloUndo ?? '') && !!all && !!back1 && !!back0,
    'example INL: Alt-click on an eye in the Traces tab shows only that trace ("show only"), again shows every trace, each undone in turn', `${soloUndo} ${before ? hid(before.L) : ''}`);

  // Hide `band` (the Traces tab's eye), colour `inl` (through the Inspector, opened by the row's inspect button), drag the legend, zoom.
  await page.click('[data-testid="inl-trace-band"]');
  await page.click('[data-testid="inl-trace-props-inl"]');
  await page.click('[data-testid=inl-trace-inspector] [data-testid=inl-look-colour]', { timeout: 8000 });
  await page.locator('[data-testid=inl-trace-inspector] [role=dialog] input[type=text]').fill(MAGENTA);
  await page.keyboard.press('Escape');
  const g0 = await untilLegend(page, CHART, (L) => rowOf({ L }, 'band')?.hidden && rowOf({ L }, 'inl')?.colour.toLowerCase() === MAGENTA);
  const tabRows = await page.evaluate(() => {
    const r = (id) => document.querySelector(`[data-testid=inl-traces-list] [data-trace="${id}"]`);
    return { band: r('band')?.hasAttribute('data-hidden'), inl: r('inl')?.dataset.colour?.toLowerCase(), current: r('inl')?.dataset.current };
  });
  ok(!!g0 && tabRows.band && tabRows.inl === MAGENTA && tabRows.current === 'true', 'example INL: the Traces tab hides the band, the Inspector colours the INL line; the legend and the tab show both, the INL row marked as opened', JSON.stringify(tabRows));
  if (g0) {
    const from = { x: g0.rect.x + g0.L.x + g0.L.w - 4, y: g0.rect.y + g0.L.y + 3 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(from.x - 18 * i, from.y + 10 * i);
    await page.mouse.up();
  }
  const placed = await untilLegend(page, CHART, (L) => L.corner === null);
  const box = await page.locator(CHART).boundingBox();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
  const s0 = await viewSig(page);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -360);
  await page.keyboard.up('Control');
  await page.waitForFunction((s0) => (document.querySelector('[data-testid=inl-chart]')?.dataset.viewPanels ?? '') !== s0, s0, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(800);
  const zoomed = await viewSig(page);
  ok(!!placed && zoomed !== s0, 'example INL: legend placed by a drag and the chart zoomed');
  await page.screenshot({ path: join(OUT, 'v4b2-inl-zoomed-legend.png') });

  // The session file: views, looks, legend place.
  const ses = await grab(page, '[data-testid=inl-menu-session-save]');
  const json = JSON.parse(text(ses));
  const lk = json.plots?.looks?.inl;
  ok(!!lk && lk.traces?.band?.hidden === true && lk.traces?.inl?.colour?.toLowerCase() === MAGENTA && Number.isFinite(lk.legend?.fx) && Object.keys(json.plots?.views ?? {}).some((k) => k.startsWith('inl:')) && json.edit.plots === undefined,
    'session file: plots holds the INL view, the hidden band, the colour and the legend place (once, outside the edit)', JSON.stringify(json.plots ?? null).slice(0, 300));
  await page.click('[data-testid=inl-file-menu]');
  await page.click('[data-testid=inl-menu-link]');
  const lm = await untilMsg(page, (m) => !!m.link);
  ok(!!lm && /#inl=/.test(lm.link), 'settings link made with the looks', lm?.link?.length);

  // A reload: the kept looks and legend place, not the view.
  await page.reload();
  await example(h, page);
  await chartTab(page, 'inl');
  const k1 = await untilLegend(page, CHART, (L) => rowOf({ L }, 'band')?.hidden && rowOf({ L }, 'inl')?.colour.toLowerCase() === MAGENTA && L.corner === null, 10000);
  const vk = await viewSig(page);
  const kept = await page.evaluate(() => localStorage.getItem('inl.plots.v1'));
  ok(!!k1 && !!kept && vk !== zoomed, 'reload: the hidden band, the colour and the legend place are kept (inl.plots.v1), the zoom is not', `view ${vk === zoomed ? 'kept (wrong)' : 'fitted'}`);
  ok(o.rec.errors.length === 0, 'looks: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // A fresh browser: the session file brings back the view and the looks.
  const b = await openPage(browser, base);
  await example(h, b.page);
  await chartTab(b.page, 'inl');
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  const k2 = await untilLegend(b.page, CHART, (L) => rowOf({ L }, 'band')?.hidden && rowOf({ L }, 'inl')?.colour.toLowerCase() === MAGENTA && L.corner === null, 15000);
  await chartTab(b.page, 'inl');
  await b.page.waitForTimeout(500);
  const v2 = await viewSig(b.page);
  const sx = (s) => s.split(';').find((p) => p.startsWith('main,'))?.split(',').slice(5, 7).map(Number) ?? [];
  const [a0, a1] = sx(zoomed);
  const [b0, b1] = sx(v2);
  ok(!!k2 && Math.abs(a0 - b0) < 1e-9 * Math.max(1, Math.abs(a0)) && Math.abs(a1 - b1) < 1e-9 * Math.max(1, Math.abs(a1)), 'session file opened in a fresh browser: the INL view, the hidden band, the colour and the legend place are back', `x ${a0}…${a1} → ${b0}…${b1}`);
  await undo(b.page);
  const k2u = await untilLegend(b.page, CHART, (L) => !rowOf({ L }, 'band')?.hidden && L.corner !== null);
  ok(!!k2u, 'session file: one undo takes its looks back');
  await b.context.close();

  // A fresh browser with the link: hidden and colour, not the legend place.
  if (lm?.link) {
    const c = await openPage(browser, base, {}, lm.link.slice(lm.link.indexOf('#')));
    await example(h, c.page);
    await chartTab(c.page, 'inl');
    const k3 = await untilLegend(c.page, CHART, (L) => rowOf({ L }, 'band')?.hidden && rowOf({ L }, 'inl')?.colour.toLowerCase() === MAGENTA, 15000);
    ok(!!k3 && k3.L.corner !== null, 'link: the hidden band and the colour arrive, the legend stays in its corner', k3 ? `corner ${k3.L.corner}` : 'not applied');
    await c.context.close();
  }

  // The Sweep with A − B and its legend; a phone with a chart and its legend.
  const d = await openPage(browser, base);
  await example(h, d.page);
  await d.page.click('[data-testid=inl-chart-tab-sweep]');
  const sw = await untilLegend(d.page, SWEEP, (L) => L.rows.some((r) => r.id === 'diff'), 10000);
  ok(!!sw, 'example Sweep: the legend lists A − B (trace diff)', sw?.L.rows.map((r) => r.id).join(' '));
  await d.page.screenshot({ path: join(OUT, 'v4b2-sweep-pair.png') });
  await d.context.close();
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  await example(h, ph.page, false);
  await chartTab(ph.page, 'inl');
  const pg = await untilLegend(ph.page, CHART, (L) => L.rows.length > 0, 10000);
  if (pg) await ph.page.locator(CHART).scrollIntoViewIfNeeded();
  ok(!!pg, 'phone: the INL chart draws its legend', pg && `${pg.L.w.toFixed(0)}×${pg.L.h.toFixed(0)} px`);
  await ph.page.screenshot({ path: join(OUT, 'v4b2-phone.png') });
  ok(ph.rec.errors.length === 0, 'phone: no page error', ph.rec.errors.slice(0, 3).join(' '));
  await ph.context.close();
}
