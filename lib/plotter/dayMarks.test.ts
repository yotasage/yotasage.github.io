// O4b: day marks (dayMarks.ts) in the scene and the display list, the clock X limits (clockParse.ts), the lane layout
// (laneLayout.ts) and the ways out the open rules keep (defaults.ts). Local time is Europe/Oslo here (DST cases).
process.env.TZ = 'Europe/Oslo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WaveformDataset } from '../waveforms/types';
import { fromWaveformDataset } from './data/dataset';
import { shellOf } from './data/shell';
import { DAY_MARKS_MAX_DAYS, dayMarkLabel, dayMarks, localMidnights, setDayMarkLang } from './dayMarks';
import { parseClockLimit } from './clockParse';
import { ingestWithDefaults } from './defaults';
import { laneLayoutOf, withDigitalShown, withLaneLayout } from './laneLayout';
import { createBaseFigure } from './presets';
import { Checker } from './validate';
import { checkFigure } from './validateFigure';
import type { FigureConfig, TraceConfig } from './types';

const local = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0) => new Date(y, mo - 1, d, h, mi, s, ms).getTime() / 1000;
const A0 = local(2026, 12, 5, 14, 59, 32, 997);

test('O4b day marks: local midnights over two days, labels in EN and NB', () => {
  // A0's view: 12-05 14:59:32.997 → 12-07 06:10:17 holds the midnights of 12-06 and 12-07.
  const hi = local(2026, 12, 7, 6, 10, 17) - A0;
  const m = localMidnights(0, hi, A0);
  assert.deepEqual(m, [local(2026, 12, 6), local(2026, 12, 7)]);
  setDayMarkLang('en');
  const en = dayMarks(0, hi, A0);
  assert.deepEqual(en.map((d) => d.label), ['Sun 2026-12-06', 'Mon 2026-12-07']);
  assert.ok(Math.abs(en[0].value - (local(2026, 12, 6) - A0)) < 1e-6);
  assert.equal(dayMarkLabel(local(2026, 12, 5), 'nb'), 'lør. 2026-12-05');
  setDayMarkLang('nb');
  assert.deepEqual(dayMarks(0, hi, A0).map((d) => d.label), ['søn. 2026-12-06', 'man. 2026-12-07']);
  setDayMarkLang('en');
  // A midnight exactly at the view's start is in it; none in a view inside one day; no origin → none.
  assert.deepEqual(localMidnights(0, 3600, local(2026, 12, 6)), [local(2026, 12, 6)]);
  assert.deepEqual(localMidnights(60, 3600, A0), []);
  assert.deepEqual(dayMarks(0, hi, null), []);
});

test('O4b day marks: DST change days are 23 h and 25 h long, every mark at local 00:00', () => {
  // 2026-03-29 (spring forward) and 2026-10-25 (fall back) in Europe/Oslo.
  const spring = localMidnights(0, 4 * 86400, local(2026, 3, 27, 12));
  assert.deepEqual(spring, [local(2026, 3, 28), local(2026, 3, 29), local(2026, 3, 30), local(2026, 3, 31)]);
  assert.equal(spring[2] - spring[1], 23 * 3600);
  const fall = localMidnights(0, 3 * 86400, local(2026, 10, 24, 12));
  assert.equal(fall[1] - fall[0], 25 * 3600);
  for (const s of [...spring, ...fall]) {
    const d = new Date(s * 1000);
    assert.equal(d.getHours() * 60 + d.getMinutes(), 0, d.toString());
  }
});

test('O4b day marks: none over 60 days (dates on every tick), a view of exactly 60 days still has them', () => {
  assert.equal(localMidnights(0, 61 * 86400, A0).length, 0);
  const sixty = localMidnights(0, DAY_MARKS_MAX_DAYS * 86400, A0);
  assert.equal(sixty.length, 60);
  assert.deepEqual(localMidnights(NaN, 10, A0), []);
});

test('O4b clock X limits: dates, a bare time on the first day in view, seconds from the origin, errors', () => {
  const origin = A0;
  assert.equal(parseClockLimit('', origin, 0), null);
  assert.ok(Math.abs((parseClockLimit('2026-12-06 00:00:00', origin, 0) as number) - (local(2026, 12, 6) - origin)) < 1e-6);
  // "00:00" on the day of `near` (the view's first day): with the view at 12-06 10:00 it is 12-06 00:00.
  const near = local(2026, 12, 6, 10) - origin;
  assert.ok(Math.abs((parseClockLimit('00:00', origin, near) as number) - (local(2026, 12, 6) - origin)) < 1e-6);
  assert.ok(Math.abs((parseClockLimit('23:30:15.5', origin, 0) as number) - (local(2026, 12, 5, 23, 30, 15, 500) - origin)) < 1e-6);
  assert.equal(parseClockLimit('+3600', origin, 0), 3600);
  assert.equal(parseClockLimit('-60 s', origin, 0), -60);
  assert.equal(parseClockLimit('+1.5e3', origin, 0), 1500);
  for (const bad of ['tomorrow', '25:00', '12:61', '3600', '2026-13-40 00:00:00']) assert.equal(parseClockLimit(bad, origin, 0), undefined, bad);
});

test('O4b figure: xDayMarks validated and kept', () => {
  const c = new Checker();
  const f = checkFigure(c, 'f', { ...createBaseFigure(), xTimeOrigin: A0, xDayMarks: false }) as FigureConfig;
  assert.equal(f.xDayMarks, false);
  const g = checkFigure(new Checker(), 'f', { ...createBaseFigure(), xDayMarks: 'no' }) as FigureConfig;
  assert.equal(g.xDayMarks, true);
});

function hmc(id: string, n = 20): WaveformDataset {
  return {
    id,
    name: `${id}.CSV`,
    runLabel: id,
    format: 'csv',
    x: Float64Array.from({ length: n }, (_, i) => i),
    xName: 'Time',
    xUnit: 's',
    channels: [
      { id: `${id}v`, name: 'DCV', unit: 'V', kind: 'analog', values: new Float64Array(n) },
      { id: `${id}f`, name: 'Overrange', unit: '', kind: 'digital', values: new Float64Array(n) },
    ],
    warnings: [],
    timeOrigin: A0,
  };
}
function freq(id: string): WaveformDataset {
  return { id, name: `${id}.csv`, runLabel: id, format: 'csv', x: Float64Array.from({ length: 10 }, (_, i) => 10 ** i), xName: 'Frequency', xUnit: 'Hz', channels: [{ id: `${id}g`, name: 'Gain', unit: 'dB', kind: 'analog', values: new Float64Array(10) }], warnings: [], xLogDefault: true } as WaveformDataset;
}
const shell = (d: WaveformDataset) => shellOf(fromWaveformDataset(d));
type Doc = { datasets: ReturnType<typeof shell>[]; traces: TraceConfig[]; figure: FigureConfig };
const open = (sets: WaveformDataset[], prev: Doc | null) =>
  ingestWithDefaults({ existingDatasets: prev?.datasets ?? [], existingTraces: prev?.traces ?? [], incoming: sets.map(shell), figure: prev?.figure ?? createBaseFigure(), replace: !prev, palette: ['#111', '#222'] });

test('O4b lane layout: the HMC logs open in the digital lanes; the chip\'s ways out; not switched back when adding', () => {
  const a = open([hmc('a0')], null);
  assert.equal(a.figure.mode, 'digital');
  const st = laneLayoutOf(a.figure, a.datasets, a.traces);
  assert.deepEqual(st, { shown: true, layout: 'digital', hasDigital: true, digitalShown: true });
  // One plot: a line plot, not stacked; back to the digital lanes.
  const one = withLaneLayout(a.figure, 'single');
  assert.equal(one.mode, 'line');
  assert.equal(one.subplotMode, 'single');
  assert.equal(laneLayoutOf(one, a.datasets, a.traces).layout, 'single');
  assert.equal(withLaneLayout(one, 'digital').mode, 'digital');
  // Another plot type stays when only the lanes change.
  assert.equal(withLaneLayout({ ...one, mode: 'scatter' }, 'stacked').mode, 'scatter');
  // Hide the flag channels: the analog trace stays shown.
  const hid = withDigitalShown(a.traces, a.datasets, false);
  assert.deepEqual(hid.map((t) => t.visible), [true, false]);
  assert.equal(laneLayoutOf(a.figure, a.datasets, hid).digitalShown, false);
  assert.equal(withDigitalShown(hid, a.datasets, false), hid);
  // B0 added after the visitor chose One plot: the plot stays a line plot (ux.md §1.5); added to the digital lanes, it
  // joins them.
  const b = open([hmc('b0')], { datasets: a.datasets, traces: a.traces, figure: one });
  assert.equal(b.figure.mode, 'line');
  const b2 = open([hmc('b0')], { datasets: a.datasets, traces: a.traces, figure: a.figure });
  assert.equal(b2.figure.mode, 'digital');
  // Analog-only plots on one axis show no chip.
  const plain = { ...createBaseFigure(), mode: 'line' as const, subplotMode: 'single' as const };
  assert.equal(laneLayoutOf(plain, [{ id: 'x', channels: [{ id: 'c', kind: 'analog' }] }], [{ datasetId: 'x', channelId: 'c', visible: true }]).shown, false);
});

test('O4b log X: on for frequency data opened alone, kept when the visitor\'s linear plot gets more data', () => {
  const f = open([freq('bode')], null);
  assert.equal(f.figure.xScale, 'log');
  const lin = { datasets: f.datasets, traces: f.traces, figure: { ...f.figure, xScale: 'linear' as const } };
  assert.equal(open([freq('bode2')], lin).figure.xScale, 'linear');
  // Added to a plot that shows nothing, frequency data opens on log X again.
  const none = { ...lin, traces: lin.traces.map((t) => ({ ...t, visible: false })) };
  assert.equal(open([freq('bode3')], none).figure.xScale, 'log');
});
