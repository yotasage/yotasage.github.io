// Step K27a (docs/inl-dnl/backlog-sweep.md; BL801, BL800, BL881, BL891, BL463): the words of % FS of the measured span in
// the Codes table's file heads and the Limits tile; Up/down for a pair whose differential is pooled separately.
import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/i18nRegister/inl';
import '../ui/i18nRegister/inlLater';
import { translate } from '../ui/i18nCore';
import type { TFunc } from '../ui/i18n';
import { codesHead, codesText } from './export/tables';
import type { LinearityTable } from './linearityTypes';
import { summaryTiles } from '../../components/Inl/ResultTiles';
import { PAIR_SOURCE, resultSources, type ResultSource } from '../../components/Inl/resultSources';
import { compareData } from '../../components/Inl/export/inputs/compare';
import { EMPTY_STAGES } from '../../components/Inl/stageEdit';
import { EMPTY_EDIT, settingsFor, type InlEditState, type InlSession } from '../../components/Inl/useInlSession';
import { runInl } from './chart/compareData';
import { resultsSeries } from './chart/results';
import { synthPair, synthPart, type SynthLogSpec } from './synth';
import { InlCore } from './worker/core';

const t: TFunc = (k, v) => translate('en', k, v);

// ---- BL801 ----

test('BL801: the Codes files and the Limits tile say % FS is of the measured span when no ideal line is used', () => {
  const head = codesHead(false, '95', 'pctfs', true);
  assert.deepEqual(head.filter((h) => h.includes('% FS')).map((h) => h.replace(' (% FS of the measured span)', '')), ['DNL', 'DNL U95', 'INL end-point', 'INL best fit', 'INL U95']);
  // Volts and LSB have no full scale in them; a typed or assumed full scale keeps the plain unit.
  assert.deepEqual(codesHead(false, '95', 'v', true), codesHead(false, '95', 'v'));
  assert.deepEqual(codesHead(false, '95', 'lsb', true), codesHead(false, '95'));
  assert.ok(codesHead(true, '95', 'pctfs').includes('DNL (% FS)'));
  assert.match(codesText([], false, 'u', ',', 'pctfs', undefined, true), /,DNL \(% FS of the measured span\),/);

  const line = { kind: 'terminal', lsb: 0.1, offsetV: 0, dnl: [0], dnlU: [0.01], dnlK: [2], inl: [0, 0], inlU: [0.01, 0.01], inlK: [2, 2], maxDnl: null, maxInl: null, rmsDnl: 0 };
  const table = (from: string) => ({ levels: [{ code: 0, value: 0 }, { code: 1, value: 0.1 }], steps: [{ code: 1, prevCode: 0 }], chosen: line, terminal: line, best: null, ideal: null, fullScaleV: 0.2, fullScaleFrom: from, monotonic: 'monotonic', nonMonotonicAt: [] }) as unknown as LinearityTable;
  const title = (from: string, unit?: 'pctfs') => summaryTiles(t, { id: 'a', log: 'a', name: 'A', table: table(from), lin: null, runsUsed: null, readings: 2 } as unknown as ResultSource, '95', null, { inl: 0.5, dnl: null, ...(unit ? { inlForm: { unit } } : {}) }).find((q) => q.k === 'limits')!.title!;
  const words = t('inl.unit.pctSpan');
  assert.ok(title('measured', 'pctfs').endsWith(words), title('measured', 'pctfs'));
  assert.ok(!title('typed', 'pctfs').includes(words));
  assert.ok(!title('measured').includes(words), 'a limit in LSB does not depend on the span');
});

// ---- BL800 ----

/** A mirrored pair of 16 codes over four runs, up and down in turn, P's output 0.4 LSB higher going up. */
async function upDownPair(): Promise<{ x: InlSession; pair: ResultSource; lsbV: number }> {
  const lsbV = 0.05;
  const p: SynthLogSpec = {
    name: 'U', seed: 5, startMs: new Date(2026, 11, 1, 9).getTime(), intervalMs: 1000, noise: { whiteV: 3e-5, ppm: 0, flickerV: 0 }, settleTauS: 0.05, transitional: 0,
    dac: { codes: 16, zeroV: 0, lsbV, randomLsb: 0.1, seed: 6 },
    steps: ([1, -1, 1, -1] as const).map((dir) => ({ kind: 'run' as const, dir, dwell: 40 })),
    runShifts: [{ offsetV: 0.2 * lsbV }, { offsetV: -0.2 * lsbV }, { offsetV: 0.2 * lsbV }, { offsetV: -0.2 * lsbV }],
  };
  const { p: P, n: N } = synthPair({ p, n: { name: 'V', seed: 9, dac: { codes: 16, zeroV: 0, lsbV, randomLsb: 0.1, seed: 8 }, runShifts: [] }, cmV: 0.4, corr: 0 });
  const core = new InlCore({ budgetMs: Infinity });
  const logs = core.addParts([synthPart(P.truth), synthPart(N.truth)]);
  const [a, b] = logs.logs;
  const edit = { ...EMPTY_EDIT, pairs: [{ p: a.id, n: b.id }], stages: { ...EMPTY_STAGES, linearity: { differential: 'pooled' } } } as InlEditState;
  const { settings, pairKey } = settingsFor(edit, logs.logs, new Set());
  const result = await core.analyse(settings);
  const x = { phase: 'ready', logs, result, busy: false, error: null, cancelled: false, adc: { ids: [], logs: {} }, noDac: false, host: 'page', edit, view: edit, pairKey, candidate: false, undoLabel: null, redoLabel: null } as unknown as InlSession;
  return { x, pair: resultSources(x).find((q) => q.id === PAIR_SOURCE)!, lsbV };
}

test('BL800: Up/down of a pair pooled separately is the mean of its per-run results by direction, with bars and the kept offset', async () => {
  const { x, pair, lsbV } = await upDownPair();
  assert.equal(pair.lin, null, 'pooled separately: no matched result on the source');
  const pl = pair.pairLin!;
  const inc = pl.pooledRuns.filter((r) => r.included);
  assert.equal(inc.length, 4);
  const srcs = resultSources(x);
  const base = compareData('updown', srcs, pair, x, [], '95', null, t)!;
  assert.deepEqual(base.lines.map((l) => l.id), ['up', 'down', 'diff']);
  // By hand: each run's INL on the pooled line, averaged by the direction of P's run.
  const pooled = resultsSeries(pl.pooled!, '95')!;
  const dirs = x.result!.logs.find((l) => l.log === pair.log)!.levels.value!.runs.map((r) => r.codeDirection);
  const mean = (d: number) => {
    const rows = inc.filter((r) => dirs[r.pRun] === d).map((r) => runInl(pooled, { run: r.pRun, included: true, full: true, dwellClass: 0, table: r.table, fit: { a: 0, b: 1, codes: 0, fitted: false } }));
    assert.equal(rows.length, 2);
    return Array.from(rows[0], (v, i) => (v + rows[1][i]) / 2);
  };
  const up = mean(1);
  const down = mean(-1);
  const line = (d: typeof base, id: string) => d.lines.find((l) => l.id === id)!;
  up.forEach((v, i) => assert.ok(Math.abs(line(base, 'diff').values[i] - (v - down[i])) < 1e-12));
  assert.match(base.note, /Pooled separately/);
  const kept = compareData('updown', srcs, pair, x, [], '95', null, t, { keepOffset: true, udBars: true })!;
  // P alone moves by 0.4 LSB between the directions; the differential's own LSB is twice a side's.
  const mid = Array.from(line(kept, 'diff').values).sort((p, q) => p - q)[8];
  assert.ok(Math.abs(mid * pooled.lsb - 0.4 * lsbV) < 0.02 * lsbV, `offset kept: ${(mid * pooled.lsb) / lsbV} LSB of a side`);
  assert.ok(Array.from(line(kept, 'diff').bars!).filter((v) => v > 0).length >= 12);
  assert.match(kept.note, /offset between directions/);
});
