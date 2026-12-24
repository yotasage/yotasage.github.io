// BL758: the Bode margins of a family of runs, through the data core's job. The answers are worked out by hand on
// straight lines over whole decades (1, 10, 100, 1000 Hz), where a crossing half way between two samples lies at half a
// decade. On the old code the step from one run's end to the next one's start counted as a crossing, and the phase at a
// crossing was looked up in the whole record, which found some other run's.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SweepInfo } from '../waveforms/spiceSweep';
import type { BodeMarginsResult } from './bodeMargins';
import { arrayAxis, makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import { analysisJob } from './worker/analysis';
import { setSliceStep } from './worker/sliced';

const F = [1, 10, 100, 1000];
// Run 1: 0 dB at 10^1.5 Hz, where the phase is −135° (45° left); −180° at 10^2.5 Hz, where the gain is −20 dB.
// Run 2: 0 dB at 10^0.5 Hz, where the phase is −120° (60° left); −180° at 10^1.5 Hz, where the gain is −15 dB.
const GAIN = [[30, 10, -10, -30], [10, -10, -20, -30]];
const PHASE = [[-90, -120, -150, -210], [-100, -140, -220, -260]];

function trace(id: string, unit: string, runs: number[][], names: number[] = runs.map((_, k) => k + 1), f = F): ResolvedTrace {
  const sweep: SweepInfo = { params: ['r'], from: 'log', runs: runs.map((r, k) => ({ start: k * r.length, count: r.length, label: `r=${names[k]}`, values: [names[k]] })) };
  const cfg = { id, datasetId: 'd', channelId: id, label: id, unit, visible: true, yAxis: 'left', subplot: 0 } as unknown as TraceConfig;
  return makeTrace(cfg, arrayAxis(Float64Array.from(runs.flatMap(() => f))), Float64Array.from(runs.flat()), { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '', runs.length > 1 ? sweep : undefined);
}
function margins(gain: ResolvedTrace, phase: ResolvedTrace, runs?: number[]): BodeMarginsResult {
  const it = analysisJob({ key: { kind: 'bodeMargins', traceId: 'g', refTraceId: 'p', dataRev: 0, range: null, ...(runs ? { params: { sweep: { runs } } } : {}) }, trace: gain, ref: phase });
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value as BodeMarginsResult;
}
/** "run: margin at 10^decades" of the margin and the others. */
const said = (r: BodeMarginsResult) => {
  const one = (c: BodeMarginsResult['gm']) => (c ? `${(c.run ?? -1) + 1}: ${c.margin.toFixed(9)} at ${Math.log10(c.f).toFixed(9)}`.replace(/\.?0+(?= |$)/g, '') : 'none');
  return { gm: one(r.gm), pm: one(r.pm), gmOthers: r.gmOthers.map(one), pmOthers: r.pmOthers.map(one), n: [r.gmCount, r.pmCount] };
};

test('each run has its own margins; the smallest is the margin and names its run', () => {
  const want = { gm: '2: 15 at 1.5', pm: '1: 45 at 1.5', gmOthers: ['1: 20 at 2.5'], pmOthers: ['2: 60 at 0.5'], n: [2, 2] };
  for (const step of [1, 3, 1000]) {
    const was = setSliceStep(step);
    try {
      assert.deepEqual(said(margins(trace('g', 'dB', GAIN), trace('p', 'deg', PHASE))), want);
    } finally {
      setSliceStep(was);
    }
  }
  // The phase on frequencies of its own.
  assert.deepEqual(said(margins(trace('g', 'dB', GAIN), trace('p', 'deg', [[-90, -120, -150, -180, -210], [-100, -140, -220, -240, -260]], undefined, [1, 10, 100, 10 ** 2.5, 1000]))), want);
  // One run shown: the other one is not measured.
  assert.deepEqual(said(margins(trace('g', 'dB', GAIN), trace('p', 'deg', PHASE), [1])), { gm: '2: 15 at 1.5', pm: '2: 60 at 0.5', gmOthers: [], pmOthers: [], n: [1, 1] });
  assert.equal(margins(trace('g', 'dB', GAIN), trace('p', 'deg', PHASE), []).why, 'hidden');
});

test('a family beside a plain trace, and families of different runs', () => {
  // Run 1's phase with both gains: run 2's gain is 0 dB at 10^0.5 Hz, where that phase is −105° (75° left), and −25 dB
  // at 10^2.5 Hz, where it is −180°.
  assert.deepEqual(said(margins(trace('g', 'dB', GAIN), trace('p', 'deg', [PHASE[0]]))), { gm: '1: 20 at 2.5', pm: '1: 45 at 1.5', gmOthers: ['2: 25 at 2.5'], pmOthers: ['2: 75 at 0.5'], n: [2, 2] });
  assert.deepEqual(said(margins(trace('g', 'dB', [GAIN[1]]), trace('p', 'deg', PHASE))), { gm: '2: 15 at 1.5', pm: '2: 60 at 0.5', gmOthers: ['1: 25 at 2.5'], pmOthers: ['1: 75 at 0.5'], n: [2, 2] });
  const apart = margins(trace('g', 'dB', GAIN), trace('p', 'deg', PHASE, [1, 9]));
  assert.deepEqual([apart.why, apart.gm, apart.pm], ['apart', null, null]);
});
