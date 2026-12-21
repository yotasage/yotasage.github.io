/**
 * P6b-1 (D55): the More ▾ charts as `PyFigure`s, from the same inputs as their display lists: Noise (a kind of the
 * comparison input, chart/noise.ts), Bits and Averaging (chart/arch.ts), the drift model and the auxiliary value
 * (chart/driftfit.ts). As P6a's results.ts: each chart is built once for its traces and panels; the series hold the
 * input's own arrays (`src` names them for the family's `…Field`); hover marks are left out, the pick kept.
 */
import { allanList, bitsList, type AllanInput, type BitsInput } from '../../chart/arch';
import { compareList, type CompareInput } from '../../chart/compare';
import { auxList, driftModelList, type AuxInput, type DriftModelInput } from '../../chart/driftfit';
import { noiseCodeX, noiseSeriesId } from '../../chart/noise';
import { TICK_PX } from '../../chart/results';
import { runColour } from '../../chart/theme';
import { twoLines } from '../../plot/fitText';
import { frameOf, legendOf, notesOf, panelOf, pick, prefixed, SeriesSink, where, type PyExtras } from './common';
import type { PyBand, PyBars, PyErrorbar, PyFigure, PyFill, PyHline, PyLine, PyPanel, PyPoints, PyText, PyVline, PyVspan } from './types';

const finite = Number.isFinite;
const LABEL = 10.5;
const arr = (v: unknown, name: string): ArrayLike<number> => {
  if (v && (ArrayBuffer.isView(v) || Array.isArray(v))) return v as ArrayLike<number>;
  throw new Error(`field ${name} unknown`);
};
const fig = (kind: string, width: number, height: number, frame: PyFigure['frame'], panels: PyPanel[], extra: PyExtras, unit = 'LSB'): PyFigure => ({
  kind, width, height, tickSize: TICK_PX, labelSize: LABEL, frame, panels, notes: notesOf(extra.notes, panels, extra.unit ?? unit, extra), legend: legendOf(panels, extra.legend, extra.noLegend),
});

// ---- Noise ----

/** An array of the Noise chart's input: `noise:<trace id>.x|sigma|codes|codeX|codeSigma` (a series' points). */
export function noiseField(input: CompareInput, name: string): ArrayLike<number> {
  const m = /^noise:(.*)\.(\w+)$/.exec(name);
  const s = m ? input.noise?.series.find((q, i) => noiseSeriesId(q, i) === m[1]) : undefined;
  return arr(s && (s.pts as unknown as Record<string, unknown>)[m![2]], name);
}

/** The Noise chart: each log's visits faded (those above the top as triangles there), its per-code σ, its fit dashed. */
export function noiseSpec(input: CompareInput, extra: PyExtras = {}): PyFigure {
  const chart = compareList(input);
  const th = input.theme;
  const w = input.words;
  const sink = new SeriesSink(chart.traces, input.style);
  const c = chart.panels[0];
  const yl = prefixed(w.sigma ?? 'σ (V)', c.y0, c.y1, c.h, TICK_PX);
  const p = panelOf(c, w.levelV ?? 'Level (V)', yl.label, { yExp: yl.exp });
  const d = input.noise;
  d?.series.forEach((s, si) => {
    const id = noiseSeriesId(s, si);
    const f = (k: string) => `noise:${id}.${k}`;
    const vis = where(s.pts.x.length, (i) => !(s.pts.sigma[i] > c.y1));
    const above = where(s.pts.x.length, (i) => s.pts.sigma[i] > c.y1);
    if (vis.length) sink.add<PyPoints>(p, id, { colour: s.colour, marker: 'circle', markerSize: 1.75, alpha: 0.35 }, { kind: 'points', x: pick(s.pts.x, vis), y: pick(s.pts.sigma, vis), src: { fields: { x: f('x'), y: f('sigma') }, idx: vis } });
    if (above.length) sink.add<PyPoints>(p, id, { colour: s.colour, marker: 'triangle', markerSize: 3, alpha: 0.6 }, { kind: 'points', x: pick(s.pts.x, above), y: above.map(() => 1 - 5 / c.h), yAxes: true, src: { fields: { x: f('x') }, idx: above } });
    if (s.pts.codes.length) sink.add<PyPoints>(p, id, { colour: s.colour, marker: 'circle', markerSize: 3 }, { kind: 'points', x: pick(s.pts.codeX), y: pick(s.pts.codeSigma), src: { fields: { x: f('codeX'), y: f('codeSigma') } } });
    if (s.fit) {
      const xs = [c.x0, ...(c.x0 < 0 && c.x1 > 0 ? [0] : []), c.x1];
      sink.add<PyLine>(p, `fit:${id}`, { colour: s.colour, width: 2, dash: [6, 3] }, { kind: 'line', x: xs, y: xs.map((v) => s.fit!.a + s.fit!.b * Math.abs(v)) });
    }
    const pi = input.pick === null ? -1 : s.pts.codes.indexOf(input.pick);
    if (pi >= 0) sink.add<PyPoints>(p, null, { colour: th.accent, marker: 'circle', markerSize: 5 }, { kind: 'points', x: [s.pts.codeX[pi]], y: [s.pts.codeSigma[pi]] });
  });
  const px = d ? noiseCodeX(d, input.pick) : NaN;
  if (finite(px)) sink.add<PyVline>(p, null, { colour: th.accent, width: 1.5 }, { kind: 'vline', x: [px] });
  return fig('compare-noise', input.width, input.height, frameOf(th), [p], extra, 'V');
}

// ---- Bits ----

/** An array of the Bits chart's input: `series:<id>.values|bars`, `residual.codes|lsb`. */
export function bitsField(input: BitsInput, name: string): ArrayLike<number> {
  const m = /^(.*)\.(\w+)$/.exec(name);
  if (!m) throw new Error(`bits field ${name} unknown`);
  if (m[1] === 'residual') return arr(input.data.residual && (input.data.residual as unknown as Record<string, unknown>)[m[2]], name);
  const s = input.data.series.find((q) => `series:${q.id}` === m[1]);
  return arr(s && (s as unknown as Record<string, unknown>)[m[2]], name);
}

/** The Bits chart: bars per category (the largest change in the accent) with their intervals, runs' dots, the residual strip. */
export function bitsSpec(input: BitsInput, extra: PyExtras = {}): PyFigure {
  const chart = bitsList(input);
  const { data: d, theme: th, words: w } = input;
  const L = chart.layout;
  const sink = new SeriesSink(chart.traces, input.style);
  const [cm, cr] = chart.panels;
  const yl = d.unit === 'V' ? prefixed(w.y, cm.y0, cm.y1, cm.h, TICK_PX) : { label: w.y, exp: 0 };
  const main = panelOf(cm, null, yl.label, { yExp: yl.exp });
  main.xCategories = { at: d.cats.map((_, i) => i), labels: d.cats.map((c) => w.cat(c)) };
  const panels = [main];
  // Sizes as the chart computes them in px, then in category units.
  const slot = L.xSet ? L.plotW / (L.x1 - L.x0) : L.plotW / Math.max(1, d.cats.length);
  const u = (L.x1 - L.x0) / L.plotW;
  const barS = d.series.filter((s) => s.style === 'bar');
  const dotS = d.series.filter((s) => s.style === 'dot');
  const groupW = slot * (dotS.length ? 0.42 : 0.6);
  const barW = Math.min(36, groupW / Math.max(1, barS.length));
  const dotGap = Math.min(7, (slot * 0.36) / Math.max(1, dotS.length));
  sink.add<PyHline>(main, null, { colour: th.axis, width: 1.5 }, { kind: 'hline', y: [0] });
  const big = d.view === 'change' && d.largest ? d.largest : null;
  barS.forEach((s, j) => {
    const colour = s.colour || input.colour;
    const isBig = (i: number) => !!big && big.cat === i && d.series[big.series] === s;
    const left = (i: number) => i - ((dotS.length ? slot * 0.08 : 0) + (barW * barS.length) / 2 - j * barW) * u;
    const idx = where(s.values.length, (i) => finite(s.values[i]) && !isBig(i));
    const src = (ix: number[]) => ({ fields: { height: `series:${s.id}.values` }, idx: ix });
    if (idx.length) sink.add<PyBars>(main, s.id, { colour, alpha: 0.85 }, { kind: 'bars', x: idx.map((i) => left(i) + u), height: pick(s.values, idx), width: Math.max(1, barW - 2) * u, align: 'edge', src: src(idx) });
    const bi = big && d.series[big.series] === s && finite(s.values[big.cat]) ? [big.cat] : [];
    if (bi.length) sink.add<PyBars>(main, 'largest', { colour: th.accent, alpha: 0.85 }, { kind: 'bars', x: [left(bi[0]) + u], height: [s.values[bi[0]]], width: Math.max(1, barW - 2) * u, align: 'edge', src: src(bi) });
    const err = where(s.values.length, (i) => finite(s.values[i]) && finite(s.bars[i]) && s.bars[i] > 0);
    if (err.length) sink.add<PyErrorbar>(main, 'bars', { colour: th.ink, width: 1 }, { kind: 'errorbar', x: err.map((i) => left(i) + (barW / 2) * u), y: pick(s.values, err), err: pick(s.bars, err), cap: Math.min(barW / 3, 5), src: { fields: { y: `series:${s.id}.values`, err: `series:${s.id}.bars` }, idx: err } });
  });
  dotS.forEach((s, j) => {
    const idx = where(s.values.length, (i) => finite(s.values[i]));
    const x = (i: number) => i + (slot * 0.12 + j * dotGap) * u;
    const err = idx.filter((i) => finite(s.bars[i]) && s.bars[i] > 0);
    if (err.length) sink.add<PyErrorbar>(main, s.id, { colour: s.colour, width: 1 }, { kind: 'errorbar', x: err.map(x), y: pick(s.values, err), err: pick(s.bars, err), cap: 0, src: { fields: { y: `series:${s.id}.values`, err: `series:${s.id}.bars` }, idx: err } }, false);
    if (idx.length) sink.add<PyPoints>(main, s.id, { colour: s.colour, marker: 'circle', markerSize: 2.5 }, { kind: 'points', x: idx.map(x), y: pick(s.values, idx), src: { fields: { y: `series:${s.id}.values` }, idx } });
  });
  if (cr && d.residual) {
    const res = panelOf(cr, w.code, w.residual, { xInteger: true });
    panels.push(res);
    sink.add<PyHline>(res, null, { colour: th.axis, width: 1 }, { kind: 'hline', y: [0] });
    const r = d.residual;
    const idx = where(r.codes.length, (i) => finite(r.lsb[i]));
    sink.add<PyLine>(res, 'residual', { colour: input.colour, width: 1.25, marker: 'circle', markerSize: 2 }, { kind: 'line', x: pick(r.codes, idx), y: pick(r.lsb, idx), src: { fields: { x: 'residual.codes', y: 'residual.lsb' }, idx } });
  }
  return fig('bits', input.width, input.height, frameOf(th), panels, extra, d.unit);
}

// ---- Averaging ----

/** An array of the Averaging chart's input: `curve:<j>.tauS|m|adev|bmSe` (the code's j-th curve); K26b (BL592):
 *  `ciLo`, `ciHi` its 95 % bounds. */
export function allanField(input: AllanInput, name: string): ArrayLike<number> {
  const m = /^curve:(\d+)\.(\w+)$/.exec(name);
  const c = m ? input.data.curves[Number(m[1])] : undefined;
  const k = m?.[2];
  return arr(c && (k === 'ciLo' ? c.ci?.lo : k === 'ciHi' ? c.ci?.hi : (c as unknown as Record<string, unknown>)[k!]), name);
}

/** The Averaging chart (log–log): the Allan deviation, the batch-means SE dashed, white σ/√m dotted, other visits faded, the minimum ringed. */
export function allanSpec(input: AllanInput, extra: PyExtras = {}): PyFigure {
  const chart = allanList(input);
  const { data: d, theme: th, words: w, colour } = input;
  const sink = new SeriesSink(chart.traces, input.style);
  const p = panelOf(chart.panels[0], w.x, w.y);
  if (w.title) p.title = w.title;
  const xKey = d.timed ? 'tauS' : 'm';
  const pos = (xs: ArrayLike<number>, ys: (i: number) => number) => where(xs.length, (i) => xs[i] > 0 && ys(i) > 0 && finite(ys(i)));
  for (let j = d.curves.length - 1; j >= 1; j--) {
    const c = d.curves[j];
    const xs = d.timed ? c.tauS : c.m;
    const idx = pos(xs, (i) => c.adev[i]);
    if (idx.length >= 2) sink.add<PyLine>(p, 'visits', { colour, width: 1, alpha: 0.35 }, { kind: 'line', x: pick(xs, idx), y: pick(c.adev, idx), src: { fields: { x: `curve:${j}.${xKey}`, y: `curve:${j}.adev` }, idx } });
  }
  const c0 = d.curves[0];
  if (c0) {
    const xs = d.timed ? c0.tauS : c0.m;
    // K26b (BL592): K7p's 95 % bounds (BL286) as the faint band under the curve, trace `ci` (chart/allanMore.ts).
    const ci = d.bounds ? c0.ci : undefined;
    if (ci) {
      const ii = where(xs.length, (i) => xs[i] > 0 && ci.lo[i] > 0 && finite(ci.hi[i]));
      if (ii.length >= 2) sink.add<PyFill>(p, 'ci', { colour, alpha: 0.16 }, { kind: 'fill', x: pick(xs, ii), lo: pick(ci.lo, ii), hi: pick(ci.hi, ii), src: { fields: { x: `curve:0.${xKey}`, lo: 'curve:0.ciLo', hi: 'curve:0.ciHi' }, idx: ii } });
    }
    const white = (i: number) => c0.sigmaV / Math.sqrt(c0.m[i]);
    const wi = pos(xs, white);
    if (wi.length >= 2) sink.add<PyLine>(p, 'white', { colour: th.ink2, width: 1, dash: [2, 3] }, { kind: 'line', x: pick(xs, wi), y: wi.map(white), src: { fields: { x: `curve:0.${xKey}` }, idx: wi } });
    const bi = pos(xs, (i) => c0.bmSe[i]);
    const bsrc = { fields: { x: `curve:0.${xKey}`, y: 'curve:0.bmSe' }, idx: bi };
    if (bi.length >= 2) sink.add<PyLine>(p, 'bm', { colour, width: 1.25, dash: [6, 3] }, { kind: 'line', x: pick(xs, bi), y: pick(c0.bmSe, bi), src: bsrc });
    if (bi.length) sink.add<PyPoints>(p, 'bm', { colour, marker: 'square', markerSize: 2, alpha: 0.7 }, { kind: 'points', x: pick(xs, bi), y: pick(c0.bmSe, bi), src: bsrc });
    const ai = pos(xs, (i) => c0.adev[i]);
    if (ai.length) sink.add<PyLine>(p, 'adev', { colour, width: 1.75, marker: 'circle', markerSize: 2.5 }, { kind: 'line', x: pick(xs, ai), y: pick(c0.adev, ai), src: { fields: { x: `curve:0.${xKey}`, y: 'curve:0.adev' }, idx: ai } });
    const mx = d.timed ? c0.min.tauS : c0.min.m;
    if (c0.min.adev > 0 && mx > 0) {
      const ring = sink.add<PyPoints>(p, 'min', { colour: th.accent, marker: 'circle', markerSize: 6, alpha: 0.9 }, { kind: 'points', x: [mx], y: [c0.min.adev] });
      const L = chart.layout;
      const right = (Math.log10(mx) - L.lx0) / (L.lx1 - L.lx0) > 0.6;
      // K18c (BL496): the label goes to a side of the minimum where it covers no line (Python's fit_point, tikz.ts),
      // else in two lines; with no free place it is left out when the legend names the ring in the same words.
      const two = twoLines(w.min);
      const drop = !extra.noLegend && ring?.label === w.min;
      sink.add<PyText>(p, 'min', { colour: th.accent }, { kind: 'text', text: w.min, x: mx, y: c0.min.adev, frame: 'data', dx: right ? -9 : 9, dy: -9, ha: right ? 'right' : 'left', va: 'top', size: LABEL, bold: true, around: 'sides', ...(two ? { alt: [two.join('\n')] } : {}), ...(drop ? { drop } : {}) });
    }
  }
  return fig('allan', input.width, input.height, frameOf(th), [p], extra, 'V');
}

// ---- Drift model ----

/** An array of the drift model's input: `tH`, `o`, `oBar`, `g`, `gBar`. */
export function driftModelField(input: DriftModelInput, name: string): ArrayLike<number> {
  return arr((input.data as unknown as Record<string, unknown>)[name], name);
}

/** The drift model: o(t) over g(t) with their k·u bands, the runs shaded, tRef dashed. */
export function driftModelSpec(input: DriftModelInput, extra: PyExtras = {}): PyFigure {
  const chart = driftModelList(input);
  const { data: d, theme: th, colour: c, words: w } = input;
  const sink = new SeriesSink(chart.traces, input.style);
  const [co, cg] = chart.panels;
  const ol = prefixed(w.o, co.y0, co.y1, co.h, TICK_PX);
  const po = panelOf(co, null, ol.label, { yExp: ol.exp });
  const pg = panelOf(cg, w.time, w.g);
  const panel = (p: PyPanel, id: 'o' | 'g', v: Float64Array, bar: Float64Array) => {
    d.runs.forEach((r, j) => sink.add<PyVspan>(p, `run:${r.n - 1}`, { colour: runColour(j), alpha: 0.07 }, { kind: 'vspan', x0: [r.fromH], x1: [r.toH] }));
    const bi = where(v.length, (i) => finite(v[i]) && finite(bar[i]));
    if (bi.length >= 2) sink.add<PyBand>(p, `band:${id}`, { colour: c, alpha: 0.2 }, { kind: 'band', x: pick(d.tH, bi), y: pick(v, bi), err: pick(bar, bi), src: { fields: { x: 'tH', y: id, err: `${id}Bar` }, idx: bi } });
    sink.add<PyHline>(p, null, { colour: th.axis, width: 1.5 }, { kind: 'hline', y: [0] });
    const li = where(v.length, (i) => finite(v[i]));
    if (li.length >= 2) sink.add<PyLine>(p, id, { colour: c, width: 1.75 }, { kind: 'line', x: pick(d.tH, li), y: pick(v, li), src: { fields: { x: 'tH', y: id }, idx: li } });
    sink.add<PyVline>(p, 'tref', { colour: th.ink2, width: 1, dash: [6, 3] }, { kind: 'vline', x: [d.tRefH] });
  };
  panel(po, 'o', d.o, d.oBar);
  panel(pg, 'g', d.g, d.gBar);
  // K18c (BL496): t_ref's word goes to a side of its line, at the foot or the top, where it covers no data.
  if (d.tRefH >= co.x0 && d.tRefH <= co.x1) sink.add<PyText>(po, 'tref', { colour: th.ink2 }, { kind: 'text', text: w.tRef, x: d.tRefH, y: 0, frame: 'xdata', dx: 4, dy: 4, ha: 'left', va: 'bottom', size: 10, around: 'sides' });
  return fig('drift-model', input.width, input.height, frameOf(th), [po, pg], extra, 'V');
}

// ---- Auxiliary value ----

/** An array of the auxiliary chart's input: `points.aux|v` (one code's visits). */
export function auxField(input: AuxInput, name: string): ArrayLike<number> {
  if (name === 'points.aux') return input.code.points.map((p) => p.aux);
  if (name === 'points.v') return input.code.points.map((p) => p.v);
  throw new Error(`aux field ${name} unknown`);
}

/** The auxiliary chart: one code's visit means against the auxiliary value, and the fitted line dashed. */
export function auxSpec(input: AuxInput, extra: PyExtras = {}): PyFigure {
  const chart = auxList(input);
  const { code: cd, theme: th, colour, words: w } = input;
  const sink = new SeriesSink(chart.traces, input.style);
  const c = chart.panels[0];
  const yl = prefixed(w.y, c.y0, c.y1, c.h, TICK_PX);
  const p = panelOf(c, w.x, yl.label, { yExp: yl.exp });
  if (w.title) p.title = w.title;
  if (finite(cd.slope) && finite(cd.interceptV)) sink.add<PyLine>(p, 'fit', { colour: th.ink2, width: 1.25, dash: [6, 3] }, { kind: 'line', x: [c.x0, c.x1], y: [cd.interceptV + cd.slope * c.x0, cd.interceptV + cd.slope * c.x1] });
  const idx = where(cd.points.length, (i) => finite(cd.points[i].aux) && finite(cd.points[i].v));
  if (idx.length) sink.add<PyPoints>(p, 'points', { colour, marker: 'circle', markerSize: 3.5 }, { kind: 'points', x: idx.map((i) => cd.points[i].aux), y: idx.map((i) => cd.points[i].v), src: { fields: { x: 'points.aux', y: 'points.v' }, idx } });
  return fig('drift-aux', input.width, input.height, frameOf(th), [p], extra, 'V');
}
