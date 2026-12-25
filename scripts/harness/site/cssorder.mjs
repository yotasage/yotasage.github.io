// Two builds of the site side by side, by reading: which CSS rules win on another ground than before? Two classes of
// two stylesheets on one element, of equal weight and setting the same property, are settled by the order in which the
// sheets load, and the bundler changes that order whenever it packs the sheets anew (BL755,
// docs/hygiene/notes-first-load-css.md). stylediff.mjs compares what it can open; this names the pairs in the source, in
// dialogs and panels too, whose winner is not the same any more.
//
//   npm run build:export; copy out/ to <before>; make the change; npm run build:export
//   node scripts/harness/site/cssorder.mjs --before <before> [--after <out>] [--source <checkout of the old build>] [--tags]
//
// `--source` only when a stylesheet was moved or renamed in between. `--tags` also lists rules for a bare tag in both
// sheets (`.right aside` and `.panel > aside`): most of those are never on the same element, so they are for reading.
// The exit code is 1 when a pair of classes has a new winner.
//
// How it knows the order: a page has the files of its own sheets, then those of the lazy part that was opened, each
// file with everything the bundler put in it. Every lazy part of a tool is tried after its page, alone, and all of them
// one after the other in both directions. What it cannot see: a class name put together from pieces.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUT, ROOT } from './serve.mjs';

const postcss = createRequire(createRequire(join(ROOT, 'package.json')).resolve('next/package.json'))('postcss'); // next's own copy
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const before = option('--before'), after = resolve(option('--after') ?? OUT), SRC = resolve(option('--source') ?? ROOT);
if (!before) { console.error('cssorder.mjs: --before <a copy of the other build\'s out/> is missing'); process.exit(1); }
const posix = (root, p) => relative(root, p).replace(/\\/g, '/');

// --- which sheets every page and every lazy part imports, in order ---------------------------------------------------

function groupsOf(root) {
  const EXT = ['', '.tsx', '.ts', '.mjs', '.js', '/index.tsx', '/index.ts'];
  const memo = new Map();
  const importsOf = (file) => {
    if (memo.has(file)) return memo.get(file);
    const out = [];
    memo.set(file, out);
    const add = (spec, lazy) => {
      if (!spec.startsWith('.')) return;
      const hit = EXT.map((e) => resolve(dirname(file), spec) + e).find((p) => /\.\w+$/.test(p) && existsSync(p));
      if (hit) out.push([hit, lazy]);
    };
    if (file.endsWith('.css')) for (const m of readFileSync(file, 'utf8').matchAll(/composes:[^;]*?from\s+['"]([^'"]+)['"]/g)) add(m[1], false);
    if (!/\.(tsx?|mjs|js)$/.test(file)) return out;
    const text = readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?!type\b)(?:[\w*{][^'";]*?\bfrom\s*)?['"]([^'"]+)['"]/g)) add(m[1], false);
    for (const m of text.matchAll(/(?<!typeof\s)\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) add(m[1], true);
    return out;
  };
  const group = (entry) => {
    const seen = new Set(), sheets = [], lazy = new Set();
    const go = (file) => { if (seen.has(file)) return; seen.add(file); for (const [f, l] of importsOf(file)) if (l) lazy.add(f); else go(f); if (file.endsWith('.module.css')) sheets.push(basename(file)); };
    go(entry);
    return { sheets, lazy };
  };
  const pages = new Map();
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.tsx$/.test(e.name) || e.name.startsWith('_')) continue;
      const own = group(p), parts = new Map(), todo = [...own.lazy];
      while (todo.length) { const f = todo.pop(), name = posix(root, f); if (parts.has(name)) continue; const g = group(f); parts.set(name, g.sheets); todo.push(...g.lazy); }
      pages.set(posix(root, p), { own: own.sheets, parts });
    }
  };
  walk(join(root, 'pages'));
  return pages;
}

/** The sheets of each built file, in order (firstcss.mjs knows which hash is which sheet's). */
function filesOf(dir) {
  const tmp = mkdtempSync(join(tmpdir(), 'cssorder-')), json = join(tmp, 'files.json');
  const run = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'firstcss.mjs'), '--dir', resolve(dir), '--files', json], { encoding: 'utf8', timeout: 120_000 });
  if (run.status !== 0) { console.error(run.stderr || run.stdout); process.exit(1); }
  const files = Object.values(JSON.parse(readFileSync(json, 'utf8')));
  rmSync(tmp, { recursive: true, force: true });
  return files;
}
const loads = (files, lists) => {
  const out = [], seen = new Set();
  for (const s of lists.flat()) { const f = files.findIndex((x) => x.includes(s)); if (f >= 0 && !seen.has(f)) { seen.add(f); out.push(...files[f]); } }
  return new Map(out.map((s, i) => [s, i]));
};

const old = groupsOf(SRC), now = groupsOf(ROOT);
const filesBefore = filesOf(before), filesAfter = filesOf(after);
const flips = new Map(); // "a|b": b won over a before and a wins now → where
for (const [page, g] of old) {
  const n = now.get(page);
  if (!n) continue;
  const names = [...g.parts.keys()].filter((p) => n.parts.has(p));
  for (const parts of [[], ...names.map((p) => [p]), names, [...names].reverse()]) {
    const was = loads(filesBefore, [g.own, ...parts.map((p) => g.parts.get(p))]), is = loads(filesAfter, [n.own, ...parts.map((p) => n.parts.get(p))]);
    const used = [...new Set([g.own, ...parts.map((p) => g.parts.get(p))].flat())].filter((s) => was.has(s) && is.has(s)).sort((a, b) => was.get(a) - was.get(b));
    for (let i = 0; i < used.length; i++) for (let j = i + 1; j < used.length; j++) {
      if (is.get(used[i]) < is.get(used[j])) continue;
      const k = `${used[i]}|${used[j]}`;
      if (!flips.has(k)) flips.set(k, new Set());
      flips.get(k).add(page);
    }
  }
}

// --- the rules of a sheet, with their weight --------------------------------------------------------------------------

const plain = (sel) => sel.replace(/:global\(((?:[^()"]|"[^"]*")*)\)/g, '$1');
function weight(sel) {
  let s = plain(sel), was;
  do { was = s; s = s.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, ''); } while (s !== was);
  s = s.replace(/:(not|is|has)\(/g, ' (').replace(/"[^"]*"|'[^']*'/g, '');
  const classes = s.match(/\.[A-Za-z_][\w-]*|\[[^\]]*\]|(?<!:):[a-z-]+/g) ?? [], tags = s.match(/::[a-z-]+|(?<![\w.:\[-])[a-z][a-z0-9]*(?![\w-]*[(\]])/g) ?? [];
  return `${classes.length},${tags.length}`;
}
const sheets = new Map();
function rulesOf(name) {
  if (sheets.has(name)) return sheets.get(name);
  const out = [];
  sheets.set(name, out);
  const file = join(SRC, 'styles', name);
  if (!existsSync(file)) return out;
  postcss.parse(readFileSync(file, 'utf8')).walkRules((r) => {
    const at = [];
    for (let p = r.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'atrule') { if (/keyframes/.test(p.name)) return; at.push(`@${p.name} ${p.params}`); }
    for (const sel of r.selectors) {
      const subject = plain(sel).trim().split(/\s*[>+~]\s*|\s+(?![^(\[]*[)\]])/).pop();
      const classes = [...subject.replace(/:not\([^)]*\)/g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
      const tag = classes.length ? null : /^([a-z][a-z0-9]*|\*)/.exec(subject)?.[1] ?? null;
      r.each((d) => { if (d.type === 'decl') out.push({ classes, tag, sel: at.length ? `${sel} ${at.join(' ')}` : sel, weight: (d.important ? '!' : '') + weight(sel), pseudo: /::[a-z-]+/.exec(subject)?.[0] ?? '', prop: d.prop, value: d.value }); });
    }
  });
  return out;
}
const withComposed = (sheet, name, seen = new Set()) => {
  if (seen.has(name)) return seen;
  seen.add(name);
  for (const r of rulesOf(sheet)) if (r.prop === 'composes' && r.classes.includes(name)) for (const c of r.value.split(/\s+from\s+/)[0].split(/\s+/)) withComposed(sheet, c, seen);
  return seen;
};
const sameProp = (p, q) => p === q || p.startsWith(`${q}-`) || q.startsWith(`${p}-`) || (/^(padding|margin|inset)/.test(p) && p.split('-')[0] === q.split('-')[0]);
const ties = (a, b) => {
  const out = new Set();
  for (const x of a) for (const y of b) if (x.weight === y.weight && x.pseudo === y.pseudo && sameProp(x.prop, y.prop) && x.value !== y.value && x.prop !== 'composes' && !x.prop.startsWith('--')) out.add(`${x.prop}: ${x.value.slice(0, 50)} (${x.sel})  |  ${y.prop}: ${y.value.slice(0, 50)} (${y.sel})`);
  return [...out];
};

// --- the classes that stand together on an element --------------------------------------------------------------------

const walk = (dir, out = []) => { for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) walk(join(dir, e.name), out); else if (/\.tsx$/.test(e.name)) out.push(join(dir, e.name)); return out; };
const braces = (text, from) => { let depth = 0; for (let i = from; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) return text.slice(from, i + 1); } return ''; };
const sources = [...walk(join(SRC, 'components')), ...walk(join(SRC, 'pages'))].map((file) => {
  const text = readFileSync(file, 'utf8');
  const names = new Map([...text.matchAll(/import (\w+) from '[./]+styles\/([\w]+\.module\.css)'/g)].map((m) => [m[1], m[2]]));
  const consts = new Map([...text.matchAll(/const (\w+) = ([^;]*?\b\w+\.\w+[^;]*);/g)].filter((m) => m[2].length < 400).map((m) => [m[1], m[2]]));
  const classes = (code, deep = true) => {
    const out = [...code.matchAll(/\b(\w+)\.(\w+)/g)].filter((m) => names.has(m[1])).map((m) => [names.get(m[1]), m[2]]);
    if (deep) for (const m of code.matchAll(/(?<![.\w'])(\w+)(?![\w(.:'])/g)) if (consts.has(m[1])) out.push(...classes(consts.get(m[1]), false));
    return out;
  };
  return { file: posix(SRC, file), text, classes };
});
const pairs = new Map();
const add = (file, list) => { for (const a of list) for (const b of list) if (a[0] < b[0]) { const k = `${a.join(' .')} + ${b.join(' .')}`; if (!pairs.has(k)) pairs.set(k, { a, b, files: new Set() }); pairs.get(k).files.add(file); } };
const takes = new Map(); // a component that puts a class it is given beside its own: name → [prop, own classes]
for (const { file, text, classes } of sources) for (const m of text.matchAll(/\bclassName=\{/g)) {
  const code = braces(text, m.index + 10), own = classes(code);
  add(file, own);
  for (const p of code.matchAll(/(?<![.\w])(\w*[cC]lassName|cls|extra)\b/g)) {
    const around = [...text.slice(0, m.index).matchAll(/function ([A-Z]\w*)|const ([A-Z]\w*) = /g)].map((x) => x[1] ?? x[2]).pop();
    for (const name of new Set([around, basename(file, '.tsx')].filter(Boolean))) { if (!takes.has(name)) takes.set(name, []); takes.get(name).push([p[1], own]); }
  }
}
for (const { file, text, classes } of sources) for (const m of text.matchAll(/<([A-Z]\w+)\b/g)) for (const [prop, own] of takes.get(m[1]) ?? []) {
  const tag = text.slice(m.index, m.index + 1500), at = new RegExp(`\\b${prop}=\\{`).exec(tag);
  if (at && !/\/>|<[A-Za-z]/.test(tag.slice(1, at.index))) add(file, [...classes(braces(tag, at.index + at[0].length - 1)), ...own]);
}

// --- what comes out ---------------------------------------------------------------------------------------------------

const short = (s) => s.replace('.module.css', '');
let found = 0;
for (const { a, b, files } of pairs.values()) {
  const turned = flips.has(`${a[0]}|${b[0]}`) ? [b, a] : flips.has(`${b[0]}|${a[0]}`) ? [a, b] : null;
  if (!turned) continue;
  const mine = ([sheet, name]) => { const all = withComposed(sheet, name); return rulesOf(sheet).filter((r) => r.classes.some((c) => all.has(c))); };
  const list = ties(mine(a), mine(b));
  if (!list.length) continue;
  found++;
  console.log(`${turned.map(([s, c]) => `${short(s)} .${c}`).join(' won, now ')}   ${[...files].slice(0, 4).join(', ')}`);
  for (const l of list.slice(0, 8)) console.log(`      ${l}`);
}
if (args.includes('--tags')) for (const k of flips.keys()) {
  const [x, y] = k.split('|'), list = [];
  for (const tag of new Set(rulesOf(x).map((r) => r.tag).filter(Boolean))) list.push(...ties(rulesOf(x).filter((r) => r.tag === tag), rulesOf(y).filter((r) => r.tag === tag)));
  if (list.length) console.log(`tags: ${short(y)} won, now ${short(x)}   ${[...flips.get(k)].join(', ')}\n${list.map((l) => `      ${l}`).join('\n')}`);
}
console.log(`${flips.size} pairs of stylesheets load in another order; ${found} pair${found === 1 ? '' : 's'} of classes on one element ${found === 1 ? 'has' : 'have'} a new winner`);
process.exitCode = found ? 1 : 0;
