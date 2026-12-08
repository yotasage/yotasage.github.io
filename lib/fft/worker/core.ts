/**
 * P1a (D13, architecture.md §4): the FFT tool's analysis core, run by the worker (dspWorker.ts) and by the page when
 * there is no worker or a job is small (client.ts). It holds each dataset once, keyed by the page's number; keeps per
 * record the stages an analysis can reuse (stageCache.ts: statistics, time plot, every spectrum, E48); keeps each
 * panel's last result for the reduced series, queries and band powers; and runs jobs one at a time in slices of about
 * 8 ms (`JobQueue`), a newer analysis of the same panel cancelling the running one at its next slice (E34).
 */

import type { AnalysisResult, ParsedDataset, Setup, SignalDef, SpectrumScale, TimeGrid, YAxisUnit } from '../types';
import { analyzeDatasetSteps } from '../metrics/analyze';
import { ByteLru, scopedCache } from '../metrics/stageCache';
import { fitRecordTone, type RecordToneFit } from '../dsp/coherentRecord';
import { plotLevel, spectrumWire } from '../dsp/spectrum';
import { analysisState, restoreAnalysisState, setAnalysisSink, type AnalysisCount } from '../dsp/progress';
import { knownTimeGrid } from '../data/timegrid';
import type { AnalysisResultWire, BandPowerData, QueryData, SeriesData, SeriesView } from './protocol';

/** The error of a request naming a dataset the core does not hold. */
export const NOT_HELD = 'Dataset not held by the analysis worker';
/** Bytes the stage cache may hold (B-MEM: the record plus at most 25 MB). */
export const STAGE_CACHE_BYTES = 24 << 20;
/** A slice of a job (ms) before the core yields to its messages (E34). */
export const SLICE_MS = 8;

/**
 * A time column that is exactly t0 + i·dt (to 1e-6 of dt): held as those two numbers instead of its samples (B-MEM:
 * a WAV's or a plotter trace's times are implied by its rate), with the grid it had.
 */
interface ImpliedTime {
  t0: number;
  dt: number;
  grid: TimeGrid;
}

interface Held {
  ds: ParsedDataset;
  implied: Map<number, ImpliedTime>;
}

interface PanelResult {
  result: AnalysisResult;
  series: Map<string, SeriesData>;
}

const EMPTY = new Float64Array(0);

/**
 * The column's implied times when it is evenly spaced to 1e-6 of its step, else null. Its grid is the one
 * `timeGridOf` worked out when the reader had no rate, else made in the same pass (P2, B-OPEN-WAV: a WAV's 10 M times
 * cost 90 ms more through `analyseTimeGrid`, which copies and sorts every step): every step is within 2·10⁻⁶ of `dt`,
 * so the grid is uniform with the line's step as its median (the analysis uses its kind, and its rate only when fs is
 * not set).
 */
function impliedTime(t: Float64Array): ImpliedTime | null {
  const n = t.length;
  if (n < 3) return null;
  const t0 = t[0];
  const dt = (t[n - 1] - t0) / (n - 1);
  if (!(dt > 0) || !Number.isFinite(dt)) return null;
  const tol = 1e-6 * dt;
  let dtMin = Infinity;
  let dtMax = -Infinity;
  let prev = t0;
  for (let i = 0; i < n; i++) {
    const v = t[i];
    if (!(Math.abs(v - (t0 + i * dt)) <= tol)) return null;
    const d = v - prev;
    if (i > 0) {
      if (d < dtMin) dtMin = d;
      if (d > dtMax) dtMax = d;
    }
    prev = v;
  }
  const grid: TimeGrid = knownTimeGrid(t) ?? { kind: 'uniform', fs: 1 / dt, dtMin, dtMax, dtMedian: dt, relSpread: (dtMax - dtMin) / dt, gapCount: 0 };
  return { t0, dt, grid };
}

/** The source the plot draws: the zoom FFT's points for CZT, else the spectrum. */
function sourceOf(r: AnalysisResult, unit: YAxisUnit, scale: SpectrumScale): { n: number; df: number; f: (k: number) => number; v: (k: number) => number; power: (k: number) => number } {
  const sp = r.spectrum;
  const czt = r.setup.estimator === 'czt' ? r.cztView : undefined;
  if (czt) {
    const arr = unit === 'asd' ? czt.asd : unit === 'nsd' ? czt.nsdDbfsHz : unit === 'dBV' ? czt.dbv : unit === 'dBm' ? czt.dbm : czt.dbfs;
    const d = scale === 'noise' && unit !== 'asd' && unit !== 'nsd' ? sp.toneDb : 0;
    const df = czt.freqs.length > 1 ? czt.freqs[1] - czt.freqs[0] : sp.df;
    return {
      n: czt.freqs.length,
      df,
      f: (k) => czt.freqs[k],
      v: unit === 'asd' ? (k) => 20 * Math.log10(Math.max(arr[k], 1e-18)) : (k) => arr[k] - d,
      power: (k) => 10 ** ((czt.dbv[k] - sp.toneDb) / 10),
    };
  }
  const lvl = plotLevel(sp, unit, scale);
  const p = sp.power;
  return { n: p.length, df: sp.df, f: (k) => k * sp.df, v: (k) => lvl(p[k]), power: (k) => p[k] };
}

/** The cache key of a reduced series. */
export function seriesKey(unit: YAxisUnit, scale: SpectrumScale, view: SeriesView, columns: number): string {
  return `${unit}|${scale}|${view.f1}|${view.f2}|${view.log}|${columns}`;
}

/**
 * The whole spectrum's view as the plot first shows it (P1b): from the first bin (the second on a log axis) to the
 * last, CZT's zoom points for CZT; null when the spectrum has too few bins for one.
 */
export function seriesView(r: AnalysisResult, log: boolean): SeriesView | null {
  const sp = r.spectrum;
  const czt = r.setup.estimator === 'czt' && r.cztView ? r.cztView.freqs : null;
  const n = czt ? czt.length : sp.power.length;
  const f = (k: number) => (czt ? czt[k] : k * sp.df);
  const f2 = n > 0 ? f(n - 1) : sp.nyquist;
  const f1 = log ? Math.max(n > 1 ? f(1) : sp.df, sp.df) : n > 0 ? f(0) : 0;
  return f2 > f1 && Number.isFinite(f2) && (!log || f1 > 0) ? { f1, f2, log } : null;
}

/**
 * The spectrum of `r` reduced to `columns` pixel columns over `view` (peak-preserving: per column the lowest and
 * highest level, the bin of the highest and its frequency), or every bin when there are fewer bins than columns; with
 * the lowest and highest finite level of the bins from 1 on (the plot's Y range, which leaves DC out). The worker's
 * and, for a result it holds itself, the page's.
 */
export function seriesOf(r: AnalysisResult, unit: YAxisUnit, scale: SpectrumScale, view: SeriesView, columns: number): SeriesData {
  const s = sourceOf(r, unit, scale);
  const u = view.log ? Math.log10 : (f: number) => f;
  const u1 = u(view.f1);
  const span = u(view.f2) - u1;
  let k0 = 0;
  while (k0 < s.n && (s.f(k0) < view.f1 || (view.log && !(s.f(k0) > 0)))) k0++;
  let k1 = s.n - 1;
  while (k1 >= k0 && s.f(k1) > view.f2) k1--;
  const count = Math.max(0, k1 - k0 + 1);
  let vmin = Infinity;
  let vmax = -Infinity;
  if (count <= columns) {
    const x = new Float64Array(count);
    const v = new Float64Array(count);
    const peak = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const k = k0 + i;
      const y = s.v(k);
      x[i] = s.f(k);
      v[i] = y;
      peak[i] = k;
      if (k >= 1 && Number.isFinite(y)) {
        if (y < vmin) vmin = y;
        if (y > vmax) vmax = y;
      }
    }
    return { x, lo: v, hi: v.slice(), peak, fpk: x.slice(), exact: true, vmin, vmax };
  }
  const x = new Float64Array(columns);
  const lo = new Float64Array(columns).fill(NaN);
  const hi = new Float64Array(columns).fill(NaN);
  const peak = new Int32Array(columns).fill(-1);
  const fpk = new Float64Array(columns).fill(NaN);
  for (let c = 0; c < columns; c++) {
    const uc = u1 + ((c + 0.5) / columns) * span;
    x[c] = view.log ? 10 ** uc : uc;
  }
  const scaleC = columns / span;
  for (let k = k0; k <= k1; k++) {
    const fk = s.f(k);
    const c = Math.min(columns - 1, Math.max(0, Math.floor((u(fk) - u1) * scaleC)));
    const v = s.v(k);
    if (!(v >= lo[c])) lo[c] = v;
    if (!(v <= hi[c])) {
      hi[c] = v;
      peak[c] = k;
      fpk[c] = fk;
    }
    if (k >= 1 && Number.isFinite(v)) {
      if (v < vmin) vmin = v;
      if (v > vmax) vmax = v;
    }
  }
  return { x, lo, hi, peak, fpk, exact: false, vmin, vmax };
}

export class FftCore {
  private readonly held = new Map<number, Held>();
  private readonly cache = new ByteLru(STAGE_CACHE_BYTES);
  private readonly panels = new Map<string, PanelResult>();

  /**
   * Holds `ds` under `key` (the page's number). `compact`: an evenly spaced time column is kept as its first time and
   * step (the worker's store; the page's own core keeps the page's arrays as they are).
   */
  hold(key: number, ds: ParsedDataset, compact = true): void {
    this.drop(key);
    const implied = new Map<number, ImpliedTime>();
    let data = ds.data;
    if (compact && ds.defaultTimeCol !== null) {
      const c = ds.defaultTimeCol;
      const it = impliedTime(ds.data[c]);
      if (it) {
        implied.set(c, it);
        data = ds.data.map((d, i) => (i === c ? EMPTY : d));
      }
    }
    this.held.set(key, { ds: { ...ds, data }, implied });
  }

  has(key: number): boolean {
    return this.held.has(key);
  }

  drop(key: number): void {
    if (!this.held.delete(key)) return;
    this.cache.dropPrefix(`${key}|`);
  }

  /** The bytes the stage cache holds (the harness's B-MEM note). */
  get cacheBytes(): number {
    return this.cache.bytes;
  }

  private dataset(key: number, signal: SignalDef): Held {
    const h = this.held.get(key);
    if (!h) throw new Error(NOT_HELD);
    const cols = h.ds.columns.length;
    const bad = (c: number | null) => c !== null && (c < 0 || c >= cols);
    if (bad(signal.colA) || bad(signal.colB) || bad(signal.timeCol)) throw new Error('The signal names a column the dataset does not have');
    return h;
  }

  /** The analysis of `setup` on dataset `key`, in slices; the result is kept as `panel`'s for series and queries. */
  *analyse(key: number, panel: string, signal: SignalDef, setup: Setup): Generator<void, AnalysisResult> {
    const h = this.dataset(key, signal);
    const it = signal.timeCol !== null ? h.implied.get(signal.timeCol) : undefined;
    const sig = it ? { ...signal, timeCol: null } : signal;
    const record = `${key}|${signal.kind}|${signal.timeCol}|${signal.colA}|${signal.colB}|${signal.gain}|${signal.offset}|${setup.resampleMethod}|${setup.resampleFs}|`;
    const result = yield* analyzeDatasetSteps(h.ds, sig, setup, scopedCache(this.cache, record), it ? it.grid : undefined);
    if (it) {
      // The times an implied column held: t0 + i·dt, as the stored samples were (to 1e-6 of dt).
      const tp = result.timePlot;
      const t = new Float64Array(tp.t.length);
      for (let i = 0; i < t.length; i++) t[i] = tp.t[i] + it.t0;
      result.timePlot = { ...tp, t, activeStartT: tp.activeStartT + it.t0, activeEndT: tp.activeEndT + it.t0 };
    }
    this.panels.set(panel, { result, series: new Map() });
    return result;
  }

  /** The tone frequency fitted over the record from Start (BL227). */
  fit(key: number, signal: SignalDef, setup: Setup): RecordToneFit {
    const h = this.dataset(key, signal);
    return fitRecordTone(h.ds, signal, setup);
  }

  private panel(panel: string): PanelResult | null {
    return this.panels.get(panel) ?? null;
  }

  /**
   * The spectrum of `panel` reduced to `columns` pixel columns over `view` (`seriesOf`), cached per view.
   */
  series(panel: string, unit: YAxisUnit, scale: SpectrumScale, view: SeriesView, columns: number): SeriesData | null {
    const pr = this.panel(panel);
    if (!pr) return null;
    const key = seriesKey(unit, scale, view, columns);
    const hit = pr.series.get(key);
    if (hit) return hit;
    const out = seriesOf(pr.result, unit, scale, view, columns);
    if (pr.series.size >= 8) pr.series.delete(pr.series.keys().next().value as string);
    pr.series.set(key, out);
    return out;
  }

  /** The exact bin at `f` and, with a view, the highest bin in the pixel column that holds `f` (hover, cursors). */
  query(panel: string, f: number, unit: YAxisUnit, scale: SpectrumScale, view: SeriesView | null, columns: number): QueryData | null {
    const pr = this.panel(panel);
    if (!pr) return null;
    const s = sourceOf(pr.result, unit, scale);
    if (s.n === 0) return null;
    const f0 = s.f(0);
    const bin = Math.max(0, Math.min(s.n - 1, Math.round((f - f0) / (s.df || 1))));
    let peak: QueryData['peak'] = null;
    if (view) {
      const u = view.log ? Math.log10 : (x: number) => x;
      const u1 = u(view.f1);
      const span = u(view.f2) - u1;
      const c = Math.floor(((u(Math.max(f, view.log ? 1e-300 : f)) - u1) / span) * columns);
      const inv = (x: number) => (view.log ? 10 ** x : x);
      const fa = inv(u1 + (c / columns) * span);
      const fb = inv(u1 + ((c + 1) / columns) * span);
      const ka = Math.max(0, Math.ceil((fa - f0) / (s.df || 1)));
      const kb = Math.min(s.n - 1, Math.floor((fb - f0) / (s.df || 1)));
      let best = ka <= kb ? ka : bin;
      for (let k = ka + 1; k <= kb; k++) if (s.v(k) > s.v(best)) best = k;
      peak = { bin: best, f: s.f(best), value: s.v(best) };
    }
    return { bin, f: s.f(bin), value: s.v(bin), power: s.power(bin), peak };
  }

  /** The power between f1 and f2 (the bins whose centres lie in it; the nearest bin when none does). */
  bandPower(panel: string, f1: number, f2: number): BandPowerData | null {
    const pr = this.panel(panel);
    if (!pr) return null;
    const sp = pr.result.spectrum;
    const p = sp.power;
    const last0 = p.length - 1;
    let first = Math.max(0, Math.ceil(f1 / sp.df));
    let last = Math.min(last0, Math.floor(f2 / sp.df));
    if (last < first) first = last = Math.max(0, Math.min(last0, Math.round((f1 + f2) / 2 / sp.df)));
    let power = 0;
    for (let k = first; k <= last; k++) power += p[k];
    return { first, last, bins: last - first + 1, power, rms: Math.sqrt(power / (sp.gainSq || 1)) };
  }
}

/**
 * A result as posted (E33): its spectrum's power copied (the cache keeps its own) and transferred with the noise mask's
 * copy; every derived array is left to the page (`spectrumFromWire`).
 */
export function resultWire(r: AnalysisResult): { wire: AnalysisResultWire; transfer: ArrayBuffer[] } {
  const spectrum = spectrumWire(r.spectrum, true);
  spectrum.noiseMask = spectrum.noiseMask.slice();
  const wire = { ...r, spectrum } as AnalysisResultWire;
  return { wire, transfer: [spectrum.power.buffer as ArrayBuffer, spectrum.noiseMask.buffer as ArrayBuffer] };
}

/** One job: an analysis or a tone fit, its steps, and what hears its share, its end, its failure or its cancelling. */
export interface Job<T> {
  id: number;
  /** A newer job of the same panel cancels this one (`''`: never). */
  panel: string;
  steps: Generator<void, T>;
  progress?: (done: number, count?: AnalysisCount) => void;
  done: (v: T) => void;
  failed: (err: Error) => void;
  cancelled: () => void;
}

/** Waits for the thread's pending messages (a message-channel turn; no 4 ms timer clamp). */
export function messageTurn(): () => Promise<void> {
  if (typeof MessageChannel === 'undefined' || (typeof window === 'undefined' && typeof self === 'undefined')) {
    return () => new Promise((r) => setTimeout(r, 0));
  }
  const ch = new MessageChannel();
  const waiting: (() => void)[] = [];
  ch.port1.onmessage = () => waiting.shift()?.();
  return () =>
    new Promise<void>((r) => {
      waiting.push(r);
      ch.port2.postMessage(0);
    });
}

/**
 * Runs jobs one at a time in slices of `SLICE_MS`, yielding to the thread's messages between slices: a cancel (or a
 * newer job of the same panel) stops a job at its next slice and drops it from the queue (E34). Progress goes through
 * dsp/progress.ts' sink while the job runs.
 */
export class JobQueue {
  private readonly queue: Job<unknown>[] = [];
  private running: (Job<unknown> & { stop?: boolean }) | null = null;
  private pumping = false;

  constructor(private readonly turn: () => Promise<void>, private readonly sliceMs = SLICE_MS) {}

  submit<T>(job: Job<T>): void {
    if (job.panel) {
      for (let i = this.queue.length - 1; i >= 0; i--) {
        if (this.queue[i].panel === job.panel) this.removeAt(i);
      }
      if (this.running && this.running.panel === job.panel) this.running.stop = true;
    }
    this.queue.push(job as Job<unknown>);
    if (!this.pumping) void this.pump();
  }

  cancel(id: number): void {
    const i = this.queue.findIndex((j) => j.id === id);
    if (i >= 0) this.removeAt(i);
    if (this.running && this.running.id === id) this.running.stop = true;
  }

  /** Jobs waiting or running. */
  get size(): number {
    return this.queue.length + (this.running ? 1 : 0);
  }

  private removeAt(i: number): void {
    const [j] = this.queue.splice(i, 1);
    j.steps.return(undefined as never);
    j.cancelled();
  }

  private async pump(): Promise<void> {
    this.pumping = true;
    try {
      while (this.queue.length) {
        const job = this.queue.shift() as Job<unknown> & { stop?: boolean };
        this.running = job;
        await this.runOne(job);
        this.running = null;
      }
    } finally {
      this.pumping = false;
    }
  }

  private async runOne(job: Job<unknown> & { stop?: boolean }): Promise<void> {
    setAnalysisSink(job.progress ?? null);
    let state = analysisState();
    restoreAnalysisState(null);
    let slice = performance.now();
    try {
      for (;;) {
        restoreAnalysisState(state);
        let r: IteratorResult<void, unknown>;
        try {
          r = job.steps.next();
        } finally {
          state = analysisState();
          restoreAnalysisState(null);
        }
        if (r.done) {
          job.done(r.value);
          return;
        }
        if (performance.now() - slice >= this.sliceMs) {
          await this.turn();
          slice = performance.now();
          if (job.stop) {
            job.steps.return(undefined as never);
            job.cancelled();
            return;
          }
        }
      }
    } catch (err) {
      job.failed(err instanceof Error ? err : new Error(String(err)));
    }
  }
}
