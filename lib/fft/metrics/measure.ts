// The metrics stage of an analysis (architecture.md §8): lib/dsp/metrics.ts's measurement of the analysed spectrum
// (D8 regions, D9 fill, D11 spurs, E15 overlaps, the leakage limit), turned into the FFT tool's result shapes.

import { measureSpectrumTone } from '../../dsp/estimate';
import { BIN_HARMONIC, BIN_NOISE, BIN_SPUR, productName, SNR_MAX_DB, type HarmonicMeasure, type ToneMetrics } from '../../dsp/metrics';
import { gcd } from '../../dsp/tone';
import type { RawSpectrum } from '../dsp/spectrum';
import type { BinSets, HarmonicInfo, LeakageLimit, NoiseAccount, ResolvedWindowKind, Setup, SpurInfo, ToneInfo, WindowParams } from '../types';
import { spectrumFacts, transformLength, type ToneEstimate } from './tone';

export interface Measured {
  tm: ToneMetrics;
  /** The (stronger) tone's levels. */
  tone: ToneInfo;
  /** The signal's power: the tone's, or both tones' on two tones (D45). */
  signalPower: number;
  harmonics: HarmonicInfo[];
  topSpurs: SpurInfo[];
  worstSpur: SpurInfo | null;
  worstNonHarmonicSpur: SpurInfo | null;
  bins: BinSets;
  noiseMask: Uint8Array;
  leakage: LeakageLimit;
  noise: NoiseAccount;
  /** In the analysed spectrum's bins. */
  f0Bins: number;
  enbw: number;
  nu: number;
  firstNullBins: number;
}

const dbOf = (x: number) => 10 * Math.log10(Math.max(1e-300, x));

/** One-sided power of a full-scale sine (FS²/8), null without a full scale. */
export function fullScalePower(setup: Setup): number | null {
  return setup.fullScale !== null && setup.fullScale > 0 ? (setup.fullScale * setup.fullScale) / 8 : null;
}

/** A ToneInfo for a component of `power` at `freqHz` with peak bin `bin` (bins of `df`). */
export function toneInfo(power: number, bin: number, f0Bins: number, df: number, n: number, coherent: boolean, setup: Setup): ToneInfo {
  const pfs = fullScalePower(setup);
  const rRef = setup.conventions.refImpedanceOhm > 0 ? setup.conventions.refImpedanceOhm : 50;
  const ps = Math.max(1e-300, power);
  return {
    bin,
    freqHz: bin * df,
    refinedFreqHz: f0Bins * df,
    cycles: f0Bins,
    isIntegerCycles: coherent,
    isCoprime: Math.round(f0Bins) >= 1 && gcd(Math.round(f0Bins), n) === 1,
    isCoherent: coherent,
    power: ps,
    peakAmplitude: Math.sqrt(2 * ps),
    rmsAmplitude: Math.sqrt(ps),
    dbfs: pfs !== null ? dbOf(ps / pfs) : null,
    dbv: dbOf(ps),
    dbm: dbOf(ps / rRef) + 30,
    freqErrBins: Math.abs(f0Bins - bin),
  };
}

/** A two-tone product's name (D45), else null. */
const nameOf = (h: HarmonicMeasure): string | null => (h.m !== undefined && h.n !== undefined ? productName(h.m, h.n) : null);

/** The harmonics, or on two tones the products (D45) at m·f1 + n·f2 (`two`: f1 and f2 in Hz), dBc to `ps`. */
function harmonicInfos(tm: ToneMetrics, f0Hz: number, df: number, ps: number, pfs: number | null, two: { f1: number; f2: number } | null): HarmonicInfo[] {
  return tm.harmonics.map((h) => ({
    order: h.order,
    ...(two && h.m !== undefined && h.n !== undefined ? { m: h.m, n: h.n, label: productName(h.m, h.n) } : {}),
    idealFreqHz: two && h.m !== undefined && h.n !== undefined ? Math.abs(h.m * two.f1 + h.n * two.f2) : h.order * f0Hz,
    foldedFreqHz: h.centreBins * df,
    nyquistZone: h.zone,
    bin: h.peakBin,
    power: h.power,
    dbc: dbOf(h.power / ps),
    dbfs: pfs !== null ? dbOf(h.power / pfs) : null,
    overlappedWith: h.leftOut === 'dc' ? 'at DC' : h.leftOut === 'nyquist' ? 'at Nyquist' : h.overlappedWith,
    counted: h.counted,
    underNoise: h.underNoise,
    leftOut: h.leftOut,
    bins: [h.start, h.end],
  }));
}

/** Detected harmonics and spurs (D11), largest first. */
function spurInfos(tm: ToneMetrics, p: Float64Array, df: number, ps: number, pfs: number | null): SpurInfo[] {
  const tonePeak = Math.max(1e-300, p[tm.tone.peakBin]);
  const list: SpurInfo[] = [];
  const add = (start: number, end: number, peakBin: number, power: number, order: number | null, name: string | null = null) =>
    list.push({
      bin: peakBin,
      freqHz: peakBin * df,
      power,
      dbc: dbOf(power / ps),
      dbfs: pfs !== null ? dbOf(power / pfs) : null,
      isHarmonic: order !== null,
      harmonicOrder: order,
      label: name ?? (order !== null ? `H${order}` : 'Spur'),
      bins: [start, end],
      peakBinDbc: dbOf(p[peakBin] / tonePeak),
    });
  for (const h of tm.harmonics) if (h.counted && !h.underNoise) add(h.start, h.end, h.peakBin, h.power, h.order, nameOf(h));
  for (const s of tm.spurs) add(s.start, s.end, s.peakBin, s.power, null);
  list.sort((a, b) => b.power - a.power);
  return list;
}

/**
 * Measures the analysed spectrum `raw` (window `kind`) for the tone of `est` (notes-A2a §4–§5). The region rule's
 * floor is the first pass's; the leakage model takes the sine fit's amplitude and phase on one DFT.
 */
export function measureSpectrum(raw: RawSpectrum, kind: ResolvedWindowKind, params: WindowParams, est: ToneEstimate, setup: Setup): Measured {
  const conv = setup.conventions;
  const n = transformLength(raw);
  const sf = spectrumFacts(raw, kind, params, setup);
  const band = sf.band;
  const nu = sf.nu;
  const df = raw.df;
  const f0Bins = est.f0Bins;
  const kc = Math.round(f0Bins);
  const tm = measureSpectrumTone(sf, est, {
    harmonics: conv.harmonicsCount,
    fill: conv.noiseBinCompensation,
    dcBins: conv.dcBinsOverride,
    toneBins: conv.signalBinsOverride,
    twoTone: setup.twoToneMode,
    oneDft: !raw.welch && est.fit !== null && est.fitSamples === n,
  });
  const wm = raw.windowMetrics;
  const facts = { firstNullBins: sf.firstNullBins };
  const pfs = fullScalePower(setup);
  // The (stronger) tone's power: its levels, the spurs' dBc (SFDR's reference). Two tones (D45): the products in dBc to
  // the weaker tone (as IMD), f1 the lower tone's centre and f2 the higher's.
  const ps = Math.max(1e-300, tm.tone.power);
  const tone = toneInfo(ps, tm.tone.peakBin, est.coherent ? kc : f0Bins, df, n, est.coherent, setup);
  const t2 = tm.tone2;
  const two = t2 ? { f1: Math.min(f0Bins, t2.centreBins) * df, f2: Math.max(f0Bins, t2.centreBins) * df } : null;
  const harmonics = harmonicInfos(tm, est.f0Hz, df, t2 ? Math.max(1e-300, Math.min(ps, t2.power)) : ps, pfs, two);
  const topSpurs = spurInfos(tm, raw.power, df, ps, pfs);
  const noiseMask = new Uint8Array(raw.power.length);
  // 1: counted as noise; 2: a counted harmonic's (or product's) bin, which SINAD takes at its own power (D48).
  for (let k = 0; k < noiseMask.length; k++) noiseMask[k] = tm.label[k] === BIN_NOISE || tm.label[k] === BIN_SPUR ? 1 : tm.label[k] === BIN_HARMONIC ? 2 : 0;
  const bins: BinSets = {
    dcEnd: tm.dc.end,
    signalBins: [tm.tone.start, tm.tone.end],
    bandStartBin: band[0],
    bandEndBin: band[1],
    harmonicBins: tm.harmonics.filter((h) => h.leftOut !== 'band').map((h) => ({ order: h.order, start: h.start, end: h.end })),
    noiseBinCount: tm.unclaimedBins,
    totalBandBins: tm.bandBins,
  };
  return {
    tm,
    tone,
    signalPower: tm.signalPower,
    harmonics,
    topSpurs: topSpurs.slice(0, 12),
    worstSpur: topSpurs[0] ?? null,
    worstNonHarmonicSpur: topSpurs.find((s) => !s.isHarmonic) ?? null,
    bins,
    noiseMask,
    leakage: { power: tm.leakage.power, limitDb: tm.leakage.limitDb, fires: tm.leakage.fires },
    noise: {
      floorPerBin: tm.floor,
      fillDensity: tm.fillDensity,
      noisePower: tm.noisePower,
      bandBins: tm.bandBins,
      unclaimedBins: tm.unclaimedBins,
      claimedBins: tm.claimedBins,
      thdIncludesNoise: tm.thdIncludesNoise,
      snrCapped: tm.snrDb > SNR_MAX_DB,
      sfdrBound: tm.sfdr.bound,
      sfdrPeakBinDbc: tm.sfdr.peakBinDbc,
    },
    f0Bins,
    enbw: wm.enbwBins,
    nu,
    firstNullBins: facts.firstNullBins,
  };
}
