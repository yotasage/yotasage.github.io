// The grouped figures of merit of an analysis (MetricValue[]: label, value, formula, convention, reference), moved
// out of report.ts in A2b-1 so the checks and the list each stay small.

import type {
  Conventions,
  HarmonicInfo,
  ImToneInfo,
  InterleaveSpur,
  MetricPhrase,
  MetricValue,
  NoiseAccount,
  Setup,
  SignalUnit,
  SpectrumView,
  SpurInfo,
  ToneInfo,
} from '../types';
import { imName, imProductAt, tonePair, type TonePair } from '../tonePair';
import { DB_DECIMALS, fmtCycles, fmtDb as dbText, fmtInt, fmtPct, fmtSi, fmtSig } from '../format';

/** A words key of the metric list (`fft.m.<key>`, lib/ui/i18n/fftResults.ts) with its values (U6a-1). */
const W = (key: string, params?: Record<string, string>): MetricPhrase => ({ key: `fft.m.${key}`, params });

export interface MetricsListInput {
  unit: SignalUnit;
  setup: Setup;
  conv: Conventions;
  tone: ToneInfo;
  secondTone: ToneInfo | null;
  /** The tone's bins (D8). */
  toneBins: [number, number];
  noise: NoiseAccount;
  bwHz: number;
  osr: number;
  n: number;
  df: number;
  noiseBinCount: number;
  sndrDb: number;
  enob: number;
  fsCorrectionDb: number;
  snrDb: number;
  thdnDb: number;
  pNoisePlusDist: number;
  pSig: number;
  harmonicsCount: number;
  thdDb: number;
  thdPercent: number;
  harmonics: HarmonicInfo[];
  sfdrDbc: number;
  sfdrDbfs: number | null;
  worstSpur: SpurInfo | null;
  worstNonHarmonicSpur: SpurInfo | null;
  spectrum: SpectrumView;
  nsdDbfsHz: number | null;
  meanAsd: number;
  intNoiseRms: number;
  equivJitterSec: number | null;
  mean: number;
  peakToPeak: number;
  acRms: number;
  clippedPercent: number;
  /** The IM products of a two-tone record (U7g: listed in the IMD row, and naming the SFDR spur at one). */
  imTones?: ImToneInfo[];
  imd3Dbc: number | null;
  imd2Dbc: number | null;
  oip3Dbm: number | null;
  iip3Dbm: number | null;
  rRef: number;
  mCh: number;
  interleaveSpurs: InterleaveSpur[];
  fomWalden: number | null;
  fomSchreier: number | null;
  pW: number | null;
}

const unitOf = (p: MetricsListInput) => (p.unit === 'none' ? '' : p.unit);
const fmtDb = (v: number | null) => (v === null ? '—' : dbText(v, DB_DECIMALS.level, ''));
// A harmonic under the noise is shown as an upper bound; one left out of THD names why.
const hd = (h: HarmonicInfo) =>
  h.leftOut === 'overlap' || h.leftOut === 'dc' || h.leftOut === 'nyquist' ? `(${h.overlappedWith})` : `${h.underNoise ? '≤ ' : ''}${dbText(h.dbc, DB_DECIMALS.note, '')}`;

const levelText = (t: ToneInfo, unitSym: string) =>
  `${t.dbfs !== null ? dbText(t.dbfs, DB_DECIMALS.level, 'dBFS') : dbText(t.dbv, DB_DECIMALS.level, 'dBV')} · ${fmtSi(t.peakAmplitude, unitSym ? `${unitSym}pk` : 'pk', 4)}`;

/** U7g (BL324): a two-tone record's upper tone f₂, a row of its own beside f₁. */
function upperTone(p: MetricsListInput, pair: TonePair): MetricValue {
  return {
    id: 'M-FUND2',
    group: 'fundamental',
    label: 'Upper tone (f₂)',
    words: { label: W('fundUpper') },
    value: pair.f2.refinedFreqHz,
    formatted: fmtSi(pair.f2.refinedFreqHz, 'Hz', 5),
    unit: '',
    convention: 'tone:upper',
    formulaTex: 'f_2 > f_1',
    description: 'The upper of the two tones: its frequency, level and peak amplitude, measured as the lower tone is.',
    referenceKey: 'IEEE1241',
    secondary: levelText(pair.f2, unitOf(p)),
  };
}

const TWO = ' With two tones ';
const CYCLES_TEXT = `Number of fundamental periods captured in the N-sample record and prime/coprime coherence status.${TWO}each tone's cycles (M₁, M₂) and coherence are given.`;

/** U7h-2 (D45): a two-tone record's Cycles row: both tones' cycles (M₁ of f₁, M₂ of f₂) and each one's coherence. */
function cyclesPair(pair: TonePair, perSegment: boolean): MetricValue {
  const { f1, f2 } = pair;
  const coh = f1.isCoherent && f2.isCoherent ? 'coherent' : f1.isCoherent ? 'f₁ coherent' : f2.isCoherent ? 'f₂ coherent' : 'non-coherent';
  const cohKey = f1.isCoherent && f2.isCoherent ? 'coherent' : f1.isCoherent ? 'coherentF1' : f2.isCoherent ? 'coherentF2' : 'nonCoherent';
  return {
    id: 'M-CYCLES',
    group: 'fundamental',
    label: perSegment ? 'Cycles per segment (M₁, M₂)' : 'Cycles in record (M₁, M₂)',
    value: f1.cycles,
    formatted: `${fmtCycles(f1.cycles, f1.isCoherent)}, ${fmtCycles(f2.cycles, f2.isCoherent)}`,
    unit: coh,
    words: { label: W(perSegment ? 'cyclesSegmentPair' : 'cyclesPair'), unit: W(cohKey) },
    convention: 'coherence:leakage',
    formulaTex: 'M_i = \\frac{f_i N}{f_s},\\quad \\gcd(M_i, N) = 1',
    description: CYCLES_TEXT,
    referenceKey: 'AD',
  };
}

/** The fundamental, SNDR, ENOB, SNR and THD+N. */
function fundamentalAndCombined(p: MetricsListInput): MetricValue[] {
  const unitSym = unitOf(p);
  // U7d: a two-tone record's row is its lower tone f₁ (its level in the sub-line); f₂ is under IMD3 / IMD2.
  const pair = tonePair(p);
  const ft = pair ? pair.f1 : p.tone;
  // Welch (BL321): the cycles and their coherence are of one segment, the transform's length.
  const perSegment = p.setup.estimator === 'welch';
  return [
    {
      id: 'M-FUND',
      group: 'fundamental',
      label: pair ? 'Lower tone (f₁)' : 'Fundamental (f₀)',
      words: { label: W(pair ? 'fundLower' : 'fund') },
      value: ft.refinedFreqHz,
      formatted: fmtSi(ft.refinedFreqHz, 'Hz', 5),
      unit: '',
      convention: `bins:${p.toneBins[0]}–${p.toneBins[1]}`,
      formulaTex:
        'P_{\\text{sig}} = \\sum_{k=k_0-m}^{k_0+m} P[k],\\quad A_{\\text{pk}} = \\sqrt{2 P_{\\text{sig}}}',
      description:
        'Fundamental frequency (IEEE 1057 4-parameter sine fit, or the integer bin of a coherent tone) and the power summed over the bins its exact window response needs.',
      referenceKey: 'IEEE1241',
      secondary: levelText(ft, unitSym),
    },
    pair ? cyclesPair(pair, perSegment) : {
      id: 'M-CYCLES',
      group: 'fundamental',
      label: perSegment ? 'Cycles per segment (M)' : 'Cycles in record (M)',
      value: p.tone.cycles,
      formatted: fmtCycles(p.tone.cycles, p.tone.isCoherent),
      unit: p.tone.isCoherent ? 'coherent' : 'non-coherent',
      words: { label: W(perSegment ? 'cyclesSegment' : 'cycles'), unit: W(p.tone.isCoherent ? 'coherent' : 'nonCoherent') },
      convention: 'coherence:leakage',
      formulaTex: 'M = \\frac{f_0 N}{f_s},\\quad \\gcd(M, N) = 1',
      description: CYCLES_TEXT,
      referenceKey: 'AD',
    },
    {
      id: 'M-SNDR',
      group: 'combined',
      label: 'SNDR / SINAD',
      value: p.sndrDb,
      formatted: fmtDb(p.sndrDb),
      unit: 'dB',
      convention: `band:${fmtSi(p.bwHz, 'Hz', 3)}`,
      formulaTex:
        '\\text{SNDR} = 10\\log_{10}\\!\\left(\\frac{P_{\\text{sig}}}{P_{\\text{NAD}}}\\right),\\quad P_{\\text{NAD}} = \\sum_{k \\notin \\text{DC},\\,\\text{sig}} P[k] + P_{\\text{fill}}',
      description:
        `Signal-to-Noise-and-Distortion ratio over all active band bins excluding DC and fundamental. P_NAD takes the harmonics' bins as measured, their noise included, and fills in the noise only under DC, the fundamental and a harmonic left out, so no noise is counted twice.${TWO}the signal is both tones and the distortion every IM product of orders 2–n.`,
      referenceKey: 'IEEE1241',
      secondary:
        p.setup.bits !== null
          ? `Ideal ${p.setup.bits}-bit: ${dbText(6.0206 * p.setup.bits + 1.7609)}`
          : undefined,
      words: p.setup.bits !== null ? { sub: [W('ideal', { bits: String(p.setup.bits), db: dbText(6.0206 * p.setup.bits + 1.7609) })] } : undefined,
    },
    {
      id: 'M-ENOB',
      group: 'combined',
      label: 'ENOB',
      value: p.enob,
      formatted: dbText(p.enob, DB_DECIMALS.level, ''),
      unit: 'bits',
      convention:
        p.conv.enobFsCorrection && p.setup.fullScale ? 'enob:fs-corr' : 'enob:no-fs-corr',
      formulaTex:
        p.conv.enobFsCorrection && p.setup.fullScale
          ? '\\text{ENOB} = \\frac{\\text{SNDR} - 1.76 + 20\\log_{10}\\!\\left(\\frac{\\text{FS}}{2 A_{\\text{pk}}}\\right)}{6.02}'
          : '\\text{ENOB} = \\frac{\\text{SNDR} - 1.76}{6.02}',
      description:
        `Effective Number of Bits derived from SNDR, optionally corrected for input drive below full scale.${TWO}A_pk is the amplitude of a sine with both tones' power.`,
      referenceKey: 'KesterMT003',
      secondary:
        p.setup.bits !== null
          ? `Deficit: ${dbText(p.setup.bits - p.enob, DB_DECIMALS.level, 'bits')}`
          : p.fsCorrectionDb !== 0
            ? `FS corr: ${p.fsCorrectionDb >= 0 ? '+' : ''}${dbText(p.fsCorrectionDb)}`
            : undefined,
      words: {
        unit: W('bits'),
        sub:
          p.setup.bits !== null
            ? [W('deficit', { d: dbText(p.setup.bits - p.enob, DB_DECIMALS.level, '') })]
            : p.fsCorrectionDb !== 0
              ? [W('fsCorr', { db: `${p.fsCorrectionDb >= 0 ? '+' : ''}${dbText(p.fsCorrectionDb)}` })]
              : undefined,
      },
    },
    {
      id: 'M-SNR',
      group: 'combined',
      label: 'SNR',
      value: p.snrDb,
      formatted: p.noise.snrCapped ? '> 250 (no noise in the record)' : fmtDb(p.snrDb),
      // U7c (BL318): the value stays short ("> 250 dB", as the strip's tile shows it); the words go first in the sub-line.
      words: p.noise.snrCapped
        ? { formatted: W('snrCapped'), sub: p.osr > 1.05 ? [W('noNoise'), W('plain', { text: `OSR = ${fmtSig(p.osr, 3)}×` })] : [W('noNoise')] }
        : undefined,
      unit: 'dB',
      // U7h-2 (D45): on two tones the convention leaves out (or counts) the IM products of orders 2…H.
      convention: p.conv.snrExcludesHarmonics
        ? pair ? `snr:excl-IM2..IM${p.harmonicsCount}` : `snr:excl-H2..H${p.harmonicsCount}`
        : pair ? 'snr:incl-im' : 'snr:incl-harm',
      formulaTex:
        '\\text{SNR} = 10\\log_{10}\\!\\left(\\frac{P_{\\text{sig}}}{P_{\\text{noise}}}\\right)',
      description:
        `Signal-to-Noise Ratio excluding DC, fundamental, and (by default) harmonic bins H2–Hn.${TWO}the signal is both tones, and the IM products m·f₁ + n·f₂ of orders 2–n take the harmonics' place.`,
      referenceKey: 'IEEE1241',
      secondary: p.osr > 1.05 ? `OSR = ${fmtSig(p.osr, 3)}×` : undefined,
    },
    {
      id: 'M-THDN',
      group: 'combined',
      label: 'THD+N',
      value: p.thdnDb,
      formatted: fmtDb(p.thdnDb),
      unit: 'dB',
      convention: 'thdn:-SNDR',
      formulaTex:
        '\\text{THD+N} = 10\\log_{10}\\!\\left(\\frac{P_{\\text{NAD}}}{P_{\\text{sig}}}\\right)',
      description: `Total Harmonic Distortion plus Noise relative to the fundamental tone: SINAD's P_NAD over the tone's power.${TWO}it is relative to both tones' power, the IM products of orders 2–n counted as distortion.`,
      referenceKey: 'KesterMT003',
      secondary: fmtPct(100 * Math.sqrt(p.pNoisePlusDist / p.pSig)),
    },
  ];
}

/**
 * THD, HD2/HD3, SFDR and the worst non-harmonic spur. U7g (BL324): on a two-tone record (`pair`) the harmonics of one
 * tone of the pair are no figure (THD, HD2/HD3 and the worst non-harmonic spur are left out: IMD3 / IMD2 and OIP3 are
 * its figures), and the SFDR spur is named by the IM product it is at, else "Spur", never "Hn".
 */
function distortionAndSpurs(p: MetricsListInput, pair: TonePair | null): MetricValue[] {
  const w = p.worstSpur;
  const im = pair && w ? imProductAt(w.bins, p.imTones ?? []) : null;
  const spurName = !w ? '' : pair ? (im ? imName(im.label) : 'Spur') : w.label;
  const sfdrSub = [
    p.sfdrDbfs !== null ? dbText(p.sfdrDbfs, DB_DECIMALS.level, 'dBFS') : null,
    w ? `@ ${fmtSi(w.freqHz, 'Hz', 4)} (${spurName})` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const sfdr: MetricValue = {
    id: 'M-SFDR',
    group: 'spurs',
    label: 'SFDR',
    value: p.sfdrDbc,
    formatted: p.noise.sfdrBound ? `> ${fmtDb(p.sfdrDbc)} (no spur above the noise)` : fmtDb(p.sfdrDbc),
    // U7b (BL312): the value stays short ("> 126.94 dBc", as the strip's tile shows it); the words go first in the sub-line.
    words: p.noise.sfdrBound
      ? { formatted: W('sfdrBound', { db: fmtDb(p.sfdrDbc) }), sub: sfdrSub ? [W('noSpur'), W('plain', { text: sfdrSub })] : [W('noSpur')] }
      : undefined,
    unit: 'dBc',
    convention: w?.isHarmonic && !pair ? `worst:${w.label}` : 'worst:non-harm',
    formulaTex:
      '\\text{SFDR} = 10\\log_{10}\\!\\left(\\frac{P_{\\text{sig}}}{\\max P_{\\text{spur}}}\\right)',
    description:
      'Spurious-Free Dynamic Range from fundamental to the largest spur (harmonic or non-harmonic).',
    referenceKey: 'IEEE1241',
    secondary: sfdrSub,
  };
  if (pair) return [sfdr];
  return [
    {
      id: 'M-THD',
      group: 'distortion',
      label: `THD (H2–H${p.harmonicsCount})`,
      value: p.thdDb,
      formatted: fmtDb(p.thdDb),
      unit: p.conv.thdNegativeDb ? 'dBc' : 'dB',
      convention: `thd:H2..H${p.harmonicsCount}:${p.conv.thdNegativeDb ? 'neg' : 'pos'}`,
      formulaTex:
        '\\text{THD} = 10\\log_{10}\\!\\left(\\frac{\\sum_{h=2}^{H} P_h}{P_{\\text{sig}}}\\right)',
      description:
        'Total Harmonic Distortion summed across folded harmonics H2 through Hn inside the active band.',
      referenceKey: 'IEEE1241',
      secondary: `${fmtPct(p.thdPercent)}${p.noise.thdIncludesNoise ? ' · includes noise' : ''}`,
      words: p.noise.thdIncludesNoise ? { sub: [W('plain', { text: fmtPct(p.thdPercent) }), W('inclNoise')] } : undefined,
    },
    {
      id: 'M-HD2',
      group: 'distortion',
      label: 'HD2 / HD3',
      value: p.harmonics[0]?.dbc ?? null,
      formatted:
        p.harmonics[0] && p.harmonics[1]
          ? `${hd(p.harmonics[0])} / ${hd(p.harmonics[1])}`
          : '—',
      unit: 'dBc',
      convention: 'folded-bins',
      formulaTex:
        '\\text{HD}_h = 10\\log_{10}\\!\\left(\\frac{P_h}{P_{\\text{sig}}}\\right)',
      description:
        '2nd and 3rd harmonic distortion levels relative to the fundamental (including Nyquist folding).',
      referenceKey: 'IEEE1241',
    },
    sfdr,
    {
      id: 'M-SFDR-NH',
      group: 'spurs',
      label: 'Worst non-harmonic spur',
      words: { label: W('sfdrNh') },
      value: p.worstNonHarmonicSpur ? -p.worstNonHarmonicSpur.dbc : null,
      formatted: p.worstNonHarmonicSpur ? fmtDb(-p.worstNonHarmonicSpur.dbc) : '—',
      unit: 'dBc',
      convention: 'excl-H2..Hn',
      formulaTex:
        '\\text{SFDR}_{\\text{nh}} = 10\\log_{10}\\!\\left(\\frac{P_{\\text{sig}}}{\\max_{k\\notin H} P_k}\\right)',
      description:
        'Dynamic range to the strongest non-harmonic spur outside DC, signal, and H2–Hn.',
      secondary: p.worstNonHarmonicSpur
        ? `@ ${fmtSi(p.worstNonHarmonicSpur.freqHz, 'Hz', 4)}`
        : undefined,
    },
  ];
}

/** Noise floor, integrated noise, jitter and the record's statistics. */
function noiseAndStats(p: MetricsListInput): MetricValue[] {
  const unitSym = unitOf(p);
  return [
    {
      id: 'M-NF',
      group: 'noise',
      label: 'Mean floor / NSD',
      words: { label: W('nf') },
      value: p.spectrum.meanNoiseBinDbfs ?? p.spectrum.meanNoiseBinDbv,
      formatted:
        p.spectrum.meanNoiseBinDbfs !== null
          ? dbText(p.spectrum.meanNoiseBinDbfs, DB_DECIMALS.level, 'dBFS')
          : dbText(p.spectrum.meanNoiseBinDbv, DB_DECIMALS.level, 'dBV'),
      unit: 'per bin',
      convention: 'log-of-mean-power',
      formulaTex:
        '\\text{NSD} = 10\\log_{10}\\!\\left(\\frac{\\overline{P_{\\text{noise}}}}{\\Delta f \\cdot P_{\\text{FS}}}\\right)',
      description:
        'Linear mean of noise-bin power converted to dB (avoids the ~2.5 dB chi-square log-average bias).',
      referenceKey: 'Harris1978',
      secondary:
        p.nsdDbfsHz !== null
          ? `NSD: ${dbText(p.nsdDbfsHz, DB_DECIMALS.note, 'dBFS/Hz')} · ASD: ${fmtSi(p.meanAsd, `${unitSym || 'V'}/√Hz`, 3)}`
          : `ASD: ${fmtSi(p.meanAsd, `${unitSym || 'V'}/√Hz`, 3)}`,
    },
    {
      id: 'M-NINT',
      group: 'noise',
      label: p.setup.inputGain !== 1 ? 'Input-referred noise' : 'Integrated noise',
      words: { label: W(p.setup.inputGain !== 1 ? 'noiseInput' : 'noiseInt'), sub: [W('plain', { text: `df = ${fmtSi(p.df, 'Hz', 3)}` }), W('noiseBins', { n: fmtInt(p.noiseBinCount) })] },
      value: p.intNoiseRms,
      formatted: fmtSi(p.intNoiseRms, unitSym ? `${unitSym}rms` : 'rms', 4),
      unit: '',
      convention: `band:${fmtSi(p.bwHz, 'Hz', 3)}`,
      formulaTex: 'v_{n,\\text{rms}} = \\frac{1}{G}\\sqrt{\\sum_{k\\in\\text{noise}} P[k]}',
      description:
        'Total integrated RMS noise over the active frequency band, divided by input gain G.',
      secondary: `df = ${fmtSi(p.df, 'Hz', 3)} · ${fmtInt(p.noiseBinCount)} noise bins`,
    },
    {
      id: 'M-JIT',
      group: 'noise',
      label: 'Equiv. jitter (upper bound)',
      words: { label: W('jitter') },
      value: p.equivJitterSec,
      formatted: p.equivJitterSec !== null ? fmtSi(p.equivJitterSec, 's', 4) : '—',
      unit: 'rms',
      convention: 'all-noise-as-jitter',
      formulaTex: '\\sigma_t \\le \\frac{10^{-\\text{SNR}/20}}{2\\pi f_0}',
      description:
        'Upper-bound RMS aperture/clock jitter assuming 100% of measured noise originated from jitter.',
      referenceKey: 'Walden1999',
    },
    {
      id: 'M-STAT',
      group: 'stats',
      label: 'DC offset / Peak-to-peak',
      words: { label: W('stat'), sub: [W('plain', { text: `AC RMS: ${fmtSi(p.acRms, unitSym, 4)}` }), W('clipped', { pct: fmtPct(p.clippedPercent) })] },
      value: p.mean,
      formatted: `${fmtSi(p.mean, unitSym, 4)} / ${fmtSi(p.peakToPeak, unitSym, 4)}`,
      unit: '',
      convention: `N=${p.n}`,
      formulaTex: '\\mu = \\frac{1}{N}\\sum x[n],\\quad V_{\\text{pp}} = \\max x - \\min x',
      description: 'Record mean (DC offset), peak-to-peak swing, AC RMS, and clipped sample fraction.',
      secondary: `AC RMS: ${fmtSi(p.acRms, unitSym, 4)} · Clipped: ${fmtPct(p.clippedPercent)}`,
    },
  ];
}

/** Assembles grouped MetricValue[] with KaTeX formulas, conventions, and citation keys. */
export function buildMetricsList(p: MetricsListInput): MetricValue[] {
  const pair = tonePair(p);
  const fund = fundamentalAndCombined(p);
  if (pair) fund.splice(1, 0, upperTone(p, pair));
  const metrics: MetricValue[] = [...fund, ...distortionAndSpurs(p, pair), ...noiseAndStats(p)];

  if (pair) {
    // U7g: the four products the engine measures, worst first within each order, in the row's sub-line.
    const products = (p.imTones ?? [])
      .slice()
      .sort((a, b) => b.order - a.order || b.dbc - a.dbc)
      .map((x) => `${imName(x.label)} ${dbText(x.dbc, DB_DECIMALS.note, '')}`)
      .join(' · ');
    metrics.push({
      id: 'M-IMD',
      group: 'spurs',
      label: 'IMD3 / IMD2',
      value: p.imd3Dbc,
      formatted: `${fmtDb(p.imd3Dbc)} / ${fmtDb(p.imd2Dbc)}`,
      unit: 'dBc',
      convention: 'ref:weaker-tone',
      formulaTex:
        '\\text{IMD}_3 = 10\\log_{10}\\!\\left(\\frac{\\max(P_{2f_1-f_2}, P_{2f_2-f_1})}{\\min(P_{f_1}, P_{f_2})}\\right)',
      description:
        'Worst 3rd-order and 2nd-order intermodulation products relative to the weaker fundamental tone.',
      secondary: products ? `${products} dBc` : undefined,
    });
    metrics.push({
      id: 'M-IP3',
      group: 'spurs',
      label: 'OIP3 / IIP3',
      value: p.oip3Dbm,
      formatted: `${fmtDb(p.oip3Dbm)} / ${fmtDb(p.iip3Dbm)}`,
      unit: 'dBm',
      convention: `R=${p.rRef}Ω`,
      formulaTex:
        '\\text{OIP}_3 = P_{\\text{tone}} + \\frac{P_{\\text{tone}} - P_{\\text{IM3}}}{2}',
      description:
        'Output and input third-order intercept points computed from tone power and worst IM3 product.',
    });
  }

  if (p.mCh > 1 && p.interleaveSpurs.length > 0) {
    const worstIlv = p.interleaveSpurs[0];
    metrics.push({
      id: 'M-ILV',
      group: 'spurs',
      label: `Worst ${p.mCh}-ch interleaving spur`,
      words: { label: W('ilv', { ch: String(p.mCh) }) },
      value: worstIlv.dbc,
      formatted: fmtDb(worstIlv.dbc),
      unit: 'dBc',
      convention: `${worstIlv.kind}:k=${worstIlv.channelHarmonic}`,
      formulaTex:
        'f_{\\text{off}} = \\frac{k f_s}{M},\\quad f_{\\text{g/t}} = \\left|\\frac{k f_s}{M} \\pm f_{\\text{in}}\\right|',
      description:
        'Strongest offset or gain/timing-skew interleaving image spur across M channels.',
      secondary: `@ ${fmtSi(worstIlv.freqHz, 'Hz', 4)}`,
    });
  }

  if (p.fomWalden !== null && p.fomSchreier !== null) {
    metrics.push({
      id: 'M-FOMW',
      group: 'combined',
      label: 'Walden FoM',
      value: p.fomWalden,
      formatted: fmtSi(p.fomWalden, 'J/step', 4),
      words: { formatted: W('perStep', { v: fmtSi(p.fomWalden, 'J', 4) }) },
      unit: '',
      convention: `P=${fmtSi(p.pW ?? 0, 'W', 3)}`,
      formulaTex: '\\text{FoM}_W = \\frac{P}{2^{\\text{ENOB}} \\cdot 2\\,\\text{BW}}',
      description: 'Energy per conversion step (Walden Figure of Merit). Lower is better.',
      referenceKey: 'Walden1999',
    });
    metrics.push({
      id: 'M-FOMS',
      group: 'combined',
      label: 'Schreier FoM',
      value: p.fomSchreier,
      formatted: fmtDb(p.fomSchreier),
      unit: 'dB',
      convention: `BW=${fmtSi(p.bwHz, 'Hz', 3)}`,
      formulaTex:
        '\\text{FoM}_S = \\text{SNDR} + 10\\log_{10}\\!\\left(\\frac{\\text{BW}}{P}\\right)',
      description:
        'Schreier Figure of Merit combining SNDR, signal bandwidth, and power dissipation. Higher is better.',
      referenceKey: 'SchreierTemes2005',
    });
  }

  return metrics;
}
