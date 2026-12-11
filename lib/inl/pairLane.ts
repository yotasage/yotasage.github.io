/**
 * V2a (D34): the overview lane ids of a pair's sweep, `pair:diff:["<P id>","<N id>"]` and `pair:cm:[…]`, apart from
 * pairSweep.ts so the page can name the lanes without loading the pairs stage.
 */

export type PairLaneKind = 'diff' | 'cm';

/** The overview lane id of a pair's sweep. */
export function pairLaneId(kind: PairLaneKind, p: string, n: string): string {
  return `pair:${kind}:${JSON.stringify([p, n])}`;
}

/** The kind and the two log ids of a pair lane id, or null when `id` is not one. */
export function parsePairLaneId(id: string): { kind: PairLaneKind; p: string; n: string } | null {
  const m = /^pair:(diff|cm):([\s\S]*)$/.exec(id);
  if (!m) return null;
  try {
    const ids: unknown = JSON.parse(m[2]);
    if (Array.isArray(ids) && ids.length === 2 && typeof ids[0] === 'string' && typeof ids[1] === 'string') return { kind: m[1] as PairLaneKind, p: ids[0], n: ids[1] };
  } catch {
    // not JSON: not a pair lane
  }
  return null;
}
