/**
 * K27b (BL803): the theory's figures with a palette's dash and marker cycle, the look's legend and their notes. The
 * legend's entries are checked against what each figure really draws, its place against the panels, and the swatches
 * against each other in Greyscale and Black, where colour does not tell them apart.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { LIGHT_THEME } from '../chart/theme';
import type { DisplayItem, DisplayList, DLPath } from '../../plotter/scene/list';
import { presetSetup } from '../../plotter/exportPresets';
import { THEORY_FIGS } from '../theory/figures';
import { VIEW_H, VIEW_W } from '../theory/frame';
import { THEORY_NOTES, theoryCase, theoryDataOf, theoryWordsOf } from './theoryCases';
import { theoryList, theoryOwnSize, theoryPage, theoryPanels, theoryTexts, THEORY_XGRID, type TheoryLook } from './theoryDraw';
import { legendSpec, namesOwn, theoryEntries } from './theoryLegend';
import { markerPoly, markShape, theoryInk, lookPaint } from './theoryLook';

const listOf = (id: string, look?: TheoryLook, loc: 'en' | 'nb' = 'en'): DisplayList => {
  const s = theoryOwnSize(id, false, look);
  return theoryList(theoryDataOf(id), theoryWordsOf(id, loc), LIGHT_THEME, s.width, s.height, { xGrid: THEORY_XGRID.has(id), look });
};
const ids = THEORY_FIGS.map((f) => f.id);
const legend = (place: 'auto' | 'below' | 'tl' | 'br' | 'none' | 'outside-right', columns = 1) => ({ place, columns, frame: true });

test('every legend entry names a colour the figure draws, in words of both languages', () => {
  for (const id of ids) {
    const fig = theoryDataOf(id);
    for (const e of theoryEntries(id)) {
      const drawn = fig.panels.some((p) => p.items.some((it) => it.t !== 'text' && (e.c !== undefined ? it.c === e.c : it.c === undefined && (it.tone ?? 'ink') === e.tone)));
      assert.ok(drawn, `${id}: ${e.key} is drawn`);
      for (const loc of ['en', 'nb'] as const) assert.ok(!theoryWordsOf(id, loc).raw(e.key).startsWith('inl.th.'), `${id}: ${e.key} in ${loc}`);
    }
    // Every line drawn in a data colour or the accent is named, in a figure that has a legend.
    if (!theoryEntries(id).length) continue;
    for (const p of fig.panels) for (const it of p.items) if (it.t === 'path' && it.role === 'line' && it.c !== undefined) assert.ok(theoryEntries(id).some((e) => e.c === it.c), `${id}: line ${it.c}`);
  }
});

test('the legend shows only when asked for, or on its own in Greyscale and Black', () => {
  assert.deepEqual(ids.filter((id) => !namesOwn(id)), ids.filter((id) => ['anatomy', 'nonMono', 'visits', 'blocks', 'runTerm', 'drift', 'lsbDef'].includes(id)));
  for (const id of ids) {
    const n = theoryEntries(id).length;
    assert.equal(legendSpec(id, undefined), null);
    for (const palette of ['analyser', 'okabe-ito', 'tol-bright', 'tol-muted'] as const) assert.equal(legendSpec(id, { palette, legend: legend('auto') }), null);
    for (const palette of ['grey', 'black'] as const) {
      assert.equal(!!legendSpec(id, { palette }), !namesOwn(id), id);
      assert.equal(legendSpec(id, { palette, legend: legend('none') }), null);
    }
    assert.equal(!!legendSpec(id, { legend: legend('below') }), n > 0);
  }
});

test('an automatic legend, below or beside is off the panels, inside the page, and its words are the last drawn', () => {
  for (const id of ids) for (const loc of ['en', 'nb'] as const) for (const look of [{ palette: 'black' as const }, { legend: legend('below', 2) }, { legend: legend('outside-right') }]) {
    const sp = legendSpec(id, look);
    if (!sp) continue;
    const plain = theoryOwnSize(id);
    const own = theoryOwnSize(id, false, look);
    assert.ok(own.width + own.height > plain.width + plain.height, `${id}: room of its own`);
    const l = listOf(id, look, loc);
    const last = l.items.map((it) => it.k).lastIndexOf('clip');
    const panels = theoryPanels(id, own.width, own.height, false, look);
    const bottom = Math.max(...panels.map((p) => p.y + p.h));
    const right = Math.max(...panels.map((p) => p.x + p.w));
    const beside = 'legend' in look && look.legend?.place === 'outside-right';
    let words = 0;
    for (const it of l.items.slice(last + 1)) {
      const xy = it.k === 'path' ? Array.from(it.xy) : it.k === 'text' ? [it.x, it.y, it.x + it.text.length * it.font.size * 0.52, it.y + it.font.size / 2] : [];
      if (it.k === 'text') words++;
      for (let i = 0; i < xy.length; i += 2) {
        assert.ok(beside ? xy[i] > right : xy[i + 1] > bottom, `${id} ${loc}: off the panels`);
        assert.ok(xy[i] >= 0 && xy[i] <= l.width + 0.01 && xy[i + 1] >= 0 && xy[i + 1] <= l.height + 0.01, `${id} ${loc}: ${it.k === 'text' ? it.text : 'a mark'} inside the page`);
      }
    }
    assert.equal(words, sp.entries.length);
  }
});

test('Greyscale and Black: no two entries of a figure are drawn alike', () => {
  for (const palette of ['grey', 'black'] as const) {
    const look: TheoryLook = { palette };
    const ink = theoryInk(LIGHT_THEME, look);
    for (const id of ids) {
      const fig = theoryDataOf(id);
      const seen = new Map<string, string>();
      for (const e of theoryEntries(id)) {
        const roles = new Set(fig.panels.flatMap((p) => p.items.filter((it) => it.t !== 'text' && (e.c !== undefined ? it.c === e.c : it.c === undefined && (it.tone ?? 'ink') === e.tone)).map((it) => it.role)));
        const sig = JSON.stringify([...roles].filter((r) => ['line', 'dash', 'dotted', 'dot', 'hollow', 'fill', 'cross', 'band'].includes(r)).sort().map((r) => [r, lookPaint(r, e, ink, look), markShape(r, e, look)]));
        assert.ok(!seen.has(sig), `${id} ${palette}: ${e.key} as ${seen.get(sig)}`);
        seen.set(sig, e.key);
      }
    }
  }
});

test('a coloured palette keeps the Theory tab’s dashes and circles', () => {
  const plain = listOf('drift');
  const oi = listOf('drift', { palette: 'okabe-ito' });
  const flat = (items: readonly DisplayItem[]): DisplayItem[] => items.flatMap((it) => (it.k === 'clip' ? flat(it.items) : [it]));
  const a = flat(plain.items);
  const b = flat(oi.items);
  assert.equal(a.length, b.length);
  a.forEach((it, i) => {
    if (it.k !== 'path') return;
    const q = b[i] as DLPath;
    assert.deepEqual(Array.from(q.xy), Array.from(it.xy));
    assert.deepEqual(q.stroke?.dash, it.stroke?.dash);
  });
});

test('the markers are of about one size, closed', () => {
  const area = (p: number[]) => Math.abs(p.reduce((s, _, i) => (i % 2 || i + 3 >= p.length ? s : s + p[i] * p[i + 3] - p[i + 2] * p[i + 1]), 0) / 2);
  for (const shape of ['circle', 'square', 'triangle', 'diamond', 'cross'] as const) {
    const p = markerPoly(shape, 10, 20, 3);
    assert.ok(Math.abs(p[0] - p[p.length - 2]) < 1e-9 && Math.abs(p[1] - p[p.length - 1]) < 1e-9, `${shape} closed`);
    if (shape !== 'cross') assert.ok(area(p) > 0.6 * Math.PI * 9 && area(p) < 1.35 * Math.PI * 9, `${shape}: ${area(p)}`);
  }
});

test('the page grows by the legend, and the panels keep their size', () => {
  const setup = presetSetup('ieee-single');
  for (const id of ['drift', 'visits', 'nonMono']) {
    const look: TheoryLook = { palette: 'black' };
    const p0 = theoryPage(setup, id);
    const p1 = theoryPage(setup, id, false, look);
    assert.ok(p1.heightPt! > p0.heightPt!, id);
    assert.equal(p1.widthPt, p0.widthPt);
    const u = (p: typeof p0) => theoryPanels(id, 700, (700 * p.heightPt!) / p.widthPt, false, p === p1 ? look : undefined)[0].w;
    assert.ok(Math.abs(u(p0) - u(p1)) < 0.5, id);
  }
});

test('notes go on a panel’s own 340 × 220 units and into the shapes’ files', () => {
  const s = theoryOwnSize('lines', true);
  const ps = theoryPanels('lines', s.width, s.height, true);
  assert.deepEqual(ps.map((p) => p.id), theoryDataOf('lines').panels.map((p) => p.id));
  const l = theoryList(theoryDataOf('lines'), theoryWordsOf('lines', 'en'), LIGHT_THEME, s.width, s.height, { title: 'T' });
  const clips = l.items.filter((it) => it.k === 'clip');
  clips.forEach((c, i) => assert.ok(c.k === 'clip' && Math.abs(c.x - ps[i].x) < 1e-9 && Math.abs(c.y - ps[i].y) < 1e-9 && Math.abs(c.w - ps[i].w) < 1e-9 && Math.abs(c.h - ps[i].h) < 1e-9));
  assert.deepEqual([ps[0].x1, ps[0].y1], [VIEW_W, VIEW_H]);
  const c = theoryCase('anatomy', 'ieee-single', {}, 'en', false, '', THEORY_NOTES);
  assert.ok(theoryTexts(c.list).includes('A step too tall'));
  assert.ok(c.python.includes('A step too tall') && c.tikz.includes('A step too tall'));
});
