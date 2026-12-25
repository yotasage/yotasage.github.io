#!/usr/bin/env node
// The Python playground's standalone site (docs/python/move.md, M4): copies from a static export built with
// NEXT_PUBLIC_PYTHON_STANDALONE=1 only what https://python.yotasage.com serves, writes its index.html (/ sends the
// visitor on to /python/main, keeping the query and hash) and robots.txt, and fails if anything the playground loads is
// missing.
//
//   NEXT_PUBLIC_PYTHON_STANDALONE=1 npm run build:export
//   node scripts/python-standalone.mjs [out] [out-python] [--with-harness]
//
// The engine harness page python/harness.html is a test page and is left out of the deployed site; --with-harness keeps
// it for the engine checks (scripts/harness/python/check.mjs), which serve out-python/ locally (docs/python/move.md PM5).
//
// Fails (exit 1) when the export was built without the switch, when a file or folder the playground needs is not in
// it, or when a copied page links to a root-relative path the standalone site does not have.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PYTHON_ORIGIN = 'https://python.yotasage.com';

/** What the standalone site keeps: folders whole, single files as named. */
export const KEEP_DIRS = ['python', 'pyodide', 'monaco', 'fonts', 'flags', '_next', 'pdfjs'];
export const KEEP_FILES = ['favicon.ico', 'licenses.html', '404.html', 'og/python.png', 'og/home.png'];

export const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Python playground · yotasage</title>
<link rel="canonical" href="${PYTHON_ORIGIN}/python/main">
<link rel="icon" href="/favicon.ico">
<script>location.replace('/python/main' + location.search + location.hash);</script>
<meta http-equiv="refresh" content="0; url=/python/main">
<style>html,body{background:#2b2b2b;color:#e5e5e5;font-family:system-ui,sans-serif}a{color:#60a5fa}</style>
</head>
<body>
<p>The Python playground is at <a href="/python/main">/python/main</a>.</p>
</body>
</html>
`;

export const ROBOTS_TXT = 'User-agent: *\nAllow: /\n';

function fail(message) {
  console.error(`python-standalone: ${message}`);
  process.exit(1);
}

function isInside(child, parent) {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[a-zA-Z]:/.test(rel));
}

/** The file a root-relative URL path names in `dir`, as GitHub Pages resolves it, or null. */
export function servedFile(dir, urlPath) {
  let p = urlPath.split(/[?#]/)[0];
  try {
    p = decodeURIComponent(p);
  } catch {
    return null;
  }
  const clean = p.replace(/^\/+/, '');
  const candidates = clean === '' || clean.endsWith('/')
    ? [join(dir, clean, 'index.html')]
    : [join(dir, clean), join(dir, `${clean}.html`), join(dir, clean, 'index.html')];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

function listHtml(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '_next' && entry.name !== 'pyodide' && entry.name !== 'monaco') out.push(...listHtml(full));
    } else if (entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

/** Root-relative URLs in a page's src, href and srcset attributes (not protocol-relative ones). */
export function rootRelativeRefs(html) {
  const refs = new Set();
  for (const m of html.matchAll(/\s(?:src|href)=(?:"([^"]*)"|'([^']*)')/g)) {
    const v = m[1] ?? m[2];
    if (v.startsWith('/') && !v.startsWith('//')) refs.add(v.replaceAll('&amp;', '&'));
  }
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) {
    for (const part of m[1].split(',')) {
      const v = part.trim().split(/\s+/)[0];
      if (v.startsWith('/') && !v.startsWith('//')) refs.add(v);
    }
  }
  return [...refs];
}

/** Every problem with a standalone site in `dest`; empty when it is complete. */
export function checkStandalone(dest, { originSource = join(root, 'lib', 'python', 'origin.ts') } = {}) {
  const problems = [];
  const mainHtml = join(dest, 'python', 'main.html');
  if (!existsSync(mainHtml)) return ['python/main.html is missing'];
  const main = readFileSync(mainHtml, 'utf8');
  if (!main.includes(`href="${PYTHON_ORIGIN}/python/main"`)) {
    problems.push(`python/main.html has no canonical link to ${PYTHON_ORIGIN}/python/main: build with NEXT_PUBLIC_PYTHON_STANDALONE=1`);
  }

  // The page at the old address forwards here: served here it would forward to itself, again and again.
  if (main.includes('data-testid="python-moved"')) {
    problems.push('python/main.html is not the playground but the page that says it has moved');
  }

  for (const file of listHtml(dest)) {
    const name = relative(dest, file).replaceAll('\\', '/');
    for (const ref of rootRelativeRefs(readFileSync(file, 'utf8'))) {
      if (!servedFile(dest, ref)) problems.push(`${name} links to ${ref}, which the standalone site does not have`);
    }
  }

  const swFile = join(dest, 'python', 'coi-sw.js');
  if (!existsSync(swFile)) {
    problems.push('python/coi-sw.js is missing');
  } else {
    const block = /const ALLOWED_PREFIXES = \[([\s\S]*?)\];/.exec(readFileSync(swFile, 'utf8'));
    if (!block) problems.push('python/coi-sw.js has no ALLOWED_PREFIXES list');
    for (const m of block ? block[1].matchAll(/'([^']+)'/g) : []) {
      const prefix = m[1];
      const target = join(dest, prefix.replace(/^\/+/, ''));
      const ok = prefix.endsWith('/') ? existsSync(target) && statSync(target).isDirectory() : existsSync(target);
      if (!ok) problems.push(`coi-sw.js serves ${prefix}, which the standalone site does not have`);
    }
  }

  if (existsSync(originSource)) {
    for (const m of readFileSync(originSource, 'utf8').matchAll(/=\s*'(\/[^']*)'/g)) {
      const path = m[1];
      const target = join(dest, path.replace(/^\/+/, ''));
      const ok = path.endsWith('/') ? existsSync(target) && statSync(target).isDirectory() : existsSync(target);
      if (!ok) problems.push(`lib/python/origin.ts names ${path}, which the standalone site does not have`);
    }
  } else {
    problems.push(`${originSource} is missing`);
  }

  for (const file of ['index.html', 'robots.txt', ...KEEP_FILES]) {
    if (!existsSync(join(dest, file))) problems.push(`${file} is missing`);
  }
  return problems;
}

/** The test page the deployed site leaves out (kept with --with-harness for the engine checks). */
export const HARNESS_PAGE = 'python/harness.html';

/** Copies the standalone site from the export in `src` to `dest` (replaced) and checks it. */
export function buildStandalone(src, dest, { withHarness = false } = {}) {
  const s = resolve(src);
  const d = resolve(dest);
  if (!existsSync(join(s, 'python', 'main.html'))) fail(`${s} is not a static export with python/main.html`);
  if (isInside(s, d) || isInside(d, s) || isInside(root, d)) fail(`refusing to write ${d} over ${s} or the repository`);

  const missing = [...KEEP_DIRS, ...KEEP_FILES].filter((p) => !existsSync(join(s, p)));
  if (missing.length > 0) fail(`the export has no ${missing.join(', ')}`);

  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  for (const dir of KEEP_DIRS) cpSync(join(s, dir), join(d, dir), { recursive: true });
  if (!withHarness) rmSync(join(d, HARNESS_PAGE), { force: true });
  for (const file of KEEP_FILES) {
    mkdirSync(dirname(join(d, file)), { recursive: true });
    cpSync(join(s, file), join(d, file));
  }
  writeFileSync(join(d, 'index.html'), INDEX_HTML);
  writeFileSync(join(d, 'robots.txt'), ROBOTS_TXT);
  return checkStandalone(d);
}

if (resolve(process.argv[1] || '').toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const args = process.argv.slice(2);
  const withHarness = args.includes('--with-harness');
  const [src = join(root, 'out'), dest = join(root, 'out-python')] = args.filter((a) => !a.startsWith('--'));
  const problems = buildStandalone(src, dest, { withHarness });
  if (problems.length > 0) {
    for (const p of problems) console.error(`  - ${p}`);
    fail(`${problems.length} problem(s) in ${resolve(dest)}`);
  }
  let files = 0;
  let bytes = 0;
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else {
        files += 1;
        bytes += statSync(full).size;
      }
    }
  };
  walk(resolve(dest));
  console.log(
    `python-standalone: ${resolve(dest)} is complete (${files} files, ${(bytes / 1048576).toFixed(1)} MB${withHarness ? ', with the engine harness page' : ''}).`,
  );
}
