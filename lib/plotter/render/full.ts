/**
 * The whole figure on one Canvas 2D context: the base layer (render/base.ts) and the overlay (engine.ts), for the
 * PNG export and the tests. Apart from engine.ts since P5, so the page, which draws only the overlay, does not load
 * the base renderer (the data core draws the base).
 */

import { renderPlotOverlayCanvas, type RenderInteractionOverlay } from '../engine';
import type { PlotLayout } from '../layout';
import type { CursorState, FigureConfig, ResolvedTrace } from '../types';
import { renderPlotBaseCanvas } from './base';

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
    hoveredTraceId: overlay.hoveredTraceId,
  });
  renderPlotOverlayCanvas(ctx, layout, traces, figure, cursors, overlay, false);
  return layout;
}
