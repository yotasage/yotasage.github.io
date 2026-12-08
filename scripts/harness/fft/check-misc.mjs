// A-DENS, A-RESAMPLE, A-READ, A-EXPORT, the hostile records (no crash) and the engine-only security checks of
// docs/fft/security.md §3 (hostile presets and links, escapes).

import * as importedParsers from '../../../lib/fft/data/parsers.ts';
import * as importedLoaders from '../../../lib/waveforms/loaders.ts';
import * as importedSettings from '../../../lib/fft/state/settings.ts';
import * as importedResults from '../../../lib/fft/export/results.ts';
import * as importedExporters from '../../../lib/fft/plot/exporters.ts';
import { ALL, guard, row, unwrap } from './lib.mjs';
import { FIXTURES, FS_PP, fixture, forget } from './fixtures/families.mjs';
import { analyse } from './check-tone.mjs';

const PARSE = unwrap(importedParsers);
const LOAD = unwrap(importedLoaders);
const SET = unwrap(importedSettings);
const RES = unwrap(importedResults);
const EXP = unwrap(importedExporters);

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
    row({ budget: 'A-RESAMPLE', fixture: 'tone-nonuniform whole record', value: rs?.resampledSamples ?? null, truth: span, ok: !!rs && rs.resampledSamples >= span - 1, xfail: 'E26', detail: 'the resampled record is capped at 2^20 samples and its tail dropped without a word' });
    forget('tone-nonuniform');
  });

  // --- A-READ -------------------------------------------------------------------------------------------------------
  const x = fixture('tone-coh-12').samples.subarray(0, 4096);
  const rate = 1000000;
  const readRow = (label, tool, plotter, xfail = '') => {
    const d = firstDiff(tool, plotter);
    row({ budget: 'A-READ', fixture: label, value: tool.length, truth: plotter.length, ok: d === '', xfail, detail: d || "bit-identical to the plotter's reader" });
  };
  const toolCol = (ds) => Array.from(ds.data[ds.defaultSigACol]);
  await guard('A-READ', 'csv', () => {
    const text = 't,v\n' + Array.from(x, (v, i) => `${i / rate},${v}`).join('\n') + '\n';
    readRow('CSV (t, v)', toolCol(PARSE.parseTextDataset(text, 'x.csv', 'a')), Array.from(LOAD.parseDelimitedText(text, 'x.csv').channels[0].values));
  });
  await guard('A-READ', 'npy', () => {
    const b = npy(Float64Array.from(x));
    readRow('.npy <f8', toolCol(PARSE.parseNpyDataset(ab(b), 'x.npy', 'a')), Array.from(LOAD.parseNpyBuffer(ab(b), 'x.npy').channels[0].values));
  });
  for (const kind of ['f32', 'pcm16']) {
    await guard('A-READ', `wav ${kind}`, () => {
      const b = wav(x, rate, kind);
      readRow(`.wav ${kind}`, toolCol(PARSE.parseWavDataset(ab(b), 'x.wav', 'a')), Array.from(LOAD.parseWavBuffer(ab(b), 'x.wav').channels[0].values), XF_READ[kind] ?? '');
    });
  }
  await guard('A-READ', 'decimal comma', () => {
    const vals = [1.5, -2.25, 3.125, 0.5];
    const text = vals.map((v, i) => `${i} ${String(v).replace('.', ',')}`).join('\n') + '\n';
    let got = [];
    try { const ds = PARSE.parseTextDataset(text, 'x.txt', 'a'); got = Array.from(ds.data[ds.columns.length > 1 ? 1 : 0]); } catch (e) { got = [`threw ${e.message}`]; }
    const d = firstDiff(got, vals);
    row({ budget: 'A-READ', fixture: 'whitespace, decimal comma', value: got.length, truth: vals.length, ok: d === '', xfail: 'E22', detail: d ? `"0 1,5" rows: ${d}` : 'read right' });
  });
  await guard('A-READ', 'ltspice', () => {
    const n = 64;
    const t = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
    const v = Float64Array.from({ length: n }, (_, i) => Math.fround(Math.sin(i / 5)));
    let got = [], err = '';
    try { const ds = PARSE.parseSpiceRawDataset(ab(ltspiceRaw(t, v)), 'x.raw', 'a'); got = Array.from(ds.data[ds.defaultSigACol]); } catch (e) { err = e.message; }
    const d = err ? `threw "${err}"` : firstDiff(got, Array.from(v));
    row({ budget: 'A-READ', fixture: 'LTspice .raw (UTF-16)', value: got.length, truth: n, ok: d === '', xfail: 'E20', detail: d || 'read right' });
  });
  row({ budget: 'A-READ', fixture: 'other plotter formats', ok: false, xfail: 'A3', detail: 'RTB pairs, Tek IQ, .npz, JSON, raw binary, stepped SPICE: the tool cannot open them until A3 routes every file through lib/waveforms (E25)' });

  // --- A-EXPORT -----------------------------------------------------------------------------------------------------
  await guard('A-EXPORT', 'results', () => {
    const r = analyse(fixture('tone-harm'));
    const outs = { CSV: RES.exportResultsCsv(r), JSON: RES.exportResultsJson(r), LaTeX: RES.exportResultsLatex(r), Markdown: RES.exportResultsMarkdown(r) };
    const shown = r.metrics.filter((m) => m.value !== null && Number.isFinite(m.value));
    const missing = Object.entries(outs).map(([k, s]) => [k, shown.filter((m) => !s.includes(m.formatted)).map((m) => m.id)]).filter(([, l]) => l.length);
    row({ budget: 'A-EXPORT', fixture: 'tone-harm results', value: shown.length - (missing[0]?.[1].length ?? 0), truth: shown.length, ok: missing.length === 0, xfail: 'step E2', detail: missing.length ? `values as shown missing from ${missing.map(([k, l]) => `${k} (${l.slice(0, 3).join(', ')}${l.length > 3 ? '…' : ''})`).join('; ')}; the report is step E2's` : "every shown value in every format; the report is step E2's" });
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
      row({ budget: 'SEC', fixture: 'hostile saved preset', value: problems.length, truth: 0, ok: problems.length === 0, xfail: 'E38', detail: problems.length ? `loadSavedPresets returns it unsanitised: ${problems.join(', ')}` : 'sanitised' });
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
  await guard('SEC', 'escapes', () => {
    const name = '=HYPERLINK("http://x")<b>&"\\%\n,';
    const p = [];
    if (/[<>"]|&(?!(amp|lt|gt|quot|apos);)/.test(EXP.escapeXml(name))) p.push('escapeXml');
    const tex = EXP.escapeLatex(name);
    if (/(^|[^\\])[%&]/.test(tex)) p.push(`escapeLatex: ${tex}`);
    const cell = EXP.sanitizeCsvCell(name);
    if (/^"?[=+\-@]/.test(cell) || /\n/.test(cell)) p.push(`sanitizeCsvCell: ${cell}`);
    const r = analyse({ name, samples: fixture('tone-coh-8').samples, setup: { fs: 1e6, n: 4096, fullScale: FS_PP, bits: 8 } });
    const hostile = { ...r, datasetName: name, signalLabel: name };
    if (RES.exportResultsCsv(hostile).split('\n').some((l) => /(^|,)"?[=+\-@]/.test(l) && /HYPERLINK/.test(l))) p.push('results CSV has a formula cell');
    if (/<b>/.test(RES.exportResultsMarkdown(hostile))) p.push('results Markdown keeps raw HTML');
    row({ budget: 'SEC', fixture: 'names with < & \\ % " = \\n', value: p.length, truth: 0, ok: p.length === 0, xfail: p.length ? XF_SEC.escapes : '', detail: p.join('; ') || 'escaped in XML, LaTeX, CSV and the results exports' });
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
const XF_READ = {};
const XF_SEC = { escapes: 'E47' };
