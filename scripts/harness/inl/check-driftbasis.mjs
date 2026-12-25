// Step K24a (BL292): the study of the drift model's change per run (lib/inl/drift.ts, driftRuns.ts;
// docs/inl-dnl/notes-K24a.md): synthetic logs with a known truth through the whole engine (steps, levels, pooled
// linearity, drift model), the same readings to every model. Per layout, truth and model: the RMS error of the terminal
// INL and of the DNL against the DAC's own levels (LSB), the coverage of the 95 % bars (INL terminal and best fit, DNL,
// and the INL at the codes where the moved bit switches on), the median half-width of the INL bar, and which models the
// cross-validation picked. The time bases that were left out (piecewise linear, splines) are in commit 644d7b7f.
// --no-bends: the engine as before K31, without its test against a drift that bends at the runs' starts (BL834).
//   node check-driftbasis.mjs [--seeds 200] [--first 9000] [--layouts two,partial] [--truths none,bit]
//                             [--models poly,auto] [--sweep] [--no-bends] [--owner --dir … --a … --b …]
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { truthOn } from './check-coverage.mjs';
import { ownerFiles, printOwnerFiles } from './owner-files.mjs';

const H = 3_600_000;
const pc = (a) => (a[1] ? (100 * a[0]) / a[1] : NaN).toFixed(1);

/** The models under study: settings of `analyseDrift` (null: the pooled path). */
const MODELS = {
  pooled: null,
  poly: { runChange: 'none' },
  // Every bit's change per run: always, or when the cross-validation takes it.
  bits: { runChange: 'bits' },
  auto: { runChange: 'auto' },
};

/** Runs of 64 codes, 22.5 min a code (135 readings 10 s apart), as the owner's. */
const DWELL = 135;
const run = (dir, more = {}) => ({ kind: 'run', dir, dwell: DWELL, ...more });
const LAYOUTS = {
  two: [run(-1), run(-1)],
  partial: [run(-1), run(-1), run(-1, { stopAfter: Math.round(64 * 0.63) * DWELL })],
  // Each run starts one code from where the one before it ended, so no visit belongs to two runs.
  // K31: a run up and one back.
  back: [run(1), run(-1, { from: 62, to: 0 })],
  updown: [run(1), run(-1, { from: 62, to: 0 }), run(1, { from: 1, to: 63 }), run(-1, { from: 62, to: 0 })],
  six: Array.from({ length: 6 }, () => run(-1)),
};
// `line` (K30): o and g straight lines in time.
// K31 (BL834): `offset` and `gain`: only the offset, or offset and gain, change per run; `weak`: the top bit by 60 µV
// (a sixteenth of the owner's); `kinkbit`: new slopes at every run's start and the bits of `bit`; `wave`: a temperature's sine
// of the other truths' size, `ripple` a tenth of it.
const TRUTHS = ['none', 'line', 'smooth', 'kink', 'wave', 'ripple', 'offset', 'gain', 'weak', 'top', 'bit', 'both', 'kinkbit'];

/** Compiles the engine files the study needs, with the repo's TypeScript, into its own folder. */
function compile() {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = join(here, '..', '..', '..');
  const build = join(here, 'out', 'driftbasis-build');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
      resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, jsx: 'react-jsx', outDir: build, rootDir: root,
      typeRoots: [join(root, 'node_modules', '@types')], types: ['node'],
    },
    files: ['logs', 'synth', 'selection', 'steps', 'levels', 'linearity', 'drift'].map((f) => join(root, 'lib', 'inl', `${f}.ts`)),
  }));
  const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  if (spawnSync(tsc, ['-p', cfg], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }).status !== 0) process.exit(1);
  if (process.argv.includes('--no-bends')) {
    const js = join(build, 'lib', 'inl', 'drift.js');
    const was = readFileSync(js, 'utf8');
    const now = was.replace('bends < best.press', 'false');
    if (now === was) throw new Error('--no-bends: the test was not found in drift.js');
    writeFileSync(js, now);
  }
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  return build;
}

const args = process.argv.slice(2);
const owner = args.includes('--owner') ? ownerFiles(args) : null;
if (owner) printOwnerFiles(owner, args);
await studyDriftBasis({ build: compile(), args, owner });

async function studyDriftBasis({ build, args, owner }) {
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [St, S, Sel, Lv, Li, D] = ['steps', 'synth', 'selection', 'levels', 'linearity', 'drift'].map(M);
  const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
  const seeds = Number(opt('--seeds', 24));
  const first = Number(opt('--first', 9000));
  const layouts = opt('--layouts', Object.keys(LAYOUTS).join()).split(',');
  const truths = opt('--truths', TRUTHS.join()).split(',');
  const models = opt('--models', Object.keys(MODELS).join()).split(',');

  /** A log of one layout and truth: the drift is put on the synth's readings here, as it may bend at a run's start. */
  const make = (layout, truth, seed) => {
    const g = S.normal(S.rng(seed ^ 0x5bd1e995));
    const steps = LAYOUTS[layout];
    // `top`: a run's change is its offset and its top bit's weight alone; `bit`, `both`: the other bits change a little too.
    const moves = ['top', 'bit', 'both', 'offset', 'gain', 'weak', 'kinkbit'].includes(truth);
    const small = truth === 'bit' || truth === 'both' || truth === 'kinkbit' ? 0.05e-3 : 0;
    const top = truth === 'offset' || truth === 'gain' ? 0 : truth === 'weak' ? 0.06e-3 : 0.6e-3;
    const log = S.synthLog({
      name: 'S', seed, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 10_000, steps, noText: true,
      dac: { codes: 64, zeroV: -6.0592, lsbV: 0.0957, bitErrorsV: [0, 0, 0, 0, -0.0069, -0.0198], randomLsb: 0.002, seed: seed + 1 },
      noise: { whiteV: 1e-6, ppm: 80, flickerV: 2e-6 }, settleTauS: 0.1,
      runShifts: moves ? steps.filter((x) => x.kind === 'run').map(() => ({ offsetV: 0.5e-3 * g(), bitsV: [0, 1, 2, 3, 4, 5].map((b) => (b === 5 ? top : small) * g()), ...(truth === 'gain' ? { gainPpm: 50 * g() } : {}) })) : undefined,
    });
    const t = log.truth;
    const span = t.tTrueMs[t.n - 1] - t.startMs;
    let o = () => 0;
    let gain = () => 0;
    if (truth === 'smooth' || truth === 'both' || truth === 'line') {
      const bend = truth === 'line' ? 0 : 1;
      const [a, b, c, d] = [g(), bend * g(), g(), bend * g()];
      o = (x) => 0.8e-3 * (a * x + b * x * x);
      gain = (x) => 15e-6 * (c * x + d * x * x);
    } else if (truth === 'kink' || truth === 'kinkbit') {
      // A new slope of o and g from every run's start.
      const at = t.runs.map((r) => (t.tTrueMs[t.visits[r.visits[0]].start] - t.startMs) / span);
      const so = at.map(() => 0.8e-3 * at.length * 0.7 * g());
      const sg = at.map(() => 15e-6 * at.length * 0.7 * g());
      const along = (sl) => (x) => at.reduce((v, from, r) => v + sl[r] * Math.max(0, Math.min(x, at[r + 1] ?? 1) - from), 0);
      o = along(so);
      gain = along(sg);
    }
    if (truth === 'wave' || truth === 'ripple') {
      const size = truth === 'wave' ? 1 : 0.1;
      // Three periods in the log, whatever its runs, with a phase of its own.
      const [a, c, f] = [size * g(), size * g(), 2 * Math.PI * g()];
      o = (x) => 0.8e-3 * a * Math.sin(6 * Math.PI * x + f);
      gain = (x) => 15e-6 * c * Math.sin(6 * Math.PI * x + f);
    }
    let code = 32;
    for (let i = 0; i < t.n; i++) {
      if (t.code[i] >= 0) code = t.code[i];
      const x = (t.tTrueMs[i] - t.startMs) / span;
      t.values[i] = Number((t.values[i] + o(x) + gain(x) * (code - 31.5)).toFixed(6));
    }
    return t;
  };
  const analyse = (view) => {
    const mask = Sel.selectionMask(view, Sel.defaultSelection());
    const steps = St.detectSteps(view, mask);
    const levels = Lv.findLevels(steps);
    const pooled = Li.analyseLinearity(steps, levels, {});
    const recs = D.withTimes(Li.levelRecords(steps, levels), (v) => (steps.visits[v].startMs + steps.visits[v].endMs) / 2);
    return { pooled, recs, runs: Li.runMeta(levels), codeStep: levels.settings.codeStep };
  };
  const nameOf = (d) => `p${d.offsetDegree},${d.gainDegree}${d.runTerm ? '+bits' : ''}`;

  if (args.includes('--owner')) {
    const L = M('logs');
    for (const side of ['a', 'b']) {
      const files = owner?.[side].filter((f) => existsSync(f.path));
      if (!files?.length) continue;
      const parts = [];
      for (const f of files) parts.push(await L.readPart({ name: f.name, data: new Uint8Array(readFileSync(f.path)), lastModified: null }));
      const a = analyse(L.joinLog(L.groupParts(parts)[0], parts));
      console.log(`\n${files.map((f) => f.name).join('+')}: ${a.recs.length} visits in ${a.runs.length} runs`);
      for (const m of models) {
        const t0 = performance.now();
        const d = MODELS[m] ? D.analyseDrift(a.recs, a.runs, {}, a.pooled, MODELS[m], a.codeStep) : null;
        const ms = performance.now() - t0;
        const T = (d ? d.linearity : a.pooled).table.terminal;
        const x = (e) => `${e.value.toFixed(5)} @${e.code} ±${(e.k * e.u).toFixed(5)}`;
        const press = d ? Math.sqrt(Math.min(...d.models.map((q) => (Number.isFinite(q.press) ? q.press : Infinity))) / d.records) : NaN;
        console.log(`  ${m.padEnd(12)} ${(d ? nameOf(d) : '—').padEnd(12)} max |INL| ${x(T.maxInl)}, max |DNL| ${x(T.maxDnl)}${d ? `; spread RMS ${(d.before.rmsV * 1e6).toFixed(1)} → ${(d.after.rmsV * 1e6).toFixed(1)} µV, smallest PRESS RMS ${(press * 1e6).toFixed(1)} µV, o ${d.oRangeV.map((v) => (v * 1e3).toFixed(3)).join(' … ')} mV; ${d.models.length} models, ${ms.toFixed(0)} ms` : ''}`);
        if (d?.runTerm) console.log(`      changes per run (mV): ${d.runTerm.runs.map((r, i) => `${r + 1}: ${d.runTerm.beta[i].map((v, c) => `${c ? `bit ${c - 1}` : 'offset'} ${(v * 1e3).toFixed(3)} ± ${(d.runTerm.u[i][c] * 1e3).toFixed(3)}`).join(', ')}`).join('; ')}`);
        for (const n of d?.notes ?? []) console.log(`      ${n}`);
      }
    }
    return;
  }

  console.log(`\nK24a: ${seeds} seeds from ${first}; errors RMS in mLSB; coverage % INL terminal / best fit / DNL / INL at 31, 32; median 95 % half-width of the INL in mLSB; picks`);
  for (const lay of layouts) {
    for (const truth of truths) {
      const t0 = performance.now();
      const tl = new Map(models.map((m) => [m, { e: [0, 0], d: [0, 0], cT: [0, 0], cB: [0, 0], cD: [0, 0], cF: [0, 0], hw: [], alias: [], picks: new Map(), ms: 0 }]));
      for (let s = 0; s < seeds; s++) {
        const t = make(lay, truth, first + 97 * s);
        const a = analyse(S.synthView(t));
        const tr = truthOn(t.levels, a.pooled.table.levels.map((l) => l.code));
        for (const m of models) {
          const q = tl.get(m);
          const t1 = performance.now();
          const d = MODELS[m] ? D.analyseDrift(a.recs, a.runs, {}, a.pooled, MODELS[m], a.codeStep) : null;
          q.ms += performance.now() - t1;
          const { terminal: T, best: B, levels, steps } = (d ? d.linearity : a.pooled).table;
          const hit = (c, e, u, k) => {
            if (!(u > 0)) return;
            c[0] += Math.abs(e) <= k * u ? 1 : 0;
            c[1]++;
          };
          const before = q.cT.slice();
          levels.forEach((l, i) => {
            const e = T.inl[i] - tr.inl.get(l.code);
            q.e[0] += e * e;
            q.e[1]++;
            hit(q.cT, e, T.inlU[i], T.inlK[i]);
            if (l.code === 31 || l.code === 32) hit(q.cF, e, T.inlU[i], T.inlK[i]);
            hit(q.cB, B.inl[i] - tr.inlBest.get(l.code), B.inlU[i], B.inlK[i]);
            if (T.inlU[i] > 0) q.hw.push(T.inlK[i] * T.inlU[i]);
          });
          // K30 (BL816): per log the figure of driftAlias.ts and the share of codes whose bar misses the truth.
          if (d) q.alias.push([d.alias?.ratio ?? 0, 1 - (q.cT[0] - before[0]) / (q.cT[1] - before[1]), !!d.alias?.note]);
          steps.forEach((x, i) => {
            const e = T.dnl[i] - tr.dnl.get(x.code);
            q.d[0] += e * e;
            q.d[1]++;
            hit(q.cD, e, T.dnlU[i], T.dnlK[i]);
          });
          if (d?.runLeft?.why === 'bends') q.left = (q.left ?? 0) + 1;
          if (d) q.picks.set(nameOf(d), (q.picks.get(nameOf(d)) ?? 0) + 1);
        }
      }
      console.log(`\n${lay}, ${truth} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
      for (const [m, q] of tl) {
        const rms = (x) => (1e3 * Math.sqrt(x[0] / x[1])).toFixed(3);
        q.hw.sort((x, y) => x - y);
        const picks = [...q.picks].sort((x, y) => y[1] - x[1]);
        console.log(`  ${m.padEnd(12)} INL ${rms(q.e).padStart(7)} DNL ${rms(q.d).padStart(7)} | ${[q.cT, q.cB, q.cD, q.cF].map(pc).join(' / ')} | ±${(1e3 * q.hw[q.hw.length >> 1]).toFixed(3)} | ${picks.slice(0, 6).map(([k, v]) => `${k} ×${v}`).join(', ')}${picks.length > 6 ? ` … (${picks.length} kinds)` : ''}${m === 'auto' ? `; with the changes ${picks.reduce((v, [k, c]) => v + (k.endsWith('+bits') ? c : 0), 0)}` : ''} | ${(q.ms / seeds).toFixed(0)} ms${q.left ? `; ${q.left} changes left out for bends` : ''}`);
        if (!q.alias.length) continue;
        // A log is bad when the bars miss more than a quarter of its codes.
        const of = (f) => q.alias.filter(f).length;
        const rs = q.alias.map((v) => v[0]).sort((x, y) => x - y);
        const held = (w) => { const v = q.alias.filter((y) => y[2] === w); return v.length ? (100 * (1 - v.reduce((y, x) => y + x[1], 0) / v.length)).toFixed(1) : '–'; };
        console.log(`      K30 warned ${of((v) => v[2])} of ${seeds} (bad ${of((v) => v[2] && v[1] > 0.25)}), silent and bad ${of((v) => !v[2] && v[1] > 0.25)}; bars hold ${held(true)} % warned, ${held(false)} % silent; figure ${[0.1, 0.25, 0.5, 0.75, 0.9].map((f) => rs[Math.floor(f * (rs.length - 1))].toFixed(2)).join(' ')}`);
        if (args.includes('--sweep')) console.log(`      ${[0.1, 0.2, 0.3, 0.5, 0.7, 1, 1.5, 2, 3].map((c) => `≥${c}: ${of((v) => v[0] >= c)}/${of((v) => v[0] >= c && v[1] > 0.25)}, missed ${of((v) => v[0] < c && v[1] > 0.25)}`).join('; ')}`);
      }
    }
  }
}
