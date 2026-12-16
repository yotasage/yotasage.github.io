// The window figures the FFT tool's metrics read (WindowMetrics), taken from the exact window facts of
// lib/dsp/windowFacts.ts, the module the Window tab reads too (E2). The rule for the bins a tone owns is the tool's
// own and stays as it was (A2b replaces it).

import { quietFft } from '../../dsp/fft';
import { computeWindowFacts } from '../../dsp/windowFacts';
import { DEFAULT_WINDOW_PARAMS, generateWindow } from '../../dsp/windows';
import type { ResolvedWindowKind, WindowMetrics, WindowParams } from '../types';

/** Main-lobe half width in bins for the bin-sum tone and harmonic integration (Kaiser, Chebyshev and Gaussian: the
 * first null rounded up, 1–10). */
export const NOMINAL_MAIN_LOBE_HALF_WIDTH: Record<ResolvedWindowKind, number> = {
  rectangular: 1,
  hann: 2,
  hamming: 2,
  blackman: 3,
  'blackman-harris': 4,
  nuttall: 4,
  flattop: 5,
  kaiser: 4,
  chebyshev: 4,
  gaussian: 4,
  tukey: 2,
  bartlett: 2,
  welch: 2,
};

/**
 * Coherent gain, ENBW and the sums of the window of length n (the real one, `w` when given), its highest sidelobe,
 * scalloping loss and main-lobe half width from the exact facts, and its shape at ≤ 1024 samples for the Window tab.
 */
export function computeWindowMetrics(
  kind: ResolvedWindowKind,
  n: number,
  params: WindowParams = DEFAULT_WINDOW_PARAMS,
  precomputedWindow?: Float64Array,
): WindowMetrics {
  const w = precomputedWindow ?? generateWindow(kind, n, params);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const v = w[i];
    s1 += v;
    s2 += v * v;
  }
  // The facts' own FFTs are not the transform a counted analysis is waiting for.
  const facts = quietFft(() => computeWindowFacts(kind, params, n, w, { s1, s2 }));

  let mainLobeHalfWidth = NOMINAL_MAIN_LOBE_HALF_WIDTH[kind];
  if ((kind === 'kaiser' || kind === 'chebyshev' || kind === 'gaussian') && Number.isFinite(facts.firstNullBins)) {
    mainLobeHalfWidth = Math.max(1, Math.min(10, Math.ceil(facts.firstNullBins)));
  }

  const shapePts = Math.min(n, 1024);
  const shapeX: number[] = [];
  const shapeY: number[] = [];
  for (let i = 0; i < shapePts; i++) {
    const idx = n <= 1024 ? i : Math.round((i * (n - 1)) / (shapePts - 1));
    shapeX.push(idx);
    shapeY.push(w[idx]);
  }

  return {
    kind,
    coherentGain: n > 0 ? s1 / n : 1,
    enbwBins: s1 !== 0 ? (n * s2) / (s1 * s1) : 1,
    s1,
    s2,
    highestSidelobeDb: facts.highestSidelobeDb,
    scallopingLossDb: facts.scallopLossDb,
    mainLobeHalfWidth,
    shapeX,
    shapeY,
  };
}
