// K25a (BL433): the code markers' source of the More ▾ and ADC charts, from their figure spec, against `notesOf` (the
// Python and TikZ writers' notes) and the built chart's panels (the page and the drawn files).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goldenCases } from '../../plot/goldenCases';
import { goldenCasesB } from '../../plot/goldenCasesB';
import { panelX, panelY } from '../../plot/frame';
import { figureSpec, type FigureInput } from './index';
import { notesOf } from './common';
import { codeIndex, labelUnit, markerPanels, specMarkers, MARKER_COMPARE } from './markers';

const cases = () =>
  [...goldenCases(), ...goldenCasesB()].filter((c) => {
    const f = c.input?.();
    return !!f && (f.family === 'adc' || (f.family === 'compare' && MARKER_COMPARE.includes(f.input.kind)));
  });

test('codeIndex finds a code, else the transition below it', () => {
  assert.equal(codeIndex([0, 1, 2], 2), 2);
  assert.equal(codeIndex([-0.5, 0.5, 1.5], 2), 2);
  assert.equal(codeIndex([0, 1, 2], 5), -1);
  assert.equal(labelUnit('INL (LSB)'), 'LSB');
  assert.equal(labelUnit('Common mode (mV)'), 'mV');
  assert.equal(labelUnit('Samples'), '');
});

test('every code-axis chart of the goldens has markers, placed where notesOf places them and inside its panel', () => {
  const seen: string[] = [];
  for (const c of cases()) {
    const fi = c.input!() as FigureInput;
    const spec = figureSpec(fi);
    const m = specMarkers(spec);
    assert.ok(m.traces.length > 0, `${c.name}: traces with codes`);
    const chart = c.build() as unknown as { panels: readonly { id: string }[] } & Record<string, unknown>;
    const built = chart.panels as unknown as Parameters<typeof panelX>[0][];
    for (const trace of m.traces) {
      const panel = spec.panels.find((p) => m.panels.includes(p.id) && p.series.some((s) => s.trace === trace))!;
      assert.ok(panel, `${c.name} ${trace}: on a marker panel`);
      // The middle code with a point of the trace, and the nearest code to an x.
      const codes: number[] = [];
      for (let k = -2; k < 70000 && codes.length < 400; k++) if (m.source.at(trace, k)) codes.push(k);
      assert.ok(codes.length > 0, `${c.name} ${trace}: codes`);
      const code = codes[Math.floor(codes.length / 2)];
      const pt = m.source.at(trace, code)!;
      assert.equal(m.source.nearest(trace, pt.x + 0.1), code, `${c.name} ${trace}: nearest`);
      const notes = notesOf([{ id: 'm', kind: 'marker', subplot: panel.id, trace, code, color: '' }], spec.panels, m.unit);
      assert.equal(notes.length, 1, `${c.name} ${trace} code ${code}: notesOf finds it`);
      assert.equal(notes[0].x, pt.x);
      assert.equal(notes[0].y, pt.y);
      const bp = built.find((p) => (p as unknown as { id: string }).id === panel.id)!;
      assert.ok(bp, `${c.name}: the built chart has panel ${panel.id}`);
      const px = panelX(bp, pt.x);
      const py = panelY(bp, pt.y);
      assert.ok(Number.isFinite(px) && Number.isFinite(py), `${c.name} ${trace}: drawn at a finite place`);
      assert.ok(px >= bp.x - 1 && px <= bp.x + bp.w + 1, `${c.name} ${trace}: x in its panel (${px} in ${bp.x}…${bp.x + bp.w})`);
    }
    seen.push(`${c.name}:${m.unit}:${m.panels.join('+')}`);
  }
  const s = seen.join(' ');
  assert.match(s, /compare-runs-overlay:LSB:main\b/);
  assert.match(s, /compare-pair-over:LSB:main\b/, 'the common-mode strip in V is left out');
  assert.match(s, /compare-pair-side:LSB:main\+panel:1\+panel:2\b/);
  assert.match(s, /adc-hist-[^:]*::main/, 'a histogram counts samples (no unit)');
  assert.match(s, /adc-trans-[^:]*:LSB:dnl\+inl/, 'the ADC INL at its transitions counts');
});

test('the charts without a code axis have no markers', () => {
  for (const c of [...goldenCases(), ...goldenCasesB()]) {
    const f = c.input?.();
    if (!f || !['allan', 'drift-model', 'aux'].includes(f.family) && !(f.family === 'compare' && ['drift', 'noise'].includes(f.input.kind))) continue;
    const m = specMarkers(figureSpec(f));
    assert.equal(m.traces.length, 0, `${c.name}: no markers`);
  }
});

test('the ADC INL marker sits at the transition below its code, and the plain colour is left out', () => {
  const c = cases().find((q) => q.name.startsWith('adc-trans'))!;
  const spec = figureSpec(c.input!());
  const inl = spec.panels.find((p) => p.id === 'inl')!.series.find((s) => s.trace === 'inl' && s.kind === 'line')!;
  const m = specMarkers(spec, [inl.look.colour]);
  const pt = m.source.at('inl', 10)!;
  assert.equal(pt.x, 9.5);
  assert.equal(pt.colour, undefined);
  assert.ok(markerPanels(spec).panels.some((p) => p.id === 'dnl'));
});
