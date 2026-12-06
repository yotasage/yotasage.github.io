/**
 * The base layer of a plot (P3b1, from engine.ts): background, title, per subplot the axes, grids, ticks and labels,
 * the traces of every mode, the mini FFT, the legend and the hovered trace's emphasis. It reads samples, so it runs
 * where the data is (the data worker from P3b2, the page until then and in the fallback); it never touches
 * `document` or `window` and draws on any `Ctx2D`.
 */
import { PlotLayout, computePlotLayout, mapValueToPx } from '../layout';
import { drawRichTextCanvas, hasRichFormatting } from '../richText';
import { type SiteShade, CursorState, FigureConfig, ResolvedTrace, resolvePlotTheme } from '../types';
import { drawAnalogSubplot, drawHoveredTrace } from './analog';
import { Ctx2D, MONO_FONT, deviceWidth, dprOf, snapLine } from './ctx';
import { drawDigitalSubplot } from './digital';
import { drawMiniFftSubplot } from './extras';
import { drawLegend } from './legend';

export function renderPlotBaseCanvas(
  ctx: Ctx2D,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number,
  opts: {
    transparentBg?: boolean;
    isSiteDark?: SiteShade;
    precomputedLayout?: PlotLayout;
    cursors?: CursorState;
    /** The hovered trace, drawn emphasised over the plot (it was on the overlay before P3b1). */
    hoveredTraceId?: string | null;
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
  // Grid, spines and ticks on whole device pixels (U4a): widths rounded to device pixels, positions by `snapLine`.
  const dpr = dprOf(ctx);
  const minorW = deviceWidth(0.6, dpr);
  const gridW = deviceWidth(0.85, dpr);
  const spineW = deviceWidth(1.1, dpr);
  const tickW = deviceWidth(1, dpr);
  const snapMinor = (v: number) => snapLine(v, dpr, minorW);
  const snapGrid = (v: number) => snapLine(v, dpr, gridW);
  const snapSpine = (v: number) => snapLine(v, dpr, spineW);
  const snapTick = (v: number) => snapLine(v, dpr, tickW);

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
      ctx.lineWidth = minorW;
      ctx.beginPath();
      for (const mv of layout.xDomain.minorTicks) {
        const px = snapMinor(mapValueToPx(mv, layout.xDomain, sub.x, sub.width));
        ctx.moveTo(px, sub.y);
        ctx.lineTo(px, sub.y + sub.height);
      }
      if (sub.kind === 'analog') {
        for (const mv of sub.yLeft.minorTicks) {
          const py = snapMinor(mapValueToPx(mv, sub.yLeft, sub.y, sub.height, true));
          ctx.moveTo(sub.x, py);
          ctx.lineTo(sub.x + sub.width, py);
        }
      }
      ctx.stroke();
    }

    // Major grid (crisp 0.5px aligned)
    if (figure.showGrid && !isFft) {
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = gridW;
      ctx.beginPath();
      for (const tk of layout.xDomain.ticks) {
        if (tk.minor) continue;
        const px = snapGrid(mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width));
        ctx.moveTo(px, sub.y);
        ctx.lineTo(px, sub.y + sub.height);
      }
      if (sub.kind === 'analog') {
        for (const tk of sub.yLeft.ticks) {
          if (tk.minor) continue;
          const py = snapGrid(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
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
    ctx.lineWidth = spineW;
    const sx0 = snapSpine(sub.x);
    const sy0 = snapSpine(sub.y);
    const sx1 = snapSpine(sub.x + sub.width);
    const sy1 = snapSpine(sub.y + sub.height);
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
        ctx.lineWidth = tickW;
        ctx.font = `500 ${tickFontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.beginPath();
        for (const mv of sub.yLeft.minorTicks) {
          const py = snapTick(mapValueToPx(mv, sub.yLeft, sub.y, sub.height, true));
          if (py < sub.y - 1 || py > sub.y + sub.height + 1) continue;
          ctx.moveTo(sx0, py);
          ctx.lineTo(sx0 + 2.5 * tSign, py);
        }
        for (const tk of sub.yLeft.ticks) {
          const py = snapTick(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
          ctx.moveTo(sx0, py);
          ctx.lineTo(sx0 + (tk.minor ? 3.5 : 4.5) * tSign, py);
        }
        ctx.stroke();
        for (const tk of sub.yLeft.ticks) {
          const py = snapTick(mapValueToPx(tk.value, sub.yLeft, sub.y, sub.height, true));
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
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
        ctx.beginPath();
        for (const mv of sub.yRight.minorTicks) {
          const py = snapTick(mapValueToPx(mv, sub.yRight, sub.y, sub.height, true));
          if (py < sub.y - 1 || py > sub.y + sub.height + 1) continue;
          ctx.moveTo(sx1, py);
          ctx.lineTo(sx1 - 2.5 * tSign, py);
        }
        for (const tk of sub.yRight.ticks) {
          const py = snapTick(mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true));
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
          ctx.moveTo(sx1, py);
          ctx.lineTo(sx1 - (tk.minor ? 3.5 : 4.5) * tSign, py);
        }
        ctx.stroke();
        for (const tk of sub.yRight.ticks) {
          const py = snapTick(mapValueToPx(tk.value, sub.yRight, sub.y, sub.height, true));
          if (py < sub.y - 2 || py > sub.y + sub.height + 2) continue;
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
        ctx.lineWidth = tickW;
        ctx.font = `500 ${tickFontSize}px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.beginPath();
        for (const mv of layout.xDomain.minorTicks) {
          const px = snapTick(mapValueToPx(mv, layout.xDomain, sub.x, sub.width));
          if (px < sub.x - 1 || px > sub.x + sub.width + 1) continue;
          ctx.moveTo(px, sy1);
          ctx.lineTo(px, sy1 - 2.5 * tSign);
        }
        for (const tk of layout.xDomain.ticks) {
          const px = snapTick(mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width));
          if (px < sub.x - 2 || px > sub.x + sub.width + 2) continue;
          ctx.moveTo(px, sy1);
          ctx.lineTo(px, sy1 - (tk.minor ? 3.5 : 4.5) * tSign);
        }
        ctx.stroke();
        for (const tk of layout.xDomain.ticks) {
          const px = snapTick(mapValueToPx(tk.value, layout.xDomain, sub.x, sub.width));
          if (px < sub.x - 2 || px > sub.x + sub.width + 2) continue;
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

  // Hovered trace soft emphasis
  if (opts.hoveredTraceId) drawHoveredTrace(ctx, layout, figure, opts.hoveredTraceId);
  return layout;
}
