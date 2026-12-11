/**
 * Synthetic staircase logs with a known answer (docs/inl-dnl/milestones.md L1, performance.md "Fixtures",
 * test-files.md "Generated fixtures"). Deterministic for a seed.
 *
 * A DAC's levels come from binary bit weights with errors, random per-code errors and tweaks (`dacLevels`); a log's
 * plan is a list of steps (a lone visit at a voltage, a code, a jumpy warm-up stretch, a staircase run up or down with
 * a dwell, partial or with skipped codes) read once per interval; each reading settles exponentially after an edge, may
 * be transitional (taken during the edge), carries temperature and linear drift, white noise proportional to the level,
 * a 1/f-like part (a sum of AR(1) processes), outliers and flags. Runs can shift the levels (a bit weight change between
 * runs). A pair (`synthPair`) has a P and an N log of one differential DAC: N = 2·cm − its own levels, the white noise
 * partly shared (common mode, correlation `corr`), N's meter clock ahead with a rate, N's logging started later.
 * `hmcText` writes the R&S HMC8012's log text exactly as the owner's meter does. Every log returns its truth: times
 * (true and as stamped), printed values, noise-free values, codes, flags, visits, runs with their levels, the clock
 * correction (D19) and the INL and DNL of its levels.
 */

import { type LogClock, type LogView, type Part } from './types';

/** sfc32 seeded through splitmix32: uniform numbers in [0, 1). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  const split = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = split();
  let b = split();
  let c = split();
  let d = split();
  return () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
}

/** Standard normal numbers from a uniform source (Box–Muller, both values used). */
export function normal(r: () => number): () => number {
  let spare = NaN;
  return () => {
    if (spare === spare) {
      const v = spare;
      spare = NaN;
      return v;
    }
    const u = 1 - r();
    const a = 2 * Math.PI * r();
    const m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(a);
    return m * Math.cos(a);
  };
}

/** A DAC's levels: code k = zero + k·lsb + the errors of its set bits + a random error + tweaks. */
export interface DacSpec {
  codes: number;
  zeroV: number;
  lsbV: number;
  /** Error of each bit's weight, bit 0 = the LSB (V). */
  bitErrorsV?: number[];
  /** σ of an independent error per code, in LSB. */
  randomLsb?: number;
  seed?: number;
  /** Added to single codes (a non-monotonic code). */
  tweaks?: Array<{ code: number; deltaV: number }>;
}

export function dacLevels(spec: DacSpec): Float64Array {
  const out = new Float64Array(spec.codes);
  const g = normal(rng(spec.seed ?? 1));
  const be = spec.bitErrorsV ?? [];
  for (let k = 0; k < spec.codes; k++) {
    let v = spec.zeroV + k * spec.lsbV;
    for (let b = 0; b < be.length; b++) if ((k >> b) & 1) v += be[b];
    if (spec.randomLsb) v += spec.randomLsb * spec.lsbV * g();
    out[k] = v;
  }
  for (const t of spec.tweaks ?? []) if (t.code >= 0 && t.code < spec.codes) out[t.code] += t.deltaV;
  return out;
}

/** The INL and DNL of a level table by IEEE 1241's terminal (end-point) and independent (least-squares) lines (D10). */
export interface LinearityTruth {
  /** End-point line: lsb = (L[N−1] − L[0]) / (N − 1), offset = L[0]. */
  lsb: number;
  offset: number;
  /** dnl[k] = (L[k] − L[k−1]) / lsb − 1 for k ≥ 1; dnl[0] = 0. */
  dnl: Float64Array;
  /** inl[k] = (L[k] − (offset + k·lsb)) / lsb. */
  inl: Float64Array;
  /** Least-squares line L ≈ bestOffset + k·bestLsb and the INL against it, in its LSB. */
  bestLsb: number;
  bestOffset: number;
  inlBest: Float64Array;
  /** [code, value] of the largest |DNL| and |INL| (end-point). */
  maxDnl: [number, number];
  maxInl: [number, number];
  /** √(mean of DNL² over the N − 1 steps) (IEEE 1241 eq. 45). */
  rmsDnl: number;
  /** Codes k whose step L[k] − L[k−1] goes against the line's direction. */
  nonMonotonicAt: number[];
}

export function linearityTruth(levels: ArrayLike<number>): LinearityTruth {
  const n = levels.length;
  const lsb = n > 1 ? (levels[n - 1] - levels[0]) / (n - 1) : NaN;
  const offset = levels[0];
  const dnl = new Float64Array(n);
  const inl = new Float64Array(n);
  let maxDnl: [number, number] = [0, 0];
  let maxInl: [number, number] = [0, 0];
  let s2 = 0;
  const bad: number[] = [];
  for (let k = 0; k < n; k++) {
    inl[k] = (levels[k] - (offset + k * lsb)) / lsb;
    if (Math.abs(inl[k]) > Math.abs(maxInl[1])) maxInl = [k, inl[k]];
    if (k === 0) continue;
    const step = levels[k] - levels[k - 1];
    dnl[k] = step / lsb - 1;
    s2 += dnl[k] * dnl[k];
    if (Math.abs(dnl[k]) > Math.abs(maxDnl[1])) maxDnl = [k, dnl[k]];
    if (step * lsb <= 0) bad.push(k);
  }
  let sk = 0;
  let sv = 0;
  for (let k = 0; k < n; k++) {
    sk += k;
    sv += levels[k];
  }
  const mk = sk / n;
  const mv = sv / n;
  let skk = 0;
  let skv = 0;
  for (let k = 0; k < n; k++) {
    skk += (k - mk) * (k - mk);
    skv += (k - mk) * (levels[k] - mv);
  }
  const bestLsb = skv / skk;
  const bestOffset = mv - bestLsb * mk;
  const inlBest = new Float64Array(n);
  for (let k = 0; k < n; k++) inlBest[k] = (levels[k] - (bestOffset + k * bestLsb)) / bestLsb;
  return { lsb, offset, dnl, inl, bestLsb, bestOffset, inlBest, maxDnl, maxInl, rmsDnl: n > 1 ? Math.sqrt(s2 / (n - 1)) : 0, nonMonotonicAt: bad };
}

/** A change of a run's levels against the DAC's own (a bit weight that moved between runs). */
export interface LevelShift {
  offsetV?: number;
  bitsV?: number[];
}

export type SynthStep =
  /** A lone visit at a voltage that is no code (before the test starts). */
  | { kind: 'hold'; v: number; readings: number; flag?: string }
  /** A lone visit at a code. */
  | { kind: 'code'; code: number; readings: number; flag?: string }
  /** Jumpy readings between two voltages (the warm-up), each flagged with `flagProb`. */
  | { kind: 'mixed'; readings: number; lowV: number; highV: number; flag?: string; flagProb?: number }
  /** A staircase run: codes `from` → `to` (default all, in `dir`), `dwell` readings each, `skip` left out, cut after `stopAfter` readings. */
  | { kind: 'run'; dir: 1 | -1; dwell: number; from?: number; to?: number; skip?: number[]; stopAfter?: number };

export interface SynthLogSpec {
  /** The log's name; files are `${name}0.CSV`, `${name}1.CSV`, … */
  name: string;
  seed: number;
  dac: DacSpec;
  /** True time of the first reading (ms since the epoch) and between readings (ms). */
  startMs: number;
  intervalMs: number;
  /** The meter clock: true + aheadMs + ratePpm·1e-6·(true − startMs). */
  meter?: { aheadMs: number; ratePpm: number };
  steps: SynthStep[];
  /** Per run (counting run steps from 0): the run's level shift. */
  runShifts?: Array<LevelShift | undefined>;
  noise: { whiteV: number; ppm: number; flickerV: number; flickerTausS?: number[] };
  drift?: {
    vPerHour?: number; tempcoPpm?: number; tempAmpK?: number; tempPeriodH?: number;
    /** L12a: o(h) = Σ offsetV[j]·h^(j+1) and g(h) = Σ gainV[j]·h^(j+1) (V per code), added as o + g·(code − c0) with h the
     *  hours since `startMs` (transitional readings take the code before them). */
    codePoly?: { offsetV?: number[]; gainV?: number[]; c0?: number };
  };
  /** Settling time constant (s) and where in the interval before a visit's first reading the edge falls (0…1). */
  settleTauS?: number;
  edgePhase?: number;
  /** Probability that a visit's first reading is taken during the edge. */
  transitional?: number;
  /** A flag on a visit's first reading. */
  edgeFlag?: { prob: number; text: string };
  outliers?: { prob: number; v: number };
  /** Readings the meter did not log at the start (its logging started later). */
  loggedFrom?: number;
  /** The logged readings split into this many files of near-equal length (default 1). */
  files?: number;
  channel?: string;
  /** Leave the files' text out (the 10 M fixture). */
  noText?: boolean;
}

export interface SynthVisit {
  /** −1 for a hold. */
  code: number;
  start: number;
  end: number;
  /** Index into `runs`, −1 outside a run. */
  run: number;
  /** The level the DAC held (before drift). */
  levelV: number;
}

export interface SynthRun {
  dir: 1 | -1;
  dwell: number;
  full: boolean;
  visits: number[];
  /** The run's level table (the DAC's levels with the run's shift). */
  levels: Float64Array;
}

export interface SynthLogTruth {
  name: string;
  /** Readings made; the files hold [loggedFrom, n). Index i of a joined log is reading i + loggedFrom. */
  n: number;
  loggedFrom: number;
  startMs: number;
  intervalMs: number;
  tTrueMs: Float64Array;
  /** The meter's stamps (whole ms), as the files write them. */
  tMeterMs: Float64Array;
  /** The readings as printed (6 decimals) and without noise. */
  values: Float64Array;
  clean: Float64Array;
  /** The code the DAC was at, −1 for holds, warm-up and transitional readings. */
  code: Int32Array;
  transitional: Uint8Array;
  flags: Uint8Array;
  flagNames: string[];
  levels: Float64Array;
  visits: SynthVisit[];
  runs: SynthRun[];
  meter: { aheadMs: number; ratePpm: number };
  /** D19: the clock correction that puts the stamps on true time. */
  clock: LogClock;
  files: Array<{ name: string; from: number; to: number }>;
  linearity: LinearityTruth;
}

export interface SynthLog {
  truth: SynthLogTruth;
  files: Array<{ name: string; text: string }>;
}

interface Internal {
  /** N side: values are 2·cm − the log's own levels. */
  mirrorCmV?: number;
  /** Shared standard normals (common-mode noise) and the share of the white variance they carry. */
  shared?: Float64Array;
  corr?: number;
  /** A level table to use instead of `dacLevels(spec.dac)`. */
  levels?: Float64Array;
}

function runCodes(step: Extract<SynthStep, { kind: 'run' }>, codes: number): { list: number[]; full: boolean } {
  const lo = step.dir > 0 ? (step.from ?? 0) : (step.to ?? 0);
  const hi = step.dir > 0 ? (step.to ?? codes - 1) : (step.from ?? codes - 1);
  const skip = new Set(step.skip ?? []);
  const list: number[] = [];
  for (let k = lo; k <= hi; k++) if (k >= 0 && k < codes && !skip.has(k)) list.push(k);
  if (step.dir < 0) list.reverse();
  return { list, full: lo <= 0 && hi >= codes - 1 && list.length === codes };
}

function stepReadings(step: SynthStep, codes: number): number {
  if (step.kind !== 'run') return Math.max(0, step.readings);
  const total = runCodes(step, codes).list.length * step.dwell;
  return step.stopAfter !== undefined ? Math.min(total, Math.max(0, step.stopAfter)) : total;
}

function shifted(levels: Float64Array, shift: LevelShift | undefined): Float64Array {
  if (!shift) return levels;
  const out = new Float64Array(levels.length);
  const bits = shift.bitsV ?? [];
  for (let k = 0; k < levels.length; k++) {
    let v = levels[k] + (shift.offsetV ?? 0);
    for (let b = 0; b < bits.length; b++) if ((k >> b) & 1) v += bits[b];
    out[k] = v;
  }
  return out;
}

/** One synthetic log: readings, truth and HMC8012 files. */
export function synthLog(spec: SynthLogSpec, internal: Internal = {}): SynthLog {
  const codes = spec.dac.codes;
  const levels = internal.levels ?? dacLevels(spec.dac);
  const mirror = internal.mirrorCmV;
  const out = (v: number) => (mirror === undefined ? v : 2 * mirror - v);
  let n = 0;
  for (const s of spec.steps) n += stepReadings(s, codes);
  const r = rng(spec.seed);
  const g = normal(rng(spec.seed ^ 0x5bd1e995));
  const intervalS = spec.intervalMs / 1000;
  const tau = spec.settleTauS ?? 0.1;
  const phase = spec.edgePhase ?? 0.5;
  const pTrans = spec.transitional ?? 0;
  const base = new Float64Array(n);
  const code = new Int32Array(n).fill(-1);
  const transitional = new Uint8Array(n);
  const flags = new Uint8Array(n);
  const flagNames: string[] = [];
  const bitOf = (text: string) => {
    let b = flagNames.indexOf(text);
    if (b < 0) b = flagNames.push(text) - 1;
    return 1 << Math.min(b, 7);
  };
  const visits: SynthVisit[] = [];
  const runs: SynthRun[] = [];
  let i = 0;
  let cur = NaN;
  let prev = NaN;
  let j = 0;
  /** One reading at the current level; true when it was taken during the edge. */
  const reading = (k: number): boolean => {
    let v = cur;
    let trans = false;
    if (j === 0 && prev === prev && prev !== cur) {
      if (pTrans > 0 && r() < pTrans) {
        v = prev + r() * (cur - prev);
        trans = true;
      }
      if (spec.edgeFlag && r() < spec.edgeFlag.prob) flags[i] |= bitOf(spec.edgeFlag.text);
    }
    if (!trans && prev === prev) v += (prev - cur) * Math.exp(-((j + phase) * intervalS) / tau);
    base[i] = out(v);
    code[i] = trans ? -1 : k;
    transitional[i] = trans ? 1 : 0;
    i++;
    j++;
    return trans;
  };
  const visit = (levelV: number, k: number, count: number, run: number, flag?: string) => {
    prev = cur;
    cur = levelV;
    j = 0;
    const start = i;
    let first = start;
    for (let m = 0; m < count; m++) {
      if (flag) flags[i] |= bitOf(flag);
      if (reading(k) && m === 0) first = start + 1;
    }
    if (count > 0) visits.push({ code: k, start: first, end: start + count, run, levelV });
  };
  for (const step of spec.steps) {
    if (step.kind === 'hold') visit(step.v, -1, step.readings, -1, step.flag);
    else if (step.kind === 'code') visit(levels[step.code], step.code, step.readings, -1, step.flag);
    else if (step.kind === 'mixed') {
      for (let m = 0; m < step.readings; m++) {
        prev = cur;
        cur = step.lowV + r() * (step.highV - step.lowV);
        j = 1;
        base[i] = out(cur);
        if (step.flag && r() < (step.flagProb ?? 1)) flags[i] |= bitOf(step.flag);
        i++;
      }
    } else {
      const { list, full } = runCodes(step, codes);
      const lv = shifted(levels, spec.runShifts?.[runs.length]);
      const total = stepReadings(step, codes);
      const run: SynthRun = { dir: step.dir, dwell: step.dwell, full: full && total === list.length * step.dwell, visits: [], levels: lv };
      const id = runs.push(run) - 1;
      let left = total;
      for (const k of list) {
        if (left <= 0) break;
        const count = Math.min(step.dwell, left);
        visit(lv[k], k, count, id);
        run.visits.push(visits.length - 1);
        left -= count;
      }
    }
  }
  // Drift, noise and outliers on top of the settled levels.
  const clean = base;
  const values = new Float64Array(n);
  const tTrueMs = new Float64Array(n);
  const tMeterMs = new Float64Array(n);
  const meter = spec.meter ?? { aheadMs: 0, ratePpm: 0 };
  const taus = spec.noise.flickerTausS ?? [10, 100, 1000, 10000];
  const ar = taus.map((t) => Math.exp(-intervalS / t));
  const arIn = ar.map((a) => Math.sqrt(1 - a * a));
  const flick = taus.map(() => 0);
  const fs = taus.length ? spec.noise.flickerV / Math.sqrt(taus.length) : 0;
  for (let q = 0; q < flick.length; q++) flick[q] = fs * g();
  const d = spec.drift ?? {};
  const tempK = (d.tempcoPpm ?? 0) * 1e-6 * (d.tempAmpK ?? 0);
  const w = 2 * Math.PI / (3_600_000 * (d.tempPeriodH ?? 24));
  const c = internal.corr ?? 0;
  const cs = Math.sqrt(c);
  const co = Math.sqrt(1 - c);
  const shared = internal.shared;
  const cp = d.codePoly;
  const cpO = cp?.offsetV ?? [];
  const cpG = cp?.gainV ?? [];
  let lastCode = 0;
  for (let k = 0; k < n; k++) {
    const t = spec.startMs + k * spec.intervalMs;
    tTrueMs[k] = t;
    tMeterMs[k] = Math.floor(t + meter.aheadMs + meter.ratePpm * 1e-6 * (t - spec.startMs));
    const h = (t - spec.startMs) / 3_600_000;
    let v = clean[k];
    v += v * tempK * Math.sin(w * (t - spec.startMs)) + (d.vPerHour ?? 0) * h;
    if (cp) {
      if (code[k] >= 0) lastCode = code[k];
      let o = 0;
      let gg = 0;
      let hj = 1;
      for (let j = 0; j < Math.max(cpO.length, cpG.length); j++) {
        hj *= h;
        o += (cpO[j] ?? 0) * hj;
        gg += (cpG[j] ?? 0) * hj;
      }
      v += o + gg * (lastCode - (cp.c0 ?? 0));
    }
    clean[k] = v;
    const sigma = spec.noise.whiteV + spec.noise.ppm * 1e-6 * Math.abs(v);
    const z = shared ? cs * shared[k] + co * g() : g();
    let e = sigma * z;
    for (let q = 0; q < flick.length; q++) {
      flick[q] = ar[q] * flick[q] + arIn[q] * fs * g();
      e += flick[q];
    }
    if (spec.outliers && r() < spec.outliers.prob) e += (r() < 0.5 ? -1 : 1) * spec.outliers.v;
    values[k] = Number((v + e).toFixed(6));
  }
  const from = Math.min(n, Math.max(0, spec.loggedFrom ?? 0));
  const nf = Math.max(1, spec.files ?? 1);
  const files: SynthLogTruth['files'] = [];
  for (let f = 0; f < nf; f++) {
    const a = from + Math.round(((n - from) * f) / nf);
    const b = from + Math.round(((n - from) * (f + 1)) / nf);
    files.push({ name: `${spec.name}${f}.CSV`, from: a, to: b });
  }
  const rp = meter.ratePpm * 1e-6;
  const clock: LogClock = { offsetMs: -meter.aheadMs, ratePpm: (1 / (1 + rp) - 1) * 1e6, refMs: spec.startMs + meter.aheadMs, auto: false };
  const truth: SynthLogTruth = {
    name: spec.name, n, loggedFrom: from, startMs: spec.startMs, intervalMs: spec.intervalMs, tTrueMs, tMeterMs, values, clean, code, transitional,
    flags, flagNames, levels, visits, runs, meter, clock, files, linearity: linearityTruth(levels),
  };
  const texts = spec.noText
    ? []
    : files.map((f) => ({ name: f.name, text: hmcText({ values, timesMs: tMeterMs, flags, flagNames, from: f.from, to: f.to, func: spec.channel ?? 'DCV', intervalS }) }));
  return { truth, files: texts };
}

/** A P/N pair of one differential DAC (D18): N = 2·cm − its levels, correlated common-mode noise, its own meter clock. */
export interface SynthPairSpec {
  p: SynthLogSpec;
  /** N: its name, seed, DAC (mismatch), meter clock, first logged reading, edge phase and run shifts. */
  n: Pick<SynthLogSpec, 'name' | 'seed' | 'dac' | 'meter' | 'loggedFrom' | 'edgePhase' | 'runShifts' | 'files'>;
  cmV: number;
  /** Share of the white noise that both sides carry with the same sign (their correlation without 1/f). */
  corr: number;
}

export function synthPair(spec: SynthPairSpec): { p: SynthLog; n: SynthLog } {
  let total = 0;
  for (const s of spec.p.steps) total += stepReadings(s, spec.p.dac.codes);
  const g = normal(rng(spec.p.seed ^ 0x27d4eb2f));
  const shared = new Float64Array(total);
  for (let k = 0; k < total; k++) shared[k] = g();
  const p = synthLog(spec.p, { shared, corr: spec.corr });
  const nSpec: SynthLogSpec = { ...spec.p, ...spec.n, loggedFrom: spec.n.loggedFrom ?? 0, meter: spec.n.meter, runShifts: spec.n.runShifts };
  const n = synthLog(nSpec, { shared, corr: spec.corr, mirrorCmV: spec.cmV });
  return { p, n };
}

/** The HMC8012 log text of readings [from, to): the owner's meter's exact header, line ends and row form. */
export interface HmcFileSpec {
  values: ArrayLike<number>;
  /** Stamps in ms since the epoch, written as the process's local clock time (as the reader reads them). */
  timesMs: ArrayLike<number>;
  flags?: ArrayLike<number>;
  flagNames?: readonly string[];
  from?: number;
  to?: number;
  /** The function column, `DCV` (unit V). */
  func?: string;
  unit?: string;
  intervalS?: number;
  adcRate?: string;
  /** Leave the `"Date:"` line out (a log without a date). */
  noDate?: boolean;
}

const pad2 = (v: number) => (v < 10 ? `0${v}` : `${v}`);
const pad3 = (v: number) => (v < 10 ? `00${v}` : v < 100 ? `0${v}` : `${v}`);

function clockText(todMs: number, ms: boolean): string {
  const h = Math.floor(todMs / 3_600_000);
  const m = Math.floor(todMs / 60_000) % 60;
  const s = Math.floor(todMs / 1000) % 60;
  return ms ? `${pad2(h)}:${pad2(m)}:${pad2(s)}:${pad3(todMs % 1000)}` : `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function localDay(ms: number): { midnight: number; next: number; date: string } {
  const d = new Date(ms);
  const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  return { midnight, next, date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` };
}

export function hmcText(f: HmcFileSpec): string {
  const from = f.from ?? 0;
  const to = f.to ?? f.values.length;
  if (to - from < 1) throw new Error('hmcText: no readings.');
  const first = Math.floor(f.timesMs[from]);
  const last = Math.floor(f.timesMs[to - 1]);
  const day0 = localDay(first);
  const dayN = localDay(last);
  const iv = (f.intervalS ?? 1).toFixed(3);
  const head =
    '"Rohde&Schwarz HMC8012 -Log-File"\n' +
    (f.noDate ? '' : `"Date:"; ${day0.date}\n`) +
    `"Start Time:"; ${clockText(first - day0.midnight, false)}\n` +
    `"Stop Time:"; ${clockText(last - dayN.midnight, false)}\n` +
    '\n"Measurement Settings:"\n' +
    `#ADC Rate;${f.adcRate ?? 'Slow'}\r\n#AC Filter;------\r\n#Input Imp.;10M\r\n` +
    '\n\n"Logging Settings:"\n' +
    `#Mode;Unlimited\r\n#Logging Interval[s];${iv}\r\n#Specified Logging Count;------\r\n#Specified Logging Time[s];------\r\n` +
    `\n"Actual Count:";${String(to - from).padEnd(14)};\n\n\n` +
    `"${f.func ?? 'DCV'}[${f.unit ?? 'V'}];Flag;Timestamp";\n`;
  const rows: string[] = new Array(to - from);
  let day = day0;
  const names = f.flagNames ?? [];
  for (let k = from; k < to; k++) {
    const t = Math.floor(f.timesMs[k]);
    if (t >= day.next || t < day.midnight) day = localDay(t);
    const fl = f.flags ? f.flags[k] : 0;
    let flag = '';
    if (fl) {
      for (let b = 0; b < 8; b++) {
        if (fl & (1 << b)) {
          flag = `${names[b] ?? 'Overrange'} `;
          break;
        }
      }
    }
    rows[k - from] = `${f.values[k].toFixed(6)};${flag};${clockText(t - day.midnight, true)}`;
  }
  return head + rows.join('\n');
}

/** Options of the owner-like pair (test-files.md, performance.md `synth-owner`). */
export interface OwnerOptions {
  codes?: number;
  dwell?: number;
  /** Long runs (the last one partial). */
  runs?: number;
  seed?: number;
  filesPerLog?: number;
  startMs?: number;
}

/**
 * The owner's logs in synthetic form: a 6-bit binary differential DAC (P falling 0 → −6.06 V, N rising, common mode
 * −3.03 V), DNL −0.21 LSB at mid-scale and −0.07 at quarter scale, noise 80 ppm of the level + 1 µV with a 1/f part,
 * transitional readings at 10 % of the edges, A's warm-up (a lone visit, a mixed stretch, an all-`Overrange` visit), a
 * fast 10-reading partial run, long runs with the lower half of P and the upper half of N moving −0.85 mV after the
 * first, the last run partial; B logged from reading 973 with its clock 8 h 02 min 53 s ahead and +2 ppm.
 */
export function ownerPairSpec(o: OwnerOptions = {}): SynthPairSpec {
  const codes = o.codes ?? 64;
  const bits = Math.round(Math.log2(codes));
  const dwell = o.dwell ?? 1350;
  const runs = Math.max(1, o.runs ?? 3);
  const seed = o.seed ?? 20261205;
  const err = new Array<number>(bits).fill(0);
  err[bits - 1] = -0.0198;
  if (bits >= 2) err[bits - 2] = -0.0069;
  const errN = err.slice();
  errN[bits - 1] = -0.0199;
  if (bits >= 2) errN[bits - 2] = -0.0068;
  const sum = err.reduce((a, b) => a + b, 0);
  const lsbV = (6.0592 + sum) / (codes - 1);
  const top = Math.max(1, Math.round(0.4 * codes));
  const steps: SynthStep[] = [
    { kind: 'hold', v: -3.0666, readings: 267 },
    { kind: 'mixed', readings: 39, lowV: -3.1, highV: -0.0001, flag: 'Clipped', flagProb: 0.03 },
    { kind: 'hold', v: -2.9946, readings: 694, flag: 'Overrange' },
    { kind: 'hold', v: -3.0135, readings: 10, flag: 'Overrange' },
    { kind: 'mixed', readings: 29, lowV: -3.1, highV: -2.9 },
    { kind: 'run', dir: -1, dwell: 10, from: codes - 2, to: top },
    { kind: 'mixed', readings: 18, lowV: -3.1, highV: -0.0001 },
  ];
  for (let k = 0; k < runs; k++) steps.push({ kind: 'run', dir: -1, dwell, ...(k === runs - 1 && runs > 1 ? { stopAfter: Math.round((codes * 0.63) * dwell) } : {}) });
  const moveP: LevelShift = { offsetV: -0.00085, bitsV: Object.assign(new Array<number>(bits).fill(0), { [bits - 1]: 0.00085 }) };
  const moveN: LevelShift = { bitsV: Object.assign(new Array<number>(bits).fill(0), { [bits - 1]: 0.00085 }) };
  const after = (s: LevelShift) => [undefined, undefined, ...new Array<LevelShift>(Math.max(0, runs - 1)).fill(s)];
  const startMs = o.startMs ?? new Date(2026, 11, 5, 14, 59, 32, 997).getTime();
  const common = { seed, startMs, intervalMs: 999.99998, steps, noise: { whiteV: 1e-6, ppm: 80, flickerV: 2e-6 }, drift: { tempcoPpm: 2, tempAmpK: 1, tempPeriodH: 24 }, settleTauS: 0.1, transitional: 0.1, edgeFlag: { prob: 0.01, text: 'Clipped' }, files: o.filesPerLog ?? 2 };
  return {
    p: { name: 'A', dac: { codes, zeroV: -6.0592, lsbV, bitErrorsV: err, randomLsb: 0.002, seed: seed + 1 }, edgePhase: 0.6, runShifts: after(moveP), ...common },
    n: { name: 'B', seed: seed + 7, dac: { codes, zeroV: -6.0592, lsbV, bitErrorsV: errN, randomLsb: 0.002, seed: seed + 2 }, meter: { aheadMs: 28_973_000, ratePpm: 2 }, loggedFrom: 973, edgePhase: 0.3, runShifts: after(moveN), files: o.filesPerLog ?? 2 },
    cmV: -3.03,
    corr: 0.67,
  };
}

/** The fixtures of performance.md: names and specs (`owner` is a pair; the others one log each). */
export type FixtureName = 'nonmono' | 'flags' | '1M' | '10M';

export function fixtureSpec(name: FixtureName, seed = 1): SynthLogSpec {
  const startMs = new Date(2026, 11, 1, 9, 0, 0, 0).getTime();
  const noise = { whiteV: 2e-6, ppm: 20, flickerV: 2e-6 };
  if (name === 'nonmono') {
    const codes = 64;
    return {
      name: 'M', seed, startMs, intervalMs: 1000, noise, settleTauS: 0.1, transitional: 0.1,
      dac: { codes, zeroV: -1, lsbV: 2 / 63, randomLsb: 0.05, seed: seed + 1, tweaks: [{ code: 40, deltaV: -1.3 * (2 / 63) }] },
      steps: [{ kind: 'run', dir: 1, dwell: 100, skip: [20] }, { kind: 'run', dir: 1, dwell: 100, skip: [20] }],
    };
  }
  if (name === 'flags') {
    const codes = 64;
    return {
      name: 'F', seed, startMs, intervalMs: 1000, noise, settleTauS: 0.1, transitional: 0.1,
      dac: { codes, zeroV: 0, lsbV: 0.05, randomLsb: 0.1, seed: seed + 1 },
      edgeFlag: { prob: 0.1, text: 'Overrange' }, outliers: { prob: 0.001, v: 0.01 },
      steps: [{ kind: 'run', dir: 1, dwell: 100 }, { kind: 'run', dir: -1, dwell: 100 }],
    };
  }
  if (name === '1M') {
    const codes = 256;
    return {
      name: 'L', seed, startMs, intervalMs: 1000, noise, drift: { vPerHour: 1e-6, tempcoPpm: 5, tempAmpK: 2, tempPeriodH: 24 }, settleTauS: 0.2, transitional: 0.1,
      dac: { codes, zeroV: 0, lsbV: 0.01, bitErrorsV: [0, 0, 0, 0, 0, 0, 0.0004, -0.0011], randomLsb: 0.05, seed: seed + 1 },
      steps: Array.from({ length: 13 }, (_, k): SynthStep => ({ kind: 'run', dir: k % 2 ? -1 : 1, dwell: 300 })),
    };
  }
  const codes = 4096;
  return {
    name: 'X', seed, startMs, intervalMs: 10, noise, drift: { tempcoPpm: 3, tempAmpK: 1, tempPeriodH: 24 }, settleTauS: 0.005, transitional: 0.05, noText: true,
    dac: { codes, zeroV: 0, lsbV: 0.001, bitErrorsV: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.0002, -0.0005], randomLsb: 0.1, seed: seed + 1 },
    steps: [{ kind: 'run', dir: 1, dwell: 1230 }, { kind: 'run', dir: -1, dwell: 1230 }],
  };
}

/**
 * A synthetic log as the log view its files would join into (readings [loggedFrom, n), the meter's stamps, its flags,
 * one part), without writing and reading the text: index i is truth reading i + loggedFrom.
 */
export function synthView(truth: SynthLogTruth): LogView {
  const from = truth.loggedFrom;
  const tMs = truth.tMeterMs.slice(from);
  let iv = truth.intervalMs;
  if (tMs.length > 1) iv = (tMs[tMs.length - 1] - tMs[0]) / (tMs.length - 1);
  return {
    log: `log:${truth.name}`, n: truth.n - from, values: truth.values.slice(from), tMs, timed: true, flags: truth.flags.slice(from), flagNames: truth.flagNames.slice(),
    partStarts: Int32Array.of(0), partIds: [`${truth.name}:synth`], intervalMs: iv,
  };
}

/**
 * L5: a synthetic log as one read part (the view of `synthView` with the fields a file's part has), for the core's
 * `addParts` in the tests and the harness when no text is written (the 10M fixture).
 */
export function synthPart(truth: SynthLogTruth): Part {
  const v = synthView(truth);
  const tRelS = new Float64Array(v.n);
  let flagged = 0;
  let nanCount = 0;
  for (let i = 0; i < v.n; i++) {
    tRelS[i] = (v.tMs[i] - v.tMs[0]) / 1000;
    if (v.flags[i]) flagged++;
    if (v.values[i] !== v.values[i]) nanCount++;
  }
  const fileName = `${truth.name}.synth`;
  return {
    id: `${fileName}:${v.n}:`, fileName, bytes: 0, lastModified: null, channel: 'DCV', unit: 'V', otherChannels: [], values: v.values, tAbsMs: v.tMs, tRelS,
    flags: v.flags, flagNames: v.flagNames, flagged, nanCount, startMs: v.n ? v.tMs[0] : null, endMs: v.n ? v.tMs[v.n - 1] : null, intervalS: v.intervalMs / 1000,
    source: { reader: 'synth', format: 'synth', header: {}, warnings: [] }, stem: truth.name, index: null,
  };
}

/** L12b: a read part made of times and values (the linked-logs fixture's reference, code and temperature logs). */
export function plainPart(name: string, tMs: Float64Array, values: Float64Array, channel: string, unit: string): Part {
  const n = values.length;
  const tRelS = Float64Array.from(tMs, (t) => (t - tMs[0]) / 1000);
  const fileName = `${name}.synth`;
  return {
    id: `${fileName}:${n}:`, fileName, bytes: 0, lastModified: null, channel, unit, otherChannels: [], values, tAbsMs: tMs, tRelS,
    flags: new Uint8Array(n), flagNames: [], flagged: 0, nanCount: 0, startMs: n ? tMs[0] : null, endMs: n ? tMs[n - 1] : null,
    intervalS: n > 1 ? (tMs[n - 1] - tMs[0]) / (n - 1) / 1000 : 0, source: { reader: 'synth', format: 'synth', header: {}, warnings: [] }, stem: name, index: null,
  };
}

/**
 * L12b: the harness's linked-logs fixture (`?inlFixture=drift`): `D`, 32 codes in 4 alternating runs with a known
 * o(t) = 2 mV/h − 0.6 mV/h² and g(t) = 8 µV per code per hour (the spec of drift.test.ts); `R`, a reference of
 * 2 V · (1 + 1e-4 · sin(2π t / 10 min)) on D's stamps; `C`, a code log with D's code + 100 at every settled reading;
 * `C2`, the same with one visit of code 5 logged as 106 (a conflict); `T`, a temperature 25 °C + 2 °C · sin over D's span.
 */
export function linkedFixtureParts(seed = 7): Part[] {
  const spec: SynthLogSpec = {
    name: 'D', seed, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [1, -1, 1, -1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 40 })),
    noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: { codePoly: { offsetV: [2e-3, -0.6e-3], gainV: [8e-6] } }, settleTauS: 0.05,
  };
  const { truth } = synthLog(spec);
  const d = synthPart(truth);
  const t = d.tAbsMs as Float64Array;
  const from = truth.loggedFrom;
  const span = t[t.length - 1] - t[0] || 1;
  const ref = Float64Array.from(t, (x) => 2 * (1 + 1e-4 * Math.sin((2 * Math.PI * (x - t[0])) / 600_000)));
  const ct: number[] = [];
  const cv: number[] = [];
  const cv2: number[] = [];
  let seen5 = 0;
  let prev = -1;
  for (let i = 0; i < t.length; i++) {
    const c = truth.code[i + from];
    if (c < 0 || truth.transitional[i + from]) {
      prev = -1;
      continue;
    }
    if (c === 5 && prev !== 5) seen5++;
    prev = c;
    ct.push(t[i]);
    cv.push(c + 100);
    cv2.push(c === 5 && seen5 === 2 ? 106 : c + 100);
  }
  const temp = Float64Array.from(t, (x) => 25 + 2 * Math.sin((2 * Math.PI * (x - t[0])) / span));
  return [
    d, plainPart('R', t, ref, 'DCV', 'V'), plainPart('C', Float64Array.from(ct), Float64Array.from(cv), 'Code', ''),
    plainPart('C2', Float64Array.from(ct), Float64Array.from(cv2), 'Code', ''), plainPart('T', t, temp, 'Temp', '°C'),
  ];
}
