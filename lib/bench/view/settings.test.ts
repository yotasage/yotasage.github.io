import test from 'node:test';
import assert from 'node:assert/strict';

import {
  chainOf, clearView, countSet, DEFAULT_SETTINGS, inherited, instrumentScope, isSet, modelScope, parseSettings, resolve, serializeSettings, setBacks, setStop, setView,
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
    tool: { units: 'si', pins: [], look: 'standard' },
    levels: { 'm:HMC8012': { units: 'base', pins: ['rate'] } },
    backs: ['HMC8012:A1'],
    stopAsk: true,
    stopMinutes: 10,
  });
  assert.deepEqual(parseSettings('{"v":1}'), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings('{"v":1,"levels":[],"tool":7}'), DEFAULT_SETTINGS);
});

test('the card look through the three levels, back to inherit at each, and cleared everywhere', () => {
  assert.deepEqual(resolve(DEFAULT_SETTINGS, 'look', M1), { value: 'standard', from: TOOL });
  let s = setView(DEFAULT_SETTINGS, TOOL, 'look', 'screen');
  assert.deepEqual(resolve(s, 'look', M1), { value: 'screen', from: TOOL });
  assert.deepEqual(resolve(s, 'look', P1), { value: 'screen', from: TOOL });
  s = setView(s, modelScope('HMC8012'), 'look', 'panel');
  assert.deepEqual(resolve(s, 'look', M1), { value: 'panel', from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'look', M2), { value: 'panel', from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'look', P1), { value: 'screen', from: TOOL });
  s = setView(s, instrumentScope('HMC8012:A2'), 'look', 'standard');
  assert.deepEqual(resolve(s, 'look', M2), { value: 'standard', from: 'i:HMC8012:A2' });
  assert.deepEqual(resolve(s, 'look', M1), { value: 'panel', from: 'm:HMC8012' });
  assert.deepEqual(inherited(s, 'look', M2, 'i:HMC8012:A2'), { value: 'panel', from: 'm:HMC8012' });
  assert.deepEqual(inherited(s, 'look', M2, 'm:HMC8012'), { value: 'screen', from: TOOL });
  assert.equal(isSet(s, 'look', 'i:HMC8012:A2'), true);
  assert.equal(isSet(s, 'look', 'i:HMC8012:A1'), false);
  assert.equal(countSet(s, 'look'), 2);
  // The look says nothing about the other settings of the same levels, and they nothing about it.
  s = setView(s, instrumentScope('HMC8012:A2'), 'units', 'base');
  assert.equal(resolve(s, 'look', M2).value, 'standard');
  assert.equal(countSet(s, 'units'), 1);
  // A round trip through the stored text keeps every level.
  const back = parseSettings(serializeSettings(s));
  assert.deepEqual(back, s);
  // One click back at each level.
  let u = setView(s, instrumentScope('HMC8012:A2'), 'look', undefined);
  assert.deepEqual(resolve(u, 'look', M2), { value: 'panel', from: 'm:HMC8012' });
  assert.equal(resolve(u, 'units', M2).value, 'base');
  u = setView(u, modelScope('HMC8012'), 'look', undefined);
  assert.deepEqual(resolve(u, 'look', M2), { value: 'screen', from: TOOL });
  assert.equal('m:HMC8012' in u.levels, false);
  u = setView(u, TOOL, 'look', undefined);
  assert.equal(resolve(u, 'look', M2).value, 'standard');
  // Cleared at every level at once: the units of the same level stay.
  const c = clearView(s, 'look');
  assert.equal(countSet(c, 'look'), 0);
  assert.deepEqual(resolve(c, 'look', M2), { value: 'screen', from: TOOL });
  assert.deepEqual(resolve(c, 'units', M2), { value: 'base', from: 'i:HMC8012:A2' });
  assert.equal(clearView(c, 'look'), c);
});

test('a stored look that is none of the three is not taken, and settings stored before the look read as Standard', () => {
  const old = '{"v":1,"tool":{"units":"base","pins":["rows"]},"levels":{"m:HMC8042":{"units":"si"}},"backs":[],"stopAsk":true,"stopMinutes":10}';
  const s = parseSettings(old);
  assert.equal(s.tool.look, 'standard');
  assert.equal(s.tool.units, 'base');
  assert.deepEqual(resolve(s, 'look', P1), { value: 'standard', from: TOOL });
  const bad = parseSettings('{"v":1,"tool":{"look":"lcd"},"levels":{"m:HMC8012":{"look":7},"i:HMC8012:A1":{"look":"panel"}}}');
  assert.equal(bad.tool.look, 'standard');
  assert.equal('m:HMC8012' in bad.levels, false);
  assert.deepEqual(resolve(bad, 'look', M1), { value: 'panel', from: 'i:HMC8012:A1' });
  assert.equal(resolve(bad, 'look', M2).value, 'standard');
});
