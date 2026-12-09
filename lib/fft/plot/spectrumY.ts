// The spectrum plot's Y series and axis words (D6, E6, E7, E8; docs/fft/notes-A2a.md §6): dBFS, dBV and dBm on the
// amplitude scale by default (a tone's peak bin reads its level) or the noise scale (power per bin), ASD and NSD
// always noise-calibrated, the zoom FFT (CZT) in every unit. The words are the `fft.plot.y*` keys of
// lib/ui/i18n/fft.ts; without a translator the English ones are used. Framework-free.

import { en } from '../../ui/i18n/fftPlot';
import type { AnalysisResult, SpectrumScale, YAxisUnit } from '../types';
import { fmtBins, windowShortName } from '../format';

/** Words for a key of lib/ui/i18n/fft.ts with its `{name}` parameters filled in (the page's `t`). */
export type AxisWords = (key: keyof typeof en, params: Record<string, string | number>) => string;

const englishWords: AxisWords = (key, params) => en[key].replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));

export interface SpectrumY {
  y: Float64Array;
  label: string;
  /** The unit of a value read off the plot (hover, markers). */
  unit: string;
  /** dB added to a per-bin noise-scale level (the mean and ideal floors) to place it on this plot. */
  floorOffsetDb: number;
}

/** The window as every title and label names it (P7): "Kaiser β 19.1", "4-term Blackman–Harris". */
export function windowName(result: AnalysisResult, words?: AxisWords): string {
  const kind = result.resolvedWindow;
  const beta = result.conditions?.kaiserBeta ?? (kind === 'kaiser' ? result.setup.windowParams?.kaiserBeta : null);
  return windowShortName(kind, kind === 'kaiser' && typeof beta === 'number' ? beta : null, words && ((k) => words(k as keyof typeof en, {})));
}

function minus(a: Float64Array, d: number): Float64Array {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] - d;
  return out;
}

/**
 * The plotted series of `result` in `yUnit` on `scale` (dBFS, dBV, dBm only; ASD and NSD are noise-calibrated), from
 * the zoom FFT's points when the estimator is CZT, with its axis label.
 */
/** The Y axis of the spectrum plot without its values (P1b: the page draws the worker's reduced series). */
export function spectrumYMeta(result: AnalysisResult, yUnit: YAxisUnit, scale: SpectrumScale = 'tone', words: AxisWords = englishWords): Omit<SpectrumY, 'y'> {
  const sp = result.spectrum;
  const czt = result.setup.estimator === 'czt' && !!result.cztView;
  const u = result.unit === 'none' ? 'unit' : result.unit;
  const re1 = words('fft.plot.yRe1', { unit: u });
  const toneDb = sp.toneDb ?? 0;
  const noise = scale === 'noise';
  let unit: string;
  let label: string;
  if (yUnit === 'asd') {
    unit = `dB ${u}/√Hz`;
    label = words('fft.plot.yDensity', { unit });
  } else if (yUnit === 'nsd') {
    unit = sp.pfs !== null ? 'dBFS/Hz' : `${re1}/Hz`;
    label = words('fft.plot.yDensity', { unit });
  } else {
    unit =
      yUnit === 'dBm'
        ? `dBm, ${result.setup.conventions.refImpedanceOhm} Ω`
        : yUnit === 'dBV'
          ? (result.unit === 'V' ? 'dBV' : re1)
          : (sp.pfs !== null ? 'dBFS' : re1);
    label = noise
      ? words('fft.plot.yBin', { unit, enbw: fmtBins(sp.enbwBins ?? 1) })
      : words('fft.plot.yTone', { unit, window: windowName(result, words) });
    if (yUnit === 'dBm') unit = 'dBm';
  }
  if (czt) label = words('fft.plot.yCzt', { label });
  const readUnit = unit.startsWith('dB re') ? (unit.endsWith('/Hz') ? 'dB/Hz' : 'dB') : unit;
  return { label, unit: readUnit, floorOffsetDb: noise ? 0 : toneDb };
}

export function spectrumY(result: AnalysisResult, yUnit: YAxisUnit, scale: SpectrumScale = 'tone', words: AxisWords = englishWords): SpectrumY {
  const sp = result.spectrum;
  const src = result.setup.estimator === 'czt' && result.cztView ? result.cztView : sp;
  const toneDb = sp.toneDb ?? 0;
  let y: Float64Array;
  if (yUnit === 'asd') {
    y = new Float64Array(src.asd.length);
    for (let i = 0; i < y.length; i++) y[i] = 20 * Math.log10(Math.max(src.asd[i], 1e-18));
  } else if (yUnit === 'nsd') {
    y = src.nsdDbfsHz;
  } else {
    const a = yUnit === 'dBV' ? src.dbv : yUnit === 'dBm' ? src.dbm : src.dbfs;
    y = scale === 'noise' ? minus(a, toneDb) : a;
  }
  return { y, ...spectrumYMeta(result, yUnit, scale, words) };
}
