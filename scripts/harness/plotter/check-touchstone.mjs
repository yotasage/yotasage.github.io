// N1d-5: the Touchstone reader (lib/waveforms/touchstone.ts) and the R&S VNA ASCII export (lib/waveforms/znbCsv.ts).
// 1. The synthetic set of fixtures/touchstone.mjs, read whole (parseWaveformText) and through streamWaveform:
//    frequencies exact, every trace's name, unit and values within 1e-12 relative of the complex truth that made
//    the file, the source fields (ports, reference, matrix format, data order, noise) and the reader's name.
// 2. Hostile files refused with a message saying why.
// 3. The public scikit-rf files (fixtures/public-manifest.json, `npm run public`): against scikit-rf when
//    `python -E -P -c "import skrf"` works (never installed by the harness), else against ref-touchstone.py (the
//    standard library only, run with -I: a separate reading of the version 1 files) and the Touchstone 2.0 specification's own pairs (ex_5 Full = ex_6
//    Lower, ex_7 v2 Z = ex_9 v1 normalised Z, ex_17 v2 = ex_18 v1 with the noise block left out), plus the
//    hand-computed values of ex_2 and ex_13. A missing download is a SKIP.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import { touchstoneHostile, touchstoneSet, znbCsvSet } from './fixtures/touchstone.mjs';
import { publicFiles } from './fixtures/public.mjs';
import { expect, HERE, loaders, section, skip } from './lib.mjs';

const stream = importedStream.default ?? importedStream;
const TOL = 1e-12;
const near = (a, b) => Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b)) || (a === b);

/** Problems of dataset `ds` against `want` (x exact, traces within TOL). */
function compare(tag, ds, want, wrapDeg = false) {
  const p = [];
  if (ds.x.length !== want.x.length) return [`${tag}: ${ds.x.length} points, want ${want.x.length}`];
  for (let k = 0; k < want.x.length; k++) if (ds.x[k] !== want.x[k]) { p.push(`${tag}: x[${k}] ${ds.x[k]} ≠ ${want.x[k]}`); break; }
  const names = ds.channels.map((c) => c.name);
  const wantNames = want.traces.map((t) => t.name);
  if (names.join('|') !== wantNames.join('|')) p.push(`${tag}: traces ${names.slice(0, 6).join(', ')}… want ${wantNames.slice(0, 6).join(', ')}…`);
  for (let t = 0; t < want.traces.length && t < ds.channels.length; t++) {
    const c = ds.channels[t];
    const w = want.traces[t];
    if (c.unit !== w.unit) p.push(`${tag} ${w.name}: unit "${c.unit}" want "${w.unit}"`);
    for (let k = 0; k < w.values.length; k++) {
      const a = c.values[k];
      const b = wrapDeg && w.unit === 'deg' ? a - ((((a - w.values[k]) % 360) + 540) % 360 - 180) : w.values[k];
      if (!near(a, b)) { p.push(`${tag} ${w.name}[${k}]: ${c.values[k]} want ${w.values[k]}`); break; }
    }
  }
  const si = ds.sourceInfo;
  if (!si || si.reader !== want.reader) p.push(`${tag}: reader ${si?.reader}`);
  const fields = Object.fromEntries((si?.fields ?? []).map((f) => [f.key, f.value]));
  for (const [k, v] of Object.entries(want.fields)) if (fields[k] !== v) p.push(`${tag}: field ${k} "${fields[k]}" want "${v}"`);
  if (want.instrument && si?.instrument?.vendor !== want.instrument) p.push(`${tag}: instrument ${JSON.stringify(si?.instrument)}`);
  if (ds.format !== want.format) p.push(`${tag}: format ${ds.format}`);
  return p;
}

async function synthetic() {
  const set = [...touchstoneSet(), ...znbCsvSet()];
  const p = [];
  let traces = 0;
  for (const e of set) {
    let whole;
    try {
      whole = loaders.parseWaveformText(e.text, e.name, {});
    } catch (err) {
      p.push(`${e.name}: refused: ${err.message}`);
      continue;
    }
    p.push(...compare(`${e.name} (whole)`, whole, e.want));
    const bytes = new TextEncoder().encode(e.text);
    try {
      const r = await stream.streamWaveform(stream.byteSource(bytes), e.name, {}, { chunkBytes: 4093 });
      p.push(...compare(`${e.name} (stream)`, r.ds, e.want));
    } catch (err) {
      p.push(`${e.name} (stream): refused: ${err.message}`);
    }
    traces += e.want.traces.length;
  }
  expect('synthetic Touchstone and ZNB CSV files read as written (12_21, Lower, Upper, Y, Z, H, G, v1/v2 normalisation, noise, wrapped rows, 11 ports, decimal comma), whole and streamed', p, `${set.length} files, ${traces} traces within ${TOL} relative, frequencies exact`);
  const noise = loaders.parseWaveformText(set.find((e) => e.name === 't1-noise.s2p').text, 't1-noise.s2p', {});
  expect('a version 1 noise block is left out with a warning', noise.warnings.some((w) => /noise parameters \(3 point/.test(w)) ? [] : [`warnings ${JSON.stringify(noise.warnings)}`], noise.warnings[0] ?? '');
}

function hostile() {
  const p = [];
  for (const h of touchstoneHostile()) {
    try {
      loaders.parseWaveformText(h.text, h.name, {});
      p.push(`${h.name}: read`);
    } catch (err) {
      if (!h.words.test(err.message)) p.push(`${h.name}: "${err.message}"`);
    }
  }
  expect('hostile and broken Touchstone files refused with the reason', p, `${touchstoneHostile().length} files`);
}

function findPython() {
  const cands = process.platform === 'win32' ? [['C:/Python314/python.exe', []], ['py', ['-3.14']], ['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]];
  for (const [cmd, pre] of cands) {
    if (cmd.includes('/') && !existsSync(cmd)) continue;
    const r = spawnSync(cmd, [...pre, '-I', '-c', 'import json, math'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    if (r.status === 0) return [cmd, pre];
  }
  return null;
}

/** The channels of a reference (row-major entries, or the 2-port order S11 S21 S12 S22) as the reader lays them. */
function refTraces(ref) {
  const N = ref.ports;
  const order = N === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : Array.from({ length: N * N }, (_, k) => [Math.floor(k / N), k % N]);
  const sep = N > 9 ? '_' : '';
  const out = [];
  for (const [i, j] of order) {
    const e = ref.entries[i * N + j];
    out.push({ name: `S${i + 1}${sep}${j + 1} [dB]`, unit: 'dB', values: e.db }, { name: `S${i + 1}${sep}${j + 1} [deg]`, unit: 'deg', values: e.deg });
  }
  return out;
}

function publicSet() {
  const all = publicFiles().filter((e) => e.src.id === 'skrf');
  const ok = all.filter((e) => e.state === 'ok');
  if (ok.length === 0) return skip('public Touchstone files (scikit-rf)', 'none downloaded (npm run public)');
  const byName = new Map(ok.map((e) => [basename(e.path), e.path]));
  const read = (n) => loaders.parseWaveformText(readFileSync(byName.get(n), 'utf8'), n, {});
  const py = findPython();
  // scikit-rf would live in the user's site-packages, which `-I` leaves out: `-E -P` as the brief of N1d-5 says.
  const skrf = py && spawnSync(py[0], [...py[1], '-E', '-P', '-c', 'import skrf'], { encoding: 'utf8', timeout: 60_000, windowsHide: true }).status === 0;
  if (!skrf) skip('public Touchstone files against scikit-rf', 'scikit-rf is not installed (not installed by the harness; needs the owner\'s approval): the plain-Python reference and the specification pairs used instead');

  // Version 1 S-parameter files against the numpy reference (or scikit-rf).
  const v1 = ok.filter((e) => /\.s\d+p$/i.test(e.path) && !/ex_\d+/.test(e.path)).map((e) => e.path);
  if (!py) skip('public version 1 files against the plain-Python reference', 'Python not found');
  else {
    const r = spawnSync(py[0], [...py[1], ...(skrf ? ['-E', '-P'] : ['-I']), join(HERE, 'ref-touchstone.py'), skrf ? 'skrf' : 'plain', ...v1], { encoding: 'utf8', timeout: 180_000, windowsHide: true, maxBuffer: 256 << 20 });
    let refs = null;
    try { refs = JSON.parse((r.stdout ?? '').trim().split('\n').pop()); } catch { /* below */ }
    if (!refs) expect('public version 1 files against the reference', [`ref-touchstone.py failed: ${(r.stderr ?? '').trim().split('\n').pop()}`]);
    else {
      const p = [];
      let pts = 0;
      let refused = 0;
      for (const ref of refs.files) {
        const n = basename(ref.path);
        let ds;
        try { ds = read(n); } catch (err) {
          if (ref.points < 2) { refused++; continue; }
          p.push(`${n}: refused: ${err.message}`);
          continue;
        }
        if (ref.points < 2) { p.push(`${n}: read, but has ${ref.points} point(s)`); continue; }
        if (ref.param !== 'S') continue;
        p.push(...compare(n, ds, { x: ref.freq, traces: refTraces(ref), fields: { Ports: String(ref.ports) }, format: 'touchstone', reader: 'touchstone' }, skrf));
        pts += ref.points;
      }
      expect(`public version 1 S-parameter files against ${refs.reader}`, p, `${refs.files.length - refused} files, ${pts} points within ${TOL} relative (${refused} one-point file(s) refused as expected)`);
    }
  }

  // The Touchstone 2.0 specification's examples (scikit-rf's copies): pairs that must agree, and hand values.
  const need = ['ex_2.ts', 'ex_5.ts', 'ex_6.ts', 'ex_7.ts', 'ex_9.s1p', 'ex_10.ts', 'ex_13.s2p', 'ex_17.ts', 'ex_18.s2p', 'RS_ZNB8.s4p'];
  const missing = need.filter((n) => !byName.has(n));
  if (missing.length) return skip('Touchstone 2.0 specification examples', `not downloaded: ${missing.join(', ')}`);
  const p = [];
  const same = (a, b, what) => {
    const A = read(a);
    const B = read(b);
    if (A.x.join() !== B.x.join()) p.push(`${a} vs ${b}: frequencies differ`);
    if (A.channels.length !== B.channels.length) return p.push(`${a} vs ${b}: ${A.channels.length} vs ${B.channels.length} traces`);
    A.channels.forEach((c, i) => {
      if (c.name !== B.channels[i].name || c.unit !== B.channels[i].unit) p.push(`${a} vs ${b}: ${c.name} vs ${B.channels[i].name}`);
      for (let k = 0; k < c.values.length; k++) if (!near(c.values[k], B.channels[i].values[k])) { p.push(`${a} vs ${b} (${what}) ${c.name}[${k}]: ${c.values[k]} vs ${B.channels[i].values[k]}`); break; }
    });
  };
  same('ex_5.ts', 'ex_6.ts', 'Full vs Lower');
  same('ex_7.ts', 'ex_9.s1p', 'v2 Z vs v1 normalised Z');
  same('ex_7.ts', 'ex_10.ts', 'same file');
  same('ex_17.ts', 'ex_18.s2p', 'v2 vs v1 with noise');
  // ex_2: 1-port Z MA in MHz, unnormalised (v2): |Z| 11..15 Ω, 10..50 deg.
  const e2 = read('ex_2.ts');
  if (e2.x.join() !== '1000000,2000000,3000000,4000000,5000000' || e2.channels[0].name !== 'Z11 [Ω]' || e2.channels[0].values.join() !== '11,12,13,14,15' || e2.channels[1].values.join() !== '10,20,30,40,50') p.push(`ex_2: ${e2.x.join()} ${e2.channels.map((c) => `${c.name}=${[...c.values].join(' ')}`).join('; ')}`);
  // ex_13: RI 2-port in GHz; S11 at 1 GHz = 0.3926 - j0.1211, S21 = -0.0003 - j0.0021.
  const e13 = read('ex_13.s2p');
  const hand = [[0, 20 * Math.log10(Math.hypot(0.3926, -0.1211))], [1, (Math.atan2(-0.1211, 0.3926) * 180) / Math.PI], [2, 20 * Math.log10(Math.hypot(-0.0003, -0.0021))], [3, (Math.atan2(-0.0021, -0.0003) * 180) / Math.PI]];
  if (e13.x[2] !== 10e9) p.push(`ex_13: x[2] ${e13.x[2]}`);
  for (const [c, v] of hand) if (!near(e13.channels[c].values[0], v)) p.push(`ex_13 ${e13.channels[c].name}: ${e13.channels[c].values[0]} want ${v}`);
  // ex_17: [Reference] 50 25 kept; RS_ZNB8: the instrument from its *IDN? comment.
  const ref17 = e2 && read('ex_17.ts').sourceInfo.fields.find((f) => f.key === 'Reference')?.value;
  if (ref17 !== '50, 25') p.push(`ex_17 reference "${ref17}"`);
  const znb = read('RS_ZNB8.s4p');
  const ins = znb.sourceInfo.instrument;
  if (ins?.vendor !== 'Rohde & Schwarz' || ins.family !== 'ZNB' || ins.model !== 'ZNB8-4Port' || ins.firmware !== '2.82' || znb.channels.length !== 32 || znb.x.length !== 1001) p.push(`RS_ZNB8: ${JSON.stringify(ins)}, ${znb.channels.length} traces, ${znb.x.length} points`);
  expect('Touchstone 2.0 specification examples: Full = Lower, v2 Z = v1 normalised Z, v2 = v1 with noise, hand values of ex_2 and ex_13, per-port reference, the ZNB8 instrument', p, `${need.length} files`);
}

export async function runTouchstoneChecks() {
  section('Touchstone and R&S VNA CSV (N1d-5)');
  await synthetic();
  hostile();
  publicSet();
}
