// O2c (docs/plotter/notes-O2.md): the eye's measured unit interval, the half-period fold, the fit of a typed UI, the
// automatic UI's rules (never over a visitor's UI, again for another trace) and the saved field's validation.
import assert from 'node:assert/strict';
import test from 'node:test';
import { countEdges } from './edges';
import { eyeAlignOffset, eyeAutoUi, eyeUiNeedsMeasure, eyeUiState, eyeWithMeasured } from './eyeUi';
import { Checker } from './validate';
import { checkFigure } from './validateFigure';
import { createBaseFigure } from './presets';
import type { EyeConfig } from './types';

/** A 50 kHz square wave with 2 µs ramps, `periods` periods at 20 MS/s, duty `duty`. */
function square(periods: number, duty = 0.5, t0 = 3e-6) {
  const fs = 20e6;
  const p = 20e-6;
  const n = Math.round(periods * p * fs);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = t0 + i / fs;
    x[i] = t;
    const ph = (((t / p) % 1) + 1) % 1;
    const r = 0.1 * 0.5;
    let v: number;
    if (ph < r) v = ph / r;
    else if (ph < duty) v = 1;
    else if (ph < duty + r) v = 1 - (ph - duty) / r;
    else v = 0;
    y[i] = v + 0.01 * Math.sin(i * 1.7);
  }
  return { x, y };
}

const base = (): EyeConfig => ({ uiPeriod: 1e-10, triggerOffset: 0, uiSpan: 2, threshold: null });

test('eyeUiState: the measured period, the half-period fold of a clock and the fit of a UI', () => {
  const { x, y } = square(200);
  const edges = countEdges(x, y, { threshold: { kind: 'auto' } });
  const st = eyeUiState(edges, base());
  assert.ok(st.period !== null && Math.abs(st.period - 20e-6) < 20e-6 * 1e-3, `period ${st.period}`);
  assert.ok(st.full && Math.abs(st.full.uiPeriod - 20e-6) < 2e-8 && st.full.uiSpan === 2);
  assert.ok(st.half && Math.abs(st.half.uiPeriod - 10e-6) < 1e-8 && st.half.uiSpan === 1);
  assert.equal(st.halfFits, true, 'a 50 % clock fits the half-period fold');
  // The measured UI fits; one 1 % off smears the edges.
  const measured = eyeWithMeasured(base(), st, false, 'tr')!;
  assert.equal(measured.uiFrom, 'period');
  assert.equal(measured.uiTraceId, 'tr');
  assert.equal(eyeUiState(edges, measured).fit?.matches, true);
  const off = { ...measured, uiPeriod: measured.uiPeriod * 1.01, uiFrom: 'visitor' as const };
  assert.equal(eyeUiState(edges, off).fit?.matches, false, 'a UI 1 % off does not match over 200 periods');
  // Two whole periods per UI still fit.
  assert.equal(eyeUiState(edges, { ...measured, uiPeriod: 2 * measured.uiPeriod, triggerOffset: measured.triggerOffset }).fit?.matches, true);
  // Half: rising and falling edges at one phase.
  const half = eyeWithMeasured(base(), st, true, 'tr')!;
  const hs = eyeUiState(edges, half);
  assert.equal(hs.halfLike, true);
  assert.equal(hs.fit?.matches, true);
  // A 30 % duty cycle is not offered the half fold.
  const lop = square(200, 0.3);
  assert.equal(eyeUiState(countEdges(lop.x, lop.y, { threshold: { kind: 'auto' } }), base()).halfFits, false);
});

test('eyeAlignOffset puts the first rising edge at the phase asked for', () => {
  const { x, y } = square(50, 0.5, 7.3e-6);
  const edges = countEdges(x, y, { threshold: { kind: 'auto' } });
  const ui = 20e-6;
  const off = eyeAlignOffset(edges, ui, 2, 0.5)!;
  const phase = (((edges.risingTimes[0] - edges.firstTime! - off) % (2 * ui)) + 2 * ui) % (2 * ui);
  assert.ok(Math.abs(phase - 0.5 * ui) < 1e-12, `phase ${phase}`);
  assert.ok(off >= 0 && off < 2 * ui);
  assert.equal(eyeAlignOffset(edges, 0, 2, 0.5), null);
});

test('the automatic UI: set when never set, again for another trace, never over the visitor’s', () => {
  const { x, y } = square(100);
  const edges = countEdges(x, y, { threshold: { kind: 'auto' } });
  assert.equal(eyeUiNeedsMeasure(base(), null), false);
  const first = eyeAutoUi(base(), edges, 'a');
  assert.ok(first && first.uiFrom === 'period' && first.uiTraceId === 'a');
  assert.equal(eyeAutoUi(first, edges, 'a'), null, 'measured for this trace: nothing to do');
  const other = eyeAutoUi(first, edges, 'b');
  assert.ok(other && other.uiTraceId === 'b', 'another trace is measured again');
  const halfAgain = eyeAutoUi({ ...first, uiFrom: 'half' }, edges, 'b');
  assert.ok(halfAgain && halfAgain.uiFrom === 'half' && halfAgain.uiSpan === 1, 'the half fold is kept for the new trace');
  assert.equal(eyeAutoUi({ ...first, uiFrom: 'visitor' }, edges, 'b'), null, 'a visitor’s UI is never replaced');
  assert.equal(eyeAutoUi(base(), undefined, 'a'), null, 'nothing while the job runs');
  const flat = countEdges(Float64Array.from({ length: 100 }, (_, i) => i), new Float64Array(100), { threshold: { kind: 'auto' } });
  // O2d: no period: the trace is marked measured without a UI (bitTime.test.ts has the rest).
  const none = eyeAutoUi(base(), flat, 'a');
  assert.ok(none && none.uiFrom === undefined && none.uiTraceId === 'a' && none.uiPeriod === base().uiPeriod, 'no period: no UI');
});

test('figure.eye.uiFrom: kept, refused when not known, and older saves upgraded', () => {
  const d = createBaseFigure();
  const round = (eye: Record<string, unknown>) => {
    const c = new Checker();
    return { f: checkFigure(c, 'figure', { ...d, eye }), c };
  };
  const kept = round({ ...d.eye, uiPeriod: 2e-5, uiFrom: 'half', uiTraceId: 'tr_1' }).f.eye;
  assert.equal(kept.uiFrom, 'half');
  assert.equal(kept.uiTraceId, 'tr_1');
  assert.equal(JSON.stringify(round(JSON.parse(JSON.stringify(kept)) as Record<string, unknown>).f.eye), JSON.stringify(kept), 'a JSON round trip keeps it');
  const bad = round({ ...d.eye, uiPeriod: 2e-5, uiFrom: 'robot', uiTraceId: 42 });
  assert.equal(bad.f.eye.uiFrom, undefined, 'an unknown value is dropped');
  assert.ok(bad.f.eye.uiTraceId == null, 'a bad trace id is dropped');
  assert.ok(bad.c.count >= 1, 'and reported');
  assert.equal(round({ ...d.eye, uiPeriod: 2e-5 }).f.eye.uiFrom, 'visitor', 'an older save with its own UI counts as the visitor’s');
  assert.equal(round({ ...d.eye }).f.eye.uiFrom, undefined, 'an older save with the default UI is measured when opened');
  assert.equal(round({}).f.eye.uiFrom, undefined);
});
