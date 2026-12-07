// npm run check, section "edges" (O2a): the edge and period counter (lib/plotter/edges.ts) against an independent
// count written here (a sort for the 5 %/95 % levels, a list of mid-level crossings, then a Schmitt pass that takes
// each edge's time from that list), on a generated noisy square wave with known edges and on the owner's RTB2004
// captures WFMSS16 (C3), WFMSS17 (C4) and their sample-by-sample difference C3 − C4, read by exact path through the
// plotter's RTB reader (SKIP when missing). Then the counter's steps on 10M samples (milestones-2.md O2 "Done when").

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedEdges from '../../../lib/plotter/edges.ts';
import * as importedRtb from '../../../lib/waveforms/rsRtb.ts';
import * as importedSliced from '../../../lib/plotter/worker/sliced.ts';
import * as importedTiming from '../../../lib/plotter/worker/timingTest.ts';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, guard, note, rng, section, skip } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const E = unwrap(importedEdges);
const rtb = unwrap(importedRtb);
const S = unwrap(importedSliced);
const TT = unwrap(importedTiming);

/** The independent count: auto levels by a full sort, crossings of the mid level first, then the Schmitt pass. */
function independentCount(x, y) {
  const n = Math.min(x.length, y.length);
  const finite = [];
  for (let i = 0; i < n; i++) if (Number.isFinite(x[i]) && Number.isFinite(y[i])) finite.push(y[i]);
  const sorted = Float64Array.from(finite).sort();
  const q = (p) => {
    const at = p * (sorted.length - 1);
    const lo = Math.floor(at);
    const hi = Math.ceil(at);
    return lo === hi ? sorted[lo] : sorted[lo] * (1 - (at - lo)) + sorted[hi] * (at - lo);
  };
  const p5 = q(0.05);
  const p95 = q(0.95);
  const mid = (p5 + p95) / 2;
  const low = mid - 0.05 * (p95 - p5);
  const high = mid + 0.05 * (p95 - p5);
  // Every crossing of mid: [sample index after it, time, +1 up / −1 down].
  const cross = [];
  for (let i = 1; i < n; i++) {
    const a = y[i - 1];
    const b = y[i];
    if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(x[i - 1]) && Number.isFinite(x[i]))) continue;
    const up = a < mid && b >= mid;
    const down = a >= mid && b < mid;
    if (up || down) cross.push([i, x[i - 1] + ((mid - a) / (b - a)) * (x[i] - x[i - 1]), up ? 1 : -1]);
  }
  const rising = [];
  const falling = [];
  let state = 0;
  let c = 0;
  let lastUp = NaN;
  let lastDown = NaN;
  for (let i = 0; i < n; i++) {
    while (c < cross.length && cross[c][0] <= i) {
      if (cross[c][2] > 0) lastUp = cross[c][1];
      else lastDown = cross[c][1];
      c++;
    }
    const v = y[i];
    if (!Number.isFinite(v) || !Number.isFinite(x[i])) {
      state = 0;
      continue;
    }
    if (state === 0) state = v >= high ? 1 : v < low ? -1 : 0;
    else if (state < 0 && v >= high) {
      rising.push(lastUp);
      state = 1;
    } else if (state > 0 && v < low) {
      falling.push(lastDown);
      state = -1;
    }
  }
  const periods = rising.slice(1).map((t, k) => t - rising[k]);
  const mean = periods.reduce((s, p) => s + p, 0) / periods.length;
  const sd = Math.sqrt(periods.reduce((s, p) => s + (p - mean) ** 2, 0) / (periods.length - 1));
  return { rising, falling, mean, sd, levels: { low, mid, high } };
}

/** The counter run step by step: its result, the longest step and the total (ms). */
function timedEdges(x, y, threshold) {
  const g = E.edgesSl(x, y, { threshold });
  let longest = 0;
  let steps = 0;
  const t0 = performance.now();
  for (;;) {
    const a = performance.now();
    const s = g.next();
    longest = Math.max(longest, performance.now() - a);
    steps++;
    if (s.done) return { value: s.value, longest, steps, total: performance.now() - t0 };
  }
}

/** The counter's result against the independent count: equal counts, period mean within 0.1 ns (of `unit` = 1e-9). */
function compare(label, r, ind, unit = 1e-9) {
  const p = [];
  if (r.rising !== ind.rising.length) p.push(`rising ${r.rising}, independent ${ind.rising.length}`);
  if (r.falling !== ind.falling.length) p.push(`falling ${r.falling}, independent ${ind.falling.length}`);
  if (!r.period || !(Math.abs(r.period.mean - ind.mean) <= 0.1 * unit)) p.push(`period mean ${r.period?.mean}, independent ${ind.mean}`);
  const worst = Math.max(0, ...Array.from(r.risingTimes, (t, k) => Math.abs(t - ind.rising[k])));
  if (!(worst <= 1e-6 * unit)) p.push(`rising times differ by up to ${worst}`);
  return p;
}

function squareWave(n, period, rise, sigma, seed) {
  const r = rng(seed);
  const x = new Float64Array(n);
  const y = new Float32Array(n);
  const off = 0.37 * period;
  for (let i = 0; i < n; i++) {
    x[i] = i * 1e-9;
    const u = (((i - off) % period) + period) % period;
    const f = period / 2;
    let v;
    if (u < rise / 2) v = 0.5 + u / rise;
    else if (u < f - rise / 2) v = 1;
    else if (u < f + rise / 2) v = 0.5 - (u - f) / rise;
    else if (u < period - rise / 2) v = 0;
    else v = 0.5 + (u - period) / rise;
    // Gaussian noise (Box-Muller).
    y[i] = v + sigma * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  }
  let edges = 0;
  for (let k = 0; off + k * period + rise / 2 < n; k++) edges++;
  return { x, y, edges };
}

export async function runEdgeChecks() {
  section('edges: the edge and period counter (O2a)');

  await guard('edges square', async () => {
    // 100 periods of 2000 samples, ramps of 200, noise σ 0.01: hysteresis counts exactly, a plain comparator does not.
    const { x, y, edges } = squareWave(200_700, 2000, 200, 0.01, 7);
    const auto = E.countEdges(x, y, { threshold: { kind: 'auto' } });
    const schmitt = E.countEdges(x, y, { threshold: { kind: 'schmitt', high: 0.7, low: 0.3 } });
    const plain = E.countEdges(x, y, { threshold: { kind: 'single', level: 0.5, margin: 0 } });
    const ind = independentCount(x, y);
    const p = [...compare('square', auto, ind)];
    if (auto.rising !== edges || schmitt.rising !== edges) p.push(`rising ${auto.rising} (auto), ${schmitt.rising} (schmitt), generated ${edges}`);
    if (!(plain.rising > edges)) p.push(`margin 0 counts ${plain.rising}, not more than ${edges}`);
    expect('a noisy square wave: auto and Schmitt count the generated edges, equal to the independent count; margin 0 over-counts', p, `${edges} rising generated; auto ${auto.rising}/${auto.falling}, schmitt ${schmitt.rising}/${schmitt.falling}, margin 0 ${plain.rising}/${plain.falling}`);
  });

  await guard('edges owner', async () => {
    const pairs = [
      ['C3', 'WFMSS16.FXM', 'WFMSS16.FLT'],
      ['C4', 'WFMSS17.FXM', 'WFMSS17.FLT'],
    ];
    if (!pairs.every(([, h, d]) => existsSync(join(MEAS, h)) && existsSync(join(MEAS, d)))) return skip('owner WFMSS16/WFMSS17 edges', "the owner's capture folder is not on this machine");
    const ds = pairs.map(([, h, d]) => rtb.parseRtbPair(readFileSync(join(MEAS, h)), h, readFileSync(join(MEAS, d)), d));
    const [a, b] = ds;
    const p0 = [];
    if (a.x.length !== b.x.length) p0.push(`${a.x.length} and ${b.x.length} samples`);
    let worstT = 0;
    for (let i = 0; i < Math.min(a.x.length, b.x.length); i++) worstT = Math.max(worstT, Math.abs(a.x[i] - b.x[i]));
    if (worstT !== 0) p0.push(`time axes differ by up to ${worstT} s`);
    expect('WFMSS16 (C3) and WFMSS17 (C4) share one time axis (the difference is taken sample by sample)', p0, `${a.x.length} samples, ${((a.x.length - 1) / (a.x.at(-1) - a.x[0]) / 1e9).toFixed(3)} GSa/s, ${((a.x.at(-1) - a.x[0]) * 1e3).toFixed(3)} ms`);
    const ya = a.channels[0].values;
    const yb = b.channels[0].values;
    const diff = new Float64Array(ya.length);
    for (let i = 0; i < diff.length; i++) diff[i] = ya[i] - yb[i];
    const want = { C3: [400, 399, 14.6], C4: [399, 400, 14.6], 'C3 − C4': [400, 399, 10.1] };
    const rows = [];
    const results = {};
    for (const [name, y] of [['C3', ya], ['C4', yb], ['C3 − C4', diff]]) {
      const t = timedEdges(a.x, y, { kind: 'auto' });
      const r = t.value;
      results[name] = r;
      const ind = independentCount(a.x, y);
      const p = compare(name, r, ind);
      const [wr, wf, wsd] = want[name];
      if (r.rising !== wr || r.falling !== wf) p.push(`counts ${r.rising}/${r.falling}, expected ${wr}/${wf}`);
      if (!r.period || Math.abs(r.period.mean - 20e-6) > 0.5e-9) p.push(`period ${r.period?.mean}, expected 20.000 µs`);
      if (!r.period || Math.abs(r.period.sd * 1e9 - wsd) > 0.1 * wsd) p.push(`period sd ${(r.period?.sd ?? NaN) * 1e9} ns, expected about ${wsd} ns`);
      const row = `${r.rising}/${r.falling} edges, period ${(r.period.mean * 1e6).toFixed(6)} µs (independent ${(ind.mean * 1e6).toFixed(6)}), sd ${(r.period.sd * 1e9).toFixed(2)} ns, ${(r.frequency / 1e3).toFixed(4)} kHz, duty ${r.dutyCyclePct.toFixed(2)} %, levels ${r.levels.low.toFixed(4)}/${r.levels.mid.toFixed(4)}/${r.levels.high.toFixed(4)} V`;
      rows.push(`${name}: ${row}; ${t.steps} steps, longest ${t.longest.toFixed(2)} ms, ${t.total.toFixed(0)} ms`);
      expect(`${name}: auto thresholds count ${wr} rising and ${wf} falling, as the independent count, period 20.000 µs, sd about ${wsd} ns`, p, row);
    }
    // C4 lags C3: from each rising edge of C3 to the next of C4.
    const r3 = results.C3.risingTimes;
    const r4 = results.C4.risingTimes;
    const lags = [];
    let k = 0;
    for (const t of r3) {
      while (k < r4.length && r4[k] <= t) k++;
      if (k < r4.length) lags.push(r4[k] - t);
    }
    lags.sort((p, q) => p - q);
    const lag = lags[lags.length >> 1];
    expect('C4 lags C3 by 10 µs (median from each rising edge of C3 to the next of C4)', Math.abs(lag - 10e-6) < 50e-9 ? [] : [`lag ${lag}`], `${(lag * 1e6).toFixed(4)} µs over ${lags.length} edges`);
    for (const row of rows) note('edges owner', row);
  });

  await guard('edges 10M', async () => {
    // 10M Float32 samples, 400 periods with noise, at the worker's own step: steps near 5 ms or less.
    const { x, y, edges } = squareWave(10_000_000, 25_000, 500, 0.02, 9);
    S.setSliceStep(1 << 15);
    const t = await TT.timedRetry(
      () => timedEdges(x, y, { kind: 'auto' }),
      (m) => [m.longest > 10 && `longest step ${m.longest.toFixed(2)} ms`, m.value.rising !== edges && `${m.value.rising} rising, ${edges} generated`]
    );
    const m = t.value;
    const plain = timedEdges(x, y, { kind: 'schmitt', high: 0.7, low: 0.3 });
    expect('10M samples: the auto counter in steps of 2^15 samples, every step within 10 ms', t.problems, `auto: ${m.steps} steps, longest ${m.longest.toFixed(2)} ms, ${m.total.toFixed(0)} ms in all; schmitt: ${plain.steps} steps, longest ${plain.longest.toFixed(2)} ms, ${plain.total.toFixed(0)} ms${t.runs > 1 ? ` (${t.report})` : ''}`);
  });
}
