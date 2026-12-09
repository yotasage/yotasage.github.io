// S5d1: B-JS (performance.md), the serial monitor's own first-load JavaScript, by the INL & DNL analyser's method
// (its check-bjs.mjs, V6d): the gzip size (level 9) of the `<script src>` chunks the built /serial-monitor/main loads
// that /text-case/main (a small tool page) does not, so the site's shared chunks (React, Next.js, _app with the footer
// and the design system) are left out. Read from `next build`'s prerendered pages (.next/server/pages, chunks in
// .next/static) or a static export's out/, whichever is newer. ui.mjs runs it after its build (area bjs); alone:
// `node check-bjs.mjs [--out]`.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const B_JS_KB = 120;
const PAGE = 'serial-monitor/main';
const SMALL = 'text-case/main';

function scriptsOf(html) {
  return [...html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"/g)].map((m) => m[1]).filter((s) => s.startsWith('/_next/static/'));
}

/** The page's own scripts with their gzip sizes in kB, from the build under `root`; null when no build is found. */
export function measureBjs(root, { preferOut = false } = {}) {
  const next = { html: (r) => join(root, '.next', 'server', 'pages', `${r}.html`), file: (s) => join(root, '.next', s.replace(/^\/_next\//, '')) };
  const out = { html: (r) => join(root, 'out', `${r}.html`), file: (s) => join(root, 'out', s) };
  const have = (k) => existsSync(k.html(PAGE)) && existsSync(k.html(SMALL));
  const time = (k) => statSync(k.html(PAGE)).mtimeMs;
  let src = null;
  if (preferOut && have(out)) src = out;
  else if (have(next) && have(out)) src = time(next) >= time(out) ? next : out;
  else src = have(next) ? next : have(out) ? out : null;
  if (!src) return null;
  const shared = new Set(scriptsOf(readFileSync(src.html(SMALL), 'utf8')));
  const all = scriptsOf(readFileSync(src.html(PAGE), 'utf8'));
  const size = (s) => {
    const b = readFileSync(src.file(s));
    return { raw: b.byteLength / 1000, gz: gzipSync(b, { level: 9 }).byteLength / 1000 };
  };
  const own = all.filter((s) => !shared.has(s)).map((s) => ({ src: s, ...size(s) }));
  const sharedKb = all.filter((s) => shared.has(s)).reduce((t, s) => t + size(s).gz, 0);
  return { from: src === next ? '.next' : 'out', own, kb: own.reduce((t, c) => t + c.gz, 0), sharedKb };
}

/** Prints the chunks; `record(ok, row, detail)` gets the budget's row. */
export function checkBjs(root, record, opts = {}) {
  const m = measureBjs(root, opts);
  if (!m) {
    record(false, 'B-JS: a build of the page found', 'no .next or out build of both pages');
    return null;
  }
  console.log(`  B-JS from ${m.from}`);
  for (const c of [...m.own].sort((a, b) => b.gz - a.gz)) console.log(`  ${c.src.split('/').pop().padEnd(28)} ${c.gz.toFixed(1).padStart(6)} kB gzip (${c.raw.toFixed(1)} kB)`);
  record(m.kb <= B_JS_KB, `B-JS ≤ ${B_JS_KB} kB gzip`, `${m.kb.toFixed(1)} kB in ${m.own.length} chunk(s); ${(m.kb + m.sharedKb).toFixed(1)} kB with the shared ones`);
  return m;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  let failures = 0;
  checkBjs(root, (ok, row, detail) => (console.log(`${ok ? 'PASS' : 'FAIL'} ${row}: ${detail}`), ok || failures++), { preferOut: process.argv.includes('--out') });
  process.exit(failures ? 1 : 0);
}
