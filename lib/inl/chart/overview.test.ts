// Step L6b of docs/inl-dnl/milestones.md: the overview chart's columns, layout and display list.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DisplayItem } from '../../plotter/scene/list';
import { composeColumns, laneAt, overviewLayout, overviewList, timeOfX, xOfTime, type EnvelopeSource, type LaneInput } from './overview';
import { codeColour, LIGHT_THEME, runColour } from './theme';

function envelope(from: number, to: number, w: number, f: (c: number) => number): EnvelopeSource {
  const min = Float32Array.from({ length: w }, (_, c) => f(c) - 0.5);
  const max = Float32Array.from({ length: w }, (_, c) => f(c) + 0.5);
  return { fromMs: from, toMs: to, width: w, kind: 'envelope', min, max, flagged: Uint32Array.from({ length: w }, (_, c) => (c % 10 === 0 ? 1 : 0)), t: new Float64Array(0), v: new Float64Array(0) };
}

test('columns: the same span and width give the source back; a coarser view takes the min and max of what it covers', () => {
  const s = envelope(0, 1000, 100, (c) => c);
  const same = composeColumns([s], 0, 1000, 100);
  assert.deepEqual([...same.min], [...s.min]);
  assert.deepEqual([...same.flagged], [...s.flagged]);
  const half = composeColumns([s], 0, 1000, 50);
  assert.equal(half.min[3], s.min[6]);
  assert.equal(half.max[3], s.max[7]);
  assert.equal(half.flagged[5], 1, 'column 10 of the source is in column 5');
  const out = composeColumns([s], -500, 500, 10);
  assert.ok(Number.isNaN(out.min[0]) && Number.isNaN(out.min[4]), 'nothing before the source');
  assert.equal(out.max[9], s.max[49]);
});

test('columns: the finest source that covers a column is used, the coarse one elsewhere; readings are read one by one', () => {
  const coarse = envelope(0, 1000, 10, () => 100);
  const fine = envelope(400, 600, 200, () => 5);
  const c = composeColumns([fine, coarse], 0, 1000, 20);
  assert.equal(c.max[1], 100.5);
  assert.equal(c.max[9], 5.5);
  const pts: EnvelopeSource = { fromMs: 0, toMs: 10, width: 4, kind: 'points', min: new Float32Array(0), max: new Float32Array(0), t: Float64Array.of(1, 2, 6, 9), v: Float64Array.of(3, NaN, -1, 7), flagged: Uint32Array.of(0, 1, 0, 0) };
  const p = composeColumns([pts], 0, 10, 2);
  assert.deepEqual([...p.min], [3, -1]);
  assert.deepEqual([...p.max], [3, 7]);
  assert.deepEqual([...p.flagged], [1, 0]);
});

function lane(name: string, sources: EnvelopeSource[], visits = 5000): LaneInput {
  const startMs = Float64Array.from({ length: visits }, (_, i) => (i * 1000) / visits);
  const endMs = Float64Array.from({ length: visits }, (_, i) => ((i + 1) * 1000) / visits);
  return {
    name, unit: 'V', colour: '#0072B2', sources, lo: 0, hi: 100, startMs: 0, endMs: 1000,
    bands: { startMs, endMs, colours: Array.from({ length: visits }, (_, i) => codeColour(i % 64, 64)) },
    runs: [{ startMs: 0, endMs: 500, label: 'run 1', colour: runColour(0) }, { startMs: 500, endMs: 1000, label: 'run 2', colour: runColour(1) }],
    gaps: Float64Array.of(700, 720), parts: Float64Array.of(500), range: { fromMs: 100, toMs: Infinity }, exclusions: [[300, 350]], note: '9 000 readings used',
  };
}

function walk(items: DisplayItem[], f: (it: DisplayItem) => void): void {
  for (const it of items) {
    f(it);
    if (it.k === 'clip') walk(it.items, f);
  }
}

test('the display list: lanes stacked on one axis, every coordinate a number, bands at most one per pixel', () => {
  const s = envelope(0, 1000, 300, (c) => c / 3);
  const input = { width: 800, height: 400, fromMs: 0, toMs: 1000, timed: false, lanes: [lane('A', [s]), lane('B', [s])], theme: LIGHT_THEME, hoverX: 300, drag: { fromMs: 200, toMs: 400, kind: 'exclude' as const } };
  const L = overviewLayout(800, 400, 2);
  assert.ok(L.lanes[1].y > L.lanes[0].y + L.lanes[0].h - 1, 'stacked');
  assert.equal(laneAt(L, L.lanes[1].plotY + 2), 1);
  assert.equal(timeOfX(L, 0, 1000, xOfTime(L, 0, 1000, 640)), 640);
  const list = overviewList(input, L);
  let rects = 0;
  let texts = 0;
  walk(list.items, (it) => {
    if (it.k === 'rect') {
      rects++;
      assert.ok([it.x, it.y, it.w, it.h].every(Number.isFinite), 'finite rect');
    } else if (it.k === 'path' || it.k === 'markers') assert.ok(it.xy.every(Number.isFinite), 'finite path');
    else if (it.k === 'text') texts++;
  });
  assert.ok(rects < 2 * (L.plotW + 40), `bands coalesced to pixels (${rects} rectangles)`);
  assert.ok(texts > 8, 'labels and ticks');
  const zoomed = overviewList({ ...input, fromMs: 499, toMs: 501, lanes: [lane('A', [{ fromMs: 400, toMs: 600, width: 4, kind: 'points', min: new Float32Array(0), max: new Float32Array(0), t: Float64Array.of(498, 500, 502), v: Float64Array.of(1, 2, 3), flagged: Uint32Array.of(0, 1, 0) }])] });
  let markers = 0;
  walk(zoomed.items, (it) => {
    if (it.k === 'markers') markers++;
  });
  assert.equal(markers, 2, 'readings and the flagged one drawn as markers when zoomed in');
});
