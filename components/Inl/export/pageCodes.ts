/**
 * K23: an ADC figure of the Export tab shows the codes its chart shows on the page (Codes ▾, a zoom), as its option
 * `codes` says; the rules, for combined figures too (K28), are lib/inl/export/figCodes.ts'. Here they get the page's
 * views. `followPage` gives the figure as it is drawn, for the preview, the thumbnails and every file, Python, TikZ and
 * CSV with them.
 */
import { followCodes, pageRanges, type CodeRange } from '../../../lib/inl/export/figCodes';
import type { ExportFigure } from '../../../lib/inl/exportTab/doc';
import type { Views } from '../../../lib/inl/plot/view';
import type { AdcShown } from '../adcView';
import { getViews } from '../plotViews';

/** The codes the page's charts of the figure show (null: all), one entry for each range the figure follows. */
export const pageCodes = (fig: ExportFigure, adc: readonly AdcShown[]): { letter: string; range: CodeRange | null }[] => pageRanges(fig, adc, getViews());

/** The figure as it is drawn: with the page's codes when it follows them, else itself. */
export const followPage = (fig: ExportFigure, adc: readonly AdcShown[]): ExportFigure => followCodes(fig, adc, getViews());

/** What `followPage` reads of the page's views, as one string: a change draws the figures again. */
export const adcViewsKey = (views: Views = getViews()): string =>
  JSON.stringify(Object.keys(views).filter((k) => k.startsWith('adc-')).sort().map((k) => [k, Object.entries(views[k]?.now.panels ?? {}).map(([p, v]) => [p, v?.x ?? null])]));
