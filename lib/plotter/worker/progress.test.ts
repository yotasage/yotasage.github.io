// O3: every analysis job of the data core reports its share done through JobQueue.onProgress (jobProgress replies):
// never going back, many times over a long job, counted to 85 % or more by the time it finishes (the share the job
// itself reported, not the last throttled report: on a fast machine the last 2 ms slice may hold a fifth of a short
// job, O3b), and rising with the time taken (between 15 % and 85 % at half the job's time, so the page's time-left
// estimate is not far off). Also the formula's share by its tokens.

import assert from 'node:assert/strict';
import test from 'node:test';
import { uniformAxis } from '../data/timeAxis';
import { evaluateWaveformExpression } from '../math';
import { makeTrace } from '../traceData';
import type { EyeConfig, ResolvedTrace, TraceConfig } from '../types';
import { analysisJob } from './analysis';
import { clearEyeFolds } from './eyeFold';
import { JobQueue } from './jobs';
import type { AnalysisKey } from './protocol';
import { setSliceStep } from './sliced';

const N = 400_000;

/** A noisy 0..1 square wave of 100 samples per period with 10-sample ramps, as float32. */
function square(n: number): Float32Array {
  let s = 11;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i % 100;
    const v = u < 10 ? u / 10 : u < 50 ? 1 : u < 60 ? 1 - (u - 50) / 10 : 0;
    y[i] = v + 0.02 * (r() - 0.5);
  }
  return y;
}

function trace(id: string, values: Float32Array, unit = 'V'): ResolvedTrace {
  const cfg = { id, datasetId: 'd', channelId: id, label: id, visible: true, yAxis: 'left', subplot: 0, unit } as unknown as TraceConfig;
  return makeTrace(cfg, uniformAxis(0, 1e-6, values.length), values, { xOffset: 1e-9, gain: 1.5, offset: -0.1 }, 'analog', undefined, '');
}

const EYE = { uiPeriod: 100e-6, uiSpan: 2, triggerOffset: 0, threshold: null, mask: { enabled: true, marginX: 0.2, marginY: 0.2, place: 'opening' } } as unknown as EyeConfig;

/** Runs the job on a queue with the real clock and 2 ms slices; the reports with their times and the time taken. */
function run(key: Omit<AnalysisKey, 'dataRev'>, tr: ResolvedTrace, ref?: ResolvedTrace): { seen: Array<{ done: number; at: number }>; ms: number; value: unknown; final: number } {
  const q = new JobQueue(() => performance.now(), 2, 4, 0.5);
  const seen: Array<{ done: number; at: number }> = [];
  const t0 = performance.now();
  q.onProgress = (job, done) => {
    assert.equal(job, 9);
    seen.push({ done, at: performance.now() - t0 });
  };
  let finished = false;
  let value: unknown;
  q.start(9, null, analysisJob({ key: { ...key, dataRev: 0 }, trace: tr, ref }), (v) => ((finished = true), (value = v)), (e) => assert.fail(String(e)));
  for (let i = 0; i < 2_000_000 && !finished; i++) q.slice();
  assert.ok(finished, `${key.kind}: finished`);
  return { seen, ms: performance.now() - t0, value, final: q.finishedProgress };
}

// rangeY and peaks scan in steps of COPY_CHUNK (2^17) samples, so on these 400 000 samples they report only a few
// times (76 steps on 10M samples); only their order is checked.
const KINDS: Array<{ name: string; key: Omit<AnalysisKey, 'dataRev'>; ref?: boolean; coarse?: boolean }> = [
  { name: 'measurements', key: { kind: 'measurements', traceId: 'a', range: null } },
  { name: 'measurements in a window', key: { kind: 'measurements', traceId: 'a', range: [0.02, 0.15] } },
  { name: 'delay', key: { kind: 'delay', traceId: 'a', refTraceId: 'b', range: null }, ref: true },
  { name: 'stats', key: { kind: 'stats', traceId: 'a', range: null } },
  { name: 'stats in a window', key: { kind: 'stats', traceId: 'a', range: [0.05, 0.3] } },
  { name: 'fit poly', key: { kind: 'fit', traceId: 'a', range: null, params: { regression: { model: 'poly', degree: 2 } } } },
  { name: 'fit power', key: { kind: 'fit', traceId: 'a', range: null, params: { regression: { model: 'power' } } } },
  { name: 'fit exp', key: { kind: 'fit', traceId: 'a', range: null, params: { regression: { model: 'exp' } } } },
  { name: 'fit gaussian', key: { kind: 'fit', traceId: 'a', range: null, params: { regression: { model: 'gaussian' } } } },
  { name: 'fit damped sine', key: { kind: 'fit', traceId: 'a', range: [0, 0.05], params: { regression: { model: 'damped-sine' } } } },
  { name: 'matrixRow', key: { kind: 'matrixRow', traceId: 'a', range: null } },
  { name: 'rangeY', key: { kind: 'rangeY', traceId: 'a', range: null }, coarse: true },
  { name: 'peaks', key: { kind: 'peaks', traceId: 'a', range: null }, coarse: true },
  { name: 'edges', key: { kind: 'edges', traceId: 'a', range: null, params: { edges: { threshold: { kind: 'auto' } } } } },
  { name: 'eye', key: { kind: 'eye', traceId: 'a', range: null, params: { eye: EYE } } },
  { name: 'bodeMargins', key: { kind: 'bodeMargins', traceId: 'g', refTraceId: 'p', range: null }, ref: true },
  { name: 'riseNote', key: { kind: 'riseNote', traceId: 'a', range: null } },
] as never;

test('O3: every analysis kind reports a share done that never goes back, rises with the time taken and reaches 85 % or more', (t) => {
  const was = setSliceStep(1024);
  const problems: string[] = [];
  try {
    for (const k of KINDS) {
      clearEyeFolds();
      // Fresh traces each time, so the float64 copies are part of the job (their share comes first).
      let tr = trace('a', square(N));
      let ref: ResolvedTrace | undefined = k.ref ? trace('b', square(N)) : undefined;
      if (k.key.kind === 'bodeMargins') {
        // Five times the samples: its scans are so quick that 400 000 samples took 7 ms, three 2 ms slices (O3b).
        const n = 5 * N;
        const g = new Float32Array(n);
        const p = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          g[i] = 20 - (40 * i) / n;
          p[i] = -90 - (150 * i) / n;
        }
        tr = trace('g', g, 'dB');
        ref = trace('p', p, 'deg');
      }
      const { seen, ms, final } = run(k.key, tr, ref);
      for (let i = 1; i < seen.length; i++) if (!(seen[i].done > seen[i - 1].done)) problems.push(`${k.name}: went back at ${i}`);
      const last = seen[seen.length - 1]?.done ?? 0;
      const mid = seen.filter((s) => s.at <= ms / 2).pop()?.done ?? 0;
      t.diagnostic(`${k.name}: ${seen.length} reports over ${ms.toFixed(0)} ms, ${mid.toFixed(2)} at half the time, last ${last.toFixed(3)}, final ${final.toFixed(3)}`);
      if (k.coarse) {
        if (seen.length < 1) problems.push(`${k.name}: no report`);
        continue;
      }
      if (seen.length < 5) problems.push(`${k.name}: ${seen.length} reports over ${ms.toFixed(0)} ms`);
      if (!(final >= 0.85 && final <= 1 && last <= final)) problems.push(`${k.name}: final ${final}, last report ${last}`);
      // Rising with the time taken: the share at half the job's time is not far from a half.
      if (!(mid >= 0.15 && mid <= 0.85)) problems.push(`${k.name}: ${mid.toFixed(2)} at half the time (${ms.toFixed(0)} ms)`);
    }
  } finally {
    setSliceStep(was);
  }
  assert.deepEqual(problems, []);
});

test('O3: the formula reports its share by the tokens read, rising to 1', () => {
  const x = new Float64Array(1000).map((_, i) => i * 1e-3);
  const a = new Float64Array(1000).map((_, i) => Math.sin(i));
  const seen: number[] = [];
  const out = evaluateWaveformExpression('abs(a - 2 * a) + a / 3', { x, channels: new Map([['a', a]]), onProgress: (d) => seen.push(d) });
  assert.equal(out.length, 1000);
  assert.ok(seen.length >= 5, `${seen.length} reports`);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], `went back at ${i}`);
  assert.equal(seen[seen.length - 1], 1);
  assert.ok(seen[seen.length - 2] < 1);
});
