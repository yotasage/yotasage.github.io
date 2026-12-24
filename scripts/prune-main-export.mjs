#!/usr/bin/env node
// Takes the Python playground's own files out of the main site's static export (BL507, docs/python/move.md PM6): only
// https://python.yotasage.com uses them, and it is built from this repository with NEXT_PUBLIC_PYTHON_STANDALONE=1.
//
//   node scripts/prune-main-export.mjs [out]
//
// Run after `next build` by scripts/build-export.mjs and by .github/workflows/nextjs.yml, so both give the same files.
// public/ keeps everything: `npm run dev` and the playground's own build need it.
//
// - Does nothing (exit 0) when NEXT_PUBLIC_PYTHON_STANDALONE is 1.
// - Removes nothing (exit 1) when the folder is not an export of the main site, when a page or script that stays asks
//   for one of the files, or when a path on the list leads out of the folder. The whole export is then as good as before,
//   only larger, so the deploy goes on (continue-on-error in nextjs.yml) while a local build:export fails.
// - Stays: python/main.html and python/harness.html (the page at the old address) and python/coi-sw.js, the old
//   service worker, which a returning visitor's browser asks for once more before that page unregisters it.
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAIN_SITE = 'https://yotasage.github.io';

/** Everything that is removed, by name: folders end in a slash. */
export const REMOVED = [
  'pyodide/',
  'python/rt/',
  'python/display-host.js',
  'python/interrupt.js',
  'python/pdf-worker.js',
  'python/python-worker.js',
  'python/storage-worker.js',
  'python/wheel-worker.js',
  'python/xterm.css',
];
/** What stays in python/. A file in neither list is left alone and named, so that a new one is noticed. */
export const KEPT_IN_PYTHON = ['main.html', 'harness.html', 'coi-sw.js'];

const isLink = (p) => lstatSync(p).isSymbolicLink(); // junctions too

/** Why `dir` is not a finished export of the main site, or null when it is one. */
export function notMainExport(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return 'there is no such folder';
  if (existsSync(join(dir, 'package.json')) || existsSync(join(dir, '.git'))) return 'it is a source folder';
  for (const p of ['index.html', '404.html', 'licenses.html', '_next/static', 'python/main.html', 'python/harness.html']) {
    if (!existsSync(join(dir, p))) return `it has no ${p}`;
  }
  if (!readFileSync(join(dir, 'index.html'), 'utf8').includes(`rel="canonical" href="${MAIN_SITE}/"`)) return `its home page is not that of ${MAIN_SITE}`;
  for (const page of ['python/main', 'python/harness']) {
    const html = readFileSync(join(dir, `${page}.html`), 'utf8');
    if (!html.includes('data-testid="python-moved"')) return `its /${page} is not the page that forwards to the playground's new address`;
  }
  return null;
}

/** The files in `dir` that stay and ask for a removed one: a quoted root-relative address in a page, script or style. */
export function askedFor(dir) {
  const names = REMOVED.map((p) => p.replace(/[.]/g, '\\.')).join('|');
  const re = new RegExp(`["'\`(}=]/(?:${names})`);
  const gone = new Set(REMOVED.map((p) => p.replace(/\/$/, '')));
  // Third-party bundles that name nothing of ours, and the old service worker, whose list of allowed paths names /pyodide/.
  const skip = new Set(['monaco', 'pdfjs', 'pdf-wasm', 'ocr', '3d', 'h5wasm', 'qr', 'fonts', 'flags', 'og', 'samples', 'python/coi-sw.js']);
  const found = [];
  const walk = (at) => {
    for (const e of readdirSync(join(dir, at), { withFileTypes: true })) {
      const rel = at ? `${at}/${e.name}` : e.name;
      if (gone.has(rel) || skip.has(rel) || e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(rel);
      else if (/\.(html|js|mjs|css|json)$/.test(e.name)) {
        const hit = re.exec(readFileSync(join(dir, rel), 'utf8'));
        if (hit) found.push(`${rel} asks for ${hit[0].slice(1)}`);
      }
    }
  };
  walk('');
  return found;
}

function measure(path) {
  const st = lstatSync(path);
  if (!st.isDirectory()) return { files: 1, bytes: st.size };
  const sum = { files: 0, bytes: 0 };
  for (const e of readdirSync(path)) {
    const m = measure(join(path, e));
    sum.files += m.files;
    sum.bytes += m.bytes;
  }
  return sum;
}

/** Removes the listed paths from the export in `dir`; returns the reasons it did not, or the paths it removed. */
export function pruneMainExport(dir) {
  const out = resolve(dir);
  const reason = notMainExport(out);
  if (reason) return { problems: [`${out} is not an export of the main site: ${reason}`], removed: [] };

  // Every path is resolved and looked at before the first one is removed.
  const real = realpathSync(out);
  const problems = [];
  const todo = [];
  for (const rel of REMOVED) {
    const path = resolve(out, rel);
    if (!existsSync(path)) continue; // gone already: a second run
    const wanted = join(real, ...rel.split('/').filter(Boolean));
    if (!path.startsWith(out + sep) || isLink(path) || realpathSync(path) !== wanted) problems.push(`${path} leads out of ${out}`);
    else if (statSync(path).isDirectory() !== rel.endsWith('/')) problems.push(`${path} is not the ${rel.endsWith('/') ? 'folder' : 'file'} it should be`);
    else todo.push({ rel, path });
  }
  problems.push(...askedFor(out));
  if (problems.length > 0) return { problems, removed: [] };

  const removed = [];
  for (const { rel, path } of todo) {
    const size = measure(path);
    rmSync(path, { recursive: true, force: true });
    removed.push({ rel, path, ...size });
  }
  return { problems, removed };
}

if (resolve(process.argv[1] || '').toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  if (process.env.NEXT_PUBLIC_PYTHON_STANDALONE === '1') {
    console.log("prune-main-export: the playground's own build (NEXT_PUBLIC_PYTHON_STANDALONE=1) keeps its files; nothing removed.");
    process.exit(0);
  }
  const out = resolve(process.argv[2] || join(fileURLToPath(new URL('..', import.meta.url)), 'out'));
  const { problems, removed } = pruneMainExport(out);
  if (problems.length > 0) {
    console.error('prune-main-export: nothing removed, because');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  const mb = (b) => (b / 1048576).toFixed(2);
  for (const r of removed) console.log(`  removed ${relative(out, r.path).split(sep).join('/')} (${r.files} ${r.files === 1 ? 'file' : 'files'}, ${mb(r.bytes)} MB)`);
  const known = new Set(KEPT_IN_PYTHON);
  const other = readdirSync(join(out, 'python')).filter((n) => !known.has(n));
  if (other.length > 0) console.log(`  python/ also holds ${other.join(', ')}: left alone; name them in this script if only the playground uses them.`);
  const sum = (k) => removed.reduce((a, r) => a + r[k], 0);
  console.log(`prune-main-export: removed ${sum('files')} of the Python playground's files (${mb(sum('bytes'))} MB) from ${out}.`);
}
