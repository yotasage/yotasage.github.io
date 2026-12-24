// Step L12b of docs/inl-dnl/milestones.md: the Drift model and Auxiliary charts, the INL chart's comparison overlay,
// the linked-logs fixture, the page's links into settings and their reading back from a session.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DisplayList } from '../../plotter/scene/list';
import { analyseDrift, withTimes } from '../drift';
import { findLevels } from '../levels';
import { analyseLinearity, levelRecords, runMeta } from '../linearity';
import { auxiliaryFit } from '../reference';
import { defaultSelection, selectionMask } from '../selection';
import { detectSteps } from '../steps';
import { linkedFixtureParts, synthLog, synthView, type SynthLogSpec } from '../synth';
import { checkSettings, type InlSettingsV1 } from '../worker/protocol';
import { readEdit } from '../export/session';
import { applyLinks, linkedLogs } from '../../../components/Inl/links';
import { applyStages, EMPTY_STAGES } from '../../../components/Inl/stageEdit';
import { auxCodeOf, auxList, driftIndexAt, driftModelData, driftModelLayout, driftModelList } from './driftfit';
import { resultsList, resultsSeries } from './results';
import { LIGHT_THEME } from './theme';
import { en } from '../../ui/i18n/inlDrift';
import { nb } from '../../ui/i18n/inlDriftNb';

const spec: SynthLogSpec = {
  name: 'D', seed: 7, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
  dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
  steps: [1, -1, 1, -1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 40 })),
  noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: { codePoly: { offsetV: [2e-3, -0.6e-3], gainV: [8e-6] } }, settleTauS: 0.05,
};

function analysed() {
  const view = synthView(synthLog(spec).truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(steps);
  const pooled = analyseLinearity(steps, levels, {});
  const recs = withTimes(levelRecords(steps, levels), (v) => (steps.visits[v].startMs + steps.visits[v].endMs) / 2);
  const drift = analyseDrift(recs, runMeta(levels), {}, pooled, { runChange: 'none' }, levels.settings.codeStep);
  return { view, steps, levels, pooled, drift, recs };
}

const words = { time: 'Time (h)', o: 'o(t) (V)', g: 'g(t) (µV per code)', tRef: 'tRef', run: (n: number) => `run ${n}` };
const texts = (list: DisplayList): string[] => {
  const out: string[] = [];
  for (const it of walkItems(list.items)) if (it.k === 'text') out.push(it.text);
  return out;
};

test('drift model chart: o(t) and g(t) with their bands, the runs and tRef; hover finds the nearest point', () => {
  const { drift, levels } = analysed();
  assert.equal(drift.offsetDegree, 2);
  assert.equal(drift.gainDegree, 1);
  const d = driftModelData(drift, levels.runs, '95')!;
  assert.ok(d);
  assert.equal(d.runs.length, 4);
  assert.ok(Math.abs(d.oBar[3] - 1.96 * drift.curve.oU[3]) < 1e-15);
  assert.ok(Math.abs(d.g[5] - drift.curve.g[5] * 1e6) < 1e-9);
  const c = driftModelList({ width: 760, height: 440, data: d, theme: LIGHT_THEME, colour: '#0072B2', words, hover: 10 });
  assert.equal(c.bands, 2);
  assert.equal(c.runs, 4);
  assert.equal(c.points, 2 * d.tH.length);
  const tx = texts(c.list);
  for (const w of ['run 1', 'run 4', 'tRef', 'Time (h)']) assert.ok(tx.includes(w), `${w} in ${tx.join('|')}`);
  const L = driftModelLayout(d, 760, 440);
  const i = driftIndexAt(L, d, L.plotX + L.plotW);
  assert.equal(i, d.tH.length - 1);
  assert.equal(driftIndexAt(L, d, 2), -1);
  // The fixture's spread falls from hundreds of µV to a few.
  assert.ok(drift.before.rmsV > 300e-6 && drift.after.rmsV < 5e-6, `${drift.before.rmsV} → ${drift.after.rmsV}`);
});

test('INL chart: the other INL drawn faint and named, the y range widened by the page', () => {
  const { drift, pooled } = analysed();
  const s = resultsSeries(drift.linearity.table, '95')!;
  const o = resultsSeries(pooled.table, '95')!;
  const base = { width: 640, height: 360, kind: 'inl' as const, series: s, theme: LIGHT_THEME, colour: '#0072B2', guides: { half: false, one: false }, pick: null, hover: null,
    words: { code: 'Code', level: 'Level', residual: 'Residual', inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: 'Count', line: 'line', majorCarry: 'carry' } };
  const a = resultsList(base);
  const b = resultsList({ ...base, compare: { series: o, label: 'pooled' } });
  assert.equal(a.compared, 0);
  assert.equal(b.compared, o.codes.length);
  assert.ok(texts(b.list).some((q) => q.includes('pooled')));
});

test('auxiliary chart: the picked code, else mid-scale; points and the fitted line', () => {
  const { steps, recs } = analysed();
  const seen = new Set<string>();
  const visits = [];
  for (const r of recs) {
    if (seen.has(`${r.visit} ${r.code}`)) continue;
    seen.add(`${r.visit} ${r.code}`);
    visits.push({ code: r.code, fromMs: steps.visits[r.visit].startMs, toMs: steps.visits[r.visit].endMs, mean: r.mean });
  }
  const parts = linkedFixtureParts();
  const tp = parts.find((p) => p.stem === 'T')!;
  const tv = { log: 'T', n: tp.values.length, values: tp.values, tMs: tp.tAbsMs!, timed: true, flags: tp.flags, flagNames: [], partStarts: Int32Array.of(0), partIds: [tp.id], intervalMs: 1000 };
  const aux = auxiliaryFit(visits, tv, { log: 'T', clock: null });
  const c = auxCodeOf(aux, 7)!;
  assert.equal(c.code, 7);
  assert.equal(auxCodeOf(aux, 999)!.code, 15);
  const ch = auxList({ width: 640, height: 360, code: c, theme: LIGHT_THEME, colour: '#0072B2', words: { x: 'T', y: 'Level', fit: 'fit' }, hover: 0 });
  assert.equal(ch.points, c.points.length);
  assert.equal(ch.line, Number.isFinite(c.slope));
  assert.ok(c.points.length >= 4);
});

test('linked-logs fixture: D, R, C, C2 and T, the code logs whole numbers that differ in one visit', () => {
  const parts = linkedFixtureParts();
  assert.deepEqual(parts.map((p) => p.stem), ['D', 'R', 'C', 'C2', 'T']);
  const c = parts[2].values;
  const c2 = parts[3].values;
  assert.ok(c.every((v) => Number.isInteger(v) && v >= 100 && v < 132));
  let diff = 0;
  for (let i = 0; i < c.length; i++) if (c[i] !== c2[i]) diff++;
  assert.ok(diff > 10 && diff < 60, `${diff} readings differ`);
});

test('links and the drift edit become settings the core accepts, and a session reads them back', () => {
  const ids = new Set(['D', 'R', 'C', 'T']);
  const links = { D: { reference: { log: 'R', mode: 'ratio' as const, offsetMs: 1500 }, codeLog: 'C', auxiliary: 'T' } };
  const used = linkedLogs(links, ids);
  assert.deepEqual([...used.keys()].sort(), ['C', 'R', 'T']);
  const s: InlSettingsV1 = { v: 1 };
  applyStages(s, { ...EMPTY_STAGES, linearity: { combine: 'normalised' }, drift: { use: true, offsetDegree: 3, gainDegree: null } });
  applyLinks(s, links, ids);
  assert.equal(checkSettings(s), null);
  assert.deepEqual(s.only, ['D']);
  assert.equal(s.linearity?.combine, undefined);
  assert.deepEqual(s.drift, { offsetDegree: 3 });
  assert.equal(s.logs?.D.reference?.clock?.offsetMs, 1500);
  assert.equal(s.logs?.D.codeLog?.log, 'C');
  const e = readEdit({ stages: { drift: { use: true, offsetDegree: 2, gainDegree: null } }, links }, 'edit');
  assert.deepEqual(e.stages.drift, { use: true, offsetDegree: 2, gainDegree: null });
  assert.deepEqual(e.links, links);
  // K24b (BL293, BL296): the clocks, the match and the largest gap.
  const more = { D: { reference: { log: 'R', mode: 'ratio' as const, offsetMs: 0, fit: true, match: 'nearest' as const, maxGapS: 12 }, codeLog: 'C', auxiliary: 'T', codeClock: { offsetMs: -2000, fit: true }, auxClock: { offsetMs: 0, fit: true } } };
  const s2: InlSettingsV1 = { v: 1 };
  applyLinks(s2, more, ids);
  assert.equal(checkSettings(s2), null);
  assert.deepEqual(s2.logs?.D.reference, { log: 'R', mode: 'ratio', match: 'nearest', maxGapS: 12, clock: null, fit: true });
  assert.deepEqual([s2.logs?.D.codeLog?.fit, s2.logs?.D.codeLog?.clock?.offsetMs, s2.logs?.D.auxiliary?.fit], [true, -2000, true]);
  assert.deepEqual(readEdit({ links: more }, 'edit').links, more);
  assert.throws(() => readEdit({ links: { D: { reference: { log: 'R', match: 'far' } } } }, 'edit'), /nearest/);
  assert.throws(() => readEdit({ links: { D: { reference: { log: 'R', mode: 'sum' } } } }, 'edit'), /ratio or difference/);
  assert.throws(() => readEdit({ stages: { drift: { offsetDegree: 9 } } }, 'edit'), /offsetDegree/);
});

test('drift words: English and Norwegian have the same keys and placeholders', () => {
  for (const k of Object.keys(en) as Array<keyof typeof en>) {
    const ph = (q: string) => (q.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(ph(nb[k]), ph(en[k]), k);
  }
});
