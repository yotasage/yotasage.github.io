// Step B1 of docs/plotter/milestones.md: legend positions (F1), one legend over all lanes (F14), the trace Histogram
// and Eye use (F15), and the Calculator's chips (F18, F50).
import assert from 'node:assert/strict';
import test from 'node:test';
import { axisTimes } from './data/timeAxis';
import { insertFunction, insertSignal, formulaRefForSignal } from './formulaInsert';
import { computeLegendBox, hitTestLegendItem } from './interaction';
import { computePlotLayout, pickModeTrace } from './layout';
import {
  LEGEND_POSITION_OPTIONS,
  legendPositionPatch,
  legendPositionShown,
  normalizeFigureLegend,
  normalizeLegendPosition,
} from './legend';
import { evaluateWaveformExpression } from './math';
import { PLOTTER_PRESETS } from './presets';
import type { FigureConfig, ResolvedTrace } from './types';
import { deserializeWorkspace, serializeWorkspace } from './workspace';

function presetResolved(index = 0) {
  const preset = PLOTTER_PRESETS[index].build();
  const resolved = preset.traces
    .map((cfg): ResolvedTrace | null => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      if (!ds || !ch) return null;
      return { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel };
    })
    .filter((t): t is ResolvedTrace => t !== null);
  return { preset, resolved };
}

test('legend positions: the list holds every LegendPosition once, and old saved names read as the new ones', () => {
  const values = LEGEND_POSITION_OPTIONS.map((o) => o.value);
  assert.deepEqual([...values].sort(), ['lower-left', 'lower-right', 'none', 'outside-top', 'upper-left', 'upper-right']);
  assert.equal(new Set(LEGEND_POSITION_OPTIONS.map((o) => o.labelKey)).size, values.length);
  assert.equal(normalizeLegendPosition('top-right'), 'upper-right');
  assert.equal(normalizeLegendPosition('top-left'), 'upper-left');
  assert.equal(normalizeLegendPosition('bottom-right'), 'lower-right');
  assert.equal(normalizeLegendPosition('bottom-left'), 'lower-left');
  assert.equal(normalizeLegendPosition('hidden'), 'none');
  for (const v of values) assert.equal(normalizeLegendPosition(v), v);
  assert.equal(normalizeLegendPosition('toString'), 'upper-right');
  assert.equal(normalizeLegendPosition(undefined), 'upper-right');
  assert.equal(normalizeLegendPosition(42), 'upper-right');

  const hidden = normalizeFigureLegend({ legendPos: 'hidden' as never, showLegend: true });
  assert.deepEqual(hidden, { legendPos: 'none', showLegend: false });
  const same = { legendPos: 'lower-left' as const, showLegend: true };
  assert.equal(normalizeFigureLegend(same), same);

  assert.equal(legendPositionShown({ legendPos: 'lower-left', showLegend: false }), 'none');
  assert.deepEqual(legendPositionPatch('none'), { showLegend: false });
  assert.deepEqual(legendPositionPatch('lower-left'), { legendPos: 'lower-left', showLegend: true, legendOffset: null });
});

test('legend positions: a workspace saved with old names loads with the new ones', () => {
  const { preset } = presetResolved();
  for (const [old, now] of [['bottom-left', 'lower-left'], ['top-left', 'upper-left'], ['bottom-right', 'lower-right']]) {
    const json = serializeWorkspace({
      datasets: preset.datasets,
      traces: preset.traces,
      figure: { ...preset.figure, legendPos: old as never, showLegend: true },
      cursors: preset.cursors,
    });
    const ws = deserializeWorkspace(json);
    assert.equal(ws.figure.legendPos, now);
    assert.equal(ws.figure.showLegend, true);
  }
});

test('legend corners: each position puts the box in its corner of the plot', () => {
  const { preset, resolved } = presetResolved();
  const at = (legendPos: FigureConfig['legendPos']) => {
    const figure = { ...preset.figure, legendPos, showLegend: true, legendOffset: null };
    const layout = computePlotLayout(resolved, figure, 1000, 600);
    const box = computeLegendBox(layout, figure);
    assert.ok(box, legendPos);
    const sub = layout.subplots[0];
    return { left: box.x + box.width / 2 < sub.x + sub.width / 2, top: box.y + box.height / 2 < sub.y + sub.height / 2 };
  };
  assert.deepEqual(at('upper-right'), { left: false, top: true });
  assert.deepEqual(at('upper-left'), { left: true, top: true });
  assert.deepEqual(at('lower-right'), { left: false, top: false });
  assert.deepEqual(at('lower-left'), { left: true, top: false });
});

test('stacked lanes: one legend lists every lane\'s traces, lane by lane with a separator between lanes', () => {
  const { preset, resolved } = presetResolved();
  const visible = resolved.filter((t) => t.config.visible && t.kind === 'analog');
  assert.ok(visible.length >= 2);
  const moved = resolved.map((t) => (t === visible[1] ? { ...t, config: { ...t.config, subplot: 1 } } : t));
  const figure = { ...preset.figure, subplotMode: 'stacked' as const, showLegend: true, legendPos: 'upper-right' as const };
  const layout = computePlotLayout(moved, figure, 1000, 700);
  assert.ok(layout.subplots.filter((s) => s.kind === 'analog').length >= 2);
  const box = computeLegendBox(layout, figure);
  assert.ok(box);
  assert.equal(box.items.length, visible.length);
  assert.equal(box.itemY.length, box.items.length);
  assert.ok(box.separators.length >= 1);
  // Rows go down the box; the moved trace is listed in its lane's group, after lane 1's traces.
  for (let i = 1; i < box.itemY.length; i++) assert.ok(box.itemY[i] > box.itemY[i - 1]);
  const ids = box.items.map((t) => t.config.id);
  const lane2 = layout.subplots.filter((s) => s.kind === 'analog')[1].traces.map((t) => t.config.id);
  assert.deepEqual(ids.slice(ids.length - lane2.length), lane2);
  // A click on a row finds that row's trace.
  const last = box.items.length - 1;
  const hit = hitTestLegendItem(box.x + box.width / 2, box.y + box.itemY[last], layout, figure);
  assert.equal(hit?.traceId, ids[last]);
});

test('Histogram and Eye draw the chosen trace, else the first visible one', () => {
  const { preset, resolved } = presetResolved();
  const second = resolved.filter((t) => t.config.visible)[1];
  assert.ok(second);
  const hist = { ...preset.figure, mode: 'histogram' as const, histogram: { ...preset.figure.histogram, traceId: second.config.id } };
  assert.equal(pickModeTrace(resolved, hist), second);
  const layout = computePlotLayout(resolved, hist, 800, 500);
  assert.equal(layout.subplots[0].traces[0].config.id, second.config.id);
  assert.ok(layout.xLabel.includes(second.config.label));
  const fallback = { ...hist, histogram: { ...hist.histogram, traceId: 'gone' } };
  assert.equal(pickModeTrace(resolved, fallback), resolved.find((t) => t.config.visible));
  const eye = { ...preset.figure, mode: 'eye' as const, eye: { ...preset.figure.eye, traceId: second.config.id } };
  assert.equal(computePlotLayout(resolved, eye, 800, 500).subplots[0].traces[0].config.id, second.config.id);
  assert.equal(pickModeTrace(resolved, { ...eye, mode: 'line' }), null);
});

test('Calculator chips insert names the formula reader accepts, at the caret or around the selection', () => {
  assert.equal(formulaRefForSignal('vout', 'c1'), 'vout');
  assert.equal(formulaRefForSignal('v [V]', 'c1'), '"v [V]"');
  assert.equal(formulaRefForSignal('V(out)', 'c2'), '"V(out)"');
  assert.equal(formulaRefForSignal('diff', 'c3'), '"diff"');
  assert.equal(formulaRefForSignal(`a"b'c`, 'c4'), 'c4');

  const x = Float64Array.from([0, 1, 2, 3]);
  const names = ['v [V]', 'v [V]_t3captureb', 'V(out)', 'vin'];
  const channels = new Map<string, Float64Array>();
  names.forEach((n, i) => {
    const y = Float64Array.from([1, 2, 3, 4].map((v) => v * (i + 1)));
    channels.set(n, y);
    channels.set(n.toLowerCase(), y);
    channels.set(`c${i + 1}`, y);
  });
  for (const [i, n] of names.entries()) {
    const ref = formulaRefForSignal(n, `c${i + 1}`);
    assert.deepEqual([...evaluateWaveformExpression(ref, { x, channels })], [...channels.get(n)!], n);
  }

  // At the caret: "c1 -  * 2" with the caret after "- " gets the second capture's name there.
  let e = insertSignal('c1 -  * 2', 5, 5, formulaRefForSignal(names[1], 'c2'));
  assert.equal(e.value, 'c1 - "v [V]_t3captureb" * 2');
  assert.deepEqual([...evaluateWaveformExpression(e.value, { x, channels })], [1 - 4, 2 - 8, 3 - 12, 4 - 16]);
  // Next to a name, a space keeps them apart.
  e = insertSignal('c1', 2, 2, 'vin');
  assert.equal(e.value, 'c1 vin');
  // A function chip wraps the selection and leaves the caret after the call.
  e = insertFunction('c1 - c2', 5, 7, 'delay(, 1e-6)');
  assert.equal(e.value, 'c1 - delay(c2, 1e-6)');
  assert.equal(e.selStart, e.value.length);
  // Without a selection the caret is left in the first argument.
  e = insertFunction('', 0, 0, 'movavg(, 11)');
  assert.equal(e.value, 'movavg(, 11)');
  assert.equal(e.selStart, 'movavg('.length);
  e = insertSignal(e.value, e.selStart, e.selEnd, 'vin');
  assert.equal(e.value, 'movavg(vin, 11)');
  assert.equal(evaluateWaveformExpression(e.value, { x, channels }).length, 4);
});
