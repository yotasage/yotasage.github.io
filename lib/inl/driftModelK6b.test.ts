// Step K6b (BL291, docs/inl-dnl/notes-K6b.md): the drift model's coefficient uncertainty in the drift-corrected bars.
// The term's variances against explicit matrices, and analyseDrift's corrected INL and DNL bars against the same
// visits' bars without the term plus gᵀ·Cov·g from each code's mean model row, computed here by its definition.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseDrift, withTimes, type DriftRecord } from './drift';
import { findLevels } from './levels';
import { analyseLinearity, levelRecords, linearityOfRecords, runMeta } from './linearity';
import { denWith, modelVariances } from './linearityModel';
import { studentT975 } from './robust';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { normal, rng, synthLog, synthView, type SynthLogSpec } from './synth';

const near = (a: number, b: number, rel: number, what: string) =>
  assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${what}: ${a} vs ${b}`);

test('K6b: the model term per line equals diag(R·A·Cov·Aᵀ·Rᵀ) of explicit matrices', () => {
  const g = normal(rng(5));
  const codes = [0, 1, 2, 4, 5, 7, 8, 9];
  const L = codes.length;
  const p = 3;
  const rows = new Map(codes.map((c) => [c, Float64Array.from({ length: p }, () => g())]));
  const B = Array.from({ length: p * p }, () => g());
  const cov = new Float64Array(p * p);
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) cov[i * p + j] += B[i * p + k] * B[j * p + k];
  const m = modelVariances(codes, { rows, cov, p, df: 12 });
  const M = (i: number, j: number) => {
    const a = rows.get(codes[i])!;
    const b = rows.get(codes[j])!;
    let q = 0;
    for (let x = 0; x < p; x++) for (let y = 0; y < p; y++) q += a[x] * cov[x * p + y] * b[y];
    return q;
  };
  const diagOf = (R: number[][]) => R.map((r) => r.reduce((s, ri, i) => s + ri * r.reduce((t, rj, j) => t + M(i, j) * rj, 0), 0));
  const span = codes[L - 1] - codes[0];
  const term = codes.map((c, i) => codes.map((_, j) => {
    if (i === 0 || i === L - 1) return 0;
    const f = (c - codes[0]) / span;
    return (i === j ? 1 : 0) - (j === 0 ? 1 - f : 0) - (j === L - 1 ? f : 0);
  }));
  const mc = codes.reduce((s, c) => s + c, 0) / L;
  const sxx = codes.reduce((s, c) => s + (c - mc) ** 2, 0);
  const best = codes.map((ci, i) => codes.map((cj, j) => (i === j ? 1 : 0) - 1 / L - ((ci - mc) * (cj - mc)) / sxx));
  const dnl = codes.slice(1).map((_, i) => codes.map((__, j) => (j === i + 1 ? 1 : 0) - (j === i ? 1 : 0)));
  const eye = codes.map((_, i) => codes.map((__, j) => (i === j ? 1 : 0)));
  for (const [name, got, R] of [['terminal', m.terminal, term], ['best', m.best, best], ['dnl', m.dnl, dnl], ['level', m.level, eye]] as const) {
    const want = diagOf(R as number[][]);
    want.forEach((w, i) => near(got[i], w, 1e-12, `${name} ${i}`));
  }
  near(m.gain, M(L - 1, L - 1) + M(0, 0) - 2 * M(0, L - 1), 1e-12, 'gain');
});

test('K6b: adding the model term never narrows a 95 % interval (Welch–Satterthwaite on a 1-df run-to-run term)', () => {
  // u² = 1 on 1 df (t = 12.7); a term of 0.3 on 10⁴ df would raise the plain WS df to 1.69 and narrow k·u by half.
  const ws = (v: number, den: number) => (v * v) / den;
  const plain = ws(1.3, 1 + 0.09 / 1e4);
  assert.ok(studentT975(plain) * Math.sqrt(1.3) < studentT975(1) * 0.6, 'the plain rule narrows');
  const df = ws(1.3, denWith(1, 1, 0.3, 1e4));
  near(df, 1, 1e-12, 'df kept');
  assert.ok(studentT975(df) * Math.sqrt(1.3) > studentT975(1), 'wider');
  assert.equal(denWith(2, 0.5, 0, 10), 0.5, 'no term, no change');
});

function spec(seed: number): SynthLogSpec {
  // Three rising runs, the last stopped at code 20, with o(t) and g(t): the model's coefficients are less well fixed
  // than with full alternating runs (their part is about 1 % of the largest INL variance here).
  return {
    name: 'D', seed, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [{ kind: 'run', dir: 1, dwell: 40 }, { kind: 'run', dir: 1, dwell: 40 }, { kind: 'run', dir: 1, dwell: 40, stopAfter: 21 * 40 }],
    noise: { whiteV: 3e-6, ppm: 0, flickerV: 1e-6 }, drift: { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } }, settleTauS: 0.05,
  };
}

test('K6b: the drift-corrected INL, DNL and level bars carry gᵀ·Cov·g of the model (BL291)', () => {
  const log = synthLog(spec(3));
  const view = synthView(log.truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(steps);
  const lin = { runs: 'all' as const };
  const pooled = analyseLinearity(steps, levels, lin);
  const recs: DriftRecord[] = withTimes(levelRecords(steps, levels), (v) => (steps.visits[v].startMs + steps.visits[v].endMs) / 2);
  const runs = runMeta(levels);
  const d = analyseDrift(recs, runs, lin, pooled, { runChange: 'none' }, levels.settings.codeStep);
  const p = d.offsetDegree + d.gainDegree;
  assert.ok(p >= 2, `degrees ${d.offsetDegree}, ${d.gainDegree}`);
  assert.equal(d.linearity.table.runToRun.modelTerm, true);
  // The same corrected visits without the term, and each code's mean model row (readings as weights, each visit once).
  const rowOf = (r: DriftRecord) => {
    const s = (r.tMs - d.tRefMs) / d.halfSpanMs;
    const x = new Float64Array(p);
    for (let j = 0; j < d.offsetDegree; j++) x[j] = s ** (j + 1);
    for (let j = 0; j < d.gainDegree; j++) x[d.offsetDegree + j] = s ** (j + 1) * (r.code - d.c0);
    return x;
  };
  const corrected = recs.map((r) => {
    const x = rowOf(r);
    let c = 0;
    for (let j = 0; j < p; j++) c += d.coef[j] * x[j];
    return { ...r, mean: r.mean - c };
  });
  // K6c: the run model of the corrected path has the drift model's smooth columns (BL884), without the model term too.
  const plain = linearityOfRecords(corrected, runs, { ...pooled.settings, ...lin }, levels.settings.codeStep, pooled.idealUsed, null, Math.max(d.offsetDegree, d.gainDegree + 1)).table;
  const sum = new Map<number, { w: number; x: Float64Array }>();
  const seen = new Set<string>();
  for (const r of recs) {
    const key = `${r.visit}:${r.code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const e = sum.get(r.code) ?? { w: 0, x: new Float64Array(p) };
    const x = rowOf(r);
    e.w += r.n;
    for (let j = 0; j < p; j++) e.x[j] += r.n * x[j];
    sum.set(r.code, e);
  }
  const a = (code: number) => sum.get(code)!.x.map((v) => v / sum.get(code)!.w);
  const quad = (g: Float64Array) => {
    let q = 0;
    for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) q += g[j] * d.cov[j * p + k] * g[k];
    return q;
  };
  const t = d.linearity.table;
  const T = t.terminal!;
  const T0 = plain.terminal!;
  const lv = t.levels;
  const L = lv.length;
  const q = Math.abs(T.lsb);
  let share = 0;
  for (let i = 1; i < L - 1; i++) {
    const f = (lv[i].code - lv[0].code) / (lv[L - 1].code - lv[0].code);
    const ai = a(lv[i].code);
    const g = ai.map((v, j) => v - (1 - f) * a(lv[0].code)[j] - f * a(lv[L - 1].code)[j]);
    const m = quad(g) / (q * q);
    near(T.inlU[i] ** 2, T0.inlU[i] ** 2 + m, 1e-9, `terminal INL u² at ${lv[i].code}`);
    share = Math.max(share, m / T0.inlU[i] ** 2);
    near(lv[i].u ** 2, plain.levels[i].u ** 2 + quad(ai), 1e-9, `level u² at ${lv[i].code}`);
  }
  for (let i = 0; i < t.steps.length; i++) {
    const g = a(lv[i + 1].code).map((v, j) => v - a(lv[i].code)[j]);
    const sq = t.steps[i].span * q;
    near(T.dnlU[i] ** 2, T0.dnlU[i] ** 2 + quad(g) / (sq * sq), 1e-9, `DNL u² at ${t.steps[i].code}`);
    assert.ok(T.dnlK[i] * T.dnlU[i] >= T0.dnlK[i] * T0.dnlU[i] * (1 - 1e-12), `DNL interval at ${t.steps[i].code} narrowed`);
  }
  for (let i = 1; i < L - 1; i++) {
    assert.ok(T.inlK[i] * T.inlU[i] >= T0.inlK[i] * T0.inlU[i] * (1 - 1e-12), `INL interval at ${lv[i].code} narrowed`);
    assert.ok(lv[i].k95 * lv[i].u >= plain.levels[i].k95 * plain.levels[i].u * (1 - 1e-12), `level interval at ${lv[i].code} narrowed`);
  }
  // The term is there (over 0.5 % of some code's variance, far above the 1e-9 the identities hold to), and the coverage
  // factors stay finite.
  assert.ok(share > 0.005, `largest model share of the INL variance ${share}`);
  assert.ok(T.inlK.every((k, i) => i === 0 || i === L - 1 || (Number.isFinite(k) && k >= 1.96)), 'k95');
});
