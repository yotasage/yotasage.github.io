/**
 * W3 (D59): what the page's hand edits say about logs a `remove` grouping edit took out. The edit keeps everything (an
 * accepted pair, typed clocks, links, selections, visit edits, typed ADC tests, the headline's reference), so dropping
 * the remove (Undo) brings it all back; `withoutRemoved` is the view of the edit the page shows and analyses while the
 * remove holds. The removed log ids are the core's `LogsPayload.removed`. Page-free: types only from the page.
 */

import type { InlEditState } from '../../components/Inl/useInlSession';
import { FIRST_PAIR, isPairId, parsePairLaneId } from './pairLane';

/** The headline's source id of the shown pair's A − B (components/Inl/resultSources.ts `PAIR_SOURCE`). */
export const PAIR_SOURCE_ID = FIRST_PAIR;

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
 * clock of such a pair (`p|n` keys), the selections, visit edits, typed ADC tests, time corrections, own stage settings and links of a removed log, a link to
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
    return reference === l.reference && codeLog === l.codeLog && auxiliary === l.auxiliary ? l
      : { reference, codeLog, auxiliary, ...(codeLog && l.codeClock ? { codeClock: l.codeClock } : {}), ...(auxiliary && l.auxClock ? { auxClock: l.auxClock } : {}), ...(l.noRef ? { noRef: l.noRef } : {}) };
  });
  let head = edit.head;
  const ref = head?.reference;
  if (head && ref !== undefined) {
    const lane = parsePairLaneId(ref);
    // K24c (BL251): the reference's own pair, by its id.
    const pairGone = isPairId(ref) && !pairs.some((x) => (x.as ?? FIRST_PAIR) === ref);
    if (hit(ref) || (lane && (hit(lane.p) || hit(lane.n))) || pairGone) {
      const { reference: _drop, ...rest } = head;
      head = rest;
    }
  }
  const out: InlEditState = {
    ...edit, pairs, clocks, links, head,
    selections: keyed(edit.selections)!, visitEdits: keyed(edit.visitEdits)!, adc: keyed(edit.adc), times: keyed(edit.times), own: keyed(edit.own),
  };
  const same = (Object.keys(out) as Array<keyof InlEditState>).every((k) => out[k] === edit[k]);
  return same ? edit : out;
}
