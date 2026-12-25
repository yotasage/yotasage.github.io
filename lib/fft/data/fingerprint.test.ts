// X2a: the dataset fingerprint (./fingerprint.ts) is stable, changes with a sample it reads, the rows or the columns,
// stays short and base36, and reads a fixed number of samples whatever the rows (its cost in ms on 10 M samples:
// fingerprint.timing.test.ts).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { FP_COLUMNS, FP_SAMPLES, fingerprint } from './fingerprint';
import { isFp } from '../state/doc';

function column(n: number, seed: number): Float64Array {
  const c = new Float64Array(n);
  for (let i = 0; i < n; i++) c[i] = Math.sin(0.001 * i * seed) + 1e-3 * ((i * 7919) % 13);
  return c;
}

describe('dataset fingerprint (X2a)', () => {
  it('is stable, short and base36', () => {
    const a = [column(50_000, 3), column(50_000, 5)];
    const fp = fingerprint(a, 50_000);
    assert.equal(fingerprint([a[0].slice(), a[1].slice()], 50_000), fp, 'the same samples, other arrays');
    assert.equal(fingerprint(a, 50_000), fp, 'twice');
    assert.ok(isFp(fp), fp);
    assert.ok(fp.length >= 8 && fp.length <= 14, fp);
    assert.equal(fingerprint([], 0), fingerprint([], 0));
    assert.ok(isFp(fingerprint([new Float64Array(1)], 1)));
  });

  it('changes with a sample it reads, the rows, the columns and a NaN, never with a NaN\'s payload', () => {
    const n = 50_000;
    const a = [column(n, 3)];
    const fp = fingerprint(a, n);
    const last = a[0].slice();
    last[n - 1] += 1e-12;
    assert.notEqual(fingerprint([last], n), fp, 'the last sample');
    const first = a[0].slice();
    first[0] = -first[0] || -1;
    assert.notEqual(fingerprint([first], n), fp, 'the first sample');
    const mid = a[0].slice();
    mid[Math.floor((512 * (n - 1)) / (FP_SAMPLES - 1))] *= 1.0000001;
    assert.notEqual(fingerprint([mid], n), fp, 'a sample in between');
    assert.notEqual(fingerprint([a[0].subarray(0, n - 1)], n - 1), fp, 'one row fewer');
    assert.notEqual(fingerprint([a[0], a[0]], n), fp, 'another column');
    const zero = new Float64Array(n);
    const negZero = new Float64Array(n);
    negZero[0] = -0;
    assert.notEqual(fingerprint([negZero], n), fingerprint([zero], n), '−0 is not 0');
    const nan1 = new Float64Array(4).fill(NaN);
    const nan2 = new Float64Array(4);
    new DataView(nan2.buffer).setUint32(4, 0x7ff80001, true);
    new DataView(nan2.buffer).setUint32(0, 0x12345, true);
    for (let i = 1; i < 4; i++) nan2[i] = NaN;
    assert.ok(Number.isNaN(nan2[0]));
    assert.equal(fingerprint([nan2], 4), fingerprint([nan1], 4), 'a NaN is a NaN');
    assert.notEqual(fingerprint([nan1], 4), fingerprint([new Float64Array(4)], 4));
  });

  // What it costs in ms on 10 M samples is in fingerprint.timing.test.ts (`npm run test:timing`; T2).
  it('reads FP_SAMPLES samples of each of the first FP_COLUMNS columns, the first and the last among them, whatever the rows', () => {
    const n = 10_000_000;
    const read: number[][] = [];
    const counted = (c: number): ArrayLike<number> =>
      new Proxy({} as ArrayLike<number>, {
        get: (_t, key) => {
          (read[c] ??= []).push(Number(key));
          return Number(key) * 0.5 + c;
        },
      });
    fingerprint(Array.from({ length: FP_COLUMNS + 4 }, (_, c) => counted(c)), n);
    assert.equal(read.length, FP_COLUMNS, 'no column past the sixteenth is read');
    for (const r of read) {
      assert.equal(r.length, FP_SAMPLES);
      assert.equal(r[0], 0);
      assert.equal(r[r.length - 1], n - 1);
      for (let k = 1; k < r.length; k++) assert.ok(r[k] > r[k - 1], 'evenly spaced, rising');
    }
    // A short dataset: every row once.
    read.length = 0;
    fingerprint([counted(0)], 5);
    assert.deepEqual(read, [[0, 1, 2, 3, 4]]);
  });
});
