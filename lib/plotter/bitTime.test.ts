// O2d (docs/plotter/notes-O2.md "O2d"): clock or data from the counted edges, a data signal's bit time, the eye's UI
// from it, and the fold's hold while the UI is measured (eyeHold.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { signalTiming } from './bitTime';
import { countEdges, eyeUiFit } from './edges';
import { eyeFoldHeld, eyeTraceOf, eyeUiNeedsMeasure } from './eyeHold';
import { eyeAutoUi, eyeUiState, eyeWithMeasured } from './eyeUi';
import { createBaseFigure, PLOTTER_PRESETS } from './presets';
import type { EyeConfig } from './types';
import { Checker } from './validate';
import { checkFigure } from './validateFigure';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r: () => number): number {
  return Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r());
}

/** PRBS-7 (x^7 + x^6 + 1) bits. */
function prbs7(n: number): number[] {
  let s = 0x7f;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const b = ((s >> 6) ^ (s >> 5)) & 1;
    s = ((s << 1) | b) & 0x7f;
    out.push(b);
  }
  return out;
}

/** Runs of random lengths 1…`max` bits, alternating levels (long runs, as a code without a run limit). */
function longRuns(n: number, max: number, seed: number): number[] {
  const r = rng(seed);
  const out: number[] = [];
  let v = 0;
  while (out.length < n) {
    const len = 1 + Math.floor(r() * max);
    for (let i = 0; i < len && out.length < n; i++) out.push(v);
    v ^= 1;
  }
  return out;
}

/**
 * NRZ of `bits` at bit time `T`, `spb` samples per bit: each bit boundary moved by Gaussian jitter (`jitter` UI RMS),
 * a single-pole channel (time constant `tau` UI), Gaussian noise of `noise` (swing 1).
 */
function nrz(bits: number[], T: number, opts: { spb?: number; jitter?: number; tau?: number; noise?: number; seed?: number; glitchAt?: number } = {}) {
  const spb = opts.spb ?? 20;
  const r = rng(opts.seed ?? 7);
  const nb = bits.length;
  const bounds = new Float64Array(nb + 1);
  for (let b = 0; b <= nb; b++) bounds[b] = b * T + (b > 0 && b < nb ? (opts.jitter ?? 0.03) * T * gauss(r) : 0);
  const n = nb * spb;
  const dt = T / spb;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const alpha = dt / ((opts.tau ?? 0.2) * T + dt);
  let b = 0;
  let st = bits[0] ? 0.5 : -0.5;
  for (let i = 0; i < n; i++) {
    const t = i * dt + 1e-6;
    x[i] = t;
    while (b < nb - 1 && i * dt >= bounds[b + 1]) b++;
    // The NRZ averaged over the sample's interval, so jitter below a sample moves the edge (not by whole samples).
    let target = bits[b] ? 0.5 : -0.5;
    if (b < nb - 1 && bounds[b + 1] < (i + 1) * dt) target += ((bits[b + 1] ? 0.5 : -0.5) - target) * (((i + 1) * dt - bounds[b + 1]) / dt);
    if (opts.glitchAt !== undefined && i >= opts.glitchAt && i < opts.glitchAt + Math.max(2, spb >> 2)) target = -target;
    st += alpha * (target - st);
    y[i] = st + (opts.noise ?? 0.02) * gauss(r);
  }
  return { x, y };
}

/** A pulse train of period `p`, duty `duty`, ramps of 5 % of the period, `n` periods at 40 samples per period. */
function pulses(p: number, duty: number, periods: number) {
  const spp = 40;
  const n = periods * spp;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ph = (i % spp) / spp;
    x[i] = (i * p) / spp;
    y[i] = (ph < 0.05 ? ph / 0.05 : ph < duty ? 1 : ph < duty + 0.05 ? 1 - (ph - duty) / 0.05 : 0) + 0.01 * Math.sin(i * 1.3);
  }
  return { x, y };
}

const auto = { threshold: { kind: 'auto' as const } };
const base = (): EyeConfig => ({ uiPeriod: 1e-10, triggerOffset: 0, uiSpan: 2, threshold: null });
const rel = (a: number | null | undefined, b: number) => Math.abs((a ?? NaN) / b - 1);

test('PRBS-7 NRZ with jitter and noise: data, the bit time within 0.1 %, the crossings at the UI’s edges', (t) => {
  const T = 1e-9;
  const { x, y } = nrz(prbs7(3000), T, { jitter: 0.04, noise: 0.03 });
  const edges = countEdges(x, y, auto);
  const tm = signalTiming(edges)!;
  assert.equal(tm.kind, 'data', JSON.stringify({ ...tm }));
  assert.ok(rel(tm.bit, T) < 1e-3, `bit ${tm.bit}`);
  t.diagnostic(`PRBS-7: bit time off by ${(rel(tm.bit, T) * 100).toFixed(4)} %, ${tm.edges} edges, fit share ${tm.share.toFixed(3)}, RMS ${tm.rms?.toFixed(3)} UI`);
  assert.ok(rel(edges.period?.median, T) > 0.5, 'the rising-edge period is many bit times');
  const st = eyeUiState(edges, base());
  assert.equal(st.kind, 'data');
  assert.ok(st.full && rel(st.full.uiPeriod, T) < 1e-3 && st.full.uiSpan === 2);
  assert.equal(st.half, null);
  assert.equal(st.halfFits, false);
  const eye = eyeAutoUi(base(), edges, 'tr')!;
  assert.equal(eye.uiFrom, 'bit');
  assert.equal(eye.uiTraceId, 'tr');
  // The crossings sit at the fold's start (phase 0 of each UI).
  const ph = eyeUiFit([edges.risingTimes, edges.fallingTimes], eye.uiPeriod, eye.triggerOffset, edges.firstTime!)!;
  const d = Math.min(ph.meanPhase, eye.uiPeriod - ph.meanPhase);
  assert.ok(d < 0.01 * eye.uiPeriod, `crossings at ${ph.meanPhase / eye.uiPeriod} UI`);
  const s2 = eyeUiState(edges, eye);
  assert.equal(s2.fit?.matches, true, `spread ${s2.fit && s2.fitUi ? s2.fit.spreadRms / s2.fitUi : '?'}`);
  assert.equal(s2.alignPhase, 0);
  // Two bit times per UI still fit; one 1 % off does not.
  assert.equal(eyeUiState(edges, { ...eye, uiPeriod: 2 * eye.uiPeriod }).fit?.matches, true);
  assert.equal(eyeUiState(edges, { ...eye, uiPeriod: 1.01 * eye.uiPeriod, uiFrom: 'visitor' }).fit?.matches, false);
});

test('long runs (1–10 bits, and PRBS-7 at 5 samples per bit) still give the bit time within 0.1 %', (t) => {
  const T = 400e-12;
  for (const [name, bits, spb] of [['runs 1–10', longRuns(4000, 10, 3), 16], ['PRBS-7, 5 samples per bit', prbs7(4000), 5]] as const) {
    const { x, y } = nrz(bits as number[], T, { spb, jitter: 0.03, noise: 0.02, seed: 11 });
    const tm = signalTiming(countEdges(x, y, auto))!;
    assert.equal(tm.kind, 'data', `${name}: ${JSON.stringify(tm)}`);
    assert.ok(rel(tm.bit, T) < 1e-3, `${name}: bit ${tm.bit}`);
    t.diagnostic(`${name}: bit time off by ${(rel(tm.bit, T) * 100).toFixed(4)} %, fit share ${tm.share.toFixed(3)}`);
  }
});

test('an NRZ with one glitch still gives the bit time', (t) => {
  const T = 1e-9;
  const { x, y } = nrz(prbs7(2000), T, { glitchAt: 20 * 700 + 3, noise: 0.01 });
  const edges = countEdges(x, y, auto);
  const tm = signalTiming(edges)!;
  assert.equal(tm.kind, 'data');
  assert.ok(rel(tm.bit, T) < 1e-3, `bit ${tm.bit}`);
  assert.ok(tm.share > 0.98 && tm.share < 1, `share ${tm.share}`);
  t.diagnostic(`glitch: bit time off by ${(rel(tm.bit, T) * 100).toFixed(4)} %, fit share ${tm.share.toFixed(4)}`);
});

test('clocks: a 50 % clock and a 30 % pulse train are clocks with UI = period; the 50 % clock’s half period is the bit time', () => {
  const p = 20e-6;
  for (const duty of [0.5, 0.3]) {
    const { x, y } = pulses(p, duty, 300);
    const edges = countEdges(x, y, auto);
    const tm = signalTiming(edges)!;
    assert.equal(tm.kind, 'clock', `duty ${duty}`);
    assert.ok(rel(tm.ui, p) < 1e-3);
    const st = eyeUiState(edges, base());
    assert.ok(st.full && rel(st.full.uiPeriod, p) < 1e-3);
    assert.equal(st.halfFits, duty === 0.5);
    const eye = eyeAutoUi(base(), edges, 'c')!;
    assert.equal(eye.uiFrom, 'period');
    if (duty === 0.5) assert.ok(st.half && rel(st.half.uiPeriod, p / 2) < 1e-3);
  }
});

test('neither clock nor bit time: irregular, the UI falls back to the period with the reason', () => {
  const r = rng(5);
  const n = 200_000;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  let v = 0;
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i >= next) {
      v = 1 - v;
      next = i + 20 + Math.floor(r() * 400);
    }
    x[i] = i * 1e-9;
    y[i] = v;
  }
  const edges = countEdges(x, y, auto);
  const tm = signalTiming(edges)!;
  assert.equal(tm.kind, 'irregular');
  assert.equal(tm.reason, 'noFit');
  assert.ok(rel(tm.ui, edges.period!.median) < 1e-12);
  assert.equal(eyeAutoUi(base(), edges, 'z')?.uiFrom, 'period');
  assert.equal(signalTiming(countEdges(Float64Array.from({ length: 100 }, (_, i) => i), new Float64Array(100), auto)), null, 'no period: nothing');
});

test('the fold is held while the UI is measured; a measurement without a UI ends the hold; the hold is never saved', () => {
  const fig = createBaseFigure({ mode: 'eye' });
  const tr = [{ kind: 'analog', config: { id: 'a', visible: true } }, { kind: 'analog', config: { id: 'b', visible: true } }];
  assert.equal(eyeTraceOf(tr, fig)?.config.id, 'a', 'no trace chosen: the first visible');
  assert.equal(eyeTraceOf(tr, { ...fig, eye: { ...fig.eye, traceId: 'b' } })?.config.id, 'b');
  assert.equal(eyeTraceOf([{ kind: 'digital', config: { id: 'd', visible: true } }], fig), null, 'a digital trace has no UI to measure');
  assert.equal(eyeFoldHeld(fig, 'a'), true);
  assert.equal(eyeFoldHeld({ ...fig, mode: 'line' }, 'a'), false);
  assert.equal(eyeFoldHeld({ ...fig, eye: { ...fig.eye, uiFrom: 'visitor' } }, 'a'), false);
  assert.equal(eyeFoldHeld({ ...fig, eye: { ...fig.eye, uiFrom: 'bit', uiTraceId: 'a' } }, 'a'), false);
  assert.equal(eyeFoldHeld({ ...fig, eye: { ...fig.eye, uiFrom: 'bit', uiTraceId: 'a' } }, 'b'), true, 'another trace is measured again');
  assert.equal(eyeFoldHeld(fig, null), false);
  // No period, or the job failed: the trace is marked measured, without a UI.
  const flat = countEdges(Float64Array.from({ length: 100 }, (_, i) => i), new Float64Array(100), auto);
  for (const e of [flat, null]) {
    const none = eyeAutoUi({ ...fig.eye, uiFrom: 'period', uiTraceId: 'x' }, e, 'a')!;
    assert.equal(none.uiFrom, undefined);
    assert.equal(none.uiTraceId, 'a');
    assert.equal(none.uiPeriod, fig.eye.uiPeriod, 'the UI is kept');
    assert.equal(eyeUiNeedsMeasure(none, 'a'), false);
  }
  assert.equal(eyeAutoUi(fig.eye, undefined, 'a'), null, 'nothing while the job runs');
  // Saved: `bit` kept, `hold` dropped except in the core's document, `uiTraceId` without `uiFrom` not the visitor's.
  const round = (eye: object, hold = false) => checkFigure(new Checker(), 'f', { ...createBaseFigure(), eye }, { hold }).eye;
  assert.equal(round({ ...fig.eye, uiPeriod: 1e-9, uiFrom: 'bit', uiTraceId: 't' }).uiFrom, 'bit');
  assert.equal(round({ ...fig.eye, hold: true }).hold, undefined);
  assert.equal(round({ ...fig.eye, hold: true }, true).hold, true);
  const tried = round({ ...fig.eye, uiPeriod: 2e-5, uiTraceId: 't' });
  assert.equal(tried.uiFrom, undefined);
  assert.equal(tried.uiTraceId, 't');
  // The visitor's half fold of a data signal falls back to its bit time.
  const T = 1e-9;
  const { x, y } = nrz(prbs7(1500), T);
  const de = countEdges(x, y, auto);
  const h = eyeWithMeasured(base(), eyeUiState(de, base()), true, 'a')!;
  assert.equal(h.uiFrom, 'bit');
});

test('the SerDes example (10 Gbps PRBS-7, 24 samples per bit, jitter in whole samples): data, the bit time within 0.5 %', (t) => {
  const p = PLOTTER_PRESETS.find((q) => q.id === 'serdes-eye')!.build();
  const ds = p.datasets[0];
  const ax = ds.time;
  const n = ds.channels[0].values.length;
  const x = ax.kind === 'uniform' ? Float64Array.from({ length: n }, (_, i) => ax.t0 + i * ax.dt) : ax.values;
  const edges = countEdges(x, ds.channels[0].values, auto);
  const tm = signalTiming(edges)!;
  assert.equal(tm.kind, 'data', JSON.stringify(tm));
  assert.ok(rel(tm.bit, 100e-12) < 5e-3, `bit ${tm.bit}`);
  t.diagnostic(`SerDes example: bit time ${tm.bit} s (off by ${(rel(tm.bit, 100e-12) * 100).toFixed(3)} %), ${tm.edges} edges, fit share ${tm.share.toFixed(3)}, RMS ${tm.rms?.toFixed(3)} UI`);
});
