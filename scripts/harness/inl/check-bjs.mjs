// Step V6d: B-JS (performance.md), the page's own first-load JavaScript: the gzip size (level 9) of the scripts the
// built /inl-dnl/main loads that /text-case/main (a small tool page) does not, so the site's shared chunks (React,
// Next.js, _app with the footer and the design system) are left out. Read from `next build`'s prerendered pages
// (.next/server/pages, chunks in .next/static) or a static export's out/ (chunks in out/_next/static), whichever is
// newer. ui.mjs runs it after its build (area bjs); alone: `node check-bjs.mjs [--out] [--list]`.
// K16 (BL441): `node check-bjs.mjs --modules [--top N]` builds once more with source maps (a temporary next.config.mjs
// with `productionBrowserSourceMaps` and `distDir: '.local/next-bjs'`, so `.next` is left alone; tsconfig.json and
// next-env.d.ts are put back) and prints B-JS per source module: each chunk's gzip shared out by the bytes its map
// gives each module. `--modules --no-build` reads the last such build again. Area bjs keeps the last B-JS in
// out/bjs-last.json and, when B-JS grows, says to run it. Hold .local/harness.lock around it (it runs next build).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const B_JS_KB = 120;

function scriptsOf(html) {
  return [...html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"/g)].map((m) => m[1]).filter((s) => s.startsWith('/_next/static/'));
}

/** The page's own scripts with their gzip sizes in kB, from the build under `root`; null when no build is found. */
export function measureBjs(root, { preferOut = false, dist = '.next', onlyDist = false } = {}) {
  const next = { html: (r) => join(root, dist, 'server', 'pages', `${r}.html`), file: (s) => join(root, dist, s.replace(/^\/_next\//, '')) };
  const out = { html: (r) => join(root, 'out', `${r}.html`), file: (s) => join(root, 'out', s) };
  const have = (k) => existsSync(k.html('inl-dnl/main')) && existsSync(k.html('text-case/main'));
  const time = (k) => statSync(k.html('inl-dnl/main')).mtimeMs;
  let src = null;
  if (onlyDist) src = have(next) ? next : null;
  else if (preferOut && have(out)) src = out;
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
  return { from: src === next ? dist : 'out', own, kb: own.reduce((t, c) => t + c.gz, 0), sharedKb, file: src.file };
}

// ── BL441: B-JS per source module from source maps ──────────────────────────────────────────────────────────────
const B64 = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]));

/** Calls `seg(line, col, src)` for every mapping segment (src -1 when the segment names no source). */
function eachSegment(mappings, seg) {
  let line = 0, src = 0, sl = 0, sc = 0, nm = 0;
  for (const lineText of mappings.split(';')) {
    let col = 0;
    if (lineText) {
      for (const part of lineText.split(',')) {
        if (!part) continue;
        const v = [];
        let val = 0, shift = 0;
        for (const ch of part) {
          const d = B64[ch];
          val += (d & 31) << shift;
          if (d & 32) shift += 5;
          else {
            v.push(val & 1 ? -(val >>> 1) : val >>> 1);
            val = 0;
            shift = 0;
          }
        }
        col += v[0];
        if (v.length >= 4) {
          src += v[1];
          sl += v[2];
          sc += v[3];
          if (v.length >= 5) nm += v[4];
          seg(line, col, src);
        } else seg(line, col, -1);
      }
    }
    line++;
  }
}

/** Raw bytes of `code` per source name, from its source map (plain or index map with sections). */
export function bytesPerSource(code, map) {
  const lines = code.split('\n');
  const out = new Map();
  const add = (name, n) => n > 0 && out.set(name, (out.get(name) ?? 0) + n);
  const sections = map.sections ?? [{ offset: { line: 0, column: 0 }, map }];
  // Every segment of every section, in generated order; a segment covers up to the next one.
  const segs = [];
  for (const { offset, map: m } of sections) {
    if (!m?.mappings) continue;
    const names = m.sources ?? [];
    eachSegment(m.mappings, (l, c, s) => segs.push([l + offset.line, l === 0 ? c + offset.column : c, s < 0 ? null : names[s] ?? null]));
  }
  segs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lineStart = [0];
  for (const l of lines) lineStart.push(lineStart[lineStart.length - 1] + l.length + 1);
  const at = (l, c) => Math.min((lineStart[l] ?? code.length) + c, code.length);
  let mapped = 0;
  for (let i = 0; i < segs.length; i++) {
    const [l, c, name] = segs[i];
    const end = i + 1 < segs.length ? at(segs[i + 1][0], segs[i + 1][1]) : Math.min(lineStart[l + 1] ?? code.length, code.length);
    const n = end - at(l, c);
    add(name ?? '(no source)', n);
    mapped += Math.max(0, n);
  }
  add('(unmapped)', code.length - mapped);
  return out;
}

/** A source path from a map without the bundler's prefixes (Turbopack writes `turbopack:///[project]/…`). */
function cleanSource(s) {
  return s.replace(/^.*\[project\]\//, '').replace(/^webpack:\/\/\/?(_N_E\/)?/, '').replace(/^\.\//, '').replace(/\?.*$/, '');
}

/** B-JS per module (kB gzip, each chunk's gzip shared out by raw bytes), from a build made with source maps. */
export function bjsModules(root, dist) {
  const m = measureBjs(root, { dist, onlyDist: true });
  if (!m) return null;
  const per = new Map();
  let noMap = 0;
  for (const c of m.own) {
    const file = m.file(c.src);
    const code = readFileSync(file, 'utf8');
    // Turbopack names the map in the chunk's last line (its own hash, not the chunk's name plus .map).
    const url = /\/\/# sourceMappingURL=(\S+)\s*$/.exec(code)?.[1];
    const mapFile = url && !url.startsWith('data:') ? join(dirname(file), url) : `${file}.map`;
    if (!existsSync(mapFile)) {
      noMap++;
      per.set(`(no map) ${c.src.split('/').pop()}`, { gz: c.gz, raw: c.raw });
      continue;
    }
    const bytes = bytesPerSource(code, JSON.parse(readFileSync(mapFile, 'utf8')));
    for (const [name, n] of bytes) {
      const key = cleanSource(name);
      const e = per.get(key) ?? { gz: 0, raw: 0 };
      e.raw += n / 1000;
      e.gz += (c.gz * n) / code.length;
      per.set(key, e);
    }
  }
  const rows = [...per].map(([module, e]) => ({ module, ...e })).sort((a, b) => b.gz - a.gz);
  return { kb: m.kb, rows, noMap };
}

/** Builds with source maps into `.local/next-bjs` (a temporary next.config.mjs), putting the files next build touches back. */
export function buildWithMaps(root, dist = join('.local', 'next-bjs')) {
  const cfg = join(root, 'next.config.mjs');
  for (const f of ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'])
    if (existsSync(join(root, f))) throw new Error(`${f} exists: --modules writes a temporary next.config.mjs and stops rather than replace it`);
  const keep = ['tsconfig.json', 'next-env.d.ts', 'AGENTS.md'].map((f) => join(root, f)).filter(existsSync).map((f) => [f, readFileSync(f, 'utf8')]);
  mkdirSync(join(root, '.local'), { recursive: true });
  writeFileSync(cfg, `// Temporary (scripts/harness/inl/check-bjs.mjs --modules, BL441): removed after the build.\nexport default { productionBrowserSourceMaps: true, distDir: ${JSON.stringify(dist.replace(/\\/g, '/'))} };\n`);
  try {
    const run = () => spawnSync('npx next build', { cwd: root, stdio: 'inherit', shell: true });
    let b = run();
    if (b.status !== 0) b = run(); // Next.js stops the first build of an agent session on an advisory
    if (b.status !== 0) throw new Error('next build with source maps failed');
  } finally {
    rmSync(cfg, { force: true });
    for (const [f, text] of keep) if (readFileSync(f, 'utf8') !== text) writeFileSync(f, text);
  }
  return dist;
}

/** Prints the modules' table. */
export function printModules(r, top = 40) {
  console.log(`B-JS per module (${r.kb.toFixed(1)} kB gzip; each chunk's gzip shared by the bytes its map gives each module${r.noMap ? `; ${r.noMap} chunk(s) without a map` : ''}):`);
  for (const row of r.rows.slice(0, top)) console.log(`  ${row.gz.toFixed(2).padStart(6)} kB  ${row.raw.toFixed(1).padStart(6)} kB raw  ${row.module}`);
  const rest = r.rows.slice(top);
  if (rest.length) console.log(`  ${rest.reduce((t, x) => t + x.gz, 0).toFixed(2).padStart(6)} kB  in ${rest.length} more module(s)`);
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
  // BL441: the last B-JS is kept, so a step sees when it grew and which command names the module.
  const lastFile = join(root, 'out', 'bjs-last.json');
  try {
    const last = existsSync(lastFile) ? JSON.parse(readFileSync(lastFile, 'utf8')) : null;
    if (last && m.kb > last.kb + 0.05)
      console.log(`  B-JS grew by ${(m.kb - last.kb).toFixed(1)} kB since ${last.at}: \`node scripts/harness/inl/check-bjs.mjs --modules\` names the modules (BL441)`);
    mkdirSync(join(root, 'out'), { recursive: true });
    writeFileSync(lastFile, JSON.stringify({ kb: Math.round(m.kb * 10) / 10, at: new Date().toISOString().slice(0, 16) }));
  } catch {
    /* only a hint */
  }
  return m;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  let failures = 0;
  const ok = (c, what) => (console.log(`${c ? 'PASS' : 'FAIL'} ${what}`), c || failures++, c);
  const argv = process.argv;
  if (argv.includes('--modules')) {
    const dist = join('.local', 'next-bjs');
    if (!argv.includes('--no-build')) buildWithMaps(root, dist);
    const r = bjsModules(root, dist);
    if (!r) {
      console.log(`no build with source maps in ${dist}: run without --no-build`);
      process.exit(1);
    }
    const ti = argv.indexOf('--top');
    printModules(r, ti > 0 ? Number(argv[ti + 1]) : 40);
    process.exit(0);
  }
  checkBjs(root, ok, { preferOut: argv.includes('--out') });
  process.exit(failures ? 1 : 0);
}
