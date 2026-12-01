/**
 * Full-parity lazy-loaded Vector PDF exporter (@cantoo/pdf-lib):
 *   - Dynamically imports @cantoo/pdf-lib only when the user exports PDF
 *   - Liang-Barsky exact line segment clipping to subplot bounds (never drops crossing segments)
 *   - Supports all plot modes, minor grids, shaded spans, reference lines, legends,
 *     dual-Y right ticks & rotated labels, digital lanes, line dashes, regression,
 *     markers, annotations, A/B cursors, and physical paper presets (IEEE single/double).
 */

import { formatDigitalValue } from '../waveforms/vcd';
import { computeLegendBox, computeMarkerLabelRect, resolveSpanBounds } from './interaction';
import { computePlotLayout, decimateSeries, mapValueToPx } from './layout';
import { computeEyeDiagram } from './measurements';
import { computeHistogram, computePolynomialRegression, evaluatePoly } from './stats';
import {
  CursorState,
  FigureConfig,
  LineStyle,
  ResolvedTrace,
  resolvePlotTheme,
} from './types';

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      Number.parseInt(clean[0] + clean[0], 16) / 255,
      Number.parseInt(clean[1] + clean[1], 16) / 255,
      Number.parseInt(clean[2] + clean[2], 16) / 255,
    ];
  }
  if (clean.length >= 6) {
    return [
      Number.parseInt(clean.slice(0, 2), 16) / 255,
      Number.parseInt(clean.slice(2, 4), 16) / 255,
      Number.parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return [0.1, 0.1, 0.1];
}

function pdfDashArray(style: LineStyle): number[] | undefined {
  if (style === 'dashed') return [6, 3.5];
  if (style === 'dotted') return [1.8, 2.5];
  if (style === 'dashdot') return [6, 2.5, 1.8, 2.5];
  return undefined;
}

/** Liang-Barsky exact 2D line segment clipping against [xMin, xMax] × [yMin, yMax]. */
function clipSegment(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number
): [number, number, number, number] | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - xMin, xMax - x0, y0 - yMin, yMax - y0];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return null;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

function pdfSafeText(s: string): string {
  return s
    .replace(/µ|μ/g, 'u')
    .replace(/—|–/g, '-')
    .replace(/°/g, ' deg')
    .replace(/²/g, '^2')
    .replace(/·/g, '*')
    .replace(/[^\x20-\x7E]/g, '?');
}

export interface PdfExportOptions {
  widthPt?: number;
  isSiteDark?: boolean;
  pdfLib?: typeof import('@cantoo/pdf-lib');
}

/** Generate crisp full-parity Vector PDF using lazy-loaded @cantoo/pdf-lib. */
export async function exportPlotPdf(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  opts: PdfExportOptions = {}
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, degrees, rgb } = opts.pdfLib ?? (await import('@cantoo/pdf-lib'));

  const width = opts.widthPt ?? 792;
  const height = Math.round(width / Math.max(0.6, figure.aspectRatio));
  const theme = resolvePlotTheme(figure.theme, opts.isSiteDark);
  const layout = computePlotLayout(traces, figure, width, height);

  const doc = await PDFDocument.create();
  const page = doc.addPage([width, height]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const toPdfY = (yCanvas: number) => height - yCanvas;
  const toRgb = (hex: string) => {
    const [r, g, b] = hexToRgbTuple(hex);
    return rgb(r, g, b);
  };

  const cBg = toRgb(theme.bg);
  const cAxes = toRgb(theme.axesBg);
  const cFg = toRgb(theme.fg);
  const cMuted = toRgb(theme.muted);
  const cGrid = toRgb(theme.grid);
  const cMinor = toRgb(theme.minorGrid);
  const cSpine = toRgb(theme.spine);

  page.drawRectangle({ x: 0, y: 0, width, height, color: cBg });

  if (figure.title) {
    const safeTitle = pdfSafeText(figure.title);
    const tw = fontBold.widthOfTextAtSize(safeTitle, 13);
    page.drawText(safeTitle, {
      x: layout.marginLeft + (width - layout.marginLeft - layout.marginRight - tw) / 2,
      y: toPdfY(24),
      size: 13,
      font: fontBold,
      color: cFg,
    });
  }

  const drawClippedPolyline = (
    pts: Array<[number, number]>,
    sub: { x: number; y: number; width: number; height: number },
    color: ReturnType<typeof rgb>,
    thickness: number,
    opacity: number,
    dashArray?: number[]
  ) => {
    for (let i = 1; i < pts.length; i++) {
      const clipped = clipSegment(
        pts[i - 1][0],
        pts[i - 1][1],
        pts[i][0],
        pts[i][1],
        sub.x,
        sub.y,
        sub.x + sub.width,
        sub.y + sub.height
      );
      if (!clipped) continue;
      page.drawLine({
        start: { x: clipped[0], y: toPdfY(clipped[1]) },
        end: { x: clipped[2], y: toPdfY(clipped[3]) },
        thickness,
        color,
        opacity,
        dashArray,
      });
    }
  };

  const showXLabelPdf = figure.showXLabel !== false;
  const showYLabelPdf = figure.showYLabel !== false;
  const showXTicksPdf = figure.showXTicks !== false;
  const showYTicksPdf = figure.showYTicks !== false;
  const despine = Boolean(figure.despine);

  for (let sIdx = 0; sIdx < layout.subplots.length; sIdx++) {
    const sub = layout.subplots[sIdx];
    const isBottom = sIdx === layout.subplots.length - 1;
    page.drawRectangle({
      x: sub.x,
      y: toPdfY(sub.y + sub.height),
      width: sub.width,
      height: sub.height,
      color: cAxes,
    });

    // Minor grid
    if (figure.showMinorGrid) {
      for (const mv of layout.xDomain.minorTicks) {
        const px = mapValueToPx(mv, layout.xDomain, sub.x, sub.width);
        page.drawLine({ start: { x: px, y: toPdfY(sub.y) }, end: { x: px, y: toPdfY(sub.y + sub.height) }, thickness: 0.4, color: cMinor });
      }
      if (sub.kind === 'analog') {
        for (const mv of sub.yLeft.minorTicks) {
          const py = mapValueToPx(mv, sub.yLeft, sub.y, sub.height, true);
          page.drawLine({ start: { x: sub.x, y: toPdfY(py) }, end: { x: sub.x + sub.width, y: toPdfY(py) }, thickness: 0.4, color: cMinor });
        }
      }
    }

    // Major grid
    if (figure.showGrid) {
      for (const tk of layout.xDomain.ticks) {
        const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
        page.drawLine({ start: { x: px, y: toPdfY(sub.y) }, end: { x: px, y: toPdfY(sub.y + sub.height) }, thickness: 0.6, color: cGrid });
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          page.drawLine({ start: { x: sub.x, y: toPdfY(py) }, end: { x: sub.x + sub.width, y: toPdfY(py) }, thickness: 0.6, color: cGrid });
        }
      }
    }

    // Shaded spans & reference lines
    if (sub.kind === 'analog') {
      for (const span of figure.spans) {
        if (span.subplot !== sub.index) continue;
        const { min, max, active } = resolveSpanBounds(span, cursors);
        if (!active) continue;
        const fillCol = toRgb(span.color.startsWith('#') ? span.color : '#10b981');
        const fillAlpha = typeof span.opacity === 'number' ? Math.max(0.02, Math.min(0.85, span.opacity)) : 0.16;
        if (span.orientation === 'v') {
          const px0 = Math.max(sub.x, Math.min(sub.x + sub.width, mapValueToPx(min, layout.xDomain, sub.x, sub.width)));
          const px1 = Math.max(sub.x, Math.min(sub.x + sub.width, mapValueToPx(max, layout.xDomain, sub.x, sub.width)));
          if (Math.abs(px1 - px0) > 0.5) {
            page.drawRectangle({ x: Math.min(px0, px1), y: toPdfY(sub.y + sub.height), width: Math.abs(px1 - px0), height: sub.height, color: fillCol, opacity: fillAlpha });
          }
        } else {
          const py0 = Math.max(sub.y, Math.min(sub.y + sub.height, mapValueToPx(min, sub.yLeft, sub.y, sub.height, true)));
          const py1 = Math.max(sub.y, Math.min(sub.y + sub.height, mapValueToPx(max, sub.yLeft, sub.y, sub.height, true)));
          if (Math.abs(py1 - py0) > 0.5) {
            page.drawRectangle({ x: sub.x, y: toPdfY(Math.max(py0, py1)), width: sub.width, height: Math.abs(py1 - py0), color: fillCol, opacity: fillAlpha });
          }
        }
      }

      for (const ref of figure.refLines) {
        if (ref.subplot !== sub.index) continue;
        const col = toRgb(ref.color || theme.muted);
        if (ref.orientation === 'h') {
          const dom = ref.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
          const py = mapValueToPx(ref.value, dom, sub.y, sub.height, true);
          if (py >= sub.y && py <= sub.y + sub.height) {
            page.drawLine({ start: { x: sub.x, y: toPdfY(py) }, end: { x: sub.x + sub.width, y: toPdfY(py) }, thickness: 1, color: col, dashArray: [4, 3] });
            if (ref.label) {
              const s = pdfSafeText(ref.label);
              const tw = fontBold.widthOfTextAtSize(s, 8.5);
              page.drawText(s, { x: sub.x + sub.width - tw - 6, y: toPdfY(py) + 3, size: 8.5, font: fontBold, color: col });
            }
          }
        } else {
          const px = mapValueToPx(ref.value, layout.xDomain, sub.x, sub.width);
          if (px >= sub.x && px <= sub.x + sub.width) {
            page.drawLine({ start: { x: px, y: toPdfY(sub.y) }, end: { x: px, y: toPdfY(sub.y + sub.height) }, thickness: 1, color: col, dashArray: [4, 3] });
            if (ref.label) {
              page.drawText(pdfSafeText(ref.label), { x: px + 5, y: toPdfY(sub.y + 18), size: 8.5, font: fontBold, color: col });
            }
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
        const col = toRgb(tr.config.color);
        const lbl = pdfSafeText(tr.config.label);
        const tw = fontBold.widthOfTextAtSize(lbl, 8.5);
        page.drawText(lbl, { x: sub.x - tw - 8, y: toPdfY(yMid) - 3, size: 8.5, font: fontBold, color: col });

        const dig = tr.digital;
        if (!dig) return;
        const radix = tr.config.radix ?? dig.radix ?? 'hex';
        for (let i = 0; i < dig.times.length; i++) {
          const t0 = dig.times[i];
          const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : layout.xDomain.max;
          if (t1 < layout.xDomain.min || t0 > layout.xDomain.max) continue;
          const x0 = mapValueToPx(Math.max(t0, layout.xDomain.min), layout.xDomain, sub.x, sub.width);
          const x1 = mapValueToPx(Math.min(t1, layout.xDomain.max), layout.xDomain, sub.x, sub.width);
          if (dig.width <= 1) {
            const yv = dig.values[i] === '1' ? yHi : dig.values[i] === '0' ? yLo : yMid;
            page.drawLine({ start: { x: x0, y: toPdfY(yv) }, end: { x: x1, y: toPdfY(yv) }, thickness: 1.2, color: col });
          } else if (x1 - x0 >= 1) {
            page.drawRectangle({ x: x0, y: toPdfY(yLo), width: x1 - x0, height: yLo - yHi, color: col, opacity: 0.12, borderColor: col, borderWidth: 0.9 });
            if (x1 - x0 >= 32) {
              const txt = pdfSafeText(formatDigitalValue(dig.values[i], dig.width, radix));
              const w = fontBold.widthOfTextAtSize(txt, 8);
              page.drawText(txt, { x: (x0 + x1 - w) / 2, y: toPdfY(yMid) - 3, size: 8, font: fontBold, color: cFg });
            }
          }
        }
      });
    } else if (layout.isHistogram && sub.traces.length > 0) {
      const tr = sub.traces[0];
      const hist = layout.cachedHistogram ?? computeHistogram(tr.y, figure.histogram.bins, figure.histogram.density);
      if (hist) {
        const col = toRgb(tr.config.color);
        const zeroY = mapValueToPx(0, sub.yLeft, sub.y, sub.height, true);
        for (let i = 0; i < hist.heights.length; i++) {
          const px0 = mapValueToPx(hist.edges[i], layout.xDomain, sub.x, sub.width);
          const px1 = mapValueToPx(hist.edges[i + 1], layout.xDomain, sub.x, sub.width);
          const py = mapValueToPx(hist.heights[i], sub.yLeft, sub.y, sub.height, true);
          const bh = Math.max(0, zeroY - py);
          if (bh > 0.3) {
            page.drawRectangle({ x: px0 + 0.5, y: toPdfY(zeroY), width: Math.max(1, px1 - px0 - 1), height: bh, color: col, opacity: 0.78 });
          }
        }
        if (figure.histogram.showGaussianFit && hist.std > 1e-12) {
          const pts: Array<[number, number]> = [];
          const scale = figure.histogram.density ? 1 : hist.totalCount * hist.binWidth;
          for (let i = 0; i <= 100; i++) {
            const xv = layout.xDomain.min + (i / 100) * (layout.xDomain.max - layout.xDomain.min);
            const z = (xv - hist.mean) / hist.std;
            const pdf = (scale / (hist.std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
            pts.push([mapValueToPx(xv, layout.xDomain, sub.x, sub.width), mapValueToPx(pdf, sub.yLeft, sub.y, sub.height, true)]);
          }
          drawClippedPolyline(pts, sub, toRgb(theme.cursorA), 1.6, 1);
        }
      }
    } else if (layout.isEye && sub.traces.length > 0) {
      const tr = sub.traces[0];
      const { segments } = layout.cachedEye ?? computeEyeDiagram(tr.x, tr.y, figure.eye);
      const col = toRgb(tr.config.color);
      for (const seg of segments) {
        const pts: Array<[number, number]> = seg.x.map((xv, i) => [
          mapValueToPx(xv, layout.xDomain, sub.x, sub.width),
          mapValueToPx(seg.y[i], sub.yLeft, sub.y, sub.height, true),
        ]);
        drawClippedPolyline(pts, sub, col, Math.max(0.7, tr.config.lineWidth * 0.7), Math.max(0.2, tr.config.opacity));
      }
    } else if (layout.isXY && sub.traces.length >= 2) {
      const xSrc = sub.traces.find((t) => t.config.id === figure.xyXTraceId) ?? sub.traces[0];
      for (const tr of sub.traces) {
        if (tr.config.id === xSrc.config.id) continue;
        const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const n = Math.min(xSrc.y.length, tr.y.length);
        const pts: Array<[number, number]> = [];
        for (let i = 0; i < n; i++) {
          pts.push([mapValueToPx(xSrc.y[i], layout.xDomain, sub.x, sub.width), mapValueToPx(tr.y[i], yDom, sub.y, sub.height, true)]);
        }
        drawClippedPolyline(pts, sub, toRgb(tr.config.color), Math.max(0.9, tr.config.lineWidth * 0.8), tr.config.opacity, pdfDashArray(tr.config.lineStyle));
      }
    } else {
      const barCount = Math.max(1, sub.traces.filter((t) => t.kind === 'analog').length);
      sub.traces.forEach((tr, traceIdx) => {
        const col = toRgb(tr.config.color);
        const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const { xs, ys } = decimateSeries(tr.x, tr.y, layout.xDomain.min, layout.xDomain.max, 900);
        if (xs.length === 0) return;

        if (figure.mode === 'bar') {
          const zeroY = mapValueToPx(0, yDom, sub.y, sub.height, true);
          const slotW = xs.length > 1 ? Math.max(3, (sub.width / xs.length) * 0.78) : 14;
          const singleW = Math.max(1.5, slotW / barCount);
          for (let i = 0; i < xs.length; i++) {
            const cx = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            const bx = cx - slotW / 2 + traceIdx * singleW;
            const yTop = Math.max(sub.y, Math.min(py, zeroY));
            const yBot = Math.min(sub.y + sub.height, Math.max(py, zeroY));
            if (yBot > yTop) {
              page.drawRectangle({ x: bx, y: toPdfY(yBot), width: Math.max(1.2, singleW - 0.8), height: yBot - yTop, color: col, opacity: tr.config.opacity });
            }
          }
        } else if (figure.mode === 'scatter' || figure.mode === 'stem') {
          const zeroY = mapValueToPx(0, yDom, sub.y, sub.height, true);
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            if (px < sub.x || px > sub.x + sub.width || py < sub.y || py > sub.y + sub.height) continue;
            if (figure.mode === 'stem') {
              const zy = Math.max(sub.y, Math.min(sub.y + sub.height, zeroY));
              page.drawLine({ start: { x: px, y: toPdfY(zy) }, end: { x: px, y: toPdfY(py) }, thickness: 0.9, color: col, opacity: tr.config.opacity });
            }
            page.drawCircle({ x: px, y: toPdfY(py), size: Math.max(2.2, tr.config.markerSize * 0.7), color: col, opacity: tr.config.opacity });
          }
        } else {
          const pts: Array<[number, number]> = [];
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            if (figure.mode === 'step' && i > 0) {
              pts.push([px, mapValueToPx(ys[i - 1], yDom, sub.y, sub.height, true)]);
            }
            pts.push([px, py]);
          }
          drawClippedPolyline(pts, sub, col, Math.max(0.9, tr.config.lineWidth * 0.8), tr.config.opacity, pdfDashArray(tr.config.lineStyle));
        }
      });

      // Regression curve in PDF
      if (figure.regression.enabled) {
        const target = sub.traces.find((t) => t.config.id === figure.regression.traceId) ?? sub.traces[0];
        if (target) {
          const reg = computePolynomialRegression(target.x, target.y, figure.regression.degree, layout.xDomain.min, layout.xDomain.max);
          if (reg) {
            const yDom = target.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
            const pts: Array<[number, number]> = [];
            for (let i = 0; i <= 120; i++) {
              const xv = layout.xDomain.min + (i / 120) * (layout.xDomain.max - layout.xDomain.min);
              pts.push([mapValueToPx(xv, layout.xDomain, sub.x, sub.width), mapValueToPx(evaluatePoly(reg.coeffs, xv), yDom, sub.y, sub.height, true)]);
            }
            drawClippedPolyline(pts, sub, toRgb(theme.cursorA), 1.6, 1, [5, 3]);
            const badge = pdfSafeText(`${reg.equation}  (R^2 = ${reg.r2.toFixed(4)})`);
            page.drawText(badge, { x: sub.x + 12, y: toPdfY(sub.y + 20), size: 8.5, font: fontBold, color: cFg });
          }
        }
      }
    }

    // Spines (honor despine)
    if (despine) {
      page.drawLine({ start: { x: sub.x, y: toPdfY(sub.y) }, end: { x: sub.x, y: toPdfY(sub.y + sub.height) }, thickness: 1, color: cSpine });
      page.drawLine({ start: { x: sub.x, y: toPdfY(sub.y + sub.height) }, end: { x: sub.x + sub.width, y: toPdfY(sub.y + sub.height) }, thickness: 1, color: cSpine });
      if (sub.yRight) {
        page.drawLine({ start: { x: sub.x + sub.width, y: toPdfY(sub.y) }, end: { x: sub.x + sub.width, y: toPdfY(sub.y + sub.height) }, thickness: 1, color: cSpine });
      }
    } else {
      page.drawRectangle({ x: sub.x, y: toPdfY(sub.y + sub.height), width: sub.width, height: sub.height, borderColor: cSpine, borderWidth: 1 });
    }

    // Left Y ticks & rotated label
    if (sub.kind === 'analog') {
      if (showYTicksPdf) {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          const safeLabel = pdfSafeText(tk.label);
          const tw = font.widthOfTextAtSize(safeLabel, 9);
          page.drawText(safeLabel, { x: sub.x - tw - 6, y: toPdfY(py) - 3, size: 9, font, color: cMuted });
        }
      }
      if (showYLabelPdf && sub.yLeftLabel) {
        const s = pdfSafeText(sub.yLeftLabel);
        const lw = fontBold.widthOfTextAtSize(s, 9.5);
        page.drawText(s, {
          x: 16,
          y: toPdfY(sub.y + sub.height / 2) - lw / 2,
          size: 9.5,
          font: fontBold,
          color: cFg,
          rotate: degrees(90),
        });
      }
      if (sub.yRight) {
        const rightCol = toRgb(sub.traces.find((t) => t.config.yAxis === 'right')?.config.color ?? theme.fg);
        if (showYTicksPdf) {
          for (const tk of sub.yRight.ticks) {
            const py = mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true);
            page.drawText(pdfSafeText(tk.label), { x: sub.x + sub.width + 6, y: toPdfY(py) - 3, size: 9, font, color: rightCol });
          }
        }
        if (showYLabelPdf && sub.yRightLabel) {
          const s = pdfSafeText(sub.yRightLabel);
          const lw = fontBold.widthOfTextAtSize(s, 9.5);
          page.drawText(s, {
            x: width - 14,
            y: toPdfY(sub.y + sub.height / 2) + lw / 2,
            size: 9.5,
            font: fontBold,
            color: rightCol,
            rotate: degrees(-90),
          });
        }
      }
    }

    // Bottom X ticks & label
    if (isBottom) {
      if (showXTicksPdf) {
        for (const tk of layout.xDomain.ticks) {
          const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
          const safeLabel = pdfSafeText(tk.label);
          const tw = font.widthOfTextAtSize(safeLabel, 9);
          page.drawText(safeLabel, { x: px - tw / 2, y: toPdfY(sub.y + sub.height + 15), size: 9, font, color: cMuted });
        }
      }
      if (showXLabelPdf && layout.xLabel) {
        const safeXLabel = pdfSafeText(layout.xLabel);
        const lw = fontBold.widthOfTextAtSize(safeXLabel, 10);
        page.drawText(safeXLabel, { x: sub.x + (sub.width - lw) / 2, y: 12, size: 10, font: fontBold, color: cFg });
      }
    }
  }

  // Legend in PDF
  const legendBox = computeLegendBox(layout, figure, (s) => font.widthOfTextAtSize(pdfSafeText(s), 9));
  if (legendBox && !legendBox.outsideTop) {
    page.drawRectangle({
      x: legendBox.x,
      y: toPdfY(legendBox.y + legendBox.height),
      width: legendBox.width,
      height: legendBox.height,
      color: cBg,
      opacity: 0.92,
      borderColor: toRgb(theme.legendBorder),
      borderWidth: 0.8,
    });
    legendBox.items.forEach((it, idx) => {
      const ry = legendBox.y + legendBox.padY + idx * legendBox.rowH + legendBox.rowH * 0.5;
      page.drawLine({
        start: { x: legendBox.x + legendBox.padX, y: toPdfY(ry) },
        end: { x: legendBox.x + legendBox.padX + 16, y: toPdfY(ry) },
        thickness: 1.8,
        color: toRgb(it.config.color),
        dashArray: pdfDashArray(it.config.lineStyle),
      });
      page.drawText(pdfSafeText(it.config.label), {
        x: legendBox.x + legendBox.padX + 22,
        y: toPdfY(ry) - 3,
        size: 9,
        font,
        color: cFg,
      });
    });
  }

  // Optional A/B cursors
  if (figure.exportShowCursors && cursors.enabled && layout.subplots.length > 0) {
    const first = layout.subplots[0];
    const last = layout.subplots[layout.subplots.length - 1];
    for (const [val, hex] of [[cursors.a, theme.cursorA], [cursors.b, theme.cursorB]] as const) {
      if (val >= layout.xDomain.min && val <= layout.xDomain.max) {
        const px = mapValueToPx(val, layout.xDomain, first.x, first.width);
        page.drawLine({
          start: { x: px, y: toPdfY(first.y) },
          end: { x: px, y: toPdfY(last.y + last.height) },
          thickness: 1.2,
          color: toRgb(hex),
          dashArray: [4, 3],
        });
      }
    }
  }

  // Persistent markers and annotations
  for (const m of figure.markers) {
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    page.drawCircle({ x: px, y: toPdfY(py), size: 3.5, color: toRgb(m.color || theme.cursorA) });
    if (m.showLabel !== false && m.label) {
      const safe = pdfSafeText(m.label);
      const rect = computeMarkerLabelRect(m, px, py, sub, Math.max(40, safe.length * 5.5 + 12), 18);
      page.drawText(safe, { x: rect.bx + 4, y: toPdfY(rect.by + 12), size: 8.5, font: fontBold, color: cFg });
    }
  }

  for (const ann of figure.annotations) {
    const sub = layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);
    const col = toRgb(ann.color || theme.fg);
    if (ann.kind === 'textbox') {
      const fSize = Math.max(7, Math.min(20, (ann.fontSize ?? 11.5) * 0.85));
      const f = ann.fontWeight === 'normal' ? font : fontBold;
      const lines = pdfSafeText(ann.text || 'Note').split('\n');
      lines.forEach((line, li) => {
        page.drawText(line, { x: px + 4, y: toPdfY(py) - li * fSize * 1.3, size: fSize, font: f, color: col });
      });
    } else {
      const px2 = mapValueToPx(ann.x2 ?? ann.x, layout.xDomain, sub.x, sub.width);
      const py2 = mapValueToPx(ann.y2 ?? ann.y, yDom, sub.y, sub.height, true);
      page.drawLine({ start: { x: px2, y: toPdfY(py2) }, end: { x: px, y: toPdfY(py) }, thickness: 1.4, color: col });
      if (ann.text) {
        page.drawText(pdfSafeText(ann.text).replace(/\n/g, ' '), { x: px2, y: toPdfY(py2) + 5, size: 9, font: fontBold, color: col });
      }
    }
  }

  return doc.save();
}
