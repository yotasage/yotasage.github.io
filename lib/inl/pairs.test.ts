// Step L3b of docs/inl-dnl/milestones.md: pairs and clocks (D18, D19) on synthetic logs with a known answer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findLevels } from './levels';
import type { PairProgress, PairResult, PairSide } from './pairTypes';
import { composeClocks, fitGroupClocks, invertClock, pairClock } from './pairClocks';
import { analysePair, fitClock, fitClockJob, pairJob } from './pairs';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { ownerPairSpec, synthLog, synthPair, synthView, type SynthLogSpec, type SynthLogTruth, type SynthPairSpec } from './synth';
import type { LevelSettings } from './levelTypes';
import type { LogClock, LogView, StepsResult } from './types';

const START = Date.UTC(2026, 11, 1, 8);

function side(truth: SynthLogTruth, settings: Partial<LevelSettings> = {}): PairSide {
  const view = synthView(truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  return { view, steps, levels: findLevels(steps, settings), mask };
}

const at = (t: number, c: LogClock, first: number) => t + c.offsetMs + c.ratePpm * 1e-6 * (t - (c.refMs ?? first));

/** Largest gap (in readings) between the fitted clock and the truth's over every reading of the other log. */
function clockError(got: LogClock, truth: SynthLogTruth): number {
  const t = truth.tMeterMs.subarray(truth.loggedFrom);
  let worst = 0;
  for (let i = 0; i < t.length; i++) worst = Math.max(worst, Math.abs(at(t[i], got, t[0]) - at(t[i], truth.clock, t[0])));
  return worst / truth.intervalMs;
}

/** z-scores of the paired visits' differential and common mode against the noise-free readings they pair. */
function zScores(r: PairResult, p: SynthLogTruth, n: SynthLogTruth): { diff: number[]; cm: number[] } {
  const diff: number[] = [];
  const cm: number[] = [];
  for (const q of r.pairs) {
    if (!q.dominant || !q.consistent) continue;
    let sd = 0;
    let sc = 0;
    let m = 0;
    for (let i = q.pFrom; i < q.pTo; i++) {
      const a = p.clean[i + p.loggedFrom];
      const b = n.clean[i + q.lag + n.loggedFrom];
      sd += a - b;
      sc += (a + b) / 2;
      m++;
    }
    diff.push(Math.abs(q.diff - sd / m) / q.diffSe);
    cm.push(Math.abs(q.cm - sc / m) / q.cmSe);
  }
  return { diff, cm };
}

function checkWithin3Se(r: PairResult, p: SynthLogTruth, n: SynthLogTruth, label: string): void {
  const z = zScores(r, p, n);
  assert.ok(z.diff.length >= 10, `${label}: ${z.diff.length} dominant pairs`);
  for (const [name, zs] of Object.entries(z)) {
    const within = zs.filter((v) => v <= 3).length / zs.length;
    assert.ok(within >= 0.95, `${label}: ${name} within 3 SE for ${(within * 100).toFixed(0)} % of pairs`);
    assert.ok(Math.max(...zs) < 5, `${label}: ${name} worst z ${Math.max(...zs).toFixed(2)}`);
  }
}

test('owner-like pair: B\'s clock within one reading, offset only, levels k ↔ 15 − k, differential and common mode within 3 SE', () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  const r = analysePair(side(p.truth), side(n.truth));
  assert.equal(r.fit.method, 'edges');
  assert.ok(clockError(r.fit.clock, n.truth) <= 1, `clock off by ${clockError(r.fit.clock, n.truth).toFixed(2)} readings`);
  assert.ok(Math.abs(r.fit.aheadMs - 28_973_000) <= 1000, `ahead ${r.fit.aheadMs}`);
  assert.equal(r.fit.rate.kept, false, '2 ppm over a few hours moves the alignment by far less than half a reading');
  assert.equal(r.fit.relation, 'opposite');
  assert.ok(r.fit.residual.rmsReadings < 1);
  assert.deepEqual([r.relation.kind, r.relation.constant], ['mirror', 15]);
  assert.ok(r.relation.share >= 0.95, `relation share ${r.relation.share}`);
  assert.ok(r.suggestion.suggested, r.suggestion.reasons.join('; '));
  // P's numbering: code k pairs P level k with N level 15 − k; the differential rises with the code.
  r.codes.forEach((c, k) => {
    assert.equal(c.code, k);
    assert.equal(c.nLevel, 15 - k);
    assert.ok(c.matched && c.pooled, `code ${k} has both results`);
  });
  assert.ok(r.codes[15].matched!.diff - r.codes[0].matched!.diff > 5.5);
  // Matched and pooled agree when every visit has its partner (to within a few SE).
  for (const c of r.codes) assert.ok(Math.abs(c.matched!.diff - c.pooled!.diff) < 5 * c.pooled!.diffSe + 5e-5, `code ${c.code}: matched ${c.matched!.diff} pooled ${c.pooled!.diff}`);
  for (const q of r.pairs) assert.ok(q.skewMs <= 500);
  checkWithin3Se(r, p.truth, n.truth, 'owner-like');
  // Shared noise is common mode: the paired readings correlate and the difference is quieter than the independent sum.
  const rs = r.pairs.filter((q) => q.dominant).map((q) => q.r).sort((a, b) => a - b);
  assert.ok(rs[rs.length >> 1] > 0.4, `median r ${rs[rs.length >> 1]}`);
});

test('a clock rate that matters is fitted and kept; a typed clock is used instead of the fit', () => {
  const spec: SynthPairSpec = ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 });
  spec.n.meter = { aheadMs: 3_600_000, ratePpm: 1000 };
  const { p, n } = synthPair(spec);
  const ps = side(p.truth);
  const ns = side(n.truth);
  const r = analysePair(ps, ns);
  assert.equal(r.fit.method, 'edges');
  assert.ok(r.fit.rate.kept && r.fit.rate.significant, `rate ${r.fit.rate.ppm.toFixed(0)} ± ${r.fit.rate.sePpm.toFixed(0)} ppm, shift ${r.fit.rate.shiftReadings.toFixed(2)}`);
  assert.ok(Math.abs(r.fit.rate.ppm - 1000) < Math.max(150, 3 * r.fit.rate.sePpm), `rate ${r.fit.rate.ppm}`);
  assert.ok(clockError(r.fit.clock, n.truth) <= 1, `clock off by ${clockError(r.fit.clock, n.truth).toFixed(2)} readings`);
  assert.ok(r.suggestion.suggested);
  checkWithin3Se(r, p.truth, n.truth, 'rate');
  // The same pair with the offset alone: the alignment drifts by about seven readings, and the pairing still works on
  // the visits' overlap, but the fit's own clock is the better one.
  const typed = analysePair(ps, ns, { useClock: { offsetMs: -3_600_000, ratePpm: 0, refMs: null, auto: false } });
  assert.equal(typed.clock.offsetMs, -3_600_000);
  assert.ok(typed.notes.some((t) => /typed/.test(t)));
});

const stairs = (seed: number, dwell: number, extra: Partial<SynthLogSpec> = {}): SynthLogSpec => ({
  name: 'S', seed, startMs: START, intervalMs: 1000, noise: { whiteV: 2e-4, ppm: 0, flickerV: 0 }, settleTauS: 0.05,
  dac: { codes: 16, zeroV: 0, lsbV: 0.1, randomLsb: 0.05, seed: 3 },
  steps: [{ kind: 'hold', v: 0.05, readings: 200 }, { kind: 'run', dir: 1, dwell: 10 }, { kind: 'hold', v: 0.83, readings: 77 }, { kind: 'run', dir: -1, dwell }, { kind: 'run', dir: 1, dwell }],
  ...extra,
});

test('two meters on one output: levels follow each other, the pair is suggested', () => {
  const a = synthLog({ ...stairs(1, 60), name: 'A' }).truth;
  const b = synthLog({ ...stairs(2, 60), name: 'B', meter: { aheadMs: -7_200_000, ratePpm: 0 }, loggedFrom: 150 }).truth;
  const r = analysePair(side(a), side(b));
  assert.equal(r.fit.method, 'edges');
  assert.ok(clockError(r.fit.clock, b) <= 1, `clock off by ${clockError(r.fit.clock, b).toFixed(2)} readings`);
  assert.equal(r.fit.relation, 'same');
  assert.deepEqual([r.relation.kind, r.relation.constant], ['follow', 0]);
  assert.ok(r.suggestion.suggested, r.suggestion.reasons.join('; '));
  checkWithin3Se(r, a, b, 'follow');
});

test('two unrelated logs are not suggested as a pair', () => {
  const a = synthLog({ ...stairs(1, 60), name: 'A' }).truth;
  const b = synthLog({ ...stairs(5, 37, { dac: { codes: 16, zeroV: -1, lsbV: 0.07, randomLsb: 0.05, seed: 9 } }), name: 'B', steps: [{ kind: 'run', dir: -1, dwell: 37 }, { kind: 'run', dir: 1, dwell: 23 }, { kind: 'run', dir: -1, dwell: 37 }] }).truth;
  const r = analysePair(side(a), side(b));
  assert.equal(r.suggestion.suggested, false, r.suggestion.reasons.join('; '));
});

test('without edges to match: the header clocks with the typed offset, and visits still pair by time', () => {
  const a = synthLog({ ...stairs(1, 60), name: 'A' }).truth;
  const b = synthLog({ ...stairs(2, 60), name: 'B', steps: [{ kind: 'hold', v: 0.4, readings: 2400 }], meter: { aheadMs: 5000, ratePpm: 0 } }).truth;
  const r = analysePair(side(a), side(b), { clock: { fallbackOffsetMs: -5000 } });
  assert.equal(r.fit.method, 'header');
  assert.deepEqual([r.clock.offsetMs, r.clock.ratePpm], [-5000, 0]);
  assert.ok(r.fit.notes.some((t) => /header clocks/.test(t)));
  assert.equal(r.suggestion.suggested, false);
  assert.ok(r.pairs.length > 0 && r.pairs.every((q) => q.lag === 0 && q.skewMs <= 1), 'readings pair by the typed offset');
});

/** A sawtooth's edges alone (8 codes, a step a second, read every 200 ms) for `fitClock`: `size(k)` scales step k. */
function sawEdges(runs: number, shiftMs: number, sign: number, size: (k: number) => number): { view: LogView; steps: StepsResult } {
  const edges = [];
  for (let k = 0; k < runs * 8; k++) {
    const reset = k % 8 === 7;
    edges.push({ at: k * 5, tMs: START + k * 1000 + shiftMs, stepV: sign * (reset ? -0.7 : 0.1 * size(k)), strength: 10, flagged: false, placed: false, schedule: 'none' });
  }
  const n = runs * 40;
  const tMs = new Float64Array(n);
  for (let i = 0; i < n; i++) tMs[i] = START - 600 + i * 200 + shiftMs;
  return { view: { n, tMs, intervalMs: 200 } as unknown as LogView, steps: { edges } as unknown as StepsResult };
}

test('a sawtooth that repeats: of the pairings whole runs apart, the one nearest the header clocks, whatever the step sizes say', () => {
  // The sizes follow the phase of each meter's readings against the steps (as on the owner's A3/B3), and agree best
  // three runs from the truth; the other meter's clock is 0.9 s ahead.
  const wobble = (k: number) => 0.9 + 0.2 * Math.sin(k * 0.61);
  const a = sawEdges(400, 0, 1, wobble);
  const b = sawEdges(400, 900, -1, (k) => wobble(k + 24));
  const r = fitClock(a, b);
  assert.equal(r.method, 'edges');
  assert.ok(Math.abs(r.aheadMs - 900) < 100, `ahead ${r.aheadMs}`);
  assert.equal(r.relation, 'opposite');
  assert.equal(r.edges.matched, 3200);
});

test('a sawtooth that repeats, a clock five runs off: the fit stays where every edge matches', () => {
  const a = sawEdges(60, 0, 1, () => 1);
  const b = sawEdges(60, 40_900, -1, () => 1);
  const r = fitClock(a, b);
  assert.ok(Math.abs(r.aheadMs - 40_900) < 100, `ahead ${r.aheadMs}`);
  assert.equal(r.edges.matched, 480);
});

/** Edges of a staircase that repeats a pattern of signed step sizes, a step a second, read every 200 ms. */
function patternEdges(pattern: number[], runs: number, shiftMs: number, sign: number, size: (k: number) => number): { view: LogView; steps: StepsResult } {
  const edges = [];
  for (let k = 0; k < runs * pattern.length; k++) {
    edges.push({ at: k * 5, tMs: START + k * 1000 + shiftMs, stepV: sign * pattern[k % pattern.length] * size(k), strength: 10, flagged: false, placed: false, schedule: 'none' });
  }
  const n = runs * pattern.length * 5;
  const tMs = new Float64Array(n);
  for (let i = 0; i < n; i++) tMs[i] = START - 600 + i * 200 + shiftMs;
  return { view: { n, tMs, intervalMs: 200 } as unknown as LogView, steps: { edges } as unknown as StepsResult };
}

/** A triangle of 8 codes: 7 steps up, 7 down (14 edges, 14 s a run), no large step. */
const TRIANGLE = [...Array(7).fill(0.1), ...Array(7).fill(-0.1)];

test('K1, BL517: a triangle staircase that repeats is paired nearest the header clocks, whatever the step sizes say', () => {
  // As the sawtooth above: the sizes agree best three runs (42 edges) from the truth, where the wobble is half a turn
  // out of phase, and the other meter is 0.9 s ahead. A triangle has no large step; its marks are the tops and bottoms.
  const wobble = (k: number) => 0.9 + 0.2 * Math.sin((k * 9 * Math.PI) / 42);
  const a = patternEdges(TRIANGLE, 300, 0, 1, wobble);
  const b = patternEdges(TRIANGLE, 300, 900, -1, (k) => wobble(k + 42));
  const r = fitClock(a, b);
  assert.equal(r.method, 'edges');
  assert.ok(Math.abs(r.aheadMs - 900) < 100, `ahead ${r.aheadMs}`);
  assert.equal(r.relation, 'opposite');
  assert.equal(r.edges.matched, 4200);
  // Offsets whole runs apart are not ambiguous; the follow pairing half a run away is (a symmetric triangle mirrored
  // is itself half a run later), and the note says so.
  for (const t of r.notes.filter((x) => /ambiguous/.test(x))) {
    const s = Number(/offset (-?[\d.]+) s away/.exec(t)?.[1]);
    assert.ok(Math.abs(Math.abs(s / 7) % 2 - 1) < 0.05, `an ambiguous offset ${s} s is not an odd number of half runs: ${t}`);
  }
});

test('K1, BL517: offsets whole runs apart are not listed as ambiguous', () => {
  const wobble = (k: number) => 0.9 + 0.2 * Math.sin(k * 0.61);
  const r = fitClock(sawEdges(400, 0, 1, wobble), sawEdges(400, 900, -1, (k) => wobble(k + 24)));
  assert.ok(Math.abs(r.aheadMs - 900) < 100, `ahead ${r.aheadMs}`);
  assert.ok(r.candidates.length >= 3, 'several offsets whole runs apart are candidates');
  assert.ok(!r.notes.some((t) => /ambiguous/.test(t)), r.notes.join('; '));
});

test('K1, BL517: on 20 000 runs a header clock one run off does not win against the pairing where every edge matches (`nearSlack`)', () => {
  // A 5-step sawtooth (5 s a run, 100 000 edges a log), the truth 0.9 s; the header clocks say 5.9 s. That pairing
  // loses one run of edges at the ends, 5 of 100 000: less than 10⁻⁴ of them, not less than half a run.
  const saw5 = [0.1, 0.1, 0.1, 0.1, -0.4];
  const a = patternEdges(saw5, 20_000, 0, 1, () => 1);
  const b = patternEdges(saw5, 20_000, 900, -1, () => 1);
  const r = fitClock(a, b, { fallbackOffsetMs: -5900 });
  assert.ok(Math.abs(r.aheadMs - 900) < 100, `ahead ${r.aheadMs}`);
  assert.equal(r.edges.matched, 100_000);
});

test('K1, BL242: a log keeps its clock when P and N are swapped, a typed clock too, and a group fits every log onto the first', () => {
  const spec: SynthPairSpec = ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 });
  spec.n.meter = { aheadMs: 3_600_000, ratePpm: 1000 };
  const { p, n } = synthPair(spec);
  const ps = side(p.truth);
  const ns = side(n.truth);
  const r = analysePair(ps, ns);
  const w = analysePair(ns, ps);
  assert.equal(r.clocks.ref, 'p');
  assert.equal(w.clocks.ref, 'n', 'the log whose readings start first stays the reference');
  assert.deepEqual(w.clocks.p, r.clocks.n, 'the same correction on the same log');
  assert.deepEqual(w.clocks.n, r.clocks.p);
  assert.ok(Math.abs(w.fit.aheadMs + r.fit.aheadMs) < 1e-6, `ahead ${r.fit.aheadMs} and ${w.fit.aheadMs}`);
  assert.ok(Math.abs((1 + w.fit.rate.ppm * 1e-6) * (1 + r.fit.rate.ppm * 1e-6) - 1) < 1e-12);
  assert.ok(w.suggestion.suggested && w.relation.share >= 0.95);
  // N's clock onto P's: the swapped pair's is the inverse, to the readings' times.
  for (const t of [ps.view.tMs[0], ps.view.tMs[ps.view.n - 1]]) {
    const back = at(at(t, w.clock, ps.view.tMs[0]), r.clock, ns.view.tMs[0]);
    assert.ok(Math.abs(back - t) < 1e-3, `round trip ${back - t} ms`);
  }
  // A typed clock swapped with the page's rule (inverted) is the same correction on the same log.
  const typed: LogClock = { offsetMs: -3_600_000, ratePpm: 1000, refMs: null, auto: false };
  const rt = analysePair(ps, ns, { useClock: typed });
  const wt = analysePair(ns, ps, { useClock: invertClock(typed, ns.view.tMs[0]) });
  for (const t of [ns.view.tMs[0], ns.view.tMs[ns.view.n - 1]]) {
    assert.ok(Math.abs(at(t, rt.clock, ns.view.tMs[0]) - at(t, wt.clocks.p, ns.view.tMs[0])) < 1e-3);
  }
  // A group of three: the third is the second meter's log again, half an hour later on its clock; any pair's clock
  // from the group's equals the pair's own fit.
  const n3 = synthPair({ ...spec, n: { ...spec.n, meter: { aheadMs: 5_400_000, ratePpm: 1000 } } }).n;
  const s3 = side(n3.truth);
  const g = fitGroupClocks([ns, ps, s3], (x, y) => fitClock(x, y));
  assert.equal(g.ref, 1, 'P starts first');
  assert.equal(g.fits[1], null);
  assert.deepEqual(g.clocks[0], r.fit.clock);
  const own = fitClock(ns, s3).clock;
  const viaGroup = pairClock(g.clocks[0], g.clocks[2]);
  for (const t of [s3.view.tMs[0], s3.view.tMs[s3.view.n - 1]]) {
    const d = at(t, own, s3.view.tMs[0]) - at(t, viaGroup, s3.view.tMs[0]);
    assert.ok(Math.abs(d) < 200, `group clock off by ${d.toFixed(1)} ms`);
  }
});

test('K1, BL242: clock arithmetic: an inverse and a composition give the times back', () => {
  const c: LogClock = { offsetMs: 12_345.6, ratePpm: -37.5, refMs: START + 3_600_000, auto: true };
  const d: LogClock = { offsetMs: -500, ratePpm: 2, refMs: START, auto: true };
  const inv = invertClock(c);
  assert.equal(inv.offsetMs, -12_345.6);
  for (const t of [START, START + 86_400_000]) {
    assert.ok(Math.abs(at(at(t, c, 0), inv, 0) - t) < 1e-6);
    assert.ok(Math.abs(at(t, composeClocks(d, c), 0) - at(at(t, c, 0), d, 0)) < 1e-6);
  }
  assert.deepEqual(invertClock({ offsetMs: 900, ratePpm: 0, refMs: null, auto: false }), { offsetMs: -900, ratePpm: 0, refMs: null, auto: false });
});

/** Runs a sliced job to the end, keeping a copy of every progress it yields. */
function drain<T>(job: Generator<PairProgress, T, void>): { ticks: PairProgress[]; value: T } {
  const ticks: PairProgress[] = [];
  for (let r = job.next(); ; r = job.next()) {
    if (r.done) return { ticks, value: r.value as T };
    ticks.push({ ...(r.value as PairProgress) });
  }
}

function checkTicks(ticks: PairProgress[], label: string): void {
  for (let i = 1; i < ticks.length; i++) {
    assert.ok(ticks[i].frac >= ticks[i - 1].frac, `${label}: frac ${ticks[i - 1].frac} then ${ticks[i].frac}`);
    if (ticks[i].phase === ticks[i - 1].phase) assert.ok(ticks[i].done >= ticks[i - 1].done, `${label}: done goes back`);
    else assert.ok(ticks[i - 1].phase === 'clock' && ticks[i].phase === 'visits', `${label}: ${ticks[i - 1].phase} then ${ticks[i].phase}`);
  }
  const last = ticks[ticks.length - 1];
  assert.ok(last.frac === 1 && last.done === last.of, `${label}: ends at ${JSON.stringify(last)}`);
}

test('BL514: the clock fit and the pairing run in slices with progress, and give the one-call result to the bit', () => {
  // 200 runs of 64 codes, 10 readings a code: about 12 800 edges a log, 6.5 M comparisons in the vote.
  const { p, n } = synthPair(ownerPairSpec({ codes: 64, dwell: 10, runs: 200, filesPerLog: 1 }));
  const ps = side(p.truth);
  const ns = side(n.truth);
  const clock = drain(fitClockJob(ps, ns));
  const once = fitClock(ps, ns);
  assert.equal(once.method, 'edges');
  const voted = clock.ticks.filter((t) => t.done > 0 && t.done < t.of);
  assert.ok(clock.ticks.length >= 8 && voted.length >= 3, `${clock.ticks.length} ticks, ${voted.length} inside the vote`);
  assert.ok(clock.ticks.every((t) => t.phase === 'clock' && t.of === clock.ticks[0].of && t.of >= 500), JSON.stringify(clock.ticks[0]));
  checkTicks(clock.ticks, 'clock');
  assert.deepStrictEqual({ ...clock.value, ms: 0 }, { ...once, ms: 0 });

  const pair = drain(pairJob(ps, ns));
  const one = analysePair(ps, ns);
  const visits = pair.ticks.filter((t) => t.phase === 'visits');
  // The pairing's ticks start at the clock's share (0.7; K25b yields there before the first visits are paired).
  assert.ok(visits.length >= 3 && visits[0].frac >= 0.7 && pair.ticks.some((t) => t.phase === 'clock' && t.frac > 0 && t.frac < 0.75), `${visits.length} pairing ticks`);
  checkTicks(pair.ticks, 'pair');
  const strip = (r: PairResult) => ({ ...r, ms: 0, fit: { ...r.fit, ms: 0 } });
  assert.deepStrictEqual(strip(pair.value), strip(one));
  assert.deepStrictEqual(strip(one).fit, { ...once, ms: 0 });
});

test('K3, BL577: two logs stamped by the PC clock are paired at it with no vote, the UTC offsets apart; the fit is still reported', () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  // Instrument control's files: N's stamps are the PC clock as P's (its meter clock corrected), N's header at UTC+02:00.
  const pv = synthView(p.truth);
  const nv0 = synthView(n.truth);
  const t = nv0.tMs;
  const tN = Float64Array.from(t, (x) => at(x, n.truth.clock, t[0]) + 3_600_000);
  const sideOf = (view: LogView): PairSide => {
    const mask = selectionMask(view, defaultSelection());
    const steps = detectSteps(view, mask);
    return { view, steps, levels: findLevels(steps), mask };
  };
  const ps = sideOf({ ...pv, pcClock: { utcOffsetMin: 60 } });
  const ns = sideOf({ ...nv0, tMs: tN, pcClock: { utcOffsetMin: 120 } });
  const r = analysePair(ps, ns);
  assert.equal(r.fit.known, 'pc-clock');
  assert.equal(r.fit.vote.peak, 0, 'no vote');
  assert.deepEqual(r.fit.clock, { offsetMs: -3_600_000, ratePpm: 0, refMs: null, auto: true });
  assert.equal(r.clock.offsetMs, -3_600_000);
  assert.equal(r.fit.method, 'edges');
  assert.ok(r.fit.edges.share > 0.9, `share ${r.fit.edges.share}`);
  assert.ok(Math.abs(r.fit.diffMs.median - 3_600_000) <= p.truth.intervalMs, `measured ${r.fit.diffMs.median}`);
  assert.equal(r.fit.rate.kept, false);
  assert.deepEqual([r.relation.kind, r.relation.constant], ['mirror', 15]);
  checkWithin3Se(r, p.truth, n.truth, 'PC clock');
  // Swapped (N's readings then start first): the same clock, turned round.
  const sw = analysePair(ns, ps);
  assert.equal(sw.fit.known, 'pc-clock');
  assert.equal(sw.fit.clock.offsetMs, 3_600_000);
  // One log from a meter: the vote, as before.
  const mixed = analysePair(ps, sideOf(nv0));
  assert.equal(mixed.fit.known, undefined);
  assert.ok(mixed.fit.vote.peak > 0);
});
