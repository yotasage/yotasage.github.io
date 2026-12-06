/**
 * Analog subplots (moved from engine.ts in P3b1): spans, reference lines, histogram, eye, XY, the series of every
 * analog mode (line, scatter, step, stem, bar, area), fill-between, fits and decoders, and the hovered trace.
 */
import { PlotLayout, SubplotRect, mapValueToPx } from '../layout';
import { XYReducer } from '../data/xy';
import { computeHistogram } from '../stats';
import { contextScale, traceSeries, traceValues, traceXf } from '../traceData';
import type { FigureConfig, MarkerShape, PlotThemeTokens, ResolvedTrace } from '../types';
import { Ctx2D, crisp, drawMarker, roundedRectPath, setDash } from './ctx';
import {
  drawEyeSubplot,
  drawFillBetweenBands,
  drawProtocolDecodersOverlay,
  drawScientificFitOverlay,
} from './extras';
import { shownColor } from '../traceStyle';

/** Shared by every XY subplot drawn in this context (its visited map is reused). */
const XY_REDUCER = new XYReducer();

/** Emphasis of a trace in the series (the base layer passes none; kept for the hovered or dragged trace). */
export interface AnalogEmphasis {
  hoveredTraceId?: string | null;
  traceDrag?: { traceId: string } | null;
}

export function drawAnalogSubplot(
  ctx: Ctx2D,
  sub: SubplotRect,
  layout: PlotLayout,
  allTraces: ResolvedTrace[],
  figure: FigureConfig,
  theme: PlotThemeTokens,
  overlay: AnalogEmphasis
): void {
  const xDom = layout.xDomain;

  ctx.save();
  ctx.beginPath();
  ctx.rect(sub.x, sub.y, sub.width, sub.height);
  ctx.clip();

  // 1. Fixed shaded spans (axvspan / axhspan); followCursors spans render dynamically on overlay canvas
  for (const span of figure.spans) {
    if (span.subplot !== sub.index || span.followCursors) continue;
    ctx.save();
    const rawFill = span.color || 'rgba(16,185,129,0.14)';
    ctx.fillStyle = rawFill;
    const isHexFill = rawFill.startsWith('#');
    const alpha = Math.max(0.02, Math.min(0.85, typeof span.opacity === 'number' ? span.opacity : 0.16));
    if (span.orientation === 'v') {
      const px0 = mapValueToPx(span.min, xDom, sub.x, sub.width);
      const px1 = mapValueToPx(span.max, xDom, sub.x, sub.width);
      const left = Math.min(px0, px1);
      const rw = Math.abs(px1 - px0);
      if (isHexFill) ctx.globalAlpha = alpha;
      ctx.fillRect(left, sub.y, rw, sub.height);
      ctx.globalAlpha = 1;
      if (span.showLabel !== false && span.label && rw >= 26) {
        ctx.font = `600 10px ${theme.fontFamily}`;
        ctx.fillStyle = theme.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(span.label, left + rw / 2, sub.y + 6, Math.max(20, rw - 8));
      }
    } else {
      const py0 = mapValueToPx(span.min, sub.yLeft, sub.y, sub.height, true);
      const py1 = mapValueToPx(span.max, sub.yLeft, sub.y, sub.height, true);
      const top = Math.min(py0, py1);
      const rh = Math.abs(py1 - py0);
      if (isHexFill) ctx.globalAlpha = alpha;
      ctx.fillRect(sub.x, top, sub.width, rh);
      ctx.globalAlpha = 1;
      if (span.showLabel !== false && span.label && rh >= 14) {
        ctx.font = `600 10px ${theme.fontFamily}`;
        ctx.fillStyle = theme.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(span.label, sub.x + sub.width - 8, top + rh / 2);
      }
    }
    ctx.restore();
  }

  // 2. Reference lines (axhline / axvline)
  for (const ref of figure.refLines) {
    if (ref.subplot !== sub.index) continue;
    ctx.save();
    ctx.strokeStyle = shownColor(theme, ref.color || theme.muted);
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    if (ref.orientation === 'h') {
      const dom = ref.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      const py = crisp(mapValueToPx(ref.value, dom, sub.y, sub.height, true));
      ctx.moveTo(sub.x, py);
      ctx.lineTo(sub.x + sub.width, py);
      ctx.stroke();
      if (ref.label) {
        ctx.setLineDash([]);
        ctx.font = `600 10.5px ${theme.fontFamily}`;
        const tw = ctx.measureText(ref.label).width;
        const rx = sub.x + sub.width - tw - 12;
        const ry = Math.max(sub.y + 4, py - 18);
        ctx.fillStyle = theme.legendBg;
        roundedRectPath(ctx, rx, ry, tw + 8, 15, 3);
        ctx.fill();
        ctx.fillStyle = shownColor(theme, ref.color || theme.muted);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ref.label, rx + 4, ry + 7.5);
      }
    } else {
      const px = crisp(mapValueToPx(ref.value, xDom, sub.x, sub.width));
      ctx.moveTo(px, sub.y);
      ctx.lineTo(px, sub.y + sub.height);
      ctx.stroke();
      if (ref.label) {
        ctx.setLineDash([]);
        ctx.font = `600 10.5px ${theme.fontFamily}`;
        const tw = ctx.measureText(ref.label).width;
        const lx = px + 6;
        const ly = sub.y + 12;
        ctx.fillStyle = theme.legendBg;
        roundedRectPath(ctx, lx - 3, ly - 2, tw + 8, 16, 3);
        ctx.fill();
        ctx.fillStyle = shownColor(theme, ref.color || theme.muted);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(ref.label, lx + 1, ly + 1);
      }
    }
    ctx.restore();
  }

  // 3. Special plot modes: Histogram, Eye, XY, or standard series modes
  if (layout.isHistogram && sub.traces.length > 0) {
    const tr = sub.traces[0];
    const hist = layout.cachedHistogram ?? computeHistogram(tr.y, figure.histogram.bins, figure.histogram.density);
    if (hist) {
      const zeroY = mapValueToPx(0, sub.yLeft, sub.y, sub.height, true);
      for (let i = 0; i < hist.heights.length; i++) {
        const px0 = mapValueToPx(hist.edges[i], xDom, sub.x, sub.width);
        const px1 = mapValueToPx(hist.edges[i + 1], xDom, sub.x, sub.width);
        const py = mapValueToPx(hist.heights[i], sub.yLeft, sub.y, sub.height, true);
        ctx.save();
        ctx.globalAlpha = 0.78 * tr.config.opacity;
        ctx.fillStyle = tr.config.color;
        ctx.fillRect(px0 + 0.5, py, Math.max(1, px1 - px0 - 1), Math.max(0, zeroY - py));
        ctx.globalAlpha = 1;
        ctx.strokeStyle = theme.axesBg;
        ctx.lineWidth = 0.8;
        ctx.strokeRect(px0 + 0.5, py, Math.max(1, px1 - px0 - 1), Math.max(0, zeroY - py));
        ctx.restore();
      }
      if (figure.histogram.showGaussianFit && hist.std > 1e-12) {
        ctx.save();
        ctx.strokeStyle = theme.cursorA;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        const steps = 120;
        const scale = figure.histogram.density ? 1 : hist.totalCount * hist.binWidth;
        for (let i = 0; i <= steps; i++) {
          const xv = xDom.min + (i / steps) * (xDom.max - xDom.min);
          const z = (xv - hist.mean) / hist.std;
          const pdf = (scale / (hist.std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
          const px = mapValueToPx(xv, xDom, sub.x, sub.width);
          const py = mapValueToPx(pdf, sub.yLeft, sub.y, sub.height, true);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
  } else if (layout.isEye && sub.traces.length > 0) {
    drawEyeSubplot(ctx, sub, layout, figure, theme);
  } else if (layout.isXY && sub.traces.length >= 2) {
    const xSrc = sub.traces.find((t) => t.config.id === figure.xyXTraceId) ?? sub.traces[0];
    const scale = contextScale(ctx);
    const xVals = traceValues(xSrc);
    const xT = traceXf(xSrc);
    for (const tr of sub.traces) {
      if (tr.config.id === xSrc.config.id) continue;
      const yVals = traceValues(tr);
      const yT = traceXf(tr);
      const n = Math.min(xVals.length, yVals.length);
      const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      // One point per newly occupied device pixel (F13), segments kept where they join drawn cells.
      const count = XY_REDUCER.reduce(
        xVals,
        yVals,
        {
          xMin: xDom.min,
          xMax: xDom.max,
          yMin: yDom.min,
          yMax: yDom.max,
          width: Math.max(1, Math.round(sub.width * scale)),
          height: Math.max(1, Math.round(sub.height * scale)),
          logX: xDom.log,
          logY: yDom.log,
        },
        { lines: true, n, xMap: { gain: xT.gain, offset: xT.offset }, yMap: { gain: yT.gain, offset: yT.offset } }
      );
      const idx = XY_REDUCER.indices;
      ctx.save();
      ctx.strokeStyle = tr.config.color;
      ctx.lineWidth = tr.config.lineWidth;
      ctx.globalAlpha = tr.config.opacity;
      setDash(ctx, tr.config.lineStyle);
      ctx.beginPath();
      let pen = false;
      for (let k = 0; k < count; k++) {
        const i = idx[k];
        if (i < 0) {
          pen = false;
          continue;
        }
        const px = mapValueToPx(xVals[i] * xT.gain + xT.offset, xDom, sub.x, sub.width);
        const py = mapValueToPx(yVals[i] * yT.gain + yT.offset, yDom, sub.y, sub.height, true);
        if (!pen) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        pen = true;
      }
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Confidence / PVT fill-between envelopes
    drawFillBetweenBands(ctx, sub, layout, allTraces);

    // Standard plot modes: line, scatter, step, stem, bar, area
    const columns = Math.max(1, Math.round(sub.width * contextScale(ctx)));
    const barTraces = sub.traces.filter((t) => t.kind === 'analog');
    const barCount = Math.max(1, barTraces.length);

    sub.traces.forEach((tr, traceIdx) => {
      const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      const { xs, ys } = traceSeries(tr, xDom.min, xDom.max, columns);
      if (xs.length === 0) return;

      ctx.save();
      const isHovered = overlay.hoveredTraceId === tr.config.id;
      const isDragged = overlay.traceDrag?.traceId === tr.config.id;
      ctx.globalAlpha = isDragged ? 0.55 : tr.config.opacity;
      ctx.strokeStyle = tr.config.color;
      ctx.fillStyle = tr.config.color;
      ctx.lineWidth = isHovered ? tr.config.lineWidth + 1.1 : tr.config.lineWidth;
      setDash(ctx, tr.config.lineStyle);

      if (figure.mode === 'bar') {
        const zeroY = mapValueToPx(0, yDom, sub.y, sub.height, true);
        const slotW = xs.length > 1 ? Math.max(3, (sub.width / xs.length) * 0.78) : 16;
        const singleW = Math.max(2, slotW / barCount);
        for (let i = 0; i < xs.length; i++) {
          const cx = mapValueToPx(xs[i], xDom, sub.x, sub.width);
          const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
          const bx = cx - slotW / 2 + traceIdx * singleW;
          ctx.fillRect(bx, Math.min(py, zeroY), Math.max(1.5, singleW - 1), Math.abs(zeroY - py));
        }
      } else if (figure.mode === 'stem') {
        const zeroY = mapValueToPx(0, yDom, sub.y, sub.height, true);
        ctx.setLineDash([]);
        for (let i = 0; i < xs.length; i++) {
          const px = mapValueToPx(xs[i], xDom, sub.x, sub.width);
          const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
          ctx.beginPath();
          ctx.moveTo(px, zeroY);
          ctx.lineTo(px, py);
          ctx.stroke();
          drawMarker(ctx, tr.config.marker === 'none' ? 'circle' : tr.config.marker, px, py, Math.max(3, tr.config.markerSize), tr.config.color);
        }
      } else if (figure.mode === 'scatter') {
        const shape: MarkerShape = tr.config.marker === 'none' ? 'circle' : tr.config.marker;
        for (let i = 0; i < xs.length; i++) {
          const px = mapValueToPx(xs[i], xDom, sub.x, sub.width);
          const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
          drawMarker(ctx, shape, px, py, Math.max(3.5, tr.config.markerSize), tr.config.color);
        }
      } else {
        // line, step, or area
        ctx.beginPath();
        for (let i = 0; i < xs.length; i++) {
          const px = mapValueToPx(xs[i], xDom, sub.x, sub.width);
          const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
          if (i === 0) {
            ctx.moveTo(px, py);
          } else if (figure.mode === 'step') {
            const prevPy = mapValueToPx(ys[i - 1], yDom, sub.y, sub.height, true);
            ctx.lineTo(px, prevPy);
            ctx.lineTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();

        if (figure.mode === 'area') {
          const baseY = mapValueToPx(Math.max(yDom.min, 0), yDom, sub.y, sub.height, true);
          const firstX = mapValueToPx(xs[0], xDom, sub.x, sub.width);
          const lastX = mapValueToPx(xs[xs.length - 1], xDom, sub.x, sub.width);
          ctx.lineTo(lastX, baseY);
          ctx.lineTo(firstX, baseY);
          ctx.closePath();
          ctx.globalAlpha = 0.2 * tr.config.opacity;
          ctx.fill();
        }

        if (tr.config.marker !== 'none' && xs.length <= 250) {
          ctx.setLineDash([]);
          ctx.globalAlpha = tr.config.opacity;
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], xDom, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            drawMarker(ctx, tr.config.marker, px, py, tr.config.markerSize, tr.config.color);
          }
        }
      }
      ctx.restore();
    });

    // Optional polynomial or nonlinear scientific curve-fit overlay + residuals
    drawScientificFitOverlay(ctx, sub, layout, figure, theme);
  }

  // Protocol decoder overlay ribbon (SPI / I2C / UART / CAN)
  drawProtocolDecodersOverlay(ctx, sub, layout, allTraces, figure, theme);

  ctx.restore();
}

/** The hovered trace's soft emphasis, drawn last on the base layer (moved from the overlay in P3b1). */
export function drawHoveredTrace(
  ctx: Ctx2D,
  layout: PlotLayout,
  figure: FigureConfig,
  hoveredTraceId: string | null | undefined
): void {
  if (!hoveredTraceId || layout.isHistogram || layout.isEye || layout.isXY) return;
  for (const sub of layout.subplots) {
    if (sub.kind !== 'analog') continue;
    const tr = sub.traces.find((t) => t.config.id === hoveredTraceId && t.config.visible);
    if (!tr) continue;
    const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const { xs, ys } = traceSeries(tr, layout.xDomain.min, layout.xDomain.max, sub.width * contextScale(ctx), 3);
    if (xs.length < 2) continue;

    ctx.save();
    ctx.beginPath();
    ctx.rect(sub.x, sub.y, sub.width, sub.height);
    ctx.clip();
    ctx.strokeStyle = tr.config.color;
    ctx.lineWidth = tr.config.lineWidth + 1.4;
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
      const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
      if (i === 0) ctx.moveTo(px, py);
      else if (figure.mode === 'step') {
        const prevPy = mapValueToPx(ys[i - 1], yDom, sub.y, sub.height, true);
        ctx.lineTo(px, prevPy);
        ctx.lineTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
}
