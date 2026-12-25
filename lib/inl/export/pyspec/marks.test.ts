// K27c (BL898): markers on the charts without a code axis: the source (page and drawn files) against `notesOf` (Python and
// TikZ), the steps of the arrow keys, a drag, and what a marker does when its visit or its curve is made again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goldenCases } from '../../plot/goldenCases';
import { goldenCasesB } from '../../plot/goldenCasesB';
import { dragNote, markerAt, noteLayout, type MarkerNote } from '../../plot/annotate';
import { stepCode } from '../../plot/noteKeys';
import { panelX, panelY, type ChartPanel } from '../../plot/frame';
import { LIGHT_THEME } from '../../chart/theme';
import type { InlEditState } from '../../../../components/Inl/useInlSession';
import type { LogInfo } from '../../worker/protocol';
import { withTimes } from '../../timeCorrection';
import { figureSpec, type FigureInput } from './index';
import { notesOf } from './common';
import { specMarkers } from './markers';
import { marksSource } from './marks';
import { markerCases } from '../k27cCases';
import type { PyMarks } from './types';

const KINDS = ['compare-noise', 'compare-drift', 'bits', 'allan', 'drift-model', 'drift-aux'];
const cases = () => [...goldenCases(), ...goldenCasesB()].flatMap((c) => {
  const f = c.input?.() as FigureInput | undefined;
  if (!f) return [];
  const spec = figureSpec(f);
  return KINDS.includes(spec.kind) ? [{ name: c.name, spec, panels: (c.build() as unknown as { panels: ChartPanel[] }).panels }] : [];
});

test('Noise, Drift, Bits, Averaging, Drift model and Auxiliary have marker points, where notesOf and the drawn chart have them', () => {
  const seen = new Set<string>();
  for (const { name, spec, panels } of cases()) {
    const m = specMarkers(spec);
    if (!m.marks) continue;
    for (const p of spec.panels) {
      for (const [trace, M] of Object.entries(p.marks ?? {})) {
        assert.equal(M.key.length, M.x.length, name);
        assert.equal(M.key.length, M.y.length, name);
        assert.ok(M.key.every(Number.isSafeInteger), `${name} ${trace}: whole keys`);
        assert.equal(new Set(M.key).size, M.key.length, `${name} ${trace}: each key once`);
        const cp = panels.find((q) => q.id === p.id)!;
        for (let i = 0; i < M.key.length; i++) {
          const n: MarkerNote = { id: 'm', kind: 'marker', subplot: p.id, trace, code: M.key[i], color: '' };
          const pt = m.source.at(trace, M.key[i], cp)!;
          assert.equal(pt.y, M.y[i]);
          const inView = M.x[i] >= p.xLim[0] && M.x[i] <= p.xLim[1] && M.y[i] >= p.yLim[0] && M.y[i] <= p.yLim[1];
          const [q] = notesOf([n], spec.panels);
          assert.equal(!!q, inView, `${name} ${trace} ${M.key[i]}: in Python where it is in view`);
          if (!q) continue;
          assert.ok(Math.abs(panelX(cp, pt.x) - panelX(cp, q.x)) < 0.01 && pt.y === q.y, `${name} ${trace} ${M.key[i]}: the same place drawn and in Python`);
          // A click on the point pins the same key there.
          const got = markerAt(cp, panelX(cp, pt.x), panelY(cp, pt.y), m.traces.filter((t) => p.marks![t]), m.source, 'm');
          const back = got && m.source.at(got.trace, got.code, cp)!;
          assert.ok(back && Math.hypot(panelX(cp, back.x) - panelX(cp, pt.x), panelY(cp, back.y) - panelY(cp, pt.y)) < 0.5, `${name} ${trace} ${M.key[i]}: a click on it`);
        }
        seen.add(`${spec.kind}:${M.of}${M.aux ? '-aux' : ''}`);
      }
    }
  }
  assert.deepEqual([...seen].sort(), ['allan:tau', 'bits:bit', 'bits:code', 'compare-drift:visit', 'compare-noise:code', 'drift-aux:visit-aux', 'drift-model:time']);
});

test('the bars of Bits: a marker is at the middle of its bar at any size', () => {
  for (const { name, spec } of cases().filter((c) => c.spec.kind === 'bits')) {
    const M = Object.values(spec.panels[0].marks!)[0];
    const trace = Object.keys(spec.panels[0].marks!)[0];
    const bars = spec.panels[0].series.find((s) => s.kind === 'bars' && s.trace === trace);
    if (bars?.kind !== 'bars') continue;
    const i = M.key.length >> 1;
    const b = bars.x.findIndex((x) => x < M.x[i] && x + bars.width > M.x[i]);
    assert.ok(b >= 0 && bars.height[b] === M.y[i], `${name}: on its bar`);
    assert.ok(Math.abs(bars.x[b] + bars.width / 2 - M.x[i]) < 1e-9, `${name}: its middle`);
  }
});

const P: ChartPanel = { id: 'main', x: 50, y: 10, w: 1000, h: 200, x0: 0, x1: 10_000, y0: 0, y1: 10, xLog: false, yLog: false } as ChartPanel;
const visit = (key: number[], y: number[], half = 100): PyMarks => ({ of: 'visit', key, x: key, y, half: key.map(() => half), unit: 'V', digits: 7, timed: true, colour: '#123456' });

test('a visit is found again when its ends moved or it changed trace, and is not found where there is none', () => {
  const s = marksSource({ 'run:0': visit([1000, 5000], [1, 2]), outside: visit([3000], [3]) });
  assert.equal(s.at('run:0', 1000)!.y, 1);
  assert.equal(s.at('run:0', 1090)!.y, 1, 'its middle moved by less than half the visit');
  assert.equal(s.at('run:0', 1200), null);
  assert.equal(s.at('run:0', 3000)!.y, 3, 'left out now: on the other trace');
  assert.equal(s.at('run:7', 5000)!.y, 2, 'a run that is no longer numbered so');
  assert.equal(marksSource({ o: { ...visit([1], [1]), of: 'bit' } }).at('g', 1), null, 'only visits look on other traces');
});

test('the arrow keys step through every visit of the chart in time, and stop at its ends', () => {
  const s = marksSource({ 'run:0': visit([1000, 5000], [1, 2]), 'run:1': visit([3000, 7000], [3, 4]) });
  assert.equal(stepCode(s, 'run:0', 1000, 1, 1), 3000);
  assert.equal(stepCode(s, 'run:0', 1000, 1, 2), 5000);
  assert.equal(stepCode(s, 'run:0', 1000, 1, 10), 7000);
  assert.equal(stepCode(s, 'run:0', 1000, -1, 1), null);
  assert.equal(stepCode(s, 'run:0', 7000, -1, 1), 5000);
});

test('a time on a curve is read off the line between two points, and steps to them', () => {
  const s = marksSource({ o: { of: 'time', key: [0, 1000, 2000], x: [0, 1, 2], y: [0, 10, 30], unit: 'V', digits: 4, colour: '#000000' } });
  assert.deepEqual(s.at('o', 1500), { x: 1.5, y: 20, value: 20, colour: '#000000' });
  assert.equal(s.at('o', 2500), null, 'past the curve');
  assert.equal(s.step!('o', 1500, 1, 1), 2000);
  assert.equal(s.step!('o', 1500, -1, 1), 1000);
});

test('a drag goes to the visit under the pointer, and in a cloud to the nearest point', () => {
  const marks = { 'run:0': visit([1000, 5000], [1, 2]), 'run:1': visit([3000], [3]) };
  const n: MarkerNote = { id: 'm', kind: 'marker', subplot: 'main', trace: 'run:0', code: 1000, color: '' };
  const s = marksSource(marks);
  const L = noteLayout([n], [P], LIGHT_THEME, { source: s });
  assert.equal((dragNote(n, 'body', L.boxes[0], 190, 0, s) as MarkerNote).code, 3000);
  const c = marksSource({ points: { ...visit([1, 2], [1, 9]), x: [500, 501], cloud: true } });
  assert.equal(markerAt(P, panelX(P, 501), panelY(P, 1), ['points'], c, 'm')!.code, 1);
  assert.equal(markerAt(P, panelX(P, 500), panelY(P, 9), ['points'], c, 'm')!.code, 2);
});

test('a typed time correction moves the markers kept by a time, not those kept by a code', () => {
  const mk = (code: number) => ({ id: 'n1', kind: 'marker', subplot: 'main', trace: 'x', code, color: '' });
  const edit = {
    selections: {}, visitEdits: {}, clocks: {}, pairs: [{ p: 'A', n: 'B' }],
    plots: { views: {}, looks: {}, notes: { 'drift:A': [mk(2000), { id: 'n2', kind: 'textbox', subplot: 'main', x: 1, y: 1, text: 'a', color: '' }], 'model:pair': [mk(3000)], 'aux:B': [mk(4000)], 'noise:A': [mk(5)] } },
  } as unknown as InlEditState;
  const logs = [{ id: 'A', startMs: 1000 }, { id: 'B', startMs: 1000 }] as unknown as LogInfo[];
  const out = withTimes(edit, logs, { A: { factor: 2, offsetMs: 10 } });
  const code = (e: InlEditState, k: string) => (e.plots!.notes[k][0] as unknown as MarkerNote).code;
  assert.equal(code(out, 'drift:A'), 3010);
  assert.equal(code(out, 'model:pair'), 5010, "the pair is on P's clock");
  assert.equal(code(out, 'aux:B'), 4000);
  assert.equal(code(out, 'noise:A'), 5);
  assert.equal(code(withTimes(out, logs, undefined), 'drift:A'), 2000, 'and back');
  assert.equal(out.plots!.notes['drift:A'][1], edit.plots!.notes['drift:A'][1]);
});

test("a marker's label in the page's words, on its own chart and inside a combined figure", () => {
  const labels = new Map(markerCases().map((c) => [c.name, figureSpec(c.fi, c.extra).notes.map((n) => n.text)]));
  const of = (k: string) => labels.get(`k27c-marks-${k}@screen`)!;
  for (const [k, re] of [
    ['compare-noise', /^(moved · )?code \d+: [\d.]+ [µm]?V$/], ['compare-drift', /^(moved · )?visit at [\d:.]+( s)?: −?[\d.]+ [µm]?V$/], ['bits', /^(moved · )?(bit \d+|segment \d+|code \d+): −?[\d.e−]+ (LSB|[µm]?V)$/],
    ['allan', /^(moved · )?([\d.]+ (ms|s|min|h)|m \d+): [\d.]+ [µm]?V$/], ['drift-model', /^(moved · )?[\d.]+ h: −?[\d.]+ ([µm]?V|µV per code)$/], ['drift-aux', /^visit at [\d.]+: −?[\d.]+ [µm]?V$/],
  ] as const) {
    assert.ok(of(k).length > 0, `${k}: markers`);
    for (const t of of(k)) assert.match(t, re, k);
  }
  const both = labels.get('k27c-marks-combined@ieee-double')!;
  assert.equal(both.length, 2);
  for (const t of both) assert.match(t, / h: /);
});
