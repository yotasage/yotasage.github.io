/**
 * K12 (BL281): an incremental SHA-256 (FIPS 180-4) of our own, for files over the size Web Crypto is given whole
 * (core.ts `HASH_MAX_BYTES`, 512 MiB: `subtle.digest` takes one buffer, so the whole file would be held once more).
 * `Sha256` takes bytes in pieces of any size; `StreamHash` is fed by the reader's own reads (`tap`, the chunks a
 * format reads in order) and reads what the reader skipped or read out of order at the end (`finish`), so a CSV is
 * hashed as it streams and any other format in one more pass. Framework-free; checked against Web Crypto and
 * node:crypto (sha256.test.ts, scripts/harness/inl/check-sha.mjs on the owner's A0 and a file over 512 MiB).
 */
import { LoadCancelledError, type ByteSource, type StreamControl } from '../../waveforms/stream/index';

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export class Sha256 {
  private readonly h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  private readonly w = new Int32Array(64);
  private readonly buf = new Uint8Array(64);
  private fill = 0;
  /** Bytes taken so far. */
  bytes = 0;

  /** The 64-byte blocks of `d` from `at`, `n` blocks. */
  private blocks(d: Uint8Array, at: number, n: number): void {
    const w = this.w;
    const h = this.h;
    let a0 = h[0], b0 = h[1], c0 = h[2], d0 = h[3], e0 = h[4], f0 = h[5], g0 = h[6], h0 = h[7];
    for (let blk = 0; blk < n; blk++, at += 64) {
      for (let i = 0; i < 16; i++) {
        const j = at + 4 * i;
        w[i] = (d[j] << 24) | (d[j + 1] << 16) | (d[j + 2] << 8) | d[j + 3];
      }
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let a = a0, b = b0, c = c0, dd = d0, e = e0, f = f0, g = g0, hh = h0;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g;
        g = f;
        f = e;
        e = (dd + t1) | 0;
        dd = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + dd) | 0;
      e0 = (e0 + e) | 0; f0 = (f0 + f) | 0; g0 = (g0 + g) | 0; h0 = (h0 + hh) | 0;
    }
    h[0] = a0; h[1] = b0; h[2] = c0; h[3] = d0; h[4] = e0; h[5] = f0; h[6] = g0; h[7] = h0;
  }

  update(d: Uint8Array): this {
    let at = 0;
    let n = d.length;
    this.bytes += n;
    if (this.fill) {
      const take = Math.min(n, 64 - this.fill);
      this.buf.set(d.subarray(0, take), this.fill);
      this.fill += take;
      at += take;
      n -= take;
      if (this.fill < 64) return this;
      this.blocks(this.buf, 0, 1);
      this.fill = 0;
    }
    const whole = n >>> 6;
    if (whole) this.blocks(d, at, whole);
    at += whole * 64;
    n -= whole * 64;
    if (n) {
      this.buf.set(d.subarray(at, at + n), 0);
      this.fill = n;
    }
    return this;
  }

  /** The digest as lower-case hex (the hash is spent after it). */
  hex(): string {
    const bits = this.bytes * 8;
    const tail = new Uint8Array(this.fill < 56 ? 64 : 128);
    tail.set(this.buf.subarray(0, this.fill));
    tail[this.fill] = 0x80;
    const dv = new DataView(tail.buffer);
    dv.setUint32(tail.length - 8, Math.floor(bits / 2 ** 32));
    dv.setUint32(tail.length - 4, bits >>> 0);
    this.blocks(tail, 0, tail.length / 64);
    let out = '';
    for (const v of this.h) out += (v >>> 0).toString(16).padStart(8, '0');
    return out;
  }
}

/** Bytes per read of `finish`'s pass. */
const FINISH_CHUNK = 8 * 2 ** 20;

/** A file's SHA-256 fed by the reader's reads in order, the rest read at the end. */
export class StreamHash {
  private readonly sha = new Sha256();
  /** Bytes hashed from the file's start. */
  done = 0;

  /** A read of the reader: its bytes past `done` are hashed when it starts at or before `done`. */
  readonly tap = (offset: number, bytes: Uint8Array): void => {
    const end = offset + bytes.length;
    if (offset > this.done || end <= this.done) return;
    this.sha.update(offset === this.done ? bytes : bytes.subarray(this.done - offset));
    this.done = end;
  };

  /** The source as the reader sees it, each read tapped. */
  wrap(src: ByteSource): ByteSource {
    return { size: src.size, ...(src.blob ? { blob: src.blob } : {}), read: async (o, n) => {
      const b = await src.read(o, n);
      this.tap(o, b);
      return b;
    } };
  }

  /** The bytes not yet hashed read from `src` (with pauses, cancel and `onRead` of the bytes done), then the hex. */
  async finish(src: ByteSource, control: Pick<StreamControl, 'signal' | 'pause'> = {}, onRead?: (done: number, of: number) => void): Promise<string> {
    while (this.done < src.size) {
      if (control.signal?.aborted) throw new LoadCancelledError();
      const b = await src.read(this.done, Math.min(FINISH_CHUNK, src.size - this.done));
      if (!b.length) break;
      this.tap(this.done, b);
      onRead?.(this.done, src.size);
      await control.pause?.();
    }
    return this.sha.hex();
  }
}
