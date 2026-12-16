// V4b-2: the chart legend on every golden case (one legend over the room of every panel, a row per trace, inside the
// room, hidden rows faded, a dragged place read back), and `ownLegend: false` leaving out only a chart's own legend.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DisplayItem } from '../../plotter/scene/list';
import { LIGHT_THEME } from '../chart/theme';
import type { ChartPanel, FrameOutput } from './frame';
import { goldenCases } from './goldenCases';
import { goldenCasesB } from './goldenCasesB';
import { chartLegend, draggedPlace, legendRoom, listWithLegend, onLegend } from './legend';

const all = () => [...goldenCases(), ...goldenCasesB()];
const count = (items: readonly DisplayItem[]): number => {
  let n = 0;
  for (const it of items) n += it.k === 'clip' ? count(it.items) : 1;
  return n;
};

test('every golden case: one legend with a row per trace, inside the room of its panels', () => {
  for (const c of all()) {
    const g = c.build() as FrameOutput & { list: { items: DisplayItem[]; width: number; height: number } };
    if (!g.traces?.length) continue;
    const room = legendRoom(g.panels as ChartPanel[])!;
    const L = chartLegend(g, g.list.items, null, null)!;
    assert.ok(L, c.name);
    assert.deepEqual(L.rows.map((r) => r.id), g.traces.map((t) => t.id), c.name);
    assert.ok(L.corner !== null, c.name);
    const first = g.traces[0].id;
    const H = chartLegend(g, g.list.items, { traces: { [first]: { hidden: true } } }, null)!;
    assert.equal(H.rows[0].hidden, true, c.name);
    const moved = draggedPlace(L, room, 30, 20);
    const M = chartLegend(g, g.list.items, null, moved)!;
    assert.equal(M.corner, null, c.name);
    if (room.w > L.w + 40 && room.h > L.h + 30) {
      assert.ok(Math.abs(M.x - Math.min(room.x + room.w - L.w, Math.max(room.x, L.x + 30))) < 1e-9, `${c.name} x`);
      assert.ok(Math.abs(M.y - Math.min(room.y + room.h - L.h, Math.max(room.y, L.y + 20))) < 1e-9, `${c.name} y`);
    }
    assert.ok(onLegend(L, L.x + 1, L.y + 1) && !onLegend(L, L.x - 1, L.y - 1), c.name);
    const W = listWithLegend(g as FrameOutput & { list: typeof g.list }, LIGHT_THEME);
    assert.ok(W.items.length > g.list.items.length, c.name);
  }
});

test('ownLegend false leaves out only the chart\'s own legend (Bits, Averaging, Noise, the comparisons; E3: the ADC charts\' ideal density and missing codes)', () => {
  let some = 0;
  for (const c of all()) {
    const a = c.build();
    const b = c.build({ ownLegend: false });
    const na = count(a.list.items);
    const nb = count(b.list.items);
    assert.ok(nb <= na, c.name);
    if (/^(bits|allan|compare|noise|adc)/.test(c.kind) && nb < na) some++;
    if (!/^(bits|allan|compare|noise|adc)/.test(c.kind)) assert.equal(nb, na, c.name);
    assert.deepEqual(b.traces?.map((t) => t.id), a.traces?.map((t) => t.id), c.name);
  }
  assert.ok(some >= 4, `own legends left out on ${some} cases`);
});
