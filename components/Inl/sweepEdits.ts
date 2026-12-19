/**
 * K16 (BL259): the visit edits made on the Sweep itself, as hand edits of the same `VisitEdit` kind the Visits tab
 * makes (lib/inl/visitEdits.ts), each one undo entry: Alt+click in a visit splits it there, Alt+click on the edge
 * between two visits merges them, Alt+drag of an edge moves it (a merge and a split, one entry); with a visit picked,
 * S splits it at its middle, M merges it with the next and [ / ] move its end edge (a tenth of the visit; Shift: half).
 * Only a log's own lane (or the pair's P and N traces) is edited: A − B and the common mode are made from two logs.
 * BL254: `fitLanes`, each lane's value range fitted to the readings in the shown span (the Sweep's Show ▾ turns it off).
 * Part of the Sweep's lazy part (Overview.tsx).
 */
import '../../lib/ui/i18nRegister/inlLater';
import { composeColumns, timeOfX, type LaneInput, type OverviewLayout } from '../../lib/inl/chart/overview';
import { lowerBound, ownTime } from '../../lib/inl/overview';
import type { VisitEdit } from '../../lib/inl/types';
import type { TFunc } from '../../lib/ui/i18n';
import { clockText } from './format';
import type { LaneMeta, LaneSteps } from './overviewLanes';
import type { InlSession } from './useInlSession';
import { visitKeyMs } from './warnings';

/** A lane whose visits the Sweep edits: one log's own (its lane, or the pair's P or N trace). */
export const editableLane = (m: LaneMeta | undefined): m is LaneMeta =>
  !!m && m.logs.length === 1 && m.logs[0] === m.src && (!m.trace || m.trace === 'p' || m.trace === 'n');

/** The visit holding the reference time `tm` on the lane's band, −1 when none. */
export function visitIndexAt(st: LaneSteps, tm: number): number {
  const b = st.bands;
  const i = lowerBound(b.endMs, b.endMs.length, tm);
  return i < b.startMs.length && b.startMs[i] <= tm ? i : -1;
}

/** The edge between visits i and i + 1 within `slop` px of `px` (the two visits touch on screen): i, or −1. */
export function edgeAt(st: LaneSteps, xOf: (t: number) => number, tm: number, px: number, slop = 5): number {
  const b = st.bands;
  const n = b.startMs.length;
  const k = lowerBound(b.endMs, n, tm);
  let best = -1;
  let dist = slop + 1;
  for (const i of [k - 1, k]) {
    if (i < 0 || i + 1 >= n) continue;
    const a = xOf(b.endMs[i]);
    const c = xOf(b.startMs[i + 1]);
    // Two visits that touch (a reading or a few between them); the gap itself is the edge too.
    if (c - a > 8 * slop) continue;
    const d = px < a ? a - px : px > c ? px - c : 0;
    if (d <= slop && d < dist) {
      best = i;
      dist = d;
    }
  }
  return best;
}

/** `edgeAt` at a canvas x on a lane drawn over the view `v` with the layout `L`. */
export function edgeAtPx(st: LaneSteps, L: OverviewLayout, v: readonly [number, number], px: number): number {
  return edgeAt(st, (q) => L.plotX + ((q - v[0]) / (v[1] - v[0])) * L.plotW, timeOfX(L, v[0], v[1], px), px);
}

/** The cursor with Alt held over a log's lane: on an edge `col-resize`, in a visit `crosshair`, else none. */
export function editCursor(st: LaneSteps | null | undefined, L: OverviewLayout, v: readonly [number, number], px: number): string {
  if (!st) return '';
  return edgeAtPx(st, L, v, px) >= 0 ? 'col-resize' : visitIndexAt(st, timeOfX(L, v[0], v[1], px)) >= 0 ? 'crosshair' : '';
}

function commit(x: InlSession, log: string, label: string, add: VisitEdit[]): void {
  const edits = x.edit.visitEdits[log] ?? [];
  x.commit(label, { ...x.edit, visitEdits: { ...x.edit.visitEdits, [log]: [...edits, ...add] } });
}

const which = (t: TFunc, m: LaneMeta, i: number) => t('inl.vis.which', { n: i + 1, log: m.name });

/** Splits visit `i` at `at` (the log's own clock), when `at` is inside it. */
export function splitVisit(x: InlSession, t: TFunc, m: LaneMeta, st: LaneSteps, i: number, at: number): boolean {
  const v = st.steps.visits[i];
  if (!v || !(at > v.startMs && at < v.endMs)) return false;
  commit(x, m.src, t('inl.undo.splitVisit', { what: which(t, m, i), at: clockText(at, m.timed, false) }), [{ kind: 'split', atMs: at }]);
  return true;
}

/** Merges visit `i` with the next one. */
export function mergeVisit(x: InlSession, t: TFunc, m: LaneMeta, st: LaneSteps, i: number): boolean {
  const v = st.steps.visits[i];
  if (!v || i + 1 >= st.steps.visits.length) return false;
  commit(x, m.src, t('inl.undo.mergeVisit', { what: which(t, m, i), next: i + 2 }), [{ kind: 'merge', atMs: visitKeyMs(v) }]);
  return true;
}

/** Moves the edge after visit `i` to `at` (own clock): a merge with the next visit, then a split at `at`, one entry. */
export function moveEdge(x: InlSession, t: TFunc, m: LaneMeta, st: LaneSteps, i: number, at: number): boolean {
  const a = st.steps.visits[i];
  const b = st.steps.visits[i + 1];
  if (!a || !b || !(at > a.startMs && at < b.endMs)) return false;
  commit(x, m.src, t('inl.undo.moveEdge', { what: which(t, m, i), at: clockText(at, m.timed, false) }), [
    { kind: 'merge', atMs: visitKeyMs(a) },
    { kind: 'split', atMs: at },
  ]);
  return true;
}

/** The keys on the Sweep with a visit picked: S, M, [ and ]; true when the key was one of them (and acted). */
export function visitKey(x: InlSession, t: TFunc, m: LaneMeta, st: LaneSteps, i: number, e: { key: string; code: string; shiftKey: boolean }): boolean {
  const v = st.steps.visits[i];
  if (!v) return false;
  const k = e.key.toLowerCase();
  if (k === 's') splitVisit(x, t, m, st, i, visitKeyMs(v));
  else if (k === 'm') mergeVisit(x, t, m, st, i);
  else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
    const step = (v.endMs - v.startMs) * (e.shiftKey ? 0.5 : 0.1) * (e.code === 'BracketRight' ? 1 : -1);
    moveEdge(x, t, m, st, i, v.endMs + step);
  } else return false;
  return true;
}

/** The own-clock time of a reference time on the lane. */
export const laneOwn = (m: LaneMeta, tm: number): number => ownTime(tm, m.clock, m.first);

/**
 * BL254: the lanes with their value range (`lo`, `hi`) fitted to the readings in [from, to) when the view shows less
 * than the whole span; a lane with no reading there keeps the whole log's.
 */
export function fitLanes(lanes: LaneInput[], from: number, to: number, w: number): LaneInput[] {
  return lanes.map((l) => {
    const { min, max } = composeColumns(l.sources, from, to, w);
    let lo = Infinity;
    let hi = -Infinity;
    for (let c = 0; c < min.length; c++) {
      const a = min[c];
      if (a === a) {
        if (a < lo) lo = a;
        if (max[c] > hi) hi = max[c];
      }
    }
    return lo <= hi ? { ...l, lo, hi } : l;
  });
}
