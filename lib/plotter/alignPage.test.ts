// N4b: the page's side of comparing captures (docs/plotter/notes-N4.md "N4b"): which formula traces follow a changed
// transform (and in which order), the difference formula and its label, and the own-X formula helpers.

import assert from 'node:assert/strict';
import test from 'node:test';
import { differenceFormula, followTargets } from './alignPage';
import { evaluateFormula } from './math';
import { ownAxisFirstName, ownAxisKind, ownAxisUnit } from './ownAxis';

const tr = (id: string, label: string, expression?: string) => ({ id, label, ...(expression !== undefined ? { expression } : {}) });

test('followTargets: formulas reading a changed trace, their readers after them, a formula whose own offset changed', () => {
  const traces = [
    tr('a', 'C3'),
    tr('b', 'C4'),
    tr('z', 'other'),
    tr('dd', 'twice', '2 * "C3 − C4"'),
    tr('d', 'C3 − C4', 'C3 - C4'),
    tr('q', 'q', 'abs(other)'),
    tr('x', 'xc', 'xcorr("C3", c4)'),
  ];
  assert.deepEqual(followTargets(traces, new Set(['b'])), ['d', 'dd', 'x']);
  assert.deepEqual(followTargets(traces, new Set(['z'])), ['q']);
  assert.deepEqual(followTargets(traces, new Set(['d'])), ['d', 'dd']);
  assert.deepEqual(followTargets(traces, new Set(['nothing'])), []);
});

test('differenceFormula: labels as the reader takes them, a free label, and the values are A − B', () => {
  const f = differenceFormula({ label: 'C3' }, { label: 'v (out)' }, ['C3 − v (out)', 'c3 − V (OUT) (2)']);
  assert.ok(f);
  assert.equal(f.expression, 'C3 - "v (out)"');
  assert.equal(f.label, 'C3 − v (out) (3)');
  assert.equal(differenceFormula({ label: `a"'b` }, { label: 'x' }, []), null);
  const x = Float64Array.from([0, 1, 2]);
  const channels = new Map([['C3', Float64Array.from([1, 2, 3])], ['v (out)', Float64Array.from([0.5, 0.5, 4])]]);
  assert.deepEqual([...evaluateFormula(f.expression, { x, channels }).y], [0.5, 1.5, -1]);
});

test('own-X formulas: the kind, the default unit and the first signal', () => {
  assert.equal(ownAxisKind(' xcorr(a, b)'), 'lag');
  assert.equal(ownAxisKind('TFMAG("in", out, 1024)'), 'freq');
  assert.equal(ownAxisKind('2 * xcorr(a, b)'), null);
  assert.equal(ownAxisKind('a - b'), null);
  assert.equal(ownAxisUnit('tfmag(a, b)'), 'dB');
  assert.equal(ownAxisUnit('tfphase(a, b)'), '°');
  assert.equal(ownAxisUnit('tfcoh(a, b)'), '');
  assert.equal(ownAxisFirstName('xcorr("C3 [V]", C4)'), 'C3 [V]');
  assert.equal(ownAxisFirstName("tfmag('in', out)"), 'in');
  assert.equal(ownAxisFirstName('tfmag(in_1, out)'), 'in_1');
  assert.equal(ownAxisFirstName('tfmag(2 * in, out)'), null);
});
