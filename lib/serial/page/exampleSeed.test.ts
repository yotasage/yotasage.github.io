import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import { createCapture } from '../../logging/capture';
import type { LoggerEntry } from '../../logging/page/loggers';
import { exampleSetup, readSeen, writeSeen } from './exampleSeed';
import { checkTiles, type TileSpec } from './tiles';

const dev = (id: string) => DEVICES.find((d) => d.id === id)!;
const PALETTE = ['#0072b2', '#e69f00', '#009e73'];

test('exampleSeed: the lab board opens with its temperature logger (on) and its T1 tile in °C (S6c1, D280)', () => {
  const port = { key: 'device:lab-board', name: 'Lab board' };
  const r = exampleSetup(dev('lab-board'), port, [], [], PALETTE);
  assert.ok(r);
  assert.equal(r.loggers.length, 1);
  const e = r.loggers[0];
  assert.deepEqual([e.id, e.port, e.on, e.colour, e.spec.name, e.spec.format], ['l1', 'device:lab-board', true, '#0072b2', 'temperature', 'csv']);
  assert.deepEqual(e.spec.columns, ['time', 'temp']);
  assert.equal(e.spec.start, undefined, 'started by the entry, not a start rule');
  assert.ok(e.spec.captures?.[0]?.kind === 'regex');
  const cap = createCapture(e.spec.captures[0]);
  assert.deepEqual(cap.columns.map((c) => [c.name, c.unit]), [['temp', '°C']]);
  assert.deepEqual(r.tiles.map((t) => t.kind === 'value' && [t.label, t.logger, t.column, t.unit]), [['T1', 'temperature', 'temp', '°C']]);
  assert.equal(checkTiles(r.tiles).length, 1, 'the tile passes the hub\'s check');
});

test('exampleSeed: names made unique are followed by the tiles; manual presets are off; counters name the port', () => {
  const port = { key: 'device:weather-station', name: 'Weather station' };
  const have: LoggerEntry[] = [{ id: 'l1', port: 'device:x', portName: 'x', spec: { name: 'weather', format: 'text' }, on: true, colour: '#0072b2', dest: 'browser' }];
  const tiles: TileSpec[] = [{ kind: 'counter', id: 't1', source: 'device:x', counts: 'lines', label: 'x' }];
  const r = exampleSetup(dev('weather-station'), port, have, tiles, PALETTE);
  assert.ok(r);
  assert.deepEqual(r.loggers.map((e) => [e.id, e.spec.name, e.colour]), [['l1', 'weather', '#0072b2'], ['l2', 'weather-2', '#e69f00']]);
  assert.deepEqual(r.tiles.slice(1).map((t) => t.kind === 'value' && [t.id, t.logger, t.column, t.unit]), [['t2', 'weather-2', 'temp', '°C'], ['t3', 'weather-2', 'hum', '%'], ['t4', 'weather-2', 'press', 'hPa']]);
  const hose = exampleSetup(dev('fire-hose'), { key: 'device:fire-hose', name: 'Fire hose' }, [], [], PALETTE);
  assert.deepEqual(hose?.loggers.map((e) => [e.spec.name, e.on]), [['raw', false]]);
  assert.deepEqual(hose?.tiles, [{ kind: 'counter', id: 't1', source: 'device:fire-hose', counts: 'lines', label: 'lines' }]);
  const gps = exampleSetup(dev('gps-receiver'), { key: 'device:gps-receiver', name: 'GPS' }, [], [], PALETTE);
  assert.deepEqual(gps?.loggers[0].spec.rule?.steps?.map((s) => [s.kind, s.text, s.regex]), [['include', String.raw`^\$GPGGA`, true]]);
  assert.equal(gps?.loggers[0].spec.captures?.[0]?.kind === 'regex' && gps.loggers[0].spec.captures[0].columns, undefined, 'no tile, no units');
  assert.equal(exampleSetup(dev('command-console'), { key: 'device:command-console', name: 'c' }, [], [], PALETTE), null);
});

test('exampleSeed: the examples already set up, kept as a list', () => {
  assert.deepEqual([...readSeen(writeSeen(new Set(['lab-board', 'gps-receiver'])))], ['lab-board', 'gps-receiver']);
  assert.deepEqual([...readSeen('{bad')], []);
  assert.deepEqual([...readSeen('[1,"a"]')], ['a']);
  assert.deepEqual([...readSeen(null)], []);
});
