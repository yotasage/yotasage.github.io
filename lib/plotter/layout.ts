/**
 * Backend-neutral Matplotlib-grade layout, tick generation, auto-range,
 * coordinate mapping, and min/max envelope decimation.
 * Shared identically by the Canvas 2D renderer, Vector SVG exporter,
 * PDF exporter, and interactive cursor/zoom hit-testing.
 */

import { computeEyeDiagram } from './measurements';
import { computeHistogram } from './stats';
import { FigureConfig, ResolvedTrace } from './types';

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
  kind: 'analog' | 'digital';
  traces: ResolvedTrace[];
  yLeft: AxisDomain;
  yRight: AxisDomain | null;
  yLeftLabel: string;
  yRightLabel: string;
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

/** Format a tick value cleanly with SI prefixes for sub-millisecond/kilohertz ranges. */
export function formatTickValue(val: number): string {
  if (!Number.isFinite(val)) return '';
  if (Math.abs(val) < 1e-18) return '0';
  const abs = Math.abs(val);

  if (abs >= 1e-2 && abs < 1e3) {
    return String(Number(val.toPrecision(4)));
  }

  if (abs >= 1e-15 && abs < 1e15) {
    const exp3 = Math.floor(Math.log10(abs) / 3) * 3;
    const entry = SI_TICK_PREFIXES.find((p) => p.exp === exp3);
    if (entry) {
      const scaled = val / Math.pow(10, entry.exp);
      const clean = Number(scaled.toPrecision(4));
      return `${clean}${entry.sym}`;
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
export function niceLinearTicks(minVal: number, maxVal: number, targetCount = 6): {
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
    ticks.push({ value: clean, label: formatTickValue(clean) });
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
export function niceLogTicks(minVal: number, maxVal: number): {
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
      const label = d >= -12 && d <= 12 ? formatTickValue(base) : `10${toSuperscript(d)}`;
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

  // Binary search visible window (with 1-sample margin on each side)
  let lo = 0;
  let hi = n - 1;
  while (lo < n - 1 && x[lo + 1] < xMin) lo++;
  while (hi > lo && x[hi - 1] > xMax) hi--;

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
  targetTicks: number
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
    const { ticks, minorTicks } = niceLogTicks(lo, hi);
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
  const { ticks, minorTicks } = niceLinearTicks(lo, hi, targetTicks);
  return { min: lo, max: hi, log: false, ticks, minorTicks };
}

/** Compute complete multi-subplot layout with exact domains and pixel boxes. */
export function computePlotLayout(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number
): PlotLayout {
  const visible = traces.filter((t) => t.config.visible);
  const isHistogram = figure.mode === 'histogram';
  const isEye = figure.mode === 'eye';
  const isXY = figure.mode === 'xy';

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

  const marginLeft = hasDigitalSubplot ? 108 : 74;
  const marginRight = hasRightAxis ? 74 : 24;
  const marginTop = figure.title ? 46 : figure.legendPos === 'outside-top' && figure.showLegend ? 38 : 20;
  const marginBottom = 54;

  // Compute global X range
  let xMin = Infinity;
  let xMax = -Infinity;
  const xLog = figure.xScale === 'log' && !isHistogram && !isEye && !isXY;
  let xLabel = figure.xLabel;

  if (isHistogram && visible.length > 0) {
    const hist = computeHistogram(visible[0].y, figure.histogram.bins, figure.histogram.density);
    if (hist) {
      xMin = hist.edges[0];
      xMax = hist.edges[hist.edges.length - 1];
    }
    xLabel = visible[0].config.unit
      ? `${visible[0].config.label} [${visible[0].config.unit}]`
      : visible[0].config.label;
  } else if (isEye) {
    xMin = 0;
    xMax = Math.max(1e-15, figure.eye.uiPeriod * Math.max(1, figure.eye.uiSpan));
  } else if (isXY && visible.length >= 2) {
    const xSrc = visible.find((t) => t.config.id === figure.xyXTraceId) ?? visible[0];
    for (let i = 0; i < xSrc.y.length; i++) {
      const v = xSrc.y[i];
      if (Number.isFinite(v)) {
        if (v < xMin) xMin = v;
        if (v > xMax) xMax = v;
      }
    }
    xLabel = xSrc.config.unit ? `${xSrc.config.label} [${xSrc.config.unit}]` : xSrc.config.label;
  } else {
    for (const tr of visible) {
      for (let i = 0; i < tr.x.length; i++) {
        const v = tr.x[i];
        if (!Number.isFinite(v)) continue;
        if (xLog && v <= 0) continue;
        if (v < xMin) xMin = v;
        if (v > xMax) xMax = v;
      }
    }
  }

  if (figure.xLim && Number.isFinite(figure.xLim[0]) && Number.isFinite(figure.xLim[1])) {
    xMin = figure.xLim[0];
    xMax = figure.xLim[1];
  }

  const xDomain = buildDomain(xMin, xMax, xLog, 0, width < 520 ? 5 : 8);

  // Allocate vertical space among subplots
  const gapY = 18;
  const availH = Math.max(80, height - marginTop - marginBottom - gapY * (orderedKeys.length - 1));
  const availW = Math.max(120, width - marginLeft - marginRight);

  // Give digital bus subplot slightly more weight if it has many lanes
  const weights = orderedKeys.map((k) => {
    const list = groups.get(k) ?? [];
    const isDig = list.length > 0 && list.every((t) => t.kind === 'digital');
    return isDig ? Math.max(1.2, list.length * 0.36) : 1;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  const subplots: SubplotRect[] = [];
  let curY = marginTop;

  orderedKeys.forEach((key, sIdx) => {
    const subTraces = groups.get(key) ?? [];
    const h = (availH * weights[sIdx]) / totalWeight;
    const isDig = subTraces.length > 0 && subTraces.every((t) => t.kind === 'digital');

    let yLMin = Infinity;
    let yLMax = -Infinity;
    let yRMin = Infinity;
    let yRMax = -Infinity;
    let hasRight = false;

    if (isHistogram && subTraces.length > 0) {
      const hist = computeHistogram(subTraces[0].y, figure.histogram.bins, figure.histogram.density);
      yLMin = 0;
      yLMax = hist ? Math.max(...hist.heights, 1e-6) * 1.12 : 1;
    } else if (isEye && subTraces.length > 0) {
      const { segments } = computeEyeDiagram(subTraces[0].x, subTraces[0].y, figure.eye);
      for (const seg of segments) {
        for (const v of seg.y) {
          if (v < yLMin) yLMin = v;
          if (v > yLMax) yLMax = v;
        }
      }
    } else if (!isDig) {
      const xyXId = isXY ? (figure.xyXTraceId ?? subTraces[0]?.config.id) : null;
      for (const tr of subTraces) {
        if (isXY && subTraces.length >= 2 && tr.config.id === xyXId) continue;
        const isRight = tr.config.yAxis === 'right';
        if (isRight) hasRight = true;
        const isLogAxis = isRight ? figure.yRightScale === 'log' : figure.yLeftScale === 'log';
        for (let i = 0; i < tr.y.length; i++) {
          const xv = tr.x[i];
          const yv = tr.y[i];
          if (!Number.isFinite(yv)) continue;
          if (!isXY && (xv < xDomain.min || xv > xDomain.max)) continue;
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
    } else {
      yLMin = 0;
      yLMax = Math.max(1, subTraces.length);
    }

    if (sIdx === 0 && figure.yLeftLim && !isDig && !isHistogram) {
      yLMin = figure.yLeftLim[0];
      yLMax = figure.yLeftLim[1];
    }
    if (sIdx === 0 && figure.yRightLim && hasRight) {
      yRMin = figure.yRightLim[0];
      yRMax = figure.yRightLim[1];
    }

    const leftPad = isHistogram || figure.mode === 'bar' || figure.mode === 'stem' ? 0 : 0.07;
    const yLeft = buildDomain(
      yLMin,
      yLMax,
      figure.yLeftScale === 'log' && !isDig && !isHistogram,
      leftPad,
      Math.max(3, Math.round(h / 54))
    );
    const yRight = hasRight
      ? buildDomain(yRMin, yRMax, figure.yRightScale === 'log', 0.07, Math.max(3, Math.round(h / 54)))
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
  };
}
