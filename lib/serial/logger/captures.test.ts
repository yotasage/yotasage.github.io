// U2a (R19, D360–D363): several captures in one logger. The lab board's temperature and the weather station's humidity
// from two regexes, the two devices' lines interleaved in time as one device printing both would send them: rows in
// line order, empty cells, "Keep the last value", CSV and JSON lines; shared column names; the single capture and
// the old `capture` form unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';

import { deviceById } from '../devices/index';
import { simulate } from '../devices/simulate';
import { capturesError, capturesOf, createCapture, createCaptures, type CaptureSpec } from '../../logging/capture';
import type { LegacyLoggerSpec, LoggerSpec } from '../../logging/logger';
import { BASE, csvRows } from '../../logging/testbase';
import { Rig } from './testkit';

const NUM = String.raw`-?\d+(?:\.\d+)?`;
const TEMP: CaptureSpec = { kind: 'regex', pattern: `T1 (?<temp>${NUM}) C` };
const HUM: CaptureSpec = { kind: 'regex', pattern: `hum=(?<hum>${NUM})` };
const TEMP_RE = new RegExp(`T1 (${NUM}) C`);
const HUM_RE = new RegExp(`hum=(${NUM})`);

/** Each device's lines with their times, then both merged by time (a stable merge: the lab board first at a tie). */
async function mergedLines(seconds: number): Promise<{ text: string; t: number }[]> {
  const out: { text: string; t: number }[][] = [];
  for (const id of ['lab-board', 'weather-station'] as const) {
    const d = deviceById(id)!;
    const sim = await simulate(d.program, { seconds, seed: d.seed, lineEnd: d.lineEnd });
    const rig = new Rig();
    rig.feed(sim, BASE);
    const lines: { text: string; t: number }[] = [];
    for (let n = 0; n < rig.store.end; n++) lines.push({ text: rig.store.text(n), t: rig.store.time(n) });
    out.push(lines);
  }
  const [a, b] = out;
  const all: { text: string; t: number }[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) all.push(j >= b.length || (i < a.length && a[i].t <= b[j].t) ? a[i++] : b[j++]);
  return all;
}

/** What the rows must be, from the two regexes run here: [line, temp, hum] per line either matches. */
function expected(lines: readonly { text: string }[], keep: boolean): string[][] {
  const rows: string[][] = [];
  let temp = '', hum = '';
  for (const { text } of lines) {
    const a = TEMP_RE.exec(text), b = HUM_RE.exec(text);
    if (!a && !b) continue;
    temp = a ? a[1] : keep ? temp : '';
    hum = b ? b[1] : keep ? hum : '';
    rows.push([text, temp, hum]);
  }
  return rows;
}

function run(lines: readonly { text: string; t: number }[], spec: LegacyLoggerSpec): { rig: Rig; text: string } {
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add(spec);
  for (const l of lines) rig.line(l.text, l.t);
  rig.set.stopAll();
  const [f] = rig.sink.of(spec.name);
  return { rig, text: rig.sink.text(f) };
}

test('captures: the lab board\'s temperature and the weather station\'s humidity in one logger, CSV and JSON lines', async () => {
  const lines = await mergedLines(40);
  const temps = lines.filter((l) => TEMP_RE.test(l.text)).length;
  const hums = lines.filter((l) => HUM_RE.test(l.text)).length;
  assert.ok(temps >= 30 && hums >= 15, `${temps} temperature and ${hums} humidity lines`);
  for (const keep of [false, true]) {
    const want = expected(lines, keep);
    assert.equal(want.length, temps + hums, 'no line holds both');
    const base: LoggerSpec = { name: 'both', format: 'csv', captures: [TEMP, HUM], columns: ['line', 'temp', 'hum'], ...(keep ? { keepLast: true } : {}) };
    const csv = csvRows(run(lines, base).text);
    assert.deepEqual(csv[0], ['line', 'temp', 'hum']);
    assert.deepEqual(csv.slice(1), want, `CSV, keep ${keep}`);
    if (!keep) assert.ok(want.some((r) => r[1] === '') && want.some((r) => r[2] === ''), 'empty cells');
    else assert.ok(want.slice(5).every((r) => r[1] !== '' && r[2] !== ''), 'held values after both were seen');
    const json = run(lines, { ...base, format: 'json' }).text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as Record<string, unknown>).filter((o) => !('clock' in o));
    const num = (s: string) => (s === '' ? null : Number(s));
    assert.deepEqual(json, want.map(([line, t, h]) => ({ line, temp: num(t), hum: num(h) })), `JSON lines, keep ${keep}`);
  }
});

test('captures: the default columns, the values for tiles per column, and throttling on one column', async () => {
  const lines = await mergedLines(20);
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add({ name: 'both', format: 'csv', captures: [TEMP, { kind: 'regex', pattern: `temp=(?<wtemp>${NUM}),hum=(?<hum>${NUM})` }] });
  const onHum = rig.set.add({ name: 'hum', format: 'csv', captures: [TEMP, HUM], columns: ['hum'], keepLast: true, throttle: { onChange: ['hum'] } });
  assert.deepEqual(lg.columnNames, ['time', 'temp', 'wtemp', 'hum']);
  // what onChange on the held `hum` writes: the first matching line, then each line whose held humidity changed
  const want: string[] = [];
  let held = '';
  let first = true;
  for (const l of lines) {
    rig.line(l.text, l.t);
    const h = HUM_RE.exec(l.text);
    const t = TEMP_RE.exec(l.text);
    if (h) assert.equal(lg.valueTexts[2], h[1], 'the tile follows its own column');
    if (t) assert.deepEqual([lg.valueTexts[0], lg.valueTexts[2]], [t[1], ''], 'the other column is empty');
    if (!h && !t) continue;
    const before = held;
    if (h) held = h[1];
    if (first || Number(held) !== Number(before)) want.push(held);
    first = false;
  }
  rig.set.stopAll();
  assert.equal(lg.valueTexts.length, 3);
  const rows = csvRows(rig.sink.text(rig.sink.of('hum')[0])).slice(1).map((r) => r[0]);
  assert.ok(want.length > 3 && want.length < lines.length / 2, `${want.length} rows`);
  assert.deepEqual(rows, want);
  assert.equal(onHum.records, want.length);
});

test('captures: a name two captures share is one column, filled by the first capture that matched with a value', () => {
  const cap = createCaptures([
    { kind: 'regex', pattern: String.raw`a=(?<v>\d+)?;` },
    { kind: 'regex', pattern: String.raw`b=(?<v>\d+) (?<w>\w+)`, columns: [{ name: 'v', unit: 'V' }, { name: 'w', type: 'text' }] },
  ])!;
  assert.deepEqual(cap.columns, [{ name: 'v', type: 'auto', unit: 'V' }, { name: 'w', type: 'text', unit: '' }]);
  assert.ok(cap.exec('a=1; b=2 x'));
  assert.deepEqual([cap.texts, [...cap.nums]], [['1', 'x'], [1, NaN]]);
  assert.ok(cap.exec('a=; b=3 y'), 'an empty group gives way to the next capture');
  assert.deepEqual(cap.texts, ['3', 'y']);
  assert.ok(cap.exec('b=4 z'));
  assert.deepEqual(cap.texts, ['4', 'z']);
  assert.ok(cap.exec('a=5;'));
  assert.deepEqual(cap.texts, ['5', '']);
  assert.ok(!cap.exec('nothing'));
  assert.deepEqual(cap.texts, ['5', ''], 'a line no capture matches changes nothing');
});

test('captures: one capture is the capture itself; a values capture among several needs its names', () => {
  for (const c of [TEMP, { kind: 'values' } as CaptureSpec]) assert.equal(createCaptures([c])!.constructor, createCapture(c).constructor);
  assert.equal(createCaptures([]), null);
  assert.match(capturesError([TEMP, { kind: 'values' }]) ?? '', /without names/);
  assert.equal(capturesError([TEMP, { kind: 'values', names: ['a'] }]), null);
  assert.match(capturesError([TEMP, { kind: 'regex', pattern: '(' }]) ?? '', /Invalid regular expression/);
  const both = createCaptures([TEMP, { kind: 'values', names: ['temp', 'x'] }])!;
  assert.deepEqual(both.columns.map((c) => c.name), ['temp', 'x']);
  assert.ok(both.exec('x:3 y:4'));
  assert.deepEqual(both.texts, ['', '3']);
  assert.deepEqual(capturesOf({ name: 'x', format: 'csv', capture: TEMP } as LegacyLoggerSpec), [TEMP]);
  assert.deepEqual(capturesOf({ name: 'x', format: 'csv', captures: [HUM], capture: TEMP } as LegacyLoggerSpec), [HUM], 'the list wins');
  assert.deepEqual(capturesOf({}), []);
});

test('captures: keep the last value with one capture holds a label the line leaves out', () => {
  const keep = createCaptures([{ kind: 'values', names: ['a', 'b'] }], true)!;
  const off = createCaptures([{ kind: 'values', names: ['a', 'b'] }], false)!;
  for (const c of [keep, off]) c.exec('a:1 b:2');
  for (const c of [keep, off]) c.exec('b:3');
  assert.deepEqual(keep.texts, ['1', '3']);
  assert.deepEqual(off.texts, ['', '3']);
  const rx = createCaptures([{ kind: 'regex', pattern: String.raw`(?<a>\d+)?x(?<b>\d+)` }], true)!;
  rx.exec('1x2');
  rx.exec('x3');
  assert.deepEqual(rx.texts, ['1', '3']);
});

test('captures: the old single `capture` writes the same bytes as `captures: [capture]`', async () => {
  const lines = await mergedLines(15);
  const old = run(lines, { name: 'temp', format: 'csv', capture: TEMP, columns: ['time', 'temp'] }).text;
  const now = run(lines, { name: 'temp', format: 'csv', captures: [TEMP], columns: ['time', 'temp'] }).text;
  assert.ok(old.split('\n').length > 10);
  assert.equal(now, old);
});

test('captures (BL624): each column keeps its newest text that was not empty, with its time, when another capture gave the newest record', () => {
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add({ name: 'both', format: 'csv', captures: [TEMP, HUM] });
  assert.deepEqual([lg.lastTexts, lg.lastTimes], [[], []], 'nothing before the first record');
  rig.line('T1 21.5 C', BASE + 10);
  assert.deepEqual(lg.lastTexts, ['21.5', '']);
  assert.ok(lg.lastTimes[0] === BASE + 10 && Number.isNaN(lg.lastTimes[1]), 'humidity has not come yet');
  rig.line('nothing for either', BASE + 15);
  rig.line('temp=7,hum=40', BASE + 20);
  // the newest record is the humidity's: its text for the temperature is empty, the temperature's own newest stays
  assert.deepEqual(lg.valueTexts, ['', '40']);
  assert.deepEqual([lg.lastTexts, lg.lastTimes], [['21.5', '40'], [BASE + 10, BASE + 20]]);
  rig.line('T1 -3 C', BASE + 30);
  assert.deepEqual([lg.lastTexts, lg.lastTimes], [['-3', '40'], [BASE + 30, BASE + 20]]);
  rig.set.stopAll();
});
