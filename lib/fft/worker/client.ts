/**
 * The page's side of the FFT analysis worker (P1a, D13; architecture.md §4, protocol.ts). Datasets go to the worker's
 * store once: large ones with their arrays transferred (the page then keeps only the metadata; B-MEM), small ones
 * copied (the page keeps its own, so it can run them itself). Each analysis is a job of a panel ('main', a Compare
 * entry…): a newer one of the same panel cancels the older at its next slice, and the older promise ends with
 * `AnalysisCancelled`. With a worker every analysis runs there (P1b: the page's first run of the analysis code is a
 * 60–80 ms long task); without one, the cost model (analysisPlan.ts, E35) puts those under `PAGE_NS` on the page at once
 * and the rest in slices. Results arrive with one power array
 * (E33) and make every unit on request (`spectrumFromWire`). When the worker dies, its pending jobs whose data the
 * page still has run on the page, and the page is told about the others (`onWorkerLost`, E37).
 */

import type { AnalysisResult, ParsedDataset, Setup, SignalDef, SpectrumScale, YAxisUnit } from '../types';
import { analysisCostNs } from '../metrics/analysisPlan';
import { fitRecordTone, type RecordToneFit } from '../dsp/coherentRecord';
import { drain, type AnalysisCount } from '../dsp/progress';
import { spectrumFromWire } from '../dsp/spectrum';
import { FftCore, JobQueue, messageTurn, seriesKey, seriesOf, seriesView } from './core';
import type { AnalysisResultWire, BandPowerData, HandoffReply, PlotHint, QueryData, Reply, Request, SeriesData, SeriesView } from './protocol';
import type { CheckedHandoff } from '../../waveforms/fftChannel';
import { openUnit, type OpenUnit, type ReadFix, type ReadProblem, type ReadWatch } from '../data/open';

/** O3c: an analysis's share while it runs, with what was counted. */
export type AnalysisProgress = (done: number, count?: AnalysisCount) => void;

/** Analyses the cost model puts under this (ns) run on the page at once (E35: by the work, not N). */
export const PAGE_NS = 6e6;
/** Datasets of at least this many bytes are moved to the worker (transferred); smaller ones are copied. */
export const TRANSFER_BYTES = 4 << 20;
/** Records up to this many samples from Start are fitted on the page (about 2 ms). */
const FIT_LOCAL = 1 << 17;

/** The end of an analysis that a newer one of its panel (or a cancel) replaced. */
export class AnalysisCancelled extends Error {
  constructor() {
    super('Analysis replaced by a newer one');
    this.name = 'AnalysisCancelled';
  }
}

/** The end of a job whose worker died with the only copy of its data (E37). */
export class WorkerLost extends Error {
  constructor() {
    super('The analysis worker stopped; open the file again to analyse it');
    this.name = 'WorkerLost';
  }
}

/** The page's half of the plotter's sends that the worker receives (O1e). */
export interface HandoffReceiver {
  reading(samples: number, name?: string, bytes?: number): void;
  progress(done: number): void;
  /** Received: the send's note fields, the dataset's metadata (its samples stay in the worker) and its key. */
  done(p: CheckedHandoff, ds: ParsedDataset, key: number): void;
  bad(): void;
  /** E37: the worker died; the page listens itself from now on. */
  lost?(): void;
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  progress?: AnalysisProgress;
  panel?: string;
  /** Runs the job on the page instead (E37), or null when the page has not got its data. */
  onPage: (() => Promise<unknown>) | null;
}

let worker: Worker | null = null;
let workerFailed = false;
let seq = 0;
const pending = new Map<number, Pending>();
/** The running job of each panel. */
const panelJob = new Map<string, number>();
/** Where each panel's last result is (its series and queries are asked there). */
const panelAt = new Map<string, 'page' | 'worker'>();
const keys = new WeakMap<ParsedDataset, number>();
let keySeq = 0;
/** Datasets whose arrays were moved to the worker: only the worker can analyse them. */
const movedAway = new WeakSet<ParsedDataset>();
/** Keys the worker holds. */
const inWorker = new Set<number>();
let receiver: HandoffReceiver | null = null;
let receiving = false;
const lostListeners = new Set<(lostData: boolean) => void>();

/** P1b: each panel's last result, and the reduced series known for each result (the worker's, or made here). */
const latest = new Map<string, AnalysisResult>();
const seriesKnown = new WeakMap<AnalysisResult, Map<string, SeriesData>>();

function keepSeries(r: AnalysisResult, key: string, s: SeriesData): SeriesData {
  let m = seriesKnown.get(r);
  if (!m) seriesKnown.set(r, (m = new Map()));
  if (m.size >= 8) m.delete(m.keys().next().value as string);
  m.set(key, s);
  return s;
}

/** P1b: files being read in the worker, by request number. */
interface Reading {
  resolve: (ds: ParsedDataset) => void;
  reject: (e: Error) => void;
  watch?: ReadWatch;
  key: number;
  /** Reads it on the page instead (the worker stopped). */
  onPage: () => Promise<ParsedDataset>;
}
const reads = new Map<number, Reading>();

/** A read that failed in the worker: its problem as the page shows it (`readProblem` there). */
export class ReadFailed extends Error {
  readonly problem: ReadProblem;
  constructor(problem: ReadProblem) {
    super(problem.params.detail ?? problem.key);
    this.name = 'ReadFailed';
    this.problem = problem;
  }
}

const pageCore = new FftCore();
const pageHeld = new Set<number>();
let pageJobs: JobQueue | null = null;

function keyOf(ds: ParsedDataset): number {
  let key = keys.get(ds);
  if (key === undefined) {
    key = ++keySeq;
    keys.set(ds, key);
  }
  return key;
}

function onPageCore(ds: ParsedDataset): number {
  const key = keyOf(ds);
  if (!pageHeld.has(key)) {
    pageCore.hold(key, ds, false);
    pageHeld.add(key);
  }
  return key;
}

function hydrate(w: AnalysisResultWire): AnalysisResult {
  return { ...w, spectrum: spectrumFromWire(w.spectrum) } as AnalysisResult;
}

function send(w: Worker, m: Request, transfer: Transferable[] = []): void {
  w.postMessage(m, transfer);
}

function settle(id: number): Pending | undefined {
  const p = pending.get(id);
  if (!p) return undefined;
  pending.delete(id);
  if (p.panel !== undefined && panelJob.get(p.panel) === id) panelJob.delete(p.panel);
  return p;
}

function onReply(m: Reply | HandoffReply): void {
  switch (m.t) {
    case 'progress':
      pending.get(m.job)?.progress?.(m.done, m.count);
      return;
    case 'result': {
      const p = settle(m.job);
      if (!p) return;
      const r = hydrate(m.result);
      if (p.panel !== undefined) {
        panelAt.set(p.panel, 'worker');
        latest.set(p.panel, r);
      }
      if (m.series) {
        const { key, ...data } = m.series;
        keepSeries(r, key, data);
      }
      p.resolve(r);
      return;
    }
    case 'fitted':
      settle(m.job)?.resolve(m.fit);
      return;
    case 'cancelled':
      performance.mark?.('fft-cancel-done');
      settle(m.job)?.reject(new AnalysisCancelled());
      return;
    case 'error': {
      const id = m.job ?? m.req;
      if (id !== undefined) settle(id)?.reject(new Error(m.error));
      return;
    }
    case 'series':
    case 'query':
    case 'bandPower': {
      const { t: _t, req, ...data } = m;
      settle(req)?.resolve(data);
      return;
    }
    case 'read': {
      const r = reads.get(m.req);
      if (!r) return;
      if (m.phase === 'progress') {
        r.watch?.onBytes?.(m.bytes, m.total);
        if (r.watch?.signal?.aborted && worker) send(worker, { t: 'cancelRead', req: m.req });
        return;
      }
      reads.delete(m.req);
      if (m.phase === 'failed') return r.reject(new ReadFailed(m.problem));
      keys.set(m.ds, r.key);
      inWorker.add(r.key);
      if (!m.full) movedAway.add(m.ds);
      r.resolve(m.ds);
      return;
    }
    case 'handoff':
      if (!receiver) return;
      if (m.phase === 'reading') {
        receiving = true;
        receiver.reading(m.samples, m.name, m.bytes);
      } else if (m.phase === 'progress') receiver.progress(m.done);
      else if (m.phase === 'done') {
        receiving = false;
        inWorker.add(m.key);
        receiver.done(m.p, m.meta, m.key);
      } else {
        receiving = false;
        receiver.bad();
      }
  }
}

/** E37: the worker died. Jobs whose data the page has run here; the others end with `WorkerLost`; the page is told. */
function workerDied(): void {
  workerFailed = true;
  worker = null;
  inWorker.clear();
  let lostData = false;
  const list = [...pending.entries()];
  pending.clear();
  panelJob.clear();
  for (const [, p] of list) {
    if (p.onPage) p.onPage().then(p.resolve, p.reject);
    else {
      lostData = true;
      p.reject(new WorkerLost());
    }
  }
  const reading = [...reads.values()];
  reads.clear();
  for (const r of reading) r.onPage().then(r.resolve, r.reject);
  if (receiving && receiver) receiver.bad();
  receiving = false;
  receiver?.lost?.();
  for (const fn of lostListeners) fn(lostData);
}

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || workerFailed) return null;
  if (worker) return worker;
  try {
    // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
    const w = new Worker(new URL('./dspWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<Reply | HandoffReply>) => onReply(ev.data);
    w.onerror = () => workerDied();
    worker = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

/** The worker holds `ds` (posted once: transferred when large, D13). */
function ensureHeld(w: Worker, ds: ParsedDataset): number {
  const key = keyOf(ds);
  if (inWorker.has(key)) return key;
  const bytes = ds.rows * ds.data.length * 8;
  const move = bytes >= TRANSFER_BYTES && !movedAway.has(ds);
  const buffers = move ? [...new Set(ds.data.map((d) => d.buffer as ArrayBuffer))] : [];
  send(w, { t: 'open', key, ds }, buffers);
  inWorker.add(key);
  if (move) movedAway.add(ds);
  return key;
}

/** Ends the running job of `panel` (its promise with `AnalysisCancelled`); the worker stops it at its next slice. */
function supersede(panel: string): void {
  const old = panelJob.get(panel);
  if (old === undefined) return;
  const p = settle(old);
  p?.reject(new AnalysisCancelled());
  // The harness's B-CANCEL: from this mark to `fft-cancel-done` (the worker's word that the old job stopped).
  performance.mark?.('fft-cancel-asked');
  if (worker) send(worker, { t: 'cancel', job: old });
  else pageJobs?.cancel(old);
}

function costOf(ds: ParsedDataset, setup: Setup): number {
  return analysisCostNs({
    rows: ds.rows,
    resample: false,
    n: Math.max(4, Math.min(ds.rows, Math.floor(setup.n))),
    estimator: setup.estimator,
    probe: setup.window === 'auto',
    welchSegments: setup.welchSegments,
    welchOverlap: setup.welchOverlap,
    cztPoints: setup.cztPoints,
    twoTone: setup.twoToneMode,
    interleave: setup.interleaveChannels > 1,
  });
}

/** The analysis on the page: at once when small, else in slices (no worker). */
function analyseOnPage(ds: ParsedDataset, signal: SignalDef, setup: Setup, panel: string, onProgress?: AnalysisProgress, small = true): Promise<AnalysisResult> {
  const key = onPageCore(ds);
  if (small) {
    return Promise.resolve().then(() => {
      const r = drain(pageCore.analyse(key, panel, signal, setup));
      panelAt.set(panel, 'page');
      latest.set(panel, r);
      return r;
    });
  }
  pageJobs ??= new JobQueue(messageTurn());
  const job = ++seq;
  return new Promise<AnalysisResult>((resolve, reject) => {
    pending.set(job, { resolve: resolve as (v: unknown) => void, reject, panel, onPage: null, progress: onProgress });
    panelJob.set(panel, job);
    (pageJobs as JobQueue).submit({
      id: job,
      panel,
      steps: pageCore.analyse(key, panel, signal, setup),
      progress: onProgress,
      done: (r) => {
        panelAt.set(panel, 'page');
        latest.set(panel, r);
        settle(job)?.resolve(r);
      },
      failed: (e) => settle(job)?.reject(e),
      cancelled: () => settle(job)?.reject(new AnalysisCancelled()),
    });
  });
}

/**
 * The analysis of `setup` on `dataset` for `panel` (one running per panel). O3c: `onProgress` hears its share while
 * it runs in the worker (or in slices on the page). P1b: with `plot`, the worker posts the whole spectrum's reduced
 * series for that plot with the result (`seriesNow` then has it). P1b: with a worker every analysis runs there, small
 * ones too: the page's first analysis of the session costs it 60–80 ms (the analysis code loaded and compiled cold), a
 * long task the cost model cannot see (P31, B-COMPARE); the page runs them only without a worker.
 */
export function runAnalysisAsync(dataset: ParsedDataset, signal: SignalDef, setup: Setup, onProgress?: AnalysisProgress, panel = 'main', plot?: PlotHint): Promise<AnalysisResult> {
  supersede(panel);
  const local = !movedAway.has(dataset);
  const w = getWorker();
  if (!w) {
    if (!local) return Promise.reject(new WorkerLost());
    return analyseOnPage(dataset, signal, setup, panel, onProgress, costOf(dataset, setup) <= PAGE_NS || typeof window === 'undefined');
  }
  const job = ++seq;
  return new Promise<AnalysisResult>((resolve, reject) => {
    const onPage = local ? () => analyseOnPage(dataset, signal, setup, panel, onProgress, false) : null;
    try {
      const key = ensureHeld(w, dataset);
      pending.set(job, { resolve: resolve as (v: unknown) => void, reject, progress: onProgress, panel, onPage });
      panelJob.set(panel, job);
      send(w, plot ? { t: 'analyse', job, panel, key, signal, setup, plot } : { t: 'analyse', job, panel, key, signal, setup });
    } catch (err) {
      settle(job);
      if (onPage) onPage().then(resolve, reject);
      else reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/**
 * P1b: reads a file (or pair) in the worker, which keeps the dataset (B-LONG: no reader or column scan on the page).
 * Resolves with the dataset: with its columns when small (the page keeps a copy), else its metadata only (D13). A
 * failed read rejects with `ReadFailed`; `watch.signal` is passed on at the next progress. Without a worker it reads
 * on the page, and when the worker stops during the read it reads again there.
 */
export function readFileAsync(unit: OpenUnit, id: string, watch?: ReadWatch, fix: ReadFix = {}): Promise<ParsedDataset> {
  const w = getWorker();
  const onPage = () => openUnit(unit, id, watch, fix);
  if (!w) return onPage();
  const req = ++seq;
  const key = ++keySeq;
  return new Promise<ParsedDataset>((resolve, reject) => {
    reads.set(req, { resolve, reject, watch, key, onPage });
    try {
      send(w, { t: 'read', req, key, id, name: unit.file.name, file: unit.file, companion: unit.companion ?? null, fix });
    } catch {
      reads.delete(req);
      onPage().then(resolve, reject);
    }
  });
}

/** Cancels `panel`'s running analysis (its promise ends with `AnalysisCancelled`). */
export function cancelAnalysis(panel: string): void {
  supersede(panel);
}

/**
 * The tone frequency fitted over the record from setup.start to its end (BL227, the "Coherent setup…" dialog): in the
 * worker for long records (about 70 ms per 10 M samples), on the page for short ones or without a worker.
 */
export function fitToneAsync(dataset: ParsedDataset, signal: SignalDef, setup: Setup): Promise<RecordToneFit> {
  const local = !movedAway.has(dataset);
  const w = getWorker();
  if (local && (!w || dataset.rows - setup.start <= FIT_LOCAL)) return Promise.resolve().then(() => fitRecordTone(dataset, signal, setup));
  if (!w) return Promise.reject(new WorkerLost());
  const job = ++seq;
  return new Promise<RecordToneFit>((resolve, reject) => {
    const key = ensureHeld(w, dataset);
    pending.set(job, { resolve: resolve as (v: unknown) => void, reject, onPage: local ? async () => fitRecordTone(dataset, signal, setup) : null });
    send(w, { t: 'fit', job, key, signal, setup });
  });
}

function ask<T>(panel: string, m: (req: number) => Request, here: () => T | null): Promise<T> {
  const w = panelAt.get(panel) === 'worker' ? getWorker() : null;
  if (!w) {
    const v = here();
    return v ? Promise.resolve(v) : Promise.reject(new Error('No result for this panel yet'));
  }
  const req = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(req, { resolve: resolve as (v: unknown) => void, reject, onPage: null });
    send(w, m(req));
  });
}

/** `panel`'s spectrum reduced to `columns` pixel columns over `view` (peak-preserving; cached per view where it is). */
export function seriesAsync(panel: string, unit: YAxisUnit, scale: SpectrumScale, view: SeriesView, columns: number): Promise<SeriesData> {
  return ask(panel, (req) => ({ t: 'series', req, panel, unit, scale, view, columns }), () => pageCore.series(panel, unit, scale, view, columns));
}

/**
 * P1b: the reduced series of `result` (`panel`'s) over its whole spectrum for a plot, when it is at hand: the one the
 * worker posted with the result or sent since, or, for a result the worker does not hold (it ran on the page, a newer
 * one replaced it, or the worker stopped), made here from the result's power. Null when the worker has to be asked
 * (`seriesFor`) or the spectrum has no view.
 */
export function seriesNow(panel: string, result: AnalysisResult, unit: YAxisUnit, scale: SpectrumScale, log: boolean, columns: number): SeriesData | null {
  const view = seriesView(result, log);
  if (!view) return null;
  const key = seriesKey(unit, scale, view, columns);
  const hit = seriesKnown.get(result)?.get(key);
  if (hit) return hit;
  if (panelAt.get(panel) === 'worker' && latest.get(panel) === result && worker) return null;
  return keepSeries(result, key, seriesOf(result, unit, scale, view, columns));
}

/** `seriesNow`, asking the worker when it holds the result (made here when it cannot answer). */
export function seriesFor(panel: string, result: AnalysisResult, unit: YAxisUnit, scale: SpectrumScale, log: boolean, columns: number): Promise<SeriesData | null> {
  const now = seriesNow(panel, result, unit, scale, log, columns);
  const view = seriesView(result, log);
  if (now || !view) return Promise.resolve(now);
  const key = seriesKey(unit, scale, view, columns);
  const here = () => keepSeries(result, key, seriesOf(result, unit, scale, view, columns));
  return seriesAsync(panel, unit, scale, view, columns).then(
    (s) => (latest.get(panel) === result ? keepSeries(result, key, s) : here()),
    here,
  );
}

/** The exact bin at `f` and, with a view, the peak of its pixel column (hover, cursors). */
export function queryAsync(panel: string, f: number, unit: YAxisUnit, scale: SpectrumScale, view: SeriesView | null, columns: number): Promise<QueryData> {
  return ask(panel, (req) => ({ t: 'query', req, panel, f, unit, scale, view, columns }), () => pageCore.query(panel, f, unit, scale, view, columns));
}

/** The power of `panel`'s spectrum between f1 and f2. */
export function bandPowerAsync(panel: string, f1: number, f2: number): Promise<BandPowerData> {
  return ask(panel, (req) => ({ t: 'bandPower', req, panel, f1, f2 }), () => pageCore.bandPower(panel, f1, f2));
}

/**
 * Receives the plotter's sends in the worker (O1e): the send is checked and held there, and the page gets its metadata
 * (`receiver.done`). `take`: the URL's stored send. False without a worker (the page then listens itself).
 */
export function listenInWorker(r: HandoffReceiver, hello: boolean, take: string | null): boolean {
  const w = getWorker();
  if (!w) return false;
  receiver = r;
  try {
    send(w, { t: 'receive', hello, take });
  } catch {
    return false;
  }
  return true;
}

/** A dataset the worker already holds under `key` (one it received): requests name it only. */
export function adoptDataset(ds: ParsedDataset, key: number): void {
  keys.set(ds, key);
  inWorker.add(key);
  movedAway.add(ds);
}

/** The page no longer lists `ds`: the worker and the page core let it go. */
export function dropDataset(ds: ParsedDataset): void {
  const key = keys.get(ds);
  if (key === undefined) return;
  if (worker && inWorker.has(key)) send(worker, { t: 'drop', key });
  inWorker.delete(key);
  if (pageHeld.delete(key)) pageCore.drop(key);
  keys.delete(ds);
}

/** E37: `fn(lostData)` when the worker dies (`lostData`: some datasets were only in the worker). Returns the unsubscribe. */
export function onWorkerLost(fn: (lostData: boolean) => void): () => void {
  lostListeners.add(fn);
  return () => lostListeners.delete(fn);
}

/** Whether `ds`'s samples are only in the worker (the page cannot analyse it itself). */
export function heldOnlyByWorker(ds: ParsedDataset): boolean {
  return movedAway.has(ds);
}

export function terminateFftWorker(): void {
  worker?.terminate();
  worker = null;
  inWorker.clear();
  pending.clear();
  panelJob.clear();
}
