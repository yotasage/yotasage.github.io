// K12 (BL281): the streamed SHA-256 against node:crypto and Web Crypto, in pieces of any size and fed out of order.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, webcrypto } from 'node:crypto';
import { Sha256, StreamHash } from './sha256';
import { byteSource } from '../../waveforms/stream/index';

const hex = (d: Uint8Array) => createHash('sha256').update(d).digest('hex');
const bytes = (n: number, seed = 1) => {
  const out = new Uint8Array(n);
  let s = seed >>> 0 || 1;
  for (let i = 0; i < n; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    out[i] = s & 255;
  }
  return out;
};

test('FIPS 180-4 vectors', () => {
  const t = (s: string) => new Sha256().update(new TextEncoder().encode(s)).hex();
  assert.equal(t(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(t('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(t('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  const a = new Sha256();
  const chunk = new Uint8Array(1000).fill(0x61);
  for (let i = 0; i < 1000; i++) a.update(chunk);
  assert.equal(a.hex(), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

test('every length around the block and padding edges, in random pieces, equals node:crypto', () => {
  for (const n of [1, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000, 4097, 65_537]) {
    const d = bytes(n, n);
    const h = new Sha256();
    let at = 0;
    let s = n;
    while (at < n) {
      s = (s * 1103515245 + 12345) >>> 0;
      const k = Math.min(n - at, 1 + (s % 200));
      h.update(d.subarray(at, at + k));
      at += k;
    }
    assert.equal(h.hex(), hex(d), `n = ${n}`);
  }
});

test('StreamHash: reads in order hashed as they come, reads out of order or skipped read at the end; equals Web Crypto', async () => {
  const d = bytes(3_000_000, 7);
  const want = Buffer.from(await webcrypto.subtle.digest('SHA-256', d)).toString('hex');
  // In order, as a CSV is read: nothing left for finish.
  const a = new StreamHash();
  const src = a.wrap(byteSource(d));
  for (let o = 0; o < d.length; o += 1 << 20) await src.read(o, 1 << 20);
  assert.equal(a.done, d.length);
  assert.equal(await a.finish(byteSource(d)), want);
  // A format that seeks (a header at the end first, overlapping reads, a gap): the rest read once more.
  const b = new StreamHash();
  const sb = b.wrap(byteSource(d));
  await sb.read(d.length - 4096, 4096);
  await sb.read(0, 1000);
  await sb.read(500, 2000);
  await sb.read(10_000, 5000);
  assert.equal(b.done, 2500);
  let calls = 0;
  assert.equal(await b.finish(byteSource(d), {}, () => calls++), want);
  assert.ok(calls >= 1);
  // Cancelled between reads.
  const c = new StreamHash();
  await assert.rejects(c.finish(byteSource(d), { signal: { aborted: true } }), (e: Error) => e.name === 'LoadCancelledError');
});
