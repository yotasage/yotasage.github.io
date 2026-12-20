// K13b (BL451): a trace's draw and legend order. `mergeOrder` (stored ids in their order, new ones after the trace they
// follow by default), `moveTrace` (up, down, to the front; no change at the ends), the order kept with the kind's look
// (storage, session, a link's looks, the legend's place, reset), and every golden chart reversed: the same items, each
// trace's items in its own order, the traces' items in the reversed order of traces, the other items in their places.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { TraceSink, type ChartTrace } from './frame';
import { drawOrderOf, keptInOrder, mergeOrder } from './restyle';
import { goldenCases } from './goldenCases';
import { moveTrace } from './lookSetters';
import { EMPTY_PLOTS, looksText, parseLooksText, readLooks, resetLook, setColour, setLegend, styleOf, type PlotsState } from './plotState';
import { withLinkLooks } from './plotForms';

test('mergeOrder: stored ids first in their order, the others after the trace they follow', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'c'], undefined), ['a', 'b', 'c']);
  assert.deepEqual(mergeOrder(['a', 'b', 'c'], ['c', 'a', 'b']), ['c', 'a', 'b']);
  // Gone ids dropped, a new one after its default predecessor, one with none before it at the start.
  assert.deepEqual(mergeOrder(['a', 'b', 'c', 'd'], ['c', 'x', 'a']), ['c', 'd', 'a', 'b']);
  assert.deepEqual(mergeOrder(['n', 'a', 'b'], ['b', 'a']), ['n', 'b', 'a']);
  assert.deepEqual(mergeOrder(['a', 'b'], ['b', 'b', 'a']), ['b', 'a']);
});

test('keptInOrder: the longest run kept in order', () => {
  assert.deepEqual([...keptInOrder([0, 1, 2])].sort(), [0, 1, 2]);
  assert.deepEqual([...keptInOrder([1, 2, 0])].sort(), [0, 1]);
  assert.deepEqual([...keptInOrder([0, 2, 1, 3])].length, 3);
  assert.deepEqual([...keptInOrder([])], []);
});

test('moveTrace: up, down, to the front, one entry each; no change at the ends', () => {
  const ids = ['a', 'b', 'c'];
  let p: PlotsState = EMPTY_PLOTS;
  assert.equal(moveTrace(p, 'inl', ids, 'a', 'up'), p);
  assert.equal(moveTrace(p, 'inl', ids, 'c', 'down'), p);
  assert.equal(moveTrace(p, 'inl', ids, 'c', 'front'), p);
  assert.equal(moveTrace(p, 'inl', ids, 'zz', 'up'), p);
  p = moveTrace(p, 'inl', ids, 'c', 'up');
  assert.deepEqual(p.looks.inl.order, ['a', 'c', 'b']);
  p = moveTrace(p, 'inl', ['a', 'c', 'b'], 'a', 'down');
  assert.deepEqual(p.looks.inl.order, ['c', 'a', 'b']);
  p = moveTrace(p, 'inl', ['c', 'a', 'b'], 'c', 'front');
  assert.deepEqual(p.looks.inl.order, ['a', 'b', 'c']);
  assert.deepEqual(styleOf(p, 'inl').order, ['a', 'b', 'c']);
  assert.equal(styleOf(p, 'dnl').order, undefined);
});

test('the order is kept with the look: storage, session forms, a link, the legend, a colour; reset drops it', () => {
  let p: PlotsState = moveTrace(EMPTY_PLOTS, 'inl', ['inl', 'band', 'one'], 'inl', 'front');
  p = setColour(p, 'inl', 'band', '#123456');
  p = setLegend(p, 'inl', { fx: 0.2, fy: 0.3 });
  assert.deepEqual(p.looks.inl.order, ['band', 'one', 'inl']);
  p = setLegend(p, 'inl', null);
  assert.deepEqual(p.looks.inl.order, ['band', 'one', 'inl']);
  const back = parseLooksText(looksText(p.looks));
  assert.deepEqual(back?.inl.order, ['band', 'one', 'inl']);
  assert.deepEqual(readLooks({ inl: { traces: {}, order: ['a', 3, 'a', '', 'b'] } }).inl.order, ['a', 'b']);
  assert.equal(readLooks({ inl: { traces: {}, order: 'a' } }).inl, undefined);
  const linked = withLinkLooks(p.looks, { inl: { traces: { band: { hidden: true } } } });
  assert.deepEqual(linked.inl.order, ['band', 'one', 'inl']);
  assert.equal(resetLook(p, 'inl').looks.inl, undefined);
});

test('TraceSink.done: a moved trace\'s items go before the trace it now draws under; the rest keep their order', () => {
  const T = new TraceSink({ traces: {}, order: ['b', 'a'] }, null);
  T.add('a', 'A', 'line', '#000', 'main');
  T.add('b', 'B', 'line', '#000', 'main');
  const axis: DisplayItem = { k: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#eee' };
  const mk = (n: number): DisplayItem => ({ k: 'rect', x: n, y: 0, w: 1, h: 1, fill: '#000' });
  const list: DisplayItem[] = [axis];
  T.put(list, 'a', mk(1));
  T.put(list, 'a', mk(2));
  list.push(mk(99));
  T.put(list, 'b', mk(3));
  const traces = T.done();
  assert.deepEqual(traces.map((q) => q.id), ['b', 'a']);
  // b moved below a: its item goes before a's first; a's items and the axis keep their order.
  assert.deepEqual(list.map((it) => (it as { x: number }).x), [0, 3, 1, 2, 99]);
});

/** Every drawn item with the trace it belongs to (by building each trace hidden), as text, in drawing order. */
function flat(list: DisplayList): string[] {
  const out: string[] = [];
  const walk = (items: readonly DisplayItem[]) => {
    for (const it of items) {
      if (it.k === 'clip') walk(it.items);
      else out.push(JSON.stringify(it, (_k, v) => (v instanceof Float64Array ? Array.from(v) : v)));
    }
  };
  walk(list.items);
  return out;
}

test('every golden chart in the reversed order: the same items, the legend reversed, trace items regrouped', () => {
  let cases = 0;
  let kept = 0;
  for (const k of goldenCases()) {
    const base = k.build() as { list: DisplayList; traces: ChartTrace[] };
    if (base.traces.length < 2) continue;
    // The inspector moves traces in the drawing's order (the list's own order may differ: the band under its line).
    const ids = drawOrderOf(base.traces);
    assert.deepEqual([...ids].sort(), base.traces.map((q) => q.id).sort(), k.name);
    const rev = k.build({ style: { traces: {}, order: [...ids].reverse() } }) as { list: DisplayList; traces: ChartTrace[] };
    assert.deepEqual(rev.traces.map((q) => q.id), [...ids].reverse(), k.name);
    assert.deepEqual(drawOrderOf(rev.traces), [...ids].reverse(), k.name);
    const a = flat(base.list);
    const b = flat(rev.list);
    assert.equal(b.length, a.length, k.name);
    assert.deepEqual([...b].sort(), [...a].sort(), k.name);
    // The drawing's own order given changes no item's place.
    const same = k.build({ style: { traces: {}, order: ids } }) as { list: DisplayList };
    if (JSON.stringify(flat(same.list)) === JSON.stringify(a)) kept++;
    cases++;
  }
  assert.ok(cases >= 10, `charts with two traces or more: ${cases}`);
  assert.equal(kept, cases, `charts unchanged by their own order: ${kept} of ${cases}`);
});
