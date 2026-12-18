// Step L3a of docs/inl-dnl/milestones.md: levels, runs and codes (D6, D9, D20) on synthetic logs with a known answer.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { LevelSettings, LevelsResult } from './levelTypes';
import { findLevels, runClasses } from './levels';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { fixtureSpec, normal, ownerPairSpec, rng, synthLog, synthPair, synthView, type SynthLogSpec, type SynthLogTruth } from './synth';
import { VISIT_DRIFTING, VISIT_EXCLUDED, VISIT_NOISY, type StepsResult } from './types';

const START = Date.UTC(2026, 11, 1);
const stairs = (codes: number, lsbV: number, steps: SynthLogSpec['steps'], extra: Partial<SynthLogSpec> = {}): SynthLogSpec => ({
  name: 'S', seed: 11, startMs: START, intervalMs: 1000, noise: { whiteV: 0.01 * lsbV, ppm: 0, flickerV: 0 }, settleTauS: 0.05,
  dac: { codes, zeroV: 0, lsbV, randomLsb: 0.05, seed: 12 }, steps, ...extra,
});

interface Got { truth: SynthLogTruth; steps: StepsResult; lv: LevelsResult }
function levelsOf(truth: SynthLogTruth, settings: Partial<LevelSettings> = {}): Got {
  const view = synthView(truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  return { truth, steps, lv: findLevels(steps, settings) };
}
const make = (spec: SynthLogSpec, settings: Partial<LevelSettings> = {}) => levelsOf(synthLog(spec).truth, settings);

/** Visits in runs whose code differs from the truth's (the first settled reading with a code), as text. */
function codeErrors(g: Got, map: (c: number) => number = (c) => c): string[] {
  const errs: string[] = [];
  g.steps.visits.forEach((v, i) => {
    const a = g.lv.visits[i];
    if (a.role !== 'run') return;
    let k = v.settledStart;
    while (k < v.settledEnd - 1 && g.truth.code[k + g.truth.loggedFrom] < 0) k++;
    const want = map(g.truth.code[k + g.truth.loggedFrom]);
    const got = g.lv.levels[a.level].code;
    if (want !== got) errs.push(`visit ${i}: ${got}, truth ${want}`);
  });
  return errs;
}
/** The codes the truth's runs visit, and the codes of the measured levels. */
const truthCodes = (t: SynthLogTruth, map: (c: number) => number = (c) => c) => [...new Set(t.visits.filter((v) => v.run >= 0).map((v) => map(v.code)))].sort((a, b) => a - b);
const measuredCodes = (lv: LevelsResult) => lv.levels.filter((l) => l.measured).map((l) => l.code).sort((a, b) => a - b);

test('an owner-like pair: levels, the fast partial run, full runs, the partial last run, dwell classes, codes', () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  for (const [s, dir] of [[p, 'up'], [n, 'down']] as const) {
    const g = levelsOf(s.truth, { direction: dir });
    const lv = g.lv;
    const map = (c: number) => c;
    assert.equal(lv.levels.length, 16, `${s.truth.name}: ${lv.levels.length} levels`);
    assert.ok(lv.clustering.clear && lv.clustering.ratio > 20, `clustering ratio ${lv.clustering.ratio}`);
    assert.deepEqual(measuredCodes(lv), truthCodes(s.truth, map));
    assert.deepEqual(codeErrors(g, map), []);
    const shape = lv.runs.map((r) => `${r.firstCode}→${r.lastCode} ${r.full ? 'full' : 'partial'} ${r.dwell}`);
    assert.equal(lv.runs.length, 4, shape.join(', '));
    const [fast, r1, r2, r3] = lv.runs;
    assert.ok(!fast.full && fast.dwell === 10 && fast.endCause === 'reset', `fast run ${shape[0]} ends by ${fast.endCause}`);
    assert.ok(r1.full && r2.full && !r3.full && r3.endCause === 'log-end' && r3.missingAtEnd > 0, shape.join(', '));
    assert.equal(lv.runClasses.length, 2);
    assert.ok(lv.runClasses[r1.dwellClass].dominant && !lv.runClasses[fast.dwellClass].dominant);
    // The synth's code 0 is −6.06 V on both sides (N mirrored), so P falls in code and voltage, N rises in voltage.
    assert.equal(r1.direction, s === p ? -1 : 1);
    assert.equal(r1.codeDirection, -1);
    assert.deepEqual(lv.nonMonotonic, []);
    assert.equal(lv.missing.length, 0, JSON.stringify(lv.missing));
    const lone = lv.visits.filter((a) => a.role === 'outside-run' || a.role === 'unmatched').length;
    if (s === p) assert.ok(lone >= 1, 'the lone visit before the test is not in a run');
  }
});

test('a non-monotonic code and a code the runs skip (nonmono fixture)', () => {
  const t = synthLog(fixtureSpec('nonmono')).truth;
  const g = levelsOf(t);
  assert.equal(g.lv.levels.length, 63, 'code 20 is never output: 63 levels');
  assert.deepEqual(g.lv.nonMonotonic.map((m) => [m.prevCode, m.code]), [[38, 39]], 'value order and run order disagree at code 40 (39 here)');
  const gap = g.lv.missing.filter((m) => m.kind === 'gap');
  assert.equal(gap.length, 1);
  assert.ok(Math.abs(gap[0].steps - 2) < 0.25 && gap[0].below === 19 && gap[0].above === 20 && !gap[0].filled, JSON.stringify(gap[0]));
  assert.ok(g.lv.runs.length === 2 && g.lv.runs.every((r) => r.full && r.disorder === 1), g.lv.runs.map((r) => `${r.full} ${r.disorder}`).join());
  // With the gap filled, every code is the truth's.
  const f = levelsOf(t, { fillGaps: true });
  assert.equal(f.lv.levels.length, 64);
  assert.deepEqual(codeErrors(f), []);
  assert.deepEqual(f.lv.nonMonotonic.map((m) => [m.prevCode, m.code]), [[39, 40]]);
  assert.deepEqual(f.lv.missing.filter((m) => m.kind === 'gap').map((m) => m.codes), [[20]]);
});

test('two codes at one level (DNL = −1): one visit holds both, the codes stay right', () => {
  const lsb = 1e-3;
  const g = make(stairs(32, lsb, [{ kind: 'run', dir: 1, dwell: 60 }, { kind: 'run', dir: 1, dwell: 60 }], { dac: { codes: 32, zeroV: 0, lsbV: lsb, randomLsb: 0, seed: 1, tweaks: [{ code: 12, deltaV: -lsb }] } }));
  assert.equal(g.lv.levels.length, 32);
  assert.deepEqual(codeErrors(g), []);
  assert.deepEqual(g.lv.missing.map((m) => [m.kind, ...m.codes]), [['shared', 11, 12]]);
  assert.ok(g.lv.runs.every((r) => r.full));
});

test('BL575: a polled log with jittered stamps and two late rows keeps its codes; two codes at one level are still found', () => {
  const lsb = 1e-3;
  const runs = Array.from({ length: 12 }, () => ({ kind: 'run', dir: 1, dwell: 5 }) as const);
  for (const tweak of [false, true]) {
    const dac = { codes: 64, zeroV: 0, lsbV: lsb, randomLsb: 0.05, seed: 3, ...(tweak ? { tweaks: [{ code: 40, deltaV: -lsb }] } : {}) };
    const { truth } = synthLog(stairs(64, lsb, runs, { intervalMs: 200, dac }));
    // Polled stamps (as Instrument control's file of meter B): σ 30 ms of jitter on every row, and in two runs a row
    // 650 ms late with every row after it, so one visit's start-to-start time is about 1.65 dwells.
    const r = normal(rng(7));
    const t = truth.tMeterMs;
    const late = [3, 8].map((q) => truth.visits[truth.runs[q].visits[25]].start + 3);
    let shift = 0;
    for (let i = 0; i < t.length; i++) {
      if (late.includes(i)) shift += 650;
      t[i] = Math.round(t[i] + shift + 30 * r());
      if (i > 0 && t[i] <= t[i - 1]) t[i] = t[i - 1] + 1;
    }
    const g = levelsOf(truth);
    assert.equal(g.lv.levels.length, 64, `${tweak}: ${g.lv.levels.length} levels`);
    assert.deepEqual(codeErrors(g), [], `${tweak}`);
    assert.deepEqual(g.lv.missing.map((m) => [m.kind, ...m.codes]), tweak ? [['shared', 39, 40]] : [], `${tweak}`);
    assert.ok(g.lv.runs.filter((q) => q.full).length >= 10, g.lv.runs.map((q) => `${q.firstCode}→${q.lastCode}`).join());
    assert.ok(g.lv.axis && g.lv.axis.held >= 2 && !g.lv.axis.few && g.lv.axis.positions === 64, JSON.stringify(g.lv.axis));
  }
});

test('BL576: a code axis that rests on very few full runs is said so', () => {
  const lsb = 1e-3;
  // Seven runs that stop short of the top and one that reaches it: one full run of eight.
  const runs = [...Array.from({ length: 7 }, () => ({ kind: 'run', dir: 1, dwell: 20, to: 29 }) as const), { kind: 'run', dir: 1, dwell: 20 } as const];
  const g = make(stairs(32, lsb, runs));
  assert.equal(g.lv.levels.length, 32);
  assert.deepEqual(g.lv.axis, { positions: 32, clusters: 32, runs: 8, full: 1, few: true, held: 0 });
  const ok = make(stairs(32, lsb, [{ kind: 'run', dir: 1, dwell: 20 }, { kind: 'run', dir: 1, dwell: 20 }]));
  assert.equal(ok.lv.axis?.few, false);
});

test('up and down runs with a turnaround that repeats the top code (flags fixture)', () => {
  const g = levelsOf(synthLog(fixtureSpec('flags')).truth);
  assert.equal(g.lv.levels.length, 64);
  assert.deepEqual(codeErrors(g), []);
  const [up, down] = g.lv.runs;
  assert.ok(g.lv.runs.length === 2 && up.full && down.full && up.direction === 1 && down.direction === -1);
  assert.ok(down.sharedStart && up.endCause === 'reversal', `${down.sharedStart} ${up.endCause}`);
  assert.equal(g.lv.missing.length, 0);
});

test('drift of half a step between runs: ambiguous clustering, codes by run position', () => {
  const lsb = 1e-3;
  for (const second of [{ kind: 'run', dir: 1, dwell: 60 }, { kind: 'run', dir: 1, dwell: 60, stopAfter: 20 * 60 }] as const) {
    const g = make(stairs(32, lsb, [{ kind: 'run', dir: 1, dwell: 60 }, second], { runShifts: [undefined, { offsetV: 0.5 * lsb }] }));
    assert.ok(!g.lv.clustering.clear, `ratio ${g.lv.clustering.ratio}`);
    assert.equal(g.lv.levels.length, 32);
    assert.deepEqual(codeErrors(g), []);
    assert.equal(g.lv.runs[1].align, 'position');
    assert.equal(g.lv.runs[1].full, second.stopAfter === undefined);
  }
});

test('code counts from 4 to 16 bits, coarse stepping of a fine DAC, first code, step, direction and a typed list', () => {
  for (const [bits, dwell, runs] of [[4, 30, 3], [8, 20, 2], [12, 12, 2], [16, 8, 1]] as const) {
    const codes = 2 ** bits;
    const steps: SynthLogSpec['steps'] = Array.from({ length: runs }, (_, k) => ({ kind: 'run' as const, dir: (k % 2 ? -1 : 1) as 1 | -1, dwell }));
    const g = make(stairs(codes, 1e-4, steps, { intervalMs: 10, settleTauS: 0.0005 }));
    assert.equal(g.lv.levels.length, codes, `${bits} bits`);
    assert.deepEqual(codeErrors(g), [], `${bits} bits`);
    assert.equal(g.lv.runs.length, runs);
    assert.ok(g.lv.runs.every((r) => r.full));
    assert.ok(g.lv.ms < 2000, `${bits} bits: ${g.lv.ms} ms`);
  }
  // A 16-bit DAC stepped every 1024 codes: 64 levels, codes 0, 1024, … from the typed step.
  const coarse = make(stairs(64, 1024 * 3e-5, [{ kind: 'run', dir: 1, dwell: 40 }, { kind: 'run', dir: -1, dwell: 40 }]), { codeStep: 1024 });
  assert.deepEqual(codeErrors(coarse, (c) => c * 1024), []);
  assert.equal(coarse.lv.levels[63].code, 63 * 1024);
  // Direction down with a first code, and a typed list.
  const base = stairs(16, 1e-3, [{ kind: 'run', dir: 1, dwell: 30 }, { kind: 'run', dir: 1, dwell: 30 }]);
  const down = make(base, { direction: 'down', firstCode: 100 });
  assert.deepEqual(codeErrors(down, (c) => 115 - c), []);
  assert.ok(down.lv.runs.every((r) => r.direction === 1 && r.codeDirection === -1));
  const list = Array.from({ length: 16 }, (_, k) => 3 * k + 7);
  assert.deepEqual(codeErrors(make(base, { codes: list }), (c) => list[c]), []);
  const short = make(base, { codes: [1, 2, 3] });
  assert.ok(short.lv.notes.some((s) => /typed list/.test(s)));
});

test('junk visits (BL516): flagged noisy by the steps stage and by the levels stage, the levels as without them', () => {
  const { p } = synthPair(ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 }));
  const g = levelsOf(p.truth);
  const step = g.lv.edgeStepV;
  // The burst of junk readings at 267–303 (uniform over −3.1…0 V): every visit there with σ over a step is noisy.
  const burst = g.steps.visits.map((v, i) => i).filter((i) => g.steps.visits[i].start >= 267 && g.steps.visits[i].start < 306 && g.steps.visits[i].n >= 3);
  assert.ok(burst.length >= 2, `${burst.length} visits in the burst`);
  for (const i of burst) {
    const v = g.steps.visits[i];
    if (v.sigma > step) assert.ok(v.quality & VISIT_NOISY, `visit ${i}: σ ${v.sigma} V, quality ${v.quality}`);
  }
  // A steps result as an older stage gave it: no noisy marks in the burst, and one visit of 8 readings at σ 1 V that
  // only drifts. The levels stage alone must leave them out, as noisy, with the levels of a result without them.
  const visits = g.steps.visits.map((v) => ({ ...v }));
  for (const i of burst) visits[i].quality &= ~VISIT_NOISY;
  Object.assign(visits[burst[0]], { n: 8, mean: -1.55, sigma: 1, se: 1 / Math.sqrt(8), quality: VISIT_DRIFTING });
  const junk: StepsResult = { ...g.steps, visits };
  const lv = findLevels(junk);
  assert.equal(lv.levels.length, 16, `${lv.levels.length} levels`);
  for (const l of lv.levels) assert.ok(Number.isFinite(l.value) && Number.isFinite(l.se), `code ${l.code}: ${l.value} ± ${l.se}`);
  for (const i of burst) if (visits[i].sigma > step) assert.equal(lv.visits[i].role, 'noisy', `visit ${i}`);
  const gone = burst.filter((i) => visits[i].sigma > step);
  const without = findLevels({ ...junk, visits: visits.map((v, i) => (gone.includes(i) ? { ...v, quality: v.quality | VISIT_EXCLUDED } : v)) });
  assert.deepEqual(lv.levels, without.levels);
  assert.deepEqual(lv.runs, without.runs);
  assert.deepEqual(codeErrors({ ...g, steps: junk, lv }), []);
});

test('run classes: a factor of 3 apart is another class; the one with the most readings is dominant', () => {
  const r = runClasses([10, 1350, 1349, 11], [400, 86400, 54000, 380], 3);
  assert.equal(r.classes.length, 2);
  assert.deepEqual(r.of, [0, 1, 1, 0]);
  assert.ok(r.classes[1].dominant && !r.classes[0].dominant);
});

test('K3, BL240 and BL257: a typed code count numbers the skipped code without fillGaps, and names the codes still short past the last', () => {
  const t = synthLog(fixtureSpec('nonmono')).truth;
  const g = levelsOf(t, { expectedCodes: 64 });
  assert.equal(g.lv.levels.length, 64, 'code 20 counted inside the step of two');
  assert.deepEqual(codeErrors(g), []);
  assert.deepEqual(g.lv.missing.filter((m) => m.kind === 'gap').map((m) => [m.codes, m.filled]), [[[20], true]]);
  assert.deepEqual(g.lv.expected, { codes: 64, found: 63, filled: 1, end: 0 });
  assert.equal(g.lv.missing.filter((m) => m.kind === 'not-measured').length, 0);
  // Two codes more than the runs reach: the gap is filled and codes 64 and 65 are named past the last code, 63.
  const more = levelsOf(t, { expectedCodes: 66 });
  assert.deepEqual(codeErrors(more), []);
  assert.deepEqual(more.lv.missing.filter((m) => m.kind === 'not-measured').map((m) => [m.codes, m.below]), [[[64, 65], 63]]);
  assert.deepEqual(more.lv.expected, { codes: 66, found: 63, filled: 1, end: 2 });
  // As many codes as the runs reach, or fewer: nothing filled, the step stays a gap (as without a count); fewer is said.
  for (const n of [63, 60]) {
    const same = levelsOf(t, { expectedCodes: n });
    assert.equal(same.lv.levels.length, 63);
    assert.ok(same.lv.missing.every((m) => !m.filled) && !same.lv.missing.some((m) => m.kind === 'not-measured'));
    assert.deepEqual(same.lv.expected, { codes: n, found: 63, filled: 0, end: 0 });
  }
  assert.equal(levelsOf(t).lv.expected, null);
});

test('K3, BL241: noisy visits that fill a run\'s hole are placed there with useNoisy, weighted by their own σ; off, they stay holes', () => {
  const g = make(stairs(16, 1e-3, [{ kind: 'run', dir: 1, dwell: 30 }, { kind: 'run', dir: 1, dwell: 30 }]));
  assert.deepEqual(codeErrors(g), []);
  const [r0, r1] = g.lv.runs;
  // Code 5 of the second run and codes 9 and 10 of both: noisy (σ × 20, the mean 0.02 LSB off).
  const mark = [r1.members[5], r0.members[9], r0.members[10], r1.members[9], r1.members[10]];
  const steps: StepsResult = { ...g.steps, visits: g.steps.visits.map((v) => ({ ...v })) };
  for (const i of mark) {
    const v = steps.visits[i];
    v.quality |= VISIT_NOISY;
    v.sigma *= 20;
    v.se *= 20;
    v.mean += 2e-5;
  }
  const off = findLevels(steps);
  for (const i of mark) assert.equal(off.visits[i].role, 'noisy');
  assert.deepEqual(off.missing.filter((m) => m.kind === 'not-measured').map((m) => m.codes), [[9, 10]], 'codes 9 and 10: holes in both runs');
  assert.equal(off.levels[5].value, g.steps.visits[r0.members[5]].mean, 'code 5 from the first run only');
  const on = findLevels(steps, { useNoisy: true });
  for (const i of mark) assert.equal(on.visits[i].role, 'run');
  assert.deepEqual(codeErrors({ ...g, steps, lv: on }), []);
  assert.equal(on.missing.filter((m) => m.kind === 'not-measured').length, 0);
  assert.ok(on.runs.every((r) => r.full && r.members.length === 16));
  // Code 5: the clean visit by n, the noisy one by n·(σ_clean/σ_noisy)² = n/400.
  const a = steps.visits[r0.members[5]];
  const b = steps.visits[r1.members[5]];
  const wb = b.n * (a.sigma / b.sigma) ** 2;
  assert.ok(Math.abs(on.levels[5].value - (a.n * a.mean + wb * b.mean) / (a.n + wb)) < 1e-15, `${on.levels[5].value}`);
  // Codes 9 and 10 rest on noisy visits only: by n.
  const c = [r0.members[9], r1.members[9]].map((i) => steps.visits[i]);
  assert.ok(Math.abs(on.levels[9].value - (c[0].n * c[0].mean + c[1].n * c[1].mean) / (c[0].n + c[1].n)) < 1e-15);
  // A hole with a visit that is not noisy in it (excluded) stays a hole.
  steps.visits[r0.members[9]].quality |= VISIT_EXCLUDED;
  const ex = findLevels(steps, { useNoisy: true });
  assert.equal(ex.visits[r0.members[10]].role, 'noisy');
  assert.equal(ex.visits[r1.members[10]].role, 'run');
});
