// N4a: aligning captures and the formula functions xcorr / tfmag / tfphase / tfcoh (docs/plotter/notes-N4.md).
// Fixture pairs shifted by a known fractional delay (a noisy pulse train of irregular pulses, a band-limited random
// signal, different sample rates) align within one sample by both methods, and closer where the signal allows; the
// sign is right (the shift moves the second trace onto the first); H(f) of a first-order RC filter driven by white
// noise matches its exact response within 0.1 dB and 1° up to 0.4 × the sample rate; xcorr of a signal with itself
// peaks at lag 0 with value 1; the jobs report progress to 85 % or more and stop when cancelled; sliced results equal
// the one-step results bit for bit.

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { alignEdgeSl, type AlignEdgeParams } from './alignEdge';
import { uniformAxis } from './data/timeAxis';
import { fftSl } from './fftSliced';
import { evaluateFormula, evaluateWaveformExpression, formulaNames } from './math';
import { makeTrace } from './traceData';
import { transferSl } from './transfer';
import type { ResolvedTrace, TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { checkRequest } from './worker/checkRequest';
import { JobQueue } from './worker/jobs';
import { PROTOCOL_VERSION as v, type AnalysisKey } from './worker/protocol';
import { drain, setSliceStep } from './worker/sliced';
import { alignXcorrSl, nccSl, xcorrTraceSl, type TraceSamples } from './xcorr';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normal deviates (Box–Muller). */
function gauss(r: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/** A pulse train with irregular widths and gaps (edges tanh, 3 samples wide), as a function of time in samples. */
function pulses(seed: number, span: number): (t: number) => number {
  const r = rng(seed);
  const edges: number[] = [];
  for (let t = 200; t < span; ) {
    edges.push(t);
    t += 60 + Math.floor(r() * 300);
  }
  return (t: number) => {
    let y = 0;
    for (let k = 0; k + 1 < edges.length; k += 2) y += 0.5 * (Math.tanh((t - edges[k]) / 3) - Math.tanh((t - edges[k + 1]) / 3));
    return y;
  };
}

/** A band-limited random signal: 60 sinusoids below `fmax` cycles per sample, a function of time in samples. */
function bandLimited(seed: number, fmax: number): (t: number) => number {
  const r = rng(seed);
  const f: number[] = [];
  const p: number[] = [];
  for (let k = 0; k < 60; k++) {
    f.push(fmax * (0.02 + 0.98 * r()));
    p.push(2 * Math.PI * r());
  }
  return (t: number) => {
    let y = 0;
    for (let k = 0; k < 60; k++) y += Math.sin(2 * Math.PI * f[k] * t + p[k]);
    return y / Math.sqrt(30);
  };
}

/** Samples of `fn` at t = t0 + i·dt (in reference samples), plus noise of RMS `noise`. */
function sampled(fn: (t: number) => number, n: number, dt: number, noise: number, seed: number): Float32Array {
  const g = gauss(rng(seed));
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = fn(i * dt) + noise * g();
  return y;
}

function trace(id: string, values: Float32Array | Float64Array, dt: number, xOffset = 0): ResolvedTrace {
  const cfg = { id, datasetId: id, channelId: id, label: id, visible: true, yAxis: 'left', subplot: 0, unit: 'V', xOffset } as unknown as TraceConfig;
  return makeTrace(cfg, uniformAxis(0, dt, values.length), values, { xOffset, gain: 1, offset: 0 }, 'analog', undefined, '');
}

/** The job run on a queue with a counting clock (three steps per slice, as progress.test.ts). */
function runJob(key: Omit<AnalysisKey, 'dataRev'>, tr: ResolvedTrace, ref: ResolvedTrace): { value: Record<string, unknown>; final: number; reports: number[] } {
  let tick = 0;
  const q = new JobQueue(() => tick++, 6, 4, 0.5);
  const reports: number[] = [];
  q.onProgress = (_job, done) => void reports.push(done);
  let value: unknown;
  let finished = false;
  q.start(1, null, analysisJob({ key: { ...key, dataRev: 0 }, trace: tr, ref }), (val) => ((finished = true), (value = val)), (e) => assert.fail(String(e)));
  for (let i = 0; i < 5_000_000 && !finished; i++) q.slice();
  assert.ok(finished, `${key.kind} finished`);
  return { value: value as Record<string, unknown>, final: q.finishedProgress, reports };
}

const AUTO_RISING: AlignEdgeParams = { edge: 'rising', threshold: { kind: 'auto' } };

test('N4a: the sliced FFT equals a direct DFT and gives the same numbers at any step size', () => {
  const n = 64;
  const r = rng(3);
  const re0 = Float64Array.from({ length: n }, () => r() - 0.5);
  const im0 = Float64Array.from({ length: n }, () => r() - 0.5);
  const re = re0.slice();
  const im = im0.slice();
  drain(fftSl(re, im, false));
  let err = 0;
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let j = 0; j < n; j++) {
      const a = (-2 * Math.PI * j * k) / n;
      sr += re0[j] * Math.cos(a) - im0[j] * Math.sin(a);
      si += re0[j] * Math.sin(a) + im0[j] * Math.cos(a);
    }
    err = Math.max(err, Math.abs(sr - re[k]), Math.abs(si - im[k]));
  }
  assert.ok(err < 1e-12, `DFT error ${err}`);
  drain(fftSl(re, im, true));
  for (let j = 0; j < n; j++) assert.ok(Math.abs(re[j] - re0[j]) < 1e-14 && Math.abs(im[j] - im0[j]) < 1e-14);
  const was = setSliceStep(1);
  try {
    const a = re0.slice();
    const b = im0.slice();
    drain(fftSl(a, b, false));
    const c = re0.slice();
    const d = im0.slice();
    setSliceStep(1 << 15);
    drain(fftSl(c, d, false));
    assert.ok(isDeepStrictEqual(a, c) && isDeepStrictEqual(b, d));
  } finally {
    setSliceStep(was);
  }
});

test('N4a: xcorr of a signal with itself peaks at lag 0 with value 1; ρ equals the direct Pearson coefficient', () => {
  const fn = bandLimited(5, 0.1);
  const n = 3000;
  const a = Float64Array.from(sampled(fn, n, 1, 0.1, 6));
  const x = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
  const { x: lags, y } = drain(xcorrTraceSl(x, a, a, null));
  const mid = (lags.length - 1) / 2;
  assert.equal(lags[mid], 0);
  let best = 0;
  for (let i = 0; i < y.length; i++) if (y[i] > y[best]) best = i;
  assert.equal(best, mid);
  assert.ok(Math.abs(y[mid] - 1) < 1e-12, `ρ(0) = ${y[mid]}`);
  // A partial-overlap lag against a direct Pearson coefficient.
  const b = Float64Array.from(sampled(fn, n, 1, 0.3, 7));
  const rho = drain(nccSl({ a, b, bLo: 0, bHi: n, kMin: -40, kMax: 40, minOverlap: 2 }, () => undefined));
  for (const k of [-40, -7, 0, 13, 40]) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, m = 0;
    for (let i = Math.max(0, -k); i < Math.min(n, n - k); i++) {
      const p = a[i];
      const q = b[i + k];
      sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; m++;
    }
    const want = (sab - (sa * sb) / m) / Math.sqrt((saa - (sa * sa) / m) * (sbb - (sb * sb) / m));
    assert.ok(Math.abs(rho[k + 40] - want) < 1e-10, `lag ${k}: ${rho[k + 40]} vs ${want}`);
  }
});

interface Case {
  name: string;
  fn: (t: number) => number;
  n: number;
  dtOther: number;
  noise: number;
  delay: number;
  /** The accuracy asked of each method, in reference samples (edges: none for a random signal, whose first edges need not correspond). */
  tolX: number;
  tolE: number | null;
}

const CASES: Case[] = [
  // One edge's time carries the noise over the edge's slope (0.02 / (0.5 / 3) ≈ 0.12 sample RMS, √2 that for the
  // difference): within half a sample; the correlation averages every sample: within 0.1.
  { name: 'noisy pulse train', fn: pulses(11, 20000), n: 20000, dtOther: 1, noise: 0.02, delay: 37.3, tolX: 0.1, tolE: 0.5 },
  { name: 'band-limited random signal', fn: bandLimited(12, 0.15), n: 20000, dtOther: 1, noise: 0.05, delay: -123.62, tolX: 0.1, tolE: null },
  { name: 'pulse train, other at 2.5 × the rate', fn: pulses(13, 20000), n: 20000, dtOther: 0.4, noise: 0.02, delay: 41.77, tolX: 0.1, tolE: 0.5 },
  { name: 'pulse train, other at 0.6 × the rate', fn: pulses(15, 20000), n: 20000, dtOther: 1 / 0.6, noise: 0.02, delay: -18.05, tolX: 0.1, tolE: 0.5 },
  { name: 'band-limited, other at 0.6 × the rate', fn: bandLimited(14, 0.12), n: 20000, dtOther: 1 / 0.6, noise: 0.02, delay: 9.4, tolX: 0.1, tolE: null },
];

for (const c of CASES) {
  test(`N4a: ${c.name}: delayed by ${c.delay} samples, both methods align within one sample (and closer where the signal allows), the sign moves it onto the reference`, (t) => {
    const ref = trace('r', sampled(c.fn, c.n, 1, c.noise, 21), 1);
    const nOther = Math.floor((c.n - 1) / c.dtOther) + 1;
    // The other trace: the same signal delayed by `delay`, with an X offset of 5 already (the shift adds to it).
    const other = trace('o', sampled((t) => c.fn(t + 5 - c.delay), nOther, c.dtOther, c.noise, 22), c.dtOther, 5);
    // In display X the other is delayed by `delay`; the shift that puts it on the reference is −delay.
    const want = -c.delay;
    const x = runJob({ kind: 'alignXcorr', traceId: 'o', refTraceId: 'r', range: null }, other, ref);
    const e = runJob({ kind: 'alignEdge', traceId: 'o', refTraceId: 'r', range: null, params: { align: AUTO_RISING } }, other, ref);
    const xs = x.value.shift as number;
    const es = e.value.shift as number;
    t.diagnostic(`xcorr shift ${xs.toFixed(4)} (error ${(xs - want).toFixed(4)} samples, ρ ${(x.value.coefficient as number).toFixed(4)}); edge shift ${es?.toFixed(4)} (error ${(es - want).toFixed(4)})`);
    assert.ok(Math.abs(xs - want) <= c.tolX, `xcorr error ${xs - want}`);
    if (c.tolE !== null) assert.ok(Math.abs(es - want) <= c.tolE, `edge error ${es - want}`);
    assert.ok(Math.abs((x.value.xOffset as number) - (5 + xs)) < 1e-12, 'xOffset is the current offset + shift');
    assert.ok((x.value.coefficient as number) > 0.9);
    assert.equal(x.value.atLimit, false);
    assert.ok(x.final >= 0.85 && e.final >= 0.85, `final progress ${x.final}, ${e.final}`);
    for (let i = 1; i < x.reports.length; i++) assert.ok(x.reports[i] > x.reports[i - 1], 'xcorr progress never goes back');
  });
}

test('N4a: edge rules: the n-th edge, the first after a time, the nearest, falling edges, and no edge', () => {
  const fn = pulses(31, 8000);
  const ref = { x: { t0: 0, dt: 1, off: 0, length: 8000 }, y: sampled(fn, 8000, 1, 0.002, 1) };
  const other = { x: { t0: 0, dt: 1, off: 0, length: 8000 }, y: sampled((t) => fn(t - 12.5), 8000, 1, 0.002, 2) };
  for (const p of [{ nth: 3 }, { after: 3000 }, { match: 'nearest' as const, nth: 5 }, { edge: 'falling' as const, nth: 2 }]) {
    const r = drain(alignEdgeSl(ref, other, { ...AUTO_RISING, ...p }));
    assert.ok(r.shift !== null && Math.abs(r.shift + 12.5) < 0.1, `${JSON.stringify(p)}: shift ${r.shift}`);
  }
  const far = drain(alignEdgeSl(ref, other, { ...AUTO_RISING, nth: 10_000 }));
  assert.equal(far.reason, 'noRefEdge');
  const flat = { x: other.x, y: new Float32Array(8000) };
  const none = drain(alignEdgeSl(ref, flat, AUTO_RISING));
  assert.equal(none.reason, 'noEdge');
  assert.equal(none.shift, null);
});

test('N4a: a range and a maximum lag: the peak beyond the lag is reported at the limit', () => {
  const fn = bandLimited(41, 0.1);
  const n = 10000;
  const ref = { x: { t0: 0, dt: 1, off: 0, length: n }, y: sampled(fn, n, 1, 0.02, 1) };
  const other = { x: { t0: 0, dt: 1, off: 0, length: n }, y: sampled((t) => fn(t - 60.25), n, 1, 0.02, 2) };
  const r = drain(alignXcorrSl(ref, other, { lo: 3000, hi: 5000, maxLag: 200 }));
  assert.ok(r.shift !== null && Math.abs(r.shift + 60.25) < 0.1, `shift ${r.shift}`);
  assert.equal(r.samples, 2001);
  // A wide bump: ρ rises all the way to the true lag, so with a shorter maximum lag its peak is at the limit.
  const bump = (t: number) => Math.exp(-(((t - 4000) / 300) ** 2));
  const lim = drain(alignXcorrSl({ x: ref.x, y: sampled(bump, n, 1, 0, 1) }, { x: other.x, y: sampled((t) => bump(t - 60.25), n, 1, 0, 2) }, { lo: 3000, hi: 5000, maxLag: 30 }));
  assert.equal(lim.atLimit, true);
  assert.ok(lim.shift !== null && Math.abs(lim.shift + 30) <= 0.5);
});

test('N4a: sliced results equal the one-step results bit for bit (both alignments, the correlation trace, H(f))', () => {
  const fn = pulses(51, 6000);
  const ref: TraceSamples = { x: { t0: 0, dt: 1, off: 0, length: 6000 }, y: sampled(fn, 6000, 1, 0.02, 1) };
  const other: TraceSamples = { x: { t0: 0.3, dt: 0.7, off: 0, length: 8000 }, y: sampled((t) => fn(0.3 + t - 17.2), 8000, 0.7, 0.02, 2) };
  const xs = Float64Array.from({ length: 6000 }, (_, i) => i * 1e-3);
  const a = Float64Array.from(ref.y as Float32Array);
  const b = Float64Array.from({ length: 6000 }, (_, i) => fn(i - 3.3));
  const all = () => ({
    x: drain(alignXcorrSl(ref, other, {})),
    e: drain(alignEdgeSl(ref, other, AUTO_RISING)),
    c: drain(xcorrTraceSl(xs, a, b, null)),
    h: drain(transferSl(a, b, 1e-3, 256)),
  });
  const one = all();
  for (const step of [1, 7, 1000]) {
    const was = setSliceStep(step);
    try {
      assert.ok(isDeepStrictEqual(all(), one), `step ${step}`);
    } finally {
      setSliceStep(was);
    }
  }
});

test('N4a: H(f) of a first-order RC filter driven by white noise matches its exact response within 0.1 dB and 1° up to 0.4 fs', (t) => {
  const n = 1 << 20;
  const g = gauss(rng(77));
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = g();
  // The RC filter's exact discretization with a held input: y[k] = a·y[k−1] + (1 − a)·x[k−1], τ = 4 samples.
  const a = Math.exp(-1 / 4);
  const y = new Float64Array(n);
  for (let i = 1; i < n; i++) y[i] = a * y[i - 1] + (1 - a) * x[i - 1];
  const dt = 1e-6;
  const xs = Float64Array.from({ length: n }, (_, i) => i * dt);
  const chans = new Map([['vin', x], ['vout', y]]);
  const mag = evaluateFormula('tfmag(vin, vout)', { x: xs, channels: chans });
  const ph = evaluateFormula('tfphase(vin, vout)', { x: xs, channels: chans });
  const coh = evaluateFormula('tfcoh(vin, vout)', { x: xs, channels: chans });
  assert.ok(mag.x && ph.x && coh.x);
  let worstDb = 0;
  let worstDeg = 0;
  let checked = 0;
  for (let i = 0; i < mag.x.length; i++) {
    const f = mag.x[i] * dt;
    if (f > 0.4) break;
    const w = 2 * Math.PI * f;
    // H = (1 − a)·e^(−jw) / (1 − a·e^(−jw)).
    const dr = 1 - a * Math.cos(w);
    const di = a * Math.sin(w);
    const wantDb = 20 * Math.log10((1 - a) / Math.hypot(dr, di));
    const wantDeg = ((-w - Math.atan2(di, dr)) * 180) / Math.PI;
    worstDb = Math.max(worstDb, Math.abs(mag.y[i] - wantDb));
    const d = ph.y[i] - wantDeg;
    worstDeg = Math.max(worstDeg, Math.abs(d - 360 * Math.round(d / 360)));
    checked++;
  }
  t.diagnostic(`${checked} bins up to 0.4 fs: worst ${worstDb.toFixed(4)} dB, ${worstDeg.toFixed(4)}°; coherence at the first bin ${coh.y[0].toFixed(5)}`);
  assert.ok(checked > 1000);
  assert.ok(worstDb <= 0.1, `magnitude ${worstDb} dB`);
  assert.ok(worstDeg <= 1, `phase ${worstDeg}°`);
  // The phase is unwrapped: a delay of 10 samples falls by 3600° per sample rate, −900° at a quarter of it.
  const d10 = new Float64Array(n);
  for (let i = 10; i < n; i++) d10[i] = x[i - 10];
  const pd = evaluateFormula('tfphase(vin, vout)', { x: xs, channels: new Map([['vin', x], ['vout', d10]]) });
  assert.ok(pd.x);
  const q = pd.x.findIndex((f) => f * dt >= 0.25);
  assert.ok(Math.abs(pd.y[q] + 3600 * pd.x[q] * dt) < 0.5, `phase ${pd.y[q]} at ${pd.x[q] * dt} fs`);
});

test('N4a: formulas: xcorr gives a lag axis with the peak at the delay; own-X functions must be the whole formula; formulaNames', () => {
  const fn = bandLimited(61, 0.1);
  const n = 4000;
  const dt = 2e-9;
  const xs = Float64Array.from({ length: n }, (_, i) => i * dt);
  const A = Float64Array.from({ length: n }, (_, i) => fn(i));
  const B = Float64Array.from({ length: n }, (_, i) => fn(i - 25));
  const chans = new Map([['a', A], ['b', B]]);
  const r = evaluateFormula('xcorr(a, b, 100n)', { x: xs, channels: chans });
  assert.ok(r.x);
  assert.equal(r.x.length, 101);
  let best = 0;
  for (let i = 0; i < r.y.length; i++) if (r.y[i] > r.y[best]) best = i;
  assert.ok(Math.abs(r.x[best] - 25 * dt) < 1e-15, `peak at ${r.x[best]}`);
  assert.throws(() => evaluateFormula('2 * xcorr(a, b)', { x: xs, channels: chans }), /whole formula/);
  assert.throws(() => evaluateFormula('xcorr(a, b) + 1', { x: xs, channels: chans }), /whole formula/);
  assert.throws(() => evaluateWaveformExpression('xcorr(a, b)', { x: xs, channels: chans }), /own X/);
  assert.equal(evaluateFormula('a - b', { x: xs, channels: chans }).x, null);
  assert.deepEqual(formulaNames('"V(out) [TT]" - ch("b") * sin(2*pi*x) + c1'), ['V(out) [TT]', 'b', 'c1']);
});

test('N4a: the request check keeps the align and xcorr parameters and repairs bad ones', () => {
  const key = (params: unknown) => ({ v, type: 'analyse', job: 1, key: { kind: 'alignEdge', traceId: 'a', refTraceId: 'b', dataRev: 0, range: null, params } });
  const good = checkRequest(key({ align: { edge: 'falling', threshold: { kind: 'single', level: 0.5, margin: 0.1 }, nth: 2, match: 'nearest' }, xcorr: { maxLag: 1e-6 } }));
  assert.equal(good.ok, true);
  const k = (good.msg as unknown as { key: AnalysisKey }).key;
  assert.deepEqual(k.params?.align, { edge: 'falling', threshold: { kind: 'single', level: 0.5, margin: 0.1 }, nth: 2, match: 'nearest' });
  assert.deepEqual(k.params?.xcorr, { maxLag: 1e-6 });
  for (const bad of [{ align: { edge: 'up', threshold: { kind: 'auto' } } }, { align: { edge: 'rising', threshold: { kind: 'auto' }, nth: -1 } }, { xcorr: { maxLag: -1 } }]) {
    const r = checkRequest(key(bad));
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.match(r.why, /params/);
  }
});

test('N4a: a cancelled alignment runs no further step and gives no result', () => {
  const fn = bandLimited(71, 0.1);
  const n = 200_000;
  const ref = trace('r', sampled(fn, n, 1, 0.02, 1), 1);
  const other = trace('o', sampled((t) => fn(t - 3), n, 1, 0.02, 2), 1);
  const was = setSliceStep(1024);
  try {
    let tick = 0;
    const q = new JobQueue(() => tick++, 6, 4, 0.5);
    let ended = false;
    q.start(4, null, analysisJob({ key: { kind: 'alignXcorr', traceId: 'o', refTraceId: 'r', dataRev: 0, range: null }, trace: other, ref }), () => (ended = true), () => (ended = true));
    for (let i = 0; i < 20; i++) q.slice();
    const steps = q.steps;
    assert.ok(steps > 0 && !ended);
    q.cancel(4);
    for (let i = 0; i < 1000; i++) q.slice();
    assert.equal(q.steps, steps);
    assert.equal(ended, false);
  } finally {
    setSliceStep(was);
  }
});
