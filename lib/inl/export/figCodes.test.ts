// K28 (BL721): the ADC figures combined by hand follow the page's codes as a single one does: each chart its own on an
// axis of its own, one range on a shared axis, an own range kept, and the ways back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { newFigure, type ExportFigure } from '../exportTab/doc';
import { swapParts } from '../exportTab/parts';
import { codesChoice, followCodes, pageRanges, takesCodes, withoutCodes } from './figCodes';
import { caseCombined, caseLogs, casePage, k28Cases } from './k28Cases';
import { caseRange } from './k23Cases';

const adc = caseLogs();
const page = casePage([60, 90], [120, 160]);
const x = (f: ExportFigure, id: string) => f.view.panels[id]?.x;
const one = (kind: string, init: Partial<ExportFigure> = {}) => newFigure('f1', kind, { kind: 'adc', id: 'A', name: 'A', sha256: null } as ExportFigure['source'], 'A', init);
const at = (a: number, b: number) => [a - 0.75, b + 0.75];
const near = (got: readonly number[] | null | undefined, want: readonly number[]) => assert.ok(got && got.every((v, i) => Math.abs(v - want[i]) < 1e-9), `${got} is not ${want}`);

test('a figure of one kind is as before: its own chart, and the histogram first in the stack of both', () => {
  assert.deepEqual(followCodes(one('adc-hist'), adc, page).view, caseRange('hist', 60, 90));
  assert.deepEqual(Object.keys(followCodes(one('adc-hist-trans'), adc, page).view.panels), ['hist', 'trans-dnl', 'trans-inl']);
  near(x(followCodes(one('adc-hist-trans'), adc, page), 'trans-dnl'), at(60, 90));
  near(x(followCodes(one('adc-hist-trans'), adc, casePage(null, [120, 160])), 'hist'), at(120, 160));
  const all = one('adc-trans', { options: { codes: 'all' } });
  assert.equal(followCodes(all, adc, page), all);
  assert.equal(followCodes(one('inl'), adc, page).view.panels.main, undefined);
  assert.ok(takesCodes('adc-hist') && !takesCodes('inl'));
});

test('combined with an axis each: each chart follows its own; one with a range of its own keeps it', () => {
  const f = caseCombined(false);
  const d = followCodes(f, adc, page);
  near(x(d, 'a'), at(60, 90));
  near(x(d, 'b-dnl'), at(120, 160));
  assert.deepEqual(pageRanges(f, adc, page), [{ letter: 'a', range: [60, 90] }, { letter: 'b', range: [120, 160] }]);
  assert.equal(codesChoice(f), 'page');
  const own = caseCombined(false, { view: { panels: { main: { x: [10, 20] } } } });
  const e = followCodes(own, adc, page);
  assert.deepEqual(x(e, 'a'), [10, 20]);
  near(x(e, 'b-dnl'), at(120, 160));
  assert.equal(codesChoice(own), 'page');
  // Turned round, each range goes with its chart.
  near(x(followCodes({ ...f, ...swapParts(f) }, adc, page), 'a-dnl'), at(120, 160));
});

test('on one x axis: one range for both, the upper chart\'s first; a range of its own stops both', () => {
  const f = caseCombined(true);
  for (const id of ['a', 'b-dnl']) near(x(followCodes(f, adc, page), id), at(60, 90));
  for (const id of ['a', 'b-dnl']) near(x(followCodes(f, adc, casePage(null, [120, 160])), id), at(120, 160));
  assert.deepEqual(pageRanges(f, adc, page), [{ letter: '', range: [60, 90] }]);
  const own = caseCombined(true, {}, { view: { panels: { dnl: { x: [10, 20] } } } });
  assert.equal(followCodes(own, adc, page), own);
  assert.equal(codesChoice(own), 'own');
});

test('the way back to all codes, and what each chart had before it was combined', () => {
  const f = caseCombined(false);
  const all = { ...f, options: { ...f.options, codes: 'all' } };
  assert.equal(followCodes(all, adc, page), all);
  assert.equal(codesChoice(all), 'all');
  const each = caseCombined(false, { options: { codes: 'all' } });
  assert.equal(codesChoice(each), 'each');
  const d = followCodes(each, adc, page);
  assert.equal(x(d, 'a'), undefined);
  near(x(d, 'b-dnl'), at(120, 160));
  assert.equal(codesChoice({ ...each, options: { ...each.options, codes: 'page' } }), 'page');
  assert.equal(codesChoice(caseCombined(true, { options: { codes: 'all' } }, { options: { codes: 'all' } })), 'all');
});

test('a choice of codes leaves another chart\'s own axes alone', () => {
  const src = { kind: 'dac', id: 'D', name: 'D', sha256: null } as ExportFigure['source'];
  const parts = [{ kind: 'inl', source: src, options: {}, code: null }, { kind: 'adc-hist', source: one('adc-hist').source, options: {}, code: null }];
  const f = { ...caseCombined(false), parts, view: { panels: { a: { x: [0, 9], y: [-1, 1] }, b: { x: [3, 7] } } } } as ExportFigure;
  assert.deepEqual(withoutCodes(f).panels, { a: { x: [0, 9], y: [-1, 1] } });
  assert.deepEqual(withoutCodes({ ...f, options: { ...f.options, sharex: 'on' } }).panels, { a: { y: [-1, 1] } });
  assert.equal(codesChoice({ ...f, parts: [parts[0], parts[0]] }), null);
});

test('a missing log, and codes of another ADC outside this one\'s, change nothing', () => {
  const f = caseCombined(true);
  assert.equal(followCodes(f, [], page), f);
  assert.equal(followCodes(f, adc, {}), f);
});

test('drawn: the combined figures show the codes on every plot', () => {
  const [apart, shared] = ['k28-hand-apart', 'k28-hand-shared'].map((n) => k28Cases().find((c) => c.name.startsWith(n))!.draw().fig.panels);
  apart.forEach((p, i) => near([p.x0, p.x1], i === 0 ? at(60, 90) : at(120, 160)));
  shared.forEach((p) => near([p.x0, p.x1], at(60, 90)));
});
