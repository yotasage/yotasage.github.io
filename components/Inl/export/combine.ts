/**
 * K27b (BL593): which figures of the Export tab's list "Combine these figures" takes, and the figure it makes of two
 * (parts.ts `combineFigures`), named after both. A figure already of several charts, the Sweep (lanes on their own
 * request), the settling chart, a theory figure and a pair side by side or stacked are refused, each with its reason
 * (`inl.xt.cb.no.<reason>`). Plain TypeScript; the part `exportTab`.
 */
import { catalogKind } from '../../../lib/inl/exportTab/catalog';
import type { ExportFigure } from '../../../lib/inl/exportTab/doc';
import { combineFigures, type FigurePart } from '../../../lib/inl/exportTab/parts';
import { onCodes } from '../../../lib/inl/export/stack';
import type { TFunc } from '../../../lib/ui/i18n';

export type CombineNo = 'composed' | 'kind' | 'layout';

/** Why `f` cannot be one of the two, or null. */
export function combineNo(f: ExportFigure): CombineNo | null {
  const k = catalogKind(f.kind);
  if (k?.composed) return 'composed';
  if (k?.formats !== 'figure' || f.kind === 'sweep' || f.kind === 'settling') return 'kind';
  return f.options.layout === 'side' || f.options.layout === 'stacked' ? 'layout' : null;
}

/** Whether both are drawn against the code, so they may share one x axis. */
export const sharesCodes = (parts: readonly Pick<FigurePart, 'kind'>[]): boolean => parts.every((p) => onCodes(p.kind));

/** The combined figure of `a` over `b` (both accepted). */
export const combined = (a: ExportFigure, b: ExportFigure, t: TFunc): Omit<ExportFigure, 'id'> => combineFigures(a, b, t('inl.xt.cb.name', { a: a.name, b: b.name }).slice(0, 160), sharesCodes([a, b]));
