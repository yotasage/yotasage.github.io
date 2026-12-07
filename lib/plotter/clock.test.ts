// O4a: clock time across datasets (lib/plotter/clock.ts and its use in defaults.ts and layout.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WaveformDataset } from '../waveforms/types';
import { axisTimes } from './data/timeAxis';
import { fromWaveformDataset } from './data/dataset';
import { shellOf } from './data/shell';
import { ingestWithDefaults } from './defaults';
import { computePlotLayout } from './layout';
import { createBaseFigure, PLOTTER_PRESETS } from './presets';
import { Checker } from './validate';
import { checkFigure } from './validateFigure';
import type { FigureConfig, ResolvedTrace, TraceConfig } from './types';
import {
  clockAxisOf,
  clockOrigin,
  clockState,
  formatClockTime,
  formatXValue,
  withClockAlign,
  withClockShown,
  withoutClockIfUndated,
} from './clock';
import { parseClockTime } from './clockParse';

// A0 and B0 as the owner's HMC8012 logs (local time): A0 12-05 14:59:32.997, B0 12-05 23:18:38.997, one row a second.
const A0 = new Date(2026, 11, 5, 14, 59, 32, 997).getTime() / 1000;
const B0 = new Date(2026, 11, 5, 23, 18, 38, 997).getTime() / 1000;
const MIDNIGHT = new Date(2026, 11, 6, 0, 0, 0, 997).getTime() / 1000;

function dataset(id: string, n: number, origin?: number): WaveformDataset {
  return {
    id,
    name: `${id}.csv`,
    runLabel: id,
    format: 'csv',
    x: Float64Array.from({ length: n }, (_, i) => i),
    xName: 'Time',
    xUnit: 's',
    channels: [{ id: `${id}v`, name: 'DCV', unit: 'V', kind: 'analog', values: new Float64Array(n) }],
    warnings: [],
    ...(origin !== undefined ? { timeOrigin: origin } : {}),
  };
}
const shell = (d: WaveformDataset) => shellOf(fromWaveformDataset(d));
const open = (sets: WaveformDataset[], prev = { datasets: [] as ReturnType<typeof shell>[], traces: [] as TraceConfig[], figure: createBaseFigure() as FigureConfig }, replace = true) =>
  ingestWithDefaults({ existingDatasets: prev.datasets, existingTraces: prev.traces, incoming: sets.map(shell), figure: prev.figure, replace, palette: ['#111', '#222'] });
const offsetOf = (r: { traces: TraceConfig[] }, ds: string) => r.traces.find((t) => t.datasetId === ds)?.xOffset ?? 0;

test('O4a ingest: the earliest origin, A0 and B0 aligned on a clock axis, whichever opens first', () => {
  for (const order of [['a0', 'b0'], ['b0', 'a0']]) {
    const sets = order.map((id) => dataset(id, 60, id === 'a0' ? A0 : B0));
    const r = open(sets);
    assert.equal(r.figure.xTimeOrigin, A0);
    assert.equal(clockAxisOf(r.figure), 'clock');
    assert.equal(r.figure.xClockAlign, true);
    assert.equal(offsetOf(r, 'a0'), 0);
    assert.equal(offsetOf(r, 'b0'), B0 - A0);
    // A sample at 2026-12-06 00:00:00.997 in each log lands on the same X (within 1 ms).
    const xA = MIDNIGHT - A0 - 0 + offsetOf(r, 'a0');
    const xB = MIDNIGHT - B0 + offsetOf(r, 'b0');
    assert.ok(Math.abs(xA - xB) < 1e-3, `${xA} vs ${xB}`);
  }
});

test('O4a ingest: added to a figure without an origin (the owner\'s bug)', () => {
  // Only dated data shown before: the logs read before N1d-6 were removed or hidden → clock axis, aligned.
  const csv = open([dataset('wfm', 100)]);
  const hidden = { datasets: csv.datasets, traces: csv.traces.map((t) => ({ ...t, visible: false })), figure: csv.figure };
  const a = open([dataset('a0', 60, A0), dataset('b0', 60, B0)], hidden, false);
  assert.equal(a.figure.xTimeOrigin, A0);
  assert.equal(clockAxisOf(a.figure), 'clock');
  assert.equal(offsetOf(a, 'b0'), B0 - A0);
  assert.equal(offsetOf(a, 'wfm'), 0);
  // A shown dataset in seconds only (the WFMSS CSV): the axis stays in seconds, nothing shifted, the note's case.
  const b = open([dataset('a0', 60, A0), dataset('b0', 60, B0)], { datasets: csv.datasets, traces: csv.traces, figure: csv.figure }, false);
  assert.equal(b.figure.xTimeOrigin, A0);
  assert.equal(clockAxisOf(b.figure), 'seconds');
  assert.equal(b.figure.xClockAlign, false);
  assert.equal(offsetOf(b, 'b0'), 0);
  const st = clockState(b.figure, b.datasets, b.traces);
  assert.deepEqual([st.shown, st.axis, st.aligned, st.dated, st.undatedShown], [true, 'seconds', false, 2, true]);
  // "Show clock time": the clock axis, the dated files placed by their clock time, the CSV left at 0.
  const shown = withClockShown(b.traces, b.datasets, b.figure);
  assert.equal(clockAxisOf(shown.figure), 'clock');
  assert.equal(shown.traces.find((t) => t.datasetId === 'b0')?.xOffset, B0 - A0);
  assert.equal(shown.traces.find((t) => t.datasetId === 'wfm')?.xOffset, undefined);
  // Opened together with undated data over the start screen: the same rule.
  const mixed = open([dataset('wfm', 100), dataset('a0', 60, A0)]);
  assert.equal(clockAxisOf(mixed.figure), 'seconds');
  // Undated data added to a clock figure: the clock stays, the new data is not shifted.
  const later = open([dataset('wfm', 100)], { datasets: a.datasets, traces: a.traces, figure: a.figure }, false);
  assert.equal(clockAxisOf(later.figure), 'clock');
  assert.equal(offsetOf(later, 'wfm'), 0);
  // A dated file added to a clock figure keeps the figure's origin (an earlier one gets a negative offset).
  const early = open([dataset('e', 10, A0 - 60)], { datasets: a.datasets, traces: a.traces, figure: a.figure }, false);
  assert.equal(early.figure.xTimeOrigin, A0);
  assert.equal(offsetOf(early, 'e'), -60);
  // No origin anywhere: none set.
  assert.equal(open([dataset('x', 10)]).figure.xTimeOrigin, null);
});

test('O4a: removing the last dated dataset drops the origin', () => {
  const r = open([dataset('a0', 60, A0), dataset('wfm', 10)]);
  const withA = withoutClockIfUndated(r.figure, r.datasets);
  assert.equal(withA, r.figure);
  const gone = withoutClockIfUndated({ ...r.figure, xTimeAxis: 'seconds' }, r.datasets.filter((d) => d.id !== 'a0'));
  assert.equal(gone.xTimeOrigin, null);
  assert.equal(gone.xTimeAxis, undefined);
  assert.equal(gone.xClockAlign, undefined);
  assert.equal(clockState(gone, [], []).shown, false);
});

test('O4a: the alignment toggle shifts only the clock part of each offset and back', () => {
  const r = open([dataset('a0', 60, A0), dataset('b0', 60, B0)]);
  const deskewed = r.traces.map((t) => (t.datasetId === 'a0' ? { ...t, xOffset: 1e-3 } : t));
  const off = withClockAlign(deskewed, r.datasets, r.figure, false);
  assert.equal(off.figure.xClockAlign, false);
  assert.equal(off.traces.find((t) => t.datasetId === 'b0')?.xOffset, undefined);
  assert.equal(off.traces.find((t) => t.datasetId === 'a0')?.xOffset, 1e-3);
  const on = withClockAlign(off.traces, r.datasets, off.figure, true);
  assert.equal(on.traces.find((t) => t.datasetId === 'b0')?.xOffset, B0 - A0);
  assert.equal(on.traces.find((t) => t.datasetId === 'a0')?.xOffset, 1e-3);
  // Already in that state: unchanged traces.
  assert.equal(withClockAlign(on.traces, r.datasets, on.figure, true).traces, on.traces);
});

test('O4a: the switch, its validation and an older save', () => {
  const r = open([dataset('a0', 60, A0)]);
  const round = (f: object) => {
    const c = new Checker();
    return { f: checkFigure(c, 'f', JSON.parse(JSON.stringify(f))), fixes: c.count };
  };
  const sec = round({ ...r.figure, xTimeAxis: 'seconds', xClockAlign: false });
  assert.equal(sec.f.xTimeAxis, 'seconds');
  assert.equal(sec.f.xClockAlign, false);
  assert.equal(clockAxisOf(sec.f), 'seconds');
  // A save from before O4: an origin without the fields reads as Clock time, aligned.
  const { xTimeAxis: _a, xClockAlign: _b, ...older } = r.figure;
  const old = round(older);
  assert.equal(old.f.xTimeAxis, undefined);
  assert.equal(clockAxisOf(old.f), 'clock');
  assert.equal(clockState(old.f, r.datasets, r.traces).aligned, true);
  // A wrong value is repaired away.
  const bad = round({ ...r.figure, xTimeAxis: 'hours', xClockAlign: 'yes' });
  assert.equal(bad.f.xTimeAxis, undefined);
  assert.equal(bad.f.xClockAlign, true);
  assert.ok(bad.fixes >= 2);
  // clockOrigin: only for a linear time axis.
  assert.equal(clockOrigin(r.figure), A0);
  assert.equal(clockOrigin({ ...r.figure, xTimeAxis: 'seconds' }), null);
  assert.equal(clockOrigin({ ...r.figure, xScale: 'log' }), null);
  assert.equal(clockOrigin({ ...r.figure, mode: 'xy' }), null);
});

test('O4a: readouts in clock time, typed clock times back', () => {
  assert.equal(formatClockTime(0, B0), '2026-12-05 23:18:38.997');
  assert.equal(formatClockTime(MIDNIGHT - B0, B0), '2026-12-06 00:00:00.997');
  assert.equal(formatXValue(1500, 's', null), '1.5 ks');
  assert.equal(formatXValue(1.5, 's', A0), '2026-12-05 14:59:34.497');
  assert.ok(Math.abs((parseClockTime('2026-12-06 00:00:00.997', A0, 0) as number) - (MIDNIGHT - A0)) < 1e-6);
  // A bare time of day: on the date of the value shown.
  const near = MIDNIGHT - A0 + 3600;
  assert.ok(Math.abs((parseClockTime('02:00:00', A0, near) as number) - (new Date(2026, 11, 6, 2).getTime() / 1000 - A0)) < 1e-6);
  assert.equal(parseClockTime('tomorrow', A0, 0), null);
});

test('O4a layout: clock ticks in the digital layout, seconds with the switch, same view', () => {
  const built = PLOTTER_PRESETS.find((p) => p.id === 'mixed-vcd')!.build();
  const traces: ResolvedTrace[] = [];
  for (const cfg of built.traces) {
    const ds = built.datasets.find((d) => d.id === cfg.datasetId);
    const ch = ds?.channels.find((c) => c.id === cfg.channelId);
    if (ds && ch) traces.push({ config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel });
  }
  assert.equal(built.figure.mode, 'digital');
  // A view of ten hours past midnight from B0's start.
  const fig: FigureConfig = { ...built.figure, xLabel: 'Time', xTimeOrigin: B0, xLim: [0, 36000] };
  const clock = computePlotLayout(traces, fig, 1200, 600);
  assert.equal(clock.xDomain.timeOrigin, B0);
  assert.ok(clock.xDomain.ticks[0].label.startsWith('2026-12-0'), clock.xDomain.ticks.map((t) => t.label).join(' | '));
  assert.ok(clock.xDomain.ticks.some((t) => t.label.startsWith('2026-12-06')), 'the date again after midnight');
  assert.equal(clock.xLabel, 'Time');
  const secs = computePlotLayout(traces, { ...fig, xTimeAxis: 'seconds' }, 1200, 600);
  assert.equal(secs.xDomain.timeOrigin, undefined);
  assert.equal(secs.xDomain.min, clock.xDomain.min);
  assert.equal(secs.xDomain.max, clock.xDomain.max);
  assert.ok(!secs.xDomain.ticks.some((t) => t.label.includes(':')), secs.xDomain.ticks.map((t) => t.label).join(' | '));
  assert.match(secs.xLabel, /^Time \[k?s\]$/);
});
