// K20b (BL475): Figure `drift`'s data (driftFig.ts) is the analyser's drift engine on the made-up log, and the engine
// finds the drift the log was made with: the degrees, o(t) and g(t) within 4 u of the truth (both taken as 0 at the
// middle of the span), the levels L the DAC's transfer at that time, and the spread between runs down to the visits'
// own noise.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseDrift } from '../drift';
import { linearityOfRecords } from '../linearity';
import { figProblems } from './figCheck';
import { DRIFT_SPEC, driftAt, driftFig, driftInput, driftResult } from './driftFig';

const s = DRIFT_SPEC;
const H = 3_600_000;
const c0 = (s.codes - 1) / 2;
const oT = (ms: number) => s.o1 * (ms / H) + s.o2 * (ms / H) ** 2;
const gT = (ms: number) => s.g1 * (ms / H);
const level = (k: number) => k * s.lsbV + s.bitErrorsV.reduce((a, e, b) => a + ((k >> b) & 1 ? e : 0), 0);

test('drift figure: the engine on the made-up log, curves and visits as drawn', () => {
  const inp = driftInput();
  assert.equal(inp.records.length, s.codes * s.dirs.length);
  // The figure's numbers are the engine's, run here again on the same visits.
  const pooled = linearityOfRecords(inp.records, inp.runs, { runs: 'all' });
  const d = analyseDrift(inp.records, inp.runs, { runs: 'all' }, pooled);
  const f = driftFig();
  assert.deepEqual(figProblems(f), []);
  assert.deepEqual(f.series.o, Array.from(d.curve.o, (v) => v * 1e6));
  assert.deepEqual(f.series.gBand, Array.from(d.curve.gU, (u) => 1.96 * u * 1e6));
  assert.deepEqual(f.series.coef, d.coef);
  assert.equal(f.values.dO.v, 2);
  assert.equal(f.values.dG.v, 1);
  assert.equal(f.values.outer.v, 4);
  // The middle of the span: half way between the first and the last visit's middle times.
  const ts = inp.records.map((r) => r.tMs);
  assert.ok(Math.abs(d.tRefMs - (Math.min(...ts) + Math.max(...ts)) / 2) < 1e-6);
  assert.ok(Math.abs(f.values.tRef.v - d.tRefMs / H) < 1e-12);
  // o and g are 0 there, and `driftAt` agrees with the engine's curve.
  const at = driftAt(d, d.tRefMs);
  assert.equal(at.o, 0);
  assert.equal(at.g, 0);
  for (let k = 0; k < d.curve.tMs.length; k += 9) {
    const m = driftAt(d, d.curve.tMs[k]);
    assert.ok(Math.abs(m.o - d.curve.o[k]) < 1e-15 && Math.abs(m.g - d.curve.g[k]) < 1e-17, `driftAt at ${k}`);
  }
  // Each visit less L and the gain term scatters about o(t) by about the visits' own noise.
  const noise = Math.hypot(s.readingSdV / Math.sqrt(s.perVisit), s.visitSdV) * 1e6;
  let ss = 0;
  inp.records.forEach((r, i) => {
    ss += (f.series.visitO[i] - driftAt(d, r.tMs).o * 1e6) ** 2;
  });
  const rms = Math.sqrt(ss / inp.records.length);
  assert.ok(rms > 0.6 * noise && rms < 1.3 * noise, `visits about o(t): RMS ${rms.toFixed(2)} µV, noise ${noise.toFixed(2)} µV`);
  // Panel B's visits: the outer codes only.
  inp.records.forEach((r, i) => assert.equal(Number.isFinite(f.series.visitG[i]), Math.abs(r.code - c0) >= s.outer));
});

test('drift figure: the engine finds the drift the log was made with, and L is the transfer at the middle', () => {
  const d = driftResult();
  for (let k = 0; k < d.curve.tMs.length; k += 3) {
    const t = d.curve.tMs[k];
    const eo = d.curve.o[k] - (oT(t) - oT(d.tRefMs));
    const eg = d.curve.g[k] - (gT(t) - gT(d.tRefMs));
    assert.ok(Math.abs(eo) <= 4 * d.curve.oU[k] + 1e-9, `o at ${k}: ${eo} against u ${d.curve.oU[k]}`);
    assert.ok(Math.abs(eg) <= 4 * d.curve.gU[k] + 1e-11, `g at ${k}: ${eg} against u ${d.curve.gU[k]}`);
  }
  for (const l of d.levels) {
    const want = level(l.code) + oT(d.tRefMs) + gT(d.tRefMs) * (l.code - c0);
    assert.ok(Math.abs(l.value - want) <= 4 * l.u, `L[${l.code}]: ${(l.value - want) * 1e6} µV against u ${l.u * 1e6} µV`);
  }
  const noise = Math.hypot(s.readingSdV / Math.sqrt(s.perVisit), s.visitSdV);
  assert.ok(d.before.rmsV > 3 * d.after.rmsV, `spread ${d.before.rmsV} → ${d.after.rmsV}`);
  assert.ok(d.after.rmsV < 1.5 * noise, `spread after ${d.after.rmsV} V, noise ${noise} V`);
  assert.deepEqual(d.notes, []);
});
