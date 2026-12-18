// Step K5 of docs/inl-dnl/backlog-sweep.md on a pair: N's ideal line on P's codes and the pooled-separately
// differential per run (BL245), N's own typed ideal values (BL299), the differential's line offered from the sides'
// (BL258) and no ideal line at all (BL400).
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveIdeal } from './fullscale';
import { findLevels } from './levels';
import { analysePairLinearity } from './linearity';
import { analysePair } from './pairs';
import type { PairSide } from './pairTypes';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { ownerPairSpec, synthPair, synthView, type SynthLogTruth } from './synth';

function side(truth: SynthLogTruth): PairSide {
  const view = synthView(truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  return { view, steps, levels: findLevels(steps), mask };
}

function ownerLikePair() {
  const spec = ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 });
  spec.p.drift = undefined;
  spec.p.runShifts = undefined;
  spec.n.runShifts = undefined;
  const { p, n } = synthPair(spec);
  const sp = side(p.truth);
  const sn = side(n.truth);
  return { sp, sn, pr: analysePair(sp, sn) };
}

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test('BL245: N on P\'s codes carries N\'s ideal line; the pooled-separately differential has per-run results', () => {
  const { sp, sn, pr } = ownerLikePair();
  const r = analysePairLinearity(sp, sn, pr, { assume: true });
  const nIdeal = r.n.idealUsed!;
  assert.ok(nIdeal && r.nOnP.ideal && r.nOnP.idealErrors, 'N on P\'s codes has an ideal line');
  // The same line: N's ideal level at N's own code K + s·c is N on P's ideal level at P's code c (the levels are the
  // same visits, so each N on P's level is one of N's own).
  const s = pr.relation.kind === 'mirror' ? -1 : 1;
  const spec = nIdeal.spec;
  const qN = ((spec.sign ?? 1) * spec.fullScaleV) / (spec.divisor === 'codes' ? 2 ** spec.bits : 2 ** spec.bits - 1);
  const I = r.nOnP.ideal!;
  const ks = new Set<number>();
  let checked = 0;
  for (const l of r.nOnP.levels) {
    const nl = r.n.table.levels.find((x) => Math.abs(x.value - l.value) < 1e-12);
    if (!nl) continue;
    ks.add(nl.code - s * l.code);
    near(I.offsetV + I.lsb * l.code, spec.zeroV + qN * nl.code, 1e-9, `ideal level at P's code ${l.code}`);
    checked++;
  }
  assert.equal(ks.size, 1, `one level relation: ${[...ks]}`);
  assert.ok(checked >= 8, `${checked} codes compared`);
  // The ideal errors of N on P's codes are N's own, the gain mirrored with the codes.
  near(Math.abs(r.nOnP.idealErrors!.gainLsb), Math.abs(r.n.table.idealErrors!.gainLsb), 0.02, 'gain error');
  near(r.nOnP.fullScaleV, r.n.table.fullScaleV, 1e-12, 'full scale');
  // Per run: every P run paired with one N run, tables on P's codes.
  assert.ok(r.pooledRuns.length >= 2, `${r.pooledRuns.length} runs`);
  for (const x of r.pooledRuns) {
    assert.ok(x.paired > 0 && x.nRun >= 0 && x.table.levels.length >= 2);
    // A run's pooled-separately levels are P's run minus N's run on P's codes.
    const pl = new Map(r.p.runs[x.pRun].table.levels.map((l) => [l.code, l.value]));
    for (const l of x.table.levels) assert.ok(pl.has(l.code));
  }
  // With 3 runs and no drift, each run's pooled-separately DNL lies near the pooled one.
  const P = r.pooled!.terminal!;
  const at = new Map(r.pooled!.steps.map((st, j) => [st.code, j]));
  let compared = 0;
  for (const x of r.pooledRuns.filter((y) => y.full)) {
    const T = x.table.terminal!;
    x.table.steps.forEach((st, k) => {
      const j = at.get(st.code);
      if (j === undefined) return;
      compared++;
      assert.ok(Math.abs(T.dnl[k] - P.dnl[j]) < 0.05, `run ${x.pRun} code ${st.code}: ${T.dnl[k]} vs ${P.dnl[j]}`);
    });
  }
  assert.ok(compared >= 10, `${compared} steps compared`);
});

test('BL299: N\'s own typed values (nTyped) change N\'s line, not P\'s; BL258: the differential\'s line from the sides is offered', () => {
  const { sp, sn, pr } = ownerLikePair();
  const base = analysePairLinearity(sp, sn, pr, { assume: true });
  const fsN = base.n.idealUsed!.spec.fullScaleV * 1.02;
  const own = analysePairLinearity(sp, sn, pr, { assume: true, nTyped: { fullScaleV: fsN } });
  assert.equal(own.n.idealUsed!.spec.fullScaleV, fsN);
  assert.equal(own.n.idealUsed!.from.fullScaleV, 'typed');
  assert.equal(own.p.idealUsed!.spec.fullScaleV, base.p.idealUsed!.spec.fullScaleV, 'P keeps its own');
  assert.equal(own.p.idealUsed!.from.fullScaleV, 'assumed');
  // The suggestion follows the sides: P's slope − s·N's slope.
  assert.ok(base.diffIdealSuggested && own.diffIdealSuggested);
  assert.notEqual(own.diffIdealSuggested!.spec.fullScaleV, base.diffIdealSuggested!.spec.fullScaleV);
  assert.deepEqual(base.diffIdealUsed!.spec, base.diffIdealSuggested!.spec, 'with nothing typed the suggestion is the line used');
  // Typed for the differential: the line used changes, the suggestion stays the sides'.
  const typed = analysePairLinearity(sp, sn, pr, { assume: true, diffTyped: { fullScaleV: 13 } });
  assert.equal(typed.diffIdealUsed!.spec.fullScaleV, 13);
  assert.deepEqual(typed.diffIdealSuggested!.spec, base.diffIdealSuggested!.spec);
  // A whole typed line for the differential still gets the suggestion beside it.
  const whole = analysePairLinearity(sp, sn, pr, { assume: true, diffIdeal: { bits: 4, fullScaleV: 10, divisor: 'codes', zeroV: 0, sign: null } });
  assert.equal(whole.diffIdealUsed!.spec.fullScaleV, 10);
  assert.deepEqual(whole.diffIdealSuggested!.spec, base.diffIdealSuggested!.spec);
});

test('BL400: with the ideal line left out (assume off) no side, N on P\'s codes or differential has one; % FS from the measured span', () => {
  const { sp, sn, pr } = ownerLikePair();
  const r = analysePairLinearity(sp, sn, pr, { assume: false });
  assert.equal(r.p.idealUsed, null);
  assert.equal(r.n.idealUsed, null);
  assert.equal(r.nOnP.ideal, null);
  assert.equal(r.diffIdealUsed, null);
  assert.equal(r.diffIdealSuggested, null);
  for (const t of [r.p.table, r.n.table, r.nOnP, r.matched!.table]) assert.equal(t.fullScaleFrom, 'measured');
  const first = r.p.table.levels[0];
  const last = r.p.table.levels[r.p.table.levels.length - 1];
  near(r.p.table.fullScaleV, Math.abs(last.value - first.value), 1e-15, 'P full scale');
  // resolveIdeal itself is untouched by the switch.
  assert.ok(resolveIdeal(r.p.table.levels, 1));
});
