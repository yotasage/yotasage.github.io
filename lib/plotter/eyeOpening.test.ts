// O2a: the measured eye opening (eyeOpening.ts) and the mask placed in it: a clean NRZ-like eye gets a mask inside
// its opening that passes, a 50 kHz sine folded at half its period gets its mask in the opening, a sine folded at its
// full period (one level at each phase) and noise get no mask, with the reason; the scene's `evaluateEyeMask` over
// segments gives what the worker's `eyeMaskSl` gives over the flat fold.

import assert from 'node:assert/strict';
import test from 'node:test';
import { countEdges, eyeUiFromEdges } from './edges';
import { evaluateEyeMask } from './eyePersistence';
import { computeEyeDiagram } from './measurements';
import type { EyeConfig } from './types';
import { drain } from './worker/sliced';
import { eyeDiagramSl, eyeMaskSl, eyeOpeningOf } from './worker/slicedMeasure';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function eyeOf(x: Float64Array, y: Float64Array, cfg: EyeConfig) {
  const d = drain(eyeDiagramSl(x, y, cfg));
  const opening = drain(eyeOpeningOf(d.folded, cfg, d.metrics));
  const mask = drain(eyeMaskSl(d.folded, cfg, d.metrics));
  // The scene's path over segments gives the same mask.
  const seg = computeEyeDiagram(x, y, cfg);
  assert.deepEqual(evaluateEyeMask(seg.segments, cfg, seg.metrics), mask);
  return { opening, mask };
}

const MASK = { enabled: true, marginX: 0.22, marginY: 0.24, place: 'opening' as const };

function inside(poly: Array<[number, number]>, x0: number, x1: number, lo: number, hi: number): boolean {
  return poly.every(([px, py]) => px > x0 && px < x1 && py > lo && py < hi);
}

test('a clean NRZ eye: the mask sits in the opening and passes', () => {
  const r = rng(3);
  const UI = 100;
  const bits = 600;
  const n = UI * bits;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const b: number[] = [];
  for (let k = 0; k <= bits; k++) b.push(r() < 0.5 ? 0 : 1);
  // Raised-cosine transitions of 30 samples centred on the bit boundaries, noise ±0.01.
  for (let i = 0; i < n; i++) {
    x[i] = i;
    const k = Math.floor(i / UI);
    const u = i - k * UI;
    let v = b[k];
    if (u < 15 && k > 0) v = b[k - 1] + (b[k] - b[k - 1]) * 0.5 * (1 - Math.cos((Math.PI * (u + 15)) / 30));
    else if (u >= UI - 15) v = b[k] + (b[k + 1] - b[k]) * 0.5 * (1 - Math.cos((Math.PI * (u - (UI - 15))) / 30));
    y[i] = v + 0.02 * (r() - 0.5);
  }
  for (const uiSpan of [1, 2]) {
    const cfg: EyeConfig = { uiPeriod: UI, triggerOffset: 0, uiSpan, threshold: null, mask: MASK };
    const { opening, mask } = eyeOf(x, y, cfg);
    const o = opening.opening;
    assert.ok(o, `span ${uiSpan}: ${opening.reason}`);
    assert.ok(Math.abs((o.centerX % UI) - 0.5 * UI) < 0.05 * UI && o.width > 0.6 * UI && o.width < UI, JSON.stringify(o));
    assert.ok(o.height > 0.9 && Math.abs(o.centerY - 0.5) < 0.05, JSON.stringify(o));
    assert.ok(mask && mask.passed && mask.violationCount === 0 && mask.reason === null, JSON.stringify(mask));
    assert.ok(inside(mask.polygon, o.x0, o.x1, o.bottom, o.top));
  }
});

test('a 50 kHz sine: no opening at the full period, the mask in the opening at the half period', () => {
  const f = 50e3;
  const dt = 1 / 50e6;
  const n = 40 * 1000; // 40 periods of 1000 samples
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i * dt;
    y[i] = 0.4 * Math.sin(2 * Math.PI * f * x[i] + 0.7) + 0.1;
  }
  const edges = countEdges(x, y, { threshold: { kind: 'auto' } });
  const full = eyeUiFromEdges(edges);
  assert.ok(full);
  const one = eyeOf(x, y, { ...full, threshold: null, mask: MASK });
  assert.equal(one.opening.opening, null);
  assert.equal(one.opening.reason, 'oneLevel');
  assert.ok(one.mask && one.mask.polygon.length === 0 && !one.mask.passed && one.mask.reason === 'oneLevel');
  const half = eyeUiFromEdges(edges, { half: true });
  assert.ok(half && half.uiSpan === 1);
  const h = eyeOf(x, y, { ...half, threshold: null, mask: MASK });
  const o = h.opening.opening;
  assert.ok(o, String(h.opening.reason));
  assert.ok(Math.abs(o.centerX - 0.5 * half.uiPeriod) < 0.03 * half.uiPeriod, JSON.stringify(o));
  assert.ok(Math.abs(o.centerY - 0.1) < 0.02 && o.height > 0.7, JSON.stringify(o));
  assert.ok(h.mask && h.mask.passed && inside(h.mask.polygon, o.x0, o.x1, o.bottom, o.top), JSON.stringify(h.mask));
  // The old placement on the same half-period eye stays as it was (no `place`).
  const old = eyeOf(x, y, { ...half, threshold: null, mask: { enabled: true, marginX: 0.22, marginY: 0.24 } });
  assert.ok(old.mask && old.mask.opening === undefined && old.mask.polygon.length === 6);
});

test('noise has no opening; a split opening is at the edge', () => {
  const r = rng(5);
  const n = 20_000;
  const x = Float64Array.from({ length: n }, (_, i) => i);
  const y = Float64Array.from({ length: n }, () => r());
  const noise = eyeOf(x, y, { uiPeriod: 100, triggerOffset: 0, uiSpan: 2, threshold: null, mask: MASK });
  assert.equal(noise.opening.reason, 'closed');
  assert.equal(noise.mask?.reason, 'closed');
  // A clipped sine of period 200 (edges of about 10 samples) folded at UI 100, span 1, crossings in the middle: the opening wraps.
  const sq = Float64Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, 0.5 + 3 * Math.sin((2 * Math.PI * (i - 50)) / 200))));
  const split = eyeOf(x, sq, { uiPeriod: 100, triggerOffset: 0, uiSpan: 1, threshold: null, mask: MASK });
  assert.equal(split.opening.reason, 'atEdge');
  const empty = eyeOf(new Float64Array(0), new Float64Array(0), { uiPeriod: 100, triggerOffset: 0, uiSpan: 1, threshold: null, mask: MASK });
  assert.equal(empty.opening.reason, 'noData');
});
