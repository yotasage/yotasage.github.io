/**
 * Matplotlib-quality Canvas 2D renderer supporting all plot modes:
 *   line, scatter, step, stem, bar, area, histogram (+ Gaussian curve),
 *   X-Y / Lissajous, Eye Diagram (+ opening overlays), and native VCD Digital
 *   timing lanes, plus dual Y-axes, stacked subplots, reference lines, shaded
 *   spans, polynomial regression overlays, draggable A/B cursors, box-zoom,
 *   and hover crosshair.
 */

import type { PlotLayout, SubplotRect } from './layout';
import { mapValueToPx, figureXToPx } from './layoutMap';
import { CursorState, FigureConfig, PlotThemeTokens, TraceInfo, formatEng, resolvePlotTheme } from './types';
import {
  CanvasOverlayState,
  drawCursorSnapDots,
  drawDynamicAndSelectedSpans,
  drawMarkersAndAnnotations,
  drawTransientOverlays,
  roundedRectPath,
} from './overlayRenderer';
import { MONO_FONT, crisp } from './render/ctx';
import { type Badge, BADGE_FONT, drawBadges, layoutBadges } from './render/badges';
import type { LaneTag } from './linkedCursors';
import { shownColor } from './traceStyle';

export type RenderInteractionOverlay = CanvasOverlayState;

/** N3: each linked lane's value tags at A and B with the dots where the cursor lines cross the traces. */
export function drawLaneTags(ctx: CanvasRenderingContext2D, tags: ReadonlyArray<LaneTag>, ring: string): void {
  ctx.save();
  for (const t of tags) {
    if (!t.dot) continue;
    ctx.beginPath();
    ctx.arc(t.dot.x, t.dot.y, 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = t.bg;
    ctx.fill();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.font = BADGE_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of tags) {
    ctx.fillStyle = t.bg;
    roundedRectPath(ctx, t.x, t.y, t.w, t.h, 3);
    ctx.fill();
    ctx.fillStyle = t.fg;
    ctx.fillText(t.text, t.x + t.w / 2, t.y + t.h / 2 + 0.5);
  }
  ctx.restore();
}

/**
 * Layer 2 (Interactive Overlay Canvas): Renders lightweight hover highlight,
 * draggable A/B cursors, snap dots, markers & annotations, crosshair,
 * transient previews, and zoom box at 60fps without redrawing the base canvas.
 */
export function renderPlotOverlayCanvas(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout<TraceInfo>,
  traces: TraceInfo[],
  figure: FigureConfig,
  cursors: CursorState,
  overlay: RenderInteractionOverlay = {},
  clearFirst = true
): Badge[] {
  const theme = resolvePlotTheme(figure.theme, overlay.isSiteDark);
  ctx.save();
  if (clearFirst) {
    ctx.clearRect(0, 0, layout.width, layout.height);
  }

  // Dynamic cursor-following spans + selected span outline/handles
  drawDynamicAndSelectedSpans(ctx, layout, figure, cursors, theme, overlay);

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
    // F1: eye lanes each show a cursor in their own range (the figure X is the first lane's); else one line over every lane.
    const columns = first.xPer !== undefined ? timeSubplots.map((s) => ({ sub: s, topY: s.y, botY: s.y + s.height })) : [{ sub: first, topY: first.y, botY: last.y + last.height }];

    const drawCursorLine = (id: string, xVal: number, color: string, rawTag: string) => {
      if (xVal < layout.xDomain.min || xVal > layout.xDomain.max) return;
      for (const { sub, topY, botY } of columns) {
        const isSelected = selectedCursorIds.has(id);
        const tag = rawTag || id.toUpperCase();
        const px = crisp(figureXToPx(xVal, layout.xDomain, sub));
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
      }
    };

    if (showCursors) {
      drawCursorLine('a', cursors.a, shownColor(theme, cursors.aColor || theme.cursorA), cursors.aLabel ?? 'A');
      drawCursorLine('b', cursors.b, shownColor(theme, cursors.bColor || theme.cursorB), cursors.bLabel ?? 'B');
      drawCursorSnapDots(ctx, layout, traces, cursors, theme, overlay.selectedTraceId ?? null, overlay.cursorSamples);
      if (overlay.laneTags && overlay.laneTags.length > 0) drawLaneTags(ctx, overlay.laneTags, theme.bg);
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

  // Value badges on the axes (U4b, D18): the crosshair's X and each trace's value at it, the A and B cursors' values.
  let badges: Badge[] = [];
  const hover = overlay.hoverPx && !overlay.traceDrag ? { px: overlay.hoverPx.x, py: overlay.hoverPx.y, samples: overlay.hoverSamples ?? null } : null;
  const cs = overlay.cursorSamples;
  const abOn = showCursors && !layout.isHistogram && !layout.isXY;
  if (hover || abOn) {
    ctx.font = `600 10.5px ${MONO_FONT}`;
    badges = layoutBadges(layout, traces, theme, {
      hover,
      cursors: abOn ? { a: cursors.a, b: cursors.b, aColor: shownColor(theme, cursors.aColor || theme.cursorA), bColor: shownColor(theme, cursors.bColor || theme.cursorB), aSample: cs?.a ?? null, bSample: cs?.b ?? null } : null,
      xUnit: overlay.xUnit ?? '',
      ...(layout.isSpectrogram ? { specScale: figure.spectrogram?.scale ?? 'dB' } : {}),
    }, (text) => ctx.measureText(text).width);
    drawBadges(ctx, badges);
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
    ctx.strokeStyle = xOnly ? '#0284c7' : theme.select;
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
  return badges;
}

export function drawHorizontalYCursors(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout<TraceInfo>,
  cursors: CursorState,
  theme: PlotThemeTokens,
  selectedCursorIds?: ReadonlySet<string>
): void {
  const extraH = (cursors.extraCursors ?? []).filter((c) => c.orientation === 'h');
  if (!cursors.yEnabled && extraH.length === 0) return;

  const findSub = (subIdx: number): SubplotRect<TraceInfo> | undefined =>
    layout.subplots.find((s) => s.kind === 'analog' && s.index === subIdx) ??
    layout.subplots.find((s) => s.kind === 'analog');

  const drawHLine = (
    id: string,
    sub: SubplotRect<TraceInfo>,
    yAxis: 'left' | 'right',
    val: number,
    color: string,
    rawTag: string
  ) => {
    const dom = yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    if (val < dom.min || val > dom.max) return;
    const isSelected = Boolean(selectedCursorIds?.has(id));
    const tag = rawTag || id.toUpperCase();
    const py = crisp(mapValueToPx(val, dom, sub.y, sub.height, true));
    ctx.save();
    if (isSelected) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(sub.x, py);
      ctx.lineTo(sub.x + sub.width, py);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = isSelected ? 2 : 1.4;
    ctx.setLineDash(isSelected ? [6, 3] : [5, 3]);
    ctx.beginPath();
    ctx.moveTo(sub.x, py);
    ctx.lineTo(sub.x + sub.width, py);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `700 9.5px ${MONO_FONT}`;
    const pillText = `${tag} ${formatEng(val)}`;
    const pillW = Math.max(28, Math.ceil(ctx.measureText(pillText).width) + 10);
    const bx = sub.x + sub.width - pillW - 4;
    ctx.fillStyle = color;
    roundedRectPath(ctx, bx, py - 8, pillW, 16, 4);
    ctx.fill();
    if (isSelected) {
      ctx.strokeStyle = theme.fg;
      ctx.lineWidth = 1.5;
      roundedRectPath(ctx, bx - 1, py - 9, pillW + 2, 18, 5);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, bx + pillW / 2, py);
    ctx.restore();
  };

  if (cursors.yEnabled) {
    const sub1 = findSub(cursors.y1Subplot ?? cursors.ySubplot ?? 0);
    const sub2 = findSub(cursors.y2Subplot ?? cursors.ySubplot ?? 0);
    const ax1 = cursors.y1Axis ?? 'left';
    const ax2 = cursors.y2Axis ?? 'left';
    if (sub1 && sub2) {
      const dom1 = ax1 === 'right' && sub1.yRight ? sub1.yRight : sub1.yLeft;
      const dom2 = ax2 === 'right' && sub2.yRight ? sub2.yRight : sub2.yLeft;
      const y1 = cursors.y1 ?? dom1.min + (dom1.max - dom1.min) * 0.72;
      const y2 = cursors.y2 ?? dom2.min + (dom2.max - dom2.min) * 0.28;
      const tag1 = cursors.y1Label ?? 'Y1';
      const tag2 = cursors.y2Label ?? 'Y2';
      drawHLine('y1', sub1, ax1, y1, shownColor(theme, cursors.y1Color || '#d97706'), tag1);
      drawHLine('y2', sub2, ax2, y2, shownColor(theme, cursors.y2Color || '#7c3aed'), tag2);

      if (sub1.index === sub2.index && ax1 === ax2) {
        const dy = y2 - y1;
        const text = `${tag1}=${formatEng(y1)}  ${tag2}=${formatEng(y2)}  ΔY=${formatEng(dy)}`;
        ctx.save();
        ctx.font = `600 10px ${MONO_FONT}`;
        const tw = ctx.measureText(text).width + 14;
        const bx = sub1.x + sub1.width - tw - 8;
        const by = sub1.y + sub1.height - 26;
        ctx.fillStyle = theme.legendBg;
        ctx.strokeStyle = theme.legendBorder;
        ctx.lineWidth = 1;
        roundedRectPath(ctx, bx, by, tw, 20, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = theme.fg;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + 7, by + 10);
        ctx.restore();
      }
    }
  }

  for (const hc of extraH) {
    const sub = findSub(hc.subplot ?? 0);
    if (!sub) continue;
    drawHLine(hc.id, sub, hc.yAxis ?? 'left', hc.value, hc.color, hc.label);
  }
}
