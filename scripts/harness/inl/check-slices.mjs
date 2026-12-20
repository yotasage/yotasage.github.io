// Step K25b (BL248, BL239): the analysis core's slices per stage and its results' hashes, on the owner's logs and
// the synth fixtures, in this thread with the page worker's slice budget (InlCore's default 8 ms). Per case: each
// stage's time, steps and longest step (the longest piece of work between two pauses that the stage's own code could
// not split), the longest slice, and a SHA-256 of every result (every value of the reply's logs and pairs, typed
// arrays by their bytes, numbers by their 8 bytes so −0 and NaN count; `ms`, `timings` and `stats` left out), one per
// log or pair and stage, so a change is found to the stage. `--save <file>` writes the hashes and each log's edges
// (reading indices), `--against <file>` compares with such a file: hashes equal or the stages that differ, and the
// edges added and removed per log (BL239's edge comparison).
// Usage: node check-slices.mjs [--owner "<dir>;<A file>;<B file>"]… [--synth owner,nonmono,flags,1M,10M]
//        [--save file.json] [--against file.json] [--repeat N] [--top N] [--src <tree>]
// The owner's files are read by exact path (owner-files.mjs's rule), never by listing a folder. Compiles lib/inl's core
// and synth into out/.build-slices (git-ignored). `--repeat N` runs each case N times and prints the least longest
// step per stage (timings vary with the machine's load; the hashes must agree between repeats).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
// `--src <dir>`: compile lib/inl from another tree (an earlier commit's `git archive` under out/, for a before/after).
const srcArg = process.argv.includes('--src') ? process.argv[process.argv.indexOf('--src') + 1] : null;
const src = srcArg ?? root;
const build = join(here, 'out', srcArg ? '.build-slices-src' : '.build-slices');
const args = process.argv.slice(2);
const all = (name) => args.flatMap((a, i) => (a === name && i + 1 < args.length ? [args[i + 1]] : []));
const opt = (name) => all(name)[0] ?? null;
const STAGES = ['group', 'select', 'steps', 'visits', 'levels', 'pairs', 'linearity'];
const SKIP = new Set(['ms', 'timings', 'stats']);
const f1 = (v) => v.toFixed(1);

// ── Compile ──
const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });
writeFileSync(join(build, 'tsconfig.json'), JSON.stringify({
  compilerOptions: {
    lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
    resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: src,
    typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
  },
  files: [join(src, 'lib', 'inl', 'worker', 'core.ts'), join(src, 'lib', 'inl', 'synth.ts')],
}));
const c = spawnSync(tsc, ['-p', join(build, 'tsconfig.json')], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (c.status !== 0) process.exit(c.status ?? 1);
writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
const require = createRequire(import.meta.url);
const { InlCore } = require(join(build, 'lib', 'inl', 'worker', 'core.js'));
const S = require(join(build, 'lib', 'inl', 'synth.js'));

// `--top N`: the N longest steps of each case with the ticks around them (stage, log, share of the stage), recorded by
// a wrapper around the core's private `drive` (its generator is passed through unchanged, so the results are the same).
const top = Number(opt('--top') ?? 0);
let record = null;
if (top > 0) {
  const drive = InlCore.prototype.drive;
  InlCore.prototype.drive = function (gen, st, ctl) {
    const log = record;
    function* rec() {
      let prev = null;
      for (;;) {
        const t0 = performance.now();
        const r = gen.next();
        const dt = performance.now() - t0;
        const next = r.done ? null : r.value;
        if (log) log.push({ dt, prev, next });
        if (r.done) return r.value;
        prev = { stage: next.stage, frac: next.frac };
        yield next;
      }
    }
    return drive.call(this, rec(), st, ctl);
  };
}
const tickName = (t) => (t ? `${t.stage} ${(t.frac * 100).toFixed(1)}%` : 'end');

// ── Hash ──
function hashOf(value) {
  const h = createHash('sha256');
  const f8 = new Float64Array(1);
  const b8 = new Uint8Array(f8.buffer);
  const seen = new Map();
  const walk = (v) => {
    if (v === null) return h.update('n');
    if (v === undefined) return h.update('u');
    switch (typeof v) {
      case 'number': f8[0] = v; h.update('d'); return h.update(b8);
      case 'string': return h.update(`s${v.length}:${v}`);
      case 'boolean': return h.update(v ? 't' : 'f');
      case 'bigint': return h.update(`b${v}`);
      default: break;
    }
    if (ArrayBuffer.isView(v)) {
      h.update(`${v.constructor.name}${v.byteLength}:`);
      return h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    }
    if (seen.has(v)) return h.update(`r${seen.get(v)}`);
    seen.set(v, seen.size);
    if (Array.isArray(v)) {
      h.update(`a${v.length}[`);
      for (const x of v) walk(x);
      return h.update(']');
    }
    if (v instanceof Map) {
      h.update(`m${v.size}{`);
      for (const [k, x] of v) { walk(k); walk(x); }
      return h.update('}');
    }
    const keys = Object.keys(v).filter((k) => !SKIP.has(k)).sort();
    h.update(`o${keys.length}{`);
    for (const k of keys) { h.update(`${k}=`); walk(v[k]); }
    return h.update('}');
  };
  walk(value);
  return h.digest('hex').slice(0, 16);
}

function hashes(r) {
  const out = {};
  for (const l of r.logs) for (const k of ['mask', 'steps', 'levels', 'linearity', 'reference']) out[`${l.name} ${k}`] = hashOf(l[k]?.value ?? l[k]);
  for (const p of r.pairs) {
    const name = `${r.logs.find((l) => l.log === p.p)?.name}|${r.logs.find((l) => l.log === p.n)?.name}`;
    out[`${name} pair`] = hashOf(p.pair.value);
    out[`${name} linearity`] = hashOf(p.linearity.value);
  }
  return out;
}
const edgesOf = (r) => Object.fromEntries(r.logs.map((l) => [l.name, l.steps.value.edges.map((e) => e.at)]));

// ── Cases ──
const cases = [];
for (const spec of all('--owner')) {
  const [dir, a, b] = spec.split(';');
  const files = [a, b].filter(Boolean).map((n) => join(dir, n));
  cases.push({
    name: files.map((f) => basename(f)).join('+'),
    load: (core) => {
      for (const f of files) if (!existsSync(f)) throw new Error(`not found: ${f}`);
      return core.open(files.map((f) => ({ name: basename(f), data: new Uint8Array(readFileSync(f)), lastModified: statSync(f).mtimeMs })));
    },
    pair: files.length === 2,
  });
}
for (const name of (opt('--synth') ?? '').split(',').filter(Boolean)) {
  cases.push({
    name: `synth-${name}`,
    load: (core) => {
      if (name === 'owner') {
        const pr = S.synthPair(S.ownerPairSpec({ filesPerLog: 1 }));
        return core.addParts([S.synthPart(pr.p.truth), S.synthPart(pr.n.truth)]);
      }
      return core.addParts([S.synthPart(S.synthLog(S.fixtureSpec(name)).truth)]);
    },
    pair: name === 'owner',
  });
}

const repeat = Math.max(1, Number(opt('--repeat') ?? 1));
const saved = { hashes: {}, edges: {} };
const against = opt('--against') ? JSON.parse(readFileSync(opt('--against'), 'utf8')) : null;
let differ = 0;
for (const cs of cases) {
  const best = {};
  let longestSlice = Infinity;
  let total = Infinity;
  let hs = null;
  let edges = null;
  for (let k = 0; k < repeat; k++) {
    const core = new InlCore();
    const opened = await cs.load(core);
    const logs = opened.logs;
    const settings = cs.pair && logs.length >= 2 ? { v: 1, pairs: [{ p: logs[0].id, n: logs[1].id }] } : { v: 1 };
    record = top > 0 && k === 0 ? [] : null;
    const r = await core.analyse(settings);
    if (record) {
      record.sort((x, y) => y.dt - x.dt);
      console.log(`\n${cs.name}: the ${top} longest steps`);
      for (const x of record.slice(0, top)) console.log(`  ${f1(x.dt).padStart(7)} ms  ${tickName(x.prev)} → ${tickName(x.next)}`);
      record = null;
    }
    for (const s of STAGES) {
      const x = r.stats.stages[s];
      if (!x || !(x.runs || x.steps)) continue;
      const b = best[s];
      if (!b || x.longestStepMs < b.longestStepMs) best[s] = { ms: x.ms, steps: x.steps, longestStepMs: x.longestStepMs };
    }
    longestSlice = Math.min(longestSlice, r.stats.longestSliceMs);
    total = Math.min(total, r.stats.ms);
    const h = hashes(r);
    if (hs && JSON.stringify(h) !== JSON.stringify(hs)) console.log(`  ${cs.name}: hashes differ between repeats`);
    hs = h;
    edges = edgesOf(r);
  }
  console.log(`\n${cs.name}: ${f1(total)} ms, longest slice ${f1(longestSlice)} ms${repeat > 1 ? ` (least of ${repeat})` : ''}`);
  for (const [s, x] of Object.entries(best)) console.log(`  ${s.padEnd(9)} ${f1(x.ms).padStart(9)} ms ${String(x.steps).padStart(7)} steps, longest ${f1(x.longestStepMs).padStart(7)} ms`);
  saved.hashes[cs.name] = hs;
  saved.edges[cs.name] = edges;
  const ref = against?.hashes?.[cs.name];
  if (ref) {
    const diff = Object.keys({ ...ref, ...hs }).filter((k) => ref[k] !== hs[k]);
    if (diff.length) differ++;
    console.log(`  hashes: ${diff.length ? `DIFFER in ${diff.join(', ')}` : `identical (${Object.keys(hs).length})`}`);
    for (const [log, now] of Object.entries(edges)) {
      const was = against.edges?.[cs.name]?.[log];
      if (!was) continue;
      const A = new Set(was);
      const B = new Set(now);
      const added = now.filter((i) => !A.has(i));
      const removed = was.filter((i) => !B.has(i));
      console.log(`  edges ${log}: ${was.length} → ${now.length}${added.length ? `, added ${added.slice(0, 40).join(' ')}${added.length > 40 ? ' …' : ''}` : ''}${removed.length ? `, removed ${removed.slice(0, 40).join(' ')}${removed.length > 40 ? ' …' : ''}` : ''}`);
    }
  } else console.log(`  hashes: ${Object.entries(hs).map(([k, v]) => `${k} ${v.slice(0, 8)}`).join(', ')}`);
}
if (opt('--save')) {
  writeFileSync(opt('--save'), JSON.stringify(saved));
  console.log(`\nsaved to ${opt('--save')}`);
}
if (against) console.log(differ ? `\n${differ} case(s) differ` : '\nall cases identical');
process.exit(0);
