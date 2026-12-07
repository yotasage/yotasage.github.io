// Readers of lib/waveforms on every generated and real fixture: channel and sample counts, and samples against what
// the generator (signals.mjs) or the tool (Python's expect.json, ngspice's other format, the RC formulas) wrote.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { S10M, S10M_NAMES, S1M, SCSV, SMESSY, SNU, SRAW, SVCD, SXY, vcdEvents, vcdInitial } from './fixtures/signals.mjs';
import { expect, guard, loaders, manifest, note, OUT, parseLikeWorker, probes, readAb, REAL, rel, section, skip } from './lib.mjs';
import * as importedCsvMapper from '../../../lib/plotter/csvMapper.ts';

const csvMapper = importedCsvMapper.default ?? importedCsvMapper;

async function openFixture(name) {
  const m = manifest().files[name];
  if (!m || !existsSync(join(OUT, m.file))) { skip(name, 'fixture missing: run npm run fixtures'); return null; }
  const t0 = performance.now();
  const ds = await parseLikeWorker(m.file, readAb(join(OUT, m.file)));
  return { ds, m, ms: performance.now() - t0 };
}

function compare(problems, what, got, want, tol = 0) {
  if (!(tol === 0 ? Object.is(got, want) || got === want : rel(got, want) <= tol)) problems.push(`${what}: got ${got}, wanted ${want}`);
}

export async function runLoaderChecks() {
  section('readers, generated');

  await guard('gen-1M-2ch', async () => {
    const r = await openFixture('gen-1M-2ch');
    if (!r) return;
    const { ds } = r;
    const p = [];
    compare(p, 'channels', ds.channels.length, 2);
    compare(p, 'samples', ds.x.length, S1M.n);
    for (const i of probes(S1M.n, 2000)) {
      compare(p, `t[${i}]`, ds.x[i], S1M.t(i));
      compare(p, `sine_noise[${i}]`, ds.channels[0]?.values[i], S1M.sine(i));
      compare(p, `square[${i}]`, ds.channels[1]?.values[i], S1M.square(i));
    }
    expect('gen-1M-2ch (.npz)', p, `2 × 1M exact, ${r.ms.toFixed(0)} ms`);
  });

  await guard('gen-10M-4ch', async () => {
    const r = await openFixture('gen-10M-4ch');
    if (!r) return;
    const { ds } = r;
    const p = [];
    compare(p, 'channels', ds.channels.length, 4);
    compare(p, 'samples', ds.x.length, S10M.n);
    compare(p, 'sample rate', ds.sampleRateHz, S10M.fs);
    for (const i of probes(S10M.n, 2000)) {
      compare(p, `t[${i}]`, ds.x[i], i / S10M.fs);
      S10M_NAMES.forEach((k, c) => compare(p, `${k}[${i}]`, ds.channels[c]?.values[i], Math.fround(S10M[k](i))));
    }
    expect('gen-10M-4ch (.wav float32)', p, `4 × 10M exact as float32, ${r.ms.toFixed(0)} ms`);
  });

  await guard('gen-10M-nonuniform', async () => {
    const r = await openFixture('gen-10M-nonuniform');
    if (!r) return;
    const { ds } = r;
    const p = [];
    compare(p, 'channels', ds.channels.length, 1);
    compare(p, 'samples', ds.x.length, SNU.n);
    for (const i of probes(SNU.n, 2000)) {
      const t = SNU.t(i);
      compare(p, `t[${i}]`, ds.x[i], t);
      compare(p, `v[${i}]`, ds.channels[0]?.values[i], SNU.v(t));
    }
    expect('gen-10M-nonuniform (ngspice-style .raw)', p, `10M exact, ${r.ms.toFixed(0)} ms`);
  });

  await guard('gen-xy-500k', async () => {
    const r = await openFixture('gen-xy-500k');
    if (!r) return;
    const { ds } = r;
    const p = [];
    compare(p, 'channels', ds.channels.length, 2);
    compare(p, 'samples', ds.x.length, SXY.n);
    for (const i of probes(SXY.n, 2000)) {
      compare(p, `t[${i}]`, ds.x[i], Number(SXY.tText(i)));
      compare(p, `x[${i}]`, ds.channels[0]?.values[i], Number(SXY.xText(i)));
      compare(p, `y[${i}]`, ds.channels[1]?.values[i], Number(SXY.yText(i)));
    }
    expect('gen-xy-500k (.csv)', p, `2 × 500k exact, ${r.ms.toFixed(0)} ms`);
  });

  await guard('gen-csv-100MB', async () => {
    const r = await openFixture('gen-csv-100MB');
    if (!r) return;
    const { ds, m } = r;
    const p = [];
    compare(p, 'channels', ds.channels.length, 4);
    compare(p, 'rows', ds.x.length, m.samples);
    for (const i of probes(m.samples, 2000)) {
      const cells = SCSV.row(i).split(',').map(Number);
      compare(p, `t[${i}]`, ds.x[i], cells[0]);
      for (let c = 0; c < 4; c++) compare(p, `${S10M_NAMES[c]}[${i}]`, ds.channels[c]?.values[i], cells[c + 1]);
    }
    expect('gen-csv-100MB (.csv)', p, `${m.samples} rows × 4 exact, ${(r.ms / 1000).toFixed(1)} s`);
  });

  await guard('gen-csv-messy', async () => {
    const m = manifest().files['gen-csv-messy'];
    if (!m) { skip('gen-csv-messy', 'fixture missing'); return; }
    const text = readFileSync(join(OUT, m.file), 'utf8');
    const ds = loaders.parseWaveformText(text, m.file, {});
    const finiteX = ds.x.reduce((a, v) => a + (Number.isFinite(v) ? 1 : 0), 0);
    note('gen-csv-messy, auto reader',
      `${ds.channels.length} channels (${ds.channels.map((c) => `${c.name} [${c.unit}]`).join(', ')}), ${ds.x.length} rows, ` +
      `x from "${ds.xName}" with ${finiteX} finite values (x[0..1] = ${ds.x[0]}, ${ds.x[1]}); warnings: ${ds.warnings.join(' ') || 'none'}`);
    const p = [];
    compare(p, 'rows (one broken line dropped)', ds.x.length, SMESSY.rows - 1);
    if (!ds.warnings.some((w) => /1 malformed/.test(w))) p.push('no warning about the broken line');
    const v = ds.channels.find((c) => /spenning/i.test(c.name));
    if (!v) p.push('no Spenning channel');
    else for (const i of [0, 1, 1039, 1041, 4999]) {
      const row = i < 1040 ? i : i - 1; // the broken line held sample 1040
      compare(p, `Spenning[${row}]`, v.values[row], Number(SMESSY.v(i).toFixed(6)));
    }
    expect('gen-csv-messy: broken line 1042 dropped with a warning, decimal commas read', p);
    const pre = csvMapper.inspectDelimitedText(text);
    note('gen-csv-messy, import dialog preview',
      `delimiter "${pre?.delimiter}", decimal comma ${pre?.decimalComma}, header ${pre?.hasHeader}, suggested x ${pre?.suggestedXCol}, timestamp column ${pre?.timestampColDetected}`);
    if (pre && typeof pre.suggestedXCol === 'number') {
      try {
        const mapped = csvMapper.parseDelimitedWithMapping(text, m.file, { xColumn: pre.suggestedXCol, includeColumns: [1, 2, 3, 4].filter((c) => c !== pre.suggestedXCol) });
        note('gen-csv-messy, import with the suggested x column', `x[0..2] = ${Array.from(mapped.x.subarray(0, 3)).join(', ')}, ${mapped.x.length} rows, warnings: ${mapped.warnings.join(' ') || 'none'}`);
      } catch (e) {
        note('gen-csv-messy, import with the suggested x column', `refused: ${e.message}`);
      }
    }
  });

  await guard('gen-raw-50MB', async () => {
    const r = await openFixture('gen-raw-50MB');
    if (!r) return;
    const { ds } = r;
    const p = [];
    compare(p, 'channels', ds.channels.length, 3);
    compare(p, 'samples', ds.x.length, SRAW.n);
    for (const i of probes(SRAW.n, 2000)) {
      const t = SRAW.t(i);
      compare(p, `t[${i}]`, ds.x[i], t);
      compare(p, `V(in)[${i}]`, ds.channels[0]?.values[i], Math.fround(SRAW.vin(t)));
      compare(p, `V(out)[${i}]`, ds.channels[1]?.values[i], Math.fround(SRAW.vout(t)));
      compare(p, `I(R1)[${i}]`, ds.channels[2]?.values[i], Math.fround(SRAW.ir1(t)));
    }
    expect('gen-raw-50MB (LTspice-style .raw, UTF-16 header, float32 values)', p, `3 × ${SRAW.n} exact, ${r.ms.toFixed(0)} ms`);
  });

  await guard('gen-vcd-large', async () => {
    const r = await openFixture('gen-vcd-large');
    if (!r) return;
    const { ds } = r;
    const counts = new Array(32).fill(1); // the $dumpvars value at #0
    const final = vcdEvents(() => {}, (sig) => { counts[sig]++; });
    const init = vcdInitial();
    const p = [];
    compare(p, 'channels', ds.channels.length, 32);
    compare(p, 'time points', ds.x.length, SVCD.steps + 1);
    let total = 0;
    SVCD.signals.forEach((sig, k) => {
      const ch = ds.channels[k];
      if (!ch?.digital) { p.push(`${sig.name}: no digital track`); return; }
      total += ch.digital.times.length - 1;
      compare(p, `${sig.name} transitions`, ch.digital.times.length, counts[k]);
      compare(p, `${sig.name} width`, ch.digital.width, sig.width);
      compare(p, `${sig.name} first value`, parseInt(ch.digital.values[0], 2), init[k]);
      compare(p, `${sig.name} last value`, parseInt(ch.digital.values.at(-1), 2), final[k]);
      compare(p, `${sig.name} last projected sample`, ch.values.at(-1), final[k]);
    });
    compare(p, 'transitions', total, SVCD.steps * SVCD.perStep);
    expect('gen-vcd-large (.vcd)', p, `32 signals, ${total} transitions, ${r.ms.toFixed(0)} ms`);
  });

  section('readers, real');
  const madePath = join(REAL, 'made.json');
  if (!existsSync(madePath)) { skip('real fixtures', 'none made: run npm run real'); return; }
  const made = JSON.parse(readFileSync(madePath, 'utf8'));
  for (const [tool, info] of Object.entries(made)) if (info.status === 'skipped') skip(`${tool} files`, info.note);
  const has = (f) => existsSync(join(REAL, f));
  const open = (f) => parseLikeWorker(f, readAb(join(REAL, f)));

  // LTspice (fixtures/real/lt_*.net). RC: 1 kΩ, 100 nF (τ = 0.1 ms), 1 V pulse high for 0.5 ms of every 1 ms.
  const tau = 1e-4;
  const vOutAt = (() => {
    // v(out) of the ideal RC on the pulse, evaluated in increasing t (a running half-period state).
    let k = 0;
    let vk = 0;
    return (t, reset) => {
      if (reset) { k = 0; vk = 0; }
      while (t >= (k + 1) * 5e-4) { vk = (k % 2 ? 0 : 1) + (vk - (k % 2 ? 0 : 1)) * Math.exp(-5e-4 / tau); k++; }
      const target = k % 2 ? 0 : 1;
      return target + (vk - target) * Math.exp(-(t - k * 5e-4) / tau);
    };
  })();
  const rcWorst = (ds) => {
    const out = ds.channels.find((c) => /^v\(out\)$/i.test(c.name));
    const vin = ds.channels.find((c) => /^v\(in\)$/i.test(c.name));
    const ir = ds.channels.find((c) => /^i\(r1\)$/i.test(c.name));
    if (!out || !vin || !ir) return { err: `channels: ${ds.channels.map((c) => c.name).join(', ')}` };
    let v = 0;
    let i = 0;
    let mono = true;
    vOutAt(0, true);
    for (let n = 0; n < ds.x.length; n++) {
      if (n && ds.x[n] < ds.x[n - 1]) { mono = false; break; }
      v = Math.max(v, Math.abs(out.values[n] - vOutAt(ds.x[n])));
      i = Math.max(i, Math.abs(ir.values[n] - (vin.values[n] - out.values[n]) / 1e3));
    }
    return { v, i, mono };
  };
  const rcProblems = (p, w) => {
    if (w.err) { p.push(w.err); return; }
    if (!w.mono) p.push('time is not increasing');
    if (w.v > 2e-3) p.push(`v(out) differs from the RC formula by ${w.v.toExponential(2)} V`);
    if (w.i > 1e-9) p.push(`I(R1) differs from (V(in) − V(out))/1k by ${w.i.toExponential(2)} A`);
  };
  const rawHeader = (f) => {
    const b = readFileSync(join(REAL, f));
    const text = (b[1] === 0 ? b.subarray(0, 4096).toString('utf16le') : b.subarray(0, 2048).toString('latin1'));
    return { flags: text.match(/^Flags:\s*(.*?)\r?$/m)?.[1] ?? '', points: Number(text.match(/^No\. Points:\s*(\d+)/m)?.[1]) };
  };

  await guard('LTspice transient', async () => {
    if (!has('ltspice_tran.raw') || !has('ltspice_tran_ascii.raw')) { skip('LTspice transient', 'files missing'); return; }
    const a = await open('ltspice_tran.raw');
    const b = await open('ltspice_tran_ascii.raw');
    const h = rawHeader('ltspice_tran.raw');
    const p = [];
    compare(p, 'channels', a.channels.length, 5);
    compare(p, 'points', a.x.length, h.points);
    compare(p, 'points binary = ascii', b.x.length, a.x.length);
    let worst = 0;
    for (let n = 0; n < Math.min(a.x.length, b.x.length); n++) {
      worst = Math.max(worst, Math.abs(a.x[n] - b.x[n]) / 2e-3);
      for (let c = 0; c < 2; c++) worst = Math.max(worst, Math.abs(a.channels[c].values[n] - b.channels[c].values[n]));
    }
    if (worst > 1e-6) p.push(`binary (float32) and ASCII differ by ${worst.toExponential(2)} of full scale`);
    const w = rcWorst(a);
    const wa = rcWorst(b);
    rcProblems(p, w);
    rcProblems(p, wa);
    expect('LTspice transient (UTF-16 binary, float32; and -ascii): RC formula, binary = ASCII', p,
      `5 × ${a.x.length}, flags "${h.flags}", |v − formula| ≤ ${Math.max(w.v, wa.v).toExponential(1)} V, binary vs ASCII ${worst.toExponential(1)}`);
  });

  await guard('LTspice RLC double', async () => {
    if (!has('ltspice_rlc_double.raw')) { skip('LTspice RLC', 'file missing'); return; }
    const ds = await open('ltspice_rlc_double.raw');
    const h = rawHeader('ltspice_rlc_double.raw');
    const p = [];
    if (!/\bdouble\b/.test(h.flags)) p.push(`flags "${h.flags}" lack "double"`);
    compare(p, 'points', ds.x.length, h.points);
    // Series RLC (10 Ω, 1 mH, 1 µF) on a 1 V step: v_C = 1 − e^(−αt)(cos ω_d t + α/ω_d sin ω_d t).
    const alpha = 10 / (2 * 1e-3);
    const wd = Math.sqrt(1 / (1e-3 * 1e-6) - alpha * alpha);
    const out = ds.channels.find((c) => /^v\(out\)$/i.test(c.name));
    let worst = 0;
    if (!out) p.push(`channels: ${ds.channels.map((c) => c.name).join(', ')}`);
    else for (let n = 0; n < ds.x.length; n++) {
      const t = Math.max(0, ds.x[n] - 0.5e-9);
      const want = 1 - Math.exp(-alpha * t) * (Math.cos(wd * t) + (alpha / wd) * Math.sin(wd * t));
      worst = Math.max(worst, Math.abs(out.values[n] - want));
    }
    if (worst > 2e-3) p.push(`v(out) differs from the RLC formula by ${worst.toExponential(2)} V`);
    expect('LTspice RLC (numdgt=7: every value float64): step response as the formula', p,
      `${ds.channels.length} × ${ds.x.length}, flags "${h.flags}", |v − formula| ≤ ${worst.toExponential(1)} V`);
  });

  await guard('LTspice AC', async () => {
    if (!has('ltspice_ac.raw')) { skip('LTspice AC', 'file missing'); return; }
    const a = await open('ltspice_ac.raw');
    const h = rawHeader('ltspice_ac.raw');
    const p = [];
    compare(p, 'points', a.x.length, h.points);
    const db = a.channels.find((c) => /^v\(out\)/i.test(c.name) && c.unit === 'dB');
    const deg = a.channels.find((c) => /^v\(out\)/i.test(c.name) && c.unit === 'deg');
    let worst = 0;
    if (!db || !deg) p.push(`channels: ${a.channels.map((c) => `${c.name} [${c.unit}]`).join(', ')}`);
    else {
      for (let n = 0; n < a.x.length; n++) {
        const w = 2 * Math.PI * a.x[n] * 1e-4;
        worst = Math.max(worst, Math.abs(db.values[n] + 10 * Math.log10(1 + w * w)), Math.abs(deg.values[n] + (Math.atan(w) * 180) / Math.PI) / 10);
      }
      if (worst > 1e-6) p.push(`|H| and phase differ from 1/(1 + jωRC) by ${worst}`);
    }
    if (!a.xLogDefault) p.push('frequency axis not logarithmic by default');
    expect('LTspice AC (complex float64): dB and phase of 1/(1 + jωRC)', p, `${a.x.length} points, flags "${h.flags}", worst ${worst.toExponential(1)}`);
  });

  await guard('LTspice stepped', async () => {
    if (!has('ltspice_step.raw')) { skip('LTspice stepped', 'file missing'); return; }
    const h = rawHeader('ltspice_step.raw');
    const steps = has('ltspice_step.log') ? (readFileSync(join(REAL, 'ltspice_step.log'), 'latin1').match(/^\.step /gm) ?? []).length : '?';
    try {
      const ds = await open('ltspice_step.raw');
      let back = 0;
      for (let n = 1; n < ds.x.length; n++) if (ds.x[n] < ds.x[n - 1]) back++;
      note('LTspice stepped (.step R 500, 1k, 2k)', `flags "${h.flags}", one block of ${h.points} points, ${steps} steps in the .log only; read alone as ${ds.x.length} points, ${ds.channels.length} channels, time going back ${back} times, ${ds.sweep?.runs.length ?? 1} runs (N2a; values from the .log in the sweeps section)`);
    } catch (e) {
      note('LTspice stepped (.step R 500, 1k, 2k)', `flags "${h.flags}"; reader throws: ${e.message}`);
    }
  });

  await guard('LTspice long', async () => {
    if (!has('ltspice_long.raw')) { skip('LTspice long', 'file missing'); return; }
    const h = rawHeader('ltspice_long.raw');
    const t0 = performance.now();
    const ds = await open('ltspice_long.raw');
    const ms = performance.now() - t0;
    const p = [];
    compare(p, 'channels', ds.channels.length, 5);
    compare(p, 'points', ds.x.length, h.points);
    const w = rcWorst(ds);
    rcProblems(p, w);
    const mb = readAb(join(REAL, 'ltspice_long.raw')).byteLength / 1e6;
    expect('LTspice long transient (B-OPEN-RAW size): every sample as the RC formula', p,
      `${mb.toFixed(1)} MB, 5 × ${ds.x.length}, |v − formula| ≤ ${w.v?.toExponential(1)} V, read in ${ms.toFixed(0)} ms`);
  });

  await guard('ngspice transient', async () => {
    if (!has('ngspice_tran_ascii.raw') || !has('ngspice_tran_binary.raw')) { skip('ngspice transient', 'files missing'); return; }
    const a = await open('ngspice_tran_ascii.raw');
    const b = await open('ngspice_tran_binary.raw');
    const p = [];
    compare(p, 'channels (ascii)', a.channels.length, 3);
    compare(p, 'points ascii = binary', a.x.length, b.x.length);
    let worst = 0;
    for (let i = 0; i < a.x.length; i++) {
      worst = Math.max(worst, Math.abs(a.x[i] - b.x[i]) / 2e-3);
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(a.channels[c].values[i] - b.channels[c].values[i]) / (c === 2 ? 1e-3 : 1));
    }
    if (worst > 1e-13) p.push(`ascii and binary differ by ${worst.toExponential(2)} of full scale`);
    // RC charging: v(out) at the end of the first half period (0.5 ms = 5 τ) is 1 − e^−5.
    const out = a.channels.find((c) => /v\(out\)/i.test(c.name));
    let k = 0;
    while (k + 1 < a.x.length && a.x[k + 1] <= 0.5e-3) k++;
    const want = 1 - Math.exp(-a.x[k] / 1e-4);
    if (!out || Math.abs(out.values[k] - want) > 2e-3) p.push(`v(out)(${a.x[k]}) = ${out?.values[k]}, RC formula ${want}`);
    expect('ngspice transient: ASCII = binary, RC charge as the formula', p, `${a.x.length} points, max difference ${worst.toExponential(1)}`);
  });

  await guard('ngspice AC', async () => {
    if (!has('ngspice_ac_ascii.raw') || !has('ngspice_ac_binary.raw')) { skip('ngspice AC', 'files missing'); return; }
    const a = await open('ngspice_ac_ascii.raw');
    const b = await open('ngspice_ac_binary.raw');
    const p = [];
    compare(p, 'points ascii = binary', a.x.length, b.x.length);
    const db = a.channels.find((c) => /v\(out\)/i.test(c.name) && c.unit === 'dB');
    const dbB = b.channels.find((c) => /v\(out\)/i.test(c.name) && c.unit === 'dB');
    const deg = a.channels.find((c) => /v\(out\)/i.test(c.name) && c.unit === 'deg');
    if (!db || !deg || !dbB) p.push(`channels: ${a.channels.map((c) => c.name).join(', ')}`);
    else {
      let worst = 0;
      for (let i = 0; i < a.x.length; i++) {
        const w = 2 * Math.PI * a.x[i] * 1e-4;
        const wantDb = -10 * Math.log10(1 + w * w);
        const wantDeg = (-Math.atan(w) * 180) / Math.PI;
        worst = Math.max(worst, Math.abs(db.values[i] - wantDb), Math.abs(dbB.values[i] - wantDb), Math.abs(deg.values[i] - wantDeg) / 10);
      }
      if (worst > 1e-6) p.push(`|H| and phase differ from 1/(1 + jωRC) by ${worst}`);
    }
    if (!a.xLogDefault) p.push('frequency axis not logarithmic by default');
    expect('ngspice AC: dB and phase of 1/(1 + jωRC), ASCII = binary', p, `${a.x.length} points`);
  });

  await guard('ngspice loop', async () => {
    if (!has('ngspice_loop_ascii.raw')) { skip('ngspice stepped loop', 'file missing'); return; }
    const text = readFileSync(join(REAL, 'ngspice_loop_ascii.raw'), 'latin1');
    const blocks = (text.match(/^Plotname:/gm) ?? []).length;
    try {
      const ds = await open('ngspice_loop_ascii.raw');
      note('ngspice stepped loop (3 appended runs)', `file has ${blocks} blocks; read as ${ds.sweep?.runs.length ?? 1} runs, ${ds.x.length} points, ${ds.channels.length} channels (N2a)`);
    } catch (e) {
      note('ngspice stepped loop (3 appended runs)', `file has ${blocks} blocks; reader throws: ${e.message}`);
    }
  });

  await guard('Python', async () => {
    if (!has('expect.json')) { skip('Python files', 'expect.json missing'); return; }
    const ex = JSON.parse(readFileSync(join(REAL, 'expect.json'), 'utf8'));
    for (const [file, want] of Object.entries(ex.files)) {
      if (want.reader === null) continue;
      await guard(file, async () => {
        const ds = await open(file);
        const p = [];
        compare(p, 'samples', ds.x.length, want.n);
        if (want.fs) compare(p, 'sample rate', ds.sampleRateHz, want.fs);
        if (want.x) for (const [k, v] of Object.entries(want.x)) compare(p, `x[${k}]`, ds.x[Number(k)], v, 1e-15);
        const names = Object.keys(want.columns);
        compare(p, 'channels', ds.channels.length, names.length);
        names.forEach((name, c) => {
          const ch = ds.channels.find((x) => x.name === name) ?? ds.channels[c];
          for (const [k, v] of Object.entries(want.columns[name])) compare(p, `${name}[${k}]`, ch?.values[Number(k)], v, 1e-15);
        });
        expect(`${file}`, p, `${ds.channels.length} × ${ds.x.length} (${ds.channels.map((x) => x.name).join(', ')})`);
      });
    }
  });

  // Formats no reader takes yet (N1): what the page does with them today.
  for (const f of ['matlab_v6.mat', 'matlab_v7.mat', 'matlab_v73.mat', 'py_data.h5']) {
    if (!has(f)) continue;
    let what;
    try {
      const ds = await open(f);
      what = `read as text into ${ds.channels.length} channels × ${ds.x.length} rows`;
    } catch (e) { what = `refused: ${String(e.message).slice(0, 80)}`; }
    skip(f, `no reader yet (N1); today ${what}`);
  }
}
