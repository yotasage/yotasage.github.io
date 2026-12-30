// The values strip and the page's model part (S5c3, D165–D172; V2a, D560–D566): the kept setup read and migrated
// through the hub's `adopt`, the strip's offer as a pairs capture with tiles and no logger (D509), "Log this value"
// as a capture of steps with a logger picking it and its tile, a draft's typed captures joined to the list, the
// editor's pins, tiles of a port and a value, one undo entry for changes that span the parts, and the watches left out
// of the loggers that keep the tab awake.
import test from 'node:test';
import assert from 'node:assert/strict';

import { compileSteps } from '../../logging/stepsCompile';
import { suggestValues } from '../../logging/suggest';
import { BASE } from '../../logging/testbase';
import { Rig } from '../logger/testkit';
import { SettingsHub } from '../settings';
import { DEVICES } from '../devices';
import { valueMap } from '../../logging/page/captureList';
import { plannedSpec } from '../../logging/page/capturePlan';
import type { LoggerEntry } from '../../logging/page/loggers';
import { CAPTURES_KEY } from './modelParts';
import {
  CODECS, commitParts, draftSpec, exampleParts, keptParts, loggerOfTile, logValueDraft, newTile, offerParts, offers, plan, savedParts, togglePin, withValue,
} from './model';
import { checkTiles, type PortTileSpec, type StripTileSpec } from './tiles';
import { readTiles, TILES_KEY, writeTiles } from './tilesCodec';
import { attachHub, UndoHistory } from './undo';
import { activeLoggers, moved } from './values';

const port = { key: 'device:weather-station', name: 'Weather station' };
const LAB = { key: 'device:lab-board', name: 'Lab board' };
const T1 = 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C';
const entry = (id: string, name: string, more: Partial<LoggerEntry> = {}): LoggerEntry =>
  ({ id, port: port.key, portName: port.name, spec: { name, format: 'csv', captures: [{ kind: 'regex', pattern: T1 }] }, on: true, colour: '#1d4ed8', dest: 'browser', ...more });
const oldTile = (id: string, logger: string, column: string) => ({ kind: 'value', id, logger, column, label: column, unit: '', decimals: null, si: null, staleMs: null });
const store = () => {
  const m = new Map<string, string>();
  return { m, st: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } };
};
const parts = (h: SettingsHub) => ({ captures: h.get().captures, loggers: h.get().loggers, tiles: h.get().tiles });
const empty = () => ({ captures: { list: [] }, loggers: { list: [] as LoggerEntry[] }, tiles: { list: [] as StripTileSpec[], collapsed: false } });

test('values: a kept setup from before is read through the model and written back in the new form (D506, D560)', () => {
  const { m, st } = store();
  m.set('serial.loggers', JSON.stringify({ v: 1, list: [entry('l1', 'temperature')] }));
  m.set(TILES_KEY, JSON.stringify({ list: [oldTile('t1', 'temperature', 'temp')], collapsed: true }));
  const hub = new SettingsHub(st);
  // nothing of the three parts before the model part has loaded, and nothing written over the kept setup
  assert.deepEqual(hub.get().loggers.list, []);
  assert.deepEqual(hub.get().tiles.list, []);
  hub.set('tiles', { collapsed: false }, 'x');
  assert.equal(JSON.parse(m.get(TILES_KEY) ?? '').list[0].logger, 'temperature');
  hub.adopt(CODECS, keptParts(hub.read));
  const s = hub.get();
  assert.deepEqual(s.captures.list, [{ id: 'c1', kind: 'regex', pattern: T1 }]);
  assert.deepEqual(s.loggers.list.map((e) => [e.spec.name, e.values]), [['temperature', ['temp']]]);
  assert.deepEqual(s.tiles.list.map((t) => (t.kind === 'value' ? `${t.port}|${t.value}` : '')), [`${port.key}|temp`]);
  assert.equal(s.tiles.collapsed, true);
  // written back in the new form, and read the same by a new hub
  assert.equal(JSON.parse(m.get(CAPTURES_KEY) ?? '').list.length, 1);
  assert.equal(JSON.parse(m.get(TILES_KEY) ?? '').list[0].port, port.key);
  const again = new SettingsHub(st);
  again.adopt(CODECS, keptParts(again.read));
  assert.deepEqual(parts(again), parts(hub));
  // the plan: the logger with its capture as before (same file), and one watch for the tile
  const p = plan(s);
  assert.deepEqual(p.entries[0].spec.captures, [{ kind: 'regex', pattern: T1 }]);
  assert.equal(p.entries.length, 2);
  assert.deepEqual(p.feeds.t1, { id: p.entries[1].id, column: 'temp' });
});

test('values: the strip offer makes a pairs capture and tiles, no logger (D509), as one undo entry', () => {
  const lines = ['temp=21.4,hum=48.2,press=1013.2', 'temp=21.5,hum=48.1,press=1013.2', 'boot ok'];
  const sg = suggestValues(lines);
  assert.ok(sg);
  assert.deepEqual(sg.names, ['temp', 'hum', 'press']);
  const { st } = store();
  const hub = new SettingsHub(st);
  hub.adopt(CODECS, keptParts(hub.read));
  const h = new UndoHistory();
  attachHub(h, hub);
  assert.equal(offers(parts(hub), port.key, sg.names), true);
  commitParts(hub, h, offerParts(parts(hub), port, sg.names), 'Tiles');
  const s = hub.get();
  assert.deepEqual(s.captures.list, [{ id: 'c1', kind: 'pairs', values: [{ name: 'temp' }, { name: 'hum' }, { name: 'press' }] }]);
  assert.deepEqual(s.loggers.list, []);
  assert.deepEqual(s.tiles.list.map((t) => (t.kind === 'value' ? t.value : '')), ['temp', 'hum', 'press']);
  assert.equal(offers(parts(hub), port.key, sg.names), false);
  // the same offer on another port uses the list's capture
  const more = offerParts(parts(hub), LAB, ['temp', 'hum', 'press']);
  assert.equal(more.captures.list.length, 1);
  assert.equal(more.tiles.list.length, 6);
  // the watch reads the values as the lines carry them
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add(plan(s).entries[0].spec);
  rig.line(lines[0], BASE);
  assert.deepEqual(lg.valueTexts, ['21.4', '48.2', '1013.2']);
  assert.equal(h.undo(), 'Tiles');
  assert.deepEqual(parts(hub), empty());
});

test('values: Log this value makes a capture of steps, a logger picking it and its tile (D563)', () => {
  const s = empty();
  const line = 'T1 31.25 C';
  const r = logValueDraft(s, { text: line, start: 3, end: 8 }, LAB, '#000000');
  assert.ok(r);
  assert.equal(r.add?.[0].kind, 'steps');
  assert.deepEqual(r.entry.values, [r.value]);
  assert.deepEqual(r.entry.spec.columns, ['time', r.value]);
  // the planned spec is the steps compiled (D523: the owner's own regex for the lab board)
  const spec = draftSpec(s.captures.list, r);
  assert.deepEqual(spec.captures, [compileSteps(r.add?.[0] as never)]);
  assert.equal((spec.captures?.[0] as { pattern: string }).pattern, `T1 (?<${r.value}>-?\\d+(?:\\.\\d+)?) C`);
  // saved: the capture joins the list, the logger picks it, its tile is the port's
  const after = savedParts(s, r, r.entry, [r.entry]);
  assert.equal(after.captures.list.length, 1);
  assert.deepEqual(after.loggers.list[0].values, [r.value]);
  assert.deepEqual(after.tiles.list.map((t) => (t.kind === 'value' ? `${t.port}|${t.value}` : '')), [`${LAB.key}|${r.value}`]);
  // a second click on the same kind of value takes the list's capture
  const again = logValueDraft(after, { text: line, start: 3, end: 8 }, LAB, '#000000');
  assert.deepEqual(again?.add, []);
  assert.equal(again?.value, r.value);
  // the editor of that logger is what "Edit the capture" opens for the tile
  assert.equal(loggerOfTile(after.loggers.list, after.tiles.list[0] as PortTileSpec)?.id, r.entry.id);
});

test('values: a draft\'s typed captures join the list and are picked; pins and tiles of a port and a value', () => {
  const s = { ...empty(), captures: { list: [{ id: 'c1', kind: 'regex' as const, pattern: T1 }] } };
  const e: LoggerEntry = { ...entry('l1', 'both'), spec: { name: 'both', format: 'csv', captures: [{ kind: 'regex', pattern: 'hum=(?<hum>\\d+)' }, { kind: 'regex', pattern: T1 }] }, values: ['temp'] };
  const after = savedParts(s, { entry: e, pin: ['temp', 'hum'] }, e, [e]);
  assert.deepEqual(after.captures.list.map((c) => c.id), ['c1', 'c2'], 'the same recipe is the list\'s own (D555)');
  const saved = after.loggers.list[0];
  assert.deepEqual(saved.values, ['temp', 'hum']);
  assert.equal(saved.spec.captures, undefined);
  assert.equal(after.tiles.list.length, 2);
  assert.equal(plannedSpec(saved, after.captures.list, compileSteps).missing.length, 0);
  // the editor's pin toggles a tile of the logger's port and the value
  const off = togglePin(after.tiles.list, port, 'hum', after.captures.list);
  assert.equal(off.length, 1);
  assert.equal(togglePin(off, port, 'hum', after.captures.list).length, 2);
  // a new tile takes a value the port shows no tile of; another value keeps a label of its own
  assert.equal(newTile({ ...after, tiles: { list: off, collapsed: false } }, port)?.value, 'hum');
  assert.equal(newTile(empty(), port), null);
  const tile = after.tiles.list[0] as PortTileSpec;
  assert.equal(withValue(tile, 'hum', after.captures.list).label, 'hum');
  assert.equal(withValue({ ...tile, label: 'T' }, 'hum', after.captures.list).label, 'T');
  assert.deepEqual(moved(after.tiles.list, after.tiles.list[1].id, -1)?.map((t) => t.id), [after.tiles.list[1].id, after.tiles.list[0].id]);
  assert.equal(moved(after.tiles.list, after.tiles.list[0].id, -1), null);
  assert.ok(valueMap(after.captures.list).has('hum'));
});

test('values: an example opens with its captures, its loggers picking them and port tiles', () => {
  for (const dev of DEVICES) {
    const key = { key: `device:${dev.id}`, name: dev.id };
    const r = exampleParts(dev, key, empty(), ['#000000']);
    if (!r) continue;
    assert.ok(r.tiles.list.every((t) => t.kind === 'counter' || t.port === key.key), dev.id);
    assert.deepEqual(plan(r).blocked, [], dev.id);
    assert.deepEqual(plan(r).unfed, [], dev.id);
  }
});

test('values: loggers that keep the tab awake (D11), watches left out (D561)', () => {
  const i = (state: string, name = 'a') => ({ key: 1, name, state, pause: null, lines: 0, records: 0, unmatched: 0, bytes: 0, files: 0, file: null, columns: [] }) as never;
  assert.equal(activeLoggers([]), 0);
  assert.equal(activeLoggers([i('stopped'), i('running'), i('armed'), i('paused')]), 3);
  assert.equal(activeLoggers([i('running', '\u0001watch device:lab-board c1')]), 0);
});

test('values: damaged kept strips', () => {
  assert.deepEqual(readTiles(null), { list: [], collapsed: false });
  assert.deepEqual(readTiles('{bad'), { list: [], collapsed: false });
  assert.deepEqual(readTiles('"x"'), { list: [], collapsed: false });
  const t: PortTileSpec = { kind: 'value', id: 't1', port: 'device:x', portName: 'x', value: 'b', label: '', unit: '', decimals: 2, si: false, staleMs: null };
  assert.deepEqual(readTiles(JSON.stringify([t, { kind: 'value', id: 't1' }, oldTile('t2', 'a', 'b')])), { list: [t], collapsed: false });
  assert.deepEqual(readTiles(writeTiles({ list: [t], collapsed: true })), { list: [t], collapsed: true });
  assert.equal(checkTiles([oldTile('t2', 'a', 'b')]).length, 1);
});
