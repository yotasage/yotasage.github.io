/**
 * E4d: the automatic legend and the builders' texts clear of the figure's texts, at IEEE one column and the thesis
 * page, on the cases where they met (notes-E4c.md "Found, not fixed"): the legend's box against every other text's box
 * (estimated here on their own, as fit.test.ts), the corner tick labels, the common mode's note and the carries' bit
 * names against the data and guide lines they sat on.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup, type ExportPresetId } from '../../plotter/exportPresets';
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import { cmNoteCorner } from '../chart/compare';
import type { CompareInput } from '../chart/compareLayout';
import { freeCorner, segmentMeets } from '../plot/fitText';
import { pastLines } from '../plot/fitSide';
import { goldenCases } from '../plot/goldenCases';
import { figureLayout } from './figures';
import type { FigureInput } from './pyspec/index';
import { lookChart, lookInput, withFrame } from '../../../components/Inl/export/look';
import type { ExportFigure, LookFields } from '../exportTab/doc';

type Box = [number, number, number, number];
const PRESETS: ExportPresetId[] = ['ieee-single', 'thesis-a4'];
const CASES = ['compare-pair-over', 'compare-pair-side', 'compare-pair-narrow', 'overview-pair', 'overview-logs', 'dnl-owner-carries', 'bits-error', 'hist-owner-all'];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const L = (place: LookFields['legend']['place'], ticks: LookFields['ticks'] = 'auto'): LookFields => ({ palette: 'analyser', grid: 'auto', frame: 'auto', ticks, markerScale: 1, legend: { place, columns: 1, frame: true }, background: 'white' });
const LOOKS: [string, LookFields][] = [['default', L('auto')], ['looked', L('auto', 'in')], ['dragged', L({ fx: 1, fy: 1 })]];
const figure = { id: 'f1', name: 'x', kind: 'inl', source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null, view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true } as unknown as ExportFigure;
const golden = (name: string) => {
  const g = goldenCases().find((q) => q.name === name);
  assert.ok(g?.input, name);
  return withFrame(g.input(), { pick: null, hover: null } as never) as FigureInput;
};

/** A drawn text's box: mono at 0.6 em, bold at 0.62 em, else 0.55 em, its own height (fit.test.ts' estimate). */
function boxOf(t: DLText): Box {
  const em = /mono/i.test(t.font.family) ? 0.6 : Number(t.font.weight) >= 600 ? 0.62 : 0.55;
  let w = t.text.length * t.font.size * em;
  if (t.maxWidth !== undefined) w = Math.min(w, t.maxWidth);
  const h = t.font.size;
  const x0 = t.align === 'left' ? 0 : t.align === 'right' ? -w : -w / 2;
  const y0 = t.baseline === 'top' ? 0 : t.baseline === 'bottom' ? -h : -h / 2;
  if (t.rotate) return [t.x + y0, t.y - (x0 + w), t.x + y0 + h, t.y - x0];
  return [t.x + x0, t.y + y0, t.x + x0 + w, t.y + y0 + h];
}
const texts = (items: readonly DisplayItem[], out: DLText[] = []): DLText[] => {
  for (const it of items) if (it.k === 'clip') texts(it.items, out);
  else if (it.k === 'text' && it.text.trim()) out.push(it);
  return out;
};
function drawn(fi: FigureInput, preset: ExportPresetId) {
  const inp = fi.input as { width: number; height: number };
  const lay = figureLayout(presetSetup(preset), { width: inp.width, height: inp.height });
  return lookChart(fi, lay.widthU, lay.heightU);
}

test('fitText: a free corner, a band past its lines, a segment against a box', () => {
  assert.ok(segmentMeets(0, 0, 10, 10, 4, 4, 6, 6));
  assert.ok(!segmentMeets(0, 0, 10, 0, 4, 4, 6, 6));
  assert.ok(!segmentMeets(0, NaN, 10, 10, 4, 4, 6, 6));
  // A ramp from lower left to upper right (y down): the top left is free.
  const ramp = [0, 100, 50, 50, 100, 0];
  assert.deepEqual(freeCorner(0, 0, 100, 100, 30, 10, 2, 2, ramp), { corner: 'tl', free: true });
  assert.deepEqual(freeCorner(0, 0, 100, 100, 96, 10, 2, 2, ramp), { corner: 'tr', free: false });
  assert.equal(pastLines(11, 12, [30], 2, 50), 11);
  assert.equal(pastLines(11, 12, [15], 2, 50), 17);
  assert.equal(pastLines(11, 12, [15, 20], 2, 50), 22);
  assert.equal(pastLines(11, 12, [15], 2, 20), 11);
});

test('the automatic legend covers no text at IEEE and the thesis page; a dragged one stays whole in the figure', () => {
  let n = 0;
  for (const name of CASES) {
    const base = golden(name);
    for (const [look, fields] of LOOKS) {
      const fi = lookInput(base, figure, fields);
      for (const preset of PRESETS) {
        const f = drawn(fi, preset);
        const lg = f.legend;
        if (!lg) continue;
        const W = f.list.width;
        const H = f.list.height;
        const lb: Box = [lg.x, lg.y, lg.x + lg.w, lg.y + lg.h];
        assert.ok(lb[0] >= -0.5 && lb[1] >= -0.5 && lb[2] <= W + 0.5 && lb[3] <= H + 0.5, `${name} ${look}@${preset}: legend ${lb} outside ${W} × ${H}`);
        if (look === 'dragged') continue;
        const own = new Set(lg.rows.map((r) => r.label));
        if (lg.more) own.add(lg.more.label);
        for (const t of texts(f.list.items)) {
          const b = boxOf(t);
          if (own.has(t.text) && b[0] >= lb[0] - 1 && b[2] <= lb[2] + 1 && b[1] >= lb[1] - 1 && b[3] <= lb[3] + 1) continue;
          assert.ok(!meet(lb, b), `${name} ${look}@${preset}: the legend ${lb.map(Math.round)} covers "${t.text}" ${b.map(Math.round)}`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 400, `${n} texts checked`);
});

test('tick labels never meet at a panel\'s lower left corner (hist-owner-all at the thesis page)', () => {
  for (const name of CASES) {
    for (const preset of PRESETS) {
      const f = drawn(golden(name), preset);
      const ticks = texts(f.list.items).filter((t) => !t.rotate && /mono/i.test(t.font.family));
      for (const p of f.panels) {
        const xs = ticks.filter((t) => t.align === 'center' && t.baseline === 'top' && Math.abs(t.y - (p.y + p.h)) < 16).map(boxOf);
        const ys = ticks.filter((t) => t.align === 'right' && t.baseline === 'middle' && t.x <= p.x + 1 && t.y > p.y + p.h / 2 && t.y <= p.y + p.h + 1).map(boxOf);
        for (const y of ys) for (const x of xs) assert.ok(!meet(x, y), `${name}@${preset} ${p.id}: x tick ${x.map(Math.round)} meets y tick ${y.map(Math.round)}`);
      }
    }
  }
});

test('the common mode\'s note sits clear of the levels and the carries\' bit names clear of the guide lines', () => {
  for (const name of ['compare-pair-over', 'compare-pair-side', 'compare-pair-narrow']) {
    const fi = golden(name);
    const input = fi.input as CompareInput;
    for (const preset of PRESETS) {
      const f = drawn(fi, preset);
      const p = f.panels.find((q) => q.id === 'cm')!;
      const at = cmNoteCorner(input, p);
      const note = texts(f.list.items).find((t) => t.text === input.words.cmNote)!;
      assert.equal(note.align, at.corner[1] === 'l' ? 'left' : 'right', `${name}@${preset}`);
      // Free, or on a backing of the plot's colour drawn just before it.
      if (!at.free) assert.ok(f.list.items.some((it) => it.k === 'rect' && it.alpha === 0.85), `${name}@${preset}: the note is on data with no backing`);
    }
    assert.ok(cmNoteCorner(input, { x: 58, y: 0, w: 570, h: 90, x0: 0, x1: 63, y0: -6.2, y1: 0.3 }).free, `${name}: no free corner at the chart's own size`);
  }
  const fi = golden('dnl-owner-carries');
  for (const preset of PRESETS) {
    const f = drawn(fi, preset);
    const clip = f.list.items.find((it) => it.k === 'clip') as Extract<DisplayItem, { k: 'clip' }>;
    const lines = clip.items.filter((it) => it.k === 'path' && !it.segments && it.xy.length === 4 && Math.abs(it.xy[1] - it.xy[3]) < 0.01).map((it) => (it as { xy: Float64Array }).xy[1]);
    const bits = texts(clip.items).filter((t) => /^bit \d/.test(t.text));
    assert.ok(bits.length >= 2, `${preset}: ${bits.length} bit names`);
    for (const t of bits) {
      const b = boxOf(t);
      for (const y of lines) assert.ok(y <= b[1] || y >= b[3], `${preset}: "${t.text}" ${b.map(Math.round)} on the line at ${y.toFixed(1)}`);
    }
  }
});
