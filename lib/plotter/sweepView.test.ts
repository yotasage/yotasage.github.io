// N2b: a family of runs as shown (sweepView.ts), each run drawn on its own (traceData.ts `traceRunSeries`,
// scene/displaySweep.ts) and the envelope band from the core's cache (sweepCache.ts). docs/plotter/notes-N2b.md.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import { detectTimeAxis } from './data/timeAxis';
import { canvasFigure } from './render/base';
import { createRecordingContext } from './render/recording';
import { renderFixtures } from './render/renderFixtures';
import { type DLPath, toDisplayList, walkItems } from './scene/display';
import { envelopeSl } from './sweep';
import { envelopeOf, rememberEnvelope } from './sweepCache';
import { RUN_KEY, colorByOf, colourScale, rampPositions, runColours, shownRuns, sweepJobParams, sweepViewOf, withRunShown, withShown } from './sweepView';
import { IDENTITY_TRANSFORM } from './data/draw';
import { makeTrace, traceRunSeries, traceSeries } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import type { Sl } from './worker/sliced';

function runSliced<T>(g: Sl<T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

(globalThis as Record<string, unknown>).ImageData ??= class {};

/** Four runs of 50 samples over X 0…1 (uneven), run k at the constant level k + 1 plus a small ramp. */
function family(view?: TraceConfig['sweepView']): ResolvedTrace {
  const R = [1000, 2000, 4700, 10000];
  const per = 50;
  const x = new Float64Array(R.length * per);
  const y = new Float64Array(R.length * per);
  const runs: SweepInfo['runs'] = [];
  R.forEach((r, k) => {
    for (let i = 0; i < per; i++) {
      x[k * per + i] = Math.pow(i / (per - 1), 1 + k * 0.1);
      y[k * per + i] = k + 1 + 0.002 * i;
    }
    runs.push({ start: k * per, count: per, label: `r=${r}`, values: [r] });
  });
  const sweep: SweepInfo = { params: ['r'], runs, from: 'log' };
  const cfg: TraceConfig = {
    id: 'fam', datasetId: 'ds', channelId: 'ch', label: 'V(out)', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2,
    lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...(view ? { sweepView: view } : {}),
  };
  return makeTrace(cfg, detectTimeAxis(x), y, IDENTITY_TRANSFORM, 'analog', undefined, 'fam', sweep);
}

test('defaults, colouring and the stored view read back', () => {
  const tr = family();
  const sw = tr.sweep!;
  assert.equal(colorByOf(sw, undefined), 'r');
  assert.equal(colorByOf(sw, { colorBy: 'nope' }), 'r', 'an unknown parameter falls back to the default');
  assert.equal(colorByOf(sw, { colorBy: '' }), '');
  assert.equal(runColours(sw, { colorBy: '' }, false), null, 'the trace colour: no ramp');
  assert.deepEqual(shownRuns(sw, undefined), [0, 1, 2, 3]);
  assert.deepEqual(sweepJobParams(sw, undefined), {});
  const v1 = withRunShown(undefined, 2, false);
  assert.deepEqual(shownRuns(sw, v1), [0, 1, 3]);
  assert.deepEqual(sweepJobParams(sw, v1), { sweep: { runs: [0, 1, 3] } });
  assert.equal(withRunShown(v1, 2, true).hidden, undefined, 'shown again: no hidden list left');
  assert.deepEqual(withShown(sw, undefined, [1]).hidden, [0, 2, 3]);
  // 1k…10k spans a decade: log positions; 1, 2, 3, 4 do not.
  const lg = rampPositions([1000, 2000, 4700, 10000]);
  assert.ok(lg.log);
  assert.ok(Math.abs(lg.u[1] - Math.log(2) / Math.log(10)) < 1e-12);
  const ln = rampPositions([1, 2, 3, 4]);
  assert.ok(!ln.log);
  assert.deepEqual(ln.u, [0, 1 / 3, 2 / 3, 1]);
  const cols = runColours(sw, undefined, false)!;
  assert.equal(new Set(cols).size, 4, 'four distinct colours');
  const sc = colourScale(sw, undefined, true)!;
  assert.equal(sc.title, 'r');
  assert.deepEqual(sc.rows.map((r) => r.label), ['1k', '2k', '4.7k', '10k']);
  assert.equal(colourScale(sw, { colorBy: RUN_KEY }, true)!.title, 'run');
  assert.deepEqual(sweepViewOf({ hidden: [3, 1, 1, -1, 2.5, 'x'], colorBy: 'r', envelope: true, extra: 1 }), { hidden: [1, 3], colorBy: 'r', envelope: true });
  assert.equal(sweepViewOf('x'), undefined);
  assert.deepEqual(sweepViewOf({ hidden: 'all' }), {});
});

test('each run is drawn on its own: no path of the scene joins two runs, hidden runs are left out', () => {
  const fx = renderFixtures()[0];
  const sceneOf = (tr: ResolvedTrace) =>
    canvasFigure(createRecordingContext([], undefined, 1), [tr], { ...fx.figure, mode: 'line', subplotMode: 'single', xLim: [0, 1], yLeftLim: [0, 5], subplotConfigs: {} }, 900, 500, { cursors: fx.cursors });
  const paths = (tr: ResolvedTrace) => [...walkItems(toDisplayList(sceneOf(tr)).items)].filter((i): i is DLPath => i.k === 'path' && !!i.stroke && i.xy.length >= 8);
  const tr = family();
  // The whole record drawn as one line goes back from X = 1 to X = 0 at each run start.
  const whole = traceSeries(tr, 0, 1, 900);
  let back = 0;
  for (let i = 1; i < whole.xs.length; i++) if (whole.xs[i] < whole.xs[i - 1]) back++;
  assert.ok(back >= 3, 'the record goes back at the run starts');
  for (let k = 0; k < 4; k++) {
    const r = traceRunSeries(tr, k, 0, 1, 900);
    assert.equal(r.xs.length, 50);
    for (let i = 1; i < r.xs.length; i++) assert.ok(r.xs[i] >= r.xs[i - 1], `run ${k} rises in X`);
    for (const v of r.ys) assert.ok(v >= k + 1 && v < k + 2, `run ${k} holds only its own samples`);
  }
  const runPaths = paths(tr).filter((p) => p.xy.length === 100);
  assert.equal(runPaths.length, 4, 'one path per run');
  for (const p of runPaths) {
    let xMin = Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < p.xy.length; i += 2) {
      if (i >= 2) assert.ok(p.xy[i] >= p.xy[i - 2] - 1e-9, 'X never goes back within a path');
      xMin = Math.min(xMin, p.xy[i]);
      yMin = Math.min(yMin, p.xy[i + 1]);
      yMax = Math.max(yMax, p.xy[i + 1]);
    }
    assert.ok(yMax - yMin < 20, 'a path stays at its run level (one run per path)');
  }
  assert.equal(new Set(runPaths.map((p) => p.stroke!.color)).size, 4, 'each run its own colour');
  const hidden = paths(family({ hidden: [0, 2] })).filter((p) => p.xy.length === 100);
  assert.equal(hidden.length, 2, 'hidden runs are not drawn');
  const plain = paths(family({ colorBy: '' })).filter((p) => p.xy.length === 100);
  assert.deepEqual([...new Set(plain.map((p) => p.stroke!.color))], ['#d55e00'], 'the trace colour when asked');
});

test('the envelope band is drawn from the kept envelope, only once it is there', () => {
  const fx = renderFixtures()[0];
  const tr = family({ envelope: true });
  const fills = () =>
    [...walkItems(toDisplayList(canvasFigure(createRecordingContext([], undefined, 1), [tr], { ...fx.figure, mode: 'line', subplotMode: 'single', xLim: [0, 1], yLeftLim: [0, 5], subplotConfigs: {} }, 900, 500, { cursors: fx.cursors })).items)].filter(
      (i): i is DLPath => i.k === 'path' && !!i.close && !!i.fill
    );
  assert.equal(fills().length, 0, 'no band before the job');
  const env = runSliced(envelopeSl(tr.x, tr.y, tr.sweep!.runs, null));
  rememberEnvelope(tr, null, env);
  assert.equal(envelopeOf(tr, null), env);
  assert.equal(envelopeOf(tr, [0, 1]), null, 'another run choice is another envelope');
  const band = fills();
  assert.equal(band.length, 1);
  // The band's top and bottom span the lowest and highest run at every column.
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 1; i < band[0].xy.length; i += 2) {
    top = Math.min(top, band[0].xy[i]);
    bottom = Math.max(bottom, band[0].xy[i]);
  }
  assert.ok(bottom - top > 200, `the band spans the runs (${bottom - top} px)`);
});
