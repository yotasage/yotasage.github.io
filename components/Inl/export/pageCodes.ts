/**
 * K23: an ADC figure of the Export tab shows the codes its chart shows on the page (Codes ▾, a zoom), as its option
 * `codes` says: `page`, the default, or `all`. A range typed under Axes (or copied with the chart shown) goes before both.
 * Only the codes are followed: the value axes fit them. `followPage` gives the figure as it is drawn, for the preview,
 * the thumbnails and every file, Python, TikZ and CSV with them; the figure kept in the list has no range of its own.
 * The code histogram over the transition levels follows the histogram's range, or the levels' when that shows all.
 */
import { adcChartData } from '../../../lib/inl/chart/adc';
import { codesOfView, rangeView } from '../../../lib/inl/chart/adcRange';
import type { ExportFigure } from '../../../lib/inl/exportTab/doc';
import type { PanelView } from '../../../lib/inl/plot/frame';
import { chartKey, viewOf, type Views } from '../../../lib/inl/plot/view';
import type { AdcShown } from '../adcView';
import { getViews } from '../plotViews';

const KINDS = new Set(['adc-hist', 'adc-trans', 'adc-hist-trans']);
/** Whether a figure of `kind` has the option. */
export const takesCodes = (kind: string): boolean => KINDS.has(kind);
/** Whether the figure has axes of its own. */
export const ownView = (fig: Pick<ExportFigure, 'view'>): boolean => Object.values(fig.view.panels).some((v) => !!(v && (v.x || v.y)));

/** The codes the page's chart shows, or null when it shows all of them (or there is no such chart). */
export function pageCodes(fig: Pick<ExportFigure, 'kind' | 'source'>, adc: readonly AdcShown[], views: Views = getViews()): [number, number] | null {
  if (!takesCodes(fig.kind)) return null;
  const a = adc.find((q) => q.id === fig.source.id);
  if (!a?.result) return null;
  for (const kind of ['hist', 'trans'] as const) {
    if ((kind === 'hist' && fig.kind === 'adc-trans') || (kind === 'trans' && fig.kind === 'adc-hist') || (kind === 'hist' && !a.result.histogram)) continue;
    const view = viewOf(views, chartKey(`adc-${kind}`, a.id));
    if (!Object.values(view.panels).some((p) => p?.x)) continue;
    const d = adcChartData(a.result, a.line, a.k);
    const c = codesOfView(kind, d, view);
    if (c && c[1] > c[0] && (c[0] > d.codeMin || c[1] < d.codeMin + d.m - 1)) return c;
  }
  return null;
}

/** The figure as it is drawn: with the page's codes when it follows them, else itself. */
export function followPage(fig: ExportFigure, adc: readonly AdcShown[]): ExportFigure {
  if (fig.options.codes === 'all' || ownView(fig)) return fig;
  const c = pageCodes(fig, adc);
  const a = c && adc.find((q) => q.id === fig.source.id);
  if (!c || !a) return fig;
  const d = adcChartData(a.result!, a.line, a.k, a.limits);
  const of = (kind: 'hist' | 'trans') => rangeView(kind, d, c[0], c[1]).panels;
  if (fig.kind !== 'adc-hist-trans') return { ...fig, view: { panels: { ...of(fig.kind === 'adc-hist' ? 'hist' : 'trans') } } as ExportFigure['view'] };
  // A stack's panels are named by their part (stack.ts `partView`).
  const t = of('trans');
  const panels: Record<string, PanelView> = { hist: { ...of('hist').main }, 'trans-dnl': { ...t.dnl }, 'trans-inl': { ...t.inl } };
  return { ...fig, view: { panels } as ExportFigure['view'] };
}

/** What `followPage` reads of the page's views, as one string: a change draws the figures again. */
export const adcViewsKey = (views: Views = getViews()): string =>
  JSON.stringify(Object.keys(views).filter((k) => k.startsWith('adc-')).sort().map((k) => [k, Object.entries(views[k]?.now.panels ?? {}).map(([p, v]) => [p, v?.x ?? null])]));
