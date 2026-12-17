import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_PLAN, estimateBytesPerHour, type LogPlan, planRefusal } from '../log/plan';
import { chainOf, DEFAULT_SETTINGS, instrumentScope, modelScope, overrides, parseSettings, planLevels, resolve, serializeSettings, setView, TOOL } from './settings';
import { droppedStops, parseAfter, parseClock, PLAN_VALUES, planFromValue, planValue, readKept, sizeOf, syncKept } from './logPlan';

test('M2 every choice of the list is a plan the worker takes, and back; a mean is plain CSV; BL553 the two on-change plans', () => {
  assert.equal(PLAN_VALUES.length, 10, 'BL553: two of every reading only when it changes');
  for (const v of PLAN_VALUES) {
    const p = planFromValue(v) as LogPlan;
    assert.equal(planRefusal(p), '', v);
    assert.equal(planValue(p), v);
    if (p.rate.kind === 'mean') assert.equal(p.format, 'csv', v);
  }
  assert.equal(planValue(DEFAULT_PLAN), 'every-hmc');
  for (const bad of ['', 'mean-3', 'mean-', 'every', 'mean-10s', 'hmc']) assert.equal(planFromValue(bad), undefined, bad);
});

test('M2 the plan goes through the tool, model and instrument levels, is stored and listed among those that differ', () => {
  const mean10 = planFromValue('mean-10') as LogPlan;
  const csv = planFromValue('every-csv') as LogPlan;
  const chain = chainOf('HMC8012', 'HMC8012:A1');
  assert.deepEqual(resolve(DEFAULT_SETTINGS, 'plan', chain).value, DEFAULT_PLAN);
  let s = setView(DEFAULT_SETTINGS, modelScope('HMC8012'), 'plan', csv);
  s = setView(s, instrumentScope('HMC8012:A1'), 'plan', mean10);
  assert.deepEqual(resolve(s, 'plan', chain), { value: mean10, from: instrumentScope('HMC8012:A1') });
  assert.deepEqual(resolve(s, 'plan', chainOf('HMC8012', 'HMC8012:A2')).value, csv);
  assert.deepEqual(resolve(s, 'plan', chainOf('HMC8042', 'HMC8042:B1')), { value: DEFAULT_PLAN, from: TOOL });
  assert.deepEqual(parseSettings(serializeSettings(s)), s);
  assert.deepEqual(overrides(s).map((o) => `${o.key} ${o.name}`), ['HMC8012:A1 plan']);
  // A stored plan that is not one (a mean in the HMC format, an interval not offered) is left out.
  const odd = parseSettings(JSON.stringify({ v: 1, tool: { plan: { rate: { kind: 'mean', intervalS: 10 }, format: 'hmc' } }, levels: { 'i:X': { plan: { rate: { kind: 'mean', intervalS: 7 }, format: 'csv' } } } }));
  assert.deepEqual(odd.tool.plan, DEFAULT_PLAN);
  assert.deepEqual(odd.levels, {});
});

test('M2 the size an hour of a plan not sent yet follows the worker figure and the rate', () => {
  const meter = { model: 'HMC8012', plan: DEFAULT_PLAN, estimateBytesPerHour: 0, meter: { rate: 'MED' }, supply: null };
  assert.equal(sizeOf(meter, DEFAULT_PLAN), 0, 'nothing known, nothing shown');
  meter.estimateBytesPerHour = estimateBytesPerHour('HMC8012', DEFAULT_PLAN.rate, 'hmc', 10, '-5.77011919E+00');
  assert.equal(sizeOf(meter, DEFAULT_PLAN), meter.estimateBytesPerHour);
  const sizes = ['every-csv', 'mean-1', 'mean-10', 'mean-60'].map((v) => sizeOf(meter, planFromValue(v) as LogPlan));
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] < sizes[i - 1], `${sizes}`);
  // With the typical reading the worker's figure and the page's are the same.
  const csv = planFromValue('every-csv') as LogPlan;
  const typical = { ...meter, estimateBytesPerHour: estimateBytesPerHour('HMC8012', DEFAULT_PLAN.rate, 'hmc', 10, '-5.77011919E+00') };
  assert.ok(Math.abs(sizeOf(typical, csv) / estimateBytesPerHour('HMC8012', csv.rate, 'csv', 10) - 1) < 0.02);
  const supply = { model: 'HMC8042', plan: DEFAULT_PLAN, estimateBytesPerHour: 3600 * 40, meter: null, supply: { anyLive: true } };
  assert.ok(sizeOf(supply, planFromValue('mean-10') as LogPlan) < supply.estimateBytesPerHour / 2);
  assert.equal(sizeOf({ ...supply, supply: { anyLive: false } }, DEFAULT_PLAN), 0, 'every output off: no rows');
});

test('M2 stop after h:mm and stop at hh:mm are read, and a stop time a reload dropped is found', () => {
  assert.equal(parseAfter('0:01'), 60_000);
  assert.equal(parseAfter(' 1:30 '), 90 * 60_000);
  assert.equal(parseAfter('168:00'), 7 * 86_400_000);
  for (const bad of ['0:00', '1:60', '1', '1:5', 'a:bc', '169:00', '']) assert.equal(parseAfter(bad), null, bad);
  assert.deepEqual(parseClock('14:05'), { h: 14, m: 5 });
  assert.deepEqual(parseClock('09:30:15'), { h: 9, m: 30 });
  for (const bad of ['24:00', '1:5', '', 'x']) assert.equal(parseClock(bad), null, bad);
  const kept = syncKept(5000, [['A', 7000], ['B', null], ['C', 900]]);
  assert.deepEqual(kept, { run: 5000, each: { A: 7000, C: 900 } });
  assert.deepEqual(readKept(JSON.stringify(kept)), kept);
  assert.deepEqual(droppedStops(kept, 1000), [5000, 7000]);
  assert.deepEqual(droppedStops(kept, 8000), []);
  for (const bad of [null, '', '{', '[]', '{"run":"x","each":[1]}']) assert.deepEqual(droppedStops(readKept(bad), 0), [], String(bad));
});

test('BL530 planLevels: the tool\'s plan and those set for a model or an instrument, as the worker\'s `plans` takes them', () => {
  const mean10: LogPlan = { rate: { kind: 'mean', intervalS: 10 }, format: 'csv' };
  const csv: LogPlan = { rate: { kind: 'every' }, format: 'csv' };
  assert.deepEqual(planLevels(DEFAULT_SETTINGS), { tool: DEFAULT_PLAN, models: {}, keys: {} });
  let s = setView(DEFAULT_SETTINGS, TOOL, 'plan', csv);
  s = setView(s, modelScope('HMC8012'), 'plan', mean10);
  s = setView(s, instrumentScope('HMC8042:029979958'), 'plan', DEFAULT_PLAN);
  s = setView(s, instrumentScope('HMC8012:029645241'), 'units', 'base');
  assert.deepEqual(planLevels(s), { tool: csv, models: { HMC8012: mean10 }, keys: { 'HMC8042:029979958': DEFAULT_PLAN } });
});
