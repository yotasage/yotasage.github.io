// U2a-2's check: the FFT figure builder (figure.ts) against the old engine's `buildPlotSpec` (engine.ts) for the same
// result and view, per aspect: the axes (kinds, limits, labels), each series' X and values, the markers (kind, X, Y,
// label), the floors, the spans and the legend. Every intended difference is named in the row, never hidden by a loose
// tolerance (values must be equal within 1e-9 relative). Used by figure.test.ts and the harness's FIG rows; removed
// with engine.ts in U2a-3.

import type { AnalysisResult } from '../types';
import type { ResolvedTrace } from '../../plotter/types';
import { traceLength, traceTimeAt, traceValueAt } from '../../plotter/traceData';
import { buildPlotSpec, type PlotSeries, type PlotSpec, type SpectrumPlotOptions } from './engine';
import type { FftFigure } from './figure';
import type { FftView } from './figureParts';

export type ParityAspect = 'axes' | 'series' | 'markers' | 'floors' | 'spans' | 'legend';

export interface ParityRow {
  aspect: ParityAspect;
  ok: boolean;
  detail: string;
  /** The intended differences found (each with its reason). */
  intended: string[];
}

/** The old engine's options for `view` (English words, the default theme, every bin: no reduced series). */
export function specOptionsOf(view: FftView): SpectrumPlotOptions {
  return {
    yUnit: view.yUnit,
    scale: view.scale,
    xScale: view.xScale,
    themeId: 'mpl-default',
    showMarkers: view.markers,
    showIdealFloor: view.idealFloor,
    showNoiseFloor: view.noiseFloor,
    compareResults: view.compare,
    windowView: view.windowView,
    windowCompare: view.windowCompare,
    windowed: view.windowed,
    windowAtF0: view.windowAtF0,
  };
}

/** The old engine's spec of `result` as `view` shows it. */
export const oldSpec = (result: AnalysisResult, view: FftView): PlotSpec => buildPlotSpec(result, view.tab, specOptionsOf(view));

export const INTENDED = {
  envelope: 'the ±envelope is one closed outline (+w·peak forward, −w·peak back): the plotter has no per-trace legend switch',
  segments: 'the Welch segment windows are one trace, joined along zero: one legend entry, as the old engine showed',
  dots: "the Shape view's dots are the trace's own circles, not markers with captions",
  stems: 'harmonics are stems from 0 dBc, not bars from the axis floor: the plotter starts bars and stems at zero, and a stem marks the level with its dot',
  density: 'Integrated noise adds the noise density (the view unit) on the left axis; the cumulative curve is on the right (notes-S0 §5)',
  dc: 'the DC bins left out of the noise are shaded (an excluded region, notes-S0 §5)',
  floorsLegend: 'the floors are labelled on the plot (refLines), not in the legend',
  brackets: 'axis units in brackets ("[Hz]", "[s]"), which the scene reads for its ticks and captions (P12)',
  bandLabel: 'the band span is labelled on Integrated noise too',
} as const;

const near = (a: number, b: number, rel = 1e-9): boolean =>
  (Number.isNaN(a) && Number.isNaN(b)) || a === b || Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(a), Math.abs(b));

const brackets = (s: string): string => s.replace(/\(([^()]*)\)$/, '[$1]');

interface Expected {
  id: string;
  label: string;
  legend: boolean;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  intended?: string;
}

function expectedSeries(spec: PlotSpec): Expected[] {
  const out: Expected[] = [];
  const env = spec.series.find((s) => s.id === 'win-env');
  const neg = spec.series.find((s) => s.id === 'win-env-neg');
  const segs = spec.series.filter((s) => s.id.startsWith('seg-'));
  for (const s of spec.series) {
    if (s.id === 'win-env-neg' || s.id.startsWith('seg-')) continue;
    if (s.id === 'win-env' && env && neg) {
      const x = [...Array.from(env.x), ...Array.from(neg.x).reverse()];
      const y = [...Array.from(env.y), ...Array.from(neg.y).reverse()];
      out.push({ id: 'win-env', label: env.label, legend: true, x, y, intended: INTENDED.envelope });
      continue;
    }
    out.push({ id: s.id, label: s.label, legend: s.legend !== false, x: s.x, y: s.y });
  }
  if (segs.length > 0) out.push(joinedSegments(segs));
  return out;
}

function joinedSegments(segs: PlotSeries[]): Expected {
  const x: number[] = [];
  const y: number[] = [];
  segs.forEach((s, j) => {
    if (j > 0) {
      x.push(x[x.length - 1], s.x[0]);
      y.push(0, 0);
    }
    for (let i = 0; i < s.x.length; i++) {
      x.push(s.x[i]);
      y.push(s.y[i]);
    }
  });
  return { id: 'segments', label: segs[0].label, legend: true, x, y, intended: INTENDED.segments };
}

function compareSeries(e: Expected, tr: ResolvedTrace): string | null {
  const n = traceLength(tr);
  if (n !== e.x.length) return `${e.id}: ${n} points, the old engine ${e.x.length}`;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const x = traceTimeAt(tr, i);
    const y = traceValueAt(tr, i);
    if (!near(x, e.x[i])) dx = Math.max(dx, Math.abs(x - e.x[i]) || Infinity);
    if (!near(y, e.y[i])) dy = Math.max(dy, Math.abs(y - e.y[i]) || Infinity);
  }
  return dx > 0 || dy > 0 ? `${e.id}: max |Δx| ${dx.toExponential(2)}, |Δy| ${dy.toExponential(2)}` : null;
}

/** The rows of one result and view. */
export function figureParity(spec: PlotSpec, built: FftFigure): ParityRow[] {
  const f = built.figure;
  const rows: ParityRow[] = [];
  const add = (aspect: ParityAspect, problems: string[], detail: string, intended: string[]) =>
    rows.push({ aspect, ok: problems.length === 0, detail: problems.length > 0 ? problems.join('; ') : detail, intended: [...new Set(intended)] });

  // Axes: kinds, limits, labels.
  {
    const p: string[] = [];
    const int: string[] = [];
    const onRight = built.traces.some((t) => t.config.yAxis === 'right');
    const yLim = onRight ? f.yRightLim : f.yLeftLim;
    if (f.xScale !== spec.xScale) p.push(`xScale ${f.xScale} ≠ ${spec.xScale}`);
    if (!f.xLim || !near(f.xLim[0], spec.xLim[0]) || !near(f.xLim[1], spec.xLim[1])) p.push(`xLim ${f.xLim} ≠ ${spec.xLim}`);
    if (!yLim || !near(yLim[0], spec.yLim[0]) || !near(yLim[1], spec.yLim[1])) p.push(`yLim ${yLim} ≠ ${spec.yLim}`);
    const yLabel = onRight ? f.yRightLabel : f.yLeftLabel;
    for (const [mine, old, name] of [[f.xLabel, spec.xLabel, 'xLabel'], [yLabel, spec.yLabel, 'yLabel']] as const) {
      if (mine === old) continue;
      if (mine === brackets(old)) int.push(INTENDED.brackets);
      else p.push(`${name} "${mine}" ≠ "${old}"`);
    }
    const bars = spec.series.some((s) => s.kind === 'bar');
    if (bars && f.mode === 'stem') int.push(INTENDED.stems);
    else if (f.mode !== 'line') p.push(`mode ${f.mode}`);
    add('axes', p, `${f.xScale} X [${f.xLim?.map((v) => +v.toPrecision(6))}], Y [${yLim?.map((v) => +v.toPrecision(6))}]`, int);
  }

  // Series: X and values.
  const expected = expectedSeries(spec);
  {
    const p: string[] = [];
    const int: string[] = [];
    let points = 0;
    for (const e of expected) {
      const tr = built.traces.find((t) => t.config.id === e.id);
      if (!tr) {
        p.push(`${e.id} missing`);
        continue;
      }
      const d = compareSeries(e, tr);
      if (d) p.push(d);
      if (e.intended) int.push(e.intended);
      points += e.x.length;
    }
    for (const t of built.traces) {
      if (expected.some((e) => e.id === t.config.id)) continue;
      if (t.config.id === 'density') int.push(INTENDED.density);
      else p.push(`extra trace ${t.config.id}`);
    }
    add('series', p, `${expected.length} series, ${points} points equal`, int);
  }

  // Markers: kind, X, Y, label (the Shape view's dots: the trace's circles).
  {
    const p: string[] = [];
    const int: string[] = [];
    const shape = built.traces.find((t) => t.config.id === 'win-shape');
    if (shape && spec.markers.length > 0) {
      int.push(INTENDED.dots);
      if (shape.config.marker !== 'circle') p.push('win-shape has no circles');
      if (f.markers.length > 0) p.push(`${f.markers.length} markers`);
      if (spec.markers.length !== traceLength(shape)) p.push(`${spec.markers.length} dots, ${traceLength(shape)} points`);
      spec.markers.forEach((m, i) => {
        if (!near(m.x, traceTimeAt(shape, i)) || !near(m.y, traceValueAt(shape, i))) p.push(`dot ${i} off`);
      });
    } else {
      if (f.markers.length !== spec.markers.length) p.push(`${f.markers.length} markers, the old engine ${spec.markers.length}`);
      spec.markers.forEach((m, i) => {
        const b = f.markers[i];
        if (!b) return;
        if (b.shape !== m.shape) p.push(`${b.id}: ${b.shape} ≠ ${m.shape}`);
        if (!near(b.x, m.x) || !near(b.y, m.y)) p.push(`${b.id}: (${b.x}, ${b.y}) ≠ (${m.x}, ${m.y})`);
        if (b.label !== m.label) p.push(`${b.id}: label "${b.label}" ≠ "${m.label}"`);
      });
    }
    const labelled = f.markers.filter((m) => m.showLabel !== false).length;
    add('markers', p, `${spec.markers.length} markers equal (${labelled} labels placed)`, int);
  }

  // Floors: the old hLines as refLines.
  {
    const p: string[] = [];
    if (f.refLines.length !== spec.hLines.length) p.push(`${f.refLines.length} lines, the old engine ${spec.hLines.length}`);
    spec.hLines.forEach((h, i) => {
      const r = f.refLines[i];
      if (!r) return;
      if (r.orientation !== 'h' || !near(r.value, h.y)) p.push(`${r.id}: ${r.value} ≠ ${h.y}`);
      if (r.label !== h.label) p.push(`${r.id}: "${r.label}" ≠ "${h.label}"`);
    });
    add('floors', p, `${spec.hLines.length} lines equal`, []);
  }

  // Spans.
  {
    const p: string[] = [];
    const int: string[] = [];
    const mine = f.spans.filter((s) => {
      if (s.id !== 'dc') return true;
      int.push(INTENDED.dc);
      return false;
    });
    if (mine.length !== spec.vSpans.length) p.push(`${mine.length} spans, the old engine ${spec.vSpans.length}`);
    spec.vSpans.forEach((s, i) => {
      const m = mine[i];
      if (!m) return;
      if (!near(m.min, s.x0) || !near(m.max, s.x1)) p.push(`${m.id}: [${m.min}, ${m.max}] ≠ [${s.x0}, ${s.x1}]`);
      if (s.label === undefined && m.label) int.push(INTENDED.bandLabel);
      else if (m.label !== (s.label ?? '')) p.push(`${m.id}: "${m.label}" ≠ "${s.label}"`);
    });
    add('spans', p, `${spec.vSpans.length} spans equal`, int);
  }

  // Legend: names and whether it shows.
  {
    const p: string[] = [];
    const int: string[] = [];
    for (const e of expected) {
      if (!e.legend || !e.label) continue;
      const tr = built.traces.find((t) => t.config.id === e.id);
      if (tr && tr.config.label !== e.label) p.push(`${e.id}: "${tr.config.label}" ≠ "${e.label}"`);
    }
    if (f.showLegend !== spec.showLegend) {
      if (spec.showLegend && spec.hLines.length > 0 && built.traces.length === 1) int.push(INTENDED.floorsLegend);
      else if (built.traces.some((t) => t.config.id === 'density')) int.push(INTENDED.density);
      else p.push(`showLegend ${f.showLegend} ≠ ${spec.showLegend}`);
    }
    add('legend', p, `${built.traces.length} names`, int);
  }
  return rows;
}
