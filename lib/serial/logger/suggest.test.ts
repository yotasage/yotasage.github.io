import test from 'node:test';
import assert from 'node:assert/strict';

import { deviceById } from '../devices/index';
import { simulate } from '../devices/simulate';
import { suggestRule, suggestSteps, suggestValues, unitOf, type StepsSuggestion } from '../../logging/suggest';
import { compilePattern } from '../../logging/stepsCompile';
import { BASE, csvRows } from '../../logging/testbase';
import { Rig } from './testkit';

const LAB = 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 31.25 C';
const PICO = 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples) on GP0-5, DAC_CLK on GP15, RC32504A NOT configured, U10 31.25 C';

function pick(line: string, value: string, from = 0, cut?: [number, number]): ReturnType<typeof suggestRule> {
  const at = line.indexOf(value, from);
  const [a, b] = cut ?? [0, value.length];
  return suggestRule(line, at + a, at + b);
}

/** The suggestion's regex finds the selected value on its line. */
function finds(line: string, s: ReturnType<typeof suggestRule>): string | undefined {
  return s ? new RegExp(s.pattern).exec(line)?.groups?.[s.name] : undefined;
}

test('suggest: the lab board\'s and the Pico\'s temperature, as ux.md shows', () => {
  const lab = pick(LAB, '31.25');
  assert.deepEqual(lab && [lab.pattern, lab.name, lab.value, lab.columns], [String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`, 'temp', '31.25', ['time', 'temp']]);
  const pico = pick(PICO, '31.25');
  assert.equal(pico?.pattern, String.raw`U10 (?<temp>-?\d+(?:\.\d+)?) C`);
  assert.deepEqual(pick(LAB, '31.25', 0, [1, 3])?.pattern, lab?.pattern, 'part of the number selected');
  assert.deepEqual(pick(LAB, ' 31.25 C', 0, [0, 7])?.value, '31.25', 'spaces around the selection');
});

test('suggest: other values on the lab board\'s lines: names from units, words before and after', () => {
  const f = pick(LAB, '1000.000');
  assert.deepEqual([f?.name, finds(LAB, f)], ['freq', '1000.000']);
  const rate = pick(LAB, '25000000');
  assert.deepEqual([rate?.name, finds(LAB, rate)], ['samples', '25000000']);
  const stair = 'Internal, 25000000 samples/s, stair, code 12 (1350 s each, 640 s left, 4:56:40 since start), clock locked, T1 30.98 C';
  const code = pick(stair, '12');
  assert.deepEqual([code?.name, finds(stair, code)], ['code', '12']);
  const left = pick(stair, '640');
  assert.deepEqual([left?.name, finds(stair, left)], ['duration', '640']);
  const word = pick(LAB, 'locked');
  assert.deepEqual([word?.pattern, finds(LAB, word)], [String.raw`clock (?<clock>\w+)`, 'locked']);
  assert.equal(suggestRule(LAB, 9, 10), null, 'only a comma and a space selected');
});

test("suggest: the unit the line writes after the value, in the tile's form (S6c1, D281)", () => {
  assert.equal(pick(LAB, '31.25')?.unit, '°C');
  assert.equal(pick(LAB, '1000.000')?.unit, 'Hz');
  assert.equal(pick(LAB, '25000000')?.unit, '', 'samples/s is not a unit word');
  assert.equal(pick(LAB, 'locked')?.unit, '', 'a word has no unit');
  assert.equal(pick('V1 3.30V, I 12.5 mA', '3.30')?.unit, 'V');
  assert.equal(pick('V1 3.30V, I 12.5 mA', '12.5')?.unit, 'mA');
  assert.equal(pick('hum=48.2 %', '48.2')?.unit, '%');
  assert.equal(pick('f 25MHz', '25')?.unit, 'MHz');
  assert.equal(pick('t 31.25 Cold', '31.25')?.unit, '', 'a longer word is not a unit');
  assert.deepEqual(['C', '°C', 'degC', '℃', 'F', 'uA', 'kohm', '%RH', 'hPa', 'x', 'c'].map(unitOf), ['°C', '°C', '°C', '°C', '°F', 'µA', 'kΩ', '%', 'hPa', '', '']);
});

test('suggest: the rule from the lab board\'s line logs its 10 minutes', async () => {
  const lab = deviceById('lab-board') as NonNullable<ReturnType<typeof deviceById>>;
  const sim = await simulate(lab.program, { seconds: 600, seed: 1, lineEnd: '\r\n' });
  const s = pick(LAB, '31.25');
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ name: 'temp', format: 'csv', capture: { kind: 'regex', pattern: s?.pattern ?? '' }, columns: s?.columns });
  rig.feed(sim, BASE);
  rig.set.stopAll();
  const rows = csvRows(rig.sink.text(rig.sink.files[0]));
  const want = [...sim.text.matchAll(/T1 (-?\d+\.\d+) C/g)].map((m) => m[1]);
  assert.deepEqual(rows.slice(1).map((r) => r[1]), want);
  assert.ok(want.length > 590);
});

test('suggest: Arduino plotter lines and plain numbers (D26)', () => {
  const a = 'temp:21.40,hum:48.2';
  const hum = pick(a, '48.2');
  assert.deepEqual([hum?.pattern, hum?.name, finds(a, hum)], [String.raw`hum:(?<hum>-?\d+(?:\.\d+)?)`, 'hum', '48.2']);
  const w = 'temp=21.4,hum=48.2,press=1013.2';
  assert.deepEqual([pick(w, '1013.2')?.name, finds(w, pick(w, '1013.2'))], ['press', '1013.2']);
  const csv = '1.5,2.5,1.5';
  const third = pick(csv, '1.5', 8);
  assert.deepEqual([third?.name, finds(csv, third)], ['v3', '1.5']);
  assert.equal(new RegExp(third?.pattern ?? '', 'd').exec(csv)?.indices?.groups?.v3?.[0], 8);
  const sp = '-1.5 2 3e-3';
  assert.deepEqual([pick(sp, '2')?.name, finds(sp, pick(sp, '2')), finds(sp, pick(sp, '3e-3'))], ['v2', '2', '3e-3']);
  const neg = 'x: -4.5 V';
  assert.deepEqual([pick(neg, '4.5')?.name, finds(neg, pick(neg, '4.5'))], ['x', '-4.5']);
  const hex = 'reg 0x1F ok';
  assert.deepEqual([pick(hex, '0x1F')?.pattern, finds(hex, pick(hex, '0x1F'))], ['reg (?<reg>0[xX][0-9a-fA-F]+) ok', '0x1F']);
});

test('suggest: lines of values are recognised, other lines are not', () => {
  assert.deepEqual(suggestValues(['temp:21.40,hum:48.2', 'temp:21.41,hum:48.1', 'temp:21.43,hum:48.0,dew:9.5']), { names: ['temp', 'hum', 'dew'], labelled: true, lines: 3 });
  assert.deepEqual(suggestValues(['1 2 3', '4 5 6', '', 'starting']), { names: ['v1', 'v2', 'v3'], labelled: false, lines: 2 });
  assert.equal(suggestValues([LAB, LAB, '1 2']), null);
  assert.equal(suggestValues([]), null);
});

test("suggest: steps from a clicked value on the simulated devices' lines (V1a, D527)", async () => {
  const lab = suggestSteps(LAB, LAB.indexOf('31.25'), LAB.indexOf('31.25') + 5);
  assert.deepEqual(lab, { steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C', value: '31.25', start: LAB.indexOf('31.25'), end: LAB.indexOf('31.25') + 5 });
  const at = (line: string, v: string, from = 0): StepsSuggestion | null => suggestSteps(line, line.indexOf(v, from), line.indexOf(v, from) + v.length);
  assert.deepEqual(at(LAB, '1000.000')?.steps, [{ kind: 'between', text: 'sine ', until: ' Hz' }, { kind: 'read', as: 'number' }]);
  assert.deepEqual(at(LAB, '25000000')?.steps, [{ kind: 'number', n: 1 }]);
  assert.deepEqual([at(LAB, 'locked')?.steps, at(LAB, 'locked')?.name], [[{ kind: 'wordAfter', text: 'clock' }], 'clock']);
  const w = 'temp=21.4,hum=48.2,press=1013.2';
  assert.deepEqual([at(w, '48.2')?.steps, at(w, '48.2')?.name], [[{ kind: 'wordAfter', text: 'hum=' }, { kind: 'read', as: 'number' }], 'hum']);
  const gga = '$GPGGA,123519.00,4807.0380,N,01131.0000,E,1,08,0.9,545.4,M,18.5,M,,*47';
  assert.deepEqual(at(gga, '4807.0380')?.steps, [{ kind: 'startsWith', text: '$GPGGA,' }, { kind: 'field', n: 3, sep: ',' }, { kind: 'read', as: 'number' }]);
  assert.deepEqual(at(gga, '08')?.steps, [{ kind: 'startsWith', text: '$GPGGA,' }, { kind: 'field', n: 8, sep: ',' }, { kind: 'read', as: 'number' }]);
  assert.deepEqual(at('reg 0x1F ok', '0x1F')?.steps, [{ kind: 'wordAfter', text: 'reg' }, { kind: 'read', as: 'hex' }]);
  assert.deepEqual(at('x 1.5e-3 y', '1.5e-3')?.steps, [{ kind: 'wordAfter', text: 'x' }, { kind: 'read', as: 'number', exponent: true }]);
  assert.equal(suggestSteps(LAB, 9, 10), null, 'only a comma and a space selected');
  // Every value on every line the three devices print in a minute gets steps that find it, compiled the same.
  for (const id of ['lab-board', 'weather-station', 'gps-receiver']) {
    const dev = deviceById(id) as NonNullable<ReturnType<typeof deviceById>>;
    const sim = await simulate(dev.program, { seconds: 60, seed: dev.seed, lineEnd: dev.lineEnd });
    const lines = [...new Set(sim.text.split(/\r?\n/).filter((l) => l !== ''))].slice(0, 80);
    let n = 0;
    for (const line of lines) {
      for (const m of line.matchAll(/[^\s,;|*()]+/g)) {
        const s = suggestSteps(line, m.index, m.index + 1);
        if (s === null) continue;
        n++;
        const c = { steps: s.steps, name: s.name };
        const r = new RegExp(compilePattern(c), 'd').exec(line) as (RegExpExecArray & { indices: { groups: Record<string, [number, number]> } }) | null;
        assert.deepEqual(r?.indices.groups[s.name], [s.start, s.end], `${id}: ${JSON.stringify(s.steps)} on ${line}`);
      }
    }
    assert.ok(n > 40, `${id}: ${n} values`);
  }
});
