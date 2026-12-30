// The logging engine reads any LineSource, not only the serial monitor's LineStore (L2 of docs/log-hub/engine-steps.md):
// the same lines, handed over in the same batches from the store and from a plain array, give the same files byte for
// byte. The Log hub's lines will come from a source of its own.

import test from 'node:test';
import assert from 'node:assert/strict';

import { DeviceTimeRule } from '../../logging/deviceTime';
import { CLEAR, NOTE, SENT } from '../../logging/lineFlags';
import { HISTORY_SLICE, LoggerSet, type LoggerSpec } from '../../logging/logger';
import '../../logging/mods';
import { MemorySink, type LogFile } from '../../logging/sink';
import type { LineSource } from '../../logging/source';
import { compileSteps } from '../../logging/stepsCompile';
import { BASE, csvRows, euZone } from '../../logging/testbase';
import { Rig } from './testkit';

/** The least a source can be: rows in an array. A line outside [first, end) is a fault of the reader. */
class ArraySource implements LineSource {
  first = 0;
  private readonly rows: { text: string; time: number; flags: number; dev: number }[] = [];

  get end(): number {
    return this.rows.length;
  }

  add(text: string, time: number, flags: number): void {
    this.rows.push({ text, time, flags, dev: NaN });
  }

  private at(n: number): { text: string; time: number; flags: number; dev: number } {
    if (n < this.first || n >= this.rows.length) throw new RangeError(`line ${n} is outside ${this.first}–${this.rows.length}`);
    return this.rows[n];
  }

  text(n: number): string {
    return this.at(n).text;
  }

  textRange(from: number, to: number): string {
    const out: string[] = [];
    for (let n = from; n < to; n++) out.push(this.at(n).text);
    return out.join('\n');
  }

  time(n: number): number {
    return this.at(n).time;
  }

  flags(n: number): number {
    return this.at(n).flags;
  }

  deviceTime(n: number): number {
    return this.at(n).dev;
  }

  setDeviceTime(n: number, t: number): void {
    this.at(n).dev = t;
  }
}

/** The line store and the array side by side: every line, batch and call goes to both. */
class Pair {
  readonly rig = new Rig();
  readonly array = new ArraySource();
  readonly sink = new MemorySink();
  readonly set = new LoggerSet({ sink: this.sink, zone: euZone(), clock: () => ({ stamp: this.rig.now, wall: this.rig.now }), cpu: () => 0 });

  both(f: (set: LoggerSet) => void): void {
    f(this.rig.set);
    f(this.set);
  }

  /** One batch of lines; what the store drops of its oldest ones, the array drops too. */
  batch(lines: readonly { text: string; time: number; flags?: number }[]): void {
    const { rig, array } = this;
    const from = rig.store.end;
    for (const l of lines) {
      rig.now = l.time;
      rig.store.appendText(l.text, l.time, l.flags ?? 0);
      array.add(l.text, l.time, l.flags ?? 0);
    }
    array.first = rig.store.first;
    assert.equal(array.end, rig.store.end);
    rig.set.lines(rig.store, from, rig.store.end);
    this.set.lines(array, from, array.end);
  }

  /** Stops every logger and compares all files: names, order, close reasons, records and bytes. */
  compare(): void {
    this.both((s) => s.stopAll());
    const a = this.rig.sink;
    const b = this.sink;
    assert.deepEqual(b.files.map((f) => f.name), a.files.map((f) => f.name));
    a.files.forEach((f, i) => {
      const g = b.files[i];
      const at = firstDifference(a.bytes(f), b.bytes(g));
      const near = (s: MemorySink, h: LogFile): string => new TextDecoder().decode(s.bytes(h).subarray(Math.max(0, at - 60), at + 60));
      assert.equal(at, -1, `${f.name}: byte ${at} differs: the store gives ${JSON.stringify(near(a, f))}, the array ${JSON.stringify(near(b, g))}`);
      assert.equal(g.records, f.records, f.name);
      assert.equal(b.closed.get(g), a.closed.get(f), f.name);
    });
  }
}

/** Where two files first differ, or -1. */
function firstDifference(a: Uint8Array, b: Uint8Array): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return -1;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Line `i` of the device: a reading with its device time, an odd line, or now and then a sent line, a note or a clear. */
function line(i: number): { text: string; flags: number } {
  if (i % 50 === 20) return { text: `*IDN? ${i}`, flags: SENT };
  if (i % 50 === 30) return { text: `disconnected ${i}`, flags: NOTE };
  if (i % 50 === 40) return { text: '', flags: CLEAR };
  if (i % 10 === 3) return { text: `=SUM("å", ${i}); 😀`, flags: 0 };
  if (i % 10 === 7) return { text: `[${pad(Math.floor(i / 60) % 60)}:${pad(i % 60)}] T1 not ready`, flags: 0 };
  const volts = i % 4 === 1 ? '' : `, U ${1000 + Math.floor(i / 8)} mV`;
  return { text: `[${pad(Math.floor(i / 60) % 60)}:${pad(i % 60)}] T1 ${(20 + (i % 97) / 10).toFixed(1)} C${volts}`, flags: 0 };
}

const TEMP = { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`, columns: [{ name: 'temp', unit: '°C' }] } as const;
/** `U 1002 mV` as volts with three decimals, built of steps. */
const VOLTS = compileSteps({
  steps: [{ kind: 'between', text: 'U ', until: ' mV' }, { kind: 'read', as: 'number' }],
  name: 'volts', unit: 'V', mods: [{ kind: 'scale', factor: 1, div: 1000 }, { kind: 'decimals', places: 3 }],
});
/** The source's rule: minutes and seconds in brackets. */
const DEVICE = String.raw`^\[(?<m>\d\d):(?<s>\d\d)\]`;

const SPECS: readonly LoggerSpec[] = [
  { name: 'all', format: 'text', rotate: { midnight: true, size: 20_000 } },
  { name: 'template', format: 'text', captures: [TEMP, VOLTS], keepLast: true, template: '{time} {deviceTime}s: {temp} °C, {volts} V <{line}>' },
  { name: 'steps', format: 'csv', captures: [TEMP, VOLTS], columns: ['time', 'deviceTime', 'temp', 'volts', 'line'], throttle: { every: 300 } },
  {
    name: 'rule', format: 'csv', columns: ['time', 'line'], sent: true, rotate: { every: 7200 },
    rule: { steps: [{ kind: 'include', text: 'T1|SUM|IDN', regex: true }, { kind: 'exclude', text: 'not ready' }] },
  },
  { name: 'changes', format: 'json', captures: [VOLTS], columns: ['time', 'deviceTime', 'volts', 'line'], throttle: { onChange: true } },
  { name: 'lines', format: 'json', sent: true, throttle: { nth: 5 } },
];

test('source: an array of lines gives the same text, CSV and JSON files as the line store, byte for byte', () => {
  const p = new Pair();
  p.rig.now = BASE;
  p.both((s) => {
    s.deviceTime('', new DeviceTimeRule(DEVICE));
    for (const spec of SPECS) s.add(spec);
  });
  // 15 hours, a line a minute, over midnight, in batches of 1 to 90 lines
  const n = 900;
  for (let i = 0, size = 1; i < n; i += size, size = (size * 7) % 91) {
    p.batch(Array.from({ length: Math.min(size, n - i) }, (_, k) => ({ ...line(i + k), time: BASE + (i + k) * 60_000 + 0.25 })));
  }
  p.compare();

  // The files hold what the test is about, so that two empty files do not pass as equal ones.
  const { sink } = p;
  const text = (name: string): string => sink.of(name).map((f) => sink.text(f)).join('');
  for (const s of SPECS) assert.ok(sink.of(s.name).reduce((sum, f) => sum + f.records, 0) > 10, s.name);
  assert.ok(sink.of('all').length >= 3 && sink.of('rule').length === 8, `${sink.of('all').length} and ${sink.of('rule').length} files`);
  assert.ok(sink.of('all').some((f) => f.name === 'all-2026-03-29-000000.txt'));
  const has = (name: string, part: string): void => assert.ok(text(name).includes(part), `${name} holds ${part}`);
  has('all', '→ *IDN? 20\n');
  has('all', '# disconnected 30\n');
  assert.equal(text('all').split('\n').filter((l) => l !== '' && !l.includes('clock pair')).length, n - n / 50);
  const steps = csvRows(text('steps'));
  assert.deepEqual(steps[0], ['time', 'device_time', 'temp [°C]', 'volts [V]', 'line']);
  assert.deepEqual(steps[1].slice(1), ['0', '20.0', '1.000', '[00:00] T1 20.0 C, U 1000 mV']);
  assert.deepEqual(steps[2].slice(1), ['5', '20.5', '', '[00:05] T1 20.5 C']);
  has('template', 'T12:05:00.000+01:00 5s: 20.5 °C, 1.000 V <[00:05] T1 20.5 C>\n');
  has('lines', ',"sent":true}\n');
  assert.ok(!text('rule').includes('not ready') && text('rule').includes('*IDN?'));
  // the volts change every eighth line, and lines 8, 16 and 24 give them: 1001, 1002 and 1003 mV
  assert.deepEqual(text('changes').split('\n').filter((l) => l.startsWith('{"time"')).slice(1, 4).map((l) => JSON.parse(l).volts), [1.001, 1.002, 1.003]);
});

test('source: loggers with history take the lines an array already holds as they take the line store’s', () => {
  const p = new Pair();
  p.rig.store.setLimits({ lines: 3 * HISTORY_SLICE });
  p.rig.now = BASE;
  // the lines come before any logger; the set still notes their device times in the source, where history reads them
  p.both((s) => s.deviceTime('', new DeviceTimeRule(DEVICE)));
  const rows = (from: number, count: number) => Array.from({ length: count }, (_, k) => ({ ...line(from + k), time: BASE + (from + k) * 1000 }));
  const old = 3 * HISTORY_SLICE;
  p.batch(rows(0, 5000));
  p.batch(rows(5000, old - 5000));
  p.both((s) => {
    s.add({ name: 'text', format: 'text', history: true });
    s.add({ name: 'csv', format: 'csv', history: true, captures: [VOLTS], columns: ['deviceTime', 'volts'], rotate: { size: 50_000 } });
    s.add({ name: 'json', format: 'json', history: true, columns: ['time', 'deviceTime', 'line'], throttle: { every: 30 } });
    s.add({ name: 'live', format: 'json' });
  });
  // while they catch up, new lines push old ones out of the source
  for (let k = 0; k < 12; k++) p.batch(rows(old + k * 1000, 1000));
  p.compare();

  assert.ok(p.array.first > 0, 'the source dropped lines');
  for (const lg of p.set.loggers) assert.equal(lg.backlog, -1, lg.spec.name);
  const { sink } = p;
  assert.ok(sink.of('csv').length > 1);
  // the first 1000 new lines had pushed as many old ones out before the first slice was taken
  assert.deepEqual(csvRows(sink.text(sink.of('csv')[0])).slice(0, 3), [['device_time', 'volts [V]'], ['1000', '1.125'], ['1002', '1.125']]);
  assert.equal(JSON.parse(sink.text(sink.of('live')[0]).split('\n').find((l) => l.includes('"line"'))!).line, line(old).text);
  // every line from the 1000th to the newest is in the text file once, but for the clears (one in fifty)
  const kept = Array.from({ length: old + 12_000 - 1000 }, (_, k) => line(1000 + k)).filter((l) => l.flags !== CLEAR);
  const written = sink.text(sink.of('text')[0]).split('\n').slice(1, -1);
  assert.equal(written.length, kept.length);
  assert.ok(written.every((w, i) => w.endsWith(kept[i].text)));
});
