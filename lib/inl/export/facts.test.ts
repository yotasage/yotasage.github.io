/** K27c (BL705): what a source can give, for Add figure ▾ (components/Inl/export/inputs/facts.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sourceFacts } from '../../../components/Inl/export/inputs/facts';
import type { ResultSource } from '../../../components/Inl/resultSources';
import type { InlSession } from '../../../components/Inl/useInlSession';
import { kindsFor } from '../exportTab/catalog';

const x = { logs: { logs: [], parts: [] }, result: { logs: [] } } as unknown as InlSession;
const pair = (pairLin: object, lin: object | null = null) => ({ id: 'pair', name: 'A − B', table: { levels: [{}, {}, {}] }, lin, pairLin }) as unknown as ResultSource;
const offered = (s: ResultSource) => {
  const [dac] = sourceFacts(x, [s], []);
  return { runs: dac.facts.runs, on: kindsFor(dac.facts).filter((k) => ['runs', 'updown', 'runs-updown', 'runs-csv'].includes(k.kind) && k.available).map((k) => k.kind) };
};
const ALL = ['runs', 'updown', 'runs-updown', 'runs-csv'];

test('BL705: a pair pooled separately offers Runs, Up/down and the Runs CSV from its per-run results', () => {
  const run = { pRun: 0, nRun: 0, included: true, full: true, table: { levels: [] } };
  assert.deepEqual(offered(pair({ pooled: { levels: [] }, pooledRuns: [run, { ...run, pRun: 1, nRun: 1 }] })), { runs: 2, on: ALL });
  assert.deepEqual(offered(pair({ pooled: { levels: [] }, pooledRuns: [] })), { runs: 0, on: [] }, 'no run of its own: still not');
  assert.deepEqual(offered(pair({}, { runs: [1, 2, 3] })), { runs: 3, on: ALL }, 'a matched pair as before');
});
