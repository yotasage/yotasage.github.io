// Step L8b of docs/inl-dnl/milestones.md: the comparison charts' data, layouts and display lists.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { LineResult, LinearityRecord, LinearityResult, LinearityTable, RunLinearity } from '../linearityTypes';
import { linearityOfRecords, type RunMeta } from '../linearity';
import { compareLayout, compareList, divergingColour, driftPointAt, nearestCode, panelAt, runInl, runsData, lineOfSeries, type CompareInput, type CompareKind, type DriftData } from './compare';
import { resultsSeries, type ResultsSeries } from './results';
import { LIGHT_THEME } from './theme';

/** A 3-bit DAC at codes 0…7 (1 mV per code, the mid-scale step 0.2 LSB short), every level moved by `shift(c)` volts. */
function table(shift: (c: number) => number = () => 0, missing: number[] = []): LinearityTable {
  const codes = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !missing.includes(c));
  const value = (c: number) => c * 1e-3 - (c >= 4 ? 0.2e-3 : 0) + shift(c);
  const levels = codes.map((code) => ({ code, value: value(code), u: 1e-6, readings: 100, visits: 2, runs: 2 }));
  const steps = codes.slice(1).map((code, i) => ({ code, prevCode: codes[i], span: code - codes[i], gap: code - codes[i] > 1, deltaV: value(code) - value(codes[i]) }));
  const lsb = (value(7) - value(0)) / 7;
  const inl = Float64Array.from(codes, (c) => (value(c) - value(0) - c * lsb) / lsb);
  const dnl = Float64Array.from(steps, (st) => st.deltaV / st.span / lsb - 1);
  const line: LineResult = {
    kind: 'terminal', lsb, offsetV: value(0), dnl, dnlU: dnl.map(() => 0.01), inl, inlU: inl.map(() => 0.01), inlPctFs: inl,
    dnlK: dnl.map(() => 2), inlK: inl.map(() => 2), dnlDrift: null, inlDrift: null, maxDnl: null, maxInl: null, rmsDnl: 0,
  };
  return { levels, steps, chosen: line, terminal: line, best: null, ideal: null } as unknown as LinearityTable;
}

/** Two runs ±0.02 mV around the pooled levels at code 3 only, a third run left out, run 1 without code 6. */
function result(): LinearityResult {
  const run = (r: number, included: boolean, shift: (c: number) => number, missing: number[] = []) => ({ run: r, included, full: true, dwellClass: 0, table: table(shift, missing), fit: { a: 0, b: 1, codes: 8, fitted: false } });
  return {
    table: table(),
    runs: [run(0, true, (c) => (c === 3 ? -2e-5 : 0)), run(1, true, (c) => (c === 3 ? 2e-5 : 0), [6]), run(2, false, () => 1e-3)],
  } as unknown as LinearityResult;
}

const words = { code: 'Code', inl: 'INL', diff: 'Run − pooled (LSB)', pooled: 'Pooled', level: 'Level', time: 'Time', clock: 'Clock time', cm: 'Common mode', cmNote: 'median', driftTitle: 'Code 3', map: 'Run − pooled', noRuns: 'No runs' };
const base = (kind: CompareKind, extra: Partial<CompareInput> = {}): CompareInput => ({ width: 640, height: 320, kind, theme: LIGHT_THEME, guides: { half: false, one: false }, pick: null, hover: null, words, ...extra });
const all = (l: DisplayList): DisplayItem[] => [...walkItems(l.items)];
const texts = (l: DisplayList) => all(l).filter((i) => i.k === 'text').map((i) => (i as { text: string }).text);

test('compare: runs data takes the included runs, the differences to the pooled levels and the largest spread', () => {
  const d = runsData(result(), '95', (r) => `Run ${r + 1}`)!;
  assert.equal(d.runs.length, 2, 'the left-out run is not drawn');
  const lsb = d.pooled.lsb;
  assert.ok(Math.abs(d.runs[0].diff[3] * lsb + 2e-5) < 1e-12 && Math.abs(d.runs[1].diff[3] * lsb - 2e-5) < 1e-12);
  assert.ok(Number.isNaN(d.runs[1].diff[6]), 'a code the run lacks');
  assert.ok(Math.abs(d.spreadV - 4e-5) < 1e-12 && d.spreadCode === 3 && Math.abs(d.stepV - 4e-5) < 1e-12, 'run 2 − run 1 at code 3');
  assert.ok(Math.abs(d.maxAbs - 2e-5 / lsb) < 1e-9);
});

test('compare: Runs draws a line per run and the pooled one, the map has a cell per code and run, LSB ticks are plain', () => {
  const runs = runsData(result(), '95', (r) => `Run ${r + 1}`)!;
  for (const diffView of [false, true]) {
    const c = compareList(base('runs', { runs, diffView, pick: 3 }));
    assert.equal(c.marks, 3, 'two runs and the pooled line');
    assert.equal(c.cells, 8 + 7, 'run 2 lacks code 6');
    assert.ok(c.layout.strip && c.layout.strip.plotY > c.layout.panels[0].plotY + c.layout.panels[0].plotH, 'the map lies below');
    assert.ok(c.lsbTicks.length >= 3 && c.lsbTicks.every((t) => /^[−-]?\d+(\.\d+)?$/.test(t)), `plain LSB ticks: ${c.lsbTicks.join(' ')}`);
    assert.ok(texts(c.list).includes(diffView ? 'Run − pooled (LSB)' : 'INL (LSB)'));
    assert.ok(texts(c.list).includes('Run 1') && texts(c.list).includes('Pooled'));
  }
  assert.equal(divergingColour(0), 'rgb(244, 241, 236)');
  assert.equal(divergingColour(-1), 'rgb(0, 114, 178)');
  assert.equal(divergingColour(2), 'rgb(213, 94, 0)');
});

test('compare: Logs and Pair draw their lines, the pair side by side in three panels, the common mode below', () => {
  const s = resultsSeries(table(), '95')!;
  const t = resultsSeries(table((c) => c * 1e-5), '95')!;
  const lines = [lineOfSeries(s, 'P', '#0072B2'), lineOfSeries(t, 'N', '#D55E00'), lineOfSeries(s, 'P − N', '#009E73')];
  const logs = compareList(base('logs', { lines: lines.slice(0, 2), hover: 5 }));
  assert.equal(logs.marks, 2);
  assert.equal(nearestCode(logs.layout.panels[0], s.codes, logs.layout.panels[0].plotX + 2), 0);
  const cm = { levels: [0, 1, 2, 3, 4, 5, 6, 7].map((code) => ({ code, value: -3.03 + code * 1e-6, u: 1e-7 })) as never, median: -3.03 + 3.5e-6, min: -3.03, max: -3.03 + 7e-6, colour: '#CC79A7' };
  const over = compareList(base('pair', { lines, cm }));
  assert.equal(over.layout.panels.length, 1);
  assert.equal(over.marks, 3);
  assert.ok(over.layout.strip && texts(over.list).some((x) => /^Common mode \((m|µ)?V\)$/.test(x)), 'the common mode in volts');
  const side = compareList(base('pair', { lines, cm, side: true, width: 900 }));
  assert.equal(side.layout.panels.length, 3);
  assert.ok(side.layout.panels[1].plotX > side.layout.panels[0].plotX + side.layout.panels[0].plotW, 'in a row');
  assert.equal(panelAt(side.layout, side.layout.panels[2].plotX + 5), side.layout.panels[2]);
  const narrow = compareLayout(base('pair', { lines, cm, side: true, width: 380, height: 600 }));
  assert.ok(narrow.panels[1].plotY > narrow.panels[0].plotY + narrow.panels[0].plotH, 'stacked when narrow');
  for (const p of [...side.layout.panels, side.layout.strip!]) assert.ok(p.plotX + p.plotW <= 900 && p.plotY + p.plotH <= 320);
});

test('compare: Drift places each visit at its clock time with its bar and the runs as bands', () => {
  const t0 = Date.UTC(2026, 11, 1, 10, 0, 0);
  const drift: DriftData = {
    code: 3, timed: true, pooled: { code: 3, value: 3e-3, u: 1e-6 } as never, pooledBar: 2e-6,
    points: [0, 1, 2].map((k) => ({ ms: t0 + k * 600e3 + 5e3, startMs: t0 + k * 600e3, endMs: t0 + k * 600e3 + 10e3, mean: 3e-3 + (k - 1) * 1e-6, bar: 1e-6, run: k, used: k < 2 })),
    runs: [0, 1, 2].map((k) => ({ run: k, name: `Run ${k + 1}`, fromMs: t0 + k * 600e3, toMs: t0 + k * 600e3 + 20e3 })),
  };
  const c = compareList(base('drift', { drift }));
  assert.equal(c.marks, 3);
  const P = c.layout.panels[0];
  assert.ok(P.x0 < drift.points[0].startMs && P.x1 > drift.points[2].endMs);
  const px = P.plotX + ((drift.points[1].ms - P.x0) / (P.x1 - P.x0)) * P.plotW;
  assert.equal(driftPointAt(c.layout, drift, px), 1);
  assert.ok(texts(c.list).includes('Code 3') && texts(c.list).includes('Run 2'));
  assert.ok(texts(c.list).some((x) => /^\d\d:\d\d/.test(x)), `clock ticks: ${texts(c.list).join('|')}`);
});

// ---- L8c: each run's INL on the pooled line (D9 normalised per run) ----

/** A 32-code DAC with a 0.3 LSB bow; runs differ by offset and gain only, run 2 holds codes 12…31 alone. */
function bowRecords(): { records: LinearityRecord[]; metas: RunMeta[] } {
  const truth = (c: number) => c * 1e-3 + 0.3e-3 * 4 * (c / 31) * (1 - c / 31);
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 2e-8;
  const runs = [
    { a: 0, b: 1, from: 0 },
    { a: 0.5e-3, b: 1.002, from: 0 },
    { a: -0.8e-3, b: 0.997, from: 12 },
  ];
  const records: LinearityRecord[] = [];
  let visit = 0;
  runs.forEach((r, run) => {
    for (let c = r.from; c < 32; c++) records.push({ row: c, code: c, visit: visit++, run, n: 100, mean: r.a + r.b * truth(c) + noise(), se: 1e-8 });
  });
  const metas: RunMeta[] = runs.map((r, k) => ({ dwellClass: 0, dominant: true, full: r.from === 0, startMs: k * 1000 }));
  return { records, metas };
}

test('compare: a partial run differing by offset and gain lies on the pooled INL within noise (runInl)', () => {
  // Pooled: the bowed DAC itself; the run: 0.8 mV lower, 0.3 % less gain, codes 12…31 only, 20 nV of noise.
  const truth = (c: number) => c * 1e-3 + 0.3e-3 * 4 * (c / 31) * (1 - c / 31);
  const codes = Float64Array.from({ length: 32 }, (_, c) => c);
  const lsb = (truth(31) - truth(0)) / 31;
  const pooled = { codes, levels: codes.map(truth), inl: codes.map((c) => (truth(c) - truth(0) - c * lsb) / lsb), lsb } as unknown as ResultsSeries;
  let seed = 11;
  const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 2e-8;
  const levels = Array.from({ length: 20 }, (_, k) => ({ code: k + 12, value: -0.8e-3 + 0.997 * truth(k + 12) + noise() }));
  const inl = runInl(pooled, { table: { levels } } as unknown as RunLinearity);
  for (let c = 0; c < 32; c++) {
    if (c < 12) assert.ok(Number.isNaN(inl[c]));
    else assert.ok(Math.abs(inl[c] - pooled.inl[c]) < 1e-4, `code ${c}: ${inl[c]} against ${pooled.inl[c]}`);
  }
});

test('compare: in the core, a partial run overlays the pooled INL up to the pooled levels’ own distortion', () => {
  const { records, metas } = bowRecords();
  const lin = linearityOfRecords(records, metas, { combine: 'normalised' });
  const d = runsData(lin, '95', (r) => `Run ${r + 1}`)!;
  assert.equal(d.runs.length, 3);
  assert.equal(d.runs[2].inl.filter(Number.isFinite).length, 20, 'the partial run is drawn on its 20 codes');
  // K5 (BL270): the core alternates the runs' fits and the pool until it settles, so the partial run's offset no longer
  // bends the pool (one pass left ~0.05 LSB at code 12) and the overlay lies on it.
  assert.ok(d.inlMaxAbs < 0.005, `largest |run − pooled| ${d.inlMaxAbs}`);
  // Its own end-point line over codes 12…31 would put it 0.28 LSB off the pooled INL at code 12 (the L8b bug).
  const own = d.runs[2].series!;
  const i0 = d.pooled.codes.indexOf(own.codes[0]);
  assert.ok(Math.abs(own.inl[0] - d.pooled.inl[i0]) > 0.2);
  assert.ok(Math.abs(d.runs[2].inl[i0] - d.pooled.inl[i0]) < 0.005);
});
