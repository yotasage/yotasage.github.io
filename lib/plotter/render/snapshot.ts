/**
 * The layout snapshot (P3b1): what the main thread needs of a `PlotLayout` once the data worker computes layouts
 * (P3b2/P3c). The traces become their ids, the axis domains and ticks are copied as plain data, and of the caches
 * only what the overlay and the hit tests read is kept (the histogram's bins for the readout, the eye's metrics);
 * the folded eye and the mini FFT stay in the worker (O2e: `eyePending` says the frame's eye is still being made).
 * A snapshot survives `structuredClone` and `postMessage` unchanged; `layoutOfSnapshot` gives a `PlotLayout` back
 * for the overlay code of today, given the resolved traces by id.
 */
import type { AxisDomain, PlotLayout, SubplotRect } from '../layout';
import type { HistogramData } from '../stats';
import type { EyeMetrics, TraceInfo } from '../types';

export const LAYOUT_SNAPSHOT_VERSION = 1;

export interface SubplotSnapshot extends Omit<SubplotRect, 'traces' | 'eyeLane'> {
  traceIds: string[];
}

export interface LayoutSnapshot
  extends Omit<PlotLayout, 'subplots' | 'cachedHistogram' | 'cachedHistograms' | 'cachedEye' | 'cachedMiniFft' | 'eyeNeeds' | 'cachedSpectrogram' | 'specNeeds' | 'specStale'> {
  v: typeof LAYOUT_SNAPSHOT_VERSION;
  subplots: SubplotSnapshot[];
  histogram: HistogramData | null;
  eyeMetrics: EyeMetrics | null;
  /** O2e: true when the frame's eye is not complete yet (its fold, mask or picture is being made: `eyeNeeds`). */
  eyePending?: boolean;
  /**
   * N7a: the drawn spectrogram's axes, colour range and method (the page's colour bar and readouts), and
   * `specPending` while the view's own is being made (the frame shows the last one stretched, or nothing).
   */
  spectrogram?: SpectrogramSummary | null;
  specPending?: boolean;
}

export interface SpectrogramSummary {
  tStart: number;
  tEnd: number;
  fMin: number;
  fMax: number;
  yLog: boolean;
  lo: number;
  hi: number;
  auto: { lo: number; hi: number };
  peak: number;
  palette: string;
  scale: string;
  reduce: string;
  window: string;
  fs: number;
  df: number;
  segment: number;
  hopUsed: number;
  perColumn: number;
  cols: number;
  rows: number;
}

const domainCopy = (d: AxisDomain): AxisDomain => ({
  min: d.min,
  max: d.max,
  log: d.log,
  ticks: d.ticks.map((t) => (t.minor === undefined ? { value: t.value, label: t.label } : { ...t })),
  minorTicks: d.minorTicks.slice(),
  ...(d.exp ? { exp: d.exp } : {}),
  ...(d.timeOrigin !== undefined ? { timeOrigin: d.timeOrigin } : {}),
});

/** A plain-data copy of the layout without samples (traces as ids). */
export function snapshotOf(layout: PlotLayout): LayoutSnapshot {
  const h = layout.cachedHistogram;
  return {
    v: LAYOUT_SNAPSHOT_VERSION,
    width: layout.width,
    height: layout.height,
    marginLeft: layout.marginLeft,
    marginRight: layout.marginRight,
    marginTop: layout.marginTop,
    marginBottom: layout.marginBottom,
    xDomain: domainCopy(layout.xDomain),
    subplots: layout.subplots.map((s) => {
      const out: SubplotSnapshot = {
        index: s.index,
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
        kind: s.kind,
        traceIds: s.traces.map((t) => t.config.id),
        yLeft: domainCopy(s.yLeft),
        yRight: s.yRight ? domainCopy(s.yRight) : null,
        yLeftLabel: s.yLeftLabel,
        yRightLabel: s.yRightLabel,
      };
      if (s.yLeftLabelRaw !== undefined) out.yLeftLabelRaw = s.yLeftLabelRaw;
      if (s.yRightLabelRaw !== undefined) out.yRightLabelRaw = s.yRightLabelRaw;
      if (s.fftXDomain !== undefined) out.fftXDomain = s.fftXDomain ? domainCopy(s.fftXDomain) : null;
      // N5: an eye lane's own X axis.
      if (s.xDomain) out.xDomain = domainCopy(s.xDomain);
      if (s.xPer !== undefined) out.xPer = s.xPer;
      if (s.xLabel !== undefined) out.xLabel = s.xLabel;
      if (s.xLabelRaw !== undefined) out.xLabelRaw = s.xLabelRaw;
      return out;
    }),
    isHistogram: layout.isHistogram,
    isEye: layout.isEye,
    isXY: layout.isXY,
    xLabel: layout.xLabel,
    ...(layout.xLabelRaw !== undefined ? { xLabelRaw: layout.xLabelRaw } : {}),
    histogram: h
      ? {
          edges: h.edges.slice(),
          centers: h.centers.slice(),
          heights: h.heights.slice(),
          mean: h.mean,
          std: h.std,
          binWidth: h.binWidth,
          totalCount: h.totalCount,
        }
      : null,
    eyeMetrics: layout.cachedEye?.metrics ? { ...layout.cachedEye.metrics } : null,
    ...(layout.eyeNeeds ? { eyePending: true } : {}),
    ...(layout.isSpectrogram ? { isSpectrogram: true, spectrogram: specSummary(layout), ...(layout.specNeeds ? { specPending: true } : {}) } : {}),
  };
}

function specSummary(layout: PlotLayout): SpectrogramSummary | null {
  const m = layout.cachedSpectrogram;
  if (!m) return null;
  const r = m.result;
  return {
    tStart: r.tStart,
    tEnd: r.tEnd,
    fMin: r.fMin,
    fMax: r.fMax,
    yLog: r.yLog,
    lo: m.lo,
    hi: m.hi,
    auto: { lo: r.auto.lo, hi: r.auto.hi },
    peak: r.peak,
    palette: m.palette,
    scale: r.scale,
    reduce: r.reduce,
    window: r.window,
    fs: r.fs,
    df: r.df,
    segment: r.segment,
    hopUsed: r.hopUsed,
    perColumn: r.perColumn,
    cols: r.cols,
    rows: r.rows,
  };
}

/**
 * A `PlotLayout` from a snapshot and the traces by id (ids not found are left out). The caches hold the snapshot's
 * histogram and eye metrics (no folded segments, no mini FFT).
 */
export function layoutOfSnapshot<T extends TraceInfo>(snap: LayoutSnapshot, traces: ReadonlyMap<string, T>): PlotLayout<T> {
  const { v: _v, subplots, histogram, eyeMetrics, eyePending: _p, spectrogram: _s, specPending: _sp, ...rest } = snap;
  return {
    ...rest,
    subplots: subplots.map(({ traceIds, ...s }) => ({
      ...s,
      traces: traceIds.map((id) => traces.get(id)).filter((t): t is T => !!t),
    })),
    cachedHistogram: histogram,
    cachedEye: eyeMetrics || snap.isEye ? { fold: null, metrics: eyeMetrics } : null,
  };
}
