// Step E4b of docs/inl-dnl/milestones-7.md (D90, D92): the shell's runner. A batch of 12 figures × 7 formats gives
// the names and folders names.ts says, with figures.tex and make_all.py, counts its steps with the files, bytes and
// time left; a cancel at step 5 gives nothing; flat ZIPs, One PDF's combine and a single file.
import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { batchStems, batchSteps, figuresTex, makeAllPy, runBatch, type BatchFigure, type BatchJob, type BatchPlan, type BatchProgress } from './batch';
import { FORMAT_IDS, type FormatId } from './doc';

const EXT: Record<FormatId, string> = { pdf: 'pdf', svg: 'svg', png: 'png', jpg: 'jpg', python: 'py', tikz: 'tex', csv: 'csv' };
const CHARTS = ['inl', 'dnl', 'transfer', 'hist'];

function plan(n: number, o: Partial<BatchPlan> = {}, ran: string[] = []): BatchPlan {
  const figures: BatchFigure[] = Array.from({ length: n }, (_, i) => ({
    // Figures 1 and 5 have the same name: the second is `_2`.
    values: { session: 'Run 7', source: i === 4 ? 'A' : `S${i % 3}`, chart: CHARTS[i === 4 ? 0 : i % 4] },
    title: `Figure ${i + 1}: A − B · INL & "q"`,
  }));
  const jobs: BatchJob[] = [];
  figures.forEach((_, i) => {
    for (const format of FORMAT_IDS) {
      jobs.push({
        figure: i,
        format,
        label: `${format} ${i + 1} of ${n}`,
        run: async (stem) => {
          ran.push(`${format}:${stem}`);
          const main = { name: `${format === 'python' ? `${stem}_matplotlib` : stem}.${EXT[format]}`, data: `${format} of ${stem}` };
          if (format === 'python') return [main, { name: `${stem}_matplotlib_data.csv`, data: 'x,y\n1,2\n' }];
          if (format === 'tikz' && i === 0) return [main, { name: `${stem}_s0.dat`, data: 'x y\n1 2\n' }];
          return [main];
        },
      });
    }
  });
  figures[0] = { ...figures[0], values: { ...figures[0].values, source: 'A', chart: 'inl' } };
  return { figures, jobs, pattern: '{session}_{source}_{chart}', layout: 'folders', zipName: 'Run_7_figures.zip', ...o };
}

/** A clock that moves 10 ms per reading. */
const clock = () => {
  let t = 0;
  return () => (t += 10);
};

test('12 figures × 7 formats: names, folders, figures.tex, make_all.py and 85 steps', async () => {
  const p = plan(12);
  assert.equal(p.jobs.length, 84);
  assert.equal(batchSteps(p), 85);
  const seen: BatchProgress[] = [];
  const r = (await runBatch(p, (q) => seen.push(q), { now: clock(), yieldNow: async () => {} }).result)!;
  assert.equal(r.kind, 'zip');
  assert.equal(r.name, 'Run_7_figures.zip');
  // One report before each job, one before the ZIP, one when done.
  assert.deepEqual(seen.map((q) => q.step), [...Array.from({ length: 85 }, (_, i) => i), 85]);
  assert.ok(seen.every((q) => q.steps === 85));
  assert.equal(seen[3].label, 'jpg 1 of 12');
  assert.equal(seen[0].leftMs, null);
  assert.ok(seen[42].leftMs! > 0 && seen[42].files === 42 + 6 * 1 + 1, `left ${seen[42].leftMs}, files ${seen[42].files}`);
  assert.equal(seen.at(-1)!.done, true);
  assert.equal(seen.at(-1)!.leftMs, 0);
  const zip = unzipSync(r.data);
  const paths = Object.keys(zip).sort();
  // 84 main files, 12 script data files, one .dat, figures.tex and make_all.py.
  assert.equal(paths.length, 84 + 12 + 1 + 2);
  assert.equal(seen.at(-1)!.files, paths.length);
  assert.ok(paths.includes('pdf/Run_7_A_inl.pdf') && paths.includes('pdf/Run_7_A_inl_2.pdf'), paths.slice(0, 12).join());
  assert.ok(paths.includes('python/Run_7_A_inl_2_matplotlib.py') && paths.includes('python/Run_7_A_inl_2_matplotlib_data.csv'));
  assert.ok(paths.includes('tikz/Run_7_A_inl.tex') && paths.includes('tikz/Run_7_A_inl_s0.dat'));
  for (const f of FORMAT_IDS) assert.equal(paths.filter((q) => q.startsWith(`${({ python: 'python', tikz: 'tikz' } as Record<string, string>)[f] ?? f}/`) && q.endsWith(`.${EXT[f]}`)).length, 12, f);
  assert.equal(new TextDecoder().decode(zip['svg/Run_7_S1_dnl.svg']), 'svg of Run_7_S1_dnl');
  const tex = new TextDecoder().decode(zip['figures.tex']);
  assert.equal(tex.match(/\\includestandalone\[mode=tex\]\{tikz\/[^}]+\}/g)!.length, 12);
  assert.match(tex, /\\caption\{Figure 1: A .* INL \\& /);
  assert.ok(tex.includes('table/search path={.,tikz}'));
  const py = new TextDecoder().decode(zip['make_all.py']);
  assert.equal(py.match(/^ {4}"python\/[^"]+_matplotlib\.py",$/gm)!.length, 12);
  assert.ok(r.files.every((f) => f.data.length > 0));
});

test('a cancel at step 5 gives nothing and runs no further job', async () => {
  const ran: string[] = [];
  const run = runBatch(plan(12, {}, ran), (q) => {
    if (q.step === 5) run.cancel();
  }, { yieldNow: async () => {} });
  assert.equal(await run.result, null);
  assert.equal(run.cancelled, true);
  assert.equal(ran.length, 5);
  // Cancelled in the last step (the ZIP's) too.
  const late = runBatch(plan(2), (q) => {
    if (q.step === 14 && !q.done) late.cancel();
  }, { yieldNow: async () => {} });
  assert.equal(await late.result, null);
});

test('flat, One PDF combine and one file alone', async () => {
  const flat = (await runBatch(plan(3, { layout: 'flat' }), undefined, { yieldNow: async () => {} }).result)!;
  const paths = Object.keys(unzipSync(flat.data));
  assert.ok(paths.every((q) => !q.includes('/')), paths.join());
  assert.ok(paths.includes('Run_7_A_inl.pdf') && paths.includes('Run_7_A_inl_matplotlib.py') && paths.includes('Run_7_A_inl.csv'));
  assert.ok(!new TextDecoder().decode(unzipSync(flat.data)['figures.tex']).includes('search path'));

  const p = plan(3);
  const book = (await runBatch({ ...p, jobs: p.jobs.filter((j) => j.format === 'pdf'), combine: async (files, step) => {
    await step();
    return { name: 'Run_7_figures.pdf', data: new Uint8Array(files.length) };
  } }, undefined, { yieldNow: async () => {} }).result)!;
  assert.deepEqual([book.kind, book.name, book.data.length, book.files.length], ['combined', 'Run_7_figures.pdf', 3, 3]);

  const one = (await runBatch({ ...p, figures: p.figures.slice(0, 1), jobs: p.jobs.slice(0, 1) }, undefined, { yieldNow: async () => {} }).result)!;
  assert.deepEqual([one.kind, one.name, new TextDecoder().decode(one.data)], ['single', 'Run_7_A_inl.pdf', 'pdf of Run_7_A_inl']);
});

test('figures.tex escapes the captions; make_all.py lists the scripts as Python strings', () => {
  const tex = figuresTex([{ path: 'tikz/a.tex', title: '50% #1 {x} $y$ \\ _' }], 'flat');
  const cap = tex.split('\n').find((l) => l.includes('\\caption'))!;
  assert.ok(!/[^\\][%#$_]/.test(cap.replace(/\\caption\{|\}$/g, '').replace(/\\[a-z]+\{\}/gi, '')), cap);
  assert.ok(tex.includes('\\includestandalone[mode=tex]{tikz/a}'));
  const py = makeAllPy(['python/a "b".py']);
  assert.ok(py.includes('    "python/a \\"b\\".py",'));
});

test('stems are unique in any case and in the ASCII form of the code files', () => {
  const fig = (source: string): BatchFigure => ({ values: { source }, title: source });
  // K18 writes the minus sign as `-` (names.ts), so A − B no longer meets A + B's ASCII form `A_B`; a − b still meets A − B.
  assert.deepEqual(batchStems([fig('A−B'), fig('A+B'), fig('a−b'), fig('C')], '{source}'), ['A-B', 'A+B', 'a-b_2', 'C']);
  assert.deepEqual(batchStems([fig('A×B'), fig('A+B')], '{source}'), ['A×B', 'A+B_2']);
});

test('K18b (BL497): a stem that is another\'s derived name (its script\'s `_matplotlib` files, its TikZ tables) is renamed before the jobs', () => {
  const fig = (source: string): BatchFigure => ({ values: { source }, title: source });
  assert.deepEqual(batchStems([fig('a'), fig('a_matplotlib'), fig('A_s3'), fig('b_matplotlib_data'), fig('b'), fig('a_smooth')], '{source}'), ['a', 'a_matplotlib_2', 'A_s3_2', 'b_matplotlib_data', 'b_2', 'a_smooth']);
});
