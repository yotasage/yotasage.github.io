import test from 'node:test';
import assert from 'node:assert/strict';

import {
  chainOf, DEFAULT_SETTINGS, inherited, instrumentScope, isSet, modelScope, parseSettings, resolve, serializeSettings, setBacks, setStop, setView,
  showsBack, stopAfterMs, togglePin, TOOL,
} from './settings';

const M1 = chainOf('HMC8012', 'HMC8012:A1');
const M2 = chainOf('HMC8012', 'HMC8012:A2');
const P1 = chainOf('HMC8042', 'HMC8042:B1');

test('the defaults: SI prefixes, nothing pinned, ask after 10 minutes', () => {
  assert.deepEqual(resolve(DEFAULT_SETTINGS, 'units', M1), { value: 'si', from: TOOL });
  assert.deepEqual(resolve(DEFAULT_SETTINGS, 'pins', M1), { value: [], from: TOOL });
  assert.equal(stopAfterMs(DEFAULT_SETTINGS), 600000);
  assert.equal(showsBack(DEFAULT_SETTINGS, 'HMC8012:A1'), false);
});

test('units through the three levels, and back to inherit at each', () => {
  let s = setView(DEFAULT_SETTINGS, TOOL, 'units', 'base');
  assert.equal(resolve(s, 'units', M1).value, 'base');
  assert.equal(resolve(s, 'units', P1).value, 'base');
  s = setView(s, modelScope('HMC8012'), 'units', 'si');
  assert.deepEqual(resolve(s, 'units', M1), { value: 'si', from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'units', M2), { value: 'si', from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'units', P1), { value: 'base', from: TOOL });
  s = setView(s, instrumentScope('HMC8012:A2'), 'units', 'base');
  assert.deepEqual(resolve(s, 'units', M2), { value: 'base', from: 'i:HMC8012:A2' });
  assert.deepEqual(resolve(s, 'units', M1), { value: 'si', from: 'm:HMC8012' });
  // What each level would take from above.
  assert.deepEqual(inherited(s, 'units', M2, 'i:HMC8012:A2'), { value: 'si', from: 'm:HMC8012' });
  assert.deepEqual(inherited(s, 'units', M2, 'm:HMC8012'), { value: 'base', from: TOOL });
  assert.equal(isSet(s, 'units', 'i:HMC8012:A2'), true);
  assert.equal(isSet(s, 'units', 'i:HMC8012:A1'), false);
  s = setView(s, instrumentScope('HMC8012:A2'), 'units', undefined);
  assert.deepEqual(resolve(s, 'units', M2), { value: 'si', from: 'm:HMC8012' });
  assert.equal('i:HMC8012:A2' in s.levels, false);
  s = setView(s, modelScope('HMC8012'), 'units', undefined);
  assert.deepEqual(resolve(s, 'units', M2), { value: 'base', from: TOOL });
  assert.deepEqual(s.levels, {});
  s = setView(s, TOOL, 'units', undefined);
  assert.equal(resolve(s, 'units', M2).value, 'si');
});

test('pins through the three levels', () => {
  let s = setView(DEFAULT_SETTINGS, modelScope('HMC8012'), 'pins', ['rate']);
  assert.deepEqual(resolve(s, 'pins', M1), { value: ['rate'], from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'pins', M2), { value: ['rate'], from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'pins', P1), { value: [], from: TOOL });
  // One instrument's own list replaces the model's, in the order pinned.
  s = setView(s, instrumentScope('HMC8012:A1'), 'pins', togglePin(togglePin(resolve(s, 'pins', M1).value, 'size'), 'latency'));
  assert.deepEqual(resolve(s, 'pins', M1), { value: ['rate', 'size', 'latency'], from: 'i:HMC8012:A1' });
  assert.deepEqual(resolve(s, 'pins', M2).value, ['rate']);
  // An instrument may pin nothing although its model pins something.
  s = setView(s, instrumentScope('HMC8012:A2'), 'pins', []);
  assert.deepEqual(resolve(s, 'pins', M2), { value: [], from: 'i:HMC8012:A2' });
  // Units of the same level are untouched, and stay when the pins go back to inherit.
  s = setView(s, instrumentScope('HMC8012:A2'), 'units', 'base');
  s = setView(s, instrumentScope('HMC8012:A2'), 'pins', undefined);
  assert.deepEqual(resolve(s, 'pins', M2), { value: ['rate'], from: 'm:HMC8012' });
  assert.equal(resolve(s, 'units', M2).value, 'base');
  s = setView(s, instrumentScope('HMC8012:A1'), 'pins', undefined);
  assert.deepEqual(resolve(s, 'pins', M1).value, ['rate']);
  s = setView(s, modelScope('HMC8012'), 'pins', undefined);
  assert.deepEqual(resolve(s, 'pins', M1), { value: [], from: TOOL });
  assert.deepEqual(togglePin(['a', 'b', 'c'], 'b'), ['a', 'c']);
  assert.deepEqual(togglePin(['a'], 'b'), ['a', 'b']);
});

test('faces and the stop question', () => {
  let s = setBacks(DEFAULT_SETTINGS, ['HMC8012:A1'], true);
  assert.equal(showsBack(s, 'HMC8012:A1'), true);
  assert.equal(showsBack(s, 'HMC8012:A2'), false);
  s = setBacks(s, ['HMC8012:A1', 'HMC8012:A2', 'HMC8042:B1'], true);
  assert.deepEqual(s.backs, ['HMC8012:A1', 'HMC8012:A2', 'HMC8042:B1']);
  s = setBacks(s, ['HMC8012:A2'], false);
  assert.deepEqual(s.backs, ['HMC8012:A1', 'HMC8042:B1']);
  s = setStop(s, true, 30);
  assert.equal(stopAfterMs(s), 1800000);
  s = setStop(s, false, 30);
  assert.equal(stopAfterMs(s), Infinity);
  assert.equal(s.stopMinutes, 30);
  s = setStop(s, true, Number.NaN);
  assert.equal(s.stopMinutes, 30);
  s = setStop(s, true, -1);
  assert.equal(s.stopMinutes, 30);
  s = setStop(s, true, 0);
  assert.equal(stopAfterMs(s), 0);
});

test('storage: a round trip, and anything else falls back without an error', () => {
  let s = setView(DEFAULT_SETTINGS, TOOL, 'units', 'base');
  s = setView(s, modelScope('HMC8042'), 'pins', ['set1', 'firmware']);
  s = setView(s, instrumentScope('HMC8012:A1'), 'units', 'si');
  s = setStop(setBacks(s, ['HMC8012:A1'], true), false, 45);
  assert.deepEqual(parseSettings(serializeSettings(s)), s);
  for (const bad of [null, undefined, '', 'not json', '{', '[]', 'null', '3', '"x"', '{"v":2,"tool":{"units":"base"}}', '{"tool":{"units":"base"}}']) {
    assert.deepEqual(parseSettings(bad), DEFAULT_SETTINGS, String(bad));
  }
  // Fields of the wrong kind fall back one by one; the rest is kept.
  const odd = parseSettings(JSON.stringify({
    v: 1,
    tool: { units: 'furlongs', pins: 'rate' },
    levels: { 'm:HMC8012': { units: 'base', pins: ['rate', 7, 'rate', ''] }, 'm:X': { units: 3 }, 'i:Y': null, 'i:Z': { other: 1 } },
    backs: ['HMC8012:A1', 5, 'HMC8012:A1'],
    stopAsk: 'yes',
    stopMinutes: -3,
  }));
  assert.deepEqual(odd, {
    v: 1,
    tool: { units: 'si', pins: [] },
    levels: { 'm:HMC8012': { units: 'base', pins: ['rate'] } },
    backs: ['HMC8012:A1'],
    stopAsk: true,
    stopMinutes: 10,
  });
  assert.deepEqual(parseSettings('{"v":1}'), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings('{"v":1,"levels":[],"tool":7}'), DEFAULT_SETTINGS);
});
