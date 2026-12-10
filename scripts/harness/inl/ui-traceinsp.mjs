// Step P5b of docs/inl-dnl/milestones-4.md (D52, D53), area `plotlooks` of npm run ui: the trace inspector, the
// Inspector's section Trace (components/Inl/TraceInspector.tsx, the part `look`). On the example at 1440×900:
// - each of the four openings names its trace: the inspect button in the Traces tab, the legend popover's "More…", a double-click
//   on a legend name (which neither hides the trace nor makes an undo entry) and a press on the log's colour mark in Logs
//   (W2, D58: the heading focused; the rest of W2's row press is ui-rowopen.mjs);
//   W5b (D60): the toolbar's Traces button opens and focuses the left panel's Traces tab, which follows the chart kind, and
//   a press on a row's box opens its trace too;
// - on INL's own trace a picked swatch, a typed hex colour, a width, a dash, a marker and its size, an opacity and a
//   legend name each show on the chart (its pixels outside the legend), in the legend (its row, its pixels inside the
//   legend box), in the Traces tab (the row's colour and `data-look`), each one undo entry with its label, undo and redo
//   restoring it; then all of them in the chart's SVG, PNG and PDF export and in the report (HTML);
// - they survive a reload (kept, `inl.plots.v1`) and a session file opened in a fresh browser;
// - a log's look (from Logs: every chart) shows on the Sweep, the Logs comparison and Noise and in the session file
//   (`edit.colours`, the looks' kind `*`), and "Only in this chart" on the Sweep leaves the other two alone;
// - with ?inlSlowParts=1500 the part's wait shows in the section and in the Traces tab, then the body;
// - a phone (390×844) opens the section in the Inspector sheet without sideways overflow;
// - the coordinator's shots in Dark: out/p5b-inspector-1440.png and out/p5b-inspector-390.png, downscaled to ≤ 1000 px;
//   W5b: out/w5b-traces-<sweep|inl>-<1440|390>.png, the Traces tab on the Sweep and on the INL chart.
// `traceA11y` (area a11y) and `traceContrast` (area contrast) check the section in each theme.
import { grab, text } from './ui-exports.mjs';
import { legendOf } from './ui-plotlooks.mjs';
import { chartTab } from './ui-strip.mjs';
import { openTraces, pickChoice, showInspector } from './ui-insp.mjs';

const CHART = '[data-testid=inl-chart]';
const SWEEP = '[data-testid=inl-overview-canvas]';
const SEC = '[data-testid=inl-trace-inspector]';
const MAGENTA = '#ff00ff';
const GREEN = '#00ff00';

async function untilLegend(page, sel, pred, ms = 6000) {
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < ms) {
    g = await legendOf(page, sel);
    if (g && pred(g.L)) return g;
    await page.waitForTimeout(60);
  }
  return null;
}
const rowOf = (L, id) => L?.rows.find((r) => r.id === id) ?? null;
const centre = (g, r) => ({ x: g.rect.x + r.x + r.w / 2, y: g.rect.y + r.y + r.h / 2 });
const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);

export async function example(h, page, pair = true) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (pair && (await page.locator('[data-testid=inl-pair-accept]').count())) {
    await page.click('[data-testid=inl-pair-accept]');
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
}

/** The section as shown: its trace, scope, kind and title; null when closed. */
export const section = (page) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    return { trace: e.dataset.trace, scope: e.dataset.scope ?? null, kind: e.dataset.kind ?? null, title: document.querySelector('[data-testid=inl-inspector-title]')?.textContent ?? null, busy: e.getAttribute('aria-busy') === 'true', focus: document.activeElement?.dataset?.testid ?? document.activeElement?.id ?? null };
  }, SEC);
export async function untilSection(page, pred, ms = 8000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    s = await section(page);
    if (s && pred(s)) return s;
    await page.waitForTimeout(60);
  }
  return null;
}
const undoLabel = (page) => page.getAttribute('[data-testid=inl-undo]', 'aria-label');
async function untilUndo(page, what, ms = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const l = await undoLabel(page);
    if (l && l.includes(what)) return l;
    await page.waitForTimeout(60);
  }
  return undoLabel(page);
}

/** Pixels within `tol` of `hex` on the chart's canvas: outside the legend box and inside it. */
const inkOf = (page, sel, hex, tol = 60) =>
  page.evaluate(({ sel, hex, tol }) => {
    let box = document.querySelector(sel);
    if (box.dataset.legend === undefined) box = box.parentElement;
    const c = box.tagName === 'CANVAS' ? box : box.querySelector('canvas');
    const L = box.dataset.legend ? JSON.parse(box.dataset.legend) : null;
    const s = c.width / c.clientWidth;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    let out = 0;
    let inside = 0;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (Math.abs(d[i] - want[0]) + Math.abs(d[i + 1] - want[1]) + Math.abs(d[i + 2] - want[2]) > tol) continue;
        const px = x / s;
        const py = y / s;
        if (L && px >= L.x - 1 && px <= L.x + L.w + 1 && py >= L.y - 1 && py <= L.y + L.h + 1) inside++;
        else out++;
      }
    }
    return { out, inside };
  }, { sel, hex, tol });
/** The ink once it stops changing (a redraw after a commit). */
async function steadyInk(page, sel, hex, pred = () => true, ms = 5000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    await page.waitForTimeout(150);
    const k = await inkOf(page, sel, hex);
    if (last && k.out === last.out && k.inside === last.inside && pred(k)) return k;
    last = k;
  }
  return last;
}

/** W5b: the Traces tab's row of a trace: its colour (`data-colour`), `data-look` and its name. */
async function tracesRow(page, id) {
  await openTraces(page);
  const row = page.locator(`[data-testid=inl-traces-list] [data-trace="${id}"]`);
  const ok = await row.waitFor({ timeout: 6000 }).then(() => true, () => false);
  return ok ? await row.evaluate((r) => ({ look: JSON.parse(r.dataset.look || '{}'), colour: r.dataset.colour ?? '', label: r.querySelector('[data-testid^=inl-trace-name-]')?.textContent ?? '' })) : null;
}

/** Types a colour into the section's picker and closes it. */
async function typeColour(page, hex) {
  await page.click(`${SEC} [data-testid=inl-look-colour]`);
  const input = page.locator(`${SEC} [role=dialog] input[type=text]`);
  await input.waitFor({ timeout: 4000 });
  await input.fill(hex);
  await page.keyboard.press('Escape');
}
async function setNum(page, id, v) {
  await page.fill(`[data-testid=inl-look-${id}]`, String(v));
  await page.press(`[data-testid=inl-look-${id}]`, 'Tab');
}

/** pdf.js on the PDF: its text and the operators that carry the looks. */
async function pdfLooks(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableFontFace: true, useSystemFonts: false, verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const txt = (await page.getTextContent()).items.map((it) => it.str).join('');
  const ops = await page.getOperatorList();
  const O = pdfjs.OPS;
  const out = { text: txt, magenta: 0, widths: new Set(), dashes: 0, alphas: new Set() };
  const isMagenta = (a) => (typeof a[0] === 'string' ? a[0].toLowerCase() === MAGENTA : a[0] === 255 && a[1] === 0 && a[2] === 255) || (a[0] === 1 && a[1] === 0 && a[2] === 1);
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i];
    if ((fn === O.setStrokeRGBColor || fn === O.setFillRGBColor) && a && isMagenta(a)) out.magenta++;
    if (fn === O.setLineWidth) out.widths.add(+a[0].toFixed(2));
    if (fn === O.setDash && a?.[0]?.length) out.dashes++;
    if (fn === O.setGState) for (const [k, v] of a[0] ?? []) if (k === 'CA' || k === 'ca') out.alphas.add(+(+v).toFixed(2));
  });
  await task.destroy();
  return out;
}
/** An SVG's magenta strokes and fills with their width, dash and opacity. */
function svgLooks(svg) {
  const els = [...svg.matchAll(/<[a-z]+ [^>]*(?:stroke|fill)="#ff00ff"[^>]*>/gi)].map((m) => m[0]);
  const attr = (e, a) => new RegExp(`${a}="([^"]*)"`).exec(e)?.[1] ?? null;
  const strokes = els.filter((e) => /stroke="#ff00ff"/i.test(e));
  return {
    strokes: strokes.length,
    fills: els.filter((e) => /fill="#ff00ff"/i.test(e)).length,
    widths: [...new Set(strokes.map((e) => attr(e, 'stroke-width')))],
    dashed: strokes.filter((e) => attr(e, 'stroke-dasharray')).length,
    opacities: [...new Set(els.map((e) => attr(e, 'stroke-opacity') ?? attr(e, 'fill-opacity') ?? attr(e, 'opacity')))],
    named: svg.includes('My INL'),
  };
}
/** Magenta-ish pixels of a PNG (any opacity over a light page). */
const pngMagenta = (page, bytes) =>
  page.evaluate(async (b64) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = cv.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 2] > 180 && d[i] - d[i + 1] > 50 && Math.abs(d[i] - d[i + 2]) < 40) n++;
    return n;
  }, bytes.toString('base64'));

/** A screenshot downscaled to `w` px wide. */
export async function smallShot(browser, page, file, w = 1000) {
  const buf = await page.screenshot();
  const vw = page.viewportSize().width;
  const ctx = await browser.newContext({ viewport: { width: Math.min(w, vw), height: 400 } });
  const p = await ctx.newPage();
  await p.setContent(`<html><body style="margin:0"><img id="i" style="display:block;width:${Math.min(w, vw)}px" src="data:image/png;base64,${buf.toString('base64')}"></body></html>`);
  await p.waitForFunction(() => document.getElementById('i').complete);
  await p.locator('#i').screenshot({ path: file });
  await ctx.close();
}

/** Each change on INL's own trace: one undo entry with its label, shown on the chart, the legend and the Traces tab. */
async function changes(h, page) {
  const { ok } = h;
  // Picked swatch.
  await page.click(`${SEC} [data-testid=inl-look-colour]`);
  const cell = page.locator(`${SEC} [role=dialog] button[aria-pressed]`).nth(3);
  await cell.waitFor({ timeout: 4000 });
  const sw = (/\((#[0-9a-f]{6})\)/i.exec((await cell.getAttribute('title')) ?? '')?.[1] ?? '').toLowerCase();
  await cell.click();
  const gs = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.colour.toLowerCase() === sw);
  const ks = await steadyInk(page, CHART, sw, (k) => k.out > 0);
  const us = await untilUndo(page, 'colour of INL');
  ok(!!sw && !!gs && ks.out > 50 && ks.inside > 0 && /colour of INL/.test(us), 'INL: a picked swatch colours the line on the chart and in the legend, one undo entry "colour of INL"', `${sw} ${JSON.stringify(ks)} ${us}`);
  // Typed hex.
  await typeColour(page, MAGENTA);
  const gm = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.colour.toLowerCase() === MAGENTA);
  const k0 = await steadyInk(page, CHART, MAGENTA, (k) => k.out > 0);
  const tr0 = await tracesRow(page, 'inl');
  ok(!!gm && k0.out > 50 && k0.inside > 0 && /#FF00FF/i.test(tr0?.colour ?? ''), 'INL: a typed #ff00ff shows on the chart, in the legend and in the Traces tab', `${JSON.stringify(k0)} ${tr0?.colour}`);
  await page.click('[data-testid=inl-undo]');
  const gu = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.colour.toLowerCase() === sw);
  await page.click('[data-testid=inl-redo]');
  const gr = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.colour.toLowerCase() === MAGENTA);
  ok(!!gu && !!gr, 'INL: undo takes the typed colour back to the swatch (one entry), redo brings it again');
  await page.waitForTimeout(300);

  // Width, dash, marker and size, opacity: each one entry, undo and redo restore it.
  const step = async (what, label, act, check, look) => {
    const before = await steadyInk(page, CHART, MAGENTA);
    await act();
    const u = await untilUndo(page, label);
    const after = await steadyInk(page, CHART, MAGENTA, (k) => check(before, k));
    const tr = await tracesRow(page, 'inl');
    await page.click('[data-testid=inl-undo]');
    const back = await steadyInk(page, CHART, MAGENTA, (k) => Math.abs(k.out - before.out) <= Math.max(8, before.out * 0.03));
    await page.click('[data-testid=inl-redo]');
    const again = await steadyInk(page, CHART, MAGENTA, (k) => Math.abs(k.out - after.out) <= Math.max(8, after.out * 0.03));
    ok(u?.includes(label) && check(before, after) && check(before, again) && Math.abs(back.out - before.out) <= Math.max(8, before.out * 0.03) && look(tr?.look ?? {}),
      `INL: ${what} shows on the chart (ink outside the legend ${before.out} → ${after.out}, in the legend ${before.inside} → ${after.inside}) and in the Traces tab, one undo entry "${label}", undo and redo restore it`, `${u} back ${back.out} again ${again.out} ${JSON.stringify(tr?.look)}`);
    return after;
  };
  await step('a width of 4 px', 'line width of INL', () => setNum(page, 'width', 4), (b, a) => a.out > b.out * 1.5 && a.inside > b.inside, (l) => l.width === 4);
  await step('a dashed line', 'line style of INL', () => pickChoice(page, 'inl-look-dash', 'dashed'), (b, a) => a.out < b.out * 0.9 && a.inside < b.inside, (l) => l.dash === 'dashed');
  await step('square markers', 'markers of INL', () => pickChoice(page, 'inl-look-marker', 'square'), (b, a) => a.out > b.out && a.inside > b.inside * 1.2, (l) => l.marker === 'square');
  await step('a marker size of 6 px', 'markers of INL', () => setNum(page, 'markerSize', 6), (b, a) => a.out > b.out * 1.05, (l) => l.markerSize === 6);
  await step('an opacity of 40 %', 'opacity of INL', () => setNum(page, 'opacity', 40), (b, a) => a.out < b.out * 0.2, (l) => l.opacity === 0.4);
  // The name.
  await page.fill('[data-testid=inl-look-label]', 'My INL');
  await page.press('[data-testid=inl-look-label]', 'Enter');
  const un = await untilUndo(page, 'legend name of INL');
  const gn = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.label === 'My INL');
  const trn = await tracesRow(page, 'inl');
  await page.click('[data-testid=inl-undo]');
  const gnu = await untilLegend(page, CHART, (L) => !!rowOf(L, 'inl') && rowOf(L, 'inl').label !== 'My INL');
  await page.click('[data-testid=inl-redo]');
  const gnr = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.label === 'My INL');
  ok(/legend name of INL/.test(un ?? '') && !!gn && /My INL/.test(trn?.label ?? '') && !!gnu && !!gnr, 'INL: the legend name "My INL" shows in the legend and the Traces tab, one undo entry "legend name of INL", undo and redo restore it', un);
}

/** All the looks in the SVG, PNG and PDF exports and the report. */
async function exports(h, page) {
  const { ok } = h;
  const svg = svgLooks(text(await grab(page, '[data-testid=inl-chart-export-svg]', '[data-testid=inl-chart-export]')));
  ok(svg.strokes > 0 && svg.widths.some((w) => +w >= 3) && svg.dashed > 0 && svg.fills > 0 && svg.opacities.some((v) => v && +v > 0 && +v <= 0.45) && svg.named,
    'INL SVG export: the magenta line at its width, dashed, with its square markers, at 40 % and named "My INL"', JSON.stringify(svg));
  const png = await pngMagenta(page, (await grab(page, '[data-testid=inl-chart-export-png]', '[data-testid=inl-chart-export]')).bytes);
  ok(png > 100, 'INL PNG export: the line in its colour at its opacity', `${png} px`);
  const pdf = await pdfLooks((await grab(page, '[data-testid=inl-chart-export-pdf]', '[data-testid=inl-chart-export]')).bytes);
  ok(pdf.magenta > 0 && [...pdf.widths].some((w) => w >= 3) && pdf.dashes > 0 && [...pdf.alphas].some((a) => a > 0 && a <= 0.45) && pdf.text.includes('My INL'),
    'INL PDF export: the magenta line at its width, dashed, at 40 % and named "My INL" (pdf.js operators and text)', JSON.stringify({ ...pdf, text: pdf.text.slice(0, 40), widths: [...pdf.widths].slice(0, 8), alphas: [...pdf.alphas] }));
  const rep = svgLooks(text(await grab(page, '[data-testid=inl-exp-report-html]')));
  ok(rep.strokes > 0 && rep.widths.some((w) => +w >= 2) && rep.dashed > 0 && rep.opacities.some((v) => v && +v > 0 && +v <= 0.45) && rep.named, 'report (HTML): its INL charts draw the line in its looks and name it "My INL"', JSON.stringify(rep));
}

export async function areaPlotLooks(browser, base, flags, h) {
  console.log('\n=== area plotlooks (P5b, D52)');
  const { ok, openPage, OUT, join } = h;

  // 1. The wait of the part `look`, with ?inlSlowParts=1500.
  {
    const o = await openPage(browser, base, {}, '?inlSlowParts=1500');
    const page = o.page;
    await example(h, page, false);
    // W4b-2: the Inspector's own part (slowed too) there first, so the wait seen is the part look's.
    await showInspector(page);
    await page.waitForSelector('[data-testid=inl-inspector]', { timeout: 8000 }).catch(() => {});
    await page.click('[data-testid=inl-log-swatch]');
    const w0 = await page.waitForSelector(`${SEC} [data-testid=inl-part-loading][data-part=look]`, { timeout: 1400 }).then(() => true, () => false);
    const s1 = await untilSection(page, (s) => !!s.title, 8000);
    ok(w0 && !!s1, 'slow parts: the section shows the wait of the part look, then its body', JSON.stringify(s1));
    ok(o.rec.errors.length === 0, 'slow parts: no page error', o.rec.errors.slice(0, 3).join(' '));
    await o.context.close();
    const p2 = await openPage(browser, base, {}, '?inlSlowParts=1500');
    await example(h, p2.page, false);
    await chartTab(p2.page, 'inl');
    await p2.page.click('[data-testid=inl-chart-traces]');
    const w1 = await p2.page.waitForSelector('[data-testid=inl-left-panel-traces] [data-testid=inl-part-loading][data-part=traces]', { timeout: 1400 }).then(() => true, () => false);
    const r1 = await p2.page.waitForSelector('[data-testid=inl-traces-list] [data-testid^=inl-trace-props-]', { timeout: 8000 }).then(() => true, () => false);
    ok(w1 && r1, 'slow parts: the Traces tab shows the wait of the part traces in its rows\' place, then the rows with their inspect buttons');
    await p2.context.close();
  }

  // 2. The openings, the changes and the exports on the example pair's INL.
  const o = await openPage(browser, base);
  const page = o.page;
  await example(h, page);
  await chartTab(page, 'inl');
  const g = await untilLegend(page, CHART, (L) => !!rowOf(L, 'inl') && !!rowOf(L, 'band'));
  // W5b: the toolbar's Traces button opens the left panel's Traces tab and focuses it; the tab follows the chart kind.
  const tabbed = await openTraces(page);
  // The focus moves on the next frames (LeftPanel.tsx' opener), maybe after the list is there.
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'inl-left-tab-traces', null, { timeout: 3000 }).catch(() => {});
  const tf = await page.evaluate(() => ({ focus: document.activeElement?.getAttribute('data-testid'), kind: document.querySelector('[data-testid=inl-traces-list]')?.dataset.kind, left: document.querySelector('[data-testid=inl-left]')?.hasAttribute('data-shown') }));
  await chartTab(page, 'dnl');
  const kd = await page.waitForFunction(() => document.querySelector('[data-testid=inl-traces-list]')?.dataset.kind === 'dnl', null, { timeout: 6000 }).then(() => true, () => false);
  await page.click('[data-testid=inl-chart-tab-sweep]');
  const ks = await page.waitForFunction(() => document.querySelector('[data-testid=inl-traces-list]')?.dataset.kind === 'sweep', null, { timeout: 6000 }).then(() => true, () => false);
  await chartTab(page, 'inl');
  const ki = await page.waitForFunction(() => document.querySelector('[data-testid=inl-traces-list]')?.dataset.kind === 'inl', null, { timeout: 6000 }).then(() => true, () => false);
  ok(tabbed && tf.focus === 'inl-left-tab-traces' && tf.kind === 'inl' && tf.left && kd && ks && ki, 'the toolbar\'s Traces button opens and focuses the left panel\'s Traces tab, which follows the chart kind (INL → DNL → Sweep → INL)', JSON.stringify({ ...tf, kd, ks, ki }));
  // W5b: a press on a row's box (its name) opens the trace too.
  await page.click('[data-testid=inl-trace-name-band]');
  const a2 = await untilSection(page, (s) => s.trace === 'band' && !!s.title, 4000);
  ok(!!a2, 'opening 0: a press on a Traces tab row opens its trace in the Inspector', JSON.stringify(a2));
  await page.click('[data-testid=inl-trace-props-inl]');
  const a = await untilSection(page, (s) => s.trace === 'inl' && s.focus === 'inl-inspector-toggle-trace', 3000) ?? (await section(page));
  ok(!!a && /INL/.test(a.title) && /\(INL/.test(a.title) && a.scope === 'kind' && a.focus === 'inl-inspector-toggle-trace',
    'opening 1: the Traces tab\'s inspect button names the trace (heading focused)', JSON.stringify(a));
  const gb = await legendOf(page, CHART);
  const band = rowOf(gb?.L ?? g?.L, 'band');
  if (gb && band) {
    const p = centre(gb, band.swatch);
    await page.mouse.click(p.x, p.y);
    await page.locator('[data-testid=inl-legend-more]').click({ timeout: 4000 }).catch(() => {});
  }
  const b = await untilSection(page, (s) => s.trace === 'band' && !!s.title);
  ok(!!b && b.title.includes(band?.label ?? '?') && !(await page.locator('[data-testid=inl-legend-pop]').count()), 'opening 2: the legend popover\'s "More…" names the trace and closes the popover', JSON.stringify(b));
  const u0 = await undoLabel(page);
  const g1 = await legendOf(page, CHART);
  const n = centre(g1, rowOf(g1.L, 'inl').name);
  await page.mouse.dblclick(n.x, n.y);
  const c = await untilSection(page, (s) => s.trace === 'inl' && !!s.title);
  await page.waitForTimeout(600);
  const g2 = await legendOf(page, CHART);
  ok(!!c && /INL/.test(c.title) && !rowOf(g2.L, 'inl').hidden && (await undoLabel(page)) === u0, 'opening 3: a double-click on a legend name names the trace, does not hide it and makes no undo entry', JSON.stringify(c));
  await page.click('[data-testid=inl-left-tab-data]'); // W5b: the Traces tab was opened above.
  await page.click('[data-testid=inl-log-swatch]');
  const lname = await page.locator('[data-testid=inl-log]').first().getAttribute('data-name');
  const d = await untilSection(page, (s) => s.trace.startsWith('log:') && s.focus === 'inl-inspector-toggle-trace', 3000) ?? (await section(page));
  ok(!!d && d.title.includes(lname) && d.scope === 'all' && d.kind === '*' && d.focus === 'inl-inspector-toggle-trace', 'opening 4: a press on the log mark in Logs names the log trace, every chart, the heading focused (W2)', JSON.stringify(d));
  // A plain click on a legend name still hides it (after the double-click's wait).
  const n2 = centre(g2, rowOf(g2.L, 'band').name);
  await page.mouse.click(n2.x, n2.y);
  const gh = await untilLegend(page, CHART, (L) => rowOf(L, 'band')?.hidden === true);
  ok(!!gh && /band|Uncertainty/i.test((await undoLabel(page)) ?? ''), 'a single click on a legend name still hides the trace (one undo entry)');
  await page.click('[data-testid=inl-undo]');

  await openTraces(page);
  await page.click('[data-testid=inl-trace-props-inl]');
  await untilSection(page, (s) => s.trace === 'inl');
  await changes(h, page);
  await exports(h, page);
  const ses = await grab(page, '[data-testid=inl-exp-session-save]');
  const sj = JSON.parse(text(ses));
  const lk = sj.plots?.looks?.inl?.traces?.inl;
  ok(lk?.colour?.toLowerCase() === MAGENTA && lk.width === 4 && lk.dash === 'dashed' && lk.marker === 'square' && lk.markerSize === 6 && lk.opacity === 0.4 && lk.label === 'My INL', 'session file: plots.looks.inl holds every look of the INL trace', JSON.stringify(lk));
  await page.click('[data-testid=inl-inspector-back]');
  ok((await section(page)) === null, "the section closes with the Inspector head's ×");
  ok(o.rec.errors.length === 0, 'inspector: no page error', o.rec.errors.slice(0, 3).join(' '));

  // 3. A reload keeps the looks (kept), a fresh browser gets them from the session file.
  const same = (L, tr) => rowOf(L, 'inl')?.label === 'My INL' && rowOf(L, 'inl')?.colour.toLowerCase() === MAGENTA && tr?.look.width === 4 && tr.look.dash === 'dashed' && tr.look.marker === 'square' && tr.look.opacity === 0.4;
  await page.reload();
  await example(h, page);
  await chartTab(page, 'inl');
  const gk = await untilLegend(page, CHART, (L) => rowOf(L, 'inl')?.label === 'My INL', 10000);
  ok(!!gk && same(gk.L, await tracesRow(page, 'inl')), 'reload: every look of the INL trace is kept (inl.plots.v1)');
  await o.context.close();
  const f = await openPage(browser, base);
  await example(h, f.page);
  await chartTab(f.page, 'inl');
  await f.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  await chartTab(f.page, 'inl');
  const gf = await untilLegend(f.page, CHART, (L) => rowOf(L, 'inl')?.label === 'My INL', 15000);
  ok(!!gf && same(gf.L, await tracesRow(f.page, 'inl')), 'session file opened in a fresh browser: every look of the INL trace is back');
  await f.context.close();

  // 4. A log's look in every chart, and "Only in this chart".
  const l = await openPage(browser, base);
  const lp = l.page;
  await example(h, lp, false);
  // Not a pair, so the Sweep, the Logs comparison and Noise draw each log as its own trace (`log:<id>`).
  if (await lp.locator('[data-testid=inl-pair-dismiss]').count()) {
    await lp.click('[data-testid=inl-pair-dismiss]');
    await idle(lp);
  }
  const logId = await lp.locator('[data-testid=inl-log]').first().getAttribute('data-log-id');
  const lid = `log:${logId}`;
  await lp.click('[data-testid=inl-log-swatch]');
  await untilSection(lp, (s) => s.trace === lid);
  await typeColour(lp, MAGENTA);
  await setNum(lp, 'width', 3);
  const lu = await untilUndo(lp, 'line width of');
  const kinds = ['sweep', 'logs', 'noise'];
  const seen = {};
  for (const k of kinds) {
    if (k === 'sweep') await lp.click('[data-testid=inl-chart-tab-sweep]');
    else if (!(await chartTab(lp, k))) {
      seen[k] = 'not offered';
      continue;
    }
    const sel = k === 'sweep' ? SWEEP : CHART;
    const gl = await untilLegend(lp, sel, (L) => rowOf(L, lid)?.colour.toLowerCase() === MAGENTA, 10000);
    const ink = gl ? await steadyInk(lp, sel, MAGENTA, (q) => q.out > 0) : { out: 0 };
    seen[k] = gl && ink.out > 20 ? 'ok' : `legend ${gl ? 'ok' : rowOf((await legendOf(lp, sel))?.L, lid)?.colour}, ink ${ink.out}`;
  }
  ok(/line width of/.test(lu ?? '') && kinds.every((k) => seen[k] === 'ok'), 'a log\'s look from Logs (every chart) shows on the Sweep, the Logs comparison and Noise', JSON.stringify(seen));
  const ls = JSON.parse(text(await grab(lp, '[data-testid=inl-exp-session-save]')));
  ok(ls.edit?.colours?.[logId] === MAGENTA && ls.plots?.looks?.['*']?.traces?.[lid]?.width === 3, 'session file: the log\'s colour in edit.colours and its width under the looks\' kind *', JSON.stringify({ c: ls.edit?.colours, all: ls.plots?.looks?.['*'] }));
  // Only in this chart: the Sweep green, the comparison and Noise still magenta.
  await lp.click('[data-testid=inl-chart-tab-sweep]');
  const gsw = await untilLegend(lp, SWEEP, (L) => !!rowOf(L, lid));
  const nn = centre(gsw, rowOf(gsw.L, lid).name);
  await lp.mouse.dblclick(nn.x, nn.y);
  const so = await untilSection(lp, (s) => s.trace === lid && s.kind === '*');
  await lp.click('[data-testid=inl-look-scope-chart]');
  const sc = await untilSection(lp, (s) => s.scope === 'chart' && s.kind === 'sweep');
  await typeColour(lp, GREEN);
  const lg = await untilLegend(lp, SWEEP, (L) => rowOf(L, lid)?.colour.toLowerCase() === GREEN);
  const others = {};
  for (const k of ['logs', 'noise']) {
    if (!(await chartTab(lp, k))) continue;
    const gg = await untilLegend(lp, CHART, (L) => !!rowOf(L, lid), 8000);
    others[k] = rowOf(gg?.L, lid)?.colour.toLowerCase();
  }
  ok(!!so && !!sc && !!lg && Object.values(others).length === 2 && Object.values(others).every((v) => v === MAGENTA), '"Only in this chart" on the Sweep colours its lane green and leaves the Logs comparison and Noise in the log\'s magenta', JSON.stringify({ so, sc: !!sc, others }));
  ok(l.rec.errors.length === 0, 'log looks: no page error', l.rec.errors.slice(0, 3).join(' '));
  await l.context.close();

  // 5. The shots in Dark at 1440 and on a phone (the Inspector sheet), the phone without sideways overflow.
  for (const [w, hgt] of [[1440, 900], [390, 844]]) {
    const ctx = w < 500 ? { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: hgt } };
    const s = await openPage(browser, base, ctx);
    await s.page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
    await s.page.reload({ waitUntil: 'load' });
    await s.page.waitForFunction(() => document.documentElement.dataset.dsTheme === 'dark', null, { timeout: 10000 });
    await example(h, s.page, false);
    if (w < 500) await s.page.click('[data-testid=inl-sheet-left]');
    await s.page.click('[data-testid=inl-log-name]');
    const ss = await untilSection(s.page, (q) => !!q.title, 8000);
    await s.page.waitForTimeout(400);
    const ov = await s.page.evaluate((sel) => {
      const e = document.querySelector(sel)?.getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, w: innerWidth, left: e?.left ?? -1, right: e?.right ?? 1e9, shown: !!e && e.width > 0 };
    }, SEC);
    if (w < 500) ok(!!ss && ov.shown && ov.sw <= ov.w && ov.left >= 0 && ov.right <= ov.w + 0.5, 'phone 390: a press on the log name opens the section in the Inspector sheet, without sideways overflow', JSON.stringify(ov));
    const file = join(OUT, `p5b-inspector-${w}.png`);
    await smallShot(browser, s.page, file);
    console.log(`wrote ${file}`);
    // W5b (D60): the Traces tab on the Sweep and on the INL chart (a phone: the Data sheet at Traces).
    for (const k of ['sweep', 'inl']) {
      await s.page.evaluate((k) => document.querySelector(`[data-testid=inl-charts] [data-testid=inl-chart-tab-${k}]`)?.click(), k);
      await s.page.waitForTimeout(300);
      const seen = (await openTraces(s.page)) && (await s.page.waitForFunction((k) => document.querySelector('[data-testid=inl-traces-list]')?.dataset.kind === k, k, { timeout: 6000 }).then(() => true, () => false));
      await s.page.waitForTimeout(300);
      ok(seen, `${w} Dark: the Traces tab lists the ${k === 'sweep' ? 'Sweep' : 'INL chart'}'s traces`);
      const f = join(OUT, `w5b-traces-${k}-${w}.png`);
      await smallShot(browser, s.page, f);
      console.log(`wrote ${f}`);
    }
    await s.context.close();
  }
}

/** Area a11y: the section opened from the legend popover, axe on it, then a Tab walk through its fields. */
export async function traceA11y(page, theme, scan) {
  const g = await legendOf(page, CHART);
  const row = g?.L.rows.find((r) => !r.hidden && r.kind === 'line') ?? g?.L.rows[0];
  if (!row) return { opened: false };
  const p = centre(g, row.swatch);
  await page.mouse.click(p.x, p.y);
  await page.locator('[data-testid=inl-legend-more]').click({ timeout: 4000 }).catch(() => {});
  const s = await untilSection(page, (q) => !!q.title, 8000);
  if (!s) return { opened: false };
  const hard = await scan(page, theme, 'trace inspector', SEC);
  const stops = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate((sel) => {
      const a = document.activeElement;
      if (!a || !document.querySelector(sel)?.contains(a)) return null;
      const cs = getComputedStyle(a);
      // W4d: the plotter's PlSelect (line style, markers) shows its focus as the plotter's: an accent border and a
      // 1 px box-shadow ring in --pl-focus, no outline.
      const shadow = a.getAttribute('role') === 'combobox' && /[1-9][\d.]*px/.test(cs.boxShadow) && cs.boxShadow !== 'none';
      return { id: a.dataset.testid ?? a.id ?? a.tagName, ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || shadow };
    }, SEC);
    if (!f) break;
    stops.push(f);
  }
  const ids = stops.map((q) => q.id);
  const want = ['inl-look-colour', 'inl-look-width', 'inl-look-dash', 'inl-look-opacity', 'inl-look-label', 'inl-look-shown'];
  await page.click('[data-testid=inl-inspector-back]').catch(() => {});
  return { opened: true, hard, stops: ids, reached: want.every((w) => ids.includes(w)), rings: stops.every((q) => q.ring) };
}

/** Area contrast: the section's text and controls over their real background, opened from the Traces tab on INL. */
export async function traceContrast(page) {
  await openTraces(page);
  const ok = await page.locator('[data-testid=inl-trace-props-inl]').click({ timeout: 6000 }).then(() => true, () => false);
  if (!ok || !(await untilSection(page, (s) => !!s.title, 8000))) return [{ what: 'inl-trace-inspector', state: 'missing', fg: 0, told: 0, need: 'present' }];
  await page.mouse.move(1, 1);
  await page.waitForTimeout(300);
  const rows = await page.evaluate((sel) => {
    const out = [];
    const root = document.querySelector(sel);
    for (const el of root.querySelectorAll('label > span:first-child, label > span + span, legend, p, input[type=number], input[type=text], select, button:not(:disabled)')) {
      if (!el.getClientRects().length) continue;
      const kind = el.tagName === 'BUTTON' && !el.textContent.trim() ? 'icon' : 'text';
      out.push({ what: `trace ${el.dataset.testid || el.tagName.toLowerCase()}${el.tagName === 'SPAN' ? ` "${el.textContent.slice(0, 14)}"` : ''}`, state: 'section', ...window.__contrast(el, kind) });
    }
    return out;
  }, SEC);
  await page.click('[data-testid=inl-inspector-back]');
  return rows;
}
