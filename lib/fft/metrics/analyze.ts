// The FFT tool's analysis (runAnalysis, the worker's entry), split by stage (architecture.md §8, E43): record.ts (time
// grid, resampling, slice, statistics, time plot), spectrumStage.ts (first pass, Auto window, spectrum, CZT), tone.ts
// (peak, coherence D7, sine fit D10), measure.ts (lib/dsp/metrics.ts: regions D8, fill D9, spurs D11, harmonics E15,
// leakage limit), twoTone.ts (IMD, interleaving spurs), report.ts (checks) and metricsList.ts (figures of merit).

import { buildSignalSamples } from '../data/signal';
import { analyseTimeGrid, timeGridOf, uniformDataset } from '../data/timegrid';
import { buildSpectrumView } from '../dsp/spectrum';
import { analysisCounted, drain } from '../dsp/progress';
import { DEFAULT_WINDOW_PARAMS } from '../../dsp/windows';
import { SPUR_FALSE_ALARM } from '../../dsp/noise';
import type { AnalysisConditions, AnalysisResult, Conventions, ParsedDataset, ResampleReport, Setup, SignalDef, SignalUnit, SineFitInfo, TimeGrid } from '../types';
import { analysisPlan, enterPhase, type AnalysisPhaseName } from './analysisPlan';
import { measureSpectrum, type Measured } from './measure';
import { buildMetricsList } from './metricsList';
import { buildTimePlotSteps, MAX_FFT_N, plannedLength, plotKey, prepareRecordSteps, resampleTarget, sliceOf, statsKey, type PreparedRecord } from './record';
import { buildDiagnosticsChecks } from './report';
import { fmtSi } from '../format';
import { cztStage, spectrumKey, spectrumStageSteps, type SpectrumStage } from './spectrumStage';
import { KAISER_BETA } from '../../dsp/limits';
import type { StageCache } from './stageCache';
import { transformLength } from './tone';
import { interleaveStage, twoToneStage, type TwoToneResult } from './twoTone';
import { buildWindowView } from './windowView';

export { MAX_FFT_N };

export const DEFAULT_CONVENTIONS: Conventions = {
  harmonicsCount: 10,
  snrExcludesHarmonics: true,
  thdNegativeDb: true,
  enobFsCorrection: true,
  // D9: the noise under DC, the tone and the harmonics is filled in from the unclaimed bins' mean.
  noiseBinCompensation: true,
  coherenceTol: 1e-3,
  refImpedanceOhm: 50,
  dcBinsOverride: null,
  signalBinsOverride: null,
};

export function createDefaultSetup(overrides?: Partial<Setup>): Setup {
  return {
    fs: 100e6,
    start: 0,
    n: 8192,
    window: 'auto',
    windowParams: { ...DEFAULT_WINDOW_PARAMS },
    estimator: 'dft',
    welchSegments: 4,
    welchOverlap: 0.5,
    welchDetrend: 'mean',
    cztF1: null,
    cztF2: null,
    cztPoints: 512,
    fullScale: 2.0,
    bits: 12,
    f0Hint: null,
    band: null,
    inputGain: 1,
    powerWatts: null,
    interleaveChannels: 1,
    twoToneMode: false,
    resampleMethod: 'cubic',
    resampleFs: null,
    conventions: { ...DEFAULT_CONVENTIONS },
    ...overrides,
  };
}

export interface AnalysisInput {
  datasetName: string;
  signalLabel: string;
  unit: SignalUnit;
  time: Float64Array | null;
  samples: Float64Array;
  cmMonitor: Float64Array | null;
  setup: Setup;
  /** A3 (D14): the time grid of the original record and the report of its resampling, when `time` is resampled already. */
  timeGrid?: TimeGrid;
  resampled?: ResampleReport;
}

/** The sine fit as the result shows it: A·cos(2π f0 t + φ) + offset, φ at the first fitted sample. */
function sineFitInfo(s: SpectrumStage, fs: number): SineFitInfo | null {
  const f = s.est.fit;
  if (!f) return null;
  return {
    freqHz: (f.cycles * fs) / f.samples,
    cycles: f.cycles,
    amplitude: f.amplitude,
    offset: f.offset,
    phaseRad: Math.atan2(-f.b, f.a),
    sinadDb: f.sinadDb,
    iterations: f.iterations,
    converged: f.converged,
    samples: f.samples,
  };
}

function conditionsOf(s: SpectrumStage, m: Measured, rec: PreparedRecord, setup: Setup): AnalysisConditions {
  const df = s.raw.df;
  return {
    estimator: setup.estimator,
    transformN: transformLength(s.raw),
    recordN: rec.n,
    segments: s.raw.segmentsUsed,
    overlap: setup.estimator === 'welch' ? setup.welchOverlap : 0,
    window: s.kind,
    kaiserBeta: s.kind === 'kaiser' ? s.params.kaiserBeta : null,
    windowReason: s.reason,
    enbwBins: m.enbw,
    dof: m.nu,
    bandHz: [m.bins.bandStartBin * df, m.bins.bandEndBin * df],
    harmonics: Math.max(2, Math.min(50, Math.floor(setup.conventions.harmonicsCount))),
    noiseFill: setup.conventions.noiseBinCompensation,
    floor: { perBin: m.tm.floor, fewBins: m.tm.fewBins, spurFactor: m.tm.spurFactor, falseAlarm: SPUR_FALSE_ALARM },
    tone: {
      estimator: s.est.estimator,
      coherentBy: s.est.coherentBy,
      deltaBins: s.est.delta,
      sigmaDeltaBins: s.est.sigmaDelta,
      leakageDbc: s.est.leakageDbc,
      fitConverged: s.est.fit ? s.est.fit.converged : null,
      fitIterations: s.est.fit?.iterations ?? 0,
      fitSamples: s.est.fitSamples,
      hintStart: s.est.hintStart,
    },
  };
}

/** SNR, SINAD, THD, ENOB, noise densities, jitter and the figures of merit from the measurement. */
function figures(m: Measured, setup: Setup, fs: number, df: number) {
  const conv = setup.conventions;
  const tm = m.tm;
  const pSig = tm.signalPower;
  const pNoise = tm.noisePower;
  const pNoisePlusDist = pNoise + tm.harmonicPower;
  const snrDb = 10 * Math.log10(pSig / (conv.snrExcludesHarmonics ? pNoise : pNoisePlusDist));
  const sndrDb = tm.sinadDb;
  const thdRawDb = tm.thdDb;
  const peakAmp = m.tone.peakAmplitude;
  const fsCorrectionDb =
    conv.enobFsCorrection && setup.fullScale !== null && setup.fullScale > 0 && peakAmp > 0 ? 20 * Math.log10(setup.fullScale / (2 * peakAmp)) : 0;
  const bwHz = setup.band && setup.band[1] > setup.band[0] ? setup.band[1] - setup.band[0] : fs / 2;
  const gain = setup.inputGain > 0 ? setup.inputGain : 1;
  const enob = (sndrDb - 1.7609125905568124 + fsCorrectionDb) / 6.020599913279624;
  const pW = setup.powerWatts && setup.powerWatts > 0 ? setup.powerWatts : null;
  return {
    pSig,
    pNoisePlusDist,
    snrDb,
    sndrDb,
    thdDb: conv.thdNegativeDb ? thdRawDb : -thdRawDb,
    thdPercent: 100 * Math.sqrt(Math.max(0, tm.harmonicPower) / pSig),
    thdnDb: 10 * Math.log10(pNoisePlusDist / pSig),
    fsCorrectionDb,
    enob,
    bwHz,
    osr: bwHz > 0 ? fs / (2 * bwHz) : 1,
    intNoiseRms: Math.sqrt(pNoise) / gain,
    meanAsd: Math.sqrt(pNoise / (Math.max(1, tm.bandBins) * Math.max(1e-30, df))) / gain,
    equivJitterSec: m.tone.refinedFreqHz > 0 ? Math.pow(10, -snrDb / 20) / (2 * Math.PI * m.tone.refinedFreqHz) : null,
    pW,
    fomWalden: pW !== null && bwHz > 0 ? pW / (Math.pow(2, enob) * (2 * bwHz)) : null,
    fomSchreier: pW !== null && bwHz > 0 ? sndrDb + 10 * Math.log10(bwHz / pW) : null,
    sfdrDbc: tm.sfdr.dbc,
    sfdrDbfs: m.worstSpur && setup.fullScale ? 10 * Math.log10((setup.fullScale * setup.fullScale) / 8 / Math.max(1e-300, m.worstSpur.power)) : null,
  };
}

/** The checks and the figures-of-merit list. */
function report(input: AnalysisInput, s: SpectrumStage, m: Measured, rec: PreparedRecord, two: TwoToneResult, ilv: ReturnType<typeof interleaveStage>, fs: number) {
  const setup = input.setup;
  const spectrum = buildSpectrumView(s.raw, setup.fullScale, setup.bits, setup.conventions.refImpedanceOhm, m.noiseMask, setup.inputGain);
  const f = figures(m, setup, fs, s.raw.df);
  const st = rec.stats;
  const checks = buildDiagnosticsChecks({
    tone: m.tone,
    resolvedWindow: s.kind,
    windowReason: s.reason,
    windowMetrics: s.raw.windowMetrics,
    toneBins: m.bins.signalBins,
    dcEnd: m.bins.dcEnd,
    binsLen: s.raw.power.length,
    deltaBins: s.est.delta,
    leakageDbc: s.est.leakageDbc,
    leakage: m.leakage,
    clippedPercent: st.clippedPercent,
    clippedCount: st.clippedCount,
    fsHalf: rec.fsHalf,
    max: st.max,
    min: st.min,
    mean: st.mean,
    peakAmp: m.tone.peakAmplitude,
    unit: input.unit,
    resampleReport: rec.resample,
    sndrDb: f.sndrDb,
    fs,
    harmonicOverlapCount: m.harmonics.filter((h) => h.leftOut === 'overlap').length,
    parsevalRelError: s.raw.parsevalRelError,
    spectrum,
    setup,
    worstSpur: m.worstSpur,
    fsCorrectionDb: f.fsCorrectionDb,
    nonFiniteCount: st.nonFiniteCount,
    timeGrid: rec.timeGrid,
  });
  const metrics = buildMetricsList({
    unit: input.unit,
    setup,
    conv: setup.conventions,
    tone: m.tone,
    secondTone: two.secondTone,
    toneBins: m.bins.signalBins,
    noise: m.noise,
    bwHz: f.bwHz,
    osr: f.osr,
    n: rec.n,
    df: s.raw.df,
    noiseBinCount: m.bins.noiseBinCount,
    sndrDb: f.sndrDb,
    enob: f.enob,
    fsCorrectionDb: f.fsCorrectionDb,
    snrDb: f.snrDb,
    thdnDb: f.thdnDb,
    pNoisePlusDist: f.pNoisePlusDist,
    pSig: f.pSig,
    harmonicsCount: Math.max(2, Math.min(50, Math.floor(setup.conventions.harmonicsCount))),
    thdDb: f.thdDb,
    thdPercent: f.thdPercent,
    harmonics: m.harmonics,
    sfdrDbc: f.sfdrDbc,
    sfdrDbfs: f.sfdrDbfs,
    worstSpur: m.worstSpur,
    worstNonHarmonicSpur: m.worstNonHarmonicSpur,
    spectrum,
    nsdDbfsHz: spectrum.meanNoiseBinDbfs !== null ? spectrum.meanNoiseBinDbfs - 10 * Math.log10(Math.max(1e-30, s.raw.df)) : null,
    meanAsd: f.meanAsd,
    intNoiseRms: f.intNoiseRms,
    equivJitterSec: f.equivJitterSec,
    mean: st.mean,
    peakToPeak: st.peakToPeak,
    acRms: st.acRms,
    clippedPercent: st.clippedPercent,
    imd3Dbc: two.imd3Dbc,
    imd2Dbc: two.imd2Dbc,
    oip3Dbm: two.oip3Dbm,
    iip3Dbm: two.iip3Dbm,
    rRef: setup.conventions.refImpedanceOhm > 0 ? setup.conventions.refImpedanceOhm : 50,
    mCh: Math.max(1, Math.min(32, Math.floor(setup.interleaveChannels))),
    interleaveSpurs: ilv,
    fomWalden: f.fomWalden,
    fomSchreier: f.fomSchreier,
    pW: f.pW,
  });
  return { spectrum, checks, metrics };
}

/** The phases whose work the record's cache holds (P1a): the plan counts them as free (E49). */
function cachedPhases(input: AnalysisInput, setup: Setup, timeGrid: TimeGrid, cache: StageCache): Set<AnalysisPhaseName> {
  const out = new Set<AnalysisPhaseName>();
  if (timeGrid.kind === 'nonuniform' && input.time && !input.resampled) return out;
  const fs = input.resampled ? input.resampled.targetFs : setup.fs > 0 ? setup.fs : (timeGrid.fs ?? 1);
  const { start, n } = sliceOf(input.samples.length, setup);
  if (cache.get(statsKey(start, n, setup, input.resampled ?? null))) out.add('stats');
  if (cache.get(plotKey(!!input.time, fs))) out.add('timeplot');
  const at = `${start}|${n}`;
  if (setup.window === 'auto') {
    if (cache.get(spectrumKey(at, fs, setup, 'kaiser', { ...setup.windowParams, kaiserBeta: KAISER_BETA.max }))) out.add('probe');
  } else if (cache.get(spectrumKey(at, fs, setup, setup.window, setup.windowParams))) out.add('spectrum');
  return out;
}

/**
 * Main entry point: time grid and resampling, the record, the first pass and the window (Auto: D7, D8), the tone and
 * its sine fit (D10), the measurement (D8, D9, D11, E15), IMD, interleaving spurs, checks, figures of merit, the CZT
 * zoom, the time plot and the window view.
 */
export function runAnalysis(input: AnalysisInput): AnalysisResult {
  return drain(runAnalysisSteps(input, null));
}

/**
 * `runAnalysis` in slices (P1a, E34): yields between stages, Welch segments and record slices so a job can stop at the
 * next one; `cache` (one record's, stageCache.ts) keeps the statistics, the time plot and every spectrum (E48).
 */
export function* runAnalysisSteps(input: AnalysisInput, cache: StageCache | null): Generator<void, AnalysisResult> {
  const tStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { setup } = input;
  const timeGrid = input.timeGrid ?? analyseTimeGrid(input.time);
  // O3c: the phases' shares for a counted analysis (in the FFT tool's worker; analysisPlan.ts), else nothing.
  const rows = input.samples.length;
  const plan = analysisCounted()
    ? analysisPlan({
        cached: cache ? cachedPhases(input, setup, timeGrid, cache) : undefined,
        rows,
        resample: timeGrid.kind === 'nonuniform' && !!input.time && !input.resampled,
        n: plannedLength(rows, setup),
        estimator: setup.estimator,
        probe: setup.window === 'auto',
        window: setup.window,
        twoTone: setup.twoToneMode,
        interleave: setup.interleaveChannels > 1,
        welchSegments: setup.welchSegments,
        welchOverlap: setup.welchOverlap,
        cztPoints: setup.cztPoints,
      })
    : null;
  const rec = yield* prepareRecordSteps(input, setup, timeGrid, plan, cache);
  const { fs, n, start } = rec;
  const s = yield* spectrumStageSteps(rec.clean, fs, setup, plan, cache ? { cache, at: `${start}|${n}` } : null);
  enterPhase(plan, 'metrics');
  yield;
  const m = measureSpectrum(s.raw, s.kind, s.params, s.est, setup);
  yield;
  const two = twoToneStage(s.raw, s.kind, s.params, m, setup, fs);
  const ilv = interleaveStage(s.raw, m, setup, fs);
  yield;
  const { spectrum, checks, metrics } = report(input, s, m, rec, two, ilv, fs);
  yield;
  const cztView = setup.estimator === 'czt' ? cztStage(rec.clean, fs, setup, s, m.tone.refinedFreqHz, plan) : undefined;
  if (cztView?.cut) {
    checks.push({
      id: 'C13',
      level: 'warn',
      params: { f1: fmtSi(setup.cztF1 ?? cztView.f1, 'Hz'), f2: fmtSi(setup.cztF2 ?? cztView.f2, 'Hz'), nyquist: fmtSi(fs / 2, 'Hz') },
      name: 'czt-range-cut',
    });
  }
  enterPhase(plan, 'timeplot');
  yield;
  const timePlot = yield* buildTimePlotSteps(rec.timeFull, fs, rec.samplesFull, rec.cmFull, start, n, cache);
  yield;
  const st = rec.stats;
  const windowView = buildWindowView({
    estimator: setup.estimator,
    kind: s.kind,
    params: s.params,
    fs,
    raw: s.raw,
    record: rec.clean,
    start,
    time: rec.timeFull,
    peakAbs: Math.max(Math.abs(st.min), Math.abs(st.max)),
    tone: m.tone,
    detrend: setup.welchDetrend,
  });
  const tEndMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    datasetName: input.datasetName,
    signalLabel: input.signalLabel,
    unit: input.unit,
    // The window parameters the analysis used (Auto: its Kaiser β).
    setup: { ...setup, fs, start, n, windowParams: s.params },
    resolvedWindow: s.kind,
    windowMetrics: s.raw.windowMetrics,
    timeGrid,
    resample: rec.resample,
    tone: m.tone,
    secondTone: two.secondTone,
    bins: m.bins,
    harmonics: m.harmonics,
    worstSpur: m.worstSpur,
    worstNonHarmonicSpur: m.worstNonHarmonicSpur,
    topSpurs: m.topSpurs,
    imTones: two.imTones,
    interleaveSpurs: ilv,
    stats: { ...st, parsevalRelError: s.raw.parsevalRelError },
    metrics,
    checks,
    spectrum,
    timePlot,
    windowView,
    conditions: conditionsOf(s, m, rec, setup),
    sineFit: sineFitInfo(s, fs),
    leakage: m.leakage,
    noise: m.noise,
    cztView,
    computeMs: Math.max(0.1, tEndMs - tStartMs),
  };
}

/** Convenience wrapper that extracts the active signal from a ParsedDataset and runs analysis. */
export function analyzeDataset(dataset: ParsedDataset, signal: SignalDef, setup: Setup): AnalysisResult {
  return drain(analyzeDatasetSteps(dataset, signal, setup, null));
}

/** `analyzeDataset` in slices with one record's cache (P1a; the analysis core, lib/fft/worker/core.ts). */
export function* analyzeDatasetSteps(dataset: ParsedDataset, signal: SignalDef, setup: Setup, cache: StageCache | null, grid?: TimeGrid): Generator<void, AnalysisResult> {
  // D14 (A3): a non-uniform time column is resampled once per dataset, method and rate (cached), not per analysis.
  const timeCol = signal.timeCol;
  const time = timeCol !== null ? (dataset.data[timeCol] ?? null) : null;
  // `grid`: the grid of a time column the core holds as its first time and step (core.ts).
  const timeGrid = grid ?? timeGridOf(time);
  let source = dataset;
  let resampled: ResampleReport | undefined;
  if (timeCol !== null && time && timeGrid.kind === 'nonuniform' && timeGrid.fs !== null) {
    const cols = signal.kind !== 'single' && signal.colB !== null ? [signal.colA, signal.colB] : [signal.colA];
    const u = uniformDataset(dataset, timeCol, cols, setup.resampleMethod, resampleTarget(setup, timeGrid, setup.fs > 0 ? setup.fs : 1));
    source = u.dataset;
    resampled = u.report;
  }
  // The active signal (P1a: no copy for a plain column; a pair's difference kept with the record).
  type Built = ReturnType<typeof buildSignalSamples>;
  let built = cache?.get<Built>('signal');
  if (!built) {
    yield;
    built = buildSignalSamples(source, signal);
    const own = (a: Float64Array | null) => (a && !source.data.includes(a) ? a.byteLength : 0);
    cache?.set('signal', built, 64 + own(built.samples) + own(built.cmMonitor));
    yield;
  }
  return yield* runAnalysisSteps({
    datasetName: dataset.name,
    signalLabel: built.label,
    unit: signal.unit,
    time: built.time,
    samples: built.samples,
    cmMonitor: built.cmMonitor,
    setup,
    // The grid of the dataset's time column is cached per array (timeGridOf): not scanned again per analysis (P1a).
    timeGrid,
    ...(resampled ? { resampled } : {}),
  }, cache);
}
