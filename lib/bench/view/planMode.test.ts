import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PLAN, type LogPlan, MEAN_INTERVALS, planRefusal, samePlan } from '../log/plan';
import * as b2 from '../../ui/i18n/benchB2';
import * as plan from '../../ui/i18n/benchPlan';
import { formatChoice, modeSeconds, modeWord, nearestMean, parseSeconds, PLAN_MODES, planSummary, withChanges, withFormat, withMode, withSeconds } from './planMode';

const words = (table: Record<string, string>) => (key: string, vars: Record<string, string> = {}): string => {
  const w = table[key];
  assert.ok(w !== undefined, `no word ${key}`);
  return w.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
};
const t = words({ ...b2.en, ...plan.en });
const tNb = words({ ...b2.nb, ...plan.nb });

const every = (format: 'hmc' | 'csv', changes = false): LogPlan => (changes ? { rate: { kind: 'every' }, format, changes } : { rate: { kind: 'every' }, format });
const interval = (s: number, format: 'hmc' | 'csv', changes = false): LogPlan => (changes ? { rate: { kind: 'interval', intervalS: s }, format, changes } : { rate: { kind: 'interval', intervalS: s }, format });

test('L2 a mode change keeps what still applies: on change always, the seconds between timed modes, the format but for a mean', () => {
  assert.deepEqual(withMode(DEFAULT_PLAN, 'interval'), interval(10, 'hmc'));
  assert.deepEqual(withMode(every('csv', true), 'interval'), interval(10, 'csv', true));
  assert.deepEqual(withMode(interval(2.5, 'csv', true), 'mean'), { rate: { kind: 'mean', intervalS: 2 }, format: 'csv', changes: true });
  assert.deepEqual(withMode(interval(3600, 'hmc'), 'mean'), { rate: { kind: 'mean', intervalS: 60 }, format: 'csv' });
  assert.deepEqual(withMode({ rate: { kind: 'mean', intervalS: 30 }, format: 'csv' }, 'interval'), interval(30, 'hmc'), 'leaving a mean goes back to the HMC format');
  assert.deepEqual(withMode({ rate: { kind: 'mean', intervalS: 5 }, format: 'csv', changes: true }, 'every'), every('hmc', true));
  assert.equal(withMode(DEFAULT_PLAN, 'every'), DEFAULT_PLAN);
  assert.equal(modeSeconds(DEFAULT_PLAN, 'every'), null);
  assert.equal(modeSeconds(interval(7.5, 'hmc'), 'mean'), 10);
  assert.equal(nearestMean(0.5), 1);
  assert.equal(nearestMean(45), 60);
  assert.equal(nearestMean(3.5), 5);
  // Every plan any control can make is one the worker takes.
  const seen: LogPlan[] = [];
  for (const from of [DEFAULT_PLAN, every('csv', true), interval(0.5, 'csv'), interval(3600, 'hmc', true), { rate: { kind: 'mean', intervalS: 60 }, format: 'csv' } as LogPlan]) {
    for (const mode of PLAN_MODES) {
      const p = withMode(from, mode);
      for (const q of [p, withFormat(p, 'hmc'), withFormat(p, 'csv'), withChanges(p, true), withChanges(p, false), withSeconds(p, 0.5), withSeconds(p, 60), withSeconds(p, 7)]) {
        assert.equal(planRefusal(q), '', JSON.stringify(q));
        seen.push(q);
      }
    }
  }
  assert.ok(seen.length > 100);
});

test('L2 the seconds, the format and on change as single choices; a mean refuses the HMC format and seconds not in its list', () => {
  assert.deepEqual(withSeconds(interval(10, 'hmc'), 0.5), interval(0.5, 'hmc'));
  assert.deepEqual(withSeconds(interval(10, 'hmc'), 0.3), interval(10, 'hmc'));
  assert.deepEqual(withSeconds(interval(10, 'hmc'), 3600.5), interval(10, 'hmc'));
  const mean: LogPlan = { rate: { kind: 'mean', intervalS: 10 }, format: 'csv' };
  for (const s of MEAN_INTERVALS) assert.deepEqual(withSeconds(mean, s), { rate: { kind: 'mean', intervalS: s }, format: 'csv' });
  assert.equal(withSeconds(mean, 7), mean);
  assert.equal(withSeconds(DEFAULT_PLAN, 5), DEFAULT_PLAN);
  assert.equal(withFormat(mean, 'hmc'), mean);
  assert.equal(formatChoice(mean), false);
  assert.equal(formatChoice(interval(5, 'csv')), true);
  assert.deepEqual(withFormat(DEFAULT_PLAN, 'csv'), every('csv'));
  assert.deepEqual(withChanges(DEFAULT_PLAN, true), every('hmc', true));
  const off = withChanges(every('hmc', true), false);
  assert.equal('changes' in off, false, 'off leaves the field out');
  assert.ok(samePlan(off, DEFAULT_PLAN));
});

test('L2 the seconds field reads 0.5 to 3600 in steps of 0.5, a comma too; anything else is refused', () => {
  for (const [text, s] of [['10', 10], ['0.5', 0.5], ['2,5', 2.5], [' 3600 ', 3600], ['15 s', 15], ['1.50', 1.5]] as const) assert.equal(parseSeconds(text), s, text);
  for (const bad of ['', '0', '0.25', '3600.5', '4000', '-1', 'ten', '1e2', '2.5.1', '1,25']) assert.equal(parseSeconds(bad), null, bad);
});

test('L2 a plan in words says the mode with its seconds, the format and on change, in English and Bokmål', () => {
  assert.equal(planSummary(DEFAULT_PLAN, t), 'Every reading, HMC format');
  assert.equal(planSummary(every('csv', true), t), 'Every reading, plain CSV, only when it changes');
  assert.equal(planSummary(interval(10, 'hmc', true), t), 'One reading every 10 s, HMC format, only when it changes');
  assert.equal(planSummary(interval(0.5, 'csv'), t), 'One reading every 0.5 s, plain CSV');
  assert.equal(planSummary({ rate: { kind: 'mean', intervalS: 10 }, format: 'csv' }, t), 'Mean over 10 s, plain CSV');
  assert.equal(planSummary(interval(2.5, 'hmc'), tNb), 'Én måling hvert 2,5 s, HMC-format');
  assert.equal(planSummary({ rate: { kind: 'mean', intervalS: 60 }, format: 'csv', changes: true }, tNb), 'Snitt over 60 s, vanlig CSV, bare når den endrer seg');
  assert.equal(modeWord('interval', 30, t), 'One reading every 30 s');
  assert.equal(modeWord('every', null, tNb), 'Hver måling');
});
