// U8d-1 (D43): the visitor's notes as the plotter's annotations, part of the scene chunk (./figure calls it). A shown
// note (lib/fft/state/notes.ts `notesShown`: its tab, and a spectrum note's unit and scale, a window note's view) whose
// anchor, and an arrow's tail, are inside the view becomes a PlotAnnotation on the analog subplot (`subplot: 0`), on the
// right axis on Integrated noise (its RMS axis, the one the view's Y range moves), with `color: ''` so every writer
// draws it in the theme's ink (Light, Dark, High Contrast) until U8d-3 stores a colour. Notes outside the view are left
// out, as the TikZ writer leaves them out, so the page and every export agree. Framework-free.

import type { PlotAnnotation } from '../../plotter/types';
import { notesShown } from '../state/notes';
import type { FftView } from './figureParts';

const inside = (v: number, lim: readonly [number, number], log: boolean) =>
  (!log || v > 0) && v >= Math.min(lim[0], lim[1]) && v <= Math.max(lim[0], lim[1]);

/** The notes `view` shows inside `xLim` × `yLim` (the Y range of the notes' axis) as annotations, in their order. */
export function noteAnnotations(view: FftView, xLim: readonly [number, number], yLim: readonly [number, number], xLog: boolean): PlotAnnotation[] {
  if (!view.notes?.length) return [];
  const out: PlotAnnotation[] = [];
  const yAxis = view.tab === 'intnoise' ? 'right' : 'left';
  for (const n of notesShown(view.notes, { tab: view.tab, yUnit: view.yUnit, scale: view.scale, windowView: view.windowView })) {
    const arrow = n.kind === 'arrow';
    if (!inside(n.x, xLim, xLog) || !inside(n.y, yLim, false)) continue;
    if (arrow && !(inside(n.x2!, xLim, xLog) && inside(n.y2!, yLim, false))) continue;
    const a: PlotAnnotation = { id: n.id, kind: n.kind, x: n.x, y: n.y, text: n.text, color: '', subplot: 0, yAxis };
    if (arrow) {
      a.x2 = n.x2;
      a.y2 = n.y2;
    }
    out.push(a);
  }
  return out;
}
