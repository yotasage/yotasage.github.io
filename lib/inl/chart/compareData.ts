/**
 * L8b/L8c (split from compare.ts in V3b): the comparison charts' data: a line over codes (`CodeLine`), each included
 * run's INL on the pooled line (`runInl`, `runsData`), the runs split by direction (`updownData`) and the visits of one
 * code over time (`DriftData`).
 */
import type { LinearityResult, LinearityTable, PairLinearity, PooledLevel, RunLinearity } from '../linearityTypes';
import { resultsSeries, seriesUnit, type ResultsSeries } from './results';
import { unitFactor, type ValueUnit } from '../units';
import { runColour } from './theme';

const finite = (v: number) => Number.isFinite(v);

/** One line over codes: INL (or a difference) per code, its bar, breaks at missing codes. */
export interface CodeLine {
  name: string;
  colour: string;
  codes: Float64Array;
  values: Float64Array;
  bars: Float64Array | null;
  breakBefore: Uint8Array | null;
  bold?: boolean;
  /**
   * V3b: the line's trace id (`run:<k>`, `pooled`, `up`, `down`, `diff`, `log:<id>`, `p`, `n`; see modules-charts.md);
   * absent: `line:<i>`, i its place among the chart's lines.
   */
  id?: string;
}

export const lineOfSeries = (s: ResultsSeries, name: string, colour: string, bold = false, bars = false, id?: string): CodeLine => ({
  name, colour, codes: s.codes, values: s.inl, bars: bars ? s.inlBar : null, breakBefore: s.breakBefore, bold, ...(id ? { id } : {}),
});

// ---- Units (K26a, BL895) ----

/**
 * K26a (BL895): a comparison chart in V or % FS (absent: LSB of each line). `label` is the axis word's unit ("mV",
 * "% FS"), from the source's line (V with the prefix that makes its LSB 1 to 1000); `k` that line's factor from LSB to
 * the unit (the typed limits, in its LSB, are drawn at `k` times their value); `panelK` each panel's own line's factor
 * for its ±0.5 and ±1 LSB guides (the pair side by side: P, N on P's codes, the differential), else `k`.
 */
export interface CompareUnit {
  label: string;
  k: number;
  panelK?: number[];
}

/**
 * The unit of a comparison whose lines come from `lines` (each line's own table) over the source's table `src`: every
 * line takes its own LSB (and full scale for % FS) with the one prefix of `src`'s; null in LSB, or when a line lacks the
 * number its unit needs (the chart then stays in LSB).
 */
export function compareUnitOf(unit: ValueUnit, src: LinearityTable | null, lines: ReadonlyArray<LinearityTable | null>): (CompareUnit & { lineK: number[] }) | null {
  if (unit === 'lsb' || !src?.chosen) return null;
  const su = seriesUnit(unit, src.chosen.lsb, src.fullScaleV);
  if (su.unit === 'lsb') return null;
  const pf = unit === 'v' ? su.k / Math.abs(src.chosen.lsb) : 1;
  const lineK = lines.map((t) => (t?.chosen ? unitFactor(unit, t.chosen.lsb, t.fullScaleV) * pf : NaN));
  return lineK.every((k) => finite(k) && k > 0) ? { label: su.unitLabel, k: su.k, lineK } : null;
}

const times = (a: Float64Array, k: number) => a.map((v) => v * k);

/** A line in the unit: its values and bars times `k` (new arrays). */
export const scaledLine = (l: CodeLine, k: number): CodeLine => (k === 1 ? l : { ...l, values: times(l.values, k), bars: l.bars ? times(l.bars, k) : null });

/** Runs' data in the unit, `k` the pooled line's factor (every run is on it); `spreadV` and `stepV` stay volts. */
export function scaledRuns(d: RunsData, k: number, unitLabel: string): RunsData {
  if (k === 1) return d;
  const p = d.pooled;
  const pooled: ResultsSeries = { ...p, inl: times(p.inl, k), inlBar: times(p.inlBar, k), dnl: times(p.dnl, k), dnlBar: times(p.dnlBar, k), k: (p.k ?? 1) * k, unitLabel };
  return {
    ...d, pooled, runs: d.runs.map((r) => ({ ...r, inl: times(r.inl, k), diff: times(r.diff, k) })), maxAbs: d.maxAbs * k, inlMaxAbs: d.inlMaxAbs * k,
    ...(d.mapScale !== undefined ? { mapScale: d.mapScale * k } : {}),
  };
}

/**
 * A comparison's data put in `unit` (Runs, Up/down, Logs, Pair): the lines each by its own table's factor (`tables`,
 * one per line), Runs by the pooled line's (`runsTable`); `src` the source's table, whose line the limits and the axis
 * word follow. Sets `d.unit`; leaves `d` in LSB when the unit cannot be had.
 */
export function compareInUnit(d: { runs: RunsData | null; lines: CodeLine[]; unit?: (CompareUnit & { lineK: number[] }) | null }, unit: ValueUnit, src: LinearityTable | null, tables: ReadonlyArray<LinearityTable | null>, runsTable: LinearityTable | null = null): void {
  const u = compareUnitOf(unit, src, [...tables, ...(d.runs ? [runsTable] : [])]);
  if (!u) return;
  if (d.runs) d.runs = scaledRuns(d.runs, u.lineK[tables.length], u.label);
  d.lines = d.lines.map((l, i) => scaledLine(l, u.lineK[i]));
  d.unit = { label: u.label, k: u.k, lineK: u.lineK.slice(0, tables.length) };
}

// ---- Runs ----

export interface RunLine {
  run: number;
  name: string;
  colour: string;
  /** The run's INL on its own line over its own codes (null when it has none); not drawn: see `inl`. */
  series: ResultsSeries | null;
  /** Per pooled code: the run's INL on the pooled line, `runInl` (NaN where the run lacks the code). */
  inl: Float64Array;
  /** Per pooled code: the run's level − the pooled level, in the pooled line's LSB (NaN where the run lacks the code). */
  diff: Float64Array;
}

export interface RunsData {
  pooled: ResultsSeries;
  runs: RunLine[];
  /** Largest |run − pooled| (LSB) and the largest spread between runs at one code (V), with that code. */
  maxAbs: number;
  /** K9 (BL269): the map's fixed scale (LSB at the ends); absent: `maxAbs`, each map its own. */
  mapScale?: number;
  spreadV: number;
  spreadCode: number;
  /** Largest |run − the counted run before it| (V), as the core's `differences`. */
  stepV: number;
  /** Largest |run INL − pooled INL| (LSB) of the overlay, and its code. */
  inlMaxAbs: number;
  inlMaxCode: number;
  /** K11b (BL267): `diff` is after each run's D9 fit, (v − a)/b − pooled (true when asked and a run is fitted). */
  afterFit: boolean;
}

/**
 * D9 "normalised per run", the overlay's rule (L8c): the run's levels v are mapped onto the pooled levels P shown by
 * its own offset and gain, fitted by least squares on the codes it shares with them (v ≈ a + b·P; with fewer than 3
 * shared codes the mean offset alone), z = (v − a)/b, and taken against the pooled line:
 * INL_run(c) = INL_pooled(c) + (z_c − P_c)/LSB. A full run so keeps its own shape and a partial run is comparable,
 * where its own end-point line over a subset of codes would tilt it.
 */
export function runInl(pooled: ResultsSeries, r: RunLinearity): Float64Array {
  const own = new Map(r.table.levels.map((lv) => [lv.code, lv.value]));
  const n = pooled.codes.length;
  const v = new Float64Array(n).fill(NaN);
  let k = 0;
  let mp = 0;
  let mv = 0;
  for (let i = 0; i < n; i++) {
    v[i] = own.get(pooled.codes[i]) ?? NaN;
    if (finite(v[i]) && finite(pooled.levels[i])) (k++, (mp += pooled.levels[i]), (mv += v[i]));
  }
  const out = new Float64Array(n).fill(NaN);
  if (!k) return out;
  mp /= k;
  mv /= k;
  let spp = 0;
  let spv = 0;
  for (let i = 0; i < n; i++) {
    if (!finite(v[i]) || !finite(pooled.levels[i])) continue;
    spp += (pooled.levels[i] - mp) ** 2;
    spv += (pooled.levels[i] - mp) * (v[i] - mv);
  }
  const b = k >= 3 && spp > 0 && spv / spp > 0 ? spv / spp : 1;
  const a = mv - b * mp;
  for (let i = 0; i < n; i++) if (finite(v[i])) out[i] = pooled.inl[i] + ((v[i] - a) / b - pooled.levels[i]) / pooled.lsb;
  return out;
}

/** The Runs overlay's lines: each run's INL on the pooled line (`runInl`), the pooled INL bold on top. */
export function runLines(d: RunsData, pooledName: string, ink: string): CodeLine[] {
  return [
    ...d.runs.map((r) => ({ name: r.name, colour: r.colour, codes: d.pooled.codes, values: r.inl, bars: null, breakBefore: d.pooled.breakBefore, id: `run:${r.run}` })),
    lineOfSeries(d.pooled, pooledName, ink, true, false, 'pooled'),
  ];
}

/** What `runsData` reads of a result: its combined table and its runs. */
export type RunsSource = Pick<LinearityResult, 'table' | 'runs'>;

/**
 * K26a (BL885, BL245): the pooled-separately differential's per-run results (`PairLinearity.pooledRuns`, K5: each P run
 * against the N run paired with it in time) as the Runs overlay's source, against the pooled-separately table; null
 * when the pair has none. Each run keeps P's run number (`run`); `nRun` gives the N run paired with it. Not fitted
 * (their D9 fit is the overlay's own, `runInl`).
 */
export function pooledRunsSource(pl: Pick<PairLinearity, 'pooled' | 'pooledRuns'>): (RunsSource & { nRun: Map<number, number> }) | null {
  if (!pl.pooled || !pl.pooledRuns?.length) return null;
  const nRun = new Map(pl.pooledRuns.map((r) => [r.pRun, r.nRun]));
  const runs: RunLinearity[] = pl.pooledRuns.map((r) => ({ run: r.pRun, included: r.included, full: r.full, dwellClass: 0, table: r.table, fit: { a: 0, b: 1, codes: 0, fitted: false } }));
  return { table: pl.pooled, runs, nRun };
}

/**
 * The included runs of a result against its combined table, `name(run)` naming each. `afterFit` (K11b, BL267): the
 * difference view after each run's D9 normalised fit (`RunLinearity.fit`, v ≈ a + b·P), ((v − a)/b − P)/LSB, so only
 * the shape left after its own offset and gain shows; a run that is not fitted keeps its raw difference.
 */
export function runsData(lin: RunsSource, interval: '95' | 'u', name: (run: number) => string, afterFit = false): RunsData | null {
  const pooled = resultsSeries(lin.table, interval);
  if (!pooled) return null;
  const lsb = pooled.lsb;
  const runs: RunLine[] = [];
  let anyFit = false;
  for (const r of lin.runs) {
    if (!r.included) continue;
    const own = new Map(r.table.levels.map((lv) => [lv.code, lv.value]));
    const diff = new Float64Array(pooled.codes.length);
    const fit = afterFit && r.fit.fitted && finite(r.fit.a) && finite(r.fit.b) && r.fit.b !== 0 ? r.fit : null;
    if (fit) anyFit = true;
    for (let i = 0; i < diff.length; i++) {
      const v = own.get(pooled.codes[i]);
      diff[i] = v === undefined ? NaN : ((fit ? (v - fit.a) / fit.b : v) - pooled.levels[i]) / lsb;
    }
    runs.push({ run: r.run, name: name(r.run), colour: runColour(r.run), series: resultsSeries(r.table, interval), inl: runInl(pooled, r), diff });
  }
  let inlMaxAbs = 0;
  let inlMaxCode = NaN;
  for (const r of runs) {
    for (let i = 0; i < r.inl.length; i++) {
      const d = Math.abs(r.inl[i] - pooled.inl[i]);
      if (finite(d) && d > inlMaxAbs) [inlMaxAbs, inlMaxCode] = [d, pooled.codes[i]];
    }
  }
  let maxAbs = 0;
  let spread = 0;
  let spreadCode = NaN;
  for (let i = 0; i < pooled.codes.length; i++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of runs) {
      const d = r.diff[i];
      if (!finite(d)) continue;
      maxAbs = Math.max(maxAbs, Math.abs(d));
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    if (hi > lo && hi - lo > spread) {
      spread = hi - lo;
      spreadCode = pooled.codes[i];
    }
  }
  let step = 0;
  for (let k = 1; k < runs.length; k++) {
    for (let i = 0; i < pooled.codes.length; i++) {
      const d = runs[k].diff[i] - runs[k - 1].diff[i];
      if (finite(d)) step = Math.max(step, Math.abs(d));
    }
  }
  return { pooled, runs, maxAbs, spreadV: spread * Math.abs(lsb), spreadCode, stepV: step * Math.abs(lsb), inlMaxAbs, inlMaxCode, afterFit: anyFit };
}

// ---- Up against down (F24) ----

export interface UpDownData {
  /** The rising runs' mean INL, the falling runs' and (with both) up − down, the hysteresis per code, bold. */
  lines: CodeLine[];
  upRuns: number;
  downRuns: number;
  /** Largest |up − down| (LSB) and its code (NaN when the runs go one way). */
  maxAbs: number;
  maxCode: number;
}

/**
 * The counted runs split by their direction in code (`dir(run)`: +1 rising, −1 falling), each group's INL the mean of
 * its runs' INL on the pooled line (`runInl`, so offset and gain drift between runs does not show as hysteresis).
 */
export function updownData(d: RunsData, dir: (run: number) => number, words: { up: string; down: string; diff: string }, colours: readonly [string, string, string]): UpDownData {
  const n = d.pooled.codes.length;
  const mean = (want: number) => {
    const sum = new Float64Array(n);
    const k = new Float64Array(n);
    let runs = 0;
    for (const r of d.runs) {
      if (dir(r.run) !== want) continue;
      runs++;
      for (let i = 0; i < n; i++) if (finite(r.inl[i])) (sum[i] += r.inl[i]), k[i]++;
    }
    return { runs, v: Float64Array.from(sum, (x, i) => (k[i] ? x / k[i] : NaN)) };
  };
  const up = mean(1);
  const dn = mean(-1);
  const line = (id: string, name: string, colour: string, values: Float64Array, bold = false): CodeLine => ({ name, colour, codes: d.pooled.codes, values, bars: null, breakBefore: d.pooled.breakBefore, bold, id });
  const lines: CodeLine[] = [];
  if (up.runs) lines.push(line('up', words.up, colours[0], up.v));
  if (dn.runs) lines.push(line('down', words.down, colours[1], dn.v));
  let maxAbs = NaN;
  let maxCode = NaN;
  if (up.runs && dn.runs) {
    const diff = Float64Array.from(up.v, (u, i) => u - dn.v[i]);
    maxAbs = 0;
    for (let i = 0; i < n; i++) if (finite(diff[i]) && Math.abs(diff[i]) > maxAbs) [maxAbs, maxCode] = [Math.abs(diff[i]), d.pooled.codes[i]];
    lines.push(line('diff', words.diff, colours[2], diff, true));
  }
  return { lines, upRuns: up.runs, downRuns: dn.runs, maxAbs, maxCode };
}

// ---- Drift ----

export interface DriftPoint {
  /** Middle of the visit, ms on the log's own clock. */
  ms: number;
  startMs: number;
  endMs: number;
  mean: number;
  bar: number;
  run: number;
  /** Counted in the level (role `run`). */
  used: boolean;
  /** K11 (BL268): the visit on its log's own clock (its key for a pick, `visitKeyMs`, and its span). */
  keyMs?: number;
  ownFromMs?: number;
  ownToMs?: number;
}

/** K11 (BL268): another code's visits on a Drift chart of several codes, as level − its pooled level. */
export interface DriftMore {
  code: number;
  points: DriftPoint[];
  colour: string;
}

/** K11 (BL268): the picked visit's readings (lib/inl/overview.ts `OverviewLane` in its span: points or an envelope). */
export interface DriftReadings {
  fromMs: number;
  toMs: number;
  kind: 'points' | 'envelope';
  t: Float64Array;
  v: Float64Array;
  min: Float32Array;
  max: Float32Array;
  mean: number;
}

export interface DriftData {
  code: number;
  points: DriftPoint[];
  runs: Array<{ run: number; name: string; fromMs: number; toMs: number }>;
  pooled: PooledLevel | null;
  pooledBar: number;
  timed: boolean;
  /** K11 (BL268): several codes; every code's visits as level − its pooled level (`relative`). */
  more?: DriftMore[];
  relative?: boolean;
  /** K11 (BL266): the pair's differential, P − N per paired visit. */
  diff?: boolean;
}
