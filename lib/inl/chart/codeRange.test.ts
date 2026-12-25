// K28 (BL815): a code range typed on the DAC charts: the codes in view, the x axis, and the value axes fitted to what
// each chart draws there, on every chart drawn against the code (the golden charts, drawn as the page draws them).
import assert from 'node:assert/strict';
import test from 'node:test';
import { lookChart } from '../../../components/Inl/export/look';
import type { FrameInput } from '../plot/frame';
import { goldenCases } from '../plot/goldenCases';
import type { FigureInput } from '../export/pyspec/index';
import { codeSpan, codesInView, codesX, fitYs, typesCodes } from './codeRange';

const chart = (name: string, more: Partial<FrameInput> & Record<string, unknown> = {}) => {
  const fi = goldenCases().find((q) => q.name === name)!.input!();
  const input = { ...fi.input, pick: null, hover: null, ...more } as unknown as { width: number; height: number };
  const f = lookChart({ family: fi.family, input } as unknown as FigureInput, input.width, input.height);
  return { panels: f.panels, items: f.list.items };
};

test('the span of the codes, those a view shows, and the way there and back', () => {
  assert.deepEqual(codeSpan([[3, 1, 9], [0, 12]]), [0, 12]);
  assert.equal(codeSpan([[4]]), null);
  assert.deepEqual(codesInView(null, [0, 63]), [0, 63]);
  assert.deepEqual(codesInView(codesX(10, 20), [0, 63]), [10, 20]);
  assert.deepEqual(codesInView({ panels: { main: { x: [-5, 7.4] } } }, [0, 63]), [0, 7]);
  assert.equal(codesInView({ panels: { main: { x: [7.1, 7.9] } } }, [0, 63]), null);
  assert.ok(typesCodes('inl') && typesCodes('runs') && !typesCodes('hist') && !typesCodes('drift') && !typesCodes('noise'));
});

const NAMES = ['transfer-owner', 'inl-owner-all', 'dnl-owner', 'compare-runs-overlay', 'compare-updown-both', 'compare-logs-three', 'compare-pair-side'];
for (const name of NAMES.filter((n) => goldenCases().some((q) => q.name === n && q.input))) {
  test(`${name}: codes 10 to 20 on every plot, its values within the axis and filling it`, () => {
    const full = chart(name);
    const x = codesX(10, 20);
    const c = chart(name, { view: x });
    const v = fitYs(x, c.panels, c.items);
    // A picked code's line runs the height of the plot: the fit does not follow it.
    const p = chart(name, { view: x, pick: 15 });
    assert.deepEqual(fitYs(x, p.panels, p.items), v);
    const d = chart(name, { view: v });
    for (const q of d.panels.filter((o) => o.id === 'main' || o.xFrom === 'main')) {
      assert.ok(Math.abs(q.x0 - 9.25) < 1e-9 && Math.abs(q.x1 - 20.75) < 1e-9, `${q.id}: ${q.x0} to ${q.x1}`);
      const was = full.panels.find((o) => o.id === q.id)!;
      if (!q.yFixed) assert.ok(q.y1 - q.y0 <= (was.y1 - was.y0) * 1.1, `${q.id}: ${q.y1 - q.y0} of ${was.y1 - was.y0}`);
    }
  });
}
test('the charts tested are there', () => assert.ok(NAMES.filter((n) => goldenCases().some((q) => q.name === n && q.input)).length >= 6, goldenCases().filter((q) => q.input).map((q) => q.name).filter((n) => /dnl|pair/.test(n)).join(' ')));
