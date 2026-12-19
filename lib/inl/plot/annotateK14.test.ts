// Step K14 of docs/inl-dnl/backlog-sweep.md: notes as the plotter's rich text (BL432) on screen and in every export,
// several lines in a note (BL434's editor), and the keyboard's rules for stepping through and moving notes (BL434).
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup, setupLayout } from '../../plotter/exportPresets';
import type { DLText, DisplayItem } from '../../plotter/scene/list';
import { displayListSvg } from '../../plotter/scene/svg';
import { LIGHT_THEME, font } from '../chart/theme';
import { figureSpec } from '../export/pyspec/index';
import type { PyFigure, PyNote } from '../export/pyspec/types';
import { pythonScript } from '../export/python';
import { tikzFile } from '../export/tikz';
import { noteLayout, noteTextWidth, seriesSource, withNotes, type InlNote } from './annotate';
import type { ChartPanel } from './frame';
import { goldenCases } from './goldenCases';
import { nextNote, noteStep, stepCode } from './noteKeys';

const panel: ChartPanel = { id: 'main', x: 50, y: 10, w: 400, h: 200, x0: 0, x1: 100, y0: -1, y1: 1, xLog: false, yLog: false } as ChartPanel;
const texts = (items: readonly DisplayItem[]): DLText[] => {
  const out: DLText[] = [];
  const walk = (l: readonly DisplayItem[]) => l.forEach((it) => (it.k === 'clip' ? walk(it.items) : it.k === 'text' ? out.push(it) : undefined));
  walk(items);
  return out;
};
const measure = (s: string, f: { size: number }) => s.length * f.size * 0.5;
const RICH = 'V_{out} = 5 \\mu V';

test('BL432: a note with rich text is drawn rich and measured by its runs (sub- and superscripts smaller); plain text stays plain', () => {
  const notes: InlNote[] = [
    { id: 'n1', kind: 'textbox', subplot: 'main', x: 20, y: 0.5, text: RICH, color: '' } as InlNote,
    { id: 'n2', kind: 'textbox', subplot: 'main', x: 20, y: -0.5, text: 'plain words', color: '' } as InlNote,
    { id: 'n3', kind: 'arrow', subplot: 'main', x: 60, y: 0, x2: 70, y2: 0.4, text: 'x^2 \\Omega', color: '' } as InlNote,
    { id: 'n4', kind: 'marker', subplot: 'main', trace: 'inl', code: 40, color: '', text: 'I_{DD}' } as InlNote,
  ];
  const src = seriesSource({ inl: { codes: [10, 40, 90], y: [0.1, 0.2, 0.3] } });
  const NL = noteLayout(notes, [panel], LIGHT_THEME, { measure, source: src });
  const t = texts(NL.items);
  const of = (s: string) => t.find((q) => q.text.includes(s));
  assert.equal(of('V_{out}')?.rich, true);
  assert.equal(of('plain words')?.rich, undefined);
  assert.equal(of('x^2')?.rich, true);
  assert.equal(of('I_{DD}')?.rich, true);
  // Width: "V" + "out" at 0.72 + " = 5 µ V" (the symbol expanded), not the typed characters.
  const f = font(LIGHT_THEME.sans, 11.5, '600');
  const want = measure('V', f) + measure('out', { size: Math.max(7.5, 11.5 * 0.72) }) + measure(' = 5 µ V', f);
  assert.ok(Math.abs(noteTextWidth(RICH, f, measure) - want) < 1e-9);
  const box = NL.boxes.find((b) => b.id === 'n1')!;
  assert.ok(Math.abs(box.rect!.w - (Math.max(36, want) + 16)) < 1e-9, `box ${box.rect!.w}`);
  assert.ok(noteTextWidth(RICH, f, measure) < measure(RICH, f));
  // The SVG the Export tab writes draws the runs: a smaller, lowered "out" and µ, as the canvas does.
  const svg = displayListSvg(withNotes({ width: 500, height: 220, items: [] }, NL), { measure: (s) => s.length * 6 });
  assert.match(svg, /V<tspan dy="[\d.]+" font-size="8\.28">out<\/tspan><tspan dy="-[\d.]+"> = 5 µ V<\/tspan>/);
  assert.ok(!svg.includes('\\mu'));
});

test('BL434: a text box of several lines draws one text item a line and grows; the arrow\'s label too', () => {
  const one = noteLayout([{ id: 'n1', kind: 'textbox', subplot: 'main', x: 20, y: 0, text: 'one', color: '' } as InlNote], [panel], LIGHT_THEME, { measure });
  const three = noteLayout([{ id: 'n1', kind: 'textbox', subplot: 'main', x: 20, y: 0, text: 'one\nV_{ref}\nthree', color: '' } as InlNote], [panel], LIGHT_THEME, { measure });
  assert.equal(texts(three.items).length, 3);
  assert.equal(texts(three.items)[1].rich, true);
  assert.ok(three.boxes[0].rect!.h > one.boxes[0].rect!.h * 2);
  const arrow = noteLayout([{ id: 'a', kind: 'arrow', subplot: 'main', x: 60, y: 0, x2: 70, y2: 0.4, text: 'a\nb', color: '' } as InlNote], [panel], LIGHT_THEME, { measure });
  assert.equal(texts(arrow.items).length, 2);
});

const spec = (): PyFigure => {
  const g = goldenCases().find((c) => c.name === 'inl-owner-all')!;
  return figureSpec(g.input!());
};
const withNote = (fig: PyFigure, n: Omit<PyNote, 'panel' | 'colour' | 'size'>): PyFigure => {
  const p = fig.panels[0];
  const x = (p.xLim[0] + p.xLim[1]) / 2;
  const y = (p.yLim[0] + p.yLim[1]) / 2;
  return { ...fig, notes: [{ panel: p.id, colour: '', size: 10.5, ...n, x, y }] };
};

test('BL432: the Python script and the TikZ file write rich note text as sub- and superscripts, and lines as lines', () => {
  const fig = spec();
  const py = pythonScript(withNote(fig, { kind: 'text', x: 0, y: 0, text: RICH }), presetSetup('ieee-single')).script;
  assert.ok(py.includes('"V$_{\\\\mathregular{out}}$ = 5 µ V"'), py.slice(py.indexOf('.text('), py.indexOf('.text(') + 120));
  const cmu = pythonScript(withNote(fig, { kind: 'text', x: 0, y: 0, text: 'R_{L} \\Omega' }), presetSetup('thesis-a4')).script;
  assert.ok(cmu.includes('$_{\\\\mathregular{L}}$'));
  const lay = setupLayout(presetSetup('ieee-single'), fig.width / fig.height);
  const tex = tikzFile(withNote(fig, { kind: 'text', x: 0, y: 0, text: `${RICH}\nline two` }), lay).tex;
  assert.ok(tex.includes('V\\textsubscript{out} = 5 \\ensuremath{\\mu} V\\\\line two'), tex.slice(tex.indexOf('Texts and notes'), tex.indexOf('Texts and notes') + 400));
  assert.ok(/\\node\[anchor=west, [^\]]*align=left\]/.test(tex));
  const plain = tikzFile(withNote(fig, { kind: 'text', x: 0, y: 0, text: 'run_a & b' }), lay).tex;
  assert.ok(plain.includes('run\\_a \\& b'));
});

test('BL434: Tab steps through the notes as the plotter steps through its items', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(nextNote(ids, null, false, true), 'a');
  assert.equal(nextNote(ids, 'b', true, true), 'c');
  assert.equal(nextNote(ids, 'a', false, false), 'b');
  assert.equal(nextNote(ids, 'c', false, false), undefined);
  assert.equal(nextNote(ids, 'b', true, false), 'a');
  assert.equal(nextNote(ids, 'a', true, false), null);
  assert.equal(nextNote(ids, null, true, false), undefined);
  assert.equal(nextNote(ids, null, false, false), 'a');
  assert.equal(nextNote([], null, false, true), undefined);
  assert.deepEqual([noteStep(false), noteStep(true)], [1, 10]);
});

test('BL434: a marker steps along the codes its trace has a point at, and stops at the ends', () => {
  const src = seriesSource({ inl: { codes: [0, 1, 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 20], y: [0, 0, NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } });
  assert.equal(stepCode(src, 'inl', 1, 1, 1), 5);
  assert.equal(stepCode(src, 'inl', 5, -1, 1), 1);
  assert.equal(stepCode(src, 'inl', 1, 1, 10), 14);
  assert.equal(stepCode(src, 'inl', 14, 1, 10), 20);
  assert.equal(stepCode(src, 'inl', 20, 1, 1), null);
  assert.equal(stepCode(src, 'inl', 0, -1, 1), null);
  assert.equal(stepCode(src, 'gone', 5, 1, 1), null);
});
