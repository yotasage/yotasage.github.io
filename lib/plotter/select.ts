/**
 * Order statistics without a full sort (P1b, B-LONG): Hoare quickselect on a typed array, in place. The k-th value
 * is the one the typed sort would put at index k (only -0 and 0 may trade places, which print the same), in about
 * 2–3 passes over the data instead of a sort's n log n: the median and percentiles of 10M samples in about a tenth of
 * the sort's time. Statistics, waveform measurements and the matrix use it.
 */

/**
 * Moves the k-th smallest of `a[lo..hi]` to `a[k]`, with nothing larger before it and nothing smaller after, and
 * returns it. Median-of-three pivots; a range that does not shrink fast enough (an adversarial order) or is short is
 * finished with the typed sort, so the worst case stays n log n. `a` holds no NaN.
 */
export function selectKth(a: Float64Array, k: number, lo = 0, hi = a.length - 1): number {
  let budget = 2 * Math.ceil(Math.log2(hi - lo + 2)) + 8;
  while (hi > lo) {
    if (hi - lo < 24 || budget-- <= 0) {
      a.subarray(lo, hi + 1).sort();
      return a[k];
    }
    const x = a[lo];
    const y = a[(lo + hi) >>> 1];
    const z = a[hi];
    const pivot = x < y ? (y < z ? y : x < z ? z : x) : x < z ? x : y < z ? z : y;
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i++;
      while (a[j] > pivot) j--;
      if (i <= j) {
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
      }
    }
    // a[lo..j] <= pivot <= a[i..hi], and anything between j and i equals the pivot.
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return a[k];
  }
  return a[k];
}

/**
 * The values at the given sorted-order indices of `a` (reordered in place), as `sorted[idx]` would give them:
 * the indices are selected in ascending order, each in the range the previous one left above it.
 */
export function orderStatistics(a: Float64Array, indices: number[]): Map<number, number> {
  const out = new Map<number, number>();
  const ks = [...new Set(indices)].filter((k) => k >= 0 && k < a.length).sort((p, q) => p - q);
  let lo = 0;
  for (const k of ks) {
    out.set(k, selectKth(a, k, lo, a.length - 1));
    lo = k + 1;
  }
  return out;
}

/** Linear-interpolated quantiles at `ps` (each 0..1) of `a`, as `quantile(sorted, p)` gives them; reorders `a`. */
export function quantiles(a: Float64Array, ps: number[]): number[] {
  if (a.length === 0) return ps.map(() => Number.NaN);
  const idx: number[] = [];
  for (const p of ps) {
    const at = p * (a.length - 1);
    idx.push(Math.floor(at), Math.ceil(at));
  }
  const v = orderStatistics(a, idx);
  return ps.map((p) => {
    const at = p * (a.length - 1);
    const lo = Math.floor(at);
    const hi = Math.ceil(at);
    const vl = v.get(lo) as number;
    if (lo === hi) return vl;
    const frac = at - lo;
    return vl * (1 - frac) + (v.get(hi) as number) * frac;
  });
}
