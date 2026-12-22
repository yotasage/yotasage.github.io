/**
 * W3 (D59): what the page's hand edits say about logs a `remove` grouping edit took out. The edit keeps everything (an
 * accepted pair, typed clocks, links, selections, visit edits, typed ADC tests, the headline's reference), so dropping
 * the remove (Undo) brings it all back; `withoutRemoved` is the view of the edit the page shows and analyses while the
 * remove holds. The removed log ids are the core's `LogsPayload.removed`. Page-free: types only from the page.
 */

import type { InlEditState } from '../../components/Inl/useInlSession';
import type { GroupEdit } from './worker/protocol';
import { parsePairLaneId } from './pairLane';

/** The headline's source id of the shown pair's A − B (components/Inl/resultSources.ts `PAIR_SOURCE`). */
export const PAIR_SOURCE_ID = 'pair';

/** The record without the entries `keep` turns to null (the same object when it drops nothing). */
function pick<T>(r: Record<string, T> | undefined, keep: (k: string, v: T) => T | null): Record<string, T> | undefined {
  if (!r) return r;
  let out: Record<string, T> | null = null;
  for (const [k, v] of Object.entries(r)) {
    const w = keep(k, v);
    if (w === v) continue;
    out ??= { ...r };
    if (w === null) delete out[k];
    else out[k] = w;
  }
  return out ?? r;
}

/**
 * The edit as shown and analysed while the logs `removed` are taken out: an accepted pair with a removed side, the typed
 * clock of such a pair (`p|n` keys), the selections, visit edits, typed ADC tests, time corrections and links of a removed log, a link to
 * a removed log (that field set to null) and a headline reference naming one (the log itself, a pair lane of it, or the
 * pair's A − B when an accepted pair loses a side or the pair shown is only the suggestion, which a remove can change)
 * are left out. Names, colours, stages, looks and dismissed pairs stay. With nothing removed, or nothing naming a
 * removed log, it returns `edit` itself, so the page's memos and the analysis keys do not change.
 */
export function withoutRemoved(edit: InlEditState, removed: Iterable<string>): InlEditState {
  const gone = new Set(removed);
  if (!gone.size) return edit;
  const hit = (id: string) => gone.has(id);
  const keyed = <T>(r: Record<string, T> | undefined) => pick(r, (k, v) => (hit(k) ? null : v));
  const pairs = edit.pairs.some((x) => hit(x.p) || hit(x.n)) ? edit.pairs.filter((x) => !hit(x.p) && !hit(x.n)) : edit.pairs;
  const clocks = pick(edit.clocks, (k, v) => ([...gone].some((g) => k.startsWith(`${g}|`) || k.endsWith(`|${g}`)) ? null : v))!;
  const links = pick(edit.links, (k, l) => {
    if (hit(k)) return null;
    const reference = l.reference && hit(l.reference.log) ? null : l.reference;
    const codeLog = l.codeLog && hit(l.codeLog) ? null : l.codeLog;
    const auxiliary = l.auxiliary && hit(l.auxiliary) ? null : l.auxiliary;
    return reference === l.reference && codeLog === l.codeLog && auxiliary === l.auxiliary ? l : { reference, codeLog, auxiliary };
  });
  let head = edit.head;
  const ref = head?.reference;
  if (head && ref !== undefined) {
    const lane = parsePairLaneId(ref);
    const pairGone = ref === PAIR_SOURCE_ID && (pairs !== edit.pairs || edit.pairs.length === 0);
    if (hit(ref) || (lane && (hit(lane.p) || hit(lane.n))) || pairGone) {
      const { reference: _drop, ...rest } = head;
      head = rest;
    }
  }
  const out: InlEditState = {
    ...edit, pairs, clocks, links, head,
    selections: keyed(edit.selections)!, visitEdits: keyed(edit.visitEdits)!, adc: keyed(edit.adc), times: keyed(edit.times),
  };
  const same = (Object.keys(out) as Array<keyof InlEditState>).every((k) => out[k] === edit[k]);
  return same ? edit : out;
}

/**
 * K10 (BL463): the parts of the removes no undo step can take back, to be closed in the core (`close`): a remove in
 * every state the undo history can reach (`states`: the undo and redo entries' states and the edit itself). None while
 * any of those states holds a join, split or move: such an edit names parts or logs by id, and closing parts could make
 * it name what is no longer open (the core then refuses the whole list), so those removes stay held until Close all.
 */
export function finalRemoves(states: readonly InlEditState[]): string[] {
  if (!states.length || states.some((s) => s.edits.some((e) => e.kind !== 'remove'))) return [];
  const key = (parts: readonly string[]) => [...parts].sort().join('\u0000');
  const removesOf = (s: InlEditState): Map<string, readonly string[]> => {
    const m = new Map<string, readonly string[]>();
    for (const e of s.edits) if (e.kind === 'remove') m.set(key(e.parts), e.parts);
    return m;
  };
  const common = removesOf(states[0]);
  for (const s of states.slice(1)) {
    const here = removesOf(s);
    for (const k of [...common.keys()]) if (!here.has(k)) common.delete(k);
    if (!common.size) return [];
  }
  return [...common.values()].flat();
}

/**
 * K10 (BL463): `edit` once the parts `closed` are freed in the core: the removes of only those parts dropped, the other
 * removes' `open` lists without them, and what named the logs `gone` (those removes took out whole) left out as
 * `withoutRemoved` does, so a log opened later under such an id starts afresh. The same object when nothing changes.
 */
export function dropClosed(edit: InlEditState, closed: ReadonlySet<string>, gone: Iterable<string>): InlEditState {
  const base = withoutRemoved(edit, gone);
  let changed = false;
  const edits = base.edits.flatMap((e): GroupEdit[] => {
    if (e.kind !== 'remove') return [e];
    if (e.parts.every((p) => closed.has(p))) {
      changed = true;
      return [];
    }
    if (!e.open?.some((p) => closed.has(p))) return [e];
    changed = true;
    return [{ ...e, open: e.open.filter((p) => !closed.has(p)) }];
  });
  return changed ? { ...base, edits } : base;
}
