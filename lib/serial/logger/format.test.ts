import test from 'node:test';
import assert from 'node:assert/strict';

import { CsvWriter, fixedZone, isoLocal, jsonValue, localFields, LOCAL_ZONE, TimeWriter, clockLine } from '../../logging/format';
import { fileName, nextLocalMidnight, safeName } from '../../logging/rotate';
import { BASE, csvRows, euZone } from '../../logging/testbase';
import { Rig } from './testkit';

const EU = euZone();

test('format: times (D9) local with offset, UTC, since start, Unix, none; rounded to the ms', () => {
  const w = Date.UTC(2026, 11, 9, 13, 3, 21, 512);
  assert.equal(new TimeWriter('iso', fixedZone(60)).write(w, 0), '2026-12-09T14:03:21.512+01:00');
  assert.equal(new TimeWriter('iso', fixedZone(-210)).write(w, 0), '2026-12-09T09:33:21.512-03:30');
  assert.equal(new TimeWriter('iso', fixedZone(0)).write(w, 0), '2026-12-09T13:03:21.512+00:00');
  assert.equal(new TimeWriter('utc', fixedZone(60)).write(w, 0), '2026-12-09T13:03:21.512Z');
  const tw = new TimeWriter('iso', fixedZone(60));
  assert.equal(tw.write(w + 487.6, 0), '2026-12-09T14:03:22.000+01:00');
  assert.equal(tw.write(w + 487.4, 0), '2026-12-09T14:03:21.999+01:00');
  assert.equal(tw.write(Date.UTC(2026, 11, 31, 22, 59, 59, 999) + 0.7, 0), '2027-01-01T00:00:00.000+01:00');
  assert.equal(new TimeWriter('since', EU).write(w, 12_345.6), '12.346');
  assert.equal(new TimeWriter('unix', EU).write(w, 0), '1796821401.512');
  assert.equal(new TimeWriter('none', EU).write(w, 0), '');
  // the spring change: 01:59:59.999 +01:00 is followed by 03:00:00.000 +02:00
  const change = Date.UTC(2026, 2, 29, 1);
  assert.equal(isoLocal(change - 1, EU), '2026-03-29T01:59:59.999+01:00');
  assert.equal(isoLocal(change, EU), '2026-03-29T03:00:00.000+02:00');
  // the autumn change: 02:30 local twice, told apart by the offset
  const back = Date.UTC(2026, 9, 25, 1);
  assert.equal(isoLocal(back - 1_800_000, EU), '2026-10-25T02:30:00.000+02:00');
  assert.equal(isoLocal(back + 1_800_000, EU), '2026-10-25T02:30:00.000+01:00');
  assert.equal(clockLine('csv', { stamp: 1234.5678, wall: w }, fixedZone(60)), '# clock pair: unix_ms=1796821401512 stamp_ms=1234.568 local=2026-12-09T14:03:21.512+01:00\r\n');
  assert.deepEqual(JSON.parse(clockLine('json', { stamp: 1, wall: w }, fixedZone(60))), { clock: { unix_ms: 1796821401512, stamp_ms: 1, local: '2026-12-09T14:03:21.512+01:00' } });
});

test('format: the machine\'s own zone when TZ can be set (Europe/Oslo against the EU rules)', (t) => {
  const old = process.env.TZ;
  process.env.TZ = 'Europe/Oslo';
  try {
    if (new Date(Date.UTC(2026, 6, 1)).getTimezoneOffset() !== -120) {
      t.skip('this Node does not follow TZ set at run time');
      return;
    }
    for (let w = Date.UTC(2026, 0, 1); w < Date.UTC(2027, 0, 1); w += 3_599_999) assert.equal(LOCAL_ZONE.offset(w), EU.offset(w), new Date(w).toISOString());
  } finally {
    if (old === undefined) delete process.env.TZ;
    else process.env.TZ = old;
  }
});

test('format: CSV quoting (RFC 4180) and the formula guard (D40); JSON values', () => {
  const c = new CsvWriter();
  const cases: [string, string][] = [
    ['plain', 'plain'], ['a,b', '"a,b"'], ['say "hi"', '"say ""hi"""'], ['two\nlines', '"two\nlines"'], ['cr\r', '"cr\r"'],
    ['=SUM(A1:A9)', "'=SUM(A1:A9)"], ['+cmd', "'+cmd"], ['-- boot --', "'-- boot --"], ['@x', "'@x"], ['\tx', "'\tx"],
    ['-1.5', '-1.5'], ['+3', '+3'], ['-1e-3', '-1e-3'], ['=a,b', `"'=a,b"`], ['', ''],
  ];
  for (const [v, want] of cases) assert.equal(c.field(v), want, JSON.stringify(v));
  assert.equal(new CsvWriter(',', false).field('=1+1'), '=1+1');
  const semi = new CsvWriter(';');
  assert.deepEqual([semi.field('a,b'), semi.field('a;b')], ['a,b', '"a;b"']);
  assert.equal(c.header(['time', 'temp [°C]', 'a,b']), 'time,temp [°C],"a,b"');
  assert.deepEqual(
    [jsonValue('31.20', 31.2, true), jsonValue('+5', 5, true), jsonValue('.5', 0.5, true), jsonValue('0x1F', 31, true), jsonValue('abc', NaN, true), jsonValue('', NaN, true), jsonValue('7', 7, false)],
    ['31.20', '5', '0.5', '31', '"abc"', 'null', '"7"'],
  );
});

test('format: a CSV logger round-trips awkward text through a CSV reader', () => {
  const rig = new Rig();
  rig.now = BASE;
  const texts = ['a, "b" and c', '=1+2', '-- dash', 'semi;colon', 'tab\there', 'é ü 日本 😀'];
  rig.set.add({ name: 'q', format: 'csv', capture: { kind: 'regex', pattern: '^(?<all>.*)$' } });
  for (const [k, s] of texts.entries()) rig.line(s, BASE + k);
  rig.set.stopAll();
  const rows = csvRows(rig.sink.text(rig.sink.files[0]));
  assert.deepEqual(rows[0], ['time', 'all']);
  assert.deepEqual(rows.slice(1).map((r) => r[1].replace(/^'(?=[=+\-@\t\r])/, '')), texts);
});

test('rotate: names (D10), safe names, local midnights on 23-, 24- and 25-hour days', () => {
  assert.equal(fileName('temperature', Date.UTC(2026, 11, 9, 13, 3, 21), EU, 'csv'), 'temperature-2026-12-09-140321.csv');
  assert.equal(fileName('a/b:c', Date.UTC(2026, 11, 9, 13, 3, 21), EU, 'json', 2), 'a_b_c-2026-12-09-140321-3.jsonl');
  assert.deepEqual([safeName(' .x? '), safeName('..'), safeName('ok name')], ['x_', 'log', 'ok name']);
  assert.equal(nextLocalMidnight(Date.UTC(2026, 2, 28, 11), EU), Date.UTC(2026, 2, 28, 23));
  assert.equal(nextLocalMidnight(Date.UTC(2026, 2, 28, 23), EU), Date.UTC(2026, 2, 29, 22));
  assert.equal(nextLocalMidnight(Date.UTC(2026, 9, 24, 22), EU), Date.UTC(2026, 9, 25, 23));
  // every 7 hours through a year: the next midnight is local 00:00:00, later, and no other midnight lies between
  for (let w = Date.UTC(2026, 0, 1); w < Date.UTC(2027, 0, 1); w += 7 * 3_600_000 + 13_000) {
    const m = nextLocalMidnight(w, EU);
    const f = localFields(m, EU);
    assert.equal(f.getUTCHours() * 3600 + f.getUTCMinutes() * 60 + f.getUTCSeconds(), 0, new Date(w).toISOString());
    assert.ok(m > w && m - w <= 25 * 3_600_000);
    assert.equal(localFields(m - 1, EU).getUTCDate(), localFields(w, EU).getUTCDate());
  }
});

test('rotate: at midnight across both changes, and every hour by the line clock', () => {
  const rig = new Rig();
  const start = Date.UTC(2026, 2, 27, 12);
  rig.now = start;
  rig.set.add({ name: 'day', format: 'text', time: 'none', clockLine: false, rotate: { midnight: true } });
  rig.set.add({ name: 'hour', format: 'text', time: 'none', clockLine: false, rotate: { every: 3600 } });
  for (let t = start; t < start + 4 * 86_400_000; t += 600_000) rig.line(new Date(t).toISOString(), t);
  const autumn = Date.UTC(2026, 9, 23, 12);
  rig.set.stopAll();
  const s = rig.sink;
  const days = s.of('day');
  assert.deepEqual(days.map((f) => f.name), ['day-2026-03-27-130000.txt', 'day-2026-03-28-000000.txt', 'day-2026-03-29-000000.txt', 'day-2026-03-30-000000.txt', 'day-2026-03-31-000000.txt']);
  assert.deepEqual(days.slice(1).map((f) => f.wall), [Date.UTC(2026, 2, 27, 23), Date.UTC(2026, 2, 28, 23), Date.UTC(2026, 2, 29, 22), Date.UTC(2026, 2, 30, 22)]);
  assert.equal(s.text(days[2]).trim().split('\n').length, 23 * 6, 'the 23-hour day');
  for (const f of days.slice(0, -1)) assert.equal(s.closed.get(f), 'rotate');
  const hours = s.of('hour');
  for (let k = 1; k < hours.length; k++) assert.equal(hours[k].stamp - hours[k - 1].stamp, 3_600_000);
  assert.ok(hours.some((f) => f.name.endsWith('-2026-03-29-030000.txt')) && !hours.some((f) => f.name.includes('-2026-03-29-02')));
  const rig2 = new Rig();
  rig2.now = autumn;
  rig2.set.add({ name: 'day', format: 'text', time: 'none', clockLine: false, rotate: { midnight: true } });
  for (let t = autumn; t < autumn + 3 * 86_400_000; t += 600_000) rig2.line('x', t);
  rig2.set.stopAll();
  const d2 = rig2.sink.of('day');
  assert.deepEqual(d2.slice(1).map((f) => f.wall), [Date.UTC(2026, 9, 23, 22), Date.UTC(2026, 9, 24, 22), Date.UTC(2026, 9, 25, 23)]);
  assert.equal(rig2.sink.text(d2[2]).trim().split('\n').length, 25 * 6, 'the 25-hour day');
});
