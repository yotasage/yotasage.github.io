// The two-tone and interleaving stages of an analysis (architecture.md §8): the second tone, IMD2, IMD3, OIP3 and
// IIP3, and the interleaving spurs at k·fs/M and ±f0 + k·fs/M, each measured like a harmonic (region power, D8).

import { productName } from '../../dsp/metrics';
import { foldFrequency } from '../../dsp/tone';
import type { RawSpectrum } from '../dsp/spectrum';
import type { ImToneInfo, InterleaveSpur, Setup, ToneInfo } from '../types';
import { fullScalePower, toneInfo, type Measured } from './measure';
import { transformLength } from './tone';

export interface TwoToneResult {
  secondTone: ToneInfo | null;
  imTones: ImToneInfo[];
  imd2Dbc: number | null;
  imd3Dbc: number | null;
  oip3Dbm: number | null;
  iip3Dbm: number | null;
}

const dbOf = (x: number) => 10 * Math.log10(Math.max(1e-300, x));

/**
 * The second tone (claimed and centred by the measurement, its coherence its own: U7h) and the products f2 − f1, f1 + f2,
 * 2f1 − f2, 2f2 − f1, each the measurement's product (D45) when counted, else the region power at its frequency.
 */
export function twoToneStage(raw: RawSpectrum, m: Measured, setup: Setup, fs: number): TwoToneResult {
  const none: TwoToneResult = { secondTone: null, imTones: [], imd2Dbc: null, imd3Dbc: null, oip3Dbm: null, iip3Dbm: null };
  const t2 = m.tm.tone2;
  if (!setup.twoToneMode || !t2) return none;
  const n = transformLength(raw);
  const secondTone = toneInfo(t2.power, t2.peakBin, t2.centreBins, raw.df, n, t2.coherent, setup);
  const f1 = Math.min(m.tone.refinedFreqHz, secondTone.refinedFreqHz);
  const f2 = Math.max(m.tone.refinedFreqHz, secondTone.refinedFreqHz);
  const refPow = Math.min(m.tone.power, secondTone.power);
  const rRef = setup.conventions.refImpedanceOhm > 0 ? setup.conventions.refImpedanceOhm : 50;
  const specs: Array<{ label: string; order: 2 | 3; f: number }> = [
    { label: 'f2 − f1', order: 2, f: f2 - f1 },
    { label: 'f1 + f2', order: 2, f: f1 + f2 },
    { label: '2f1 − f2', order: 3, f: 2 * f1 - f2 },
    { label: '2f2 − f1', order: 3, f: 2 * f2 - f1 },
  ];
  const imTones: ImToneInfo[] = [];
  let worst2 = -Infinity;
  let worst3 = -Infinity;
  const products = new Map<string, (typeof m.tm.harmonics)[number]>();
  for (const h of m.tm.harmonics) if (h.counted && h.m !== undefined && h.n !== undefined) products.set(productName(h.m, h.n), h);
  for (const s of specs) {
    const { folded } = foldFrequency(s.f, fs);
    const h = products.get(s.label);
    const r = h ?? m.tm.measureAt(folded / raw.df);
    const dbc = dbOf(r.power / refPow);
    imTones.push({ label: s.label, order: s.order, freqHz: folded, bin: r.peakBin, dbc });
    if (s.order === 2) worst2 = Math.max(worst2, dbc);
    else worst3 = Math.max(worst3, dbc);
  }
  const imd3Dbc = Number.isFinite(worst3) ? worst3 : null;
  const oip3Dbm = imd3Dbc !== null ? dbOf(refPow / rRef) + 30 - imd3Dbc / 2 : null;
  const gainDb = setup.inputGain > 0 ? 20 * Math.log10(setup.inputGain) : 0;
  return {
    secondTone,
    imTones,
    imd2Dbc: Number.isFinite(worst2) ? worst2 : null,
    imd3Dbc,
    oip3Dbm,
    iip3Dbm: oip3Dbm !== null ? oip3Dbm - gainDb : null,
  };
}

/** Interleaving spurs of M channels: offset at k·fs/M, gain and timing at ±f0 + k·fs/M (notes-A2a §8). */
export function interleaveStage(raw: RawSpectrum, m: Measured, setup: Setup, fs: number): InterleaveSpur[] {
  const mCh = Math.max(1, Math.min(32, Math.floor(setup.interleaveChannels)));
  const out: InterleaveSpur[] = [];
  if (mCh <= 1) return out;
  const pfs = fullScalePower(setup);
  const f0 = m.tone.refinedFreqHz;
  const seen = new Set<number>();
  for (let k = 1; k < mCh; k++) {
    const fOff = (k * fs) / mCh;
    const cands: Array<{ kind: 'offset' | 'gain-timing'; f: number }> = [
      { kind: 'offset', f: fOff },
      { kind: 'gain-timing', f: Math.abs(fOff - f0) },
      { kind: 'gain-timing', f: fOff + f0 },
    ];
    for (const c of cands) {
      const { folded } = foldFrequency(c.f, fs);
      const bin = Math.max(1, Math.min(raw.power.length - 1, Math.round(folded / raw.df)));
      if (bin <= m.bins.dcEnd || (bin >= m.bins.signalBins[0] && bin <= m.bins.signalBins[1]) || seen.has(bin)) continue;
      seen.add(bin);
      const r = m.tm.measureAt(folded / raw.df);
      out.push({
        kind: c.kind,
        channelHarmonic: k,
        freqHz: folded,
        bin,
        dbc: dbOf(r.power / m.tone.power),
        dbfs: pfs !== null ? dbOf(r.power / pfs) : null,
      });
    }
  }
  out.sort((a, b) => b.dbc - a.dbc);
  return out;
}
