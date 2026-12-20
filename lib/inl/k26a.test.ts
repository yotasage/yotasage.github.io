// K26a (BL589, BL585, BL595): the chart switches in the session file and the link; the Runs overlay of the pooled-
// separately differential; the comparison charts in V or % FS, per panel, with the limits drawn where they fall.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, parseLinkHash, parseSession, sessionText, type SessionV1 } from './export/session';
import { EMPTY_STAGES } from '../../components/Inl/stageEdit';
import { analysePairLinearity } from './linearity';
import { analysePair } from './pairs';
import type { PairSide } from './pairTypes';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { findLevels } from './levels';
import { ownerPairSpec, synthPair, synthView, type SynthLogTruth } from './synth';
import { compareInUnit, compareUnitOf, lineOfSeries, pooledRunsSource, runInl, runsData, scaledLine, scaledRuns, type RunsSource } from './chart/compareData';
import { compareLayout, compareList, type CompareInput } from './chart/compare';
import { compareSpec } from './export/pyspec/compare';
import { LIGHT_THEME } from './chart/theme';
import { limitPath } from './limitPath';
import type { LinearityTable } from './linearityTypes';
import { resultsSeries } from './chart/results';
import type { InlEditState } from '../../components/Inl/useInlSession';
import { tileView, type HeadRows } from './headline/view';
import type { HeadWords } from './headline/config';
import type { Limits } from './limits';
import { pctSpan } from '../../components/Inl/ResultTiles';
import { TRANSLATIONS } from '../ui/translations';

const EDIT = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: EMPTY_STAGES, visitEdits: {} } as InlEditState;
const base = (view: SessionV1['view']): Omit<SessionV1, 'kind' | 'v'> => ({ saved: '2026-12-20T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A0', name: 'A0', parts: ['A0.CSV:100:5'] }], edit: EDIT, view });
const enc = (o: unknown) => '#inl=' + Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (h: string) => JSON.parse(Buffer.from(h.slice(5).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

test('BL589: the session keeps the Runs map scale and the pair\'s P and N with K12\'s switches; only those on are written', () => {
  const view = { source: 'pair', pick: 31, chart: 'bits', half: false, one: true, diff: false, side: false, map: true, pn: true };
  const text = sessionText(base(view));
  assert.deepEqual(JSON.parse(text).view, { source: 'pair', pick: 31, chart: 'bits', one: true, map: true, pn: true });
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.deepEqual(r.value.view, { source: 'pair', pick: 31, chart: 'bits', one: true, map: true, pn: true });
  assert.equal(sessionText(r.value), text, 'written again byte for byte');
  // A K12 file (no map, no pn) reads as before.
  const k12 = parseSession(JSON.stringify({ kind: 'inl-dnl-session', v: 1, edit: {}, view: { source: null, pick: null, chart: 'runs', diff: true } }));
  assert.ok(k12.ok);
  assert.deepEqual(k12.value.view, { source: null, pick: null, chart: 'runs', diff: true });
});

test('BL589: the link carries the switches that are on (`w`); an older link has none; unknown words are left out', () => {
  const h = linkHash({ stages: EMPTY_STAGES, flagsIn: false, view: ['half', 'map', 'pn'] })!;
  assert.deepEqual(dec(h).w, ['half', 'map', 'pn']);
  const r = parseLinkHash(h);
  assert.ok(r && r.ok);
  assert.deepEqual(r.value.view, ['half', 'map', 'pn']);
  // None on: no `w`, so the receiver keeps its own.
  const none = linkHash({ stages: EMPTY_STAGES, flagsIn: false, view: [] })!;
  assert.equal(dec(none).w, undefined);
  const old = parseLinkHash(enc({ v: 1, stages: {} }));
  assert.ok(old && old.ok);
  assert.equal(old.value.view, undefined);
  // A newer page's word is dropped, the known ones kept once.
  const newer = parseLinkHash(enc({ v: 1, stages: {}, w: ['map', 'zoom3d', 'map'] }));
  assert.ok(newer && newer.ok);
  assert.deepEqual(newer.value.view, ['map']);
  // Not a list of short words: refused with its path.
  const bad = parseLinkHash(enc({ v: 1, stages: {}, w: 'map' }));
  assert.ok(bad && bad.ok === false);
  assert.match(bad.why, /^link\.w/);
  const bad2 = parseLinkHash(enc({ v: 1, stages: {}, w: [3] }));
  assert.ok(bad2 && bad2.ok === false);
  assert.match(bad2.why, /^link\.w\[0\]/);
});

// ---- BL585 ----

function pooledPair() {
  const spec = ownerPairSpec({ codes: 16, dwell: 120, runs: 3, filesPerLog: 1 });
  spec.p.drift = undefined;
  const { p, n } = synthPair(spec);
  const side = (truth: SynthLogTruth): PairSide => {
    const view = synthView(truth);
    const mask = selectionMask(view, defaultSelection());
    const steps = detectSteps(view, mask);
    return { view, steps, levels: findLevels(steps), mask };
  };
  const sp = side(p.truth);
  const sn = side(n.truth);
  return analysePairLinearity(sp, sn, analysePair(sp, sn), { assume: true, differential: 'pooled' });
}

test('BL585: the pair pooled separately overlays its per-run results on the Runs chart, each P run with its N run', () => {
  const pl = pooledPair();
  assert.ok(pl.pooled && pl.pooledRuns.length >= 2, `${pl.pooledRuns.length} pooled runs`);
  const src = pooledRunsSource(pl)!;
  assert.ok(src);
  assert.equal(src.table, pl.pooled);
  const d = runsData(src, '95', (r) => `Run ${r + 1} · N run ${src.nRun.get(r)! + 1}`)!;
  const inc = pl.pooledRuns.filter((r) => r.included);
  assert.equal(d.runs.length, inc.length);
  assert.deepEqual(d.runs.map((r) => r.run), inc.map((r) => r.pRun));
  assert.equal(d.runs[0].name, `Run ${inc[0].pRun + 1} · N run ${inc[0].nRun + 1}`);
  // Each run's line is its own per-run table on the pooled line (runInl), the pooled one being the table shown.
  const pooled = resultsSeries(pl.pooled!, '95')!;
  for (const [k, r] of d.runs.entries()) {
    const want = runInl(pooled, { run: inc[k].pRun, included: true, full: true, dwellClass: 0, table: inc[k].table, fit: { a: 0, b: 1, codes: 0, fitted: false } });
    assert.deepEqual(Array.from(r.inl), Array.from(want));
    assert.ok(r.inl.some(Number.isFinite), 'a line drawn');
  }
  assert.equal(pooledRunsSource({ pooled: null, pooledRuns: [] }), null);
});

// ---- BL586 ----

test('BL586: a limit in % FS with no ideal line says it is of the measured span, in the headline\'s words and the rail\'s tooltip', () => {
  const en = TRANSLATIONS.en as Record<string, string>;
  const T: HeadWords = (k, v) => (en[k] ?? k).replace(/\{(\w+)\}/g, (m, n: string) => (v && n in v ? String(v[n]) : m));
  const lim: Limits = { inl: 0.05, dnl: null, inlForm: { unit: 'pctfs' } };
  const rows = (fs: string): HeadRows => ({
    kind: 'dac', limits: lim,
    tiles: [
      { k: 'inl', label: 'Max |INL|', value: '0.30 LSB', data: { value: '0.3', code: '5', prev: '4' } },
      { k: 'lsb', label: 'LSB', value: '97.7 mV', data: { value: '0.0977', fs } },
      { k: 'limits', label: 'Limits', value: 'Pass', data: { state: 'pass', 'inl-fails': '0', 'dnl-fails': '0', checked: '64' } },
    ],
  });
  const span = en['inl.unit.pctSpan'];
  assert.ok(span && !span.includes('{'));
  const measured = tileView(T, rows('measured'), { fig: 'inl' });
  assert.ok(measured.limit?.includes(span), measured.limit ?? '');
  assert.equal(measured.limitShort, '± 0.05 % FS', 'the sub-line stays short');
  const typed = tileView(T, rows('typed'), { fig: 'inl' });
  assert.ok(typed.limit && !typed.limit.includes(span), typed.limit ?? '');
  // In LSB the span does not matter.
  const lsb = tileView(T, { ...rows('measured'), limits: { inl: 0.5, dnl: null } }, { fig: 'inl' });
  assert.ok(lsb.limit && !lsb.limit.includes(span));
  assert.equal(pctSpan({ fullScaleFrom: 'measured' }, lim), true);
  assert.equal(pctSpan({ fullScaleFrom: 'assumed' }, lim), false);
  assert.equal(pctSpan({ fullScaleFrom: 'measured' }, { inl: 0.5, dnl: null }), false);
  // Norwegian has the word too.
  assert.ok((TRANSLATIONS.nb as Record<string, string>)['inl.unit.pctSpan']);
});

// ---- BL595 ----

/** A 3-bit line at codes 0…7 with LSB `q` volts (full scale 8q), the mid-scale step 0.2 LSB short. */
function lineTable(q: number): LinearityTable {
  const codes = [0, 1, 2, 3, 4, 5, 6, 7];
  const value = (c: number) => (c - (c >= 4 ? 0.2 : 0)) * q;
  const levels = codes.map((code) => ({ code, value: value(code), u: 1e-6, readings: 100, visits: 2, runs: 2 }));
  const steps = codes.slice(1).map((code, i) => ({ code, prevCode: codes[i], span: 1, gap: false, deltaV: value(code) - value(codes[i]) }));
  const lsb = (value(7) - value(0)) / 7;
  const inl = Float64Array.from(codes, (c) => (value(c) - value(0) - c * lsb) / lsb);
  const dnl = Float64Array.from(steps, (st) => st.deltaV / lsb - 1);
  const line = { kind: 'terminal', lsb, offsetV: 0, dnl, dnlU: dnl.map(() => 0.01), inl, inlU: inl.map(() => 0.01), inlPctFs: inl, dnlK: dnl.map(() => 2), inlK: inl.map(() => 2), dnlDrift: null, inlDrift: null, maxDnl: null, maxInl: null, rmsDnl: 0 };
  return { levels, steps, chosen: line, terminal: line, best: null, ideal: null, fullScaleV: 8 * q, fullScaleFrom: 'typed' } as unknown as LinearityTable;
}
const WORDS = { code: 'Code', inl: 'INL', diff: 'Run − pooled (LSB)', pooled: 'Pooled', level: 'Level', time: 'Time', clock: 'Clock time', cm: 'Common mode', cmNote: 'median', driftTitle: '', map: 'Run − pooled', noRuns: 'No runs' };

test('BL595: each line in V by its own LSB with the source\'s prefix, % FS by its own full scale; LSB stays as it was', () => {
  const p = lineTable(0.1);
  const n = lineTable(0.05);
  const v = compareUnitOf('v', p, [p, n])!;
  assert.equal(v.label, 'mV');
  assert.ok(Math.abs(v.k - Math.abs(p.chosen!.lsb) * 1e3) < 1e-12);
  assert.ok(Math.abs(v.lineK[1] - Math.abs(n.chosen!.lsb) * 1e3) < 1e-12, 'N by its own LSB, in mV');
  const pc = compareUnitOf('pctfs', p, [p, n])!;
  assert.equal(pc.label, '% FS');
  assert.ok(Math.abs(pc.lineK[1] - (100 * Math.abs(n.chosen!.lsb)) / n.fullScaleV) < 1e-12);
  assert.equal(compareUnitOf('lsb', p, [p, n]), null);
  // A line without a line: the chart stays in LSB.
  assert.equal(compareUnitOf('v', p, [p, null]), null);
  // The data: Pair-like lines and a Runs set scaled, the volts of the spread kept.
  const sp = resultsSeries(p, '95')!;
  const sn = resultsSeries(n, '95')!;
  const runs = runsData({ table: p, runs: [{ run: 0, included: true, full: true, dwellClass: 0, table: lineTable(0.1001), fit: { a: 0, b: 1, codes: 8, fitted: false } }] } as unknown as RunsSource, '95', (r) => `Run ${r + 1}`)!;
  const d = { runs, lines: [lineOfSeries(sp, 'P', '#000'), lineOfSeries(sn, 'N', '#111')] };
  const before = { inl: Array.from(sn.inl), spreadV: runs.spreadV, maxAbs: runs.maxAbs };
  compareInUnit(d as Parameters<typeof compareInUnit>[0], 'v', p, [p, n], p);
  const du = (d as { unit?: { label: string; k: number; lineK: number[] } }).unit!;
  assert.equal(du.label, 'mV');
  for (let i = 0; i < 8; i++) assert.ok(Math.abs(d.lines[1].values[i] - before.inl[i] * Math.abs(n.chosen!.lsb) * 1e3) < 1e-9, `N at code ${i} in mV`);
  assert.deepEqual(Array.from(sn.inl), before.inl, 'the series itself left in LSB');
  assert.ok(Math.abs(d.runs.maxAbs - before.maxAbs * du.k) < 1e-12);
  assert.equal(d.runs.spreadV, before.spreadV, 'volts stay volts');
});

test('BL595: the chart draws the guides at each panel\'s LSB, the limit at the source\'s, a per-range limit as its path, named in the unit', () => {
  const p = lineTable(0.1);
  const n = lineTable(0.05);
  const sp = resultsSeries(p, '95')!;
  const sn = resultsSeries(n, '95')!;
  const k = [0.1 * 1e3 * 0.9714285714285714, 0.05 * 1e3 * 0.9714285714285714];
  const lines = [scaledLine(lineOfSeries(sp, 'P', '#000', false, false, 'p'), k[0]), scaledLine(lineOfSeries(sn, 'N', '#111', false, false, 'n'), k[1]), scaledLine(lineOfSeries(sp, 'P − N', '#222', true, true, 'diff'), k[0])];
  const input: CompareInput = { width: 900, height: 400, kind: 'pair', theme: LIGHT_THEME, guides: { half: false, one: true, inlLimit: 0.5 }, pick: null, hover: null, words: WORDS, lines, side: true, unit: { label: 'mV', k: k[0], panelK: [k[0], k[1], k[0]] } };
  const c = compareList(input);
  assert.equal(c.traces.find((q) => q.id === 'limit')?.label, `±${+(0.5 * k[0]).toPrecision(4)} mV`);
  const spec = compareSpec(input);
  const lineP = spec.panels.filter((q) => q.yLabel.includes('INL') || q.series.some((s) => s.trace === 'p' || s.trace === 'n' || s.trace === 'diff'));
  assert.equal(lineP.length, 3);
  assert.match(spec.panels[0].yLabel, /INL \(mV\)/);
  const ys = (pn: number, id: string) => (spec.panels[pn].series.find((s) => s.trace === id && s.kind === 'hline') as unknown as { y: number[] } | undefined)?.y;
  assert.deepEqual(ys(0, 'one'), [k[0], -k[0]]);
  assert.deepEqual(ys(1, 'one'), [k[1], -k[1]], 'N\'s panel at N\'s own LSB');
  assert.deepEqual(ys(1, 'limit'), [0.5 * k[0], -0.5 * k[0]], 'the limit at the source\'s');
  // A limit per code range (rows): a ± path on every panel, in the unit, named by the page.
  const path = limitPath({ inl: null, dnl: null, inlForm: { rows: [{ from: 0, to: 3, v: 0.25 }, { from: 4, to: 7, v: 0.5 }] } }, 'inl', Float64Array.from([0, 1, 2, 3, 4, 5, 6, 7]), p.chosen!.lsb, p.fullScaleV)!;
  assert.ok(path);
  const named = { ...path, name: 'Limit per code range (LSB)' };
  const withPath: CompareInput = { ...input, guides: { half: false, one: false, inlPath: named } };
  const c2 = compareList(withPath);
  assert.equal(c2.traces.find((q) => q.id === 'limit')?.label, 'Limit per code range (LSB)');
  const spec2 = compareSpec(withPath);
  const pl = spec2.panels[0].series.find((s) => s.trace === 'limit') as unknown as { kind: string; y: number[] } | undefined;
  assert.equal(pl?.kind, 'line');
  assert.ok(Math.abs(Math.max(...pl!.y) - 0.5 * k[0]) < 1e-9, 'the path\'s largest value in mV');
  // The layout leaves room for it.
  assert.ok(compareLayout(withPath).panels[0].y1 >= 0.5 * k[0]);
  // Runs' differences take no limit.
  const runs = runsData({ table: p, runs: [{ run: 0, included: true, full: true, dwellClass: 0, table: lineTable(0.1001), fit: { a: 0, b: 1, codes: 8, fitted: false } }] } as unknown as RunsSource, '95', (r) => `Run ${r + 1}`)!;
  const diffIn: CompareInput = { ...withPath, kind: 'runs', runs: scaledRuns(runs, k[0], 'mV'), lines: [], side: false, diffView: true };
  assert.equal(compareList(diffIn).traces.find((q) => q.id === 'limit'), undefined);
  assert.match(compareSpec(diffIn).panels[0].yLabel, /\(mV\)/);
});
