/**
 * Pure canvas pointer math & imperative DOM helpers for PlotCanvasStage / usePlotCanvasPointer.
 */

import { hitTestAnyCursor } from '../../lib/plotter/cursors';
import {
  hitTestAnnotation,
  hitTestAxisStrip,
  hitTestLegend,
  hitTestLegendItem,
  hitTestMarker,
  hitTestSpan,
  hitTestSubplotDivider,
} from '../../lib/plotter/interaction';
import { AxisDomain, PlotLayout, mapValueToPx } from '../../lib/plotter/layout';
import { SnapGuidesOverlay } from '../../lib/plotter/overlayRenderer';
import {
  CursorState,
  FigureConfig,
  InteractionTool,
} from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';

/** Pan an AxisDomain by deltaPx pixels along its axis (respects log scale). */
export function panDomainByPixels(
  domain: AxisDomain,
  deltaPx: number,
  spanPx: number,
  invert = false
): [number, number] {
  if (spanPx <= 1) return [domain.min, domain.max];
  const sign = invert ? 1 : -1;
  if (domain.log && domain.min > 0 && domain.max > 0) {
    const l0 = Math.log10(domain.min);
    const l1 = Math.log10(domain.max);
    const shift = (deltaPx / spanPx) * (l1 - l0) * sign;
    return [Math.pow(10, l0 + shift), Math.pow(10, l1 + shift)];
  }
  const shift = (deltaPx / spanPx) * (domain.max - domain.min) * sign;
  return [domain.min + shift, domain.max + shift];
}

/** Zoom an AxisDomain around anchorPx by factor (<1 zooms in, >1 zooms out). */
export function zoomDomainAroundPx(
  domain: AxisDomain,
  factor: number,
  anchorPx: number,
  startPx: number,
  spanPx: number,
  invert = false
): [number, number] {
  const fracRaw = Math.max(0, Math.min(1, (anchorPx - startPx) / Math.max(1, spanPx)));
  const frac = invert ? 1 - fracRaw : fracRaw;
  if (domain.log && domain.min > 0 && domain.max > 0) {
    const l0 = Math.log10(domain.min);
    const l1 = Math.log10(domain.max);
    const anchor = l0 + frac * (l1 - l0);
    const nextL0 = anchor - (anchor - l0) * factor;
    const nextL1 = anchor + (l1 - anchor) * factor;
    return [Math.pow(10, nextL0), Math.pow(10, nextL1)];
  }
  const anchor = domain.min + frac * (domain.max - domain.min);
  const nextMin = anchor - (anchor - domain.min) * factor;
  const nextMax = anchor + (domain.max - anchor) * factor;
  return [nextMin, nextMax];
}

/** Build a FigureConfig patch updating a specific subplot's left or right Y limits. */
export function buildYLimitPatch(
  figure: FigureConfig,
  subplotIndex: number,
  yAxis: 'left' | 'right',
  nextLim: [number, number] | null
): Partial<FigureConfig> {
  const nextSubs = {
    ...(figure.subplotConfigs ?? {}),
    [subplotIndex]: {
      ...(figure.subplotConfigs?.[subplotIndex] ?? {}),
      ...(yAxis === 'right' ? { yRightLim: nextLim } : { yLeftLim: nextLim }),
    },
  };
  if (subplotIndex === 0) {
    return {
      ...(yAxis === 'right' ? { yRightLim: nextLim } : { yLeftLim: nextLim }),
      subplotConfigs: nextSubs,
    };
  }
  return { subplotConfigs: nextSubs };
}

/** Compute Adobe-style magenta alignment snap guides when dragging an annotation near peers. */
export function computeAlignmentSnap(
  px: number,
  py: number,
  subplotIdx: number,
  excludeId: string,
  figure: FigureConfig,
  layout: PlotLayout<PageTrace>,
  tolerancePx = 6
): { snappedPx: number; snappedPy: number; guides: SnapGuidesOverlay | null } {
  const sub = layout.subplots.find((s) => s.index === subplotIdx && s.kind === 'analog');
  if (!sub) return { snappedPx: px, snappedPy: py, guides: null };

  let bestX: number | undefined;
  let bestY: number | undefined;
  let bestDx = tolerancePx + 1;
  let bestDy = tolerancePx + 1;

  for (const ann of figure.annotations) {
    if (ann.id === excludeId || ann.subplot !== subplotIdx) continue;
    const yDom = ann.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const ax = mapValueToPx(ann.x, layout.xDomain, sub.x, sub.width);
    const ay = mapValueToPx(ann.y, yDom, sub.y, sub.height, true);
    const dx = Math.abs(px - ax);
    const dy = Math.abs(py - ay);
    if (dx < bestDx) {
      bestDx = dx;
      bestX = ax;
    }
    if (dy < bestDy) {
      bestDy = dy;
      bestY = ay;
    }
  }

  for (const mk of figure.markers) {
    if (mk.id === excludeId || mk.subplot !== subplotIdx) continue;
    const yDom = mk.yAxis === 'right' && sub.yRight ? sub.yRight : sub.yLeft;
    const mx = mapValueToPx(mk.x, layout.xDomain, sub.x, sub.width);
    const my = mapValueToPx(mk.y, yDom, sub.y, sub.height, true);
    const dx = Math.abs(px - mx);
    const dy = Math.abs(py - my);
    if (dx < bestDx) {
      bestDx = dx;
      bestX = mx;
    }
    if (dy < bestDy) {
      bestDy = dy;
      bestY = my;
    }
  }

  const guides: SnapGuidesOverlay | null =
    bestX !== undefined || bestY !== undefined ? { x: bestX, y: bestY } : null;
  return {
    snappedPx: bestX ?? px,
    snappedPy: bestY ?? py,
    guides,
  };
}

/** Resolve the idle hover CSS cursor for a pointer position on the figure canvas. */
export function resolveIdleHoverCursor(
  px: number,
  py: number,
  tool: InteractionTool,
  layout: PlotLayout<PageTrace>,
  figure: FigureConfig,
  cursors: CursorState
): string {
  if (hitTestSubplotDivider(px, py, layout)) return 'row-resize';
  if (hitTestLegendItem(px, py, layout, figure)) return 'pointer';
  if (hitTestLegend(px, py, layout, figure)) return 'move';
  const axisHit = hitTestAxisStrip(px, py, layout);
  if (axisHit) return axisHit.axis === 'x' ? 'ew-resize' : 'ns-resize';
  const curHit = hitTestAnyCursor(px, py, cursors, layout, 9);
  if (curHit) return curHit.orientation === 'h' ? 'ns-resize' : 'ew-resize';
  if (hitTestMarker(px, py, figure.markers, layout) || hitTestAnnotation(px, py, figure.annotations, layout)) {
    return 'move';
  }
  const spanHit = hitTestSpan(px, py, figure.spans, layout, cursors, 7);
  if (spanHit) {
    if (spanHit.handle === 'body') return spanHit.span.followCursors ? 'pointer' : 'grab';
    return spanHit.span.orientation === 'v' ? 'ew-resize' : 'ns-resize';
  }
  if (tool === 'pan') return 'grab';
  if (tool === 'textbox') return 'text';
  if (tool === 'zoom' || tool === 'marker' || tool === 'arrow' || tool === 'span') {
    return 'crosshair';
  }
  return 'default';
}

/**
 * Focuses the selected item's text in the Inspector (U2b: the footer's copy is gone) once it is there: the Inspector's
 * body loads on first use, so this tries every 40 ms for up to 2 s.
 */
export function focusItemText(ref: { current: HTMLTextAreaElement | HTMLInputElement | null }, tries = 50): void {
  window.setTimeout(() => {
    const el = ref.current;
    if (el && el.isConnected) {
      el.focus();
      el.select?.();
    } else if (tries > 1) focusItemText(ref, tries - 1);
  }, 40);
}
