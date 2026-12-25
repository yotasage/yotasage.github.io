// check-py.mjs' checks of the theory's figures and of the Export tab's batch (moved here in K23, unchanged).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unpackedBatch } from './batch-case.mjs';
import { GLYPH_WARNING, ok, pool, runPy, TIME_LIMIT_MS } from './py-util.mjs';

/**
 * K26b (BL896): the theory's figures as matplotlib shapes (theoryCode.ts, theoryCases.ts: the 21 at IEEE one column and
 * four with the Export tab's look): each script runs, saves its PDF and PNG, and its check line has the page's size in
 * inches, every shape and every word of the drawn list (in the order drawn; cmr10's through cmuText), only colours the
 * list has (the look's palette), and no missing glyph.
 */
export async function theoryChecks({ lib, python, outDir, workers }) {
  const W = lib('lib/inl/export/python.js');
  const Tc = lib('lib/inl/export/theoryCases.js');
  const Code = lib('lib/inl/export/theoryCode.js');
  const Esc = lib('lib/plotter/escape.js');
  const cs = Tc.theoryCases();
  const dir = join(outDir, 'theory');
  mkdirSync(dir, { recursive: true });
  const t0 = performance.now();
  const runs = await pool(cs.map((c) => () => {
    const d = join(dir, c.name.replace(/[^\w@.-]+/g, '_'));
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'f_matplotlib.py'), c.python);
    return runPy(python, join(d, 'f_matplotlib.py'), d, { INL_PY_CHECK: '1' }).then((r) => ({ ...r, d }));
  }), workers);
  let shapes = 0;
  let words = 0;
  cs.forEach((c, i) => {
    const r = runs[i];
    if (!ok(r.code === 0, `theory ${c.name}: the script stopped (${r.code}): ${r.err.trim().split('\n').slice(-3).join(' | ')}`)) return;
    const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
    if (!ok(!!line, `theory ${c.name}: no check line`)) return;
    const J = JSON.parse(line.slice('INL_PY_CHECK '.length));
    const want = Code.shapesOf(c.list);
    ok(Math.abs(J.size[0] - c.lay.widthPt / 72) < 0.01 && Math.abs(J.size[1] - c.lay.heightPt / 72) < 0.01, `theory ${c.name}: ${J.size} in, the page ${c.lay.widthPt / 72} × ${c.lay.heightPt / 72}`);
    ok(J.shapes === want.shapes, `theory ${c.name}: ${J.shapes} shapes, ${want.shapes} drawn`);
    const cmu = c.lay.font === 'cmu';
    const expect = want.texts.map((s) => (cmu ? W.cmuText(s) : Esc.mplText(s)));
    const diff = expect.findIndex((s, j) => J.texts[j] !== s);
    ok(J.texts.length === expect.length && diff < 0, `theory ${c.name}: text ${diff}: "${J.texts[diff]}" for "${expect[diff]}" (${J.texts.length} of ${expect.length})`);
    const listColours = new Set();
    const walk = (xs) => { for (const it of xs) { if (it.k === 'clip') walk(it.items); else { for (const v of [it.fill, it.stroke?.color, it.color]) if (v) listColours.add(Esc.colourHex6(v, '#000000').replace('#', '').toLowerCase()); } } };
    walk(c.list.items);
    const extra = J.colours.filter((h) => !listColours.has(h.replace('#', '').toLowerCase()));
    ok(extra.length === 0, `theory ${c.name}: colours ${extra.join(', ')} not in the drawn list`);
    if (c.look.palette === 'okabe-ito') ok(J.colours.some((h) => h.toLowerCase() === '#0072b2' || h.toLowerCase() === '#e69f00' || h.toLowerCase() === '#56b4e9' || h.toLowerCase() === '#009e73'), `theory ${c.name}: no Okabe–Ito colour in ${J.colours.join(', ')}`);
    const glyph = GLYPH_WARNING.exec(r.err);
    ok(!glyph, `theory ${c.name}: ${glyph?.[0]}`);
    ok(existsSync(join(r.d, 'f_matplotlib.pdf')) && existsSync(join(r.d, 'f_matplotlib.png')), `theory ${c.name}: no PDF or PNG`);
    shapes += J.shapes;
    words += J.texts.length;
  });
  console.log(`  K26b: ${cs.length} theory figures as matplotlib shapes (${cs.filter((c) => c.look.palette).length} with the look), ${shapes} shapes and ${words} words as drawn, in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

/** E4b: the Export tab's batch in Python and CSV at the thesis page, unpacked, its make_all.py run. */
export async function batchCheck({ lib, python, outDir }) {
  const dir = join(outDir, 'batch');
  const names = ['inl-owner-all', 'dnl-owner-carries', 'compare-runs-diff', 'adc-hist-sine', 'inl-owner-all', 'transfer-owner'];
  const { r, paths, steps } = await unpackedBatch(lib, { names, preset: 'thesis-a4', formats: ['python', 'csv'], embedPoints: 0, dir });
  const scripts = paths.filter((p) => p.endsWith('.py') && p !== 'make_all.py');
  ok(scripts.length === names.length && paths.includes('make_all.py') && !paths.includes('figures.tex'), `batch: ${scripts.length} scripts, files ${paths.join(', ')}`);
  ok(scripts.every((p) => p.startsWith('python/')) && paths.filter((p) => p.endsWith('.csv') && !p.endsWith('_data.csv')).every((p) => p.startsWith('csv/')), 'batch: a folder per format');
  ok(scripts.some((p) => /_2_matplotlib\.py$/.test(p)), 'batch: the repeated figure has no _2 stem');
  ok(steps.at(-1) === names.length * 2 + 1, `batch: steps ${steps.join(',')}`);
  const t0 = performance.now();
  const run = spawnSync(python.py, [...python.flags, join(dir, 'make_all.py')], { cwd: dir, env: { ...process.env, MPLBACKEND: 'Agg' }, encoding: 'utf8', timeout: TIME_LIMIT_MS * 3 });
  const glyph = GLYPH_WARNING.exec(run.stderr ?? '');
  ok(run.status === 0 && !glyph, `batch: make_all.py exit ${run.status}: ${glyph?.[0] ?? run.stderr?.trim().split('\n').slice(-3).join(' | ')}`);
  const made = scripts.filter((p) => ['pdf', 'png'].every((x) => existsSync(join(dir, p.replace(/\.py$/, `.${x}`)))));
  ok(made.length === scripts.length, `batch: ${made.length} of ${scripts.length} scripts saved their PDF and PNG`);
  console.log(`  E4b batch: ${names.length} figures × Python and CSV at the thesis page, ${r.data.length} bytes, ${paths.length} files; make_all.py made ${made.length} PDFs and PNGs in ${((performance.now() - t0) / 1000).toFixed(1)} s, no glyph missing`);
}
