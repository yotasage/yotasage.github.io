// Step K30 (BL816, docs/inl-dnl/notes-K30.md): whether the runs can tell drift from INL (driftAlias.ts), on logs with a
// known drift. The rates of false and missed notes are the harness's study (check-driftbasis.mjs --sweep).
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseDrift, withTimes, type DriftResult } from './drift';
import { ALIAS_WARN } from './driftAlias';
import { findLevels } from './levels';
import { analyseLinearity, levelRecords, runMeta } from './linearity';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { synthLog, synthView, type SynthLogSpec, type SynthStep } from './synth';
import { en } from '../ui/i18n/inlLater2';
import { nb } from '../ui/i18n/inlLater2Nb';

const run = (dir: 1 | -1, more: Partial<SynthStep> = {}) => ({ kind: 'run', dir, dwell: 40, ...more }) as SynthStep;
const ONE_WAY = [run(-1), run(-1)];
const BOTH_WAYS = [run(1), run(-1, { from: 30, to: 0 } as Partial<SynthStep>), run(1, { from: 1, to: 31 } as Partial<SynthStep>), run(-1, { from: 30, to: 0 } as Partial<SynthStep>)];

function analyse(steps: SynthStep[], offsetV: number[], seed = 4): DriftResult {
  const drift: SynthLogSpec['drift'] = { codePoly: { offsetV, gainV: [], c0: 15.5 } };
  const log = synthLog({
    name: 'D', seed, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noText: true,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps, noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift, settleTauS: 0.05,
  });
  const view = synthView(log.truth);
  const st = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(st);
  const lin = { runs: 'all' as const };
  const recs = withTimes(levelRecords(st, levels), (v) => (st.visits[v].startMs + st.visits[v].endMs) / 2);
  return analyseDrift(recs, runMeta(levels), lin, analyseLinearity(st, levels, lin), { runChange: 'none' }, 1);
}

test('K30: two runs one way under a drift that bends say that drift and INL cannot be told apart', () => {
  for (const seed of [4, 5, 6]) {
    const a = analyse(ONE_WAY, [5e-4, 3e-4], seed).alias!;
    assert.equal(a.note, 'inl.drift.alias', `seed ${seed}: figure ${a.ratio}`);
    assert.ok(a.ratio >= ALIAS_WARN && a.hiddenV > 0 && a.hiddenV < a.sizeV, `${a.hiddenV} V of ${a.sizeV} V`);
  }
});

test('K30: the same drift with runs both ways says nothing, nor do two runs without a drift', () => {
  for (const seed of [4, 5, 6]) {
    const both = analyse(BOTH_WAYS, [5e-4, 3e-4], seed);
    assert.ok(both.offsetDegree >= 2 && both.alias, 'the drift is found');
    assert.equal(both.alias!.note, undefined, `seed ${seed}: figure ${both.alias!.ratio}`);
    const still = analyse(ONE_WAY, [], seed);
    assert.equal(still.alias?.note, undefined, `seed ${seed}, no drift: figure ${still.alias?.ratio}`);
  }
});

test('K30: the note has its words in both languages', () => {
  for (const words of [en, nb] as Array<Record<string, string>>) assert.match(words['inl.drift.alias'], /\{v\}/);
});
