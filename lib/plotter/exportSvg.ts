/**
 * Full-parity Vector SVG exporter matching the Canvas 2D engine:
 * supports all 10 plot modes, legends (with custom drag offset & outside-top),
 * shaded spans, reference lines, polynomial regression + equation badge,
 * histogram Gaussian fit, eye diagram opening diamond, despine, tick direction,
 * dual-Y, digital lanes, markers, annotations, and optional A/B cursors.
 */

import { formatDigitalValue } from '../waveforms/vcd';
import { computeLegendBox, computeMarkerLabelRect, resolveSpanBounds } from './interaction';
import { computePlotLayout, decimateSeries, mapValueToPx } from './layout';
import { computeEyeDiagram } from './measurements';
import { renderRichTextSvgInner } from './richText';
import { computeHistogram, computePolynomialRegression, evaluatePoly } from './stats';
import {
  CursorState,
  FigureConfig,
  LineStyle,
  MarkerShape,
  ResolvedTrace,
  resolvePlotTheme,
} from './types';

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function svgDash(style: LineStyle): string {
  if (style === 'dashed') return ' stroke-dasharray="7 4"';
  if (style === 'dotted') return ' stroke-dasharray="2 3"';
  if (style === 'dashdot') return ' stroke-dasharray="7 3 2 3"';
  return '';
}

function svgMarker(shape: MarkerShape, cx: number, cy: number, size: number, color: string, opacity: number): string {
  const r = Math.max(2, size);
  const x = cx.toFixed(1);
  const y = cy.toFixed(1);
  const op = opacity < 0.99 ? ` fill-opacity="${opacity.toFixed(2)}" stroke-opacity="${opacity.toFixed(2)}"` : '';
  if (shape === 'square') {
    return `<rect x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}" fill="${color}"${op}/>`;
  }
  if (shape === 'triangle') {
    return `<polygon points="${x},${(cy - r * 1.15).toFixed(1)} ${(cx + r).toFixed(1)},${(cy + r * 0.9).toFixed(1)} ${(cx - r).toFixed(1)},${(cy + r * 0.9).toFixed(1)}" fill="${color}"${op}/>`;
  }
  if (shape === 'diamond') {
    return `<polygon points="${x},${(cy - r * 1.15).toFixed(1)} ${(cx + r * 1.15).toFixed(1)},${y} ${x},${(cy + r * 1.15).toFixed(1)} ${(cx - r * 1.15).toFixed(1)},${y}" fill="${color}"${op}/>`;
  }
  if (shape === 'cross') {
    return `<path d="M ${(cx - r).toFixed(1)} ${(cy - r).toFixed(1)} L ${(cx + r).toFixed(1)} ${(cy + r).toFixed(1)} M ${(cx + r).toFixed(1)} ${(cy - r).toFixed(1)} L ${(cx - r).toFixed(1)} ${(cy + r).toFixed(1)}" stroke="${color}" stroke-width="1.4"${op}/>`;
  }
  return `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${color}"${op}/>`;
}

export function exportPlotSvg(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width = 960,
  transparentBg = false,
  isSiteDark = false
): string {
  const height = Math.round(width / Math.max(0.6, figure.aspectRatio));
  const theme = resolvePlotTheme(figure.theme, isSiteDark);
  const layout = computePlotLayout(traces, figure, width, height);
  const baseFont = Math.max(9, Math.min(16, figure.fontSize ?? 11.5));
  const tickFontSize = Math.max(9, baseFont - 0.5);
  const labelFontSize = Math.min(17, baseFont + 0.5);
  const titleFontSize = Math.min(20, baseFont + 3);
  const tickDir = figure.tickDirection ?? 'out';
  const despine = Boolean(figure.despine);
  const tSign = tickDir === 'in' ? 1 : -1;
  const out: string[] = [];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${escapeXml(theme.fontFamily)}">`
  );
  if (!transparentBg) {
    out.push(`<rect width="${width}" height="${height}" fill="${theme.bg}"/>`);
  }
  if (figure.title) {
    const cx = layout.marginLeft + (width - layout.marginLeft - layout.marginRight) / 2;
    out.push(
      `<text x="${cx.toFixed(1)}" y="24" text-anchor="middle" font-size="${titleFontSize}" font-weight="700" fill="${theme.fg}">${renderRichTextSvgInner(figure.title, titleFontSize)}</text>`
    );
  }

  out.push('<defs>');
  layout.subplots.forEach((sub, idx) => {
    out.push(
      `<clipPath id="subclip-${idx}"><rect x="${sub.x}" y="${sub.y}" width="${sub.width}" height="${sub.height}"/></clipPath>`
    );
  });
  out.push('</defs>');

  const showXLabel = figure.showXLabel !== false;
  const showYLabel = figure.showYLabel !== false;
  const showXTicks = figure.showXTicks !== false;
  const showYTicks = figure.showYTicks !== false;

  layout.subplots.forEach((sub, sIdx) => {
    const isBottom = sIdx === layout.subplots.length - 1;
    out.push(`<rect x="${sub.x}" y="${sub.y}" width="${sub.width}" height="${sub.height}" fill="${theme.axesBg}"/>`);

    if (figure.showMinorGrid) {
      for (const mv of layout.xDomain.minorTicks) {
        const px = mapValueToPx(mv, layout.xDomain, sub.x, sub.width);
        out.push(`<line x1="${px.toFixed(2)}" y1="${sub.y}" x2="${px.toFixed(2)}" y2="${sub.y + sub.height}" stroke="${theme.minorGrid}" stroke-width="0.6"/>`);
      }
      if (sub.kind === 'analog') {
        for (const mv of sub.yLeft.minorTicks) {
          const py = mapValueToPx(mv, sub.yLeft, sub.y, sub.height, true);
          out.push(`<line x1="${sub.x}" y1="${py.toFixed(2)}" x2="${sub.x + sub.width}" y2="${py.toFixed(2)}" stroke="${theme.minorGrid}" stroke-width="0.6"/>`);
        }
      }
    }

    if (figure.showGrid) {
      for (const tk of layout.xDomain.ticks) {
        const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
        out.push(`<line x1="${px.toFixed(2)}" y1="${sub.y}" x2="${px.toFixed(2)}" y2="${sub.y + sub.height}" stroke="${theme.grid}" stroke-width="0.85"/>`);
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          out.push(`<line x1="${sub.x}" y1="${py.toFixed(2)}" x2="${sub.x + sub.width}" y2="${py.toFixed(2)}" stroke="${theme.grid}" stroke-width="0.85"/>`);
        }
      }
    }

    out.push(`<g clip-path="url(#subclip-${sIdx})">`);

    // Shaded spans
    if (sub.kind === 'analog') {
      for (const span of figure.spans) {
        if (span.subplot !== sub.index) continue;
        const resolved = resolveSpanBounds(span, cursors);
        if (!resolved.active) continue;
        const fill = span.color || '#10b981';
        const opVal = Math.max(0.04, Math.min(0.8, span.opacity ?? 0.16));
        const opAttr = fill.startsWith('#') ? ` fill-opacity="${opVal.toFixed(2)}"` : '';
        if (span.orientation === 'v') {
          const px0 = mapValueToPx(resolved.min, layout.xDomain, sub.x, sub.width);
          const px1 = mapValueToPx(resolved.max, layout.xDomain, sub.x, sub.width);
          const left = Math.min(px0, px1);
          const rw = Math.abs(px1 - px0);
          out.push(`<rect x="${left.toFixed(1)}" y="${sub.y}" width="${rw.toFixed(1)}" height="${sub.height}" fill="${escapeXml(fill)}"${opAttr}/>`);
          if (span.showLabel !== false && resolved.label && rw >= 26) {
            out.push(`<text x="${(left + rw / 2).toFixed(1)}" y="${(sub.y + 15).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="${theme.muted}">${escapeXml(resolved.label)}</text>`);
          }
        } else {
          const py0 = mapValueToPx(resolved.min, sub.yLeft, sub.y, sub.height, true);
          const py1 = mapValueToPx(resolved.max, sub.yLeft, sub.y, sub.height, true);
          const top = Math.min(py0, py1);
          const rh = Math.abs(py1 - py0);
          out.push(`<rect x="${sub.x}" y="${top.toFixed(1)}" width="${sub.width}" height="${rh.toFixed(1)}" fill="${escapeXml(fill)}"${opAttr}/>`);
          if (span.showLabel !== false && resolved.label && rh >= 14) {
            out.push(`<text x="${(sub.x + sub.width - 8).toFixed(1)}" y="${(top + rh / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="600" fill="${theme.muted}">${escapeXml(resolved.label)}</text>`);
          }
        }
      }

      // Reference lines
      for (const ref of figure.refLines) {
        if (ref.subplot !== sub.index) continue;
        const col = ref.color || theme.muted;
        if (ref.orientation === 'h') {
          const dom = ref.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
          const py = mapValueToPx(ref.value, dom, sub.y, sub.height, true);
          out.push(`<line x1="${sub.x}" y1="${py.toFixed(1)}" x2="${sub.x + sub.width}" y2="${py.toFixed(1)}" stroke="${col}" stroke-width="1.25" stroke-dasharray="5 4"/>`);
          if (ref.label) {
            out.push(`<text x="${(sub.x + sub.width - 8).toFixed(1)}" y="${Math.max(sub.y + 12, py - 4).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="600" fill="${col}">${escapeXml(ref.label)}</text>`);
          }
        } else {
          const px = mapValueToPx(ref.value, layout.xDomain, sub.x, sub.width);
          out.push(`<line x1="${px.toFixed(1)}" y1="${sub.y}" x2="${px.toFixed(1)}" y2="${sub.y + sub.height}" stroke="${col}" stroke-width="1.25" stroke-dasharray="5 4"/>`);
          if (ref.label) {
            out.push(`<text x="${(px + 6).toFixed(1)}" y="${(sub.y + 22).toFixed(1)}" text-anchor="start" font-size="10.5" font-weight="600" fill="${col}">${escapeXml(ref.label)}</text>`);
          }
        }
      }
    }

    // Plot content
    if (sub.kind === 'digital') {
      const laneH = sub.height / Math.max(1, sub.traces.length);
      const padY = Math.max(4, Math.min(8, laneH * 0.16));
      sub.traces.forEach((tr, idx) => {
        const top = sub.y + idx * laneH;
        const yHi = top + padY;
        const yLo = top + laneH - padY;
        const yMid = 0.5 * (yHi + yLo);
        const dig = tr.digital;
        if (!dig) return;
        if (dig.width <= 1) {
          const pts: string[] = [];
          for (let i = 0; i < dig.times.length; i++) {
            const t0 = dig.times[i];
            const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
            if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
            const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
            const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
            const yv = dig.values[i] === '1' ? yHi : dig.values[i] === '0' ? yLo : yMid;
            pts.push(`${x0.toFixed(1)},${yv.toFixed(1)}`, `${x1.toFixed(1)},${yv.toFixed(1)}`);
          }
          if (pts.length) {
            out.push(`<polyline fill="none" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" points="${pts.join(' ')}"/>`);
          }
        } else {
          const radix = tr.config.radix ?? dig.radix ?? 'hex';
          for (let i = 0; i < dig.times.length; i++) {
            const t0 = dig.times[i];
            const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
            if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
            const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
            const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
            const w = x1 - x0;
            if (w < 1) continue;
            const b = Math.min(4, w * 0.25);
            const poly = `${x0.toFixed(1)},${yMid.toFixed(1)} ${(x0 + b).toFixed(1)},${yHi.toFixed(1)} ${(x1 - b).toFixed(1)},${yHi.toFixed(1)} ${x1.toFixed(1)},${yMid.toFixed(1)} ${(x1 - b).toFixed(1)},${yLo.toFixed(1)} ${(x0 + b).toFixed(1)},${yLo.toFixed(1)}`;
            out.push(`<polygon points="${poly}" fill="${tr.config.color}" fill-opacity="0.12" stroke="${tr.config.color}" stroke-width="1.3"/>`);
            if (w >= 34) {
              const txt = formatDigitalValue(dig.values[i], dig.width, radix);
              out.push(`<text x="${((x0 + x1) / 2).toFixed(1)}" y="${(yMid + 3.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="${theme.fg}">${escapeXml(txt)}</text>`);
            }
          }
        }
      });
    } else if (layout.isHistogram && sub.traces.length > 0) {
      const tr = sub.traces[0];
      const hist = layout.cachedHistogram ?? computeHistogram(tr.y, figure.histogram.bins, figure.histogram.density);
      if (hist) {
        const zeroY = mapValueToPx(0, sub.yLeft, sub.y, sub.height, true);
        for (let i = 0; i < hist.heights.length; i++) {
          const px0 = mapValueToPx(hist.edges[i], layout.xDomain, sub.x, sub.width);
          const px1 = mapValueToPx(hist.edges[i + 1], layout.xDomain, sub.x, sub.width);
          const py = mapValueToPx(hist.heights[i], sub.yLeft, sub.y, sub.height, true);
          out.push(`<rect x="${px0.toFixed(1)}" y="${py.toFixed(1)}" width="${Math.max(1, px1 - px0 - 1).toFixed(1)}" height="${Math.max(0, zeroY - py).toFixed(1)}" fill="${tr.config.color}" fill-opacity="${(0.8 * tr.config.opacity).toFixed(2)}" stroke="${theme.axesBg}" stroke-width="0.8"/>`);
        }
        if (figure.histogram.showGaussianFit && hist.std > 1e-12) {
          const pts: string[] = [];
          const steps = 120;
          const scale = figure.histogram.density ? 1 : hist.totalCount * hist.binWidth;
          for (let i = 0; i <= steps; i++) {
            const xv = layout.xDomain.min + (i / steps) * (layout.xDomain.max - layout.xDomain.min);
            const z = (xv - hist.mean) / hist.std;
            const pdf = (scale / (hist.std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
            const px = mapValueToPx(xv, layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(pdf, sub.yLeft, sub.y, sub.height, true);
            pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          }
          out.push(`<polyline fill="none" stroke="${theme.cursorA}" stroke-width="2.1" points="${pts.join(' ')}"/>`);
        }
      }
    } else if (layout.isEye && sub.traces.length > 0) {
      const tr = sub.traces[0];
      const { segments, metrics } = layout.cachedEye ?? computeEyeDiagram(tr.x, tr.y, figure.eye);
      for (const seg of segments) {
        const pts = seg.x
          .map((xv, i) => `${mapValueToPx(xv, layout.xDomain, sub.x, sub.width).toFixed(1)},${mapValueToPx(seg.y[i], sub.yLeft, sub.y, sub.height, true).toFixed(1)}`)
          .join(' ');
        out.push(`<polyline fill="none" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" stroke-opacity="${Math.max(0.2, tr.config.opacity)}" points="${pts}"/>`);
      }
      if (metrics && metrics.eyeHeight > 0) {
        const rawCenter = metrics.eyeCenterPhase ?? 0.5 * figure.eye.uiPeriod;
        const midX = rawCenter < 0.25 * figure.eye.uiPeriod && figure.eye.uiSpan >= 2 ? rawCenter + figure.eye.uiPeriod : rawCenter;
        const midY = 0.5 * (metrics.highMean + metrics.lowMean);
        const pxC = mapValueToPx(midX, layout.xDomain, sub.x, sub.width);
        const pyTop = mapValueToPx(midY + 0.5 * metrics.eyeHeight, sub.yLeft, sub.y, sub.height, true);
        const pyBot = mapValueToPx(midY - 0.5 * metrics.eyeHeight, sub.yLeft, sub.y, sub.height, true);
        const pxL = mapValueToPx(midX - 0.5 * metrics.eyeWidth, layout.xDomain, sub.x, sub.width);
        const pxR = mapValueToPx(midX + 0.5 * metrics.eyeWidth, layout.xDomain, sub.x, sub.width);
        const pyMid = mapValueToPx(midY, sub.yLeft, sub.y, sub.height, true);
        out.push(`<polygon points="${pxC.toFixed(1)},${pyTop.toFixed(1)} ${pxR.toFixed(1)},${pyMid.toFixed(1)} ${pxC.toFixed(1)},${pyBot.toFixed(1)} ${pxL.toFixed(1)},${pyMid.toFixed(1)}" fill="none" stroke="#10b981" stroke-width="1.6" stroke-dasharray="4 3"/>`);
      }
    } else if (layout.isXY && sub.traces.length >= 2) {
      const xSrc = sub.traces.find((t) => t.config.id === figure.xyXTraceId) ?? sub.traces[0];
      for (const tr of sub.traces) {
        if (tr.config.id === xSrc.config.id) continue;
        const n = Math.min(xSrc.y.length, tr.y.length);
        const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const pts: string[] = [];
        for (let i = 0; i < n; i++) {
          const px = mapValueToPx(xSrc.y[i], layout.xDomain, sub.x, sub.width);
          const py = mapValueToPx(tr.y[i], yDom, sub.y, sub.height, true);
          pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
        }
        out.push(`<polyline fill="none" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" stroke-opacity="${tr.config.opacity}"${svgDash(tr.config.lineStyle)} points="${pts.join(' ')}"/>`);
      }
    } else {
      const barCount = Math.max(1, sub.traces.filter((t) => t.kind === 'analog').length);
      sub.traces.forEach((tr, traceIdx) => {
        const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const { xs, ys } = decimateSeries(tr.x, tr.y, layout.xDomain.min, layout.xDomain.max, 1200);
        if (xs.length === 0) return;

        if (figure.mode === 'bar') {
          const zeroY = mapValueToPx(0, yDom, sub.y, sub.height, true);
          const slotW = xs.length > 1 ? Math.max(3, (sub.width / xs.length) * 0.78) : 16;
          const singleW = Math.max(2, slotW / barCount);
          for (let i = 0; i < xs.length; i++) {
            const cx = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            const bx = cx - slotW / 2 + traceIdx * singleW;
            out.push(`<rect x="${bx.toFixed(1)}" y="${Math.min(py, zeroY).toFixed(1)}" width="${Math.max(1.5, singleW - 1).toFixed(1)}" height="${Math.abs(zeroY - py).toFixed(1)}" fill="${tr.config.color}" fill-opacity="${tr.config.opacity}"/>`);
          }
        } else if (figure.mode === 'stem') {
          const zeroY = mapValueToPx(0, yDom, sub.y, sub.height, true);
          const shape = tr.config.marker === 'none' ? 'circle' : tr.config.marker;
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            out.push(`<line x1="${px.toFixed(1)}" y1="${zeroY.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" stroke-opacity="${tr.config.opacity}"/>`);
            out.push(svgMarker(shape, px, py, Math.max(3, tr.config.markerSize), tr.config.color, tr.config.opacity));
          }
        } else if (figure.mode === 'scatter') {
          const shape = tr.config.marker === 'none' ? 'circle' : tr.config.marker;
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            out.push(svgMarker(shape, px, py, Math.max(3.5, tr.config.markerSize), tr.config.color, tr.config.opacity));
          }
        } else {
          const pts: string[] = [];
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            if (figure.mode === 'step' && i > 0) {
              const prevPy = mapValueToPx(ys[i - 1], yDom, sub.y, sub.height, true);
              pts.push(`${px.toFixed(1)},${prevPy.toFixed(1)}`);
            }
            pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          }
          if (figure.mode === 'area') {
            const baseY = mapValueToPx(Math.max(yDom.min, 0), yDom, sub.y, sub.height, true);
            const firstX = mapValueToPx(xs[0], layout.xDomain, sub.x, sub.width);
            const lastX = mapValueToPx(xs[xs.length - 1], layout.xDomain, sub.x, sub.width);
            out.push(`<polygon fill="${tr.config.color}" fill-opacity="${(0.2 * tr.config.opacity).toFixed(2)}" points="${pts.join(' ')} ${lastX.toFixed(1)},${baseY.toFixed(1)} ${firstX.toFixed(1)},${baseY.toFixed(1)}"/>`);
          }
          out.push(`<polyline fill="none" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" stroke-opacity="${tr.config.opacity}"${svgDash(tr.config.lineStyle)} points="${pts.join(' ')}"/>`);
          if (tr.config.marker !== 'none' && xs.length <= 250) {
            for (let i = 0; i < xs.length; i++) {
              const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
              const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
              out.push(svgMarker(tr.config.marker, px, py, tr.config.markerSize, tr.config.color, tr.config.opacity));
            }
          }
        }
      });

      // Regression overlay in SVG
      if (figure.regression.enabled) {
        const target = sub.traces.find((t) => t.config.id === figure.regression.traceId) ?? sub.traces[0];
        if (target) {
          const reg = computePolynomialRegression(target.x, target.y, figure.regression.degree, layout.xDomain.min, layout.xDomain.max);
          if (reg) {
            const yDom = target.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
            const pts: string[] = [];
            for (let i = 0; i <= 140; i++) {
              const xv = layout.xDomain.min + (i / 140) * (layout.xDomain.max - layout.xDomain.min);
              const px = mapValueToPx(xv, layout.xDomain, sub.x, sub.width);
              const py = mapValueToPx(evaluatePoly(reg.coeffs, xv), yDom, sub.y, sub.height, true);
              pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
            }
            out.push(`<polyline fill="none" stroke="${theme.cursorA}" stroke-width="2.2" stroke-dasharray="6 4" points="${pts.join(' ')}"/>`);
            const badge = `${reg.equation}  (R² = ${reg.r2.toFixed(4)})`;
            const bw = badge.length * 6.8 + 16;
            out.push(`<rect x="${(sub.x + 10).toFixed(1)}" y="${(sub.y + 10).toFixed(1)}" width="${bw.toFixed(1)}" height="24" rx="5" fill="${theme.bg}" fill-opacity="0.92" stroke="${theme.legendBorder}" stroke-width="1"/>`);
            out.push(`<text x="${(sub.x + 18).toFixed(1)}" y="${(sub.y + 25.5).toFixed(1)}" font-size="11" font-weight="600" fill="${theme.fg}">${escapeXml(badge)}</text>`);
          }
        }
      }
    }

    out.push('</g>');

    // Labels & ticks outside clip
    if (sub.kind === 'digital') {
      const laneH = sub.height / Math.max(1, sub.traces.length);
      sub.traces.forEach((tr, idx) => {
        const yMid = sub.y + (idx + 0.5) * laneH;
        out.push(`<text x="${(sub.x - 10).toFixed(1)}" y="${(yMid + 3.5).toFixed(1)}" text-anchor="end" font-size="${tickFontSize}" font-weight="600" fill="${tr.config.color}">${escapeXml(tr.config.label)}</text>`);
      });
    } else {
      if (showYTicks) {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          out.push(`<line x1="${sub.x}" y1="${py.toFixed(1)}" x2="${(sub.x + 4.5 * tSign).toFixed(1)}" y2="${py.toFixed(1)}" stroke="${theme.spine}" stroke-width="1"/>`);
          out.push(`<text x="${(sub.x - 8).toFixed(1)}" y="${(py + 3.5).toFixed(1)}" text-anchor="end" font-size="${tickFontSize}" fill="${theme.muted}">${escapeXml(tk.label)}</text>`);
        }
      }
      if (showYLabel && sub.yLeftLabel) {
        out.push(`<text x="18" y="${(sub.y + sub.height / 2).toFixed(1)}" text-anchor="middle" font-size="${labelFontSize}" font-weight="600" fill="${theme.fg}" transform="rotate(-90 18 ${(sub.y + sub.height / 2).toFixed(1)})">${renderRichTextSvgInner(sub.yLeftLabel, labelFontSize)}</text>`);
      }
      if (sub.yRight) {
        const col = sub.traces.find((t) => t.config.yAxis === 'right')?.config.color ?? theme.fg;
        if (showYTicks) {
          for (const tk of sub.yRight.ticks) {
            const py = mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true);
            out.push(`<line x1="${(sub.x + sub.width).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(sub.x + sub.width - 4.5 * tSign).toFixed(1)}" y2="${py.toFixed(1)}" stroke="${col}" stroke-width="1"/>`);
            out.push(`<text x="${(sub.x + sub.width + 8).toFixed(1)}" y="${(py + 3.5).toFixed(1)}" text-anchor="start" font-size="${tickFontSize}" fill="${col}">${escapeXml(tk.label)}</text>`);
          }
        }
        if (showYLabel && sub.yRightLabel) {
          const rx = width - 16;
          const ry = sub.y + sub.height / 2;
          out.push(`<text x="${rx}" y="${ry.toFixed(1)}" text-anchor="middle" font-size="${labelFontSize}" font-weight="600" fill="${col}" transform="rotate(90 ${rx} ${ry.toFixed(1)})">${renderRichTextSvgInner(sub.yRightLabel, labelFontSize)}</text>`);
        }
      }
    }

    // Spines (honor despine)
    if (despine) {
      out.push(`<path d="M ${sub.x} ${sub.y} L ${sub.x} ${sub.y + sub.height} L ${sub.x + sub.width} ${sub.y + sub.height}${sub.yRight ? ` M ${sub.x + sub.width} ${sub.y} L ${sub.x + sub.width} ${sub.y + sub.height}` : ''}" fill="none" stroke="${theme.spine}" stroke-width="1.15"/>`);
    } else {
      out.push(`<rect x="${sub.x}" y="${sub.y}" width="${sub.width}" height="${sub.height}" fill="none" stroke="${theme.spine}" stroke-width="1.15"/>`);
    }

    if (isBottom) {
      if (showXTicks) {
        for (const tk of layout.xDomain.ticks) {
          const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
          out.push(`<line x1="${px.toFixed(1)}" y1="${(sub.y + sub.height).toFixed(1)}" x2="${px.toFixed(1)}" y2="${(sub.y + sub.height - 4.5 * tSign).toFixed(1)}" stroke="${theme.spine}" stroke-width="1"/>`);
          out.push(`<text x="${px.toFixed(1)}" y="${(sub.y + sub.height + 18).toFixed(1)}" text-anchor="middle" font-size="${tickFontSize}" fill="${theme.muted}">${escapeXml(tk.label)}</text>`);
        }
      }
      if (showXLabel && layout.xLabel) {
        out.push(`<text x="${(sub.x + sub.width / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="${labelFontSize}" font-weight="600" fill="${theme.fg}">${renderRichTextSvgInner(layout.xLabel, labelFontSize)}</text>`);
      }
    }
  });

  // Legend in SVG (honoring position & custom offset)
  const legendBox = computeLegendBox(layout, figure);
  if (legendBox) {
    if (legendBox.outsideTop) {
      let curX = legendBox.x;
      const cy = legendBox.y + legendBox.height * 0.5;
      for (const it of legendBox.items) {
        out.push(`<line x1="${curX.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(curX + 16).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${it.config.color}" stroke-width="2.2"${svgDash(it.config.lineStyle)}/>`);
        out.push(`<text x="${(curX + 21).toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" font-size="${baseFont}" font-weight="500" fill="${theme.fg}">${escapeXml(it.config.label)}</text>`);
        curX += it.config.label.length * baseFont * 0.58 + 32;
      }
    } else {
      out.push(`<rect x="${legendBox.x.toFixed(1)}" y="${legendBox.y.toFixed(1)}" width="${legendBox.width.toFixed(1)}" height="${legendBox.height.toFixed(1)}" rx="6" fill="${theme.bg}" fill-opacity="0.93" stroke="${theme.legendBorder}" stroke-width="1"/>`);
      legendBox.items.forEach((it, idx) => {
        const ry = legendBox.y + legendBox.padY + idx * legendBox.rowH + legendBox.rowH * 0.5;
        out.push(`<line x1="${(legendBox.x + legendBox.padX).toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(legendBox.x + legendBox.padX + 18).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${it.config.color}" stroke-width="2.2"${svgDash(it.config.lineStyle)}/>`);
        out.push(`<text x="${(legendBox.x + legendBox.padX + 24).toFixed(1)}" y="${(ry + 3.5).toFixed(1)}" font-size="${baseFont}" font-weight="500" fill="${theme.fg}">${escapeXml(it.config.label)}</text>`);
      });
    }
  }

  // Optional A/B cursors
  if (figure.exportShowCursors && cursors.enabled && layout.subplots.length > 0) {
    const first = layout.subplots[0];
    const last = layout.subplots[layout.subplots.length - 1];
    for (const [val, col, tag] of [[cursors.a, theme.cursorA, 'A'], [cursors.b, theme.cursorB, 'B']] as const) {
      if (val >= layout.xDomain.min && val <= layout.xDomain.max) {
        const px = mapValueToPx(val, layout.xDomain, first.x, first.width);
        out.push(`<line x1="${px.toFixed(1)}" y1="${first.y}" x2="${px.toFixed(1)}" y2="${last.y + last.height}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5 3"/>`);
        out.push(`<rect x="${(px - 9).toFixed(1)}" y="${(first.y - 1).toFixed(1)}" width="18" height="16" rx="4" fill="${col}"/>`);
        out.push(`<text x="${px.toFixed(1)}" y="${(first.y + 10.5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff">${tag}</text>`);
      }
    }
  }

  // Persistent trace markers
  for (const m of figure.markers) {
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    const col = m.color || theme.cursorA;
    if (m.showLabel !== false) {
      const caption = m.label || `(${m.x.toPrecision(3)}, ${m.y.toPrecision(3)})`;
      const estW = Math.max(46, caption.length * 6.8 + 14);
      const { bx, by, boxW, boxH } = computeMarkerLabelRect(m, px, py, sub, estW, 20);
      const lx = Math.max(bx, Math.min(bx + boxW, px));
      const ly = Math.max(by, Math.min(by + boxH, py));
      if (Math.hypot(lx - px, ly - py) > 4) {
        out.push(`<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${col}" stroke-width="1" stroke-dasharray="3 2"/>`);
      }
      out.push(`<polygon points="${px.toFixed(1)},${(py - 6).toFixed(1)} ${(px + 6).toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${(py + 6).toFixed(1)} ${(px - 6).toFixed(1)},${py.toFixed(1)}" fill="${col}" stroke="${theme.bg}" stroke-width="1.5"/>`);
      out.push(`<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH}" rx="4" fill="${theme.axesBg}" fill-opacity="0.92" stroke="${col}" stroke-width="1"/>`);
      out.push(`<text x="${(bx + 6).toFixed(1)}" y="${(by + 13.5).toFixed(1)}" font-size="10.5" font-weight="600" fill="${theme.fg}">${escapeXml(caption)}</text>`);
    } else {
      out.push(`<polygon points="${px.toFixed(1)},${(py - 6).toFixed(1)} ${(px + 6).toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${(py + 6).toFixed(1)} ${(px - 6).toFixed(1)},${py.toFixed(1)}" fill="${col}" stroke="${theme.bg}" stroke-width="1.5"/>`);
    }
  }

  // Persistent multi-line textboxes & arrows
  for (const ann of figure.annotations) {
    const sub = layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);
    const col = ann.color || theme.fg;
    if (ann.kind === 'textbox') {
      const fontSize = ann.fontSize ?? 11.5;
      const fontWeight = ann.fontWeight === 'normal' ? '400' : '600';
      const align = ann.textAlign ?? 'left';
      const pad = ann.padding ?? 8;
      const bgOpacity = ann.bgOpacity ?? 0.92;
      const borderWidth = ann.borderWidth ?? 1.2;
      const lines = (ann.text || 'Note').split('\n');
      const lineH = Math.round(fontSize * 1.35);
      const maxChars = Math.max(...lines.map((l) => l.length), 4);
      const boxW = Math.max(48, maxChars * (fontSize * 0.62) + pad * 2);
      const boxH = lines.length * lineH + pad * 1.5;
      const topY = py - boxH / 2;
      if (bgOpacity > 0 || borderWidth > 0) {
        out.push(`<rect x="${px.toFixed(1)}" y="${topY.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" rx="4" fill="${ann.bgColor || theme.axesBg}" fill-opacity="${bgOpacity.toFixed(2)}" stroke="${col}" stroke-width="${borderWidth.toFixed(1)}"/>`);
      }
      const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
      const tx = align === 'center' ? px + boxW / 2 : align === 'right' ? px + boxW - pad : px + pad;
      lines.forEach((line, li) => {
        const ty = topY + pad * 0.75 + (li + 0.78) * lineH;
        out.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-size="${fontSize}" font-weight="${fontWeight}" fill="${col}">${escapeXml(line)}</text>`);
      });
    } else {
      const px2 = mapValueToPx(ann.x2 ?? ann.x, layout.xDomain, sub.x, sub.width);
      const py2 = mapValueToPx(ann.y2 ?? ann.y, yDom, sub.y, sub.height, true);
      const ang = Math.atan2(py - py2, px - px2);
      const a1x = px - 10 * Math.cos(ang - Math.PI / 6);
      const a1y = py - 10 * Math.sin(ang - Math.PI / 6);
      const a2x = px - 10 * Math.cos(ang + Math.PI / 6);
      const a2y = py - 10 * Math.sin(ang + Math.PI / 6);
      out.push(`<line x1="${px2.toFixed(1)}" y1="${py2.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${col}" stroke-width="1.8"/>`);
      out.push(`<polygon points="${px.toFixed(1)},${py.toFixed(1)} ${a1x.toFixed(1)},${a1y.toFixed(1)} ${a2x.toFixed(1)},${a2y.toFixed(1)}" fill="${col}"/>`);
      if (ann.text) {
        const lines = ann.text.split('\n');
        lines.forEach((line, li) => {
          out.push(`<text x="${px2.toFixed(1)}" y="${(py2 - 8 - (lines.length - 1 - li) * 14).toFixed(1)}" text-anchor="middle" font-size="${ann.fontSize ?? 11}" font-weight="600" fill="${col}">${escapeXml(line)}</text>`);
        });
      }
    }
  }

  out.push('</svg>');
  return out.join('\n');
}
