// Writes every fixture of families.mjs to fixtures/out/ (git-ignored) for the Python and MATLAB references and for
// opening in the tool by hand: <name>.f64 (float64 little-endian samples), <name>.t.f64 (times, when the fixture has
// them), <name>.json (the sidecar: rate, setup, truth, the reference's window), and index.json. `--all` adds the
// slow tier; `--only=a,b` writes those. check.mjs makes the same fixtures in memory and does not need these files.
// `--perf` writes only the large fixtures of `npm run perf` (fixtures/perf.mjs: 40 MB WAV, 100 MB CSV, 2^20 tones).
// `--bench` writes only the fixtures of `npm run bench` (fixtures/bench.mjs: T1–T4 with their truth sidecars).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT } from '../lib.mjs';
import { FIXTURES, fixture, forget, stamp } from './families.mjs';
import { perfFixtures } from './perf.mjs';
import { benchFixtures } from './bench.mjs';

const args = process.argv.slice(2);
const all = args.includes('--all');
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',') ?? null;
if (args.includes('--perf')) {
  const t = performance.now();
  perfFixtures();
  console.log(`perf fixtures ready in fixtures/out/ (${((performance.now() - t) / 1000).toFixed(1)} s)`);
  process.exit(0);
}

if (args.includes('--bench')) {
  const t = performance.now();
  benchFixtures();
  console.log(`bench fixtures ready in fixtures/out/bench/ (${((performance.now() - t) / 1000).toFixed(1)} s)`);
  process.exit(0);
}

mkdirSync(OUT, { recursive: true });
const t0 = performance.now();
const names = [];
for (const def of FIXTURES) {
  if (only ? !only.includes(def.name) : def.tier !== 'fast' && !all) continue;
  const f = fixture(def.name);
  const files = { samples: `${f.name}.f64` };
  writeFileSync(join(OUT, files.samples), new Uint8Array(f.samples.buffer, f.samples.byteOffset, f.samples.byteLength));
  if (f.time) {
    files.time = `${f.name}.t.f64`;
    writeFileSync(join(OUT, files.time), new Uint8Array(f.time.buffer, f.time.byteOffset, f.time.byteLength));
  }
  const meta = { name: f.name, family: f.family, tier: f.tier, unit: f.unit, n: f.n, fs: f.setup.fs, files, stamp: stamp(f.samples), setup: f.setup, truth: f.truth, ref: f.ref };
  writeFileSync(join(OUT, `${f.name}.json`), JSON.stringify(meta, null, 1));
  names.push(f.name);
  forget(f.name);
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ fixtures: names }, null, 1));
console.log(`${names.length} fixtures in fixtures/out/ (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
