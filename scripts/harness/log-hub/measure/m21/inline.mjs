// M21, questions 1 and 2: the inline scripts, event handlers and styles of every exported page.
// Usage: node inline.mjs [outDir] [--save snapshot.json] [--compare snapshot.json] [--json]
// Reads out/**/*.html only. Prints a table; --save writes each page's executable inline script hashes, --compare
// checks them against a snapshot saved from another build of the same sources.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');

/** Every .html under dir, as paths relative to dir with forward slashes, sorted. */
export function htmlFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) out.push(path.relative(dir, p).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

const sha256 = (text) => 'sha256-' + crypto.createHash('sha256').update(text, 'utf8').digest('base64');

// A script's type decides whether the browser runs it: no type, a JavaScript MIME type or "module" run; anything
// else (application/json, application/ld+json, importmap, speculationrules) is data to CSP's script-src hashes,
// except importmap and speculationrules, which are named as their own kind so they are not overlooked.
function runs(type) {
  if (type === null) return true;
  const t = type.trim().toLowerCase();
  return t === '' || t === 'module' || /^(text|application)\/(x-)?(java|ecma)script$/.test(t);
}

function kindOf(attrs, type, body) {
  if (/\bid="__NEXT_DATA__"/.test(attrs)) return 'next-data';
  if (type && /ld\+json/i.test(type)) return 'json-ld';
  if (type && /importmap|speculationrules/i.test(type)) return type.toLowerCase();
  if (type && !runs(type)) return 'data:' + type.toLowerCase();
  if (body.includes("localStorage.getItem('site.theme')")) return 'theme';
  if (body.includes('TURBOPACK')) return 'turbopack';
  if (body.includes('__NEXT_') || body.includes('self.__next')) return 'next-other';
  return 'other';
}

/** The inline scripts and other policy-relevant markup of one HTML text. */
export function scanHtml(html) {
  const scripts = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let external = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (/\bsrc=/.test(attrs)) { external += 1; continue; }
    const tm = /\btype="([^"]*)"/.exec(attrs);
    const type = tm ? tm[1] : null;
    const body = m[2];
    scripts.push({
      kind: kindOf(attrs, type, body), type, executable: runs(type), bytes: Buffer.byteLength(body, 'utf8'),
      hash: sha256(body), at: m.index, attrs: attrs.trim(), nomodule: /\bnomodule\b/.test(attrs),
    });
  }
  // Markup outside script bodies only: a handler attribute or a javascript: URL inside JSON text is not markup.
  const bare = html.replace(re, (all, attrs) => `<script${attrs}></script>`);
  const handlers = bare.match(/<[a-z][^>]*?\son[a-z]+\s*=\s*["'][^>]*>/gi) || [];
  const jsUrls = bare.match(/(?:href|src|action|formaction|xlink:href)\s*=\s*["']\s*javascript:/gi) || [];
  const styleEls = bare.match(/<style\b[^>]*>/gi) || [];
  const styleAttrs = bare.match(/<[a-z][^>]*?\sstyle\s*=\s*["']/gi) || [];
  const metaCsp = /<meta[^>]+http-equiv="Content-Security-Policy"/i.test(bare);
  const firstScript = bare.search(/<script\b/i);
  const charset = bare.search(/<meta[^>]+charset/i);
  return {
    scripts, external, handlers: handlers.length, handlerSamples: handlers.slice(0, 2).map((h) => h.slice(0, 120)),
    jsUrls: jsUrls.length, styleEls: styleEls.length, styleAttrs: styleAttrs.length, metaCsp,
    charsetBeforeFirstScript: charset >= 0 && charset < firstScript,
    headScripts: (bare.slice(0, bare.search(/<\/head>/i)).match(/<script\b/gi) || []).length,
  };
}

export function scanOut(outDir) {
  const pages = {};
  for (const f of htmlFiles(outDir)) pages[f] = scanHtml(fs.readFileSync(path.join(outDir, f), 'utf8'));
  return pages;
}

function summary(pages) {
  const files = Object.keys(pages);
  const kinds = new Map();
  for (const f of files) {
    for (const s of pages[f].scripts) {
      let k = kinds.get(s.kind);
      if (!k) kinds.set(s.kind, (k = { kind: s.kind, executable: s.executable, count: 0, pages: new Set(), hashes: new Set(), min: Infinity, max: 0 }));
      k.count += 1; k.pages.add(f); k.hashes.add(s.hash);
      k.min = Math.min(k.min, s.bytes); k.max = Math.max(k.max, s.bytes);
    }
  }
  const sum = (key) => files.reduce((a, f) => a + pages[f][key], 0);
  const withKey = (key) => files.filter((f) => pages[f][key] > 0);
  return {
    pages: files.length,
    kinds: [...kinds.values()].map((k) => ({ kind: k.kind, executable: k.executable, scripts: k.count, pages: k.pages.size, distinctHashes: k.hashes.size, minBytes: k.min, maxBytes: k.max, hash: k.hashes.size === 1 ? [...k.hashes][0] : undefined })),
    executablePerPage: [...new Set(files.map((f) => pages[f].scripts.filter((s) => s.executable).length))].sort(),
    inlinePerPage: [...new Set(files.map((f) => pages[f].scripts.length))].sort(),
    externalScripts: { min: Math.min(...files.map((f) => pages[f].external)), max: Math.max(...files.map((f) => pages[f].external)) },
    handlers: sum('handlers'), handlerPages: withKey('handlers'), handlerSamples: files.flatMap((f) => pages[f].handlerSamples).slice(0, 3),
    jsUrls: sum('jsUrls'), styleEls: sum('styleEls'), styleElPages: withKey('styleEls').length,
    styleAttrs: sum('styleAttrs'), styleAttrPages: withKey('styleAttrs').length,
    metaCspPages: files.filter((f) => pages[f].metaCsp).length,
    charsetFirstPages: files.filter((f) => pages[f].charsetBeforeFirstScript).length,
    headScriptsPerPage: [...new Set(files.map((f) => pages[f].headScripts))].sort(),
  };
}

const hashesOf = (pages) => Object.fromEntries(Object.keys(pages).map((f) => [f, pages[f].scripts.filter((s) => s.executable).map((s) => `${s.kind} ${s.hash}`)]));

export function compare(pages, snapshot) {
  const now = hashesOf(pages);
  const files = new Set([...Object.keys(now), ...Object.keys(snapshot)]);
  const differing = [];
  for (const f of files) if (JSON.stringify(now[f]) !== JSON.stringify(snapshot[f])) differing.push(f);
  return { pages: files.size, differing: differing.sort() };
}

export function report(outDir, opts = {}) {
  const pages = scanOut(outDir);
  const s = summary(pages);
  const lines = [];
  lines.push(`Inline scripts in ${s.pages} exported pages (${outDir})`);
  lines.push('  kind         runs  scripts  pages  distinct hashes  bytes (min..max)');
  for (const k of s.kinds) lines.push(`  ${k.kind.padEnd(12)} ${(k.executable ? 'yes' : 'no').padEnd(5)} ${String(k.scripts).padStart(7)} ${String(k.pages).padStart(6)} ${String(k.distinctHashes).padStart(16)}  ${k.minBytes}..${k.maxBytes}${k.hash ? '  ' + k.hash : ''}`);
  lines.push(`  inline scripts per page: ${s.inlinePerPage.join(', ')}; executable per page: ${s.executablePerPage.join(', ')}; scripts with src per page: ${s.externalScripts.min}..${s.externalScripts.max}; scripts in <head> per page: ${s.headScriptsPerPage.join(', ')}`);
  lines.push(`  inline event handlers: ${s.handlers}${s.handlers ? ' on ' + s.handlerPages.length + ' pages, e.g. ' + s.handlerSamples.join(' | ') : ''}; javascript: URLs: ${s.jsUrls}`);
  lines.push(`  <style> elements: ${s.styleEls} on ${s.styleElPages} pages; style= attributes: ${s.styleAttrs} on ${s.styleAttrPages} pages (information only)`);
  lines.push(`  pages with a meta policy already: ${s.metaCspPages}; pages with the charset meta before the first script: ${s.charsetFirstPages}`);
  let cmp = null;
  if (opts.compare) {
    cmp = compare(pages, JSON.parse(fs.readFileSync(opts.compare, 'utf8')));
    lines.push(`  against ${opts.compare}: ${cmp.differing.length} of ${cmp.pages} pages differ in their executable inline script hashes${cmp.differing.length ? ': ' + cmp.differing.slice(0, 8).join(', ') : ''}`);
  }
  if (opts.save) fs.writeFileSync(opts.save, JSON.stringify(hashesOf(pages), null, 0));
  return { text: lines.join('\n'), summary: s, compare: cmp, pages };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const save = flag('--save');
  const cmp = flag('--compare');
  const json = args.includes('--json');
  const outDir = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'out'));
  if (!fs.existsSync(outDir)) { console.error(`No ${outDir}: run npm run build:export first.`); process.exit(2); }
  const r = report(outDir, { save, compare: cmp });
  console.log(json ? JSON.stringify(r.summary, null, 1) : r.text);
}
