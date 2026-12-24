// Static checks of the playground's standalone site (docs/python/move.md, M3/M4), without a browser:
//   node standalone-check.mjs [out-python]          (npm run standalone)
// The site is made by NEXT_PUBLIC_PYTHON_STANDALONE=1 npm run build:export, then node scripts/python-standalone.mjs.
// The browser checks of the same site: node ui.mjs --standalone [--no-build].
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');
const dest = resolve(process.argv[2] || join(repoRoot, 'out-python'));
const { checkStandalone, servedFile, INDEX_HTML, ROBOTS_TXT, KEEP_DIRS, KEEP_FILES, HARNESS_PAGE } = await import(
  pathToFileURL(join(repoRoot, 'scripts', 'python-standalone.mjs')).href
);

const MAIN = 'https://yotasage.github.io';
const OWN = 'https://python.yotasage.com';
let passed = 0;
const failures = [];
function check(name, fn) {
  let result;
  try {
    result = fn();
  } catch (err) {
    result = err instanceof Error ? err.message : String(err);
  }
  if (result === true) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(`${name}: ${result}`);
    console.log(`  FAIL ${name}: ${result}`);
  }
}

if (!existsSync(join(dest, 'python', 'main.html'))) {
  console.error(`standalone-check: no standalone site in ${dest}`);
  process.exit(1);
}
const read = (p) => readFileSync(join(dest, p), 'utf8');
const main = read('python/main.html');
const licenses = read('licenses.html');
const notFound = read('404.html');

check('prune script finds nothing missing (pages, coi-sw.js prefixes, origin.ts paths)', () => {
  const problems = checkStandalone(dest);
  return problems.length === 0 || problems.join('; ');
});

check('only the kept folders and files are at the top level', () => {
  const allowed = new Set([...KEEP_DIRS, ...KEEP_FILES.map((f) => f.split('/')[0]), 'index.html', 'robots.txt']);
  const extra = readdirSync(dest).filter((n) => !allowed.has(n));
  return extra.length === 0 || `unexpected: ${extra.join(', ')}`;
});

check('HTML pages are only the playground, /licenses, /404 and the forwarding / (no engine harness when deployed)', () => {
  const pages = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!['_next', 'pyodide', 'monaco', 'pdfjs', 'fonts', 'flags'].includes(e.name)) walk(full);
      } else if (e.name.endsWith('.html')) pages.push(relative(dest, full).replaceAll('\\', '/'));
    }
  };
  walk(dest);
  // python/harness.html only in a site pruned with --with-harness for the engine checks (PM5).
  const want = ['404.html', 'index.html', 'licenses.html', 'python/main.html'];
  const got = pages.filter((p) => p !== HARNESS_PAGE).sort();
  if (pages.includes(HARNESS_PAGE)) console.log('       (with the engine harness page, as pruned for check.mjs)');
  return JSON.stringify(got) === JSON.stringify(want) || `pages: ${got.join(', ')}`;
});

check('/ forwards to /python/main with query and hash, and has a plain link', () => {
  const index = read('index.html');
  if (index !== INDEX_HTML) return 'index.html is not the prune script\'s page';
  if (!index.includes("location.replace('/python/main' + location.search + location.hash)")) return 'no forwarding script';
  if (!index.includes('http-equiv="refresh" content="0; url=/python/main"')) return 'no refresh fallback';
  return servedFile(dest, '/python/main') ? true : '/python/main is not served';
});

check('robots.txt allows crawling and names no sitemap of another origin', () => read('robots.txt') === ROBOTS_TXT || 'differs');

check('canonical and Open Graph URLs are on the playground\'s origin', () => {
  const bad = [];
  for (const [name, html, path] of [['python/main', main, '/python/main'], ['licenses', licenses, '/licenses']]) {
    if (!html.includes(`rel="canonical" href="${OWN}${path}"`)) bad.push(`${name} canonical`);
    if (!html.includes(`property="og:url" content="${OWN}${path}"`)) bad.push(`${name} og:url`);
    if (!html.includes(`property="og:site_name" content="python.yotasage.com"`)) bad.push(`${name} og:site_name`);
    if (html.includes(`href="${MAIN}/python/`)) bad.push(`${name} links to the playground on the main site`);
  }
  return bad.length === 0 || bad.join(', ');
});

check('/python/main is the playground itself, in the HTML already, and not the page at the old address', () => {
  if (main.includes('data-testid="python-moved"')) return 'it is the page that says the playground has moved';
  return main.includes('data-testid="python-dock"') || 'the workbench is not in the HTML';
});

check('the playground links home and to References on the main site, to /licenses here', () => {
  const want = [`href="${MAIN}/"`, `href="${MAIN}/references"`, 'href="/licenses"'];
  const missing = want.filter((w) => !main.includes(w));
  return missing.length === 0 || `python/main.html lacks ${missing.join(', ')}`;
});

check('/licenses and /404 link home to the main site', () => {
  const bad = [];
  if (!licenses.includes(`href="${MAIN}/"`)) bad.push('licenses');
  if (!notFound.includes(`href="${MAIN}/"`)) bad.push('404');
  return bad.length === 0 || `no home link to ${MAIN}/ in ${bad.join(', ')}`;
});

check('the switch is built in (the bundle names the playground\'s origin)', () => {
  const chunks = join(dest, '_next', 'static', 'chunks');
  const hits = readdirSync(chunks).filter((f) => f.endsWith('.js') && readFileSync(join(chunks, f), 'utf8').includes(OWN));
  return hits.length > 0 || `no chunk contains ${OWN}`;
});

check('size is about the playground only', () => {
  let bytes = 0;
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else bytes += statSync(full).size;
    }
  };
  walk(dest);
  const mb = bytes / 1048576;
  console.log(`       ${mb.toFixed(1)} MB`);
  return mb < 150 || `${mb.toFixed(1)} MB`;
});

console.log(`\nstandalone-check: ${passed} passed, ${failures.length} failed (${dest}).`);
process.exit(failures.length > 0 ? 1 : 0);
