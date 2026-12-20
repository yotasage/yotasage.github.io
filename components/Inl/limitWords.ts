/**
 * K15 (BL273): the typed limits in words ("± 0.5 LSB", "± 0.05 % FS", "per code range") for the Results rail, the
 * headline and the charts' legend, and the limits as a chart's guides with the names of their paths. Plain TypeScript;
 * the page's first load carries it (keep it small).
 */
import { formOf, limitHasRows, limitNumbers, limitSet, type LimitGuides, type LimitKind, type LimitUnit, type Limits } from '../../lib/inl/limits';
import type { limitGuides as LimitGuidesFn } from '../../lib/inl/limitPath';
import type { LinearityTable } from '../../lib/inl/linearityTypes';
import type { TFunc } from '../../lib/ui/i18n';
import { unitText } from '../../lib/inl/units';

/** A limit's unit as written after its number. */
export const limitUnitText = (u: LimitUnit | undefined): string => unitText(u ?? 'lsb');

/** The one number of `k` with its unit ("± 0.5 LSB"), or null. */
export function limitNumberText(l: Limits, k: LimitKind): string | null {
  const v = l[k];
  return v === null ? null : `± ${v} ${limitUnitText(formOf(l, k).unit)}`;
}

/** The limit of `k` in words, or null when none is typed: the one number, or its rows' form (with the number used
 *  outside them). */
export function limitText(t: TFunc, l: Limits, k: LimitKind): string | null {
  if (!limitSet(l, k)) return null;
  const n = limitNumberText(l, k);
  if (!limitHasRows(l, k)) return n;
  const form = t(formOf(l, k).curve ? 'inl.lim.asCurve' : 'inl.lim.perRange', { u: limitUnitText(formOf(l, k).unit) });
  return n ? t('inl.lim.formElse', { form, v: n }) : form;
}

/** Both limits in words ("INL ± 0.5 LSB, DNL per code range"). */
export const limitsText = (t: TFunc, l: Limits): string =>
  (['inl', 'dnl'] as const).filter((k) => limitSet(l, k)).map((k) => `${k.toUpperCase()} ${limitText(t, l, k)}`).join(', ');

/** The limits as a chart's guides over `table` (LSB of its chosen line); rows draw only with `paths` (lib/inl/limitPath.ts'
 *  `limitGuides`, with the part `more`), the one numbers always. The legend names the trace by the page's words; K26a
 *  (BL595): a path by `t`'s "Limit per code range (LSB)" (`inl.lim.legend`, a word of the part `more`). */
export const chartLimits = (l: Limits, table: LinearityTable | null | undefined, paths?: typeof LimitGuidesFn, t?: TFunc): LimitGuides =>
  paths ? paths(l, table, t ? (k) => t('inl.lim.legend', { what: limitText(t, l, k) ?? '' }) : undefined) : limitNumbers(l, table);
