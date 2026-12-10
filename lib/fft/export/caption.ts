// E1a (P17, D24): the conditions caption of an exported figure: which settings produced it, in the visitor's language.
// The lines are the conditions under Results (lib/fft/resultsWords.ts `conditionsLines`: data, estimator with N and fs
// or Welch's segments, the CZT zoom, the window and who chose it, the band, the harmonics and the conventions), with
// the window's line extended by its ENBW in bins and in Hz (the Results rail leaves that to the dock's Window figures,
// D36), and what the figure depends on that those lines do not say: the spectrum's Y scale and the datasets it is
// compared with. `captionText` joins them into one paragraph for the figure (E1b) and the dialog's Copy (E1d-2).
// Framework-free; the words are lib/ui/i18n/fftResults*.ts and lib/ui/i18n/fftExport.ts (registered by the dialog's
// chunk through lib/ui/i18nRegister/fftExport.ts).

import { fmtBins, fmtSi, windowShortName } from '../format';
import { conditionsLines, type Words } from '../resultsWords';
import type { AnalysisResult } from '../types';
import type { FftView } from '../plot/figureParts';

/** What of the view the caption reads (the tab, the spectrum's unit and scale, the compared results). */
export type CaptionView = Pick<FftView, 'tab' | 'yUnit' | 'scale' | 'compare'>;

/** The window's ENBW in Hz: ENBW in bins times the bin width fs / transform length. */
export function enbwHz(r: AnalysisResult): number {
  const c = r.conditions;
  return c.transformN > 0 ? (c.enbwBins * r.setup.fs) / c.transformN : NaN;
}

/** The caption's lines of `r` as `view` shows it, in the words of `t`. */
export function captionLines(r: AnalysisResult, view: CaptionView, t: Words): string[] {
  const lines = conditionsLines(r, t);
  const c = r.conditions;
  // The window's line as conditionsLines writes it, found by its text (the same words give the same line).
  const w = windowShortName(c.window, c.kaiserBeta, t);
  const windowLine = t(c.windowReason.id === 'fixed' ? 'fft.cond.window' : 'fft.cond.windowAuto', { w });
  const at = lines.indexOf(windowLine);
  const hz = enbwHz(r);
  if (at >= 0 && Number.isFinite(c.enbwBins) && Number.isFinite(hz)) {
    const bins = fmtBins(c.enbwBins);
    // One bin (the rectangular window) in the singular.
    lines[at] = t(bins === '1' ? 'fft.cond.windowEnbwOne' : 'fft.cond.windowEnbw', { line: windowLine, bins, hz: fmtSi(hz, 'Hz', 4) });
  }
  if (view.tab === 'spectrum') {
    const density = view.yUnit === 'asd' || view.yUnit === 'nsd';
    lines.push(t(density ? 'fft.cap.yDensity' : view.scale === 'noise' ? 'fft.cap.yNoise' : 'fft.cap.yTone'));
    const names = (view.compare ?? []).map((o) => o.datasetName).filter((n) => n && n !== r.datasetName);
    if (names.length > 0) lines.push(t('fft.cap.compare', { names: [...new Set(names)].join(', ') }));
  }
  return lines;
}

/** The caption as one paragraph: the lines joined, ended with a full stop. */
export function captionText(r: AnalysisResult, view: CaptionView, t: Words): string {
  return captionLines(r, view, t).join(t('fft.cap.sep')) + t('fft.cap.end');
}
