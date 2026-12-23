/**
 * L7b: the selection that links every view (ux.md "Selection links every view") and the warnings on the status line
 * ("Warnings lead somewhere"). A pick is a log with a code, a visit (by the time in its middle, on the log's own clock,
 * so it outlives a rerun) or a run; `seq` changes on every pick so a table scrolls its row into view. Each warning
 * says where it leads: a dock tab with the row to select, a stretch of the overview to zoom to, or the readings used.
 */
import type { TFunc } from '../../lib/ui/i18n';
import type { DockTab } from './dockTabs';
import { logName } from './logLook';
import { countText } from './format';
import type { InlSession } from './useInlSession';

export interface InlPick {
  log: string;
  code: number | null;
  visitMs: number | null;
  run: number | null;
  seq: number;
}

/** A stretch of one log to show in the overview (the log's own clock). */
export interface OverviewFocus {
  log: string;
  fromMs: number;
  toMs: number;
  seq: number;
}

export type WarnKind = 'nonmono' | 'missing' | 'partial' | 'offSchedule' | 'single' | 'flagged' | 'codeLog' | 'adc';

export interface InlWarning {
  key: string;
  kind: WarnKind;
  log: string;
  text: string;
  /** K22 (BL405): the whole words for the dock's Notes, when the chip's are cut short. */
  full?: string;
  /** The ADC note's key. */
  note?: string;
  /** The tab to open and the row to select there. */
  tab: DockTab | null;
  pick: Omit<InlPick, 'log' | 'seq'> | null;
  /** The stretch to zoom the overview to (the log's own clock). */
  zoom: [number, number] | null;
}

/** "3, 7, 12" or "3, 7, 12, 15 …" (at most four). */
export function listText(xs: readonly number[]): string {
  return xs.slice(0, 4).join(', ') + (xs.length > 4 ? ' …' : '');
}

/** The time that keys a visit (its middle, own clock): picks and hand edits (`VisitEdit`) find it again after a rerun. */
export const visitKeyMs = (v: { startMs: number; endMs: number }): number => (v.startMs + v.endMs) / 2;

/** The visit holding `ms` (own clock), −1 when none. */
export function visitAt(visits: ReadonlyArray<{ startMs: number; endMs: number }>, ms: number | null): number {
  if (ms === null) return -1;
  let lo = 0;
  let hi = visits.length - 1;
  let k = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (visits[mid].startMs <= ms) {
      k = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return k >= 0 && ms <= visits[k].endMs ? k : -1;
}

export function inlWarnings(x: InlSession, t: TFunc): InlWarning[] {
  const out: InlWarning[] = [];
  const logs = x.logs?.logs ?? [];
  for (const la of x.result?.logs ?? []) {
    const info = logs.find((l) => l.id === la.log);
    const name = info ? logName(x.edit, info) : la.name;
    const st = la.steps.value;
    const lv = la.levels.value;
    const mask = la.mask.value;
    const add = (kind: WarnKind, text: string, w: Partial<Pick<InlWarning, 'tab' | 'pick' | 'zoom'>>) =>
      out.push({ key: `${la.log}:${kind}`, kind, log: la.log, text, tab: w.tab ?? null, pick: w.pick ?? null, zoom: w.zoom ?? null });
    const codePick = (code: number) => ({ code, visitMs: null, run: null });
    if (lv?.nonMonotonic.length) {
      const codes = lv.nonMonotonic.map((q) => q.code);
      add('nonmono', t('inl.warn.nonmono', { log: name, codes: listText(codes) }), { tab: 'levels', pick: codePick(codes[0]) });
    }
    const missing = (lv?.missing ?? []).filter((m) => m.kind !== 'shared').flatMap((m) => m.codes);
    if (lv && missing.length) {
      const m0 = lv.missing.find((m) => m.kind !== 'shared')!;
      const near = lv.levels.some((q) => q.code === missing[0]) ? missing[0] : m0.below;
      add('missing', t('inl.warn.missing', { log: name, codes: listText(missing), n: missing.length }), { tab: 'levels', pick: codePick(near) });
    }
    const partial = (lv?.runs ?? []).map((r, k) => (r.full ? -1 : k)).filter((k) => k >= 0);
    if (partial.length) {
      add('partial', t('inl.warn.partial', { log: name, runs: listText(partial.map((k) => k + 1)), n: partial.length }), {
        tab: 'runs', pick: { code: null, visitMs: null, run: partial[0] },
      });
    }
    const off = st?.schedule?.off ?? [];
    if (st && off.length) {
      const e = st.edges[off[0]];
      const vi = st.visits.findIndex((v) => v.start === e.at);
      const span = 3 * (st.schedule!.periodMs || 1000);
      add('offSchedule', t('inl.warn.offSchedule', { log: name, n: countText(off.length) }), {
        tab: 'visits', pick: vi >= 0 ? { code: null, visitMs: (st.visits[vi].startMs + st.visits[vi].endMs) / 2, run: null } : null, zoom: [e.tMs - span, e.tMs + span],
      });
    }
    const single = (lv?.levels ?? []).filter((q) => q.measured && q.visits.length === 1).map((q) => q.code);
    if (single.length) add('single', t('inl.warn.single', { log: name, codes: listText(single), n: single.length }), { tab: 'levels', pick: codePick(single[0]) });
    // L12b (D6): the code log's conflicts (levels whose visits got several codes, two levels with one code, visits whose code changes).
    const cl = lv?.codeLog;
    if (cl && (cl.conflicts.length || cl.duplicates.length || cl.changing.length)) {
      const codes = [...cl.conflicts.map((q) => q.code), ...cl.duplicates];
      add('codeLog', t('inl.warn.codeLog', { log: name, n: cl.conflicts.length, d: cl.duplicates.length, v: cl.changing.length, codes: codes.length ? `: ${listText(codes)}` : '' }), codes.length ? { tab: 'codes', pick: codePick(codes[0]) } : {});
    }
    if (mask && mask.dropped.flagged > 0) add('flagged', t('inl.warn.flagged', { log: name, n: countText(mask.dropped.flagged) }), {});
  }
  return out;
}
