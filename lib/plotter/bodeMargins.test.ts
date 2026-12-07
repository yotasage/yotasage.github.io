// N6: Bode gain and phase margins against the analytic margins of a second- and a third-order loop, wrapped phase,
// radians and linear gain, two frequency grids, the sliced run against the one-step one, the data core's job and the
// pair the page picks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BODE_GM_ID, BODE_PM_ID, bodeCursorPatch, bodeMargins, bodeMarginsSl, findBodePair, wrap180, type BodeCandidate } from './bodeMargins';
import { arrayAxis, makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { setSliceStep } from './worker/sliced';
import { en, nb } from '../ui/i18n/plotterBode';

const TAU = 2 * Math.PI;

/** L(s) = K / (s (s/w1 + 1) (s/w2 + 1)) (w2 = Infinity: second order). */
interface Loop {
  K: number;
  w1: number;
  w2: number;
}
const LOOP2: Loop = { K: TAU * 200, w1: TAU * 100, w2: Infinity };
const LOOP3: Loop = { K: TAU * 2500, w1: TAU * 100, w2: TAU * 10_000 };

const magOf = (L: Loop, w: number) => L.K / (w * Math.hypot(1, w / L.w1) * (L.w2 === Infinity ? 1 : Math.hypot(1, w / L.w2)));
const phaseOf = (L: Loop, w: number) => -90 - (Math.atan(w / L.w1) * 180) / Math.PI - (L.w2 === Infinity ? 0 : (Math.atan(w / L.w2) * 180) / Math.PI);

/** The analytic margins: the gain crossover by bisection on log w (|L| falls monotonically), w180 = sqrt(w1 w2). */
function analytic(L: Loop): { pm: number; fc: number; gm: number | null; f180: number | null } {
  let lo = Math.log(1e-3);
  let hi = Math.log(1e9);
  for (let k = 0; k < 200; k++) {
    const mid = 0.5 * (lo + hi);
    if (magOf(L, Math.exp(mid)) > 1) lo = mid;
    else hi = mid;
  }
  const wc = Math.exp(0.5 * (lo + hi));
  const pm = 180 + phaseOf(L, wc);
  if (L.w2 === Infinity) return { pm, fc: wc / TAU, gm: null, f180: null };
  const w180 = Math.sqrt(L.w1 * L.w2);
  return { pm, fc: wc / TAU, gm: -20 * Math.log10(magOf(L, w180)), f180: w180 / TAU };
}

/** 1 Hz to 1 MHz, `perDecade` points a decade. */
function sweep(perDecade: number, d0 = 0, d1 = 6): Float64Array {
  const n = (d1 - d0) * perDecade + 1;
  return Float64Array.from({ length: n }, (_, i) => 10 ** (d0 + i / perDecade));
}
const dbArr = (L: Loop, f: Float64Array) => f.map((x) => 20 * Math.log10(magOf(L, TAU * x)));
const degArr = (L: Loop, f: Float64Array) => f.map((x) => phaseOf(L, TAU * x));

test('second- and third-order loops: margins within 0.1 dB and 0.5° of the analytic values', () => {
  const f = sweep(50);
  const r2 = bodeMargins(f, dbArr(LOOP2, f), f, degArr(LOOP2, f), { gainDb: true, phaseRad: false });
  const a2 = analytic(LOOP2);
  assert.equal(r2.gm, null, 'the second-order phase never reaches −180°');
  assert.equal(r2.gmCount, 0);
  assert.ok(r2.pm && Math.abs(r2.pm.margin - a2.pm) < 0.5, `PM ${r2.pm?.margin} vs ${a2.pm}`);
  assert.ok(r2.pm && Math.abs(r2.pm.f / a2.fc - 1) < 0.005, `fc ${r2.pm?.f} vs ${a2.fc}`);
  assert.equal(r2.pmCount, 1);

  const r3 = bodeMargins(f, dbArr(LOOP3, f), f, degArr(LOOP3, f), { gainDb: true, phaseRad: false });
  const a3 = analytic(LOOP3);
  assert.ok(r3.gm && a3.gm !== null && Math.abs(r3.gm.margin - a3.gm) < 0.1, `GM ${r3.gm?.margin} vs ${a3.gm}`);
  assert.ok(r3.gm && a3.f180 !== null && Math.abs(r3.gm.f / a3.f180 - 1) < 0.005, `f180 ${r3.gm?.f} vs ${a3.f180}`);
  assert.ok(r3.pm && Math.abs(r3.pm.margin - a3.pm) < 0.5, `PM ${r3.pm?.margin} vs ${a3.pm}`);
  assert.deepEqual([r3.gmCount, r3.pmCount, r3.gmOthers.length, r3.pmOthers.length], [1, 1, 0, 0]);
});

test('wrapped phase, radians, linear gain and a second grid give the same margins', () => {
  const f = sweep(50);
  const g = dbArr(LOOP3, f);
  const p = degArr(LOOP3, f);
  const base = bodeMargins(f, g, f, p, { gainDb: true, phaseRad: false });
  const wrapped = bodeMargins(f, g, f, p.map(wrap180), { gainDb: true, phaseRad: false });
  assert.ok(wrapped.gm && base.gm && Math.abs(wrapped.gm.margin - base.gm.margin) < 1e-9 && Math.abs(wrapped.gm.f - base.gm.f) < 1e-6);
  assert.ok(wrapped.pm && base.pm && Math.abs(wrapped.pm.margin - base.pm.margin) < 1e-9);
  const shifted = bodeMargins(f, g, f, p.map((x) => x + 720), { gainDb: true, phaseRad: false });
  assert.ok(shifted.pm && base.pm && Math.abs(shifted.pm.margin - base.pm.margin) < 1e-9, 'a phase 720° off');
  const rad = bodeMargins(f, g.map((x) => 10 ** (x / 20)), f, p.map((x) => (x * Math.PI) / 180), { gainDb: false, phaseRad: true });
  assert.ok(rad.gm && base.gm && Math.abs(rad.gm.margin - base.gm.margin) < 1e-9);
  assert.ok(rad.pm && base.pm && Math.abs(rad.pm.margin - base.pm.margin) < 1e-9);
  // Phase on its own, falling grid of 37 points a decade.
  const fp = sweep(37).reverse();
  const two = bodeMargins(f, g, fp, degArr(LOOP3, fp), { gainDb: true, phaseRad: false });
  const a3 = analytic(LOOP3);
  assert.ok(two.gm && a3.gm !== null && Math.abs(two.gm.margin - a3.gm) < 0.1);
  assert.ok(two.pm && Math.abs(two.pm.margin - a3.pm) < 0.5);
  // No samples, one sample, NaN, a gain that never reaches 0 dB.
  const none = { gm: null, pm: null, gmOthers: [], pmOthers: [], gmCount: 0, pmCount: 0 };
  assert.deepEqual(bodeMargins([], [], [], [], { gainDb: true, phaseRad: false }), none);
  assert.deepEqual(bodeMargins([1], [0], [1], [-180], { gainDb: true, phaseRad: false }), none);
  assert.deepEqual(bodeMargins([1, 2, 3], [NaN, NaN, NaN], [1, 2, 3], [NaN, -90, NaN], { gainDb: true, phaseRad: false }), none);
  assert.equal(bodeMargins(f, g.map((x) => x - 200), f, p, { gainDb: true, phaseRad: false }).pm, null);
});

test('several crossings: the smallest margin, the others listed by frequency', () => {
  // Gain −10 → +10 → −10 → +10 → −20 dB with a phase that falls slowly: four gain crossings.
  const f = sweep(20, 0, 4);
  const g = f.map((x) => 10 * Math.cos(Math.log10(x) * Math.PI * 1.1));
  const p = f.map((x) => -100 - 30 * Math.log10(x));
  const r = bodeMargins(f, g, f, p, { gainDb: true, phaseRad: false });
  assert.ok(r.pm && r.pmCount >= 3);
  assert.equal(r.pmOthers.length, r.pmCount - 1);
  for (const o of r.pmOthers) assert.ok(Math.abs(o.margin) >= Math.abs(r.pm.margin));
  for (let k = 1; k < r.pmOthers.length; k++) assert.ok(r.pmOthers[k].f > r.pmOthers[k - 1].f);
});

test('the sliced run equals the one-step run at any step; the data core job', () => {
  const f = sweep(50);
  const g = dbArr(LOOP3, f);
  const p = degArr(LOOP3, f).map(wrap180);
  const one = bodeMargins(f, g, f, p, { gainDb: true, phaseRad: false });
  for (const step of [1, 3, 64, 1000]) {
    const was = setSliceStep(step);
    try {
      const it = bodeMarginsSl(f, g, f, p, { gainDb: true, phaseRad: false });
      let yields = 0;
      let r = it.next();
      while (!r.done) {
        yields++;
        r = it.next();
      }
      assert.deepEqual(r.value, one);
      if (step === 1) assert.ok(yields > 2 * (f.length - 2) - 2);
    } finally {
      setSliceStep(was);
    }
  }
  const cfg = (id: string, unit: string) => ({ id, datasetId: 'd', channelId: id, label: id, unit, visible: true, yAxis: 'left', subplot: 0 }) as unknown as TraceConfig;
  const tr = (id: string, unit: string, v: Float64Array): ResolvedTrace => makeTrace(cfg(id, unit), arrayAxis(f), v, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
  const gain = tr('g', 'dB', g);
  const phase = tr('p', 'deg', p);
  const job = analysisJob({ key: { kind: 'bodeMargins', traceId: 'g', refTraceId: 'p', dataRev: 0, range: null }, trace: gain, ref: phase });
  let r = job.next();
  while (!r.done) r = job.next();
  assert.deepEqual(r.value, one);
  assert.throws(() => analysisJob({ key: { kind: 'bodeMargins', traceId: 'g', dataRev: 0, range: null }, trace: gain }).next());
});

test('findBodePair: the active pair, matching names, else none', () => {
  const c = (id: string, label: string, unit: string, datasetId = 'a', visible = true): BodeCandidate => ({ id, datasetId, label, unit, visible, analog: true });
  const ts = [
    c('vin-db', 'v(in) [dB]', 'dB'),
    c('vin-deg', 'v(in) [deg]', 'deg'),
    c('vout-db', 'v(out) [dB] (run2)', 'dB', 'b'),
    c('vout-deg', 'v(out) [deg] (run2)', 'deg', 'b'),
    c('i', 'i(v1)', 'A'),
  ];
  assert.deepEqual(Object.values(findBodePair(ts, null) ?? {}).map((t) => t.id), ['vin-db', 'vin-deg']);
  assert.deepEqual(Object.values(findBodePair(ts, 'vout-db') ?? {}).map((t) => t.id), ['vout-db', 'vout-deg']);
  assert.deepEqual(Object.values(findBodePair(ts, 'vout-deg') ?? {}).map((t) => t.id), ['vout-db', 'vout-deg']);
  assert.deepEqual(Object.values(findBodePair(ts, 'i') ?? {}).map((t) => t.id), ['vin-db', 'vin-deg']);
  assert.equal(findBodePair(ts.filter((t) => t.unit !== 'deg'), null), null);
  assert.equal(findBodePair([c('x', 'x', 'dB'), c('y', 'y', 'rad', 'a', false)], null), null);
});

test('EN and NB words: the same keys and placeholders', () => {
  assert.deepEqual(Object.keys(nb).sort(), Object.keys(en).sort());
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of Object.keys(en) as Array<keyof typeof en>) assert.equal(holes(nb[k]), holes(en[k]), k);
});

test('bodeCursorPatch: places, moves and removes the two cursors, keeps the others, null when unchanged', () => {
  const labels = { gm: 'GM', pm: 'PM' };
  const other = { id: 'cur_v_1', orientation: 'v' as const, value: 5, label: 'V1', color: '#123456' };
  const r = { gm: { f: 1000, margin: 12 }, pm: { f: 500, margin: 40 }, gmOthers: [], pmOthers: [], gmCount: 1, pmCount: 1 };
  const placed = bodeCursorPatch([other], r, labels);
  assert.ok(placed);
  assert.deepEqual(placed.extraCursors.map((c) => [c.id, c.value, c.label]), [['cur_v_1', 5, 'V1'], [BODE_GM_ID, 1000, 'GM'], [BODE_PM_ID, 500, 'PM']]);
  assert.equal(bodeCursorPatch(placed.extraCursors, r, labels), null);
  const recoloured = placed.extraCursors.map((c) => (c.id === BODE_PM_ID ? { ...c, color: '#00ff00' } : c));
  const moved = bodeCursorPatch(recoloured, { ...r, pm: { f: 600, margin: 30 }, gm: null }, labels);
  assert.ok(moved);
  assert.deepEqual(moved.extraCursors.map((c) => [c.id, c.value, c.color]), [['cur_v_1', 5, '#123456'], [BODE_PM_ID, 600, '#00ff00']]);
  assert.deepEqual(bodeCursorPatch(moved.extraCursors, null, labels)?.extraCursors, [other]);
  assert.equal(bodeCursorPatch(undefined, null, labels), null);
});
