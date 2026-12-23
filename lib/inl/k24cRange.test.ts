// Step K24c, BL255: a clock-time range of a log's own beside the shared one (components/Inl/rangeOps.ts): what each
// change reaches, a pair whose sides have different ranges, and the session file, link and time correction.
import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/i18nRegister/inl';
import { laneMetas, laneSelection, sweepLanes } from '../../components/Inl/overviewLanes';
import { commitOwnRange, commitSharedRange, ownRange, pairRangeNote, rangeOf, shareRange, sharedRange } from '../../components/Inl/rangeOps';
import { EMPTY_EDIT, settingsFor, type InlEditState, type InlSession } from '../../components/Inl/useInlSession';
import { linkHash, logKey, logsFromLink, parseLinkHash, parseSession, sessionText } from './export/session';
import { twoDacs } from './k24cFixture';
import { withTime } from './timeCorrection';
import { refTime } from './overview';
import { InlCore } from './worker/core';

const t = ((k: string, v?: Record<string, unknown>) => `${k} ${Object.values(v ?? {}).join(' ')}`) as never;

/** The page's state over the core, as useInlSession.ts holds it. */
async function page(even = false) {
  const core = new InlCore({ budgetMs: Infinity });
  const logs = core.addParts(twoDacs(60, even).parts.slice(0, 2));
  const [a, b] = logs.logs;
  const h = { runs: {} as Record<string, number>, labels: [] as string[], x: null as unknown as InlSession };
  const put = async (edit: InlEditState) => {
    const { settings, pairKey, candidate } = settingsFor(edit, logs.logs);
    const result = await core.analyse(settings);
    h.runs = Object.fromEntries(Object.entries(result.stats.stages).map(([k, s]) => [k, s.runs]));
    h.x = { phase: 'ready', logs, result, edit, view: edit, pairKey, candidate, commit: (l: string, e: InlEditState) => { h.labels.push(l); (h.x as { edit: InlEditState }).edit = e; } } as unknown as InlSession;
    return h.x;
  };
  await put({ ...EMPTY_EDIT, pairs: [{ p: a.id, n: b.id }] });
  return { h, a, b, put };
}

test('BL255: the shared range reaches every log without its own; a log goes back to it', async () => {
  const { h, a, b, put } = await page();
  const ms = laneMetas(h.x);
  const T0 = a.startMs!;
  commitSharedRange(h.x, t, ms, T0 + 60e3, T0 + 3000e3);
  assert.equal(h.x.edit.selections[a.id].own, undefined);
  commitOwnRange(h.x, t, [ms[1]], T0 + 600e3, T0 + 2400e3);
  assert.deepEqual([ownRange(h.x.edit, a.id), ownRange(h.x.edit, b.id)], [false, true]);
  const own = { ...h.x.edit.selections[b.id] };
  commitSharedRange(h.x, t, ms, T0 + 120e3, null);
  assert.deepEqual(h.x.edit.selections[b.id], own, 'B keeps its own');
  assert.ok(Math.abs(rangeOf(h.x, ms[0]).from! - (T0 + 120e3)) < 1e-3);
  assert.deepEqual(sharedRange(h.x, ms), rangeOf(h.x, ms[0]));
  // The A − B lane shows where both ranges meet.
  await put(h.x.edit);
  const diff = sweepLanes(h.x, laneMetas(h.x), { diff: true, p: false, n: false, cm: false }, () => '')[0];
  const r = laneSelection(h.x, diff).range;
  assert.ok(Math.abs(r.fromMs - (T0 + 600e3)) < 1 && Math.abs(r.toMs - (T0 + 2400e3)) < 1, JSON.stringify(r));
  shareRange(h.x, t, ms[1], ms);
  assert.equal(ownRange(h.x.edit, b.id), false);
  assert.ok(Math.abs(rangeOf(h.x, ms[1]).from! - (T0 + 120e3)) < 1e-3 && rangeOf(h.x, ms[1]).to === null);
});

test('BL255: a pair with different ranges uses the visits both have; one log\'s range reruns it and the pair alone', async () => {
  const { h, a, b, put } = await page();
  const all = h.x.result!.pairs[0].pair.value!;
  assert.equal(pairRangeNote(h.x, t), null);
  const T0 = a.startMs!;
  const from = T0 + 960e3;
  const to = T0 + 2880e3;
  commitOwnRange(h.x, t, [laneMetas(h.x)[1]], from, to);
  await put(h.x.edit);
  assert.deepEqual(['select', 'steps', 'levels', 'pairs', 'linearity'].map((s) => h.runs[s]), [1, 1, 1, 1, 2], 'B and A − B');
  const pr = h.x.result!.pairs[0].pair.value!;
  assert.ok(pr.pairs.length > 10 && pr.pairs.length < all.pairs.length, `${pr.pairs.length} of ${all.pairs.length}`);
  assert.ok(Math.abs(pr.clock.offsetMs - all.clock.offsetMs) < 50, 'the clock is found from the shorter side');
  const n = h.x.result!.logs.find((l) => l.log === b.id)!.steps.value!.visits;
  const p = h.x.result!.logs.find((l) => l.log === a.id)!.steps.value!.visits;
  for (const q of pr.pairs) {
    assert.ok(refTime(n[q.n].startMs, pr.clock, b.startMs!) >= from - 1500 && refTime(n[q.n].endMs, pr.clock, b.startMs!) <= to + 1500);
    assert.ok(p[q.p].endMs >= from - 1500 && p[q.p].startMs <= to + 1500);
  }
  assert.match(pairRangeNote(h.x, t)!, /pairMatched/);
  assert.doesNotMatch(pairRangeNote(h.x, t)!, /pairClock/);
  assert.match(pairRangeNote({ ...h.x, edit: { ...h.x.edit, stages: { ...h.x.edit.stages, linearity: { differential: 'pooled' } } } }, t)!, /pairPooled/);
});

test('BL255: a staircase that repeats alike fits a shorter side at more than one place, and the note says to check the clock', async () => {
  const { h, a, put } = await page(true);
  commitOwnRange(h.x, t, [laneMetas(h.x)[1]], a.startMs! + 600e3, a.startMs! + 2400e3);
  await put(h.x.edit);
  assert.match(pairRangeNote(h.x, t)!, /pairClock/);
});

test('BL255: session, link and time correction keep a range of the log\'s own; older files read without', async () => {
  const { h, a, b } = await page();
  const T0 = a.startMs!;
  commitOwnRange(h.x, t, [laneMetas(h.x)[1]], null, null);
  const e = h.x.edit;
  const text = sessionText({ saved: '', files: [], logs: [], edit: e, view: { source: null, pick: null } });
  const s = parseSession(text);
  assert.ok(s.ok);
  assert.deepEqual(s.value.edit.selections[b.id], { fromMs: null, toMs: null, exclusions: [], own: true });
  const o = parseSession(text.replace(/,\s*"own": true/, ''));
  assert.ok(o.ok && !('own' in o.value.edit.selections[b.id]));
  // A range of its own that is the whole log goes in the link too, since the shared one may be shorter.
  const link = parseLinkHash(linkHash({ stages: e.stages, flagsIn: false, logs: { [b.id]: { selection: e.selections[b.id] } } })!);
  assert.ok(link?.ok);
  assert.equal(link.value.logs![logKey(b.id)].selection!.own, true);
  assert.equal(logsFromLink(link.value.logs, [a.id, b.id], EMPTY_EDIT).selections[b.id].own, true);
  commitOwnRange(h.x, t, [laneMetas(h.x)[1]], T0 + 1000, T0 + 9000);
  const moved = withTime(h.x.edit, h.x.logs!.logs, b.id, { factor: 1, offsetMs: 5000 }).selections[b.id];
  assert.deepEqual([moved.own, moved.fromMs! - h.x.edit.selections[b.id].fromMs!], [true, 5000]);
});
