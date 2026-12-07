// Typed Web Worker client for FFT analysis with transparent main-thread fallback.

import type { AnalysisResult, ParsedDataset, Setup, SignalDef } from '../types';
import { analyzeDataset } from '../metrics/analyze';
import { fitRecordTone, type RecordToneFit } from '../dsp/coherentRecord';
import type {
  WorkerAnalyzeRequest,
  WorkerAnalyzeResponse,
  WorkerErrorResponse,
  WorkerFitResponse,
  WorkerHandoffMessage,
  WorkerListenRequest,
  WorkerProgressMessage,
} from './dspWorker';
import type { AnalysisCount } from '../dsp/progress';

/** O3c: an analysis's share while it runs in the worker (dsp/progress.ts), with what was counted. */
export type AnalysisProgress = (done: number, count?: AnalysisCount) => void;
import type { CheckedHandoff, ColumnScan } from '../../waveforms/fftChannel';

/** dspWorker.ts's `NOT_HELD` (not imported, so the page does not load the worker's modules). */
const NOT_HELD = 'Dataset not held by the worker';

let workerInstance: Worker | null = null;
let workerFailed = false;
let reqSeq = 0;

/**
 * Datasets the worker holds (O1d-1): each is posted (cloned) once and later requests name it by key, so a 10 M-sample
 * record is not copied again for every change of the setup. The worker keeps the same `WORKER_DATASETS` most recent
 * keys in the same order (messages arrive in order), so this list says what it has.
 */
export const WORKER_DATASETS = 3;
const datasetKeys = new WeakMap<ParsedDataset, number>();
let keySeq = 0;
let held: number[] = [];

/** Marks `key` used; true when the worker already holds it. Mirrors `holdDataset` in dspWorker.ts. */
function useKey(key: number): boolean {
  const i = held.indexOf(key);
  if (i >= 0) held.splice(i, 1);
  held.push(key);
  if (held.length > WORKER_DATASETS) held = held.slice(held.length - WORKER_DATASETS);
  return i >= 0;
}

const pending = new Map<
  number,
  { resolve: (res: unknown) => void; reject: (err: Error) => void; retry?: () => void; onProgress?: AnalysisProgress }
>();

/** The page's half of the sends the worker receives (O1e, dspWorker.ts `listen`). */
export interface HandoffReceiver {
  /** O3c: with the trace's name and bytes. */
  reading(samples: number, name?: string, bytes?: number): void;
  /** O3c: the share of the check and copy done. */
  progress(done: number): void;
  done(p: CheckedHandoff, scans: ColumnScan[], key: number): void;
  bad(): void;
}
let receiver: HandoffReceiver | null = null;

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || workerFailed) {
    return null;
  }
  if (workerInstance) return workerInstance;
  try {
    // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
    const w = new Worker(new URL('./dspWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<WorkerAnalyzeResponse | WorkerFitResponse | WorkerErrorResponse | WorkerHandoffMessage | WorkerProgressMessage>) => {
      const msg = ev.data;
      if ('progress' in msg) {
        pending.get(msg.id)?.onProgress?.(msg.progress, msg.count);
        return;
      }
      if ('kind' in msg) {
        if (!receiver) return;
        if (msg.phase === 'reading') receiver.reading(msg.samples, msg.name, msg.bytes);
        else if (msg.phase === 'progress') receiver.progress(msg.done);
        else if (msg.phase === 'done') receiver.done(msg.p, msg.scans, msg.key);
        else receiver.bad();
        return;
      }
      const entry = pending.get(msg.id);
      if (!entry) return;
      if (msg.ok !== true && msg.error === NOT_HELD && entry.retry) {
        // The worker dropped the dataset (its order of use differed from this mirror's): send it once more.
        const retry = entry.retry;
        entry.retry = undefined;
        retry();
        return;
      }
      pending.delete(msg.id);
      if (msg.ok === true) {
        entry.resolve('fit' in msg ? msg.fit : msg.result);
      } else {
        entry.reject(new Error((msg as WorkerErrorResponse).error));
      }
    };
    w.onerror = () => {
      workerFailed = true;
      for (const [, entry] of pending) {
        entry.reject(new Error('FFT worker crashed; falling back to main thread'));
      }
      pending.clear();
      workerInstance = null;
      held = [];
    };
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

/**
 * Sends `kind` for `dataset` to the worker, naming the dataset by key when the worker holds it (sent again once when
 * it no longer does); `local` runs it on this thread when there is no worker or the message cannot be posted.
 */
function askWorker<T>(
  kind: WorkerAnalyzeRequest['kind'],
  dataset: ParsedDataset,
  signal: SignalDef,
  setup: Setup,
  local: () => T,
  onProgress?: AnalysisProgress,
): Promise<T> {
  const w = getWorker();
  if (!w) return Promise.resolve().then(local);
  const id = ++reqSeq;
  return new Promise<T>((resolve, reject) => {
    let key = datasetKeys.get(dataset);
    if (key === undefined) {
      key = ++keySeq;
      datasetKeys.set(dataset, key);
    }
    const has = useKey(key);
    const req: WorkerAnalyzeRequest = { id, kind, key, dataset: has ? null : dataset, signal, setup };
    const k0 = key;
    pending.set(id, {
      resolve: resolve as (res: unknown) => void,
      reject,
      onProgress,
      retry: has
        ? () => {
            useKey(k0);
            w.postMessage({ ...req, dataset });
          }
        : undefined,
    });
    try {
      w.postMessage(req);
    } catch {
      pending.delete(id);
      const k = key;
      held = held.filter((h) => h !== k);
      try {
        resolve(local());
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    }
  });
}

/**
 * Run FFT analysis on the dedicated Web Worker for larger records, or directly on main thread. O3c: `onProgress` hears
 * the worker's share while it runs (the page's own short analyses report nothing).
 */
export async function runAnalysisAsync(
  dataset: ParsedDataset,
  signal: SignalDef,
  setup: Setup,
  onProgress?: AnalysisProgress,
): Promise<AnalysisResult> {
  // Small records (< 8192) finish in < 3 ms synchronously without postMessage clone overhead
  if (setup.n < 8192 || typeof window === 'undefined') {
    return analyzeDataset(dataset, signal, setup);
  }
  return askWorker('analyze', dataset, signal, setup, () => analyzeDataset(dataset, signal, setup), onProgress);
}

/** Records up to this many samples from Start are fitted on the page (about 2 ms), longer ones in the worker. */
const FIT_LOCAL = 1 << 17;

/**
 * The tone frequency fitted over the record from setup.start to its end (BL227, the "Coherent setup…" dialog): in the
 * worker for long records (about 70 ms per 10 M samples), on the page for short ones or without a worker.
 */
export async function fitToneAsync(dataset: ParsedDataset, signal: SignalDef, setup: Setup): Promise<RecordToneFit> {
  if (dataset.rows - setup.start <= FIT_LOCAL || typeof window === 'undefined') {
    return fitRecordTone(dataset, signal, setup);
  }
  return askWorker('fitTone', dataset, signal, setup, () => fitRecordTone(dataset, signal, setup));
}

/**
 * Receives the plotter's sends in the worker (O1e): the structured clone of a large send is undone there, not on the
 * page, and the worker keeps the dataset under its own key while the page gets a copy moved to it (`receiver.done`).
 * `take`: the URL's stored send. False without a worker (the page then listens itself).
 */
export function listenInWorker(r: HandoffReceiver, hello: boolean, take: string | null): boolean {
  const w = getWorker();
  if (!w) return false;
  receiver = r;
  const req: WorkerListenRequest = { kind: 'listen', hello, take };
  try {
    w.postMessage(req);
  } catch {
    return false;
  }
  return true;
}

/** A dataset the worker already holds under `key` (one it received): requests then name it only. */
export function adoptDataset(ds: ParsedDataset, key: number): void {
  datasetKeys.set(ds, key);
  useKey(key);
}

export function terminateFftWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  held = [];
  pending.clear();
}
