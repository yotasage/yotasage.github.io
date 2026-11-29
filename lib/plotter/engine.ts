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
  PlotLayout,
  SubplotRect,
  computePlotLayout,
  decimateSeries,
  mapValueToPx,
} from './layout';
import { computeEyeDiagram } from './measurements';
import { computeHistogram, computePolynomialRegression, evaluatePoly } from './stats';
import {
  CanvasOverlayState,
  drawCursorSnapDots,
  drawMarkersAndAnnotations,
  drawTransientOverlays,
} from './overlayRenderer';
import {
  CursorState,
  FigureConfig,
  LineStyle,
  MarkerShape,
  PLOT_THEMES,
  PlotThemeTokens,
  ResolvedTrace,
} from './types';

export type RenderInteractionOverlay = CanvasOverlayState;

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
      for (let i = 0; i < dig.times.length; i++) {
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
      for (let i = 0; i < dig.times.length; i++) {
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
  figure: FigureConfig,
  theme: PlotThemeTokens,
  overlay: RenderInteractionOverlay
): void {
  const xDom = layout.xDomain;

  ctx.save();
  ctx.beginPath();
  ctx.rect(sub.x, sub.y, sub.width, sub.height);
  ctx.clip();

  // 1. Shaded spans (axvspan / axhspan)
  for (const span of figure.spans) {
    if (span.subplot !== sub.index) continue;
    ctx.fillStyle = span.color || 'rgba(16,185,129,0.14)';
    if (span.orientation === 'v') {
      const px0 = mapValueToPx(span.min, xDom, sub.x, sub.width);
      const px1 = mapValueToPx(span.max, xDom, sub.x, sub.width);
      ctx.fillRect(Math.min(px0, px1), sub.y, Math.abs(px1 - px0), sub.height);
    } else {
      const py0 = mapValueToPx(span.min, sub.yLeft, sub.y, sub.height, true);
      const py1 = mapValueToPx(span.max, sub.yLeft, sub.y, sub.height, true);
      ctx.fillRect(sub.x, Math.min(py0, py1), sub.width, Math.abs(py1 - py0));
    }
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
      const py = mapValueToPx(ref.value, dom, sub.y, sub.height, true);
      ctx.moveTo(sub.x, py);
      ctx.lineTo(sub.x + sub.width, py);
      ctx.stroke();
      if (ref.label) {
        ctx.setLineDash([]);
        ctx.fillStyle = ref.color || theme.muted;
        ctx.font = `600 10.5px ${theme.fontFamily}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(ref.label, sub.x + sub.width - 6, py - 3);
      }
    } else {
      const px = mapValueToPx(ref.value, xDom, sub.x, sub.width);
      ctx.moveTo(px, sub.y);
      ctx.lineTo(px, sub.y + sub.height);
      ctx.stroke();
      if (ref.label) {
        ctx.setLineDash([]);
        ctx.font = `600 10.5px ${theme.fontFamily}`;
        const tw = ctx.measureText(ref.label).width;
        const lx = px + 6;
        const ly = sub.y + 14;
        ctx.fillStyle = theme.legendBg;
        ctx.fillRect(lx - 3, ly - 2, tw + 6, 15);
        ctx.fillStyle = ref.color || theme.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(ref.label, lx, ly);
      }
    }
    ctx.restore();
  }

  // 3. Special plot modes: Histogram, Eye, XY, or standard series modes
  if (layout.isHistogram && sub.traces.length > 0) {
    const tr = sub.traces[0];
    const hist = computeHistogram(tr.y, figure.histogram.bins, figure.histogram.density);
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
    const tr = sub.traces[0];
    const { segments, metrics } = computeEyeDiagram(tr.x, tr.y, figure.eye);
    ctx.save();
    ctx.strokeStyle = tr.config.color;
    ctx.lineWidth = Math.max(1, tr.config.lineWidth);
    ctx.globalAlpha = Math.max(0.16, Math.min(0.85, tr.config.opacity));
    for (const seg of segments) {
      ctx.beginPath();
      for (let i = 0; i < seg.x.length; i++) {
        const px = mapValueToPx(seg.x[i], xDom, sub.x, sub.width);
        const py = mapValueToPx(seg.y[i], sub.yLeft, sub.y, sub.height, true);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Draw eye-opening diamond indicator at detected eye center if metrics available
    if (metrics && metrics.eyeHeight > 0) {
      const rawCenter = metrics.eyeCenterPhase ?? 0.5 * figure.eye.uiPeriod;
      const midX = rawCenter < 0.25 * figure.eye.uiPeriod && figure.eye.uiSpan >= 2
        ? rawCenter + figure.eye.uiPeriod
        : rawCenter;
      const midY = 0.5 * (metrics.highMean + metrics.lowMean);
      const pxC = mapValueToPx(midX, xDom, sub.x, sub.width);
      const pyTop = mapValueToPx(midY + 0.5 * metrics.eyeHeight, sub.yLeft, sub.y, sub.height, true);
      const pyBot = mapValueToPx(midY - 0.5 * metrics.eyeHeight, sub.yLeft, sub.y, sub.height, true);
      const pxL = mapValueToPx(midX - 0.5 * metrics.eyeWidth, xDom, sub.x, sub.width);
      const pxR = mapValueToPx(midX + 0.5 * metrics.eyeWidth, xDom, sub.x, sub.width);
      const pyMid = mapValueToPx(midY, sub.yLeft, sub.y, sub.height, true);

      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(pxC, pyTop);
      ctx.lineTo(pxR, pyMid);
      ctx.lineTo(pxC, pyBot);
      ctx.lineTo(pxL, pyMid);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  } else if (layout.isXY && sub.traces.length >= 2) {
    const xSrc = sub.traces.find((t) => t.config.id === figure.xyXTraceId) ?? sub.traces[0];
    for (const tr of sub.traces) {
      if (tr.config.id === xSrc.config.id) continue;
      const n = Math.min(xSrc.y.length, tr.y.length);
      const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      ctx.save();
      ctx.strokeStyle = tr.config.color;
      ctx.lineWidth = tr.config.lineWidth;
      ctx.globalAlpha = tr.config.opacity;
      setDash(ctx, tr.config.lineStyle);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const px = mapValueToPx(xSrc.y[i], xDom, sub.x, sub.width);
        const py = mapValueToPx(tr.y[i], yDom, sub.y, sub.height, true);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Standard plot modes: line, scatter, step, stem, bar, area
    const maxBuckets = Math.max(240, Math.round(sub.width * 1.4));
    const barTraces = sub.traces.filter((t) => t.kind === 'analog');
    const barCount = Math.max(1, barTraces.length);

    sub.traces.forEach((tr, traceIdx) => {
      const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      const { xs, ys } = decimateSeries(tr.x, tr.y, xDom.min, xDom.max, maxBuckets);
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

    // Optional polynomial regression trendline overlay
    if (figure.regression.enabled) {
      const target =
        sub.traces.find((t) => t.config.id === figure.regression.traceId) ?? sub.traces[0];
      if (target) {
        const reg = computePolynomialRegression(
          target.x,
          target.y,
          figure.regression.degree,
          xDom.min,
          xDom.max
        );
        if (reg) {
          const yDom = target.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
          ctx.save();
          ctx.strokeStyle = theme.cursorA;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          const steps = 140;
          for (let i = 0; i <= steps; i++) {
            const xv = xDom.min + (i / steps) * (xDom.max - xDom.min);
            const yv = evaluatePoly(reg.coeffs, xv);
            const px = mapValueToPx(xv, xDom, sub.x, sub.width);
            const py = mapValueToPx(yv, yDom, sub.y, sub.height, true);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          // Compact equation badge in upper-left of subplot
          const badge = `${reg.equation}  (R² = ${reg.r2.toFixed(4)})`;
          ctx.font = `600 11px ${theme.fontFamily}`;
          const tw = ctx.measureText(badge).width + 14;
          ctx.fillStyle = theme.legendBg;
          ctx.strokeStyle = theme.legendBorder;
          ctx.lineWidth = 1;
          ctx.fillRect(sub.x + 10, sub.y + 10, tw, 22);
          ctx.strokeRect(sub.x + 10, sub.y + 10, tw, 22);
          ctx.fillStyle = theme.fg;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(badge, sub.x + 17, sub.y + 21);
          ctx.restore();
        }
      }
    }
  }

  ctx.restore();
}

function drawLegend(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  figure: FigureConfig,
  theme: PlotThemeTokens
): void {
  if (!figure.showLegend || figure.legendPos === 'none') return;
  const sub = layout.subplots.find((s) => s.kind === 'analog') ?? layout.subplots[0];
  if (!sub || sub.traces.length === 0) return;

  const items = sub.traces.filter((t) => t.config.visible);
  if (items.length === 0) return;

  ctx.save();
  ctx.font = `500 11.5px ${theme.fontFamily}`;

  if (figure.legendPos === 'outside-top') {
    let totalW = 0;
    const widths = items.map((it) => ctx.measureText(it.config.label).width + 32);
    for (const w of widths) totalW += w;
    let curX = Math.max(sub.x, sub.x + (sub.width - totalW) * 0.5);
    const cy = sub.y - 14;
    items.forEach((it, idx) => {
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
      curX += widths[idx];
    });
    ctx.restore();
    return;
  }

  const rowH = 18;
  const padX = 10;
  const padY = 7;
  const maxTextW = Math.max(...items.map((it) => ctx.measureText(it.config.label).width));
  const boxW = Math.min(sub.width * 0.52, maxTextW + 44);
  const boxH = items.length * rowH + padY * 2;

  let bx = sub.x + sub.width - boxW - 10;
  let by = sub.y + 10;
  if (figure.legendPos === 'upper-left') bx = sub.x + 10;
  else if (figure.legendPos === 'lower-left') {
    bx = sub.x + 10;
    by = sub.y + sub.height - boxH - 10;
  } else if (figure.legendPos === 'lower-right') {
    by = sub.y + sub.height - boxH - 10;
  }

  ctx.fillStyle = theme.legendBg;
  ctx.strokeStyle = theme.legendBorder;
  ctx.lineWidth = 1;
  ctx.fillRect(bx, by, boxW, boxH);
  ctx.strokeRect(bx, by, boxW, boxH);

  items.forEach((it, idx) => {
    const ry = by + padY + idx * rowH + rowH * 0.5;
    ctx.strokeStyle = it.config.color;
    ctx.lineWidth = 2.2;
    setDash(ctx, it.config.lineStyle);
    ctx.beginPath();
    ctx.moveTo(bx + padX, ry);
    ctx.lineTo(bx + padX + 18, ry);
    ctx.stroke();
    ctx.setLineDash([]);
    if (it.config.marker !== 'none' || figure.mode === 'scatter') {
      drawMarker(ctx, it.config.marker === 'none' ? 'circle' : it.config.marker, bx + padX + 9, ry, 3, it.config.color);
    }
    ctx.fillStyle = theme.fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(it.config.label, bx + padX + 24, ry, boxW - padX * 2 - 24);
  });
  ctx.restore();
}

/** Render the complete Matplotlib figure onto a Canvas 2D context. */
export function renderPlotCanvas(
  ctx: CanvasRenderingContext2D,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width: number,
  height: number,
  overlay: RenderInteractionOverlay = {}
): PlotLayout {
  const theme = PLOT_THEMES[figure.theme] ?? PLOT_THEMES['mpl-grid'];
  const layout = computePlotLayout(traces, figure, width, height);

  ctx.save();
  if (!overlay.transparentBg) {
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  // Title
  if (figure.title) {
    ctx.fillStyle = theme.fg;
    ctx.font = `700 14.5px ${theme.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      figure.title,
      layout.marginLeft + (width - layout.marginLeft - layout.marginRight) / 2,
      22,
      Math.max(120, width - 24)
    );
  }

  // Render each subplot
  layout.subplots.forEach((sub, idx) => {
    const isBottom = idx === layout.subplots.length - 1;

    // Axes background
    ctx.fillStyle = theme.axesBg;
    ctx.fillRect(sub.x, sub.y, sub.width, sub.height);

    // Minor grid (independent of major grid so major grid can be toggled off on its own)
    if (figure.showMinorGrid) {
      ctx.strokeStyle = theme.minorGrid;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (const mv of layout.xDomain.minorTicks) {
        const px = mapValueToPx(mv, layout.xDomain, sub.x, sub.width);
        ctx.moveTo(px, sub.y);
        ctx.lineTo(px, sub.y + sub.height);
      }
      if (sub.kind === 'analog') {
        for (const mv of sub.yLeft.minorTicks) {
          const py = mapValueToPx(mv, sub.yLeft, sub.y, sub.height, true);
          ctx.moveTo(sub.x, py);
          ctx.lineTo(sub.x + sub.width, py);
        }
      }
      ctx.stroke();
    }

    // Major grid
    if (figure.showGrid) {
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (const tk of layout.xDomain.ticks) {
        const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
        ctx.moveTo(px, sub.y);
        ctx.lineTo(px, sub.y + sub.height);
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          ctx.moveTo(sub.x, py);
          ctx.lineTo(sub.x + sub.width, py);
        }
      }
      ctx.stroke();
    }

    // Draw trace content
    if (sub.kind === 'digital') {
      drawDigitalSubplot(ctx, sub, layout, theme);
    } else {
      drawAnalogSubplot(ctx, sub, layout, figure, theme, overlay);
    }

    // Spines (Matplotlib box)
    ctx.strokeStyle = theme.spine;
    ctx.lineWidth = 1.15;
    ctx.strokeRect(sub.x, sub.y, sub.width, sub.height);

    const showXLabel = figure.showXLabel !== false;
    const showYLabel = figure.showYLabel !== false;
    const showXTicks = figure.showXTicks !== false;
    const showYTicks = figure.showYTicks !== false;

    // Left Y ticks & label
    if (sub.kind === 'analog') {
      if (showYTicks) {
        ctx.fillStyle = theme.muted;
        ctx.strokeStyle = theme.spine;
        ctx.lineWidth = 1;
        ctx.font = `500 11px ${theme.fontFamily}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
          ctx.beginPath();
          ctx.moveTo(sub.x - 4, py);
          ctx.lineTo(sub.x, py);
          ctx.stroke();
          ctx.fillText(tk.label, sub.x - 8, py);
        }
      }

      if (showYLabel && sub.yLeftLabel) {
        ctx.save();
        ctx.translate(18, sub.y + sub.height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = theme.fg;
        ctx.font = `600 12px ${theme.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sub.yLeftLabel, 0, 0);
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
        ctx.font = `500 11px ${theme.fontFamily}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (const tk of sub.yRight.ticks) {
          const py = mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true);
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
          ctx.beginPath();
          ctx.moveTo(sub.x + sub.width, py);
          ctx.lineTo(sub.x + sub.width + 4, py);
          ctx.stroke();
          ctx.fillText(tk.label, sub.x + sub.width + 8, py);
        }
      }

      if (showYLabel && sub.yRightLabel) {
        ctx.save();
        ctx.translate(width - 16, sub.y + sub.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = rightTraceColor;
        ctx.font = `600 12px ${theme.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sub.yRightLabel, 0, 0);
        ctx.restore();
      }
    }

    // X ticks on bottom subplot
    if (isBottom) {
      if (showXTicks) {
        ctx.fillStyle = theme.muted;
        ctx.strokeStyle = theme.spine;
        ctx.lineWidth = 1;
        ctx.font = `500 11px ${theme.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const tk of layout.xDomain.ticks) {
          const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
          if (px < sub.x - 2 || px > sub.x + sub.width + 2) continue;
          ctx.beginPath();
          ctx.moveTo(px, sub.y + sub.height);
          ctx.lineTo(px, sub.y + sub.height + 4);
          ctx.stroke();
          ctx.fillText(tk.label, px, sub.y + sub.height + 8);
        }
      }
      if (showXLabel && layout.xLabel) {
        ctx.fillStyle = theme.fg;
        ctx.font = `600 12px ${theme.fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(layout.xLabel, sub.x + sub.width / 2, height - 8);
      }
    }
  });

  // Legend
  drawLegend(ctx, layout, figure, theme);

  // Draggable vertical cursors A & B
  const showCursors = overlay.showCursors ?? cursors.enabled;
  if (showCursors && !layout.isHistogram && !layout.isXY && layout.subplots.length > 0) {
    const first = layout.subplots[0];
    const last = layout.subplots[layout.subplots.length - 1];
    const topY = first.y;
    const botY = last.y + last.height;

    const drawCursorLine = (xVal: number, color: string, tag: string) => {
      if (xVal < layout.xDomain.min || xVal > layout.xDomain.max) return;
      const px = mapValueToPx(xVal, layout.xDomain, first.x, first.width);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(px, topY);
      ctx.lineTo(px, botY);
      ctx.stroke();
      ctx.setLineDash([]);
      // Top handle pill
      ctx.fillStyle = color;
      ctx.fillRect(px - 9, topY - 1, 18, 15);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 10px ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, px, topY + 6.5);
      ctx.restore();
    };

    drawCursorLine(cursors.a, theme.cursorA, 'A');
    drawCursorLine(cursors.b, theme.cursorB, 'B');
    drawCursorSnapDots(ctx, layout, traces, cursors, theme, overlay.selectedTraceId ?? null);
  }

  // Persistent trace markers & textbox/arrow annotations
  drawMarkersAndAnnotations(ctx, layout, traces, figure, theme, overlay);

  // Hover crosshair
  if (overlay.hoverPx && !overlay.traceDrag) {
    const { x: hx, y: hy } = overlay.hoverPx;
    const hitSub = layout.subplots.find(
      (s) => hx >= s.x && hx <= s.x + s.width && hy >= s.y && hy <= s.y + s.height
    );
    if (hitSub) {
      ctx.save();
      ctx.strokeStyle = theme.muted;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, hitSub.y);
      ctx.lineTo(hx, hitSub.y + hitSub.height);
      ctx.moveTo(hitSub.x, hy);
      ctx.lineTo(hitSub.x + hitSub.width, hy);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Live marker preview, arrow draft, and trace-to-subplot drop zones
  drawTransientOverlays(ctx, layout, theme, overlay);

  // Box-zoom rectangle (2D or X-only when dragged from outside plot bounds)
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
      ctx.fillRect(rx + rw / 2 - 26, ry + 6, 52, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 10px ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('X-zoom', rx + rw / 2, ry + 14);
    }
    ctx.restore();
  }

  ctx.restore();
  return layout;
}
