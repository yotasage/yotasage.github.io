/**
 * K18c (BL496): the writers' texts that move to clear the data. TikZ (tikz.ts `TikzFile.placed`): a corner text tries
 * its shorter forms in every corner before a backing, a point's label tries the point's four sides, an `xdata` label
 * goes to the panel's other edge, and the Allan chart's minimum is left out (not backed) when no side is free and the
 * legend names it. Python (python.ts): the same texts go to fit_corner and fit_point, run again after the legend with
 * fit_labels. matplotlib's own placement is checked by check-py.mjs.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup, setupLayout } from '../../plotter/exportPresets';
import { goldenCases } from '../plot/goldenCases';
import { figureSpec } from './pyspec/index';
import type { PyExtras } from './pyspec/common';
import type { PyFigure, PyText } from './pyspec/types';
import { pythonScript } from './python';
import { tikzFile } from './tikz';

const spec = (name: string, extra: PyExtras = {}): PyFigure => {
  const g = goldenCases().find((c) => c.name === name)!;
  return figureSpec(g.input!(), extra);
};
const tex = (fig: PyFigure, preset: Parameters<typeof presetSetup>[0] = 'ieee-single') => tikzFile(fig, setupLayout(presetSetup(preset), fig.width / fig.height));
const texts = (fig: PyFigure): PyText[] => fig.panels.flatMap((p) => p.series.filter((s): s is PyText => s.kind === 'text'));

test('the Allan minimum: a point label with a two-line form, left out where no side is free and the legend names it', () => {
  const fig = spec('allan-mid');
  const t = texts(fig).find((s) => s.around === 'sides')!;
  assert.ok(t && t.drop && t.alt?.length === 1 && t.alt[0].includes('\n'), JSON.stringify(t));
  for (const preset of ['screen', 'ieee-single', 'thesis-a4'] as const) {
    const tz = tex(fig, preset);
    const at = tz.placed.find((q) => q.id === t.id)!;
    assert.ok(at && !at.backed, `${preset}: the minimum is backed`);
    if (at.dropped) assert.match(tz.tex, /% Left out: no place is free of the data/);
  }
  // Without a legend the label stays, on a backing where no side is free.
  const bare = spec('allan-mid', { noLegend: true });
  const bt = texts(bare).find((s) => s.around === 'sides')!;
  assert.ok(!bt.drop);
  const tz = tex(bare);
  assert.ok(!tz.placed.find((q) => q.id === bt.id)!.dropped);
  assert.ok(!tz.tex.includes('% Left out'));
});

test('a corner text tries its shorter form in every corner before a backing (two lines in TikZ)', () => {
  const fig = spec('compare-pair-over');
  const t = texts(fig).find((s) => s.alt?.length && s.frame === 'axes')!;
  assert.ok(t, 'the common mode note has a two-line form');
  assert.equal(t.alt![0], t.text.split(' · ').join('\n'));
  // Too wide for any corner, while its short form fits the top left above the rising levels.
  t.text = 'x'.repeat(400);
  t.alt = ['a\nb'];
  const tz = tex(fig, 'screen');
  const at = tz.placed.find((q) => q.id === t.id)!;
  assert.equal(at.text, 'a\nb');
  assert.ok(!at.backed);
  assert.match(tz.tex, /align=left\] at \(rel axis cs:0,1\) \{a\\\\b\}/);
});

test('an x-data label goes to a side of its line or the other edge, a run name keeps its place', () => {
  const fig = spec('driftfit-model');
  const t = texts(fig).find((s) => s.around === 'sides' && s.frame === 'xdata')!;
  assert.ok(t, 't_ref is a point label');
  // A line across the whole bottom of the panel: the label goes to the top edge.
  const p = fig.panels.find((q) => q.series.includes(t))!;
  p.series.push({ kind: 'line', id: 'floor', trace: null, label: null, look: { colour: '#000000', width: 1 }, x: [p.xLim[0], p.xLim[1]], y: [p.yLim[0] + (p.yLim[1] - p.yLim[0]) * 0.1, p.yLim[0] + (p.yLim[1] - p.yLim[0]) * 0.1] } as never);
  const tz = tex(fig, 'screen');
  const at = tz.placed.find((q) => q.id === t.id)!;
  assert.ok(!at.backed && at.rect[3] > 0.9, JSON.stringify(at));
  assert.match(tz.tex, /rel axis cs:0,1\}\) \{tRef\}|rel axis cs:0,1\}\)/);
  // A run name ('stay') is tried only where it is.
  const s = { ...t, around: 'stay' as const };
  p.series[p.series.indexOf(t)] = s;
  const tz2 = tex(fig, 'screen');
  // K27c (BL809): with no free place the reference time's word is left to the legend; a chart without one backs it.
  assert.ok((tz2.placed.find((q) => q.id === t.id) as { dropped?: boolean }).dropped);
  p.series[p.series.indexOf(s as never)] = { ...s, drop: false } as never;
  assert.ok(tex(fig, 'screen').placed.find((q) => q.id === t.id)!.backed);
});

test('the Python script fits the moving texts, and the y labels and texts again once the legend is placed', () => {
  const fig = spec('allan-mid');
  const py = pythonScript(fig, presetSetup('ieee-single')).script;
  assert.match(py, /POINT\.append\(\([\s\S]*?\), 4, \[[^\]]*\\n[^\]]*\], True\)\)/);
  assert.equal((py.match(/fit_labels\(/g) ?? []).length, 3, 'the helper and its two calls');
  assert.equal((py.match(/    fit_point\(t, \*how\)/g) ?? []).length, 2);
  const cp = pythonScript(spec('compare-pair-over'), presetSetup('ieee-single')).script;
  assert.match(cp, /CORNER\.append\(\([\s\S]*?\), \["[^"\]]*\\n[^"\]]*"\]\)\)/);
  assert.equal((cp.match(/    fit_corner\(t, \*how\)/g) ?? []).length, 2);
});
