/**
 * K24c (BL251): the ids of accepted pairs, and the changes of their list. The first pair is the source `pair`, as when
 * there was one; a pair accepted beside it gets an id of its own from its logs' names (`pair:<key>:<key>`), kept with it
 * (`as`) while it is swapped, renamed or left alone, so nothing kept by a source (notes, a figure, the headline's
 * reference) ever names another pair. Loaded with the log cards and the session module, not with the page.
 */
import { FIRST_PAIR } from './pairLane';
import { logKey } from './plot/plotForms';

export interface PairEdit {
  p: string;
  n: string;
  /** The pair's own source id; absent: `pair`. */
  as?: string;
}

/** As many pairs as a session file holds. */
export const MAX_PAIRS = 8;

export const pairIdOf = (q: PairEdit): string => q.as ?? FIRST_PAIR;

/** The source id of a pair accepted beside another. */
export const furtherPairId = (p: string, n: string): string => `pair:${logKey(p)}:${logKey(n)}`;

/** The list with P and N as a pair: a pair either log was in goes, and the first free id is given. */
export function withPair(pairs: readonly PairEdit[], p: string, n: string): PairEdit[] {
  const rest = pairs.filter((q) => ![q.p, q.n].some((id) => id === p || id === n)).slice(0, MAX_PAIRS - 1);
  const used = new Set(rest.map(pairIdOf));
  if (!used.has(FIRST_PAIR)) return [...rest, { p, n }];
  let as = furtherPairId(p, n);
  if (used.has(as)) as = furtherPairId(n, p);
  return [...rest, { p, n, as }];
}

/** The list as read from a file: every pair but one with an id of its own (older files have none). */
export function namedPairs(pairs: readonly PairEdit[]): PairEdit[] {
  const used = new Set<string>();
  return pairs.flatMap((q) => {
    const as = used.has(pairIdOf(q)) ? furtherPairId(q.p, q.n) : q.as;
    const next: PairEdit = { p: q.p, n: q.n, ...(as ? { as } : {}) };
    if (used.has(pairIdOf(next))) return [];
    used.add(pairIdOf(next));
    return [next];
  });
}
