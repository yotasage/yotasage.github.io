// The FFT tool's tone fit over a whole record (BL227): the active signal of a dataset from the setup's Start to the end,
// fitted by fitToneFrequency at the setup's fs. Shared by the FFT worker and the page's fallback (worker/client.ts).

import type { ParsedDataset, Setup, SignalDef } from '../types';
import { buildSignalSamples } from '../data/parsers';
import { fitToneFrequency, type ToneFit, type ToneFitFailure } from './coherent';

export type RecordToneFit = (ToneFit | ToneFitFailure) & {
  /** Samples fitted (from Start to the end of the record). */
  samples: number;
  /** fs the fit used (Hz). */
  fs: number;
};

/** The samples the analysis uses before any resampling; the raw column when gain and offset cannot change the crossings. */
function recordSamples(dataset: ParsedDataset, signal: SignalDef): ArrayLike<number> {
  const col = dataset.data[signal.colA] ?? dataset.data[0];
  // A single column scaled by a finite non-zero gain plus an offset crosses its midpoint at the same times: no copy needed.
  if (signal.kind === 'single' && col && Number.isFinite(signal.gain) && signal.gain !== 0 && Number.isFinite(signal.offset)) {
    return col;
  }
  return buildSignalSamples(dataset, signal).samples;
}

/**
 * Fits the tone frequency over the record from setup.start to its end at setup.fs. A non-uniform time column is
 * resampled by the analysis before its FFT; the fit runs on the raw samples at setup.fs instead (one sample per 1/fs),
 * which is right for uniform grids and close for grids with small step spread; Start then counts raw samples.
 */
export function fitRecordTone(dataset: ParsedDataset, signal: SignalDef, setup: Setup): RecordToneFit {
  const samples = recordSamples(dataset, signal);
  const start = Math.max(0, Math.min(samples.length, Math.floor(setup.start)));
  const fit = fitToneFrequency(samples, setup.fs, { start });
  return { ...fit, samples: samples.length - start, fs: setup.fs };
}
