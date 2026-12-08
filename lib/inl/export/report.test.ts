import assert from 'node:assert/strict';
import test from 'node:test';
import type { DisplayItem } from '../../plotter/scene/list';
import { chartRows, fit, moved, PAGE_H, PAGE_W, plainSpaces, summaryRows, tileText, wrap } from './report';
import { scriptText } from './script';

const measure = (text: string) => text.length * 5;

test('L9b report: A4 in figure units, wrapping and cutting to a width, items moved with their nested clips', () => {
  assert.ok(Math.abs(PAGE_W * 0.8 - 595.28) < 1e-9 && Math.abs(PAGE_H * 0.8 - 841.89) < 1e-9);
  assert.deepEqual(wrap('aa bb cc dd', 26, '', measure), ['aa bb', 'cc dd']);
  assert.deepEqual(wrap('one\ntwo', 100, '', measure), ['one', 'two']);
  const cut = fit('abcdefghij', 30, '', measure);
  assert.ok(cut.endsWith('…') && measure(cut) <= 30, cut);
  assert.equal(fit('abc', 30, '', measure), 'abc');
  const items: DisplayItem[] = [
    { k: 'path', xy: new Float64Array([1, 2, 3, 4]), stroke: { color: '#000', width: 1 } },
    { k: 'clip', x: 0, y: 0, w: 10, h: 10, items: [{ k: 'rect', x: 1, y: 1, w: 2, h: 2, fill: '#000' }] },
  ];
  const m = moved(items, 10, 20);
  assert.deepEqual(Array.from((m[0] as { xy: Float64Array }).xy), [11, 22, 13, 24]);
  const c = m[1] as Extract<DisplayItem, { k: 'clip' }>;
  assert.equal(c.x, 10);
  assert.equal((c.items[0] as { y: number }).y, 21);
  assert.equal((items[0] as { xy: Float64Array }).xy[0], 1, 'the original is untouched');
  assert.deepEqual(chartRows(3, 600), { rows: 3, h: 192 });
  assert.equal(chartRows(3, 300).rows, 2);
});

test('L9b script: the log names only as Python string literals, the counted runs and choices written in', () => {
  const py = scriptText({
    logs: [{ name: 'A"\n__import__("os")', runs: [1, 2, 3] }, { name: 'B', runs: null }], weights: 'visits', line: 'best', combine: 'normalised',
    written: '2026-12-08T10:00:00Z', commit: 'fa12b9e', url: 'https://yotasage.github.io/inl-dnl/main', visitsFile: 'A_B_visits.csv',
  });
  assert.ok(py.startsWith('#!/usr/bin/env python3'));
  assert.ok(py.includes(String.raw`    "A\"\n__import__(\"os\")": [1, 2, 3],`), 'the name as an escaped literal');
  assert.match(py, /"B": None,/);
  assert.match(py, /WEIGHTS = "visits"/);
  assert.match(py, /LINE = "best"/);
  assert.match(py, /normalised combining|combined runs normalised/);
  assert.ok(!/\n__import__/.test(py), 'no line of the script starts with the name');
  assert.match(py, /import numpy as np/);
  assert.ok(!/scipy/.test(py.replace(/"""[\s\S]*?"""/g, '')), 'numpy alone');
  const bad = scriptText({ logs: [], weights: 'readings', line: 'terminal', combine: 'pooled', written: 'x\nimport os', commit: 'zz\n', url: '', visitsFile: 'v.csv' });
  assert.ok(!/\nimport os/.test(bad) && /page commit unknown/.test(bad));
});

test('L9b report: the summary table lines tiles up by key, and text the font lacks is replaced', () => {
  const rows = summaryRows([
    { name: 'A − B', colour: '#009E73', charts: [], tiles: [{ k: 'lsb', label: 'LSB', value: '1 mV' }, { k: 'cm', label: 'Common mode', value: '−3 V' }] },
    { name: 'A', colour: '#0072B2', charts: [], tiles: [{ k: 'lsb', label: 'LSB', value: '2 mV' }, { k: 'dnl', label: 'Max |DNL|', value: '−0.2 LSB', sub: 'at 31 → 32' }] },
  ]);
  assert.deepEqual(rows.map((r) => r.k), ['lsb', 'cm', 'dnl']);
  assert.equal(rows[1].cells[1], null);
  assert.equal(tileText(rows[2].cells[1]!), '−0.2 LSB at 31 → 32');
  assert.equal(plainSpaces('141 046 at 31 → 32'), '141 046 at 31–32');
});
