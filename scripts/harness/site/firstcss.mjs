// What every page of the static export makes a first visit load before anything is pressed: gzip -9 of the
// stylesheets and of the scripts its HTML names, and how much of the CSS is of stylesheets the page never uses
// (BL755; docs/hygiene/notes-first-load-css.md). `npm run build:export` first.
//
//   node scripts/harness/site/firstcss.mjs                 every page, largest CSS first, and the sums
//   node scripts/harness/site/firstcss.mjs --detail /hash/main     which stylesheets each file of a page holds
//   node scripts/harness/site/firstcss.mjs --json file     the numbers as JSON (to compare two builds)
//   node scripts/harness/site/firstcss.mjs --dir <out>     another copy of the export
//   node scripts/harness/site/firstcss.mjs --files file    the stylesheets in each built file, in order, as JSON (cssorder.mjs)
//   node scripts/harness/site/firstcss.mjs --shared        the stylesheets that more than one page imports
//
// (In Git Bash a route on the command line needs MSYS_NO_PATHCONV=1 in front.)
//
// How a rule finds its stylesheet: Turbopack writes a class of a CSS module as `<hash>_<name>`, one hash per file. A
// hash belongs to the file of styles/ whose class names it carries. A page's own stylesheets are those its imports
// reach (pages/<page> and _app, followed through components/ and lib/): at once ("own"), or only through an `import()`
// ("later": the page can use them, but not when it opens). Everything else is another tool's.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { exportedRoutes, OUT, ROOT } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
const dir = resolve(opt('--dir') ?? OUT);
const detail = opt('--detail');
const gz = (text) => (text.length ? gzipSync(text, { level: 9 }).length : 0);
const kb = (n) => (n / 1024).toFixed(1);
const posix = (p) => relative(ROOT, p).replace(/\\/g, '/');

if (!existsSync(join(dir, 'index.html'))) { console.error(`firstcss.mjs: ${dir} has no index.html: run \`npm run build:export\` first`); process.exit(1); }

// --- the imports ------------------------------------------------------------------------------------------------

const EXT = ['', '.tsx', '.ts', '.mjs', '.js', '/index.tsx', '/index.ts'];
const imports = new Map();
/** What a source file imports from the repo: [path, lazy]; `import type` loads nothing. */
function importsOf(file) {
  if (imports.has(file)) return imports.get(file);
  const out = [];
  imports.set(file, out);
  if (!/\.(tsx?|mjs|js)$/.test(file)) return out;
  const text = readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const add = (spec, lazy) => {
    if (!spec.startsWith('.')) return;
    const hit = EXT.map((e) => resolve(dirname(file), spec) + e).find((p) => existsSync(p) && /\.\w+$/.test(p));
    if (hit) out.push([hit, lazy]);
  };
  for (const m of text.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?!type\b)(?:[\w*{][^'";]*?\bfrom\s*)?['"]([^'"]+)['"]/g)) add(m[1], false);
  for (const m of text.matchAll(/(?<!typeof\s)\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) add(m[1], true);
  for (const m of text.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) add(m[1], true);
  return out;
}
/** Every file reached from `entries`; with `lazy`, through `import()` too. */
function reach(entries, lazy) {
  const seen = new Set(entries), todo = [...entries];
  while (todo.length) for (const [f, l] of importsOf(todo.pop())) if ((lazy || !l) && !seen.has(f)) { seen.add(f); todo.push(f); }
  return seen;
}

// --- the stylesheets --------------------------------------------------------------------------------------------

const styles = readdirSync(join(ROOT, 'styles')).filter((f) => f.endsWith('.module.css'));
const classesOf = new Map(styles.map((f) => {
  const text = readFileSync(join(ROOT, 'styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [f, new Set([...text.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]))];
}));
const HASHED = /\.(_?[\w-]{6})_([A-Za-z_][\w-]*)/g; // a hash that starts with a digit has a _ before it
const cssDir = join(dir, '_next/static/chunks');
const cssText = new Map(readdirSync(cssDir).filter((f) => f.endsWith('.css')).map((f) => [f, readFileSync(join(cssDir, f), 'utf8')]));
const namesOf = new Map();
for (const text of cssText.values()) for (const [, h, n] of text.matchAll(HASHED)) { if (!namesOf.has(h)) namesOf.set(h, new Set()); namesOf.get(h).add(n); }
const fileOfHash = new Map();
for (const [h, names] of namesOf) {
  let best = null;
  for (const [f, classes] of classesOf) {
    const both = [...names].filter((n) => classes.has(n)).length;
    const score = both / names.size - 0.001 * (classes.size - both);
    if (both === names.size && (!best || score > best.score)) best = { f, score };
  }
  if (best) fileOfHash.set(h, best.f);
}

/** A stylesheet cut at its top-level rules. */
function rules(text) {
  const out = [];
  let depth = 0, from = 0, quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '{') depth++;
    else if ((c === '}' && --depth === 0) || (c === ';' && depth === 0)) { out.push(text.slice(from, i + 1)); from = i + 1; }
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
/** [stylesheet, rules' text] of a built file, in order; a rule without a class of a module goes with the one before it. */
const partsOf = new Map([...cssText].map(([f, text]) => {
  const parts = [];
  for (const r of rules(text)) {
    const hash = [...r.matchAll(HASHED)].map((m) => m[1]).find((h) => fileOfHash.has(h)) ?? /@keyframes (_?[\w-]{6})_/.exec(r)?.[1];
    const of = fileOfHash.get(hash) ?? (parts.length ? parts[parts.length - 1][0] : '(global)');
    if (parts.length && parts[parts.length - 1][0] === of) parts[parts.length - 1][1] += r; else parts.push([of, r]);
  }
  return [f, parts];
}));

if (opt('--files')) { writeFileSync(opt('--files'), JSON.stringify(Object.fromEntries([...partsOf].map(([f, parts]) => [f, [...new Set(parts.map(([s]) => s))]])))); process.exit(0); }

// --- the pages --------------------------------------------------------------------------------------------------

const app = join(ROOT, 'pages/_app.tsx');
const rows = [];
const usedBy = new Map();
for (const route of exportedRoutes(dir)) {
  const at = route === '/' ? 'index' : route.slice(1);
  const html = readFileSync([`${at}.html`, `${at}/index.html`].map((p) => join(dir, p)).find(existsSync), 'utf8');
  const source = [`${at}.tsx`, `${at}.ts`, `${at}/index.tsx`].map((p) => join(ROOT, 'pages', p)).find(existsSync);
  if (!source) continue; // Next's own copy of the 404 page under another name
  const css = [...new Set([...html.matchAll(/<link rel="stylesheet" href="\/_next\/static\/chunks\/([^"]+\.css)"/g)].map((m) => m[1]))];
  const js = [...new Set([...html.matchAll(/["'](\/_next\/static\/[^"']+?\.js)["']/g)].map((m) => m[1]))];
  const now = new Set([...reach([source, app], false)].map((f) => posix(f)).filter((f) => f.endsWith('.css')).map((f) => f.slice(7)));
  const ever = new Set([...reach([source, app], true)].map((f) => posix(f)).filter((f) => f.endsWith('.css')).map((f) => f.slice(7)));
  for (const f of now) { if (!usedBy.has(f)) usedBy.set(f, []); usedBy.get(f).push(route); }
  const keep = (f, pred) => partsOf.get(f).filter(([of]) => of === '(global)' || pred(of)).map(([, t]) => t).join('');
  let all = 0, own = 0, can = 0, raw = 0;
  for (const f of css) { all += gz(cssText.get(f)); raw += cssText.get(f).length; own += gz(keep(f, (of) => now.has(of))); can += gz(keep(f, (of) => ever.has(of))); }
  const script = js.reduce((a, s) => a + gz(readFileSync(join(dir, s))), 0);
  rows.push({ route, files: css.length, css: all, raw, own, later: can - own, others: all - can, js: script });
  if (detail === route) {
    console.log(`${route}: ${css.length} stylesheets`);
    for (const f of css) {
      console.log(`  ${f}  ${kb(gz(cssText.get(f)))} kB gzip, ${kb(cssText.get(f).length)} kB`);
      for (const [of, t] of partsOf.get(f)) console.log(`    ${of === '(global)' || now.has(of) ? 'own   ' : ever.has(of) ? 'later ' : 'OTHER '} ${kb(t.length).padStart(6)} kB  ${of}`);
    }
  }
}
rows.sort((a, b) => b.css - a.css || a.route.localeCompare(b.route));

if (args.includes('--shared')) {
  const n = rows.length;
  for (const [f, by] of [...usedBy].sort((a, b) => b[1].length - a[1].length)) if (by.length > 1) console.log(`${String(by.length).padStart(4)} of ${n}  ${f}${by.length <= 6 ? `  (${by.join(', ')})` : ''}`);
} else if (!detail) {
  const lost = [...namesOf.keys()].filter((h) => !fileOfHash.has(h));
  console.log('gzip kB in the first load; "others" is CSS of stylesheets the page never uses, "later" of parts it loads on demand\n');
  console.log(`${'page'.padEnd(34)} files    CSS    own  later others |  script`);
  for (const r of rows) console.log(`${r.route.padEnd(34)} ${String(r.files).padStart(5)} ${[r.css, r.own, r.later, r.others].map((x) => kb(x).padStart(6)).join(' ')} | ${kb(r.js).padStart(7)}`);
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  console.log(`\n${rows.length} pages, mean ${kb(sum('css') / rows.length)} kB of CSS, ${kb(sum('others') / rows.length)} of others (${((100 * sum('others')) / sum('css')).toFixed(0)} %), ${kb(sum('js') / rows.length)} kB of script`);
  if (lost.length) console.log(`${lost.length} class hashes belong to no file of styles/: ${lost.join(' ')}`);
}
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify(rows, null, 1));
