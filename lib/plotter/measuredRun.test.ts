// BL765: what reads a trace as one record reads one run of a family (measuredRun.ts). Three runs of 1000 samples 1 ms
// apart (0 to 999 ms, 1 kS/s): a square wave, a sine and a line of 10, 20 and 40 Hz and 1, 2 and 3 V in runs 0, 1 and 2.
// The answers are by hand for that; the old code read all 3000 samples as one record and said 40 Hz and 98 % duty cycle for
// the square wave, 43.6 kS/s for the sine, 3.495 V·s for the line. Every reading of a run is also compared with that run alone.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { HarmonicTable } from './harmonics';
import { computePlotLayout } from './layout';
import { cursorRowsOf } from './linkedCursors';
import { measuredTrace } from './measuredRun';
import { generateMatplotlibCode } from './exportCode';
import { renderFixtures } from './render/renderFixtures';
import { sendRunOf } from './sendRuns';
import { measuredLabel, measuredRun, sweepViewOf, type SweepView } from './sweepView';
import { arrayAxis, makeTrace } from './traceData';
import type { FigureConfig, ResolvedTrace, StatsResult, TraceConfig, WaveformMeasurements } from './types';
import { analysisJob } from './worker/analysis';
import { checkRequest } from './worker/checkRequest';
import { PROTOCOL_VERSION, type AnalysisKey } from './worker/protocol';
import { resolveCursorSample } from './worker/queries';
import { slicedDigitalDataset } from './worker/studioJobs';

const N = 1000;
const W = 800;
const H = 500;
const F = [10, 20, 40];
const SWEEP: SweepInfo = { params: ['r'], from: 'log', runs: [1, 2, 4].map((v, k) => ({ start: k * N, count: N, label: `r=${v}k`, values: [v * 1000] })) };
type Wave = (k: number, t: number) => number;
const sine: Wave = (k, t) => (k + 1) * Math.sin(2 * Math.PI * F[k] * t + 0.3);
const square: Wave = (k, t) => ((t * F[k] + 0.13) % 1 < 0.5 ? k + 1 : 0);
const late: Wave = (k, t) => square(k, t + 1 - 0.004 * (k + 1));
const line: Wave = (k, t) => (k + 1) * (1 + t);

const FX = renderFixtures()[0];
const cfg = (id: string, sweepView?: SweepView): TraceConfig => ({ id, datasetId: 'd', channelId: id, label: 'V(out)', unit: 'V', visible: true, color: '#d55e00', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0, ...(sweepView ? { sweepView } : {}) }) as TraceConfig;
function trace(f: Wave, runs: number[], view?: SweepView, id = 'a'): ResolvedTrace {
  const x = Float64Array.from(runs.flatMap(() => Array.from({ length: N }, (_, i) => i / 1000)));
  const y = Float64Array.from(runs.flatMap((k) => Array.from({ length: N }, (_, i) => f(k, i / 1000))));
  return makeTrace(cfg(id, view), arrayAxis(x), y, { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '', runs.length > 1 ? SWEEP : undefined);
}
const family = (f: Wave, view?: SweepView, id = 'a') => trace(f, [0, 1, 2], view, id);
function job<T>(kind: AnalysisKey['kind'], tr: ResolvedTrace, params?: AnalysisKey['params'], ref?: ResolvedTrace, range: AnalysisKey['range'] = null): T {
  const g = analysisJob({ key: { kind, traceId: 'a', dataRev: 0, range, params }, trace: tr, ref });
  for (;;) {
    const r = g.next();
    if (r.done) return r.value as T;
  }
}
const near = (a: number | null | undefined, b: number, tol: number, what: string) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a} for ${b}`);

test('the run measured: the one chosen while it is shown, else the first shown; Send to FFT takes the same', () => {
  assert.equal(measuredRun(SWEEP, undefined), 0);
  assert.equal(measuredRun(SWEEP, { run: 2 }), 2);
  assert.equal(measuredRun(SWEEP, { run: 2, hidden: [0, 2] }), 1);
  assert.equal(measuredRun(SWEEP, { run: 7 }), 0);
  assert.equal(measuredRun(SWEEP, { hidden: [0, 1, 2] }), 0);
  assert.equal(sendRunOf(SWEEP, { run: 2 }), 2);
  assert.equal(sendRunOf(SWEEP, { run: 2 }, 1), 1);
  assert.equal(measuredLabel(family(sine, { run: 1 })), 'V(out) (r=2k)');
  assert.equal(measuredLabel(trace(sine, [0])), 'V(out)');
  assert.deepEqual(sweepViewOf({ run: 2 }), { run: 2 });
  assert.deepEqual(sweepViewOf({ run: -1 }), {});
  assert.deepEqual(sweepViewOf({ run: 1.5 }), {});
});

test('by hand: frequency and duty cycle, delay, rate, harmonics, edge and peak jumps of a run', () => {
  const m = job<WaveformMeasurements>('measurements', family(square));
  near(m.frequency, 10, 1e-6, 'run 0 frequency');
  near(m.dutyCyclePct, 50, 1e-6, 'run 0 duty cycle');
  near(job<WaveformMeasurements>('measurements', family(square, { run: 2 })).frequency, 40, 1e-3, 'run 2 frequency');
  // Hidden runs are not measured: with run 0 hidden, run 1 at 20 Hz.
  near(job<WaveformMeasurements>('measurements', family(square, { hidden: [0] })).frequency, 20, 1e-6, 'the first shown run');
  // Run k is late by 4 (k + 1) ms; the reference, a family of the same runs, is read in the same run.
  near(job<{ tpdRise: number }>('delay', family(late), undefined, family(square, undefined, 'b')).tpdRise, 0.004, 1e-9, 'run 0 delay');
  near(job<{ tpdRise: number }>('delay', family(late, { run: 2 }), undefined, family(square, undefined, 'b')).tpdRise, 0.012, 1e-9, 'run 2 delay');
  const t = job<{ n: number; step: number; minStep: number; maxStep: number }>('timing', family(line));
  assert.equal(t.n, N);
  near(t.step, 0.001, 1e-12, 'step');
  near(t.minStep, 0.001, 1e-12, 'smallest step');
  for (const [k, f] of F.entries()) {
    const h = job<HarmonicTable>('harmonics', family(sine, { run: k }), { harmonics: {} });
    near(h.fs, 1000, 1e-6, `run ${k} rate`);
    near(h.fundamental.freq, f, 1e-3 * f, `run ${k} fundamental`);
    near(h.fundamental.amplitude, k + 1, 0.01 * (k + 1), `run ${k} amplitude`);
  }
  // The square wave rises where 10 t + 0.13 is whole: after 0.5 s at 0.587 s, between two samples.
  near(job<{ x: number }>('edge', family(square), { at: { x: 0.5, edge: 'rising' } }).x, 0.587, 0.001, 'edge');
  // The sine's peaks: run 0 at 20.2 ms and every 100 ms, run 2 at 5.06 ms and every 25 ms. A marker at 2.5 V stands on run 2.
  near(job<{ x: number }>('extremum', family(sine), { at: { x: 0.5, dir: 'right', extremum: 'peak' } }).x, 0.52, 1e-9, 'peak of run 0');
  near(job<{ x: number }>('extremum', family(sine), { at: { x: 0.48, y: sine(2, 0.48), dir: 'right', extremum: 'peak' } }).x, 0.48, 0.0251, 'peak of the marker’s run');
  near(job<{ y: number }>('extremum', family(sine), { at: { x: 0.48, y: sine(2, 0.48), dir: 'right', extremum: 'peak' } }).y, 3, 0.02, 'its height');
});

test('statistics: the run’s own integral, mean and RMS, and beside them the extremes and count of every shown run', () => {
  const s = job<StatsResult>('stats', family(line));
  // ∫ (1 + t) from 0 to 0.999 = 0.999 + 0.999² / 2; the mean of 1 … 1.999.
  near(s.integral, 0.999 + 0.999 ** 2 / 2, 1e-9, 'integral');
  near(s.mean, 1.4995, 1e-9, 'mean');
  assert.equal(s.count, N);
  assert.deepEqual([s.family?.runs, s.family?.count, s.family?.min], [3, 3 * N, 1]);
  near(s.family?.max, 5.997, 1e-12, 'highest of all runs');
  const h = job<StatsResult>('stats', family(line, { hidden: [0], run: 2 }), undefined, undefined, [0.25, 0.75]);
  assert.deepEqual([h.count, h.family?.runs, h.family?.count], [501, 2, 1002]);
  near(h.family?.min, 2.5, 1e-12, 'lowest of the shown runs in the range');
  near(h.min, 3.75, 1e-12, 'lowest of the run');
  // Pin peaks: over the shown runs.
  const p = job<{ minVal: number; maxVal: number; maxX: number }>('peaks', family(line, { hidden: [2] }));
  near(p.maxVal, 3.998, 1e-12, 'peak of the shown runs');
  assert.equal(p.minVal, 1);
});

test('cursors A and B and the linked rows read the measured run', () => {
  const tr = family(line);
  const rows = cursorRowsOf([tr], 0.25, 0.75);
  assert.deepEqual([rows[0].ya, rows[0].yb, rows[0].slope], [1.25, 1.75, 1]);
  assert.equal(resolveCursorSample(0.75, null, 'selected', tr, [tr]).y, 1.75);
  const two = family(line, { run: 2 });
  assert.equal(resolveCursorSample(0.25, 'a', 'closest', two, [two]).y, 3.75);
  assert.equal(resolveCursorSample(0.25, 'a', 'closest', two, [two]).trace, two);
});

test('every reading of a run is what that run gives opened alone, and a record without runs is read as before', () => {
  const eye = { ...FX.figure.eye, uiPeriod: 0.1, uiSpan: 1, triggerOffset: 0 };
  const cases: [AnalysisKey['kind'], Wave, AnalysisKey['params'], boolean][] = [
    ['measurements', square, undefined, false],
    ['delay', late, undefined, true],
    ['timing', line, undefined, false],
    ['eye', square, { eye }, false],
    ['fit', line, { regression: { ...FX.figure.regression, model: 'poly', degree: 1 } }, false],
    ['matrixRow', square, undefined, false],
    ['edges', square, { edges: { threshold: { kind: 'auto' } } }, false],
    ['harmonics', sine, { harmonics: {} }, false],
    ['spectrogram', sine, { spectrogram: { segment: 128 } }, false],
    ['riseNote', square, undefined, false],
    ['alignEdge', late, { align: { edge: 'rising', threshold: { kind: 'auto' } } }, true],
    ['alignXcorr', late, {}, true],
  ];
  for (const [kind, f, params, withRef] of cases) {
    for (const k of [0, 1, 2]) {
      const got = job(kind, family(f, { run: k }), params, withRef ? family(square, undefined, 'b') : undefined);
      const alone = job(kind, trace(f, [k]), params, withRef ? trace(square, [k], undefined, 'b') : undefined);
      assert.ok(alone, `${kind}: an answer`);
      assert.deepEqual(got, alone, `${kind}, run ${k}`);
    }
  }
  const plain = trace(line, [0]);
  assert.equal(measuredTrace(plain), plain);
  assert.equal('family' in job<StatsResult>('stats', plain), false);
  // Over all runs, as before: the Y range.
  near(job<{ max: number }>('rangeY', family(line)).max, 5.997, 1e-12, 'Y range');
  near(job<{ max: number }>('yFit', family(line), undefined, undefined, [0, 0.5]).max, 4.5, 1e-12, 'Y range of a window, run 2 at 0.5 s');
});

test('the FFT inset, the eye, the spectrogram and the fit in the figure are the measured run’s, and the script reads that run', () => {
  const base: FigureConfig = { ...FX.figure, subplotMode: 'single', subplotConfigs: {}, title: '', xLim: null as unknown as FigureConfig['xLim'], refLines: [], spans: [], markers: [], annotations: [] };
  const inset = (tr: ResolvedTrace) => computePlotLayout([tr], { ...base, mode: 'line', miniFft: { enabled: true, window: 'full' } }, W, H).cachedMiniFft!;
  for (const k of [0, 2]) {
    // The family's rate was 2049 S/s for 1000 S/s.
    near(inset(family(sine, { run: k })).peakFreqHz, inset(trace(sine, [k])).peakFreqHz, 0, `inset, run ${k}`);
    near(inset(family(sine, { run: k })).sampleRateHz, inset(trace(sine, [k])).sampleRateHz, 0, `inset rate, run ${k}`);
  }
  const fit = generateMatplotlibCode([family(line, { run: 1 })], { ...base, mode: 'line', regression: { ...base.regression, enabled: true, model: 'poly', degree: 1, traceId: 'a' } });
  const alone = generateMatplotlibCode([trace(line, [1])], { ...base, mode: 'line', regression: { ...base.regression, enabled: true, model: 'poly', degree: 1, traceId: 'a' } });
  const eq = /fit_equation = .*/.exec(alone)?.[0];
  assert.ok(eq?.includes('2'), String(eq));
  assert.equal(/fit_equation = .*/.exec(fit)?.[0], eq);
  const eyeFig: FigureConfig = { ...base, mode: 'eye', eye: { ...base.eye, uiPeriod: 0.1, uiSpan: 1, triggerOffset: 0, traceId: 'a' } };
  const le = computePlotLayout([family(square, { run: 1 })], eyeFig, W, H);
  assert.deepEqual(le.cachedEye?.metrics, computePlotLayout([trace(square, [1])], eyeFig, W, H).cachedEye?.metrics);
  assert.equal(le.subplots[0].traces[0].config.label, 'V(out) (r=2k)');
  const specFig: FigureConfig = { ...base, mode: 'spectrogram' };
  const sp = computePlotLayout([family(sine, { run: 2 })], specFig, W, H);
  assert.equal(sp.subplots[0].yLeft.max, 500);
  const py = generateMatplotlibCode([family(square, { run: 1 })], eyeFig);
  assert.match(py, /y_run = x, x\[1000:2000\], \w+\[1000:2000\]/);
  assert.match(py, /^x = x_all$/m);
});

test('a digital slice of a family is one run’s, and the marker’s Y passes the core’s check', () => {
  const d = slicedDigitalDataset(family(square, { run: 1 }), { datasetId: 'x', channelId: 'y' });
  assert.equal(d.channels[0].values.length, N);
  assert.match(d.name, /r=2k/);
  const ask = (y: unknown) => checkRequest({ v: PROTOCOL_VERSION, type: 'analyse', job: 1, key: { kind: 'extremum', traceId: 'a', dataRev: 0, range: null, params: { at: { x: 1, y, dir: 'left', extremum: 'peak' } } } }) as { ok: boolean; msg?: { key: AnalysisKey } };
  assert.equal(ask(2).msg?.key.params?.at?.y, 2);
  assert.notEqual(JSON.stringify(ask('2')), JSON.stringify(ask(2)));
});
