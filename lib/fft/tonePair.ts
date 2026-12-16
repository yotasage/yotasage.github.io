// A two-tone record's tones by frequency (U7d): f₁ is the lower and f₂ the upper, whichever of the two the measurement
// found first (AnalysisResult.tone is the stronger, secondTone the other). The results rail, the headline strip, the
// plot's callouts and the Markers tab name them so. No imports but types, so the page's first load stays as it is.

import type { ImToneInfo, Setup, ToneInfo } from './types';

export interface TonePair {
  f1: ToneInfo;
  f2: ToneInfo;
}

/** f₁ and f₂ of a two-tone analysis, or null unless two-tone mode found a second tone. */
export function tonePair(r: { tone: ToneInfo; secondTone: ToneInfo | null; setup: Pick<Setup, 'twoToneMode'> }): TonePair | null {
  if (!r.setup.twoToneMode || !r.secondTone) return null;
  return r.tone.refinedFreqHz <= r.secondTone.refinedFreqHz ? { f1: r.tone, f2: r.secondTone } : { f1: r.secondTone, f2: r.tone };
}

/** U7g: an IM product's engine label ("2f1 − f2") as the page writes it ("2f₁ − f₂"). */
export const imName = (label: string): string => label.replace(/f([12])/g, (_, d: string) => (d === '1' ? 'f₁' : 'f₂'));

/** U7g (BL324): the IM product a spur of a two-tone record is at (its bins hold the product's bin), or null. */
export function imProductAt(bins: readonly [number, number], imTones: readonly ImToneInfo[]): ImToneInfo | null {
  return imTones.find((x) => x.bin >= bins[0] && x.bin <= bins[1]) ?? null;
}

/** U7h-2 (D45): a row of the Harmonics list by its name: a two-tone product's ("2f₁ − f₂"), else the harmonic's ("H3"). */
export const harmonicName = (h: { order: number; label?: string }): string => (h.label ? imName(h.label) : `H${h.order}`);
