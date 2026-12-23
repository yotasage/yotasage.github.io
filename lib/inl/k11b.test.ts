// K11b of the backlog sweep (docs/inl-dnl/notes-K11b.md): the Runs difference view after each run's normalised fit
// (BL267) and the ADC rail's picked-code block (BL419).
import assert from 'node:assert/strict';
import test from 'node:test';
import { linearityOfRecords, type RunMeta } from './linearity';
import type { LinearityRecord } from './linearityTypes';
import { runsData } from './chart/compare';
import { resultBadges } from './chart/resultBadges';
import type { ResultsLayout, ResultsSeries } from './chart/results';
import type { AdcResult } from './adc/types';
import { adcPickTile, adcTiles } from '../../components/Inl/adcTiles';
import type { AdcShown } from '../../components/Inl/adcView';
import { adcRows, adcTarget } from '../../components/Inl/railRows';

/** A 32-code DAC with a 0.3 LSB bow; runs 1 and 2 differ from run 0 by offset and gain only (1 mV LSB). */
function bowRecords(): { records: LinearityRecord[]; metas: RunMeta[] } {
  const truth = (c: number) => c * 1e-3 + 0.3e-3 * 4 * (c / 31) * (1 - c / 31);
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 2e-8;
  const runs = [
    { a: 0, b: 1 },
    { a: 0.5e-3, b: 1.002 },
    { a: -0.8e-3, b: 0.997 },
  ];
  const records: LinearityRecord[] = [];
  let visit = 0;
  runs.forEach((r, run) => {
    for (let c = 0; c < 32; c++) records.push({ row: c, code: c, visit: visit++, run, n: 100, mean: r.a + r.b * truth(c) + noise(), se: 1e-8 });
  });
  const metas: RunMeta[] = runs.map((_, k) => ({ dwellClass: 0, dominant: true, full: true, startMs: k * 1000 }));
  return { records, metas };
}

test('K11b BL267: after each run’s fit the differences keep the shape only, raw they show offset and gain', () => {
  const { records, metas } = bowRecords();
  for (const combine of ['pooled', 'normalised'] as const) {
    const lin = linearityOfRecords(records, metas, { combine });
    const raw = runsData(lin, '95', (r) => `Run ${r + 1}`)!;
    const fit = runsData(lin, '95', (r) => `Run ${r + 1}`, true)!;
    assert.equal(raw.afterFit, false);
    assert.equal(fit.afterFit, true, `${combine}: the runs are fitted`);
    assert.ok(raw.maxAbs > 0.3, `${combine}: raw differences show the 0.5 / 0.8 mV offsets (${raw.maxAbs} LSB)`);
    assert.ok(fit.maxAbs < 0.01, `${combine}: after the fit only noise is left (${fit.maxAbs} LSB)`);
    assert.ok(fit.spreadV < raw.spreadV / 30, 'the spread follows');
    // Each difference is ((v − a)/b − P)/LSB with the run's own (a, b).
    const r = lin.runs[1];
    const P = fit.pooled.levels[10];
    const v = r.table.levels.find((lv) => lv.code === 10)!.value;
    assert.ok(Math.abs(fit.runs[1].diff[10] - ((v - r.fit.a) / r.fit.b - P) / fit.pooled.lsb) < 1e-9);
    assert.ok(Math.abs(raw.runs[1].diff[10] - (v - P) / raw.pooled.lsb) < 1e-9);
    // The overlay (each run's INL on the pooled line) is the same either way.
    assert.deepEqual(Array.from(fit.runs[2].inl), Array.from(raw.runs[2].inl));
  }
});

test('K11b BL267: a run that is not fitted keeps its raw difference', () => {
  const { records, metas } = bowRecords();
  const lin = linearityOfRecords(records, metas, { combine: 'pooled' });
  for (const r of lin.runs) r.fit = { a: 0, b: 1, codes: 0, fitted: false };
  const fit = runsData(lin, '95', (r) => `Run ${r + 1}`, true)!;
  const raw = runsData(lin, '95', (r) => `Run ${r + 1}`)!;
  assert.equal(fit.afterFit, false, 'none fitted: the axis keeps its raw word');
  assert.deepEqual(Array.from(fit.runs[1].diff), Array.from(raw.runs[1].diff));
});

/** A 3-bit ADC (codes 0…7) on LSB, terminal and best-fit lines with known values. */
function adcShown(unit: string, line: 'terminal' | 'best-fit' = 'terminal'): AdcShown {
  const m = 8;
  const arr = (f: (k: number) => number) => Float64Array.from({ length: m }, (_, k) => f(k));
  const mk = (kind: 'terminal' | 'best-fit', s: number) => ({
    kind, lsb: 1, lsbU: 0, offset: 0, dnl: arr((k) => (k === 0 || k === m - 1 ? NaN : 0.01 * k * s)), dnlU: arr(() => 0.002),
    inl: arr((k) => (k === 0 ? NaN : -0.02 * k * s)), inlU: arr(() => 0.003), maxDnl: null, maxInl: null, rmsDnl: 0.1,
  });
  const transitions = {
    bits: 3, codeMin: 100, m, unit: unit === 'LSB' ? 'lsb' : 'input', t: arr((k) => (k === 0 ? NaN : k + 0.25)), tU: arr(() => 0.01),
    terminal: mk('terminal', 1), bestFit: mk('best-fit', 2), missing: [], nonMonotonic: null, notFound: [], gain: { kind: 'none', why: { key: 'gain-hist', params: {} } },
  };
  const result = { transitions, histogram: null, stepped: { inputFrom: 0, inputTo: 8, steps: 64, perStep: 10 }, notes: [] } as unknown as AdcResult;
  return { id: 'a', name: 'A', colour: '#000', state: {} as AdcShown['state'], result, unit, line, k: 1.96 };
}

const t = ((key: string, p?: Record<string, string | number>) => (p ? `${key}(${Object.values(p).join(',')})` : key)) as unknown as Parameters<typeof adcPickTile>[0];

test('K11b BL419: the ADC rail’s picked code: its transition level, DNL and INL with their bars', () => {
  const a = adcShown('LSB');
  const q = adcPickTile(t, a, 103)!;
  assert.equal(q.k, 'pick');
  assert.equal(q.label, 'inl.sum.pick(103)');
  assert.equal(q.value, `3.250 ± ${(0.01 * 1.96).toFixed(3)} LSB`);
  assert.equal(q.sub, `DNL 0.030 ± ${(0.002 * 1.96).toFixed(3)} · INL −0.060 ± ${(0.003 * 1.96).toFixed(3)} LSB`);
  assert.equal(q.data!.code, '103');
  // The best-fit line when it is the one shown.
  assert.match(adcPickTile(t, adcShown('LSB', 'best-fit'), 103)!.sub!, /DNL 0\.060 .* INL −0\.120/);
  // The lowest code has no transition into it; codes outside the result have no block.
  assert.equal(adcPickTile(t, a, 100)!.value, '–');
  assert.equal(adcPickTile(t, a, 99), null);
  assert.equal(adcPickTile(t, a, 108), null);
  // A stepped test on volts: the level and its bar in the input's unit.
  assert.match(adcPickTile(t, adcShown('V'), 102)!.value, /V ± .*V$/);
});

test('K11b BL419: the picked block is the rows’ pick and leads to the transition levels at its code', () => {
  const a = adcShown('LSB');
  const rows = adcRows(adcTiles(t, a, 104));
  assert.equal(rows.pick?.k, 'pick');
  assert.ok(!rows.common.some((q) => q.k === 'pick') && !rows.folded.some((q) => q.k === 'pick'));
  assert.deepEqual(adcTarget(rows.pick!, true), { chart: 'adc-trans', code: 104 });
  assert.equal(adcRows(adcTiles(t, a)).pick, null, 'no pick: no block');
});

test('K11b BL263: the crosshair’s badges: the code on the code axis, the value on the value axis in the trace’s colour', () => {
  const codes = Float64Array.from({ length: 11 }, (_, i) => i);
  const s = {
    codes, levels: codes.map((c) => c * 1e-3), inl: codes.map((c) => (c - 5) / 10), inlBar: codes.map(() => 0.01), breakBefore: new Uint8Array(11),
    stepCode: codes.slice(1), stepPrev: codes.slice(0, 10), dnl: codes.slice(1).map((c) => (c === 4 ? 2 : 0.1)), dnlBar: codes.slice(1).map(() => 0.01), stepGap: new Uint8Array(10),
    majorCarry: -1, lsb: 1e-3, offsetV: 0, line: 'terminal',
  } as unknown as ResultsSeries;
  const L = { kind: 'inl', plotX: 60, plotY: 10, plotW: 500, plotH: 200, x0: 0, x1: 10, y0: -1, y1: 1, resY: 230, resH: 60, r0: -1, r1: 1, binLo: 0, binW: 1, counts: new Int32Array(0) } as ResultsLayout;
  const txt = { code: (c: number) => String(c), lsb: (v: number) => v.toFixed(2), volts: (v: number) => `${(v * 1e3).toFixed(1)} mV` };
  const m = (q: string) => q.length * 6;
  const b = resultBadges(L, s, 8, '#1b2330', '#0072B2', txt, m);
  assert.deepEqual(b.map((q) => `${q.axis}:${q.text}`), ['x:8', 'yl:0.30']);
  const [x, y] = b;
  assert.ok(Math.abs(x.x + x.w / 2 - (60 + 0.8 * 500)) < 1e-9 && x.y > 210, 'under the plot at the code');
  assert.ok(Math.abs(y.y + y.h / 2 - (10 + 200 - 0.65 * 200)) < 1e-9 && y.x + y.w <= 60, 'left of the value axis at the INL');
  assert.equal(y.bg, '#0072B2');
  assert.equal(x.fg, '#ffffff', 'light text on the dark ink');
  // DNL: the step into the code; a value outside the shown range has no badge.
  assert.deepEqual(resultBadges({ ...L, kind: 'dnl' }, s, 3, '#000', '#0072B2', txt, m).map((q) => q.text), ['3', '0.10']);
  assert.deepEqual(resultBadges({ ...L, kind: 'dnl' }, s, 4, '#000', '#0072B2', txt, m).map((q) => q.text), ['4'], '2 LSB is off the axis');
  // Transfer: the level in volts and the residual on the strip's axis, the code under the strip.
  const tb = resultBadges({ ...L, kind: 'transfer', y0: 0, y1: 0.01 }, s, 5, '#000', '#0072B2', txt, m);
  assert.deepEqual(tb.map((q) => `${q.axis}:${q.of}:${q.text}`), ['x:hover:5', 'yl:value:5.0 mV', 'yl:residual:0.00']);
  assert.ok(tb[0].y > 290, 'under the residual strip');
  assert.deepEqual(resultBadges({ ...L, kind: 'hist' }, s, 5, '#000', '#000', txt, m), [], 'no badges on the histogram');
});
