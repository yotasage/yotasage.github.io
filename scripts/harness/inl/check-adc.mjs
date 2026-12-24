// Step L11a of docs/inl-dnl/milestones.md: the ADC tests (lib/inl/adc/) against the numpy reference (`ref.py adc`:
// IEEE 1241 eq. 20 and 27 with dense matrices) within 1e-9 relative (levels, DNL, INL on both lines and the INL's
// uncertainty), on synth ADCs with a known transfer (ramp, sine, a missing code, a stepped test; the truth recovered
// within its uncertainty), timings at 12 bits and 10 M samples, and the mode detect.ts gives the owner's A0/B0.
// Called by check.mjs with the compiled modules.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'adc');

function findPython() {
  for (const py of ['C:/Python314/python.exe', 'python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import numpy'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.status === 0) return py;
  }
  return null;
}

/** Largest difference relative to the values, or to `floor` where they are smaller: DNL and INL are differences of
 *  levels up to M LSB, so their rounding is relative to the levels (floor = max |T| in LSB), not to their own size. */
function relDiff(a, b, floor = 0) {
  const xs = Array.from(a);
  if (xs.length !== b.length) return Infinity;
  const scale = Math.max(1e-300, ...xs.map(Math.abs), ...b.map(Math.abs));
  let worst = 0;
  for (let i = 0; i < xs.length; i++) worst = Math.max(worst, Math.abs(xs[i] - b[i]) / Math.max(Math.abs(xs[i]), Math.abs(b[i]), 1e-6 * scale, floor));
  return worst;
}

/** Largest |estimate − truth|/u over a line's DNL and INL. */
function zMax(est, truth) {
  let z = 0;
  for (let k = 0; k < est.dnl.length; k++) {
    if (est.dnl[k] === est.dnl[k] && est.dnlU[k] > 0) z = Math.max(z, Math.abs(est.dnl[k] - truth.dnl[k]) / est.dnlU[k]);
    if (est.inl[k] === est.inl[k] && est.inlU[k] > 0) z = Math.max(z, Math.abs(est.inl[k] - truth.inl[k]) / est.inlU[k]);
  }
  return z;
}

const f4 = (x) => (x ? `${x.value >= 0 ? '+' : '−'}${Math.abs(x.value).toFixed(4)} ± ${x.u.toFixed(4)} LSB at ${x.code}` : '—');

export async function checkAdc({ build, ok, ownerViews }) {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', 'adc', `${name}.js`));
  const [H, St, D, Y, T] = ['histogram', 'stepped', 'detect', 'synth', 'types'].map(M);
  // The stepped cases with independent levels, as ref_adc.py takes them; the shared readings: check-adc-k21.mjs.
  const S = (o = {}) => ({ ...T.DEFAULT_ADC_SETTINGS, ...o });
  const python = findPython();
  mkdirSync(outDir, { recursive: true });
  console.log('\nL11a ADC tests (lib/inl/adc) against ref.py adc');

  // ── Synth ADCs with a known transfer ──
  const cases = [];
  const histCase = (name, spec, kind, gen) => {
    const t = Y.adcLevels(spec);
    const truth = Y.adcTruth(t);
    const codes = gen(t);
    const t0 = performance.now();
    const r = H.analyseHistogram(codes, null, S());
    const ms = performance.now() - t0;
    ok(r.histogram.input === kind, `${name}: input guessed ${r.histogram.input}, expected ${kind}`);
    const zt = zMax(r.transitions.terminal, truth.terminal);
    const zb = zMax(r.transitions.bestFit, truth.bestFit);
    ok(zt < 4.5 && zb < 4.5, `${name}: the truth off by ${zt.toFixed(2)} (terminal), ${zb.toFixed(2)} (best fit) u`);
    ok(JSON.stringify(r.transitions.missing) === JSON.stringify(truth.missing), `${name}: missing ${r.transitions.missing}, truth ${truth.missing}`);
    const tl = r.transitions.terminal;
    const sine = r.histogram.sine;
    console.log(`  ${name}: ${2 ** spec.bits} codes, ${codes.length} samples (${ms.toFixed(1)} ms), input ${r.histogram.input} (${r.histogram.inputReason.key} ${JSON.stringify(r.histogram.inputReason.params)}); max |DNL| ${f4(tl.maxDnl)}, max |INL| ${f4(tl.maxInl)}, RMS DNL ${tl.rmsDnl.toFixed(4)}; missing [${r.transitions.missing}]; β99 ${r.histogram.beta99Lsb.toFixed(4)} LSB; truth within ${zt.toFixed(2)} u (terminal), ${zb.toFixed(2)} u (best fit)${sine ? `; A ${sine.amplitudeLsb.toFixed(3)} ± ${sine.amplitudeU.toFixed(3)}, offset ${sine.offsetLsb.toFixed(3)} ± ${sine.offsetU.toFixed(3)} LSB` : ''}`);
    cases.push({ name, kind, r });
    return r;
  };
  histCase('ramp 6 bits', { bits: 6, seed: 1, dnlSigma: 0.1, bowLsb: 0.4 }, 'ramp', (t) => Y.rampCodes(t, { n: 300_000, fromLsb: -1.5, toLsb: 64.5, seed: 2 }));
  const sine = histCase('sine 8 bits', { bits: 8, seed: 3, dnlSigma: 0.08, bowLsb: 0.6 }, 'sine', (t) => Y.sineCodes(t, { n: 1_000_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 4 }));
  ok(Math.abs(sine.histogram.sine.amplitudeLsb - 130) < 4 * sine.histogram.sine.amplitudeU && Math.abs(sine.histogram.sine.offsetLsb - 0.3) < 4 * sine.histogram.sine.offsetU, 'sine 8 bits: amplitude and offset within 4 u of 130 and 0.3 LSB');
  histCase('ramp 7 bits, missing 20 and 90', { bits: 7, seed: 5, dnlSigma: 0.06, missing: [20, 90] }, 'ramp', (t) => Y.rampCodes(t, { n: 200_000, fromLsb: -1, toLsb: 128, seed: 6 }));
  histCase('sine 8 bits, missing 77 (the fixture)', { bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] }, 'sine', (t) => Y.sineCodes(t, { n: 400_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 }));
  {
    const t = Y.adcLevels({ bits: 8, seed: 9, dnlSigma: 0.05 });
    const r = H.analyseHistogram(Y.sineCodes(t, { n: 300_000, amplitudeLsb: 120, centreLsb: 127.5, seed: 10 }), null, S({ input: 'sine', bits: 8 }));
    const note = r.notes.find((n) => n.key === 'adc-not-clipped');
    ok(!!note && !r.histogram.clipped.low && !r.histogram.clipped.high, 'overdrive: a sine of 120 LSB about mid-scale is reported as not clipped');
    console.log(`  overdrive check: a sine of 120 LSB about mid-scale → ${note ? `${note.key} ${JSON.stringify(note.params)}` : 'no note'}`);
  }
  {
    const t = Y.adcLevels({ bits: 6, seed: 12, dnlSigma: 0.1, bowLsb: 0.3, missing: [33] });
    const st = Y.steppedAdc(t, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 50, noiseLsb: 0.3, seed: 13, lsbV: 0.01, zeroV: 0.1, meterNoiseV: 2e-5 });
    const t0 = performance.now();
    const r = St.analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', correlated: false }));
    const ms = performance.now() - t0;
    const truth = Y.adcTruth(st.tV);
    let zl = 0;
    for (let k = 1; k < 64; k++) zl = Math.max(zl, Math.abs(r.transitions.t[k] - st.tV[k]) / r.transitions.tU[k]);
    const zt = zMax(r.transitions.terminal, truth.terminal);
    ok(zl < 4.5 && zt < 4.5 && JSON.stringify(r.transitions.missing) === '[33]', `stepped: levels ${zl.toFixed(2)} u, lines ${zt.toFixed(2)} u, missing ${r.transitions.missing}`);
    console.log(`  stepped 6 bits: ${r.stepped.steps} steps of ${r.stepped.perStep} readings (${ms.toFixed(1)} ms, tolerance ${(r.stepped.groupTol * 1e6).toFixed(1)} µV); LSB ${(r.transitions.terminal.lsb * 1e3).toFixed(4)} mV; max |INL| ${f4(r.transitions.terminal.maxInl)}; missing [${r.transitions.missing}]; levels within ${zl.toFixed(2)} u, lines within ${zt.toFixed(2)} u of the truth`);
  }
  // ── H1b (D47, D48): the gain error of a stepped test with a known gain, against the full scale snapped from the data ──
  for (const [bits, fs, g, seed] of [[6, 0.64, 0.003, 41], [8, 2.5, -0.002, 43], [8, 2.048, 0, 45]]) {
    const m = 2 ** bits;
    const t = Y.adcLevels({ bits, seed, dnlSigma: 0.08, bowLsb: 0.3 });
    const st = Y.steppedAdc(t, { fromLsb: -1, toLsb: m, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: seed + 1, lsbV: (fs / m) * (1 + g), zeroV: 0.05 });
    const r = St.analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', bits, correlated: false }));
    const truth = Y.adcTruth(st.tV);
    const gain = r.transitions.gain;
    const name = `stepped ${bits} bits, gain ${g >= 0 ? '+' : '−'}${Math.abs(g * 100)} %`;
    if (!ok(gain.kind === 'gain' && gain.fullScale === fs && r.transitions.notFound.length === 0, `${name}: ${JSON.stringify(gain)}`)) continue;
    const zs = [];
    for (const [line, tl] of [['terminal', truth.terminal], ['bestFit', truth.bestFit]]) {
      const want = ((m - 2) * (Math.abs(tl.lsb) - fs / m)) / (fs / m);
      zs.push(`${line} ${gain[line].gainLsb >= 0 ? '+' : '−'}${Math.abs(gain[line].gainLsb).toFixed(4)} ± ${gain[line].gainU.toFixed(4)} LSB (${gain[line].pctFs.toFixed(4)} % FS) against ${want.toFixed(4)}, ${((gain[line].gainLsb - want) / gain[line].gainU).toFixed(2)} u`);
      ok(Math.abs(gain[line].gainLsb - want) < 4.5 * gain[line].gainU, `${name}, ${line}: ${gain[line].gainLsb} ± ${gain[line].gainU} against ${want}`);
    }
    console.log(`  ${name}: full scale ${fs} (from ${gain.fullScaleRaw.toPrecision(6)}); ${zs.join('; ')}`);
    cases.push({ name, kind: 'stepped', r });
  }
  for (const c of cases.filter((x) => x.kind !== 'stepped')) ok(c.r.transitions.gain.kind === 'none' && c.r.transitions.gain.why.key === 'gain-hist', `${c.name}: a histogram gives no gain error`);
  {
    // Timing: 12 bits, 10 M samples of a sine (the histogram and both lines).
    const t = Y.adcLevels({ bits: 12, seed: 21, dnlSigma: 0.05 });
    const codes = Y.sineCodes(t, { n: 10_000_000, amplitudeLsb: 2060, centreLsb: 2047.5, seed: 22 });
    const t0 = performance.now();
    const r = H.analyseHistogram(codes, null, S());
    const ms = performance.now() - t0;
    ok(r.histogram.input === 'sine' && ms < 3000, `12 bits, 10 M samples: ${ms.toFixed(0)} ms, input ${r.histogram.input}`);
    console.log(`  12 bits, 10 M samples of a sine: ${ms.toFixed(0)} ms (both input models tried, both lines), max |INL| ${f4(r.transitions.terminal.maxInl)}`);
  }

  // ── Numpy ──
  if (!python) console.log('  numpy not found: the comparison is skipped');
  else {
    const inPath = join(outDir, 'adc-in.json');
    const outPath = join(outDir, 'adc-out.json');
    writeFileSync(inPath, JSON.stringify({ cases: cases.map((c) => (c.kind === 'stepped' ? { name: c.name, kind: c.kind, t: Array.from(c.r.transitions.t.slice(1)), u: Array.from(c.r.transitions.tU.slice(1)) } : { name: c.name, kind: c.kind, counts: Array.from(c.r.histogram.counts) })) }));
    const r = spawnSync(python, [join(here, 'ref.py'), 'adc', inPath, outPath], { encoding: 'utf8' });
    if (ok(r.status === 0 && existsSync(outPath), `ref.py adc failed: ${r.stderr}`)) {
      const ref = JSON.parse(readFileSync(outPath, 'utf8')).cases;
      let all = 0;
      cases.forEach((c, i) => {
        const tr = c.r.transitions;
        const py = ref[i];
        // H1b: the slopes' u everywhere; the gain error of a stepped test (a histogram has none, in both).
        // A histogram's terminal LSB is fixed by its normalisation (u 0 in both, numpy's a rounding residue under a
        // square root), so that one u is compared relative to the LSB itself.
        const slopes = [['terminal', tr.terminal], ['bestFit', tr.bestFit]].flatMap(([line, ts]) => [[`${line} LSB`, [ts.lsb], [py[line].lsb], 0], [`${line} LSB u`, [ts.lsbU], [py[line].lsbU], c.kind !== 'stepped' && line === 'terminal' ? Math.abs(ts.lsb) : 0]]);
        ok((py.gain === null) === (tr.gain.kind === 'none'), `${c.name}: numpy ${py.gain ? 'has' : 'has no'} gain error, TS ${tr.gain.kind}`);
        if (c.kind === 'stepped') {
          const parts = [...slopes];
          if (py.gain && tr.gain.kind === 'gain') {
            parts.push(['full scale', [tr.gain.fullScale], [py.gain.fullScale], 0]);
            for (const line of ['terminal', 'bestFit']) for (const f of ['gainLsb', 'gainU', 'pctFs', 'pctFsU']) parts.push([`${line} ${f}`, [tr.gain[line][f]], [py.gain[line][f]], 0]);
          }
          const worst = Math.max(...parts.map(([, a, b, f]) => relDiff(a, b, f)));
          all = Math.max(all, worst);
          ok(worst <= 1e-9, `${c.name}: TS and numpy differ by ${worst.toExponential(2)} (${parts.find(([, a, b, f]) => relDiff(a, b, f) === worst)[0]})`);
          return;
        }
        const parts = [['T', tr.t.slice(1), py.t, 0], ...slopes];
        const tMax = Math.max(...py.t.map(Math.abs));
        for (const [line, ts] of [['terminal', tr.terminal], ['bestFit', tr.bestFit]]) {
          const fl = tMax / Math.abs(ts.lsb);
          parts.push([`${line} INL`, ts.inl.slice(1), py[line].inl, fl], [`${line} DNL`, ts.dnl.slice(1, -1), py[line].dnl, fl], [`${line} INL u`, ts.inlU.slice(1), py[line].inlU, 0]);
        }
        if (py.sine) parts.push(['sine', [c.r.histogram.sine.amplitudeLsb, c.r.histogram.sine.centreLsb], [py.sine.amplitude, py.sine.centre], 0]);
        const worst = Math.max(...parts.map(([, a, b, f]) => relDiff(a, b, f)));
        const at = parts.find(([, a, b, f]) => relDiff(a, b, f) === worst)[0];
        all = Math.max(all, worst);
        ok(worst <= 1e-9, `${c.name}: TS and numpy differ by ${worst.toExponential(2)} (${at})`);
      });
      console.log(`  numpy (IEEE 1241 eq. 20 and 27, dense covariance): levels, DNL and INL (relative to the levels), LSB, LSB u and INL u of ${cases.filter((c) => c.kind !== 'stepped').length} histograms, and LSB, LSB u, full scale and gain error (LSB, % FS, u) of ${cases.filter((c) => c.kind === 'stepped').length} stepped tests agree within ${all.toExponential(2)} relative`);
    }
  }

  // ── K21: files with both columns, typed ideals, hysteresis (check-adc-k21.mjs) ──
  const { checkAdcK21 } = await import('./check-adc-k21.mjs');
  await checkAdcK21({ build, ok, python });

  // ── The owner's logs ──
  if (!ownerViews.length) console.log('  the owner\'s logs: not found on this machine, mode detection skipped');
  for (const o of ownerViews) {
    const d = D.detectMode([{ name: o.channel ?? 'DCV', unit: o.unit ?? 'V', values: o.view.values }]);
    ok(d.mode === 'dac-staircase', `${o.name}: detected ${d.mode}`);
    console.log(`  owner's ${o.name} (${o.channel} in ${o.unit}): ${d.mode}, reason ${d.reason.key} ${JSON.stringify(d.reason.params)}`);
  }
}
