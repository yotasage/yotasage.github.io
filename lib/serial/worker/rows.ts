// Rows in the store's layout (protocol.ts `Rows`): packed from the worker's LineStore for a batch or a `rows` reply,
// and appended or merged into the page mirror's per-block caches. Typed-array copies only; no strings.

import type { LineStore } from '../store';
import type { Rows } from './protocol';

const EMPTY = { u8: new Uint8Array(0), u16: new Uint16Array(0) };

/** Lines [from, to) of `store` as fresh arrays (each its own buffer, so they can be transferred). */
export function packRows(store: LineStore, from: number, to: number): Rows {
  from = Math.max(from, store.first);
  to = Math.min(to, store.end);
  const count = Math.max(0, to - from);
  let textLen = 0, runLen = 0, hasDev = false;
  for (let n = from; n < to; ) {
    const b = store.blockOf(n);
    const i0 = n - b.base, i1 = Math.min(b.count, to - b.base);
    textLen += b.start[i1] - b.start[i0];
    runLen += b.runFirst[i1] - b.runFirst[i0];
    if (b.dev) hasDev = true;
    n = b.base + i1;
  }
  const r: Rows = {
    base: from,
    count,
    text: new Uint8Array(textLen),
    start: new Uint32Array(count + 1),
    time: new Float64Array(count),
    span: new Float32Array(count),
    flags: new Uint16Array(count),
    runFirst: new Uint32Array(count + 1),
    runAt: new Uint16Array(runLen),
    runStyle: new Uint16Array(runLen),
    dev: hasDev ? new Float64Array(count) : null,
  };
  let k = 0, tx = 0, rx = 0;
  for (let n = from; n < to; ) {
    const b = store.blockOf(n);
    const i0 = n - b.base, i1 = Math.min(b.count, to - b.base), m = i1 - i0;
    const t0 = b.start[i0], r0 = b.runFirst[i0];
    r.text.set(b.text.subarray(t0, b.start[i1]), tx);
    r.runAt.set(b.runAt.subarray(r0, b.runFirst[i1]), rx);
    r.runStyle.set(b.runStyle.subarray(r0, b.runFirst[i1]), rx);
    const st = r.start, rf = r.runFirst, bs = b.start, br = b.runFirst, dt = tx - t0, dr = rx - r0;
    for (let i = 0; i < m; i++) {
      st[k + i] = bs[i0 + i] + dt;
      rf[k + i] = br[i0 + i] + dr;
    }
    r.time.set(b.time.subarray(i0, i1), k);
    r.span.set(b.span.subarray(i0, i1), k);
    r.flags.set(b.flags.subarray(i0, i1), k);
    if (r.dev) {
      if (b.dev) r.dev.set(b.dev.subarray(i0, i1), k);
      else r.dev.fill(NaN, k, k + m);
    }
    tx += b.start[i1] - t0;
    rx += b.runFirst[i1] - r0;
    k += m;
    n = b.base + i1;
  }
  r.start[count] = tx;
  r.runFirst[count] = rx;
  return r;
}

/** An empty growable Rows for a page cache (capacity `lines`, flags unused). */
export function emptyRows(base: number, lines: number, textCap = 0): Rows {
  return {
    base,
    count: 0,
    text: textCap ? new Uint8Array(textCap) : EMPTY.u8,
    start: new Uint32Array(lines + 1),
    time: new Float64Array(lines),
    span: new Float32Array(lines),
    flags: EMPTY.u16,
    runFirst: new Uint32Array(lines + 1),
    runAt: EMPTY.u16,
    runStyle: EMPTY.u16,
    dev: null,
  };
}

function grow8(a: Uint8Array, need: number): Uint8Array {
  if (need <= a.length) return a;
  const b = new Uint8Array(Math.max(need, a.length * 2, 1024));
  b.set(a);
  return b;
}

function grow16(a: Uint16Array, need: number): Uint16Array {
  if (need <= a.length) return a;
  const b = new Uint16Array(Math.max(need, a.length * 2, 64));
  b.set(a);
  return b;
}

/**
 * Appends lines [from, to) of `src` (line numbers) to `dst`, which must end at `from` (or be empty, then it starts
 * there). `dst` has room for its block's lines (emptyRows); its text and runs grow by doubling.
 */
export function appendRows(dst: Rows, src: Rows, from: number, to: number): void {
  if (to <= from) return;
  if (dst.count === 0) dst.base = from;
  else if (dst.base + dst.count !== from) throw new Error('appendRows: not contiguous');
  const i0 = from - src.base, i1 = to - src.base, m = i1 - i0, k = dst.count;
  const t0 = src.start[i0], t1 = src.start[i1], r0 = src.runFirst[i0], r1 = src.runFirst[i1];
  const tx = dst.start[k], rx = dst.runFirst[k];
  dst.text = grow8(dst.text, tx + t1 - t0);
  dst.text.set(src.text.subarray(t0, t1), tx);
  if (r1 > r0) {
    dst.runAt = grow16(dst.runAt, rx + r1 - r0);
    dst.runStyle = grow16(dst.runStyle, rx + r1 - r0);
    dst.runAt.set(src.runAt.subarray(r0, r1), rx);
    dst.runStyle.set(src.runStyle.subarray(r0, r1), rx);
  }
  const ds = dst.start, dr = dst.runFirst, ss = src.start, sr = src.runFirst, dt = tx - t0, dq = rx - r0;
  for (let i = 1; i <= m; i++) {
    ds[k + i] = ss[i0 + i] + dt;
    dr[k + i] = sr[i0 + i] + dq;
  }
  dst.time.set(src.time.subarray(i0, i1), k);
  dst.span.set(src.span.subarray(i0, i1), k);
  if (src.dev || dst.dev) {
    if (!dst.dev) {
      dst.dev = new Float64Array(dst.time.length);
      dst.dev.fill(NaN);
    }
    if (src.dev) dst.dev.set(src.dev.subarray(i0, i1), k);
    else dst.dev.fill(NaN, k, k + m);
  }
  dst.count = k + m;
}

/**
 * Puts lines [from, to) of `src` into the cache `old` (contiguous lines of one block, or null) and returns the cache
 * to keep: appended when they follow it, merged when they touch or overlap it (the new lines win), else only the new
 * lines (the newest range is kept). `lines` is the block's capacity.
 */
export function mergeRows(old: Rows | null, src: Rows, from: number, to: number, lines: number): Rows {
  if (!old || old.count === 0) {
    const d = emptyRows(from, lines, src.start[to - src.base] - src.start[from - src.base]);
    appendRows(d, src, from, to);
    return d;
  }
  const lo = old.base, hi = old.base + old.count;
  if (from === hi) {
    appendRows(old, src, from, to);
    return old;
  }
  if (from > hi || to < lo) return mergeRows(null, src, from, to, lines);
  const d = emptyRows(Math.min(lo, from), lines, old.start[old.count] - old.start[0] + src.start[to - src.base] - src.start[from - src.base]);
  if (lo < from) appendRows(d, old, lo, from);
  appendRows(d, src, from, to);
  if (hi > to) appendRows(d, old, to, hi);
  return d;
}

/** Bytes held by a cache entry's arrays. */
export function rowsMemory(r: Rows): number {
  return r.text.byteLength + r.start.byteLength + r.time.byteLength + r.span.byteLength + r.runFirst.byteLength
    + r.runAt.byteLength + r.runStyle.byteLength + (r.dev ? r.dev.byteLength : 0);
}
