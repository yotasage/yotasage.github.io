// V1b (D504, D505, D542–D545): what a logger writes from its values. The text template (values, time, port, line,
// device time, braces, a value the line lacks), "all of them", "at most every N s with the latest values" (throttle
// `every` with "Keep the last value"), and a values capture's columns named and given units by position (mods.ts, as
// the worker runs it). A spec without these writes what it did.
import test from 'node:test';
import assert from 'node:assert/strict';

import '../../logging/mods';
import type { CaptureSpec } from '../../logging/capture';
import type { LoggerSpec } from '../../logging/logger';
import { escapeTemplate, parseTemplate, renameInTemplate, templateNames, writeTemplate } from '../../logging/template';
import { BASE } from '../../logging/testbase';
import { Rig } from './testkit';

const NUM = String.raw`-?\d+(?:\.\d+)?`;
const TEMP: CaptureSpec = { kind: 'regex', pattern: `T1 (?<temp>${NUM}) C`, columns: [{ name: 'temp', unit: '°C' }] };
const HUM: CaptureSpec = { kind: 'regex', pattern: `hum=(?<hum>${NUM})` };

/** The file a spec writes over lines (text, ms after BASE), without its clock line. */
function write(spec: LoggerSpec, lines: readonly (readonly [string, number])[], source = 'dev-lab'): string {
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ clockLine: false, ...spec });
  for (const [text, t] of lines) rig.line(text, BASE + t, 0, source);
  rig.set.stopAll();
  const [f] = rig.sink.of(spec.name);
  return f ? rig.sink.text(f) : '';
}

test('template: parse, write back, names, braces and errors', () => {
  const t = parseTemplate('{time}  T1 = {temp} °C {{x}} }}');
  assert.deepEqual(t.parts, [{ name: 'time' }, '  T1 = ', { name: 'temp' }, ' °C {x} }']);
  assert.equal(writeTemplate(t.parts!), '{time}  T1 = {temp} °C {{x}} }}');
  assert.deepEqual(templateNames(t.parts!), ['time', 'temp']);
  assert.equal(escapeTemplate('a{b}c'), 'a{{b}}c');
  assert.deepEqual(parseTemplate('').parts, []);
  assert.match(parseTemplate('T = {temp').error!, /not closed/);
  assert.match(parseTemplate('T = {te{mp}').error!, /not closed/);
  assert.match(parseTemplate('T = }').error!, /closes nothing/);
  assert.match(parseTemplate('{}').error!, /names nothing/);
  assert.equal(renameInTemplate('{temp} and {{temp}} {temp}', (n) => (n === 'temp' ? 't1' : n)), '{t1} and {{temp}} {t1}');
  assert.equal(renameInTemplate('{hum}', (n) => (n === 'temp' ? 't1' : n)), null, 'unchanged');
});

test('template: a text logger writes its values, time, port, line and device time; a value the line lacks writes nothing', () => {
  const lines = [['boot ok', 0], ['T1 31.25 C', 1500], ['T1 -- C, T1 7 C', 2000], ['hum=40.5', 2500]] as const;
  const spec: LoggerSpec = {
    name: 'tpl', format: 'text', time: 'since', captures: [TEMP, HUM],
    template: '{time}  T1 = {temp} °C, hum {hum} % [{port}] <{line}> {{{deviceTime}}}',
  };
  assert.equal(write(spec, lines), [
    '1.500  T1 = 31.25 °C, hum  % [dev-lab] <T1 31.25 C> {}',
    '2.000  T1 = 7 °C, hum  % [dev-lab] <T1 -- C, T1 7 C> {}',
    '2.500  T1 =  °C, hum 40.5 % [dev-lab] <hum=40.5> {}',
    '',
  ].join('\n'));
  // without captures: the line's own fields; the time as the logger's setting writes it ('none': empty)
  assert.equal(write({ name: 'plain', format: 'text', time: 'none', template: '> {line}' }, lines), '> boot ok\n> T1 31.25 C\n> T1 -- C, T1 7 C\n> hum=40.5\n');
  // an unknown name is refused when the logger is made
  assert.throws(() => new Rig().set.add({ name: 'x', format: 'text', template: '{nope}' }), /no value “nope”/);
  assert.throws(() => new Rig().set.add({ name: 'x', format: 'text', template: '{nope' }), /not closed/);
  // a template on CSV is ignored (text logs only); no template writes the whole line as before
  assert.equal(write({ name: 'csv', format: 'csv', time: 'none', captures: [TEMP], template: '{nope}' }, lines), 'time,temp [°C]\r\n,31.25\r\n,7\r\n');
  assert.equal(write({ name: 'whole', format: 'text', time: 'none', captures: [TEMP] }, lines), 'T1 31.25 C\nT1 -- C, T1 7 C\n');
});

test('when: "all of them" writes a row only when the line gives every value; "Keep the last value" does not count', () => {
  const lines = [['T1 20 C', 0], ['hum=40', 100], ['T1 21 C hum=41', 200], ['hum=42 T1 22 C', 300], ['T1 23 C', 400]] as const;
  const base: LoggerSpec = { name: 'csv', format: 'csv', time: 'none', captures: [TEMP, HUM] };
  assert.equal(write({ ...base, when: 'all' }, lines), 'time,temp [°C],hum\r\n,21,41\r\n,22,42\r\n');
  assert.equal(write({ ...base, when: 'all', keepLast: true }, lines), 'time,temp [°C],hum\r\n,21,41\r\n,22,42\r\n', 'kept values do not make a line whole');
  assert.equal(write(base, lines), 'time,temp [°C],hum\r\n,20,\r\n,,40\r\n,21,41\r\n,22,42\r\n,23,\r\n', 'any (the default) as before');
  // one capture with an optional group: the line must give it too
  const opt: CaptureSpec = { kind: 'regex', pattern: String.raw`v=(?<a>\d+)(?:,(?<b>\d+))?` };
  assert.equal(write({ name: 'o', format: 'csv', time: 'none', captures: [opt], when: 'all' }, [['v=1', 0], ['v=2,3', 10]]), 'time,a,b\r\n,2,3\r\n');
});

test('every N s with the latest values: two values from different lines, a row at most every 5 s', () => {
  const lines: [string, number][] = [];
  for (let s = 0; s < 20; s++) {
    lines.push([`T1 ${20 + s} C`, s * 1000]);
    lines.push([`hum=${40 + s}`, s * 1000 + 500]);
  }
  const spec: LoggerSpec = { name: 'slow', format: 'csv', time: 'since', captures: [TEMP, HUM], keepLast: true, throttle: { every: 5 } };
  assert.equal(write(spec, lines), [
    'time,temp [°C],hum', '0.000,20,', '5.000,25,44', '10.000,30,49', '15.000,35,54', '',
  ].join('\r\n'));
  // the same as a template
  assert.equal(write({ ...spec, format: 'text', name: 'slowtxt', template: '{time} {temp} {hum}' }, lines), '0.000 20 \n5.000 25 44\n10.000 30 49\n15.000 35 54\n');
});

test('values capture: columns named and given units by position (V1b, mods.ts); without them as before', () => {
  const lines = [['temp:21.5 hum:40', 0], ['temp:22 hum:41', 10]] as const;
  const named: CaptureSpec = { kind: 'values', names: ['temp', 'hum'], as: ['t1', 'h'], units: ['°C', ''], mods: [{ name: 't1', mods: [{ kind: 'scale', factor: 2 }] }] };
  assert.equal(write({ name: 'v', format: 'csv', time: 'none', captures: [named] }, lines), 'time,t1 [°C],h\r\n,43,40\r\n,44,41\r\n');
  assert.equal(write({ name: 'v2', format: 'csv', time: 'none', captures: [{ kind: 'values', names: ['temp', 'hum'] }] }, lines), 'time,temp,hum\r\n,21.5,40\r\n,22,41\r\n');
  // a template names the column by its new name
  assert.equal(write({ name: 'v3', format: 'text', time: 'none', captures: [named], template: '{t1}/{h}' }, lines), '43/40\n44/41\n');
});
