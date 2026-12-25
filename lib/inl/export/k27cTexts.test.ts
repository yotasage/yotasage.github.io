/**
 * K27c: the texts of the figures: BL806 (a legend above a titled chart no wider than its panel, in the Python script), BL807
 * (the line's name off the levels), BL808 (the Runs map's row names in the look's palette), BL809 (the drift model's words
 * off a flat curve).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareList } from '../chart/compare';
import { driftModelList, type DriftModelInput } from '../chart/driftfit';
import { resultsList, type ResultsInput } from '../chart/results';
import type { CompareInput } from '../chart/compare';
import { goldenCases } from '../plot/goldenCases';
import { fallingTransfer, flatModel, textCases } from './k27cCases';
import { figureSpec } from './pyspec/index';
import { pythonScript } from './python';
import { presetSetup } from '../../plotter/exportPresets';

type Item = { k: string; items?: Item[]; text?: string; x?: number; y?: number; font?: { size: number }; align?: string; baseline?: string; xy?: ArrayLike<number>; color?: string; stroke?: { color: string; width: number } };
const flat = (items: readonly unknown[]): Item[] => (items as Item[]).flatMap((i) => (i.items ? flat(i.items) : [i]));
/** A text's box, its width as the figures estimate it. */
const boxOf = (t: Item): [number, number, number, number] => {
  const w = t.text!.length * t.font!.size * 0.55;
  const h = t.font!.size * 1.15;
  const x = t.align === 'right' ? t.x! - w : t.align === 'center' ? t.x! - w / 2 : t.x!;
  const y = t.baseline === 'bottom' ? t.y! - h : t.baseline === 'middle' ? t.y! - h / 2 : t.y!;
  return [x, y, x + w, y + h];
};
/** Whether the polyline or dots `xy` go through the box. */
const through = (b: [number, number, number, number], xy: ArrayLike<number>): boolean => {
  for (let i = 0; i + 1 < xy.length; i += 2) {
    const steps = i + 3 < xy.length ? 24 : 1;
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      const x = steps === 1 ? xy[i] : xy[i] + (xy[i + 2] - xy[i]) * f;
      const y = steps === 1 ? xy[i + 1] : xy[i + 1] + (xy[i + 3] - xy[i + 1]) * f;
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return true;
    }
  }
  return false;
};

test("BL807: the transfer chart's line name is off the levels, rising or falling, wide or narrow", () => {
  const rising = goldenCases().find((g) => g.name === 'transfer-owner')!.input!();
  for (const [name, fi, base] of [['rising', rising, 'bottom'], ['falling', fallingTransfer(), 'top']] as const) {
    for (const [width, height] of [[760, 440], [315, 440], [340, 220]]) {
      const input = { ...(fi.input as ResultsInput), width, height };
      const items = flat(resultsList(input).list.items);
      const t = items.find((i) => i.k === 'text' && i.text === input.words.line)!;
      assert.equal(t.baseline, base, name);
      const dots = items.find((i) => i.k === 'markers')!;
      const b = boxOf(t);
      for (let i = 0; i < dots.xy!.length; i += 2) assert.ok(!through(b, [dots.xy![i], dots.xy![i + 1]]), `${name} ${width}: level ${i / 2}`);
    }
  }
});

test("BL808: the Runs map names its rows in its runs' line colours: the palette's, or the chart's own", () => {
  const names = (input: CompareInput) => flat(compareList(input).list.items).filter((i) => i.k === 'text' && i.align === 'right' && i.baseline === 'middle' && input.runs!.runs.some((r) => r.name === i.text));
  const own = goldenCases().find((g) => g.name === 'compare-runs-diff')!.input!().input as CompareInput;
  assert.deepEqual(names(own).map((n) => n.color), own.runs!.runs.map((r) => r.colour));
  for (const id of ['k27c-map-grey', 'k27c-map-okabe']) {
    const c = textCases().find((q) => q.name.startsWith(id))!;
    const input = c.fi.input as CompareInput;
    const want = input.runs!.runs.map((r) => input.style!.traces[`run:${r.run}`].colour);
    assert.deepEqual(names(input).map((n) => n.color), want, id);
    assert.notDeepEqual(want, own.runs!.runs.map((r) => r.colour), `${id}: another palette`);
  }
  // A run whose line is hidden keeps its row, named in the muted ink whatever colour was chosen for it.
  const id = `run:${own.runs!.runs[0].run}`;
  const off = names({ ...own, style: { traces: { [id]: { colour: '#ff00ff', hidden: true } } } } as CompareInput);
  assert.deepEqual(off.map((n) => n.color), own.runs!.runs.map((r, i) => (i === 0 ? own.theme.ink2 : r.colour)));
});

test('BL809: on the drift model the run names and the reference time are off the curve, or left to the legend', () => {
  let left = 0;
  let kept = 0;
  const check = (input: DriftModelInput, name: string) => {
    const c = driftModelList(input);
    const items = flat(c.list.items);
    const words = [input.words.tRef, ...input.data.runs.map((r) => input.words.run(r.n))];
    const curve = items.find((i) => i.k === 'path' && i.stroke?.width === 1.75)!;
    for (const w of words) {
      const t = items.find((i) => i.k === 'text' && i.text === w);
      if (!t) {
        left++;
        assert.ok(c.traces.some((q) => q.label === w), `${name}: ${w} is in the legend`);
        continue;
      }
      kept++;
      const b = boxOf(t);
      assert.ok(!through(b, curve.xy!), `${name}: ${w} at ${t.x!.toFixed(0)}, ${t.y!.toFixed(0)}`);
      assert.ok(b[1] >= c.layout.oY - 1 && b[3] <= c.layout.oY + c.layout.oH + 1, `${name}: ${w} inside its panel`);
    }
    return items;
  };
  for (const at of [0.02, 0.1, 0.5, 0.9, 0.97]) for (const h of [440, 220, 110, 90]) check(flatModel(at, h), `flat at ${at}, ${h} high`);
  assert.ok(kept > 60 && left > 0, `${kept} drawn, ${left} left to the legend`);
  // A roomy panel keeps every word; the golden chart as it was: the names at the top, the word right of its line at the foot.
  const g = goldenCases().find((q) => q.name === 'driftfit-model')!.input!().input as DriftModelInput;
  const items = check(g, 'golden');
  const L = driftModelList(g).layout;
  for (const r of g.data.runs) assert.equal(items.find((i) => i.text === g.words.run(r.n))!.y, L.oY + 3);
  assert.equal(items.find((i) => i.text === g.words.tRef)!.y, L.oY + L.oH - 4);
});

test("BL806: under a figure's title the Python script measures the legend outside the layout, against its panel", () => {
  const c = textCases().find((q) => q.name === 'k27c-title-model@ieee-single')!;
  const py = pythonScript(figureSpec(c.fi, c.extra ?? {}), presetSetup('ieee-single')).script;
  const above = /def legend_above[\s\S]*?(?=\n\n\ndef )/.exec(py)![0];
  assert.match(above, /set_in_layout\(False\)[\s\S]*width <= top\.bbox\.width[\s\S]*set_in_layout\(True\)/);
  const place = /def place_legend[\s\S]*?(?=\n\n\n)/.exec(py)![0];
  assert.match(place, /return legend_above\(handles, labels, frameon\)/);
  assert.doesNotMatch(place, /outside upper center/);
});
