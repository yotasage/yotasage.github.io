// W2 (R37, D660–D663): simulated devices have port names like real ones (SCOM1…SCOM7, fixed per device); a logger's
// `{port}` writes the port's name for a simulated and a real port alike. Engine only (the harness's `npm run check`
// compiles lib/serial alone); the old forms with SCOM names are in page/simPortsOld.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from './devices';
import '../logging/mods';
import type { LoggerSpec } from '../logging/logger';
import { BASE, csvRows } from '../logging/testbase';
import { Rig } from './logger/testkit';
import { deviceShort, shownPort, SIM_PORT_NUMBERS, simPortName } from './simPorts';

test('simulated ports: every device has its own fixed SCOM number, in the examples’ order', () => {
  assert.deepEqual(DEVICES.map((d) => [d.id, simPortName(d.id)]), [
    ['lab-board', 'SCOM1'],
    ['weather-station', 'SCOM2'],
    ['gps-receiver', 'SCOM3'],
    ['booting-gadget', 'SCOM4'],
    ['command-console', 'SCOM5'],
    ['flaky-sensor', 'SCOM6'],
    ['fire-hose', 'SCOM7'],
  ]);
  assert.deepEqual(Object.keys(SIM_PORT_NUMBERS).sort(), DEVICES.map((d) => d.id).sort(), 'the devices and the numbers agree');
  assert.equal(new Set(Object.values(SIM_PORT_NUMBERS)).size, DEVICES.length, 'no number twice');
  for (const d of DEVICES) assert.match(simPortName(d.id), /^SCOM\d+$/);
  assert.equal(simPortName('toString'), 'SCOM?', 'an unknown id is no number (not a property of Object)');
});

test('simulated ports: the name shown for a key, whatever name a logger or tile kept', () => {
  for (const kept of ['Lab board with a temperature sensor', 'Lab board', 'lab-board', '']) assert.equal(shownPort('device:lab-board', kept), 'SCOM1');
  assert.equal(shownPort('device:fire-hose', 'Fire hose'), 'SCOM7');
  assert.equal(shownPort('usb:2e8a-0009', 'Bench Pico'), 'Bench Pico', 'a real port keeps its name');
  assert.equal(shownPort('usb:2e8a-0009', ''), 'usb:2e8a-0009', 'else its key, as before');
});

test('simulated ports: a device\'s short name beside its port name where its full name is long', () => {
  const words: Record<string, string> = { 'serial.dev.lab-board': 'Lab board with a temperature sensor', 'serial.dev.lab-board.short': 'Lab board', 'serial.dev.fire-hose': 'Fire hose' };
  const t = (k: string) => words[k] ?? k;
  assert.equal(deviceShort(t, 'lab-board'), 'Lab board');
  assert.equal(deviceShort(t, 'fire-hose'), 'Fire hose', 'no short name: the full one');
});

/** A text logger with a template over lines of two sources; the names the page gave them. */
function written(spec: LoggerSpec, names: Record<string, string | null>, lines: readonly [string, string][]): string {
  const rig = new Rig();
  rig.now = BASE;
  for (const [source, name] of Object.entries(names)) rig.set.sourceName(source, name);
  rig.set.add({ clockLine: false, ...spec });
  lines.forEach(([source, text], i) => rig.line(text, BASE + i * 1000, 0, source));
  rig.set.stopAll();
  const [f] = rig.sink.of(spec.name);
  return f ? rig.sink.text(f) : '';
}

test('{port}: a simulated port writes its SCOM name, a real port its name, a port the page named nothing its id', () => {
  const tpl: LoggerSpec = { name: 'tpl', format: 'text', time: 'none', template: '{port}: {line}' };
  const lines = [['dev-lab-board', 'T1 20.5 C'], ['port-1', 'temp=21'], ['port-2', 'hello']] as [string, string][];
  assert.equal(written(tpl, { 'dev-lab-board': simPortName('lab-board'), 'port-1': 'Raspberry Pi Pico 2', 'port-2': null }, lines),
    'SCOM1: T1 20.5 C\nRaspberry Pi Pico 2: temp=21\nport-2: hello\n');
  // as before W2: no names given, the source ids
  assert.equal(written(tpl, {}, lines), 'dev-lab-board: T1 20.5 C\nport-1: temp=21\nport-2: hello\n');
  // a rename (the profile's name, " · 2") writes the new name from then on; null goes back to the id
  const rig = new Rig();
  rig.set.add({ ...tpl, clockLine: false });
  rig.set.sourceName('port-1', 'Pico');
  rig.line('a', BASE, 0, 'port-1');
  rig.set.sourceName('port-1', 'Pico · 2');
  rig.line('b', BASE + 1, 0, 'port-1');
  rig.set.sourceName('port-1', null);
  rig.line('c', BASE + 2, 0, 'port-1');
  rig.set.stopAll();
  assert.equal(rig.sink.text(rig.sink.of('tpl')[0]), 'Pico: a\nPico · 2: b\nport-1: c\n');
  // the CSV `source` column of a logger over two sources writes the names too
  const csv = written({ name: 'two', format: 'csv', time: 'none', rule: { sources: ['dev-lab-board', 'port-1'] } }, { 'dev-lab-board': 'SCOM1', 'port-1': 'Bench Pico' }, lines);
  assert.deepEqual(csvRows(csv), [['time', 'source', 'line'], ['', 'SCOM1', 'T1 20.5 C'], ['', 'Bench Pico', 'temp=21']]);
});
