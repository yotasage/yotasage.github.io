// K26b (BL896): the theory's figures with the Export tab's look (theoryDraw.ts `TheoryLook`: palette, grid, frame,
// ticks) and as Python and TikZ of their drawn shapes (theoryCode.ts), and the files' jobs for them (files.ts: Python
// and TikZ, no CSV). check-py.mjs runs the scripts and check-tex.mjs compiles the TikZ. INL_THEORY_CODE_OUT=<folder>
// writes each case's script and TikZ there (to look at).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { DisplayItem, DisplayList, DLPath } from '../../plotter/scene/list';
import { LIGHT_THEME } from '../chart/theme';
import { emptyDoc, type ExportFigure } from '../exportTab/doc';
import { OKABE_ITO_COLOURS, paletteOf } from '../exportTab/palettes';
import { CATALOG } from '../exportTab/catalog';
import { shapesOf, subpaths, theoryTex } from './theoryCode';
import { theoryCase, theoryCases, theoryDataOf, theoryWordsOf } from './theoryCases';
import { theoryEntries } from './theoryLegend';
import { THEORY_FIGS } from '../theory/figures';
import { lookColours, theoryInk, theoryList, THEORY_COLOURS, type TheoryLook } from './theoryDraw';
import { fileJobs, type FileFigure } from '../../../components/Inl/export/files';

function flat(items: readonly DisplayItem[], out: DisplayItem[] = []): DisplayItem[] {
  for (const it of items) {
    if (it.k === 'clip') flat(it.items, out);
    else out.push(it);
  }
  return out;
}
const listOf = (id: string, look?: TheoryLook): DisplayList => theoryList(theoryDataOf(id), theoryWordsOf(id, 'en'), LIGHT_THEME, 600, 400, { look });
const strokes = (l: DisplayList, colour: string): DLPath[] => flat(l.items).filter((it): it is DLPath => it.k === 'path' && it.stroke?.color === colour);

test('the look on a theory figure: the palette on the data colours, Greyscale and Black on the accent too', () => {
  assert.deepEqual(lookColours(undefined), THEORY_COLOURS);
  assert.deepEqual(lookColours({ palette: 'analyser' }), THEORY_COLOURS);
  assert.deepEqual(lookColours({ palette: 'okabe-ito' }), paletteOf('okabe-ito', 8).map((e) => e.colour));
  assert.equal(lookColours({ palette: 'okabe-ito' })[0], OKABE_ITO_COLOURS[0]);
  assert.equal(theoryInk(LIGHT_THEME, { palette: 'grey' }).accent, '#000000');
  assert.equal(theoryInk(LIGHT_THEME, { palette: 'okabe-ito' }).accent, LIGHT_THEME.accent);
  // Figure 3 (lines) draws its data in the data colours: the palette's replace the Theory tab's.
  const own = flat(listOf('lines').items);
  const oi = flat(listOf('lines', { palette: 'okabe-ito' }).items);
  const colours = (xs: DisplayItem[]) => new Set(xs.flatMap((it) => (it.k === 'path' ? [it.stroke?.color, it.fill].filter((c): c is string => !!c) : [])));
  const ownC = colours(own);
  const oiC = colours(oi);
  assert.ok(THEORY_COLOURS.some((c) => ownC.has(c)), 'the Theory tab\'s data colours drawn');
  assert.ok(!THEORY_COLOURS.some((c) => oiC.has(c) && !OKABE_ITO_COLOURS.includes(c)), 'none left in Okabe–Ito');
  assert.ok(OKABE_ITO_COLOURS.some((c) => oiC.has(c)), 'Okabe–Ito drawn');
  assert.equal(own.length, oi.length, 'the same shapes');
});

test('the look on a theory figure: grid none, major or both; frame box, axes or none; ticks in', () => {
  const th = LIGHT_THEME;
  const auto = listOf('allan');
  const none = listOf('allan', { grid: 'none' });
  const major = listOf('lines', { grid: 'major' });
  assert.ok(strokes(auto, th.grid).length > 0, 'the Allan figure has its grid');
  assert.equal(strokes(none, th.grid).length, 0, 'grid none');
  const xLines = (l: DisplayList) => strokes(l, th.grid).flatMap(subpaths).filter((q) => Math.abs(q[0] - q[2]) < 1e-9).length;
  assert.equal(xLines(listOf('lines')), 0, 'Figure 3 has no x grid of its own');
  assert.ok(xLines(major) > 0, 'the major grid adds the x ticks\' lines');
  const box = (l: DisplayList) => strokes(l, th.axis).filter((p) => (p.xy.length >> 1) === 5).length;
  const axes = (l: DisplayList) => strokes(l, th.axis).filter((p) => (p.xy.length >> 1) === 3).length;
  assert.ok(box(auto) > 0 && axes(auto) === 0);
  const ax = listOf('allan', { frame: 'axes' });
  assert.equal(box(ax), 0);
  assert.equal(axes(ax), box(auto));
  const fr = listOf('allan', { frame: 'none' });
  assert.equal(box(fr) + axes(fr), 0);
  // Ticks in: the x tick marks go up into the plot.
  const tickDy = (l: DisplayList) => strokes(l, th.axis).filter((p) => p.starts && (p.xy.length >> 1) >= 4).flatMap(subpaths).map((q) => q[3] - q[1]);
  assert.ok(tickDy(auto).every((d) => d > 0) && tickDy(auto).length > 0);
  assert.ok(tickDy(listOf('allan', { ticks: 'in' })).every((d) => d < 0));
});

test('theory figures as Python and TikZ: every shape and word of the drawn list, only characters the writers read', () => {
  const cs = theoryCases();
  // K26b's 25, then K27b's (BL803): every figure with a legend in Black and seven more.
  assert.equal(cs.length, 25 + THEORY_FIGS.filter((f) => theoryEntries(f.id).length).length + 7);
  const out = process.env.INL_THEORY_CODE_OUT;
  if (out) {
    mkdirSync(out, { recursive: true });
    for (const c of cs) {
      writeFileSync(join(out, `${c.name}.py`), c.python);
      writeFileSync(join(out, `${c.name}.tex`), c.tikz);
    }
  }
  for (const c of cs) {
    const { shapes, texts } = shapesOf(c.list);
    const py = c.python;
    const calls = (py.match(/^(shape|dot)\(/gm) ?? []).length;
    const pyTexts = (py.match(/^text\(/gm) ?? []).length;
    assert.equal(calls, shapes, `${c.name}: ${calls} shapes written, ${shapes} drawn`);
    assert.equal(pyTexts, texts.length, `${c.name}: texts`);
    assert.ok(py.includes('fig.savefig(os.path.join(HERE, "f_matplotlib.pdf"))'), c.name);
    assert.ok(!/var\(|NaN|undefined/.test(py), `${c.name}: an unresolved value in the script`);
    const tex = c.tikz;
    assert.equal((tex.match(/^\\node\[/gm) ?? []).length, texts.length, `${c.name}: TikZ texts`);
    assert.equal((tex.match(/\\begin\{scope\}/g) ?? []).length, (tex.match(/\\end\{scope\}/g) ?? []).length);
    // Only ASCII and Latin-1 letters pdflatex reads with T1 (the words' å, ø, æ, é, ½, ², °, «, », §).
    for (const ch of tex) assert.ok(ch.charCodeAt(0) < 0x7f || /[\n’“”–…åøæÅØÆéÉ½²³¹°«»§]/.test(ch), `${c.name}: "${ch}" (U+${ch.charCodeAt(0).toString(16)}) in the TikZ`);
    assert.ok(!tex.includes('?') || texts.some((s) => s.includes('?')), `${c.name}: a character became ?`);
    assert.ok(!/NaN|undefined/.test(tex), c.name);
  }
  assert.equal(theoryTex('σ/√m ≈ 2⁻¹ → V₀ ±1 µV ▲'), '\\ensuremath{\\sigma}/\\ensuremath{\\surd}m \\ensuremath{\\approx} 2\\ensuremath{^{-}}\\ensuremath{^{1}} \\ensuremath{\\rightarrow} V\\ensuremath{_{0}} \\ensuremath{\\pm}1 \\ensuremath{\\mu}V \\ensuremath{\\blacktriangle}');
  assert.equal(theoryTex('50 % of #3_a {x}'), '50 \\% of \\#3\\_a \\{x\\}');
  // The thesis page's script writes its words for cmr10, the others for STIX.
  const cm = cs.find((c) => c.preset === 'thesis-a4')!;
  assert.ok(cm.python.includes('"font.serif": ["cmr10", "DejaVu Serif"]') && cm.python.includes('"mathtext.fontset": "cm"'));
  const clear = cs.find((c) => c.clear)!;
  assert.ok(clear.python.includes('"savefig.transparent": True'));
});

test('a theory figure\'s files: Python and TikZ from its shapes, no CSV, the drawn formats as before', async () => {
  const doc = emptyDoc();
  const c = theoryCase('drift', 'ieee-single');
  const figure = { id: 'f1', name: 'Figure 11', kind: 'theory-drift', source: { kind: 'theory', id: 'theory', name: 'Theory', sha256: null }, options: {}, code: null, view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true } as unknown as ExportFigure;
  const ff: FileFigure = { figure, title: 'Figure 11', values: { source: '', chart: 'theory-drift', code: '' } as never, size: { width: c.list.width, height: c.list.height }, shapes: true, plain: (th, w, h) => theoryList(theoryDataOf('drift'), theoryWordsOf('drift', 'en'), th, w, h, {}) };
  const jobs = fileJobs([ff], { look: doc.look, files: doc.files }, ['python', 'tikz', 'csv']);
  assert.deepEqual(jobs.map((j) => j.format), ['python', 'tikz']);
  const [py] = await jobs[0].run('fig11');
  const [tz] = await jobs[1].run('fig11');
  assert.equal(py.name, 'fig11_matplotlib.py');
  assert.equal(tz.name, 'fig11.tex');
  assert.ok(String(py.data).includes('"fig11_matplotlib.pdf"') && String(tz.data).includes('\\begin{tikzpicture}'));
  // The theory's kinds write Python and TikZ, not data.
  assert.ok(CATALOG.filter((k) => k.group === 'theory').every((k) => k.formats === 'shapes'));
});
