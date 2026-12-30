import test from 'node:test';
import assert from 'node:assert/strict';

import { LogTimes, logKindOf, splitFields } from './logfile';
import { CsvWriter, LOCAL_ZONE, TimeWriter, clockLine } from '../logging/format';

const WALL = Date.UTC(2026, 11, 9, 13, 3, 21, 512);

test('a text logger file: the clock pair and ISO times, the time taken off the line', () => {
  const tw = new TimeWriter('iso', LOCAL_ZONE);
  const lt = new LogTimes('record-1.txt');
  const pair = lt.read(clockLine('text', { stamp: 5, wall: WALL }, LOCAL_ZONE).trimEnd());
  assert.equal(pair.t, WALL);
  const line = `${tw.write(WALL + 1234, 0)} T=21.5 V=3.30`;
  const r = lt.read(line);
  assert.equal(r.t, WALL + 1234);
  assert.equal(line.slice(r.cut), 'T=21.5 V=3.30');
  const utc = new TimeWriter('utc', LOCAL_ZONE).write(WALL + 7, 0);
  assert.equal(lt.read(`${utc} → ping`).t, WALL + 7);
  assert.deepEqual(lt.read('no time here'), { t: NaN, cut: 0 });
});

test('a logger CSV: the header names the time column, rows keep their text', () => {
  const lt = new LogTimes('values.csv');
  const tw = new TimeWriter('iso', LOCAL_ZONE);
  const csv = new CsvWriter();
  assert.equal(lt.read(clockLine('csv', { stamp: 5, wall: WALL }, LOCAL_ZONE).trimEnd()).t, WALL);
  assert.ok(Number.isNaN(lt.read(csv.header(['source', 'time', 'line'])).t));
  const r = lt.read(`lab,${tw.write(WALL + 50, 0)},${csv.field('a, "b"')}`);
  assert.equal(r.t, WALL + 50);
  assert.equal(r.cut, 0);
  assert.equal(lt.timed, 2);
});

test('since and Unix seconds, JSON lines and a semicolon CSV', () => {
  const since = new LogTimes('s.txt');
  since.read(`# clock pair: unix_ms=${WALL} stamp_ms=5.000 local=x`);
  assert.equal(since.read('1.250 hello').t, WALL + 1250);
  const unix = new LogTimes('u.csv');
  unix.read('time;v');
  assert.equal(unix.read(`${(WALL / 1000).toFixed(3)};4`).t, WALL);
  const j = new LogTimes('v.jsonl');
  assert.equal(j.read(`{"time":"2026-12-09T13:03:21.512Z","v":1}`).t, WALL);
  assert.equal(j.read(`{"time":${(WALL / 1000).toFixed(3)},"v":1}`).t, WALL);
  assert.equal(logKindOf('a.LOG'), 'text');
});

test("the page's saved terminal: time of day on the file's day, rolling over midnight", () => {
  const day = new Date(2026, 11, 9, 23, 0, 0).getTime();
  const lt = new LogTimes('serial-lab-2026-12-09-2300.txt', day);
  const a = lt.read('23:59:59.900 last');
  assert.equal(a.t, new Date(2026, 11, 9, 23, 59, 59, 900).getTime());
  const b = lt.read('00:00:00.100 first');
  assert.equal(b.t, new Date(2026, 11, 10, 0, 0, 0, 100).getTime());
  assert.equal('00:00:00.100 first'.slice(b.cut), 'first');
  assert.equal(lt.read('2026-12-09 08:00:00.000 dated').t, new Date(2026, 11, 9, 8).getTime());
});

test('CSV fields with quotes', () => {
  assert.deepEqual(splitFields('a,"b,""c""",d', ',', 3), ['a', 'b,"c"', 'd']);
  assert.deepEqual(splitFields('a,b', ',', 1), ['a']);
});
