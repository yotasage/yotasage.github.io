// Step L8c of docs/inl-dnl/milestones.md: the noise against level (F20), up against down runs (F24) and the limit
// check (F26).
import assert from 'node:assert/strict';
import test from 'node:test';
import { runsData, updownData } from './chart/compare';
import { compareLayout, compareList, type CompareInput } from './chart/compare';
import { noiseCodeAt } from './chart/noise';
import { LIGHT_THEME } from './chart/theme';
import { linearityOfRecords, type RunMeta } from './linearity';
import type { LevelsResult } from './levelTypes';
import type { LinearityRecord, LinearityTable } from './linearityTypes';
import { noiseFit, noisePoints } from './noise';
import { checkLimits } from './limits';
import type { StepsResult } from './types';

let seed = 3;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5;

test('noise: the fit of σ = a + b·|V| finds 40 µV + 80 ppm on visits of a negative staircase', () => {
  // 64 codes from −6 V up, 2 visits each with σ from the model and ±1 % scatter.
  const visits: Array<{ n: number; mean: number; sigma: number }> = [];
  const assign: Array<{ role: string; level: number; run: number; cluster: number }> = [];
  const levels: Array<{ code: number }> = [];
  for (let c = 0; c < 64; c++) {
    levels.push({ code: c });
    const v = -6 + c * 0.095;
    for (let k = 0; k < 2; k++) {
      visits.push({ n: 1000, mean: v + rnd() * 1e-5, sigma: (40e-6 + 80e-6 * Math.abs(v)) * (1 + 0.02 * rnd()) });
      assign.push({ role: 'run', level: c, run: k, cluster: c });
    }
  }
  visits.push({ n: 1000, mean: 0, sigma: 1 });
  assign.push({ role: 'excluded', level: 0, run: -1, cluster: 0 });
  const pts = noisePoints({ visits } as unknown as StepsResult, { visits: assign, levels } as unknown as LevelsResult);
  assert.equal(pts.x.length, 128, 'the visit left out by hand is not drawn');
  assert.equal(pts.codes.length, 64);
  const f = noiseFit(pts.codeX, pts.codeSigma)!;
  assert.ok(Math.abs(f.ppm - 80) < 1, `b ${f.ppm} ppm`);
  assert.ok(Math.abs(f.a - 40e-6) < 2e-6, `a ${f.a}`);
  assert.ok(f.r2 > 0.99 && f.n === 64 && f.seB > 0);
  assert.equal(noiseFit([1, 2], [1, 2]), null, 'two points: no fit');

  // The chart: per-code markers, the fit, the pick at its level, and the code under the pointer.
  const noise = { series: [{ name: 'A', colour: '#0072B2', pts, fit: f }] };
  const words = { code: 'Code', inl: 'INL', diff: '', pooled: '', level: '', time: '', clock: '', cm: '', cmNote: '', driftTitle: '', map: '', noRuns: '', sigma: 'σ (V)', levelV: 'Level (V)', fit: 'fit' };
  const input: CompareInput = { width: 640, height: 300, kind: 'noise', theme: LIGHT_THEME, guides: { half: false, one: false }, pick: 31, hover: null, words, noise };
  const L = compareLayout(input);
  const c = compareList(input, L);
  assert.equal(c.marks, 1);
  const P = L.panels[0];
  assert.ok(P.y0 === 0 && P.y1 > 40e-6 + 80e-6 * 6 && P.x0 < -6 && P.x1 > 0);
  const px = P.plotX + ((pts.codeX[31] - P.x0) / (P.x1 - P.x0)) * P.plotW;
  assert.equal(noiseCodeAt(P, noise, px), 31);
});

test('limits: a code passes only when its whole 95 % interval is inside', () => {
  const line = {
    inl: Float64Array.of(0, 0.1, 0.19, -0.05), inlU: Float64Array.of(0, 0.01, 0.01, 0.01), inlK: Float64Array.of(2, 2, 2, 2),
    dnl: Float64Array.of(0.1, 0.09, -0.24), dnlU: Float64Array.of(0.01, 0.01, 0.01), dnlK: Float64Array.of(2, 2, 2),
  };
  const table = { levels: [0, 1, 2, 3].map((code) => ({ code })), steps: [1, 2, 3].map((code) => ({ code, prevCode: code - 1 })), chosen: line } as unknown as LinearityTable;
  assert.equal(checkLimits(table, { inl: null, dnl: null }), null);
  const a = checkLimits(table, { inl: 0.2, dnl: null })!;
  // 0.19 + 2·0.01 = 0.21 > 0.2: the value is inside, its interval is not.
  assert.deepEqual(a.inl, ['pass', 'pass', 'fail', 'pass']);
  assert.deepEqual(a.dnl, [null, null, null, null]);
  const b = checkLimits(table, { inl: null, dnl: 0.15 })!;
  assert.deepEqual(b.dnl, [null, 'pass', 'pass', 'fail']);
  assert.deepEqual(b.failCodes, [3]);
  assert.equal(b.dnlFails, 1);
});

test('up/down: rising and falling runs with ±0.05 LSB hysteresis, offset and gain drift removed', () => {
  // 16 codes, 1 mV each; rising runs sit +0.05 mV at codes 4…11, falling −0.05 mV; runs drift in offset and gain.
  const records: LinearityRecord[] = [];
  const metas: RunMeta[] = [];
  let visit = 0;
  for (let run = 0; run < 4; run++) {
    const up = run % 2 === 0;
    const a = run * 0.2e-3;
    const b = 1 + run * 1e-3;
    for (let c = 0; c < 16; c++) {
      const h = c >= 4 && c < 12 ? (up ? 0.05e-3 : -0.05e-3) : 0;
      records.push({ row: c, code: c, visit: visit++, run, n: 100, mean: a + b * (c * 1e-3 + h) + rnd() * 1e-8, se: 1e-8 });
    }
    metas.push({ dwellClass: 0, dominant: true, full: true, startMs: run });
  }
  const lin = linearityOfRecords(records, metas);
  const d = runsData(lin, '95', (r) => `Run ${r + 1}`)!;
  const ud = updownData(d, (r) => (r % 2 === 0 ? 1 : -1), { up: 'Up', down: 'Down', diff: 'Up − down' }, ['#000', '#111', '#222']);
  assert.equal(ud.upRuns, 2);
  assert.equal(ud.downRuns, 2);
  assert.equal(ud.lines.length, 3);
  // 0.1 LSB between the directions at half the codes; each run's own offset (its mean over the codes) is removed,
  // so up − down is +0.05 LSB at codes 4…11 and −0.05 at the others: a pure offset between directions is drift.
  assert.ok(Math.abs(ud.maxAbs - 0.05) < 0.002, `max |up − down| ${ud.maxAbs}`);
  assert.ok(ud.maxCode >= 4 && ud.maxCode < 12);
  const one = updownData(d, () => -1, { up: 'Up', down: 'Down', diff: 'Up − down' }, ['#000', '#111', '#222']);
  assert.equal(one.upRuns, 0);
  assert.equal(one.lines.length, 1);
  assert.ok(Number.isNaN(one.maxAbs));
});
