// Step L13a of docs/inl-dnl/milestones.md: the DAC architecture view (major carries, segment boundaries, resolution,
// Allan deviation and batch means, polynomial INL) and the hints.
import assert from 'node:assert/strict';
import test from 'node:test';
import { allanCurve, allanGrid, allanOf, allanPlan, ALLAN_LIMITS, analyseArch, carrySteps, polyInl, resolution } from './arch';
import { analyseBitWeights } from './bitweights';
import { archHints } from './hints';
import { findLevels } from './levels';
import { analyseLinearity, linearityOfRecords, type RunMeta } from './linearity';
import type { LevelsResult } from './levelTypes';
import type { LinearityRecord } from './linearityTypes';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { ownerPairSpec, synthPair, synthView } from './synth';
import type { LogView, SampleMask, StepsResult } from './types';

let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5;
const gauss = () => {
  let s = 0;
  for (let i = 0; i < 12; i++) s += rnd();
  return s;
};

test('Allan deviation and batch means: the cumulative-sum form equals the definition; white noise gives σ/√m and ratio 1', () => {
  const y = Float64Array.from({ length: 200 }, () => 3 + 1e-3 * gauss());
  const ms = allanGrid(y.length);
  assert.deepEqual(Array.from(ms).slice(0, 8), [1, 2, 3, 4, 6, 8, 11, 16]);
  assert.ok(ms[ms.length - 1] <= 50);
  const r = allanCurve(y, ms);
  for (let q = 0; q < ms.length; q++) {
    const m = ms[q];
    // σ²_A = Σ (mean of the next m − mean of these m)² / (2 (N − 2m + 1)), straight from the definition.
    let acc = 0;
    for (let j = 0; j + 2 * m <= y.length; j++) {
      let a = 0;
      let b = 0;
      for (let i = 0; i < m; i++) {
        a += y[j + i];
        b += y[j + m + i];
      }
      acc += ((b - a) / m) ** 2;
    }
    const ref = Math.sqrt(acc / (2 * (y.length - 2 * m + 1)));
    assert.ok(Math.abs(r.adev[q] - ref) <= 1e-9 * ref, `m ${m}: ${r.adev[q]} against ${ref}`);
  }
  const w = Float64Array.from({ length: 1 << 14 }, () => gauss());
  const wm = allanGrid(w.length);
  const wr = allanCurve(w, wm);
  for (let q = 0; q < wm.length; q++) {
    if (wm[q] > 64) break;
    assert.ok(Math.abs(wr.adev[q] * Math.sqrt(wm[q]) / wr.sigma - 1) < 0.15, `white ADEV at m ${wm[q]}`);
    assert.ok(Math.abs(wr.bmRatio[q] - 1) < 0.3, `white batch-means ratio at m ${wm[q]}: ${wr.bmRatio[q]}`);
  }
  // A random walk added: the Allan deviation has a minimum inside the range.
  let walk = 0;
  const rw = Float64Array.from({ length: 4096 }, () => (walk += 0.02 * gauss()) + gauss());
  const view = { values: rw, intervalMs: 500 } as unknown as LogView;
  const c = allanOf(view, { code: 5, visit: 0, run: 0, from: 0, to: rw.length, stretch: rw.length });
  assert.ok(!c.min.atEdge && c.min.m > 4 && c.min.m < 1024, `minimum at m ${c.min.m}`);
  assert.equal(c.min.tauS, c.min.m * 0.5);
  assert.ok(c.bmRatio[c.m.length - 1] > 1.5, 'batch means grow above white with the walk');
});

test('Allan plan: series bounded per visit, per code and in total; the mid-scale code is kept', () => {
  // A fake 10 M-reading log: 64 codes, 2 visits each of 78 000 readings, every sample kept.
  const visits: Array<{ settledStart: number; settledEnd: number }> = [];
  const assign: Array<{ role: string; level: number; run: number }> = [];
  const levels: Array<{ code: number }> = [];
  let at = 0;
  for (let c = 0; c < 64; c++) levels.push({ code: c });
  for (let k = 0; k < 2; k++) {
    for (let c = 0; c < 64; c++) {
      visits.push({ settledStart: at + 100, settledEnd: at + 78_000 });
      assign.push({ role: 'run', level: c, run: k });
      at += 78_100;
    }
  }
  const n = at;
  const view = { values: new Float64Array(n), intervalMs: 100 } as unknown as LogView;
  const mask = { n, starts: Int32Array.of(0), ends: Int32Array.of(n), kept: n } as unknown as SampleMask;
  const plan = allanPlan(view, mask, { visits } as unknown as StepsResult, { visits: assign, levels } as unknown as LevelsResult);
  const total = plan.specs.reduce((t, s) => t + s.to - s.from, 0);
  assert.ok(plan.specs.every((s) => s.to - s.from <= ALLAN_LIMITS.seriesMax), 'every series cut');
  assert.ok(total <= ALLAN_LIMITS.totalMax * 1.25, `total ${total}`);
  assert.ok(plan.thinned > 0 && plan.cut > 0);
  assert.equal(plan.midCode, 32);
  const kept = new Set(plan.specs.map((s) => s.code));
  assert.ok(kept.has(0) && kept.has(63) && kept.has(32));
});

test('major carries of a 6-bit DAC whose top bit moves between runs: bit 5 at 31→32, predicted by the weights, and the hints', () => {
  const spec = ownerPairSpec({ codes: 64, dwell: 60, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const view = synthView(synthPair(spec).p.truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  const levels = findLevels(steps);
  const res = analyseLinearity(steps, levels);
  const bw = analyseBitWeights(res);
  const plan = allanPlan(view, mask, steps, levels);
  const curves = plan.specs.map((s) => allanOf(view, s));
  const arch = analyseArch({ table: res.table, bitWeights: bw, steps, levels, allan: { codes: [], midCode: plan.midCode, readings: 0, thinned: 0, cut: 0 } });
  const car = arch.carries;
  assert.equal(car.bits, 6);
  assert.deepEqual(car.groups.map((g) => g.index), [5, 4, 3, 2, 1]);
  assert.deepEqual(car.groups.map((g) => g.count), [1, 2, 4, 8, 16]);
  const top = car.groups[0];
  assert.equal(top.steps[0].code, 32);
  assert.equal(top.steps[0].prevCode, 31);
  assert.ok(Math.abs(top.worst!.dnl - top.predictedLsb) < 0.02, `measured ${top.worst!.dnl}, predicted ${top.predictedLsb}`);
  assert.ok(top.moves.length === 1 && Math.abs(top.moves[0].deltaV - 0.85e-3) < 0.1e-3, JSON.stringify(top.moves));
  assert.deepEqual(car.maxDnlAt && [car.maxDnlAt.kind, car.maxDnlAt.index, car.maxDnlAt.code], ['carry', 5, 32]);
  const keys = arch.hints.map((h) => h.key);
  assert.ok(keys.includes('carryLargest') && keys.includes('bitMoved') && keys.includes('effectiveResolution'), keys.join());
  const cl = arch.hints.find((h) => h.key === 'carryLargest')!;
  assert.equal(cl.params.midScale, 1);
  assert.equal(arch.hints.find((h) => h.key === 'bitMoved')!.params.sameAsCarry, 1);
  assert.ok(arch.hints.every((h) => h.severity === 'fact'));
  // Resolution: a few hundred µV of noise over a span of about 6 V is above 12 bits.
  assert.ok(arch.resolution.bits > 12 && arch.resolution.noiseFreeBits < arch.resolution.bits, `bits ${arch.resolution.bits}`);
  assert.ok(Math.abs(arch.resolution.bits - arch.resolution.noiseFreeBits - Math.log2(6.6)) < 1e-12);
  assert.ok(curves.length > 0 && curves.every((c) => c.n >= ALLAN_LIMITS.seriesMin));
});

test('segmented DAC (2 thermometer MSBs, 4 binary bits): segment boundaries at 16, 32, 48 and binary carries 3…1, predicted exactly', () => {
  // Exact levels: binary weights 1 + e_i mV, segments 16 + s_j mV, two identical runs.
  const e = [0.01, -0.02, 0.03, -0.04];
  const sg = [0, 0.2, -0.1, 0.15];
  const level = (c: number) => {
    let v = 0;
    for (let i = 0; i < 4; i++) if ((c >> i) & 1) v += (2 ** i + e[i]) * 1e-3;
    for (let j = 1; j <= c >> 4; j++) v += (16 + sg[j]) * 1e-3;
    return v;
  };
  const records: LinearityRecord[] = [];
  const metas: RunMeta[] = [];
  let visit = 0;
  for (let run = 0; run < 2; run++) {
    for (let c = 0; c < 64; c++) records.push({ row: c, code: c, visit: visit++, run, n: 100, mean: level(c) + rnd() * 1e-9, se: 1e-9 });
    metas.push({ dwellClass: 0, dominant: true, full: true, startMs: run });
  }
  const res = linearityOfRecords(records, metas);
  const bw = analyseBitWeights(res, { bits: 6, thermometerMsbs: 2 });
  const car = carrySteps(res.table, bw);
  assert.deepEqual(car.groups.map((g) => `${g.kind}${g.index}@${g.steps.map((s) => s.code).join('/')}`).slice(0, 4), ['segment3@48', 'segment2@32', 'segment1@16', 'carry3@8/24/40/56']);
  for (const g of car.groups) for (const st of g.steps) assert.ok(Math.abs(st.residualLsb) < 1e-5, `${g.kind}${g.index} at ${st.code}: residual ${st.residualLsb}`);
  assert.equal(car.thermometerMsbs, 2);
  assert.equal(car.binaryBits, 4);
});

test('polynomial INL: a bow is explained by the 2nd order, an S by the 3rd; the hints say so', () => {
  const mk = (f: (x: number) => number) => {
    const records: LinearityRecord[] = [];
    for (let c = 0; c < 64; c++) records.push({ row: c, code: c, visit: c, run: 0, n: 100, mean: c * 1e-3 + f((c - 31.5) / 31.5) * 1e-3, se: 1e-9 });
    return linearityOfRecords(records, [{ dwellClass: 0, dominant: true, full: true, startMs: 0 }]);
  };
  const bow = polyInl(mk((x) => 0.1 * (x * x - 1)).table);
  assert.equal(bow.fits.length, 2);
  const b2 = bow.fits[0];
  assert.ok(b2.degree === 2 && b2.explained > 0.999999 && b2.coef[2] > 0, `bow ${b2.explained} ${b2.coef}`);
  const s = polyInl(mk((x) => 0.1 * (x ** 3 - x)).table);
  assert.ok(s.fits[0].explained < 0.5 && s.fits[1].explained > 0.999999, `S ${s.fits[0].explained} ${s.fits[1].explained}`);
  const base = { carries: carrySteps(mk(() => 0).table, null), resolution: resolution(mk(() => 0).table, [], [], []), allan: null, hints: [], ms: 0 };
  const hb = archHints(null, { ...base, poly: bow }).map((h) => h.key);
  const hs = archHints(null, { ...base, poly: s }).map((h) => h.key);
  assert.ok(hb.includes('inlBow') && !hb.includes('inlS'), hb.join());
  assert.ok(hs.includes('inlS') && !hs.includes('inlBow'), hs.join());
});

test('resolution: span over σ in bits, the level resolution from the pooled uncertainty, the RMS of the per-code σ', () => {
  const records: LinearityRecord[] = [];
  for (let c = 0; c < 16; c++) records.push({ row: c, code: c, visit: c, run: 0, n: 100, mean: c * 0.1, se: 1e-6 });
  const t = linearityOfRecords(records, [{ dwellClass: 0, dominant: true, full: true, startMs: 0 }]).table;
  const r = resolution(t, [0, 15], [0, 1.5], [1e-4, 2e-4]);
  assert.ok(Math.abs(r.spanV - 1.5) < 1e-12);
  assert.ok(Math.abs(r.codes[0].bits - Math.log2(1.5 / 1e-4)) < 1e-12);
  assert.ok(Math.abs(r.sigmaV - Math.sqrt((1e-8 + 4e-8) / 2)) < 1e-15);
  assert.ok(r.levelBits > 15 && Number.isFinite(r.codes[1].levelBits));
});
