import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES, deviceById } from '../devices/index';
import { recordingLabBoard } from '../devices/labBoard';
import { fireHose } from '../devices/fireHose';
import { simulate } from '../devices/simulate';
import { NOTE, SENT, CLEAR } from '../store';
import { DeviceTimeRule } from './capture';
import { fromPreset, type LoggerSpec } from './logger';
import { BASE, csvRows, Rig } from './testkit';

const enc = new TextEncoder();
const lab = deviceById('lab-board') as NonNullable<ReturnType<typeof deviceById>>;

test('logger: the lab board\'s 24 h through four loggers; the temperature CSV matches the board\'s own record', async () => {
  const sent: { at: number; temp: string | null }[] = [];
  const sim = await simulate(recordingLabBoard((at, temp) => sent.push({ at, temp })), { seconds: 86_400, seed: 1, lineEnd: '\r\n' });
  // D45's time checks have their own tests with a counted clock. Here they would trip on a loaded machine, where one
  // batch of the day's feed can take over 50 ms of wall time, pause the loggers and lose records this test counts.
  const rig = new Rig({ cpu: () => 0 });
  rig.now = BASE;
  const raw = rig.set.add({ name: 'raw', format: 'raw' });
  const text = rig.set.add({ name: 'text', format: 'text', rotate: { midnight: true } });
  const csv = rig.set.add(fromPreset(lab.loggers[0]));
  const json = rig.set.add({
    name: 'filtered', format: 'json',
    rule: { steps: [{ kind: 'include', text: 'clock locked' }, { kind: 'exclude', text: 'not ready' }] },
    capture: { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` },
    columns: ['time', 'temp', 'line'],
    throttle: { every: 60 },
  });
  const t0 = performance.now();
  rig.feed(sim, BASE);
  rig.set.stopAll();
  const ms = performance.now() - t0;
  // The workstation's budget; on a CI runner (CI=true) it is printed, not failed, as the plotter's timing tests are.
  if (process.env.CI === 'true') {
    if (ms >= 5000) console.warn(`four loggers over the day took ${ms.toFixed(0)} ms (budget 5000)`);
  } else assert.ok(ms < 5000, `four loggers over the day took ${ms.toFixed(0)} ms`);
  const sink = rig.sink;

  // raw: every byte as it came
  const [rawFile] = sink.of('raw');
  assert.deepEqual(sink.bytes(rawFile), sim.bytes);
  assert.equal(raw.records, sim.chunks.length);

  // text: two files split at local midnight (2026-03-29 00:00 +01:00), every line once, offsets change at 01:00 UTC
  const files = sink.of('text');
  assert.deepEqual(files.map((f) => f.name), ['text-2026-03-28-120000.txt', 'text-2026-03-29-000000.txt']);
  assert.equal(files[1].wall, Date.UTC(2026, 2, 28, 23));
  const midnight = Date.UTC(2026, 2, 28, 23);
  let lines = 0;
  for (const [k, f] of files.entries()) {
    const body = sink.text(f).split('\n').filter((l) => l !== '');
    assert.match(body[0], /^# clock pair: unix_ms=\d+ stamp_ms=[\d.]+ local=2026-03-2\dT/);
    for (const l of body.slice(1)) {
      const t = Date.parse(l.slice(0, 29));
      assert.ok(k === 0 ? t < midnight : t >= midnight, l);
      assert.equal(l.slice(23, 29), t < Date.UTC(2026, 2, 29, 1) ? '+01:00' : '+02:00', l);
      lines++;
    }
  }
  assert.equal(lines, rig.store.end);
  assert.equal(text.records, rig.store.end);

  // the key check: CSV rows against the device's record, value for value and within 1 ms
  const rows = csvRows(sink.text(sink.of('temperature')[0]));
  assert.deepEqual(rows[0], ['time', 'temp']);
  const expected = sent.filter((r) => r.temp !== null);
  assert.ok(expected.length > 85_000, `${expected.length} temperatures`);
  assert.equal(rows.length - 1, expected.length);
  let worst = 0;
  for (let k = 0; k < expected.length; k++) {
    const [time, temp] = rows[k + 1];
    assert.equal(temp, expected[k].temp, `row ${k + 1}`);
    worst = Math.max(worst, Math.abs(Date.parse(time) - (BASE + expected[k].at * 1000)));
  }
  assert.ok(worst <= 1, `worst time error ${worst} ms`);
  assert.equal(csv.records, expected.length);

  // filtered JSON lines: once a minute, never "not ready", the value and the line agree
  const jl = sink.text(sink.of('filtered')[0]).split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
  assert.ok('clock' in jl[0]);
  const recs = jl.slice(1);
  assert.ok(recs.length >= 1438 && recs.length <= 1441, `${recs.length} records`);
  let prev = -Infinity;
  for (const r of recs) {
    assert.equal(typeof r.temp, 'number');
    assert.ok(r.line.endsWith(`T1 ${r.temp.toFixed(2)} C`), r.line);
    const t = Date.parse(r.time);
    assert.ok(t - prev >= 59_000, `${t - prev} ms apart`);
    prev = t;
  }
  assert.equal(json.records, recs.length);
});

test('logger: sent lines, notes and screen clears', () => {
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ name: 't', format: 'text', time: 'none', clockLine: false });
  rig.set.add({ name: 'c', format: 'csv', clockLine: false, capture: { kind: 'regex', pattern: String.raw`v=(?<v>\d+)` } });
  rig.set.add({ name: 'c2', format: 'csv', clockLine: false, sent: true, capture: { kind: 'regex', pattern: String.raw`v=(?<v>\d+)` }, columns: ['v', 'line'] });
  rig.line('v=1', BASE + 1);
  rig.line('set v=2', BASE + 2, SENT);
  rig.line('port closed', BASE + 3, NOTE);
  rig.line('', BASE + 4, CLEAR);
  rig.line('v=3', BASE + 5);
  rig.set.stopAll();
  const s = rig.sink;
  assert.equal(s.text(s.of('t')[0]), 'v=1\n→ set v=2\n# port closed\nv=3\n');
  assert.equal(s.text(s.of('c')[0]), 'time,v\r\n2026-03-28T12:00:00.001+01:00,1\r\n2026-03-28T12:00:00.005+01:00,3\r\n');
  assert.equal(s.text(s.of('c2')[0]), 'v,line\r\n1,v=1\r\n2,set v=2\r\n3,v=3\r\n');
});

test('logger: rotation at size keeps records whole, files within the size, names unique', async () => {
  const sim = await simulate(fireHose, { seconds: 0.2, seed: 1, lineEnd: '\n' });
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ name: 'all', format: 'text', time: 'since', clockLine: false });
  const small = rig.set.add({ name: 'part', format: 'text', time: 'since', rotate: { size: 10_000 } });
  rig.set.add({ name: 'rawpart', format: 'raw', rotate: { size: 4096 } });
  rig.feed(sim, BASE);
  rig.set.stopAll();
  const s = rig.sink;
  const whole = s.text(s.of('all')[0]);
  const parts = s.of('part');
  assert.ok(parts.length > 10, `${parts.length} files`);
  assert.equal(small.files, parts.length);
  let joined = '';
  for (const f of parts) {
    const body = s.text(f);
    assert.ok(f.bytes <= 10_000 && s.bytes(f).length === f.bytes, `${f.name}: ${f.bytes} bytes`);
    assert.ok(body.startsWith('# clock pair:') && body.endsWith('\n'));
    joined += body.slice(body.indexOf('\n') + 1);
  }
  assert.equal(joined, whole);
  assert.equal(new Set(parts.map((f) => f.name)).size, parts.length);
  assert.equal(parts[1].name, 'part-2026-03-28-120000-2.txt');
  const rawParts = s.of('rawpart');
  const total = rawParts.reduce((n, f) => n + f.bytes, 0);
  assert.equal(total, sim.bytes.length);
  for (const f of rawParts) assert.ok(f.records === 1 || f.bytes <= 4096, `${f.records} chunks in ${f.bytes} bytes`);
  assert.ok(rawParts.length >= sim.chunks.length - 1);
});

test('logger: the stalling regex is paused with its time, the stream and the other loggers go on', () => {
  const evil = String.raw`^(?<x>(a+)+)$`;
  // grow the line until one exec takes at least 60 ms (exponential backtracking)
  let n = 12;
  for (; n < 34; n++) {
    const t0 = performance.now();
    new RegExp(evil).exec(`${'a'.repeat(n)}!`);
    if (performance.now() - t0 >= 60) break;
  }
  const rig = new Rig();
  rig.now = BASE;
  const slow = rig.set.add({ name: 'slow', format: 'csv', capture: { kind: 'regex', pattern: evil } });
  const fine = rig.set.add({ name: 'fine', format: 'text' });
  const text = `${'a'.repeat(n)}!\n`.repeat(40);
  const t0 = performance.now();
  rig.push(enc.encode(text), BASE + 1);
  rig.push(enc.encode('more\n'), BASE + 2);
  const ms = performance.now() - t0;
  assert.equal(slow.state, 'paused');
  assert.equal(slow.pause?.kind, 'batch');
  assert.ok(slow.pause && slow.pause.ms >= 50 && slow.lines < 10, JSON.stringify(slow.pause));
  assert.equal(fine.records, 41);
  assert.ok(ms < 1000, `${ms.toFixed(0)} ms for 40 lines`);
  slow.resume();
  assert.equal(slow.state, 'running');
});

test('logger: a logger over its share of the line clock is paused (fake CPU clock)', () => {
  let c = 0;
  const rig = new Rig({ cpu: () => (c += 0.1), shareLimit: 0.01 });
  rig.now = BASE;
  const lg = rig.set.add({ name: 'busy', format: 'text' });
  for (let k = 0; k < 300 && lg.state === 'running'; k++) rig.line(`line ${k}`, BASE + k * 10);
  assert.equal(lg.state, 'paused');
  assert.equal(lg.pause?.kind, 'share');
  const rig2 = new Rig({ cpu: () => (c += 0.1) });
  const ok = rig2.set.add({ name: 'calm', format: 'text' });
  for (let k = 0; k < 300; k++) rig2.line(`line ${k}`, BASE + k * 10);
  assert.equal(ok.state, 'running');
});

test('logger: watches save nothing and keep the latest values, also of lines held back', () => {
  const rig = new Rig();
  rig.now = BASE;
  const w = rig.set.add({ name: 'w', format: 'csv', save: false, capture: { kind: 'regex', pattern: String.raw`T=(?<t>[\d.]+)` }, throttle: { every: 10 } });
  rig.line('T=1.5', BASE);
  rig.line('T=2.5', BASE + 1000);
  assert.equal(rig.sink.files.length, 0);
  assert.equal(w.records, 1);
  assert.deepEqual([w.valueTexts, w.valueNums, w.valueTime], [['2.5'], [2.5], BASE + 1000]);
});

test('logger: device time from a source rule and from a devtime group', () => {
  const rig = new Rig();
  rig.now = BASE;
  rig.set.deviceTime('', new DeviceTimeRule(lab.deviceTime as string));
  rig.set.add({ name: 'd', format: 'csv', clockLine: false, capture: { kind: 'regex', pattern: String.raw`code (?<code>\d+)` }, columns: ['deviceTime', 'code'] });
  rig.set.add({ name: 'e', format: 'json', clockLine: false, capture: { kind: 'regex', pattern: String.raw`^(?<devtime>[\d.]+) ms v (?<v>\d+)`, deviceTime: 'ms' }, columns: ['deviceTime', 'v'] });
  rig.line('stair, code 12 (1350 s each, 640 s left, 4:56:40 since start)', BASE);
  rig.line('1500 ms v 7', BASE + 1);
  rig.set.stopAll();
  const s = rig.sink;
  assert.equal(s.text(s.of('d')[0]), 'device_time,code\r\n17800,12\r\n');
  assert.equal(s.text(s.of('e')[0]), '{"device_time":1.5,"v":7}\n');
  assert.equal(rig.store.deviceTime(0), 17_800);
  assert.equal(rig.store.deviceTime(1), 1.5);
});

test('logger: every device preset builds and logs its device\'s output', async () => {
  for (const d of DEVICES) {
    const sim = await simulate(d.program, { seconds: d.id === 'fire-hose' ? 2 : 60, seed: d.seed, lineEnd: d.lineEnd });
    const rig = new Rig();
    rig.now = BASE;
    const ls = d.loggers.map((p) => rig.set.add(fromPreset(p) as LoggerSpec));
    for (const lg of ls) if (lg.state === 'stopped') lg.startNow();
    rig.feed(sim, BASE);
    rig.set.stopAll();
    for (const lg of ls) assert.ok(lg.records > 0, `${d.id}: ${lg.spec.name} wrote ${lg.records}`);
    if (d.id === 'gps-receiver') {
      const rows = csvRows(rig.sink.text(rig.sink.of('position')[0]));
      assert.ok(rows.length > 30 && rows.slice(1).every((r) => r.length === rows[0].length), JSON.stringify(rows.slice(0, 3)));
    }
  }
});

test('logger: tick starts and stops at clock times without lines; nextDue says when', () => {
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add({ name: 'timed', format: 'text', start: { kind: 'at', wall: BASE + 5000 }, stop: { kind: 'after', seconds: 10 } });
  assert.equal(lg.state, 'armed');
  assert.equal(rig.set.nextDue(), BASE + 5000);
  rig.now = BASE + 5000;
  rig.set.tick(BASE + 5000);
  assert.equal(lg.state, 'running');
  assert.equal(rig.sink.files[0].name, 'timed-2026-03-28-120005.txt');
  assert.equal(rig.set.nextDue(), BASE + 15_000);
  rig.line('inside', BASE + 9000);
  rig.now = BASE + 20_000;
  rig.set.tick(BASE + 20_000);
  assert.equal(lg.state, 'stopped');
  assert.equal(rig.sink.closed.get(rig.sink.files[0]), 'stop');
  assert.equal(rig.set.nextDue(), Infinity);
});
