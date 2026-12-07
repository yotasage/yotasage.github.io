// N2a (docs/plotter/notes-N2a.md): synthetic families for the checks, beside the real LTspice `.step` files that
// make-real.mjs makes. An RC low-pass step response per R, each run on an X grid of its own:
// - `ngspiceAppended(rs, mode)`: one ngspice-style `.raw` (ASCII header, binary float64 or ASCII values) with one full
//   header and body per run, as ngspice's `set appendwrite` loops write it;
// - `separateRaws(rs)`: one ngspice-style binary `.raw` per R (several files of one circuit).
// `node fixtures/sweeps.mjs` writes them into fixtures/out/sweeps/ (git-ignored); the checks make them in memory.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RC_C = 100e-9;
export const RC_RS = [1000, 2000, 4700, 10000];

/** Run k of R: points at uneven steps (the k-th run has 40 + 9k points over 4 RC of the largest R). */
export function rcRun(R, k) {
  const n = 40 + 9 * k;
  const x = new Float64Array(n);
  const vin = new Float64Array(n);
  const vout = new Float64Array(n);
  const span = 4 * RC_RS[RC_RS.length - 1] * RC_C;
  for (let i = 0; i < n; i++) {
    const t = (span * (i + 0.3 * Math.sin(i * (k + 1)) * (i > 0 && i < n - 1 ? 1 : 0))) / (n - 1);
    x[i] = t;
    vin[i] = 1;
    vout[i] = 1 - Math.exp(-t / (R * RC_C));
  }
  return { x, cols: [vin, vout] };
}

const NAMES = ['time', 'v(in)', 'v(out)'];
const latin = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const cat = (parts) => {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

function block(run, mode, title) {
  const n = run.x.length;
  const vars = NAMES.map((v, i) => `\t${i}\t${v}\t${i === 0 ? 'time' : 'voltage'}`).join('\n');
  const head = `Title: ${title}\nDate: Mon Dec  7 12:00:00  2026\nPlotname: Transient Analysis\nFlags: real\nNo. Variables: ${NAMES.length}\nNo. Points: ${n}\nVariables:\n${vars}\n${mode === 'binary' ? 'Binary:' : 'Values:'}\n`;
  if (mode === 'ascii') {
    let s = head;
    for (let i = 0; i < n; i++) s += ` ${i}\t${run.x[i].toExponential(15)}\n${run.cols.map((c) => `\t${c[i].toExponential(15)}\n`).join('')}\n`;
    return latin(s);
  }
  const body = new DataView(new ArrayBuffer(n * NAMES.length * 8));
  let pos = 0;
  for (let i = 0; i < n; i++) {
    body.setFloat64(pos, run.x[i], true);
    pos += 8;
    for (const c of run.cols) {
      body.setFloat64(pos, c[i], true);
      pos += 8;
    }
  }
  return cat([latin(head), new Uint8Array(body.buffer)]);
}

export function ngspiceAppended(rs = RC_RS, mode = 'binary') {
  return { runs: rs.map((R, k) => rcRun(R, k)), bytes: cat(rs.map((R, k) => block(rcRun(R, k), mode, '* rc loop (plotter harness, N2a)'))) };
}

export function separateRaws(rs = RC_RS) {
  return rs.map((R, k) => ({ name: `rc_R${R}.raw`, run: rcRun(R, k), bytes: block(rcRun(R, k), 'binary', `* rc R=${R} (plotter harness, N2a)`) }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(dirname(fileURLToPath(import.meta.url)), 'out', 'sweeps');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'ngspice_appended_binary.raw'), ngspiceAppended(RC_RS, 'binary').bytes);
  writeFileSync(join(out, 'ngspice_appended_ascii.raw'), ngspiceAppended(RC_RS, 'ascii').bytes);
  for (const f of separateRaws()) writeFileSync(join(out, f.name), f.bytes);
  console.log(`wrote ${2 + RC_RS.length} files into ${out}`);
}
