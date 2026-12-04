/**
 * Matplotlib-quality Canvas 2D renderer supporting all plot modes:
 *   line, scatter, step, stem, bar, area, histogram (+ Gaussian curve),
 *   X-Y / Lissajous, Eye Diagram (+ opening overlays), and native VCD Digital
 *   timing lanes, plus dual Y-axes, stacked subplots, reference lines, shaded
 *   spans, polynomial regression overlays, draggable A/B cursors, box-zoom,
 *   and hover crosshair.
 */

import { formatDigitalValue } from '../waveforms/vcd';
import {
  drawEyeSubplot,
  drawFillBetweenBands,
  drawHorizontalYCursors,
  drawMiniFftSubplot,
  drawProtocolDecodersOverlay,
  drawScientificFitOverlay,
} from './engineExtras';
import { computeLegendBox } from './interaction';
import {
  PlotLayout,
  SubplotRect,
  computePlotLayout,
  mapValueToPx,
} from './layout';
import { visibleTransitions } from './data/digital';
import { XYReducer } from './data/xy';
import { contextScale, traceSeries, traceValues, traceXf } from './traceData';
import { computeHistogram } from './stats';
import { drawRichTextCanvas, hasRichFormatting } from './richText';
import {
  CanvasOverlayState,
  drawCursorSnapDots,
  drawDynamicAndSelectedSpans,
  drawHoveredTraceOverlay,
  drawMarkersAndAnnotations,
  drawTransientOverlays,
  roundedRectPath,
} from './overlayRenderer';
import {
  CursorState,
  FigureConfig,
  LineStyle,
  MarkerShape,
  PlotThemeTokens,
  ResolvedTrace,
  resolvePlotTheme,
} from './types';

/** Shared by every XY subplot drawn on the main thread (its visited map is reused). */
const XY_REDUCER = new XYReducer();

export type RenderInteractionOverlay = CanvasOverlayState;

const crisp = (v: number) => Math.round(v) + 0.5;
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function setDash(ctx: CanvasRenderingContext2D, style: LineStyle): void {
  if (style === 'dashed') ctx.setLineDash([7, 4]);
  else if (style === 'dotted') ctx.setLineDash([2, 3]);
  else if (style === 'dashdot') ctx.setLineDash([7, 3, 2, 3]);
  else ctx.setLineDash([]);
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  shape: MarkerShape,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  if (shape === 'none') return;
  const r = Math.max(2, size);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'square') {
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  } else if (shape === 'triangle') {
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r, cy + r * 0.9);
    ctx.lineTo(cx - r, cy + r * 0.9);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'diamond') {
    ctx.moveTo(cx, cy - r * 1.15);
    ctx.lineTo(cx + r * 1.15, cy);
    ctx.lineTo(cx, cy + r * 1.15);
    ctx.lineTo(cx - r * 1.15, cy);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'cross') {
    ctx.moveTo(cx - r, cy - r);
    ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r);
    ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
  }
}

function drawDigitalSubplot(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  theme: PlotThemeTokens
): void {
  const tracks = sub.traces;
  const laneCount = Math.max(1, tracks.length);
  const laneH = sub.height / laneCount;
  const padY = Math.max(4, Math.min(8, laneH * 0.16));

  tracks.forEach((tr, idx) => {
    const top = sub.y + idx * laneH;
    const yHi = top + padY;
    const yLo = top + laneH - padY;
    const yMid = 0.5 * (yHi + yLo);

    // Subtle alternating lane tint
    if (idx % 2 === 1) {
      ctx.fillStyle = theme.id === 'dark-scope' ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.028)';
      ctx.fillRect(sub.x, top, sub.width, laneH);
    }

    // Lane divider
    if (idx > 0) {
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sub.x, top);
      ctx.lineTo(sub.x + sub.width, top);
      ctx.stroke();
    }

    // Left lane name label
    ctx.fillStyle = tr.config.color;
    ctx.font = `600 11px ${theme.fontFamily}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const labelText = tr.config.label.length > 14 ? `${tr.config.label.slice(0, 13)}…` : tr.config.label;
    ctx.fillText(labelText, sub.x - 10, yMid);

    const dig = tr.digital;
    if (!dig || dig.times.length === 0) return;

    const radix = tr.config.radix ?? dig.radix ?? 'hex';
    const isBus = dig.width > 1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(sub.x, top, sub.width, laneH);
    ctx.clip();

    if (!isBus) {
      // 1-bit crisp logic trace
      ctx.strokeStyle = tr.config.color;
      ctx.lineWidth = Math.max(1.5, tr.config.lineWidth);
      ctx.beginPath();
      let started = false;
      const vis = visibleTransitions(dig.times, layout.xDomain.min, layout.xDomain.max);
      for (let i = vis.start; i < vis.end; i++) {
        const t0 = dig.times[i];
        const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
        if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
        const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
        const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
        const val = dig.values[i].toLowerCase();
        const yv = val === '1' ? yHi : val === '0' ? yLo : yMid;
        if (!started) {
          ctx.moveTo(x0, yv);
          started = true;
        } else {
          ctx.lineTo(x0, yv);
        }
        ctx.lineTo(x1, yv);
      }
      ctx.stroke();
    } else {
      // Multi-bit hexagonal bus envelope with formatted values inside
      const bevel = 4;
      const vis = visibleTransitions(dig.times, layout.xDomain.min, layout.xDomain.max);
      for (let i = vis.start; i < vis.end; i++) {
        const t0 = dig.times[i];
        const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
        if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
        const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
        const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
        const segW = x1 - x0;
        if (segW < 1) continue;
        const b = Math.min(bevel, segW * 0.28);
        const rawVal = dig.values[i];
        const isUnknown = rawVal.toLowerCase().includes('x') || rawVal.toLowerCase().includes('z');

        ctx.beginPath();
        ctx.moveTo(x0, yMid);
        ctx.lineTo(x0 + b, yHi);
        ctx.lineTo(x1 - b, yHi);
        ctx.lineTo(x1, yMid);
        ctx.lineTo(x1 - b, yLo);
        ctx.lineTo(x0 + b, yLo);
        ctx.closePath();

        ctx.fillStyle = isUnknown
          ? 'rgba(239,68,68,0.18)'
          : theme.id === 'dark-scope'
            ? 'rgba(56,189,248,0.12)'
            : 'rgba(15,118,110,0.09)';
        ctx.fill();
        ctx.strokeStyle = isUnknown ? '#ef4444' : tr.config.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (segW >= 34) {
          const text = formatDigitalValue(rawVal, dig.width, radix);
          ctx.fillStyle = theme.fg;
          ctx.font = `600 10.5px ${theme.fontFamily}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, 0.5 * (x0 + x1), yMid, Math.max(10, segW - 10));
        }
      }
    }

    ctx.restore();
  });
}

function drawAnalogSubplot(
  ctx: CanvasRenderingContext2D,
  sub: SubplotRect,
  layout: PlotLayout,
  allTraces: ResolvedTrace[],
  figure: FigureConfig,
  theme: PlotThemeTokens,
  overlay: RenderInteractionOverlay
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
    ctx.strokeStyle = ref.color || theme.muted;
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
        ctx.fillStyle = ref.color || theme.muted;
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
        ctx.fillStyle = ref.color || theme.muted;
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

function drawLegend(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  figure: FigureConfig,
  theme: PlotThemeTokens
): void {
  const fontSize = Math.max(9, Math.min(16, figure.fontSize ?? 11.5));
  ctx.save();
  ctx.font = `500 ${fontSize}px ${theme.fontFamily}`;
  const box = computeLegendBox(layout, figure, (s) => ctx.measureText(s).width);
  if (!box) {
    ctx.restore();
    return;
  }

  if (box.outsideTop) {
    let curX = box.x;
    const cy = box.y + box.height * 0.5;
    box.items.forEach((it) => {
      const w = ctx.measureText(it.config.label).width + 32;
      ctx.strokeStyle = it.config.color;
      ctx.lineWidth = 2.2;
      setDash(ctx, it.config.lineStyle);
      ctx.beginPath();
      ctx.moveTo(curX, cy);
      ctx.lineTo(curX + 16, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = theme.fg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.config.label, curX + 21, cy);
      curX += w;
    });
    ctx.restore();
    return;
  }

  // Crisp rounded legend card with subtle elevation shadow
  ctx.save();
  ctx.shadowColor = theme.id === 'dark-scope' ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.08)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = theme.legendBg;
  roundedRectPath(ctx, box.x, box.y, box.width, box.height, 6);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = theme.legendBorder;
  ctx.lineWidth = 1;
  roundedRectPath(ctx, box.x, box.y, box.width, box.height, 6);
  ctx.stroke();

  // Lines between the lanes of a stacked plot (F14)
  if (box.separators.length > 0) {
    ctx.strokeStyle = theme.legendBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const sy of box.separators) {
      const yy = Math.round(box.y + sy) + 0.5;
      ctx.moveTo(box.x + box.padX * 0.5, yy);
      ctx.lineTo(box.x + box.width - box.padX * 0.5, yy);
    }
    ctx.stroke();
  }

  box.items.forEach((it, idx) => {
    const ry = box.y + box.itemY[idx];
    ctx.strokeStyle = it.config.color;
    ctx.lineWidth = 2.2;
    setDash(ctx, it.config.lineStyle);
    ctx.beginPath();
    ctx.moveTo(box.x + box.padX, ry);
    ctx.lineTo(box.x + box.padX + 18, ry);
    ctx.stroke();
    ctx.setLineDash([]);
    if (it.config.marker !== 'none' || figure.mode === 'scatter') {
      drawMarker(
        ctx,
        it.config.marker === 'none' ? 'circle' : it.config.marker,
        box.x + box.padX + 9,
        ry,
        3,
        it.config.color
      );
    }
    ctx.fillStyle = theme.fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(it.config.label, box.x + box.padX + 24, ry, box.width - box.padX * 2 - 24);
  });
  ctx.restore();
}

/**
 * Layer 1 (Base Canvas): Renders background, title, axes, crisp 0.5px grids,
 * shaded spans, reference lines, waveforms, spines, ticks, labels, and legend.
 * Only re-runs when data, view limits, figure styling, or canvas size change.
 */
export function renderPlotBaseCanvas(
  ctx: CanvasRenderingContext2D,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number,
  opts: {
    transparentBg?: boolean;
    isSiteDark?: boolean;
    precomputedLayout?: PlotLayout;
    cursors?: CursorState;
  } = {}
): PlotLayout {
  const theme = resolvePlotTheme(figure.theme, opts.isSiteDark);
  const layout = opts.precomputedLayout ?? computePlotLayout(traces, figure, width, height, opts.cursors);
  const baseFont = Math.max(9, Math.min(16, figure.fontSize ?? 11.5));
  const tickFontSize = Math.max(9, baseFont - 0.5);
  const labelFontSize = Math.min(17, baseFont + 0.5);
  const titleFontSize = Math.min(20, baseFont + 3);
  const tickDir = figure.tickDirection ?? 'out';
  const despine = Boolean(figure.despine);

  ctx.save();
  if (!opts.transparentBg) {
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  // Title (supports scientific rich text: subscripts, superscripts, Greek symbols)
  if (figure.title) {
    const narrow = width < 520;
    const effTitleSize = narrow ? Math.max(12, titleFontSize - 1.5) : titleFontSize;
    const titleX = narrow
      ? width / 2
      : layout.marginLeft + (width - layout.marginLeft - layout.marginRight) / 2;
    const maxTitleW = Math.max(120, Math.min(titleX - 10, width - titleX - 10) * 2);
    ctx.fillStyle = theme.fg;
    ctx.textBaseline = 'middle';
    if (hasRichFormatting(figure.title)) {
      drawRichTextCanvas(ctx, figure.title, titleX, 22, effTitleSize, '700', theme.fontFamily, 'center');
    } else {
      ctx.font = `700 ${effTitleSize}px ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(figure.title, titleX, 22, maxTitleW);
    }
  }

  const lastTimeSubIdx = (() => {
    for (let i = layout.subplots.length - 1; i >= 0; i--) {
      if (layout.subplots[i].kind !== 'fft') return i;
    }
    return layout.subplots.length - 1;
  })();

  layout.subplots.forEach((sub, idx) => {
    const isBottomTime = idx === lastTimeSubIdx;
    const isFft = sub.kind === 'fft';

    // Axes background
    ctx.fillStyle = theme.axesBg;
    ctx.fillRect(sub.x, sub.y, sub.width, sub.height);

    // Minor grid (crisp 0.5px aligned; FFT subplot draws its own frequency grid)
    if (figure.showMinorGrid && !isFft) {
      ctx.strokeStyle = theme.minorGrid;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (const mv of layout.xDomain.minorTicks) {
        const px = crisp(mapValueToPx(mv, layout.xDomain, sub.x, sub.width));
        ctx.moveTo(px, sub.y);
        ctx.lineTo(px, sub.y + sub.height);
      }
      if (sub.kind === 'analog') {
        for (const mv of sub.yLeft.minorTicks) {
          const py = crisp(mapValueToPx(mv, sub.yLeft, sub.y, sub.height, true));
          ctx.moveTo(sub.x, py);
          ctx.lineTo(sub.x + sub.width, py);
        }
      }
      ctx.stroke();
    }

    // Major grid (crisp 0.5px aligned)
    if (figure.showGrid && !isFft) {
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (const tk of layout.xDomain.ticks) {
        const px = crisp(mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width));
        ctx.moveTo(px, sub.y);
        ctx.lineTo(px, sub.y + sub.height);
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          const py = crisp(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
          ctx.moveTo(sub.x, py);
          ctx.lineTo(sub.x + sub.width, py);
        }
      }
      ctx.stroke();
    }

    // Draw trace content (base layer has no transient hover highlight)
    if (sub.kind === 'digital') {
      drawDigitalSubplot(ctx, sub, layout, theme);
    } else if (sub.kind === 'fft') {
      drawMiniFftSubplot(ctx, sub, layout, theme, tickFontSize, labelFontSize, tickDir === 'in' ? 1 : -1);
    } else {
      drawAnalogSubplot(ctx, sub, layout, traces, figure, theme, {});
    }

    // Spines (honor despine & crisp 0.5px alignment)
    ctx.strokeStyle = theme.spine;
    ctx.lineWidth = 1.1;
    const sx0 = crisp(sub.x);
    const sy0 = crisp(sub.y);
    const sx1 = crisp(sub.x + sub.width);
    const sy1 = crisp(sub.y + sub.height);
    ctx.beginPath();
    if (despine) {
      // Bottom & left spines only (plus right spine if dual-Y active)
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(sx0, sy1);
      ctx.lineTo(sx1, sy1);
      if (sub.yRight) {
        ctx.moveTo(sx1, sy0);
        ctx.lineTo(sx1, sy1);
      }
    } else {
      ctx.rect(sx0, sy0, sx1 - sx0, sy1 - sy0);
    }
    ctx.stroke();

    const showXLabel = figure.showXLabel !== false;
    const showYLabel = figure.showYLabel !== false;
    const showXTicks = figure.showXTicks !== false;
    const showYTicks = figure.showYTicks !== false;
    const tSign = tickDir === 'in' ? 1 : -1;

    // Left Y ticks & label (tabular monospace numerals)
    if (sub.kind === 'analog') {
      if (showYTicks) {
        ctx.fillStyle = theme.muted;
        ctx.strokeStyle = theme.spine;
        ctx.lineWidth = 1;
        ctx.font = `500 ${tickFontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const tk of sub.yLeft.ticks) {
          const py = crisp(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
          ctx.beginPath();
          ctx.moveTo(sx0, py);
          ctx.lineTo(sx0 + 4.5 * tSign, py);
          ctx.stroke();
          ctx.fillText(tk.label, sub.x - 8, py);
        }
      }

      if (showYLabel && sub.yLeftLabel) {
        ctx.save();
        ctx.translate(18, sub.y + sub.height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = theme.fg;
        ctx.textBaseline = 'middle';
        if (hasRichFormatting(sub.yLeftLabel)) {
          drawRichTextCanvas(ctx, sub.yLeftLabel, 0, 0, labelFontSize, '600', theme.fontFamily, 'center');
        } else {
          ctx.font = `600 ${labelFontSize}px ${theme.fontFamily}`;
          ctx.textAlign = 'center';
          ctx.fillText(sub.yLeftLabel, 0, 0);
        }
        ctx.restore();
      }
    }

    // Right Y ticks & label (Dual-Y)
    if (sub.yRight) {
      const rightTraceColor = sub.traces.find((t) => t.config.yAxis === 'right')?.config.color ?? theme.fg;
      if (showYTicks) {
        ctx.fillStyle = rightTraceColor;
        ctx.strokeStyle = rightTraceColor;
        ctx.lineWidth = 1;
        ctx.font = `500 ${tickFontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const tk of sub.yRight.ticks) {
          const py = crisp(mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true));
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
          ctx.beginPath();
          ctx.moveTo(sx1, py);
          ctx.lineTo(sx1 - 4.5 * tSign, py);
          ctx.stroke();
          ctx.fillText(tk.label, sub.x + sub.width + 8, py);
        }
      }

      if (showYLabel && sub.yRightLabel) {
        ctx.save();
        ctx.translate(width - 16, sub.y + sub.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = rightTraceColor;
        ctx.textBaseline = 'middle';
        if (hasRichFormatting(sub.yRightLabel)) {
          drawRichTextCanvas(ctx, sub.yRightLabel, 0, 0, labelFontSize, '600', theme.fontFamily, 'center');
        } else {
          ctx.font = `600 ${labelFontSize}px ${theme.fontFamily}`;
          ctx.textAlign = 'center';
          ctx.fillText(sub.yRightLabel, 0, 0);
        }
        ctx.restore();
      }
    }

    // X ticks on bottom time-domain subplot
    if (isBottomTime && !isFft) {
      if (showXTicks) {
        ctx.fillStyle = theme.muted;
        ctx.strokeStyle = theme.spine;
        ctx.lineWidth = 1;
        ctx.font = `500 ${tickFontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const tk of layout.xDomain.ticks) {
          const px = crisp(mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width));
          if (px < sub.x - 2 || px > sub.x + sub.width + 2) continue;
          ctx.beginPath();
          ctx.moveTo(px, sy1);
          ctx.lineTo(px, sy1 - 4.5 * tSign);
          ctx.stroke();
          ctx.fillText(tk.label, px, sub.y + sub.height + 8);
        }
      }
      if (showXLabel && layout.xLabel) {
        const labelY = idx === layout.subplots.length - 1 ? height - 8 : sub.y + sub.height + 32;
        ctx.fillStyle = theme.fg;
        ctx.textBaseline = 'bottom';
        if (hasRichFormatting(layout.xLabel)) {
          drawRichTextCanvas(ctx, layout.xLabel, sub.x + sub.width / 2, labelY - labelFontSize * 0.5, labelFontSize, '600', theme.fontFamily, 'center');
        } else {
          ctx.font = `600 ${labelFontSize}px ${theme.fontFamily}`;
          ctx.textAlign = 'center';
          ctx.fillText(layout.xLabel, sub.x + sub.width / 2, labelY);
        }
      }
    }
  });

  // Legend
  drawLegend(ctx, layout, figure, theme);
  ctx.restore();
  return layout;
}

/**
 * Layer 2 (Interactive Overlay Canvas): Renders lightweight hover highlight,
 * draggable A/B cursors, snap dots, markers & annotations, crosshair,
 * transient previews, and zoom box at 60fps without redrawing the base canvas.
 */
export function renderPlotOverlayCanvas(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  overlay: RenderInteractionOverlay = {},
  clearFirst = true
): void {
  const theme = resolvePlotTheme(figure.theme, overlay.isSiteDark);
  ctx.save();
  if (clearFirst) {
    ctx.clearRect(0, 0, layout.width, layout.height);
  }

  // Dynamic cursor-following spans + selected span outline/handles
  drawDynamicAndSelectedSpans(ctx, layout, figure, cursors, theme, overlay);

  // Hovered trace soft emphasis
  if (overlay.hoveredTraceId) {
    drawHoveredTraceOverlay(ctx, layout, figure, overlay.hoveredTraceId);
  }

  // Draggable vertical cursors A, B & user-added V cursors (stop above FFT subplot if docked)
  const timeSubplots = layout.subplots.filter((s) => s.kind !== 'fft');
  const showCursors = overlay.showCursors ?? cursors.enabled;
  const selectedCursorIds = new Set<string>();
  if (overlay.selectedItem?.kind === 'cursor') selectedCursorIds.add(overlay.selectedItem.id);
  for (const it of overlay.selectedItems ?? []) {
    if (it.kind === 'cursor') selectedCursorIds.add(it.id);
  }

  const extraVCursors = (cursors.extraCursors ?? []).filter((c) => c.orientation === 'v');
  if ((showCursors || extraVCursors.length > 0) && !layout.isHistogram && !layout.isXY && timeSubplots.length > 0) {
    const first = timeSubplots[0];
    const last = timeSubplots[timeSubplots.length - 1];
    const topY = first.y;
    const botY = last.y + last.height;

    const drawCursorLine = (id: string, xVal: number, color: string, rawTag: string) => {
      if (xVal < layout.xDomain.min || xVal > layout.xDomain.max) return;
      const isSelected = selectedCursorIds.has(id);
      const tag = rawTag || id.toUpperCase();
      const px = crisp(mapValueToPx(xVal, layout.xDomain, first.x, first.width));
      ctx.save();
      if (isSelected) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(px, topY);
        ctx.lineTo(px, botY);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? 2.1 : 1.5;
      ctx.setLineDash(isSelected ? [6, 3] : [5, 3]);
      ctx.beginPath();
      ctx.moveTo(px, topY);
      ctx.lineTo(px, botY);
      ctx.stroke();
      ctx.setLineDash([]);
      // Dynamic rounded top handle pill
      ctx.font = `700 10px ${MONO_FONT}`;
      const pillW = Math.max(18, Math.ceil(ctx.measureText(tag).width) + 10);
      ctx.fillStyle = color;
      roundedRectPath(ctx, px - pillW / 2, topY - 1, pillW, 16, 4);
      ctx.fill();
      if (isSelected) {
        ctx.strokeStyle = theme.fg;
        ctx.lineWidth = 1.5;
        roundedRectPath(ctx, px - pillW / 2 - 1, topY - 2, pillW + 2, 18, 5);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, px, topY + 7);
      ctx.restore();
    };

    if (showCursors) {
      drawCursorLine('a', cursors.a, cursors.aColor || theme.cursorA, cursors.aLabel ?? 'A');
      drawCursorLine('b', cursors.b, cursors.bColor || theme.cursorB, cursors.bLabel ?? 'B');
      drawCursorSnapDots(ctx, layout, traces, cursors, theme, overlay.selectedTraceId ?? null);
    }
    for (const vc of extraVCursors) {
      drawCursorLine(vc.id, vc.value, vc.color, vc.label);
    }
  }

  // Horizontal Y1 / Y2 & user-added H amplitude cursors across all subplots
  drawHorizontalYCursors(ctx, layout, cursors, theme, selectedCursorIds);

  // Persistent trace markers & textbox/arrow annotations
  drawMarkersAndAnnotations(ctx, layout, traces, figure, theme, overlay);

  // Hover crosshair
  if (overlay.hoverPx && !overlay.traceDrag) {
    const { x: hx, y: hy } = overlay.hoverPx;
    const hitSub = layout.subplots.find(
      (s) => hx >= s.x && hx <= s.x + s.width && hy >= s.y && hy <= s.y + s.height
    );
    if (hitSub) {
      const chx = crisp(hx);
      const chy = crisp(hy);
      ctx.save();
      ctx.strokeStyle = theme.muted;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(chx, hitSub.y);
      ctx.lineTo(chx, hitSub.y + hitSub.height);
      ctx.moveTo(hitSub.x, chy);
      ctx.lineTo(hitSub.x + hitSub.width, chy);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Live marker preview, arrow draft, divider affordance, and trace-to-subplot drop zones
  drawTransientOverlays(ctx, layout, theme, overlay);

  // Box-zoom rectangle
  if (overlay.zoomBox) {
    const { x0, y0, x1, y1, xOnly } = overlay.zoomBox;
    const rx = Math.min(x0, x1);
    const ry = Math.min(y0, y1);
    const rw = Math.abs(x1 - x0);
    const rh = Math.abs(y1 - y0);
    ctx.save();
    ctx.fillStyle = xOnly ? 'rgba(2,132,199,0.14)' : 'rgba(16,185,129,0.14)';
    ctx.strokeStyle = xOnly ? '#0284c7' : '#059669';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.setLineDash([]);
    if (xOnly && rw > 28) {
      ctx.fillStyle = '#0284c7';
      roundedRectPath(ctx, rx + rw / 2 - 26, ry + 6, 52, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 10px ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('X-zoom', rx + rw / 2, ry + 14);
    }
    ctx.restore();
  }

  ctx.restore();
}

/** Render the complete Matplotlib figure onto a single Canvas 2D context (used by PNG export & tests). */
export function renderPlotCanvas(
  ctx: CanvasRenderingContext2D,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width: number,
  height: number,
  overlay: RenderInteractionOverlay = {}
): PlotLayout {
  const layout = renderPlotBaseCanvas(ctx, traces, figure, width, height, {
    transparentBg: overlay.transparentBg,
    isSiteDark: overlay.isSiteDark,
    cursors,
  });
  renderPlotOverlayCanvas(ctx, layout, traces, figure, cursors, overlay, false);
  return layout;
}
