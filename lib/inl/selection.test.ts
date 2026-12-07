// Step L1 of docs/inl-dnl/milestones.md: the chosen range, exclusions and flag filter → a sample mask (D11).
import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSelection, intersectMasks, keptIn, maskBits, maskHas, mergeRanges, normalizeSelection, selectionMask } from './selection';
import { ALL_FLAGS } from './types';

// 12 readings at 0, 1000, … ms; NaN at 3; Overrange (bit 0) at 5 and 6; Clipped (bit 1) at 9.
const n = 12;
const view = {
  n,
  values: Float64Array.from({ length: n }, (_, i) => (i === 3 ? NaN : i)),
  tMs: Float64Array.from({ length: n }, (_, i) => i * 1000),
  flags: Uint8Array.from({ length: n }, (_, i) => (i === 5 || i === 6 ? 1 : i === 9 ? 2 : 0)),
};
const ranges = (m: { starts: Int32Array; ends: Int32Array }) => Array.from(m.starts, (s, k) => [s, m.ends[k]]);

test('the default leaves out flagged readings and readings that are not numbers', () => {
  const m = selectionMask(view, defaultSelection());
  assert.deepEqual(ranges(m), [[0, 3], [4, 5], [7, 9], [10, 12]]);
  assert.equal(m.kept, 8);
  assert.deepEqual(m.dropped, { nan: 1, range: 0, excluded: 0, flagged: 3 });
  assert.deepEqual([...maskBits(m)], [1, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1]);
  for (let i = 0; i < n; i++) assert.equal(maskHas(m, i), maskBits(m)[i] === 1, `sample ${i}`);
});

test('the flag mask lets flag kinds back in', () => {
  assert.equal(selectionMask(view, { ...defaultSelection(), flagMask: 0 }).kept, 11);
  const onlyClipped = selectionMask(view, { ...defaultSelection(), flagMask: 2 });
  assert.deepEqual(ranges(onlyClipped), [[0, 3], [4, 9], [10, 12]]);
});

test('range and exclusions (merged, in any order) by time', () => {
  const sel = { fromMs: 1000, toMs: 10_500, exclusions: [[7000, 8000], [7500, 7200], [1500, 2000]] as Array<[number, number]>, flagMask: 0 };
  const m = selectionMask(view, sel);
  assert.deepEqual(ranges(m), [[1, 2], [4, 7], [9, 11]]);
  assert.deepEqual(m.dropped, { nan: 1, range: 2, excluded: 3, flagged: 0 });
  assert.equal(keptIn(m, 0, 6), 3);
  assert.deepEqual(mergeRanges([[5, 6], [1, 2], [2, 3], [9, 8]]), [[1, 3], [5, 6], [8, 9]]);
});

test('the mask is made against other times (the reference clock) when given', () => {
  const shifted = Float64Array.from(view.tMs, (t) => t - 5000);
  const m = selectionMask(view, { fromMs: 0, toMs: 2000, exclusions: [], flagMask: 0 }, shifted);
  assert.deepEqual(ranges(m), [[5, 8]]);
});

test('masks intersect; selections from a link are put in order', () => {
  const a = selectionMask(view, { fromMs: 0, toMs: 6000, exclusions: [], flagMask: 0 });
  const b = selectionMask(view, defaultSelection());
  assert.deepEqual(ranges(intersectMasks(a, b)), [[0, 3], [4, 5]]);
  const s = normalizeSelection({ fromMs: 9, toMs: 2, exclusions: [[3, 1], [2, 5]], flagMask: 0x1ff });
  assert.deepEqual(s, { fromMs: 2, toMs: 9, exclusions: [[1, 5]], flagMask: 0xff });
  assert.deepEqual(normalizeSelection({}), { fromMs: -Infinity, toMs: Infinity, exclusions: [], flagMask: ALL_FLAGS });
});
