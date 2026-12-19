/**
 * K12 (BL583): the text measure of the charts' notes, moved from plotNotes.ts (first load) since only parts loaded
 * later use it (the notes part, the report).
 */
import { fontCss, type SceneFont } from '../../lib/plotter/scene/font';
import type { NoteMeasure } from '../../lib/inl/plot/annotate';

let measureCtx: CanvasRenderingContext2D | null = null;
let measureFn: NoteMeasure | undefined;
/** Text widths in a note's font on a canvas of the page's own (the engine's estimate without one). */
export function noteMeasure(): NoteMeasure | undefined {
  if (measureFn) return measureFn;
  if (typeof document === 'undefined') return undefined;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx) return undefined;
  measureFn = (s: string, f: SceneFont) => {
    ctx.font = fontCss(f);
    return ctx.measureText(s).width;
  };
  return measureFn;
}
