/**
 * N5: the eye of several traces, one lane per trace (modeTraces.ts: the first, then `eye.lanes`). Lanes stand side by
 * side while each keeps at least `MIN_LANE_W` px of plot (a lane's Y ticks and label in the gap left of it), else they
 * are stacked (phone width), each with its own X ticks and label under it. Each lane has its own X axis (0 to its UI
 * times its span; a zoom of the figure, `xLim`, is the same share of every lane's range), its own Y range (its fold's;
 * the figure's Y limits apply to the first lane), and its own fold, made once per trace and settings (eyeFold.ts). The
 * figure's `xDomain` is the first lane's.
 */
import { AUTO_Y_PAD } from './fitY';
import { laneEye } from './modeTraces';
import { canCarryPrefix, prefixedAxisLabel, type TickOptions } from './ticks';
import type { AxisDomain, EyeNeeds, PlotLayout, SubplotRect } from './layout';
import type { EyeConfig, EyeMetrics, FigureConfig, ResolvedTrace, TickFormatMode } from './types';
import { cachedEyeFold, eyeFoldNow, eyeFoldsInUse, type EyeFold } from './worker/eyeFold';

/** Narrowest lane drawn side by side (CSS px of plot area). */
export const MIN_LANE_W = 220;

/** A lane's eye: its settings and its fold (null while held or being made). */
export interface EyeLane {
  traceId: string;
  eye: EyeConfig;
  fold: EyeFold | null;
  metrics: EyeMetrics | null;
}

type Domain = (
  min: number,
  max: number,
  log: boolean,
  pad: number,
  ticks: number,
  fmt: TickFormatMode,
  remap: null,
  axis: Omit<TickOptions, 'fmt'>
) => AxisDomain;

export interface EyeLanesInput {
  lanes: ResolvedTrace[];
  figure: FigureConfig;
  width: number;
  height: number;
  margins: { left: number; right: number; top: number; bottom: number };
  tickFont: number;
  async: boolean;
  domain: Domain;
}

/** The lanes' boxes: side by side when wide enough, else stacked. */
export function eyeLaneBoxes(n: number, x0: number, y0: number, availW: number, availH: number, gapX: number, gapY: number): { x: number; y: number; width: number; height: number; side: boolean }[] {
  const w = (availW - gapX * (n - 1)) / n;
  const side = w >= MIN_LANE_W;
  const out = [];
  for (let k = 0; k < n; k++) {
    if (side) out.push({ x: x0 + k * (w + gapX), y: y0, width: w, height: availH, side });
    else {
      const h = Math.max(40, (availH - gapY * (n - 1)) / n);
      out.push({ x: x0, y: y0 + k * (h + gapY), width: availW, height: h, side });
    }
  }
  return out;
}

/** The layout of an eye with several lanes (the parts of `PlotLayout` it decides). */
export function eyeLanesLayout(inp: EyeLanesInput): Pick<PlotLayout, 'xDomain' | 'subplots' | 'xLabel' | 'xLabelRaw' | 'cachedEye' | 'eyeNeeds'> {
  const { lanes, figure, width, height, margins: m, tickFont, domain } = inp;
  const showXLabel = figure.showXLabel !== false;
  const showYLabel = figure.showYLabel !== false;
  const xFmt: TickFormatMode = figure.xTickFormat ?? 'si';
  const yFmt: TickFormatMode = figure.yTickFormat ?? 'si';
  const availW = Math.max(120, width - m.left - m.right);
  const availH = Math.max(80, height - m.top - m.bottom);
  const boxes = eyeLaneBoxes(lanes.length, m.left, m.top, availW, availH, m.left, m.bottom + 6);
  eyeFoldsInUse(lanes.length);

  // A zoom (`xLim`) is kept as a share of the first lane's range and applied to each lane's own.
  const first = laneEye(figure.eye, lanes[0].config.id);
  const firstMax = Math.max(1e-15, first.uiPeriod * Math.max(1, first.uiSpan));
  const lim = figure.xLim && Number.isFinite(figure.xLim[0]) && Number.isFinite(figure.xLim[1]) && figure.xLim[1] > figure.xLim[0] ? figure.xLim : null;
  const share: [number, number] = lim ? [lim[0] / firstMax, lim[1] / firstMax] : [0, 1];

  let needs: EyeNeeds | null = null;
  let cachedEye: PlotLayout['cachedEye'] = null;
  const subplots: SubplotRect[] = [];
  let firstX: AxisDomain | null = null;
  let firstLabel = figure.xLabel;
  lanes.forEach((tr, k) => {
    const b = boxes[k];
    const eye = laneEye(figure.eye, tr.config.id);
    const xMax = Math.max(1e-15, eye.uiPeriod * Math.max(1, eye.uiSpan));
    let fold: EyeFold | null = null;
    if (!eye.hold) {
      fold = inp.async ? cachedEyeFold(tr, eye) : eyeFoldNow(tr, eye);
      if (!fold && !needs) needs = { trace: tr, eye, fold: true, mask: !!eye.mask?.enabled, image: null };
    }
    const lane: EyeLane = { traceId: tr.config.id, eye, fold, metrics: fold?.metrics ?? null };
    if (k === 0) cachedEye = { fold, metrics: lane.metrics };

    const xLabelRaw = figure.xLabel;
    const xPrefixable = showXLabel && canCarryPrefix(xLabelRaw);
    const xDomain = domain(share[0] * xMax, share[1] * xMax, false, 0, b.width < 520 ? 5 : 8, xFmt, null, { lengthPx: b.width, fontPx: tickFont, prefixInLabel: xPrefixable });
    const xLabel = xPrefixable && xDomain.exp ? prefixedAxisLabel(xLabelRaw, xDomain.exp, xFmt) : xLabelRaw;

    let lo = Infinity;
    let hi = -Infinity;
    if (fold && fold.folded.count > 0) {
      lo = fold.yMin;
      hi = fold.yMax;
    }
    let pad = AUTO_Y_PAD;
    // F1: each lane's own Y zoom (`subplotConfigs[k].yLeftLim`, as a time plot's lanes); the first also takes the figure's.
    const yl = figure.subplotConfigs?.[k]?.yLeftLim ?? (k === 0 ? figure.yLeftLim : null);
    if (yl && Number.isFinite(yl[0]) && Number.isFinite(yl[1]) && yl[1] > yl[0]) {
      lo = yl[0];
      hi = yl[1];
      pad = 0;
    }
    const unit = tr.config.unit;
    const yLabelRaw = unit ? `${tr.config.label} [${unit}]` : tr.config.label;
    const yLeft = domain(lo, hi, false, pad, Math.max(3, Math.round(b.height / 54)), yFmt, null, {
      lengthPx: b.height,
      vertical: true,
      fontPx: tickFont,
      prefixInLabel: showYLabel && canCarryPrefix(yLabelRaw),
    });
    const yLeftLabel = yLeft.exp ? prefixedAxisLabel(yLabelRaw, yLeft.exp, yFmt) : yLabelRaw;
    if (k === 0) {
      firstX = xDomain;
      firstLabel = xLabel;
    }
    subplots.push({
      index: k,
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      kind: 'analog',
      traces: [tr],
      yLeft,
      yRight: null,
      yLeftLabel,
      yRightLabel: '',
      ...(yLeftLabel !== yLabelRaw ? { yLeftLabelRaw: yLabelRaw } : {}),
      xDomain,
      xPer: xMax / firstMax,
      xLabel,
      ...(xLabel !== xLabelRaw ? { xLabelRaw } : {}),
      eyeLane: lane,
    });
  });
  return {
    xDomain: firstX!,
    subplots,
    xLabel: firstLabel,
    ...(firstLabel !== figure.xLabel ? { xLabelRaw: figure.xLabel } : {}),
    cachedEye,
    eyeNeeds: needs,
  };
}
