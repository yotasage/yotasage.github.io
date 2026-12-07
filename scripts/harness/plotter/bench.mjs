// npm run bench [base URL]: the benchmark of docs/plotter/research.md §6 (D36). T1–T3 on the plotter as scripted
// sessions in Edge (bench/plotter-t*.mjs, counted actions, the page's own work timed), the same tasks as Python +
// matplotlib scripts (py -3.14) and MATLAB scripts (matlab -batch), each timed item three times (median), every output
// checked, and Excel and LTspice's viewer as counted steps (bench/manual.mjs). Prints one table, writes
// out/bench/results.json. Exit 1 when a script's output fails its check or a session breaks; what the plotter cannot do
// today is reported, not failed.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { HERE } from './lib.mjs';
import { launchBrowser, startSite } from './ui-lib.mjs';
import { BENCH, RAW50, T1, T2, T3, writeBenchData } from './bench/data.mjs';
import { MANUAL, manualCount } from './bench/manual.mjs';
import { plotterT1 } from './bench/plotter-t1.mjs';
import { plotterT2 } from './bench/plotter-t2.mjs';
import { plotterT3 } from './bench/plotter-t3.mjs';

const RUNS = 3;
const OUTB = join(HERE, 'out', 'bench');
const SRC = join(HERE, 'bench');
const tStart = performance.now();
const rows = [];
const failures = [];

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const spread = (xs) => `${Math.min(...xs).toFixed(2)}–${Math.max(...xs).toFixed(2)}`;
const us = (s) => `${(s * 1e6).toFixed(2)} µs`;
const ns = (s) => `${(s * 1e9).toFixed(2)} ns`;

// --- checks, computed here from the generator's definitions and the input files ---------------------------------

/** T1: the rise time a tool reports against the one the generator implies at the levels that tool used. */
function checkT1(rise, ref10, ref90) {
  const w = 2 * Math.PI * 10e3;
  const implied = (Math.asin(ref90 / 0.7) - Math.asin(ref10 / 0.7)) / w;
  const err = Math.abs(rise - implied) / implied;
  const vsMinMax = (rise - T1.rise1090) / T1.rise1090;
  return {
    ok: Number.isFinite(rise) && err < 0.005,
    how: `${us(rise)}; generator at its levels ${ref10.toFixed(4)}/${ref90.toFixed(4)} V: ${us(implied)} (${(err * 100).toFixed(2)} %); `
      + `min/max levels give ${us(T1.rise1090)} (${vsMinMax >= 0 ? '+' : ''}${(vsMinMax * 100).toFixed(1)} %)`,
  };
}

const readCsv = (f) => readFileSync(join(BENCH, f), 'utf8').trim().split('\n').slice(1).map((l) => l.split(',').map(Number));
const capA = readCsv(T3.files[0]);
const capB = readCsv(T3.files[1]);
/** RMS of B (shifted back by `offset`, linear interpolation) minus A, computed here independently. */
function diffRms(offset) {
  let s = 0, n = 0;
  for (const [t, a] of capA) {
    const x = (t + offset) / T3.dt;
    const i = Math.floor(x);
    if (i < 0 || i + 1 >= capB.length) continue;
    const b = capB[i][1] + (x - i) * (capB[i + 1][1] - capB[i][1]);
    s += (b - a) ** 2; n++;
  }
  return Math.sqrt(s / n);
}
/** T3: the offset found against the true one (within one sample), and the difference's RMS against diffRms. */
function checkT3(offset, rms) {
  const err = offset - T3.offset;
  const want = diffRms(offset);
  const unaligned = diffRms(0);
  const ok = Math.abs(err) <= T3.dt && Math.abs(rms - want) / want < 0.1;
  return { ok, how: `offset ${ns(offset)} (true ${ns(T3.offset)}, ${err >= 0 ? '+' : ''}${ns(err)}); difference RMS ${rms.toFixed(4)} V (expected ${want.toFixed(4)}, unaligned ${unaligned.toFixed(3)})` };
}

/** T2: page width, text sizes and axis labels read from the PDF by bench/check_pdf.py (PyMuPDF). */
function checkPdf(pdf) {
  const r = spawnSync('py', ['-3.14', join(SRC, 'check_pdf.py'), pdf], { encoding: 'utf8' });
  try {
    const j = JSON.parse(r.stdout.trim().split('\n').pop());
    return { ok: j.ok, how: `${j.width_in} × ${j.height_in} in, text ${j.sizes.join('/')} pt, labels "${j.labels.join('", "')}"${j.problems.length ? `; ${j.problems.join('; ')}` : ''}` };
  } catch { return { ok: false, how: `check_pdf.py failed: ${(r.stderr || r.stdout).trim().split('\n').pop()}` }; }
}

// --- line counts of the scripts ------------------------------------------------------------------------------------

/** Non-blank, non-comment lines, without the lines marked as bench reporting; the reader block counted apart. */
function countLines(file, c) {
  let reader = 0, task = 0, inReader = false;
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const l = raw.trim();
    if (l.startsWith(`${c} reader`)) { inReader = true; continue; }
    if (l.startsWith(`${c} task`)) { inReader = false; continue; }
    if (!l || l.startsWith(c) || l.endsWith(`${c} bench`)) continue;
    if (inReader) reader++; else task++;
  }
  return { task, reader };
}
const linesText = ({ task, reader }) => (reader ? `${task} lines + ${reader} reader` : `${task} lines`);

// --- machine ---------------------------------------------------------------------------------------------------------

function toolVersion(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: true });
  return r.status === 0 ? r.stdout.trim() : null;
}
const pyVer = toolVersion('py', ['-3.14', '-c', '"import sys,numpy,pandas,matplotlib,pymupdf;print(sys.version.split()[0],\'numpy\',numpy.__version__,\'pandas\',pandas.__version__,\'matplotlib\',matplotlib.__version__,\'PyMuPDF\',pymupdf.__version__)"']);
const hasMatlab = spawnSync('where', ['matlab'], { encoding: 'utf8', shell: true }).status === 0;
const excelExe = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE';
const excelVer = existsSync(excelExe)
  ? toolVersion('powershell', ['-NoProfile', '-Command', `"(Get-Item '${excelExe}').VersionInfo.ProductVersion"`]) : null;
const ltspiceExe = join(os.homedir(), 'AppData', 'Local', 'Programs', 'ADI', 'LTspice', 'LTspice.exe');
const ltspiceVer = existsSync(ltspiceExe)
  ? toolVersion('powershell', ['-NoProfile', '-Command', `"(Get-Item '${ltspiceExe}').VersionInfo.ProductVersion"`]) : null;
const machine = {
  date: new Date().toISOString().slice(0, 10),
  cpu: `${os.cpus()[0].model.trim()} (${os.cpus().length} threads)`,
  ram: `${Math.round(os.totalmem() / 2 ** 30)} GB`,
  os: `${os.version()} ${os.release()}`,
  node: process.version,
  python: pyVer ?? 'absent',
  matlab: hasMatlab ? '(from the T1 run)' : 'absent',
  excel: excelVer ? `${excelVer} (not opened)` : 'absent',
  ltspice: ltspiceVer ? `${ltspiceVer} (not opened; steps from documentation)` : 'absent (steps from documentation)',
};

// --- inputs ------------------------------------------------------------------------------------------------------------

if (!existsSync(RAW50)) { console.log('gen-raw-50MB.raw is missing: run npm run fixtures first.'); process.exit(1); }
writeBenchData();
mkdirSync(OUTB, { recursive: true });

// --- the plotter -------------------------------------------------------------------------------------------------------

const site = await startSite(process.argv[2]);
const br = await launchBrowser();
machine.browser = `${br.name} ${br.version} headless (playwright-core)`;
console.log(`=== plotter sessions in ${machine.browser} against ${site.base}`);
try {
  const sessions = [
    ['T1', () => plotterT1(br.browser, site.base), (r) => {
      // The page's levels come from its histogram; with max = 0.7 V, Overshoot = (0.7 − high) / (2·high).
      const high = 0.7 / (1 + (2 * r.overshootPct) / 100);
      return { ...checkT1(r.rise, -0.8 * high, 0.8 * high), value: r.riseText };
    }],
    ['T2', (i) => plotterT2(br.browser, site.base, OUTB, i), (r) => ({ ...checkPdf(r.pdf), value: r.pdf })],
    ['T3', () => plotterT3(br.browser, site.base), (r) => ({ ...checkT3(r.delay, r.rms), value: r.delayText })],
  ];
  for (const [task, run, check] of sessions) {
    const res = [];
    for (let i = 1; i <= RUNS; i++) {
      try {
        const r = await run(i);
        r.check = check(r);
        res.push(r);
        console.log(`  ${task} run ${i}: ${r.s.count()} actions, page work ${(r.s.workMs() / 1000).toFixed(2)} s, ${r.check.ok ? 'output OK' : 'output NOT as asked'}`);
      } catch (e) {
        failures.push(`plotter ${task} run ${i}: ${String(e.message).split('\n')[0]}`);
        console.log(`  ${task} run ${i}: BROKE ${String(e.message).split('\n')[0]}`);
      }
    }
    if (!res.length) { rows.push({ task, side: 'Plotter', amount: '—', time: 'broke', checked: 'no', notes: 'session failed' }); continue; }
    const work = res.map((r) => r.s.workMs() / 1000);
    const last = res[res.length - 1];
    const parts = last.s.work.map((w) => `${w.label} ${(median(res.map((r) => r.s.work.find((x) => x.label === w.label)?.ms ?? 0)) / 1000).toFixed(2)} s`).join(', ');
    rows.push({
      task, side: 'Plotter',
      amount: `${last.s.count()} actions`,
      time: `${median(work).toFixed(2)} s page work (timed, median of ${res.length}, ${spread(work)})`,
      checked: `${res.every((r) => r.check.ok) ? 'yes' : 'NO'}: ${last.check.how}`,
      notes: parts,
      actions: last.s.actions,
      runs: res.map((r) => ({ work: r.s.work, wallMs: r.wallMs, check: r.check })),
    });
  }
} finally {
  await br.browser.close().catch(() => {});
  site.stop();
}

// --- Python + matplotlib -----------------------------------------------------------------------------------------------

const scriptArgs = {
  T1: [RAW50, OUTB],
  T2: [join(BENCH, T2.file), OUTB],
  T3: [join(BENCH, T3.files[0]), join(BENCH, T3.files[1]), OUTB],
};
const parseBench = (out) => { const l = out.split('\n').find((x) => x.startsWith('BENCH ')); return l ? JSON.parse(l.slice(6)) : null; };
const checkScript = (task, j) => (task === 'T1' ? checkT1(j.rise_s, j.ref10, j.ref90) : task === 'T2' ? checkPdf(j.pdf) : checkT3(j.offset_s, j.diff_rms));

function runScripts(side, file, launch) {
  for (const task of ['T1', 'T2', 'T3']) {
    const src = join(SRC, `${task.toLowerCase()}.${file}`);
    const res = [];
    for (let i = 1; i <= RUNS; i++) {
      const t0 = performance.now();
      const r = launch(src, task);
      const wall = (performance.now() - t0) / 1000;
      const j = r.status === 0 ? parseBench(r.stdout) : null;
      if (!j) { failures.push(`${side} ${task} run ${i}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' ')}`); continue; }
      if (j.version) machine.matlab = j.version;
      j.check = checkScript(task, j);
      if (!j.check.ok) failures.push(`${side} ${task} run ${i}: output check failed: ${j.check.how}`);
      res.push({ wall, ...j });
      console.log(`  ${task} run ${i}: ${wall.toFixed(1)} s, ${j.check.ok ? 'output OK' : 'output NOT as asked'}`);
    }
    const lines = countLines(src, file === 'py' ? '#' : '%');
    if (!res.length) { rows.push({ task, side, amount: linesText(lines), time: 'broke', checked: 'no', notes: '' }); continue; }
    const wall = res.map((x) => x.wall), work = res.map((x) => x.work_s);
    const start = side === 'MATLAB' ? res.map((x) => x.wall - x.work_s) : res.map((x) => x.start_s);
    rows.push({
      task, side, amount: linesText(lines),
      time: `${median(wall).toFixed(2)} s in all, ${median(work).toFixed(2)} s work (timed, median of ${res.length}, ${spread(wall)} s)`,
      checked: `${res.every((x) => x.check.ok) ? 'yes' : 'NO'}: ${res[res.length - 1].check.how}`,
      notes: `start-up ${median(start).toFixed(2)} s (${side === 'MATLAB' ? 'matlab -batch to the script' : 'interpreter and imports'})`,
      runs: res,
    });
  }
}

const pyCheck = spawnSync('py', ['-3.14', '--version'], { encoding: 'utf8' });
if (pyCheck.status === 0) {
  console.log('=== Python + matplotlib (py -3.14, MPLBACKEND=Agg)');
  runScripts('Python', 'py', (src, task) => spawnSync('py', ['-3.14', src, ...scriptArgs[task]], {
    encoding: 'utf8', env: { ...process.env, MPLBACKEND: 'Agg' }, timeout: 300000,
  }));
} else for (const task of ['T1', 'T2', 'T3']) rows.push({ task, side: 'Python', amount: '—', time: 'skipped', checked: '—', notes: 'py -3.14 not found' });

if (hasMatlab) {
  console.log('=== MATLAB (matlab -batch, one process per run)');
  runScripts('MATLAB', 'm', (src, task) => {
    const args = scriptArgs[task].map((a) => `'${a}'`).join(', ');
    return spawnSync(`matlab -batch "cd('${SRC}'); ${task.toLowerCase()}(${args})"`, { encoding: 'utf8', shell: true, timeout: 300000 });
  });
} else for (const task of ['T1', 'T2', 'T3']) rows.push({ task, side: 'MATLAB', amount: '—', time: 'skipped', checked: '—', notes: 'matlab not on PATH' });

// --- counted steps -----------------------------------------------------------------------------------------------------

for (const [key, m] of Object.entries(MANUAL)) {
  const [task, side] = key.split('/');
  rows.push({ task, side: side === 'LTspice' ? 'LTspice viewer' : side, amount: `${manualCount(key)} actions`, time: 'counted, not timed', checked: 'no (not run)', notes: `${m.source}. Missing: ${m.missing}`, actions: m.steps });
}

// --- table -------------------------------------------------------------------------------------------------------------

const order = ['Plotter', 'Python', 'MATLAB', 'Excel', 'LTspice viewer'];
rows.sort((a, b) => a.task.localeCompare(b.task) || order.indexOf(a.side) - order.indexOf(b.side));
console.log('\n=== Benchmark (research.md §6)');
for (const [k, v] of Object.entries(machine)) console.log(`${k.padEnd(8)} ${v}`);
console.log('');
for (const r of rows) {
  console.log(`${r.task} ${r.side.padEnd(15)} ${r.amount.padEnd(22)} ${r.time}`);
  console.log(`${' '.repeat(19)}checked: ${r.checked}`);
  if (r.notes) console.log(`${' '.repeat(19)}${r.notes}`);
}
writeFileSync(join(OUTB, 'results.json'), JSON.stringify({ machine, rows, failures }, null, 2));
console.log(`\n${failures.length ? `FAILED ${failures.length}:\n  ${failures.join('\n  ')}` : 'All script outputs passed their checks.'}`);
console.log(`npm run bench took ${((performance.now() - tStart) / 1000).toFixed(0)} s; results in out/bench/results.json`);
process.exit(failures.length ? 1 : 0);
