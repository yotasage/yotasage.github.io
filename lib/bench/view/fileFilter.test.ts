import test from 'node:test';
import assert from 'node:assert/strict';

import { choicesOf, dateWindow, DEFAULT_FILE_SORT, fileMatches, type FileFilter, filterOn, firstDesc, fold, NO_FILTER, readFileSort, sortFiles } from './fileFilter';
import { DEFAULT_SETTINGS, parseSettings, serializeSettings, setFilesSort } from './settings';

// Local times (the runner sets TZ=Europe/Oslo).
const at = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime();
const NOW = at(2026, 12, 17, 12, 0);

type F = Parameters<typeof fileMatches>[0];
const file = (name: string, o: Partial<F> = {}): F => ({ kind: 'data', model: 'HMC8012', serial: '029645241', name, size: 100, started: NOW - 60000, ended: NOW - 1000, ...o });
const FILES: F[] = [
  file('HMC8012_029645241_1.csv', { started: at(2026, 12, 15, 9), ended: at(2026, 12, 15, 10), size: 500 }),
  file('Events_2026-12-17.csv', { kind: 'events', model: '', serial: '', started: at(2026, 12, 17, 8), ended: 0, size: 20 }),
  file('HMC8042_SIM0003_1.csv', { model: 'HMC8042', serial: 'SIM0003', started: at(2026, 12, 16, 23), ended: at(2026, 12, 17, 1), size: 300 }),
  file('InstrumentControl_debug_x.txt', { kind: 'debug', model: '', serial: '', started: at(2026, 12, 17, 11), ended: 0, size: 900 }),
  file('HMC8012_SIM0002_1.csv', { serial: 'SIM0002', started: at(2026, 11, 1, 12), ended: at(2026, 11, 1, 13), size: 300 }),
];
const names = (fs: readonly F[]): string[] => fs.map((f) => f.name);
const only = (filter: Partial<FileFilter>, extra: (f: F) => string = () => ''): string[] => names(FILES.filter((f) => fileMatches(f, { ...NO_FILTER, ...filter }, NOW, extra(f))));

test('the default sort is the newest first; each key sorts both ways', () => {
  assert.deepEqual(DEFAULT_FILE_SORT, { by: 'date', desc: true });
  assert.deepEqual(names(sortFiles(FILES, DEFAULT_FILE_SORT)), [FILES[3].name, FILES[1].name, FILES[2].name, FILES[0].name, FILES[4].name]);
  assert.deepEqual(names(sortFiles(FILES, { by: 'date', desc: false })), [FILES[4].name, FILES[0].name, FILES[2].name, FILES[1].name, FILES[3].name]);
  assert.deepEqual(names(sortFiles(FILES, { by: 'name', desc: false })), ['Events_2026-12-17.csv', 'HMC8012_029645241_1.csv', 'HMC8012_SIM0002_1.csv', 'HMC8042_SIM0003_1.csv', 'InstrumentControl_debug_x.txt']);
  // Equal sizes (300) go newest first in either direction.
  assert.deepEqual(names(sortFiles(FILES, { by: 'size', desc: true })), [FILES[3].name, FILES[0].name, FILES[2].name, FILES[4].name, FILES[1].name]);
  assert.deepEqual(names(sortFiles(FILES, { by: 'size', desc: false })), [FILES[1].name, FILES[2].name, FILES[4].name, FILES[0].name, FILES[3].name]);
  // BL552: Size sorts by the room a file takes: a compressed file by its compressed size.
  const packed = FILES.map((f, i) => (i === 3 ? { ...f, stored: 120 } : f));
  assert.deepEqual(names(sortFiles(packed, { by: 'size', desc: true })), [FILES[0].name, FILES[2].name, FILES[4].name, FILES[3].name, FILES[1].name]);
  // By instrument: model then serial; files of no instrument last either way, newest first among them.
  assert.deepEqual(names(sortFiles(FILES, { by: 'instrument', desc: false })), [FILES[0].name, FILES[4].name, FILES[2].name, FILES[3].name, FILES[1].name]);
  assert.deepEqual(names(sortFiles(FILES, { by: 'instrument', desc: true })), [FILES[2].name, FILES[4].name, FILES[0].name, FILES[3].name, FILES[1].name]);
  assert.deepEqual([firstDesc('date'), firstDesc('size'), firstDesc('name'), firstDesc('instrument')], [true, true, false, false]);
  // A new array; the input is left as it was.
  const copy = [...FILES];
  sortFiles(FILES, { by: 'name', desc: true });
  assert.deepEqual(FILES, copy);
});

test('the kind and instrument filters', () => {
  assert.deepEqual(only({ kind: 'events' }), ['Events_2026-12-17.csv']);
  assert.deepEqual(only({ kind: 'debug' }), ['InstrumentControl_debug_x.txt']);
  assert.deepEqual(only({ who: 'm:HMC8012' }), [FILES[0].name, FILES[4].name]);
  assert.deepEqual(only({ who: 'i:HMC8012:SIM0002' }), [FILES[4].name]);
  assert.deepEqual(only({ who: 'm:HMC8012', kind: 'events' }), []);
  assert.deepEqual(choicesOf(FILES), {
    kinds: ['data', 'events', 'debug'],
    models: ['HMC8012', 'HMC8042'],
    instruments: [{ model: 'HMC8012', serial: '029645241' }, { model: 'HMC8012', serial: 'SIM0002' }, { model: 'HMC8042', serial: 'SIM0003' }],
  });
});

test('the date filter keeps files with any of their span in the window', () => {
  assert.equal(dateWindow(NO_FILTER, NOW), null);
  assert.deepEqual(dateWindow({ ...NO_FILTER, date: 'today' }, NOW), [at(2026, 12, 17), Infinity]);
  // Today: the open events and debug files, and the log that ran from last night into today.
  assert.deepEqual(only({ date: 'today' }), [FILES[1].name, FILES[2].name, FILES[3].name]);
  assert.deepEqual(only({ date: 'hour' }), [FILES[1].name, FILES[3].name]);
  assert.deepEqual(only({ date: 'week' }), [FILES[0].name, FILES[1].name, FILES[2].name, FILES[3].name]);
  assert.deepEqual(only({ date: 'month' }), names(FILES.slice(0, 4)));
  // A range of whole local days; either end open; ends the wrong way round are swapped.
  assert.deepEqual(only({ date: 'range', from: '2026-12-15', to: '2026-12-15' }), [FILES[0].name]);
  assert.deepEqual(only({ date: 'range', from: '2026-12-16', to: '2026-12-15' }), [FILES[0].name, FILES[2].name]);
  assert.deepEqual(only({ date: 'range', to: '2026-12-01' }), [FILES[4].name]);
  assert.deepEqual(only({ date: 'range', from: '2026-12-17' }), [FILES[1].name, FILES[2].name, FILES[3].name]);
  // A range with no end set filters nothing and does not count as a filter.
  assert.deepEqual(only({ date: 'range' }), names(FILES));
  assert.equal(filterOn({ ...NO_FILTER, date: 'range', from: 'x' }), false);
  assert.equal(filterOn({ ...NO_FILTER, date: 'range', from: '2026-12-01' }), true);
  assert.equal(filterOn(NO_FILTER), false);
  assert.equal(filterOn({ ...NO_FILTER, text: '   ' }), false);
  assert.equal(filterOn({ ...NO_FILTER, date: 'today' }), true);
});

test('the search: every word, in any case, accents ignored, in the name, model, serial and the extra words', () => {
  assert.equal(fold('Måling ÉVÉNEMENT Strøm Ærfugl'), 'maling evenement strom aerfugl');
  assert.deepEqual(only({ text: 'sim0002' }), [FILES[4].name]);
  assert.deepEqual(only({ text: 'hmc8012 csv' }), [FILES[0].name, FILES[4].name]);
  assert.deepEqual(only({ text: 'hmc8012 debug' }), []);
  // The nickname and the kind's words come from the page.
  const extra = (f: F): string => (f.serial === 'SIM0003' ? 'Strømforsyning' : f.kind === 'events' ? 'Hendelser' : '');
  assert.deepEqual(only({ text: 'stromforsyning' }, extra), [FILES[2].name]);
  assert.deepEqual(only({ text: 'HENDELSER' }, extra), [FILES[1].name]);
});

test('the sort is kept in the settings; settings stored before C9 load with the default', () => {
  assert.deepEqual(DEFAULT_SETTINGS.filesSort, DEFAULT_FILE_SORT);
  assert.deepEqual(parseSettings('{"v":1,"tool":{},"reconnect":false}').filesSort, DEFAULT_FILE_SORT);
  const s = setFilesSort(DEFAULT_SETTINGS, { by: 'size', desc: false });
  assert.deepEqual(parseSettings(serializeSettings(s)).filesSort, { by: 'size', desc: false });
  assert.equal(setFilesSort(s, { by: 'size', desc: false }), s);
  for (const v of ['null', '"date"', '{"by":"colour"}', '[]']) assert.deepEqual(parseSettings(`{"v":1,"filesSort":${v}}`).filesSort, DEFAULT_FILE_SORT);
  assert.deepEqual(readFileSort({ by: 'name' }), { by: 'name', desc: true });
});
