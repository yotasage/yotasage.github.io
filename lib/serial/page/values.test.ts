import test from 'node:test';
import assert from 'node:assert/strict';

import { LoggerSet } from '../logger/logger';
import { MemorySink } from '../logger/sink';
import { suggestValues } from '../logger/suggest';
import { SettingsHub } from '../settings';
import type { LoggerEntry } from './loggers';
import { checkTiles, type TileSpec } from './tiles';
import { readTiles, TILES_CODEC, TILES_KEY, writeTiles } from './tilesCodec';
import { attachHub, UndoHistory } from './undo';
import { activeLoggers, hasValuesLogger, moved, pinOf, pinsFor, renamedTiles, valuesEntry, valuesSpec } from './values';

const port = { key: 'device:weather-station', name: 'Weather station' };
const entry = (id: string, name: string, more: Partial<LoggerEntry> = {}): LoggerEntry =>
  ({ id, port: port.key, portName: port.name, spec: { name, format: 'csv', captures: [{ kind: 'regex', pattern: 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C' }] }, on: true, colour: '#1d4ed8', dest: 'browser', ...more });

test('values: "Values in these lines" makes a values logger that reads them (D26, D170)', () => {
  const lines = ['temp=21.4,hum=48.2,press=1013.2', 'temp=21.5,hum=48.1,press=1013.2', 'boot ok'];
  const s = suggestValues(lines);
  assert.ok(s);
  assert.deepEqual(s.names, ['temp', 'hum', 'press']);
  const e = valuesEntry([entry('l1', 'values')], s.names, port, '#123456');
  assert.equal(e.id, 'l2');
  assert.equal(e.spec.name, 'values-2');
  assert.deepEqual(e.spec.columns, ['time', 'temp', 'hum', 'press']);
  // the engine takes it and writes the values as the lines carry them
  const sink = new MemorySink();
  const set = new LoggerSet({ sink });
  const lg = set.add(valuesSpec(s.names));
  assert.deepEqual(lg.columnNames, ['time', 'temp', 'hum', 'press']);
  // pins: one tile per value, none twice
  const tiles = pinsFor([], e);
  assert.deepEqual(tiles.map((t) => (t.kind === 'value' ? `${t.id}:${t.logger}.${t.column}` : '')), ['t1:values-2.temp', 't2:values-2.hum', 't3:values-2.press']);
  assert.deepEqual(pinsFor(tiles, e), []);
  assert.deepEqual(pinsFor(tiles.slice(1), e).map((t) => (t.kind === 'value' ? t.column : '')), ['temp']);
  assert.deepEqual(pinsFor([], e, ['hum']).map((t) => (t.kind === 'value' ? t.column : '')), ['hum']);
  assert.equal(pinOf(tiles, 'values-2', 'hum')?.id, 't2');
  assert.equal(pinOf(tiles, 'values', 'hum'), undefined);
  assert.equal(hasValuesLogger([e], port.key, ['temp', 'hum']), true);
  assert.equal(hasValuesLogger([e], port.key, ['temp', 'wind']), false);
  assert.equal(hasValuesLogger([e], 'device:other', ['temp']), false);
  // S6c1 (D280): a regex logger with a group of each name takes them too (the weather station's own logger)
  assert.equal(hasValuesLogger([entry('l1', 'x')], port.key, ['temp']), true);
  assert.equal(hasValuesLogger([entry('l1', 'x')], port.key, ['temp', 'hum']), false);
  assert.equal(hasValuesLogger([entry('l1', 'x', { spec: { name: 'x', format: 'text' } })], port.key, ['temp']), false);
});

test('values: tiles follow a renamed logger, and the strip\'s order', () => {
  const before = [entry('l1', 'temp'), entry('l2', 'other')];
  const tiles: TileSpec[] = [
    { kind: 'value', id: 't1', logger: 'temp', column: 'temp', label: '', unit: '°C', decimals: null, si: null, staleMs: null },
    { kind: 'counter', id: 't2', source: port.key, counts: 'lines', label: 'lines' },
    { kind: 'value', id: 't3', logger: 'other', column: 'temp', label: '', unit: '', decimals: null, si: null, staleMs: null },
  ];
  const after = [entry('l1', 'temperature'), entry('l2', 'other')];
  const r = renamedTiles(tiles, before, after);
  assert.ok(r);
  assert.equal(r[0].kind === 'value' && r[0].logger, 'temperature');
  assert.equal(r[2], tiles[2]);
  assert.equal(renamedTiles(tiles, before, before), null);
  // a swap of names leaves tiles alone (the old name is still a logger's)
  assert.equal(renamedTiles(tiles, before, [entry('l1', 'other'), entry('l2', 'temp')]), null);
  assert.deepEqual(moved(tiles, 't2', -1)?.map((t) => t.id), ['t2', 't1', 't3']);
  assert.equal(moved(tiles, 't1', -1), null);
  assert.equal(moved(tiles, 't3', 1), null);
});

test('values: loggers that keep the tab awake (D11)', () => {
  const i = (state: string) => ({ key: 1, name: 'a', state, pause: null, lines: 0, records: 0, unmatched: 0, bytes: 0, files: 0, file: null, columns: [] }) as never;
  assert.equal(activeLoggers([]), 0);
  assert.equal(activeLoggers([i('stopped'), i('running'), i('armed'), i('paused')]), 3);
});

test('values: the kept strip and undo of a pin joined to its logger (D165, D166)', () => {
  const store = new Map<string, string>();
  const st = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const hub = new SettingsHub(st, { tiles: TILES_CODEC });
  assert.deepEqual(hub.get().tiles, { list: [], collapsed: false });
  assert.equal(hub.get().awake.on, true);
  const h = new UndoHistory();
  attachHub(h, hub);
  const e = entry('l1', 'temp');
  hub.set('loggers', { list: [e] }, 'Added temp');
  h.seal();
  const before = hub.get().tiles;
  const after = { ...before, list: pinsFor(before.list, e) };
  hub.restore('tiles', after);
  h.join({ undo: () => hub.restore('tiles', before), redo: () => hub.restore('tiles', after) });
  assert.equal(h.undo(), 'Added temp');
  assert.deepEqual(hub.get().loggers.list, []);
  assert.deepEqual(hub.get().tiles.list, []);
  assert.equal(h.redo(), 'Added temp');
  assert.equal(hub.get().loggers.list.length, 1);
  assert.equal(hub.get().tiles.list.length, 1);
  // kept, and read back by a new hub
  hub.set('tiles', { collapsed: true }, 'Folded');
  hub.set('awake', { on: false }, 'Screen may sleep');
  const again = new SettingsHub(st, { tiles: TILES_CODEC });
  assert.deepEqual(again.get().tiles, hub.get().tiles);
  assert.equal(again.get().awake.on, false);
  assert.equal(JSON.parse(store.get(TILES_KEY) ?? '').list[0].logger, 'temp');
  // a join with nothing to join is an entry of its own
  const h2 = new UndoHistory();
  let v = 0;
  h2.join({ undo: () => (v = 0), redo: () => (v = 1) }, 'Pinned');
  v = 1;
  assert.equal(h2.undo(), 'Pinned');
  assert.equal(v, 0);
});

test('values: damaged kept strips', () => {
  assert.deepEqual(readTiles(null), { list: [], collapsed: false });
  assert.deepEqual(readTiles('{bad'), { list: [], collapsed: false });
  assert.deepEqual(readTiles('"x"'), { list: [], collapsed: false });
  const t = { kind: 'value', id: 't1', logger: 'a', column: 'b', label: '', unit: '', decimals: 2, si: false, staleMs: null };
  assert.deepEqual(readTiles(JSON.stringify([t, { kind: 'value', id: 't1' }])), { list: checkTiles([t]), collapsed: false });
  assert.deepEqual(readTiles(writeTiles({ list: [t as TileSpec], collapsed: true })), { list: checkTiles([t]), collapsed: true });
});
