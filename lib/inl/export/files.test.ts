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
import { figureLayout } from './figures';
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
