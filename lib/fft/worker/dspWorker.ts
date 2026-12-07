// Dedicated Web Worker for heavy FFT / Welch / Resampling computation.
import type { AnalysisResult, ParsedDataset, Setup, SignalDef } from '../types';
import { analyzeDataset } from '../metrics/analyze';

export interface WorkerAnalyzeRequest {
  id: number;
  kind: 'analyze';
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

export interface WorkerErrorResponse {
  id: number;
  ok: false;
  error: string;
}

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

self.onmessage = (ev: MessageEvent<WorkerAnalyzeRequest>) => {
  const msg = ev.data;
  if (!msg || msg.kind !== 'analyze') return;
  try {
    const dataset = holdDataset(msg.key, msg.dataset);
    if (!dataset) throw new Error('Dataset not held by the worker');
    const result = analyzeDataset(dataset, msg.signal, msg.setup);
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
