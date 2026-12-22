/**
 * K7 (BL271): up against down with its uncertainty, framework-free. Each included run's INL on the pooled line is
 * chart/compareData.ts `runInl`'s rule (D9: the run's levels v ≈ a + b·P on the codes it shares with the pooled levels
 * P, least squares with 3 or more codes and a positive slope, else the mean offset; INL_run = INL_pooled + ((v − a)/b −
 * P)/LSB). With `keepOffset` each run keeps its own offset at the pooled levels' centre P̄ against the mean over all
 * included runs: + (o_r − ō)/LSB with o_r = a + (b − 1)·P̄, so an offset between the directions shows as up − down
 * instead of counting as drift between runs (its gain is still removed).
 * Per code and direction: the runs' mean, their sample SD and SE = SD/√n; up − down = mean_up − mean_down with
 * u = √(SE_up² + SE_down²), Welch–Satterthwaite degrees of freedom and k = t(0.975; ν) (lib/inl/studentT.ts); a
 * direction with one run at a code gives no u there (NaN). The offset between the directions, ō_up − ō_down (V), has
 * the same form over the runs' o_r.
 */
import type { LinearityResult } from './linearityTypes';
import { studentT975 } from './studentT';

const finite = Number.isFinite;

export interface UpDownSide {
  runs: number;
  /** Per pooled code: the runs' mean INL (LSB), their SD, SE of the mean, and runs counted. */
  mean: Float64Array;
  sd: Float64Array;
  se: Float64Array;
  n: Float64Array;
}

export interface UpDownResult {
  keepOffset: boolean;
  codes: Float64Array;
  up: UpDownSide;
  down: UpDownSide;
  /** Up − down (LSB), its standard uncertainty, degrees of freedom and 95 % factor (NaN where either side is missing). */
  diff: Float64Array;
  diffU: Float64Array;
  diffDf: Float64Array;
  diffK: Float64Array;
  /** Largest |up − down| (LSB) and its code. */
  maxAbs: number;
  maxCode: number;
  /** Each run's offset at the pooled centre (V) and the offset between the directions with its u, df and k (V). */
  runOffsets: Array<{ run: number; dir: number; offsetV: number }>;
  offset: { diffV: number; u: number; df: number; k: number };
}

function welch(se1: number, n1: number, se2: number, n2: number): { u: number; df: number } {
  const v1 = se1 * se1;
  const v2 = se2 * se2;
  const u = Math.sqrt(v1 + v2);
  const den = (n1 > 1 ? (v1 * v1) / (n1 - 1) : 0) + (n2 > 1 ? (v2 * v2) / (n2 - 1) : 0);
  return { u, df: den > 0 ? ((v1 + v2) * (v1 + v2)) / den : Infinity };
}

function side(rows: Float64Array[], len: number): UpDownSide {
  const mean = new Float64Array(len).fill(NaN);
  const sd = new Float64Array(len).fill(NaN);
  const se = new Float64Array(len).fill(NaN);
  const n = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    let s = 0;
    let k = 0;
    for (const r of rows) if (finite(r[i])) (s += r[i]), k++;
    n[i] = k;
    if (!k) continue;
    mean[i] = s / k;
    if (k < 2) continue;
    let q = 0;
    for (const r of rows) if (finite(r[i])) q += (r[i] - mean[i]) ** 2;
    sd[i] = Math.sqrt(q / (k - 1));
    se[i] = sd[i] / Math.sqrt(k);
  }
  return { runs: rows.length, mean, sd, se, n };
}

/** Up against down of the included runs of `lin`, split by `dir(run)` (+1 rising, −1 falling); null without a line. */
export function upDown(lin: Pick<LinearityResult, 'table' | 'runs'>, dir: (run: number) => number, opts: { keepOffset?: boolean } = {}): UpDownResult | null {
  const line = lin.table.chosen;
  if (!line) return null;
  const lv = lin.table.levels;
  const len = lv.length;
  const codes = Float64Array.from(lv, (l) => l.code);
  const P = Float64Array.from(lv, (l) => l.value);
  const lsb = line.lsb;
  let pBar = 0;
  let pk = 0;
  for (let i = 0; i < len; i++) if (finite(P[i])) (pBar += P[i]), pk++;
  pBar /= pk;
  const runs: Array<{ run: number; dir: number; inl: Float64Array; offsetV: number }> = [];
  for (const r of lin.runs) {
    if (!r.included) continue;
    const d = dir(r.run);
    if (d !== 1 && d !== -1) continue;
    const own = new Map(r.table.levels.map((l) => [l.code, l.value]));
    const v = Float64Array.from(codes, (c) => own.get(c) ?? NaN);
    let k = 0;
    let mp = 0;
    let mv = 0;
    for (let i = 0; i < len; i++) if (finite(v[i]) && finite(P[i])) (k++, (mp += P[i]), (mv += v[i]));
    if (!k) continue;
    mp /= k;
    mv /= k;
    let spp = 0;
    let spv = 0;
    for (let i = 0; i < len; i++) {
      if (!finite(v[i]) || !finite(P[i])) continue;
      spp += (P[i] - mp) ** 2;
      spv += (P[i] - mp) * (v[i] - mv);
    }
    const b = k >= 3 && spp > 0 && spv / spp > 0 ? spv / spp : 1;
    const a = mv - b * mp;
    const inl = new Float64Array(len).fill(NaN);
    for (let i = 0; i < len; i++) if (finite(v[i])) inl[i] = line.inl[i] + ((v[i] - a) / b - P[i]) / lsb;
    runs.push({ run: r.run, dir: d, inl, offsetV: a + (b - 1) * pBar });
  }
  const oBar = runs.length ? runs.reduce((s, r) => s + r.offsetV, 0) / runs.length : 0;
  if (opts.keepOffset) for (const r of runs) for (let i = 0; i < len; i++) r.inl[i] += (r.offsetV - oBar) / lsb;
  const up = side(runs.filter((r) => r.dir === 1).map((r) => r.inl), len);
  const down = side(runs.filter((r) => r.dir === -1).map((r) => r.inl), len);
  const diff = new Float64Array(len).fill(NaN);
  const diffU = new Float64Array(len).fill(NaN);
  const diffDf = new Float64Array(len).fill(NaN);
  const diffK = new Float64Array(len).fill(NaN);
  let maxAbs = NaN;
  let maxCode = NaN;
  if (up.runs && down.runs) {
    maxAbs = 0;
    for (let i = 0; i < len; i++) {
      diff[i] = up.mean[i] - down.mean[i];
      if (finite(diff[i]) && Math.abs(diff[i]) > maxAbs) [maxAbs, maxCode] = [Math.abs(diff[i]), codes[i]];
      if (!(up.n[i] >= 2 && down.n[i] >= 2)) continue;
      const w = welch(up.se[i], up.n[i], down.se[i], down.n[i]);
      diffU[i] = w.u;
      diffDf[i] = w.df;
      diffK[i] = studentT975(w.df);
    }
  }
  const offs = (d: number) => {
    const o = runs.filter((r) => r.dir === d).map((r) => r.offsetV);
    const m = o.reduce((s, x) => s + x, 0) / o.length;
    const sd = o.length > 1 ? Math.sqrt(o.reduce((s, x) => s + (x - m) ** 2, 0) / (o.length - 1)) : NaN;
    return { m, se: sd / Math.sqrt(o.length), n: o.length };
  };
  let offset = { diffV: NaN, u: NaN, df: NaN, k: NaN };
  if (up.runs && down.runs) {
    const ou = offs(1);
    const od = offs(-1);
    const w = welch(ou.se, ou.n, od.se, od.n);
    offset = { diffV: ou.m - od.m, u: w.u, df: w.df, k: finite(w.u) ? studentT975(w.df) : NaN };
  }
  return {
    keepOffset: !!opts.keepOffset, codes, up, down, diff, diffU, diffDf, diffK, maxAbs, maxCode,
    runOffsets: runs.map((r) => ({ run: r.run, dir: r.dir, offsetV: r.offsetV })), offset,
  };
}
