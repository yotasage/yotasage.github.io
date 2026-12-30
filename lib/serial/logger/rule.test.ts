import test from 'node:test';
import assert from 'node:assert/strict';

import { createCapture, parseDeviceTime, readValues, regexGroups, toNumber, captureError } from '../../logging/capture';
import { DeviceTimeRule } from '../../logging/deviceTime';
import { patternError, Rule } from '../../logging/rule';
import { Throttle } from '../../logging/throttle';
import { BASE } from '../../logging/testbase';
import { Rig } from './testkit';

const LINES = ['Internal, sine 1000 Hz, T1 31.25 C', 'Internal, dc, code 4, T1 not ready', 'boot: WARN low battery', 'ERROR: bus fault', 'ok'];
const pick = (r: Rule): string[] => LINES.filter((l) => r.test(l));

test('rule: every line, include, exclude, chains in order, case and sources', () => {
  assert.deepEqual(pick(new Rule()), LINES);
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'include', text: 'T1' }] })), LINES.slice(0, 2));
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'include', text: String.raw`T1 \d`, regex: true }] })), LINES.slice(0, 1));
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'exclude', text: 'Internal' }] })), LINES.slice(2));
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'include', text: 'ERROR|WARN', regex: true }, { kind: 'exclude', text: 'battery' }] })), ['ERROR: bus fault']);
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'include', text: 'error', caseSensitive: false }] })), ['ERROR: bus fault']);
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'include', text: 'error' }] })), []);
  assert.deepEqual(pick(new Rule({ steps: [{ kind: 'include', text: 'a.b' }] })), [], 'plain text is not a regex');
  const r = new Rule({ sources: ['COM3', 'lab'] });
  assert.deepEqual([r.takesSource('lab'), r.takesSource('COM4'), new Rule().takesSource('x')], [true, false, true]);
  assert.equal(patternError({ text: '(', regex: true })?.length !== undefined, true);
  assert.equal(patternError({ text: '(', regex: false }), null);
  assert.equal(patternError({ text: '' }), 'The text is empty.');
});

test('rule: a source filter in a logger set', () => {
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ name: 'a', format: 'csv', clockLine: false, rule: { sources: ['A', 'B'] }, columns: ['source', 'line'] });
  rig.line('from A', BASE, 0, 'A');
  rig.line('from C', BASE + 1, 0, 'C');
  rig.line('from B', BASE + 2, 0, 'B');
  rig.set.stopAll();
  assert.equal(rig.sink.text(rig.sink.files[0]), 'source,line\r\nA,from A\r\nB,from B\r\n');
});

test('capture: groups by name and number, columns, units and errors', () => {
  assert.deepEqual(regexGroups(String.raw`(?<a>\d)(x)(?:y)(?=z)(?<=q)(?<!r)[(](?<b>\()\((c)`), [null, 'a', null, 'b', null]);
  const named = createCapture({ kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` });
  assert.deepEqual(named.columns.map((c) => c.name), ['temp']);
  assert.ok(named.exec(LINES[0]));
  assert.deepEqual([named.texts, [...named.nums]], [['31.25'], [31.25]]);
  assert.ok(!named.exec(LINES[1]));
  const numbered = createCapture({ kind: 'regex', pattern: String.raw`(\w+) (\d+) Hz` });
  assert.deepEqual(numbered.columns.map((c) => c.name), ['g1', 'g2']);
  assert.ok(numbered.exec(LINES[0]));
  assert.deepEqual(numbered.texts, ['sine', '1000']);
  const cols = createCapture({ kind: 'regex', pattern: String.raw`(\w+) (?<hz>\d+) Hz`, columns: [{ name: 'wave', group: 1, type: 'text' }, { name: 'f', group: 'hz', unit: 'Hz' }] });
  assert.ok(cols.exec(LINES[0]));
  assert.deepEqual([cols.texts, Number.isNaN(cols.nums[0]), cols.nums[1], cols.columns[1].unit], [['sine', '1000'], true, 1000, 'Hz']);
  assert.match(captureError({ kind: 'regex', pattern: '(?<a>x)', columns: [{ name: 'b' }] }) ?? '', /no group/);
  assert.notEqual(captureError({ kind: 'regex', pattern: '(?<a>x' }), null);
  const whole = createCapture({ kind: 'regex', pattern: 'ERROR' });
  assert.deepEqual(whole.columns.map((c) => c.name), ['match']);
  assert.deepEqual([toNumber('-0x1F'), toNumber('+.5'), toNumber('1e3'), toNumber(''), toNumber('1,5')], [-31, 0.5, 1000, NaN, NaN]);
});

test('capture: device times (D8) in seconds, ms and h:mm:ss', () => {
  assert.deepEqual([parseDeviceTime('12.5'), parseDeviceTime('1500', 'ms'), parseDeviceTime('4:56:40'), parseDeviceTime('01:02.5'), parseDeviceTime('x:1')], [12.5, 1.5, 17_800, 62.5, NaN]);
  const c = createCapture({ kind: 'regex', pattern: String.raw`\[(?<devtime>[\d:.]+)\] v=(?<v>\d+)` });
  assert.deepEqual(c.columns.map((x) => x.name), ['v']);
  assert.ok(c.exec('[1:00:01.25] v=3'));
  assert.equal(c.devTime, 3601.25);
  const r = new DeviceTimeRule(String.raw`(?<h>\d+):(?<m>\d\d):(?<s>\d\d) since start`);
  assert.equal(r.read('stair, code 12 (1350 s each, 640 s left, 4:56:40 since start)'), 17_800);
  assert.ok(Number.isNaN(r.read('no time')));
});

test('capture: values without a regex (D26): numbers and name:value pairs', () => {
  const L: string[] = [];
  const V: string[] = [];
  const read = (s: string): [number, string[], string[]] => [readValues(s, L, V), [...L], [...V]];
  assert.deepEqual(read('1.5,2.5,-3'), [3, ['', '', ''], ['1.5', '2.5', '-3']]);
  assert.deepEqual(read('1 2\t3'), [3, ['', '', ''], ['1', '2', '3']]);
  assert.deepEqual(read('temp:21.40,hum:48.2'), [2, ['temp', 'hum'], ['21.40', '48.2']]);
  assert.deepEqual(read('temp: 21.4 hum: 48'), [2, ['temp', 'hum'], ['21.4', '48']]);
  assert.deepEqual(read('temp=21.4,hum=48.2,press=1013.2'), [3, ['temp', 'hum', 'press'], ['21.4', '48.2', '1013.2']]);
  assert.deepEqual(read('sensor ready')[0], -1);
  assert.deepEqual(read('')[0], 0);
  const fixed = createCapture({ kind: 'values', names: ['hum', 'v1'] });
  assert.ok(fixed.exec('temp:1,hum:2'));
  assert.deepEqual(fixed.texts, ['2', '']);
  assert.ok(fixed.exec('7 8'));
  assert.deepEqual(fixed.texts, ['', '7']);
  const found = createCapture({ kind: 'values' });
  assert.ok(found.exec('a:1 b:2 3'));
  assert.deepEqual(found.columns.map((c) => c.name), ['a', 'b', 'v3']);
  assert.ok(found.exec('b:5'));
  assert.deepEqual(found.texts, ['', '5', '']);
  assert.ok(!found.exec('text only'));
});

test('throttle: at most every N s with jitter, every nth, on change (captures or text), combined', () => {
  const cap = createCapture({ kind: 'regex', pattern: String.raw`v=(?<v>[\d.]+) w=(?<w>\w+)` });
  const run = (th: Throttle, lines: [number, string][]): number[] => {
    const out: number[] = [];
    for (const [k, [t, s]] of lines.entries()) {
      cap.exec(s);
      if (th.pass(t, s)) out.push(k);
    }
    return out;
  };
  // a line a second with ±0.7 ms jitter: every 5 s keeps one in five, never drifting
  const jitter = Array.from({ length: 30 }, (_, k): [number, string] => [k * 1000 + (k % 2 ? 0.7 : -0.7), 'v=1 w=a']);
  assert.deepEqual(run(new Throttle({ every: 5 }, cap), jitter), [0, 5, 10, 15, 20, 25]);
  assert.deepEqual(run(new Throttle({ nth: 3 }, cap), jitter).slice(0, 4), [0, 3, 6, 9]);
  const values: [number, string][] = ['v=1 w=a', 'v=1.0 w=a', 'v=2 w=a', 'v=2 w=b', 'v=2 w=b', 'v=1 w=b'].map((s, k) => [k * 1000, s]);
  assert.deepEqual(run(new Throttle({ onChange: true }, cap), values), [0, 2, 3, 5]);
  assert.deepEqual(run(new Throttle({ onChange: ['w'] }, cap), values), [0, 3]);
  assert.deepEqual(run(new Throttle({ onChange: true }, null), values), [0, 1, 2, 3, 5]);
  assert.deepEqual(run(new Throttle({ onChange: true, every: 2.5 }, cap), values), [0, 3]);
  const th = new Throttle({ every: 10 }, null);
  assert.deepEqual(run(th, values), [0]);
  th.reset();
  assert.deepEqual(run(th, values), [0]);
  assert.equal(th.held, 10);
});
