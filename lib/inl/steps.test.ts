// Step L2 of docs/inl-dnl/milestones.md: the steps stage (D7, D11, D20, D21) on synthetic logs with a known answer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { median, medianSigma, quantile, select } from './robust';
import { defaultSelection, selectionMask } from './selection';
import { DEFAULT_STEP_SETTINGS, detectSteps, dwellClasses, stepsJob } from './steps';
import { ownerPairSpec, rng, synthLog, synthPair, synthView, type SynthLogSpec, type SynthStep } from './synth';
import { stepsAgainstTruth } from './synthCheck';
import { VISIT_CUT, VISIT_FLAGGED, type LogView, type StepsProgress, type StepsResult, type Visit } from './types';

const START = Date.UTC(2026, 11, 1);
/** A 1-mV-LSB staircase up and down with white noise only (the truth's noise-free means are then exact). */
const staircase = (noiseLsb: number, extra: Partial<SynthLogSpec> = {}): SynthLogSpec => ({
  name: 'N', seed: 5, startMs: START, intervalMs: 1000, noise: { whiteV: noiseLsb * 1e-3, ppm: 0, flickerV: 0 }, settleTauS: 0.05,
  dac: { codes: 64, zeroV: 0, lsbV: 1e-3, randomLsb: 0.05, seed: 6 }, steps: [{ kind: 'run', dir: 1, dwell: 120 }, { kind: 'run', dir: -1, dwell: 120 }], ...extra,
});
const all = (v: LogView) => selectionMask(v, { ...defaultSelection(), flagMask: 0 });

test('robust helpers: selection, median, quantile and σ from the MAD', () => {
  const a = Float64Array.from([5, 1, 4, 2, 3, 9, 7, 8, 6]);
  for (let k = 0; k < 9; k++) assert.equal(select(a.slice(), 9, k), k + 1);
  assert.equal(median(Float64Array.from([4, 1, 3, 2]), 4), 2.5);
  assert.equal(quantile(Float64Array.from([1, 2, 3, 4, 5]), 5, 0.9), 5);
  const r = rng(3);
  const g = Float64Array.from({ length: 20001 }, () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));
  const ms = medianSigma(g, g.length);
  assert.ok(Math.abs(ms.median) < 0.03 && Math.abs(ms.sigma - 1) < 0.03, `${ms.median} ${ms.sigma}`);
  assert.ok(medianSigma(Float64Array.from([1, 1, 1, 1, 2]), 5).sigma > 0, 'quantised readings still get a σ');
});

test('an owner-like log: every edge within one reading, no false edge, trims of one reading', () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 2, filesPerLog: 1 }));
  for (const s of [p, n]) {
    const view = synthView(s.truth);
    const r = detectSteps(view, selectionMask(view, defaultSelection()));
    const rep = stepsAgainstTruth(r, s.truth, view);
    assert.ok(rep.truthEdges > 30, `${rep.truthEdges} truth edges`);
    assert.deepEqual(rep.missed, [], 'every truth edge within one reading');
    assert.deepEqual(rep.falseEdges, [], 'no false edge');
    assert.ok(r.resolved.w === 2 || r.resolved.w === 3, `w ${r.resolved.w} from the 10-reading visits of the fast run`);
    assert.equal(r.resolved.leadTrim, 1);
    const dom = r.classes.find((c) => c.dominant);
    assert.ok(dom && dom.minLen >= 119 && dom.maxLen <= 121, JSON.stringify(dom));
  }
});

test('noise of 0.2 LSB: every edge within one reading, no false edge, settled means within 3 SE', () => {
  const s = synthLog(staircase(0.2));
  const view = synthView(s.truth);
  const r = detectSteps(view, all(view));
  const rep = stepsAgainstTruth(r, s.truth, view);
  assert.equal(rep.truthEdges, 126);
  assert.deepEqual(rep.missed, []);
  assert.deepEqual(rep.falseEdges, []);
  assert.ok(rep.matched >= 120 && rep.within3se >= 0.95 * rep.matched, `${rep.within3se}/${rep.matched}`);
  assert.equal(r.resolved.w, 32);
  // White noise: n_eff close to n, lag-1 ρ near 0, integrated τ near 1.
  const v = r.visits.filter((x) => !(x.quality & VISIT_CUT));
  const mid = (f: (x: Visit) => number) => median(Float64Array.from(v, f), v.length);
  assert.ok(Math.abs(mid((x) => x.nEff / x.n) - 1) < 0.25, `n_eff/n ${mid((x) => x.nEff / x.n)}`);
  assert.ok(Math.abs(mid((x) => x.rho1)) < 0.05 && Math.abs(mid((x) => x.tauInt) - 1) < 0.3);
  assert.ok(Math.abs(mid((x) => x.sigma) - 0.2e-3) < 0.02e-3, `σ ${mid((x) => x.sigma)}`);
});

test('the schedule: period, phase and the turnaround that has no edge, placed on request', () => {
  const s = synthLog(staircase(0.05));
  const view = synthView(s.truth);
  const r = detectSteps(view, all(view));
  const sc = r.schedule;
  assert.ok(sc, 'a schedule');
  assert.equal(sc.lengthReadings, 120);
  assert.ok(Math.abs(sc.periodMs - 120_000) < 1, `${sc.periodMs}`);
  assert.ok(Math.abs(sc.phaseMs - view.tMs[120]) <= 1000, 'edge 0 at the second visit');
  assert.equal(sc.missingMs.length, 1, 'the run turns at code 63: no level change, no edge');
  assert.equal(sc.off.length, 0);
  const placed = detectSteps(view, all(view), { placeOnSchedule: true });
  assert.equal(placed.schedule?.placed, 1);
  assert.equal(placed.schedule?.missingMs.length, 0);
  assert.equal(placed.visits.length, r.visits.length + 1);
  assert.ok(placed.edges.some((e) => e.placed && Math.abs(e.at - 7680) <= 1));
});

test('part boundaries and time gaps end segments; flagged readings are hints, never edges', () => {
  const n = 600;
  const values = new Float64Array(n);
  const tMs = new Float64Array(n);
  const flags = new Uint8Array(n);
  const r = rng(11);
  for (let i = 0; i < n; i++) {
    values[i] = Math.floor(i / 100) * 0.01 + 1e-5 * (r() - 0.5);
    tMs[i] = START + i * 1000 + (i >= 450 ? 60_000 : 0);
  }
  flags[200] = 1; // at an edge
  flags[330] = 1; // inside a visit
  values[330] = 0.5; // and far off: a flag alone makes no edge
  const view: LogView = { log: 'x', n, values, tMs, timed: true, flags, flagNames: ['Overrange'], partStarts: Int32Array.of(0, 250), partIds: ['a', 'b'], intervalMs: 1000 };
  const res = detectSteps(view, selectionMask(view, defaultSelection()), { w: 5 });
  assert.deepEqual(res.edges.map((e) => e.at), [100, 200, 300, 400, 500]);
  assert.equal(res.edges[1].flagged, true);
  // The flagged reading at 200 is left out of the mask and joined over (one reading): the domain runs on.
  assert.deepEqual(res.domains.map((d) => d.after), [null, 'part', 'gap']);
  assert.deepEqual(res.domains.map((d) => [d.start, d.end]), [[0, 250], [250, 450], [450, 600]]);
  const v3 = res.visits.find((v) => v.start === 300);
  assert.ok(v3 && v3.quality & VISIT_FLAGGED && v3.flaggedOut === 1, 'the flagged reading counts as left out');
  assert.ok(v3 && Math.abs(v3.mean - 0.03) < 1e-5, 'and does not move the mean');
  const v2 = res.visits.find((v) => v.start === 200);
  assert.ok(v2 && v2.settledStart >= 201, 'a flagged reading at the edge is trimmed with it');
  assert.ok(res.visits.every((v) => v.end <= 250 || v.start >= 250), 'no visit across the part boundary');
  assert.ok(res.visits.some((v) => v.start === 400 && v.end === 450 && v.quality & VISIT_CUT));
});

test('fixed trims and the 5σ clipping', () => {
  const s = synthLog(staircase(0.05, { outliers: { prob: 0.004, v: 0.01 } }));
  const view = synthView(s.truth);
  const r = detectSteps(view, all(view), { settling: { mode: 'fixed', leadS: 3, trailS: 2 } });
  assert.equal(r.resolved.leadTrim, 3);
  assert.equal(r.resolved.trailTrim, 2);
  for (const v of r.visits) {
    assert.equal(v.settledStart, v.start + 3);
    assert.equal(v.settledEnd, v.end - 2);
  }
  const clipped = r.visits.reduce((a, v) => a + v.clipped, 0);
  assert.ok(clipped >= 30 && clipped <= 90, `${clipped} readings clipped of about 60 outliers`);
  const rep = stepsAgainstTruth(r, s.truth, view);
  assert.ok(rep.within3se >= 0.95 * rep.matched, `${rep.within3se}/${rep.matched} with outliers clipped`);
});

test('a sliced job yields often and ends with the same result', () => {
  const s = synthLog(staircase(0.05, { steps: Array.from({ length: 12 }, (_, k) => ({ kind: 'run' as const, dir: (k % 2 ? -1 : 1) as 1 | -1, dwell: 120 })) }));
  const view = synthView(s.truth);
  const mask = all(view);
  const job = stepsJob(view, mask, DEFAULT_STEP_SETTINGS);
  let yields = 0;
  let last = 0;
  let r = job.next();
  while (!r.done) {
    yields++;
    const pr = r.value as StepsProgress;
    assert.ok(pr.total >= 0 && pr.done >= 0);
    last = pr.pass;
    r = job.next();
  }
  assert.ok(yields >= 5, `${yields} yields for ${view.n} readings`);
  assert.ok(last >= 1);
  assert.deepEqual((r.value as StepsResult).edges.map((e) => e.at), detectSteps(view, mask).edges.map((e) => e.at));
});

test('dwell classes: lengths more than 1.5× apart are another class; the most readings make the dominant one', () => {
  const mk = (start: number, len: number, cut = false): Visit => ({
    start, end: start + len, startMs: 0, endMs: 0, settledStart: start, settledEnd: start + len, n: len, clipped: 0, flaggedOut: 0, mean: 0, median: 0, sigma: 0, se: 0, nEff: 0,
    rho1: 0, tauInt: 1, slope: 0, sigmaSlope: 0, stepIn: 1, quality: cut ? VISIT_CUT : 0, dwellClass: -1,
  });
  const visits: Visit[] = [];
  let at = 0;
  for (let k = 0; k < 20; k++) visits.push(mk(at, 10 + (k % 2))), (at += 10 + (k % 2));
  for (let k = 0; k < 6; k++) visits.push(mk(at, 100)), (at += 100);
  visits.push(mk(at, 40, true));
  const cl = dwellClasses(visits);
  assert.equal(cl.length, 2);
  assert.deepEqual([cl[0].minLen, cl[0].maxLen, cl[0].visits], [10, 11, 20]);
  assert.deepEqual([cl[1].minLen, cl[1].maxLen, cl[1].visits, cl[1].dominant], [100, 100, 7, true]);
  assert.equal(visits[visits.length - 1].dwellClass, 1, 'a cut visit joins its neighbour');
});

test('a dwell of 5 readings with most edges inside a reading: w 2, the reading on the edge trimmed, four settled ones kept', () => {
  // As the owner's A3/B3 logs: 64 codes of 96 mV, 1 s per code read every 200 ms, sawtooth runs.
  const spec = staircase(0, {
    intervalMs: 200, settleTauS: 0.001, transitional: 0.75, noise: { whiteV: 1e-4, ppm: 0, flickerV: 0 },
    dac: { codes: 64, zeroV: 0, lsbV: 0.096, randomLsb: 0.05, seed: 6 }, steps: Array.from({ length: 40 }, () => ({ kind: 'run' as const, dir: -1 as const, dwell: 5 })),
  });
  const s = synthLog(spec);
  const view = synthView(s.truth);
  const r = detectSteps(view, selectionMask(view, defaultSelection()));
  assert.deepEqual([r.resolved.w, r.resolved.passes, r.resolved.leadTrim, r.resolved.trailTrim], [2, 1, 1, 0]);
  const rep = stepsAgainstTruth(r, s.truth, view);
  assert.ok(rep.truthEdges > 2500, `${rep.truthEdges} truth edges`);
  assert.deepEqual(rep.missed, [], 'every truth edge within one reading');
  assert.deepEqual(rep.falseEdges, [], 'no false edge');
  const whole = r.visits.filter((v) => !(v.quality & VISIT_CUT));
  const four = whole.filter((v) => v.n === 4).length;
  assert.ok(four > 0.97 * whole.length && whole.every((v) => v.n >= 3), `${four} of ${whole.length} visits with 4 settled readings`);
  // No settled reading is one taken on an edge, and the flags of a handful of readings do not fire on plain noise.
  let onEdge = 0;
  for (const v of whole) for (let i = v.settledStart; i < v.settledEnd; i++) if (s.truth.code[i + s.truth.loggedFrom] < 0) onEdge++;
  assert.ok(onEdge <= 0.02 * whole.length, `${onEdge} readings on an edge among the settled ones`);
  const flagged = whole.filter((v) => v.quality !== 0).length;
  assert.ok(flagged < 0.01 * whole.length, `${flagged} of ${whole.length} visits flagged`);
  assert.equal(r.schedule?.lengthReadings, 5);
});

/** A3-like: 64 codes of 96 mV read every 200 ms, `runs` sawtooth runs of `dwell` readings a code (step S4). */
const shortSaw = (runs: number, whiteV: number, transitional: number, extra: SynthStep[] = []): SynthLogSpec => staircase(0, {
  intervalMs: 200, settleTauS: 0.001, transitional, noise: { whiteV, ppm: 0, flickerV: 0 }, dac: { codes: 64, zeroV: 0, lsbV: 0.096, randomLsb: 0.05, seed: 6 },
  steps: [...Array.from({ length: runs }, () => ({ kind: 'run' as const, dir: -1 as const, dwell: 5 })), ...extra],
});

test('a log of 5 readings a code for two runs, then 120 for ten: every edge of both parts, none extra (S4)', () => {
  const long = Array.from({ length: 10 }, (_, k): SynthStep => ({ kind: 'run', dir: k % 2 ? -1 : 1, dwell: 120 }));
  const s = synthLog(shortSaw(2, 1e-4, 0.75, long));
  const view = synthView(s.truth);
  const r = detectSteps(view, selectionMask(view, defaultSelection()));
  const rep = stepsAgainstTruth(r, s.truth, view);
  const border = 2 * 64 * 5;
  assert.ok(rep.truthEdges > 750, `${rep.truthEdges} truth edges`);
  assert.deepEqual(rep.missed.filter((i) => i < border), [], 'every edge of the short part');
  assert.deepEqual(rep.missed.filter((i) => i >= border), [], 'every edge of the long part');
  assert.deepEqual(rep.falseEdges, [], 'no false edge');
  assert.equal(r.resolved.w, 2);
  const short = r.visits.filter((v) => v.end <= border && !(v.quality & VISIT_CUT));
  assert.ok(short.length >= 125 && short.every((v) => v.end - v.start <= 6), `${short.length} short visits`);
});
