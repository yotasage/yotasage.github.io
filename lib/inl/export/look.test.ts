// Step E3 of docs/inl-dnl/milestones-7.md (D86, D87): the Export tab's look on a figure. Without look fields every
// golden chart's figure is today's (its list with legend.ts' legend); the look's golden set (lookCases.ts: INL, DNL,
// Runs and the ADC histogram at IEEE one column and the thesis page in six looks) equals the hashes in
// look-golden.json (INL_LOOK_WRITE=1 writes them, only when a list changes on purpose), and each option draws the
// items it should: the title above the panels, grid lines in the plot's clip only, the frame without its top line in
// `axes`, tick marks outside for `out`, the legend in its place, columns and box, the palette by trace order, the
// marker scale and the axis labels; the Python spec carries the same look.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { LIGHT_THEME } from '../chart/theme';
import type { ExportFigure, LookFields } from '../exportTab/doc';
import { GREYS, OKABE_ITO_COLOURS } from '../exportTab/palettes';
import type { ChartPanel, FrameInput } from '../plot/frame';
import { LOOK } from '../plot/frameLook';
import { listWithLegend } from '../plot/legend';
import { canonicalItems, goldenCases } from '../plot/goldenCases';
import { lookCases, type LookCase } from './lookCases';
import { figureSpec } from './pyspec/index';
import { chartOf, lookChart, lookFields, lookInput, paletteLooks, withFrame } from '../../../components/Inl/export/look';

const root = process.cwd();
const FILE = join(root, 'lib', 'inl', 'export', 'look-golden.json');
const text = (list: DisplayList) => canonicalItems(list).map((r) => `${r.path}\t${r.json}`).join('\n');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const th = LIGHT_THEME;

/** Every segment of `segments` paths and polylines of `items` (top level only unless `deep`), with the clip it is in. */
function strokes(items: readonly DisplayItem[], keep: (it: DisplayItem & { k: 'path' }) => boolean, clip: DisplayItem | null = null, out: { seg: number[]; clip: DisplayItem | null }[] = []) {
  for (const it of items) {
    if (it.k === 'clip') strokes(it.items, keep, it, out);
    else if (it.k === 'path' && keep(it)) {
      const step = it.segments ? 4 : 2;
      for (let i = 0; i + 3 < it.xy.length; i += step) out.push({ seg: [it.xy[i], it.xy[i + 1], it.xy[i + 2], it.xy[i + 3]], clip });
    }
  }
  return out;
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.6;
const onRect = (it: DisplayItem, p: ChartPanel) => it.k === 'rect' && near(it.x, p.x) && near(it.y, p.y) && near(it.w, p.w) && near(it.h, p.h);

/**
 * E4d: where today's legend covers a text (tick labels, `end-point line`, `fit`) or data while a corner is free of
 * both, the figure moves it there, or above the plots; where the x axis' first tick label meets the y axis' lowest, the
 * y one is left out. Every other golden chart is today's figure.
 */
const E4D_MOVED: Record<string, string> = {
  'inl-owner-all': 'the legend covered the band: bottom left, free',
  'bits-error': 'the legend covered the run dots: a free corner',
  'hist-owner-all': 'the y tick 0 met the x tick −1.0 at the corner',
  'adc-hist-narrow': 'the legend covered the y tick labels: above',
  'adc-trans-narrow': 'the legend covered the y tick labels and "end-point line": above',
  'driftfit-model': 'the legend covered the run labels and "tRef": above',
  'driftfit-aux': 'the legend covered "fit": bottom left',
  // K5 (BL270): the settled normalisation widens the synth's error bars by up to 0.2 px, enough to reach the legend.
  'compare-pair-side': 'the legend covered the bars of the right panel: a free corner',
};

test('without look fields every golden chart gives today\'s figure (its list with the legend), but where E4d moved it', () => {
  for (const g of goldenCases()) {
    if (!g.input) continue;
    const fi = withFrame(g.input(), { ownLegend: false });
    const inp = fi.input as { width: number; height: number };
    const now = lookChart(fi, inp.width, inp.height);
    const before = listWithLegend(chartOf(fi), th, (fi.input as FrameInput).style);
    if (E4D_MOVED[g.name]) assert.notEqual(text(now.list), text(before), `${g.name}: ${E4D_MOVED[g.name]}`);
    else assert.equal(text(now.list), text(before), g.name);
  }
});

test('the look\'s golden set: 48 figures equal their recorded hashes', () => {
  const cases = lookCases();
  assert.equal(cases.length, 48);
  const got: Record<string, string> = {};
  for (const k of cases) got[k.name] = sha(text(k.draw().list));
  if (process.env.INL_LOOK_WRITE === '1') writeFileSync(FILE, `${JSON.stringify(got, null, 2)}\n`);
  const want: Record<string, string> = JSON.parse(readFileSync(FILE, 'utf8'));
  for (const k of cases) assert.equal(got[k.name], want[k.name], `${k.name} differs from look-golden.json`);
});

/** Checks of each option of a case's drawn list. */
function checkOptions(k: LookCase) {
  const { fig, list } = k.draw();
  const v = k.variant;
  const f = k.fi.input as FrameInput;
  const P = fig.panels;
  const W = list.width;
  const H = list.height;
  const tag = k.name;
  const top = Math.min(...P.map((p) => p.y));
  // Everything top-level inside the figure.
  for (const it of list.items) if (it.k === 'text') assert.ok(it.x >= -0.5 && it.x <= W + 0.5 && it.y >= -0.5 && it.y <= H + 0.5, `${tag}: text "${it.text}" at ${it.x}, ${it.y} outside ${W} × ${H}`);
  // The title: one text item above the panels.
  const titles = list.items.filter((it) => it.k === 'text' && it.text === v.title);
  if (v.title) {
    assert.equal(titles.length, 1, `${tag}: title`);
    const t = titles[0] as DisplayItem & { k: 'text' };
    assert.ok(t.baseline === 'bottom' && t.y <= top - LOOK.titleGap + 0.01 && t.y - t.font.size * 1.2 >= 0, `${tag}: the title at ${t.y}, panels from ${top}`);
    assert.ok(Math.abs(t.font.size - LOOK.titlePx * (f.titleScale ?? 1)) < 1e-9, `${tag}: title size ${t.font.size}`);
  }
  // The grid: only in clips of the plots, inside them; minor lines only for `minor`.
  const grid = strokes(list.items, (it) => !!it.stroke && (it.stroke.color === th.grid || it.stroke.color === th.gridMinor) && !!it.segments);
  const grids = { none: 'none', major: 'major', both: 'minor', auto: undefined }[v.look.grid];
  for (const s of grids ? grid : []) {
    assert.ok(s.clip && s.clip.k === 'clip', `${tag}: a grid line outside a clip`);
    const c = s.clip as DisplayItem & { k: 'clip' };
    assert.ok(P.some((p) => near(c.x, p.x) && near(c.y, p.y) && near(c.w, p.w) && near(c.h, p.h)), `${tag}: a grid clip not on a plot`);
    for (const [x, y] of [[s.seg[0], s.seg[1]], [s.seg[2], s.seg[3]]]) assert.ok(x >= c.x - 0.6 && x <= c.x + c.w + 0.6 && y >= c.y - 0.6 && y <= c.y + c.h + 0.6, `${tag}: a grid line leaves its plot`);
  }
  const minor = strokes(list.items, (it) => !!it.stroke && it.stroke.color === th.gridMinor && !!it.segments);
  if (grids === 'none') assert.equal(grid.length, 0, `${tag}: grid lines with grid none`);
  if (grids === 'major') assert.ok(grid.length > 0 && minor.length === 0, `${tag}: major grid`);
  if (grids === 'minor') assert.ok(minor.length > 0 && grid.length > minor.length, `${tag}: minor grid`);
  // The frame: a box over the data, the axes' two lines without a top or right one, or none; the plot rect unstroked.
  const ink = v.look.frame === 'auto' ? th.axis : th.ink;
  if (v.look.frame !== 'auto') {
    for (const p of P) {
      const stroked = list.items.filter((it) => onRect(it, p) && it.k === 'rect' && !!it.stroke);
      const lines = list.items.filter((it) => it.k === 'path' && !it.segments && it.stroke?.color === ink && it.xy.length === 6 && near(it.xy[0], p.x) && near(it.xy[1], p.y));
      if (v.look.frame === 'box') assert.ok(stroked.length === 1 && (stroked[0] as { stroke: { color: string } }).stroke.color === ink, `${tag} ${p.id}: box`);
      else assert.equal(stroked.length, 0, `${tag} ${p.id}: a stroked plot rect with frame ${v.look.frame}`);
      if (v.look.frame === 'axes') {
        assert.equal(lines.length, 1, `${tag} ${p.id}: the axes' lines`);
        const xy = (lines[0] as { xy: Float64Array }).xy;
        // Left side down, then the bottom: no segment along the top (y = p.y) or the right (x = p.x + p.w).
        assert.ok(near(xy[2], p.x) && near(xy[3], p.y + p.h) && near(xy[4], p.x + p.w) && near(xy[5], p.y + p.h), `${tag} ${p.id}: axes frame ${Array.from(xy)}`);
      } else assert.equal(lines.length, 0, `${tag} ${p.id}: axes lines with frame ${v.look.frame}`);
    }
  }
  // Ticks: every mark on a plot's edge, outside for `out`, inside for `in`, mirrored on top and right only for in + box.
  if (v.look.ticks !== 'auto') {
    const marks = strokes(list.items, (it) => !!it.segments && !!it.stroke && it.stroke.color === ink).filter((s) => !s.clip);
    assert.ok(marks.length > 0, `${tag}: no tick marks`);
    let top = 0;
    for (const { seg } of marks) {
      const [x0, y0, x1, y1] = seg;
      const p = P.find((q) => (near(y0, y1) && (near(x0, q.x) || near(x0, q.x + q.w)) && y0 >= q.y - 0.6 && y0 <= q.y + q.h + 0.6) || (near(x0, x1) && (near(y0, q.y + q.h) || near(y0, q.y)) && x0 >= q.x - 0.6 && x0 <= q.x + q.w + 0.6));
      assert.ok(p, `${tag}: a tick mark ${seg} on no plot edge`);
      if (!p) continue;
      const inward = near(y0, y1) ? (near(x0, p.x) ? x1 > x0 : x1 < x0) : near(y0, p.y + p.h) ? y1 < y0 : y1 > y0;
      if (near(x0, x1) && near(y0, p.y)) top++;
      assert.equal(inward, v.look.ticks === 'in', `${tag}: tick ${seg} ${inward ? 'inside' : 'outside'} with ticks ${v.look.ticks}`);
    }
    assert.equal(top > 0, v.look.ticks === 'in' && v.look.frame === 'box', `${tag}: ${top} ticks on the top edge`);
  }
  // The legend in its place.
  const L = fig.legend;
  const place = v.look.legend.place;
  const boxes = list.items.filter((it) => it.k === 'rrect');
  if (place === 'none') assert.ok(!L && boxes.length === 0, `${tag}: a legend with place none`);
  else {
    assert.ok(L, `${tag}: no legend`);
    if (!L) return;
    assert.ok(L.x >= -0.01 && L.y >= -0.01 && L.x + L.w <= W + 0.01 && L.y + L.h <= H + 0.01, `${tag}: the legend ${L.x}, ${L.y}, ${L.w} × ${L.h} leaves ${W} × ${H}`);
    assert.equal(boxes.length, v.look.legend.frame ? 1 : 0, `${tag}: legend box`);
    const right = Math.max(...P.map((p) => p.x + p.w));
    const bottom = Math.max(...P.map((p) => p.y + p.h));
    if (place === 'outside-right') assert.ok(L.x >= right + LOOK.outGap - 0.01 && near(L.y, top), `${tag}: right of the plots`);
    if (place === 'below') assert.ok(L.y > bottom + 10, `${tag}: below the plots`);
    if (typeof place === 'string' && ['tl', 'tr', 'bl', 'br'].includes(place)) assert.equal(L.corner, place, `${tag}: corner`);
    if (typeof place === 'object') assert.equal(L.corner, null, `${tag}: dragged`);
    if (place === 'auto') assert.ok(L.corner !== null || L.y + L.h <= top, `${tag}: auto in a corner or above the plots`);
    const xs = new Set(L.rows.map((r) => Math.round(r.swatch.x)));
    const cols = place === 'below' ? Math.min(v.look.legend.columns, L.rows.length) : v.look.legend.columns;
    if (place !== 'auto') assert.equal(xs.size, Math.min(cols, Math.ceil(L.rows.length / Math.ceil(L.rows.length / cols))), `${tag}: ${xs.size} columns`);
    for (const r of L.rows) assert.ok(r.name.x + r.name.w <= L.x + L.w + 0.01, `${tag}: a name leaves the legend`);
  }
  // Axis labels over the chart's.
  for (const [key, want] of Object.entries(v.labels)) if (key.startsWith('main.')) assert.ok(list.items.some((it) => it.k === 'text' && it.text === want), `${tag}: label ${key}`);
  // The Python spec carries the look.
  const spec = figureSpec(k.fi);
  assert.equal(spec.look?.title, v.title || undefined, `${tag}: spec title`);
  assert.equal(spec.look?.grid, grids, `${tag}: spec grid`);
  assert.equal(spec.look?.frame, v.look.frame === 'auto' ? undefined : v.look.frame, `${tag}: spec frame`);
  assert.equal(spec.look?.ticks, v.look.ticks === 'auto' ? undefined : v.look.ticks, `${tag}: spec ticks`);
  const loc = { none: null, 'outside-right': 'outside right', below: 'below', tl: 'upper left', auto: 'best' } as Record<string, string | null>;
  if (typeof place === 'string') assert.equal(spec.legend?.loc ?? null, loc[place], `${tag}: spec legend`);
  else assert.equal(spec.legend?.loc, 'lower center', `${tag}: spec legend of a dragged place`);
  if (v.look.legend.columns > 1 && spec.legend) assert.equal(spec.legend.ncols, v.look.legend.columns, `${tag}: spec columns`);
  if (!v.look.legend.frame && spec.legend) assert.equal(spec.legend.frameon, false, `${tag}: spec legend box`);
  assert.equal(spec.legend?.keep, typeof place === 'object' || place === 'tl' ? true : undefined, `${tag}: a chosen place kept`);
  if (v.labels['main.y']) assert.equal(spec.panels.find((p) => p.id === 'main')?.yLabel, v.labels['main.y'], `${tag}: spec y label`);
  if (f.labelScale) assert.equal(spec.look?.labelScale, f.labelScale, `${tag}: spec label scale`);
}

test('each option draws its items, and the Python spec carries it', () => {
  for (const k of lookCases()) checkOptions(k);
});

test('ticks out and a larger label leave room: tick labels and the y label apart, nothing past the left edge', () => {
  for (const k of lookCases().filter((q) => q.variant.look.ticks === 'out' || (q.fi.input as FrameInput).labelScale)) {
    const { fig, list } = k.draw();
    for (const p of fig.panels) {
      const ticks = list.items.filter((it) => it.k === 'text' && !it.rotate && it.align === 'right' && it.baseline === 'middle' && it.x < p.x && it.x > p.x - 20 && it.y >= p.y - 1 && it.y <= p.y + p.h + 1);
      for (const t of ticks) if (t.k === 'text' && k.variant.look.ticks === 'out') assert.ok(t.x <= p.x - 4 - LOOK.tickMajor + 0.01, `${k.name}: tick label "${t.text}" at ${t.x} over the tick marks`);
      const label = list.items.find((it) => it.k === 'text' && !!it.rotate && it.y >= p.y && it.y <= p.y + p.h);
      if (label && label.k === 'text') assert.ok(label.x - label.font.size * 0.6 >= 0, `${k.name}: the y label past the left edge`);
    }
  }
});

test('the marker scale multiplies every data marker', () => {
  const k = lookCases().find((q) => q.name === 'inl-owner-all/corner@ieee-single') as LookCase;
  const sizes = (fi: typeof k.fi) => {
    const out: number[] = [];
    const walk = (items: readonly DisplayItem[]) => {
      for (const it of items) if (it.k === 'clip') walk(it.items);
      else if (it.k === 'markers') out.push(it.size);
    };
    for (const it of lookChart(fi, 315, 225).list.items) if (it.k === 'clip') walk(it.items);
    return out;
  };
  const a = sizes(k.fi);
  const b = sizes(withFrame(k.fi, { markerScale: undefined }));
  assert.ok(a.length > 0 && a.length === b.length);
  a.forEach((s, i) => assert.ok(Math.abs(s - 1.5 * b[i]) < 1e-9, `marker ${i}: ${s} vs ${b[i]}`));
});

test('the palette by trace order: groups of one colour, dashes only on solid lines, markers only where drawn, guides in greyscale', () => {
  const g = goldenCases().find((q) => q.name === 'inl-owner-all');
  const traces = chartOf(withFrame(g!.input!(), { style: null })).traces;
  const ok = paletteLooks(traces, 'okabe-ito');
  assert.equal(ok.inl.colour, OKABE_ITO_COLOURS[0]);
  assert.equal(ok.band.colour, OKABE_ITO_COLOURS[0], 'the band takes its line\'s colour');
  assert.equal(ok.compare.colour, ok['poly:2'].colour, 'two traces drawn alike stay alike');
  assert.equal(ok.half, undefined, 'guides keep their own colour');
  assert.equal(ok.inl.dash, undefined);
  const grey = paletteLooks(traces, 'grey');
  assert.equal(grey.half.colour, GREYS[1]);
  assert.equal(grey.inl.marker, 'circle');
  assert.equal(grey.compare.dash, undefined, 'a dash of its own is kept');
  assert.equal(grey.compare.marker, undefined, 'a line without markers gets none');
  assert.equal(paletteLooks(traces, 'black')['poly:3'].dash, undefined);
  assert.equal(paletteLooks(traces, 'black').limit.colour, '#000000');
  assert.deepEqual(paletteLooks(traces, 'analyser'), {});
  // The figure's own looks over the palette's.
  const look: LookFields = { palette: 'okabe-ito', grid: 'auto', frame: 'auto', ticks: 'auto', markerScale: 1, legend: { place: 'auto', columns: 1, frame: true }, background: 'white' };
  const fig = { view: { panels: {} }, looks: { inl: { width: 3 } }, title: ' ', labels: {}, legend: null } as unknown as ExportFigure;
  const f = lookFields(fig, look, traces);
  assert.deepEqual(f.style?.traces.inl, { colour: OKABE_ITO_COLOURS[0], width: 3 });
  assert.equal(f.title, undefined, 'a blank title is none');
  assert.equal(f.legend, undefined, 'the default legend is today\'s');
  assert.equal(f.ownLegend, false);
  // As on screen: only the view, style and the page's legend.
  assert.deepEqual(Object.keys(lookInput(g!.input!(), fig, { ...look, palette: 'analyser' }).input).filter((q) => ['title', 'grid', 'frame', 'ticks', 'legend', 'markerScale', 'labels'].includes(q)), []);
});
