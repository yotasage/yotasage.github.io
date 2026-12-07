/**
 * The base layer of a plot (P3b1, from engine.ts; through the scene since E1): background, title, per subplot the
 * axes, grids, ticks and labels, the traces of every mode, the mini FFT, the legend and the hovered trace's emphasis.
 * It builds the semantic figure (`scene/figure.ts`), its display list (`scene/display.ts`) and draws that list
 * (`scene/canvas.ts`). It reads samples, so it runs where the data is (the data worker, the page's fallback); it
 * never touches `document` or `window` and draws on any `Ctx2D`.
 */
import type { PlotLayout } from '../layout';
import { type SiteShade, CursorState, FigureConfig, ResolvedTrace, resolvePlotTheme } from '../types';
import { canvasHasImages, drawDisplayList } from '../scene/canvas';
import { toDisplayList } from '../scene/display';
import { type FigureSize, type SceneFigure, buildFigure } from '../scene/figure';
import { Ctx2D, dprOf } from './ctx';

/** The figure size of a canvas context: its CSS size, device pixels per unit, its text measure and images. */
export function canvasFigureSize(ctx: Ctx2D, width: number, height: number): FigureSize {
  const widths = new Map<string, number>();
  return {
    width,
    height,
    dpr: dprOf(ctx),
    images: canvasHasImages(ctx),
    measure: (text, font) => {
      const key = `${font}\u0000${text}`;
      let w = widths.get(key);
      if (w === undefined) {
        ctx.save();
        ctx.font = font;
        w = ctx.measureText(text).width;
        ctx.restore();
        widths.set(key, w);
      }
      return w;
    },
  };
}

export interface BaseRenderOptions {
  transparentBg?: boolean;
  isSiteDark?: SiteShade;
  precomputedLayout?: PlotLayout;
  cursors?: CursorState;
  /** The hovered trace, drawn emphasised over the plot (it was on the overlay before P3b1). */
  hoveredTraceId?: string | null;
  /** O2e: the eye only as kept (the data core's frames; `PlotLayout.eyeNeeds` says what is missing). */
  eyeAsync?: boolean;
}

/** The semantic figure a canvas of this size would draw (for tests and exports that want the figure itself). */
export function canvasFigure(
  ctx: Ctx2D,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number,
  opts: BaseRenderOptions = {}
): SceneFigure {
  return buildFigure(
    { figure, cursors: opts.cursors },
    { layout: opts.precomputedLayout, hoveredTraceId: opts.hoveredTraceId, transparentBg: opts.transparentBg, eyeAsync: opts.eyeAsync },
    traces,
    canvasFigureSize(ctx, width, height),
    resolvePlotTheme(figure.theme, opts.isSiteDark)
  );
}

export function renderPlotBaseCanvas(
  ctx: Ctx2D,
  traces: ResolvedTrace[],
  figure: FigureConfig,
  width: number,
  height: number,
  opts: BaseRenderOptions = {}
): PlotLayout {
  const scene = canvasFigure(ctx, traces, figure, width, height, opts);
  drawDisplayList(ctx, toDisplayList(scene));
  return scene.layout;
}
