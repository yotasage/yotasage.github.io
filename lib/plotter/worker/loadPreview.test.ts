// P4b: the data core's side of the page's load panel. The early overview equals the min and max of each column's
// rows read so far; a load with `progress` posts it; the `result` says how many lines were skipped; a re-read with
// `replaceId` keeps the dataset's id and channel ids at the new precision; a lowered byte cap refuses a 64-bit read
// with the `f32` hint and lets the 32-bit read through.

import assert from 'node:assert/strict';
import test from 'node:test';
import { PyramidBuilder } from '../data/pyramid';
import { createRecordingCanvas } from '../render/recording';
import { DataCore, type Surface } from './core';
import { previewLanes } from './loadPreview';
import { PROTOCOL_VERSION as v, type Reply } from './protocol';

function harness() {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const surface = (w: number, h: number): Surface => {
    const c = createRecordingCanvas(w, h, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width: w, height: h }) as never };
  };
  const core = new DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => tasks.push(fn) });
  const of = <T extends Reply['type']>(type: T) => replies.filter((r) => r.type === type) as Array<Extract<Reply, { type: T }>>;
  const until = async (job: number) => {
    for (let k = 0; k < 20000; k++) {
      while (tasks.length > 0) tasks.shift()?.();
      if (replies.some((r) => (r.type === 'result' || r.type === 'error' || r.type === 'cancelled') && (r as { job?: number }).job === job)) break;
      await new Promise((res) => setTimeout(res, 0));
    }
    while (tasks.length > 0) tasks.shift()?.();
  };
  return { core, replies, of, until };
}

function csvBytes(rows: number, bad: number[] = []): ArrayBuffer {
  const lines = ['t,a,b'];
  for (let i = 0; i < rows; i++) lines.push(bad.includes(i) ? `${i},oops` : `${i * 1e-3},${Math.sin(i / 50)},${(i % 17) - 8}`);
  return new TextEncoder().encode(lines.join('\n') + '\n').buffer as ArrayBuffer;
}

test('the early overview equals the min and max of each column over the rows built so far', () => {
  const n = 100_000;
  const a = new Float64Array(n).map((_, i) => Math.sin(i / 300) * 5 + (i % 13 === 0 ? Number.NaN : 0));
  const b = new Float32Array(n).map((_, i) => (i * 7919) % 101);
  const ba = new PyramidBuilder(a);
  const bb = new PyramidBuilder(b);
  ba.advance(60_000);
  bb.advance(80_000);
  const rows = 80_000;
  const span = 130_000;
  const width = 240;
  const lanes = previewLanes([ba, null, bb], rows, span, width);
  assert.ok(lanes);
  assert.equal(lanes.length, 2 * width * 2);
  [a, b].forEach((vals, c) => {
    const built = Math.min(rows, c === 0 ? 60_000 : 80_000);
    for (let i = 0; i < width; i++) {
      const i0 = Math.floor((i * span) / width);
      const i1 = Math.max(i0, Math.min(built, Math.floor(((i + 1) * span) / width)) - 1);
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = i0; k <= i1 && k < built; k++) {
        const x = vals[k];
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
      const got: number[] = [lanes[(c * width + i) * 2], lanes[(c * width + i) * 2 + 1]];
      if (i0 >= built) assert.ok(Number.isNaN(got[0]) && Number.isNaN(got[1]), `lane ${c} column ${i} past the rows`);
      else assert.deepEqual(got, [Math.fround(lo), Math.fround(hi)], `lane ${c} column ${i}`);
    }
  });
  assert.equal(previewLanes([new PyramidBuilder(new Float64Array(10))], 10, 10), null, 'nothing built: no overview');
});

test('a load with progress posts the overview and says the lines it skipped', async () => {
  const h = harness();
  const data = csvBytes(50_000, [1041, 30_000]);
  h.core.handle({ v, type: 'load', job: 1, name: 's.csv', data, precision: 'auto', progress: true });
  await h.until(1);
  const res = h.of('result')[0];
  assert.ok(res, JSON.stringify(h.of('error')));
  assert.deepEqual((res.value as { skipped: unknown }).skipped, { malformed: 2, empty: 0, firstLine: 1043 });
  const previews = h.of('loadPreview');
  assert.ok(previews.length >= 1, 'an overview while reading');
  for (const p of previews) {
    assert.equal(p.lanes.length % (2 * p.width), 0);
    assert.ok(p.rows <= 49_998 && p.rows <= Math.max(p.estRows, p.rows));
  }
});

test('a re-read with replaceId keeps the id and channel ids at the new precision', async () => {
  const h = harness();
  const data = csvBytes(4000);
  h.core.handle({ v, type: 'load', job: 1, name: 'r.csv', data, precision: 'f64' });
  await h.until(1);
  const id = (h.of('result')[0].value as { datasetId: string }).datasetId;
  const before = h.of('meta').find((m) => m.meta.id === id)!.meta;
  h.core.handle({ v, type: 'load', job: 2, name: 'r.csv', data, precision: 'f32', replaceId: id });
  await h.until(2);
  const res = h.of('result').find((r) => r.job === 2)!;
  assert.equal((res.value as { datasetId: string }).datasetId, id);
  const after = h.of('meta').filter((m) => m.meta.id === id).at(-1)!.meta;
  assert.ok(after.rev > before.rev);
  assert.deepEqual(after.channels.map((c) => c.id), before.channels.map((c) => c.id));
  assert.equal(after.precision, 'f32');
  assert.equal(before.precision, 'f64');
});

test('a lowered byte cap refuses the 64-bit read with the 32-bit hint, and the 32-bit read passes', async () => {
  const h = harness();
  const data = csvBytes(100_000);
  h.core.handle({ v, type: 'load', job: 1, name: 'c.csv', data, precision: 'f64', maxArrayBytes: 2_000_000 });
  await h.until(1);
  const err = h.of('error')[0];
  assert.equal(err?.code, 'values');
  assert.equal(err?.params?.f32, 'yes');
  h.core.handle({ v, type: 'load', job: 2, name: 'c.csv', data, precision: 'f32', maxArrayBytes: 2_000_000 });
  await h.until(2);
  assert.ok(h.of('result').some((r) => r.job === 2), JSON.stringify(h.of('error')));
  h.core.handle({ v, type: 'load', job: 3, name: 'c.csv', data, precision: 'f32', maxArrayBytes: 1_000_000 });
  await h.until(3);
  const err3 = h.of('error').find((e) => e.job === 3);
  assert.equal(err3?.code, 'values');
  assert.equal(err3?.params?.f32, undefined, 'no 32-bit hint for a 32-bit read');
});
