/**
 * K23, K28 (BL821): which codes the Export tab's ADC figures show. The option `codes` is `page` (the default: those the
 * chart on the page shows, Codes ▾ or a zoom) or `all`; a range typed under Axes (or copied with the chart shown) goes
 * before both. Only the codes are followed: the value axes fit them. `followCodes` gives the figure as it is drawn; the
 * figure kept in the list has no range of its own.
 *
 * The code histogram over the transition levels, and two charts combined on one x axis, follow one range: the first
 * chart's that shows less than all. Combined charts with an axis each follow their own chart on the page, and a chart
 * with a range of its own keeps it while the other follows. A combined figure's own option goes before what its charts
 * had in the list; until it is set each keeps its choice (`each` when they differ).
 * Plain TypeScript, in the part `exportTab`; components/Inl/export/pageCodes.ts hands it the page's views.
 */
import type { AdcResult } from '../adc/types';
import { adcChartData, type AdcChartData } from '../chart/adc';
import { codesOfView, goodRange, rangeView } from '../chart/adcRange';
import type { ExportFigure } from '../exportTab/doc';
import { PART_IDS } from '../exportTab/parts';
import type { Limits } from '../limits';
import type { PanelView } from '../plot/frame';
import { chartKey, viewOf, type Views } from '../plot/view';
import { onCodes, partId, stackPanelId, STACKS } from './stack';

/** What is read of an ADC log the page shows. */
export interface CodesAdc {
  id: string;
  result: AdcResult | null;
  line: 'terminal' | 'best-fit';
  k: number;
  limits?: Limits;
}
type Fig = Pick<ExportFigure, 'kind' | 'source' | 'options' | 'view' | 'parts'>;
export type CodeRange = readonly [number, number];
export type CodesChoice = 'page' | 'all' | 'each' | 'own';

/** One ADC chart of a figure: `id` its place in a stack (null: the figure is that chart), `codes` its own option. */
interface Part {
  chart: 'hist' | 'trans';
  source: string;
  id: string | null;
  letter: string;
  all: boolean;
}

const KINDS = new Set(['adc-hist', 'adc-trans']);
const ALL_KINDS = new Set([...KINDS, 'adc-hist-trans']);
/** Whether a figure of one `kind` has the option. */
export const takesCodes = (kind: string): boolean => ALL_KINDS.has(kind);

const chartOf = (kind: string) => partId(kind) as 'hist' | 'trans';
function adcParts(f: Fig): Part[] {
  const own = f.options.codes;
  if (f.parts)
    return f.parts.flatMap((p, i) => (KINDS.has(p.kind) ? [{ chart: chartOf(p.kind), source: p.source.id, id: PART_IDS[i], letter: PART_IDS[i], all: (own ?? p.options.codes) === 'all' }] : []));
  const one = { source: f.source.id, letter: '', all: own === 'all' };
  if (KINDS.has(f.kind)) return [{ ...one, chart: chartOf(f.kind), id: null }];
  return takesCodes(f.kind) ? STACKS[f.kind].map((k) => ({ ...one, chart: chartOf(k), id: partId(k) })) : [];
}
/** Whether the figure's charts follow one range. */
const together = (f: Fig): boolean => (f.parts ? f.options.sharex !== 'off' && f.parts.every((p) => onCodes(p.kind)) : true);

const inPart = (id: string | null, panel: string): boolean => id === null || panel === id || panel.startsWith(`${id}-`);
const set = (v: PanelView | undefined): boolean => !!(v && (v.x || v.y));
/** Whether the figure (chart `id` of it) has axes of its own. */
const ownAxes = (f: Fig, id: string | null): boolean => Object.entries(f.view.panels).some(([p, v]) => set(v) && inPart(id, p));

/** The figure's choice as its settings show it, or null when it has no ADC chart. */
export function codesChoice(f: Fig): CodesChoice | null {
  const parts = adcParts(f);
  if (!parts.length) return null;
  if (together(f) ? ownAxes(f, null) : parts.every((p) => ownAxes(f, p.id))) return 'own';
  return parts.every((p) => p.all) ? 'all' : parts.some((p) => p.all) ? 'each' : 'page';
}

/** The view that is left when a choice of codes takes the ADC charts' own axes away (another chart keeps its own). */
export function withoutCodes(f: Fig): ExportFigure['view'] {
  const parts = adcParts(f);
  const one = together(f);
  const panels: Record<string, PanelView> = {};
  for (const [id, v] of Object.entries(f.view.panels)) {
    if (!v || parts.some((p) => inPart(p.id, id))) continue;
    // One x axis for every chart: its range goes too.
    if (!one) panels[id] = v;
    else if (v.y) panels[id] = { y: v.y };
  }
  return { panels } as ExportFigure['view'];
}

const dataOf = (a: CodesAdc): AdcChartData => adcChartData(a.result as AdcResult, a.line, a.k, a.limits);

/** The codes the page's chart of `p` shows, or null when it shows all of them (or there is no such chart). */
function shown(p: Part, adc: readonly CodesAdc[], views: Views): CodeRange | null {
  const a = adc.find((q) => q.id === p.source);
  if (!a?.result || (p.chart === 'hist' && !a.result.histogram)) return null;
  const view = viewOf(views, chartKey(`adc-${p.chart}`, a.id));
  if (!Object.values(view.panels).some((v) => v?.x)) return null;
  const d = dataOf(a);
  const c = codesOfView(p.chart, d, view);
  return c && c[1] > c[0] && (c[0] > d.codeMin || c[1] < d.codeMin + d.m - 1) ? c : null;
}

/** The page's codes for each ADC chart of the figure that would follow them, with its letter in a combined figure. */
export function pageRanges(f: Fig, adc: readonly CodesAdc[], views: Views): { letter: string; range: CodeRange | null }[] {
  const parts = adcParts(f);
  if (!together(f)) return parts.map((p) => ({ letter: p.letter, range: shown(p, adc, views) }));
  for (const p of parts) {
    const range = shown(p, adc, views);
    if (range) return [{ letter: '', range }];
  }
  return parts.length ? [{ letter: '', range: null }] : [];
}

/** The figure as it is drawn: with the page's codes on the charts that follow them, else itself. */
export function followCodes(fig: ExportFigure, adc: readonly CodesAdc[], views: Views): ExportFigure {
  const parts = adcParts(fig);
  const one = together(fig);
  if (!parts.length || (one && ownAxes(fig, null))) return fig;
  const follow = parts.filter((p) => !p.all && (one || !ownAxes(fig, p.id)));
  let c: CodeRange | null = null;
  if (one) for (const p of follow) c ??= shown(p, adc, views);
  const panels: Record<string, PanelView> = {};
  // On one x axis every ADC chart is at the range, so each has its values fitted to it.
  for (const p of one && c ? parts : follow) {
    const range = one ? c : shown(p, adc, views);
    const a = adc.find((q) => q.id === p.source);
    if (!range || !a?.result) continue;
    const d = dataOf(a);
    const lo = Math.max(range[0], d.codeMin);
    const hi = Math.min(range[1], d.codeMin + d.m - 1);
    if (!goodRange(d, lo, hi)) continue;
    for (const [id, v] of Object.entries(rangeView(p.chart, d, lo, hi).panels)) if (v) panels[p.id === null ? id : stackPanelId({ id: p.id }, id)] = { ...v };
  }
  return Object.keys(panels).length ? { ...fig, view: { panels: { ...fig.view.panels, ...panels } } as ExportFigure['view'] } : fig;
}
