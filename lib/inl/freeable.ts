/**
 * BL463: which removed files' readings can be freed (`close` in the core) while the undo history goes on. A remove is a
 * candidate once it is in every state the history reaches (K10). Freeing a part changes what the automatic grouping
 * sees, and logs are named and numbered from it ("A", "A (2)"), so a join, split, move, range or typed setting that
 * names a log could then name another. K27a: instead of keeping every removed file held as soon as a join, split or
 * move is within reach, each reachable state is grouped here with and without the parts, by the core's own grouping
 * (`groupHeld`, on the parts' names and times alone); they are freed when every state gives the same logs with the same
 * ids and parts. What does not pass stays held until its state leaves the history, or Close all.
 * Loaded by useInlSession.ts when the history is full.
 */

import type { InlEditState } from '../../components/Inl/useInlSession';
import { groupHeld } from './logs';
import { withoutRemoved } from './removed';
import type { Part } from './types';
import type { InlClient } from './worker/client';
import type { GroupEdit, LogsPayload, PartInfo } from './worker/protocol';

/** What the grouping reads of a part. */
export type HeldPart = Pick<PartInfo, 'id' | 'fileName' | 'stem' | 'index' | 'channel' | 'unit' | 'startMs' | 'endMs'>;

const key = (parts: readonly string[]) => [...parts].sort().join('\u0000');

function grouped(parts: readonly HeldPart[], edits: readonly GroupEdit[]): ReturnType<typeof groupHeld> {
  const ps = parts as readonly Part[];
  return groupHeld(ps, edits, new Map(ps.map((p) => [p.id, p])));
}

/** The edits without the removes of only closed parts, and the others' lists without those parts. */
function trimmed(edits: readonly GroupEdit[], closed: ReadonlySet<string>): GroupEdit[] {
  return edits.flatMap((e): GroupEdit[] => {
    if (e.kind !== 'remove') return [e];
    if (e.parts.every((p) => closed.has(p))) return [];
    return e.open?.some((p) => closed.has(p)) ? [{ ...e, open: e.open.filter((p) => !closed.has(p)) }] : [e];
  });
}

/** The removes in every state (the parts of each). */
function commonRemoves(lists: ReadonlyArray<readonly GroupEdit[]>): string[][] {
  let common: Map<string, string[]> | null = null;
  for (const edits of lists) {
    const here = new Map<string, string[]>();
    for (const e of edits) if (e.kind === 'remove') here.set(key(e.parts), e.parts);
    if (!common) common = here;
    else for (const k of [...common.keys()]) if (!here.has(k)) common.delete(k);
    if (!common.size) return [];
  }
  return [...(common?.values() ?? [])];
}

/** Whether every list of edits gives the same logs (ids, names, parts) without the parts `closed`. */
function sameWithout(lists: ReadonlyArray<readonly GroupEdit[]>, parts: readonly HeldPart[], closed: ReadonlySet<string>): boolean {
  const left = parts.filter((p) => !closed.has(p.id));
  const text = (r: ReturnType<typeof groupHeld>) => JSON.stringify(r.logs.map((l) => [l.id, l.name, l.parts]));
  return lists.every((edits) => text(grouped(parts, edits)) === text(grouped(left, trimmed(edits, closed))));
}

/**
 * The held parts that can be closed: of the removes in every state (`states`: the undo and redo entries' and the edit
 * itself), all of them, else as many as pass one after the other.
 */
export function freeableParts(states: readonly InlEditState[], parts: readonly HeldPart[]): string[] {
  const lists = [...new Map(states.map((s) => [JSON.stringify(s.edits), s.edits])).values()];
  const held = new Set(parts.map((p) => p.id));
  const common = commonRemoves(lists).filter((r) => r.every((p) => held.has(p)));
  if (!common.length) return [];
  const all = new Set(common.flat());
  if (common.length > 1 && sameWithout(lists, parts, all)) return [...all];
  let closed = new Set<string>();
  for (const r of common) {
    const next = new Set([...closed, ...r]);
    if (sameWithout(lists, parts, next)) closed = next;
  }
  return [...closed];
}

/**
 * `edit` once the parts `closed` of `parts` (those held before) are freed: the removes of only those parts gone, the
 * others' `open` lists without them, a join, split or move that named only freed logs or parts left out (it changes
 * nothing then), and what named a log the freed removes took out whole left out as `withoutRemoved` does, so a log
 * opened later under such an id starts afresh. The same object when nothing changes.
 */
export function dropClosed(edit: InlEditState, closed: ReadonlySet<string>, parts: readonly HeldPart[]): InlEditState {
  const before = grouped(parts, edit.edits);
  const after = grouped(parts.filter((p) => !closed.has(p.id)), trimmed(edit.edits, closed));
  const still = new Set([...after.removed, ...after.logs.map((l) => l.id)]);
  const base = withoutRemoved(edit, before.removed.filter((id) => !still.has(id)));
  return JSON.stringify(after.kept) === JSON.stringify(edit.edits) ? base : { ...base, edits: after.kept };
}

/** Frees what can be freed in the core: the logs then, and what takes the freed parts out of an edit and of the undo
 *  entries. Null when nothing can go. */
export async function free(states: readonly InlEditState[], held: readonly HeldPart[], client: InlClient) {
  const parts = freeableParts(states, held);
  if (!parts.length) return null;
  const logs: LogsPayload = await client.close(parts).result;
  const closed = new Set(parts);
  const drop = (e: InlEditState) => dropClosed(e, closed, held);
  return { logs, drop, dropAll: <E extends { state: InlEditState }>(entries: E[]): E[] => entries.map((e) => ({ ...e, state: drop(e.state) })) };
}
