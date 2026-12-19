// Step K6c of docs/inl-dnl/backlog-sweep.md (BL247, BL244; notes-K6a.md): the run model of the error bars. Its fast
// line forms against the general `linearVariance` on explicit coefficient vectors, the bit weights' variances against
// the same, and the bars the linearity stage gives a 6-bit DAC whose top bit moves between two runs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseBitWeights } from './bitweights';
import { linearityOfRecords, type RunMeta } from './linearity';
import type { LinearityRecord } from './linearityTypes';
import type { Obs } from './linearityPool';
import { studentT975 } from './robust';
import { bitWeightVariances, fitRunModel, linearVariance, runModelLines } from './runModel';

/** A 6-bit DAC (LSB 1 mV, bit errors) logged in `runs` runs: run r holds codes from[r]…63, its top bit moved by
 *  top[r] and its offset by off[r]; one visit a code, noise from a fixed generator; visits outside runs optional. */
function dacRecords(o: { top: number[]; off: number[]; from: number[]; noiseV?: number; extra?: number }): { records: LinearityRecord[]; metas: RunMeta[] } {
  let seed = 11;
  const g = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * (o.noiseV ?? 4e-6);
  const err = [0.02e-3, -0.03e-3, 0.05e-3, -0.04e-3, 0.08e-3, -0.2e-3];
  const level = (c: number, top: number, off: number) => {
    let v = off + c * 1e-3;
    for (let b = 0; b < 6; b++) if ((c >> b) & 1) v += err[b] + (b === 5 ? top : 0);
    return v;
  };
  const records: LinearityRecord[] = [];
  let visit = 0;
  o.top.forEach((top, run) => {
    for (let c = o.from[run]; c < 64; c++) records.push({ row: c, code: c, visit: visit++, run, n: 50 + ((c * 7 + run) % 13), mean: level(c, top, o.off[run]) + g(), se: 1e-6 * (1 + (c % 3)) });
  });
  for (let i = 0; i < (o.extra ?? 0); i++) {
    const c = (i * 17) % 64;
    records.push({ row: c, code: c, visit: visit++, run: -1, n: 40, mean: level(c, 0, 0) + g(), se: 2e-6 });
  }
  const metas: RunMeta[] = o.top.map((_, k) => ({ dwellClass: 0, dominant: true, full: o.from[k] === 0, startMs: k * 1000 }));
  return { records, metas };
}

/** The observations by code as the stage pools them (each visit once, run fits left out: the model is fitted on these). */
function byCode(records: LinearityRecord[]): Map<number, Obs[]> {
  const m = new Map<number, Obs[]>();
  for (const r of records) {
    const o: Obs = { visit: r.visit, run: r.run, n: r.n, mean: r.mean, se: r.se };
    m.get(r.code)?.push(o) ?? m.set(r.code, [o]);
  }
  return m;
}

const close = (a: number, b: number, what: string, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-30), `${what}: ${a} against ${b}`);

for (const smooth of [0, 4]) test(`K6c: the fast terminal and best-fit forms equal linearVariance on the explicit coefficient vectors (smooth ${smooth})`, () => {
  const { records } = dacRecords({ top: [0.6e-3, -0.4e-3, 0.1e-3], off: [0, 0.5e-3, -0.3e-3], from: [0, 0, 24], extra: 5 });
  const m = fitRunModel(byCode(records), 'readings', {}, smooth)!;
  assert.ok(m, 'a run model');
  assert.equal(m.runs, 3);
  assert.equal(m.p, smooth ? 10 : 7);
  const codes = m.codes;
  const L = codes.length;
  const lines = runModelLines(m, codes)!;
  const mc = codes.reduce((s, c) => s + c, 0) / L;
  const sxx = codes.reduce((s, c) => s + (c - mc) ** 2, 0);
  for (let i = 0; i < L; i++) {
    const cB = codes.map((c, j) => (i === j ? 1 : 0) - 1 / L - ((codes[i] - mc) * (c - mc)) / sxx);
    const vb = linearVariance(m, cB);
    close(lines.best.v[i], vb.variance, `best ${i}`);
    if (vb.df < Infinity) close(lines.best.den[i], (vb.variance * vb.variance) / vb.df, `best den ${i}`);
    if (i > 0 && i < L - 1) {
      const f = (codes[i] - codes[0]) / (codes[L - 1] - codes[0]);
      const cT = codes.map((_, j) => (j === i ? 1 : 0) - (j === 0 ? 1 - f : 0) - (j === L - 1 ? f : 0));
      const vt = linearVariance(m, cT);
      close(lines.terminal.v[i], vt.variance, `terminal ${i}`);
      if (vt.df < Infinity) close(lines.terminal.den[i], (vt.variance * vt.variance) / vt.df, `terminal den ${i}`);
    }
  }
});

test('K6c: the bit weights\' variances equal linearVariance on the rows of (XᵀX)⁻¹Xᵀ', () => {
  const { records } = dacRecords({ top: [0.6e-3, -0.4e-3, 0.1e-3], off: [0, 0.5e-3, -0.3e-3], from: [0, 0, 24] });
  const m = fitRunModel(byCode(records), 'readings')!;
  const bw = bitWeightVariances(m, 6, 0)!;
  assert.equal(bw.length, 6);
  // Binary bits: X columns 1, bit 0 … bit 5; the weight of bit b on the 64 codes is the contrast mean(bit on) − mean(off),
  // its error against the terminal line that less 2^b times the terminal LSB, (level 63 − level 0)/63.
  for (let b = 0; b < 6; b++) {
    const c = m.codes.map((k) => (((k >> b) & 1) ? 1 : -1) / 32 - (2 ** b * (k === 63 ? 1 : k === 0 ? -1 : 0)) / 63);
    close(bw[b].variance, linearVariance(m, c).variance, `bit ${b}`);
  }
});

test('K6c: two runs whose top bit moves give the INL at mid-scale t(1) bars, D23\'s kept beside them', () => {
  const { records, metas } = dacRecords({ top: [0.5e-3, -0.5e-3], off: [0, 0.4e-3], from: [0, 0] });
  const lin = linearityOfRecords(records, metas);
  const T = lin.table.terminal!;
  const rm = lin.table.runToRun.runModel;
  assert.ok(rm, 'the run model is in the summary');
  assert.equal(rm.runs, 2);
  assert.ok(T.inlUD23 && T.inlKD23, "D23's bars are kept");
  const i32 = lin.table.levels.findIndex((l) => l.code === 32);
  // The top bit's change (1 mV between the runs) dominates: Student t on 1 degree of freedom.
  close(T.inlK[i32], studentT975(1), 'k at code 32', 1e-12);
  // The terminal INL at 32 moves by about 1 mV·(1 − 32/63) = 0.49 mV between the runs: u is half of that.
  const u = T.inlU[i32] * Math.abs(T.lsb);
  assert.ok(u > 0.2e-3 && u < 0.3e-3, `u(INL) at 32 ${u}`);
  assert.ok(T.inlUD23![i32] > 0 && T.inlUD23![i32] !== T.inlU[i32], "D23's bar is its own");
  // The bit weights take the same model: the top bit's error against the line moves by 1 mV less its share of the
  // terminal LSB (32/63 mV) between the runs; u is half of that, on 1 df, and errorU is it in LSB.
  const bw = analyseBitWeights(lin);
  const top = bw.combined!.weights[5];
  assert.ok(top.uModelV! > 0.2e-3 && top.uModelV! < 0.3e-3, `u(top bit) ${top.uModelV}`);
  close(top.k95!, studentT975(1), 'k of the top bit', 1e-12);
  close(top.errorU, top.uModelV! / Math.abs(bw.combined!.lsbV), 'errorU', 1e-12);
});

test('K6c: one run, or a model the codes cannot carry, leaves D23\'s bars alone', () => {
  const { records, metas } = dacRecords({ top: [0], off: [0], from: [0] });
  const lin = linearityOfRecords(records, metas);
  assert.equal(lin.table.runToRun.runModel, undefined);
  assert.equal(lin.table.terminal!.inlUD23, undefined);
  assert.equal(fitRunModel(byCode(records), 'readings'), null);
});
