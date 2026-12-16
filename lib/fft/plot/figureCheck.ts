// U2a-3b: the FFT figure builder's fixed expected values. Until U2a-3b the builder was checked against the old engine's
// `buildPlotSpec` (figureParity.ts, removed with engine.ts); its views were then equal within 1e-9 relative, aspect by
// aspect, with each intended difference named (notes-U2a-2.md). `figureSummary` keeps what that check compared (the
// axes, each series' length, ends, sums and range, the markers, the floors, the spans and the legend) as plain numbers
// and strings taken at that commit (lib/fft/plot/figure.golden.json for the unit tests, the harness's
// fixtures/fig-golden.json for its FIG rows), and `compareSummary` holds a build to them per aspect.

import type { ResolvedTrace } from '../../plotter/types';
import { traceLength, traceTimeAt, traceValueAt } from '../../plotter/traceData';
import type { FftFigure } from './figure';

export type SummaryAspect = 'axes' | 'series' | 'markers' | 'floors' | 'spans' | 'legend';

export interface SeriesSummary {
  id: string;
  label: string;
  /** Points, the first and last X, the sums of the finite X and Y, the count of non-finite Y, the finite Y range. */
  n: number;
  x0: number;
  x1: number;
  sx: number;
  sy: number;
  bad: number;
  ymin: number;
  ymax: number;
}

export interface FigureSummary {
  axes: {
    xScale: string;
    mode: string;
    xLim: number[] | null;
    yLim: number[] | null;
    yRightLim: number[] | null;
    xLabel: string;
    yLabel: string;
    yRightLabel: string;
  };
  series: SeriesSummary[];
  markers: { id: string; shape?: string; x: number; y: number; label: string }[];
  floors: { id: string; value: number; label: string }[];
  spans: { id: string; min: number; max: number; label: string }[];
  legend: { show: boolean; labels: string[] };
}

export interface SummaryRow {
  aspect: SummaryAspect;
  ok: boolean;
  detail: string;
}

/** Twelve significant figures: the stored values' precision (the check is 1e-9 relative). */
const r12 = (v: number): number => (Number.isFinite(v) ? +v.toPrecision(12) : v);
const lim = (l: readonly number[] | null | undefined): number[] | null => (l ? l.map(r12) : null);

function seriesSummary(tr: ResolvedTrace): SeriesSummary {
  const n = traceLength(tr);
  let sx = 0;
  let sy = 0;
  let bad = 0;
  let ymin = Infinity;
  let ymax = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = traceTimeAt(tr, i);
    const y = traceValueAt(tr, i);
    if (Number.isFinite(x)) sx += x;
    if (Number.isFinite(y)) {
      sy += y;
      if (y < ymin) ymin = y;
      if (y > ymax) ymax = y;
    } else bad++;
  }
  return {
    id: tr.config.id,
    label: tr.config.label,
    n,
    x0: n > 0 ? r12(traceTimeAt(tr, 0)) : 0,
    x1: n > 0 ? r12(traceTimeAt(tr, n - 1)) : 0,
    sx: r12(sx),
    sy: r12(sy),
    bad,
    ymin: ymin === Infinity ? 0 : r12(ymin),
    ymax: ymax === -Infinity ? 0 : r12(ymax),
  };
}

/** What the check compares of one build. */
export function figureSummary(built: FftFigure): FigureSummary {
  const f = built.figure;
  return {
    axes: {
      xScale: f.xScale,
      mode: f.mode,
      xLim: lim(f.xLim),
      yLim: lim(f.yLeftLim),
      yRightLim: lim(f.yRightLim),
      xLabel: f.xLabel ?? '',
      yLabel: f.yLeftLabel ?? '',
      yRightLabel: f.yRightLabel ?? '',
    },
    series: built.traces.map(seriesSummary),
    markers: f.markers.map((m) => ({ id: m.id, shape: m.shape, x: r12(m.x), y: r12(m.y), label: m.label })),
    floors: f.refLines.map((r) => ({ id: r.id, value: r12(r.value), label: r.label ?? '' })),
    spans: f.spans.map((s) => ({ id: s.id, min: r12(s.min), max: r12(s.max), label: s.label ?? '' })),
    legend: { show: f.showLegend, labels: built.traces.map((t) => t.config.label) },
  };
}

const near = (a: number, b: number, rel = 1e-9): boolean =>
  (Number.isNaN(a) && Number.isNaN(b)) || a === b || Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(a), Math.abs(b));
const nearLim = (a: number[] | null, b: number[] | null): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => near(v, b[i])));

/** One row per aspect: `built`'s summary against the fixed `want`. */
export function compareSummary(built: FftFigure, want: FigureSummary): SummaryRow[] {
  const got = figureSummary(built);
  const rows: SummaryRow[] = [];
  const add = (aspect: SummaryAspect, p: string[], detail: string) => rows.push({ aspect, ok: p.length === 0, detail: p.length > 0 ? p.join('; ') : detail });

  {
    const p: string[] = [];
    const a = got.axes;
    const w = want.axes;
    for (const k of ['xScale', 'mode', 'xLabel', 'yLabel', 'yRightLabel'] as const) if (a[k] !== w[k]) p.push(`${k} "${a[k]}" ≠ "${w[k]}"`);
    for (const k of ['xLim', 'yLim', 'yRightLim'] as const) if (!nearLim(a[k], w[k])) p.push(`${k} ${a[k]} ≠ ${w[k]}`);
    add('axes', p, `${a.xScale} X [${a.xLim}], Y [${a.yRightLim ?? a.yLim}]`);
  }
  {
    const p: string[] = [];
    if (got.series.length !== want.series.length) p.push(`${got.series.length} series, ${want.series.length} expected`);
    let points = 0;
    for (const w of want.series) {
      const s = got.series.find((x) => x.id === w.id);
      if (!s) {
        p.push(`${w.id} missing`);
        continue;
      }
      points += s.n;
      if (s.n !== w.n || s.bad !== w.bad) p.push(`${w.id}: ${s.n} points (${s.bad} not finite) ≠ ${w.n} (${w.bad})`);
      for (const k of ['x0', 'x1', 'sx', 'sy', 'ymin', 'ymax'] as const) if (!near(s[k], w[k])) p.push(`${w.id}: ${k} ${s[k]} ≠ ${w[k]}`);
    }
    add('series', p, `${want.series.length} series, ${points} points with equal ends, sums and range`);
  }
  {
    const p: string[] = [];
    if (got.markers.length !== want.markers.length) p.push(`${got.markers.length} markers, ${want.markers.length} expected`);
    want.markers.forEach((w, i) => {
      const m = got.markers[i];
      if (!m) return;
      if (m.id !== w.id || m.shape !== w.shape || m.label !== w.label) p.push(`${m.id} ${m.shape} "${m.label}" ≠ ${w.id} ${w.shape} "${w.label}"`);
      if (!near(m.x, w.x) || !near(m.y, w.y)) p.push(`${w.id}: (${m.x}, ${m.y}) ≠ (${w.x}, ${w.y})`);
    });
    add('markers', p, `${want.markers.length} markers equal`);
  }
  {
    const p: string[] = [];
    if (got.floors.length !== want.floors.length) p.push(`${got.floors.length} lines, ${want.floors.length} expected`);
    want.floors.forEach((w, i) => {
      const r = got.floors[i];
      if (r && (r.id !== w.id || r.label !== w.label || !near(r.value, w.value))) p.push(`${r.id} ${r.value} "${r.label}" ≠ ${w.id} ${w.value} "${w.label}"`);
    });
    add('floors', p, `${want.floors.length} lines equal`);
  }
  {
    const p: string[] = [];
    if (got.spans.length !== want.spans.length) p.push(`${got.spans.length} spans, ${want.spans.length} expected`);
    want.spans.forEach((w, i) => {
      const s = got.spans[i];
      if (s && (s.id !== w.id || s.label !== w.label || !near(s.min, w.min) || !near(s.max, w.max))) p.push(`${s.id} [${s.min}, ${s.max}] "${s.label}" ≠ ${w.id} [${w.min}, ${w.max}] "${w.label}"`);
    });
    add('spans', p, `${want.spans.length} spans equal`);
  }
  {
    const p: string[] = [];
    if (got.legend.show !== want.legend.show) p.push(`showLegend ${got.legend.show} ≠ ${want.legend.show}`);
    if (got.legend.labels.join('|') !== want.legend.labels.join('|')) p.push(`names ${got.legend.labels.join(', ')} ≠ ${want.legend.labels.join(', ')}`);
    add('legend', p, `${want.legend.labels.length} names`);
  }
  return rows;
}
