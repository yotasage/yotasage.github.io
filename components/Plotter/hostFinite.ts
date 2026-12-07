/**
 * The document checks of PlotHostLink (usePlotHost.ts), moved out to keep that file under the 40 kB budget (O3): the
 * same document figure, and the view and cursors as the protocol takes them (limits that are not finite left out).
 */
import type { FigureView } from '../../lib/plotter/figureView';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';

/** Same document figure: every key the same object, `subplotConfigs` (rebuilt when the view strips limits) by value. */
export function sameDocFigure(a: FigureConfig, b: FigureConfig): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as Array<keyof FigureConfig>;
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (a[k] === b[k]) continue;
    if (k === 'subplotConfigs' && JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    return false;
  }
  return true;
}

type Lim = [number, number] | null | undefined;
const finiteLim = (l: Lim): [number, number] | null => (l && Number.isFinite(l[0]) && Number.isFinite(l[1]) ? l : null);
function finiteLims(m: Record<number, Lim> | undefined): Record<number, [number, number]> | undefined {
  if (!m) return m;
  const out: Record<number, [number, number]> = {};
  for (const [k, l] of Object.entries(m)) {
    const f = finiteLim(l);
    if (f) out[Number(k)] = f;
  }
  return out;
}

/**
 * The view as the protocol takes it: a limit that is not finite (a file whose X values are all NaN, F44) is left
 * out, so the frame is drawn as autoscaled, as the page drew it, instead of being refused by `checkRequest`.
 */
export function finiteView(v: FigureView): FigureView {
  return {
    ...v,
    xLim: finiteLim(v.xLim),
    yLeftLim: finiteLim(v.yLeftLim),
    yRightLim: finiteLim(v.yRightLim),
    subplotYLimits: finiteLims(v.subplotYLimits as Record<number, Lim> | undefined),
    subplotYRightLimits: finiteLims(v.subplotYRightLimits as Record<number, Lim> | undefined),
  } as FigureView;
}

/** Cursors at a position that is not finite (placed on a NaN axis, F44) are left out of the frame, as the check would refuse it. */
export function finiteCursors(c: CursorState | undefined): CursorState | undefined {
  if (!c) return c;
  for (const v of Object.values(c)) if (typeof v === 'number' && !Number.isFinite(v)) return undefined;
  return c;
}
