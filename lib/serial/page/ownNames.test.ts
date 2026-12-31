// W5 (R38, R39; D690–D699): a logger's own name for a value (its CSV header, its JSON key, a name its template may use)
// and a tile's own name. The logger's name is written in CSV and JSON and kept through a rename of the capture, while a
// logger without one follows the rename; a template may name the value either way; a tile without a name of its own
// (empty, or the value's name as new tiles have it) follows a rename of its value, one with a name keeps it; and kept
// loggers, tiles, sessions and links with headers and labels read as before.
import test from 'node:test';
import assert from 'node:assert/strict';

import { compileSteps } from '../../logging/stepsCompile';
import type { ListCapture } from '../../logging/page/captureList';
import { plannedSpec } from '../../logging/page/capturePlan';
import type { LoggerEntry } from '../../logging/page/loggers';
import { renameValue } from './modelPlan';
import { decodeLink, encodeLink, withLink, type LinkSetup } from './link';
import { previewLogger, type PreviewLine } from '../../logging/page/loggerPreview';
import { unknownNames, withHeader } from '../../logging/page/loggerRow';
import { writeLoggerEntries } from '../../logging/page/loggerValues';
import { checkLoggerValues, readLoggerEntries } from './modelRead';
import { emptySession, readSession, writeSession } from './session';
import { readTiles, writeTiles } from './tilesCodec';
import type { PortTileSpec } from './tiles';
import type { LoggerSpec } from '../../logging/logger';

const LIST: ListCapture[] = [
  { id: 'c1', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' },
];
const T0 = 1_765_440_000_000;
const LAB: PreviewLine[] = Array.from({ length: 12 }, (_, i) => ({ text: `T1 ${(25 + i / 8).toFixed(2)} C`, time: T0 + i * 1000, flags: 0 }));

const entry = (spec: Partial<LoggerSpec>, headers?: Record<string, string>, id = 'l1'): LoggerEntry => ({
  id, port: 'device:lab-board', portName: 'Lab board', on: true, colour: '#3366cc', dest: 'browser',
  spec: { name: `log-${id}`, format: 'csv', ...spec }, values: ['temp'], ...(headers ? { headers } : {}),
});
const tile = (id: string, label: string): PortTileSpec => ({ kind: 'value', id, port: 'device:lab-board', portName: 'Lab board', value: 'temp', label, unit: '°C', decimals: null, si: null, staleMs: null });

function file(e: LoggerEntry, list = LIST) {
  const r = plannedSpec(e, list, compileSteps);
  assert.deepEqual(r.missing, [], `${e.id} plans`);
  const p = previewLogger(r.spec, LAB, { rows: 3 });
  assert.ok(!p.error, p.error ?? '');
  // the file's lines without the clock pair comment
  return p.head.filter((l) => !l.startsWith('#'));
}

test('a logger’s own name is the CSV header and the JSON key; the capture keeps its name', () => {
  const csv = file(entry({ columns: ['time', 'temp'] }, { temp: 'temperature' }));
  assert.match(csv[0], /^time,temperature( \[°C\])?$/, 'the CSV header');
  assert.match(csv[1], /^\d{4}-\d\d-\d\dT[^,]+,2\d\.\d+$/, 'a row: the time and the value');
  const plain = file(entry({ columns: ['time', 'temp'] }));
  assert.match(plain[0], /^time,temp( \[°C\])?$/, 'without one: the capture’s name');
  const json = file(entry({ format: 'json', columns: ['time', 'temp'] }, { temp: 'temperature' }));
  const row = JSON.parse(json.at(-1) as string) as Record<string, unknown>;
  assert.ok('temperature' in row && !('temp' in row), `the JSON key: ${json.at(-1)}`);
  // set and taken away again from the editor's field: the capture's own name (or an empty field) removes it
  const e = withHeader(entry({}), 'temp', 'temperature');
  assert.deepEqual(e.headers, { temp: 'temperature' });
  assert.equal(withHeader(e, 'temp', 'temp').headers, undefined);
});

test('a template may name the value by the capture’s name or the logger’s own', () => {
  const e = entry({ format: 'text', template: '{temp}|{temperature}' }, { temp: 'temperature' });
  const head = file(e);
  assert.equal(head.at(-1), '26.38|26.38', 'both names write the value');
  assert.deepEqual(unknownNames('{temp} {temperature}', ['temp'], { temp: 'temperature' }), []);
  assert.deepEqual(unknownNames('{temp} {temperature}', ['temp']), ['temperature'], 'without the header it is unknown');
  assert.ok(checkLoggerValues(e, e.spec).value, 'the kept form’s check takes it');
  const without = entry({ format: 'text', template: '{temperature}' });
  assert.equal(checkLoggerValues(without, without.spec).problem?.code, 'unknown');
  assert.deepEqual(plannedSpec(without, LIST, compileSteps).missing, ['temperature']);
});

test('a rename of the capture: the logger keeps its own name, a logger without one and a tile without one follow', () => {
  const own = entry({ columns: ['time', 'temp'] }, { temp: 'temperature' }, 'l1');
  const none = entry({ columns: ['time', 'temp'] }, undefined, 'l2');
  const tpl = entry({ format: 'text', template: '{temp}/{temperature}' }, { temp: 'temperature' }, 'l3');
  const r = renameValue({ captures: LIST, loggers: [own, none, tpl], tiles: [tile('a', ''), tile('b', 'temp'), tile('c', 'Board T')] }, 'temp', 't1');
  assert.ok(r.value, r.problem?.detail ?? '');
  const [o, n, t] = r.value.loggers;
  assert.deepEqual([o.values, o.headers, o.spec.columns], [['t1'], { t1: 'temperature' }, ['time', 't1']]);
  assert.equal(n.headers, undefined);
  assert.match(file(o, r.value.captures)[0], /^time,temperature/, 'its own name stays in the file');
  assert.match(file(n, r.value.captures)[0], /^time,t1/, 'the capture’s new name in a logger without one');
  assert.equal(t.spec.template, '{t1}/{temperature}', 'the template’s capture name follows, its own name stays');
  assert.equal(file(t, r.value.captures).at(-1), '26.38/26.38');
  const [a, b, c] = r.value.tiles as PortTileSpec[];
  assert.deepEqual([a.value, a.label], ['t1', ''], 'no name of its own: shows t1');
  assert.deepEqual([b.value, b.label], ['t1', 't1'], 'the value’s name (as new tiles have it) follows');
  assert.deepEqual([c.value, c.label], ['t1', 'Board T'], 'a name of its own is kept');
});

test('kept loggers and tiles, sessions and links with headers and labels read as before', async () => {
  const own = entry({ columns: ['time', 'temp'] }, { temp: 'temperature' });
  const tiles = [tile('a', ''), tile('c', 'Board T')];
  const kept = readLoggerEntries(writeLoggerEntries([own]), new Set(['temp']));
  assert.deepEqual(kept.map((e) => [e.values, e.headers]), [[['temp'], { temp: 'temperature' }]]);
  // a kept list written before W5, by hand: the same
  const before = JSON.stringify({ v: 1, list: [{ id: 'l1', spec: { name: 'log', format: 'csv' }, on: false, port: 'device:lab-board', portName: 'Lab board', colour: '#3366cc', dest: 'browser', values: ['temp'], headers: { temp: 'T1' } }] });
  assert.deepEqual(readLoggerEntries(before).map((e) => e.headers), [{ temp: 'T1' }]);
  assert.deepEqual(readTiles(writeTiles({ list: tiles, collapsed: false })).list.map((x) => x.label), ['', 'Board T']);
  assert.deepEqual(readTiles(JSON.stringify({ list: [{ ...tile('x', 'Old label') }], collapsed: true })).list.map((x) => x.label), ['Old label']);
  const s = { ...emptySession(), captures: LIST, loggers: [{ spec: own.spec, on: false, port: own.port, portName: own.portName, colour: own.colour, dest: own.dest, values: own.values, headers: own.headers }], tiles };
  const r = readSession(writeSession(s));
  assert.ok(r.session, r.error ?? '');
  assert.deepEqual(r.session.loggers.map((l) => l.headers), [{ temp: 'temperature' }]);
  assert.deepEqual(r.session.tiles.map((x) => x.label), ['', 'Board T']);
  const setup: LinkSetup = { loggers: [own.spec], picks: { [own.spec.name]: { values: ['temp'], headers: { temp: 'temperature' } } }, captures: LIST, colours: [], macros: [], tiles, filters: [] };
  const enc = await encodeLink(setup);
  assert.ok(enc.value);
  const dec = await decodeLink(withLink('', enc.value));
  assert.ok(dec.setup, dec.error ?? '');
  assert.deepEqual(dec.setup.picks?.[own.spec.name], { values: ['temp'], headers: { temp: 'temperature' } });
  assert.deepEqual(dec.setup.tiles.map((x) => x.label), ['', 'Board T']);
});
