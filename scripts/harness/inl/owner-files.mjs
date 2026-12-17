// The owner's logs for the INL harness (BL511), one rule for check.mjs, check-core.mjs, check-a3.mjs, ui.mjs and
// bench.mjs: `--dir <folder>` (default E:\OneDrive - NTNU\MEAS), `--a <names>` and `--b <names>` (default A0.CSV and
// B0.CSV; npm run a3: A3.CSV and B3.CSV). A comma-separated list (`--a A0.CSV,A1.CSV`) joins several files into the
// log, as the page joins them; a name may also be an absolute path. Exactly these files are read, by exact path: the
// folder is never listed, so later logs beside them (A1–A3, B1–B3 in the owner's folder) are never read. The analysis
// names its logs by the files' stems (A0 → A), and the harness's checks look for logs A and B. `--files` prints the
// files a run would read and stops.
import { existsSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';

export const OWNER_DIR = 'E:\\OneDrive - NTNU\\MEAS';

/** The value after `name` in `args`, else null. */
const opt = (args, name) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
};

/**
 * The owner's files from the command line. `dir` overrides `--dir` (check-a3's `--a3-dir`); `a` and `b` are the
 * default names. Returns `{ dir, a, b, all, defaults, missing }`, each file `{ name, path }`.
 */
export function ownerFiles(args, { a = 'A0.CSV', b = 'B0.CSV', dir = null } = {}) {
  const folder = dir ?? opt(args, '--dir') ?? OWNER_DIR;
  const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean).map((n) => ({ name: basename(n), path: resolve(folder, n) }));
  const A = list(opt(args, '--a') ?? a);
  const B = list(opt(args, '--b') ?? b);
  const all = [...A, ...B];
  const defaults = A.length === 1 && B.length === 1 && A[0].path === resolve(folder, a) && B[0].path === resolve(folder, b);
  return { dir: folder, a: A, b: B, all, defaults, missing: all.filter((f) => !existsSync(f.path)) };
}

/** Prints the files a run reads (with their sizes), or which of them are missing; `--files` stops the run there. */
export function printOwnerFiles(o, args, prefix = '') {
  const size = (f) => (existsSync(f.path) ? `${(statSync(f.path).size / 1e6).toFixed(1)} MB` : 'missing');
  console.log(`${prefix}the owner's logs, by exact path (no other file of ${o.dir} is read):`);
  for (const [log, files] of [['A', o.a], ['B', o.b]]) console.log(`${prefix}  ${log}: ${files.map((f) => `${f.path} (${size(f)})`).join(' + ')}`);
  if (o.missing.length) console.log(`${prefix}  not found: ${o.missing.map((f) => f.name).join(', ')}; the owner's checks are skipped`);
  if (args.includes('--files')) process.exit(0);
}
