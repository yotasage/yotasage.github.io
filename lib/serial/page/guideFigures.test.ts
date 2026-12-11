import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceById } from '../devices/index';
import { figureLatest, figureRegex, figureSteps, figureUses, LAB_CAPTURE, LAB_LINE } from './guideFigures';

test('the Guide uses the lab board capture the simulated device opens with', () => {
  const lab = deviceById('lab-board')?.loggers[0]?.captures?.[0];
  assert.ok(lab, 'the lab board preset has a step capture of temp');
  assert.deepEqual(lab.kind === 'steps' ? lab.steps : null, LAB_CAPTURE.steps);
  assert.equal(lab.kind === 'steps' ? lab.unit : null, LAB_CAPTURE.unit);
});

test('F2: the steps on the lab board line, each with what it leaves', () => {
  const f = figureSteps();
  assert.equal(f.value, '31.25');
  assert.equal(LAB_LINE.slice(f.start, f.end), '31.25');
  assert.deepEqual(f.rows.map((r) => r.step.kind), ['contains', 'between', 'read']);
  assert.ok(f.rows.every((r) => r.ok));
  assert.deepEqual(f.rows.map((r) => LAB_LINE.slice(r.start, r.end)), ['T1', '31.25', '31.25']);
});

test('F5: the compiled regex is the lab board regex, in six pieces', () => {
  const f = figureRegex();
  assert.equal(f.regex, String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`);
  assert.deepEqual(f.pieces.map((p) => p.source), ['T1 ', String.raw`(?<temp>-?\d+(?:\.\d+)?)`, '-?', String.raw`\d+`, String.raw`(?:\.\d+)?`, ' C']);
});

test('F4: two values from different lines, at most every 2 s with the latest values', () => {
  const f = figureLatest();
  assert.deepEqual(f.lines.slice(0, 2), [{ time: '0.0', text: 'temp 21.4' }, { time: '0.5', text: 'hum 48.0' }]);
  // a row at 0, 2 and 4 s, each with the other value at its latest (none yet at 0 s)
  assert.deepEqual(f.file.lines, ['time,temp,hum', '0.000,21.4,', '2.000,21.5,48.2', '4.000,21.7,48.1']);
});

test('F3: a tile and two files of the same value', () => {
  const f = figureUses();
  assert.deepEqual(f.tile, { label: 'T1', value: '31.30', unit: '°C' });
  assert.equal(f.csv.lines.length, 4, f.csv.lines.join('|'));
  assert.match(f.csv.lines[0], /^time,temp/);
  assert.match(f.csv.lines[1], /^2026-12-11T10:02:03\.512\+01:00,31\.25$/);
  assert.deepEqual(f.text.lines, ['2026-12-11T10:02:03.512+01:00  T1 = 31.25 °C', '2026-12-11T10:02:04.512+01:00  T1 = 31.27 °C', '2026-12-11T10:02:05.512+01:00  T1 = 31.30 °C']);
});
