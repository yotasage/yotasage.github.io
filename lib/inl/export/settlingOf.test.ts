/** K27c (BL591): what a settling figure of the Export tab is of (settlingOf.ts), and its input from the session. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settlingInput, settlingLoad, stepProfile } from '../../../components/Inl/export/inputs/settling';
import type { InlSession } from '../../../components/Inl/useInlSession';
import type { TFunc } from '../../ui/i18n';
import { LIGHT_THEME } from '../chart/theme';
import { settlingProfileCase, stepProfileCase } from './settlingCases';
import { correctTime, type AppliedTime } from '../timeCorrection';
import type { StepsResult } from '../types';
import { allOptions, bandOptions, firstStep, settlingOf, stepOptions } from './settlingOf';

const T0 = 1.76e12;
/** Six visits: three of 10 readings, three of 100, one reading a second. */
function result(shift = 0, factor = 1, split = false): StepsResult {
  const at = (s: number) => T0 + s * 1000 * factor + shift;
  let s = 0;
  const visits = (split ? [10, 10, 10, 40, 60, 100, 100] : [10, 10, 10, 100, 100, 100]).map((n) => {
    const v = { start: s, end: s + n, startMs: at(s), endMs: at(s + n - 1), stepIn: s ? 0.02 : NaN };
    s += n;
    return v;
  });
  const [a, b] = [settlingProfileCase(), { ...settlingProfileCase(), leadTrim: 9 }];
  return {
    visits, settling: b, settlingBands: [a, b],
    resolved: { leadTrim: 9, trailTrim: 2, bands: [{ from: 0, medianLen: 10, visits: 3, lead: 3, trail: 1 }, { from: 32, medianLen: 100, visits: 3, lead: 9, trail: 2 }] },
  } as unknown as StepsResult;
}

test('BL591: every visit by default; a band is kept by a length, so it is found again when the bands move', () => {
  const sr = result();
  assert.deepEqual(settlingOf(sr, {}), { k: 'all' });
  assert.deepEqual(settlingOf(sr, { of: '' }), { k: 'all' });
  const o = bandOptions(sr, { offsets: 12 }, 0);
  assert.deepEqual(o, { offsets: 12, of: 'band', bandLen: 10 });
  assert.deepEqual(settlingOf(sr, o), { k: 'band', band: 0 });
  const three = { ...sr, settlingBands: [...sr.settlingBands!, sr.settling], resolved: { ...sr.resolved, bands: [{ ...sr.resolved.bands![0], from: 0, medianLen: 4 }, { ...sr.resolved.bands![0], from: 7 }, sr.resolved.bands![1]] } } as StepsResult;
  assert.deepEqual(settlingOf(three, o), { k: 'band', band: 1 });
  assert.deepEqual(settlingOf({ ...sr, resolved: { ...sr.resolved, bands: undefined } } as StepsResult, o), { k: 'all' }, 'one band left: every visit');
  assert.deepEqual(allOptions(o), { offsets: 12 });
});

test('BL591: one step is kept by its time: the same visit after another split and under a typed time correction', () => {
  const sr = result();
  const o = stepOptions(sr, {}, 4);
  assert.deepEqual(settlingOf(sr, o), { k: 'step', visit: 4 });
  // Visit 3 split in two: the same visit is number 5 now.
  assert.deepEqual(settlingOf(result(0, 1, true), o), { k: 'step', visit: 5 });
  // Times corrected by a factor and an offset of a day: still the same visit, from either side.
  const time: AppliedTime = { factor: 1.5, offsetMs: 86_400_000, t0Ms: T0 };
  const moved = result(86_400_000, 1.5);
  assert.equal(moved.visits[4].startMs, correctTime(sr.visits[4].startMs, time, T0));
  assert.deepEqual(settlingOf(moved, o, time), { k: 'step', visit: 4 });
  assert.deepEqual(settlingOf(sr, stepOptions(moved, {}, 2, time)), { k: 'step', visit: 2 });
  assert.deepEqual(settlingOf(sr, { of: 'step', atMs: 5 }), { k: 'step', visit: 0 }, 'the nearest visit when none is there');
  assert.equal(firstStep(sr), 3, 'starts at the first visit of the usual length with an edge at both ends');
});

test('BL591: the figure is drawn from its band, or from the step the core gives, with the trims a visit of that length takes', async () => {
  const sr = result();
  const t = ((k: string) => k) as TFunc;
  const draw = (o: Record<string, string | number>) => settlingInput(sr, t, o)?.(LIGHT_THEME, 560, 220) ?? null;
  assert.equal(draw({})!.profile, sr.settling);
  const b = draw(bandOptions(sr, {}, 0) as Record<string, string>)!;
  assert.deepEqual([b.profile === sr.settlingBands![0], b.usedLead, b.usedTrail], [true, 3, 1]);
  const asked: unknown[][] = [];
  const own = stepProfileCase();
  const x = {
    logs: { logs: [{ id: 'A' }] }, result: { logs: [{ log: 'A', steps: { key: 'k1', value: sr } }] },
    core: () => Promise.resolve({ settling: (...a: unknown[]) => (asked.push(a), { result: Promise.resolve({ profile: a[2] === 1 ? null : own }) }) }),
  } as unknown as InlSession;
  const fig = (i: number) => ({ kind: 'settling', source: { kind: 'settling' as const, id: 'A', name: 'A', sha256: null }, options: stepOptions(sr, {}, i) });
  assert.equal(draw(fig(4).options as Record<string, string>), null, 'nothing before the core has answered');
  await settlingLoad(x, fig(4));
  await settlingLoad(x, fig(4));
  assert.deepEqual(asked, [['A', 'k1', 4]], 'asked once');
  const s = draw(fig(4).options as Record<string, string>)!;
  assert.deepEqual([s.profile === own, s.usedLead, s.usedTrail], [true, 9, 2]);
  await settlingLoad(x, fig(1));
  assert.equal(stepProfile(sr, 1), null, 'a visit too short has none');
  assert.equal(draw(fig(1).options as Record<string, string>), null);
});
