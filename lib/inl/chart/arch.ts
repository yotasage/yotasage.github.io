/**
 * L13b (F21, F27): the DAC architecture charts of D12's chart module, display lists for the plotter's writers like
 * results.ts. `bits`: each bit's (or thermometer segment's) weight error against nominal in LSB with its interval and
 * every counted run's own weight beside it, or (`change`) each weight's change between runs in volts; below it the
 * residual INL the weights leave. `allan`: one code's overlapping Allan deviation and batch-means standard error of the
 * mean against the averaging time, log–log, with the white-noise line σ/√m and the minimum marked (or "still falling"
 * when the smallest value is at the longest time). Also the DNL chart's major-carry marks (`carryMarks`) and the INL
 * chart's polynomial overlays (`polyOverlays`), drawn by results.ts.
 */
import { ratioItems } from '../unitWords';
import { logTicks } from '../../plotter/ticks';
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { AllanCurve, ArchResult } from '../arch';
import type { BitWeightFit, BitWeightResult } from '../bitweights';
import { linearPanel, TraceSink, viewDomain, type ChartPanel, type ChartView, type FrameInput, type FrameOutput } from '../plot/frame';
import { axes, hline, inView, padded, range, TICK_PX, vline, xOfValue, type CodeAxis } from './results';
import { font, runColour, type ChartTheme } from './theme';
import { boundsRange, drawBounds, drawOthers, drawStrip, STRIP_ROOM, stripBox, stripPanel, type AllanOther, type AllanStrip, type StripBox, type StripWords } from './allanMore';

export { ARCH_KINDS, type ArchKind } from './kinds';
export * from './archMarks';

const finite = (v: number) => Number.isFinite(v);
/** Coverage factor of the bars: a 95 % interval of a normal error, or the standard uncertainty. */
export const kOf = (interval: '95' | 'u'): number => (interval === '95' ? 1.96 : 1);

// ---- Bits ----

export interface BitCat {
  kind: 'bit' | 'segment';
  index: number;
}

export interface BitsSeries {
  /** V3a: the trace id (`combined`, `run:<k>`, `change:<k>`; k the engine's run index). */
  id: string;
  name: string;
  colour: string;
  /** `bar`: the combined weights or a change; `dot`: one run's own weights, beside the bar. */
  style: 'bar' | 'dot';
  /** Per category (NaN where the series has no value), and the half-width of its bar. */
  values: Float64Array;
  bars: Float64Array;
}

export interface BitsData {
  view: 'error' | 'change';
  /** LSB of the combined fit (`error`) or volts (`change`). */
  unit: 'LSB' | 'V';
  /** The least significant bit first, then the segments. */
  cats: BitCat[];
  series: BitsSeries[];
  /** The residual INL the combined weights leave (LSB per code), its RMS and the share of the INL they explain. */
  residual: { codes: Float64Array; lsb: Float64Array; rms: number; explained: number } | null;
  /** The bar of largest |value| (the `bar` series only). */
  largest: { cat: number; series: number; value: number; bar: number } | null;
}

export interface BitsNames {
  combined: string;
  run(r: number): string;
  change(run: number, against: number): string;
}

const catKey = (c: { kind: string; index: number }) => `${c.kind}:${c.index}`;

function catsOf(fit: BitWeightFit): BitCat[] {
  const bits = fit.weights.filter((w) => w.kind === 'bit').sort((a, b) => a.index - b.index);
  const segs = fit.weights.filter((w) => w.kind === 'segment').sort((a, b) => a.index - b.index);
  return [...bits, ...segs].map((w) => ({ kind: w.kind, index: w.index }));
}

/** The Bits chart's data from the bit weights (null without a combined fit). Runs are the engine's indices. */
export function bitsData(bw: BitWeightResult | null, view: 'error' | 'change', interval: '95' | 'u', names: BitsNames): BitsData | null {
  const fit = bw?.combined ?? null;
  if (!bw || !fit || !fit.weights.length) return null;
  const k = kOf(interval);
  const cats = catsOf(fit);
  const at = new Map(cats.map((c, i) => [catKey(c), i]));
  const empty = () => new Float64Array(cats.length).fill(NaN);
  const series: BitsSeries[] = [];
  if (view === 'error') {
    const v = empty();
    const b = empty();
    for (const w of fit.weights) {
      const i = at.get(catKey(w))!;
      v[i] = w.errorLsb;
      b[i] = (interval === '95' ? (w.k95 ?? k) : k) * w.errorU;
    }
    series.push({ id: 'combined', name: names.combined, colour: '', style: 'bar', values: v, bars: b });
    // Each run's own weights on the combined fit's LSB (their own uncertainties from the levels' terms).
    for (const r of bw.runs) {
      if (!r.fit) continue;
      const rv = empty();
      const rb = empty();
      for (const w of r.fit.weights) {
        const i = at.get(catKey(w));
        if (i === undefined) continue;
        rv[i] = w.weightV / fit.lsbV - w.nominalLsb;
        rb[i] = (k * w.uLevelsV) / Math.abs(fit.lsbV);
      }
      series.push({ id: `run:${r.run}`, name: names.run(r.run), colour: runColour(r.run), style: 'dot', values: rv, bars: rb });
    }
  } else {
    bw.changes.forEach((ch) => {
      const v = empty();
      const b = empty();
      for (const c of ch.changes) {
        const i = at.get(catKey(c));
        if (i === undefined) continue;
        v[i] = c.deltaV;
        b[i] = k * c.uV;
      }
      series.push({ id: `change:${ch.run}`, name: names.change(ch.run, ch.against), colour: runColour(ch.run), style: 'bar', values: v, bars: b });
    });
  }
  let largest: BitsData['largest'] = null;
  series.forEach((s, si) => {
    if (s.style !== 'bar') return;
    for (let i = 0; i < cats.length; i++) if (finite(s.values[i]) && (!largest || Math.abs(s.values[i]) > Math.abs(largest.value))) largest = { cat: i, series: si, value: s.values[i], bar: s.bars[i] };
  });
  const residual = fit.codes.length ? { codes: Float64Array.from(fit.codes), lsb: Float64Array.from(fit.residualLsb), rms: fit.rmsResidualLsb, explained: fit.explained } : null;
  return { view, unit: view === 'error' ? 'LSB' : 'V', cats, series, residual, largest };
}

/**
 * K9 (BL290): a pair's P and N Bits side by side: each log's own combined weight errors (in its own LSB, bars as
 * `bitsData`'s) as two bars per bit or segment, P first; no residual strip. Null unless both have a combined fit.
 */
export function bitsPnData(p: BitWeightResult | null, n: BitWeightResult | null, interval: '95' | 'u', names: readonly [string, string], colours: readonly [string, string]): BitsData | null {
  const fits = [p?.combined ?? null, n?.combined ?? null];
  if (!fits[0]?.weights.length || !fits[1]?.weights.length) return null;
  const k = kOf(interval);
  const seen = new Map<string, BitCat>();
  for (const f of fits) for (const c of catsOf(f!)) seen.set(catKey(c), c);
  const all = [...seen.values()];
  const cats = [...all.filter((c) => c.kind === 'bit'), ...all.filter((c) => c.kind === 'segment')].sort((a, b) => (a.kind === b.kind ? a.index - b.index : 0));
  const at = new Map(cats.map((c, i) => [catKey(c), i]));
  const series: BitsSeries[] = fits.map((f, j) => {
    const v = new Float64Array(cats.length).fill(NaN);
    const b = new Float64Array(cats.length).fill(NaN);
    for (const w of f!.weights) {
      const i = at.get(catKey(w))!;
      v[i] = w.errorLsb;
      b[i] = (interval === '95' ? (w.k95 ?? k) : k) * w.errorU;
    }
    return { id: j ? 'n' : 'p', name: names[j], colour: colours[j], style: 'bar' as const, values: v, bars: b };
  });
  let largest: BitsData['largest'] = null;
  series.forEach((q, si) => {
    for (let i = 0; i < cats.length; i++) if (finite(q.values[i]) && (!largest || Math.abs(q.values[i]) > Math.abs(largest.value))) largest = { cat: i, series: si, value: q.values[i], bar: q.bars[i] };
  });
  return { view: 'error', unit: 'LSB', cats, series, residual: null, largest };
}

export interface BitsLayout extends CodeAxis {
  plotY: number;
  plotH: number;
  y0: number;
  y1: number;
  /** The residual strip: its code axis, top, height and range (LSB). */
  res: CodeAxis | null;
  resY: number;
  resH: number;
  r0: number;
  r1: number;
  /** V3a: the categories, and whether a view sets the x domain (the slots then follow it). */
  cats: number;
  xSet: boolean;
}

/** V3a: `view` sets panel `main` (x in category index, y) and `res` (the strip's own code axis and y). */
export function bitsLayout(d: BitsData, width: number, height: number, view?: ChartView | null): BitsLayout {
  const plotX = 58;
  const plotY = 14;
  const plotW = Math.max(10, width - plotX - 12);
  const n = Math.max(1, d.cats.length);
  const strip = d.residual && d.residual.codes.length >= 2;
  const avail = Math.max(40, height - plotY - (strip ? 36 + 22 : 24));
  const plotH = strip ? Math.max(30, Math.round(avail * 0.72)) : avail;
  let lo = 0;
  let hi = 0;
  for (const s of d.series) {
    const [a, b] = range(s.values, s.bars);
    if (a <= b && (a !== 0 || b !== 0)) (lo = Math.min(lo, a)), (hi = Math.max(hi, b));
  }
  const [y0, y1] = padded(lo, hi, d.unit === 'LSB' ? 0.02 : 1e-5);
  const L: BitsLayout = { plotX, plotW, x0: -0.5, x1: n - 0.5, plotY, plotH, y0, y1, res: null, resY: 0, resH: 0, r0: -1, r1: 1, cats: d.cats.length, xSet: false };
  if (strip) {
    const r = d.residual!;
    const [c0, c1] = range(r.codes);
    L.res = { plotX, plotW, x0: c0 - 0.75, x1: c1 + 0.75 };
    L.resY = plotY + plotH + 22;
    L.resH = Math.max(14, avail - plotH);
    const [a, b] = range(r.lsb);
    const m = Math.max(Math.abs(a), Math.abs(b), 0.01) * 1.15;
    L.r0 = -m;
    L.r1 = m;
  }
  const vx = viewDomain(view, 'main', 'x');
  if (vx) [L.x0, L.x1, L.xSet] = [vx[0], vx[1], true];
  const vy = viewDomain(view, 'main', 'y');
  if (vy) [L.y0, L.y1] = vy;
  const rx = L.res ? viewDomain(view, 'res', 'x') : null;
  if (rx && L.res) [L.res.x0, L.res.x1] = rx;
  const ry = L.res ? viewDomain(view, 'res', 'y') : null;
  if (ry) [L.r0, L.r1] = ry;
  return L;
}

/** V3a: the Bits chart's panels (`main` categorical; `res` the strip with its own code axis). */
export function bitsPanels(L: BitsLayout): ChartPanel[] {
  const out = [linearPanel('main', L.plotX, L.plotY, L.plotW, L.plotH, L.x0, L.x1, L.y0, L.y1, { categorical: true })];
  if (L.res) out.push(linearPanel('res', L.res.plotX, L.resY, L.res.plotW, L.resH, L.res.x0, L.res.x1, L.r0, L.r1));
  return out;
}

/** The category under a pixel (−1 outside). */
export function bitsCatAt(L: BitsLayout, px: number): number {
  if (px < L.plotX || px > L.plotX + L.plotW) return -1;
  const i = Math.round(L.x0 + ((px - L.plotX) / L.plotW) * (L.x1 - L.x0));
  return i >= 0 && i < L.cats ? i : -1;
}

export interface BitsWords {
  /** Y axis label with its unit in brackets, the categories' labels, the strip's axis labels. */
  y: string;
  cat(c: BitCat): string;
  residual: string;
  code: string;
}

export interface BitsInput extends FrameInput {
  width: number;
  height: number;
  data: BitsData;
  theme: ChartTheme;
  /** The source's colour (the combined weights). */
  colour: string;
  words: BitsWords;
  hover: number | null;
}

export interface BitsChart extends FrameOutput {
  list: DisplayList;
  layout: BitsLayout;
  /** Bars and dots drawn, bars with an interval, codes on the strip. */
  bars: number;
  dots: number;
  intervals: number;
  strip: number;
}

export function bitsList(input: BitsInput, L: BitsLayout = bitsLayout(input.data, input.width, input.height, input.view)): BitsChart {
  const { data: d, theme: th, words: w } = input;
  const T = new TraceSink(input.style, input.names, input.ratio);
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const inner: DisplayItem[] = [];
  const Y = (v: number) => L.plotY + L.plotH - ((v - L.y0) / (L.y1 - L.y0)) * L.plotH;
  axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, w.y, null, d.unit === 'V', false);
  const slot = L.xSet ? L.plotW / (L.x1 - L.x0) : L.plotW / Math.max(1, d.cats.length);
  const barSeries = d.series.filter((s) => s.style === 'bar');
  const dotSeries = d.series.filter((s) => s.style === 'dot');
  for (const s of d.series) T.add(s.id, s.name, s.style === 'bar' ? 'bars' : 'points', s.colour || input.colour, 'main');
  if (d.view === 'change' && d.largest) T.add('largest', 'largest', 'bars', th.accent, 'main');
  if (d.series.some((s) => s.style === 'bar' && s.bars.some((b) => finite(b) && b > 0))) T.add('bars', `${w.y} ±`, 'guide', th.ink, 'main');
  if (L.res && d.residual) T.add('residual', w.residual, 'line', input.colour, 'res');
  const groupW = slot * (dotSeries.length ? 0.42 : 0.6);
  const barW = Math.min(36, groupW / Math.max(1, barSeries.length));
  const dotGap = Math.min(7, (slot * 0.36) / Math.max(1, dotSeries.length));
  let bars = 0;
  let dots = 0;
  let intervals = 0;
  const err: number[] = [];
  const y0 = Y(0);
  if (input.hover !== null && input.hover >= 0) inner.push({ k: 'rect', x: L.xSet ? xOfValue(L, input.hover - 0.5) : L.plotX + input.hover * slot, y: L.plotY, w: slot, h: L.plotH, fill: th.ink2, alpha: 0.08 });
  hline(inner, L, Math.round(y0) + 0.5, th.axis, 1.5);
  d.cats.forEach((c, i) => {
    const cx = xOfValue(L, i);
    const left = cx - (dotSeries.length ? slot * 0.08 : 0) - (barW * barSeries.length) / 2;
    barSeries.forEach((s, j) => {
      const v = s.values[i];
      if (!finite(v)) return;
      const x = left + j * barW;
      const colour = s.colour || input.colour;
      const big = d.largest && d.largest.cat === i && d.series[d.largest.series] === s;
      T.put(inner, big && d.view === 'change' ? 'largest' : s.id, { k: 'rect', x: x + 1, y: Math.min(y0, Y(v)), w: Math.max(1, barW - 2), h: Math.max(1, Math.abs(Y(v) - y0)), fill: big && d.view === 'change' ? th.accent : colour, alpha: 0.85 });
      bars++;
      const b = s.bars[i];
      if (finite(b) && b > 0) {
        const m = x + barW / 2;
        const cap = Math.min(barW / 3, 5);
        err.push(m, Y(v - b), m, Y(v + b), m - cap, Y(v - b), m + cap, Y(v - b), m - cap, Y(v + b), m + cap, Y(v + b));
        intervals++;
      }
    });
    dotSeries.forEach((s, j) => {
      const v = s.values[i];
      if (!finite(v)) return;
      const x = cx + slot * 0.12 + j * dotGap;
      const b = s.bars[i];
      if (finite(b) && b > 0) T.put(inner, s.id, { k: 'path', xy: Float64Array.of(x, Y(v - b), x, Y(v + b)), stroke: { color: s.colour, width: 1 } });
      T.put(inner, s.id, { k: 'markers', shape: 'circle', xy: Float64Array.of(x, Y(v)), size: 2.5, color: s.colour });
      dots++;
    });
    if (cx >= L.plotX && cx <= L.plotX + L.plotW) items.push(textItem(w.cat(c), cx, L.plotY + L.plotH + 4, font(th.mono, TICK_PX), th.ink2, 'center', 'top'));
  });
  if (err.length) T.put(inner, 'bars', { k: 'path', xy: Float64Array.from(err), segments: true, stroke: { color: th.ink, width: 1 } });
  items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });
  // The legend: one line per series, top right inside the plot.
  const legend = input.ownLegend === false ? [] : [...barSeries, ...dotSeries].slice(0, 6);
  legend.forEach((s, j) => {
    T.put(items, s.id, textItem(`${s.style === 'bar' ? '■' : '●'} ${s.name}`, L.plotX + L.plotW - 6, L.plotY + 4 + j * 13, font(th.sans, 10), s.colour || input.colour, 'right', 'top', { maxWidth: L.plotW / 2 }));
  });
  let strip = 0;
  if (L.res && d.residual) {
    const R = L.res;
    const RY = (v: number) => L.resY + L.resH - ((v - L.r0) / (L.r1 - L.r0)) * L.resH;
    axes(items, th, R, L.r0, L.r1, L.resY, L.resH, w.residual, w.code, false, true);
    const rInner: DisplayItem[] = [];
    hline(rInner, R, RY(0), th.axis, 1);
    const xy: number[] = [];
    const r = d.residual;
    // K9 (BL425): the codes far outside the strip's x domain are left out (all are in the default view).
    for (let i = 0; i < r.codes.length; i++) if (finite(r.lsb[i]) && inView(r.codes, i, R.x0, R.x1)) xy.push(xOfValue(R, r.codes[i]), RY(r.lsb[i]));
    strip = xy.length / 2;
    if (strip >= 2) T.put(rInner, 'residual', { k: 'path', xy: Float64Array.from(xy), stroke: { color: input.colour, width: 1.25 } });
    if (strip) T.put(rInner, 'residual', { k: 'markers', shape: 'circle', xy: Float64Array.from(xy), size: 2, color: input.colour });
    items.push({ k: 'clip', x: R.plotX, y: L.resY, w: R.plotW, h: L.resH, items: rInner });
  }
  return { list: { width: input.width, height: input.height, items: ratioItems(items, input.ratio) }, layout: L, bars, dots, intervals, strip, traces: T.done(), panels: bitsPanels(L) };
}

// ---- Averaging time ----

export interface AllanData {
  code: number;
  /** The code's curves, longest visit first; the first is drawn in full, the others faded. */
  curves: AllanCurve[];
  /** Times in seconds (the log has times) or readings averaged. */
  timed: boolean;
  /** K11 (BL289): other codes' curves over it, and every code's minimum against its level (lib/inl/chart/allanMore.ts). */
  others?: AllanOther[];
  strip?: AllanStrip | null;
  /** K7p (BL286): the first curve's 95 % bounds drawn as a band. */
  bounds?: boolean;
}

/** The curves of `code` when it has any, else of the mid-scale code (null without Allan curves). */
export function allanData(arch: ArchResult | null, code: number | null): AllanData | null {
  const al = arch?.allan;
  if (!al || !al.codes.length) return null;
  const has = (c: number | null) => (c === null ? undefined : al.codes.find((q) => q.code === c && q.curves.some((v) => v.m.length)));
  const hit = has(code) ?? has(al.midCode) ?? al.codes.find((q) => q.curves.some((v) => v.m.length));
  if (!hit) return null;
  const curves = hit.curves.filter((v) => v.m.length);
  return { code: hit.code, curves, timed: curves.every((v) => finite(v.tau0S) && v.tau0S > 0) };
}

const xsOf = (d: AllanData, c: AllanCurve): Float64Array => (d.timed ? c.tauS : Float64Array.from(c.m));

export interface AllanLayout {
  plotX: number;
  plotY: number;
  plotW: number;
  plotH: number;
  /** log10 of the axes' ends. */
  lx0: number;
  lx1: number;
  ly0: number;
  ly1: number;
  /** K11: the strip under the plot, when the data has one. */
  strip: StripBox | null;
}

/** V3a: `view` sets panel `main` in data units (seconds or readings, volts); both axes are log10. */
export function allanLayout(d: AllanData, width: number, height: number, view?: ChartView | null, titled = false): AllanLayout {
  const plotX = 58;
  const plotY = titled ? 30 : 14;
  const plotW = Math.max(10, width - plotX - 12);
  const plotH = Math.max(20, height - plotY - 36 - (d.strip ? STRIP_ROOM : 0));
  let x0 = Infinity;
  let x1 = 0;
  let y0 = Infinity;
  let y1 = 0;
  for (const c of d.others ? [...d.curves, ...d.others.map((o) => o.curve)] : d.curves) {
    const xs = xsOf(d, c);
    for (let i = 0; i < xs.length; i++) {
      if (xs[i] > 0) (x0 = Math.min(x0, xs[i])), (x1 = Math.max(x1, xs[i]));
      for (const v of [c.adev[i], c.bmSe[i], c.sigmaV / Math.sqrt(c.m[i])]) if (v > 0 && finite(v)) (y0 = Math.min(y0, v)), (y1 = Math.max(y1, v));
    }
  }
  if (d.bounds && d.curves[0]) boundsRange(d.curves[0], (lo, hi) => ((y0 = Math.min(y0, lo)), (y1 = Math.max(y1, hi))));
  if (!(x1 > x0)) (x0 = 1), (x1 = 10);
  if (!(y1 > y0)) (y0 = 1e-6), (y1 = 1e-5);
  const lx0 = Math.log10(x0) - 0.05;
  const lx1 = Math.log10(x1) + 0.05;
  const pad = Math.max(0.08, (Math.log10(y1) - Math.log10(y0)) * 0.06);
  const L: AllanLayout = { plotX, plotY, plotW, plotH, lx0, lx1, ly0: Math.log10(y0) - pad, ly1: Math.log10(y1) + pad, strip: d.strip ? stripBox(d.strip, plotY + plotH, view) : null };
  const vx = viewDomain(view, 'main', 'x', true);
  if (vx) [L.lx0, L.lx1] = [Math.log10(vx[0]), Math.log10(vx[1])];
  const vy = viewDomain(view, 'main', 'y', true);
  if (vy) [L.ly0, L.ly1] = [Math.log10(vy[0]), Math.log10(vy[1])];
  return L;
}

/** V3a: the Averaging chart's one log–log panel, its domains in data units. */
export function allanPanels(L: AllanLayout): ChartPanel[] {
  const main: ChartPanel = { ...linearPanel('main', L.plotX, L.plotY, L.plotW, L.plotH, 10 ** L.lx0, 10 ** L.lx1, 10 ** L.ly0, 10 ** L.ly1), xLog: true, yLog: true };
  return L.strip ? [main, stripPanel(L.strip, L.plotX, L.plotW)] : [main];
}

/** The grid point of the first curve nearest a pixel (−1 outside). */
export function allanIndexAt(L: AllanLayout, d: AllanData, px: number): number {
  if (px < L.plotX || px > L.plotX + L.plotW || !d.curves.length) return -1;
  const lx = L.lx0 + ((px - L.plotX) / L.plotW) * (L.lx1 - L.lx0);
  const xs = xsOf(d, d.curves[0]);
  let best = -1;
  for (let i = 0; i < xs.length; i++) if (xs[i] > 0 && (best < 0 || Math.abs(Math.log10(xs[i]) - lx) < Math.abs(Math.log10(xs[best]) - lx))) best = i;
  return best;
}

export interface AllanWords {
  x: string;
  y: string;
  adev: string;
  bm: string;
  white: string;
  /** "minimum 31.6 µV at 91 s" or "still falling at 256 s", made by the page from the first curve's `min`. */
  min: string;
  /** V6c: the chart's title above the plot (the code shown and why); none leaves the plot where it was. */
  title?: string;
  /** K11: the other codes' names (`code:<c>`) and the strip's axes. */
  codeName?: (c: number) => string;
  strip?: StripWords;
  /** K7p: the bounds' legend name. */
  ci?: string;
}

export interface AllanInput extends FrameInput {
  width: number;
  height: number;
  data: AllanData;
  theme: ChartTheme;
  colour: string;
  words: AllanWords;
  hover: number | null;
  /** K11: the strip's hovered code (its index in `data.strip`). */
  stripHover?: number | null;
}

export interface AllanChart extends FrameOutput {
  list: DisplayList;
  layout: AllanLayout;
  /** Points of the first curve, curves drawn, and whether the minimum is at the longest time. */
  points: number;
  curves: number;
  falling: boolean;
}

function logAxis(items: DisplayItem[], th: ChartTheme, L: AllanLayout, vertical: boolean, label: string): void {
  const [a, b] = vertical ? [L.ly0, L.ly1] : [L.lx0, L.lx1];
  const t = logTicks(10 ** a, 10 ** b, { lengthPx: vertical ? L.plotH : L.plotW, vertical, fontPx: TICK_PX, fmt: 'si' });
  const tf = font(th.mono, TICK_PX);
  const grid: number[] = [];
  const minor: number[] = [];
  const P = (v: number) => (vertical ? L.plotY + L.plotH - ((Math.log10(v) - a) / (b - a)) * L.plotH : L.plotX + ((Math.log10(v) - a) / (b - a)) * L.plotW);
  for (const k of t.ticks) {
    const p = Math.round(P(k.value)) + 0.5;
    if (vertical) {
      (k.minor ? minor : grid).push(L.plotX, p, L.plotX + L.plotW, p);
      items.push(textItem(k.label, L.plotX - 4, p, tf, th.ink2, 'right', 'middle'));
    } else {
      (k.minor ? minor : grid).push(p, L.plotY, p, L.plotY + L.plotH);
      items.push(textItem(k.label, p, L.plotY + L.plotH + 3, tf, th.ink2, 'center', 'top'));
    }
  }
  for (const v of t.minorTicks) {
    const p = Math.round(P(v)) + 0.5;
    minor.push(...(vertical ? [L.plotX, p, L.plotX + 3, p] : [p, L.plotY + L.plotH - 3, p, L.plotY + L.plotH]));
  }
  if (grid.length) items.push({ k: 'path', xy: Float64Array.from(grid), segments: true, stroke: { color: th.grid, width: 1 } });
  if (minor.length) items.push({ k: 'path', xy: Float64Array.from(minor), segments: true, stroke: { color: th.axis, width: 1 } });
  if (vertical) items.push(textItem(label, 11, L.plotY + L.plotH / 2, font(th.sans, 10.5), th.ink2, 'center', 'middle', { rotate: -Math.PI / 2, maxWidth: L.plotH }));
  else items.push(textItem(label, L.plotX + L.plotW / 2, L.plotY + L.plotH + 17, font(th.sans, 10.5), th.ink2, 'center', 'top'));
}

export function allanList(input: AllanInput, L: AllanLayout = allanLayout(input.data, input.width, input.height, input.view, !!input.words.title)): AllanChart {
  const { data: d, theme: th, words: w, colour } = input;
  const T = new TraceSink(input.style, input.names, input.ratio);
  T.add('adev', w.adev, 'line', colour, 'main');
  T.add('bm', w.bm, 'line', colour, 'main');
  T.add('white', w.white, 'guide', th.ink2, 'main');
  if (d.bounds && d.curves[0]?.ci) T.add('ci', w.ci ?? '95 % bounds', 'band', colour, 'main');
  if (d.curves.length > 1) T.add('visits', 'other visits', 'line', colour, 'main');
  if (d.curves[0] && d.curves[0].min.adev > 0) T.add('min', w.min, 'points', th.accent, 'main');
  for (const o of d.others ?? []) T.add(`code:${o.code}`, w.codeName ? w.codeName(o.code) : `Code ${o.code}`, 'line', o.colour, 'main');
  if (d.strip && L.strip) T.add('strip', w.strip?.y ?? 'minimum', 'points', colour, 'strip');
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  items.push({ k: 'rect', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  if (w.title) items.push(textItem(w.title, L.plotX, L.plotY - 4, font(th.sans, 11, '600'), th.ink, 'left', 'bottom', { maxWidth: L.plotW }));
  logAxis(items, th, L, true, w.y);
  logAxis(items, th, L, false, w.x);
  const X = (v: number) => L.plotX + ((Math.log10(v) - L.lx0) / (L.lx1 - L.lx0)) * L.plotW;
  const Y = (v: number) => L.plotY + L.plotH - ((Math.log10(v) - L.ly0) / (L.ly1 - L.ly0)) * L.plotH;
  const inner: DisplayItem[] = [];
  const line = (xs: ArrayLike<number>, ys: (i: number) => number): Float64Array => {
    const xy: number[] = [];
    for (let i = 0; i < xs.length; i++) {
      const y = ys(i);
      if (xs[i] > 0 && y > 0 && finite(y)) xy.push(X(xs[i]), Y(y));
    }
    return Float64Array.from(xy);
  };
  let points = 0;
  if (d.others?.length) drawOthers(T, inner, d.others, (c) => xsOf(d, c), X, Y);
  // Later visits first, faded, so the longest visit's curve is on top.
  for (let j = d.curves.length - 1; j >= 0; j--) {
    const c = d.curves[j];
    const xs = xsOf(d, c);
    const ad = line(xs, (i) => c.adev[i]);
    if (j > 0) {
      if (ad.length >= 4) T.put(inner, 'visits', { k: 'path', xy: ad, stroke: { color: colour, width: 1 }, alpha: 0.35 });
      continue;
    }
    if (d.bounds) drawBounds(T, inner, c, xs, X, Y, colour);
    const white = line(xs, (i) => c.sigmaV / Math.sqrt(c.m[i]));
    if (white.length >= 4) T.put(inner, 'white', { k: 'path', xy: white, stroke: { color: th.ink2, width: 1, dash: [2, 3] } });
    const bm = line(xs, (i) => c.bmSe[i]);
    if (bm.length >= 4) T.put(inner, 'bm', { k: 'path', xy: bm, stroke: { color: colour, width: 1.25, dash: [6, 3] } });
    if (bm.length) T.put(inner, 'bm', { k: 'markers', shape: 'square', xy: bm, size: 2, color: colour, alpha: 0.7 });
    if (ad.length >= 4) T.put(inner, 'adev', { k: 'path', xy: ad, stroke: { color: colour, width: 1.75 } });
    if (ad.length) T.put(inner, 'adev', { k: 'markers', shape: 'circle', xy: ad, size: 2.5, color: colour });
    points = ad.length / 2;
  }
  const c0 = d.curves[0];
  const falling = !!c0?.min.atEdge;
  if (c0 && c0.min.adev > 0) {
    const mx = d.timed ? c0.min.tauS : c0.min.m;
    if (mx > 0) {
      const px = X(mx);
      const py = Y(c0.min.adev);
      T.put(inner, 'min', { k: 'markers', shape: 'circle', xy: Float64Array.of(px, py), size: 6, color: th.accent, alpha: 0.9 });
      const right = px > L.plotX + L.plotW * 0.6;
      T.put(inner, 'min', textItem(w.min, right ? px - 9 : px + 9, py + 9, font(th.sans, 10.5, '600'), th.accent, right ? 'right' : 'left', 'top', { maxWidth: L.plotW * 0.6 }));
    }
  }
  if (input.hover !== null && input.hover >= 0 && c0) {
    const xs = xsOf(d, c0);
    if (xs[input.hover] > 0) vline(inner, Math.round(X(xs[input.hover])) + 0.5, L.plotY, L.plotH, th.ink2, 1, [2, 2]);
  }
  items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });
  if (d.strip && L.strip) drawStrip(T, items, d.strip, L.strip, L.plotX, L.plotW, th, colour, d.code, w.strip ?? { x: 'level (V)', y: 'minimum' }, input.stripHover ?? null);
  if (input.ownLegend !== false) ([[`● ${w.adev}`, colour, 'adev'], [`■ ${w.bm}`, colour, 'bm'], [`┄ ${w.white}`, th.ink2, 'white']] as const).forEach(([s, col, id], j) => {
    T.put(items, id, textItem(s, L.plotX + L.plotW - 6, L.plotY + 4 + j * 13, font(th.sans, 10), col, 'right', 'top', { maxWidth: L.plotW / 2 }));
  });
  return { list: { width: input.width, height: input.height, items: ratioItems(items, input.ratio) }, layout: L, points, curves: d.curves.length, falling, traces: T.done(), panels: allanPanels(L) };
}
