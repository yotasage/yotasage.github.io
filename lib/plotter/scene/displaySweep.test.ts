// BL753: a family of runs on a logarithmic X axis. Two runs of 20 000 samples at X = 1, 2, 3, … are more than two
// samples per pixel, so they are drawn as a lowest and a highest value per pixel column. With columns equal in X the
// samples at X = 1 … 23 share the first one, though they cover 1.37 of the axis's 4.3 decades: two peaks there became
// one stroke in the middle. Where each value belongs is worked out by hand: at log10(X) / log10(20 000) of the lane.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../../waveforms/spiceSweep';
import { IDENTITY_TRANSFORM } from '../data/draw';
import { detectTimeAxis } from '../data/timeAxis';
import { renderFixtures } from '../render/renderFixtures';
import { envelopeSl } from '../sweep';
import { rememberEnvelope } from '../sweepCache';
import { makeTrace } from '../traceData';
import type { FigureConfig, ResolvedTrace, TraceConfig } from '../types';
import { exportDisplayList, exportFigure } from './export';
import { type DLPath, walkItems } from './list';

const FX = renderFixtures()[0];
const N = 20_000;
const FIG: FigureConfig = {
  ...FX.figure, mode: 'line', xScale: 'log', subplotMode: 'single', subplotConfigs: {}, title: '', xLim: [1, N], yLeftLim: [0, 10], refLines: [], spans: [], markers: [], annotations: [],
};

/** Runs over X = 1 … N: run k is k + 1 everywhere, but 5 + k at X = 3 and at X = 10. */
function family(envelope: boolean): ResolvedTrace {
  const x = new Float64Array(2 * N);
  const y = new Float64Array(2 * N);
  const runs: SweepInfo['runs'] = [];
  for (let k = 0; k < 2; k++) {
    runs.push({ start: k * N, count: N, label: `r=${k + 1}`, values: [k + 1] });
    for (let i = 0; i < N; i++) {
      x[k * N + i] = i + 1;
      y[k * N + i] = i === 2 || i === 9 ? 5 + k : k + 1;
    }
  }
  const config = { id: 'f', datasetId: 'd', channelId: 'c', label: 'f', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, sweepView: { envelope } } as TraceConfig;
  const tr = makeTrace(config, detectTimeAxis(x), y, IDENTITY_TRANSFORM, 'analog', undefined, 'f', { params: ['r'], runs, from: 'log' });
  if (envelope) {
    const g = envelopeSl(tr.x, tr.y, runs, null);
    let s = g.next();
    while (!s.done) s = g.next();
    rememberEnvelope(tr, null, s.value);
  }
  return tr;
}

function drawn(tr: ResolvedTrace) {
  const { scene } = exportFigure([tr], FIG, FX.cursors, 960, false, false);
  const { list } = exportDisplayList([tr], FIG, FX.cursors, 960, false, false);
  const s = scene.subplots[0];
  const paths = [...walkItems(list.items)].filter((i): i is DLPath => i.k === 'path');
  const X = (v: number) => s.x + (Math.log10(v) / Math.log10(N)) * s.width;
  const Y = (v: number) => s.y + (1 - v / 10) * s.height;
  return { paths, X, Y, width: s.width };
}
/** The points of `p` within half a pixel of X = `v`'s place: their heights. */
const heightsAt = (p: DLPath, px: number) => {
  const out: number[] = [];
  for (let i = 0; i < p.xy.length; i += 2) if (Math.abs(p.xy[i] - px) <= 0.75) out.push(p.xy[i + 1]);
  return out;
};

test('long runs on a log X axis keep the peaks of the left decades where they are', () => {
  const { paths, X, Y } = drawn(family(false));
  const lines = paths.filter((p) => p.stroke && !p.segments && p.xy.length > 1000);
  assert.equal(lines.length, 2);
  lines.forEach((p, k) => {
    const near = (v: number, y: number) => assert.ok(heightsAt(p, X(v)).some((h) => Math.abs(h - Y(y)) < 1e-6), `run ${k + 1} at X = ${v}: ${heightsAt(p, X(v)).join(' ')} for ${Y(y)}`);
    near(3, 5 + k);
    near(10, 5 + k);
    // Between and beside the peaks the run's own level, not a stroke over all of them.
    for (const v of [1, 2, 4, 5, 9, 11, 20, 1000, 15_000]) {
      near(v, k + 1);
      assert.ok(heightsAt(p, X(v)).every((h) => Math.abs(h - Y(k + 1)) < 1e-6), `run ${k + 1} is level at X = ${v}`);
    }
    // At most two points per column, the peaks included.
    assert.ok(p.xy.length / 2 <= 2 * 960 + 2);
  });
});

test('the envelope band on a log X axis is as wide at each X as the runs are apart there', () => {
  const { paths, X, Y } = drawn(family(true));
  const bands = paths.filter((p) => p.close && p.fill);
  assert.equal(bands.length, 1);
  const ends = (v: number) => {
    const h = heightsAt(bands[0], X(v));
    return [Math.max(...h), Math.min(...h)];
  };
  for (const v of [2, 3, 5, 10, 12, 1000]) {
    const [lo, hi] = v === 3 || v === 10 ? [5, 6] : [1, 2];
    const got = ends(v);
    assert.ok(Math.abs(got[0] - Y(lo)) < 1e-6 && Math.abs(got[1] - Y(hi)) < 1e-6, `at X = ${v}: ${got} for ${[Y(lo), Y(hi)]}`);
  }
});
