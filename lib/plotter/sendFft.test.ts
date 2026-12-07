// O1b: what Send to FFT sends (the data core's `sendPlan` against the payload `fftHandoffJob` builds), its words, the
// popover rule and the session's range choice.
import assert from 'node:assert/strict';
import test from 'node:test';
import { arrayAxis, makeTrace } from './traceData';
import { uniformAxis, type TimeAxis } from './data/timeAxis';
import { formatEng, type ResolvedTrace, type TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { fftHandoffJob } from './worker/exportJobs';
import { countText, loadSendRange, needsSendChoice, planFromSpan, rateText, saveSendRange, secondsPerUnit, sendSummaryParams, SEND_RANGE_KEY, type SendPlan } from './sendFft';
import { MAX_HANDOFF_SAMPLES, type FftHandoffBuild } from '../waveforms/handoff';
import { en, nb } from '../ui/i18n/plotterSend';
import { handoffNote, siText } from '../fft/data/handoff';

function run(gen: Generator<void, unknown, void>): unknown {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

function trace(axis: TimeAxis, values: Float64Array, xOffset = 0): ResolvedTrace {
  const cfg = { id: 't', datasetId: 'd', channelId: 't', label: 'CH1', visible: true, yAxis: 'left', subplot: 0 } as unknown as TraceConfig;
  return makeTrace(cfg, axis, values, { xOffset, gain: 1, offset: 0 }, 'analog', undefined, '');
}

const plan = (tr: ResolvedTrace, range: [number, number] | null) =>
  run(analysisJob({ key: { kind: 'sendPlan', traceId: 't', dataRev: 0, range }, trace: tr })) as SendPlan | null;
const build = (tr: ResolvedTrace, range: [number | null, number | null], unit = 's') => run(fftHandoffJob(tr, range, unit)) as FftHandoffBuild;

test('sendPlan: count, ends and rate equal the payload fftHandoffJob builds (uniform, sampled, offset, capped)', () => {
  // A uniform 1 MS/s axis of 10 000 samples, sent in view and whole.
  const u = trace(uniformAxis(0, 1e-6, 10_000), new Float64Array(10_000).map((_, i) => Math.sin(i / 7)));
  for (const range of [[1e-3, 3e-3], null] as const) {
    const p = plan(u, range ? [range[0], range[1]] : null)!;
    const b = build(u, range ? [range[0], range[1]] : [null, null]);
    assert.ok(b.ok);
    assert.equal(p.sent, b.count);
    assert.equal(p.inRange, b.count);
    assert.ok(Math.abs(p.rate - b.sampleRateHz) / b.sampleRateHz < 1e-9, `${p.rate} vs ${b.sampleRateHz}`);
    assert.equal(p.resampled, false);
  }
  assert.equal(plan(u, [1e-3, 3e-3])!.inRange, 2001);
  assert.ok(Math.abs(plan(u, [1e-3, 3e-3])!.from - 1e-3) < 1e-12);
  // The X offset moves the range's samples as the plot shows them.
  const off = trace(uniformAxis(0, 1e-6, 10_000), new Float64Array(10_000), 1);
  assert.equal(plan(off, [1.001, 1.002])!.inRange, build(off, [1.001, 1.002]).count);
  // A sampled (uneven) axis: resampled to the same count, the same rate.
  const t = new Float64Array(5000).map((_, i) => i * 1e-3 + (i % 3) * 2e-4);
  const s = trace(arrayAxis(t), new Float64Array(5000).map((_, i) => i % 5));
  const ps = plan(s, [0.5, 2.5])!;
  const bs = build(s, [0.5, 2.5]);
  assert.equal(ps.sent, bs.count);
  assert.ok(Math.abs(ps.rate - bs.sampleRateHz) / bs.sampleRateHz < 1e-9);
  assert.equal(ps.resampled, true);
  // More than 65 536 samples: capped and resampled, the rate over the same span.
  const big = trace(uniformAxis(0, 1e-6, 200_000), new Float64Array(200_000));
  const pb = plan(big, null)!;
  const bb = build(big, [null, null]);
  assert.equal(pb.sent, MAX_HANDOFF_SAMPLES);
  assert.equal(bb.count, MAX_HANDOFF_SAMPLES);
  assert.equal(pb.inRange, 200_000);
  assert.ok(pb.resampled && Math.abs(pb.rate - bb.sampleRateHz) / bb.sampleRateHz < 1e-9);
  // A range with no samples.
  assert.equal(plan(u, [5, 6]), null);
  assert.equal(planFromSpan(0, 0, 1, true), null);
  assert.equal(planFromSpan(3, Number.NaN, 1, true), null);
});

test('send words: rate in S/s on a time axis, S/<unit> otherwise, grouped counts, the summary and EN/NB parity', () => {
  assert.equal(secondsPerUnit('ms'), 1e-3);
  assert.equal(secondsPerUnit('µs'), 1e-6);
  assert.equal(secondsPerUnit('Hz'), null);
  // 1 sample per µs on a µs axis is 1 MS/s.
  assert.equal(rateText(1, 'µs', formatEng), '1 MS/s');
  assert.equal(rateText(2, 'V', formatEng), '2 S/V');
  assert.equal(rateText(Number.NaN, 's', formatEng), '–');
  assert.equal(countText(65536), '65 536');
  assert.equal(countText(12), '12');
  const p = planFromSpan(2001, 1e-3, 3e-3, true)!;
  const params = sendSummaryParams('CH1', p, 's', formatEng);
  assert.deepEqual(params, { trace: 'CH1', from: '1 ms', to: '3 ms', samples: '2 001', rate: '1 MS/s' });
  assert.equal(sendSummaryParams('CH1', null, 's', formatEng).samples, '–');
  // The FFT tool's note writes numbers as the plotter does.
  assert.equal(siText(999_999.9, 'S/s'), '1 MS/s');
  assert.equal(siText(0.019999, 's'), '20 ms');
  assert.equal(siText(3.6e-3, 's'), '3.6 ms');
  const note = handoffNote({ sendId: 'x', createdAt: 0, sourceLabel: 'b', unit: 'V', sampleRateHz: 999_999.9, samples: new Float64Array(12_800), info: { trace: 'b', range: 'view', from: 3.6e-3, to: 0.016399, xUnit: 's', inRange: 12_800 } });
  assert.deepEqual(note, { range: 'view', params: { trace: 'b', from: '3.6 ms', to: '16.4 ms', samples: '12 800', rate: '1 MS/s' }, resampledFrom: null });
  assert.deepEqual(Object.keys(nb).sort(), Object.keys(en).sort());
  for (const k of Object.keys(en) as (keyof typeof en)[]) {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(vars(nb[k]), vars(en[k]), k);
  }
});

test('popover rule and the session range choice', () => {
  assert.equal(needsSendChoice(1, false), false);
  assert.equal(needsSendChoice(2, false), true);
  assert.equal(needsSendChoice(1, true), true);
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  assert.equal(loadSendRange(store), 'view');
  saveSendRange(store, 'all');
  assert.equal(m.get(SEND_RANGE_KEY), 'all');
  assert.equal(loadSendRange(store), 'all');
  m.set(SEND_RANGE_KEY, '<script>');
  assert.equal(loadSendRange(store), 'view');
  assert.equal(loadSendRange(null), 'view');
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(loadSendRange(throwing), 'view');
  assert.doesNotThrow(() => saveSendRange(throwing, 'view'));
});
