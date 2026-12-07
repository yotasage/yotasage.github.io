// O1b: what Send to FFT sends (the data core's `sendPlan` against the payload `fftHandoffJob` builds; O1d-1: every
// sample, or decimated to `reduceTo`), its words; O1d-2: `sendPlan` with the dialog's options through the analysis key,
// the Advanced dialog's checks (typed ranges, A–B, reduce bounds, the rate) and its choices from a hostile sessionStorage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { arrayAxis, makeTrace } from './traceData';
import { uniformAxis, type TimeAxis } from './data/timeAxis';
import { formatEng, type ResolvedTrace, type TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { fftHandoffJob, sendPlanOf } from './worker/exportJobs';
import { checkSendChoice, countText, DEFAULT_SEND_CHOICE, loadSendChoice, parseCount, parseRate, rateText, saveSendChoice, secondsPerUnit, sendSummaryParams, SEND_CHOICE_KEY, type SendChoice, type SendPlan } from './sendFft';
import { planFromSpan } from './sendPlan';
import { checkRequest } from './worker/checkRequest';
import { PROTOCOL_VERSION } from './worker/protocol';
import type { FftHandoffBuild } from '../waveforms/handoff';
import * as sendWords from '../ui/i18n/plotterSend';
import { en as toolbarEn } from '../ui/i18n/plotterToolbar';
import { nb as toolbarNb } from '../ui/i18n/plotterToolbarNb';
import { handoffNote, siText } from '../fft/data/handoff';

// The send's words: the toolbar's (plotterToolbar.ts) and the rest (plotterSend.ts, loaded on first use, P5c).
const only = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).filter(([k]) => k.startsWith('plotter.send.')));
const en: Record<string, string> = { ...sendWords.en, ...only(toolbarEn) };
const nb: Record<string, string> = { ...sendWords.nb, ...only(toolbarNb) };

function run(gen: Generator<unknown, unknown, void>): unknown {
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
  const col = new Float64Array(12_800);
  const base = { sendId: 'x', createdAt: 0, sourceLabel: 'b', unit: 'V', sampleRateHz: 999_999.9, samples: col, columns: [col], names: ['b'], pair: false, mapped: 0, filtered: false, replace: false, filled: 0, info: { trace: 'b', range: 'view' as const, from: 3.6e-3, to: 0.016399, xUnit: 's', inRange: 12_800 } };
  const note = handoffNote({ ...base, reduction: { kind: 'none' } });
  assert.deepEqual(note, { range: 'view', kind: 'none', params: { trace: 'b', from: '3.6 ms', to: '16.4 ms', samples: '12 800', rate: '1 MS/s', factor: '1', n: '12 800' }, filled: null, names: [], pair: null, mapped: null });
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

test('sendPlan with the dialog options: the analysis key carries reduceTo and the rate, equal to the payload', () => {
  const planWith = (tr: ResolvedTrace, range: [number, number] | null, reduceTo: number | null, rate: number | null) =>
    run(analysisJob({ key: { kind: 'sendPlan', traceId: 't', dataRev: 0, range, params: { send: { reduceTo, rate } } }, trace: tr })) as SendPlan | null;
  const n = 200_000;
  const big = trace(uniformAxis(0, 1e-6, n), new Float64Array(n).map((_, i) => Math.sin(i / 3)));
  const p = planWith(big, null, 65_536, null)!;
  const b = build(big, [null, null], 's', 65_536);
  assert.equal(p.sent, b.count);
  assert.equal(p.sent, 50_000);
  assert.deepEqual(p.reduction, { kind: 'decimated', factor: 4 });
  assert.ok(Math.abs(p.rate - b.sampleRateHz) / b.sampleRateHz < 1e-9);
  assert.equal(p.bytes, 50_000 * 8);
  assert.ok(Math.abs(p.avgRate - 1e6) < 1e-3);
  // Float32 samples sent whole stay 4 bytes each.
  const f32 = trace(uniformAxis(0, 1e-6, 1000), new Float32Array(1000) as unknown as Float64Array);
  assert.equal(planWith(f32, null, null, null)!.bytes, 4000);
  // An uneven axis resampled to the rate asked for (per X unit): count and rate as the payload.
  const t = new Float64Array(5000).map((_, i) => i * 1e-3 + (i % 3) * 2e-4);
  const s = trace(arrayAxis(t), new Float64Array(5000).map((_, i) => Math.sin(i / 9)));
  const ps = planWith(s, [0.5, 2.5], null, 4000)!;
  const bs = run(fftHandoffJob(s, [0.5, 2.5], 's', null, 4000)) as FftHandoffBuild;
  assert.ok(bs.ok);
  assert.equal(ps.sent, bs.count);
  assert.ok(Math.abs(ps.sent - (Math.round((ps.to - ps.from) * 4000) + 1)) === 0, `${ps.sent}`);
  assert.ok(Math.abs(ps.rate - bs.sampleRateHz) / bs.sampleRateHz < 1e-9 && Math.abs(ps.rate - 4000) / 4000 < 1e-3);
  assert.ok(Math.abs(ps.avgRate - 1000) / 1000 < 1e-2);
  // Resampled at 4 kS/s, then reduced to 1000 by decimation.
  const pr = planWith(s, [0.5, 2.5], 1000, 4000)!;
  const br = run(fftHandoffJob(s, [0.5, 2.5], 's', 1000, 4000)) as FftHandoffBuild;
  assert.equal(pr.sent, br.count);
  assert.deepEqual(pr.reduction, br.payload!.reduction);
  assert.equal(pr.reduction.kind, 'resampled');
  // The core's check passes the options and refuses bad ones (as the fftHandoff request's).
  const key = (send: unknown) => ({ v: PROTOCOL_VERSION, type: 'analyse', job: 1, key: { kind: 'sendPlan', traceId: 't', dataRev: 0, range: null, params: { send } } });
  const okMsg = checkRequest(key({ reduceTo: 65_536, rate: null }));
  assert.ok(okMsg.ok, okMsg.why);
  for (const bad of [{ reduceTo: 3, rate: null }, { reduceTo: null, rate: -1 }, { reduceTo: null, rate: Number.NaN }, { reduceTo: '65536', rate: null }, 'x', null]) {
    assert.equal(checkRequest(key(bad)).ok, false, JSON.stringify(bad));
  }
  const req = checkRequest({ v: PROTOCOL_VERSION, type: 'fftHandoff', job: 2, traceId: 't', range: [null, null], xUnit: 's', reduceTo: null, resampleRate: 4000 });
  assert.ok(req.ok, req.why);
  assert.equal((req.msg as { resampleRate: number }).resampleRate, 4000);
  assert.equal(checkRequest({ v: PROTOCOL_VERSION, type: 'fftHandoff', job: 2, traceId: 't', range: [null, null], xUnit: 's', reduceTo: null, resampleRate: -5 }).ok, false);
});

test('the Advanced dialog: typed ranges, cursors A and B, reduce bounds and the rate', () => {
  const ctx = { view: [1e-3, 3e-3] as const, cursors: [2e-3, 5e-4] as const, xUnit: 's' };
  const c = (patch: Partial<SendChoice>): SendChoice => ({ ...DEFAULT_SEND_CHOICE, ...patch });
  // The range: in view, the whole trace, A–B in order, typed with SI prefixes in either order.
  assert.deepEqual(checkSendChoice(c({}), ctx).span, [1e-3, 3e-3]);
  assert.equal(checkSendChoice(c({}), { ...ctx, view: null }).range, 'all');
  assert.deepEqual(checkSendChoice(c({ range: 'all' }), ctx).span, [null, null]);
  const ab = checkSendChoice(c({ range: 'ab' }), ctx);
  assert.ok(ab.ok);
  assert.equal(ab.range, 'ab');
  assert.deepEqual(ab.span, [5e-4, 2e-3]);
  const noAb = checkSendChoice(c({ range: 'ab' }), { ...ctx, cursors: null });
  assert.equal(noAb.ok, false);
  assert.equal(noAb.errors.range, 'plotter.send.errAb');
  const typed = checkSendChoice(c({ range: 'typed', from: '2.5 ms', to: '1m' }), ctx);
  assert.ok(typed.ok);
  assert.equal(typed.range, 'typed');
  assert.ok(Math.abs(typed.span[0]! - 1e-3) < 1e-15 && Math.abs(typed.span[1]! - 2.5e-3) < 1e-15);
  const sp = checkSendChoice(c({ range: 'typed', from: '20µ', to: '-1e-6' }), ctx).span;
  assert.ok(sp[0] === -1e-6 && Math.abs(sp[1]! - 2e-5) < 1e-18, `${sp}`);
  for (const [from, to] of [['', '1'], ['1', '1'], ['abc', '2'], ['1', 'Infinity'], ['1e999', '2']]) {
    const r = checkSendChoice(c({ range: 'typed', from, to }), ctx);
    assert.equal(r.ok, false, `${from}..${to}`);
    assert.equal(r.errors.range, 'plotter.send.errTyped');
  }
  // Quick takes the range only, and falls back to the view when it cannot use it.
  const q = checkSendChoice(c({ range: 'typed', from: 'x', to: '', reduce: true, reduceTo: '1', rate: 'bad' }), ctx, true);
  assert.ok(q.ok);
  assert.equal(q.range, 'view');
  assert.equal(q.reduceTo, null);
  assert.equal(q.resampleRate, null);
  // Reduce to N: a whole number from 16 to the byte budget's count; "64k" and grouped digits are read.
  assert.equal(checkSendChoice(c({ reduce: true, reduceTo: '65 536' }), ctx).reduceTo, 65_536);
  assert.equal(checkSendChoice(c({ reduce: true, reduceTo: '64k' }), ctx).reduceTo, 64_000);
  assert.equal(checkSendChoice(c({ reduce: true, reduceTo: '16' }), ctx).reduceTo, 16);
  assert.equal(checkSendChoice(c({ reduce: false, reduceTo: 'nonsense' }), ctx).ok, true);
  for (const bad of ['15', '0', '-100', '1.5', '201326593', '1e12', '', 'NaN']) {
    const r = checkSendChoice(c({ reduce: true, reduceTo: bad }), ctx);
    assert.equal(r.ok, false, bad);
    assert.equal(r.errors.reduce, 'plotter.send.errReduce');
  }
  assert.equal(checkSendChoice(c({ reduce: true, reduceTo: '201326592' }), ctx).ok, true);
  assert.equal(parseCount('65 536'), 65_536);
  assert.ok(Number.isNaN(parseCount('2.5')));
  // The rate: S/s on a time axis, converted per X unit; empty is the average.
  assert.equal(parseRate('', 's'), null);
  assert.equal(parseRate('1 MS/s', 's'), 1e6);
  assert.equal(parseRate('250k', 'ms'), 250);
  assert.equal(parseRate('2', 'V'), 2);
  for (const bad of ['0', '-1', 'abc', '1e999']) assert.ok(Number.isNaN(parseRate(bad, 's')), bad);
  assert.equal(checkSendChoice(c({ rate: '10k' }), ctx).resampleRate, 1e4);
  assert.equal(checkSendChoice(c({ rate: '-3' }), ctx).errors.rate, 'plotter.send.errRate');
});

test('the session choices: saved, read back, and anything hostile gives the defaults', () => {
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  assert.deepEqual(loadSendChoice(store), DEFAULT_SEND_CHOICE);
  const mine: SendChoice = { range: 'typed', from: '1 ms', to: '3 ms', reduce: true, reduceTo: '65536', rate: '2M' };
  saveSendChoice(store, mine);
  assert.deepEqual(loadSendChoice(store), mine);
  // O1b's form (the range alone) still reads.
  m.set(SEND_CHOICE_KEY, 'all');
  assert.equal(loadSendChoice(store).range, 'all');
  for (const raw of [
    '<script>',
    '{"range":"everything"}',
    '[1,2]',
    'null',
    '42',
    '{"__proto__":{"range":"ab"},"constructor":{"prototype":{"x":1}}}',
    JSON.stringify({ range: 'ab', from: 'x'.repeat(5000) }),
    'x'.repeat(10_000),
    JSON.stringify({ reduce: 'yes', reduceTo: 7, rate: { toString: 1 }, from: ['1'], to: null }),
  ]) {
    m.set(SEND_CHOICE_KEY, raw);
    const got = loadSendChoice(store);
    assert.ok((['view', 'all', 'ab', 'typed'] as const).includes(got.range), raw.slice(0, 40));
    assert.equal(typeof got.reduce, 'boolean');
    for (const k of ['from', 'to', 'reduceTo', 'rate'] as const) assert.ok(typeof got[k] === 'string' && got[k].length <= 40, `${k} of ${raw.slice(0, 40)}`);
    assert.equal(Object.getPrototypeOf(got), Object.prototype);
  }
  m.set(SEND_CHOICE_KEY, '{"__proto__":{"range":"ab"}}');
  assert.equal(loadSendChoice(store).range, 'view');
  m.set(SEND_CHOICE_KEY, JSON.stringify({ range: 'ab', from: 'x'.repeat(500), reduce: 'yes' }));
  assert.deepEqual(loadSendChoice(store), { ...DEFAULT_SEND_CHOICE, range: 'ab' });
  assert.deepEqual(loadSendChoice(null), DEFAULT_SEND_CHOICE);
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.deepEqual(loadSendChoice(throwing), DEFAULT_SEND_CHOICE);
  assert.doesNotThrow(() => saveSendChoice(throwing, mine));
});
