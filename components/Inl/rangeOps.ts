/**
 * K24c (BL255): the Sweep's range, shared by every log or a log's own. The shared range is a stretch of the shown clock,
 * kept on each log's own (`LogSelectionEdit.fromMs`, `toMs`); a log marked `own` keeps its own stretch, which a change of
 * the shared one does not reach. Each change is one undo entry. Out of Overview.tsx and OverviewBar.tsx, with the
 * stretch left out.
 */
import '../../lib/ui/i18nRegister/inlLater3';
import { ownTime, refTime } from '../../lib/inl/overview';
import type { TFunc } from '../../lib/ui/i18n';
import { clockText } from './format';
import { shownPair } from './logLook';
import { laneMetas, type LaneMeta } from './overviewLanes';
import { EMPTY_SELECTION, type InlEditState, type InlSession } from './useInlSession';

export const ownRange = (edit: InlEditState, id: string): boolean => !!edit.selections[id]?.own;

export interface RefRange {
  from: number | null;
  to: number | null;
}

/** A log's range on the shown clock (null: open). */
export function rangeOf(x: InlSession, m: LaneMeta): RefRange {
  const e = x.edit.selections[m.id] ?? EMPTY_SELECTION;
  const r = (v: number | null) => (v === null ? null : refTime(v, m.clock, m.first));
  return { from: r(e.fromMs), to: r(e.toMs) };
}

/** The shared range: the first log's that has none of its own (open when every log has its own). */
export function sharedRange(x: InlSession, metas: readonly LaneMeta[]): RefRange {
  const m = metas.find((q) => !ownRange(x.edit, q.id));
  return m ? rangeOf(x, m) : { from: null, to: null };
}

/** The selections with this range on `ms`, their own (`own`) or the shared one. */
export function withRange(edit: InlEditState, ms: readonly LaneMeta[], r: RefRange, own: boolean): InlEditState {
  const selections = { ...edit.selections };
  const at = (v: number | null, m: LaneMeta) => (v === null ? null : ownTime(v, m.clock, m.first));
  for (const m of ms) {
    const { own: _own, ...cur } = selections[m.id] ?? EMPTY_SELECTION;
    selections[m.id] = { ...cur, fromMs: at(r.from, m), toMs: at(r.to, m), ...(own ? { own: true as const } : {}) };
  }
  return { ...edit, selections };
}

const several = (a: number | null, b: number | null) => a !== null && b !== null && new Date(a).toDateString() !== new Date(b).toDateString();
/** A range in words: "10:00:00 – 11:00:00", an open end as "–". */
export function rangeWords(r: RefRange, timed: boolean): { from: string; to: string } {
  const text = (v: number | null) => (v === null ? '–' : clockText(v, timed, several(r.from, r.to)));
  return { from: text(r.from), to: text(r.to) };
}

/** The shared range set (null, null: the whole log) on every log without one of its own. */
export function commitSharedRange(x: InlSession, t: TFunc, metas: readonly LaneMeta[], from: number | null, to: number | null): void {
  const ms = metas.filter((m) => !ownRange(x.edit, m.id));
  if (!ms.length) return;
  x.commit(from === null && to === null ? t('inl.undo.wholeLog') : t('inl.undo.range', rangeWords({ from, to }, metas.every((m) => m.timed))), withRange(x.edit, ms, { from, to }, false));
}

/** A range of their own set on `ms`. */
export function commitOwnRange(x: InlSession, t: TFunc, ms: readonly LaneMeta[], from: number | null, to: number | null): void {
  x.commit(t('inl.range.undoOwn', { log: ms.map((m) => m.name).join(', '), ...rangeWords({ from, to }, ms.every((m) => m.timed)) }), withRange(x.edit, ms, { from, to }, true));
}

/** The log back on the shared range (the other logs'; the whole log when no other log has the shared one). */
export function shareRange(x: InlSession, t: TFunc, m: LaneMeta, metas: readonly LaneMeta[]): void {
  x.commit(t('inl.range.undoShared', { log: m.name }), withRange(x.edit, [m], sharedRange(x, metas), false));
}

/** A stretch of the shown clock left out of these logs. */
export function excludeStretch(x: InlSession, t: TFunc, which: readonly LaneMeta[], timed: boolean, a: number, b: number): void {
  const selections = { ...x.edit.selections };
  for (const m of which) {
    const cur = selections[m.id] ?? EMPTY_SELECTION;
    selections[m.id] = { ...cur, exclusions: [...cur.exclusions, [ownTime(a, m.clock, m.first), ownTime(b, m.clock, m.first)]] };
  }
  const what = `${which.map((m) => m.name).join(', ')} ${clockText(a, timed, false)} – ${clockText(b, timed, false)}`;
  x.commit(t('inl.undo.exclude', { what }), { ...x.edit, selections });
}

/** What the shown pair does with two different ranges, in words (null when its sides share one). */
export function pairRangeNote(x: InlSession, t: TFunc, id?: string): string | null {
  const sp = shownPair(x, id);
  if (!sp || !(ownRange(x.edit, sp.p.id) || ownRange(x.edit, sp.n.id))) return null;
  const metas = laneMetas(x);
  const [p, n] = [sp.p, sp.n].map((l) => metas.find((m) => m.id === l.id)!);
  const [a, b] = [rangeOf(x, p), rangeOf(x, n)];
  const same = (u: number | null, v: number | null) => u === v || (u !== null && v !== null && Math.abs(u - v) < 1);
  if (same(a.from, b.from) && same(a.to, b.to)) return null;
  const pooled = x.edit.stages.linearity.differential === 'pooled';
  const pr = sp.pa.pair.value;
  // A short stretch of a staircase that repeats alike meets as many steps in more than one place.
  const { aheadMs = 0, edges, candidates = [] } = pr?.fit ?? {};
  const unsure = !!pr && !pr.settings.useClock && candidates.some((c) => Math.abs(c.aheadMs - aheadMs) > 5000 && c.matched >= (edges?.matched ?? 0));
  return t(pooled ? 'inl.range.pairPooled' : 'inl.range.pairMatched', { p: p.name, n: n.name, k: pr?.pairs.length ?? 0 }) + (unsure ? ` ${t('inl.range.pairClock')}` : '');
}
