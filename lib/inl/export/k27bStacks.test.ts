// K27b (BL702, BL593): a stack's legend covers no curve in the drawn figure at any page, and its Python and TikZ have
// it where the drawn figure has; the composed and the combined figures: one x axis, ids, names in the legend once,
// what each figure keeps when two are combined, and turning them round.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DisplayItem } from '../../plotter/scene/list';
import { emptyDoc, applyEdit, newFigure, type ExportFigure } from '../exportTab/doc';
import { exportJson, matchFigures, readExport } from '../exportTab/forms';
import { combineFigures, swapParts } from '../exportTab/parts';
import type { LookFigure } from '../plot/frameLook';
import { figureLayout } from './figures';
import { packFigures, resolveFigLink, unpackFigures } from './figLink';
import { composedCases, composedInputs } from './k27bCases';
import { figureSpec } from './pyspec/index';
import { stackCases } from './stackCases';
import { texPlan } from './tikzLayout';
import { stackCharts, stackPage } from './stack';
import { presetSetup, setupLayout, type ExportPresetId } from '../../plotter/exportPresets';
import { lookChart, spotOf, withFrame } from '../../../components/Inl/export/look';
import { combineNo } from '../../../components/Inl/export/combine';

/** Items of the figure's data (lines, bands, markers inside the plots' clips) under the legend's box, by sampling. */
function under(fig: LookFigure): number {
  const L = fig.legend;
  if (!L) return 0;
  const inside = (x: number, y: number) => x > L.x + 0.5 && x < L.x + L.w - 0.5 && y > L.y + 0.5 && y < L.y + L.h - 0.5;
  let n = 0;
  const walk = (items: readonly DisplayItem[], clip: { x: number; y: number; w: number; h: number } | null) => {
    for (const it of items) {
      if (it.k === 'clip') {
        const c = it as unknown as { x: number; y: number; w: number; h: number; items: DisplayItem[] };
        walk(c.items, c);
      } else if (clip && it.k === 'path') {
        const xy = it.xy;
        const seen = (x: number, y: number) => x >= clip.x && x <= clip.x + clip.w && y >= clip.y && y <= clip.y + clip.h && inside(x, y);
        const step = it.segments ? 4 : 2;
        for (let i = 0; i + 3 < xy.length; i += step) {
          const [x0, y0, x1, y1] = [xy[i], xy[i + 1], xy[i + 2], xy[i + 3]];
          if (![x0, y0, x1, y1].every(Number.isFinite)) continue;
          // A guide or a zero line across the plot is not a curve.
          if (xy.length === 4 && ((y0 === y1 && Math.abs(x1 - x0) >= 0.9 * clip.w) || (x0 === x1 && Math.abs(y1 - y0) >= 0.9 * clip.h))) continue;
          const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
          for (let k = 0; k <= m; k++) if (seen(x0 + ((x1 - x0) * k) / m, y0 + ((y1 - y0) * k) / m)) { n++; break; }
        }
      }
    }
  };
  walk(fig.list.items, null);
  return n;
}

const PAGES: readonly ExportPresetId[] = ['screen', 'ieee-single', 'ieee-double', 'thesis-a4'];

test('BL702: an automatic stack legend covers no curve, at every page', () => {
  let drawn = 0;
  for (const c of [...stackCases(), ...composedCases()]) {
    const inp = c.fi.input as { parts: readonly { share: number }[]; legend?: { place: unknown }; width: number; height: number };
    if (inp.legend && inp.legend.place !== 'auto') continue;
    const n = inp.parts.reduce((a, p) => a + p.share, 0);
    for (const preset of PAGES) {
      const lay = figureLayout(stackPage(presetSetup(preset), n), { width: inp.width, height: inp.height });
      for (const title of ['', 'A title over the figure']) {
        const fi = title ? withFrame(c.fi, { title }) : c.fi;
        const fig = lookChart(fi, lay.widthU, lay.heightU);
        assert.ok(fig.legend, `${c.name}: a legend`);
        assert.equal(under(fig), 0, `${c.name} on ${preset}${title ? ' with a title' : ''}: curves under the legend`);
        assert.ok(fig.legend!.y >= 0 && fig.legend!.x >= 0 && fig.legend!.x + fig.legend!.w <= lay.widthU + 0.5, `${c.name} on ${preset}: the legend inside the figure`);
        drawn++;
      }
    }
  }
  assert.ok(drawn >= 100, `${drawn} figures`);
});

test('BL593: the TikZ and Python specs try the drawn legend\'s place first', () => {
  let same = 0;
  let all = 0;
  for (const c of [...stackCases(), ...composedCases()]) {
    const spot = c.extra?.spot;
    const spec = figureSpec(c.fi, c.extra);
    if (!spec.legend || spec.legend.loc === 'below' || spec.legend.loc === 'outside right') continue;
    assert.ok(spot, `${c.name}: a place`);
    const parts = (c.fi.input as { parts: readonly { share: number }[] }).parts.reduce((a, p) => a + p.share, 0);
    const plan = texPlan(spec, setupLayout(stackPage(presetSetup(c.preset), parts), spec.width / spec.height));
    if (spec.legend.keep) {
      assert.notEqual(spot, 'above');
      assert.equal(spec.legend.panel, (spot as { panel: string }).panel, c.name);
      assert.equal(plan.panels[plan.legend!.panel].p.id, spec.legend.panel, c.name);
      continue;
    }
    all++;
    if (spot === 'above') {
      assert.deepEqual(spec.legend.places, [], c.name);
      assert.match(plan.legend!.where, /^above/, c.name);
      same++;
    } else {
      assert.deepEqual(spec.legend.places![0], spot, c.name);
      assert.equal(spec.legend.places!.length >= spec.panels.length * 4, true, c.name);
      if (plan.legend!.where === `in the panel, ${(spot as { loc: string }).loc}` && plan.panels[plan.legend!.panel].p.id === (spot as { panel: string }).panel) same++;
    }
  }
  assert.ok(all >= 12 && same >= all - 2, `${same} of ${all} where the drawn figure has it`);
});

test('BL593: a corner the visitor chose is the whole figure\'s: bottom left in the lowest chart', () => {
  const c = composedCases().find((q) => q.name.startsWith('k27b-transferinl-bl'))!;
  assert.deepEqual(c.extra!.spot, { panel: 'inl', loc: 'lower left' });
  const free = composedCases().find((q) => q.name.startsWith('k27b-transferinl-free'))!;
  assert.deepEqual(free.extra!.spot, { panel: 'inl', loc: 'lower right' });
  assert.equal(spotOf({ family: 'results', input: (c.fi.input as never) }), null);
});

test('BL593: the composed figures share one code axis', () => {
  const all = composedInputs();
  for (const k of ['transferinl', 'runsupdown', 'adchisttrans', 'inlinl']) {
    const spec = figureSpec(all[k]);
    const fig = lookChart(all[k], 760, 640);
    assert.deepEqual(fig.panels.map((p) => p.id), spec.panels.map((p) => p.id), k);
    for (const p of spec.panels.slice(1)) {
      assert.equal(p.xFrom, spec.panels[0].id, k);
      assert.deepEqual(p.xLim, spec.panels[0].xLim, k);
    }
    for (const p of fig.panels.slice(1)) assert.deepEqual([p.x0, p.x1, p.xFrom], [fig.panels[0].x0, fig.panels[0].x1, fig.panels[0].id], k);
    assert.ok(spec.panels.slice(0, -1).every((p) => p.xLabel === null || p.xFrom), k);
  }
  assert.deepEqual(figureSpec(all.adchisttrans).panels.map((p) => p.id), ['hist', 'trans-dnl', 'trans-inl']);
  // A range typed on the shared axis moves every plot, the transitions' (whose x is their DNL's) too.
  const v = withFrame(all.adchisttrans, { view: { panels: { hist: { x: [20, 60] } } } });
  assert.ok(figureSpec(v).panels.every((p) => p.xLim[0] === 20 && p.xLim[1] === 60));
  assert.ok(lookChart(v, 760, 640).panels.every((p) => p.x0 === 20 && p.x1 === 60));
});

test('BL593: combined figures: every trace its part\'s own, a name once in the legend, with the letter when it differs', () => {
  const all = composedInputs();
  const spec = figureSpec(all.inlinl);
  const labels = spec.panels.flatMap((p) => p.series.map((s) => s.label)).filter((l): l is string => l !== null);
  const fig = lookChart(all.inlinl, 760, 640);
  const entries = fig.legend!.rows.map((r) => (r as unknown as { entry: { label: string } }).entry?.label).filter(Boolean);
  assert.equal(new Set(labels).size, labels.length, labels.join(' | '));
  assert.ok(labels.some((l) => l.endsWith(' (b)')), labels.join(' | '));
  if (entries.length) assert.deepEqual([...entries].sort(), [...labels].sort());
  assert.ok(fig.traces.every((t) => /^[ab]:/.test(t.id)));
  // One look for one part only.
  const styled = withFrame(all.inlinl, { style: { traces: { 'b:inl': { colour: '#123456' } } } });
  const cols = figureSpec(styled).panels.map((p) => p.series.filter((s) => s.trace?.endsWith(':inl')).map((s) => s.look.colour));
  assert.ok(cols[1].every((c) => c === '#123456') && cols[0].every((c) => c !== '#123456'));
});

const fig = (id: string, kind: string, log: string, init: Partial<ExportFigure> = {}): ExportFigure => newFigure(id, kind, { kind: 'dac', id: log, name: log, sha256: null }, `${log} · ${kind}`, init);

test('BL593: combining keeps what each figure has, on its own chart; swapping turns it round', () => {
  const a = fig('f1', 'inl', 'A', { view: { panels: { main: { y: [-1, 1] } } }, looks: { inl: { colour: '#111111' } }, notes: [{ id: 'n1', kind: 'marker', subplot: 'main', trace: 'inl', code: 3 }], labels: { 'main.y': 'INL / LSB' } });
  const b = fig('f2', 'dnl', 'B', { looks: { dnl: { width: 2 }, 'log:B': { width: 1 } }, title: 'B', notes: [{ id: 'n1', kind: 'textbox', subplot: 'main', x: 1, y: 1, text: 'x' }] });
  const c = newFigure('f3', 'combined', a.source, 'x', combineFigures(a, b, 'x', true));
  assert.deepEqual(c.view.panels, { a: { y: [-1, 1] } });
  assert.deepEqual(c.looks, { 'a:inl': { colour: '#111111' }, 'b:dnl': { width: 2 }, 'b:log:B': { width: 1 } });
  assert.deepEqual(c.notes.map((n) => [n.id, n.subplot, n.trace]), [['n1', 'a', 'a:inl'], ['n2', 'b', undefined]]);
  assert.deepEqual(c.labels, { 'a.y': 'INL / LSB' });
  assert.equal(c.title, 'B');
  assert.equal(stackCharts(c), 2);
  const s = newFigure('f3', 'combined', b.source, 'x', swapParts(c));
  assert.deepEqual(s.parts!.map((p) => p.kind), ['dnl', 'inl']);
  assert.equal(s.source.id, 'B');
  assert.deepEqual(s.view.panels, { b: { y: [-1, 1] } });
  assert.deepEqual(newFigure('f3', 'combined', c.source, 'x', swapParts(s)), c);
  // One undo entry adds it, the two stay.
  let doc = emptyDoc();
  for (const q of [a, b]) doc = applyEdit(doc, { kind: 'add', figure: q });
  doc = applyEdit(doc, { kind: 'add', figure: combineFigures(a, b, 'x', true) });
  assert.equal(doc.figures.length, 3);
  // The session and the link give it back, on the sources open; a source missing leaves it out.
  const back = readExport(JSON.parse(JSON.stringify(exportJson(doc))))!;
  assert.deepEqual(back.dropped, []);
  assert.deepEqual(back.doc.figures[2], doc.figures[2]);
  const auto = (r: { name: string }, k: string) => `${r.name} · ${k}`;
  const link = unpackFigures(JSON.parse(JSON.stringify(packFigures(doc, auto))))!;
  const got = resolveFigLink(link, [a.source, b.source], auto);
  assert.equal(got.missed, 0);
  const l = readExport(got.raw)!.doc.figures[2];
  assert.deepEqual(l.parts!.map((p) => [p.kind, p.source.id]), [['inl', 'A'], ['dnl', 'B']]);
  assert.deepEqual(l.looks, doc.figures[2].looks);
  assert.equal(resolveFigLink(link, [a.source], auto).missed, 2);
  const m = matchFigures([doc.figures[2]], [{ ...a.source, id: 'A9' }, b.source]);
  assert.deepEqual(m.figures[0].parts!.map((p) => p.source.id), ['A9', 'B']);
  assert.deepEqual(matchFigures([doc.figures[2]], [a.source]).unmatched, [doc.figures[2].id]);
});

test('BL593: what cannot be combined says why', () => {
  assert.equal(combineNo(fig('f1', 'inl', 'A')), null);
  assert.equal(combineNo(fig('f1', 'inl-dnl', 'A')), 'composed');
  assert.equal(combineNo(fig('f1', 'combined', 'A')), 'composed');
  assert.equal(combineNo(fig('f1', 'sweep', 'A')), 'kind');
  assert.equal(combineNo(fig('f1', 'theory-sum', 'A')), 'kind');
  assert.equal(combineNo(fig('f1', 'pair', 'A', { options: { layout: 'side' } })), 'layout');
});
