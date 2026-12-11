// Step V6d: B-JS (performance.md), the page's own first-load JavaScript: the gzip size (level 9) of the scripts the
// built /inl-dnl/main loads that /text-case/main (a small tool page) does not, so the site's shared chunks (React,
// Next.js, _app with the footer and the design system) are left out. Read from `next build`'s prerendered pages
// (.next/server/pages, chunks in .next/static) or a static export's out/ (chunks in out/_next/static), whichever is
// newer. ui.mjs runs it after its build (area bjs); alone: `node check-bjs.mjs [--out] [--list]`.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const B_JS_KB = 120;

function scriptsOf(html) {
  return [...html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"/g)].map((m) => m[1]).filter((s) => s.startsWith('/_next/static/'));
}

/** The page's own scripts with their gzip sizes in kB, from the build under `root`; null when no build is found. */
export function measureBjs(root, { preferOut = false } = {}) {
  const next = { html: (r) => join(root, '.next', 'server', 'pages', `${r}.html`), file: (s) => join(root, '.next', s.replace(/^\/_next\//, '')) };
  const out = { html: (r) => join(root, 'out', `${r}.html`), file: (s) => join(root, 'out', s) };
  const have = (k) => existsSync(k.html('inl-dnl/main')) && existsSync(k.html('text-case/main'));
  const time = (k) => statSync(k.html('inl-dnl/main')).mtimeMs;
  let src = null;
  if (preferOut && have(out)) src = out;
  else if (have(next) && have(out)) src = time(next) >= time(out) ? next : out;
  else src = have(next) ? next : have(out) ? out : null;
  if (!src) return null;
  const shared = new Set(scriptsOf(readFileSync(src.html('text-case/main'), 'utf8')));
  const all = scriptsOf(readFileSync(src.html('inl-dnl/main'), 'utf8'));
  const size = (s) => {
    const b = readFileSync(src.file(s));
    return { raw: b.byteLength / 1000, gz: gzipSync(b, { level: 9 }).byteLength / 1000 };
  };
  const own = all.filter((s) => !shared.has(s)).map((s) => ({ src: s, ...size(s) }));
  const sharedKb = all.filter((s) => shared.has(s)).reduce((t, s) => t + size(s).gz, 0);
  return { from: src === next ? '.next' : 'out', own, kb: own.reduce((t, c) => t + c.gz, 0), sharedKb };
}

/** Prints the chunks and checks the budget with the harness's `ok`. */
export function checkBjs(root, ok, opts = {}) {
  const m = measureBjs(root, opts);
  console.log('\n=== area bjs');
  ok(m !== null, 'B-JS: a build of /inl-dnl/main and /text-case/main found');
  if (!m) return null;
  console.log(`  from ${m.from}`);
  for (const c of [...m.own].sort((a, b) => b.gz - a.gz)) console.log(`  ${c.src.split('/').pop().padEnd(24)} ${c.gz.toFixed(1).padStart(6)} kB gzip (${c.raw.toFixed(1)} kB)`);
  ok(m.kb <= B_JS_KB, `B-JS ${m.kb.toFixed(1)} kB gzip in ${m.own.length} chunk(s) (budget ${B_JS_KB} kB; ${(m.kb + m.sharedKb).toFixed(1)} kB with the shared ones)`);
  return m;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  let failures = 0;
  const ok = (c, what) => (console.log(`${c ? 'PASS' : 'FAIL'} ${what}`), c || failures++, c);
  checkBjs(root, ok, { preferOut: process.argv.includes('--out') });
  process.exit(failures ? 1 : 0);
}
