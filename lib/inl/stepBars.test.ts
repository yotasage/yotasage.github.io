// Step K31 (BL587; stepBars.ts): a step's 95 % half-width against known answers (Student's t where all the variance is one
// shared change; a dense integration with scipy elsewhere), the groups' analysis of variance by hand, and the share of
// true steps it holds in made-up runs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { studentT975 } from './robust';
import { stepGroups, stepHalfWidth, type StepChanges } from './stepBars';
import { normal, rng } from './synth';

const near = (x: number, want: number, rel: number, what: string) => assert.ok(Math.abs(x / want - 1) <= rel, `${what}: ${x}, expected ${want}`);

test('one change shared by every step: Student’s t of the runs', () => {
  for (const R of [2, 3, 4, 7, 30]) {
    // Every step changes the same in a run and there is no reading noise: D² is known to R − 1 degrees of freedom.
    const change = Array.from({ length: R }, (_, r) => Math.sin(5 * r + 1));
    const steps = Array.from({ length: 6 }, () => ({ key: '0', d: change.slice(), runs: 1, m: 0 }));
    const g = stepGroups(steps).get('0')!;
    const mean = change.reduce((a, b) => a + b, 0) / R;
    const s2 = change.reduce((a, b) => a + (b - mean) ** 2, 0) / (R - 1);
    near(g.tau2, s2, 1e-12, `${R} runs, variance`);
    assert.equal(g.df, R - 1);
    near(stepHalfWidth(g, 0, 1 / R), studentT975(R - 1) * Math.sqrt(s2 / R), 1e-3, `${R} runs, half-width`);
  }
});

test('no change between runs leaves the within-visit part; the first guess does not matter', () => {
  const steps: Array<StepChanges & { key: string }> = Array.from({ length: 40 }, () => ({ key: '0', d: [1, 1, 1], runs: 1, m: 4 }));
  const g = stepGroups(steps).get('0')!;
  assert.equal(g.tau2, 0);
  near(stepHalfWidth(g, 9, 1 / 3), 1.959964 * 3, 1e-6, 'normal');
  const h = stepGroups([{ key: 'a', d: [0, 3], runs: 1, m: 1 }, { key: 'a', d: [0, 1], runs: 1, m: 1 }, { key: 'b', d: [5], runs: 2, m: 1 }]);
  assert.equal(h.size, 1, 'a group needs two runs');
  const a = h.get('a')!;
  // D = ∓1, D² = 2; residuals ±½ four times: S² = 1, on 1 degree of freedom; n = 2.
  near(a.tau2, 2 - 1 / 2, 1e-12, 'by hand');
  const half = stepHalfWidth(a, 1, 0.5);
  for (const from of [1e-6, 1, 100]) near(stepHalfWidth(a, 1, 0.5, from), half, 1e-7, 'from another guess');
  assert.ok(stepHalfWidth(a, 2, 0.5) > half && stepHalfWidth(a, 1, 1) > half);
  assert.equal(stepHalfWidth(stepGroups([{ key: 'z', d: [0, 0], runs: 1, m: 0 }]).get('z')!, 0, 1), 0, 'nothing varies');
});

test('the half-widths hold the true step in 95 % of made-up logs of two and three runs, shared or not', () => {
  for (const [R, n, shared, own] of [[2, 8, 3, 0], [2, 8, 2, 1], [3, 16, 3, 0.5], [3, 1, 2, 0], [2, 32, 0, 0]]) {
    const g = normal(rng(77));
    let held = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const D = Array.from({ length: R }, () => shared * g());
      const d = Array.from({ length: n }, () => D.map((v) => v + own * g() + g()));
      const steps = [...d.map((q) => ({ key: '0', d: q, runs: 1, m: 1 })), ...Array.from({ length: n === 1 ? 20 : 0 }, () => ({ key: '1', d: D.map(() => own * g() + g()), runs: 1, m: 1 }))];
      const h = stepHalfWidth(stepGroups(steps).get('0')!, 1 / R, 1 / R);
      if (Math.abs(d[0].reduce((a, b) => a + b, 0) / R) <= h) held++;
    }
    const share = held / N;
    assert.ok(share > 0.93 && share < 0.985, `${R} runs, ${n} steps, shared ${shared}, own ${own}: ${share}`);
  }
});
