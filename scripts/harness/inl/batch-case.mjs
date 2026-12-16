// Step E4b of docs/inl-dnl/milestones-7.md (D90): a batch of golden figures made by the Export tab's own jobs
// (components/Inl/export/files.ts) and runner (lib/inl/exportTab/batch.ts), unpacked into a folder, for check-py.mjs
// (runs make_all.py) and check-tex.mjs (compiles figures.tex). `lib(path)` loads a module compiled by the caller.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';

/** A figure title with every character LaTeX, Python or a file name treats specially. */
export const BATCH_TITLE = 'A − B · INL & "q" $x$ 50% #1 {x} ~ ^ \\ _ ± µ →';

const figureOf = (name, kind) => ({
  id: 'f1', name, kind, source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null,
  view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true,
});

/**
 * Runs the jobs of `names` (golden case names; one may repeat, giving a `_2` stem) in `formats` at `preset` and
 * unpacks the ZIP into `dir`. Returns the result, the ZIP's paths and the steps reported.
 */
export async function unpackedBatch(lib, { names, preset, formats, embedPoints, dir, layout = 'folders' }) {
  const G = lib('lib/inl/plot/goldenCases.js');
  const F = lib('components/Inl/export/files.js');
  const B = lib('lib/inl/exportTab/batch.js');
  const D = lib('lib/inl/exportTab/doc.js');
  const P = lib('lib/plotter/exportPresets.js');
  const L = lib('components/Inl/export/look.js');
  const doc = D.emptyDoc(P.presetSetup(preset));
  const files = { ...doc.files, formats, embedPoints, zip: layout };
  const figs = names.map((nm, i) => {
    const g = G.goldenCases().find((q) => q.name === nm);
    if (!g?.input) throw new Error(`no golden input ${nm}`);
    const own = g.input().input;
    return {
      figure: figureOf(nm, g.kind),
      title: i === 0 ? BATCH_TITLE : `${nm} (${i + 1})`,
      values: { session: 'check', source: 'A', chart: g.kind },
      size: { width: own.width, height: own.height },
      make: (theme, width, height) => L.withFrame(g.input(), { theme, width, height, pick: null, hover: null }),
    };
  });
  const jobs = F.fileJobs(figs, { look: doc.look, files });
  const steps = [];
  const run = B.runBatch({ figures: figs.map((f) => ({ values: f.values, title: f.title })), jobs, pattern: files.namePattern, layout, zipName: 'check_figures.zip', alwaysZip: true }, (p) => steps.push(p.step), { yieldNow: async () => {} });
  const r = await run.result;
  const un = unzipSync(r.data);
  rmSync(dir, { recursive: true, force: true });
  for (const [p, bytes] of Object.entries(un)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), bytes);
  }
  return { r, paths: Object.keys(un), steps, figs };
}
