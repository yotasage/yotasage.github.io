/**
 * Exports as resumable jobs (E2d): a writer is a generator that does a bounded piece of work per `next()` and yields
 * between pieces, so the data worker's `JobQueue` (worker/jobs.ts) serves frames and hover between them, as it does
 * for the analyses (P3b4). A step may also yield a promise (pdf-lib's load and save, a canvas's PNG encoding): the
 * queue parks the job until it settles. The synchronous exporters run the same generators to the end (`runSteps`).
 * Here too the largest single steps of an export, split: deflate (`zlibSteps`), the eye raster's PNG
 * (`encodePngSteps`) and its base64 (`base64Steps`).
 */

import { Zlib } from 'fflate';
import { base64 } from '../../emsim/figure/png';

/** A resumable computation: `yield` between pieces of work (or yield a promise to wait for it), the result at the end. */
export type Steps<T> = Generator<void | PromiseLike<unknown>, T, void>;

/** Runs `g` to the end at once (it must never wait). */
export function runSteps<T>(g: Steps<T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
    if (s.value) throw new Error('This export waits for the browser and runs only as an async job.');
  }
}

/** Runs `g` to the end, awaiting the promises it yields. */
export async function runStepsAsync<T>(g: Steps<T>): Promise<T> {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
    if (s.value) await s.value;
  }
}

/** The value of `p` inside a job: the job is parked until `p` settles; a rejection is thrown where it is awaited. */
export function* awaitStep<T>(p: PromiseLike<T>): Steps<T> {
  let out: { ok: true; v: T } | { ok: false; e: unknown } | null = null;
  const settled = Promise.resolve(p).then(
    (v) => {
      out = { ok: true, v };
    },
    (e: unknown) => {
      out = { ok: false, e };
    }
  );
  while (out === null) yield settled;
  const o = out as { ok: boolean; v?: T; e?: unknown };
  if (!o.ok) throw o.e;
  return o.v as T;
}

/** Bytes of input per deflate step (about 1 ms at level 6). */
const DEFLATE_CHUNK = 1 << 16;

/** `zlibSync(data, { level: 6 })` as steps: the same zlib stream format, fed in chunks. */
export function* zlibSteps(data: Uint8Array): Steps<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const z = new Zlib({ level: 6 }, (chunk) => {
    parts.push(chunk);
    size += chunk.length;
  });
  if (data.length === 0) z.push(data, true);
  for (let s = 0; s < data.length; s += DEFLATE_CHUNK) {
    const e = Math.min(data.length, s + DEFLATE_CHUNK);
    z.push(data.subarray(s, e), e === data.length);
    if (e < data.length) yield;
  }
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array, from: number, to: number): number {
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Pixels per step of a row copy (RGBA to filtered rows, or to the PDF's RGB and alpha planes). */
export const PIXEL_CHUNK = 1 << 17;

/** `encodePng(rgba, w, h)` (lib/emsim/figure/png.ts: RGBA, filter 0) as steps: rows copied and deflated in chunks. */
export function* encodePngSteps(rgba: ArrayLike<number>, w: number, h: number): Steps<Uint8Array> {
  const stride = 1 + w * 4;
  const raw = new Uint8Array(h * stride);
  const rows = Math.max(1, Math.floor(PIXEL_CHUNK / Math.max(1, w)));
  for (let y0 = 0; y0 < h; y0 += rows) {
    const y1 = Math.min(h, y0 + rows);
    for (let y = y0; y < y1; y++) {
      let o = y * stride;
      raw[o++] = 0;
      const i0 = y * w * 4;
      for (let i = i0, e = i0 + w * 4; i < e; i++) raw[o++] = rgba[i];
    }
    if (y1 < h) yield;
  }
  const idat = yield* zlibSteps(raw);
  const ihdr = new Uint8Array([w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255, h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255, 8, 6, 0, 0, 0]);
  const chunks: [string, Uint8Array][] = [
    ['IHDR', ihdr],
    ['IDAT', idat],
    ['IEND', new Uint8Array(0)],
  ];
  const out = new Uint8Array(8 + chunks.reduce((n, [, d]) => n + 12 + d.length, 0));
  out.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  let p = 8;
  for (const [name, d] of chunks) {
    const n = d.length;
    out[p] = n >>> 24;
    out[p + 1] = (n >>> 16) & 255;
    out[p + 2] = (n >>> 8) & 255;
    out[p + 3] = n & 255;
    for (let k = 0; k < 4; k++) out[p + 4 + k] = name.charCodeAt(k);
    out.set(d, p + 8);
    const c = crc32(out, p + 4, p + 8 + n);
    out[p + 8 + n] = c >>> 24;
    out[p + 9 + n] = (c >>> 16) & 255;
    out[p + 10 + n] = (c >>> 8) & 255;
    out[p + 11 + n] = c & 255;
    p += 12 + n;
    if (n > DEFLATE_CHUNK) yield;
  }
  return out;
}

/** `base64(b)` as steps (pieces of a multiple of 3 bytes encode to the same text). */
export function* base64Steps(b: Uint8Array): Steps<string> {
  const piece = 3 * (1 << 15);
  if (b.length <= piece) return base64(b);
  const parts: string[] = [];
  for (let s = 0; s < b.length; s += piece) {
    parts.push(base64(b.subarray(s, Math.min(b.length, s + piece))));
    yield;
  }
  return parts.join('');
}
