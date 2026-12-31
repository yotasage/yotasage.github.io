// A logger of label=value pairs without given names learns its columns from the first line that has any. A column its spec
// names and that line lacks stays empty (BL847): it used to throw on every batch, and the loggers after it lost their lines.
import test from 'node:test';
import assert from 'node:assert/strict';

import { ArraySource } from './arraySource';
import { LoggerSet, type LoggerSpec } from './logger';
import { MemorySink } from './sink';
import { BASE, euZone } from './testbase';

function log(specs: LoggerSpec[], lines: string[]): Record<string, string> {
  const sink = new MemorySink();
  const source = new ArraySource();
  let now = BASE;
  const set = new LoggerSet({ sink, zone: euZone(), clock: () => ({ stamp: now, wall: now }), cpu: () => 0 });
  for (const s of specs) set.add({ time: 'since', clockLine: false, ...s });
  for (const l of lines) {
    source.add(l, now, 0);
    set.lines(source, source.end - 1, source.end, 'a');
    now += 1000;
  }
  set.stopAll();
  return Object.fromEntries(sink.files.map((f) => [f.logger, new TextDecoder().decode(sink.bytes(f))]));
}

const LINES = ['boot', 'temp=20.5', 'temp=21 hum=40', 'temp=22'];

test('late columns: a named column the first values lack stays empty, and the loggers after it get every line', () => {
  const out = log([
    { name: 'csv', format: 'csv', captures: [{ kind: 'values' }], columns: ['time', 'temp', 'hum', 'line'] },
    { name: 'json', format: 'json', captures: [{ kind: 'values' }], columns: ['hum', 'temp'] },
    { name: 'all', format: 'text', time: 'none' },
  ], LINES);
  assert.deepEqual(out.all.trimEnd().split(/\r?\n/), LINES);
  assert.equal(out.csv, 'time,temp,hum,line\r\n1.000,20.5,,temp=20.5\r\n2.000,21,,temp=21 hum=40\r\n3.000,22,,temp=22\r\n');
  assert.deepEqual(out.json.trim().split('\n').map((l) => JSON.parse(l)), [{ hum: null, temp: 20.5 }, { hum: null, temp: 21 }, { hum: null, temp: 22 }]);
});

test('late columns: columns known beforehand are still refused when they name none', () => {
  assert.throws(() => log([{ name: 'a', format: 'csv', captures: [{ kind: 'values', names: ['temp'] }], columns: ['hum'] }], []), /There is no column “hum”/);
  assert.throws(() => log([{ name: 'a', format: 'csv', columns: ['hum'] }], []), /There is no column “hum”/);
});
