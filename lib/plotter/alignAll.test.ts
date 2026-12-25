// N4c: the edge alignment over every edge in the range (docs/plotter/notes-N4.md). Square waves built from explicit
// edge times with jitter (sd 0.7 sample per edge): the median over about 1 000 pairs is within 0.1 sample of the true
// delay and equals the median of the built pairs, while single edges scatter by more than half a sample; a missing
// pulse on either trace drops its pair only; a delay beyond 0.55 of the period is refused as ambiguous unless the n-th
// edge rule is chosen; an inverted copy is recognised and paired with the opposite slope (its skew within 0.1 sample),
// while the same slope on it moves it by about half a period; one capture (the same time axis) is told apart; the
// request check keeps the new parameters; sliced results equal the one-step results bit for bit.

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { alignEdgeSl, sameTimeAxis, type AlignEdgeParams } from './alignEdge';
import { uniformAxis } from './data/timeAxis';
import { makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { checkRequest } from './worker/checkRequest';
import { JobQueue } from './worker/jobs';
import { PROTOCOL_VERSION as v, type AnalysisKey } from './worker/protocol';
import { drain, setSliceStep } from './worker/sliced';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(seed: number): () => number {
  const r = rng(seed);
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

const P = 200;
const JITTER = 0.7;

/** Edge times: every half period from 100, moved by `delay`, each with its own jitter (sd `jitter`); `drop` removes pulses (pairs of edges) by index. */
function edgeTimes(count: number, delay: number, jitter: number, seed: number, drop: number[] = []): number[] {
  const g = gauss(seed);
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    const t = 100 + (k * P) / 2 + delay + jitter * g();
    if (!drop.includes(k >> 1)) out.push(t);
  }
  return out;
}

/** A square wave toggling at `edges` (4-sample linear ramps centred on them), starting low (or high), plus noise. */
function square(edges: number[], n: number, startHigh: boolean, noise: number, seed: number): Float32Array {
  const g = gauss(seed);
  const y = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    while (j < edges.length && edges[j] + 2 <= i) j++;
    let v = (startHigh ? 1 : 0) ^ (j & 1);
    if (j < edges.length && i > edges[j] - 2) v += (1 - 2 * v) * ((i - edges[j]) / 4 + 0.5);
    y[i] = v + noise * g();
  }
  return y;
}

const read = (y: Float32Array) => ({ x: { t0: 0, dt: 1, off: 0, length: y.length }, y });
const AUTO: AlignEdgeParams = { edge: 'rising', threshold: { kind: 'auto' } };
const ALL: AlignEdgeParams = { ...AUTO, all: true, pairing: 'auto' };
const N_EDGES = 2000;
const N = 100 + (N_EDGES * P) / 2 + 100;

/** The median of the built pairs' differences (ref − other) of the rising edges (even indices). */
function builtMedian(ref: number[], other: number[], from = 0): number {
  const d: number[] = [];
  for (let k = from; k < Math.min(ref.length, other.length); k += 2) d.push(ref[k] - other[k]);
  d.sort((a, b) => a - b);
  const n = d.length;
  return (d[(n - 1) >> 1] + d[n >> 1]) / 2;
}

test('N4c: same slope with a known delay and jittered edges: the median over all pairs is within 0.1 sample, single edges scatter', (t) => {
  const D = 37.3;
  const er = edgeTimes(N_EDGES, 0, JITTER, 1);
  const eo = edgeTimes(N_EDGES, D, JITTER, 2);
  const ref = read(square(er, N, false, 0.01, 3));
  const other = read(square(eo, N, false, 0.01, 4));
  const r = drain(alignEdgeSl(ref, other, ALL));
  const built = builtMedian(er, eo);
  t.diagnostic(`shift ${r.shift} (built ${built}, true ${-D}), pairs ${r.pairs}, spread ${r.spread}, stdErr ${r.stdErr}, period ${r.period}, pairing ${r.pairing}`);
  assert.equal(r.reason, null);
  assert.equal(r.pairing, 'same');
  assert.equal(r.inverted, false);
  assert.equal(r.pairs, N_EDGES / 2);
  assert.ok(Math.abs((r.shift as number) + D) <= 0.1, `error ${(r.shift as number) + D}`);
  assert.ok(Math.abs((r.shift as number) - built) <= 0.02, `against the built pairs ${(r.shift as number) - built}`);
  assert.ok(Math.abs((r.period as number) - P) < 0.2, `period ${r.period}`);
  // The pair difference's sd is √2 · 0.7 ≈ 0.99; its standard error over 1 000 pairs about 0.039.
  assert.ok((r.spread as number) > 0.8 && (r.spread as number) < 1.2, `spread ${r.spread}`);
  assert.ok((r.stdErr as number) > 0.03 && (r.stdErr as number) < 0.05, `stdErr ${r.stdErr}`);
  let worst = 0;
  for (let k = 0; k < 20; k++) {
    const s = drain(alignEdgeSl(ref, other, { ...AUTO, nth: k }));
    assert.equal(s.pairs, 1);
    worst = Math.max(worst, Math.abs((s.shift as number) + D));
  }
  t.diagnostic(`worst single edge of 20: ${worst.toFixed(3)} samples`);
  assert.ok(worst > 0.5, `single edges scatter (worst ${worst})`);
});

test('N4c: a missing pulse on either trace drops its pair only', () => {
  const D = -21.6;
  const er = edgeTimes(N_EDGES, 0, JITTER, 11);
  const eo = edgeTimes(N_EDGES, D, JITTER, 12);
  for (const [name, a, b] of [['other', er, edgeTimes(N_EDGES, D, JITTER, 12, [300])], ['reference', edgeTimes(N_EDGES, 0, JITTER, 11, [500]), eo]] as const) {
    const r = drain(alignEdgeSl(read(square(a, N, false, 0.01, 13)), read(square(b, N, false, 0.01, 14)), ALL));
    assert.equal(r.pairs, N_EDGES / 2 - 1, `${name}: pairs ${r.pairs}`);
    assert.ok(Math.abs((r.shift as number) + D) <= 0.1, `${name}: error ${(r.shift as number) + D}`);
  }
});

test('N4c: a delay beyond 0.55 of the period is refused as ambiguous; the n-th edge rule still answers', () => {
  const D = 0.7 * P;
  const ref = read(square(edgeTimes(400, 0, JITTER, 21), 40300, false, 0.01, 23));
  const other = read(square(edgeTimes(400, D, JITTER, 22), 40300, false, 0.01, 24));
  const r = drain(alignEdgeSl(ref, other, ALL));
  assert.equal(r.reason, 'ambiguous');
  assert.equal(r.shift, null);
  assert.ok(Math.abs((r.period as number) - P) < 1);
  const one = drain(alignEdgeSl(ref, other, { ...AUTO, nth: 0 }));
  assert.equal(one.reason, null);
  assert.ok(Math.abs((one.shift as number) + D) < 4, `nth 0: ${one.shift}`);
});

test('N4c: an inverted copy with a skew pairs with the opposite slope (auto); the same slope moves it by half a period', (t) => {
  const S = 3.2;
  const er = edgeTimes(N_EDGES, 0, JITTER, 31);
  const eo = edgeTimes(N_EDGES, S, JITTER, 32);
  const ref = read(square(er, N, false, 0.01, 33));
  const inv = read(square(eo, N, true, 0.01, 34));
  for (const edge of ['rising', 'falling'] as const) {
    const r = drain(alignEdgeSl(ref, inv, { ...ALL, edge }));
    const built = builtMedian(er, eo, edge === 'rising' ? 0 : 1);
    t.diagnostic(`${edge}: shift ${r.shift} (built ${built}), pairs ${r.pairs}, spread ${r.spread}, duty ${r.refDuty} / ${r.duty}`);
    assert.equal(r.inverted, true);
    assert.equal(r.pairing, 'opposite');
    assert.equal(r.pairs, N_EDGES / 2);
    assert.ok(Math.abs((r.shift as number) + S) <= 0.1, `${edge}: error ${(r.shift as number) + S}`);
    assert.ok(Math.abs((r.shift as number) - built) <= 0.02);
    assert.ok(Math.abs((r.refDuty as number) - 50) < 0.5 && Math.abs((r.duty as number) - 50) < 0.5);
  }
  // The n-th edge rule on auto reads enough edges to tell (`INVERTED_TEST`), so its single pair is the opposite slope too.
  const first = drain(alignEdgeSl(ref, inv, { ...AUTO, nth: 0, pairing: 'auto' }));
  assert.equal(first.pairing, 'opposite');
  assert.ok(Math.abs((first.shift as number) + S) < 4, `nth 0: ${first.shift}`);
  const forced = drain(alignEdgeSl(ref, inv, { ...ALL, pairing: 'opposite' }));
  assert.equal(forced.pairing, 'opposite');
  const same = drain(alignEdgeSl(ref, inv, { ...ALL, pairing: 'same' }));
  assert.equal(same.pairing, 'same');
  assert.equal(same.inverted, true);
  assert.ok(Math.abs((same.shift as number) + P / 2 + S) < 0.2, `same slope: ${same.shift}`);
  // A copy that is not inverted keeps the same slope under auto.
  const plain = drain(alignEdgeSl(ref, read(square(eo, N, false, 0.01, 35)), ALL));
  assert.equal(plain.inverted, false);
  assert.equal(plain.pairing, 'same');
});

function trace(id: string, values: Float32Array, dt: number, t0 = 0, datasetId = id): ResolvedTrace {
  const cfg = { id, datasetId, channelId: id, label: id, visible: true, yAxis: 'left', subplot: 0, unit: 'V', xOffset: 0 } as unknown as TraceConfig;
  return makeTrace(cfg, uniformAxis(t0, dt, values.length), values, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

function runJob(key: Omit<AnalysisKey, 'dataRev'>, tr: ResolvedTrace, ref: ResolvedTrace): Record<string, unknown> {
  let tick = 0;
  const q = new JobQueue(() => tick++, 6, 4, 0.5);
  let value: unknown;
  let finished = false;
  q.start(1, null, analysisJob({ key: { ...key, dataRev: 0 }, trace: tr, ref }), (val) => ((finished = true), (value = val)), (e) => assert.fail(String(e)));
  for (let i = 0; i < 5_000_000 && !finished; i++) q.slice();
  assert.ok(finished);
  return value as Record<string, unknown>;
}

test('N4c: one capture (the same time axis) is told apart; the job answers the pairs and the request check keeps all and pairing', () => {
  const er = edgeTimes(200, 0, JITTER, 41);
  const eo = edgeTimes(200, 2.5, JITTER, 42);
  const ya = square(er, 20300, false, 0.01, 43);
  const yb = square(eo, 20300, true, 0.01, 44);
  const key = { kind: 'alignEdge' as const, traceId: 'b', refTraceId: 'a', range: null, params: { align: ALL } };
  const one = runJob(key, trace('b', yb, 1), trace('a', ya, 1));
  assert.equal(one.sameAxis, true);
  // BL237: the same stored time axis in two datasets (two files) is not called one capture; two channels of one
  // dataset are. Another axis is neither.
  assert.equal(one.oneCapture, false);
  const channels = runJob(key, trace('b', yb, 1, 0, 'scope'), trace('a', ya, 1, 0, 'scope'));
  assert.deepEqual([channels.sameAxis, channels.oneCapture, channels.shift], [true, true, one.shift]);
  assert.equal(runJob(key, trace('b', yb, 1, 0.5, 'scope'), trace('a', ya, 1, 0, 'scope')).oneCapture, false);
  assert.equal(one.pairing, 'opposite');
  assert.equal(one.pairs, 100);
  assert.ok(Math.abs((one.shift as number) + 2.5) < 0.3, `shift ${one.shift}`);
  assert.equal(runJob(key, trace('b', yb, 1, 0.5), trace('a', ya, 1)).sameAxis, false);
  assert.equal(runJob(key, trace('b', yb, 1.0001), trace('a', ya, 1)).sameAxis, false);
  assert.equal(sameTimeAxis(uniformAxis(1e-3, 1e-6, 10), uniformAxis(1e-3 + 1e-14, 1e-6, 10)), true);
  assert.equal(sameTimeAxis(uniformAxis(0, 1, 10), uniformAxis(0, 1, 11)), false);
  const msg = (align: unknown) => ({ v, type: 'analyse', job: 1, key: { kind: 'alignEdge', traceId: 'a', refTraceId: 'b', dataRev: 0, range: null, params: { align } } });
  const good = checkRequest(msg({ edge: 'rising', threshold: { kind: 'auto' }, all: true, pairing: 'opposite' }));
  assert.equal(good.ok, true);
  assert.deepEqual((good.msg as unknown as { key: AnalysisKey }).key.params?.align, { edge: 'rising', threshold: { kind: 'auto' }, all: true, pairing: 'opposite' });
  for (const bad of [{ edge: 'rising', threshold: { kind: 'auto' }, pairing: 'inverse' }, { edge: 'rising', threshold: { kind: 'auto' }, all: 1 }]) assert.equal(checkRequest(msg(bad)).ok, false, JSON.stringify(bad));
});

test('N4c: the all-edges alignment gives the same result bit for bit at any step size', () => {
  const er = edgeTimes(120, 0, JITTER, 51);
  const eo = edgeTimes(120, 5.5, JITTER, 52, [20]);
  const ref = read(square(er, 12300, false, 0.01, 53));
  const same = read(square(eo, 12300, false, 0.01, 54));
  const inv = read(square(eo, 12300, true, 0.01, 55));
  const all = () => [drain(alignEdgeSl(ref, same, ALL)), drain(alignEdgeSl(ref, inv, ALL)), drain(alignEdgeSl(ref, inv, { ...ALL, edge: 'falling', pairing: 'same' })), drain(alignEdgeSl(ref, same, { ...ALL, match: 'nearest' }, 3000, 9000))];
  const one = all();
  assert.ok(one.every((r) => r.shift !== null && r.pairs > 10));
  for (const step of [1, 7, 1000]) {
    const was = setSliceStep(step);
    try {
      assert.ok(isDeepStrictEqual(all(), one), `step ${step}`);
    } finally {
      setSliceStep(was);
    }
  }
});
