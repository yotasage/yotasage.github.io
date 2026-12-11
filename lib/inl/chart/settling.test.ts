// Step L7a of docs/inl-dnl/milestones.md: the settling chart's layout and display list.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DisplayItem } from '../../plotter/scene/list';
import type { AlignedResponse, SettlingProfile } from '../types';
import { settlingLayout, settlingList } from './settling';
import { LIGHT_THEME, OKABE_ITO } from './theme';

function response(J: number, tau: number): AlignedResponse {
  const median = Float64Array.from({ length: J + 1 }, (_, j) => Math.exp(-(j + 1) / tau));
  return {
    median, p10: median.map((v) => v - 0.02), p90: median.map((v) => v + 0.02),
    outside: new Float64Array(J + 1), zMedian: new Float64Array(J + 1), visits: 40,
  };
}

const profile: SettlingProfile = {
  J: 8, lead: response(8, 1.5), trail: response(8, 0.3), leadRule: 3, trailRule: 0, tauReadings: 1.5, amplitude: 1,
  settleReadings: 3, settleS: 3.5, tolLsb: 0.1, leadTrim: 3, trailTrim: 1,
};
const words = { x: 'readings from the edge', y: 'share of the step left', lead: 'after an edge', trail: 'before an edge' };

test('settling: the offsets −½ … J + ½ span the plot and the y range holds both bands and the tolerance', () => {
  const L = settlingLayout(300, 160, profile);
  assert.equal(L.x0, -0.5);
  assert.equal(L.x1, 8.5);
  assert.ok(L.lo < -10 && L.hi > profile.lead.p90[0] * 100, `${L.lo} … ${L.hi} %`);
  assert.ok(L.plotX + L.plotW <= 300 && L.plotY + L.plotH <= 160);
});

test('settling: a quick settling shows four times its longest trim (at least 8 offsets), never more than J', () => {
  const long: SettlingProfile = { ...profile, J: 150, lead: response(150, 0.5), trail: response(150, 0.3), leadRule: 1, trailRule: 0, tauReadings: 0.5, leadTrim: 1, trailTrim: 1 };
  assert.equal(settlingLayout(300, 160, long).x1, 8.5);
  assert.equal(settlingLayout(300, 160, long, 5).x1, 20.5);
  assert.equal(settlingLayout(300, 160, { ...long, leadTrim: 60 }).x1, 150.5);
});

test('settling: both curves with bands, the suggested trims dashed and the used trims in the accent', () => {
  const list = settlingList({ width: 300, height: 160, profile, usedLead: 5, usedTrail: 5, theme: LIGHT_THEME, words });
  const all: DisplayItem[] = [...walkItems(list.items)];
  const paths = all.filter((i): i is Extract<DisplayItem, { k: 'path' }> => i.k === 'path');
  for (const c of [OKABE_ITO[0], OKABE_ITO[1]]) {
    assert.ok(paths.some((p) => p.fill === c && p.close), `band of ${c}`);
    assert.ok(paths.some((p) => p.stroke?.color === c && !p.stroke.dash && p.xy.length === 18), `median of ${c} over 9 offsets`);
    assert.ok(paths.some((p) => p.stroke?.color === c && p.stroke.dash?.length === 2 && p.xy.length === 4), `suggested trim of ${c}`);
  }
  const used = paths.filter((p) => p.stroke?.color === LIGHT_THEME.accent);
  assert.equal(used.length, 1, 'one used line when lead and trail trims are the same');
  const L = settlingLayout(300, 160, profile, 5);
  const x = L.plotX + ((4.5 - L.x0) / (L.x1 - L.x0)) * L.plotW;
  assert.ok(Math.abs(used[0].xy[0] - x) < 1e-9, 'the used line sits between the readings left out and the first one used');
  assert.ok(all.some((i) => i.k === 'text' && i.text === words.lead));
  const two = settlingList({ width: 300, height: 160, profile, usedLead: 2, usedTrail: 4, theme: LIGHT_THEME, words });
  assert.equal([...walkItems(two.items)].filter((i) => i.k === 'path' && i.stroke?.color === LIGHT_THEME.accent).length, 2);
});
