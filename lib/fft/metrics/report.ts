// Diagnostic checks C1–C12 and C16 (numbers in their parameters by lib/fft/format.ts). Each check carries its parameters and, where one setting fixes what
// it found, that setting as an action id (CheckAction) the page can offer as a button. C1 and C10 follow D7 and the
// leakage-limited rule of docs/fft/notes-A2a.md §3–§4; the figures of merit are built in metricsList.ts.

import type {
  CheckResult,
  LeakageLimit,
  ResampleReport,
  ResolvedWindowKind,
  Setup,
  SignalUnit,
  SpectrumView,
  SpurInfo,
  TimeGrid,
  ToneInfo,
  WindowMetrics,
  WindowReason,
} from '../types';
import { fmtSi, fmtSig } from '../format';

export interface ChecksInput {
  tone: ToneInfo;
  resolvedWindow: ResolvedWindowKind;
  windowReason: WindowReason;
  windowMetrics: WindowMetrics;
  /** The tone's and DC's bins (D8) and the spectrum's last bin. */
  toneBins: [number, number];
  dcEnd: number;
  binsLen: number;
  /** The analysis band's first and last bin (U7e, C16). */
  bandBins: [number, number];
  /** D7's offset from the nearest bin and the rectangular window's leakage there (dBc). */
  deltaBins: number;
  leakageDbc: number;
  leakage: LeakageLimit;
  clippedPercent: number;
  clippedCount: number;
  fsHalf: number | null;
  max: number;
  min: number;
  mean: number;
  peakAmp: number;
  unit: SignalUnit;
  resampleReport: ResampleReport | null;
  sndrDb: number;
  fs: number;
  harmonicOverlapCount: number;
  /** U7h-2 (D45): on two tones, the names of the products left out for an overlap ("2f₁ − f₂"); null on one tone. */
  productOverlaps?: string[] | null;
  parsevalRelError: number;
  spectrum: SpectrumView;
  setup: Setup;
  worstSpur: SpurInfo | null;
  fsCorrectionDb: number;
  nonFiniteCount: number;
  timeGrid: TimeGrid;
}

const r1 = (v: number) => Number(v.toFixed(1));

/** C1 (not coherent, D7) and C10 (leakage-limited, notes-A2a §4). */
function coherenceChecks(p: ChecksInput, checks: CheckResult[]): void {
  if (!p.tone.isCoherent) {
    checks.push({
      id: 'C1',
      // Information when the window keeps the leakage under the noise; a warning when it does not.
      level: p.leakage.fires ? 'warn' : 'info',
      params: {
        cycles: Number(p.tone.cycles.toFixed(3)),
        window: p.resolvedWindow,
        deltaBins: Number(p.deltaBins.toPrecision(3)),
        leakageDbc: r1(p.leakageDbc),
      },
      name: 'not-coherent',
      action: 'coherent-setup',
      // U7g (BL323): on Welch the cycles are one segment's, as the Cycles row says.
      ...(p.setup.estimator === 'welch' ? { words: 'fft.checks.C1seg' } : {}),
    });
  }
  if (p.leakage.fires) {
    checks.push({
      id: 'C10',
      level: p.resolvedWindow === 'rectangular' ? 'error' : 'warn',
      params: {
        window: p.resolvedWindow,
        sidelobeDb: r1(p.windowMetrics.highestSidelobeDb),
        floorDbc: r1(p.spectrum.meanNoiseBinDbv - p.tone.dbv),
        limitDb: Number(p.leakage.limitDb.toFixed(2)),
      },
      name: 'leakage-limited',
      action: p.windowReason.id === 'fixed' ? 'window-auto' : 'coherent-setup',
    });
  }
}

/** Up (or down) to two significant figures: a band edge the visitor can read. */
function round2(v: number, up: boolean): number {
  if (!(v > 0)) return 0;
  const step = 10 ** (Math.floor(Math.log10(v)) - 1);
  return (up ? Math.ceil(v / step - 1e-9) : Math.floor(v / step + 1e-9)) * step;
}

/**
 * C16 (U7e, D7/D9): a typed band leaves out the record's strongest tone when the largest bin past DC outside the band
 * stands more than 20 dB over the largest bin in it; the tone measured is then the band's noise or a skirt. Its fixes
 * (lib/fft/checkFixes.ts): no band, or the band widened to the tone with its lobe and a margin, edges at two figures.
 */
function bandCheck(p: ChecksInput): CheckResult | null {
  const band = p.setup.band;
  if (!band) return null;
  const pw = p.spectrum.power;
  const [b0, b1] = p.bandBins;
  let inMax = 0;
  let outMax = 0;
  let k1 = -1;
  for (let k = p.dcEnd + 1; k < pw.length; k++) {
    const v = pw[k];
    if (k >= b0 && k <= b1) {
      if (v > inMax) inMax = v;
    } else if (v > outMax) {
      outMax = v;
      k1 = k;
    }
  }
  if (k1 < 0 || !(outMax > 100 * inMax)) return null;
  const df = p.spectrum.df;
  const margin = Math.max(3, Math.ceil((p.toneBins[1] - p.toneBins[0]) / 2)) + 2;
  const lo = k1 < b0 ? Math.max(0, Math.min(band[0], round2((k1 - margin) * df, false))) : band[0];
  const hi = k1 > b1 ? Math.min(p.spectrum.nyquist, Math.max(band[1], round2((k1 + margin) * df, true))) : band[1];
  return {
    id: 'C16',
    level: 'warn',
    name: 'band-hides-tone',
    params: {
      f: fmtSi(k1 * df, 'Hz', 4),
      lo: fmtSi(band[0], 'Hz', 5),
      hi: fmtSi(band[1], 'Hz', 5),
      db: r1(Math.min(400, 10 * Math.log10(outMax / Math.max(1e-300, inMax)))),
      toneHz: k1 * df,
      wideLo: lo,
      wideHi: hi,
    },
  };
}

/** Evaluates diagnostics C1–C16 without ever hiding metrics; C16 (the band hides the tone) first, as it explains the rest. */
export function buildDiagnosticsChecks(p: ChecksInput): CheckResult[] {
  const checks: CheckResult[] = [];
  const band = bandCheck(p);
  if (band) checks.push(band);
  coherenceChecks(p, checks);
  if (p.toneBins[0] <= p.dcEnd + 1 || p.toneBins[1] >= p.binsLen - 2) {
    checks.push({ id: 'C2', level: 'warn', params: { bin: p.tone.bin, nyquistBin: p.binsLen - 1 } });
  }
  const overFs = p.fsHalf !== null && Math.max(Math.abs(p.max - p.mean), Math.abs(p.min - p.mean)) > p.fsHalf * 1.001;
  if (p.clippedPercent >= 0.1 || overFs) {
    checks.push({ id: 'C3', level: 'warn', params: { pct: Number(p.clippedPercent.toFixed(2)), count: p.clippedCount }, action: 'full-scale' });
  }
  if (p.resampleReport?.applied) {
    const margin = -p.resampleReport.errorBoundDbBelowSig - p.sndrDb;
    checks.push({
      id: 'C4',
      level: margin < 20 ? 'warn' : 'info',
      params: { method: p.resampleReport.method, errDb: r1(p.resampleReport.errorBoundDbBelowSig), fs: fmtSi(p.fs, 'Hz', 4) },
      action: 'resample',
    });
    // A3 (E26): the byte budget cut the resampled record (C14); D14: an anti-alias low-pass ran first (C15).
    const rr = p.resampleReport;
    if (rr.wantedSamples !== undefined && rr.wantedSamples > rr.resampledSamples) {
      checks.push({ id: 'C14', level: 'warn', name: 'resample-cut', params: { kept: rr.resampledSamples, wanted: rr.wantedSamples, fs: fmtSi(rr.targetFs, 'Hz', 4) }, action: 'resample' });
    }
    if (rr.antiAlias) {
      const aa = rr.antiAlias;
      checks.push({ id: 'C15', level: 'info', name: 'resample-filtered', params: { fs: fmtSi(rr.targetFs, 'Hz', 4), pass: fmtSi(aa.passHz, 'Hz', 4), stop: fmtSi(aa.stopHz, 'Hz', 4), atten: aa.attenDb, taps: aa.taps } });
    }
  }
  if (p.harmonicOverlapCount > 0) {
    // Overlapping harmonics are left out of THD and SINAD (E15); fewer harmonics, or another f0, avoid them.
    // U7h-2 (D45): on two tones the products that overlap, by name.
    const named = p.productOverlaps ? { words: 'fft.checks.C5im', params: { overlaps: p.harmonicOverlapCount, driftBins: 0, products: p.productOverlaps.join(', ') } } : null;
    checks.push({ id: 'C5', level: 'warn', params: { overlaps: p.harmonicOverlapCount, driftBins: 0 }, ...named, action: 'harmonics-count' });
  }
  if (Math.abs(p.mean) > p.peakAmp && p.peakAmp > 0) {
    const u = p.unit === 'none' ? '' : p.unit;
    checks.push({ id: 'C6', level: 'info', params: { dc: fmtSi(p.mean, u, 4), amp: fmtSi(p.peakAmp, u, 4) } });
  }
  if (p.parsevalRelError > 1e-9) {
    checks.push({ id: 'C7', level: 'error', params: { relErr: fmtSig(p.parsevalRelError, 3) } });
  }
  const peakAboveFloorDb = p.tone.dbv - p.spectrum.meanNoiseBinDbv;
  const secondSpurClose = !p.setup.twoToneMode && p.worstSpur !== null && p.worstSpur.dbc > -3;
  if (peakAboveFloorDb < 10 || secondSpurClose) {
    checks.push({
      id: 'C8',
      level: 'warn',
      params: { marginDb: r1(peakAboveFloorDb), reason: secondSpurClose ? 'multitone' : 'weak' },
      ...(secondSpurClose ? { action: 'two-tone' as const } : {}),
    });
  }
  if (p.setup.fullScale === null || Math.abs(p.fsCorrectionDb) > 6) {
    checks.push({
      id: 'C9',
      level: p.setup.fullScale === null ? 'info' : 'warn',
      params: { corrDb: Number(p.fsCorrectionDb.toFixed(2)), missingFs: p.setup.fullScale === null ? 1 : 0 },
      action: 'full-scale',
    });
  }
  if (p.sndrDb > 100) checks.push({ id: 'C11', level: 'info', params: { sndr: r1(p.sndrDb) } });
  if (p.nonFiniteCount > 0 || p.timeGrid.kind === 'gaps') {
    checks.push({
      id: 'C12',
      level: p.nonFiniteCount > 0 ? 'error' : 'warn',
      params: { nonFinite: p.nonFiniteCount, gaps: p.timeGrid.gapCount },
      action: 'record-clean',
    });
  }
  return checks;
}
