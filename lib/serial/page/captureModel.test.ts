// V1b (D500, D501, D540–D553): serial.captures, its checks, a value's rename across tiles and loggers, loggers
// picking values (their columns, template, "all of them"), the plan (loggers' inline captures and one hidden watch per
// port holding exactly the captures its tiles need), the kept loggers with their values and port tiles.
import test from 'node:test';
import assert from 'node:assert/strict';

import '../../logging/mods';
import type { LoggerSpec } from '../../logging/logger';
import type { StepCapture } from '../../logging/steps';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { BASE } from '../../logging/testbase';
import { Rig } from '../logger/testkit';
import {
  checkCaptureList, checkListCapture, readCaptures, renameValue, uniqueValueName, writeCaptures,
} from './captureCheck';
import {
  isWatchName, MAX_LIST_CAPTURES, MAX_LIST_VALUES, narrowerLoggers, newCaptureId, regexColumns, tileSourceOf, usedBy, valueMap, valuesOf, watchName,
  type ListCapture, type ModelParts,
} from './captureList';
import { planCaptures, plannedSpec } from './capturePlan';
import { planLoggers, readLoggers, type LoggerEntry } from './loggers';
import { checkLoggerValues, readLoggerEntries, writeLoggerEntries } from './loggerValues';
import { checkAnyTiles, checkPortTile, moveTile, portTile, tileWaitsFor } from './portTiles';
import type { PortTileSpec, StripTileSpec } from './tiles';

const NUM = String.raw`-?\d+(?:\.\d+)?`;
const LAB: StepCapture = { steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' };
const WEATHER = `temp=(?<wtemp>${NUM}),hum=(?<hum>${NUM}),press=(?<press>${NUM})`;
const LIST: ListCapture[] = [
  { id: 'c1', kind: 'steps', ...LAB },
  { id: 'c2', kind: 'regex', pattern: WEATHER, columns: [{ name: 'wtemp', unit: '°C' }, { name: 'hum', unit: '%' }, { name: 'press', unit: 'hPa' }] },
  { id: 'c3', kind: 'pairs', values: [{ name: 'a' }, { name: 'b', label: 'B', unit: 'V' }] },
];
const LAB_PORT = { key: 'device:lab-board', name: 'Lab board' };
const W_PORT = { key: 'device:weather-station', name: 'Weather station' };
const entry = (id: string, spec: LoggerSpec, more: Partial<LoggerEntry> = {}): LoggerEntry =>
  ({ id, port: LAB_PORT.key, portName: LAB_PORT.name, spec, on: true, colour: '#0072b2', dest: 'browser', ...more });
const tile = (id: string, port: { key: string; name: string }, value: string, label = value): PortTileSpec =>
  ({ kind: 'value', id, port: port.key, portName: port.name, value, label, unit: '', decimals: null, si: null, staleMs: null });

/** The file a spec writes over lines (no clock line, time since the start). */
function write(spec: LoggerSpec, lines: readonly string[]): string {
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ ...spec, clockLine: false, time: 'since' });
  lines.forEach((l, i) => rig.line(l, BASE + i * 100));
  rig.set.stopAll();
  const [f] = rig.sink.of(spec.name);
  return f ? rig.sink.text(f) : '';
}

test('captures list: the values, their units, a regex’s columns as the engine names them, ids', () => {
  assert.deepEqual(valuesOf(LIST).map((v) => `${v.name}:${v.unit}:${v.captureId}:${v.index}`), ['temp:°C:c1:0', 'wtemp:°C:c2:0', 'hum:%:c2:1', 'press:hPa:c2:2', 'a::c3:0', 'b:V:c3:1']);
  assert.equal(valueMap(LIST).get('hum')?.kind, 'regex');
  assert.deepEqual(regexColumns(String.raw`(?<a>\d) (?<devtime>\d+)`), [{ name: 'a', group: 1 }]);
  assert.deepEqual(regexColumns(String.raw`(\d) (\d)`), [{ name: 'g1', group: 1 }, { name: 'g2', group: 2 }]);
  assert.deepEqual(regexColumns('abc'), [{ name: 'match', group: 0 }]);
  assert.deepEqual(regexColumns('(', undefined), []);
  assert.deepEqual(regexColumns('(?<x>a)', [{ name: 'y', group: 'x' }, { name: 'x' }]), [{ name: 'y', group: 'x' }, { name: 'x', group: 'x' }]);
  assert.equal(newCaptureId(LIST), 'c4');
  assert.ok(isWatchName(watchName('device:lab-board', 'c1')) && !isWatchName('temperature'));
});

test('captures check: good captures are rebuilt, bad ones refused with a message', () => {
  for (const c of LIST) assert.deepEqual(checkListCapture(c, compilePattern).value, c, c.id);
  // unknown fields dropped, defaults left out
  const r = checkListCapture({ id: 'c9', kind: 'regex', pattern: WEATHER, caseSensitive: true, extra: 1, columns: [{ name: 'wtemp', type: 'auto', foo: 2, read: 'hex', mods: [] }] }, compilePattern);
  assert.deepEqual(r.value, { id: 'c9', kind: 'regex', pattern: WEATHER, columns: [{ name: 'wtemp', read: 'hex' }] });
  const bad: [unknown, RegExp][] = [
    [null, /not one/],
    [{ id: 'x1', kind: 'regex', pattern: 'a' }, /no id/],
    [{ id: 'c1', kind: 'magic' }, /unknown/],
    [{ id: 'c1', kind: 'regex', pattern: '(' }, /./],
    [{ id: 'c1', kind: 'regex', pattern: '' }, /empty/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<time>\d+)` }, /value name “time”/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: '1x', group: 'a' }] }, /value name “1x”/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a', group: 'b' }] }, /no group/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a' }, { name: 'a' }] }, /twice/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a', unit: 'x'.repeat(17) }] }, /unit/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a', mods: [{ kind: 'scale' }] }] }, /modifier/],
    [{ id: 'c1', kind: 'pairs', values: [] }, /1 to 64/],
    [{ id: 'c1', kind: 'pairs', values: [{ name: 'a' }, { name: 'b', label: 'a' }] }, /listed twice/],
    [{ id: 'c1', kind: 'steps', steps: [{ kind: 'zzz' }], name: 'x' }, /steps are refused/],
    [{ id: 'c1', kind: 'steps', steps: LAB.steps, name: 'line' }, /steps are refused/],
  ];
  for (const [x, re] of bad) {
    const c = checkListCapture(x, compilePattern);
    assert.ok(c.problem, JSON.stringify(x));
    assert.match(c.problem.detail, re, JSON.stringify(x));
  }
  assert.ok(checkListCapture({ id: 'c1', kind: 'steps', steps: [{ kind: 'zzz' }], name: 'x' }, compilePattern).problem?.key?.startsWith('serialCapture.err.'), 'a word key for the page');
});

test('captures list check: ids and value names unique, limits of 64 captures and 128 values; the hub codec', () => {
  const r = checkCaptureList([...LIST, { id: 'c1', kind: 'pairs', values: [{ name: 'z' }] }, { id: 'c5', kind: 'pairs', values: [{ name: 'hum' }] }, 7], compilePattern);
  assert.deepEqual(r.list, LIST);
  assert.deepEqual(r.problems.map((p) => [p.index, p.code]), [[3, 'duplicate'], [4, 'duplicate'], [5, 'shape']]);
  assert.match(r.problems[1].detail, /“hum” is taken/);
  const many = Array.from({ length: 70 }, (_, i): ListCapture => ({ id: `c${i + 1}`, kind: 'pairs', values: [{ name: `v${i}` }] }));
  const m = checkCaptureList(many, compilePattern);
  assert.equal(m.list.length, MAX_LIST_CAPTURES);
  assert.equal(m.problems.filter((p) => p.code === 'limit').length, 6);
  const wide = Array.from({ length: 3 }, (_, i): ListCapture => ({ id: `c${i + 1}`, kind: 'pairs', values: Array.from({ length: 50 }, (_, k) => ({ name: `v${i}_${k}` })) }));
  const w = checkCaptureList({ list: wide }, compilePattern);
  assert.equal(w.list.length, 2, `at most ${MAX_LIST_VALUES} values`);
  assert.equal(checkCaptureList('nope', compilePattern).problems[0].code, 'shape');
  assert.deepEqual(readCaptures(writeCaptures({ list: LIST }), compilePattern), { list: LIST });
  assert.deepEqual(readCaptures('{bad', compilePattern), { list: [] });
  assert.deepEqual(readCaptures(null, compilePattern), { list: [] });
});

test('value names: made valid and unique (D552)', () => {
  const none = new Set<string>();
  assert.equal(uniqueValueName('temperature temp', none), 'temperature_temp');
  assert.equal(uniqueValueName('Temp (C)', none), 'Temp_C');
  assert.equal(uniqueValueName('time', none), 'v_time');
  assert.equal(uniqueValueName('1x', none), 'v_1x');
  assert.equal(uniqueValueName('températur', none), 'temp_ratur');
  assert.equal(uniqueValueName('', none), 'value');
  assert.equal(uniqueValueName('temp', new Set(['temp', 'temp_2'])), 'temp_3');
  const long = uniqueValueName('x'.repeat(40), new Set(['x'.repeat(32)]));
  assert.equal(long.length, 32);
  assert.ok(long.endsWith('_2'));
});

test('rename: a value carries its capture, the loggers that pick it and its tiles along (one change of three parts)', () => {
  const parts: ModelParts = {
    captures: [...LIST, { id: 'c4', kind: 'regex', pattern: String.raw`v=(?<volt>\d+)` }],
    loggers: [
      entry('l1', { name: 'w', format: 'csv', columns: ['time', 'hum', 'wtemp'], throttle: { onChange: ['hum'] } }, { values: ['hum', 'wtemp'] }),
      entry('l2', { name: 't', format: 'text', template: '{time} {hum} % {{hum}}' }, { values: ['hum'], headers: { hum: 'Humidity' } }),
      entry('l3', { name: 'other', format: 'csv' }, { values: ['press'] }),
    ],
    tiles: [tile('t1', W_PORT, 'hum'), tile('t2', W_PORT, 'hum', 'Hum'), tile('t3', W_PORT, 'press')],
  };
  assert.deepEqual(usedBy(parts, 'hum'), { tiles: ['t1', 't2'], loggers: ['l1', 'l2'] });
  const r = renameValue(parts, 'hum', 'humidity');
  assert.ok(r.value);
  const p = r.value;
  assert.deepEqual((p.captures[1] as { columns: unknown }).columns, [{ name: 'wtemp', unit: '°C', group: 'wtemp' }, { name: 'humidity', unit: '%', group: 'hum' }, { name: 'press', unit: 'hPa', group: 'press' }]);
  assert.deepEqual(p.loggers[0].values, ['humidity', 'wtemp']);
  assert.deepEqual(p.loggers[0].spec.columns, ['time', 'humidity', 'wtemp']);
  assert.deepEqual(p.loggers[0].spec.throttle, { onChange: ['humidity'] });
  assert.equal(p.loggers[1].spec.template, '{time} {humidity} % {{hum}}');
  assert.deepEqual(p.loggers[1].headers, { humidity: 'Humidity' }, 'a header of its own stays');
  assert.equal(p.loggers[2], parts.loggers[2], 'others untouched');
  assert.deepEqual(p.tiles.map((t) => (t.kind === 'value' ? `${t.value}/${t.label}` : '')), ['humidity/humidity', 'humidity/Hum', 'press/press']);
  // the engine reads the renamed column from the same group: the file follows the name (its own header stays)
  const lines = ['temp=20,hum=41,press=1000', 'temp=21,hum=42,press=1001'];
  assert.equal(write(plannedSpec(p.loggers[0], p.captures, compileSteps).spec, lines), 'time,humidity [%],wtemp [°C]\r\n0.000,41,20\r\n0.100,42,21\r\n');
  assert.equal(write(plannedSpec(p.loggers[1], p.captures, compileSteps).spec, lines), '0.000 41 % {hum}\n0.100 42 % {hum}\n');
  // a derived regex column and a pair keep their group and label; steps name their group anew
  const v = renameValue(parts, 'volt', 'u').value!;
  assert.deepEqual((v.captures[3] as { columns: unknown }).columns, [{ name: 'u', group: 1 }]);
  assert.deepEqual((renameValue(parts, 'a', 'aa').value!.captures[2] as { values: unknown }).values, [{ name: 'aa', label: 'a' }, { name: 'b', label: 'B', unit: 'V' }]);
  const s = renameValue(parts, 'temp', 't1').value!;
  assert.equal((s.captures[0] as StepCapture).name, 't1');
  assert.match(compileSteps(s.captures[0] as StepCapture).pattern, /\(\?<t1>/);
  // refused
  assert.equal(renameValue(parts, 'hum', 'press').problem?.code, 'duplicate');
  assert.equal(renameValue(parts, 'hum', 'line').problem?.code, 'shape');
  assert.equal(renameValue(parts, 'nope', 'x').problem?.code, 'unknown');
  assert.equal(renameValue(parts, 'hum', 'hum').value, parts);
});

test('plan: loggers get their picked values as inline captures; one hidden watch per port and capture holds the whole capture', () => {
  const loggers: LoggerEntry[] = [
    entry('l1', { name: 'mixed', format: 'csv', columns: ['time', 'temp', 'hum'] }, { values: ['temp', 'hum'], headers: { hum: 'H' }, port: W_PORT.key }),
    entry('l2', { name: 'old', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`x=(?<x>\d+)` }] }),
    entry('l3', { name: 'lost', format: 'csv' }, { values: ['gone'] }),
    entry('l4', { name: 'tpl', format: 'text', template: '{nope}' }, { values: ['temp'] }),
    entry('l5', { name: 'all', format: 'text', when: 'all', template: '{temp}' }, { values: [] }),
  ];
  const tiles: StripTileSpec[] = [
    tile('t1', W_PORT, 'press'), tile('t2', W_PORT, 'hum'), tile('t3', W_PORT, 'temp'), tile('t4', W_PORT, 'hum', 'again'),
    tile('t5', LAB_PORT, 'b'), { kind: 'counter', id: 't6', source: 'dev-fire-hose', counts: 'lines', label: 'lines' }, tile('t7', LAB_PORT, 'nothing'),
  ];
  const plan = planCaptures(LIST, loggers, tiles, compileSteps);
  assert.deepEqual(plan.blocked, [{ id: 'l3', missing: ['gone'] }, { id: 'l4', missing: ['nope'] }, { id: 'l5', missing: ['temp'] }]);
  assert.deepEqual(plan.unfed, ['t7']);
  assert.deepEqual(plan.entries.map((e) => e.id), ['l1', 'l2', `w:${W_PORT.key}|c2`, `w:${W_PORT.key}|c1`, `w:${LAB_PORT.key}|c3`]);
  assert.equal(plan.entries[1], loggers[1], 'a logger from before passes as it is');
  const l1 = plan.entries[0];
  assert.equal(l1.values, undefined);
  assert.deepEqual(l1.spec.captures, [compileSteps(LAB), { kind: 'regex', pattern: WEATHER, columns: [{ name: 'H', unit: '%', group: 'hum' }] }]);
  assert.deepEqual(l1.spec.columns, ['time', 'temp', 'H']);
  // the watches (D561): one per port and capture its tiles use, in the order of the first tile, each the whole capture
  const [w, wl, lw] = plan.entries.slice(2);
  assert.equal(w.spec.name, watchName(W_PORT.key, 'c2'));
  assert.equal(w.spec.save, false);
  assert.equal(w.spec.keepLast, undefined);
  assert.equal(w.portName, W_PORT.name);
  assert.deepEqual(w.spec.captures, [{ kind: 'regex', pattern: WEATHER, columns: LIST[1].kind === 'regex' ? LIST[1].columns : [] }]);
  assert.deepEqual(wl.spec.captures, [compileSteps(LAB)]);
  assert.deepEqual(lw.spec.captures, [{ kind: 'values', names: ['a', 'B'], as: ['a', 'b'], units: ['', 'V'] }]);
  assert.deepEqual(plan.feeds, {
    t1: { id: w.id, column: 'press' }, t2: { id: w.id, column: 'hum' }, t3: { id: wl.id, column: 'temp' }, t4: { id: w.id, column: 'hum' }, t5: { id: lw.id, column: 'b' },
  });
  // moving tiles does not change a watch; a tile of another capture leaves the others' watches as they were
  const again = planCaptures(LIST, loggers, [...tiles].reverse(), compileSteps);
  assert.deepEqual(again.entries.find((e) => e.id === w.id)?.spec, w.spec);
  const fewer = planCaptures(LIST, loggers, tiles.filter((x) => x.id !== 't3'), compileSteps);
  assert.deepEqual(fewer.entries.find((e) => e.id === w.id)?.spec, w.spec);
  assert.equal(fewer.entries.some((e) => e.id === wl.id), false);
  // tiles read their watch's column; a tile from before reads its logger's
  assert.deepEqual(tileSourceOf(tiles[1], LIST), { logger: w.spec.name, column: 'hum' });
  assert.deepEqual(tileSourceOf({ kind: 'value', id: 'x', logger: 'temperature', column: 'temp', label: '', unit: '', decimals: null, si: null, staleMs: null }, LIST), { logger: 'temperature', column: 'temp' });
  assert.equal(tileSourceOf(tiles[5], LIST), null);
  assert.equal(tileSourceOf(tiles[6], LIST), null);
  // the watches feed their tiles in the engine, each from its own capture's lines
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add(w.spec);
  const lt = rig.set.add(wl.spec);
  for (const [i, l] of ['T1 30 C', 'temp=20,hum=41,press=1000', 'T1 31 C'].entries()) rig.line(l, BASE + i * 10);
  assert.deepEqual(lg.columnNames, ['time', 'wtemp [°C]', 'hum [%]', 'press [hPa]']);
  assert.deepEqual(lg.valueTexts, ['20', '41', '1000']);
  assert.deepEqual(lt.valueTexts, ['31']);
  // planLoggers places the logger and the watches of an open port; the closed port's watch waits
  const ops = planLoggers(plan.entries, new Map(), (p) => (p === W_PORT.key ? 'dev-weather' : null), new Set());
  assert.deepEqual(ops.map((o) => `${o.op}:${o.id}`), ['add:l1', `add:${w.id}`, `add:${wl.id}`]);
});

test('plan: an every-5-s logger of two values from different lines, and a text template, through the engine', () => {
  const e = entry('l1', { name: 'slow', format: 'text', keepLast: true, throttle: { every: 5 }, template: 'T1 = {temp} °C, {hum} % ({port})' }, { values: ['temp', 'hum'] });
  const spec = plannedSpec(e, LIST, compileSteps).spec;
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ ...spec, clockLine: false });
  for (let s = 0; s < 12; s++) {
    rig.line(`T1 ${20 + s} C`, BASE + s * 1000, 0, 'dev-lab');
    rig.line(`temp=1,hum=${40 + s},press=1`, BASE + s * 1000 + 500, 0, 'dev-lab');
  }
  rig.set.stopAll();
  assert.equal(rig.sink.text(rig.sink.of('slow')[0]), 'T1 = 20 °C,  % (dev-lab)\nT1 = 25 °C, 44 % (dev-lab)\nT1 = 30 °C, 49 % (dev-lab)\n');
});

test('kept loggers with V1b’s parts: read and written; the checks refuse bad parts with a message', () => {
  const list: LoggerEntry[] = [
    entry('l1', { name: 'a', format: 'text', template: '{time} {temp}', when: 'all' }, { values: ['temp', 'hum'], headers: { hum: 'Humidity' } }),
    entry('l2', { name: 'b', format: 'csv', captures: [{ kind: 'regex', pattern: String.raw`(?<x>\d)` }] }),
    entry('l3', { name: 'c', format: 'text', template: '{x}!', captures: [{ kind: 'regex', pattern: String.raw`(?<x>\d)` }] }),
  ];
  const raw = writeLoggerEntries(list);
  const names = new Set(valuesOf(LIST).map((v) => v.name));
  assert.deepEqual(readLoggerEntries(raw, names), list);
  // the readers before V1b read the rest the same (values and template left out)
  assert.deepEqual(readLoggers(raw).map((e) => e.spec.name), ['a', 'b', 'c']);
  assert.equal(readLoggers(raw)[0].spec.template, undefined);
  // an entry whose values the list lacks is left out when the list is given
  assert.deepEqual(readLoggerEntries(raw, new Set(['temp'])).map((e) => e.id), ['l2', 'l3']);
  assert.deepEqual(readLoggerEntries('nope'), []);
  const spec = (s: Partial<LoggerSpec> = {}): LoggerSpec => ({ name: 'x', format: 'csv', ...s });
  const bad: [unknown, LoggerSpec, RegExp][] = [
    [{ values: ['temp', 'temp'] }, spec(), /twice/],
    [{ values: ['1x'] }, spec(), /not a value name/],
    [{ values: ['zzz'] }, spec(), /no value “zzz”/],
    [{ values: ['temp'], spec: { captures: [] } }, spec(), /not both/],
    [{ values: ['temp'], headers: { hum: 'H' } }, spec(), /does not pick/],
    [{ values: ['temp'], headers: { temp: 'time' } }, spec(), /header “time”/],
    [{ values: ['temp'], headers: { temp: 'a{b' } }, spec(), /header/],
    [{ headers: { temp: 'T' } }, spec(), /without values/],
    [{ values: ['temp'] }, spec({ columns: ['time', 'hum'] }), /column “hum”/],
    [{ values: ['temp'], spec: { template: '{temp}' } }, spec(), /text logs only/],
    [{ values: ['temp'], spec: { template: '{hum}' } }, spec({ format: 'text' }), /names “hum”/],
    [{ values: ['temp'], spec: { template: '{temp' } }, spec({ format: 'text' }), /not closed/],
    [{ values: ['temp'], spec: { when: 'sometimes' } }, spec(), /any or all/],
    [{ values: [] }, spec({ name: watchName('device:x', 'c1') }), /watches/],
  ];
  for (const [x, s, re] of bad) {
    const c = checkLoggerValues(x, s, names);
    assert.ok(c.problem, JSON.stringify(x));
    assert.match(c.problem.detail ?? '', re, JSON.stringify(x));
  }
  assert.deepEqual(checkLoggerValues({ values: ['temp'], spec: { when: 'any' } }, spec(), names).value, { values: ['temp'] });
});

test('port tiles: checked in either form, made, moved, waiting', () => {
  const t = tile('t1', W_PORT, 'hum');
  assert.deepEqual(checkPortTile({ ...t, extra: 1, windowMs: 10_000, hide: ['spark', 'x'] }), { ...t, windowMs: 10_000, hide: ['spark'] });
  assert.equal(checkPortTile({ ...t, port: '' }), null);
  assert.equal(checkPortTile({ ...t, value: 'line' }), null);
  assert.equal(checkPortTile({ ...t, id: 'bad id' }), null);
  const old = { kind: 'value', id: 't2', logger: 'temperature', column: 'temp', label: 'T1', unit: '°C', decimals: 2, si: null, staleMs: null };
  const any = checkAnyTiles([t, old, { ...t }, { kind: 'counter', id: 't3', source: 's', counts: 'bytes', label: '' }, 5]);
  assert.deepEqual(any.map((x) => x.id), ['t1', 't2', 't3']);
  assert.ok('logger' in any[1]);
  const made = portTile({ name: 'press', unit: 'hPa' }, W_PORT, any);
  assert.deepEqual(made, { kind: 'value', id: 't4', port: W_PORT.key, portName: W_PORT.name, value: 'press', label: 'press', unit: 'hPa', decimals: null, si: null, staleMs: null });
  const moved = moveTile([made], 't4', LAB_PORT);
  assert.equal(moved?.[0].kind === 'value' && moved[0].port, LAB_PORT.key);
  assert.equal(moveTile([made], 't4', W_PORT), null);
  assert.equal(tileWaitsFor(made, () => null), 'SCOM2', 'a simulated port by its port name (W2)');
  assert.equal(tileWaitsFor(made, () => 'dev-weather'), null);
});

test('tiles (BL667): the loggers whose lines a tile does not follow are those of its port that pick its value, save and have steps', () => {
  const lg = (id: string, port: string, values: string[] | undefined, steps: number, save = true): LoggerEntry => ({
    id, port, portName: port, on: true, colour: '#000000', dest: 'browser', ...(values ? { values } : {}),
    spec: { name: id, format: 'csv', ...(steps ? { rule: { steps: Array.from({ length: steps }, () => ({ kind: 'include' as const, text: 'T1' })) } } : {}), ...(save ? {} : { save: false }) },
  });
  const loggers = [lg('narrow', 'p1', ['temp', 'hum'], 1), lg('every', 'p1', ['temp'], 0), lg('other-port', 'p2', ['temp'], 2), lg('other-value', 'p1', ['hum'], 1), lg('watch', 'p1', ['temp'], 1, false), lg('own', 'p1', undefined, 1), lg('two', 'p1', ['temp'], 2)];
  const raw = lg('raw', 'p1', ['temp'], 1);
  loggers.push({ ...raw, spec: { ...raw.spec, format: 'raw' } });
  assert.deepEqual(narrowerLoggers({ port: 'p1', value: 'temp' }, loggers).map((e) => e.id), ['narrow', 'two']);
  assert.deepEqual(narrowerLoggers({ port: 'p1', value: 'hum' }, loggers).map((e) => e.id), ['narrow', 'other-value']);
  assert.deepEqual(narrowerLoggers({ port: 'p2', value: 'temp' }, loggers).map((e) => e.id), ['other-port']);
  assert.deepEqual(narrowerLoggers({ port: 'p3', value: 'temp' }, loggers), []);
  assert.deepEqual(narrowerLoggers({ port: 'p1', value: 'temp' }, []), []);
});
