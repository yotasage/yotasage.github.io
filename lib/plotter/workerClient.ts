/**
 * Main-thread client wrapper for the Plotter Web Worker with seamless
 * synchronous fallback for SSR / Node unit tests / restricted environments.
 */

import { limitErrorFrom, setReaderPrecision } from '../waveforms/limits';
import { parseWaveformFile, parseWaveformText } from '../waveforms/loaders';
import { WaveformDataset } from '../waveforms/types';
import { PlotDataset, fromWaveformDataset } from './data/dataset';
import { PrecisionSetting, getPrecisionSetting } from './data/precision';
import { CsvMappingConfig, parseDelimitedWithMapping } from './csvMapper';
import { evaluateWaveformExpression } from './math';
import type { PlotterWorkerRequest, PlotterWorkerResponse } from './worker';

let workerInstance: Worker | null = null;
let workerFailed = false;
let reqSeq = 1;

const pending = new Map<
  number,
  { resolve: (res: PlotterWorkerResponse) => void; reject: (err: Error) => void }
>();

function getWorker(): Worker | null {
  if (workerFailed || typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (workerInstance) return workerInstance;
  try {
    // @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<PlotterWorkerResponse>) => {
      const entry = pending.get(ev.data.id);
      if (!entry) return;
      pending.delete(ev.data.id);
      entry.resolve(ev.data);
    };
    w.onerror = () => {
      workerFailed = true;
      workerInstance?.terminate();
      workerInstance = null;
      for (const [, entry] of pending) {
        entry.reject(new Error('Worker failed'));
      }
      pending.clear();
    };
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

function callWorker(req: PlotterWorkerRequest, transfer?: Transferable[]): Promise<PlotterWorkerResponse> {
  const w = getWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  return new Promise((resolve, reject) => {
    pending.set(req.id, { resolve, reject });
    if (transfer && transfer.length > 0) {
      w.postMessage(req, transfer);
    } else {
      w.postMessage(req);
    }
  });
}

/** Reads on the main thread with the reader precision set for this read only (the readers' byte cap follows it). */
async function onMainThread(precision: PrecisionSetting, read: () => WaveformDataset | Promise<WaveformDataset>): Promise<WaveformDataset> {
  const before = setReaderPrecision(precision);
  try {
    return await read();
  } finally {
    setReaderPrecision(before);
  }
}

function convert(ds: WaveformDataset, precision: PrecisionSetting, filename: string, bytes?: number): PlotDataset {
  return fromWaveformDataset(ds, { precision, filename, bytes });
}

/** Parse an uploaded File off the main thread when large (> 64 kB), with main-thread fallback. */
export async function parseWaveformFileAsync(
  file: File,
  runLabel?: string,
  precision: PrecisionSetting = getPrecisionSetting()
): Promise<PlotDataset> {
  const onMain = async () => convert(await onMainThread(precision, () => parseWaveformFile(file, { runLabel })), precision, file.name, file.size);
  if (file.size < 65_536) return onMain();
  try {
    const buf = await file.arrayBuffer();
    const res = await callWorker(
      { id: reqSeq++, type: 'parseBuffer', filename: file.name, buffer: buf, runLabel, precision },
      [buf]
    );
    if (res.ok === false) throw limitErrorFrom(res.limit) ?? new Error(res.error);
    if (res.dataset) return res.dataset;
    throw new Error('Empty worker dataset.');
  } catch (err) {
    // Only fallback if worker failed to spawn/communicate; propagate actual parse errors
    if (workerFailed) return onMain();
    throw err;
  }
}

/** Parse pasted text or custom-mapped CSV off the main thread when large. */
export async function parseWaveformTextAsync(
  text: string,
  filename: string,
  opts?: { runLabel?: string; csvMapping?: CsvMappingConfig; precision?: PrecisionSetting }
): Promise<PlotDataset> {
  const precision = opts?.precision ?? getPrecisionSetting();
  const onMain = async () =>
    convert(
      await onMainThread(precision, () =>
        opts?.csvMapping ? parseDelimitedWithMapping(text, filename, opts.csvMapping) : parseWaveformText(text, filename, { runLabel: opts?.runLabel })
      ),
      precision,
      filename
    );
  if (text.length < 65_536) return onMain();
  try {
    const res = await callWorker({
      id: reqSeq++,
      type: 'parseText',
      filename,
      text,
      runLabel: opts?.runLabel,
      csvMapping: opts?.csvMapping,
      precision,
    });
    if (res.ok === false) throw limitErrorFrom(res.limit) ?? new Error(res.error);
    if (res.dataset) return res.dataset;
    throw new Error('Empty worker dataset.');
  } catch (err) {
    if (workerFailed) return onMain();
    throw err;
  }
}

/** Evaluate a waveform math expression off-thread for large arrays (> 25k samples). */
export async function evaluateExpressionAsync(
  expression: string,
  x: Float64Array,
  channels: Map<string, Float64Array>
): Promise<Float64Array> {
  if (x.length < 25_000) {
    return evaluateWaveformExpression(expression, { x, channels });
  }
  try {
    const res = await callWorker({
      id: reqSeq++,
      type: 'evalMath',
      expression,
      x,
      channels: Array.from(channels.entries()),
    });
    if (res.ok === false) throw new Error(res.error);
    if (res.values) return res.values;
    throw new Error('Empty math result.');
  } catch (err) {
    if (workerFailed) {
      return evaluateWaveformExpression(expression, { x, channels });
    }
    throw err;
  }
}
