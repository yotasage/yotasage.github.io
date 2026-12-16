// Step E4b of docs/inl-dnl/milestones-7.md (D88, D90): the provider's file jobs (components/Inl/export/files.ts) for
// the code formats in Node (the drawn ones need a canvas: the page's checks), run through the shell's runner; the DPI
// over the setup's; and the thesis preset's text in matplotlib's cmr10 (python.ts `cmuText`).
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup } from '../../plotter/exportPresets';
import { runBatch } from '../exportTab/batch';
import { emptyDoc, type ExportFigure, type ExportFiles } from '../exportTab/doc';
import { goldenCases } from '../plot/goldenCases';
import { figureCsv } from './figCsv';
import { codeSetup, figureLayout, TICK_UNITS } from './figures';
import { cmuText, mplFontText } from './python';
import { fileJobs, fileSpec, layoutAtDpi, specPoints, type FileFigure } from '../../../components/Inl/export/files';
import { withFrame } from '../../../components/Inl/export/look';

const figureOf = (name: string, kind: string): ExportFigure =>
  ({
    id: 'f1', name, kind, source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null,
    view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true,
  }) as ExportFigure;

function fileFigure(name: string): FileFigure {
  const g = goldenCases().find((q) => q.name === name)!;
  const own = g.input!().input as { width: number; height: number };
  return {
    figure: figureOf(name, g.kind),
    title: `${name} − figure`,
    values: { session: 'S', source: 'A', chart: g.kind },
    size: { width: own.width, height: own.height },
    make: (theme, width, height) => withFrame(g.input!(), { theme, width, height, pick: null, hover: null } as never),
  };
}

test('code formats: Python (data beside it past embedPoints), TikZ (.dat past embedPoints) and the CSV, named per figure', async () => {
  const doc = emptyDoc(presetSetup('ieee-single'));
  const figs = [fileFigure('inl-owner-all'), fileFigure('dnl-owner-carries')];
  const points = specPoints(fileSpec(figs[0], doc.look));
  assert.ok(points > 100, `${points} points`);
  for (const embedPoints of [0, 1_000_000]) {
    const files: ExportFiles = { ...doc.files, formats: ['python', 'tikz', 'csv'], embedPoints };
    const jobs = fileJobs(figs, { look: doc.look, files });
    assert.deepEqual(jobs.map((j) => `${j.figure}:${j.format}`), ['0:python', '0:tikz', '0:csv', '1:python', '1:tikz', '1:csv']);
    assert.equal(jobs[0].label, 'PYTHON 1 of 2: inl-owner-all − figure');
    const r = (await runBatch({ figures: figs.map((f) => ({ values: f.values, title: f.title })), jobs, pattern: files.namePattern, layout: 'folders', zipName: 'S_figures.zip' }, undefined, { yieldNow: async () => {} }).result)!;
    const paths = r.files.map((f) => f.path);
    const want = ['python/S_A_inl_matplotlib.py', 'tikz/S_A_inl.tex', 'csv/S_A_inl.csv', 'python/S_A_dnl_matplotlib.py', 'tikz/S_A_dnl.tex', 'csv/S_A_dnl.csv'];
    for (const w of want) assert.ok(paths.includes(w), `${w} in ${paths.join()}`);
    assert.equal(paths.includes('python/S_A_inl_matplotlib_data.csv'), embedPoints === 0);
    assert.equal(paths.some((p) => /^tikz\/S_A_inl_.*\.dat$/.test(p)), embedPoints === 0);
    assert.ok(paths.includes('figures.tex') && paths.includes('make_all.py'));
    const py = new TextDecoder().decode(r.files.find((f) => f.path === 'python/S_A_inl_matplotlib.py')!.data);
    assert.ok(py.includes('S_A_inl_matplotlib.pdf') && py.includes('inl-owner-all'));
    const csv = new TextDecoder().decode(r.files.find((f) => f.path === 'csv/S_A_inl.csv')!.data);
    assert.equal(csv, figureCsv(fileSpec(figs[0], doc.look), files.csv).text);
  }
});

test('the files\' DPI over the setup\'s keeps the pixels under the cap', () => {
  const lay = figureLayout(presetSetup('ieee-single'), { width: 800, height: 450 });
  const at = layoutAtDpi(lay, 600);
  assert.equal(at.dpi, 600);
  assert.ok(Math.abs(at.pngW - Math.round((lay.widthPt * 600) / 72)) <= 1, `${at.pngW}`);
  assert.equal(layoutAtDpi(lay, null), lay);
  const big = layoutAtDpi(figureLayout(presetSetup('thesis-a4'), { width: 800, height: 450 }), 4800);
  assert.ok(big.pngW <= 8192 && big.pngH <= 8192 && big.dpi < 4800);
});

test('thesis text in cmr10: safe ASCII as it is, everything else through mathtext', () => {
  assert.equal(cmuText('INL (LSB) vs code 12'), 'INL (LSB) vs code 12');
  assert.equal(cmuText('A − B ± 0.5 → x'), 'A $-$ B $\\pm$ 0.5 $\\rightarrow$ x');
  assert.equal(cmuText('U (µV) at 25°C'), 'U ($\\mu$V) at 25$^{\\circ}$C');
  assert.equal(cmuText('Måling æ ø'), 'M$\\mathrm{å}$ling $\\mathrm{æ}$ $\\mathrm{ø}$');
  assert.equal(cmuText('$5 "q" a_b {x} <y> | \\'), '\\$5 $\\mathrm{”}$q$\\mathrm{”}$ a$\\_$b $\\{$x$\\}$ $<$y$>$ $|$ $\\backslash$');
  assert.equal(cmuText('1 kHz ¢'), '1 kHz $\\mathbb{¢}$');
  assert.equal(mplFontText('$x$ ±', false), '\\$x\\$ ±');
  // Every dollar outside an escape pairs up.
  for (const s of ['a $ b', '±$±', '"$"']) assert.equal(cmuText(s).replace(/\\\$/g, '').split('$').length % 2, 1, s);
});

/** E7a: one figure's code files from fileJobs (the Save path), as text by format. */
async function codeFiles(figs: FileFigure[], look: ReturnType<typeof emptyDoc>['look'], files: ExportFiles): Promise<Record<string, string>> {
  const jobs = fileJobs(figs, { look, files }, ['python', 'tikz']);
  const out: Record<string, string> = {};
  for (const j of jobs) for (const f of await j.run('fig')) out[f.name] = typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data);
  return out;
}

test('E7a: the Python and TikZ files have the drawn files\' size, text and DPI, on the Default preset too', async () => {
  const fig = fileFigure('inl-owner-all');
  for (const [preset, dpi] of [['screen', null], ['screen', 600], ['ieee-single', null], ['thesis-a4', 150]] as const) {
    const doc = emptyDoc(presetSetup(preset));
    const lay = layoutAtDpi(figureLayout(doc.look.setup, fig.size), dpi);
    const code = await codeFiles([fig], doc.look, { ...doc.files, dpi, embedPoints: 1_000_000 });
    const py = code['fig_matplotlib.py'];
    const wh = py.match(/^W_IN, H_IN = ([\d.]+), ([\d.]+)$/m)!;
    assert.ok(Math.abs(Number(wh[1]) * 72 - lay.widthPt) < 0.01 && Math.abs(Number(wh[2]) * 72 - lay.heightPt) < 0.01, `${preset}: ${wh[0]} for ${lay.widthPt} x ${lay.heightPt} pt`);
    assert.equal(Number(py.match(/^DPI = (\d+)$/m)![1]), lay.dpi, `${preset} DPI`);
    assert.ok(py.includes(`text ${Math.round(TICK_UNITS * lay.ptPerUnit * 1e4) / 1e4} pt`), `${preset}: the tick text at the drawn size`);
    const tex = code['fig.tex'];
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    assert.ok(tex.includes(`The page is ${r3(lay.widthPt)} x ${r3(lay.heightPt)} pt`), `${preset}: TikZ page ${tex.match(/The page is [^,]+/)?.[0]}`);
    assert.ok(tex.includes(`the tick text ${r3(TICK_UNITS * lay.ptPerUnit)} pt`), `${preset}: TikZ tick text`);
  }
  // The Default preset: the chart's 760 × 440 units at 0.8 pt each, 180 DPI (not the plotter's 10 in at 300).
  const def = codeSetup(presetSetup('screen'), { width: 760, height: 440 }, null, TICK_UNITS);
  assert.deepEqual([def.widthPt, def.heightPt, def.dpi, def.textPt], [608, 352, 180, 8]);
});

test('E7a: the Python and TikZ files draw the figure\'s notes, markers labelled in the page\'s words', async () => {
  const fig = fileFigure('inl-owner-all');
  const notes = [
    { id: 'a', kind: 'textbox', subplot: 'main', x: 3, y: 0.1, text: 'boxed', color: '#c00' },
    { id: 'b', kind: 'arrow', subplot: 'main', x: 3, y: 0.1, x2: 5, y2: 0.2, text: 'pointed', color: '#c00' },
    { id: 'c', kind: 'marker', subplot: 'main', trace: 'inl', code: 20, color: '#c00', text: 'peak' },
  ];
  const withNotes: FileFigure = { ...fig, figure: { ...fig.figure, notes: notes as never }, extra: { notes: notes as never, unit: 'LSB', label: (c, v) => `code ${c}: ${v.toFixed(2)} LSB` } };
  const doc = emptyDoc(presetSetup('screen'));
  const code = await codeFiles([withNotes], doc.look, { ...doc.files, embedPoints: 1_000_000 });
  for (const [name, text] of Object.entries(code)) {
    // TikZ writes the middle dot through texText (\ensuremath{\cdot} or the like), Python as it is.
    for (const w of ['boxed', 'pointed', 'peak', 'code 20: ', ...(name.endsWith('.py') ? ['peak · code 20: '] : [])]) assert.ok(text.includes(w), `${name} has "${w}"`);
  }
  assert.ok(code['fig.tex'].includes('% Note 3: marker'), 'TikZ draws the marker');
  const plain = await codeFiles([fig], doc.look, { ...doc.files, embedPoints: 1_000_000 });
  assert.ok(!plain['fig.tex'].includes('% Note'), 'no notes without them');
});
