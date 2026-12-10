// E2a: the page's words for the results model's unit tests (reportModel.test.ts, resultsText.test.ts; E2b: and the
// report's, report.test.ts, with the tool's name and the report's own words), English and
// Norwegian over English as the page falls back, and two analyses: one tone with harmonics and two tones with their
// products. Keys without words are collected (but `fft.look.*`, which the page asks for only to know whether one is there).

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import type { AnalysisResult, Setup } from '../types';
import type { Words } from '../resultsWords';
import { en as resEn } from '../../ui/i18n/fftResults';
import { nb as resNb } from '../../ui/i18n/fftResultsNb';
import { en as plotEn } from '../../ui/i18n/fftPlot';
import { nb as plotNb } from '../../ui/i18n/fftPlotNb';
import { en as expEn, nb as expNb } from '../../ui/i18n/fftExport';
import { en as chkEn } from '../../ui/i18n/fftChecks';
import { nb as chkNb } from '../../ui/i18n/fftChecksNb';
import { en as ctEn } from '../../ui/i18n/fftCheckText';
import { nb as ctNb } from '../../ui/i18n/fftCheckTextNb';
import { en as cmpEn } from '../../ui/i18n/fftCompare';
import { nb as cmpNb } from '../../ui/i18n/fftCompareNb';
import { en as shellEn } from '../../ui/i18n/fftShell';
import { nb as shellNb } from '../../ui/i18n/fftShellNb';
import { en as dataEn } from '../../ui/i18n/fftData';
import { nb as dataNb } from '../../ui/i18n/fftDataNb';
import { en as setupEn } from '../../ui/i18n/fftSetup';
import { nb as setupNb } from '../../ui/i18n/fftSetupNb';
import { en as fftEn } from '../../ui/i18n/fft';
import { nb as fftNb } from '../../ui/i18n/fftNb';
import { en as reportEn } from '../../ui/i18n/fftReport';
import { nb as reportNb } from '../../ui/i18n/fftReportNb';

const EN: Record<string, string> = { ...resEn, ...plotEn, ...expEn, ...chkEn, ...ctEn, ...cmpEn, ...shellEn, ...dataEn, ...setupEn, ...fftEn, ...reportEn };
const NB: Record<string, string> = { ...EN, ...resNb, ...plotNb, ...expNb, ...chkNb, ...ctNb, ...cmpNb, ...shellNb, ...dataNb, ...setupNb, ...fftNb, ...reportNb };

/** The page's `t` over the words of `lang`; `missing` collects keys without words. */
export function pageWords(lang: 'en' | 'nb', missing: Set<string>): Words {
  const dict = lang === 'en' ? EN : NB;
  return (key, params) => {
    const w = dict[key];
    if (w === undefined) {
      if (!key.startsWith('fft.look.')) missing.add(key);
      return key;
    }
    return params ? w.replace(/\{(\w+)\}/g, (m, k: string) => (Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m)) : w;
  };
}

/** A 4096-point record at 1 MHz of `tones` (relative amplitudes) with a little H3 and noise, analysed as `name`. */
export function analyseTones(name: string, setup: Partial<Setup> = {}, tones: number[] = [1]): AnalysisResult {
  const n = 4096;
  const x = new Float64Array(n);
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32 - 0.5;
  for (let i = 0; i < n; i++) {
    let v = 0;
    tones.forEach((a, k) => (v += 0.4 * a * Math.sin((2 * Math.PI * (127 + 40 * k) * i) / n + 0.2 * k)));
    x[i] = v + 0.004 * Math.sin((2 * Math.PI * 381 * i) / n) + 1e-4 * rnd();
  }
  return runAnalysis({ datasetName: name, signalLabel: name, unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 1, ...setup }) });
}
