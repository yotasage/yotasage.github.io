// lib/dsp/windows.ts against stored scipy values (scripts/harness/fft/ref/windows.json: scipy.signal.get_window(...,
// fftbins=True)), and the shared limits and Welch layout.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { fftPlan, isSmooth } from './fft';
import { CZT_POINTS, KAISER_BETA, WELCH_OVERLAP, WELCH_SEGMENTS, clampTo } from './limits';
import { welchLayout } from './welch';
import { DEFAULT_WINDOW_PARAMS, besselI0, generateWindow, type WindowKind, type WindowParams } from './windows';

const SCIPY: { kind: WindowKind; params: Partial<WindowParams>; w: number[] }[] = [
  { kind: 'chebyshev', params: { chebyshevDb: 100 }, w: [0.03638368090334488, 0.225355076045345, 0.6241595403271377, 1, 1, 0.6241595403271377, 0.225355076045345] },
  { kind: 'chebyshev', params: { chebyshevDb: 100 }, w: [0.021827407475212304, 0.14450562749217472, 0.44346858840240594, 0.820771062658583, 1, 0.820771062658583, 0.44346858840240594, 0.14450562749217472] },
  { kind: 'chebyshev', params: { chebyshevDb: 60 }, w: [0.0684755541639967, 0.3032191616552018, 0.6868466207739323, 1, 1, 0.6868466207739323, 0.3032191616552018] },
  { kind: 'kaiser', params: { kaiserBeta: 14 }, w: [0.000007726866835270368, 0.017964073497790785, 0.2727720681863426, 0.8708037315729595, 0.8708037315729595, 0.2727720681863426, 0.017964073497790785] },
  { kind: 'kaiser', params: { kaiserBeta: 30 }, w: [1.279308481039694e-12, 0.000047824764029482694, 0.01931934746744542, 0.3920567295974798, 1, 0.3920567295974798, 0.01931934746744542, 0.000047824764029482694] },
];

describe('lib/dsp/windows: equal to scipy', () => {
  for (const ref of SCIPY) {
    it(`${ref.kind} ${JSON.stringify(ref.params)} N=${ref.w.length}`, () => {
      const w = generateWindow(ref.kind, ref.w.length, { ...DEFAULT_WINDOW_PARAMS, ...ref.params });
      ref.w.forEach((v, i) => assert.ok(Math.abs(w[i] - v) <= 1e-12, `w[${i}] ${w[i]} vs ${v}`));
    });
  }

  it('I0 by its series to double precision', () => {
    // I0(1), I0(10), I0(30) (Abramowitz and Stegun table 9.8, DLMF).
    for (const [x, v] of [[1, 1.2660658777520082], [10, 2815.716628466254], [30, 781672297823.9775]]) {
      assert.ok(Math.abs(besselI0(x) / v - 1) < 5e-15, `I0(${x}) ${besselI0(x)}`);
    }
  });

  it('a window is kept: the same parameters give the same array', () => {
    const a = generateWindow('kaiser', 1000, { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 9 });
    assert.equal(generateWindow('kaiser', 1000, { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 9, tukeyAlpha: 0.1 }), a);
    assert.notEqual(generateWindow('kaiser', 1000, { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 10 }), a);
  });

  it('parameters past the limits are clamped to them', () => {
    const over = generateWindow('kaiser', 64, { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 99 });
    const max = generateWindow('kaiser', 64, { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: KAISER_BETA.max });
    assert.deepEqual(Array.from(over), Array.from(max));
  });
});

describe('lib/dsp/limits and welch', () => {
  it('clampTo', () => {
    assert.equal(clampTo(NaN, CZT_POINTS), CZT_POINTS.min);
    assert.equal(clampTo(1e9, CZT_POINTS), CZT_POINTS.max);
    assert.equal(clampTo(100, CZT_POINTS), 100);
  });

  it('Welch segments are smooth (no Bluestein) and exactly as many as asked', () => {
    for (const n of [50_000, 65_537, 100_003, 1_000_000, 4_000_000]) {
      for (const segs of [1, 2, 4, 7, 8, 33, 64, 128]) {
        for (const ov of [0, 0.25, 0.5, 0.75, 0.9]) {
          const L = welchLayout(n, segs, ov);
          assert.ok(isSmooth(L.segLen), `n=${n} segs=${segs} ov=${ov}: L=${L.segLen}`);
          assert.equal(fftPlan(L.segLen % 2 === 0 ? L.segLen / 2 : L.segLen).kind, 'smooth');
          assert.equal(L.count, segs, `n=${n} segs=${segs} ov=${ov}`);
          assert.ok(L.segLen + (L.count - 1) * L.hop <= n);
        }
      }
    }
    const L = welchLayout(50_000, 4, 0.5);
    assert.deepEqual(L, { segLen: 20_000, hop: 10_000, count: 4 });
    assert.equal(welchLayout(1e6, 999, 0.99).count, WELCH_SEGMENTS.max);
    assert.equal(welchLayout(1e6, 2, 0.99).hop, Math.round(welchLayout(1e6, 2, 0.99).segLen * (1 - WELCH_OVERLAP.max)));
  });
});
