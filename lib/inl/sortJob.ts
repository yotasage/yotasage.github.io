// K25b (BL248): a stable sort of indices by a numeric key as a sliced job (work.ts), for the stages that sorted a long
// list in one call (the levels stage's long visits by mean). Runs of `CHUNK` are sorted with Array.prototype.sort
// (stable), then merged bottom-up, the left run first on ties, with a yield every `CHUNK` items merged, so the order
// is exactly that of `idx.sort((a, b) => key(a) − key(b))` on finite keys: a stable sort's order is unique.
// Framework-free.
import { CHUNK, type Work } from './work';

/** Sorts `idx` in place by `key[idx[i]]` ascending, stable; the keys must be finite (no NaN). Yields its share done. */
export function* sortByKeyJob(idx: number[], key: ArrayLike<number>): Work<number[]> {
  const n = idx.length;
  if (n <= CHUNK) {
    idx.sort((a, b) => key[a] - key[b]);
    return idx;
  }
  const passes = Math.ceil(Math.log2(n / CHUNK)) + 1;
  for (let s = 0; s < n; s += CHUNK) {
    const run = idx.slice(s, Math.min(n, s + CHUNK)).sort((a, b) => key[a] - key[b]);
    for (let i = 0; i < run.length; i++) idx[s + i] = run[i];
    yield (s + CHUNK) / n / passes;
  }
  let src = idx;
  let dst = new Array<number>(n);
  let pass = 1;
  let work = 0;
  for (let w = CHUNK; w < n; w *= 2, pass++) {
    for (let lo = 0; lo < n; lo += 2 * w) {
      const mid = Math.min(n, lo + w);
      const hi = Math.min(n, lo + 2 * w);
      let i = lo;
      let j = mid;
      let k = lo;
      while (i < mid && j < hi) {
        // The right item goes first only when its key is strictly smaller (ties keep the left run's order).
        if (key[src[j]] < key[src[i]]) dst[k++] = src[j++];
        else dst[k++] = src[i++];
        if (++work >= CHUNK) {
          work = 0;
          yield (pass + k / n) / passes;
        }
      }
      while (i < mid) dst[k++] = src[i++];
      while (j < hi) dst[k++] = src[j++];
    }
    const t = src;
    src = dst;
    dst = t;
  }
  if (src !== idx) for (let i = 0; i < n; i++) idx[i] = src[i];
  return idx;
}
