// Dedicated Web Worker for heavy FFT / Welch / Resampling computation.
import type { AnalysisResult, ParsedDataset, Setup, SignalDef } from '../types';
import { analyzeDataset } from '../metrics/analyze';
import { ackTaken, checkHandoffPayload, listenFftHandoff, SCAN_SLICE, scanColumnsSteps, type CheckedHandoff, type ColumnScan } from '../../waveforms/fftChannel';
import { takeHandoff } from '../../waveforms/handoffStore';
import { datasetFromHandoff } from '../data/handoff';
import { fitRecordTone, type RecordToneFit } from '../dsp/coherentRecord';
import { setAnalysisSink, type AnalysisCount } from '../dsp/progress';

export interface WorkerAnalyzeRequest {
  id: number;
  /** 'fitTone' (BL227): the tone frequency fitted over the record from Start (dsp/coherentRecord.ts). */
  kind: 'analyze' | 'fitTone';
  /** The dataset's key; `dataset` is sent the first time only (client.ts `useKey`). */
  key: number;
  dataset: ParsedDataset | null;
  signal: SignalDef;
  setup: Setup;
}

export interface WorkerAnalyzeResponse {
  id: number;
  ok: true;
  result: AnalysisResult;
}

export interface WorkerFitResponse {
  id: number;
  ok: true;
  fit: RecordToneFit;
}

/**
 * O3c: an analysis's share while it runs (dsp/progress.ts; posted at most every `PROGRESS_MS` and at the end of each
 * count), heard by the page while the worker computes (client.ts `onProgress`).
 */
export interface WorkerProgressMessage {
  id: number;
  progress: number;
  count?: AnalysisCount;
}
const PROGRESS_MS = 40;

export interface WorkerErrorResponse {
  id: number;
  ok: false;
  error: string;
}

/** The error of a request naming a dataset the worker no longer holds (client.ts then sends it again). */
export const NOT_HELD = 'Dataset not held by the worker';

/**
 * O1e: the plotter's sends are received here, not on the page: the structured clone of a 10 M-sample message (and of
 * the IndexedDB record) is undone on the thread that takes it, which on the page was a 63–82 ms task. `listen` starts
 * the tab's half of the protocol (lib/waveforms/fftChannel.ts) once, with the URL's stored send (`take`).
 */
export interface WorkerListenRequest {
  kind: 'listen';
  hello: boolean;
  take: string | null;
}

/**
 * What the worker tells the page about a send: reading (samples, every column; O3c: the trace's name and bytes), its
 * share while it is checked and kept (O3c), received (held under `key`, with the page's own copy), or refused.
 */
export type WorkerHandoffMessage =
  | { kind: 'handoff'; phase: 'reading'; samples: number; name?: string; bytes?: number }
  | { kind: 'handoff'; phase: 'progress'; done: number }
  | { kind: 'handoff'; phase: 'done'; key: number; p: CheckedHandoff; scans: ColumnScan[] }
  | { kind: 'handoff'; phase: 'bad' };

/** The datasets held, most recent last (the client's `WORKER_DATASETS`, 3). */
const HELD = 3;
const held = new Map<number, ParsedDataset>();

function holdDataset(key: number, ds: ParsedDataset | null): ParsedDataset | null {
  const have = held.get(key) ?? ds;
  held.delete(key);
  if (!have) return null;
  held.set(key, have);
  while (held.size > HELD) held.delete(held.keys().next().value as number);
  return have;
}

/** Received datasets are held under negative keys, so they never meet the page's own (client.ts). */
let recvKey = 0;
let listening = false;

function post(m: WorkerHandoffMessage, transfer: Transferable[] = []): void {
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, transfer);
}

/** A checked send: every column scanned, the dataset held, and a copy (made here) moved to the page. */
function receive(p: CheckedHandoff): void {
  const bytes = p.columns.reduce((s, c) => s + c.byteLength, 0);
  post({ kind: 'handoff', phase: 'reading', samples: p.samples.length * p.columns.length, name: p.sourceLabel, bytes });
  // O3c: the scan's share by its slices (to 85 %), then the copy for the page.
  const slices = p.columns.reduce((s, c) => s + Math.ceil(c.length / SCAN_SLICE), 0) || 1;
  const g = scanColumnsSteps(p);
  let r = g.next();
  let k = 0;
  let at = performance.now();
  while (!r.done) {
    k++;
    const now = performance.now();
    if (now - at >= PROGRESS_MS) {
      at = now;
      post({ kind: 'handoff', phase: 'progress', done: Math.min(0.85, (0.85 * k) / slices) });
    }
    r = g.next();
  }
  const scans = r.value;
  if (!scans) return post({ kind: 'handoff', phase: 'bad' });
  post({ kind: 'handoff', phase: 'progress', done: 0.85 });
  const key = --recvKey;
  holdDataset(key, datasetFromHandoff(p, scans));
  const copies = scans.map((c) => ({ values: c.values.slice(), min: c.min, max: c.max }));
  const values = copies.map((c) => c.values);
  post({ kind: 'handoff', phase: 'done', key, p: { ...p, samples: values[0], columns: values }, scans: copies }, values.map((v) => v.buffer));
}

self.onmessage = (ev: MessageEvent<WorkerAnalyzeRequest | WorkerListenRequest>) => {
  const msg = ev.data;
  if (msg && msg.kind === 'listen') {
    if (listening) return;
    listening = true;
    const take = typeof msg.take === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(msg.take) ? msg.take : null;
    if (take) {
      void takeHandoff(take).then((raw) => {
        const p = raw ? checkHandoffPayload(raw) : null;
        if (!p) return;
        // O3c: the plotter that opened this tab ends its "Opening the FFT tool…".
        ackTaken(take);
        receive(p);
      });
    }
    listenFftHandoff(receive, { hello: !!msg.hello, seen: take });
    return;
  }
  if (!msg || (msg.kind !== 'analyze' && msg.kind !== 'fitTone')) return;
  try {
    const dataset = holdDataset(msg.key, msg.dataset);
    if (!dataset) throw new Error(NOT_HELD);
    if (msg.kind === 'fitTone') {
      const fitResp: WorkerFitResponse = { id: msg.id, ok: true, fit: fitRecordTone(dataset, msg.signal, msg.setup) };
      self.postMessage(fitResp);
      return;
    }
    // O3c: the share while it runs (throttled; a count's last step always goes).
    const id = msg.id;
    let last = -Infinity;
    setAnalysisSink((done: number, count?: AnalysisCount) => {
      const now = performance.now();
      if (now - last < PROGRESS_MS && !(count && count.n === count.of)) return;
      last = now;
      const m: WorkerProgressMessage = { id, progress: done, ...(count ? { count } : {}) };
      self.postMessage(m);
    });
    let result: AnalysisResult;
    try {
      result = analyzeDataset(dataset, msg.signal, msg.setup);
    } finally {
      setAnalysisSink(null);
    }
    const resp: WorkerAnalyzeResponse = { id: msg.id, ok: true, result };
    self.postMessage(resp);
  } catch (err) {
    const resp: WorkerErrorResponse = {
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Analysis failed',
    };
    self.postMessage(resp);
  }
};
