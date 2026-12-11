// V3a of docs/inl-dnl/milestones-2.md: the chart goldens. Builds every case of lib/inl/plot/goldenCases.ts (every chart
// kind on the frame, default view and style), writes each display list as canonical text (one JSON line per item) into
// out/golden/<tag>/<case>.txt, compares it item by item with another dump and prints the first differing item per case,
// and compares each list's SHA-256 with lib/inl/plot/golden-charts.json (the file golden.test.ts checks in npm test).
// Usage: node golden-charts.mjs [--save <tag>] [--against <tag>] [--write-hashes]
//   --save r1           the dump's folder name (default: current)
//   --against r1        compare item by item with out/golden/r1
//   --write-hashes      write the hashes of this dump into lib/inl/plot/golden-charts.json (only when a list changes on
//                       purpose; say why in the step's notes)
// V3b's cases (compare, noise, driftfit, overview) are in goldenCasesB.ts, joined by goldenCases(); r1b is their dump from before V3b.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const build = join(here, '.build-golden');
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const tag = arg('--save', 'current');
const against = arg('--against', null);
const hashFile = join(root, 'lib', 'inl', 'plot', 'golden-charts.json');

const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
const cfg = join(build, 'tsconfig.json');
writeFileSync(cfg, JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: [join(root, 'lib', 'inl', 'plot', 'goldenCases.ts')],
}));
const c = spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const G = require(join(build, 'lib', 'inl', 'plot', 'goldenCases.js'));

const dir = join(here, 'out', 'golden', tag);
mkdirSync(dir, { recursive: true });
const known = existsSync(hashFile) ? JSON.parse(readFileSync(hashFile, 'utf8')) : {};
const hashes = {};
let failures = 0;
console.log(`chart goldens → out/golden/${tag}${against ? `, against out/golden/${against}` : ''}`);
for (const k of G.goldenCases()) {
  const rows = G.canonicalItems(k.build().list);
  const text = rows.map((r) => `${r.path}\t${r.json}`).join('\n');
  writeFileSync(join(dir, `${k.name}.txt`), text);
  const hash = createHash('sha256').update(text).digest('hex');
  hashes[k.name] = hash;
  let note = known[k.name] === undefined ? 'no hash yet' : known[k.name] === hash ? 'hash ok' : 'HASH DIFFERS';
  if (known[k.name] !== undefined && known[k.name] !== hash) failures++;
  if (against) {
    const f = join(here, 'out', 'golden', against, `${k.name}.txt`);
    if (!existsSync(f)) note += `; no ${against} dump`;
    else {
      const old = readFileSync(f, 'utf8').split('\n');
      const now = text.split('\n');
      let first = -1;
      for (let i = 0; i < Math.max(old.length, now.length); i++) if (old[i] !== now[i]) (first = i), (i = Infinity);
      if (first < 0) note += `; identical to ${against} (${now.length} lines)`;
      else {
        failures++;
        note += `; DIFFERS from ${against} at line ${first + 1}:\n      ${against}: ${(old[first] ?? '(none)').slice(0, 400)}\n      now: ${(now[first] ?? '(none)').slice(0, 400)}`;
      }
    }
  }
  console.log(`  ${k.name.padEnd(24)} ${rows.length} items  ${hash.slice(0, 12)}  ${note}`);
}
if (process.argv.includes('--write-hashes')) {
  writeFileSync(hashFile, `${JSON.stringify(hashes, null, 2)}\n`);
  console.log(`wrote ${Object.keys(hashes).length} hashes to lib/inl/plot/golden-charts.json`);
}
rmSync(build, { recursive: true, force: true });
console.log(failures ? `\n${failures} golden check(s) failed` : '\nall golden checks passed');
process.exit(failures ? 1 : 0);
