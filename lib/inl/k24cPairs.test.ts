// Step K24c, BL251: several P/N pairs at a time: which pairs a state gives (accepted, suggested, no log in two), ids that
// stay a pair's own, every pair's numbers equal to it analysed alone, what a change reruns, the session file and link.
import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/i18nRegister/inl';
import { laneMetas, sweepLanes, absentPairTraces, type PairTrace } from '../../components/Inl/overviewLanes';
import { makePair, swapPair, unpair } from '../../components/Inl/pairSwap';
import { compareData } from '../../components/Inl/export/inputs/compare';
import { freeLogs, shownPair } from '../../components/Inl/logLook';
import { pairSource, resultSources, shownSource } from '../../components/Inl/resultSources';
import { EMPTY_EDIT, settingsFor, type InlEditState, type InlSession } from '../../components/Inl/useInlSession';
import { parseSession, sessionText } from './export/session';
import { twoDacs } from './k24cFixture';
import { furtherPairId, namedPairs, withPair } from './pairId';
import { isPairId } from './pairLane';
import { withoutRemoved } from './removed';
import { withTime } from './timeCorrection';
import type { LogInfo } from './worker/protocol';
import { InlCore } from './worker/core';

const t = ((k: string, v?: Record<string, unknown>) => `${k} ${Object.values(v ?? {}).join(' ')}`) as never;

async function page(pick: number[] = [0, 1, 2, 3]) {
  const core = new InlCore({ budgetMs: Infinity });
  const all = twoDacs().parts;
  const logs = core.addParts(pick.map((i) => all[i]));
  const h = { runs: {} as Record<string, number>, labels: [] as string[], x: null as unknown as InlSession, logs: logs.logs };
  const put = async (edit: InlEditState) => {
    const { settings, ...pair } = settingsFor(edit, logs.logs);
    const result = await core.analyse(settings);
    h.runs = Object.fromEntries(Object.entries(result.stats.stages).map(([k, s]) => [k, s.runs]));
    h.x = { phase: 'ready', logs, result, edit, view: edit, ...pair, commit: (l: string, e: InlEditState) => { h.labels.push(l); (h.x as { edit: InlEditState }).edit = e; (h.x as { view: InlEditState }).view = e; } } as unknown as InlSession;
    return h.x;
  };
  await put(EMPTY_EDIT);
  return { h, put };
}
const byName = (h: { logs: LogInfo[] }, n: string) => h.logs.find((l) => l.name === n)!;
const plain = (v: unknown) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'ms' || k === 'key' || k === 'colour' ? undefined : x instanceof Map ? [...x] : ArrayBuffer.isView(x) ? Array.from(x as Float64Array) : x)));

test('BL251: the suggestions: one at a time, never a log twice, past one that is not a pair; with two logs as before', async () => {
  const mk = (names: string[]) => names.map((name) => ({ id: `${name}.csv:1`, name }) as LogInfo);
  const of = (names: string[], e: Partial<InlEditState> = {}) => settingsFor({ ...EMPTY_EDIT, ...e }, mk(names)).pairs.map((q) => `${q.id} ${q.key.replaceAll('.csv:1', '')}${q.candidate ? '?' : ''}`);
  const P = (p: string, n: string, as?: string) => ({ p: `${p}.csv:1`, n: `${n}.csv:1`, ...(as ? { as } : {}) });
  assert.deepEqual(of(['B', 'A']), ['suggested A|B?']);
  assert.deepEqual(of(['A', 'B'], { dismissed: ['A.csv:1|B.csv:1'] }), []);
  assert.deepEqual(of(['A', 'B', 'C'], { pairs: [P('A', 'B')] }), ['pair A|B'], 'one log left: nothing to suggest');
  assert.deepEqual(of(['A', 'B', 'C', 'D']), ['suggested A|B?']);
  assert.deepEqual(of(['A', 'B', 'C', 'D'], { pairs: [P('A', 'B')] }), ['pair A|B', 'suggested C|D?']);
  assert.deepEqual(of(['A', 'B', 'C', 'D'], { pairs: [P('B', 'D')] }), ['pair B|D', 'suggested A|C?']);
  assert.deepEqual(of(['A', 'B', 'C', 'D'], { dismissed: ['A.csv:1|B.csv:1'] }), ['suggested C|D?']);
  assert.deepEqual(of(['A0', 'A3', 'B0', 'B3']), ['suggested A0|B0?'], 'the other half by its name');
  assert.deepEqual(of(['A0', 'A3', 'B0', 'B3'], { pairs: [P('A0', 'B0')] }), ['pair A0|B0', 'suggested A3|B3?']);
  // A list from elsewhere with a log in two pairs: the first keeps it. The first pair's id comes first.
  assert.deepEqual(of(['A', 'B', 'C', 'D'], { pairs: [P('A', 'B'), P('B', 'C', 'pair:k1:k2')], dismissed: ['C.csv:1|D.csv:1'] }), ['pair A|B']);
  assert.deepEqual(of(['A', 'B', 'C', 'D'], { pairs: [P('C', 'D', 'pair:k1:k2'), P('A', 'B')] }), ['pair A|B', 'pair:k1:k2 C|D']);
  // A log used as a reference is neither paired nor suggested.
  const links = { 'A.csv:1': { reference: { log: 'C.csv:1', mode: 'ratio' }, codeLog: null, auxiliary: null } } as never;
  assert.deepEqual(of(['A', 'B', 'C', 'D'], { pairs: [P('A', 'B')], links }), ['pair A|B']);
  const typed = settingsFor({ ...EMPTY_EDIT, pairs: [P('A', 'B'), P('C', 'D', 'pair:k1:k2')], stages: { ...EMPTY_EDIT.stages, ideal: { ...EMPTY_EDIT.stages.ideal, bits: 4, n: { bits: 5, fullScaleV: null, zeroV: null, divisor: null } } } }, mk(['A', 'B', 'C', 'D'])).settings;
  assert.deepEqual([typed.logs?.['B.csv:1'].typed?.bits, typed.logs?.['D.csv:1'].typed?.bits], [5, 5], 'N’s own ideal values are every N’s');
});

test('BL251: a pair’s id stays its own while others come and go', () => {
  const one = withPair([], 'A', 'B');
  assert.deepEqual(one, [{ p: 'A', n: 'B' }]);
  const two = withPair(one, 'C', 'D');
  const id = furtherPairId('C', 'D');
  assert.deepEqual(two, [{ p: 'A', n: 'B' }, { p: 'C', n: 'D', as: id }]);
  assert.ok(isPairId(id) && isPairId('pair') && !isPairId('pair:diff:["A","B"]') && !isPairId('A') && id.length < 40);
  // A log taken from a pair undoes that pair; the first free id is `pair` again.
  assert.deepEqual(withPair(two, 'B', 'C'), [{ p: 'B', n: 'C' }]);
  assert.deepEqual(withPair(two.slice(1), 'A', 'B'), [{ p: 'C', n: 'D', as: id }, { p: 'A', n: 'B' }]);
  assert.deepEqual(namedPairs([{ p: 'A', n: 'B' }, { p: 'C', n: 'D' }]), two, 'an older list without ids');
  assert.deepEqual(namedPairs(two), two);
});

test('BL251: two pairs at once give each the numbers it has alone, and every view names the right one', async () => {
  const { h, put } = await page();
  const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((n) => byName(h, n));
  makePair(h.x, t, A, B);
  await put(h.x.edit);
  assert.deepEqual(h.x.pairs!.map((q) => q.candidate), [false, true]);
  assert.deepEqual(freeLogs(h.x), [C, D]);
  makePair(h.x, t, C, D);
  await put(h.x.edit);
  assert.deepEqual([h.runs.steps, h.runs.pairs, h.runs.linearity], [0, 0, 0], 'the suggestion had it analysed');
  const cd = furtherPairId(C.id, D.id);
  const src = resultSources(h.x);
  assert.deepEqual(src.map((q) => q.id), ['pair', cd, A.id, B.id, C.id, D.id]);
  assert.deepEqual(src.slice(0, 2).map((q) => q.name), ['A − B', 'C − D']);
  assert.notEqual(src[0].colour, src[1].colour);
  assert.equal(shownSource(src, null)!.id, 'pair');
  for (const [k, pick] of [[0, [0, 1]], [1, [2, 3]]] as const) {
    const alone = await page([...pick]);
    makePair(alone.h.x, t, alone.h.logs[0], alone.h.logs[1]);
    await alone.put(alone.h.x.edit);
    const [a] = resultSources(alone.h.x);
    assert.equal(a.id, 'pair');
    assert.deepEqual(plain(src[k].table), plain(a.table));
    assert.deepEqual(plain(src[k].lin), plain(a.lin));
    assert.deepEqual(plain(src[k].bw), plain(a.bw));
    assert.equal(src[k].cm, a.cm);
    assert.deepEqual(plain(shownPair(h.x, src[k].id)!.pa.pair.value!.clock), plain(shownPair(alone.h.x)!.pa.pair.value!.clock));
    // The charts and files of the pair: Pair, Noise, the clocks.
    for (const kind of ['pair', 'noise', 'drift', 'updown'] as const) {
      const of = (x: InlSession, s: typeof src, q: (typeof src)[number]) => plain(compareData(kind, s, q, x, laneMetas(x), '95', null, t, {})!.lines);
      assert.deepEqual(of(h.x, src, src[k]), of(alone.h.x, resultSources(alone.h.x), a), kind);
    }
    const clocks = (x: InlSession, n: string) => plain(laneMetas(x).filter((g) => n.includes(g.name)).map((g) => [g.name, g.clock, g.onto]));
    assert.deepEqual(clocks(h.x, src[k].name), clocks(alone.h.x, src[k].name));
  }
  assert.deepEqual([src[4], src[3], src[1]].map((q) => pairSource(src, q)!.id), [cd, 'pair', cd], 'a log’s Pair chart is its own pair’s');
  const lines = compareData('logs', src, src[0], h.x, laneMetas(h.x), '95', null, t, {})!.lines;
  assert.deepEqual(lines.map((l) => l.id), ['diff', 'diff:2', `log:${A.id}`, `log:${B.id}`, `log:${C.id}`, `log:${D.id}`]);
  // The Sweep: a lane per pair, the rest offered, each with ids of its own.
  const metas = laneMetas(h.x);
  const cm = (p: string, n: string) => `cm ${p} ${n}`;
  const lanes = sweepLanes(h.x, metas, (id) => id.startsWith('diff'), cm);
  assert.deepEqual(lanes.map((m) => [m.trace, m.name]), [['diff', 'A − B'], ['diff:2', 'C − D']]);
  assert.deepEqual(absentPairTraces(h.x, metas, lanes, cm).map((q) => q.id), ['p', 'n', 'cm', 'p:2', 'n:2', 'cm:2']);
  const all: Record<PairTrace, boolean> = { diff: true, p: true, n: false, cm: false };
  assert.deepEqual(sweepLanes(h.x, metas, all, cm).map((m) => m.name), ['A − B', 'A', 'C − D', 'C']);
});

test('BL251: one log’s change reruns its pair only; swap, unpair and a removed log leave the other pair alone', async () => {
  const { h, put } = await page();
  const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((n) => byName(h, n));
  makePair(h.x, t, A, B);
  makePair(h.x, t, C, D);
  await put(h.x.edit);
  const cd = furtherPairId(C.id, D.id);
  const before = plain(resultSources(h.x)[1].table);
  await put({ ...h.x.edit, own: { [B.id]: { steps: { k: 9 } } } });
  assert.deepEqual([h.runs.steps, h.runs.levels, h.runs.pairs, h.runs.linearity], [1, 1, 1, 2]);
  swapPair(h.x, t, shownPair(h.x, cd)!.p, shownPair(h.x, cd)!.n);
  assert.deepEqual(h.x.edit.pairs, [{ p: A.id, n: B.id }, { p: D.id, n: C.id, as: cd }]);
  await put(h.x.edit);
  assert.equal(resultSources(h.x)[1].name, 'D − C');
  swapPair(h.x, t, D, C);
  unpair(h.x, t, A, B);
  assert.deepEqual(h.x.edit.pairs, [{ p: C.id, n: D.id, as: cd }]);
  await put(h.x.edit);
  const left = resultSources(h.x);
  assert.deepEqual([left[0].id, left[0].name, left.filter((q) => q.pnLogs).length], [cd, 'C − D', 1], 'what was kept for A − B is not C − D’s');
  assert.deepEqual(plain(left[0].table), before);
  // A log of a pair removed: that pair goes, the headline's reference to it too, the other stays.
  const e: InlEditState = { ...EMPTY_EDIT, pairs: [{ p: A.id, n: B.id }, { p: C.id, n: D.id, as: cd }], head: { tiles: [], reference: cd } as never };
  const v = withoutRemoved(e, [D.id]);
  assert.deepEqual([v.pairs, v.head!.reference], [[{ p: A.id, n: B.id }], undefined]);
  const w = withoutRemoved(e, [A.id]);
  assert.deepEqual([w.pairs, w.head!.reference], [[{ p: C.id, n: D.id, as: cd }], cd]);
  // A time correction of C moves the markers kept on C − D's clock, not A − B's.
  const mark = (code: number) => [{ id: 'm', kind: 'marker', subplot: 'main', trace: 'o', code, color: null }];
  const notes = { [`drift:${cd}`]: mark(C.startMs! + 1000), 'drift:pair': mark(A.startMs! + 1000) };
  const moved = withTime({ ...e, plots: { views: {}, looks: {}, notes } as never }, h.logs, C.id, { factor: 1, offsetMs: 5000 }).plots!.notes as unknown as Record<string, Array<{ code: number }>>;
  assert.deepEqual([moved[`drift:${cd}`][0].code - C.startMs!, moved['drift:pair'][0].code - A.startMs!], [6000, 1000]);
});

test('BL251: the session file keeps both pairs with their ids; an older file reads as before', () => {
  const text = (pairs: InlEditState['pairs']) => sessionText({ saved: '', files: [], logs: [], edit: { ...EMPTY_EDIT, pairs }, view: { source: null, pick: null } });
  const two = [{ p: 'A', n: 'B' }, { p: 'C', n: 'D', as: furtherPairId('C', 'D') }];
  const s = parseSession(text(two));
  assert.ok(s.ok);
  assert.deepEqual(s.value.edit.pairs, two);
  const old = parseSession(text([{ p: 'A', n: 'B' }]));
  assert.ok(old.ok);
  assert.deepEqual(old.value.edit.pairs, [{ p: 'A', n: 'B' }]);
  const bad = parseSession(text([{ p: 'A', n: 'B', as: 'x' }]));
  assert.ok(!bad.ok && /pairs\[0\]\.as/.test((bad as { why: string }).why));
});
