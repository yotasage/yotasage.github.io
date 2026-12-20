// Step P6a of docs/inl-dnl/milestones-4.md (D55): the spec builders of the Python figures.
import assert from 'node:assert/strict';
import test from 'node:test';
import { goldenCases } from '../../plot/goldenCases';
import { LOOK_MARKER_SIZE } from '../../plot/frame';
import { legendOf, lookOf, notesOf } from './common';
import { figureField, figureSpec } from './index';
import { FOOT } from './sweep';
import type { PyFigure, PyLine, PyPanel } from './types';

const cases = () => goldenCases().filter((g) => g.input);
const specOf = (g: ReturnType<typeof cases>[number], f?: Parameters<NonNullable<typeof g.input>>[0], extra = {}) => {
  const k = g.input!(f);
  return { k, spec: figureSpec(k, extra) };
};
const series = (fig: PyFigure) => fig.panels.flatMap((p) => p.series);
const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.from(a).every((v, i) => Object.is(v, b[i]) || v === b[i]);

test('every golden case (P6b-1, K15: all 31): each spec array is the input array its src names, limits the chart\'s panels', () => {
  const list = cases();
  assert.equal(list.length, 31);
  let n = 0;
  for (const g of list) {
    const { k, spec } = specOf(g);
    const chart = g.build();
    assert.deepEqual(spec.panels.map((p) => p.id), (chart.panels as { id: string }[]).map((p) => p.id), g.name);
    spec.panels.forEach((p, i) => {
      const c = (chart.panels as { x0: number; x1: number; y0: number; y1: number }[])[i];
      // K18b (BL455): a Sweep panel with a band or run bars is widened below by sweep.ts' FOOT for them.
      const foot = k.family === 'sweep' && p.series.some((s) => s.kind === 'vspan' && !!s.yAxes);
      const y0 = foot ? c.y0 - ((c.y1 - c.y0) * FOOT.top) / (1 - FOOT.top) : c.y0;
      assert.deepEqual([p.xLim, p.yLim], [[c.x0, c.x1], [y0, c.y1]], `${g.name} ${p.id}`);
    });
    for (const s of series(spec)) {
      if (!s.src) continue;
      for (const [key, field] of Object.entries(s.src.fields)) {
        const mine = key.split('.').reduce<unknown>((o, part) => (o as Record<string, unknown>)[part], s) as number[];
        const from = figureField(k, field);
        const want: number[] = s.src.idx ? s.src.idx.map((i) => from[i]) : Array.from(from);
        assert.ok(same(mine, want), `${g.name} ${s.id} ${key}`);
        n++;
      }
    }
    // Ids unique, each trace named once in the legend.
    const ids = series(spec).map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    const named = series(spec).filter((s) => s.label !== null).map((s) => s.trace);
    assert.equal(new Set(named).size, named.length, g.name);
  }
  assert.ok(n > 150, `${n} arrays`);
});

test('a hidden trace is left out, a look and a name reach its series, a view sets the limits', () => {
  const inl = cases().find((g) => g.name === 'inl-owner-all')!;
  const style = { traces: { band: { hidden: true }, inl: { colour: '#12ab34', width: 3, dash: 'dashed' as const, marker: 'square' as const, markerSize: 4, opacity: 0.5, label: 'Mine "q" $x$' } } };
  const { spec } = specOf(inl, { style, view: { panels: { main: { x: [8, 40], y: [-0.6, 0.6] } } } });
  assert.ok(!series(spec).some((s) => s.trace === 'band'));
  const s = series(spec).find((q) => q.trace === 'inl') as PyLine;
  assert.deepEqual(s.look, { colour: '#12ab34', width: 3, dash: [7, 4], marker: 'square', markerSize: 4, alpha: 0.5 });
  assert.equal(s.label, 'Mine "q" $x$');
  assert.deepEqual([spec.panels[0].xLim, spec.panels[0].yLim], [[8, 40], [-0.6, 0.6]]);
  // The DNL's error bars (a guide) take width and dash; its bars (bars) only colour and opacity.
  const dnl = cases().find((g) => g.name === 'dnl-owner-carries')!;
  const d = specOf(dnl, { style: { traces: { bars: { width: 2, dash: 'dotted' }, dnl: { width: 4, colour: '#000', opacity: 0.5 } } } }).spec;
  const eb = series(d).find((q) => q.kind === 'errorbar')!;
  assert.deepEqual([eb.look.width, eb.look.dash], [2, [2, 3]]);
  const bars = series(d).filter((q) => q.trace === 'dnl');
  assert.ok(bars.length >= 1 && bars.every((b) => b.look.width === undefined && b.look.colour === '#000' && Math.abs((b.look.alpha ?? 1) - 0.425) < 1e-12));
});

test('lookOf restyles as frame.ts does', () => {
  const line = { colour: '#111111', width: 1.5, dash: [6, 3] };
  assert.deepEqual(lookOf(line, { dash: 'solid' }, 'line'), { colour: '#111111', width: 1.5 });
  assert.deepEqual(lookOf(line, { marker: 'diamond' }, 'line'), { ...line, marker: 'diamond', markerSize: LOOK_MARKER_SIZE });
  assert.deepEqual(lookOf({ ...line, marker: 'circle', markerSize: 2.5 }, { marker: 'none' }, 'line'), { ...line, markerSize: 2.5 });
  assert.deepEqual(lookOf({ ...line, marker: 'circle', markerSize: 2.5 }, { marker: 'cross' }, 'line').markerSize, 2.5);
  assert.deepEqual(lookOf({ colour: '#1', marker: 'triangle', markerSize: 3 }, { marker: 'none' }, 'points').marker, 'triangle');
  assert.deepEqual(lookOf({ colour: '#1', alpha: 0.8 }, { opacity: 0.5, width: 4 }, 'band'), { colour: '#1', alpha: 0.4 });
  assert.equal(lookOf(line, undefined, 'line'), line);
});

test('the legend\'s place: a corner, the nearest of nine for a dragged place, best without one, none when asked', () => {
  const p = [{ id: 'main', series: [{ label: 'x' }] }] as unknown as PyPanel[];
  assert.deepEqual(legendOf(p, { corner: 'bl' }, false), { loc: 'lower left', panel: 'main' });
  assert.deepEqual(legendOf(p, { fx: 0.5, fy: 0.9 }, false), { loc: 'lower center', panel: 'main' });
  assert.deepEqual(legendOf(p, null, false), { loc: 'best', panel: 'main' });
  assert.equal(legendOf(p, null, true), null);
});

test('notes: text boxes and arrows as stored, a code marker at its trace\'s value, an orphan left out', () => {
  const inl = cases().find((g) => g.name === 'inl-owner-all')!;
  const { k, spec } = specOf(inl);
  const notes = notesOf(
    [
      { id: 'a', kind: 'textbox', subplot: 'main', x: 3, y: 0.1, text: 'hi', color: '#f00' } as never,
      { id: 'b', kind: 'arrow', subplot: 'main', x: 3, y: 0.1, x2: 5, y2: 0.2, text: 'to', color: '#f00' } as never,
      { id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#f00', text: 'peak' },
      { id: 'd', kind: 'marker', subplot: 'main', trace: 'gone', code: 20, color: '#f00' },
      { id: 'e', kind: 'textbox', subplot: 'nowhere', x: 3, y: 0.1, text: 'hi', color: '#f00' } as never,
    ],
    spec.panels,
    'LSB'
  );
  assert.deepEqual(notes.map((n) => n.kind), ['text', 'arrow', 'marker']);
  const s = k.family === 'results' ? k.input.series : null;
  const i = Array.from(s!.codes).indexOf(20);
  assert.equal(notes[2].y, s!.inl[i]);
  assert.match(notes[2].text, /^peak · 20: /);
  // P7: a dragged label keeps its offset (the writer draws its leader solid); one in its place has none (dashed).
  assert.equal(notes[2].dx, undefined);
  const moved = notesOf([{ id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#f00', text: 'peak', labelDx: 30, labelDy: -40 }], spec.panels, 'LSB');
  assert.deepEqual([moved[0].dx, moved[0].dy], [30, -40]);
});
