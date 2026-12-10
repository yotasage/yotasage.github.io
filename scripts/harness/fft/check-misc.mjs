// A-DENS, A-RESAMPLE, A-READ, the hostile records (no crash) and the engine-only security checks of (A-EXPORT is check-report.mjs since E2a)
// docs/fft/security.md §3 (hostile presets and links, escapes).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as importedOpen from '../../../lib/fft/data/open.ts';
import * as importedStream from '../../../lib/waveforms/stream/index.ts';
import * as importedTimegrid from '../../../lib/fft/data/timegrid.ts';
import * as importedAnalyze from '../../../lib/fft/metrics/analyze.ts';
import { keysightBinFile, keysightBinSet, ngspiceRawHeader, zipBytes } from '../plotter/fixtures/formats.mjs';
import { isfBytes, tekWfmBytes } from '../plotter/fixtures/tek.mjs';
import { lecroyBytes } from '../plotter/fixtures/lecroy.mjs';
import { tekIqSet } from '../plotter/fixtures/tekiq.mjs';
import { ngspiceAppended } from '../plotter/fixtures/sweeps.mjs';
import * as importedSettings from '../../../lib/fft/state/settings.ts';
import * as importedLink from '../../../lib/fft/state/link.ts';
import * as importedModel from '../../../lib/fft/export/reportModel.ts';
import * as importedText from '../../../lib/fft/export/resultsText.ts';
import * as importedExporters from '../../../lib/fft/export/escape.ts';
import * as importedPlotEscape from '../../../lib/plotter/escape.ts';
import * as importedTestWords from '../../../lib/fft/export/reportTestWords.ts';
import { ALL, guard, row, unwrap } from './lib.mjs';
import { FIXTURES, FS_PP, fixture, forget } from './fixtures/families.mjs';
import { analyse } from './check-tone.mjs';

const OPEN = unwrap(importedOpen);
const STREAM = unwrap(importedStream);
const TG = unwrap(importedTimegrid);
const AN = unwrap(importedAnalyze);
const SET = unwrap(importedSettings);
const LINK = unwrap(importedLink);
const MODEL = unwrap(importedModel);
const RES = unwrap(importedText);
const EXP = unwrap(importedExporters);
const PESC = unwrap(importedPlotEscape);
const WORDS = unwrap(importedTestWords);

const ab = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
const firstDiff = (a, b) => { const i = a.findIndex((v, j) => !Object.is(v, b[j])); return i < 0 ? (a.length === b.length ? '' : `lengths ${a.length} and ${b.length}`) : `sample ${i}: ${a[i]} vs ${b[i]}`; };

function npy(x) {
  let h = `{'descr': '<f8', 'fortran_order': False, 'shape': (${x.length},), }`;
  while ((10 + h.length + 1) % 64) h += ' ';
  h += '\n';
  const out = new Uint8Array(10 + h.length + x.byteLength);
  out.set([0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59, 1, 0, h.length & 255, h.length >> 8]);
  out.set(new TextEncoder().encode(h), 10);
  out.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), 10 + h.length);
  return out;
}
function wav(x, rate, kind) {
  const bytes = kind === 'f32' ? 4 : 2;
  const out = new DataView(new ArrayBuffer(44 + x.length * bytes));
  const tag = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); out.setUint32(4, 36 + x.length * bytes, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, kind === 'f32' ? 3 : 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * bytes, true); out.setUint16(32, bytes, true); out.setUint16(34, bytes * 8, true);
  tag(36, 'data'); out.setUint32(40, x.length * bytes, true);
  for (let i = 0; i < x.length; i++) {
    if (kind === 'f32') out.setFloat32(44 + 4 * i, x[i], true);
    else out.setInt16(44 + 2 * i, Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), true);
  }
  return new Uint8Array(out.buffer);
}
/** An LTspice-style binary .raw: UTF-16LE header, then per point a float64 time and float32 values. */
function ltspiceRaw(t, v) {
  const head = ['Title: * fft harness', 'Date: Mon Dec  7 00:00:00 2026', 'Plotname: Transient Analysis', 'Flags: real forward', 'No. Variables: 2', `No. Points: ${t.length}`, 'Offset:   0.0000000000000000e+000', 'Command: Linear Technology Corporation LTspice XVII', 'Variables:', '\t0\ttime\ttime', '\t1\tV(out)\tvoltage', 'Binary:', ''].join('\n');
  const hb = new Uint8Array(head.length * 2);
  for (let i = 0; i < head.length; i++) { hb[2 * i] = head.charCodeAt(i); hb[2 * i + 1] = 0; }
  const d = new DataView(new ArrayBuffer(t.length * 12));
  for (let i = 0; i < t.length; i++) { d.setFloat64(12 * i, t[i], true); d.setFloat32(12 * i + 8, v[i], true); }
  const out = new Uint8Array(hb.length + d.byteLength);
  out.set(hb); out.set(new Uint8Array(d.buffer), hb.length);
  return out;
}

export async function runMiscChecks({ dens = true, misc = true } = {}) {
  if (dens) await densChecks();
  if (!misc) return;

  // --- A-RESAMPLE ---------------------------------------------------------------------------------------------------
  await guard('A-RESAMPLE', 'tone-nonuniform', () => {
    const fx = fixture('tone-nonuniform');
    const r = analyse(fx);
    const t = fx.truth;
    const lvl = r.tone.dbfs;
    const rs = r.resample;
    row({ budget: 'A-RESAMPLE', fixture: 'tone-nonuniform level', value: lvl, truth: t.dbfs, diff: lvl - t.dbfs, ok: Math.abs(lvl - t.dbfs) <= 0.05, detail: `${rs ? `${rs.method}, ${rs.originalSamples} → ${rs.resampledSamples} samples` : 'not resampled'}; f0 ${(r.tone.refinedFreqHz - t.f0Hz).toExponential(2)} Hz off; window ${r.resolvedWindow}` });
    // Aliases and interpolation products: the largest bin more than 50 bins from the tone and DC, against the tone's
    // power (the tool's own worst spur is the leakage skirt next to the tone, E13, so it is not used here).
    const P = r.spectrum.power, k0 = Math.round(r.tone.refinedFreqHz / r.spectrum.df);
    let top = 0, at = 0, pt = 0;
    for (let k = 0; k < P.length; k++) {
      if (Math.abs(k - k0) <= 50) pt += P[k];
      else if (k > 50 && P[k] > top) { top = P[k]; at = k; }
    }
    const spur = 10 * Math.log10(top / pt);
    row({ budget: 'A-RESAMPLE', fixture: 'tone-nonuniform aliases', value: spur, truth: t.aliasLimitDbc, diff: spur - t.aliasLimitDbc, ok: spur < t.aliasLimitDbc, xfail: XF_RESAMPLE.aliases, detail: `largest bin outside the tone at ${((at * r.spectrum.df) / 1e3).toFixed(2)} kHz (budget: under −100 dBc); the tool's own worst spur is ${r.worstSpur?.dbc.toFixed(1)} dBc at ${r.worstSpur ? (r.worstSpur.freqHz / 1e3).toFixed(2) : '—'} kHz, the skirt (E13)` });
    const span = Math.round((fx.time[fx.time.length - 1] - fx.time[0]) * fx.setup.fs) + 1;
    row({ budget: 'A-RESAMPLE', fixture: 'tone-nonuniform whole record', value: rs?.resampledSamples ?? null, truth: span, ok: !!rs && rs.resampledSamples >= span - 1, detail: rs ? `${rs.resampledSamples} of ${rs.wantedSamples} samples kept (cap: the byte budget, C14 when cut)` : 'not resampled' });
    forget('tone-nonuniform');
  });
  // D14: a grid coarser than the median step is low-passed first. A jittered 1 MHz record with tones at 50 kHz and
  // 330 kHz resampled to 250 kHz: 330 kHz would fold to 80 kHz at the tone's level; it must be 60 dB under it.
  await guard('A-RESAMPLE', 'anti-alias', () => {
    const n = 1 << 18, rate = 1e6, fT = 250e3;
    const t = new Float64Array(n), y = new Float64Array(n);
    let sd = 99;
    for (let i = 0; i < n; i++) {
      sd = (sd * 1103515245 + 12345) >>> 0;
      t[i] = (i + (i > 0 && i < n - 1 ? 0.25 * (sd / 2 ** 32 - 0.5) : 0)) / rate;
      y[i] = 0.5 * Math.sin(2 * Math.PI * 50e3 * t[i]) + 0.5 * Math.sin(2 * Math.PI * 330e3 * t[i]);
    }
    const r = AN.runAnalysis({ datasetName: 'aa', signalLabel: 'aa', unit: 'V', time: t, samples: y, cmMonitor: null, setup: AN.createDefaultSetup({ fs: rate, n: 1 << 16, fullScale: 2, bits: null, window: 'blackman-harris', resampleFs: fT, resampleMethod: 'cubic' }) });
    const P = r.spectrum.power, df = r.spectrum.df;
    const band = (f) => { const k = Math.round(f / df); let s = 0; for (let j = k - 8; j <= k + 8; j++) s += P[j] ?? 0; return s; };
    const dbc = 10 * Math.log10(band(80e3) / band(50e3));
    const aa = r.resample?.antiAlias;
    row({ budget: 'A-RESAMPLE', fixture: 'anti-alias (330 kHz → 80 kHz)', value: dbc, truth: -60, diff: dbc + 60, ok: dbc < -60 && !!aa && r.checks.some((c) => c.id === 'C15'), detail: aa ? `×${aa.factor} grid, ${aa.taps} taps, passband to ${(aa.passHz / 1e3).toFixed(0)} kHz, ${aa.attenDb} dB from ${(aa.stopHz / 1e3).toFixed(0)} kHz; C15 ${r.checks.some((c) => c.id === 'C15') ? 'shown' : 'missing'}` : 'no anti-alias filter' });
  });
  // D14: one resample per dataset, column and rate (the second analysis reuses the first's arrays).
  await guard('A-RESAMPLE', 'once per dataset and rate', () => {
    const n = 1 << 16, rate = 1e6;
    const t = Float64Array.from({ length: n }, (_, i) => (i + (i > 0 && i < n - 1 ? 0.2 * Math.sin(i * 1.7) : 0)) / rate);
    const y = t.map((v) => Math.sin(2 * Math.PI * 12345 * v));
    const ds = { id: 'c', name: 'c', format: 'csv', rows: n, columns: [{ index: 0, name: 't', kind: 'float', min: 0, max: t[n - 1], nonFiniteCount: 0, isMonotonic: true }, { index: 1, name: 'v', kind: 'float', min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }], data: [t, y], defaultTimeCol: 0, defaultSigACol: 1, defaultSigBCol: null, defaultKind: 'single', defaultFs: rate, defaultFullScale: 2, defaultBits: null, defaultBand: null };
    const a = TG.uniformDataset(ds, 0, [1], 'cubic', rate), b = TG.uniformDataset(ds, 0, [1], 'cubic', rate);
    const t0 = performance.now(), sig = { kind: 'single', timeCol: 0, colA: 1, colB: null, gain: 1, offset: 0, unit: 'V' };
    const setup = AN.createDefaultSetup({ fs: rate, n: 4096, fullScale: 2, resampleMethod: 'cubic' });
    AN.analyzeDataset(ds, sig, setup);
    const second = performance.now();
    AN.analyzeDataset(ds, sig, setup);
    const t2 = performance.now();
    row({ budget: 'A-RESAMPLE', fixture: 'once per dataset and rate', value: a.dataset.data[1] === b.dataset.data[1] ? 'same' : 'new', truth: 'same', ok: a.dataset.data[1] === b.dataset.data[1], detail: `the same arrays for the same rate; analyses ${(second - t0).toFixed(1)} ms then ${(t2 - second).toFixed(1)} ms` });
  });

  // --- A-READ (A3: every file through lib/waveforms) ----------------------------------------------------------------
  // Each format family through the FFT tool's opener (lib/fft/data/open.ts: pairing, mapping to columns) and through
  // the plotter's `streamWaveform` directly: the same samples, bit for bit, and X as the time column where it is kept.
  const x = fixture('tone-coh-12').samples.subarray(0, 4096);
  const rate = 1000000;
  const both = async (label, files, check) => {
    const units = await OPEN.pairFiles(files.map((f) => new File([f.bytes], f.name)));
    const u = units[0];
    const ds = await OPEN.openUnit(u, 'a');
    const ref = (await STREAM.streamWaveform(STREAM.byteSource(u.file), u.file.name, { precision: 'f64', ...(u.companion ? { companion: { name: u.companion.name, source: STREAM.byteSource(u.companion) } } : {}) })).ds;
    const runs = ref.sweep?.runs ?? [];
    const [a, b] = runs.length > 1 ? [runs[0].start, runs[0].start + runs[0].count] : [0, ref.x.length];
    const analog = ref.channels.filter((c) => c.kind === 'analog');
    const off = ds.columns.length - analog.length;
    const problems = [];
    if (units.length !== 1) problems.push(`${units.length} reads for ${files.length} files`);
    if (off !== 0 && off !== 1) problems.push(`${ds.columns.length} columns for ${analog.length} channels`);
    if (off === 1) { const d = firstDiff(Array.from(ds.data[0]), Array.from(ref.x.subarray(a, b))); if (d) problems.push(`X: ${d}`); }
    analog.forEach((c, k) => { const d = firstDiff(Array.from(ds.data[off + k] ?? []), Array.from(c.values.subarray(a, b))); if (d) problems.push(`${c.name}: ${d}`); });
    const extra = check ? check(ds, ref) : '';
    if (extra) problems.push(extra);
    row({ budget: 'A-READ', fixture: label, value: ds.rows, truth: b - a, ok: problems.length === 0, detail: problems.join('; ') || `${analog.length} channel(s)${off ? ' and X' : ''} bit-identical to the plotter's reader${runs.length > 1 ? `, run 1 of ${runs.length}` : ''}` });
  };
  const fam = (label, files, check) => guard('A-READ', label, () => both(label, files, check));
  const text = (s) => new TextEncoder().encode(s);
  await fam('CSV (t, v)', [{ name: 'x.csv', bytes: text('t,v\n' + Array.from(x, (v, i) => `${i / rate},${v}`).join('\n') + '\n') }]);
  await fam('TSV, two channels', [{ name: 'x.tsv', bytes: text('time\tvp\tvn\n' + Array.from(x, (v, i) => `${i / rate}\t${v}\t${-v}`).join('\n') + '\n') }], (ds) => (ds.defaultKind === 'diff' ? '' : 'the vp/vn pair is not the default'));
  await fam('.npy <f8', [{ name: 'x.npy', bytes: npy(Float64Array.from(x)) }]);
  await fam('.npz', [{ name: 'x.npz', bytes: zipBytes([{ name: 'v.npy', data: npy(Float64Array.from(x)), method: 8 }]) }]);
  for (const kind of ['f32', 'pcm16']) await fam(`.wav ${kind}`, [{ name: 'x.wav', bytes: wav(x, rate, kind) }], (ds) => (Math.abs(ds.defaultFs - rate) < 1e-6 ? '' : `fs ${ds.defaultFs}`));
  await fam('JSON {t, v}', [{ name: 'x.json', bytes: text(JSON.stringify({ t: Array.from(x.subarray(0, 256), (_, i) => i / rate), v: Array.from(x.subarray(0, 256)) })) }]);
  const n = 64;
  const tt = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
  const vv = Float64Array.from({ length: n }, (_, i) => Math.fround(Math.sin(i / 5)));
  await fam('LTspice .raw (UTF-16)', [{ name: 'x.raw', bytes: ltspiceRaw(tt, vv) }], (ds) => (ds.columns.map((c) => c.name).join(',') === 'time,V(out)' ? '' : `names ${ds.columns.map((c) => c.name)} (E21)`));
  const ng = new Uint8Array(ngspiceRawHeader('* fft harness', [['time', 'time'], ['v(out)', 'voltage'], ['i(r1)', 'current']], n).length + n * 24);
  ng.set(ngspiceRawHeader('* fft harness', [['time', 'time'], ['v(out)', 'voltage'], ['i(r1)', 'current']], n));
  { const dv = new DataView(ng.buffer, ng.length - n * 24); for (let i = 0; i < n; i++) { dv.setFloat64(24 * i, tt[i], true); dv.setFloat64(24 * i + 8, Math.sin(i / 5), true); dv.setFloat64(24 * i + 16, Math.cos(i / 5) * 1e-3, true); } }
  await fam('ngspice .raw (binary)', [{ name: 'y.raw', bytes: ng }], (ds) => (ds.columns.map((c) => c.name).join(',') === 'time,v(out),i(r1)' ? '' : `names ${ds.columns.map((c) => c.name)} (E21)`));
  await fam('ngspice stepped .raw', [{ name: 'step.raw', bytes: ngspiceAppended().bytes }], (ds) => (ds.readNotes?.some((r) => r.key === 'firstRun') ? '' : 'no note that only the first run is kept'));
  await fam('Touchstone .s1p', [{ name: 'f.s1p', bytes: text('! fft harness\n# Hz S RI R 50\n1e6 0.1 0.2\n2e6 0.3 0.4\n3e6 0.5 0.6\n') }], (ds) => (ds.defaultTimeCol === null ? '' : 'a frequency axis taken for time'));
  const RTB = join(dirname(fileURLToPath(import.meta.url)), '..', 'plotter', 'fixtures', 'real', 'rtb2004');
  await fam('RTB .BXM + .BIN (pair)', [{ name: 'WFMSS02.BIN', bytes: readFileSync(join(RTB, 'WFMSS02.BIN')) }, { name: 'WFMSS02.BXM', bytes: readFileSync(join(RTB, 'WFMSS02.BXM')) }]);
  await fam('RTB .FXM + .FLT (pair)', [{ name: 'WFMSS01.FXM', bytes: readFileSync(join(RTB, 'WFMSS01.FXM')) }, { name: 'WFMSS01.FLT', bytes: readFileSync(join(RTB, 'WFMSS01.FLT')) }]);
  const kb = keysightBinSet()[0];
  await fam('Keysight .bin', [{ name: kb.name, bytes: keysightBinFile(kb) }]);
  await fam('Tektronix .wfm', [{ name: 'scope.wfm', bytes: tekWfmBytes().bytes }]);
  await fam('Tektronix .isf', [{ name: 'scope.isf', bytes: isfBytes().bytes }]);
  await fam('LeCroy .trc', [{ name: 'scope.trc', bytes: lecroyBytes().bytes }]);
  const iq = tekIqSet();
  const tiq = iq.find((e) => e.kind === 'tiq');
  await fam('Tektronix .tiq (I, Q)', [{ name: tiq.name, bytes: tiq.bytes }]);
  const pair = iq.find((e) => e.kind !== 'tiq' && e.kind !== 'siq');
  if (pair) await fam('Tektronix .siqh + .siqd (pair)', [{ name: 'p.siqd', bytes: pair.d }, { name: 'p.siqh', bytes: pair.h }]);
  await guard('A-READ', 'whitespace, decimal comma', async () => {
    const vals = [1.5, -2.25, 3.125, 0.5];
    const body = vals.map((v, i) => `${i} ${String(v).replace('.', ',')}`).join('\n') + '\n';
    let got = [];
    try { const ds = await OPEN.openFile(new File([body], 'x.txt'), 'a'); got = Array.from(ds.data[ds.defaultSigACol]); } catch (e) { got = [`threw ${e.message}`]; }
    const d = firstDiff(got, vals);
    row({ budget: 'A-READ', fixture: 'whitespace, decimal comma', value: got.length, truth: vals.length, ok: d === '', detail: d ? `"0 1,5" rows: ${d}` : 'read right (E22; the plotter reads it with the delimiter and decimal comma given)' });
  });
  await guard('A-READ', 'line and column', async () => {
    const body = 't,v\n' + Array.from({ length: 20 }, (_, i) => `${i},${i / 2}`).join('\n') + '\n20\n21,10.5\n';
    let p = null;
    try { await OPEN.openFile(new File([body], 'bad.csv'), 'a'); } catch (e) { p = OPEN.readProblem(e, 'bad.csv'); }
    row({ budget: 'A-READ', fixture: 'bad line: line, column, fixes', value: p?.line ?? null, truth: 22, ok: p?.line === 22 && (p?.column ?? 0) >= 1 && !!p?.fixes.includes('skip-bad-lines'), detail: p ? `${p.key}, line ${p.line}, column ${p.column}, fixes ${p.fixes.join(', ')}` : 'read without an error (E23)' });
  });

  // --- HOSTILE: no crash ----------------------------------------------------------------------------------------------
  const sine = (n) => Float64Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * 0.123 * i));
  const cases = [
    ['NaN in the record', () => { const s = sine(4096); s[100] = NaN; s[2000] = NaN; return s; }],
    ['±Inf in the record', () => { const s = sine(4096); s[7] = Infinity; s[8] = -Infinity; return s; }],
    ['constant', () => new Float64Array(4096).fill(0.25)],
    ['all zeros', () => new Float64Array(4096)],
    ['N = 1', () => sine(1)], ['N = 2', () => sine(2)], ['N = 3', () => sine(3)],
    ['prime N = 8191', () => sine(8191)],
    ['2^22 + 1 samples', () => sine((1 << 22) + 1)],
  ];
  for (const [label, make] of cases) {
    await guard('HOSTILE', label, () => {
      const s = make();
      const r = analyse({ name: label, samples: s, setup: { fs: 1e6, n: s.length, fullScale: FS_PP, bits: 12 } });
      const nan = r.metrics.filter((m) => m.value !== null && !Number.isFinite(m.value)).map((m) => m.id);
      row({ budget: 'HOSTILE', fixture: label, value: r.setup.n, truth: null, ok: true, detail: `no crash; checks ${r.checks.map((c) => `${c.id}:${c.level}`).join(' ') || 'none'}${nan.length ? `; non-finite ${nan.join(', ')}` : ''}` });
    });
  }

  // --- SEC: hostile presets and links, escapes ------------------------------------------------------------------------
  const allowedWindows = new Set(['auto', 'rectangular', 'hann', 'hamming', 'blackman', 'blackman-harris', 'nuttall', 'flattop', 'kaiser', 'chebyshev', 'gaussian', 'tukey', 'bartlett', 'welch']);
  const saneSetup = (s) => [
    !allowedWindows.has(s?.window) && `window ${JSON.stringify(s?.window)}`,
    !(Number.isFinite(s?.n) && s.n >= 16 && s.n <= 2 ** 28) && `n ${s?.n}`,
    !(typeof s?.fs === 'number' && s.fs > 0) && `fs ${JSON.stringify(s?.fs)}`,
    !(Number.isFinite(s?.conventions?.harmonicsCount) && s.conventions.harmonicsCount <= 50) && `harmonics ${s?.conventions?.harmonicsCount}`,
    ({}).polluted !== undefined && 'Object.prototype polluted',
  ].filter(Boolean);
  const evilSetup = { window: 'evil<script>', n: 1e12, fs: 'abc', welchSegments: 1e9, conventions: { harmonicsCount: 1e6 } };
  await guard('SEC', 'presets', () => {
    const raw = `[{"id":"p1","name":"<img src=x onerror=alert(1)>","settings":{"v":1,"setup":${JSON.stringify(evilSetup)},"__proto__":{"polluted":1}}}]`;
    const store = new Map([[SET.PRESET_STORAGE_KEY, raw]]);
    globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
    try {
      const p = SET.loadSavedPresets();
      const problems = p.length ? saneSetup(p[0].settings?.setup) : [];
      row({ budget: 'SEC', fixture: 'hostile saved preset', value: problems.length, truth: 0, ok: problems.length === 0, detail: problems.length ? `loadSavedPresets returns it unsanitised: ${problems.join(', ')}` : 'sanitised' });
    } finally { delete globalThis.window; }
  });
  await guard('SEC', 'links', () => {
    const enc = (o) => '#s=' + Buffer.from(JSON.stringify(o)).toString('base64url');
    const linkCases = [
      ['hostile values', enc({ v: 1, setup: evilSetup, yUnit: 'javascript:', plotTheme: '<x>' })],
      ['prototype keys', '#s=' + Buffer.from('{"v":1,"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"setup":{"window":"hann","__proto__":{"polluted":1}}}').toString('base64url')],
      ['oversized', '#s=' + 'A'.repeat(5000)],
      ['not base64', '#s=%%%<script>'],
      ['wrong version', enc({ v: 2, setup: {} })],
      ['not JSON', '#s=' + Buffer.from('{v:1,').toString('base64url')],
    ];
    const bad = [];
    for (const [label, hash] of linkCases) {
      let s;
      try { s = SET.decodeSettingsHash(hash); } catch (e) { bad.push(`${label}: threw ${e.message}`); continue; }
      if (s === null) continue;
      const p = saneSetup(s.setup);
      if (p.length) bad.push(`${label}: ${p.join(', ')}`);
      if (s.yUnit !== undefined && !['dBFS', 'dBV', 'dBm', 'asd', 'nsd'].includes(s.yUnit)) bad.push(`${label}: yUnit ${s.yUnit}`);
    }
    row({ budget: 'SEC', fixture: 'hostile #s= links', value: bad.length, truth: 0, ok: bad.length === 0, detail: bad.join('; ') || `${linkCases.length} links: rejected or sanitised` });
  });
  // X2a: links of version 2 and 3 (lib/fft/state/link.ts `decodeLink`): refused, or every field checked and a bad one
  // dropped and named (research notes-X2-research.md §3.3).
  await guard('SEC', 'links v2/v3', () => {
    const enc = (o) => '#s=' + Buffer.from(JSON.stringify(o)).toString('base64url');
    const raw = (t) => '#s=' + Buffer.from(t).toString('base64url');
    const data = { name: 'a.csv', rows: 10 };
    const rawFix = { sampleType: 'int16', byteOrder: 'le', offset: 0, channels: 1, interval: 1e-6, scale: 1 };
    // [label, hash, null when refused or the problems it must name, a check of the decoded link]
    const cases = [
      ['v2 oversize', '#s=' + 'A'.repeat(4097), null],
      ['v3 oversize', enc({ v: 3, setup: {}, data: { name: 'x'.repeat(4000) } }), null],
      ['v3 not JSON', raw('{"v":3,'), null],
      ['v4', enc({ v: 4, setup: {} }), null],
      ['v2 hostile setup', enc({ v: 2, setup: evilSetup, data }), ['setup.window'], (l) => saneSetup(l.setup)],
      ['v3 hostile setup', enc({ v: 3, setup: evilSetup, data }), ['setup.window'], (l) => saneSetup(l.setup)],
      ['__proto__ in data', raw('{"v":3,"setup":{},"data":{"name":"a","__proto__":{"polluted":1},"bytes":4}}'), [], (l) => [l.data.polluted !== undefined && 'data polluted', l.data.bytes !== 4 && 'bytes lost']],
      ['__proto__ in fix', raw('{"v":3,"setup":{},"data":{"name":"a","bytes":64,"fix":{"__proto__":{"polluted":1},"delimiter":";"}}}'), [], (l) => [l.data.fix?.polluted !== undefined && 'fix polluted', l.data.fix?.delimiter !== ';' && 'delimiter lost']],
      ['__proto__ in owned', raw('{"v":3,"setup":{},"owned":["fs","__proto__","constructor"]}'), ['owned'], (l) => [JSON.stringify(l.owned) !== '["fs"]' && `owned ${JSON.stringify(l.owned)}`]],
      ['bytes −1', enc({ v: 3, setup: {}, data: { ...data, bytes: -1 } }), ['data.bytes'], (l) => [l.data.bytes !== undefined && 'kept']],
      ['bytes 1e300', enc({ v: 3, setup: {}, data: { ...data, bytes: 1e300 } }), ['data.bytes'], (l) => [l.data.bytes !== undefined && 'kept']],
      ['bytes NaN', raw('{"v":3,"setup":{},"data":{"name":"a","bytes":NaN}}'), null],
      ['bytes string', enc({ v: 3, setup: {}, data: { ...data, bytes: '12' } }), ['data.bytes'], (l) => [l.data.bytes !== undefined && 'kept']],
      ['fp too long', enc({ v: 3, setup: {}, data: { ...data, fp: 'z'.repeat(17) } }), ['data.fp'], (l) => [l.data.fp !== undefined && 'kept']],
      ['fp not base36', enc({ v: 3, setup: {}, data: { ...data, fp: '<img src=x>' } }), ['data.fp'], (l) => [l.data.fp !== undefined && 'kept']],
      ['owned unknown keys', enc({ v: 3, setup: {}, owned: ['fs', 'evil', 7] }), ['owned'], (l) => [JSON.stringify(l.owned) !== '["fs"]' && `owned ${JSON.stringify(l.owned)}`]],
      ['fix unknown format', enc({ v: 3, setup: {}, data: { ...data, bytes: 64, fix: { raw: { ...rawFix, sampleType: 'evil' } } } }), ['data.fix'], (l) => [l.data.fix !== undefined && 'kept']],
      ['fix raw past the file', enc({ v: 3, setup: {}, data: { ...data, bytes: 64, fix: { raw: { ...rawFix, offset: 1e9 } } } }), ['data.fix'], (l) => [l.data.fix !== undefined && 'kept']],
      ['fix unknown delimiter', enc({ v: 3, setup: {}, data: { ...data, fix: { delimiter: '<' } } }), ['data.fix'], (l) => [l.data.fix !== undefined && 'kept']],
      ['strip hostile', enc({ v: 3, setup: {}, strip: { tiles: [{ fig: '<script>' }, { fig: 'M-SNR', limit: { dir: 'ge', value: 'x' } }], reference: 'r'.repeat(100) } }), ['strip.tiles', 'strip.reference'], (l) => [JSON.stringify(l.strip?.tiles) !== '[{"fig":"M-SNR"}]' && `strip ${JSON.stringify(l.strip)}`]],
      ['strip not a strip', enc({ v: 3, setup: {}, strip: [1, 2] }), ['strip'], (l) => [l.strip !== undefined && 'kept']],
      ['v2 with v3 fields', enc({ v: 2, setup: {}, data: { ...data, bytes: 5, fp: 'abc' }, owned: ['fs'] }), [], (l) => [(l.data.bytes !== undefined || l.owned !== undefined) && 'v3 fields read in v2']],
    ];
    const bad = [];
    for (const [label, hash, problems, check] of cases) {
      let l;
      try { l = LINK.decodeLink(hash); } catch (e) { bad.push(`${label}: threw ${e.message}`); continue; }
      if (problems === null) { if (l !== null) bad.push(`${label}: not refused`); continue; }
      if (!l) { bad.push(`${label}: refused`); continue; }
      for (const p of problems) if (!l.problems.includes(p)) bad.push(`${label}: ${p} not named (${l.problems.join(', ')})`);
      for (const p of (check?.(l) ?? []).filter(Boolean)) bad.push(`${label}: ${p}`);
    }
    if (({}).polluted !== undefined) bad.push('Object.prototype polluted');
    row({ budget: 'SEC', fixture: 'hostile v2/v3 links', value: bad.length, truth: 0, ok: bad.length === 0, detail: bad.join('; ') || `${cases.length} links: refused or every bad field dropped and named` });
  });
  await guard('SEC', 'escapes', () => {
    const name = '=HYPERLINK("http://x")<b>&"\\%\n,|';
    const p = [];
    // E2c-1: the FFT's text exports escape through the plotter's functions (lib/plotter/escape.ts `xmlText`, `csvCell`)
    // and the FFT's `texRich` and `mdText` (lib/fft/export/escape.ts); the results files are resultsText.ts's.
    if (/[<>"]|&(?!(amp|lt|gt|quot|apos);)/.test(PESC.xmlText(name))) p.push('xmlText');
    const tex = EXP.texRich(name);
    const bare = tex.replace(/\\[a-zA-Z]+\{\}/g, '').replace(/\\[%&#{}_$^~,]/g, '');
    if (/[%&#{}$\\]/.test(bare) || /\n/.test(tex)) p.push(`texRich: ${tex}`);
    const cell = PESC.csvCell(name, ',');
    if (/^"?[=+\-@]/.test(cell)) p.push(`csvCell: ${cell}`);
    const mdName = EXP.mdText(name);
    if (/[<>\n]/.test(mdName) || /(^|[^\\])\|/.test(mdName)) p.push(`mdText: ${mdName}`);
    const r = analyse({ name, samples: fixture('tone-coh-8').samples, setup: { fs: 1e6, n: 4096, fullScale: FS_PP, bits: 8 } });
    const hostile = MODEL.resultsModel({ ...r, datasetName: name, signalLabel: name }, { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone' }, WORDS.pageWords('en', new Set()), new Date(0));
    if (RES.resultsCsv(hostile).split('\n').some((l) => /(^|,)"?[=+\-@]/.test(l) && /HYPERLINK/.test(l))) p.push('results CSV has a formula cell');
    const md = RES.resultsMarkdown(hostile);
    if (/<b>/.test(md)) p.push('results Markdown keeps raw HTML');
    // The heading stays one line and its `|` is escaped (E47).
    const head = md.split('\n')[0];
    if (!/^# .*\\\|$/.test(head) || /(^|[^\\])\|/.test(head)) p.push(`results Markdown heading: ${head}`);
    const latex = RES.resultsLatex(hostile).split('\n');
    const cap = latex.find((l) => l.startsWith('\\caption')) ?? '';
    if (!cap || /(^|[^\\])[%&#]/.test(cap) || /[<>|]/.test(cap)) p.push(`results LaTeX caption: ${cap}`);
    // Every line that carries the name (the first comment, the caption) carries it as texRich writes it, on one line.
    const named = latex.filter((l) => l.includes('HYPERLINK'));
    if (named.length === 0 || named.some((l) => !l.includes(tex))) p.push(`results LaTeX name: ${named.join(' / ')}`);
    row({ budget: 'SEC', fixture: 'names with < & \\ % " = \\n |', value: p.length, truth: 0, ok: p.length === 0, xfail: p.length ? XF_SEC.escapes : '', detail: p.join('; ') || 'escaped by the plotter\'s xmlText and csvCell, the FFT\'s texRich and mdText, and in the results CSV, Markdown and LaTeX' });
  });
}

async function densChecks() {
  const list = FIXTURES.filter((d) => (d.family === 'noise-white' || d.family === 'noise-pink') && (ALL || d.tier === 'fast')).map((d) => d.name);
  for (const name of list) {
    await guard('A-DENS', name, () => {
      const fx = fixture(name);
      const t0 = performance.now();
      const r = analyse(fx);
      const ms = performance.now() - t0;
      const sp = r.spectrum;
      const df = sp.df;
      const fs = fx.setup.fs;
      const kOf = (f) => Math.round(f / df);
      const bands = fx.family === 'noise-white' ? [[fs / 50, 0.45 * fs]] : [[1e3, 1e4], [1e4, 1e5], [1e5, 4.5e5]];
      for (const [f1, f2] of bands) {
        const k1 = kOf(f1), k2 = kOf(f2);
        let p = 0;
        for (let k = k1 + 1; k <= k2; k++) p += sp.power[k];
        // The bins k1+1..k2 cover (k1 + ½)·df to (k2 + ½)·df.
        const truth = fx.truth.bandPower((k1 + 0.5) * df, (k2 + 0.5) * df);
        const nsd = 10 * Math.log10(p / ((k2 - k1) * df)), nsdT = 10 * Math.log10(truth / ((k2 - k1) * df));
        row({ budget: 'A-DENS', fixture: `${name} ${f1 / 1e3}–${f2 / 1e3} kHz`, value: nsd, truth: nsdT, diff: nsd - nsdT, ok: Math.abs(nsd - nsdT) <= 0.1, detail: `NSD dB(V²/Hz), Welch ${r.setup.welchSegments} × ${Math.round(fs / df)} points, ${r.resolvedWindow}; ${(ms / 1000).toFixed(1)} s` });
      }
      if (fx.family === 'noise-white') {
        // The tool's integrated noise (its cumulative curve) over 10–100 kHz.
        const c = sp.cumulativeNoiseRms, k1 = kOf(1e4), k2 = kOf(1e5);
        const v = Math.sqrt(c[k2] ** 2 - c[k1] ** 2);
        const vt = Math.sqrt(fx.truth.bandPower((k1 + 0.5) * df, (k2 + 0.5) * df));
        row({ budget: 'A-DENS', fixture: `${name} ∫ 10–100 kHz`, value: v, truth: vt, diff: 20 * Math.log10(v / vt), ok: Math.abs(20 * Math.log10(v / vt)) <= 0.1, detail: 'integrated noise, V rms (diff in dB)' });
        // Every Y unit from the same power: exact to 1e-12.
        const pfs = (FS_PP * FS_PP) / 8;
        let worst = 0;
        for (let k = 1; k < sp.power.length; k += 97) {
          const p = sp.power[k];
          // dBFS, dBV and dBm on the amplitude scale (D6): P·ENBW; ASD and NSD noise-calibrated.
          const g = 10 * Math.log10(r.windowMetrics.enbwBins);
          const want = [10 * Math.log10(p / pfs) + g, 10 * Math.log10(p) + g, 10 * Math.log10(p / 50) + 30 + g, Math.sqrt(p / df), 10 * Math.log10(p / pfs) - 10 * Math.log10(df)];
          const got = [sp.dbfs[k], sp.dbv[k], sp.dbm[k], sp.asd[k], sp.nsdDbfsHz[k]];
          got.forEach((g, j) => { worst = Math.max(worst, Math.abs(g - want[j]) / Math.max(1, Math.abs(want[j]))); });
        }
        row({ budget: 'A-DENS', fixture: `${name} Y units`, value: worst, truth: 0, diff: worst, ok: worst <= 1e-12, detail: 'dBFS, dBV, dBm (50 Ω; amplitude scale, P·ENBW), ASD, NSD from P[k]: worst relative difference' });
      }
      forget(name);
    });
  }
}

// Today's expected failures here (measured in S1a), as in check-tone.mjs's XF.
const XF_RESAMPLE = { aliases: '' };
const XF_SEC = { escapes: '' }; // E47 fixed in A4b
