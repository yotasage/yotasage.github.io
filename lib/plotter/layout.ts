/**
 * Backend-neutral Matplotlib-grade layout, tick generation, auto-range,
 * coordinate mapping, and min/max envelope decimation.
 * Shared identically by the Canvas 2D renderer, Vector SVG exporter,
 * PDF exporter, and interactive cursor/zoom hit-testing.
 */

import { MiniFftResult, computeMiniFft } from './miniFft';
import { arraySeries, traceAxis, traceWindowY, traceXRange, traceYRange } from './traceData';
import { AUTO_Y_PAD } from './fitY';
import { HistogramData, computeHistogram } from './stats';
import { clockOrigin, hasClock } from './clock';
import { canCarryPrefix, formatTickValue, linearTicks, logTicks, prefixedAxisLabel, tickFontPx, toSuperscript, type TickMark, type TickOptions } from './ticks';
import { CursorState, EyeConfig, EyeMetrics, FigureConfig, ResolvedTrace, TickFormatMode, TraceInfo } from './types';
import { cachedEyeFold, eyeFoldNow, type EyeFold, type EyeImageWant } from './worker/eyeFold';
import { cachedSpectrogram as cachedSpectrogramOf, lastSpectrogram, sameViewSpectrogram, spectrogramNow, specWant, type SpecMade, type SpecWant } from './worker/specCache';
import { SPEC_MAX_COLS, SPEC_MAX_ROWS, SPECTROGRAM_CONFIG_DEFAULTS } from './specConfig';
import { specFreqLog } from './specScale';
import { mapPxToValue, mapValueToPx, pickModeTrace } from './layoutMap';
import { pickModeTraces } from './modeTraces';
import { sharedHistograms, type HistTrace } from './histMulti';
import { eyeLanesLayout, type EyeLane } from './eyeLanes';

export { formatTickValue, type TickMark } from './ticks';
// O4c: the pixel mapping and the mode's trace live in layoutMap.ts, so the page (which needs only these) does not load
// the layout and what it computes with (the eye fold, the histogram, the mini FFT).
export { mapPxToValue, mapValueToPx, pickModeTrace };

export interface AxisDomain {
  min: number;
  max: number;
  log: boolean;
  ticks: TickMark[];
  minorTicks: number[];
  /** The power of ten the tick labels are divided by, its SI prefix in the axis label (U4a); 0 or absent when none. */
  exp?: number;
  /** O4a: the epoch second of the value 0 when the X ticks and readouts show clock time (`clock.ts`). */
  timeOrigin?: number;
}

export interface SubplotRect<T extends TraceInfo = ResolvedTrace> {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'analog' | 'digital' | 'fft';
  traces: T[];
  yLeft: AxisDomain;
  yRight: AxisDomain | null;
  yLeftLabel: string;
  yRightLabel: string;
  /** The labels before the SI prefix of the ticks went in (U4a; code exports plot in base units); absent when equal. */
  yLeftLabelRaw?: string;
  yRightLabelRaw?: string;
  fftXDomain?: AxisDomain | null;
  /** N5: a lane's own X axis (the eye's lanes, eyeLanes.ts); absent: the figure's `xDomain`. */
  xDomain?: AxisDomain;
  /**
   * F1: an eye lane's X per X of the figure (its range over the first lane's): the figure's X values (zoom, cursors) are
   * the first lane's and each lane shows them at the same share of its own range (layoutMap.ts `laneValueX`).
   */
  xPer?: number;
  xLabel?: string;
  xLabelRaw?: string;
  /** N5: the eye lane's settings and fold (several eye lanes only; not in snapshots). */
  eyeLane?: EyeLane;
}

/** A layout; the page's (P3c3b) holds `PageTrace`s, which have no samples. */
export interface PlotLayout<T extends TraceInfo = ResolvedTrace> {
  width: number;
  height: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  xDomain: AxisDomain;
  subplots: SubplotRect<T>[];
  isHistogram: boolean;
  isEye: boolean;
  isXY: boolean;
  xLabel: string;
  /** `xLabel` before the SI prefix of the ticks went in (U4a); absent when equal. */
  xLabelRaw?: string;
  cachedHistogram?: HistogramData | null;
  /** N5: several traces' histograms on shared bins with their statistics (two or more traces chosen), else absent. */
  cachedHistograms?: HistTrace[] | null;
  /** The eye's fold (eyeFold.ts; null while it is held, being made, or in a snapshot, which keeps the metrics only). */
  cachedEye?: { fold: EyeFold | null; metrics: EyeMetrics | null } | null;
  cachedMiniFft?: MiniFftResult | null;
  /**
   * O2e, the data core's frames only (`eyeAsync`): what the eye still needs before it can be drawn (its fold, its
   * mask, its persistence picture), made in steps by the core's `eyePrep` job; absent when it is all there.
   */
  eyeNeeds?: EyeNeeds | null;
  /** N7a: Spectrogram mode (time on X, frequency on the left Y). */
  isSpectrogram?: boolean;
  /**
   * N7a: the lane's spectrogram (worker/specCache.ts): the view's own, or with `specStale` the trace's last one, drawn
   * stretched while `specNeeds` (the data core's frames, `eyeAsync`) is made by the core's `specPrep` job.
   */
  cachedSpectrogram?: SpecMade | null;
  specStale?: boolean;
  specNeeds?: SpecWant | null;
}

/** O2e: what a frame's eye waits for (layout.ts and scene/figure.ts fill it; core.ts makes it in steps). */
export interface EyeNeeds {
  trace: ResolvedTrace;
  eye: EyeConfig;
  fold: boolean;
  mask: boolean;
  /** The persistence picture of the frame's domain and size (known once the fold is there). */
  image: EyeImageWant | null;
}

/** O2e: how the layout and the scene get the eye's fold, mask and picture. */
export interface EyeLayoutOptions {
  /** Only what is kept (eyeFold.ts); what is missing goes to `PlotLayout.eyeNeeds` (the data core's frames). Default:
   * made at once (exports, tests, the page's direct drawing). */
  eyeAsync?: boolean;
}

/** N7a: a trace's sample rate (1 / its mean step), 0 when it has fewer than two samples. */
function sampleRateOf(tr: ResolvedTrace): number {
  const a = traceAxis(tr);
  if (a.kind === 'uniform') return a.dt > 0 ? 1 / a.dt : 0;
  const x = a.values;
  const n = x.length;
  return n > 1 && x[n - 1] > x[0] ? (n - 1) / (x[n - 1] - x[0]) : 0;
}

/**
 * Results computed from a trace's arrays (histogram, eye, mini FFT) per (x, y, settings), so a layout per pan
 * frame reads them instead of recomputing; the entries go with the arrays.
 */
/** N5: the last shared histogram (by the traces' arrays and the settings). */
let histMemo: { ys: Float64Array[]; key: string; value: HistTrace[] | null } | null = null;

function sharedHistMemo(traces: ResolvedTrace[], bins: number, density: boolean): HistTrace[] | null {
  const ys = traces.map((t) => t.y);
  const key = `${traces.map((t) => t.config.id).join('|')}|${bins}|${density}`;
  if (histMemo && histMemo.key === key && histMemo.ys.length === ys.length && histMemo.ys.every((y, i) => y === ys[i])) return histMemo.value;
  // A channel's times are finite, so only bare arrays have their X read (histMulti.ts `histStats`).
  const value = sharedHistograms(traces.map((t) => ({ id: t.config.id, x: t.axis ? null : t.x, y: t.y })), bins, density);
  histMemo = { ys, key, value };
  return value;
}

const DATA_MEMO = new WeakMap<Float64Array, Map<string, { x: Float64Array; value: unknown }>>();

function memoOnData<T>(x: Float64Array, y: Float64Array, key: string, run: () => T): T {
  let byKey = DATA_MEMO.get(y);
  if (!byKey) {
    byKey = new Map();
    DATA_MEMO.set(y, byKey);
  }
  const hit = byKey.get(key);
  if (hit && hit.x === x) return hit.value as T;
  const value = run();
  if (byKey.size > 8) byKey.clear();
  byKey.set(key, { x, value });
  return value;
}

/** Matplotlib-style "nice numbers" linear tick locator (1, 2, 2.5, 5 × 10^k). */
export function niceLinearTicks(
  minVal: number,
  maxVal: number,
  targetCount = 6,
  fmt: TickFormatMode = 'si'
): {
  ticks: TickMark[];
  minorTicks: number[];
} {
  let lo = minVal;
  let hi = maxVal;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { ticks: [], minorTicks: [] };
  if (hi <= lo) {
    const pad = Math.abs(lo) > 0 ? Math.abs(lo) * 0.1 : 1;
    lo -= pad;
    hi += pad;
  }
  const span = hi - lo;
  const rawStep = span / Math.max(2, targetCount);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / mag;
  const niceMult = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  const step = niceMult * mag;

  const first = Math.ceil(lo / step - 1e-9) * step;
  const ticks: TickMark[] = [];
  for (let v = first; v <= hi + step * 1e-6 && ticks.length < 24; v += step) {
    const clean = Math.abs(v) < step * 1e-9 ? 0 : v;
    ticks.push({ value: clean, label: formatTickValue(clean, fmt) });
  }

  const minorStep = niceMult === 5 ? step / 5 : step / 4;
  const minorTicks: number[] = [];
  const firstMinor = Math.ceil(lo / minorStep - 1e-9) * minorStep;
  for (let v = firstMinor; v <= hi + minorStep * 1e-6 && minorTicks.length < 100; v += minorStep) {
    minorTicks.push(v);
  }
  return { ticks, minorTicks };
}

/** Decade logarithmic tick locator with 2..9 minor ticks per decade. */
export function niceLogTicks(
  minVal: number,
  maxVal: number,
  fmt: TickFormatMode = 'si'
): {
  ticks: TickMark[];
  minorTicks: number[];
} {
  const lo = Math.max(1e-18, minVal);
  const hi = Math.max(lo * 1.1, maxVal);
  const dMin = Math.floor(Math.log10(lo));
  const dMax = Math.ceil(Math.log10(hi));
  const spanDec = Math.max(1, dMax - dMin);
  const stepDec = spanDec > 7 ? 2 : 1;

  const ticks: TickMark[] = [];
  const minorTicks: number[] = [];
  for (let d = dMin; d <= dMax; d++) {
    const base = Math.pow(10, d);
    if ((d - dMin) % stepDec === 0 && base >= lo * 0.999 && base <= hi * 1.001) {
      const label = d >= -12 && d <= 12 ? formatTickValue(base, fmt) : `10${toSuperscript(d)}`;
      ticks.push({ value: base, label });
    }
    if (spanDec <= 8) {
      for (let m = 2; m <= 9; m++) {
        const mv = m * base;
        if (mv > lo && mv < hi) minorTicks.push(mv);
      }
    }
  }
  return { ticks, minorTicks };
}

/**
 * Generate nice linear ticks in a custom display coordinate range [dispMin, dispMax]
 * mapped onto the underlying full data range [dataMin, dataMax], then project tick
 * positions back into data coordinates for the currently visible [viewMin, viewMax] window.
 */
export function buildRemappedTicks(
  viewMin: number,
  viewMax: number,
  dataMin: number,
  dataMax: number,
  displayRange: [number, number],
  targetCount: number,
  fmt: TickFormatMode,
  axis?: AxisTickOptions | null
): { ticks: TickMark[]; minorTicks: number[]; exp?: number } {
  const dataSpan = dataMax - dataMin;
  const [dispMin, dispMax] = displayRange;
  const dispSpan = dispMax - dispMin;
  if (
    !Number.isFinite(dataSpan) ||
    Math.abs(dataSpan) < 1e-24 ||
    !Number.isFinite(dispSpan) ||
    Math.abs(dispSpan) < 1e-24
  ) {
    return axis ? linearTicks(viewMin, viewMax, { ...axis, fmt }) : niceLinearTicks(viewMin, viewMax, targetCount, fmt);
  }
  const toDisp = (v: number) => dispMin + ((v - dataMin) / dataSpan) * dispSpan;
  const toData = (d: number) => dataMin + ((d - dispMin) / dispSpan) * dataSpan;
  const dLo = Math.min(toDisp(viewMin), toDisp(viewMax));
  const dHi = Math.max(toDisp(viewMin), toDisp(viewMax));
  const disp = axis ? linearTicks(dLo, dHi, { ...axis, fmt, timeOrigin: null }) : { ...niceLinearTicks(dLo, dHi, targetCount, fmt), exp: 0 };
  return {
    ticks: disp.ticks.map((tk) => ({ value: toData(tk.value), label: tk.label })),
    minorTicks: disp.minorTicks.map((mv) => toData(mv)),
    exp: disp.exp,
  };
}

/**
 * Envelope min/max decimation of bare arrays (exports of derived data, tests): `drawSeries` over a sampled axis,
 * exact at every column edge. Page traces use `traceSeries` (`traceData.ts`), which needs no copies.
 */
export function decimateSeries(
  x: Float64Array,
  y: Float64Array,
  xMin: number,
  xMax: number,
  maxBuckets: number
): { xs: number[]; ys: number[] } {
  if (Math.min(x.length, y.length) === 0) return { xs: [], ys: [] };
  const r = arraySeries(x, y, xMin, xMax, maxBuckets);
  return { xs: Array.from(r.xs), ys: Array.from(r.ys) };
}

/** How an axis's ticks are laid out (U4a): its length, direction, font and label; without one the old fixed-count rules apply. */
export type AxisTickOptions = Omit<TickOptions, 'fmt'>;

function buildDomain(
  minRaw: number,
  maxRaw: number,
  log: boolean,
  padFrac: number,
  targetTicks: number,
  fmt: TickFormatMode = 'si',
  remap?: { dataMin: number; dataMax: number; displayRange: [number, number] } | null,
  axis?: AxisTickOptions | null
): AxisDomain {
  let lo = minRaw;
  let hi = maxRaw;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = log ? 1 : 0;
    hi = log ? 100 : 1;
  }
  if (log) {
    lo = Math.max(lo, 1e-18);
    hi = Math.max(hi, lo * 1.1);
    const { ticks, minorTicks } = axis ? logTicks(lo, hi, { ...axis, fmt }) : niceLogTicks(lo, hi, fmt);
    return { min: lo, max: hi, log: true, ticks, minorTicks };
  }
  if (hi <= lo) {
    const pad = Math.abs(lo) > 0 ? Math.abs(lo) * 0.1 : 1;
    lo -= pad;
    hi += pad;
  } else if (padFrac > 0) {
    const pad = (hi - lo) * padFrac;
    lo -= pad;
    hi += pad;
  }
  const t: { ticks: TickMark[]; minorTicks: number[]; exp?: number } = remap
    ? buildRemappedTicks(lo, hi, remap.dataMin, remap.dataMax, remap.displayRange, targetTicks, fmt, axis)
    : axis
      ? linearTicks(lo, hi, { ...axis, fmt })
      : niceLinearTicks(lo, hi, targetTicks, fmt);
  return { min: lo, max: hi, log: false, ticks: t.ticks, minorTicks: t.minorTicks, ...(t.exp ? { exp: t.exp } : {}) };
}

/** Resolve active axis bounds from optional user-configured [min|null, max|null] home bounds. */
export function applyPartialLimits(
  autoMin: number,
  autoMax: number,
  partial: [number | null, number | null] | null | undefined
): [number, number] | null {
  if (!partial) return null;
  const [pMin, pMax] = partial;
  if (pMin === null && pMax === null) return null;
  const lo = pMin !== null && Number.isFinite(pMin) ? pMin : autoMin;
  const hi = pMax !== null && Number.isFinite(pMax) ? pMax : autoMax;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return null;
  return [lo, hi];
}

/** Compute complete multi-subplot layout with exact domains and pixel boxes. */
export function computePlotLayout(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number,
  cursors?: CursorState,
  opts: EyeLayoutOptions = {}
): PlotLayout {
  let visible = traces.filter((t) => t.config.visible);
  const isHistogram = figure.mode === 'histogram';
  const isEye = figure.mode === 'eye';
  const isXY = figure.mode === 'xy';
  const isSpec = figure.mode === 'spectrogram';
  // Histogram, Eye and Spectrogram draw the first trace of their subplot: put the chosen one first (F15).
  if (isHistogram || isEye || isSpec) {
    const pick = pickModeTrace(visible, figure);
    if (pick && pick !== visible[0]) visible = [pick, ...visible.filter((t) => t !== pick)];
  }

  // Determine subplot groupings
  const groups = new Map<number, ResolvedTrace[]>();
  if (figure.mode === 'digital') {
    const digitalTraces = visible.filter((t) => t.kind === 'digital');
    const analogTraces = visible.filter((t) => t.kind === 'analog');
    if (digitalTraces.length > 0) groups.set(0, digitalTraces);
    if (analogTraces.length > 0) groups.set(digitalTraces.length > 0 ? 1 : 0, analogTraces);
  } else if (figure.subplotMode === 'stacked' && !isHistogram && !isEye && !isXY && !isSpec) {
    for (const tr of visible) {
      const idx = tr.config.subplot;
      const list = groups.get(idx) ?? [];
      list.push(tr);
      groups.set(idx, list);
    }
    // If all traces ended up in subplot 0 in stacked mode, split each trace into its own subplot (up to 4)
    if (groups.size <= 1 && visible.length > 1) {
      groups.clear();
      visible.forEach((tr, i) => {
        const slot = Math.min(3, i);
        const list = groups.get(slot) ?? [];
        list.push(tr);
        groups.set(slot, list);
      });
    }
  } else {
    groups.set(0, visible);
  }

  const orderedKeys = Array.from(groups.keys()).sort((a, b) => a - b);
  if (orderedKeys.length === 0) orderedKeys.push(0);

  // Check if any subplot has right Y axis or digital lane labels
  const hasRightAxis =
    !isHistogram &&
    !isEye &&
    !isSpec &&
    orderedKeys.some((k) =>
      (groups.get(k) ?? []).some((t) => t.kind === 'analog' && t.config.yAxis === 'right')
    );
  const hasDigitalSubplot = orderedKeys.some((k) => {
    const list = groups.get(k) ?? [];
    return list.length > 0 && list.every((t) => t.kind === 'digital');
  });

  const showXLabel = figure.showXLabel !== false;
  const showYLabel = figure.showYLabel !== false;
  const showXTicks = figure.showXTicks !== false;
  const showYTicks = figure.showYTicks !== false;
  const xFmt: TickFormatMode = figure.xTickFormat ?? 'si';
  const yFmt: TickFormatMode = figure.yTickFormat ?? 'si';

  const marginLeft = hasDigitalSubplot
    ? 108
    : (showYLabel ? 26 : 6) + (showYTicks ? 48 : 10);
  // N7a: Spectrogram mode keeps room for its colour bar (scene/displaySpec.ts).
  const marginRight = hasRightAxis ? (showYLabel ? 26 : 6) + (showYTicks ? 48 : 10) : isSpec ? 64 : 24;
  const marginTop = figure.title ? 46 : figure.legendPos === 'outside-top' && figure.showLegend ? 38 : 20;
  const marginBottom = (showXLabel ? 24 : 6) + (showXTicks ? 28 : 10);

  // Compute global X range (using cached array bounds & caching histogram/eye once per layout)
  let dataXMin = Infinity;
  let dataXMax = -Infinity;
  const xLog = figure.xScale === 'log' && !isHistogram && !isEye && !isXY;
  let xLabel = figure.xLabel;
  let cachedHistogram: HistogramData | null = null;
  let cachedHistograms: HistTrace[] | null = null;
  let cachedEye: { fold: EyeFold | null; metrics: EyeMetrics | null } | null = null;
  let eyeNeeds: EyeNeeds | null = null;

  const modeTraces = isHistogram || isEye ? pickModeTraces(visible, figure) : [];
  if (isEye && modeTraces.length > 1) {
    // N5: one lane per trace, each with its own X axis (eyeLanes.ts).
    const lanes = eyeLanesLayout({
      lanes: modeTraces,
      figure,
      width,
      height,
      margins: { left: marginLeft, right: marginRight, top: marginTop, bottom: marginBottom },
      tickFont: tickFontPx(figure.fontSize),
      async: !!opts.eyeAsync,
      domain: buildDomain,
    });
    return {
      width,
      height,
      marginLeft,
      marginRight,
      marginTop,
      marginBottom,
      xDomain: lanes.xDomain,
      subplots: lanes.subplots,
      isHistogram,
      isEye,
      isXY,
      xLabel: lanes.xLabel,
      ...(lanes.xLabelRaw !== undefined ? { xLabelRaw: lanes.xLabelRaw } : {}),
      cachedHistogram: null,
      cachedEye: lanes.cachedEye,
      cachedMiniFft: null,
      ...(lanes.eyeNeeds ? { eyeNeeds: lanes.eyeNeeds } : {}),
    };
  }
  if (isHistogram && modeTraces.length > 1) {
    // N5: every chosen trace on the same bins over the union of their ranges (histMulti.ts).
    cachedHistograms = sharedHistMemo(modeTraces, figure.histogram.bins, figure.histogram.density);
    cachedHistogram = cachedHistograms?.[0]?.data ?? null;
    if (cachedHistogram) {
      dataXMin = cachedHistogram.edges[0];
      dataXMax = cachedHistogram.edges[cachedHistogram.edges.length - 1];
    }
    const units = new Set(modeTraces.map((t) => t.config.unit ?? ''));
    const names = modeTraces.map((t) => t.config.label).join(', ');
    const unit = units.size === 1 ? [...units][0] : '';
    xLabel = unit ? `${names} [${unit}]` : names;
  } else if (isHistogram && visible.length > 0) {
    const hy = visible[0].y;
    cachedHistogram = memoOnData(hy, hy, `hist|${figure.histogram.bins}|${figure.histogram.density}`, () =>
      computeHistogram(hy, figure.histogram.bins, figure.histogram.density)
    );
    if (cachedHistogram) {
      dataXMin = cachedHistogram.edges[0];
      dataXMax = cachedHistogram.edges[cachedHistogram.edges.length - 1];
    }
    xLabel = visible[0].config.unit
      ? `${visible[0].config.label} [${visible[0].config.unit}]`
      : visible[0].config.label;
  } else if (isEye) {
    dataXMin = 0;
    dataXMax = Math.max(1e-15, figure.eye.uiPeriod * Math.max(1, figure.eye.uiSpan));
    // O2d: while the page measures the UI (`eye.hold`, eyeHold.ts) the axes are drawn and nothing is folded.
    // O2e: the fold is shared (eyeFold.ts); in the data core's frames it is made in steps by its `eyePrep` job.
    if (figure.eye.hold) cachedEye = { fold: null, metrics: null };
    else if (visible.length > 0) {
      const fold = opts.eyeAsync ? cachedEyeFold(visible[0], figure.eye) : eyeFoldNow(visible[0], figure.eye);
      cachedEye = { fold, metrics: fold?.metrics ?? null };
      if (!fold) eyeNeeds = { trace: visible[0], eye: figure.eye, fold: true, mask: !!figure.eye.mask?.enabled, image: null };
    }
  } else if (isXY && visible.length >= 2) {
    const xSrc = visible.find((t) => t.config.id === figure.xyXTraceId) ?? visible[0];
    const xb = traceYRange(xSrc, false);
    dataXMin = xb.min;
    dataXMax = xb.max;
    xLabel = xSrc.config.unit ? `${xSrc.config.label} [${xSrc.config.unit}]` : xSrc.config.label;
  } else {
    for (const tr of visible) {
      const xb = traceXRange(tr, xLog);
      if (xb.min < dataXMin) dataXMin = xb.min;
      if (xb.max > dataXMax) dataXMax = xb.max;
    }
  }

  let xMin = dataXMin;
  let xMax = dataXMax;
  const homeXResolved = applyPartialLimits(dataXMin, dataXMax, figure.homeXLim);
  if (figure.xLim && Number.isFinite(figure.xLim[0]) && Number.isFinite(figure.xLim[1])) {
    xMin = figure.xLim[0];
    xMax = figure.xLim[1];
  } else if (homeXResolved) {
    xMin = homeXResolved[0];
    xMax = homeXResolved[1];
  }

  const xRemap =
    !xLog &&
    figure.xDisplayRange &&
    Number.isFinite(dataXMin) &&
    Number.isFinite(dataXMax) &&
    dataXMax > dataXMin
      ? {
          dataMin: homeXResolved ? homeXResolved[0] : dataXMin,
          dataMax: homeXResolved ? homeXResolved[1] : dataXMax,
          displayRange: figure.xDisplayRange,
        }
      : null;

  const tickFont = tickFontPx(figure.fontSize);
  const xAxisLen = Math.max(120, width - marginLeft - marginRight);
  // Clock time on X (X4, O4a): a reader's timestamp origin gives date and time ticks (ticks.ts `timeTicks`) unless the
  // visitor chose Seconds from start (`clock.ts` `clockOrigin`); with seconds the label carries its unit.
  const timeOrigin = !xRemap ? clockOrigin(figure) : null;
  if (hasClock(figure) && !isXY && !isHistogram && !isEye && xLabel) {
    if (timeOrigin !== null) xLabel = xLabel.replace(/\s*\[s\]$/, '');
    else if (!/[\])]\s*$/.test(xLabel)) xLabel = `${xLabel} [s]`;
  }
  const xPrefixable = showXLabel && timeOrigin === null && canCarryPrefix(xLabel);
  const xDomain = buildDomain(xMin, xMax, xLog, 0, width < 520 ? 5 : 8, xFmt, xRemap, {
    lengthPx: xAxisLen,
    fontPx: tickFont,
    prefixInLabel: xPrefixable,
    timeOrigin,
  });
  if (timeOrigin !== null) xDomain.timeOrigin = timeOrigin;
  const xLabelRaw = xLabel;
  if (xPrefixable && xDomain.exp) xLabel = prefixedAxisLabel(xLabel, xDomain.exp, xFmt);

  // Optional docked Live Mini-FFT bottom subplot
  let cachedMiniFft: MiniFftResult | null = null;
  const fftTargetTrace =
    figure.miniFft?.enabled && !isHistogram && !isEye && !isXY && !isSpec
      ? visible.find((t) => t.kind === 'analog' && t.config.id === figure.miniFft?.traceId) ??
        visible.find((t) => t.kind === 'analog') ??
        null
      : null;
  if (fftTargetTrace && figure.miniFft?.enabled) {
    const useCursors = figure.miniFft.window === 'cursors' && cursors?.enabled;
    const fMin = useCursors ? Math.min(cursors.a, cursors.b) : undefined;
    const fMax = useCursors ? Math.max(cursors.a, cursors.b) : undefined;
    const { x: fx, y: fy } = fftTargetTrace;
    cachedMiniFft = memoOnData(fx, fy, `fft|${fMin}|${fMax}`, () => computeMiniFft(fx, fy, { xMin: fMin, xMax: fMax }));
  }
  const hasMiniFft = Boolean(cachedMiniFft && fftTargetTrace);

  // Allocate vertical space among subplots (honoring custom draggable height weights)
  const gapY = hasMiniFft ? 26 : 18;
  const totalSlots = orderedKeys.length + (hasMiniFft ? 1 : 0);
  const availH = Math.max(80, height - marginTop - marginBottom - gapY * (totalSlots - 1));
  const availW = Math.max(120, width - marginLeft - marginRight);

  const weights = orderedKeys.map((k, sIdx) => {
    const customW = figure.subplotConfigs?.[sIdx]?.heightWeight;
    if (typeof customW === 'number' && Number.isFinite(customW) && customW > 0.15) {
      return customW;
    }
    const list = groups.get(k) ?? [];
    const isDig = list.length > 0 && list.every((t) => t.kind === 'digital');
    return isDig ? Math.max(1.2, list.length * 0.36) : 1;
  });
  if (hasMiniFft) weights.push(0.75);
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const subplots: SubplotRect[] = [];
  let curY = marginTop;

  orderedKeys.forEach((key, sIdx) => {
    const subTraces = groups.get(key) ?? [];
    const h = (availH * weights[sIdx]) / totalWeight;
    const isDig = subTraces.length > 0 && subTraces.every((t) => t.kind === 'digital');
    const subCfg = figure.subplotConfigs?.[sIdx];

    let yLMin = Infinity;
    let yLMax = -Infinity;
    let yRMin = Infinity;
    let yRMax = -Infinity;
    let hasRight = false;

    if (isHistogram && subTraces.length > 0) {
      const hist = cachedHistogram ?? computeHistogram(subTraces[0].y, figure.histogram.bins, figure.histogram.density);
      yLMin = 0;
      let top = hist ? Math.max(...hist.heights, 1e-6) : 1e-6;
      for (const h of cachedHistograms ?? []) top = Math.max(top, ...h.data.heights);
      yLMax = hist ? top * 1.12 : 1;
    } else if (isEye && subTraces.length > 0) {
      // The folded values' range (kept with the fold); none while it is held or being made.
      const fold = cachedEye?.fold;
      if (fold && fold.folded.count > 0) {
        yLMin = fold.yMin;
        yLMax = fold.yMax;
      }
    } else if (isSpec && subTraces.length > 0) {
      // N7a: frequency from 0 (log: one bin) to half the sample rate.
      const fs = sampleRateOf(subTraces[0]);
      const seg = figure.spectrogram?.segment ?? SPECTROGRAM_CONFIG_DEFAULTS.segment;
      const yLogSpec = specFreqLog(figure);
      if (fs > 0) {
        yLMin = yLogSpec ? fs / seg : 0;
        yLMax = fs / 2;
      }
    } else if (!isDig) {
      const xyXId = isXY ? (figure.xyXTraceId ?? subTraces[0]?.config.id) : null;
      const isFullXRange = !figure.xLim && !homeXResolved;
      for (const tr of subTraces) {
        if (isXY && subTraces.length >= 2 && tr.config.id === xyXId) continue;
        const isRight = tr.config.yAxis === 'right';
        if (isRight) hasRight = true;
        const isLogAxis = isRight ? figure.yRightScale === 'log' : figure.yLeftScale === 'log';

        // Whole record (or XY): the transformed bounds from the pyramid; zoomed: the window's (F7). Both exact.
        const yb = isXY || isFullXRange ? traceYRange(tr, isLogAxis) : traceWindowY(tr, xDomain.min, xDomain.max, isLogAxis);
        if (isRight) {
          if (yb.min < yRMin) yRMin = yb.min;
          if (yb.max > yRMax) yRMax = yb.max;
        } else {
          if (yb.min < yLMin) yLMin = yb.min;
          if (yb.max > yLMax) yLMax = yb.max;
        }
      }
    } else {
      yLMin = 0;
      yLMax = Math.max(1, subTraces.length);
    }

    const dataYLMin = yLMin;
    const dataYLMax = yLMax;
    const homeYResolved =
      sIdx === 0 && !isDig && !isHistogram
        ? applyPartialLimits(dataYLMin, dataYLMax, figure.homeYLeftLim)
        : null;
    const subExplicitY =
      orderedKeys.length > 1 && !isDig && !isHistogram ? subCfg?.yLeftLim ?? null : null;
    const explicitYL =
      Boolean(subExplicitY) || (sIdx === 0 && !isDig && !isHistogram && Boolean(figure.yLeftLim || homeYResolved));

    if (subExplicitY && Number.isFinite(subExplicitY[0]) && Number.isFinite(subExplicitY[1]) && subExplicitY[1] > subExplicitY[0]) {
      yLMin = subExplicitY[0];
      yLMax = subExplicitY[1];
    } else if (sIdx === 0 && figure.yLeftLim && !isDig && !isHistogram) {
      yLMin = figure.yLeftLim[0];
      yLMax = figure.yLeftLim[1];
    } else if (homeYResolved) {
      yLMin = homeYResolved[0];
      yLMax = homeYResolved[1];
    }
    // A lane's own right limits with several lanes (O1a: Fit Y per lane), else the figure's on lane 0.
    const subExplicitYR = orderedKeys.length > 1 && hasRight ? subCfg?.yRightLim ?? null : null;
    let explicitYR = false;
    if (subExplicitYR && Number.isFinite(subExplicitYR[0]) && Number.isFinite(subExplicitYR[1]) && subExplicitYR[1] > subExplicitYR[0]) {
      yRMin = subExplicitYR[0];
      yRMax = subExplicitYR[1];
      explicitYR = true;
    } else if (sIdx === 0 && figure.yRightLim && hasRight) {
      yRMin = figure.yRightLim[0];
      yRMax = figure.yRightLim[1];
      explicitYR = true;
    }

    const leftPad =
      explicitYL || isHistogram || isSpec || figure.mode === 'bar' || figure.mode === 'stem' ? 0 : AUTO_Y_PAD;
    const yLeftLog = isSpec ? specFreqLog(figure) : (subCfg?.yLeftScale ?? figure.yLeftScale) === 'log' && !isDig && !isHistogram;
    const yRemap =
      sIdx === 0 &&
      !yLeftLog &&
      !isDig &&
      figure.yDisplayRange &&
      Number.isFinite(dataYLMin) &&
      Number.isFinite(dataYLMax) &&
      dataYLMax > dataYLMin
        ? {
            dataMin: homeYResolved ? homeYResolved[0] : dataYLMin,
            dataMax: homeYResolved ? homeYResolved[1] : dataYLMax,
            displayRange: figure.yDisplayRange,
          }
        : null;

    const leftUnits = Array.from(
      new Set(subTraces.filter((t) => t.config.yAxis === 'left' && t.config.unit).map((t) => t.config.unit))
    );
    const rightUnits = Array.from(
      new Set(subTraces.filter((t) => t.config.yAxis === 'right' && t.config.unit).map((t) => t.config.unit))
    );

    const yLeftLabelRaw = isHistogram
      ? figure.histogram.density
        ? 'Probability Density'
        : 'Count'
      : isSpec
        ? 'Frequency [Hz]'
      : subCfg?.yLeftLabel
        ? subCfg.yLeftLabel
        : orderedKeys.length === 1 && figure.yLeftLabel
          ? figure.yLeftLabel
          : isDig
            ? ''
            : leftUnits.length === 1
              ? `${subTraces[0]?.config.label ?? 'Value'} [${leftUnits[0]}]`
              : subTraces[0]?.config.label ?? figure.yLeftLabel;

    const yRightLabelRaw =
      orderedKeys.length === 1 && figure.yRightLabel
        ? figure.yRightLabel
        : rightUnits.length === 1
          ? `[${rightUnits[0]}]`
          : '';

    const yLeft = buildDomain(
      yLMin,
      yLMax,
      yLeftLog,
      leftPad,
      Math.max(3, Math.round(h / 54)),
      yFmt,
      yRemap,
      { lengthPx: h, vertical: true, fontPx: tickFont, prefixInLabel: showYLabel && canCarryPrefix(yLeftLabelRaw) }
    );
    const yRight = hasRight
      ? buildDomain(
          yRMin,
          yRMax,
          figure.yRightScale === 'log',
          explicitYR ? 0 : AUTO_Y_PAD,
          Math.max(3, Math.round(h / 54)),
          yFmt,
          null,
          { lengthPx: h, vertical: true, fontPx: tickFont, prefixInLabel: showYLabel && canCarryPrefix(yRightLabelRaw) }
        )
      : null;

    const yLeftLabel = yLeft.exp ? prefixedAxisLabel(yLeftLabelRaw, yLeft.exp, yFmt) : yLeftLabelRaw;
    const yRightLabel = yRight?.exp ? prefixedAxisLabel(yRightLabelRaw, yRight.exp, yFmt) : yRightLabelRaw;

    subplots.push({
      index: sIdx,
      x: marginLeft,
      y: curY,
      width: availW,
      height: h,
      kind: isDig ? 'digital' : 'analog',
      traces: subTraces,
      yLeft,
      yRight,
      yLeftLabel,
      yRightLabel,
      ...(yLeftLabel !== yLeftLabelRaw ? { yLeftLabelRaw } : {}),
      ...(yRightLabel !== yRightLabelRaw ? { yRightLabelRaw } : {}),
    });

    curY += h + gapY;
  });

  if (hasMiniFft && cachedMiniFft && fftTargetTrace) {
    const fftH = (availH * weights[weights.length - 1]) / totalWeight;
    let dbMin = Infinity;
    let dbMax = -Infinity;
    for (let i = 1; i < cachedMiniFft.magDb.length; i++) {
      const v = cachedMiniFft.magDb[i];
      if (v < dbMin) dbMin = v;
      if (v > dbMax) dbMax = v;
    }
    if (!Number.isFinite(dbMax)) dbMax = 0;
    dbMin = Math.max(dbMax - 110, Number.isFinite(dbMin) ? dbMin : dbMax - 80);
    const fMax = cachedMiniFft.freqs[cachedMiniFft.freqs.length - 1] || 1;
    subplots.push({
      index: orderedKeys.length,
      x: marginLeft,
      y: curY,
      width: availW,
      height: fftH,
      kind: 'fft',
      traces: [fftTargetTrace],
      yLeft: buildDomain(dbMin, dbMax + 6, false, 0, Math.max(3, Math.round(fftH / 44)), 'plain', null, { lengthPx: fftH, vertical: true, fontPx: tickFont }),
      yRight: null,
      yLeftLabel: 'FFT [dB]',
      yRightLabel: '',
      fftXDomain: buildDomain(0, fMax, false, 0, width < 520 ? 5 : 7, xFmt, null, { lengthPx: availW, fontPx: tickFont }),
    });
  }

  // N7a: the spectrogram of the view at the lane's size (kept, made now, or the last one while the core makes it).
  let cachedSpectrogram: SpecMade | null = null;
  let specNeeds: SpecWant | null = null;
  let specStale = false;
  const specLane = isSpec ? subplots.find((sp) => sp.kind === 'analog' && sp.traces.length > 0) : undefined;
  if (specLane && specLane.traces[0].kind === 'analog') {
    const yl = specLane.yLeft;
    const want = specWant(specLane.traces[0], figure.spectrogram, xDomain.min, xDomain.max, yl.min, yl.max, yl.log, Math.min(SPEC_MAX_COLS, specLane.width), Math.min(SPEC_MAX_ROWS, specLane.height));
    cachedSpectrogram = cachedSpectrogramOf(want);
    if (!cachedSpectrogram) {
      if (opts.eyeAsync) {
        specNeeds = want;
        cachedSpectrogram = lastSpectrogram(specLane.traces[0].config.id);
        specStale = !!cachedSpectrogram;
      } else cachedSpectrogram = sameViewSpectrogram(want) ?? spectrogramNow(want);
    }
  }

  return {
    width,
    height,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    xDomain,
    subplots,
    isHistogram,
    isEye,
    isXY,
    xLabel,
    ...(xLabel !== xLabelRaw ? { xLabelRaw } : {}),
    cachedHistogram,
    ...(cachedHistograms ? { cachedHistograms } : {}),
    cachedEye,
    cachedMiniFft,
    ...(eyeNeeds ? { eyeNeeds } : {}),
    ...(isSpec ? { isSpectrogram: true, cachedSpectrogram, ...(specStale ? { specStale } : {}), ...(specNeeds ? { specNeeds } : {}) } : {}),
  };
}
