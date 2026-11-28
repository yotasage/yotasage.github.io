// Curated engineering stimulus presets and default initial configuration.

import { buildMultitoneComb } from './generate';
import type {
  BitStreamOptions,
  CsvExportOptions,
  NpyExportOptions,
  SpiceExportOptions,
  StimulusConfig,
  StimulusPreset,
  WavExportOptions,
} from './types';

export function createDefaultConfig(): StimulusConfig {
  return {
    kind: 'multitone',
    fs: 48000,
    nSamples: 4096,
    tStart: 0,
    dcOffset: 0,
    multitone: {
      coherentSnap: true,
      tones: [
        { id: 'tone-1', enabled: true, cycles: 83, freqHz: (83 * 48000) / 4096, amplitude: 0.45, phaseDeg: 0 },
        { id: 'tone-2', enabled: true, cycles: 97, freqHz: (97 * 48000) / 4096, amplitude: 0.45, phaseDeg: 0 },
      ],
    },
    prbs: {
      order: 15,
      bitRateHz: 1e9,
      vLow: -0.5,
      vHigh: 0.5,
      edgeTimeSec: 100e-12,
      edgeShape: 'linear',
      seed: 0x7fff,
      invert: false,
    },
    ramp: {
      mode: 'linear-up',
      vStart: -1,
      vEnd: 1,
      cycles: 1,
      symmetry: 0.5,
      steps: 16,
      holdStartPct: 2,
      holdEndPct: 2,
    },
    impairments: {
      rngSeed: 1337,
      noiseEnabled: false,
      noiseType: 'white',
      noiseSpecMode: 'snr',
      noiseValue: 80,
      jitterEnabled: false,
      rjRmsSec: 1e-9,
      pjAmpSec: 0,
      pjFreqHz: 200,
      jitterTimeAxis: 'uniform',
      clipEnabled: false,
      clipMin: -1,
      clipMax: 1,
      quantizeBits: 0,
      quantizeFsVpp: 2,
      normalizeEnabled: false,
      normalizeMin: 0,
      normalizeMax: 63,
      integerStepsEnabled: false,
    },
  };
}

export const DEFAULT_SPICE_OPTIONS: SpiceExportOptions = {
  style: 'file',
  sourceName: 'Vstim',
  posNode: 'in',
  negNode: '0',
  precision: 9,
  notation: 'sci',
  compactCorners: true,
};

export const DEFAULT_CSV_OPTIONS: CsvExportOptions = {
  includeTime: true,
  delimiter: ',',
  includeHeader: true,
  includeMetadata: true,
  precision: 10,
};

export const DEFAULT_NPY_OPTIONS: NpyExportOptions = {
  dtype: 'f8',
  layout: '1d',
};

export const DEFAULT_WAV_OPTIONS: WavExportOptions = {
  bitDepth: 24,
  scaling: 'peak',
  fullScalePeakV: 1,
  overrideSampleRateHz: null,
};

export const DEFAULT_BIT_OPTIONS: BitStreamOptions = {
  mode: 'single',
  bitWidth: 'auto',
  encoding: 'unsigned',
  bitOrder: 'lsb-first',
  vLow: 0,
  vHigh: 1.8,
  edgeTimeSec: 1e-9,
  bitPrefix: 'b',
  includeCodeColumn: true,
  outputUnits: 'bits',
};

export function createStimulusPresets(): readonly StimulusPreset[] {
  const base = createDefaultConfig();

  return [
    {
      id: 'imd-two-tone',
      tag: 'Multi-tone · Coherent',
      config: {
        ...base,
        kind: 'multitone',
        fs: 48000,
        nSamples: 4096,
        multitone: {
          coherentSnap: true,
          tones: [
            { id: 'tone-1', enabled: true, cycles: 83, freqHz: (83 * 48000) / 4096, amplitude: 0.45, phaseDeg: 0 },
            { id: 'tone-2', enabled: true, cycles: 97, freqHz: (97 * 48000) / 4096, amplitude: 0.45, phaseDeg: 0 },
          ],
        },
        impairments: {
          ...base.impairments,
          noiseEnabled: true,
          noiseType: 'white',
          noiseSpecMode: 'snr',
          noiseValue: 90,
          jitterEnabled: false,
        },
      },
    },
    {
      id: 'schroeder-8tone',
      tag: '8-Tone · Schroeder',
      config: {
        ...base,
        kind: 'multitone',
        fs: 1e6,
        nSamples: 4096,
        multitone: {
          coherentSnap: true,
          tones: buildMultitoneComb(8, 1e6, 4096, 0.9),
        },
        impairments: {
          ...base.impairments,
          noiseEnabled: false,
          jitterEnabled: false,
        },
      },
    },
    {
      id: 'prbs15-serdes',
      tag: 'PRBS-15 · RJ + PJ',
      config: {
        ...base,
        kind: 'prbs',
        fs: 10e9,
        nSamples: 2048,
        prbs: {
          order: 15,
          bitRateHz: 1e9,
          vLow: -0.4,
          vHigh: 0.4,
          edgeTimeSec: 120e-12,
          edgeShape: 'cosine',
          seed: 0x7fff,
          invert: false,
        },
        impairments: {
          ...base.impairments,
          noiseEnabled: true,
          noiseType: 'white',
          noiseSpecMode: 'rms',
          noiseValue: 0.012,
          jitterEnabled: true,
          rjRmsSec: 12e-12,
          pjAmpSec: 25e-12,
          pjFreqHz: 25e6,
          jitterTimeAxis: 'uniform',
        },
      },
    },
    {
      id: 'prbs7-cmos-pwl',
      tag: 'PRBS-7 · SPICE PWL',
      config: {
        ...base,
        kind: 'prbs',
        fs: 100e6,
        nSamples: 1024,
        prbs: {
          order: 7,
          bitRateHz: 10e6,
          vLow: 0,
          vHigh: 3.3,
          edgeTimeSec: 5e-9,
          edgeShape: 'linear',
          seed: 0x7f,
          invert: false,
        },
        impairments: {
          ...base.impairments,
          noiseEnabled: false,
          jitterEnabled: false,
        },
      },
    },
    {
      id: 'adc-histogram-ramp',
      tag: 'Ramp · INL/DNL',
      config: {
        ...base,
        kind: 'ramp',
        fs: 1e6,
        nSamples: 8192,
        ramp: {
          mode: 'linear-up',
          vStart: -1.02,
          vEnd: 1.02,
          cycles: 1,
          symmetry: 0.5,
          steps: 16,
          holdStartPct: 2,
          holdEndPct: 2,
        },
        impairments: {
          ...base.impairments,
          noiseEnabled: true,
          noiseType: 'white',
          noiseSpecMode: 'rms',
          noiseValue: 0.0005,
          jitterEnabled: false,
        },
      },
    },
    {
      id: 'jitter-sidebands',
      tag: 'Sine · Aperture Jitter',
      config: {
        ...base,
        kind: 'multitone',
        fs: 100e6,
        nSamples: 4096,
        multitone: {
          coherentSnap: true,
          tones: [
            { id: 'tone-1', enabled: true, cycles: 439, freqHz: (439 * 100e6) / 4096, amplitude: 1.0, phaseDeg: 0 },
          ],
        },
        impairments: {
          ...base.impairments,
          noiseEnabled: false,
          jitterEnabled: true,
          rjRmsSec: 1.5e-12,
          pjAmpSec: 6e-12,
          pjFreqHz: 1.5e6,
          jitterTimeAxis: 'uniform',
        },
      },
    },
    {
      id: 'dac-6bit-sine',
      tag: 'DAC · 6-bit (0…63)',
      config: {
        ...base,
        kind: 'multitone',
        fs: 1e6,
        nSamples: 1024,
        multitone: {
          coherentSnap: true,
          tones: [
            { id: 'tone-1', enabled: true, cycles: 37, freqHz: (37 * 1e6) / 1024, amplitude: 1.0, phaseDeg: 0 },
          ],
        },
        impairments: {
          ...base.impairments,
          normalizeEnabled: true,
          normalizeMin: 0,
          normalizeMax: 63,
          integerStepsEnabled: true,
        },
      },
    },
  ];
}
