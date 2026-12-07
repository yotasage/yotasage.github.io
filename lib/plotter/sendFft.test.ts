// O1b: what Send to FFT sends (the data core's `sendPlan` against the payload `fftHandoffJob` builds; O1d-1: every
// sample, or decimated to `reduceTo`), its words, the popover rule and the session's range choice.
import assert from 'node:assert/strict';
import test from 'node:test';
import { arrayAxis, makeTrace } from './traceData';
import { uniformAxis, type TimeAxis } from './data/timeAxis';
import { formatEng, type ResolvedTrace, type TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { fftHandoffJob, sendPlanOf } from './worker/exportJobs';
import { countText, loadSendRange, needsSendChoice, rateText, saveSendRange, secondsPerUnit, sendSummaryParams, SEND_RANGE_KEY, type SendPlan } from './sendFft';
import { planFromSpan } from './sendPlan';
import type { FftHandoffBuild } from '../waveforms/handoff';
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
const build = (tr: ResolvedTrace, range: [number | null, number | null], unit = 's', reduceTo: number | null = null) => run(fftHandoffJob(tr, range, unit, reduceTo)) as FftHandoffBuild;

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
  // More than 65 536 samples (O1d-1): every one is sent as it is stored, Float32 kept as Float32.
  const bigV = new Float32Array(200_000).map((_, i) => Math.sin(i / 3));
  const big = trace(uniformAxis(0, 1e-6, 200_000), bigV as unknown as Float64Array);
  const pb = plan(big, null)!;
  const bb = build(big, [null, null]);
  assert.equal(pb.sent, 200_000);
  assert.equal(bb.count, 200_000);
  assert.ok(bb.payload!.samples instanceof Float32Array && bb.payload!.samples.every((v, i) => v === bigV[i]));
  assert.deepEqual(bb.payload!.reduction, { kind: 'none' });
  assert.ok(!pb.resampled && Math.abs(pb.rate - bb.sampleRateHz) / bb.sampleRateHz < 1e-9);
  // Reduced to at most 65 536 by decimation: the plan's count, factor and rate equal the payload's.
  const pr = sendPlanOf(big, null, 65_536)!;
  const br = build(big, [null, null], 's', 65_536);
  assert.equal(pr.sent, br.count);
  assert.equal(br.count, 50_000); // ×4: 200 000 / 65 536 = 3.05, and ×3 would leave 66 667
  assert.deepEqual(pr.reduction, br.payload!.reduction);
  assert.equal(br.payload!.reduction.kind, 'decimated');
  assert.ok(Math.abs(pr.rate - br.sampleRateHz) / br.sampleRateHz < 1e-9);
  // A gap (NaN) is held at the last finite value and counted.
  const gap = new Float64Array(100).map((_, i) => (i === 40 ? Number.NaN : i));
  const bg = build(trace(uniformAxis(0, 1, 100), gap), [null, null]);
  assert.equal(bg.payload!.filled, 1);
  assert.equal(bg.payload!.samples[40], 39);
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
  const base = { sendId: 'x', createdAt: 0, sourceLabel: 'b', unit: 'V', sampleRateHz: 999_999.9, samples: new Float64Array(12_800), filled: 0, info: { trace: 'b', range: 'view' as const, from: 3.6e-3, to: 0.016399, xUnit: 's', inRange: 12_800 } };
  const note = handoffNote({ ...base, reduction: { kind: 'none' } });
  assert.deepEqual(note, { range: 'view', kind: 'none', params: { trace: 'b', from: '3.6 ms', to: '16.4 ms', samples: '12 800', rate: '1 MS/s', factor: '1', n: '12 800' }, filled: null });
  assert.equal(handoffNote({ ...base, reduction: { kind: 'decimated', factor: 160 }, filled: 3 }).kind, 'decimated');
  assert.equal(handoffNote({ ...base, reduction: { kind: 'decimated', factor: 160 }, filled: 3 }).filled, '3');
  assert.equal(handoffNote({ ...base, reduction: { kind: 'resampled', factor: 1 } }).kind, 'resampled');
  assert.equal(handoffNote({ ...base, reduction: { kind: 'resampled', factor: 4 } }).kind, 'resampledDecimated');
  // The words say "every sample" by default (EN and NB).
  assert.match(en['plotter.send.tipAll'], /every sample/);
  assert.match(nb['plotter.send.tipAll'], /alle punktene/);
  assert.equal(en['plotter.send.every'].replace('{n}', '20 000'), 'all 20 000');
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
