/**
 * K27b (BL599): the comparison figures' guides and limits (Runs, Up/down, Logs, Pair) as options of the figure, off by
 * default: ±0.5 LSB (`half`), ±1 LSB (`one`) and the typed INL limit (`limit`), drawn where the Analyser's chart draws
 * them (limitWords.ts `chartLimits` over the source's table). A limit per code range or a curve is named by its form in
 * the legend, as on screen. Plain TypeScript; the part `exportTab`.
 */
import type { Guides } from '../../../../lib/inl/chart/results';
import { limitGuides } from '../../../../lib/inl/limitPath';
import { limitSet, type Limits } from '../../../../lib/inl/limits';
import type { LinearityTable } from '../../../../lib/inl/linearityTypes';
import { catalogKind } from '../../../../lib/inl/exportTab/catalog';
import type { TFunc } from '../../../../lib/ui/i18n';
import { chartLimits } from '../../limitWords';

export const GUIDE_OPTIONS = ['half', 'one', 'limit'] as const;
export type GuideOption = (typeof GUIDE_OPTIONS)[number];

/** Whether a kind takes the guides as options. */
export const takesGuides = (kind: string): boolean => !!catalogKind(kind)?.options?.some((o) => o.key === 'limit');

/** The options of `kind` the Analyser shows now: its two guide switches, and the limit when one is typed (the page
 *  always draws it), for Add the chart shown. */
export function shownGuides(kind: string, shown: { half: boolean; one: boolean } | null, limits: Limits): Partial<Record<GuideOption, 'on' | 'off'>> {
  if (!takesGuides(kind)) return {};
  return { half: shown?.half ? 'on' : 'off', one: shown?.one ? 'on' : 'off', limit: limitSet(limits, 'inl') ? 'on' : 'off' };
}

/** The guides of a comparison figure from its options, and the legend's name of a limit that is not one number. */
export function figureGuides(options: Readonly<Record<string, unknown>>, limits: Limits, table: LinearityTable | null, t: TFunc): { guides: Guides; names: Record<string, string> } {
  const guides: Guides = { half: options.half === 'on', one: options.one === 'on' };
  if (options.limit !== 'on') return { guides, names: {} };
  const l = chartLimits(limits, table, limitGuides, t);
  const name = l.inlPath?.name;
  return { guides: { ...guides, ...l }, names: name ? { limit: name } : {} };
}
