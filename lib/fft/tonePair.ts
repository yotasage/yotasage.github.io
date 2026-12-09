// A two-tone record's tones by frequency (U7d): f₁ is the lower and f₂ the upper, whichever of the two the measurement
// found first (AnalysisResult.tone is the stronger, secondTone the other). The results rail, the headline strip, the
// plot's callouts and the Markers tab name them so. No imports but types, so the page's first load stays as it is.

import type { Setup, ToneInfo } from './types';

export interface TonePair {
  f1: ToneInfo;
  f2: ToneInfo;
}

/** f₁ and f₂ of a two-tone analysis, or null unless two-tone mode found a second tone. */
export function tonePair(r: { tone: ToneInfo; secondTone: ToneInfo | null; setup: Pick<Setup, 'twoToneMode'> }): TonePair | null {
  if (!r.setup.twoToneMode || !r.secondTone) return null;
  return r.tone.refinedFreqHz <= r.secondTone.refinedFreqHz ? { f1: r.tone, f2: r.secondTone } : { f1: r.secondTone, f2: r.tone };
}
