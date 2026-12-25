// U3a (ux.md §5, accuracy.md §1): what cursors A and B measure on a result's spectrum, and the peak search, run in the
// analysis worker (worker/core.ts `cursors`, `peak`) or on the page's own core. Every number is the analysis's own
// formula on the analysis's own arrays: the level through `plotLevel` (the plotted unit and scale), the density at a
// bin through `unitLevel` (the spectrum's ASD and NSD arrays), the band power through `binRangePower` (also the worker's
// `bandPower`), and the noise between the cursors as the analysis counts P_n (accuracy.md §1, D9): the noise and spur
// bins of the analysis band at their power, the bins it claims for DC, the tone and its harmonics filled at its mean
// noise per bin when its noise fill is on, else left out; bins outside the analysis band are not counted. Over the
// whole analysis band this is P_n itself, so the band's integrated noise, mean density and SNR equal the analysis's.
// Where the SNR convention counts the harmonics as noise, the band's SNR takes the counted harmonics' bins in the range
// at their own power in place of their fill, as SINAD does (D48): no noise is counted twice.
// A cursor is a bin of `r.spectrum` (bin k at k·df, DFT or Welch); a CZT zoom's own grid is not covered (U3b).

import type { AnalysisResult, SpectrumScale, YAxisUnit } from './types';
import { plotLevel, unitLevel } from './dsp/spectrum';
import { FLOOR_REL } from '../dsp/metrics';
import { harmonicName, tonePair } from './tonePair';

/** The parts of a result the cursors and the peak search read. */
export type CursorSource = Pick<AnalysisResult, 'spectrum' | 'bins' | 'noise' | 'conditions' | 'tone' | 'secondTone' | 'harmonics' | 'setup'>;

/** Σ P[k] for k = first … last (unit², noise-calibrated): the band power of a range of bins, the one formula for it. */
export function binRangePower(power: ArrayLike<number>, first: number, last: number): number {
  let sum = 0;
  for (let k = first; k <= last; k++) sum += power[k];
  return sum;
}

/** One cursor's reading. */
export interface CursorPoint {
  bin: number;
  /** k·df (Hz). */
  f: number;
  /** The level in the plotted unit and scale (dBFS, dBV, dBm, ASD in dB of unit/√Hz, NSD in dB/Hz). */
  level: number;
  /** P[k] (unit², noise-calibrated, before the input gain). */
  power: number;
  /** The noise density at the bin (ENBW corrected, input-referred): unit/√Hz and dB re FS² (or 1 unit²) per Hz. */
  asd: number;
  nsdDb: number;
}

/** The noise between the cursors as the analysis counts it (only inside the analysis band). */
export interface BandNoise {
  /** The bins counted: the cursors' range within the analysis band. */
  first: number;
  last: number;
  bins: number;
  /** Bins the analysis claims (DC, the tone, harmonics) in the range, and the components they belong to. */
  excludedBins: number;
  excluded: string[];
  /** The claimed bins were filled at the analysis's mean noise per bin (its noise fill, D9); else left out. */
  filled: boolean;
  /** The cursors' range reaches past the analysis band. */
  clipped: boolean;
  /** Noise power (unit², noise-calibrated) and its rms referred to the input (V rms for a volt signal). */
  power: number;
  rms: number;
  /** Mean density over the counted bins: input-referred unit/√Hz and dB re FS² (or 1 unit²) per Hz. */
  meanAsd: number;
  meanNsdDb: number;
  /** 10·log10(P_s / noise); when the SNR convention counts the harmonics, the counted harmonics' bins in the range at
   *  their own power in place of their fill (D48). On two tones (D45, U7h-2) P_s is both tones' power and the
   *  distortion products take the harmonics' place. */
  snrDb: number;
  harmonicsIncluded: boolean;
  /** Two tones: `excluded` names the tones f₁, f₂ and the distortion products ("2f₁ − f₂"). */
  products: boolean;
  /** The tone's peak bin lies in the cursors' range. */
  toneInBand: boolean;
}

export interface CursorBand {
  first: number;
  last: number;
  bins: number;
  /** f_B − f_A (Hz) and level_B − level_A (dB in the plotted unit). */
  df: number;
  dLevel: number;
  /** Σ P[k] over first … last (unit²) and its rms referred to the input. */
  power: number;
  rms: number;
  noise: BandNoise | null;
}

export interface CursorData {
  a: CursorPoint | null;
  b: CursorPoint | null;
  /** With both cursors placed. */
  band: CursorBand | null;
}

const isBin = (k: number | null, n: number): k is number => k !== null && Number.isInteger(k) && k >= 0 && k < n;

/** One cursor at bin `k` of `r`'s spectrum (null off the spectrum). */
export function cursorPoint(r: CursorSource, k: number | null, unit: YAxisUnit, scale: SpectrumScale): CursorPoint | null {
  const sp = r.spectrum;
  if (!isBin(k, sp.power.length)) return null;
  const p = sp.power[k];
  return { bin: k, f: k * sp.df, level: plotLevel(sp, unit, scale)(p), power: p, asd: unitLevel(sp, 'asd')(p), nsdDb: unitLevel(sp, 'nsdDbfsHz')(p) };
}

/** The noise between bins `first` and `last` as the analysis counts P_n; null when the range misses its band. */
export function bandNoise(r: CursorSource, first: number, last: number): BandNoise | null {
  const sp = r.spectrum;
  const b0 = r.bins.bandStartBin;
  const b1 = r.bins.bandEndBin;
  const lo = Math.max(first, b0);
  const hi = Math.min(last, b1, sp.power.length - 1);
  if (lo > hi) return null;
  const p = sp.power;
  const mask = sp.noiseMask;
  let sumU = 0;
  let claimed = 0;
  // The counted harmonics' (or products') bins in the range: how many, and their power.
  let own = 0;
  let sumH = 0;
  for (let k = lo; k <= hi; k++) {
    if (mask[k] === 1) sumU += p[k];
    else {
      claimed++;
      if (mask[k] === 2) {
        own++;
        sumH += p[k];
      }
    }
  }
  const filled = r.conditions.noiseFill;
  // The analysis's own sum and its floor clamp (lib/dsp/metrics.ts `account`: never under P_s·1e−30).
  const power = Math.max(r.tone.power * FLOOR_REL, sumU + (filled ? r.noise.fillDensity * claimed : 0));
  const excluded: string[] = [];
  const meets = (s: number, e: number) => s <= hi && e >= lo;
  if (r.bins.dcEnd >= 0 && meets(0, r.bins.dcEnd)) excluded.push('DC');
  const pair = tonePair(r);
  const strong = pair ? (pair.f1 === r.tone ? 'f₁' : 'f₂') : 'f0';
  if (meets(r.bins.signalBins[0], r.bins.signalBins[1])) excluded.push(strong);
  if (pair) {
    // Two tones (D45): the other tone at its peak bin, the products by name from their own bins (BinSets keeps only
    // the order, several products per order).
    if (r.secondTone!.bin >= lo && r.secondTone!.bin <= hi) excluded.push(strong === 'f₁' ? 'f₂' : 'f₁');
    for (const h of r.harmonics) if (h.leftOut === null && meets(h.bins[0], h.bins[1])) excluded.push(harmonicName(h));
  } else for (const h of r.bins.harmonicBins) if (meets(h.start, h.end)) excluded.push(`H${h.order}`);
  const harmonicsIncluded = !r.setup.conventions.snrExcludesHarmonics;
  // Noise and distortion as SINAD counts them (lib/dsp/metrics.ts `account`, nadPower): over the whole band the analysis's own.
  const nad = harmonicsIncluded ? Math.max(r.tone.power * FLOOR_REL, sumU + sumH + (filled ? r.noise.fillDensity * (claimed - own) : 0)) : power;
  const bins = hi - lo + 1;
  const perBin = power / bins;
  const gainSq = sp.gainSq || 1;
  return {
    first: lo,
    last: hi,
    bins,
    excludedBins: claimed,
    excluded,
    filled,
    clipped: first < b0 || last > b1,
    power,
    rms: Math.sqrt(power / gainSq),
    meanAsd: Math.sqrt(perBin / (Math.max(1e-30, sp.df) * gainSq)),
    meanNsdDb: unitLevel(sp, 'nsdDbfsHz')(perBin),
    snrDb: 10 * Math.log10((r.tone.power + (pair ? r.secondTone!.power : 0)) / Math.max(1e-300, nad)),
    harmonicsIncluded,
    products: pair !== null,
    toneInBand: r.tone.bin >= first && r.tone.bin <= last,
  };
}

/** What cursors at bins `a` and `b` of `r`'s spectrum read: each one, and with both the band between them. */
export function measureCursors(r: CursorSource, a: number | null, b: number | null, unit: YAxisUnit, scale: SpectrumScale): CursorData {
  const pa = cursorPoint(r, a, unit, scale);
  const pb = cursorPoint(r, b, unit, scale);
  if (!pa || !pb) return { a: pa, b: pb, band: null };
  const first = Math.min(pa.bin, pb.bin);
  const last = Math.max(pa.bin, pb.bin);
  const power = binRangePower(r.spectrum.power, first, last);
  return {
    a: pa,
    b: pb,
    band: {
      first,
      last,
      bins: last - first + 1,
      df: pb.f - pa.f,
      dLevel: pb.level - pa.level,
      power,
      rms: Math.sqrt(power / (r.spectrum.gainSq || 1)),
      noise: bandNoise(r, first, last),
    },
  };
}

// ---- Peak search ------------------------------------------------------------------------------------------------

const peakCache = new WeakMap<ArrayLike<number>, Int32Array>();

/**
 * The spectrum's peaks, highest first (ties by bin). A peak stands above the analysis's floor by its D11 spur factor
 * (`conditions.floor`: the median floor per bin and the 0.1 % false-alarm factor): inside the analysis band, each run
 * of bins the analysis claims (DC, the tone, a harmonic) gives its highest bin, and any other bin is a peak when it is
 * a local maximum (above the bin before, not under the bin after); outside the band every bin is judged so.
 */
export function peaksOf(r: CursorSource): Int32Array {
  const p = r.spectrum.power;
  const hit = peakCache.get(p);
  if (hit) return hit;
  const mask = r.spectrum.noiseMask;
  const n = p.length;
  const b0 = r.bins.bandStartBin;
  const b1 = r.bins.bandEndBin;
  const thr = r.conditions.floor.spurFactor * r.conditions.floor.perBin;
  const out: number[] = [];
  let runTop = -1;
  for (let k = 0; k < n; k++) {
    const claimed = k >= b0 && k <= b1 && mask[k] !== 1;
    if (claimed) {
      if (runTop < 0 || p[k] > p[runTop]) runTop = k;
      continue;
    }
    if (runTop >= 0) {
      if (p[runTop] > thr) out.push(runTop);
      runTop = -1;
    }
    const v = p[k];
    if (v > thr && (k === 0 || v > p[k - 1]) && (k === n - 1 || v >= p[k + 1])) out.push(k);
  }
  if (runTop >= 0 && p[runTop] > thr) out.push(runTop);
  const list = Int32Array.from(out);
  list.sort((x, y) => p[y] - p[x] || x - y);
  peakCache.set(p, list);
  return list;
}

export type PeakDirection = 'top' | 'lower' | 'higher';

/**
 * The peak search (ux.md §5): `top` the highest peak in bins `first` … `last` (P); `lower` the next lower peak than
 * bin `from` (N), `higher` the next higher (Shift+N), within the range. Null when there is none.
 */
export function findPeak(r: CursorSource, dir: PeakDirection, from: number | null, first: number | null = null, last: number | null = null): number | null {
  const p = r.spectrum.power;
  const list = peaksOf(r);
  const lo = first ?? 0;
  const hi = last ?? p.length - 1;
  const inRange = (k: number) => k >= lo && k <= hi;
  if (dir === 'top') {
    for (let i = 0; i < list.length; i++) if (inRange(list[i])) return list[i];
    return null;
  }
  if (!isBin(from, p.length)) return null;
  const level = p[from];
  const at = list.indexOf(from);
  if (dir === 'lower') {
    let i = at >= 0 ? at + 1 : 0;
    if (at < 0) while (i < list.length && !(p[list[i]] < level)) i++;
    for (; i < list.length; i++) if (inRange(list[i])) return list[i];
    return null;
  }
  let i = at >= 0 ? at - 1 : list.length - 1;
  if (at < 0) while (i >= 0 && !(p[list[i]] > level)) i--;
  for (; i >= 0; i--) if (inRange(list[i])) return list[i];
  return null;
}
