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
const worst = (parts) => parts.reduce((a, b) => (b[1] > a[1] || Number.isNaN(b[1]) ? b : a));

export async function checkAdcK21({ build, ok, python }) {
  const require = createRequire(import.meta.url);
  const M = (...p) => require(join(build, 'lib', 'inl', ...p) + '.js');
  const Y = M('adc', 'synth');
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
