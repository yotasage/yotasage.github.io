// Real fixtures made by the workstation's own tools (docs/plotter/test-files.md), from the netlists and scripts in
// fixtures/real/ into fixtures/out/real/ (git-ignored). Each tool that is missing is skipped with a note; nothing
// fails. Tools are found by known install paths and PATH only; nothing searches the home or OneDrive folders.
// Writes fixtures/out/real/made.json (what was made or skipped and why) for check.mjs.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, 'real');
const OUT = join(here, 'out', 'real');
const win = process.platform === 'win32';
mkdirSync(OUT, { recursive: true });

const made = {};
const log = (tool, status, note, files = []) => {
  made[tool] = { status, note, files };
  console.log(`${tool.padEnd(9)} ${status.padEnd(8)} ${note}${files.length ? `: ${files.join(', ')}` : ''}`);
};

function onPath(cmd) {
  const r = spawnSync(win ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : null;
}
const run = (exe, args, opts) => spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, ...opts });
const listNew = (dir, ext) => readdirSync(dir).filter((f) => ext.some((e) => f.endsWith(e)) && statSync(join(dir, f)).size > 0);

// --- LTspice ---------------------------------------------------------------------------------------------
// `LTspice.exe -b <net>` writes <net>.raw (binary, UTF-16LE header), <net>.op.raw and <net>.log beside the netlist;
// `-ascii` writes the .raw as single-byte text with CRLF. Each netlist is copied into a temporary work folder under
// the name of its output, run there (up to 120 s), and only the .raw (and the stepped run's .log) is kept.
{
  const paths = win
    ? [join(process.env.LOCALAPPDATA ?? '', 'Programs', 'ADI', 'LTspice', 'LTspice.exe'), 'C:\\Program Files\\ADI\\LTspice\\LTspice.exe']
    : [];
  const exe = paths.find((p) => existsSync(p));
  if (!exe) log('LTspice', 'skipped', 'not installed (%LOCALAPPDATA%\\Programs\\ADI\\LTspice or C:\\Program Files\\ADI\\LTspice); gen-raw-50MB imitates its binary format');
  else {
    const work = join(OUT, 'ltspice-work');
    rmSync(work, { recursive: true, force: true });
    mkdirSync(work, { recursive: true });
    const jobs = [
      ['lt_rc_tran', 'ltspice_tran', []],
      ['lt_rc_tran', 'ltspice_tran_ascii', ['-ascii']],
      ['lt_rlc_tran', 'ltspice_rlc_double', []],
      ['lt_rc_ac', 'ltspice_ac', []],
      ['lt_rc_step', 'ltspice_step', [], ['.log']],
      // N2a: R = 1k, 2k, 4.7k, 10k (transient, binary and ASCII) and R × C (AC, 8 runs), each with its .log.
      ['lt_rc_step4', 'ltspice_step4', [], ['.log']],
      ['lt_rc_step4', 'ltspice_step4_ascii', ['-ascii'], ['.log']],
      ['lt_rc_step4_ac', 'ltspice_step4_ac', [], ['.log']],
      ['lt_rc_long', 'ltspice_long', []],
    ];
    const files = [];
    const errs = [];
    const t0 = performance.now();
    for (const [net, name, flags, keep = []] of jobs) {
      const target = join(OUT, `${name}.raw`);
      rmSync(target, { force: true });
      const netFile = join(work, `${name}.net`);
      copyFileSync(join(SRC, `${net}.net`), netFile);
      const r = run(exe, ['-b', ...flags, netFile], { cwd: work, timeout: 120_000 });
      const raw = join(work, `${name}.raw`);
      if (r.status === 0 && existsSync(raw) && statSync(raw).size > 0) {
        copyFileSync(raw, target);
        files.push(`${name}.raw`);
        for (const ext of keep) {
          copyFileSync(join(work, `${name}${ext}`), join(OUT, `${name}${ext}`));
          files.push(`${name}${ext}`);
        }
      } else errs.push(`${name}: exit ${r.status} ${r.error?.message ?? ''}`.trim());
    }
    rmSync(work, { recursive: true, force: true });
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    log('LTspice', errs.length ? 'partial' : 'made', errs.length ? errs.join('; ') : `${exe} (${secs} s)`, files);
  }
}

// --- ngspice ---------------------------------------------------------------------------------------------
{
  const exe = [win ? 'C:\\Spice64\\bin\\ngspice_con.exe' : null, onPath(win ? 'ngspice_con' : 'ngspice')].find((p) => p && existsSync(p));
  if (!exe) log('ngspice', 'skipped', 'ngspice not found (C:\\Spice64\\bin\\ngspice_con.exe or PATH)');
  else {
    const files = [];
    const errs = [];
    const asciiDir = join(OUT, 'ngspice-ascii');
    const binDir = join(OUT, 'ngspice-bin');
    for (const d of [asciiDir, binDir]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); }
    // The Windows build's spinit sets filetype=ascii; a .spiceinit in the working folder switches to binary.
    writeFileSync(join(asciiDir, '.spiceinit'), 'set filetype=ascii\n');
    writeFileSync(join(binDir, '.spiceinit'), 'set filetype=binary\n');
    for (const [dir, kind] of [[asciiDir, 'ascii'], [binDir, 'binary']]) {
      for (const net of ['rc_tran', 'rc_ac']) {
        const outFile = join(OUT, `ngspice_${net.slice(3)}_${kind}.raw`);
        rmSync(outFile, { force: true });
        const r = run(exe, ['-b', '-r', outFile, join(SRC, `${net}.cir`)], { cwd: dir, timeout: 60_000 });
        if (existsSync(outFile) && statSync(outFile).size > 0) files.push(`ngspice_${net.slice(3)}_${kind}.raw`);
        else errs.push(`${net} ${kind}: exit ${r.status} ${r.error?.message ?? ''}`.trim());
      }
    }
    const loopFile = join(asciiDir, 'ngspice_loop_ascii.raw');
    const r = run(exe, ['-b', join(SRC, 'rc_loop.cir')], { cwd: asciiDir, timeout: 60_000 });
    if (existsSync(loopFile)) {
      copyFileSync(loopFile, join(OUT, 'ngspice_loop_ascii.raw'));
      files.push('ngspice_loop_ascii.raw');
    } else errs.push(`rc_loop: exit ${r.status}`);
    for (const d of [asciiDir, binDir]) rmSync(d, { recursive: true, force: true });
    log('ngspice', errs.length ? 'partial' : 'made', errs.length ? errs.join('; ') : exe, files);
  }
}

// --- MATLAB ----------------------------------------------------------------------------------------------
{
  const exe = onPath('matlab');
  if (!exe) log('MATLAB', 'skipped', 'matlab not on PATH');
  else {
    const fwd = (p) => p.replace(/\\/g, '/');
    const t0 = performance.now();
    const r = run(exe, ['-batch', `cd('${fwd(SRC)}'); mkmat('${fwd(OUT)}')`], { timeout: 240_000 });
    const files = ['matlab_v6.mat', 'matlab_v7.mat', 'matlab_v73.mat'].filter((f) => existsSync(join(OUT, f)));
    const secs = ((performance.now() - t0) / 1000).toFixed(0);
    log('MATLAB', files.length === 3 ? 'made' : 'partial',
      files.length === 3 ? `${exe} (${secs} s)` : `exit ${r.status} ${r.error?.message ?? ''} ${(r.stderr ?? '').slice(0, 200)}`, files);
  }
}

// --- Python ----------------------------------------------------------------------------------------------
{
  const candidates = win ? [['py', ['-3.14']], ['py', []], ['python', []]] : [['python3', []], ['python', []]];
  let py = null;
  for (const [cmd, pre] of candidates) {
    const r = run(cmd, [...pre, '-c', 'import numpy; print(numpy.__version__)'], { timeout: 30_000 });
    if (r.status === 0) { py = [cmd, pre]; break; }
  }
  if (!py) log('Python', 'skipped', 'no Python with numpy found (py -3.14, python3, python)');
  else {
    const r = run(py[0], [...py[1], join(SRC, 'make_real.py'), OUT], { timeout: 120_000 });
    if (r.status !== 0) log('Python', 'partial', `exit ${r.status}: ${(r.stderr ?? '').trim().slice(-300)}`);
    else {
      const res = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
      log('Python', 'made', `${py[0]} ${py[1].join(' ')}${res.notes.length ? `; ${res.notes.join('; ')}` : ''}`.trim(), res.files);
    }
  }
}

writeFileSync(join(OUT, 'made.json'), `${JSON.stringify(made, null, 2)}\n`);
console.log(`made.json and ${listNew(OUT, ['.raw', '.mat', '.npy', '.npz', '.wav', '.csv', '.h5', '.parquet', '.tdms']).length} files in ${OUT}`);
