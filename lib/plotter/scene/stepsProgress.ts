/**
 * O3b: an export's share done (the owner, 2026-12-07: every wait says how far it is and about how long is left). The
 * writers of E2d yield once per display-list item (a clip group once after its items); `itemsCounted` counts those
 * steps against the list's items and reports them as a part of the job's share with the count ("page items 1 200 of
 * 4 800"), through `reportProgress` (worker/sliced.ts), which does nothing outside the data core's `JobQueue`.
 */

import { reportProgress } from '../worker/sliced';
import type { DisplayItem } from './list';
import type { Steps } from './steps';

/** The items of a display list, a clip group and each of its items counted (a writer's steps, but an image's pieces). */
export function countItems(items: readonly DisplayItem[]): number {
  let n = 0;
  for (const it of items) n += it.k === 'clip' ? 1 + countItems(it.items) : 1;
  return n;
}

/**
 * Runs `g` (a writer that yields once per item) as the part [from, to] of the job's share, its items counted; steps
 * past `total` (an image's pieces, a deflate after the items) keep the share at `to`. A promise yielded passes through.
 */
export function* itemsCounted<T>(g: Steps<T>, total: number, from: number, to: number): Steps<T> {
  const of = Math.max(1, total);
  let i = 0;
  for (;;) {
    const s = g.next();
    if (s.done) {
      reportProgress(to, { n: of, of, unit: 'items' });
      return s.value;
    }
    if (!s.value && i < of) {
      i++;
      reportProgress(from + ((to - from) * i) / of, { n: i, of, unit: 'items' });
    }
    yield s.value as void | PromiseLike<unknown>;
  }
}
