// Step K30 (BL714): how often the pair's clock fit (lib/inl/pairs.ts, pairChance.ts) takes two logs that share nothing,
// and how often it loses or misplaces two that do, over made pairs (lib/inl/k30PairFixture.ts).
//   node study-k30-pairs.mjs [--pairs 1000] [--first 1] [--families any,whole] [--rev d7f44a49] [--show 5]
//   node study-k30-pairs.mjs --owner --dir <folder> --a A0.CSV --b B0.CSV [--rev d7f44a49]
// `--rev` takes pairs.ts as it was at that commit (the rest is today's); --show prints the first bad ones of a family.
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerFiles } from './owner-files.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const rev = opt('--rev', null);
const out = join(here, 'out', rev ? 'k30-pairs-rev' : 'k30-pairs');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'src'), { recursive: true });
const files = [...['logs', 'selection', 'steps'].map((f) => join(root, `lib/inl/${f}.ts`)), join(root, 'lib/inl/k30PairFixture.ts'), join(root, 'lib/inl/pairs.ts')];
if (rev) {
  writeFileSync(join(out, 'src', 'package.json'), '{"type":"commonjs"}\n');
  const text = execFileSync('git', ['show', `${rev}:lib/inl/pairs.ts`], { cwd: root, encoding: 'utf8' });
  files[files.length - 1] = join(out, 'src', 'pairs.ts');
  writeFileSync(files[files.length - 1], text.replaceAll("from './", "from '../../../../../../lib/inl/"));
}
const cfg = join(out, 'tsconfig.json');
writeFileSync(cfg, JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, resolveJsonModule: true,
    isolatedModules: true, skipLibCheck: true, strict: false, jsx: 'react-jsx', outDir: join(out, 'js'), rootDir: root, typeRoots: [join(root, 'node_modules/@types')], types: ['node'],
  },
  files,
}));
const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
if (spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status !== 0) process.exit(1);
writeFileSync(join(out, 'js', 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const F = require(join(out, 'js/lib/inl/k30PairFixture.js'));
const P = require(join(out, 'js', rev ? 'scripts/harness/inl/out/k30-pairs-rev/src/pairs.js' : 'lib/inl/pairs.js'));

// The owner's pair by exact path: the whole fit, both ways round, to compare between two commits.
if (args.includes('--owner')) {
  const [L, Sel, St] = ['logs', 'selection', 'steps'].map((m) => require(join(out, `js/lib/inl/${m}.js`)));
  const owner = ownerFiles(args);
  const sides = [];
  for (const side of ['a', 'b']) {
    const parts = [];
    for (const f of owner[side]) parts.push(await L.readPart({ name: f.name, data: new Uint8Array(readFileSync(f.path)), lastModified: null }));
    const view = L.joinLog(L.groupParts(parts)[0], parts);
    sides.push({ view, steps: St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection())) });
  }
  for (const [x, y] of [[0, 1], [1, 0]]) {
    const { ms, chance, ...fit } = P.fitClock(sides[x], sides[y]);
    console.log(JSON.stringify(fit));
    console.log(`  ${ms.toFixed(0)} ms; ${JSON.stringify(chance)}`);
  }
  process.exit(0);
}

const N = Number(opt('--pairs', 1000));
const first = Number(opt('--first', 1));
const show = Number(opt('--show', 0));
const want = opt('--families', [...F.UNRELATED, ...F.RELATED].join()).split(',');
const pc = (k, n) => `${((100 * k) / n).toFixed(1)} %`.padStart(8);
console.log(`${N} pairs a family from ${first}, ${rev ? `pairs.ts of ${rev}` : 'this tree'}`);
for (const fam of want) {
  const n = { right: 0, runs: 0, mirror: 0, wrong: 0, none: 0, told: 0, search: 0 };
  let shown = 0;
  let ms = 0;
  let pairs = 0;
  for (let q = first; q < first + N; q++) {
    const p = F.madePair(fam, q);
    if (Math.min(p.a.steps.edges.length, p.b.steps.edges.length) < 3) continue;
    pairs++;
    const f = P.fitClock(p.a, p.b);
    ms += f.ms;
    let k = 'none';
    if (f.method === 'edges') {
      if (f.notes.some((t) => /found by a search/.test(t))) n.search++;
      const e = p.truth ? F.clockOff(p, f.clock) : Infinity;
      const off = p.period ? Math.abs(e - Math.round(e / p.period) * p.period) : Infinity;
      // A triangle's next run is its mirror image: the logs' ends alone tell the two apart.
      const half = p.triangle ? Math.abs(e - p.period / 2 - Math.round(e / p.period - 0.5) * p.period) : Infinity;
      k = e <= 2.5 ? 'right' : off <= 2.5 ? 'runs' : half <= 2.5 ? 'mirror' : 'wrong';
      if (k === 'wrong' && f.notes.some((t) => /ambiguous|fewer of the edges/.test(t))) n.told++;
    }
    n[k]++;
    if ((p.truth ? !['right', 'runs', 'mirror'].includes(k) : k !== 'none') && shown < show) {
      shown++;
      console.log(`    ${q} ${k} ${p.what}\n      ${f.edges.ref}/${f.edges.other} edges, ${f.edges.matched} matched, rms ${f.residual.rmsReadings.toFixed(2)}, ${f.relation}, evidence ${JSON.stringify(f.chance ?? null)}; ${f.notes.join('; ')}`);
    }
  }
  console.log(F.UNRELATED.includes(fam)
    ? `  ${fam.padEnd(14)} unrelated, matched all the same ${pc(n.wrong, pairs)} (${n.search} by a rate); ${(ms / pairs).toFixed(1)} ms`
    : `  ${fam.padEnd(14)} right ${pc(n.right, pairs)}, whole runs off ${pc(n.runs, pairs)}, a triangle's mirror image ${pc(n.mirror, pairs)}, wrong ${pc(n.wrong, pairs)} (${n.told} of ${n.wrong} say another offset fits), not matched ${pc(n.none, pairs)}; ${(ms / pairs).toFixed(1)} ms`);
}
