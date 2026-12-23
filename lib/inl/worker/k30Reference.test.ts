/** K30: a log its reference cannot serve goes without results alone; the other logs and pairs are analysed as usual. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainPart } from '../synth';
import { rng } from '../synthBase';
import type { ReferenceSpec } from '../reference';
import { InlCore } from './core';
import { checkReply, type AnalysePayload, type InlSettingsV1 } from './protocol';

const START = Date.UTC(2026, 11, 8, 9);
const N = 16 * 2 * 40;
/** A staircase of 16 codes twice, 40 readings a code, from `at` ms. */
function stairs(name: string, at: number, seed: number) {
  const r = rng(seed);
  const v = Float64Array.from({ length: N }, (_, i) => 0.1 + 0.02 * (Math.floor(i / 40) % 16) + 2e-6 * (r() - 0.5));
  return plainPart(name, v.map((_, i) => at + 1000 * i), v, 'DCV', 'V');
}
const LATE = START + 6 * 3_600_000;
function setUp(ref: (i: number) => number = () => 2, n = N + 60) {
  const core = new InlCore({ budgetMs: Infinity });
  const t = Float64Array.from({ length: n }, (_, i) => START - 30_000 + 1000 * i);
  core.addParts([stairs('A', START, 1), stairs('B', START, 2), stairs('C', LATE, 3), plainPart('R', t, t.map((_, i) => ref(i)), 'DCV', 'V')]);
  return core;
}
const [A, B, C, R] = ['log:A', 'log:B', 'log:C', 'log:R'];
const reference = (more: Partial<ReferenceSpec> = {}): ReferenceSpec => ({ log: R, mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 'auto', ...more });
const every = (ids: string[], spec: ReferenceSpec): InlSettingsV1 => ({ v: 1, only: ids, logs: Object.fromEntries(ids.map((id) => [id, { reference: spec }])), pairs: [] });
/** Without the stages' own running times. */
function timeless(v: unknown): unknown {
  if (v instanceof Map) return [...v].map(timeless);
  if (Array.isArray(v)) return v.map(timeless);
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'ms' && k !== 'timings').map(([k, q]) => [k, timeless(q)]));
}
const passes = (p: AnalysePayload) => assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: p }).ok, true, 'the reply passes the check');

test('three logs on one reference, one of them measured later: it alone has no results, and the reply says why', async () => {
  for (const mode of ['ratio', 'difference'] as const) {
    const core = setUp();
    const spec = reference({ mode });
    const p = await core.analyse({ ...every([A, B, C], spec), pairs: [{ p: A, n: B }, { p: B, n: C }] });
    passes(p);
    assert.deepEqual(p.logs.map((l) => l.log), [A, B]);
    assert.deepEqual(p.pairs.map((q) => [q.p, q.n]), [[A, B]]);
    assert.deepEqual(p.leftOut, [{ log: C, ref: R, why: 'uncovered', uncovered: N, firstMs: LATE, lastMs: LATE + 1000 * (N - 1), fromMs: START - 30_000, toMs: START - 30_000 + 1000 * (N + 59), maxGapMs: 3000 }]);
    // The others are what they are without it, in the reference's unit.
    const alone = await setUp().analyse({ ...every([A, B], spec), pairs: [{ p: A, n: B }] });
    assert.equal(alone.leftOut, undefined);
    assert.deepEqual(timeless(p.logs), timeless(alone.logs));
    assert.deepEqual(timeless(p.pairs), timeless(alone.pairs));
    for (const l of p.logs) assert.equal(l.linearity.value!.linearity.unit, mode === 'ratio' ? 'V/V' : undefined);
    // Another choice for it alone: its own volts, the others kept.
    const s = every([A, B, C], spec);
    delete s.logs![C].reference;
    const own = await core.analyse(s);
    assert.equal(own.leftOut, undefined);
    assert.deepEqual(own.logs.map((l) => [l.log, l.linearity.value!.linearity.unit]), [[A, mode === 'ratio' ? 'V/V' : undefined], [B, mode === 'ratio' ? 'V/V' : undefined], [C, undefined]]);
  }
});

test('part of a log not covered, a reference of one reading, and a ratio to 0 V', async () => {
  // Every log but its first readings: how many, and from when to when.
  const late = setUp();
  const some = await late.analyse(every([A], reference({ clock: { offsetMs: 40_000, ratePpm: 0, refMs: null, auto: false } })));
  passes(some);
  assert.deepEqual([some.logs.length, some.leftOut![0].uncovered, some.leftOut![0].firstMs, some.leftOut![0].lastMs], [0, 10, START, START + 9000]);
  const short = await setUp(() => 2, 1).analyse(every([A, B], reference()));
  passes(short);
  assert.deepEqual(short.leftOut!.map((q) => [q.log, q.why, q.maxGapMs]), [[A, 'short', NaN], [B, 'short', NaN]]);
  const zero = await setUp((i) => (i === 100 ? 0 : 2)).analyse(every([A, C], reference()));
  assert.deepEqual(zero.leftOut!.map((q) => [q.log, q.why]), [[A, 'zero'], [C, 'uncovered']]);
  const less = await setUp((i) => (i === 100 ? 0 : 2)).analyse(every([A], reference({ mode: 'difference' })));
  assert.equal(less.logs.length, 1, 'a difference from 0 V is a value like any other');
});

test('a clock that cannot be fitted: said, and not fitted again while nothing about it changes', async () => {
  const core = setUp();
  const s = every([A, C], reference({ fit: true }));
  const p = await core.analyse(s);
  passes(p);
  assert.deepEqual(p.leftOut!.map((q) => [q.log, q.why, q.unfitted]), [[C, 'uncovered', true]]);
  const again = await core.analyse({ ...s, linearity: { line: 'terminal' } } as InlSettingsV1);
  assert.equal(again.stats.stages.reference.runs, 0);
  assert.deepEqual(again.leftOut, p.leftOut);
});
