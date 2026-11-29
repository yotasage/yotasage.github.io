/**
 * Publication-grade figure and data exporters for the Plotter & Waveform Viewer:
 *   - PNG (150/300/600 DPI, optional transparent background)
 *   - Vector SVG (exact match to canvas layout, multi-subplot, dual-Y, digital lanes)
 *   - Vector PDF (@cantoo/pdf-lib)
 *   - Standalone TikZ / pgfplots LaTeX (.tex)
 *   - Reproducible Matplotlib Python script + live code preview + .zip bundle (fflate)
 *   - Processed CSV / TSV data export
 */

import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { strToU8, zipSync } from 'fflate';
import { formatDigitalValue } from '../waveforms/vcd';
import { renderPlotCanvas } from './engine';
import { computeMarkerLabelRect } from './interaction';
import { computePlotLayout, decimateSeries, mapValueToPx } from './layout';
import { computeEyeDiagram } from './measurements';
import { computeHistogram } from './stats';
import {
  CursorState,
  FigureConfig,
  LineStyle,
  PLOT_THEMES,
  ResolvedTrace,
} from './types';

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeTex(s: string): string {
  return s.replace(/([_%&#${}])/g, '\\$1');
}

function svgDash(style: LineStyle): string {
  if (style === 'dashed') return ' stroke-dasharray="7 4"';
  if (style === 'dotted') return ' stroke-dasharray="2 3"';
  if (style === 'dashdot') return ' stroke-dasharray="7 3 2 3"';
  return '';
}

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

/** Export high-resolution PNG Blob rendered directly through the Matplotlib Canvas engine. */
export async function exportPlotPng(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  dpi: 150 | 300 | 600 = 300,
  transparentBg = false
): Promise<Blob> {
  const baseW = 960;
  const baseH = Math.round(baseW / Math.max(0.6, figure.aspectRatio));
  const scale = dpi / 150;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(baseW * scale);
  canvas.height = Math.round(baseH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for PNG export.');
  ctx.scale(scale, scale);
  renderPlotCanvas(ctx, traces, figure, cursors, baseW, baseH, {
    showCursors: figure.exportShowCursors && cursors.enabled,
    transparentBg,
  });
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG image.'));
    }, 'image/png');
  });
}

/** Generate exact-match Vector SVG string. */
export function exportPlotSvg(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width = 960,
  transparentBg = false
): string {
  const height = Math.round(width / Math.max(0.6, figure.aspectRatio));
  const theme = PLOT_THEMES[figure.theme] ?? PLOT_THEMES['mpl-grid'];
  const layout = computePlotLayout(traces, figure, width, height);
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
      `<text x="${cx.toFixed(1)}" y="24" text-anchor="middle" font-size="14.5" font-weight="700" fill="${theme.fg}">${escapeXml(figure.title)}</text>`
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
      for (let i = 0; i < layout.xDomain.ticks.length - 1; i++) {
        const p0 = mapValueToPx(layout.xDomain.ticks[i].value, layout.xDomain, sub.x, sub.width);
        const p1 = mapValueToPx(layout.xDomain.ticks[i + 1].value, layout.xDomain, sub.x, sub.width);
        const pm = 0.5 * (p0 + p1);
        out.push(`<line x1="${pm.toFixed(2)}" y1="${sub.y}" x2="${pm.toFixed(2)}" y2="${sub.y + sub.height}" stroke="${theme.grid}" stroke-opacity="0.55" stroke-width="0.6" stroke-dasharray="2 3"/>`);
      }
      if (sub.kind === 'analog') {
        for (let i = 0; i < sub.yLeft.ticks.length - 1; i++) {
          const p0 = mapValueToPx(sub.yLeft.ticks[i].value, sub.yLeft, sub.y, sub.height, true);
          const p1 = mapValueToPx(sub.yLeft.ticks[i + 1].value, sub.yLeft, sub.y, sub.height, true);
          const pm = 0.5 * (p0 + p1);
          out.push(`<line x1="${sub.x}" y1="${pm.toFixed(2)}" x2="${sub.x + sub.width}" y2="${pm.toFixed(2)}" stroke="${theme.grid}" stroke-opacity="0.55" stroke-width="0.6" stroke-dasharray="2 3"/>`);
        }
      }
    }

    if (figure.showGrid) {
      for (const tk of layout.xDomain.ticks) {
        const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
        out.push(`<line x1="${px.toFixed(2)}" y1="${sub.y}" x2="${px.toFixed(2)}" y2="${sub.y + sub.height}" stroke="${theme.grid}" stroke-width="0.9"/>`);
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          out.push(`<line x1="${sub.x}" y1="${py.toFixed(2)}" x2="${sub.x + sub.width}" y2="${py.toFixed(2)}" stroke="${theme.grid}" stroke-width="0.9"/>`);
        }
      }
    }

    out.push(`<g clip-path="url(#subclip-${sIdx})">`);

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
      const hist = computeHistogram(tr.y, figure.histogram.bins, figure.histogram.density);
      if (hist) {
        const zeroY = mapValueToPx(0, sub.yLeft, sub.y, sub.height, true);
        for (let i = 0; i < hist.heights.length; i++) {
          const px0 = mapValueToPx(hist.edges[i], layout.xDomain, sub.x, sub.width);
          const px1 = mapValueToPx(hist.edges[i + 1], layout.xDomain, sub.x, sub.width);
          const py = mapValueToPx(hist.heights[i], sub.yLeft, sub.y, sub.height, true);
          out.push(`<rect x="${px0.toFixed(1)}" y="${py.toFixed(1)}" width="${Math.max(1, px1 - px0 - 1).toFixed(1)}" height="${Math.max(0, zeroY - py).toFixed(1)}" fill="${tr.config.color}" fill-opacity="0.8"/>`);
        }
      }
    } else if (layout.isEye && sub.traces.length > 0) {
      const tr = sub.traces[0];
      const { segments } = computeEyeDiagram(tr.x, tr.y, figure.eye);
      for (const seg of segments) {
        const pts = seg.x
          .map((xv, i) => `${mapValueToPx(xv, layout.xDomain, sub.x, sub.width).toFixed(1)},${mapValueToPx(seg.y[i], sub.yLeft, sub.y, sub.height, true).toFixed(1)}`)
          .join(' ');
        out.push(`<polyline fill="none" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" stroke-opacity="${Math.max(0.2, tr.config.opacity)}" points="${pts}"/>`);
      }
    } else {
      for (const tr of sub.traces) {
        const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
        const { xs, ys } = decimateSeries(tr.x, tr.y, layout.xDomain.min, layout.xDomain.max, 1200);
        if (figure.mode === 'scatter') {
          for (let i = 0; i < xs.length; i++) {
            const px = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
            const py = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
            out.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${Math.max(3, tr.config.markerSize)}" fill="${tr.config.color}" fill-opacity="${tr.config.opacity}"/>`);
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
          out.push(`<polyline fill="none" stroke="${tr.config.color}" stroke-width="${tr.config.lineWidth}" stroke-opacity="${tr.config.opacity}"${svgDash(tr.config.lineStyle)} points="${pts.join(' ')}"/>`);
        }
      }
    }

    out.push('</g>');

    // Digital labels outside clip
    if (sub.kind === 'digital') {
      const laneH = sub.height / Math.max(1, sub.traces.length);
      sub.traces.forEach((tr, idx) => {
        const yMid = sub.y + (idx + 0.5) * laneH;
        out.push(`<text x="${(sub.x - 10).toFixed(1)}" y="${(yMid + 3.5).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="${tr.config.color}">${escapeXml(tr.config.label)}</text>`);
      });
    } else {
      if (showYTicks) {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          out.push(`<text x="${(sub.x - 8).toFixed(1)}" y="${(py + 3.5).toFixed(1)}" text-anchor="end" font-size="11" fill="${theme.muted}">${escapeXml(tk.label)}</text>`);
        }
      }
      if (showYLabel && sub.yLeftLabel) {
        out.push(`<text x="18" y="${(sub.y + sub.height / 2).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="${theme.fg}" transform="rotate(-90 18 ${(sub.y + sub.height / 2).toFixed(1)})">${escapeXml(sub.yLeftLabel)}</text>`);
      }
      if (sub.yRight) {
        const col = sub.traces.find((t) => t.config.yAxis === 'right')?.config.color ?? theme.fg;
        if (showYTicks) {
          for (const tk of sub.yRight.ticks) {
            const py = mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true);
            out.push(`<text x="${(sub.x + sub.width + 8).toFixed(1)}" y="${(py + 3.5).toFixed(1)}" text-anchor="start" font-size="11" fill="${col}">${escapeXml(tk.label)}</text>`);
          }
        }
        if (showYLabel && sub.yRightLabel) {
          const rx = width - 16;
          const ry = sub.y + sub.height / 2;
          out.push(`<text x="${rx}" y="${ry.toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="${col}" transform="rotate(90 ${rx} ${ry.toFixed(1)})">${escapeXml(sub.yRightLabel)}</text>`);
        }
      }
    }

    out.push(`<rect x="${sub.x}" y="${sub.y}" width="${sub.width}" height="${sub.height}" fill="none" stroke="${theme.spine}" stroke-width="1.15"/>`);

    if (isBottom) {
      if (showXTicks) {
        for (const tk of layout.xDomain.ticks) {
          const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
          out.push(`<text x="${px.toFixed(1)}" y="${(sub.y + sub.height + 18).toFixed(1)}" text-anchor="middle" font-size="11" fill="${theme.muted}">${escapeXml(tk.label)}</text>`);
        }
      }
      if (showXLabel && layout.xLabel) {
        out.push(`<text x="${(sub.x + sub.width / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="12" font-weight="600" fill="${theme.fg}">${escapeXml(layout.xLabel)}</text>`);
      }
    }
  });

  if (figure.exportShowCursors && cursors.enabled && layout.subplots.length > 0) {
    const first = layout.subplots[0];
    const last = layout.subplots[layout.subplots.length - 1];
    for (const [val, col] of [[cursors.a, theme.cursorA], [cursors.b, theme.cursorB]] as const) {
      if (val >= layout.xDomain.min && val <= layout.xDomain.max) {
        const px = mapValueToPx(val, layout.xDomain, first.x, first.width);
        out.push(`<line x1="${px.toFixed(1)}" y1="${first.y}" x2="${px.toFixed(1)}" y2="${last.y + last.height}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5 3"/>`);
      }
    }
  }

  // Persistent trace markers in SVG (honoring custom movable textbox offset)
  for (const m of figure.markers) {
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    const col = m.color || theme.cursorA;
    const caption = m.label || `(${m.x.toPrecision(3)}, ${m.y.toPrecision(3)})`;
    const estW = Math.max(46, caption.length * 6.8 + 14);
    const { bx, by, boxW, boxH } = computeMarkerLabelRect(m, px, py, sub, estW, 20);
    const lx = Math.max(bx, Math.min(bx + boxW, px));
    const ly = Math.max(by, Math.min(by + boxH, py));
    if (Math.hypot(lx - px, ly - py) > 4) {
      out.push(
        `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${col}" stroke-width="1" stroke-dasharray="3 2"/>`
      );
    }
    out.push(
      `<polygon points="${px.toFixed(1)},${(py - 6).toFixed(1)} ${(px + 6).toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${(py + 6).toFixed(1)} ${(px - 6).toFixed(1)},${py.toFixed(1)}" fill="${col}" stroke="${theme.bg}" stroke-width="1.5"/>`
    );
    out.push(
      `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH}" rx="3" fill="${theme.axesBg}" fill-opacity="0.92" stroke="${col}" stroke-width="1"/>`
    );
    out.push(
      `<text x="${(bx + 6).toFixed(1)}" y="${(by + 13.5).toFixed(1)}" font-size="10.5" font-weight="600" fill="${theme.fg}">${escapeXml(caption)}</text>`
    );
  }

  // Persistent multi-line textboxes and arrows in SVG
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
        out.push(
          `<rect x="${px.toFixed(1)}" y="${topY.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH.toFixed(1)}" rx="3" fill="${ann.bgColor || theme.axesBg}" fill-opacity="${bgOpacity.toFixed(2)}" stroke="${col}" stroke-width="${borderWidth.toFixed(1)}"/>`
        );
      }
      const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
      const tx = align === 'center' ? px + boxW / 2 : align === 'right' ? px + boxW - pad : px + pad;
      lines.forEach((line, li) => {
        const ty = topY + pad * 0.75 + (li + 0.78) * lineH;
        out.push(
          `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-size="${fontSize}" font-weight="${fontWeight}" fill="${col}">${escapeXml(line)}</text>`
        );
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
          out.push(
            `<text x="${px2.toFixed(1)}" y="${(py2 - 8 - (lines.length - 1 - li) * 14).toFixed(1)}" text-anchor="middle" font-size="${ann.fontSize ?? 11}" font-weight="600" fill="${col}">${escapeXml(line)}</text>`
          );
        });
      }
    }
  }

  out.push('</svg>');
  return out.join('\n');
}

/** Generate crisp Vector PDF using @cantoo/pdf-lib (true vector strokes & embedded fonts). */
export async function exportPlotPdf(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState
): Promise<Uint8Array> {
  const width = 792;
  const height = Math.round(width / Math.max(0.6, figure.aspectRatio));
  const theme = PLOT_THEMES[figure.theme] ?? PLOT_THEMES['mpl-grid'];
  const layout = computePlotLayout(traces, figure, width, height);

  const doc = await PDFDocument.create();
  const page = doc.addPage([width, height]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const toPdfY = (yCanvas: number) => height - yCanvas;
  const cBg = hexToRgbTuple(theme.bg);
  const cAxes = hexToRgbTuple(theme.axesBg);
  const cFg = hexToRgbTuple(theme.fg);
  const cGrid = hexToRgbTuple(theme.grid);
  const cSpine = hexToRgbTuple(theme.spine);

  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(cBg[0], cBg[1], cBg[2]) });

  if (figure.title) {
    const tw = fontBold.widthOfTextAtSize(figure.title, 13);
    page.drawText(figure.title, {
      x: (width - tw) / 2,
      y: toPdfY(24),
      size: 13,
      font: fontBold,
      color: rgb(cFg[0], cFg[1], cFg[2]),
    });
  }

  for (let sIdx = 0; sIdx < layout.subplots.length; sIdx++) {
    const sub = layout.subplots[sIdx];
    const isBottom = sIdx === layout.subplots.length - 1;
    page.drawRectangle({
      x: sub.x,
      y: toPdfY(sub.y + sub.height),
      width: sub.width,
      height: sub.height,
      color: rgb(cAxes[0], cAxes[1], cAxes[2]),
      borderColor: rgb(cSpine[0], cSpine[1], cSpine[2]),
      borderWidth: 1,
    });

    if (figure.showGrid) {
      for (const tk of layout.xDomain.ticks) {
        const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
        page.drawLine({
          start: { x: px, y: toPdfY(sub.y) },
          end: { x: px, y: toPdfY(sub.y + sub.height) },
          thickness: 0.6,
          color: rgb(cGrid[0], cGrid[1], cGrid[2]),
        });
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
          page.drawLine({
            start: { x: sub.x, y: toPdfY(py) },
            end: { x: sub.x + sub.width, y: toPdfY(py) },
            thickness: 0.6,
            color: rgb(cGrid[0], cGrid[1], cGrid[2]),
          });
        }
      }
    }

    for (const tr of sub.traces) {
      const col = hexToRgbTuple(tr.config.color);
      const yDom = tr.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      const { xs, ys } = decimateSeries(tr.x, tr.y, layout.xDomain.min, layout.xDomain.max, 900);
      for (let i = 1; i < xs.length; i++) {
        const x0 = mapValueToPx(xs[i - 1], layout.xDomain, sub.x, sub.width);
        const y0 = mapValueToPx(ys[i - 1], yDom, sub.y, sub.height, true);
        const x1 = mapValueToPx(xs[i], layout.xDomain, sub.x, sub.width);
        const y1 = mapValueToPx(ys[i], yDom, sub.y, sub.height, true);
        if (
          x0 < sub.x || x0 > sub.x + sub.width || x1 < sub.x || x1 > sub.x + sub.width ||
          y0 < sub.y || y0 > sub.y + sub.height || y1 < sub.y || y1 > sub.y + sub.height
        ) {
          continue;
        }
        page.drawLine({
          start: { x: x0, y: toPdfY(y0) },
          end: { x: x1, y: toPdfY(y1) },
          thickness: Math.max(0.9, tr.config.lineWidth * 0.8),
          color: rgb(col[0], col[1], col[2]),
        });
      }
    }

    const showXLabelPdf = figure.showXLabel !== false;
    const showXTicksPdf = figure.showXTicks !== false;
    const showYTicksPdf = figure.showYTicks !== false;

    if (sub.kind === 'analog' && showYTicksPdf) {
      for (const tk of sub.yLeft.ticks) {
        const py = mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true);
        const safeLabel = tk.label.replace(/µ/g, 'u');
        const tw = font.widthOfTextAtSize(safeLabel, 9);
        page.drawText(safeLabel, {
          x: sub.x - tw - 6,
          y: toPdfY(py) - 3,
          size: 9,
          font,
          color: rgb(cFg[0], cFg[1], cFg[2]),
        });
      }
    }

    if (isBottom) {
      if (showXTicksPdf) {
        for (const tk of layout.xDomain.ticks) {
          const px = mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width);
          const safeLabel = tk.label.replace(/µ/g, 'u');
          const tw = font.widthOfTextAtSize(safeLabel, 9);
          page.drawText(safeLabel, {
            x: px - tw / 2,
            y: toPdfY(sub.y + sub.height + 15),
            size: 9,
            font,
            color: rgb(cFg[0], cFg[1], cFg[2]),
          });
        }
      }
      if (showXLabelPdf && layout.xLabel) {
        const safeXLabel = layout.xLabel.replace(/µ/g, 'u');
        const lw = fontBold.widthOfTextAtSize(safeXLabel, 10);
        page.drawText(safeXLabel, {
          x: sub.x + (sub.width - lw) / 2,
          y: 12,
          size: 10,
          font: fontBold,
          color: rgb(cFg[0], cFg[1], cFg[2]),
        });
      }
    }
  }

  // Persistent markers and annotations in PDF
  for (const m of figure.markers) {
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    const col = hexToRgbTuple(m.color || theme.cursorA);
    page.drawCircle({ x: px, y: toPdfY(py), size: 3.5, color: rgb(col[0], col[1], col[2]) });
    if (m.label) {
      const safe = m.label.replace(/µ/g, 'u');
      const rect = computeMarkerLabelRect(m, px, py, sub, Math.max(40, safe.length * 5.5 + 12), 18);
      page.drawText(safe, {
        x: rect.bx + 4,
        y: toPdfY(rect.by + 12),
        size: 8.5,
        font: fontBold,
        color: rgb(cFg[0], cFg[1], cFg[2]),
      });
    }
  }

  for (const ann of figure.annotations) {
    const sub = layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);
    const col = hexToRgbTuple(ann.color || theme.fg);
    if (ann.kind === 'textbox') {
      const fSize = Math.max(7, Math.min(20, (ann.fontSize ?? 11.5) * 0.85));
      const f = ann.fontWeight === 'normal' ? font : fontBold;
      const lines = (ann.text || 'Note').replace(/µ/g, 'u').split('\n');
      const lineH = fSize * 1.3;
      lines.forEach((line, li) => {
        page.drawText(line, {
          x: px + 4,
          y: toPdfY(py) - li * lineH,
          size: fSize,
          font: f,
          color: rgb(col[0], col[1], col[2]),
        });
      });
    } else {
      const px2 = mapValueToPx(ann.x2 ?? ann.x, layout.xDomain, sub.x, sub.width);
      const py2 = mapValueToPx(ann.y2 ?? ann.y, yDom, sub.y, sub.height, true);
      page.drawLine({
        start: { x: px2, y: toPdfY(py2) },
        end: { x: px, y: toPdfY(py) },
        thickness: 1.4,
        color: rgb(col[0], col[1], col[2]),
      });
      if (ann.text) {
        page.drawText(ann.text.replace(/µ/g, 'u').replace(/\n/g, ' '), {
          x: px2,
          y: toPdfY(py2) + 5,
          size: 9,
          font: fontBold,
          color: rgb(col[0], col[1], col[2]),
        });
      }
    }
  }

  // Silence unused parameter lint when exportShowCursors is false
  void cursors;
  return doc.save();
}

/** Generate standalone TikZ / pgfplots LaTeX (.tex) document. */
export function exportPlotTikz(traces: ResolvedTrace[], figure: FigureConfig): string {
  const visible = traces.filter((t) => t.config.visible);
  const gridOpt =
    figure.showGrid && figure.showMinorGrid
      ? '  grid=both,'
      : figure.showGrid
        ? '  grid=major,'
        : figure.showMinorGrid
          ? '  grid=minor,'
          : '';
  const lines: string[] = [
    '\\documentclass[tikz,border=4pt]{standalone}',
    '\\usepackage{pgfplots}',
    '\\pgfplotsset{compat=1.18}',
    '\\begin{document}',
    '\\begin{tikzpicture}',
    '\\begin{axis}[',
    '  width=12cm, height=7cm,',
    `  title={${escapeTex(figure.title || 'Waveform Figure')}},`,
    figure.showXLabel !== false ? `  xlabel={${escapeTex(figure.xLabel)}},` : '',
    figure.showYLabel !== false ? `  ylabel={${escapeTex(figure.yLeftLabel)}},` : '',
    figure.showXTicks === false ? '  xticklabels={,,},' : '',
    figure.showYTicks === false ? '  yticklabels={,,},' : '',
    figure.xScale === 'log' ? '  xmode=log,' : '',
    figure.yLeftScale === 'log' ? '  ymode=log,' : '',
    gridOpt,
    '  legend pos=north east,',
    ']',
  ].filter(Boolean);

  for (const tr of visible) {
    const { xs, ys } = decimateSeries(tr.x, tr.y, -Infinity, Infinity, 400);
    const hex = tr.config.color.replace('#', '');
    lines.push(`\\definecolor{c${tr.config.id.replace(/[^a-zA-Z0-9]/g, '')}}{HTML}{${hex}}`);
    const styleOpts = [
      `color=c${tr.config.id.replace(/[^a-zA-Z0-9]/g, '')}`,
      `line width=${(tr.config.lineWidth * 0.6).toFixed(2)}pt`,
      tr.config.lineStyle === 'dashed' ? 'dashed' : tr.config.lineStyle === 'dotted' ? 'dotted' : '',
      figure.mode === 'scatter' ? 'only marks' : '',
    ].filter(Boolean);
    lines.push(`\\addplot[${styleOpts.join(', ')}] coordinates {`);
    for (let i = 0; i < xs.length; i++) {
      lines.push(`  (${xs[i].toPrecision(6)}, ${ys[i].toPrecision(6)})`);
    }
    lines.push('};');
    lines.push(`\\addlegendentry{${escapeTex(tr.config.label)}}`);
  }

  for (const m of figure.markers) {
    lines.push(
      `\\node[pin=45:{${escapeTex(m.label || 'M')}}, circle, fill, inner sep=1.6pt] at (axis cs:${m.x.toPrecision(6)},${m.y.toPrecision(6)}) {};`
    );
  }
  for (const ann of figure.annotations) {
    if (ann.kind === 'textbox') {
      const texBody = ann.text.split('\n').map(escapeTex).join(' \\\\ ');
      const align = ann.textAlign ?? 'left';
      lines.push(
        `\\node[draw, fill=white, align=${align}, font=\\footnotesize, anchor=west] at (axis cs:${ann.x.toPrecision(6)},${ann.y.toPrecision(6)}) {${texBody}};`
      );
    } else {
      const x2 = ann.x2 ?? ann.x;
      const y2 = ann.y2 ?? ann.y;
      lines.push(
        `\\draw[->, thick] (axis cs:${x2.toPrecision(6)},${y2.toPrecision(6)}) node[above, font=\\footnotesize] {${escapeTex(ann.text)}} -- (axis cs:${ann.x.toPrecision(6)},${ann.y.toPrecision(6)});`
      );
    }
  }

  lines.push('\\end{axis}', '\\end{tikzpicture}', '\\end{document}');
  return lines.join('\n');
}

/** Generate clean, idiomatic, reproducible Matplotlib Python script matching the current figure. */
export function generateMatplotlibCode(traces: ResolvedTrace[], figure: FigureConfig): string {
  const visible = traces.filter((t) => t.config.visible);
  const hasRight = visible.some((t) => t.config.yAxis === 'right');
  const styleLine =
    figure.theme === 'dark-scope'
      ? "plt.style.use('dark_background')"
      : figure.theme === 'seaborn-clean'
        ? "plt.style.use('seaborn-v0_8-darkgrid')"
        : '';

  const lsMap: Record<LineStyle, string> = {
    solid: '-',
    dashed: '--',
    dotted: ':',
    dashdot: '-.',
  };

  const lines: string[] = [
    'import numpy as np',
    'import pandas as pd',
    'import matplotlib.pyplot as plt',
    '',
    styleLine,
    `df = pd.read_csv("plotter_data.csv")`,
    `fig, ax = plt.subplots(figsize=(${(8 * Math.min(2, figure.aspectRatio / 1.5)).toFixed(1)}, 4.8), dpi=300)`,
    hasRight ? 'ax2 = ax.twinx()' : '',
    '',
  ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));

  visible.forEach((tr, idx) => {
    const axisVar = tr.config.yAxis === 'right' && hasRight ? 'ax2' : 'ax';
    const colName = `y_${idx + 1}`;
    const label = tr.config.label.replace(/"/g, '\\"');
    const ls = lsMap[tr.config.lineStyle];
    if (figure.mode === 'scatter') {
      lines.push(
        `${axisVar}.scatter(df["x"], df["${colName}"], s=${(tr.config.markerSize * 6).toFixed(0)}, color="${tr.config.color}", alpha=${tr.config.opacity.toFixed(2)}, label="${label}")`
      );
    } else if (figure.mode === 'step') {
      lines.push(
        `${axisVar}.step(df["x"], df["${colName}"], where="post", color="${tr.config.color}", lw=${tr.config.lineWidth.toFixed(1)}, ls="${ls}", label="${label}")`
      );
    } else if (figure.mode === 'histogram') {
      if (idx === 0) {
        lines.push(
          `ax.hist(df["${colName}"], bins=${figure.histogram.bins}, density=${figure.histogram.density ? 'True' : 'False'}, color="${tr.config.color}", alpha=0.8, edgecolor="white", label="${label}")`
        );
      }
    } else {
      lines.push(
        `${axisVar}.plot(df["x"], df["${colName}"], color="${tr.config.color}", lw=${tr.config.lineWidth.toFixed(1)}, ls="${ls}", alpha=${tr.config.opacity.toFixed(2)}, label="${label}")`
      );
    }
  });

  lines.push('');
  if (figure.title) lines.push(`ax.set_title("${figure.title.replace(/"/g, '\\"')}")`);
  if (figure.showXLabel !== false && figure.xLabel) {
    lines.push(`ax.set_xlabel("${figure.xLabel.replace(/"/g, '\\"')}")`);
  }
  if (figure.showYLabel !== false && figure.yLeftLabel) {
    lines.push(`ax.set_ylabel("${figure.yLeftLabel.replace(/"/g, '\\"')}")`);
  }
  if (hasRight && figure.showYLabel !== false && figure.yRightLabel) {
    lines.push(`ax2.set_ylabel("${figure.yRightLabel.replace(/"/g, '\\"')}")`);
  }
  if (figure.showXTicks === false) lines.push('ax.tick_params(axis="x", labelbottom=False)');
  if (figure.showYTicks === false) lines.push('ax.tick_params(axis="y", labelleft=False)');
  if (figure.xScale === 'log') lines.push('ax.set_xscale("log")');
  if (figure.yLeftScale === 'log') lines.push('ax.set_yscale("log")');
  if (figure.showGrid && figure.showMinorGrid) {
    lines.push('ax.minorticks_on()', 'ax.grid(True, which="both", alpha=0.45)');
  } else if (figure.showGrid) {
    lines.push('ax.grid(True, which="major", alpha=0.45)');
  } else if (figure.showMinorGrid) {
    lines.push('ax.minorticks_on()', 'ax.grid(True, which="minor", alpha=0.35)');
  }
  const effXLim = figure.xLim ?? (figure.homeXLim && figure.homeXLim[0] != null && figure.homeXLim[1] != null ? [figure.homeXLim[0], figure.homeXLim[1]] : null);
  const effYLim = figure.yLeftLim ?? (figure.homeYLeftLim && figure.homeYLeftLim[0] != null && figure.homeYLeftLim[1] != null ? [figure.homeYLeftLim[0], figure.homeYLeftLim[1]] : null);
  if (effXLim) lines.push(`ax.set_xlim(${effXLim[0]}, ${effXLim[1]})`);
  if (effYLim) lines.push(`ax.set_ylim(${effYLim[0]}, ${effYLim[1]})`);
  for (const ref of figure.refLines) {
    if (ref.orientation === 'h') {
      lines.push(`ax.axhline(${ref.value}, color="${ref.color}", ls="--", lw=1.2, label="${ref.label}")`);
    } else {
      lines.push(`ax.axvline(${ref.value}, color="${ref.color}", ls="--", lw=1.2, label="${ref.label}")`);
    }
  }
  for (const m of figure.markers) {
    const lbl = (m.label || 'M').replace(/"/g, '\\"');
    const ox = typeof m.labelDx === 'number' ? Math.round(m.labelDx) : 8;
    const oy = typeof m.labelDy === 'number' ? Math.round(-m.labelDy) : 8;
    lines.push(
      `ax.scatter([${m.x}], [${m.y}], marker="D", s=42, color="${m.color}", zorder=6)`,
      `ax.annotate("${lbl}", xy=(${m.x}, ${m.y}), xytext=(${ox}, ${oy}), textcoords="offset points", fontsize=9, arrowprops=dict(arrowstyle="-", color="${m.color}", lw=0.8), bbox=dict(boxstyle="round,pad=0.2", fc="white", ec="${m.color}", alpha=0.9))`
    );
  }
  for (const ann of figure.annotations) {
    const txt = ann.text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    if (ann.kind === 'textbox') {
      const fSize = ann.fontSize ?? 10;
      const weight = ann.fontWeight ?? 'bold';
      const ha = ann.textAlign ?? 'left';
      const fc = ann.bgColor || 'white';
      const alpha = ann.bgOpacity ?? 0.92;
      const lw = ann.borderWidth ?? 1.2;
      lines.push(
        `ax.text(${ann.x}, ${ann.y}, "${txt}", color="${ann.color}", fontsize=${fSize}, fontweight="${weight}", ha="${ha}", va="center", bbox=dict(boxstyle="round,pad=0.3", fc="${fc}", ec="${ann.color}", lw=${lw}, alpha=${alpha.toFixed(2)}))`
      );
    } else {
      lines.push(
        `ax.annotate("${txt}", xy=(${ann.x}, ${ann.y}), xytext=(${ann.x2 ?? ann.x}, ${ann.y2 ?? ann.y}), arrowprops=dict(arrowstyle="->", color="${ann.color}", lw=1.6), color="${ann.color}", fontsize=${ann.fontSize ?? 10})`
      );
    }
  }
  if (figure.showLegend) {
    lines.push(
      hasRight
        ? 'lines, labels = ax.get_legend_handles_labels()\nlines2, labels2 = ax2.get_legend_handles_labels()\nax.legend(lines + lines2, labels + labels2, loc="best")'
        : 'ax.legend(loc="best")'
    );
  }
  lines.push('fig.tight_layout()', 'fig.savefig("figure.png", dpi=300)', 'plt.show()');

  return lines.join('\n');
}

/** Export visible traces as CSV or TSV aligned to the first trace's X axis. */
export function exportTracesDelimited(
  traces: ResolvedTrace[],
  delimiter: ',' | '\t' = ',',
  useScriptHeaders = false
): string {
  const visible = traces.filter((t) => t.config.visible);
  if (visible.length === 0) return '';
  const refX = visible[0].x;
  const headers = [
    useScriptHeaders ? 'x' : 'X',
    ...visible.map((t, i) => (useScriptHeaders ? `y_${i + 1}` : t.config.label.replace(/[,\t\r\n]/g, ' '))),
  ];
  const rows: string[] = [headers.join(delimiter)];
  for (let i = 0; i < refX.length; i++) {
    const cols = [String(refX[i])];
    for (const tr of visible) {
      cols.push(i < tr.y.length ? String(tr.y[i]) : '');
    }
    rows.push(cols.join(delimiter));
  }
  return rows.join('\n');
}

/** Create a reproducible .zip bundle containing plot_figure.py, plotter_data.csv, and figure.svg. */
export function exportMatplotlibZipBundle(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState
): Uint8Array {
  const py = generateMatplotlibCode(traces, figure);
  const csv = exportTracesDelimited(traces, ',', true);
  const svg = exportPlotSvg(traces, figure, cursors);
  return zipSync({
    'plot_figure.py': strToU8(py),
    'plotter_data.csv': strToU8(csv),
    'figure.svg': strToU8(svg),
  });
}

/** Trigger client-side file download cleanly. */
export function triggerDownload(data: Blob | Uint8Array | string, filename: string, mime: string): void {
  const blob =
    data instanceof Blob
      ? data
      : data instanceof Uint8Array
        ? new Blob([new Uint8Array(data)], { type: mime })
        : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
