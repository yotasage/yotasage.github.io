// The one logger name the serial monitor keeps for itself, its hidden watches' (D550), is refused in the kept list and in
// what comes from outside; every other name is a visitor's, one with a control character in front too (step L9b).
import test from 'node:test';
import assert from 'node:assert/strict';

import type { LoggerEntry } from '../../logging/page/loggers';
import { writeLoggerEntries } from '../../logging/page/loggerValues';
import { watchName } from './modelParts';
import { checkLoggerValues, readLoggerEntries } from './modelRead';

test('kept loggers: a watch’s name is left out, another name that starts with a control character is kept', () => {
  const names = ['log', watchName('device:lab-board', 'c1'), '\u0002log', '\u0001watched', '\u0001'];
  const list = names.map((name, i): LoggerEntry => ({ id: `l${i + 1}`, port: 'p', portName: 'P', spec: { name, format: 'csv' }, on: true, colour: '#0072b2', dest: 'browser', values: ['temp'] }));
  assert.deepEqual(readLoggerEntries(writeLoggerEntries(list)), list.filter((e) => e.id !== 'l2'));
  assert.deepEqual(list.map((e) => !!checkLoggerValues(e, e.spec).value), [true, false, true, true, true]);
});
