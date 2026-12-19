import test from 'node:test';
import assert from 'node:assert/strict';
import { debugSettings } from '../../debuglog/settings';

import {
  anyLive, anyPacked, canFolder, canLive, COMPRESS_KINDS, DEFAULT_POLICY, isDefaultPolicy, packsFinished, packsLive, policyFromOld, policyText, setMode,
} from '../log/compressPolicy';
import { FILE_KINDS } from './fileFilter';

import { type ControlAction, isOutputAction, requestControl } from './control';
import { allKeyIds, arrowKind, frontOf, type FrontState, functionKey, keyAction, METER_FRONT, SIDE_KEYS, softKeys, SUPPLY_FRONT } from './fronts';
import { RunStats } from './stats';
import {
  chainOf,
  clearOverride,
  clearOverrides,
  clearView,
  LOOKS,
  overrides,
  countSet,
  DEFAULT_SETTINGS,
  inherited,
  instrumentScope,
  isSet,
  modelScope,
  parseSettings,
  resolve,
  serializeSettings,
  setBacks,
  setConnectOnLoad,
  setCompression,
  setZoom,
  setReconnect,
  setStop,
  setView,
  showsBack,
  stopAfterMs,
  togglePin,
  TOOL,
  trendKeepMinutes,
  trendMinutes,
  densityFor,
  detailsFor,
  detailsOf,
  setDetails,
  densityOf,
  setDensity,
  setPageView,
  setShown,
  shownOf,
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
    tool: { units: 'si', pins: [], look: 'screen', plan: { rate: { kind: 'every' }, format: 'hmc' }, trend: 1, trendBack: 15 },
    levels: { 'm:HMC8012': { units: 'base', pins: ['rate'] } },
    backs: ['HMC8012:A1'],
    stopAsk: true,
    stopMinutes: 10,
    view: 'cards',
    density: null,
    shown: '',
    details: null,
    connectOnLoad: false,
    reconnect: true,
    cardOrder: [],
    frontOrder: [],
    filesSort: { by: 'date', desc: true },
    compression: DEFAULT_POLICY,
    debug: debugSettings(),
    zoom: null,
  });
  assert.deepEqual(parseSettings('{"v":1}'), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings('{"v":1,"levels":[],"tool":7}'), DEFAULT_SETTINGS);
});

test('the card look through the three levels, back to inherit at each, and cleared everywhere', () => {
  assert.deepEqual(resolve(DEFAULT_SETTINGS, 'look', M1), { value: 'screen', from: TOOL });
  let s = setView(DEFAULT_SETTINGS, TOOL, 'look', 'screen');
  assert.deepEqual(resolve(s, 'look', M1), { value: 'screen', from: TOOL });
  assert.deepEqual(resolve(s, 'look', P1), { value: 'screen', from: TOOL });
  s = setView(s, modelScope('HMC8012'), 'look', 'standard');
  assert.deepEqual(resolve(s, 'look', M1), { value: 'standard', from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'look', M2), { value: 'standard', from: 'm:HMC8012' });
  assert.deepEqual(resolve(s, 'look', P1), { value: 'screen', from: TOOL });
  s = setView(s, instrumentScope('HMC8012:A2'), 'look', 'screen');
  assert.deepEqual(resolve(s, 'look', M2), { value: 'screen', from: 'i:HMC8012:A2' });
  assert.deepEqual(resolve(s, 'look', M1), { value: 'standard', from: 'm:HMC8012' });
  assert.deepEqual(inherited(s, 'look', M2, 'i:HMC8012:A2'), { value: 'standard', from: 'm:HMC8012' });
  assert.deepEqual(inherited(s, 'look', M2, 'm:HMC8012'), { value: 'screen', from: TOOL });
  assert.equal(isSet(s, 'look', 'i:HMC8012:A2'), true);
  assert.equal(isSet(s, 'look', 'i:HMC8012:A1'), false);
  assert.equal(countSet(s, 'look'), 2);
  // The look says nothing about the other settings of the same levels, and they nothing about it.
  s = setView(s, instrumentScope('HMC8012:A2'), 'units', 'base');
  assert.equal(resolve(s, 'look', M2).value, 'screen');
  assert.equal(countSet(s, 'units'), 1);
  // A round trip through the stored text keeps every level.
  const back = parseSettings(serializeSettings(s));
  assert.deepEqual(back, s);
  // One click back at each level.
  let u = setView(s, instrumentScope('HMC8012:A2'), 'look', undefined);
  assert.deepEqual(resolve(u, 'look', M2), { value: 'standard', from: 'm:HMC8012' });
  assert.equal(resolve(u, 'units', M2).value, 'base');
  u = setView(u, modelScope('HMC8012'), 'look', undefined);
  assert.deepEqual(resolve(u, 'look', M2), { value: 'screen', from: TOOL });
  assert.equal('m:HMC8012' in u.levels, false);
  u = setView(setView(u, TOOL, 'look', 'standard'), TOOL, 'look', undefined);
  assert.equal(resolve(u, 'look', M2).value, 'screen'); // the default
  // Cleared at every level at once: the units of the same level stay.
  const c = clearView(s, 'look');
  assert.equal(countSet(c, 'look'), 0);
  assert.deepEqual(resolve(c, 'look', M2), { value: 'screen', from: TOOL });
  assert.deepEqual(resolve(c, 'units', M2), { value: 'base', from: 'i:HMC8012:A2' });
  assert.equal(clearView(c, 'look'), c);
});

test('a stored look that is neither of the two is not taken, and settings stored before the look read as Screen (the default)', () => {
  const old = '{"v":1,"tool":{"units":"base","pins":["rows"]},"levels":{"m:HMC8042":{"units":"si"}},"backs":[],"stopAsk":true,"stopMinutes":10}';
  const s = parseSettings(old);
  assert.equal(s.tool.look, 'screen');
  assert.equal(s.tool.units, 'base');
  assert.deepEqual(resolve(s, 'look', P1), { value: 'screen', from: TOOL });
  const bad = parseSettings('{"v":1,"tool":{"look":"lcd"},"levels":{"m:HMC8012":{"look":7},"i:HMC8012:A1":{"look":"screen"}}}');
  assert.equal(bad.tool.look, 'screen');
  assert.equal('m:HMC8012' in bad.levels, false);
  assert.deepEqual(resolve(bad, 'look', M1), { value: 'screen', from: 'i:HMC8012:A1' });
  assert.equal(resolve(bad, 'look', M2).value, 'screen');
});

test('the Front panel look of step U3 is gone: stored at the tool, a model or an instrument, it reads as Screen', () => {
  assert.deepEqual(LOOKS, ['standard', 'screen']);
  // At the tool only: every card is a Screen.
  const tool = parseSettings('{"v":1,"tool":{"look":"panel","units":"base"}}');
  assert.equal(tool.tool.look, 'screen');
  assert.equal(tool.tool.units, 'base');
  assert.deepEqual(resolve(tool, 'look', M1), { value: 'screen', from: TOOL });
  // At a model, under a Standard tool: that model's cards are Screens, the others stay.
  const model = parseSettings('{"v":1,"tool":{"look":"standard"},"levels":{"m:HMC8012":{"look":"panel","pins":["rate"]}}}');
  assert.deepEqual(resolve(model, 'look', M1), { value: 'screen', from: 'm:HMC8012' });
  assert.deepEqual(resolve(model, 'pins', M1), { value: ['rate'], from: 'm:HMC8012' });
  assert.deepEqual(resolve(model, 'look', P1), { value: 'standard', from: TOOL });
  // At one instrument: it stays that instrument's own look (it does not fall back to its model's).
  const one = parseSettings('{"v":1,"levels":{"m:HMC8012":{"look":"standard"},"i:HMC8012:A2":{"look":"panel"}}}');
  assert.deepEqual(resolve(one, 'look', M2), { value: 'screen', from: 'i:HMC8012:A2' });
  assert.deepEqual(resolve(one, 'look', M1), { value: 'standard', from: 'm:HMC8012' });
  // All three at once, and what is written back no longer says it.
  const all = parseSettings('{"v":1,"tool":{"look":"panel"},"levels":{"m:HMC8042":{"look":"panel"},"i:HMC8042:B1":{"look":"panel"}}}');
  assert.equal(all.tool.look, 'screen');
  assert.deepEqual(all.levels, { 'm:HMC8042': { look: 'screen' }, 'i:HMC8042:B1': { look: 'screen' } });
  assert.equal(serializeSettings(all).includes('panel'), false);
  assert.deepEqual(parseSettings(serializeSettings(all)), all);
});

test('the instruments that differ: every setting an instrument has of its own, cleared one at a time or all at once', () => {
  assert.deepEqual(overrides(DEFAULT_SETTINGS), []);
  assert.equal(clearOverrides(DEFAULT_SETTINGS), DEFAULT_SETTINGS);
  // The tool's and a model's settings are not an instrument's; nor is the face its card shows.
  let s = setView(DEFAULT_SETTINGS, TOOL, 'units', 'base');
  s = setView(s, modelScope('HMC8012'), 'look', 'screen');
  s = setBacks(s, ['HMC8012:A1'], true);
  assert.deepEqual(overrides(s), []);
  assert.equal(clearOverrides(s), s);
  s = setView(s, instrumentScope('HMC8042:B1'), 'pins', ['rate', 'latency']);
  s = setView(s, instrumentScope('HMC8012:A2'), 'look', 'standard');
  s = setView(s, instrumentScope('HMC8012:A2'), 'units', 'si');
  s = setView(s, instrumentScope('HMC8012:A1'), 'pins', []);
  // By instrument, and within one in the settings' order; `above` is where the setting comes from once cleared.
  assert.deepEqual(overrides(s), [
    { key: 'HMC8012:A1', model: 'HMC8012', serial: 'A1', name: 'pins', value: [], above: TOOL },
    { key: 'HMC8012:A2', model: 'HMC8012', serial: 'A2', name: 'units', value: 'si', above: TOOL },
    { key: 'HMC8012:A2', model: 'HMC8012', serial: 'A2', name: 'look', value: 'standard', above: 'm:HMC8012' },
    { key: 'HMC8042:B1', model: 'HMC8042', serial: 'B1', name: 'pins', value: ['rate', 'latency'], above: TOOL },
  ]);
  for (const o of overrides(s)) assert.equal(o.above, inherited(s, o.name, chainOf(o.model, o.key), instrumentScope(o.key)).from);
  // The list is the same after the stored text.
  assert.deepEqual(overrides(parseSettings(serializeSettings(s))), overrides(s));
  // One cleared: the instrument's other setting stays, and it takes its model's look.
  const one = clearOverride(s, 'HMC8012:A2', 'look');
  assert.deepEqual(overrides(one).map((o) => `${o.key} ${o.name}`), ['HMC8012:A1 pins', 'HMC8012:A2 units', 'HMC8042:B1 pins']);
  assert.deepEqual(resolve(one, 'look', M2), { value: 'screen', from: 'm:HMC8012' });
  assert.equal(clearOverride(one, 'HMC8012:A2', 'look'), one);
  assert.equal(clearOverride(one, 'HMC8012:nobody', 'units'), one);
  // The last of an instrument: its level is gone.
  assert.equal('i:HMC8012:A1' in clearOverride(one, 'HMC8012:A1', 'pins').levels, false);
  // All cleared: the models', the tool's and the faces stay.
  const none = clearOverrides(s);
  assert.deepEqual(overrides(none), []);
  assert.deepEqual(none.levels, { 'm:HMC8012': { look: 'screen' } });
  assert.equal(none.tool.units, 'base');
  assert.deepEqual(none.backs, ['HMC8012:A1']);
  assert.deepEqual(resolve(none, 'pins', P1), { value: [], from: TOOL });
  // A key without a serial, and a serial with a colon in it.
  const odd = setView(setView(DEFAULT_SETTINGS, instrumentScope('LONE'), 'units', 'base'), instrumentScope('X:1:2'), 'units', 'base');
  assert.deepEqual(overrides(odd).map((o) => [o.model, o.serial]), [['LONE', ''], ['X', '1:2']]);
});

// ---- Step U4: the bench view's keys, the control seam and the running statistics (control.ts, fronts.ts,
// stats.ts). They are in this file and not one of their own because `scripts/run-unit-tests.mjs` hands every test
// file to node on one command line, and with one more file that line passes Windows' limit of 32 767 characters
// on this workstation (docs/bench/notes-U4.md, "Open"). Move them out once the runner passes a pattern.

const STATE: FrontState = { nullOn: false, armed: [true, false], master: false, channel: 2 };

test('the fronts: twelve block keys each with the manuals\' legends, and the side column', () => {
  assert.deepEqual(METER_FRONT.block.map((k) => k.legend), ['DC V', 'AC V', 'Ω', 'DC I', 'AC I', 'CAP', 'SENSOR', '', 'MEAS', 'HOLD', 'NULL', 'TRIG']);
  assert.deepEqual(SUPPLY_FRONT.block.map((k) => k.legend + (k.legend2 !== undefined ? ` ${k.legend2}` : '')), ['CH1', 'CH2', 'USER 1', 'CH1 ON/OFF', 'CH2 ON/OFF', 'USER 2', 'ARB', 'ADV', 'MEAS', 'MASTER ON/OFF', 'TRACK', 'TRIG']);
  assert.deepEqual(METER_FRONT.block.map((k) => k.shift).join(''), '7894561230.−');
  assert.deepEqual(SIDE_KEYS.map((k) => k.id), ['setup', 'save', 'help', 'shift']);
  assert.deepEqual(SUPPLY_FRONT.block.filter((k) => k.output).map((k) => k.id), ['out1', 'out2', 'master']);
  assert.equal(METER_FRONT.block.some((k) => k.output), false);
});

test('every control key has an action, no view, local or link key has one, and every action is refused', () => {
  for (const kind of ['meter', 'supply'] as const) {
    const kinds = new Map<string, string>();
    for (const key of [...frontOf(kind).block, ...SIDE_KEYS]) kinds.set(key.id, key.kind);
    for (const id of ['up', 'down', 'left', 'right', 'knob']) kinds.set(id, arrowKind(kind, id));
    for (const page of [0, 1]) for (const sensor of [false, true]) for (const key of softKeys(kind, 'main', page, true, false, sensor)) if (key !== null) kinds.set(key.id, key.kind);
    if (kind === 'meter') for (const on of [false, true]) for (const key of softKeys(kind, 'meas', 0, true, on)) if (key !== null) kinds.set(key.id, key.kind);
    kinds.set('back', 'view');
    kinds.set('standby', 'local');
    assert.deepEqual([...kinds.keys()].sort(), allKeyIds(kind).sort());
    for (const [id, what] of kinds) {
      const action = keyAction(kind, id, STATE);
      assert.equal(action !== null, what === 'control', `${kind} ${id}`);
      if (action !== null) assert.deepEqual(requestControl('HMC:1', action), { ok: false, reason: 'read-only' });
    }
  }
});

test('toggles ask for the other state, soft keys act on the page\'s channel, and the output actions are marked', () => {
  assert.deepEqual(keyAction('supply', 'out1', STATE), { kind: 'supply.output', channel: 1, on: false });
  assert.deepEqual(keyAction('supply', 'out2', STATE), { kind: 'supply.output', channel: 2, on: true });
  assert.deepEqual(keyAction('supply', 'master', STATE), { kind: 'supply.master', on: true });
  assert.deepEqual(keyAction('supply', 'volt', STATE), { kind: 'supply.voltage', channel: 2 });
  assert.deepEqual(keyAction('meter', 'null', STATE), { kind: 'meter.null', on: true });
  assert.deepEqual(keyAction('meter', 'acv', STATE), { kind: 'meter.function', value: 'VOLT:AC' });
  assert.equal(keyAction('meter', 'up', STATE), null);
  assert.deepEqual(keyAction('supply', 'up', STATE), { kind: 'panel.arrow', dir: 'up' });
  const outputs: ControlAction[] = [{ kind: 'supply.output', channel: 1, on: true }, { kind: 'supply.master', on: false }, { kind: 'supply.allOff' }];
  for (const a of outputs) assert.equal(isOutputAction(a), true);
  assert.equal(isOutputAction({ kind: 'meter.hold' }), false);
  assert.deepEqual(requestControl('', { kind: 'supply.allOff' }), { ok: false, reason: 'read-only' });
  // The knob's detents (step U5): a typed action each way, refused like every other.
  for (const steps of [1, -3]) assert.deepEqual(requestControl('HMC8012:1', { kind: 'knob.step', steps }), { ok: false, reason: 'read-only' });
});

test('the lit function key, and the soft keys by menu, page and link', () => {
  assert.deepEqual(['VOLT', 'volt:ac', 'CURR', 'CURR:AC', 'RES', 'FRES', 'CAP', 'TEMP', 'DIOD', 'CONT', 'FREQ'].map(functionKey), ['dcv', 'acv', 'dci', 'aci', 'ohm', 'ohm', 'cap', 'sensor', 'diode', 'diode', '']);
  assert.deepEqual(softKeys('meter', 'main', 0, true, false).map((x) => x?.label), ['Auto Range', 'Range Up', 'Range Down', '2nd Function', 'PAGE 1|2']);
  assert.deepEqual(softKeys('meter', 'main', 1, true, false).map((x) => x?.label), ['ADC Rate', 'Auto Zero', 'Input Imp.', 'Pause Read', 'PAGE 2|2']);
  assert.equal(softKeys('meter', 'main', 1, false, false)[3]?.label, 'Resume Read');
  assert.deepEqual(softKeys('meter', 'meas', 0, true, false).map((x) => x?.id), ['stats', undefined, 'limit', 'logging', 'power']);
  assert.deepEqual(softKeys('meter', 'meas', 0, true, true).map((x) => x?.id), ['stats', 'stats.reset', 'limit', 'logging', 'power']);
  assert.deepEqual(softKeys('supply', 'main', 0, true, false).map((x) => x?.label), ['Voltage', 'Current', 'Arb', 'Fuse', 'PAGE 1|2']);
  assert.deepEqual(softKeys('supply', 'main', 1, true, false).map((x) => x?.id), [undefined, undefined, undefined, 'link', 'page']);
  // BL566b (D-S8): a meter on SENSOR has the meter's own SENSOR menu, PAGE where the meter leaves the fifth place empty.
  assert.deepEqual(softKeys('meter', 'main', 0, true, false, true).map((x) => x?.label), ['PT Type', 'Connection', 'Unit', 'Null', 'PAGE 1|2']);
  assert.deepEqual(softKeys('meter', 'main', 1, true, false, true).map((x) => x?.id), ['rate', undefined, undefined, 'link', 'page']);
  assert.deepEqual(softKeys('meter', 'main', 0, true, false, true).slice(0, 4).map((x) => x?.kind), ['control', 'control', 'control', 'control']);
  assert.deepEqual(keyAction('meter', 'sens.wires', STATE), { kind: 'meter.sensor', what: 'wires' });
});

test('the bench view\'s settings: cards by default, the density by width until chosen, the shown instrument', () => {
  assert.equal(DEFAULT_SETTINGS.view, 'cards');
  assert.equal(DEFAULT_SETTINGS.density, null);
  assert.deepEqual([320, 390, 759, 760, 1024, 1179, 1180, 1280, 1920].map(densityFor), ['single', 'single', 'single', 'one', 'one', 'one', 'one', 'one', 'two']);
  assert.deepEqual([1499, 1500, 1699, 1700].map((w) => `${densityFor(w)} ${detailsFor(w)}`), ['one false', 'two false', 'two false', 'two true']);
  assert.deepEqual([detailsOf(DEFAULT_SETTINGS, 1280), detailsOf(setDetails(DEFAULT_SETTINGS, true), 1280), detailsOf(setDetails(DEFAULT_SETTINGS, false), 1920), parseSettings('{"v":1,"details":true}').details, parseSettings('{"v":1,"details":"x"}').details], [false, true, false, true, null]);
  let s = setPageView(DEFAULT_SETTINGS, 'bench');
  assert.equal(densityOf(s, 390), 'single');
  assert.equal(densityOf(s, 1280), 'one');
  assert.equal(densityOf(s, 1600), 'two');
  s = setDensity(s, 'one');
  assert.equal(densityOf(s, 390), 'one');
  assert.equal(densityOf(s, 1920), 'one');
  s = setShown(s, 'HMC8042:2');
  assert.equal(shownOf(s, ['HMC8012:1', 'HMC8042:2']), 'HMC8042:2');
  assert.equal(shownOf(s, ['HMC8012:1']), 'HMC8012:1');
  assert.equal(shownOf(s, []), '');
  assert.deepEqual(parseSettings(serializeSettings(s)), s);
  assert.equal(densityOf(setDensity(s, null), 1600), 'two');
  assert.equal(setPageView(s, 'bench'), s);
  // Stored before the bench view, or with values that are none of its own: the cards, the width's density.
  const old = parseSettings('{"v":1,"tool":{"units":"base"}}');
  assert.deepEqual([old.view, old.density, old.shown], ['cards', null, '']);
  const bad = parseSettings('{"v":1,"view":"rack","density":"three","shown":7}');
  assert.deepEqual([bad.view, bad.density, bad.shown], ['cards', null, '']);
});

test('running statistics: against sums written out, a repeated time stamp counted once, reset', () => {
  const st = new RunStats();
  assert.equal(st.count, 0);
  assert.ok(Number.isNaN(st.sd) && Number.isNaN(st.peak));
  const xs = [1.5, -2, 4, 4, 0.25];
  xs.forEach((x, i) => st.add(100 + i, x));
  st.add(104, 99);
  st.add(200, NaN);
  st.add(0, 5);
  assert.equal(st.count, 5);
  assert.equal(st.min, -2);
  assert.equal(st.max, 4);
  assert.equal(st.peak, 6);
  assert.ok(Math.abs(st.mean - 7.75 / 5) < 1e-12);
  // Σ(x − 1.55)² = 0.0025 + 12.6025 + 6.0025 + 6.0025 + 1.69 = 26.3; / 4 = 6.575.
  assert.ok(Math.abs(st.sd - Math.sqrt(6.575)) < 1e-12);
  st.reset();
  st.add(300, 3);
  assert.deepEqual([st.count, st.min, st.max, st.mean], [1, 3, 3, 3]);
  assert.ok(Number.isNaN(st.sd));
});

test('K3 Connect on load (D66): off by default, kept through storage, off when stored as anything but true', () => {
  assert.equal(DEFAULT_SETTINGS.connectOnLoad, false);
  assert.equal(parseSettings(null).connectOnLoad, false);
  assert.equal(parseSettings('{"v":1,"tool":{},"stopAsk":true,"stopMinutes":10}').connectOnLoad, false);
  const on = setConnectOnLoad(DEFAULT_SETTINGS, true);
  assert.equal(on.connectOnLoad, true);
  assert.equal(setConnectOnLoad(on, true), on);
  assert.equal(parseSettings(serializeSettings(on)).connectOnLoad, true);
  assert.equal(setConnectOnLoad(on, false).connectOnLoad, false);
  for (const v of ['"true"', '1', 'null', '{}']) assert.equal(parseSettings(`{"v":1,"connectOnLoad":${v}}`).connectOnLoad, false);
});

test('C7c a trend\'s length: older saved settings take one minute, the tool\'s and an instrument\'s own are kept, odd values are not', () => {
  const old = parseSettings(JSON.stringify({ v: 1, tool: { units: 'base' }, levels: { 'i:HMC8012:A1': { look: 'standard' } } }));
  assert.equal(old.tool.trend, 1);
  assert.equal(trendMinutes(old, 'HMC8012:A1'), 1);
  let s = setView(old, TOOL, 'trend', 15);
  s = setView(s, instrumentScope('HMC8012:A2'), 'trend', 120);
  const back = parseSettings(serializeSettings(s));
  assert.equal(trendMinutes(back, 'HMC8012:A1'), 15, 'the tool\'s length');
  assert.equal(trendMinutes(back, 'HMC8012:A2'), 120, 'its own');
  assert.equal(resolve(back, 'trend', chainOf('HMC8012', 'HMC8012:A2')).from, instrumentScope('HMC8012:A2'));
  const odd = parseSettings(JSON.stringify({ v: 1, tool: { trend: 0 }, levels: { 'i:X:1': { trend: 1441 }, 'i:X:2': { trend: '5' }, 'i:X:3': { trend: 89.6 } } }));
  assert.equal(odd.tool.trend, 1);
  assert.equal(odd.levels['i:X:1'], undefined);
  assert.equal(odd.levels['i:X:2'], undefined);
  assert.equal(trendMinutes(odd, 'X:3'), 90);
  assert.deepEqual(overrides(back).map((o) => `${o.key} ${o.name} ${String(o.value)}`), ['HMC8012:A1 look standard', 'HMC8012:A2 trend 120']);
});

test('BL567 two trend windows: under the display a minute and on the turned side 15 minutes by default, a length saved before BL567 is the one under the display, the core keeps the longer', () => {
  const fresh = parseSettings(null);
  assert.equal(trendMinutes(fresh, 'HMC8012:A1'), 1);
  assert.equal(trendMinutes(fresh, 'HMC8012:A1', 'trendBack'), 15);
  assert.equal(trendKeepMinutes(fresh, 'HMC8012:A1'), 15);
  // Saved by C7c: one `trend` for both, at the tool and on an instrument.
  const old = parseSettings(JSON.stringify({ v: 1, tool: { trend: 5 }, levels: { 'i:HMC8012:A2': { trend: 60 }, 'm:HMC8042': { trend: 30 } } }));
  assert.equal(old.tool.trend, 5, 'the old length is the one under the display');
  assert.equal(old.tool.trendBack, 15, 'the turned side takes its default');
  assert.equal(trendMinutes(old, 'HMC8012:A1'), 5);
  assert.equal(trendMinutes(old, 'HMC8012:A1', 'trendBack'), 15);
  assert.equal(trendKeepMinutes(old, 'HMC8012:A1'), 15);
  assert.equal(trendMinutes(old, 'HMC8012:A2'), 60);
  assert.equal(trendKeepMinutes(old, 'HMC8012:A2'), 60, 'the longer of its own 60 and the tool\'s 15');
  assert.equal(trendMinutes(old, 'HMC8042:S1'), 30, 'the model\'s level');
  // Each window set on its own level; overrides list both; odd values dropped.
  let s = setView(old, instrumentScope('HMC8012:A1'), 'trendBack', 120);
  s = setView(s, 'm:HMC8042', 'trendBack', 2);
  const back = parseSettings(serializeSettings(s));
  assert.equal(trendMinutes(back, 'HMC8012:A1'), 5);
  assert.equal(trendMinutes(back, 'HMC8012:A1', 'trendBack'), 120);
  assert.equal(trendKeepMinutes(back, 'HMC8012:A1'), 120);
  assert.equal(trendKeepMinutes(back, 'HMC8042:S1'), 30, 'the model\'s 30 under the display against its 2 on the turned side');
  assert.equal(resolve(back, 'trendBack', chainOf('HMC8012', 'HMC8012:A1')).from, instrumentScope('HMC8012:A1'));
  assert.deepEqual(overrides(back).map((o) => `${o.key} ${o.name} ${String(o.value)}`), ['HMC8012:A1 trendBack 120', 'HMC8012:A2 trend 60']);
  const odd = parseSettings(JSON.stringify({ v: 1, tool: { trendBack: 0 }, levels: { 'i:X:1': { trendBack: 1441 }, 'i:X:2': { trendBack: 59.6 } } }));
  assert.equal(odd.tool.trendBack, 15);
  assert.equal(odd.levels['i:X:1'], undefined);
  assert.equal(trendMinutes(odd, 'X:2', 'trendBack'), 60);
});

test('G3 Reconnect after a reload: on by default and in settings stored before it, off only when stored as false, independent of Connect on load', () => {
  assert.equal(DEFAULT_SETTINGS.reconnect, true);
  assert.equal(parseSettings(null).reconnect, true);
  assert.equal(parseSettings('{"v":1,"tool":{},"stopAsk":true,"stopMinutes":10,"connectOnLoad":true}').reconnect, true);
  const off = setReconnect(DEFAULT_SETTINGS, false);
  assert.equal(off.reconnect, false);
  assert.equal(off.connectOnLoad, false);
  assert.equal(setReconnect(off, false), off, 'no change: the same object');
  assert.equal(parseSettings(serializeSettings(off)).reconnect, false);
  assert.equal(parseSettings(serializeSettings(setReconnect(off, true))).reconnect, true);
  for (const v of ['"false"', '0', 'null', '{}']) assert.equal(parseSettings(`{"v":1,"reconnect":${v}}`).reconnect, true);
  const both = setConnectOnLoad(off, true);
  assert.deepEqual([both.connectOnLoad, both.reconnect], [true, false]);
});

test('BL558 compression per file type: the defaults are what BL552 and L3 did; the two switches stored before it map into the table; a stored table rules', () => {
  assert.deepEqual(DEFAULT_SETTINGS.compression, DEFAULT_POLICY);
  for (const k of COMPRESS_KINDS) assert.deepEqual(DEFAULT_POLICY[k], { browser: 'finished', folder: k === 'debug' ? 'none' : 'plain' }, k);
  // Settings stored before BL552 (no switch), with BL552's on (the default), with L3's off: the defaults.
  assert.deepEqual(parseSettings('{"v":1,"tool":{},"stopAsk":true,"stopMinutes":10}').compression, DEFAULT_POLICY);
  assert.deepEqual(parseSettings('{"v":1,"compressFinished":true,"compressLive":false}').compression, DEFAULT_POLICY);
  // compressFinished false: every type plain.
  const off = parseSettings('{"v":1,"compressFinished":false}').compression;
  for (const k of COMPRESS_KINDS) assert.deepEqual(off[k], { browser: 'plain', folder: k === 'debug' ? 'none' : 'plain' }, k);
  // compressLive true: the types that can are compressed while written, the others as "Compress finished files" said.
  const live = parseSettings('{"v":1,"compressLive":true}').compression;
  assert.deepEqual(COMPRESS_KINDS.map((k) => `${k}=${live[k].browser}`), ['data=live', 'events=live', 'combined=finished', 'stick=finished', 'debug=live']);
  const liveOnly = parseSettings('{"v":1,"compressFinished":false,"compressLive":true}').compression;
  assert.deepEqual(COMPRESS_KINDS.map((k) => `${k}=${liveOnly[k].browser}`), ['data=live', 'events=live', 'combined=plain', 'stick=plain', 'debug=live']);
  assert.deepEqual(policyFromOld(false, true), liveOnly);
  // Odd values of the old switches: as before (on unless false; off unless true).
  for (const v of ['"false"', '0', 'null', '{}']) assert.deepEqual(parseSettings(`{"v":1,"compressFinished":${v}}`).compression, DEFAULT_POLICY);
  for (const v of ['"true"', '1', 'null', '{}']) assert.deepEqual(parseSettings(`{"v":1,"compressLive":${v}}`).compression, DEFAULT_POLICY);

  // The table: a cell changed, kept through a save and a load; the old switches are not written again.
  let p = setMode(DEFAULT_POLICY, 'data', 'folder', 'gz');
  p = setMode(p, 'debug', 'browser', 'live');
  p = setMode(p, 'stick', 'browser', 'plain');
  const s = setCompression(DEFAULT_SETTINGS, p);
  assert.equal(setCompression(s, setMode(p, 'data', 'folder', 'gz')), s, 'no change: the same object');
  const text = serializeSettings(s);
  assert.ok(!text.includes('compressFinished') && !text.includes('compressLive'), text);
  const back = parseSettings(text).compression;
  assert.deepEqual(back, p);
  assert.ok(!isDefaultPolicy(back));
  assert.ok(isDefaultPolicy(setCompression(s, DEFAULT_POLICY).compression), 'Reset to defaults');
  // A stored table rules over the old switches; its missing or odd cells come from them.
  const mixed = parseSettings('{"v":1,"compressFinished":false,"compression":{"data":{"browser":"live","folder":"gz"},"events":{"browser":"x"},"combined":{"browser":"live","folder":"gz"},"debug":{"folder":"gz"}}}').compression;
  assert.deepEqual(mixed.data, { browser: 'live', folder: 'gz' });
  assert.deepEqual(mixed.events, { browser: 'plain', folder: 'plain' }, 'odd: from the old switch (off)');
  assert.deepEqual(mixed.combined, { browser: 'finished', folder: 'gz' }, 'while written cannot be: when finished');
  assert.deepEqual(mixed.stick, { browser: 'plain', folder: 'plain' });
  assert.deepEqual(mixed.debug, { browser: 'plain', folder: 'gz' }, 'G10: a debug log copied compressed');
  // G10: a table stored before G10 says `plain` for debug logs, which meant "not copied": still not copied.
  const before = parseSettings('{"v":1,"compression":{"debug":{"browser":"finished","folder":"plain"}}}').compression;
  assert.deepEqual(before.debug, { browser: 'finished', folder: 'none' });
  for (const m of ['none', 'parts', 'gz'] as const) assert.equal(parseSettings(serializeSettings(setCompression(DEFAULT_SETTINGS, setMode(DEFAULT_POLICY, 'debug', 'folder', m)))).compression.debug.folder, m);
});

test('BL558 the table offers only what a type can: while written for data, events and debug logs; the folder for every type (G10: debug logs not copied, plain parts or compressed parts); the Files view\'s types', () => {
  assert.deepEqual([...COMPRESS_KINDS], [...FILE_KINDS], 'the same types, in the same order, as the Files view\'s kind filter');
  assert.deepEqual(COMPRESS_KINDS.filter(canLive), ['data', 'events', 'debug']);
  assert.deepEqual(COMPRESS_KINDS.filter(canFolder), ['data', 'events', 'combined', 'stick', 'debug']);
  for (const k of ['combined', 'stick'] as const) assert.equal(setMode(DEFAULT_POLICY, k, 'browser', 'live'), DEFAULT_POLICY, `${k}: refused`);
  assert.deepEqual(setMode(DEFAULT_POLICY, 'debug', 'folder', 'gz').debug, { browser: 'finished', folder: 'gz' }, 'G10: debug copied compressed');
  assert.equal(setMode(DEFAULT_POLICY, 'debug', 'folder', 'plain'), DEFAULT_POLICY, 'debug: plain is `parts`');
  assert.equal(setMode(DEFAULT_POLICY, 'data', 'folder', 'none'), DEFAULT_POLICY, 'data: always copied');
  assert.equal(setMode(DEFAULT_POLICY, 'data', 'browser', 'finished'), DEFAULT_POLICY, 'no change');
  const p = setMode(DEFAULT_POLICY, 'events', 'browser', 'live');
  assert.deepEqual([packsLive(p, 'events'), packsFinished(p, 'events'), anyLive(p), anyLive(DEFAULT_POLICY), anyPacked(policyFromOld(false, false))], [true, true, true, false, false]);
  assert.equal(policyText(p), 'data=finished/plain, events=live/plain, combined=finished/plain, stick=finished/plain, debug=finished/none');
});

test('BL568 the zoom: Fit (null) by default and in settings stored before it, a percentage kept over a reload, Auto back to Fit, odd values Fit', () => {
  assert.equal(DEFAULT_SETTINGS.zoom, null);
  assert.equal(parseSettings('{"v":1,"view":"bench"}').zoom, null, 'stored before BL568');
  const s = setZoom(DEFAULT_SETTINGS, 130);
  assert.equal(s.zoom, 130);
  assert.equal(setZoom(s, 130), s, 'no change: the same object');
  assert.equal(parseSettings(serializeSettings(s)).zoom, 130);
  assert.equal(setZoom(s, null).zoom, null, 'Auto');
  assert.equal(setZoom(DEFAULT_SETTINGS, 72).zoom, 70, 'a whole step');
  assert.equal(setZoom(DEFAULT_SETTINGS, 400).zoom, null, 'out of range: Fit');
  for (const z of ['"130"', '20', '300', 'null', 'true']) assert.equal(parseSettings(`{"v":1,"zoom":${z}}`).zoom, null, z);
});
