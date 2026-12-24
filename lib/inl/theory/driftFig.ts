/**
 * Step K20b (BL475; docs/inl-dnl/notes-K20b.md): the data of Figure `drift`, the drift model of topic 3 (runs.p3's
 * equation V(k, t) = L[k] + o(t) + g(t)(k − k₀)). A made-up 4-bit DAC is measured in four runs, up and down in turn,
 * while its offset and gain drift; each visit is a mean of `perVisit` readings with its standard error and a small
 * run-to-run term of its own. The analyser's own engine fits it: the pooled path (lib/inl/linearity.ts
 * `linearityOfRecords`) for the spread before, then the drift model (lib/inl/drift.ts `analyseDrift`, degrees chosen by
 * its leave-one-visit-out PRESS), so the curves, their 95 % bands (1.96 u, as the analyser's Drift model chart draws
 * them), the levels L and the spread after are the engine's. Panel A: o(t) with its band and every visit less its
 * code's L and the gain term; panel B: g(t) with its band and the visits of the outer codes less L and the offset, per
 * code from k₀. Both curves are zero at the middle of the span (dashed), where L is the transfer. Volts are shown in µV.
 */

import { analyseDrift, type DriftRecord, type DriftResult } from '../drift';
import { linearityOfRecords, type RunMeta } from '../linearity';
import { normal, rng } from '../synthBase';
import {
  circle, keysOf, linAxis, linePath, n2, PLOT, pathItem, text, val, xScale, yScale,
  type FigData, type FigValue, type Item, type Panel, type Scale,
} from './frame';

const H = 3_600_000;
const UV = 1e6;

/** The made-up log: 16 codes of 1 mV with small bit errors, four runs (up, down, up, down) of one visit per code,
 *  the true drift o(t) = o1·h + o2·h² and g(t) = g1·h (h in hours from the start, V and V per code). */
export const DRIFT_SPEC = Object.freeze({
  codes: 16, lsbV: 1e-3, bitErrorsV: [2e-5, -3e-5, 5e-5, -8e-5] as readonly number[],
  dirs: [1, -1, 1, -1] as readonly (1 | -1)[], visitS: 160, gapS: 120, perVisit: 25, readingSdV: 60e-6, visitSdV: 6e-6,
  o1: 120e-6, o2: -30e-6, g1: 8e-6, seed: 4,
  /** The visits panel B shows: codes at least this far from k₀ (a visit's gain estimate is its residual / (k − k₀)). */
  outer: 4.5,
});

export interface DriftInput {
  records: DriftRecord[];
  runs: RunMeta[];
  /** Start and end of each run (ms from the log's start). */
  spans: Array<[number, number]>;
  endMs: number;
}

let inputMemo: DriftInput | null = null;

/** The visits: their middle times, means and standard errors. */
export function driftInput(): DriftInput {
  if (inputMemo) return inputMemo;
  const s = DRIFT_SPEC;
  const g = normal(rng(s.seed));
  const level = (k: number) => k * s.lsbV + s.bitErrorsV.reduce((a, e, b) => a + ((k >> b) & 1 ? e : 0), 0);
  const c0 = (s.codes - 1) / 2;
  const records: DriftRecord[] = [];
  const runs: RunMeta[] = [];
  const spans: Array<[number, number]> = [];
  let t = 0;
  s.dirs.forEach((dir, run) => {
    if (run) t += s.gapS * 1000;
    const start = t;
    runs.push({ dwellClass: 0, dominant: true, full: true, startMs: start });
    for (let j = 0; j < s.codes; j++) {
      const k = dir > 0 ? j : s.codes - 1 - j;
      const mid = t + (s.visitS * 1000) / 2;
      const h = mid / H;
      const se = s.readingSdV / Math.sqrt(s.perVisit);
      const drift = s.o1 * h + s.o2 * h * h + s.g1 * h * (k - c0);
      records.push({ row: k, code: k, visit: records.length, run, n: s.perVisit, mean: level(k) + drift + s.visitSdV * g() + se * g(), se, tMs: mid });
      t += s.visitS * 1000;
    }
    spans.push([start, t]);
  });
  inputMemo = { records, runs, spans, endMs: t };
  return inputMemo;
}

let resultMemo: DriftResult | null = null;

/** The engine on the visits: the pooled path, then the drift model with every run included. */
export function driftResult(): DriftResult {
  if (resultMemo) return resultMemo;
  const inp = driftInput();
  const lin = { runs: 'all' as const };
  const pooled = linearityOfRecords(inp.records, inp.runs, lin);
  resultMemo = analyseDrift(inp.records, inp.runs, lin, pooled, { runChange: 'none' });
  return resultMemo;
}

/** o(t) and g(t) of a result at time `tMs` (V, V per code), from its coefficients. */
export function driftAt(d: DriftResult, tMs: number): { o: number; g: number } {
  const s = (tMs - d.tRefMs) / d.halfSpanMs;
  let o = 0;
  let g = 0;
  let sj = 1;
  for (let j = 0; j < Math.max(d.offsetDegree, d.gainDegree); j++) {
    sj *= s;
    if (j < d.offsetDegree) o += d.coef[j] * sj;
    if (j < d.gainDegree) g += d.coef[d.offsetDegree + j] * sj;
  }
  return { o, g };
}

/** A band between v − b and v + b over xs, as one closed path. */
function bandPath(sx: Scale, sy: Scale, xs: ArrayLike<number>, v: ArrayLike<number>, b: ArrayLike<number>): string {
  let d = '';
  for (let i = 0; i < xs.length; i++) d += `${i ? 'L' : 'M'}${n2(sx.at(xs[i]))} ${n2(sy.at(v[i] + b[i]))}`;
  for (let i = xs.length - 1; i >= 0; i--) d += `L${n2(sx.at(xs[i]))} ${n2(sy.at(v[i] - b[i]))}`;
  return `${d}Z`;
}

const lineOf = (sx: Scale, sy: Scale, xs: ArrayLike<number>, v: ArrayLike<number>): string => {
  let d = '';
  for (let i = 0; i < xs.length; i++) d += `${i ? 'L' : 'M'}${n2(sx.at(xs[i]))} ${n2(sy.at(v[i]))}`;
  return d;
};

/** The range of the band and the points, the run bars' room above it (18 % of the plot) and a little below. */
function yRange(lo: number, hi: number): Scale {
  const span = hi - lo;
  return yScale(lo - 0.06 * span, hi + 0.24 * span);
}

let figMemo: FigData | null = null;

/** Panel A: o(t) (µV) with its 95 % band and the visits less L and the gain term; panel B: g(t) (µV per code) with its
 *  band and the outer codes' visits less L and the offset, per code from k₀. Run bars along the top of both, their
 *  names in A; the middle of the span dashed in both, "L taken here" in A. */
export function driftFig(): FigData {
  if (figMemo) return figMemo;
  const s = DRIFT_SPEC;
  const inp = driftInput();
  const d = driftResult();
  const L = new Map(d.levels.map((l) => [l.code, l.value]));
  const hours = (ms: number) => ms / H;
  const tH = Array.from(d.curve.tMs, hours);
  const o = Array.from(d.curve.o, (v) => v * UV);
  const oB = Array.from(d.curve.oU, (u) => 1.96 * u * UV);
  const g = Array.from(d.curve.g, (v) => v * UV);
  const gB = Array.from(d.curve.gU, (u) => 1.96 * u * UV);
  // Each visit seen through the model: less its code's level and the other term.
  const visO: number[] = [];
  const visG: number[] = [];
  const outer: number[] = [];
  for (const r of inp.records) {
    const m = driftAt(d, r.tMs);
    const res = r.mean - L.get(r.code)!;
    visO.push((res - m.g * (r.code - d.c0)) * UV);
    const far = Math.abs(r.code - d.c0) >= s.outer;
    visG.push(far ? ((res - m.o) / (r.code - d.c0)) * UV : NaN);
    if (far) outer.push(r.code);
  }
  const range = (v: number[], b: number[], pts: number[]): [number, number] => {
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < v.length; i++) {
      lo = Math.min(lo, v[i] - b[i]);
      hi = Math.max(hi, v[i] + b[i]);
    }
    for (const p of pts) if (Number.isFinite(p)) {
      lo = Math.min(lo, p);
      hi = Math.max(hi, p);
    }
    return [lo, hi];
  };
  const endH = hours(inp.endMs);
  const sx = xScale(0, endH);
  const xAxis = linAxis(sx, false, 'time');
  const tRefH = hours(d.tRefMs);
  const xRef = sx.at(tRefH);
  const runBars = (named: boolean): Item[] => {
    const out: Item[] = [];
    inp.spans.forEach(([a, b], run) => {
      const x0 = sx.at(hours(a)) + 1;
      const x1 = sx.at(hours(b)) - 1;
      out.push(pathItem(`M${n2(x0)} ${n2(PLOT.y + 3)}H${n2(x1)}V${n2(PLOT.y + 7)}H${n2(x0)}Z`, 'fill', { c: run }));
      if (named) out.push(text((x0 + x1) / 2, PLOT.y + 19, 'middle', 'num', { key: s.dirs[run] > 0 ? 'runUp' : 'runDown', vals: { n: val(run + 1, 0) } }, { size: 10, c: run }));
    });
    return out;
  };
  const panel = (id: 'a' | 'b', v: number[], b: number[], pts: number[], yKey: string): Panel => {
    const [lo, hi] = range(v, b, pts);
    const sy = yRange(lo, hi);
    const items: Item[] = [
      pathItem(linePath(xRef, PLOT.y + 24, xRef, PLOT.y + PLOT.h), 'guide'),
      pathItem(bandPath(sx, sy, tH, v, b), 'band', { tone: 'accent' }),
      ...runBars(id === 'a'),
    ];
    inp.records.forEach((r, i) => {
      if (Number.isFinite(pts[i])) items.push(circle(sx.at(hours(r.tMs)), sy.at(pts[i]), 1.8, 'dot', { c: r.run }));
    });
    items.push(pathItem(lineOf(sx, sy, tH, v), 'line', { tone: 'accent' }));
    if (id === 'a') items.push(text(xRef + 4, PLOT.y + PLOT.h - 6, 'start', 'text', { key: 'tRef' }, { size: 10 }));
    return { id, key: id === 'a' ? 'titleA' : 'titleB', plots: [{ rect: PLOT, x: xAxis, y: linAxis(sy, true, yKey), zeroAt: sy.at(0) }], items };
  };
  const panels = [panel('a', o, oB, visO, 'oAxis'), panel('b', g, gB, visG, 'gAxis')];
  const top = s.codes - 1 - d.c0;
  const values: Record<string, FigValue> = {
    bits: val(Math.log2(s.codes), 0), runs: val(s.dirs.length, 0), visits: val(inp.records.length, 0), hours: val(endH, 1),
    dO: val(d.offsetDegree, 0), dG: val(d.gainDegree, 0), tRef: val(tRefH, 2), outer: val(new Set(outer).size / 2, 0),
    gTop: val(Math.max(Math.abs(d.gRangeV[0]), Math.abs(d.gRangeV[1])) * top * UV, 0),
    before: val(d.before.rmsV * UV, 1), after: val(d.after.rmsV * UV, 1),
  };
  figMemo = {
    id: 'drift', panels, values, keys: keysOf(panels),
    series: {
      tH, o, oBand: oB, g, gBand: gB, visitH: inp.records.map((r) => hours(r.tMs)), visitO: visO, visitG: visG.map((v) => (Number.isFinite(v) ? v : NaN)),
      L: d.levels.map((l) => l.value * UV), coef: d.coef.slice(),
    },
  };
  return figMemo;
}
