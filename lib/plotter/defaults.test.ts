import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTimestampMs, timestampKind } from '../waveforms/timestamp';
import { parseDelimitedText } from '../waveforms/loaders';
import type { WaveformDataset } from '../waveforms/types';
import { fromWaveformDataset } from './data/dataset';
import { shellOf } from './data/shell';
import { describeDefaults, ingestWithDefaults, lineClass, relabelClashes } from './defaults';
import { createBaseFigure } from './presets';

test('Timestamps: decimal-comma fractions, dd.mm.yyyy, zones and times of day (F44)', () => {
  const local = new Date(2026, 11, 4, 10, 0, 0, 40).getTime();
  assert.equal(parseTimestampMs('2026-12-04 10:00:00,040'), local);
  assert.equal(parseTimestampMs('2026-12-04T10:00:00.040'), local);
  assert.equal(parseTimestampMs('04.12.2026 10:00:00,040'), local);
  assert.equal(parseTimestampMs('"2026/12/04 10:00:00.04"'), local);
  assert.equal(parseTimestampMs('2026-12-04T10:00:00.5Z'), Date.UTC(2026, 11, 4, 10, 0, 0, 500));
  assert.equal(parseTimestampMs('2026-12-04T10:00:00+01:00'), Date.UTC(2026, 11, 4, 9, 0, 0));
  assert.equal(parseTimestampMs('10:00:01,250'), 36001250);
  assert.ok(Number.isNaN(parseTimestampMs('2026-13-04 10:00:00')));
  assert.ok(Number.isNaN(parseTimestampMs('2026-02-30 10:00:00')));
  assert.ok(Number.isNaN(parseTimestampMs('1,5e-3')));
  assert.equal(timestampKind('2026-12-04 10:00:00,040'), 'date');
  assert.equal(timestampKind('10:00:00,040'), 'time');
  assert.equal(timestampKind('0,040'), null);
});

test('Delimited text: a timestamp first column is X in seconds with the time origin kept', () => {
  const text = 'Tidspunkt;Spenning [V]\n2026-12-04 10:00:00,000;1,0\n2026-12-04 10:00:00,010;2,0\n2026-12-04 10:00:00,020;3,0\n';
  const ds = parseDelimitedText(text, 'log.csv');
  assert.deepEqual(Array.from(ds.x).map((v) => Math.round(v * 1e6) / 1e6), [0, 0.01, 0.02]);
  assert.equal(ds.timeOrigin, new Date(2026, 11, 4, 10).getTime() / 1000);
  assert.equal(ds.xUnit, 's');
  assert.equal(fromWaveformDataset(ds).timeOrigin, ds.timeOrigin);
});

function dataset(id: string, name: string, units: string[], n = 10, extra: Partial<WaveformDataset> = {}): WaveformDataset {
  const x = Float64Array.from({ length: n }, (_, i) => i);
  return {
    id,
    name: `${name}.csv`,
    runLabel: name,
    format: 'csv',
    x,
    xName: 'Time',
    xUnit: 's',
    channels: units.map((u, i) => ({ id: `${id}c${i}`, name: u === 'dB' ? `v${i} [dB]` : u === 'deg' ? `v${i} [deg]` : `ch${i}`, unit: u, kind: 'analog' as const, values: new Float64Array(n) })),
    warnings: [],
    ...extra,
  };
}

const open = (sets: WaveformDataset[], replace = true) =>
  ingestWithDefaults({ existingDatasets: [], existingTraces: [], incoming: sets.map((d) => shellOf(fromWaveformDataset(d))), figure: createBaseFigure(), replace, palette: ['#111', '#222'] });

test('Defaults: axes and lanes by unit, Bode lanes, line width by density (D24)', () => {
  assert.equal(open([dataset('a', 'a', ['V', 'V'])]).layout, 'single');
  const dual = open([dataset('a', 'a', ['V', 'A'])]);
  assert.equal(dual.layout, 'dual');
  assert.deepEqual(dual.traces.map((t) => t.yAxis), ['left', 'right']);
  const lanes = open([dataset('a', 'a', ['V', 'A', 'W'])]);
  assert.equal(lanes.layout, 'lanes');
  assert.equal(lanes.figure.subplotMode, 'stacked');
  assert.deepEqual(lanes.traces.map((t) => t.subplot), [0, 1, 2]);
  const bode = open([dataset('a', 'a', ['dB', 'deg', 'dB', 'deg'], 10, { xLogDefault: true })]);
  assert.equal(bode.layout, 'bode');
  assert.deepEqual(bode.traces.map((t) => t.subplot), [0, 1, 0, 1]);
  assert.equal(bode.figure.xScale, 'log');
  assert.equal(bode.figure.subplotConfigs?.[0]?.yLeftLabel, 'Magnitude [dB]');
  assert.deepEqual(describeDefaults(bode.traces, bode.figure).lanes.map((l) => l.left), [['dB'], ['deg']]);
  assert.equal(lineClass(1000), 'bold');
  assert.equal(lineClass(50_000), 'normal');
  assert.equal(lineClass(5_000_000), 'fine');
  assert.equal(open([dataset('a', 'a', ['V'], 500_000)]).traces[0].lineWidth, 1);
});

test('Defaults: names by file when channel names clash (F49), clock-time offsets', () => {
  const two = open([dataset('a', 'cap1', ['V']), dataset('b', 'cap2', ['V'])]);
  assert.deepEqual(two.traces.map((t) => t.label), ['ch0 (cap1)', 'ch0 (cap2)']);
  // Adding a third file with the same name later relabels the earlier trace too; a label the visitor typed stays.
  const first = open([dataset('a', 'cap1', ['V'])]);
  assert.equal(first.traces[0].label, 'ch0');
  const typed = { ...first.traces[0], label: 'my probe' };
  const add = ingestWithDefaults({ existingDatasets: first.datasets, existingTraces: [first.traces[0]], incoming: [shellOf(fromWaveformDataset(dataset('b', 'cap2', ['V'])))], figure: first.figure, replace: false, palette: ['#111'] });
  assert.deepEqual(add.traces.map((t) => t.label), ['ch0 (cap1)', 'ch0 (cap2)']);
  assert.equal(relabelClashes([typed, add.traces[1]], add.datasets)[0].label, 'my probe');
  // The same file name twice: told apart by number.
  const same = open([dataset('a', 'cap', ['V']), dataset('b', 'cap', ['V'])]);
  assert.notEqual(same.traces[0].label, same.traces[1].label);
  // Two timestamp files: the second lines up by its origin.
  const t = open([dataset('a', 'a', ['V'], 10, { timeOrigin: 1000 }), dataset('b', 'b', ['V'], 10, { timeOrigin: 1002.5 })]);
  assert.equal(t.figure.xTimeOrigin, 1000);
  assert.equal(t.traces[1].xOffset, 2.5);
});

test('Defaults: the first file names the X axis; a plot that shows data keeps its X label when data is added (BL232)', () => {
  // Opening: the file's X name and unit; a dated file's name alone; a name without a unit.
  const first = open([dataset('a', 'cap1', ['V'])]);
  assert.equal(first.figure.xLabel, 'Time [s]');
  assert.equal(open([dataset('a', 'log', ['V'], 10, { timeOrigin: 1000 })]).figure.xLabel, 'Time');
  assert.equal(open([dataset('a', 'idx', ['V'], 10, { xName: 'Sample', xUnit: '' })]).figure.xLabel, 'Sample');
  assert.equal(open([dataset('a', 'ac', ['V'], 10, { xName: 'Frequency', xUnit: 'Hz' }), dataset('b', 'cap', ['V'])]).figure.xLabel, 'Frequency [Hz]');

  const sweep = () => [shellOf(fromWaveformDataset(dataset('b', 'sweep', ['V'], 10, { xName: 'Frequency', xUnit: 'Hz' })))];
  const into = (xLabel: string, traces = first.traces, replace = false) =>
    ingestWithDefaults({ existingDatasets: first.datasets, existingTraces: traces, incoming: sweep(), figure: { ...first.figure, xLabel }, replace, palette: ['#111', '#222'] });

  // Added to a plot that shows data: a label the visitor typed stays, and so do the plot's own and an emptied one.
  assert.equal(into('Time after the trigger').figure.xLabel, 'Time after the trigger');
  assert.equal(into('Time [s]').figure.xLabel, 'Time [s]');
  assert.equal(into('').figure.xLabel, '');
  // The rest of the add is as before: the title stays, the new trace is there.
  const added = into('Time after the trigger');
  assert.equal(added.figure.title, first.figure.title);
  assert.equal(added.traces.length, 2);

  // A new workspace takes the new file's name, whatever the label was.
  assert.equal(into('Time after the trigger', first.traces, true).figure.xLabel, 'Frequency [Hz]');
  // Added to a plot that shows nothing (every trace hidden, or none left): the file names the axis, as it sets log X.
  assert.equal(into('Time after the trigger', first.traces.map((t) => ({ ...t, visible: false }))).figure.xLabel, 'Frequency [Hz]');
  assert.equal(into('Time after the trigger', []).figure.xLabel, 'Frequency [Hz]');
});
