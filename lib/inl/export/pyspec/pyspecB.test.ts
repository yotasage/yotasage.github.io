// Step P6b-1 of docs/inl-dnl/milestones-4.md (D55): the spec builders of the other charts (compare, more, sweep).
import assert from 'node:assert/strict';
import test from 'node:test';
import { goldenCases } from '../../plot/goldenCases';
import type { EnvelopeSource, OverviewInput } from '../../chart/overview';
import { notesOf } from './common';
import { figureField, figureSpec, type FigureInput } from './index';
import { SWEEP_READINGS, sweepSpec } from './sweep';
import type { PyErrorbar, PyFigure, PyFill, PyLine, PyMesh, PyPoints, PySeries, PyText, PyVline } from './types';

const input = (name: string, f?: Parameters<NonNullable<ReturnType<typeof goldenCases>[number]['input']>>[0]): FigureInput => goldenCases().find((g) => g.name === name)!.input!(f);
const series = (fig: PyFigure) => fig.panels.flatMap((p) => p.series);
const of = <S extends PySeries>(fig: PyFigure, kind: S['kind'], trace?: string | null) => series(fig).filter((s) => s.kind === kind && (trace === undefined || s.trace === trace)) as S[];

test('Runs: the map holds each run\'s differences, row 0 at the top, binned as the chart colours them', () => {
  const k = input('compare-runs-overlay');
  const fig = figureSpec(k);
  assert.deepEqual(fig.panels.map((p) => p.id), ['main', 'map']);
  const [m] = of<PyMesh>(fig, 'mesh');
  if (k.family !== 'compare') throw new Error('compare');
  const d = k.input.runs!;
  assert.equal(m.rows.length, d.runs.length);
  d.runs.forEach((r, i) => assert.deepEqual(m.rows[i], Array.from(r.diff)));
  assert.deepEqual(m.x, Array.from(figureField(k, 'pooled.codes')));
  assert.equal(m.colours.length, 17);
  assert.equal(m.bounds.length, 18);
  const top = Math.max(d.maxAbs, 1e-6);
  assert.ok(Math.abs(m.bounds[0] + (8.5 / 8) * top) < 1e-15 && m.bounds[8] < 0 && m.bounds[9] > 0);
  const map = fig.panels[1];
  assert.deepEqual(map.yCategories?.labels, d.runs.map((r) => r.name));
  assert.equal(map.yCategories?.at[0], d.runs.length - 0.5);
  assert.equal(fig.panels[0].xLabel, null);
  // The pick: its column on the map, its line on the INL.
  assert.ok(series(fig).some((s) => s.kind === 'vspan' && s.trace === null));
  assert.ok(of<PyVline>(fig, 'vline', null).some((s) => s.x[0] === 31));
});

test('Pair: side by side a grid of three over the common mode, its label once; stacked the label on the middle one', () => {
  const side = figureSpec(input('compare-pair-side'));
  assert.deepEqual(side.grid, { rows: 2, cols: 3, cells: [{ panel: 'main', row: 0, col: 0 }, { panel: 'panel:1', row: 0, col: 1 }, { panel: 'panel:2', row: 0, col: 2 }, { panel: 'cm', row: 1, col: 0, colSpan: 3 }] });
  assert.deepEqual(side.panels.map((p) => p.yLabel !== ''), [true, false, false, true]);
  const narrow = figureSpec(input('compare-pair-narrow'));
  assert.equal(narrow.grid, undefined);
  assert.deepEqual(narrow.panels.map((p) => p.yLabel !== ''), [false, true, false, true]);
  assert.deepEqual(narrow.panels.map((p) => p.xLabel !== null), [false, false, false, true]);
  const cm = of<PyText>(side, 'text', 'cm')[0];
  assert.equal(cm.frame, 'axes');
});

test('Drift: clock time, the code as title, bars and means from the visits, spans dashed where not counted', () => {
  const k = input('compare-drift-code');
  const fig = figureSpec(k);
  const p = fig.panels[0];
  assert.equal(p.xTime, 'clock');
  assert.equal(p.title, 'Code 31');
  const eb = of<PyErrorbar>(fig, 'errorbar', 'bars')[0];
  assert.deepEqual(eb.y, Array.from(figureField(k, 'drift.mean')));
  const spans = of<PyLine>(fig, 'line');
  assert.ok(spans.some((s) => s.look.dash) && spans.some((s) => !s.look.dash));
  assert.equal(spans.reduce((a, s) => a + s.x.length, 0), 2 * eb.x.length);
});

test('Noise: visits above the top pinned there, the fit through zero, each log named once', () => {
  const fig = figureSpec(input('compare-noise-two'));
  const fit = of<PyLine>(fig, 'line').find((s) => s.trace?.startsWith('fit:'))!;
  assert.ok(fit.x.includes(0) && fit.look.dash);
  for (const s of of<PyPoints>(fig, 'points').filter((q) => q.yAxes)) assert.ok(s.y.every((v) => v > 0.9 && v < 1));
  const named = series(fig).filter((s) => s.label !== null).map((s) => s.trace);
  assert.equal(new Set(named).size, named.length);
});

test('Bits and Averaging: categories named, the largest change apart, log axes, the curves\' own arrays', () => {
  const err = figureSpec(input('bits-error'));
  assert.deepEqual(err.panels[0].xCategories?.labels.slice(0, 2), ['b0', 'b1']);
  assert.equal(err.panels[1].id, 'res');
  assert.equal(err.panels[1].xFrom, undefined);
  const chg = figureSpec(input('bits-change'));
  assert.equal(of(chg, 'bars', 'largest').length, 1);
  const al = figureSpec(input('allan-mid'));
  assert.ok(al.panels[0].xLog && al.panels[0].yLog);
  assert.equal(of<PyLine>(al, 'line', 'visits').filter((s) => s.label !== null).length, 1);
});

test('Drift model and auxiliary: o over g sharing time, tRef in both, its word in view; the fit across the limits', () => {
  const dm = figureSpec(input('driftfit-model'));
  assert.deepEqual(dm.panels.map((p) => [p.id, p.xFrom ?? null]), [['o', null], ['g', 'o']]);
  assert.equal(of<PyVline>(dm, 'vline', 'tref').length, 2);
  assert.equal(of<PyText>(dm, 'text', 'tref').length, 1);
  const ax = figureSpec(input('driftfit-aux'));
  const fit = of<PyLine>(ax, 'line', 'fit')[0];
  assert.deepEqual(fit.x, [...ax.panels[0].xLim]);
});

test('Sweep: readings where the view has them, else the envelope of its columns; lanes share the first one\'s time', () => {
  const k = input('overview-pair');
  const fig = figureSpec(k);
  assert.deepEqual(fig.panels.map((p) => p.xFrom ?? null), [null, 'diff', 'diff']);
  assert.ok(fig.panels.every((p) => p.xTime === 'clock-utc'));
  const diff = of<PyLine>(fig, 'line', 'diff')[0];
  assert.deepEqual(diff.src?.fields, { x: 'lane:diff.t', y: 'lane:diff.v' });
  assert.ok(Number.isNaN(diff.y[diff.src!.idx!.indexOf(7)]));
  const env = of<PyFill>(fig, 'fill', 'p')[0];
  assert.ok(env.x.length > 100 && env.lo.every((v, i) => !(v > env.hi[i])));
  const logs = figureSpec(input('overview-logs'));
  assert.ok(logs.panels.every((p) => p.xTime === 'seconds'));
  // Past SWEEP_READINGS readings in view, the envelope is drawn.
  if (k.family !== 'sweep') throw new Error('sweep');
  const n = SWEEP_READINGS + 1;
  const t0 = k.input.fromMs;
  const big: EnvelopeSource = { fromMs: t0 - 1, toMs: k.input.toMs + 1, width: n, kind: 'points', min: new Float32Array(0), max: new Float32Array(0), t: Float64Array.from({ length: n }, (_, i) => t0 + (i * (k.input.toMs - t0)) / (n - 1)), v: new Float64Array(n), flagged: new Uint32Array(n) };
  const inp: OverviewInput = { ...k.input, lanes: [{ ...k.input.lanes[0], sources: [big, { ...big, kind: 'envelope', width: 100, min: new Float32Array(100), max: new Float32Array(100), flagged: new Uint32Array(100) }] }] };
  const s = sweepSpec(inp);
  assert.equal(of(s, 'line').length, 0);
  assert.equal(of(s, 'fill').length, 1);
});

test('every family through figureSpec; a note out of view is left out', () => {
  const fams = new Set(goldenCases().map((g) => g.input!().family));
  assert.deepEqual([...fams].sort(), ['adc', 'allan', 'aux', 'bits', 'compare', 'drift-model', 'results', 'sweep']);
  const fig = figureSpec(input('compare-logs-three'));
  const [x0, x1] = fig.panels[0].xLim;
  const notes = notesOf([
    { id: 'a', kind: 'textbox', subplot: 'main', x: (x0 + x1) / 2, y: 0, text: 'in', color: '#f00' } as never,
    { id: 'b', kind: 'textbox', subplot: 'main', x: x1 + 10, y: 0, text: 'out', color: '#f00' } as never,
    { id: 'c', kind: 'arrow', subplot: 'main', x: x0 - 1, y: 0, text: 'out', color: '#f00' } as never,
  ], fig.panels);
  assert.deepEqual(notes.map((q) => q.text), ['in']);
});
