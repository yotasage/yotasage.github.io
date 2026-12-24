// BL758: Send to FFT of a family of runs sends one run. By hand: run k has 101 samples 1 ms apart (0 to 100 ms), so it
// is 1 kS/s, and its values 1000·(k + 1) + i name their run and place. The old code sent all 303 samples as one signal of
// 100 ms, so at 3 kS/s: every frequency three times too high, with a jump back in time between the runs.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { FftHandoffBuild } from '../waveforms/handoff';
import { sendName, sendRunOf, sendRunsAgree } from './sendRuns';
import type { SendPlan } from './sendFft';
import type { SweepView } from './sweepView';
import { arrayAxis, makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { checkRequest } from './worker/checkRequest';
import { fftHandoffJob } from './worker/exportJobs';
import { PROTOCOL_VERSION } from './worker/protocol';

const N = 101;
const sweepOf = (values: number[]): SweepInfo => ({ params: ['r'], from: 'log', runs: values.map((v, k) => ({ start: k * N, count: N, label: `r=${v}k`, values: [v * 1000] })) });
function trace(id: string, values: number[] | null, sweepView?: SweepView, sign = 1): ResolvedTrace {
  const runs = values ?? [0];
  const x = Float64Array.from(runs.flatMap(() => Array.from({ length: N }, (_, i) => i / 1000)));
  const y = Float64Array.from(runs.flatMap((_, k) => Array.from({ length: N }, (__, i) => sign * (1000 * (k + 1) + i))));
  const cfg = { id, datasetId: 'd', channelId: id, label: id, unit: 'V', visible: true, yAxis: 'left', subplot: 0, ...(sweepView ? { sweepView } : {}) } as unknown as TraceConfig;
  return makeTrace(cfg, arrayAxis(x), y, { xOffset: 0, gain: 2, offset: 0 }, 'analog', undefined, '', values ? sweepOf(values) : undefined);
}
function done(gen: Generator<unknown, unknown, void>): unknown {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.abs(b), `${what}: ${a} for ${b}`);
/** The payload and the plan of a send, which must say the same. */
function send(trs: ResolvedTrace[], range: [number | null, number | null], run?: number): FftHandoffBuild {
  const [tr, ...others] = trs;
  const b = done(fftHandoffJob(tr, range, 's', null, null, others, false, run)) as FftHandoffBuild;
  const p = done(analysisJob({ key: { kind: 'sendPlan', traceId: tr.config.id, dataRev: 0, range, params: { send: { reduceTo: null, rate: null, ...(run === undefined ? {} : { run }) } } }, trace: tr, others })) as SendPlan | null;
  if (b.ok) {
    assert.equal(p?.sent, b.count);
    near(p!.rate, b.sampleRateHz, 'the plan’s rate');
  } else assert.equal(p, null);
  return b;
}

test('the first shown run, or the run asked for, at its own rate and under its name', () => {
  const all = send([trace('v', [1, 2, 5])], [null, null]);
  assert.ok(all.ok && all.payload);
  assert.equal(all.count, 101);
  near(all.sampleRateHz, 1000, 'rate');
  assert.equal(all.payload.sourceLabel, 'v (r=1k)');
  all.payload.samples.forEach((v, i) => near(v, 2 * (1000 + i), `sample ${i}`));
  // Run 1 hidden: the first shown is run 2. Run 3 asked for: run 3. A hidden or missing run asked for: the first shown.
  const second = trace('v', [1, 2, 5], { hidden: [0] });
  for (const [run, k, name] of [[undefined, 1, 'v (r=2k)'], [2, 2, 'v (r=5k)'], [0, 1, 'v (r=2k)'], [77, 1, 'v (r=2k)']] as const) {
    const b = send([second], [null, null], run);
    assert.equal(b.payload?.sourceLabel, name);
    near(b.payload!.samples[100], 2 * (1000 * (k + 1) + 100), name);
  }
  // A range is a range of that run: 20 to 60 ms is 41 samples (the old code sent the whole record).
  const part = send([second], [0.02, 0.06], 2);
  assert.equal(part.count, 41);
  near(part.payload!.samples[0], 2 * 3020, 'the range’s first sample');
});

test('several traces: the same run of each family, a plain trace as it is, families of different runs not together', () => {
  const b = send([trace('p', [1, 2, 5]), trace('n', [1, 2, 5], undefined, -1), trace('ref', null)], [null, null], 1);
  assert.equal(b.payload?.sourceLabel, 'p (r=2k), n (r=2k), ref');
  near(b.payload!.more![0][7], -2 * 2007, 'n');
  near(b.payload!.more![1][7], 2 * 1007, 'ref');
  assert.equal(send([trace('p', [1, 2]), trace('n', [1, 3])], [null, null]).ok, false);
});

test('which run and which name; the core takes a run index only', () => {
  const sw = sweepOf([1, 2, 5]);
  assert.deepEqual([sendRunOf(sw, undefined), sendRunOf(sw, { hidden: [0, 1] }), sendRunOf(sw, { hidden: [0] }, 0), sendRunOf(sw, undefined, 2), sendRunOf(sw, { hidden: [0, 1, 2] }, 2)], [0, 2, 1, 2, 0]);
  assert.deepEqual([sendName('v', sw, 1), sendName('v', undefined, 0)], ['v (r=2k)', 'v']);
  assert.ok(sendRunsAgree([sw, undefined, sweepOf([1, 2, 5])]) && !sendRunsAgree([sw, sweepOf([1, 2])]));
  const req = (run: unknown) => checkRequest({ v: PROTOCOL_VERSION, type: 'fftHandoff', job: 2, traceId: 't', range: [null, null], xUnit: 's', reduceTo: null, resampleRate: null, run });
  const plan = (run: unknown) => checkRequest({ v: PROTOCOL_VERSION, type: 'analyse', job: 2, key: { kind: 'sendPlan', traceId: 't', dataRev: 0, range: null, params: { send: { reduceTo: null, rate: null, run } } } });
  for (const ask of [req, plan]) {
    assert.ok(ask(2).ok && ask(undefined).ok);
    for (const bad of [-1, 1.5, '2', null, NaN]) assert.equal(ask(bad).ok, false, String(bad));
  }
  const ok = req(2);
  assert.ok(ok.ok && (ok as { msg: { run?: number } }).msg.run === 2, JSON.stringify(ok));
});
