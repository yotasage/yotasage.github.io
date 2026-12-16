// npm run bench [base URL] [-- --task=T1,T3] [--runs=3]: the benchmark of research.md §6 (step S2b). Each task goes
// from "file on disk" to "done" on every side, and every number of every side is checked against the fixture's truth
// (fixtures/bench.mjs): right or wrong, with the difference.
// - The FFT tool: a scripted Edge session per task (bench/fft-tasks.mjs) that counts the person's actions and times
//   only the page's own work (bench/session.mjs), reading the numbers the page shows. T4 starts in the plotter.
// - numpy/scipy + matplotlib (bench/t<n>.py, `py -3.14 -E -P`) and MATLAB (bench/t<n>.m, `matlab -batch`, one
//   process per run): lines counted (blank lines, comments and lines marked "bench" left out), runs timed.
// - HSDC Pro, VisualAnalog, the RTB2004's FFT: counted from general knowledge (bench/manual.mjs), not run.
// Without a base URL: next build and next start on 3029 (ui-lib.mjs). Results in out/bench/results.json; exit 1 when a
// session or script broke (a wrong number is a result, not a failure).

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { HERE } from './lib.mjs';
import { launchBrowser, startSite } from './ui-lib.mjs';
import { T3, benchFixtures } from './fixtures/bench.mjs';
import { fftT1, fftT2, fftT3, fftT4 } from './bench/fft-tasks.mjs';
import { MANUAL, manualCount } from './bench/manual.mjs';

const argv = process.argv.slice(2);
const opt = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const TASKS = (opt('task') ?? 'T1,T2,T3,T4').split(',').map((t) => t.trim().toUpperCase());
const RUNS = Number(opt('runs')) || 3;
const baseArg = argv.find((a) => !a.startsWith('--'));
const OUTB = join(HERE, 'out', 'bench');
const SRC = join(HERE, 'bench');
const tStart = performance.now();
const rows = [];
const failures = [];
mkdirSync(OUTB, { recursive: true });

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const spread = (xs) => `${Math.min(...xs).toFixed(2)}–${Math.max(...xs).toFixed(2)}`;

// --- the truth and the judging ----------------------------------------------------------------------------------------
console.log('=== fixtures (fixtures/out/bench/)');
const FX = benchFixtures();

const SI = { f: 1e-15, p: 1e-12, n: 1e-9, 'µ': 1e-6, u: 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
/** Half a unit of the last digit a shown text has ("234.57 kHz" → 5 Hz), 0 without a text. */
function halfUlp(text) {
  const m = /(\d+)(?:\.(\d+))?\s*([fpnµumkMG]?)/.exec(String(text ?? ''));
  return m ? 0.5 * 10 ** -(m[2]?.length ?? 0) * SI[m[3]] : 0;
}
/** One number judged: { name, value, truth, diff, ok, text } (`unit` for the text, `rel` for a relative tolerance). */
function judge(name, value, truth, tol, { unit = '', rel = false, shown = null, scale = 1, digits = 2 } = {}) {
  if (value === null || value === undefined || !Number.isFinite(value)) return { name, ok: false, text: `${name} not shown (truth ${(truth * scale).toFixed(digits)}${unit})` };
  const diff = value - truth;
  const lim = (rel ? tol * Math.abs(truth) : tol) + halfUlp(shown);
  const ok = Math.abs(diff) <= lim;
  const d = rel ? `${diff >= 0 ? '+' : '−'}${Math.abs((100 * diff) / truth).toFixed(2)} %` : `${diff >= 0 ? '+' : '−'}${Math.abs(diff * scale).toFixed(digits)}${unit}`;
  const byDigits = ok && Math.abs(diff) > (rel ? tol * Math.abs(truth) : tol) ? ', to the digits shown' : '';
  return { name, value, truth, diff, ok, text: `${name} ${(value * scale).toFixed(digits)}${unit} ${ok ? 'right' : 'WRONG'} (truth ${(truth * scale).toFixed(digits)}, ${d}${byDigits})` };
}
const TOL = { db: 0.2, dbTight: 0.1, enob: 0.03, rel: 0.01, hz: 2, delta: 0.1 };

const CHECK = {
  T1: (r, t) => [
    judge('SNR', r.snr, t.snrDb, TOL.db, { unit: ' dB' }),
    judge('SINAD', r.sinad, t.sinadDb, TOL.db, { unit: ' dB' }),
    judge('ENOB', r.enob, t.enobBits, TOL.enob, { unit: ' bit', digits: 3 }),
    judge('SFDR', r.sfdr, t.sfdrDbc, TOL.dbTight, { unit: ' dBc' }),
    judge('THD', r.thd, t.thdDbc, TOL.dbTight, { unit: ' dBc' }),
  ],
  T2: (r, t, x = {}) => [
    judge('ASD', r.asd, t.asdVrtHz, TOL.rel, { rel: true, shown: x.asd, scale: 1e9, unit: ' nV/√Hz', digits: 1 }),
    judge('noise 10 Hz–100 kHz', r.vint, t.intNoiseVrms, TOL.rel, { rel: true, shown: x.vint, scale: 1e6, unit: ' µV', digits: 2 }),
    judge('spur f', r.spurHz, t.spurHz, TOL.hz, { shown: x.spurHz, unit: ' Hz', digits: 1 }),
    judge('spur level', r.spurDbv, t.spurDbv, TOL.db, { unit: ' dBV' }),
  ],
  T3: (r, t) => {
    const err = (r.n * t.f0Hz) / T3.fs - r.m;
    return [
      { name: 'coherent setup', ok: Math.abs(err) <= 1e-3 && gcd(r.m, r.n) === 1, text: `coherent setup M = ${r.m}, N = ${r.n}: ${err.toExponential(1)} cycles off with the true f0, gcd ${gcd(r.m, r.n)} ${Math.abs(err) <= 1e-3 && gcd(r.m, r.n) === 1 ? 'right' : 'WRONG'}` },
      judge('SNR coherent', r.snrCoh, t.snrFirst1MDb, TOL.db, { unit: ' dB' }),
      judge('SNR non-coherent 2^20', r.snrNc, t.snrFirst1MDb, TOL.db, { unit: ' dB' }),
    ];
  },
  T4: (r, t) => [
    judge('spur before', r.before, t.spurDbcBefore, TOL.db, { unit: ' dBc' }),
    judge('spur after', r.after, t.spurDbcAfter, TOL.db, { unit: ' dBc' }),
    judge('difference', r.delta, t.deltaDb, TOL.delta, { unit: ' dB' }),
  ],
};
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

/** A T1 figure checked by bench/check_pdf.py (3.5 in, 8 pt, H2–H6 marked). */
function checkPdf(pdf) {
  const r = spawnSync('py', ['-3.14', '-E', '-P', join(SRC, 'check_pdf.py'), pdf], { encoding: 'utf8' });
  try {
    const j = JSON.parse(r.stdout.trim().split('\n').pop());
    return { name: 'figure', ok: j.ok, text: `figure ${j.width_in} × ${j.height_in} in, text ${j.sizes.join('/')} pt, ${j.marks.length} of H2–H6 marked: ${j.ok ? 'right' : `WRONG (${j.problems.join('; ')})`}` };
  } catch { return { name: 'figure', ok: false, text: `figure not checked: ${(r.stderr || r.stdout || '').trim().split('\n').pop()}` }; }
}

function countLines(file, c) {
  let n = 0;
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const l = raw.trim();
    if (!l || l.startsWith(c) || l.endsWith(`${c} bench`)) continue;
    n++;
  }
  return n;
}

// --- machine ----------------------------------------------------------------------------------------------------------
const tool = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
const pyVer = tool('py', ['-3.14', '-E', '-P', '-c', "import sys,numpy,scipy,matplotlib;print(sys.version.split()[0],'numpy',numpy.__version__,'scipy',scipy.__version__,'matplotlib',matplotlib.__version__)"]);
const hasMatlab = spawnSync('where', ['matlab'], { encoding: 'utf8', shell: true }).status === 0;
const machine = {
  cpu: `${os.cpus()[0]?.model.trim()} (${os.cpus().length} threads)`,
  memory: `${Math.round(os.totalmem() / 2 ** 30)} GB`,
  os: `${os.version()} ${os.release()}`,
  node: process.version,
  python: pyVer ? `Python ${pyVer}` : 'not found',
  matlab: hasMatlab ? 'found' : 'not on PATH',
};

// --- the FFT tool -------------------------------------------------------------------------------------------------------
const SESSIONS = {
  T1: { run: (b, base, i) => fftT1(b, base, FX.T1, join(OUTB, `fft-run${i}`)), check: (r) => [...CHECK.T1(r.read, FX.T1.truth), checkPdf(r.pdf)] },
  T2: { run: (b, base) => fftT2(b, base, FX.T2), check: (r) => CHECK.T2(r.read, FX.T2.truth, r.texts) },
  T3: { run: (b, base) => fftT3(b, base, FX.T3), check: (r) => CHECK.T3(r.read, FX.T3.truth) },
  T4: {
    run: (b, base) => fftT4(b, base, FX.T4),
    check: (r) => {
      const sf = (k) => { const x = r.table.find((t) => t.dataset.includes(k)); return x ? Number(x.sfdr) : null; };
      const b = sf('bench-t4-before'), a = sf('bench-t4-after');
      return CHECK.T4({ before: b === null ? null : -b, after: a === null ? null : -a, delta: a === null || b === null ? null : a - b }, FX.T4.truth);
    },
  },
};

const site = await startSite(baseArg);
const br = await launchBrowser();
machine.browser = `${br.name} ${br.version} headless (playwright-core)`;
console.log(`=== FFT tool sessions in ${machine.browser} against ${site.base}, ${RUNS} runs each`);
try {
  for (const task of TASKS) {
    const res = [];
    for (let i = 1; i <= RUNS; i++) {
      try {
        const r = await SESSIONS[task].run(br.browser, site.base, i);
        r.checks = SESSIONS[task].check(r);
        res.push(r);
        console.log(`  ${task} run ${i}: ${r.s.count()} actions, page work ${(r.s.workMs() / 1000).toFixed(2)} s, ${r.checks.filter((c) => c.ok).length}/${r.checks.length} right`);
      } catch (e) {
        failures.push(`FFT tool ${task} run ${i}: ${String(e.message).split('\n')[0]}`);
        console.log(`  ${task} run ${i}: BROKE ${String(e.message).split('\n')[0]}`);
      }
    }
    if (!res.length) { rows.push({ task, side: 'FFT tool', amount: '—', time: 'broke', checks: [], notes: 'session failed' }); continue; }
    const work = res.map((r) => r.s.workMs() / 1000);
    const last = res[res.length - 1];
    rows.push({
      task, side: 'FFT tool',
      amount: `${last.s.count()} actions`,
      time: `${median(work).toFixed(2)} s page work (timed, median of ${res.length}, ${spread(work)} s)`,
      checks: last.checks,
      stable: res.every((r) => r.checks.map((c) => c.ok).join() === last.checks.map((c) => c.ok).join()),
      notes: last.s.work.map((w) => `${w.label} ${(median(res.map((r) => r.s.work.find((x) => x.label === w.label)?.ms ?? 0)) / 1000).toFixed(2)} s`).join(', '),
      actions: last.s.actions, shown: last.shown ?? last.table,
      runs: res.map((r) => ({ work: r.s.work, wallMs: r.wallMs, checks: r.checks })),
    });
  }
} finally {
  await br.browser.close().catch(() => {});
  site.stop();
}

// --- the scripts ----------------------------------------------------------------------------------------------------------
const B = FX;
const scriptArgs = {
  T1: [B.T1.file, OUTB], T2: [B.T2.file, OUTB], T3: [B.T3.file, OUTB], T4: [...B.T4.files, OUTB],
};
const parseBench = (out) => { const l = out.split('\n').find((x) => x.startsWith('BENCH ')); return l ? JSON.parse(l.slice(6)) : null; };
const scriptChecks = (task, j) => {
  if (task === 'T1') return [...CHECK.T1(j, FX.T1.truth), checkPdf(j.pdf)];
  if (task === 'T2') return CHECK.T2({ asd: j.asd, vint: j.vint, spurHz: j.spur_hz, spurDbv: j.spur_dbv }, FX.T2.truth);
  if (task === 'T3') return CHECK.T3({ m: j.m, n: j.n, snrCoh: j.snr_coh, snrNc: j.snr_nc }, FX.T3.truth);
  return CHECK.T4(j, FX.T4.truth);
};

function runScripts(side, ext, launch) {
  for (const task of TASKS) {
    const src = join(SRC, `${task.toLowerCase()}.${ext}`);
    const res = [];
    for (let i = 1; i <= RUNS; i++) {
      const t0 = performance.now();
      const r = launch(src, task);
      const wall = (performance.now() - t0) / 1000;
      const j = r.status === 0 ? parseBench(r.stdout) : null;
      if (!j) { failures.push(`${side} ${task} run ${i}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' ')}`); continue; }
      if (j.version) machine.matlab = `MATLAB ${j.version}`;
      j.checks = scriptChecks(task, j);
      res.push({ wall, ...j });
      console.log(`  ${task} run ${i}: ${wall.toFixed(1)} s, ${j.checks.filter((c) => c.ok).length}/${j.checks.length} right`);
    }
    const lines = `${countLines(src, ext === 'py' ? '#' : '%')} lines`;
    if (!res.length) { rows.push({ task, side, amount: lines, time: 'broke', checks: [], notes: '' }); continue; }
    const wall = res.map((x) => x.wall), work = res.map((x) => x.work_s);
    const start = side === 'MATLAB' ? res.map((x) => x.wall - x.work_s) : res.map((x) => x.start_s);
    rows.push({
      task, side, amount: lines,
      time: `${median(wall).toFixed(2)} s in all, ${median(work).toFixed(2)} s work (timed, median of ${res.length}, ${spread(wall)} s)`,
      checks: res[res.length - 1].checks,
      notes: `start-up ${median(start).toFixed(2)} s (${side === 'MATLAB' ? 'matlab -batch to the script' : 'interpreter and imports'})`,
      runs: res,
    });
  }
}

if (pyVer) {
  console.log('=== numpy/scipy + matplotlib (py -3.14 -E -P, MPLBACKEND=Agg)');
  runScripts('numpy/scipy', 'py', (src, task) => spawnSync('py', ['-3.14', '-E', '-P', src, ...scriptArgs[task]], {
    encoding: 'utf8', env: { ...process.env, MPLBACKEND: 'Agg' }, timeout: 300_000,
  }));
} else for (const task of TASKS) rows.push({ task, side: 'numpy/scipy', amount: '—', time: 'skipped', checks: [], notes: 'py -3.14 not found' });

if (hasMatlab) {
  console.log('=== MATLAB (matlab -batch, one process per run)');
  const q = (p) => `'${p.replace(/\\/g, '/')}'`;
  runScripts('MATLAB', 'm', (src, task) => spawnSync(`matlab -batch "cd(${q(SRC)}); ${task.toLowerCase()}(${scriptArgs[task].map(q).join(', ')})"`,
    { encoding: 'utf8', shell: true, timeout: 300_000 }));
} else for (const task of TASKS) rows.push({ task, side: 'MATLAB', amount: '—', time: 'skipped', checks: [], notes: 'matlab not on PATH' });

// --- counted steps --------------------------------------------------------------------------------------------------------
for (const [key, m] of Object.entries(MANUAL)) {
  const [task, side] = key.split('/');
  if (!TASKS.includes(task)) continue;
  const n = manualCount(key);
  rows.push({
    task, side, amount: n ? `${n} actions` : 'n/a', time: n ? 'counted, not timed' : 'n/a', checks: [],
    notes: n ? `${m.source}${m.na ? `; ${m.na}` : ''}. Missing: ${m.missing}` : `n/a: ${m.na}`, actions: m.steps,
  });
}

// --- the table --------------------------------------------------------------------------------------------------------------
const order = ['FFT tool', 'numpy/scipy', 'MATLAB'];
const rank = (s) => (order.includes(s) ? order.indexOf(s) : order.length);
rows.sort((a, b) => a.task.localeCompare(b.task) || rank(a.side) - rank(b.side));
console.log('\n=== Benchmark (research.md §6)');
for (const [k, v] of Object.entries(machine)) console.log(`${k.padEnd(8)} ${v}`);
console.log('');
for (const r of rows) {
  const right = r.checks.length ? ` · ${r.checks.filter((c) => c.ok).length}/${r.checks.length} right${r.stable === false ? ' (runs differ)' : ''}` : '';
  console.log(`${r.task} ${r.side.padEnd(40)} ${r.amount.padEnd(12)} ${r.time}${right}`);
  for (const c of r.checks) console.log(`${' '.repeat(6)}${c.text}`);
  if (r.notes) console.log(`${' '.repeat(6)}${r.notes}`);
}
writeFileSync(join(OUTB, 'results.json'), JSON.stringify({ machine, tasks: TASKS, runs: RUNS, rows, failures }, null, 2));
console.log(`\n${failures.length ? `BROKE ${failures.length}:\n  ${failures.join('\n  ')}` : 'Every session and script ran; every number above is judged against the truth.'}`);
console.log(`npm run bench took ${((performance.now() - tStart) / 1000).toFixed(0)} s; results in out/bench/results.json`);
process.exit(failures.length ? 1 : 0);
