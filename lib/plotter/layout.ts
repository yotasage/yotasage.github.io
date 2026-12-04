/**
 * Backend-neutral Matplotlib-grade layout, tick generation, auto-range,
 * coordinate mapping, and min/max envelope decimation.
 * Shared identically by the Canvas 2D renderer, Vector SVG exporter,
 * PDF exporter, and interactive cursor/zoom hit-testing.
 */

import { FoldedEyeSegment, computeEyeDiagram } from './measurements';
import { MiniFftResult, computeMiniFft } from './miniFft';
import { decimateWithPyramid, pyramidRangeMinMax } from './pyramid';
import { HistogramData, computeHistogram } from './stats';
import { CursorState, EyeMetrics, FigureConfig, ResolvedTrace, TickFormatMode } from './types';

export interface TickMark {
  value: number;
  label: string;
  minor?: boolean;
}

export interface AxisDomain {
  min: number;
  max: number;
  log: boolean;
  ticks: TickMark[];
  minorTicks: number[];
}

export interface SubplotRect {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'analog' | 'digital' | 'fft';
  traces: ResolvedTrace[];
  yLeft: AxisDomain;
  yRight: AxisDomain | null;
  yLeftLabel: string;
  yRightLabel: string;
  fftXDomain?: AxisDomain | null;
}

export interface PlotLayout {
  width: number;
  height: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  xDomain: AxisDomain;
  subplots: SubplotRect[];
  isHistogram: boolean;
  isEye: boolean;
  isXY: boolean;
  xLabel: string;
  cachedHistogram?: HistogramData | null;
  cachedEye?: { segments: FoldedEyeSegment[]; metrics: EyeMetrics | null } | null;
  cachedMiniFft?: MiniFftResult | null;
}

/**
 * Apply non-destructive per-trace transforms (xOffset deskew, yGain, yOffset) and
 * figure-level waterfall stacking offset without mutating source Float64Arrays.
 */
export function applyTraceTransforms(
  traces: ResolvedTrace[],
  figure: Pick<FigureConfig, 'waterfallOffset'>
): ResolvedTrace[] {
  const wf = figure.waterfallOffset ?? 0;
  let analogRank = 0;
  return traces.map((tr) => {
    if (tr.kind !== 'analog') return tr;
    const rank = tr.config.visible ? analogRank++ : 0;
    const xOff = tr.config.xOffset ?? 0;
    const yGain = tr.config.yGain ?? 1;
    const yOff = (tr.config.yOffset ?? 0) + (tr.config.visible ? rank * wf : 0);
    const hasX = Number.isFinite(xOff) && xOff !== 0;
    const hasY = (Number.isFinite(yGain) && yGain !== 1) || (Number.isFinite(yOff) && yOff !== 0);
    if (!hasX && !hasY) return tr;
    let nextX = tr.x;
    let nextY = tr.y;
    if (hasX) {
      nextX = new Float64Array(tr.x.length);
      for (let i = 0; i < tr.x.length; i++) nextX[i] = tr.x[i] + xOff;
    }
    if (hasY) {
      nextY = new Float64Array(tr.y.length);
      for (let i = 0; i < tr.y.length; i++) nextY[i] = tr.y[i] * yGain + yOff;
    }
    return { ...tr, x: nextX, y: nextY };
  });
}

export interface ArrayBounds {
  min: number;
  max: number;
  posMin: number;
  monotonicAsc: boolean;
  /** Every value is finite (no NaN or ±Infinity), so a binary search finds the exact window. */
  allFinite: boolean;
}

const ARRAY_BOUNDS_CACHE = new WeakMap<Float64Array, ArrayBounds>();

/** Min, max, smallest positive value, sortedness and finiteness of an array, cached per array (shared with the minimap). */
export function getArrayBounds(arr: Float64Array): ArrayBounds {
  const hit = ARRAY_BOUNDS_CACHE.get(arr);
  if (hit) return hit;
  let min = Infinity;
  let max = -Infinity;
  let posMin = Infinity;
  let monotonicAsc = true;
  let allFinite = true;
  let prev = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!Number.isFinite(v)) {
      allFinite = false;
      continue;
    }
    if (v < min) min = v;
    if (v > max) max = v;
    if (v > 0 && v < posMin) posMin = v;
    if (v < prev) monotonicAsc = false;
    prev = v;
  }
  const bounds: ArrayBounds = { min, max, posMin, monotonicAsc, allFinite };
  ARRAY_BOUNDS_CACHE.set(arr, bounds);
  return bounds;
}

function binarySearchLo(x: Float64Array, target: number): number {
  let lo = 0;
  let hi = x.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (x[mid] < target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function binarySearchHi(x: Float64Array, target: number): number {
  let lo = 0;
  let hi = x.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x[mid] > target) hi = mid;
    else lo = mid + 1;
  }
  return hi;
}

/**
 * Min and max of the finite `y` whose `x` lies in [xMin, xMax], for a sorted, finite `x` (F7). On a log axis
 * only positive values count: the pyramid answers when the window's minimum is positive, otherwise null (the
 * caller scans). Null too when `y` is too short for a pyramid.
 */
export function windowMinMax(
  x: Float64Array,
  y: Float64Array,
  n: number,
  xMin: number,
  xMax: number,
  positiveOnly: boolean
): { min: number; max: number } | null {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (x[mid] < xMin) lo = mid + 1;
    else hi = mid;
  }
  const i0 = lo;
  hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (x[mid] <= xMax) lo = mid + 1;
    else hi = mid;
  }
  const r = pyramidRangeMinMax(y, i0, lo - 1);
  if (!r) return null;
  if (positiveOnly && !(r.min > 0)) return r.max === -Infinity ? r : null;
  return r;
}

/**
 * Results computed from a trace's arrays (histogram, eye, mini FFT) per (x, y, settings), so a layout per pan
 * frame reads them instead of recomputing; the entries go with the arrays.
 */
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

const SI_TICK_PREFIXES: Array<{ exp: number; sym: string }> = [
  { exp: 12, sym: 'T' },
  { exp: 9, sym: 'G' },
  { exp: 6, sym: 'M' },
  { exp: 3, sym: 'k' },
  { exp: 0, sym: '' },
  { exp: -3, sym: 'm' },
  { exp: -6, sym: 'µ' },
  { exp: -9, sym: 'n' },
  { exp: -12, sym: 'p' },
  { exp: -15, sym: 'f' },
];

function toSuperscript(n: number): string {
  const map: Record<string, string> = {
    '-': '⁻',
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
  };
  return String(n)
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('');
}

/** Format a tick value cleanly according to the configured axis format mode. */
export function formatTickValue(val: number, fmt: TickFormatMode = 'si'): string {
  if (!Number.isFinite(val)) return '';
  if (Math.abs(val) < 1e-18) return '0';
  const abs = Math.abs(val);

  if (fmt === 'plain') {
    if (abs >= 1e-4 && abs < 1e7) {
      return String(Number(val.toPrecision(4)));
    }
    return val.toExponential(2);
  }

  if (fmt === 'sci') {
    const exp = Math.floor(Math.log10(abs));
    const mant = Number((val / Math.pow(10, exp)).toPrecision(3));
    if (exp === 0) return String(mant);
    return `${mant}e${exp}`;
  }

  if (abs >= 1e-2 && abs < 1e3) {
    return String(Number(val.toPrecision(4)));
  }

  if (abs >= 1e-15 && abs < 1e15) {
    const exp3 = Math.floor(Math.log10(abs) / 3) * 3;
    const entry = SI_TICK_PREFIXES.find((p) => p.exp === exp3);
    if (entry) {
      const scaled = val / Math.pow(10, entry.exp);
      const clean = Number(scaled.toPrecision(4));
      const sym = fmt === 'si-ascii' && entry.sym === 'µ' ? 'u' : entry.sym;
      return `${clean}${sym}`;
    }
  }

  const exp = Math.floor(Math.log10(abs));
  const mant = val / Math.pow(10, exp);
  const mantClean = Number(mant.toPrecision(3));
  if (Math.abs(mantClean - 1) < 1e-6) return `10${toSuperscript(exp)}`;
  if (Math.abs(mantClean + 1) < 1e-6) return `-10${toSuperscript(exp)}`;
  return `${mantClean}×10${toSuperscript(exp)}`;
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
  fmt: TickFormatMode
): { ticks: TickMark[]; minorTicks: number[] } {
  const dataSpan = dataMax - dataMin;
  const [dispMin, dispMax] = displayRange;
  const dispSpan = dispMax - dispMin;
  if (
    !Number.isFinite(dataSpan) ||
    Math.abs(dataSpan) < 1e-24 ||
    !Number.isFinite(dispSpan) ||
    Math.abs(dispSpan) < 1e-24
  ) {
    return niceLinearTicks(viewMin, viewMax, targetCount, fmt);
  }
  const toDisp = (v: number) => dispMin + ((v - dataMin) / dataSpan) * dispSpan;
  const toData = (d: number) => dataMin + ((d - dispMin) / dispSpan) * dataSpan;
  const dLo = Math.min(toDisp(viewMin), toDisp(viewMax));
  const dHi = Math.max(toDisp(viewMin), toDisp(viewMax));
  const { ticks: dispTicks, minorTicks: dispMinor } = niceLinearTicks(dLo, dHi, targetCount, fmt);
  return {
    ticks: dispTicks.map((tk) => ({ value: toData(tk.value), label: tk.label })),
    minorTicks: dispMinor.map((mv) => toData(mv)),
  };
}

export function mapValueToPx(val: number, domain: AxisDomain, startPx: number, sizePx: number, invert = false): number {
  let frac: number;
  if (domain.log) {
    const lo = Math.log10(Math.max(domain.min, 1e-18));
    const hi = Math.log10(Math.max(domain.max, domain.min * 1.01, 1e-17));
    const v = Math.log10(Math.max(val, 1e-18));
    frac = hi > lo ? (v - lo) / (hi - lo) : 0.5;
  } else {
    const span = domain.max - domain.min;
    frac = span > 0 ? (val - domain.min) / span : 0.5;
  }
  return invert ? startPx + (1 - frac) * sizePx : startPx + frac * sizePx;
}

export function mapPxToValue(px: number, domain: AxisDomain, startPx: number, sizePx: number, invert = false): number {
  const rawFrac = sizePx > 0 ? (px - startPx) / sizePx : 0;
  const frac = invert ? 1 - rawFrac : rawFrac;
  if (domain.log) {
    const lo = Math.log10(Math.max(domain.min, 1e-18));
    const hi = Math.log10(Math.max(domain.max, domain.min * 1.01, 1e-17));
    return Math.pow(10, lo + frac * (hi - lo));
  }
  return domain.min + frac * (domain.max - domain.min);
}

/** Envelope min/max decimation preserving peaks & transients at pixel resolution. */
export function decimateSeries(
  x: Float64Array,
  y: Float64Array,
  xMin: number,
  xMax: number,
  maxBuckets: number
): { xs: number[]; ys: number[] } {
  const n = Math.min(x.length, y.length);
  if (n === 0) return { xs: [], ys: [] };

  const pyr = decimateWithPyramid(x, y, xMin, xMax, maxBuckets);
  if (pyr) {
    return { xs: Array.from(pyr.xs), ys: Array.from(pyr.ys) };
  }

  // O(log N) binary search visible window (with 1-sample margin on each side) for monotonic X
  let lo = 0;
  let hi = n - 1;
  const xBounds = getArrayBounds(x);
  if (xBounds.monotonicAsc && n > 16) {
    if (Number.isFinite(xMin) && xMin > x[0]) {
      lo = Math.max(0, binarySearchLo(x, xMin));
    }
    if (Number.isFinite(xMax) && xMax < x[n - 1]) {
      hi = Math.min(n - 1, binarySearchHi(x, xMax));
    }
    if (hi < lo) hi = lo;
  } else {
    while (lo < n - 1 && x[lo + 1] < xMin) lo++;
    while (hi > lo && x[hi - 1] > xMax) hi--;
  }

  const visCount = hi - lo + 1;
  if (visCount <= maxBuckets * 2) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = lo; i <= hi; i++) {
      if (Number.isFinite(x[i]) && Number.isFinite(y[i])) {
        xs.push(x[i]);
        ys.push(y[i]);
      }
    }
    return { xs, ys };
  }

  const bucketSize = visCount / maxBuckets;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let b = 0; b < maxBuckets; b++) {
    const start = lo + Math.floor(b * bucketSize);
    const end = Math.min(hi, lo + Math.floor((b + 1) * bucketSize) - 1);
    let minVal = Infinity;
    let maxVal = -Infinity;
    let minIdx = start;
    let maxIdx = start;
    for (let i = start; i <= end; i++) {
      const v = y[i];
      if (!Number.isFinite(v)) continue;
      if (v < minVal) {
        minVal = v;
        minIdx = i;
      }
      if (v > maxVal) {
        maxVal = v;
        maxIdx = i;
      }
    }
    if (Number.isFinite(minVal) && Number.isFinite(maxVal)) {
      if (minIdx <= maxIdx) {
        xs.push(x[minIdx], x[maxIdx]);
        ys.push(minVal, maxVal);
      } else {
        xs.push(x[maxIdx], x[minIdx]);
        ys.push(maxVal, minVal);
      }
    }
  }
  return { xs, ys };
}

function buildDomain(
  minRaw: number,
  maxRaw: number,
  log: boolean,
  padFrac: number,
  targetTicks: number,
  fmt: TickFormatMode = 'si',
  remap?: { dataMin: number; dataMax: number; displayRange: [number, number] } | null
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
    const { ticks, minorTicks } = niceLogTicks(lo, hi, fmt);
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
  const { ticks, minorTicks } = remap
    ? buildRemappedTicks(lo, hi, remap.dataMin, remap.dataMax, remap.displayRange, targetTicks, fmt)
    : niceLinearTicks(lo, hi, targetTicks, fmt);
  return { min: lo, max: hi, log: false, ticks, minorTicks };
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

/**
 * The trace Histogram or Eye mode draws (F15): the figure's chosen trace when it is visible, else the first visible
 * one. `null` in other modes or when nothing is visible.
 */
export function pickModeTrace<T extends { config: { id: string; visible: boolean } }>(
  traces: readonly T[],
  figure: Pick<FigureConfig, 'mode' | 'histogram' | 'eye'>
): T | null {
  const chosen =
    figure.mode === 'histogram' ? figure.histogram.traceId : figure.mode === 'eye' ? figure.eye.traceId : undefined;
  if (chosen === undefined) return null;
  const visible = traces.filter((t) => t.config.visible);
  return (chosen ? visible.find((t) => t.config.id === chosen) : undefined) ?? visible[0] ?? null;
}

/** Compute complete multi-subplot layout with exact domains and pixel boxes. */
export function computePlotLayout(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number,
  cursors?: CursorState
): PlotLayout {
  let visible = traces.filter((t) => t.config.visible);
  const isHistogram = figure.mode === 'histogram';
  const isEye = figure.mode === 'eye';
  const isXY = figure.mode === 'xy';
  // Histogram and Eye draw the first trace of their subplot: put the chosen one first (F15).
  if (isHistogram || isEye) {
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
  } else if (figure.subplotMode === 'stacked' && !isHistogram && !isEye && !isXY) {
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
  const marginRight = hasRightAxis ? (showYLabel ? 26 : 6) + (showYTicks ? 48 : 10) : 24;
  const marginTop = figure.title ? 46 : figure.legendPos === 'outside-top' && figure.showLegend ? 38 : 20;
  const marginBottom = (showXLabel ? 24 : 6) + (showXTicks ? 28 : 10);

  // Compute global X range (using cached array bounds & caching histogram/eye once per layout)
  let dataXMin = Infinity;
  let dataXMax = -Infinity;
  const xLog = figure.xScale === 'log' && !isHistogram && !isEye && !isXY;
  let xLabel = figure.xLabel;
  let cachedHistogram: HistogramData | null = null;
  let cachedEye: { segments: FoldedEyeSegment[]; metrics: EyeMetrics | null } | null = null;

  if (isHistogram && visible.length > 0) {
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
    if (visible.length > 0) {
      const { x: ex, y: ey } = visible[0];
      cachedEye = memoOnData(ex, ey, `eye|${JSON.stringify(figure.eye)}`, () => computeEyeDiagram(ex, ey, figure.eye));
    }
  } else if (isXY && visible.length >= 2) {
    const xSrc = visible.find((t) => t.config.id === figure.xyXTraceId) ?? visible[0];
    const xb = getArrayBounds(xSrc.y);
    dataXMin = xb.min;
    dataXMax = xb.max;
    xLabel = xSrc.config.unit ? `${xSrc.config.label} [${xSrc.config.unit}]` : xSrc.config.label;
  } else {
    for (const tr of visible) {
      const xb = getArrayBounds(tr.x);
      const lo = xLog ? xb.posMin : xb.min;
      if (lo < dataXMin) dataXMin = lo;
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

  const xDomain = buildDomain(xMin, xMax, xLog, 0, width < 520 ? 5 : 8, xFmt, xRemap);

  // Optional docked Live Mini-FFT bottom subplot
  let cachedMiniFft: MiniFftResult | null = null;
  const fftTargetTrace =
    figure.miniFft?.enabled && !isHistogram && !isEye && !isXY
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
      yLMax = hist ? Math.max(...hist.heights, 1e-6) * 1.12 : 1;
    } else if (isEye && subTraces.length > 0) {
      const eyeData = cachedEye ?? computeEyeDiagram(subTraces[0].x, subTraces[0].y, figure.eye);
      for (const seg of eyeData.segments) {
        for (const v of seg.y) {
          if (v < yLMin) yLMin = v;
          if (v > yLMax) yLMax = v;
        }
      }
    } else if (!isDig) {
      const xyXId = isXY ? (figure.xyXTraceId ?? subTraces[0]?.config.id) : null;
      const isFullXRange = !figure.xLim && !homeXResolved;
      for (const tr of subTraces) {
        if (isXY && subTraces.length >= 2 && tr.config.id === xyXId) continue;
        const isRight = tr.config.yAxis === 'right';
        if (isRight) hasRight = true;
        const isLogAxis = isRight ? figure.yRightScale === 'log' : figure.yLeftScale === 'log';

        if (isXY || isFullXRange) {
          const yb = getArrayBounds(tr.y);
          const lo = isLogAxis ? yb.posMin : yb.min;
          if (isRight) {
            if (lo < yRMin) yRMin = lo;
            if (yb.max > yRMax) yRMax = yb.max;
          } else {
            if (lo < yLMin) yLMin = lo;
            if (yb.max > yLMax) yLMax = yb.max;
          }
        } else {
          // Use binary-search index range for zoomed X windows
          const xb = getArrayBounds(tr.x);
          const n = Math.min(tr.x.length, tr.y.length);
          // A sorted, finite X axis: the window's min and max come from the pyramid (F7), exact.
          const win = xb.monotonicAsc && xb.allFinite && n > 16 ? windowMinMax(tr.x, tr.y, n, xDomain.min, xDomain.max, isLogAxis) : null;
          if (win) {
            if (isRight) {
              if (win.min < yRMin) yRMin = win.min;
              if (win.max > yRMax) yRMax = win.max;
            } else {
              if (win.min < yLMin) yLMin = win.min;
              if (win.max > yLMax) yLMax = win.max;
            }
            continue;
          }
          let start = 0;
          let end = n - 1;
          if (xb.monotonicAsc && n > 16) {
            start = Math.max(0, binarySearchLo(tr.x, xDomain.min));
            end = Math.min(n - 1, binarySearchHi(tr.x, xDomain.max));
          }
          for (let i = start; i <= end; i++) {
            const xv = tr.x[i];
            const yv = tr.y[i];
            if (!Number.isFinite(yv)) continue;
            if (xv < xDomain.min || xv > xDomain.max) continue;
            if (isLogAxis && yv <= 0) continue;
            if (isRight) {
              if (yv < yRMin) yRMin = yv;
              if (yv > yRMax) yRMax = yv;
            } else {
              if (yv < yLMin) yLMin = yv;
              if (yv > yLMax) yLMax = yv;
            }
          }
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
    if (sIdx === 0 && figure.yRightLim && hasRight) {
      yRMin = figure.yRightLim[0];
      yRMax = figure.yRightLim[1];
    }

    const leftPad =
      explicitYL || isHistogram || figure.mode === 'bar' || figure.mode === 'stem' ? 0 : 0.07;
    const yLeftLog = (subCfg?.yLeftScale ?? figure.yLeftScale) === 'log' && !isDig && !isHistogram;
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

    const yLeft = buildDomain(
      yLMin,
      yLMax,
      yLeftLog,
      leftPad,
      Math.max(3, Math.round(h / 54)),
      yFmt,
      yRemap
    );
    const yRight = hasRight
      ? buildDomain(
          yRMin,
          yRMax,
          figure.yRightScale === 'log',
          figure.yRightLim ? 0 : 0.07,
          Math.max(3, Math.round(h / 54)),
          yFmt
        )
      : null;

    const leftUnits = Array.from(
      new Set(subTraces.filter((t) => t.config.yAxis === 'left' && t.config.unit).map((t) => t.config.unit))
    );
    const rightUnits = Array.from(
      new Set(subTraces.filter((t) => t.config.yAxis === 'right' && t.config.unit).map((t) => t.config.unit))
    );

    const yLeftLabel = isHistogram
      ? figure.histogram.density
        ? 'Probability Density'
        : 'Count'
      : subCfg?.yLeftLabel
        ? subCfg.yLeftLabel
        : orderedKeys.length === 1 && figure.yLeftLabel
          ? figure.yLeftLabel
          : isDig
            ? ''
            : leftUnits.length === 1
              ? `${subTraces[0]?.config.label ?? 'Value'} [${leftUnits[0]}]`
              : subTraces[0]?.config.label ?? figure.yLeftLabel;

    const yRightLabel =
      orderedKeys.length === 1 && figure.yRightLabel
        ? figure.yRightLabel
        : rightUnits.length === 1
          ? `[${rightUnits[0]}]`
          : '';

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
      yLeft: buildDomain(dbMin, dbMax + 6, false, 0, Math.max(3, Math.round(fftH / 44)), 'plain'),
      yRight: null,
      yLeftLabel: 'FFT [dB]',
      yRightLabel: '',
      fftXDomain: buildDomain(0, fMax, false, 0, width < 520 ? 5 : 7, xFmt),
    });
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
    cachedHistogram,
    cachedEye,
    cachedMiniFft,
  };
}
