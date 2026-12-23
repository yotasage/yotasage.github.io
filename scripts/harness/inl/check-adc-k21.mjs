// Step K21 (BL401–BL403, BL443–BL445): the ADC tests' later parts (lib/inl/adc) against numpy working from the raw
// readings with dense matrices (ref_k21.py), on synthetic ADCs with known transition levels: noise, a missing code and
// hysteresis. Called by check-adc.mjs; `node check-adc-k21.mjs <build folder>` runs it alone on a compiled lib/inl.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/** Worst difference allowed: levels relative to the largest level, everything else as said at `compare`. */
export const TOL = 1e-9;

const nums = (a) => Array.from(a, (v) => (Number.isFinite(v) ? v : null));
/** Largest |a − b| over `scale`, Infinity when one has a value where the other has none. */
export function diff(a, b, scale) {
  if (a.length !== b.length) return Infinity;
  let w = 0;
  for (let i = 0; i < a.length; i++) {
    if ((a[i] === null) !== (b[i] === null)) return Infinity;
    if (a[i] !== null) w = Math.max(w, Math.abs(a[i] - b[i]) / scale);
  }
  return w;
}
const top = (a) => Math.max(1e-300, ...a.filter((v) => v !== null).map(Math.abs));

/** Levels and both lines of a result against the reference: levels, LSB and u relative to the largest level, DNL and INL
 *  (and their u) relative to the largest level in LSB. */
export function compare(tr, py) {
  const t = nums(tr.t.slice(1));
  const parts = [['T', diff(t, py.t, top(py.t))], ['T u', diff(nums(tr.tU.slice(1)), py.tU, top(py.tU))]];
  for (const [name, l] of [['terminal', tr.terminal], ['bestFit', tr.bestFit]]) {
    const lv = top(py.t) / Math.abs(py[name].lsb);
    parts.push([`${name} LSB`, Math.abs(l.lsb / py[name].lsb - 1)], [`${name} LSB u`, Math.abs(l.lsbU - py[name].lsbU) / Math.abs(py[name].lsbU || 1)]);
    for (const [k, a] of [['inl', l.inl.slice(1)], ['inlU', l.inlU.slice(1)], ['dnl', l.dnl.slice(1, -1)], ['dnlU', l.dnlU.slice(1, -1)]]) parts.push([`${name} ${k}`, diff(nums(a), py[name][k], lv)]);
  }
  return parts;
}
/** Gain and offset errors: each value and u relative to the ideal width's (values) or its own size (u). */
export function compareErrors(tr, py, m, levels = tr.t) {
  if (tr.gain.kind !== 'gain' || tr.offset.kind !== 'offset') return [['gain or offset missing', Infinity]];
  const q = tr.gain.q;
  const lv = Math.max(...Array.from(levels.slice(1), Math.abs));
  return ['terminal', 'bestFit'].flatMap((l) => [['gainLsb', tr.gain[l].gainLsb, tr.gain[l].gainU, m * (lv / q)], ['offset', tr.offset[l].offset, tr.offset[l].offsetU, lv], ['g', tr.offset[l].g, tr.offset[l].gU, 1], ['vos', tr.offset[l].vos, tr.offset[l].vosU, lv]]
    .flatMap(([k, v, u, scale]) => [[`${l} ${k}`, Math.abs(v - py[l][k][0]) / scale], [`${l} ${k} u`, Math.abs(u / py[l][k][1] - 1)]]));
}
const worst = (parts) => parts.reduce((a, b) => (b[1] > a[1] || Number.isNaN(b[1]) ? b : a));

export async function checkAdcK21({ build, ok, python }) {
  const require = createRequire(import.meta.url);
  const M = (...p) => require(join(build, 'lib', 'inl', ...p) + '.js');
  const [Y, H, St, T] = ['synth', 'histogram', 'stepped', 'types'].map((n) => M('adc', n));
  const S = (o) => ({ ...T.DEFAULT_ADC_SETTINGS, ...o });
  const outDir = join(here, 'out', 'adc');
  mkdirSync(outDir, { recursive: true });
  console.log('\nK21 ADC tests: against numpy from the raw readings (ref_k21.py)');
  const cases = [];
  const zOf = (tr, truth) => {
    let z = 0;
    for (let k = 1; k < tr.m; k++) if (tr.t[k] === tr.t[k]) z = Math.max(z, Math.abs(tr.t[k] - truth[k]) / tr.tU[k]);
    return z;
  };

  // ── BL401: the input and the codes as two columns of one file ──
  {
    const st = Y.steppedAdc(Y.adcLevels({ bits: 6, seed: 61, dnlSigma: 0.1, bowLsb: 0.3, missing: [33] }), { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: 62, lsbV: 0.01, zeroV: 0.1, meterNoiseV: 2e-5 });
    const files = { 'time, input, code': ['Time,Vin,Code', (i) => `${i},${st.input[i].toFixed(9)},${st.codes[i]}`], 'code, input': ['Code,Vin', (i) => `${st.codes[i]},${st.input[i].toFixed(9)}`], 'input, code': ['Vin,Code', (i) => `${st.input[i].toFixed(9)},${st.codes[i]}`] };
    for (const [what, [head, row]] of Object.entries(files)) {
      const text = `${head}\n${Array.from(st.input, (_, i) => row(i)).join('\n')}\n`;
      const path = join(outDir, `k21-${head.replace(/,/g, '-').toLowerCase()}.csv`);
      writeFileSync(path, text);
      const core = new (M('worker', 'core').InlCore)();
      const logs = await core.open([{ name: 'adc.csv', data: new TextEncoder().encode(text), lastModified: 1 }]);
      const p = core.adc({ log: logs.logs[0].id, settings: { mode: 'stepped' } });
      const tr = p.result.transitions;
      const z = zOf(tr, st.tV);
      ok(p.columns?.input === 'Vin' && p.columns.codes === 'Code' && z < 4.5 && JSON.stringify(tr.missing) === '[33]', `one file (${what}): columns ${JSON.stringify(p.columns)}, levels ${z.toFixed(2)} u, missing ${tr.missing}`);
      cases.push({ name: `one file (${what})`, note: `levels within ${z.toFixed(2)} u of the truth, missing [${tr.missing}]`, ask: { kind: 'file', path, input: 'Vin', codes: 'Code', m: 64 }, parts: (py) => compare(tr, py) });
    }
  }

  // ── BL444: gain and offset errors against a typed full scale and range ──
  for (const [what, bits, fs, low, g, e, sign, missing] of [['+2.1 % and +13 mV on 0 … 2.5 V', 6, 2.5, 0, 0.021, 0.013, 1, [33]], ['−8 % and −50 mV on ±1.85 V', 7, 3.7, -1.85, -0.08, -0.05, 1, []], ['inverting, 1 … 0 V, +0.4 % and +2 mV', 6, 1, 1, 0.004, 0.002, -1, [20]]]) {
    const m = 2 ** bits;
    const q = fs / m;
    const lsbV = sign * q * (1 + g);
    const st = Y.steppedAdc(Y.adcLevels({ bits, seed: 70 + bits, dnlSigma: 0.08, bowLsb: 0.3, missing }), { fromLsb: -1, toLsb: m, stepLsb: 0.1, perStep: 25, noiseLsb: 0.3, seed: Math.round(100 * fs), lsbV, zeroV: low + sign * 0.5 * q + e - 0.5 * lsbV });
    const tr = St.analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', bits, fullScale: fs, rangeLow: low })).transitions;
    const [gl, ol] = [tr.gain.terminal, tr.offset.terminal];
    const zs = [(gl.gainLsb - (m - 2) * g) / gl.gainU, (ol.offset - e) / ol.offsetU];
    const z = zOf(tr, st.tV);
    ok(zs.every((v) => Math.abs(v) < 4.5) && z < 4.5 && JSON.stringify(tr.missing) === JSON.stringify(missing), `typed range (${what}): gain ${zs[0].toFixed(2)} u, offset ${zs[1].toFixed(2)} u off, levels ${z.toFixed(2)} u, missing ${tr.missing}`);
    cases.push({ name: `typed range, ${what}`, note: `gain ${gl.gainLsb.toFixed(4)} ± ${gl.gainU.toFixed(4)} LSB, offset ${(ol.offset * 1e3).toFixed(3)} ± ${(ol.offsetU * 1e3).toFixed(3)} mV, G ${ol.g.toFixed(5)}, V_os ${(ol.vos * 1e3).toFixed(3)} mV; the truth within ${Math.max(...zs.map(Math.abs)).toFixed(2)} u, levels within ${z.toFixed(2)} u`, ask: { kind: 'stepped', x: Array.from(st.input), codes: Array.from(st.codes), m, fs, low }, parts: (py) => [...compare(tr, py), ...compareErrors(tr, py.errors, m)] });
  }

  // ── BL403: sweeps both ways: ½ crossing, correlated levels, hysteresis ──
  {
    const W = M('adc', 'synthSweep');
    const mid = Y.adcLevels({ bits: 6, seed: 91, dnlSigma: 0.1, bowLsb: 0.3, missing: [33] });
    const h = (k) => 0.3 + 0.2 * Math.sin(k / 9);
    for (const [level, correlated, skew, hyst, missing] of [['mean', true, false, true, [33]], ['half', false, true, false, [33]], ['half', true, true, true, [33]]]) {
      const [up, down] = [1, -1].map((s) => mid.map((v, k) => v + (hyst ? (s * h(k)) / 2 : 0)));
      const o = { fromLsb: -2, toLsb: 65, stepLsb: 0.1, perStep: 30, sweeps: [1, -1, 1, -1], noise: skew ? W.skewed(0.6) : (z) => 0.4 * z, seed: 92, lsbV: 0.01, zeroV: 0.1 };
      const st = W.sweptAdc(up, down, o);
      const r = St.analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', bits: 6, level, correlated }));
      const [tr, g] = [r.transitions, r.stepped.hysteresis];
      const zh = Math.max(...Array.from({ length: 63 }, (_, i) => Math.abs(g.h[i + 1] - (hyst ? 0.01 * h(i + 1) : 0)) / g.hU[i + 1]));
      // The level found over both directions together is the middle of the two only for symmetric noise.
      const z = level === 'half' && hyst ? NaN : zOf(tr, mid.map((v) => 0.1 + 0.01 * v));
      ok(zh < 4.8 && !(z >= 4.8) && JSON.stringify(tr.missing) === JSON.stringify(missing), `sweeps (${level}${correlated ? ', correlated' : ''}): H within ${zh.toFixed(2)} u, levels ${z.toFixed(2)} u, missing ${tr.missing}`);
      cases.push({ name: `two sweeps each way, ${skew ? 'skewed' : 'normal'} noise, level ${level}${correlated ? ', correlated' : ''}`, note: `H mean ${(g.mean * 1e3).toFixed(3)} ± ${(g.meanU * 1e3).toFixed(3)} mV, largest ${(g.max.value * 1e3).toFixed(2)} mV at ${g.max.k}, within ${zh.toFixed(2)} u of the truth${z === z ? `, levels within ${z.toFixed(2)} u` : ''}`, ask: { kind: 'sweeps', x: Array.from(st.input), codes: Array.from(st.codes), m: 64, level, correlated }, parts: (py) => {
        const lv = top(py.t);
        return [...compare(tr, py), ['H', diff(nums(g.h.slice(1)), py.h, lv)], ['H u', diff(nums(g.hU.slice(1)), py.hU, top(py.hU))], ['mean H', Math.abs(g.mean - py.mean[0]) / lv], ['mean H u', Math.abs(g.meanU / py.mean[1] - 1)]];
      } });
    }
  }

  // ── BL443: the typed INL and DNL limits per code, in % FS and in volts, over a curve ──
  {
    const st = Y.steppedAdc(Y.adcLevels({ bits: 7, seed: 95, dnlSigma: 0.15, bowLsb: 0.6, missing: [50] }), { fromLsb: -1, toLsb: 128, stepLsb: 0.1, perStep: 20, noiseLsb: 0.4, seed: 96, lsbV: 0.0199, zeroV: 0.01 });
    const r = St.analyseStepped(st.input, (i) => st.codes[i] - 64, null, S({ mode: 'stepped', bits: 7, codeMin: -64, fullScale: 2.56, rangeLow: 0 }));
    const curve = (unit, pts) => ({ unit, curve: true, rows: pts.map(([from, v]) => ({ from, to: from, v })) });
    const pts = { inl: [[-64, 0.3], [0, 0.6], [63, 0.4]], dnl: [[-64, 0.006], [63, 0.009]] };
    const v = M('adc', 'limits').checkAdcLimits(r, 'bestFit', { inl: null, dnl: null, inlForm: curve('pctfs', pts.inl), dnlForm: curve('v', pts.dnl) });
    ok(v.pass === false && v.failCodes.includes(-14) && v.inlFails > 3 && v.inlFails < 124 && v.dnlFails > 3 && v.dnlFails < 122, `limits: ${v.inlFails} INL and ${v.dnlFails} DNL fails, the missing code among them`);
    const num = (a) => a.map((x) => (x === null ? null : x === 'pass' ? 1 : 0));
    const xy = (k, unit) => ({ unit, x: pts[k].map((p) => p[0]), y: pts[k].map((p) => p[1]) });
    cases.push({ name: 'limits per code, a curve in % FS and one in volts', note: `${v.inlFails} of 127 INL and ${v.dnlFails} of 126 DNL outside, ${v.failCodes.length} codes`, ask: { kind: 'stepped', x: Array.from(st.input), codes: Array.from(st.codes), m: 128, limits: { line: 'bestFit', codeMin: -64, fs: 2.56, inl: xy('inl', 'pctfs'), dnl: xy('dnl', 'v') } }, parts: (py) => [...compare(r.transitions, py), ['INL verdict', diff(num(v.inl.slice(1)), py.limits.inl, 1)], ['DNL verdict', diff(num(v.dnl.slice(1, -1)), py.limits.dnl, 1)]] });
  }

  // ── BL402, BL445: a histogram with a typed sine or ramp: levels in volts, gain and offset ──
  for (const [input, uPct, missing] of [['sine', 0, [77]], ['sine', 0.5, []], ['ramp', 0, [20, 90]], ['ramp', 0.1, []]]) {
    const [m, fs, g, e] = [256, 2.5, 0.013, -0.004];
    const q = fs / m;
    const volts = (x) => 0.5 * q + e + (x - 0.5) * q * (1 + g);
    const t = Y.adcLevels({ bits: 8, seed: 81, dnlSigma: 0.08, bowLsb: 0.6, missing });
    const [c, a, lo, hi] = [127.8, 130, -2, 257.5];
    const codes = input === 'sine' ? Y.sineCodes(t, { n: 400_000, amplitudeLsb: a, centreLsb: c, seed: 82 }) : Y.rampCodes(t, { n: 400_000, fromLsb: lo, toLsb: hi, seed: 83 });
    const amplitude = a * q * (1 + g);
    const [from, to] = [volts(lo), volts(hi)];
    const u = (uPct / 100) * (input === 'sine' ? amplitude : to - from);
    const r = H.analyseHistogram(codes, null, S({ mode: 'histogram', input, bits: 8, fullScale: fs, rangeLow: 0, sine: { amplitude, centre: volts(c), u: u || null }, ramp: { from, to, u: u || null } }));
    const k = r.histogram.known;
    const tr = r.transitions;
    const [gl, ol] = [tr.gain.terminal, tr.offset.terminal];
    const zs = [(gl.gainLsb - (m - 2) * g) / gl.gainU, (ol.offset - e) / ol.offsetU];
    const z = zOf({ m, t: k.t, tU: k.tU }, t.map(volts));
    ok(zs.every((v) => Math.abs(v) < 4.5) && z < 4.5 && JSON.stringify(tr.missing) === JSON.stringify(missing), `typed ${input}: gain ${zs[0].toFixed(2)} u, offset ${zs[1].toFixed(2)} u off, levels ${z.toFixed(2)} u, missing ${tr.missing}`);
    cases.push({
      name: `typed ${input}${uPct ? ` ± ${uPct} %` : ''}`,
      note: `gain ${gl.gainLsb.toFixed(4)} ± ${gl.gainU.toFixed(4)} LSB against ${((m - 2) * g).toFixed(4)}, offset ${(ol.offset * 1e3).toFixed(3)} ± ${(ol.offsetU * 1e3).toFixed(3)} mV against ${(e * 1e3).toFixed(3)}, levels within ${z.toFixed(2)} u, missing [${tr.missing}]`,
      ask: { kind: 'known', input, codes: Array.from(codes), m, amplitude, centre: volts(c), from, to, u, fs, low: 0 },
      parts: (py) => [
        ['T', diff(nums(k.t.slice(1)), py.t, top(py.t))], ['T u', diff(nums(k.tU.slice(1)), py.tU, top(py.tU))],
        ...['terminal', 'bestFit'].flatMap((l) => [[`${l} LSB`, Math.abs(k[l].lsb / py[l].lsb - 1)], [`${l} LSB u`, Math.abs(k[l].lsbU / py[l].lsbU - 1)]]), ...compareErrors(tr, py.errors, m, k.t),
      ],
    });
  }

  // ── BL402: the sine fitted to the codes in time ──
  {
    const { normal, rng } = M('synthBase');
    for (const [what, a, n, missing] of [['a sine 3 % over the range', 131.5, 100_000, []], ['a sine 60 % over the range, code 77 missing', 205, 20_000, [77]], ['a sine inside the range', 110, 9_000, []]]) {
      const t = Float64Array.from({ length: 256 }, (_, k) => (k ? k - 0.5 : NaN));
      for (const c of missing) t[c + 1] = t[c];
      const z = normal(rng(91));
      const f = 0.0123456789;
      const codes = Float64Array.from({ length: n }, (_, i) => Y.quantise(t, 127.9 + a * Math.sin(2 * Math.PI * f * i + 1) + 0.5 * z()));
      const t0 = performance.now();
      const r = H.analyseHistogram(codes, null, S({ mode: 'histogram', input: 'sine', bits: 8, sineFit: true }));
      const ms = performance.now() - t0;
      const g = r.histogram.fit;
      if (!ok(g?.kind === 'fit', `sine fit (${what}): ${JSON.stringify(g)}`)) continue;
      const zs = [(g.amplitudeLsb - a) / g.amplitudeU, (g.offsetLsb - 0.4) / g.offsetU];
      // A missing code bends the transfer itself, so the truth of the fit is no longer the input's to its u.
      ok(missing.length || zs.every((v) => Math.abs(v) < 4.5), `sine fit (${what}): ${zs.map((v) => v.toFixed(2)).join(', ')} u off`);
      const hs = r.histogram.sine;
      cases.push({
        name: `sine fit, ${what}`, tol: 1e-8,
        note: `A ${g.amplitudeLsb.toFixed(4)} ± ${g.amplitudeU.toFixed(4)} against ${a}, offset ${g.offsetLsb.toFixed(4)} ± ${g.offsetU.toFixed(4)} against 0.4 LSB (from the end codes: ${hs.amplitudeLsb.toFixed(2)}, ${hs.offsetLsb.toFixed(2)}), ${g.used} of ${g.samples} readings, ${ms.toFixed(0)} ms`,
        ask: { kind: 'sinefit', codes: Array.from(codes), m: 256 },
        parts: (py) => [['amplitude', Math.abs(g.amplitudeLsb / py.amplitude - 1)], ['offset', Math.abs(g.offsetLsb - py.offset) / py.amplitude], ['cycles', Math.abs(g.cycles / py.cycles - 1)], ['residual', Math.abs(g.residualLsb / py.residual - 1)],
          ['amplitude u', Math.abs(g.amplitudeU / py.amplitudeU - 1)], ['offset u', Math.abs(g.offsetU / py.offsetU - 1)], ['readings used', Math.abs(g.used - py.used)]],
      });
    }
  }

  // ── Numpy ──
  if (!python) {
    console.log('  numpy not found: the comparison is skipped');
    return;
  }
  const inPath = join(outDir, 'k21-in.json');
  const outPath = join(outDir, 'k21-out.json');
  writeFileSync(inPath, JSON.stringify({ cases: cases.map((c) => c.ask) }));
  const r = spawnSync(python, ['-B', join(here, 'ref_k21.py'), inPath, outPath], { encoding: 'utf8' });
  if (!ok(r.status === 0, `ref_k21.py failed: ${r.stderr}`)) return;
  const ref = JSON.parse(readFileSync(outPath, 'utf8')).cases;
  cases.forEach((c, i) => {
    const [at, d] = worst(c.parts(ref[i]));
    const tol = c.tol ?? TOL;
    ok(d <= tol, `${c.name}: TS and numpy differ by ${d.toExponential(2)} (${at}), ${tol} allowed`);
    console.log(`  ${c.name}: ${c.note}; numpy agrees within ${d.toExponential(1)} (worst: ${at}; ${tol} allowed)`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let bad = 0;
  await checkAdcK21({ build: process.argv[2], python: 'python', ok: (c, m) => (c ? true : (bad++, console.log(`  FAIL ${m}`), false)) });
  process.exitCode = bad ? 1 : 0;
}
