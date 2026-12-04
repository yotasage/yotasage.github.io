/**
 * Client-side module Web Worker for offloading heavy waveform parsing
 * (CSV/SPICE/VCD/WAV/NPY/JSON) and math expression evaluation off the main thread.
 */

import { WaveformLimitError, setReaderPrecision } from '../waveforms/limits';
import { parseNpzBufferAsync, parseNpyBuffer, parseWavBuffer, parseWaveformText } from '../waveforms/loaders';
import { parseSpiceRawBuffer } from '../waveforms/spiceRaw';
import { WaveformDataset } from '../waveforms/types';
import { parseVcdText } from '../waveforms/vcd';
import { CsvMappingConfig, parseDelimitedWithMapping } from './csvMapper';
import { evaluateWaveformExpression } from './math';
import { PlotDataset, datasetTransferables, fromWaveformDataset } from './data/dataset';
import type { PrecisionSetting } from './data/precision';

export type PlotterWorkerRequest =
  | {
      id: number;
      type: 'parseBuffer';
      filename: string;
      buffer: ArrayBuffer;
      runLabel?: string;
      /** The page's precision setting (the worker has no localStorage). */
      precision: PrecisionSetting;
    }
  | {
      id: number;
      type: 'parseText';
      filename: string;
      text: string;
      runLabel?: string;
      csvMapping?: CsvMappingConfig;
      precision: PrecisionSetting;
    }
  | {
      id: number;
      type: 'evalMath';
      expression: string;
      x: Float64Array;
      channels: Array<[string, Float64Array]>;
    };

export type PlotterWorkerResponse =
  | { id: number; ok: true; dataset?: PlotDataset; values?: Float64Array }
  | { id: number; ok: false; error: string; limit?: { code: string; params: Record<string, string> } };

/** Every distinct ArrayBuffer of a reply, so it is transferred rather than copied (F11). */
function buffersOf(dataset?: PlotDataset, values?: Float64Array): ArrayBuffer[] {
  const out = dataset ? datasetTransferables(dataset) : [];
  if (values && values.buffer instanceof ArrayBuffer && !out.includes(values.buffer)) out.push(values.buffer);
  return out;
}

function reply(res: PlotterWorkerResponse): void {
  const transfer = res.ok ? buffersOf(res.dataset, res.values) : [];
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(res, transfer);
}

self.onmessage = async (ev: MessageEvent<PlotterWorkerRequest>) => {
  const req = ev.data;
  try {
    if (req.type === 'parseBuffer') {
      setReaderPrecision(req.precision);
      const lower = req.filename.toLowerCase();
      let dataset: WaveformDataset;
      if (lower.endsWith('.raw')) {
        dataset = parseSpiceRawBuffer(req.buffer, req.filename, req.runLabel);
      } else if (lower.endsWith('.npy')) {
        dataset = parseNpyBuffer(req.buffer, req.filename, { runLabel: req.runLabel });
      } else if (lower.endsWith('.npz')) {
        dataset = await parseNpzBufferAsync(req.buffer, req.filename, { runLabel: req.runLabel });
      } else if (lower.endsWith('.wav')) {
        dataset = parseWavBuffer(req.buffer, req.filename, { runLabel: req.runLabel });
      } else {
        const text = new TextDecoder().decode(req.buffer);
        dataset = lower.endsWith('.vcd')
          ? parseVcdText(text, req.filename, req.runLabel)
          : parseWaveformText(text, req.filename, { runLabel: req.runLabel });
      }
      reply({ id: req.id, ok: true, dataset: fromWaveformDataset(dataset, { precision: req.precision, filename: req.filename, bytes: req.buffer.byteLength }) });
      return;
    }

    if (req.type === 'parseText') {
      setReaderPrecision(req.precision);
      const dataset = req.csvMapping
        ? parseDelimitedWithMapping(req.text, req.filename, req.csvMapping)
        : parseWaveformText(req.text, req.filename, { runLabel: req.runLabel });
      reply({ id: req.id, ok: true, dataset: fromWaveformDataset(dataset, { precision: req.precision, filename: req.filename }) });
      return;
    }

    if (req.type === 'evalMath') {
      const chMap = new Map<string, Float64Array>(req.channels);
      const values = evaluateWaveformExpression(req.expression, { x: req.x, channels: chMap });
      reply({ id: req.id, ok: true, values });
      return;
    }
  } catch (err) {
    const res: PlotterWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker processing failed.',
      limit: err instanceof WaveformLimitError ? { code: err.code, params: err.params } : undefined,
    };
    self.postMessage(res);
  }
};
