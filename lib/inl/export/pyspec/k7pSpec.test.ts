// K26b (BL592): K7p's results in the Python/TikZ spec: the weighted polynomial on the INL (its own trace `wpoly`,
// dash-dot, as chart/results.ts draws it) and the Averaging chart's 95 % bounds (trace `ci`, a fill between the bounds,
// its arrays read back through `allanField`). check-py.mjs runs them in matplotlib.
import assert from 'node:assert/strict';
import test from 'node:test';
import { goldenCases } from '../../plot/goldenCases';
import type { AllanInput } from '../../chart/arch';
import type { ResultsInput } from '../../chart/results';
import { figureField, figureSpec, type FigureInput } from './index';
import type { PyFill, PyLine } from './types';

const gc = (name: string) => goldenCases().find((g) => g.name === name)!;

test('the weighted polynomial: its own trace, dash-dot, its label, the same curve as a 3rd-order fit of its coefficients', () => {
  const inl = gc('inl-owner-all');
  const base = inl.input!().input as ResultsInput;
  const w3 = (base.poly ?? []).find((q) => q.degree === 3)!;
  const fi = inl.input!({ poly: [...(base.poly ?? []), { ...w3, id: 'wpoly', label: 'Weighted polynomial, order 3' }] } as never);
  const spec = figureSpec(fi);
  const all = spec.panels.flatMap((p) => p.series);
  const w = all.find((s) => s.trace === 'wpoly') as PyLine;
  const p3 = all.find((s) => s.trace === 'poly:3') as PyLine;
  assert.ok(w && w.kind === 'line', 'the wpoly line');
  assert.deepEqual(w.look.dash, [9, 3, 2, 3]);
  assert.equal(w.label, 'Weighted polynomial, order 3');
  assert.deepEqual(w.y, p3.y, 'the same coefficients give the same curve as the 3rd-order fit');
  // Without the id, as before: poly:<degree>.
  assert.equal(figureSpec(inl.input!()).panels.flatMap((p) => p.series).filter((s) => s.trace === 'wpoly').length, 0);
});

test('the Averaging bounds: a fill under the curve between lo and hi, read back by allanField, only when asked', () => {
  const al = gc('allan-mid');
  const base = al.input!().input as AllanInput;
  const c0 = base.data.curves[0];
  const lo = Float64Array.from(c0.adev, (v) => v * 0.8);
  const hi = Float64Array.from(c0.adev, (v) => v * 1.25);
  const ci = { alpha: 0, edf: 10, lo, hi, level: 0.95, beyond: 0, clipped: false, clipSigma: 5 };
  const data = { ...base.data, bounds: true, curves: [{ ...c0, ci }, ...base.data.curves.slice(1)] } as unknown as AllanInput['data'];
  const fi: FigureInput = al.input!({ data } as never);
  const spec = figureSpec(fi);
  const f = spec.panels[0].series.find((s) => s.trace === 'ci') as PyFill;
  assert.ok(f && f.kind === 'fill');
  assert.equal(f.label, '95 % bounds');
  assert.ok(f.x.length >= 2 && f.x.every((x, i) => f.lo[i] < f.hi[i] && x > 0));
  const idx = f.src!.idx!;
  const loF = figureField(fi, f.src!.fields.lo);
  const hiF = figureField(fi, f.src!.fields.hi);
  assert.deepEqual(idx.map((i) => loF[i]), f.lo);
  assert.deepEqual(idx.map((i) => hiF[i]), f.hi);
  // The fill comes before the curve (under it).
  const order = spec.panels[0].series.map((s) => s.trace);
  assert.ok(order.indexOf('ci') < order.indexOf('adev'));
  // Not asked: no fill.
  const off = figureSpec(al.input!({ data: { ...data, bounds: false } } as never));
  assert.equal(off.panels[0].series.filter((s) => s.trace === 'ci').length, 0);
});
