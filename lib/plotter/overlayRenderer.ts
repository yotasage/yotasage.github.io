/**
 * Canvas 2D overlay renderer for interactive & exportable plot features:
 *   - Selected/hovered trace emphasis
 *   - Cursor A/B snap target dots on curves
 *   - Persistent snapped data markers (PlotMarker) + hover preview
 *   - Textboxes & callout arrows (PlotAnnotation) + live arrow draft
 *   - Drag-and-drop subplot lane highlight zones
 */

import {
  SnappedPoint,
  SubplotDropTarget,
  computeMarkerLabelRect,
  resolveCursorSample,
  resolveSpanBounds,
} from './interaction';
import { PlotLayout, mapValueToPx } from './layout';
import { contextScale, traceSeries } from './traceData';
import {
  CursorState,
  FigureConfig,
  PlotThemeTokens,
  ResolvedTrace,
  formatEng,
} from './types';

export interface SelectedCanvasItem {
  kind: 'marker' | 'annotation' | 'span' | 'cursor';
  id: string;
}

export interface ArrowDraft {
  subplot: number;
  yAxis: 'left' | 'right';
  x2: number;
  y2: number;
  x: number;
  y: number;
}

export interface TraceDragOverlay {
  traceId: string;
  traceLabel: string;
  traceColor: string;
  pointerPx: { x: number; y: number };
  dropTarget: SubplotDropTarget | null;
}

export interface SpanDraft {
  subplot: number;
  x0: number;
  x1: number;
}

export interface SnapGuidesOverlay {
  x?: number;
  y?: number;
}

export interface CanvasOverlayState {
  hoverPx?: { x: number; y: number } | null;
  zoomBox?: { x0: number; y0: number; x1: number; y1: number; xOnly?: boolean } | null;
  showCursors?: boolean;
  transparentBg?: boolean;
  isSiteDark?: boolean;
  selectedTraceId?: string | null;
  hoveredTraceId?: string | null;
  selectedItem?: SelectedCanvasItem | null;
  selectedItems?: SelectedCanvasItem[];
  markerPreview?: SnappedPoint | null;
  arrowDraft?: ArrowDraft | null;
  spanDraft?: SpanDraft | null;
  snapGuides?: SnapGuidesOverlay | null;
  traceDrag?: TraceDragOverlay | null;
  hoveredDividerY?: number | null;
  xUnit?: string;
}

function isItemSelected(
  overlay: CanvasOverlayState,
  kind: SelectedCanvasItem['kind'],
  id: string
): boolean {
  if (overlay.selectedItem?.kind === kind && overlay.selectedItem.id === id) return true;
  if (overlay.selectedItems?.some((it) => it.kind === kind && it.id === id)) return true;
  return false;
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Lightweight hovered-trace emphasis drawn on the overlay canvas without touching the base layer. */
export function drawHoveredTraceOverlay(
  ctx: CanvasRenderingContext2D,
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

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  size = 10
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Render persistent markers and textbox/arrow annotations (used in both live canvas & PNG export). */
export function drawMarkersAndAnnotations(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  theme: PlotThemeTokens,
  overlay: CanvasOverlayState
): void {
  const inferredXUnit = figure.xLabel.match(/\[([^\]]+)\]/)?.[1] ?? '';
  const xUnit = overlay.xUnit ?? inferredXUnit;

  // 1. Placed data markers
  for (const m of figure.markers) {
    const sub = layout.subplots.find((s) => s.index === m.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = m.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(m.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(m.y, yDom, sub.y, sub.height, true);
    if (px < sub.x - 4 || px > sub.x + sub.width + 4 || py < sub.y - 4 || py > sub.y + sub.height + 4) {
      continue;
    }

    const isSelected = isItemSelected(overlay, 'marker', m.id);
    const trUnit = traces.find((t) => t.config.id === m.traceId)?.config.unit ?? '';
    const coordStr = `(${formatEng(m.x, xUnit)}, ${formatEng(m.y, trUnit)})`;
    const caption = m.label ? `${m.label} ${coordStr}` : coordStr;

    ctx.save();
    // Outer ring if selected
    if (isSelected) {
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 9.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp custom marker pin with background halo
    const shape = m.shape ?? 'diamond';
    const pinColor = m.color || theme.cursorA;
    ctx.fillStyle = pinColor;
    ctx.strokeStyle = theme.bg;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (shape === 'circle') {
      ctx.arc(px, py, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (shape === 'square') {
      ctx.rect(px - 5.2, py - 5.2, 10.4, 10.4);
      ctx.fill();
      ctx.stroke();
    } else if (shape === 'triangle') {
      ctx.moveTo(px, py - 6.8);
      ctx.lineTo(px + 6.2, py + 5.2);
      ctx.lineTo(px - 6.2, py + 5.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (shape === 'cross') {
      ctx.strokeStyle = theme.bg;
      ctx.lineWidth = 4;
      ctx.moveTo(px - 5.5, py - 5.5);
      ctx.lineTo(px + 5.5, py + 5.5);
      ctx.moveTo(px + 5.5, py - 5.5);
      ctx.lineTo(px - 5.5, py + 5.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.strokeStyle = pinColor;
      ctx.lineWidth = 2.2;
      ctx.moveTo(px - 5.5, py - 5.5);
      ctx.lineTo(px + 5.5, py + 5.5);
      ctx.moveTo(px + 5.5, py - 5.5);
      ctx.lineTo(px - 5.5, py + 5.5);
      ctx.stroke();
    } else {
      ctx.moveTo(px, py - 6.5);
      ctx.lineTo(px + 6.5, py);
      ctx.lineTo(px, py + 6.5);
      ctx.lineTo(px - 6.5, py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Callout badge (individually movable via m.labelDx / m.labelDy; hidden when showLabel === false)
    if (m.showLabel !== false) {
      ctx.font = `600 10.5px ${theme.fontFamily}`;
      const tw = ctx.measureText(caption).width;
      const boxW = tw + 12;
      const boxH = 20;
      const { bx, by } = computeMarkerLabelRect(m, px, py, sub, boxW, boxH);

      // Connector leader line from pin to nearest point on the callout box
      const anchorX = Math.max(bx, Math.min(bx + boxW, px));
      const anchorY = Math.max(by, Math.min(by + boxH, py));
      ctx.strokeStyle = m.color || theme.cursorA;
      ctx.lineWidth = 1.1;
      ctx.setLineDash(m.labelDx !== undefined || m.labelDy !== undefined ? [3, 2] : []);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(anchorX, anchorY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = theme.legendBg;
      ctx.strokeStyle = isSelected ? '#059669' : m.color || theme.legendBorder;
      ctx.lineWidth = isSelected ? 1.6 : 1.1;
      roundedRectPath(ctx, bx, by, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = theme.fg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(caption, bx + 6, by + boxH / 2);
    }
    ctx.restore();
  }

  // 2. Textboxes & Arrows
  for (const ann of figure.annotations) {
    const sub = layout.subplots.find((s) => s.index === ann.subplot) ?? layout.subplots[0];
    if (!sub || sub.kind !== 'analog') continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);
    const isSelected = isItemSelected(overlay, 'annotation', ann.id);

    ctx.save();
    if (ann.kind === 'textbox') {
      const label = ann.text || 'Note';
      const fontSize = ann.fontSize ?? 11.5;
      const weight = ann.fontWeight === 'normal' ? '400' : '600';
      const align = ann.textAlign ?? 'left';
      const pad = ann.padding ?? 8;
      const borderW = ann.borderWidth ?? 1.25;
      const bgOpacity = ann.bgOpacity ?? 0.94;

      ctx.font = `${weight} ${fontSize}px ${theme.fontFamily}`;
      const lines = label.split('\n');
      const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 36);
      const lineH = Math.round(fontSize * 1.35);
      const boxW = maxW + pad * 2;
      const boxH = lines.length * lineH + pad * 1.5;
      const by = py - boxH / 2;

      if (bgOpacity > 0.01) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, bgOpacity));
        ctx.fillStyle = ann.bgColor || theme.bg;
        roundedRectPath(ctx, px, by, boxW, boxH, 4);
        ctx.fill();
        ctx.restore();
      }
      if (isSelected || borderW > 0) {
        ctx.strokeStyle = isSelected ? '#059669' : ann.color || theme.legendBorder;
        ctx.lineWidth = isSelected ? Math.max(2, borderW) : borderW;
        roundedRectPath(ctx, px, by, boxW, boxH, 4);
        ctx.stroke();
      }

      ctx.fillStyle = ann.color || theme.fg;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      const textX =
        align === 'center' ? px + boxW / 2 : align === 'right' ? px + boxW - pad : px + pad;
      const startY = by + (boxH - lines.length * lineH) / 2;
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, textX, startY + (idx + 0.5) * lineH);
      });
    } else {
      const px2 = mapValueToPx(ann.x2 ?? ann.x, layout.xDomain, sub.x, sub.width);
      const py2 = mapValueToPx(ann.y2 ?? ann.y, yDom, sub.y, sub.height, true);
      const col = ann.color || theme.fg;
      const fontSize = ann.fontSize ?? 11;
      const weight = ann.fontWeight === 'normal' ? '400' : '600';

      ctx.strokeStyle = col;
      ctx.lineWidth = isSelected ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.moveTo(px2, py2);
      ctx.lineTo(px, py);
      ctx.stroke();
      drawArrowHead(ctx, px2, py2, px, py, col, 10);

      if (ann.text) {
        ctx.font = `${weight} ${fontSize}px ${theme.fontFamily}`;
        const lines = ann.text.split('\n');
        const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width), 24);
        const lineH = Math.round(fontSize * 1.32);
        const boxW = maxW + 12;
        const boxH = lines.length * lineH + 8;
        const bx = px2 - boxW / 2;
        const by = py2 - boxH - 4;
        ctx.fillStyle = ann.bgColor || theme.legendBg;
        ctx.strokeStyle = isSelected ? '#059669' : col;
        ctx.lineWidth = isSelected ? 1.6 : 1;
        roundedRectPath(ctx, bx, by, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((ln, idx) => {
          ctx.fillText(ln, px2, by + 4 + (idx + 0.5) * lineH);
        });
      }

      if (isSelected) {
        for (const [hx, hy] of [[px, py], [px2, py2]] as const) {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hx, hy, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}

/**
 * Render cursor-following spans dynamically at 60fps on the overlay canvas,
 * plus crisp selection outlines and edge resize handles for whichever span is selected.
 */
export function drawDynamicAndSelectedSpans(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  figure: FigureConfig,
  cursors: CursorState,
  theme: PlotThemeTokens,
  overlay: CanvasOverlayState
): void {
  if (figure.spans.length === 0) return;
  const inferredXUnit = figure.xLabel.match(/\[([^\]]+)\]/)?.[1] ?? '';
  const xUnit = overlay.xUnit ?? inferredXUnit;

  for (const span of figure.spans) {
    const sub = layout.subplots.find((s) => s.index === span.subplot);
    if (!sub || sub.kind !== 'analog') continue;
    const isSelected = isItemSelected(overlay, 'span', span.id);
    if (!span.followCursors && !isSelected) continue;

    const { min, max, label, active } = resolveSpanBounds(span, cursors, xUnit);
    if (!active) continue;

    ctx.save();
    ctx.beginPath();
    ctx.rect(sub.x, sub.y, sub.width, sub.height);
    ctx.clip();

    if (span.orientation === 'v') {
      const px0 = mapValueToPx(min, layout.xDomain, sub.x, sub.width);
      const px1 = mapValueToPx(max, layout.xDomain, sub.x, sub.width);
      const left = Math.min(px0, px1);
      const rw = Math.abs(px1 - px0);

      if (span.followCursors) {
        const rawFill = span.color || theme.cursorB;
        ctx.fillStyle = rawFill;
        const alpha = typeof span.opacity === 'number' ? span.opacity : 0.16;
        if (rawFill.startsWith('#')) ctx.globalAlpha = Math.max(0.02, Math.min(0.85, alpha));
        ctx.fillRect(left, sub.y, rw, sub.height);
        ctx.globalAlpha = 1;
        if (span.showLabel !== false && label && rw >= 34) {
          ctx.font = `600 10px ${theme.fontFamily}`;
          ctx.fillStyle = theme.muted;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(label, left + rw / 2, sub.y + 20, Math.max(20, rw - 10));
        }
      }

      if (isSelected) {
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(left + 0.5, sub.y + 0.5, Math.max(1, rw - 1), sub.height - 1);
        ctx.setLineDash([]);
        if (!span.followCursors) {
          const midY = sub.y + sub.height / 2;
          for (const ex of [left, left + rw]) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = 2;
            roundedRectPath(ctx, ex - 4, midY - 12, 8, 24, 3);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    } else if (isSelected) {
      const py0 = mapValueToPx(min, sub.yLeft, sub.y, sub.height, true);
      const py1 = mapValueToPx(max, sub.yLeft, sub.y, sub.height, true);
      const top = Math.min(py0, py1);
      const rh = Math.abs(py1 - py0);
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(sub.x + 0.5, top + 0.5, sub.width - 1, Math.max(1, rh - 1));
      ctx.setLineDash([]);
      const midX = sub.x + sub.width / 2;
      for (const ey of [top, top + rh]) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 2;
        roundedRectPath(ctx, midX - 12, ey - 4, 24, 8, 3);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/** Render snap dots on curves for A/B cursors when snap mode is active. */
export function drawCursorSnapDots(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  traces: ResolvedTrace[],
  cursors: CursorState,
  theme: PlotThemeTokens,
  selectedTraceId: string | null
): void {
  const snapMode = cursors.snapMode ?? 'free';
  if (snapMode === 'free' || layout.isHistogram || layout.isXY) return;
  const activeTrace =
    traces.find((t) => t.config.id === selectedTraceId) ??
    traces.find((t) => t.config.visible) ??
    null;

  const drawDot = (xVal: number, traceId: string | null | undefined, color: string) => {
    if (xVal < layout.xDomain.min || xVal > layout.xDomain.max) return;
    const { trace, y } = resolveCursorSample(xVal, traceId, snapMode, activeTrace, traces);
    if (!trace || !Number.isFinite(y)) return;
    const sub =
      layout.subplots.find((s) => s.traces.some((t) => t.config.id === trace.config.id)) ??
      layout.subplots[0];
    if (!sub || sub.kind !== 'analog') return;
    const yDom = trace.config.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const px = mapValueToPx(xVal, layout.xDomain, sub.x, sub.width);
    const py = mapValueToPx(y, yDom, sub.y, sub.height, true);
    if (py < sub.y || py > sub.y + sub.height) return;

    ctx.save();
    ctx.fillStyle = theme.bg;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = trace.config.color;
    ctx.beginPath();
    ctx.arc(px, py, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawDot(cursors.a, cursors.aTraceId, cursors.aColor || theme.cursorA);
  drawDot(cursors.b, cursors.bTraceId, cursors.bColor || theme.cursorB);
}

/** Render live transient interaction previews (marker snap preview, arrow draft, trace drag drop-zones). */
export function drawTransientOverlays(
  ctx: CanvasRenderingContext2D,
  layout: PlotLayout,
  theme: PlotThemeTokens,
  overlay: CanvasOverlayState
): void {
  // 1. Live marker placement preview target
  if (overlay.markerPreview) {
    const mp = overlay.markerPreview;
    ctx.save();
    ctx.strokeStyle = mp.color || '#059669';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mp.px, mp.py, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = mp.color || '#059669';
    ctx.beginPath();
    ctx.arc(mp.px, mp.py, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Live arrow drawing preview
  if (overlay.arrowDraft) {
    const d = overlay.arrowDraft;
    const sub = layout.subplots.find((s) => s.index === d.subplot) ?? layout.subplots[0];
    if (sub && sub.kind === 'analog') {
      const yDom = d.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
      const x1 = mapValueToPx(d.x, layout.xDomain, sub.x, sub.width);
      const y1 = mapValueToPx(d.y, yDom, sub.y, sub.height, true);
      const x2 = mapValueToPx(d.x2, layout.xDomain, sub.x, sub.width);
      const y2 = mapValueToPx(d.y2, yDom, sub.y, sub.height, true);
      ctx.save();
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.setLineDash([]);
      drawArrowHead(ctx, x2, y2, x1, y1, '#059669', 10);
      ctx.restore();
    }
  }

  // 3. Drag-and-drop trace onto another subplot overlay
  if (overlay.traceDrag) {
    const td = overlay.traceDrag;
    const last = layout.subplots[layout.subplots.length - 1];
    const maxExisting = layout.subplots
      .filter((s) => s.kind === 'analog')
      .reduce((m, s) => Math.max(m, s.index), 0);

    ctx.save();
    // Show subtle dashed "+ New subplot" zone at the bottom of the last subplot
    if (last && maxExisting < 3) {
      const nh = Math.min(54, Math.max(34, last.height * 0.24));
      const ny = last.y + last.height - nh;
      const activeNew = td.dropTarget?.kind === 'new';
      ctx.fillStyle = activeNew ? 'rgba(5,150,105,0.22)' : 'rgba(5,150,105,0.08)';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = activeNew ? 2 : 1.3;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(last.x + 2, ny, last.width - 4, nh - 2);
      ctx.strokeRect(last.x + 2, ny, last.width - 4, nh - 2);
      ctx.setLineDash([]);
      ctx.fillStyle = '#059669';
      ctx.font = `700 11.5px ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+ Drop here to split into Lane ${maxExisting + 2}`, last.x + last.width / 2, ny + nh / 2);
    }

    // Highlight active drop target lane
    if (td.dropTarget && td.dropTarget.kind === 'existing') {
      const r = td.dropTarget.rect;
      ctx.fillStyle = 'rgba(5,150,105,0.12)';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(r.x + 2, r.y + 2, r.width - 4, r.height - 4);
      ctx.strokeRect(r.x + 2, r.y + 2, r.width - 4, r.height - 4);
      ctx.setLineDash([]);
      ctx.fillStyle = '#059669';
      ctx.font = `700 11.5px ${theme.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(td.dropTarget.label, r.x + r.width / 2, r.y + 8);
    }

    // Floating dragged trace pill following pointer
    const pillText = `Dragging: ${td.traceLabel}`;
    ctx.font = `600 11px ${theme.fontFamily}`;
    const pw = ctx.measureText(pillText).width + 26;
    const ph = 24;
    const px = Math.min(layout.width - pw - 8, Math.max(8, td.pointerPx.x + 12));
    const py = Math.max(8, td.pointerPx.y - 28);
    ctx.fillStyle = theme.legendBg;
    ctx.strokeStyle = td.traceColor;
    ctx.lineWidth = 1.6;
    roundedRectPath(ctx, px, py, pw, ph, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = td.traceColor;
    roundedRectPath(ctx, px + 7, py + 7, 10, 10, 2);
    ctx.fill();
    ctx.fillStyle = theme.fg;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, px + 22, py + ph / 2);
    ctx.restore();
  }

  // 4. Hovered subplot height splitter affordance
  if (typeof overlay.hoveredDividerY === 'number' && layout.subplots.length >= 2) {
    const first = layout.subplots[0];
    const y = Math.round(overlay.hoveredDividerY) + 0.5;
    ctx.save();
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(first.x, y);
    ctx.lineTo(first.x + first.width, y);
    ctx.stroke();
    const cx = first.x + first.width / 2;
    ctx.fillStyle = '#059669';
    roundedRectPath(ctx, cx - 22, y - 4, 44, 8, 4);
    ctx.fill();
    ctx.restore();
  }

  // 5. Live shaded-span drag draft preview
  if (overlay.spanDraft) {
    const sd = overlay.spanDraft;
    const sub = layout.subplots.find((s) => s.index === sd.subplot && s.kind === 'analog') ?? layout.subplots[0];
    if (sub) {
      const px0 = mapValueToPx(sd.x0, layout.xDomain, sub.x, sub.width);
      const px1 = mapValueToPx(sd.x1, layout.xDomain, sub.x, sub.width);
      const left = Math.min(px0, px1);
      const rw = Math.abs(px1 - px0);
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.fillRect(left, sub.y, rw, sub.height);
      ctx.strokeRect(left + 0.5, sub.y + 0.5, Math.max(1, rw - 1), sub.height - 1);
      ctx.setLineDash([]);
      if (rw > 40) {
        const dx = Math.abs(sd.x1 - sd.x0);
        const tag = `ΔX = ${formatEng(dx, overlay.xUnit ?? '')}`;
        ctx.font = `700 10.5px ${theme.fontFamily}`;
        const tw = ctx.measureText(tag).width + 12;
        const bx = left + rw / 2 - tw / 2;
        const by = sub.y + 8;
        ctx.fillStyle = '#059669';
        roundedRectPath(ctx, bx, by, tw, 18, 4);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, left + rw / 2, by + 9);
      }
      ctx.restore();
    }
  }

  // 6. Smart alignment snap guides (Adobe-style magenta dashed lines)
  if (overlay.snapGuides && layout.subplots.length > 0) {
    const first = layout.subplots[0];
    const last = layout.subplots[layout.subplots.length - 1];
    ctx.save();
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    if (typeof overlay.snapGuides.x === 'number') {
      const gx = Math.round(overlay.snapGuides.x) + 0.5;
      ctx.moveTo(gx, first.y);
      ctx.lineTo(gx, last.y + last.height);
    }
    if (typeof overlay.snapGuides.y === 'number') {
      const gy = Math.round(overlay.snapGuides.y) + 0.5;
      ctx.moveTo(first.x, gy);
      ctx.lineTo(first.x + first.width, gy);
    }
    ctx.stroke();
    ctx.restore();
  }
}
