// Step E4c of docs/inl-dnl/milestones-7.md: the layout faults of the exports. For each fault the geometry of the
// drawn chart (its display list, text measured as the builders estimate it) and of the TikZ plan (tikzLayout's
// estimated text widths) at IEEE one column and the thesis page: the Runs colour bar's labels never overlap, the
// DNL's major carry note stays inside its plot, and the turned y labels of stacked panels never touch, each inside
// the figure. The Python script runs the same rules with matplotlib's sizes; check-py.mjs checks its boxes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup, setupLayout, type ExportPresetId } from '../../plotter/exportPresets';
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import { fitStack, twoLines } from '../plot/fitText';
import { carryTexts, fitSide } from '../plot/fitSide';
import { goldenCases } from '../plot/goldenCases';
import { figureLayout } from './figures';
import { lookCases } from './lookCases';
import { figureSpec, type FigureInput } from './pyspec/index';
import type { PyText } from './pyspec/types';
import { textWidth, texPlan } from './tikzLayout';
import { lookChart, withFrame } from '../../../components/Inl/export/look';

type Box = [number, number, number, number];
const PRESETS: ExportPresetId[] = ['ieee-single', 'thesis-a4'];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const inside = (a: Box, W: number, H: number) => a[0] >= -0.5 && a[1] >= -0.5 && a[2] <= W + 0.5 && a[3] <= H + 0.5;
const golden = (name: string) => {
  const g = goldenCases().find((q) => q.name === name);
  assert.ok(g?.input, name);
  return withFrame(g.input(), { pick: null, hover: null } as never) as FigureInput;
};

/** A drawn text's box: mono at 0.6 em, bold at 0.62 em, else 0.55 em (the builders' estimates), its own height. */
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
  else if (it.k === 'text' && it.text) out.push(it);
  return out;
};
/** The drawn figure at a preset, built at its layout's size as figures.ts does. */
function drawn(fi: FigureInput, preset: ExportPresetId) {
  const inp = fi.input as { width: number; height: number };
  const lay = figureLayout(presetSetup(preset), { width: inp.width, height: inp.height });
  return lookChart(fi, lay.widthU, lay.heightU);
}

test('fitText: a side or a shorter form that fits, and stacked labels within their rooms', () => {
  const w = (t: string) => t.length;
  assert.deepEqual(fitSide(['abcdef', 'abc'], 'left', { left: 4, right: 7 }, w), { text: 'abcdef', side: 'right', fits: true });
  assert.deepEqual(fitSide(['abcdef', 'abc'], 'left', { left: 4, right: 5 }, w), { text: 'abc', side: 'left', fits: true });
  assert.deepEqual(fitSide(['abcdef', 'abc'], 'left', { left: 1, right: 2 }, w), { text: 'abc', side: 'right', fits: false });
  assert.deepEqual(carryTexts('major carry', 31, 32, ' (bit 5)'), ['major carry 31→32 (bit 5)', '31→32 (bit 5)', '31→32']);
  assert.deepEqual(carryTexts('major carry', 31, 32, ''), ['major carry 31→32', '31→32']);
  assert.deepEqual(twoLines('Common mode (V)'), ['Common', 'mode (V)']);
  // Four panels 30 high with 6 between: the INL label on the second shares the first and third; Common mode its own.
  const slots = [0, 1, 2, 3].map((i) => ({ top: i * 36, bottom: i * 36 + 30, text: ['', 'INL (LSB)', '', 'Common mode (V)'][i] }));
  const fits = fitStack(slots, (t, z) => t.length * z * 0.5, 10, 8);
  assert.equal(fits[0], null);
  assert.deepEqual(fits[1]?.lines, ['INL (LSB)']);
  assert.equal(fits[1]?.size, 10);
  assert.deepEqual(fits[3]?.lines, ['Common', 'mode (V)']);
  assert.ok((fits[3]?.size ?? 0) >= 7.4 && (fits[3]?.size ?? 99) < 8, `${fits[3]?.size}`);
});

test('E4c fault 1: the Runs colour bar\'s labels never overlap, drawn at any width and in the TikZ plan', () => {
  const runs = lookCases().filter((k) => k.golden === 'compare-runs-diff');
  const base = golden('compare-runs-diff');
  const lists = [...runs.map((k) => ({ name: k.name, fig: k.draw().fig })), ...[180, 240, 320, 480].map((w) => ({ name: `width ${w}`, fig: lookChart(base, w, 260) }))];
  for (const { name, fig } of lists) {
    const list = fig.list;
    // The bar's labels: numbers in the mono font under every panel.
    const low = Math.max(...fig.panels.map((p) => p.y + p.h)) + 12;
    const bar = texts(list.items).filter((t) => /mono/i.test(t.font.family) && t.y > low && /^([−+±]0\.\d+|0)$/.test(t.text));
    assert.ok(bar.length >= 1, `${name}: no colour bar labels`);
    const bx = bar.map(boxOf);
    for (let i = 0; i < bx.length; i++) {
      assert.ok(inside(bx[i], list.width, list.height), `${name}: "${bar[i].text}" outside the figure`);
      for (let j = i + 1; j < bx.length; j++) assert.ok(!meet(bx[i], bx[j]), `${name}: "${bar[i].text}" overlaps "${bar[j].text}"`);
    }
  }
  for (const k of runs) {
    const spec = figureSpec(k.fi);
    const plan = texPlan(spec, setupLayout(presetSetup(k.preset), spec.width / spec.height));
    const q = plan.panels.find((p) => p.p.series.some((s) => s.kind === 'mesh'));
    assert.ok(q, k.name);
    // Centred on the bar's ends, each label is about the tick size high: apart, or hung outside the ends.
    assert.ok(q.barOut || q.box.h >= 3 * plan.S.fs, `${k.name}: bar ${q.box.h} pt with labels of ${plan.S.fs} pt centred on its ends`);
    const label = spec.panels.flatMap((p) => p.series).find((s) => s.kind === 'mesh');
    if (q.barLabel && label?.kind === 'mesh') assert.ok(textWidth(label.bar.label, plan.S.ls) <= q.box.h, `${k.name}: the bar's label is longer than the bar`);
  }
});

test('E4c fault 2: the major carry note stays inside its plot, drawn and in TikZ, shortened only where it must', () => {
  const dnl = golden('dnl-owner-carries');
  const looks = lookCases().filter((k) => k.golden === 'dnl-owner-carries');
  const cases = [...looks.map((k) => ({ name: k.name, fig: k.draw().fig })), ...PRESETS.map((p) => ({ name: `plain@${p}`, fig: drawn(dnl, p) }))];
  let shortened = 0;
  for (const { name, fig } of cases) {
    const p = fig.panels[0];
    const note = texts(fig.list.items).find((t) => /\d+→\d+/.test(t.text));
    assert.ok(note, `${name}: no major carry note`);
    const b = boxOf(note);
    assert.ok(b[0] >= p.x - 0.5 && b[2] <= p.x + p.w + 0.5, `${name}: "${note.text}" runs out of the plot (${b[0].toFixed(1)}…${b[2].toFixed(1)} of ${p.x}…${p.x + p.w})`);
    if (!note.text.startsWith('major')) shortened++;
  }
  assert.ok(shortened > 0, 'no case is narrow enough to shorten the note');
  // At its own size the note is whole.
  const own = dnl.input as { width: number; height: number };
  assert.ok(texts(lookChart(dnl, own.width, own.height).list.items).some((t) => t.text === 'major carry 31→32 (bit 5)'));
  for (const k of [...looks.map((q) => ({ name: q.name, fi: q.fi, preset: q.preset })), ...PRESETS.map((preset) => ({ name: `plain@${preset}`, fi: dnl, preset }))]) {
    const spec = figureSpec(k.fi);
    const s = spec.panels[0].series.find((q): q is PyText => q.kind === 'text' && q.trace === 'major');
    assert.ok(s && s.alt && s.alt.length === 2, `${k.name}: the spec's note has no shorter forms`);
    const plan = texPlan(spec, setupLayout(presetSetup(k.preset), spec.width / spec.height));
    const box = plan.panels[0].box;
    const fx = (s.x - spec.panels[0].xLim[0]) / (spec.panels[0].xLim[1] - spec.panels[0].xLim[0]);
    const off = Math.abs((s.dx ?? 0) * plan.S.k);
    const fit = fitSide([s.text, ...s.alt], s.ha === 'right' ? 'left' : 'right', { left: fx * box.w - off, right: box.w - fx * box.w - off }, (t) => textWidth(t, s.size * plan.S.k) * 1.08);
    assert.ok(fit.fits, `${k.name}: no form of the note fits the TikZ panel`);
  }
});

test('E4c fault 3: turned y labels of stacked panels never touch, drawn and in the TikZ plan', () => {
  for (const name of ['compare-pair-narrow', 'compare-pair-over', 'overview-pair', 'overview-logs', 'transfer-owner']) {
    const fi = golden(name);
    for (const preset of PRESETS) {
      const fig = drawn(fi, preset);
      const labels = texts(fig.list.items).filter((t) => t.rotate !== undefined && Math.abs(Math.abs(t.rotate) - Math.PI / 2) < 1e-6);
      const bx = labels.map(boxOf);
      for (let i = 0; i < bx.length; i++) {
        assert.ok(inside(bx[i], fig.list.width, fig.list.height), `${name}@${preset}: "${labels[i].text}" outside the figure`);
        for (let j = i + 1; j < bx.length; j++) assert.ok(!meet(bx[i], bx[j]), `${name}@${preset}: "${labels[i].text}" touches "${labels[j].text}"`);
      }
      const spec = figureSpec(fi);
      const plan = texPlan(spec, setupLayout(presetSetup(preset), spec.width / spec.height));
      const ext = plan.panels
        .filter((q) => q.yLab)
        .map((q) => {
          const len = Math.max(...(q.yLab?.lines ?? []).map((l) => textWidth(l, q.yLab?.size ?? 0)));
          const c = q.box.y + q.box.h / 2;
          return { name: q.p.yLabel, x: q.box.x, lo: c - len / 2, hi: c + len / 2, size: q.yLab?.size ?? 0 };
        });
      for (const a of ext) {
        assert.ok(a.lo >= 0 && a.hi <= plan.H, `${name}@${preset} TikZ: "${a.name}" outside the figure`);
        for (const b of ext) if (a !== b && Math.abs(a.x - b.x) < 0.5) assert.ok(a.hi <= b.lo || b.hi <= a.lo, `${name}@${preset} TikZ: "${a.name}" touches "${b.name}"`);
      }
    }
  }
});
