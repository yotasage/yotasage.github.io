// The FFT tool's default setup and the record length it plans (U5c): kept apart from analyze.ts and record.ts so the
// page's store, link, settings and Setup sections reach them without the analysis engine, which the page loads only
// without a worker (lib/fft/worker/client.ts). analyze.ts and record.ts re-export them.

import { DEFAULT_WINDOW_PARAMS } from '../../dsp/windows';
import { FFT_N } from '../../dsp/limits';
import type { Conventions, Setup } from '../types';

/** The longest single FFT (DFT, CZT); Welch averages segments over longer records (O1d-1). */
export const MAX_FFT_N = FFT_N.max;

export const DEFAULT_CONVENTIONS: Conventions = {
  harmonicsCount: 10,
  snrExcludesHarmonics: true,
  thdNegativeDb: true,
  enobFsCorrection: true,
  // D9: the noise under DC, the tone and the harmonics is filled in from the unclaimed bins' mean.
  noiseBinCompensation: true,
  coherenceTol: 1e-3,
  refImpedanceOhm: 50,
  dcBinsOverride: null,
  signalBinsOverride: null,
};

export function createDefaultSetup(overrides?: Partial<Setup>): Setup {
  return {
    fs: 100e6,
    start: 0,
    n: 8192,
    window: 'auto',
    windowParams: { ...DEFAULT_WINDOW_PARAMS },
    estimator: 'dft',
    welchSegments: 4,
    welchOverlap: 0.5,
    welchDetrend: 'mean',
    cztF1: null,
    cztF2: null,
    cztPoints: 512,
    fullScale: 2.0,
    bits: 12,
    f0Hint: null,
    band: null,
    inputGain: 1,
    powerWatts: null,
    interleaveChannels: 1,
    twoToneMode: false,
    resampleMethod: 'cubic',
    resampleFs: null,
    conventions: { ...DEFAULT_CONVENTIONS },
    ...overrides,
  };
}

/** The phases' input: the record length the analysis will use (before the record is made). */
export function plannedLength(rows: number, setup: Setup): number {
  return Math.max(4, Math.min(rows - Math.max(0, Math.floor(setup.start)), setup.estimator === 'welch' ? rows : MAX_FFT_N, Math.floor(setup.n)));
}
