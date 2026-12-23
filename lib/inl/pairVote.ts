// The clock fit's vote (D19; research-steps.md §9 step 1; moved out of pairs.ts in K1, BL243): every difference between
// a sample of the reference log's edges and all of the other log's edges, counted by reading-interval bin and sign
// relation, and the best few peaks (a bin with its better neighbour, as a true offset straddles two bins). The counts
// are kept in a typed array over a window of keys at a time (never a Map), so the vote is linear in the other log's
// edges (rows × edges comparisons, rows ≤ `maxVoteEdges`) and its memory bounded however far apart the logs' times lie.
// Ties rank as the first-seen order of the earlier Map (row, then the other log's edge), so the peaks are those of before.
// A sliced job (BL514): yields after every `VOTE_SLICE` comparisons and `KEY_SLICE` keys ranked. Also the edge lists,
// the one-to-one matching of edges and the refinement of a peak, which the fit and the repeat checks share.
// Framework-free.
import type { ClockCandidate } from './pairTypes';
import { median } from './robust';
import type { StepsResult } from './types';

/** Two matched steps agree in size when their sizes (relative to each log's median step) differ by at most this share. */
const SIZE_AGREEMENT = 0.15;

/** A list of edges in time order, each step signed and relative to the log's median |step|. */
export interface EdgeList {
  t: Float64Array;
  s: Float64Array;
}

/** The observed (not placed) edges in time order, steps relative to the median step. */
export function edgeList(steps: StepsResult): EdgeList {
  const es = steps.edges.filter((e) => !e.placed && Number.isFinite(e.tMs) && Number.isFinite(e.stepV) && e.stepV !== 0).sort((a, b) => a.tMs - b.tMs);
  const t = new Float64Array(es.length);
  const s = new Float64Array(es.length);
  const mag = new Float64Array(es.length);
  es.forEach((e, i) => {
    t[i] = e.tMs;
    s[i] = e.stepV;
    mag[i] = Math.abs(e.stepV);
  });
  const m = es.length ? median(mag, es.length) : 1;
  for (let i = 0; i < s.length; i++) s[i] /= m || 1;
  return { t, s };
}

export interface Matches {
  ia: Int32Array;
  ib: Int32Array;
  m: number;
}

/** Each edge of `a` matched to the nearest edge of `b` near `a + d` (within `tol`), one to one (the closer one wins). */
export function matchEdges(a: EdgeList, b: EdgeList, d: number, tol: number): Matches {
  const ia = new Int32Array(a.t.length);
  const ib = new Int32Array(a.t.length);
  let m = 0;
  let j = 0;
  const nb = b.t.length;
  for (let i = 0; i < a.t.length; i++) {
    const target = a.t[i] + d;
    while (j + 1 < nb && b.t[j + 1] <= target) j++;
    let k = j;
    if (j + 1 < nb && Math.abs(b.t[j + 1] - target) < Math.abs(b.t[j] - target)) k = j + 1;
    if (!nb || !(Math.abs(b.t[k] - target) <= tol)) continue;
    if (m > 0 && ib[m - 1] === k) {
      if (Math.abs(b.t[k] - target) < Math.abs(b.t[k] - (a.t[ia[m - 1]] + d))) ia[m - 1] = i;
      continue;
    }
    ia[m] = i;
    ib[m] = k;
    m++;
  }
  return { ia, ib, m };
}

export function medianDiff(a: EdgeList, b: EdgeList, mt: Matches): number {
  const y = new Float64Array(mt.m);
  for (let q = 0; q < mt.m; q++) y[q] = b.t[mt.ib[q]] - a.t[mt.ia[q]];
  return median(y, mt.m);
}

/** A vote peak refined: matched twice (around the bin, then around the median difference), scored by agreeing edges. */
export function refine(a: EdgeList, b: EdgeList, d0: number, votes: number, tol: number, iv: number): { cand: ClockCandidate; mt: Matches } {
  let mt = matchEdges(a, b, d0, tol);
  let d = mt.m ? medianDiff(a, b, mt) : d0;
  mt = matchEdges(a, b, d, tol);
  if (mt.m) d = medianDiff(a, b, mt);
  let same = 0;
  for (let q = 0; q < mt.m; q++) if (Math.sign(a.s[mt.ia[q]]) === Math.sign(b.s[mt.ib[q]])) same++;
  const relation: 'same' | 'opposite' = same * 2 >= mt.m ? 'same' : 'opposite';
  let agree = 0;
  let ss = 0;
  for (let q = 0; q < mt.m; q++) {
    const sa = a.s[mt.ia[q]];
    const sb = b.s[mt.ib[q]];
    const isSame = Math.sign(sa) === Math.sign(sb);
    const ra = Math.abs(sa);
    const rb = Math.abs(sb);
    if (isSame === (relation === 'same') && Math.abs(ra - rb) <= SIZE_AGREEMENT * Math.max(ra, rb)) agree++;
    const e = (b.t[mt.ib[q]] - a.t[mt.ia[q]] - d) / iv;
    ss += e * e;
  }
  return { cand: { aheadMs: d, votes, matched: mt.m, agree, relation, rmsReadings: mt.m ? Math.sqrt(ss / mt.m) : NaN }, mt };
}

/** One vote peak: the merged count (the bin and its better neighbour), the bin and the sign relation (0 same, 1 opposite). */
export interface VotePeak {
  merged: number;
  bin: number;
  rel: number;
}

export interface VoteResult {
  /** The best `candidates` peaks, distinct (not within one bin of a better one of the same relation). */
  picked: VotePeak[];
  /** The best peak's merged count and the best outside it. */
  peak: number;
  next: number;
  /** Keys with votes (bin × relation). */
  keys: number;
  /** The merged count at a bin and relation, counted again from the edges (any bin, after the windows are gone). */
  votesAt(bin: number, rel: number): number;
}

/** Comparisons between two yields (13–25 ms on A3/B3) and keys ranked between two yields (about 16 ms). */
export const VOTE_SLICE = 1 << 21;
export const KEY_SLICE = 1 << 20;
/** Keys scanned, empty or not, between two yields (K25b). */
export const SCAN_SLICE = 1 << 20;
/** Keys counted at a time (two per bin): 2²² (16 MB of counts, 32 MB of first-seen order) covers 4.8 days of two logs at
 *  200 ms in one window (A3/B3 need 2.6 M keys); farther apart, the same counts window by window. */
export const VOTE_WINDOW = 1 << 22;
/** The work of ranking one key, in comparisons (for the share done). */
export const KEY_WORK = 2;

/** The reference edges the vote samples: `maxVoteEdges` evenly spread. */
export function voteRows(n: number, maxVoteEdges: number): Int32Array {
  const stride = Math.max(1, n / maxVoteEdges);
  let rows = 0;
  for (let q = 0; q < n; q += stride) rows++;
  const out = new Int32Array(rows);
  rows = 0;
  for (let q = 0; q < n; q += stride) out[rows++] = Math.floor(q);
  return out;
}

/** First index of `t` with t[i] ≥ x. */
export function lowerBound(t: Float64Array, x: number): number {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (t[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The vote of `b` against the rows of `a` (`voteRows`), in bins of `iv` ms: key = ⌊(t_b − t_a)/iv⌋ × 2 + (signs differ).
 * `at.rows` counts the rows done (of the first window), `at.work` the comparisons and `KEY_WORK` per key ranked.
 */
export function* voteJob(a: EdgeList, b: EdgeList, rows: Int32Array, iv: number, candidates: number, at: { rows: number; work: number }, window = VOTE_WINDOW): Generator<void, VoteResult, void> {
  const nb = b.t.length;
  const bt = b.t;
  const bs = b.s;
  const na = a.t.length;
  const K = candidates * 3;
  const top: Array<VotePeak & { first: number; key: number }> = [];
  // The whole key range; each window counts its keys and one bin either side (the neighbours of its edge bins).
  const lo = Math.floor((bt[0] - a.t[na - 1]) / iv) * 2;
  const hi = Math.floor((bt[nb - 1] - a.t[0]) / iv) * 2 + 2;
  const W = Math.max(2, Math.min(window, hi - lo)) & ~1;
  const size = W + 4;
  const cnt = new Uint32Array(size);
  const first = new Float64Array(size);
  const whole = W >= hi - lo;
  let keys = 0;
  let since = 0;
  let sinceKeys = 0;
  // K25b (BL248): the empty keys scanned count too, a yield every `SCAN_SLICE` (a window of 2²² keys took 20–40 ms).
  let scanned = 0;
  for (let k0 = lo; k0 < hi; k0 += W) {
    if (k0 > lo) cnt.fill(0);
    const base = k0 - 2;
    const kEnd = k0 + W + 2;
    const tLo = (k0 / 2 - 2) * iv;
    const tHi = ((k0 + W) / 2 + 2) * iv;
    for (let r = 0; r < rows.length; r++) {
      const ta = a.t[rows[r]];
      const sa = a.s[rows[r]] > 0;
      const jFrom = k0 === lo ? 0 : lowerBound(bt, ta + tLo);
      const jTo = k0 + W >= hi ? nb : lowerBound(bt, ta + tHi);
      const seq0 = r * nb;
      for (let j0 = jFrom; j0 < jTo;) {
        const j1 = Math.min(jTo, j0 + VOTE_SLICE - since);
        if (whole) {
          // One window holds every key: no range test in the loop (the vote's hot path, as before K1).
          for (let j = j0; j < j1; j++) {
            const slot = Math.floor((bt[j] - ta) / iv) * 2 + ((bs[j] > 0) === sa ? 0 : 1) - base;
            if (cnt[slot]++ === 0) first[slot] = seq0 + j;
          }
        } else {
          for (let j = j0; j < j1; j++) {
            const key = Math.floor((bt[j] - ta) / iv) * 2 + ((bs[j] > 0) === sa ? 0 : 1);
            if (key < base || key >= kEnd) continue;
            if (cnt[key - base]++ === 0) first[key - base] = seq0 + j;
          }
        }
        since += j1 - j0;
        at.work += j1 - j0;
        j0 = j1;
        if (since >= VOTE_SLICE) {
          since = 0;
          yield;
        }
      }
      if (k0 === lo) at.rows++;
    }
    // Rank the window's own keys: merged count, then first seen.
    const c = (key: number) => cnt[key - base];
    for (let key = k0; key < k0 + W && key < hi; key++) {
      if (++scanned >= SCAN_SLICE) {
        scanned = 0;
        yield;
      }
      const v = cnt[key - base];
      if (v === 0) continue;
      keys++;
      at.work += KEY_WORK;
      if (++sinceKeys >= KEY_SLICE) {
        sinceKeys = 0;
        yield;
      }
      const rel = ((key % 2) + 2) % 2;
      const bin = (key - rel) / 2;
      const merged = v + Math.max(c((bin - 1) * 2 + rel), c((bin + 1) * 2 + rel));
      const f = first[key - base];
      if (top.length === K && (merged < top[K - 1].merged || (merged === top[K - 1].merged && f > top[K - 1].first))) continue;
      let pos = top.length;
      while (pos > 0 && (top[pos - 1].merged < merged || (top[pos - 1].merged === merged && top[pos - 1].first > f))) pos--;
      top.splice(pos, 0, { merged, bin, rel, first: f, key });
      if (top.length > K) top.pop();
    }
  }
  const picked: VotePeak[] = [];
  for (const e of top) {
    if (picked.length >= candidates) break;
    if (picked.some((p) => p.rel === e.rel && Math.abs(p.bin - e.bin) <= 1)) continue;
    picked.push({ merged: e.merged, bin: e.bin, rel: e.rel });
  }
  const votesAt = (bin: number, rel: number): number => {
    const n = [0, 0, 0];
    for (let r = 0; r < rows.length; r++) {
      const ta = a.t[rows[r]];
      const sa = a.s[rows[r]] > 0;
      for (let j = lowerBound(bt, ta + (bin - 2) * iv); j < nb && bt[j] < ta + (bin + 3) * iv; j++) {
        const d = Math.floor((bt[j] - ta) / iv) - bin;
        if (d >= -1 && d <= 1 && ((bs[j] > 0) === sa ? 0 : 1) === rel) n[d + 1]++;
      }
    }
    return n[1] + Math.max(n[0], n[2]);
  };
  return {
    picked,
    peak: picked.length ? picked[0].merged : 0,
    next: top.find((e) => picked.length && Math.abs(e.bin - picked[0].bin) > 1)?.merged ?? 0,
    keys,
    votesAt,
  };
}
