/**
 * What the code exports (E2c: matplotlib.ts, tikz.ts) share when they read the semantic figure: the data file's column
 * of each trace, the lanes' roles, digital transitions in view, the eye palette's stops, readout texts, decoder colours
 * and the caps that keep a script or a TeX file small on 10 M points (samples the TikZ draws are reduced to columns as
 * the canvas reduces them; the matplotlib script reads the full samples from the data file).
 */
import { formatDigitalValue } from '../../waveforms/vcd';
import { type XOf, sameRows } from '../alignRuns';
import { visibleTransitions } from '../data/digital';
import { axisLength, timeAt } from '../data/timeAxis';
import { buildEyePaletteLut } from '../eyePersistence';
import type { AxisDomain } from '../layout';
import { axisSeries, runOrWhole } from './displayPlot';
import { drawnAsRuns, fillPairs, xyRuns } from './displaySweep';
import { evenly } from '../sweepView';
import { traceAxis, traceLength, traceValueAt, traceXf } from '../traceData';
import { formatEng, type ResolvedTrace } from '../types';
import type { ExportFigure } from './export';
import type { SceneCursor, SceneFigure, SceneSeries, SceneSubplot } from './figure';

/** Caps per item, so code stays readable and TeX stays inside its memory. */
export const CODE_CAPS = {
  /** Digital transitions drawn per lane. */
  transitions: 4000,
  /** Decoder frames per row, and those with their label. */
  frames: 2000,
  frameLabels: 400,
  /** Eye segments in the TikZ (each reduced to `eyePoints`). */
  eyeSegments: 120,
  eyePoints: 160,
  /** X-Y points in the TikZ. */
  xyPoints: 3000,
  /** Runs drawn in the TikZ and the points of all of them together, shared by the figure's families (40 000 points are too many for pdflatex). */
  runs: 120,
  runPoints: 20_000,
  /** Points of the areas between runs, per fill, in the TikZ and in the script. */
  fillPoints: 10_000,
  fillPointsPy: 100_000,
};

/** The data file's column (`y_1`, `y_2`, … for the visible traces in order, as `exportTracesDelimited` writes it). */
export function dataColumns(traces: ResolvedTrace[]): Map<string, string> {
  const out = new Map<string, string>();
  let k = 0;
  for (const t of traces) if (t.config.visible) out.set(t.config.id, `y_${++k}`);
  return out;
}

const timesOf = (tr: ResolvedTrace): XOf => {
  const axis = traceAxis(tr);
  const off = traceXf(tr).xOffset;
  return { n: axisLength(axis), at: (i) => timeAt(axis, i) + off };
};

/**
 * True when the data file's rows are the trace's own samples: X is the first visible trace's, and a trace whose X has not
 * its length and ends is interpolated onto it (exportSteps.ts `alignedColumn`).
 */
export function ownRows(traces: ResolvedTrace[], tr: ResolvedTrace): boolean {
  const ref = traces.find((t) => t.config.visible);
  if (!ref || ref === tr) return !!ref;
  return sameRows(timesOf(ref), timesOf(tr), ref.sweep, tr.sweep);
}

/** Seven significant digits (a figure's numbers do not need more); non-finite values pass as they are. */
export const sig7 = (v: number): number => (Number.isFinite(v) ? Number(v.toPrecision(7)) : v);

/** The value at `frac` (0 bottom, 1 top) of a domain, on a log axis in log space. */
export function valueAt(d: AxisDomain, frac: number): number {
  if (d.log) {
    const lo = Math.log10(Math.max(d.min, 1e-300));
    const hi = Math.log10(Math.max(d.max, 1e-300));
    return 10 ** (lo + frac * (hi - lo));
  }
  return d.min + frac * (d.max - d.min);
}

/** The lane a marker, annotation or horizontal cursor sits in: its own analog lane, else the first analog one. */
export function analogLane(fig: SceneFigure, index: number | null | undefined): SceneSubplot | undefined {
  return fig.subplots.find((s) => s.kind === 'analog' && s.index === (index ?? 0)) ?? fig.subplots.find((s) => s.kind === 'analog');
}

/** Lanes the vertical cursors cross (not the mini FFT), none in histogram and X-Y modes. */
export function timeLanes(fig: SceneFigure): SceneSubplot[] {
  if (fig.layout.isHistogram || fig.layout.isXY) return [];
  return fig.subplots.filter((s) => s.kind !== 'fft');
}

/** The vertical cursors an export shows (A and B with `exportCursors`, extra ones always) within the X range. */
export function shownVCursors(fig: SceneFigure): SceneCursor[] {
  const d = fig.x.domain;
  const showAB = fig.exportCursors && fig.cursors.some((c) => c.id === 'A');
  return fig.cursors.filter((c) => c.orientation === 'v' && (showAB || (c.id !== 'A' && c.id !== 'B')) && c.value >= d.min && c.value <= d.max);
}

/** A and B with their X readout (the badges under the plot), when shown. */
export function cursorBadges(fig: SceneFigure): { cursor: SceneCursor; text: string }[] {
  if (!(fig.exportCursors && timeLanes(fig).length > 0)) return [];
  return fig.cursors
    .filter((c) => (c.id === 'A' || c.id === 'B') && c.value >= fig.x.domain.min && c.value <= fig.x.domain.max)
    .map((c) => ({ cursor: c, text: `${c.label || c.id} ${formatEng(c.value, fig.xUnit)}` }));
}

/** Horizontal cursors with their pill text and the Y1/Y2 readout (`ΔY`), as the overlay shows them. */
export function hCursors(fig: SceneFigure): { cursor: SceneCursor; lane: SceneSubplot; text: string }[] {
  const out: { cursor: SceneCursor; lane: SceneSubplot; text: string }[] = [];
  for (const c of fig.cursors) {
    if (c.orientation !== 'h') continue;
    const lane = analogLane(fig, c.subplot);
    if (!lane) continue;
    const d = (c.axis === 'right' && lane.yRight ? lane.yRight : lane.yLeft)?.domain;
    if (!d || c.value < d.min || c.value > d.max) continue;
    out.push({ cursor: c, lane, text: `${c.label || c.id.toUpperCase()} ${formatEng(c.value)}` });
  }
  return out;
}

export function deltaYReadout(fig: SceneFigure): { lane: SceneSubplot; text: string } | null {
  const y1 = fig.cursors.find((c) => c.id === 'Y1');
  const y2 = fig.cursors.find((c) => c.id === 'Y2');
  if (!y1 || !y2 || y1.subplot !== y2.subplot || y1.axis !== y2.axis) return null;
  const lane = analogLane(fig, y1.subplot);
  return lane ? { lane, text: `${y1.label}=${formatEng(y1.value)}  ${y2.label}=${formatEng(y2.value)}  ΔY=${formatEng(y2.value - y1.value)}` } : null;
}

/** A marker's callout: its label (kept apart, so a script holds it as one string) and the coordinates. */
export function markerCaption(fig: SceneFigure, m: SceneFigure['markers'][number]): { label: string; coords: string } {
  return { label: m.label, coords: `${m.label ? ' ' : ''}(${formatEng(m.x, fig.xUnit)}, ${formatEng(m.y, m.unit)})` };
}

/** One segment of a digital lane in view: level 1, 0 or 0.5 (unknown) for a bit, the shown value for a bus. */
export interface DigitalRun {
  t0: number;
  t1: number;
  level: number;
  text: string;
  unknown: boolean;
}

/** The lane's segments in the X range (at most `CODE_CAPS.transitions`; `capped` when more were left out). */
export function digitalRuns(se: SceneSeries, d: AxisDomain): { bus: boolean; runs: DigitalRun[]; capped: boolean } {
  const dig = se.trace.digital;
  if (!dig || dig.times.length === 0) return { bus: false, runs: [], capped: false };
  const bus = dig.width > 1;
  const radix = se.trace.config.radix ?? dig.radix ?? 'hex';
  const vis = visibleTransitions(dig.times, d.min, d.max);
  const runs: DigitalRun[] = [];
  const end = Math.min(vis.end, vis.start + CODE_CAPS.transitions);
  for (let i = vis.start; i < end; i++) {
    const t0 = Math.max(dig.times[i], d.min);
    const t1 = Math.min(i + 1 < dig.times.length ? dig.times[i + 1] : d.max, d.max);
    if (t1 < d.min || t0 > d.max) continue;
    const raw = dig.values[i];
    const low = raw.toLowerCase();
    const unknown = low.includes('x') || low.includes('z');
    runs.push({ t0, t1, level: low === '1' ? 1 : low === '0' ? 0 : 0.5, text: bus ? formatDigitalValue(raw, dig.width, radix) : raw, unknown });
  }
  return { bus, runs, capped: vis.end > end };
}

/** The decoder frame's fill (`decoderItems`). */
export const frameColour = (kind: string): string => (kind === 'error' ? '#dc2626' : kind === 'addr' ? '#2563eb' : '#0f766e');

/** Nine stops of the eye palette (`buildEyePaletteLut`) as `#rrggbb`, dark to bright. */
export function eyeStops(palette: Parameters<typeof buildEyePaletteLut>[0]): string[] {
  const lut = buildEyePaletteLut(palette);
  const out: string[] = [];
  for (let k = 0; k <= 8; k++) {
    const i = Math.min(255, Math.round((k / 8) * 255)) * 4;
    out.push(`#${[lut[i], lut[i + 1], lut[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
  }
  return out;
}

/** A series' points reduced to `columns` across the X range (the canvas's reduction, log columns on a log X axis; a view copied out). */
export function seriesColumns(tr: ResolvedTrace, d: AxisDomain, columns: number): { xs: Float64Array; ys: Float64Array; raw: boolean } {
  const r = axisSeries(tr, d, columns, 7);
  return { xs: r.xs.slice(), ys: r.ys.slice(), raw: r.mode === 'raw' };
}

/** The families of runs a figure's lanes draw (they share the caps). */
export const familyCount = (fig: SceneFigure): number => fig.subplots.reduce((n, l) => n + l.series.filter(drawnAsRuns).length, 0);

/**
 * A fill between two traces as polygons (the series forward, the peer back), reduced as the canvas reduces it: one, or
 * one per run of a family (BL754, displaySweep.ts `fillPairs`): of at most the runs the TikZ draws, coarser when they
 * would hold more than `points` points in all.
 */
export function fillPolygons(fig: SceneFigure, s: SceneSubplot, fl: SceneSubplot['fills'][number], points: number): { xs: number[]; ys: number[]; colour: string }[] {
  const d = fig.x.domain;
  let pairs = fillPairs(fig, fl.series, fl.peer, fl.color);
  let buckets = Math.max(180, Math.round(s.width * 0.7));
  if (pairs.length > 1) {
    pairs = evenly(pairs, Math.max(4, Math.floor(CODE_CAPS.runs / Math.max(1, familyCount(fig)))));
    buckets = Math.max(8, Math.min(buckets, Math.floor(points / (4 * pairs.length))));
  }
  const out: { xs: number[]; ys: number[]; colour: string }[] = [];
  for (const p of pairs) {
    const r = runOrWhole(fl.series.trace, p.a, d, buckets, 7);
    if (r.xs.length < 2) continue;
    const xs = Array.from(r.xs);
    const ys = Array.from(r.ys);
    const b = runOrWhole(fl.peer, p.b, d, buckets, 7);
    if (b.xs.length < 2) continue;
    for (let i = b.xs.length - 1; i >= 0; i--) {
      xs.push(b.xs[i]);
      ys.push(b.ys[i]);
    }
    out.push({ xs, ys, colour: p.colour });
  }
  return out;
}

/**
 * BL754: an X-Y curve of a family as each shown run's points, at most about `most` in all, evenly spaced runs past
 * `CODE_CAPS.runs`; null for traces without runs.
 */
export function xyRunPoints(x: ResolvedTrace, y: ResolvedTrace, most: number): { xs: number[]; ys: number[] }[] | null {
  const all = xyRuns(x, y);
  if (!all) return null;
  const runs = evenly(all, CODE_CAPS.runs);
  const n = Math.min(traceLength(x), traceLength(y));
  const k = strideFor(runs.reduce((sum, r) => sum + r.count, 0), most);
  return runs.map((r) => {
    const xs: number[] = [];
    const ys: number[] = [];
    const end = Math.min(n, r.start + r.count);
    const put = (i: number) => {
      xs.push(traceValueAt(x, i));
      ys.push(traceValueAt(y, i));
    };
    for (let i = r.start; i < end; i += k) put(i);
    // The run's last sample, where the stride stepped over it.
    if (end > r.start && (end - 1 - r.start) % k !== 0) put(end - 1);
    return { xs, ys };
  });
}

/** Every `step`-th index so at most `max` remain. */
export const strideFor = (n: number, max: number): number => Math.max(1, Math.ceil(n / Math.max(1, max)));

/** The fit's closed form in plain notation with full-precision numbers (a comment in the TikZ, a docstring line in
 *  Python), or null when the result has no form. */
export function fitFormula(fit: ExportFigure['scene']['subplots'][number]['fit']): string | null {
  const f = fit?.result.form;
  if (!f) return null;
  const n = (v: number) => (Number.isFinite(v) ? String(v) : '0');
  switch (f.kind) {
    case 'poly':
      return `y = ${f.coeffs.map((c, i) => (i === 0 ? n(c) : `${n(c)}*x^${i}`)).join(' + ')}`;
    case 'power':
      return `y = ${n(f.a)}*x^(${n(f.b)}) for x > 0, else 0`;
    case 'exp':
      return `y = ${n(f.a)}*exp(${n(f.b)}*(x - ${n(f.x0)})) + ${n(f.c)}`;
    case 'gaussian':
      return `y = ${n(f.a)}*exp(-0.5*((x - ${n(f.mu)})/${n(f.sigma)})^2) + ${n(f.c)}`;
    default:
      return `y = exp(-${n(f.damp)}*(x - ${n(f.x0)}))*(${n(f.p)}*cos(${n(f.omega)}*(x - ${n(f.x0)})) + ${n(f.q)}*sin(${n(f.omega)}*(x - ${n(f.x0)}))) + ${n(f.c)}`;
  }
}
