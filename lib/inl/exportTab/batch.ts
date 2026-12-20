/**
 * E4b (D90, D92): the Export tab's runner for files. The provider (components/Inl/export/files.ts) gives a list of
 * jobs, each one figure in one format making its file and the files beside it (a script's data, a TikZ file's .dat
 * tables); the runner names them (names.ts: the pattern per figure, one unique stem per figure in the set, a folder
 * per format or flat), runs the jobs one at a time and yields to the page between them, so a batch of 64 figures in
 * seven formats never holds the page, and reports each step with its progress in files and bytes and the time left
 * from the rate so far. A cancel drops everything: the result is null and nothing half-made is given out.
 *
 * The last step makes the ZIP (fflate's streaming `Zip`, loaded with `await import`, PNG, JPG and PDF stored, text
 * deflated, a yield between files) with `figures.tex` (a LaTeX document with every TikZ figure in a `figure` with its
 * name as caption) and `make_all.py` (runs every matplotlib script) when those formats are in it; or, with `combine`,
 * one file made of every job's files (One PDF); or, with a single file and no `alwaysZip`, that file as it is.
 *
 * Part of the shell (D95): imports only its own files, the plotter's escapes and fflate.
 */
import { pyStr, texText } from '../../plotter/escape';
import type { FormatId, ZipLayout } from './doc';
import { fileStem, zipPath, type NameValues } from './names';

/** A file a job makes: its name (no folder) and contents. */
export interface BatchFile {
  name: string;
  data: Uint8Array | string;
}

/** One figure in one format. */
export interface BatchJob {
  /** The figure's index in `BatchPlan.figures`. */
  figure: number;
  format: FormatId;
  /** The status line's words for this step (the page's, e.g. "PDF 3 of 12: A − B · DNL"). */
  label?: string;
  /** Its share of the work for the time left (default 1; a large CSV or Sweep more). */
  weight?: number;
  /** Makes the files with the figure's unique stem. */
  run(stem: string): Promise<BatchFile[]>;
}

export interface BatchFigure {
  /** The name tokens' values (names.ts). */
  values: NameValues;
  /** Its name: the caption in figures.tex. */
  title: string;
}

/** A file made: where it goes in the ZIP and its bytes. */
export interface BatchOut {
  path: string;
  name: string;
  format: FormatId | null;
  figure: number | null;
  data: Uint8Array;
}

export interface BatchPlan {
  figures: readonly BatchFigure[];
  jobs: readonly BatchJob[];
  /** names.ts pattern. */
  pattern: string;
  layout: ZipLayout;
  /** The ZIP's name (names.ts `zipName`). */
  zipName: string;
  /** A ZIP even when the jobs make one file. */
  alwaysZip?: boolean;
  /** E5c: figures.tex and make_all.py with TikZ and Python files (default true; Save of one figure leaves them out). */
  extras?: boolean;
  /** In place of the ZIP: one file of every job's files (One PDF), `step` awaited between its parts. */
  combine?: (files: readonly BatchOut[], step: () => Promise<void>) => Promise<{ name: string; data: Uint8Array }>;
}

export interface BatchResult {
  /** The files the jobs made (and figures.tex and make_all.py), in order. */
  files: BatchOut[];
  /** What to save: the ZIP, the combined file or the one file. */
  name: string;
  data: Uint8Array;
  kind: 'zip' | 'combined' | 'single';
}

export interface BatchProgress {
  /** Steps done (0 … steps); the job steps, then the last (ZIP or combine). */
  step: number;
  steps: number;
  /** The step running now (null when done). */
  label: string | null;
  job: BatchJob | null;
  /** Files and bytes made so far. */
  files: number;
  bytes: number;
  elapsedMs: number;
  /** From the rate so far (null before the first step is done). */
  leftMs: number | null;
  done: boolean;
}

export interface BatchRun {
  /** The result, or null when cancelled. Rejects when a job fails. */
  result: Promise<BatchResult | null>;
  cancel(): void;
  readonly cancelled: boolean;
}

export interface BatchOptions {
  now?: () => number;
  /** Awaited between steps (default: a macrotask, `scheduler.yield` where there is one). */
  yieldNow?: () => Promise<void>;
}

const enc = new TextEncoder();
const bytesOf = (d: Uint8Array | string): Uint8Array => (typeof d === 'string' ? enc.encode(d) : d);

/** One step to the page's event loop. */
export function yieldToPage(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((r) => setTimeout(r, 0));
}

/** A stem as the Python and TikZ writers make it (ASCII letters, digits, `.`, `_`, `-`). */
const asciiStem = (s: string): string => s.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+/, '') || 'inl_figure';

/**
 * The unique stem of each figure: its pattern's name, `_2`, `_3`, … when taken: in any case, and also in the ASCII
 * form the Python and TikZ writers give their files (`A−B` and `A+B` are both `A_B` there), so a script never reads
 * another figure's data file.
 */
export function batchStems(figures: readonly BatchFigure[], pattern: string): string[] {
  const used = new Set<string>();
  const asciis: string[] = [];
  const taken = (s: string): boolean => {
    const a = asciiStem(s).toLowerCase();
    return used.has(s.toLowerCase()) || used.has(`\u0000${a}`) || asciis.some((t) => derivedOf(t, a) || derivedOf(a, t));
  };
  return figures.map((f) => {
    const base = fileStem(pattern, f.values);
    let s = base;
    for (let k = 2; taken(s); k++) s = `${base}_${k}`;
    used.add(s.toLowerCase());
    used.add(`\u0000${asciiStem(s).toLowerCase()}`);
    asciis.push(asciiStem(s).toLowerCase());
    return s;
  });
}

/**
 * K18b (BL497): true when `b` is a name the writers derive from the stem `a` (lower-case ASCII forms): the Python
 * script's `<a>_matplotlib` (its PDF and PNG) and `<a>_matplotlib_data` (its CSV) or a TikZ table `<a>_<id>` (`s0`, `s1`, …). Such a stem is
 * renamed `_2` before the jobs run, so the scripts inside use the unique name (a file renamed at its path only would
 * leave the script reading the other figure's data).
 */
function derivedOf(a: string, b: string): boolean {
  if (!b.startsWith(`${a}_`)) return false;
  const rest = b.slice(a.length + 1);
  return rest === 'matplotlib' || rest === 'matplotlib_data' || /^s\d+$/.test(rest);
}

/** The steps a plan takes: each job, then the ZIP or the combined file. */
export const batchSteps = (plan: Pick<BatchPlan, 'jobs'>): number => plan.jobs.length + 1;

/** `figures.tex`: every TikZ figure of the batch (`path` from the ZIP's root) in a `figure` with its name. */
export function figuresTex(entries: ReadonlyArray<{ path: string; title: string }>, layout: ZipLayout): string {
  const lines = [
    '% The TikZ figures of this batch in one LaTeX document, made by the INL & DNL analyser',
    '% (https://yotasage.github.io/inl-dnl/main). Compile it in this folder with pdflatex figures.tex; each figure keeps',
    "% its own size, made smaller only where it is wider than the text or taller than the page.",
    '\\documentclass{article}',
    '\\usepackage[a4paper,margin=20mm]{geometry}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage{lmodern}',
    '\\usepackage{standalone}',
    '\\usepackage{adjustbox}',
    '\\usepackage{pgfplots}',
    '\\pgfplotsset{compat=1.18}',
    ...(layout === 'folders' ? ['% The .dat tables are beside their figures.', '\\pgfplotsset{table/search path={.,tikz}}'] : []),
    '\\begin{document}',
  ];
  for (const e of entries) {
    const file = e.path.replace(/\.tex$/i, '');
    lines.push(
      '\\begin{figure}[p]',
      '  \\centering',
      `  \\adjustbox{max width=\\linewidth,max totalheight=0.85\\textheight}{\\includestandalone[mode=tex]{${file}}}`,
      `  \\caption{${texText(e.title)}}`,
      '\\end{figure}',
      '\\clearpage'
    );
  }
  lines.push('\\end{document}', '');
  return lines.join('\n');
}

/** `make_all.py`: runs every script (`paths` from the ZIP's root), each in its own Python, and says which failed. */
export function makeAllPy(paths: readonly string[]): string {
  return [
    '"""Runs every matplotlib script of this batch, made by the INL & DNL analyser',
    '(https://yotasage.github.io/inl-dnl/main). Each script saves its PDF and PNG beside itself.',
    'Needs Python 3 with numpy and matplotlib: python make_all.py"""',
    'import os',
    'import subprocess',
    'import sys',
    '',
    'HERE = os.path.dirname(os.path.abspath(__file__))',
    'SCRIPTS = [',
    ...paths.map((p) => `    ${pyStr(p)},`),
    ']',
    '# The flags this Python was started with that change where packages are found.',
    'FLAGS = [f for f, on in (("-E", sys.flags.ignore_environment), ("-s", sys.flags.no_user_site), ("-P", getattr(sys.flags, "safe_path", False))) if on]',
    'failed = []',
    'for i, rel in enumerate(SCRIPTS, 1):',
    '    print(f"{i}/{len(SCRIPTS)} {rel}", flush=True)',
    '    r = subprocess.run([sys.executable, *FLAGS, os.path.join(HERE, *rel.split("/"))], cwd=HERE)',
    '    if r.returncode != 0:',
    '        failed.append(rel)',
    'if failed:',
    '    print("failed: " + ", ".join(failed), file=sys.stderr)',
    '    sys.exit(1)',
    'print(f"made {len(SCRIPTS)} figures")',
    '',
  ].join('\n');
}

class Cancelled extends Error {}

/** Runs `plan`; `onProgress` before each step and once when done. */
export function runBatch(plan: BatchPlan, onProgress?: (p: BatchProgress) => void, o: BatchOptions = {}): BatchRun {
  const now = o.now ?? (() => performance.now());
  const pause = o.yieldNow ?? yieldToPage;
  let cancelled = false;
  const steps = batchSteps(plan);
  const weights = plan.jobs.map((j) => (Number.isFinite(j.weight) && (j.weight as number) > 0 ? (j.weight as number) : 1));
  // The last step counts as one job's average.
  const total = weights.reduce((a, b) => a + b, 0) + (plan.jobs.length ? weights.reduce((a, b) => a + b, 0) / plan.jobs.length : 1);
  const t0 = now();
  const out: BatchOut[] = [];
  let bytes = 0;
  let doneWeight = 0;

  const report = (step: number, job: BatchJob | null, label: string | null, done = false): void => {
    if (!onProgress) return;
    const elapsedMs = now() - t0;
    const leftMs = done ? 0 : doneWeight > 0 ? (elapsedMs * (total - doneWeight)) / doneWeight : null;
    onProgress({ step, steps, label, job, files: out.length, bytes, elapsedMs, leftMs, done });
  };
  const check = (): void => {
    if (cancelled) throw new Cancelled();
  };
  const used = new Set<string>();
  const place = (path: string): string => {
    let p = path;
    const dot = path.lastIndexOf('.');
    const [base, ext] = dot > path.lastIndexOf('/') ? [path.slice(0, dot), path.slice(dot)] : [path, ''];
    for (let k = 2; used.has(p.toLowerCase()); k++) p = `${base}_${k}${ext}`;
    used.add(p.toLowerCase());
    return p;
  };
  const add = (name: string, data: Uint8Array, format: FormatId | null, figure: number | null, path: string): void => {
    out.push({ path: place(path), name, format, figure, data });
    bytes += data.length;
  };

  const work = async (): Promise<BatchResult | null> => {
    const stems = batchStems(plan.figures, plan.pattern);
    for (let i = 0; i < plan.jobs.length; i++) {
      check();
      const job = plan.jobs[i];
      report(i, job, job.label ?? null);
      check();
      const files = await job.run(stems[job.figure] ?? 'figure');
      check();
      for (const f of files) add(f.name, bytesOf(f.data), job.format, job.figure, zipPath(plan.layout, job.format, f.name));
      doneWeight += weights[i];
      await pause();
    }
    check();
    report(plan.jobs.length, null, null);
    if (plan.combine) {
      const one = await plan.combine(out, async () => {
        await pause();
        check();
      });
      check();
      const result: BatchResult = { files: out, name: one.name, data: one.data, kind: 'combined' };
      doneWeight = total;
      report(steps, null, null, true);
      return result;
    }
    const tex = out.filter((f) => f.format === 'tikz' && /\.tex$/i.test(f.name));
    const py = out.filter((f) => f.format === 'python' && /\.py$/i.test(f.name));
    const extras = plan.extras ?? true;
    if (extras && tex.length) add('figures.tex', enc.encode(figuresTex(tex.map((f) => ({ path: f.path, title: plan.figures[f.figure ?? 0]?.title ?? f.name })), plan.layout)), null, null, 'figures.tex');
    if (extras && py.length) add('make_all.py', enc.encode(makeAllPy(py.map((f) => f.path))), null, null, 'make_all.py');
    if (out.length === 1 && !plan.alwaysZip) {
      report(steps, null, null, true);
      return { files: out, name: out[0].name, data: out[0].data, kind: 'single' };
    }
    const data = await zipFiles(out, pause, check);
    check();
    report(steps, null, null, true);
    return { files: out, name: plan.zipName, data, kind: 'zip' };
  };

  const result = work().catch((e: unknown) => {
    if (e instanceof Cancelled) return null;
    throw e;
  });
  return {
    result: result.then((r) => (cancelled ? null : r)),
    cancel() {
      cancelled = true;
    },
    get cancelled() {
      return cancelled;
    },
  };
}

/** The files as a ZIP: PNG, JPG and PDF stored (already compressed), the rest deflated; a yield every ~30 ms. */
async function zipFiles(files: readonly BatchOut[], pause: () => Promise<void>, check: () => void): Promise<Uint8Array> {
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate');
  const chunks: Uint8Array[] = [];
  let failed: Error | null = null;
  let ended = false;
  const zip = new Zip((err, chunk, final) => {
    if (err) failed = err;
    else chunks.push(chunk);
    if (final) ended = true;
  });
  let last = performance.now();
  for (const f of files) {
    const entry = /\.(png|jpe?g|pdf|zip)$/i.test(f.path) ? new ZipPassThrough(f.path) : new ZipDeflate(f.path, { level: 6 });
    zip.add(entry);
    entry.push(f.data, true);
    if (failed) throw failed;
    if (performance.now() - last > 30) {
      await pause();
      check();
      last = performance.now();
    }
  }
  zip.end();
  if (failed) throw failed;
  if (!ended) throw new Error('ZIP not finished');
  let n = 0;
  for (const c of chunks) n += c.length;
  const all = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}
