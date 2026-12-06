// Step X1 of docs/plotter/plan.md: the recent files' store (storage/recent.ts, recentStore.ts) on the in-memory
// database. Bounds (12 entries, the byte cap) and eviction oldest first; the thumbnail; hostile or damaged entries
// left out without a throw; through the core: a file added, opened again by a new core with the same samples, kept
// by the autosave's collect while the workspace no longer names it, removed and cleared with its chunks; the
// recent.* requests and the `recent` reply under the M1/M2 checks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fromWaveformDataset, type PlotDataset } from '../data/dataset';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { DataCore, type Surface } from '../worker/core';
import { checkRequest } from '../worker/checkRequest';
import { PROTOCOL_VERSION as v, checkReply, type Reply } from '../worker/protocol';
import { DATASETS, MemoryKv, SESSIONS } from './kv';
import { RECENT_KEY, RECENT_LIMITS, bound, bytesOf, checkRecentInfos, checkRecentList, thumbOf, type RecentEntry } from './recent';
import { RecentStore } from './recentStore';
import { WorkspaceStore } from './workspace';

(globalThis as Record<string, unknown>).ImageData ??= class {};

function capture(id: string, n: number, f = (i: number) => Math.sin(i / 50)): PlotDataset {
  return fromWaveformDataset(
    {
      id, name: id, runLabel: id, format: 'csv', xName: 'Time', xUnit: 's', warnings: [],
      x: Float64Array.from({ length: n }, (_, i) => i * 1e-6),
      channels: [
        { id: 'a', name: 'A', unit: 'V', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => f(i)) },
        { id: 'b', name: 'B', unit: 'A', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => (i % 100 < 50 ? 1 : 0)) },
      ],
    } as never,
    { precision: 'f64' }
  );
}

function entry(i: number, bytes = 1000): RecentEntry {
  return { id: `r${i}`, key: `d:${i}`, name: `f${i}.csv`, size: 10, format: 'csv', at: 1000 + i, rows: 5, channels: 1, bytes, thumb: { columns: 64, lanes: [new Uint8Array(128)] } };
}

test('bounds keep 12 entries and the byte cap, newest first', () => {
  const list = Array.from({ length: 20 }, (_, i) => entry(i));
  const b = bound(list);
  assert.equal(b.kept.length, RECENT_LIMITS.maxEntries);
  assert.deepEqual(b.kept.map((e) => e.id), list.slice(0, 12).map((e) => e.id));
  assert.equal(b.dropped.length, 8);
  const big = [entry(0, 100 << 20), entry(1, 100 << 20), entry(2, 100 << 20), entry(3, 10)];
  assert.deepEqual(bound(big).kept.map((e) => e.id), ['r0', 'r1', 'r3']);
});

test('the thumbnail is an envelope of up to four analog lanes', () => {
  const ds = capture('t', 10_000);
  const th = thumbOf(ds);
  assert.equal(th.columns, 64);
  assert.equal(th.lanes.length, 2);
  for (const l of th.lanes) {
    assert.equal(l.length, 128);
    for (let c = 0; c < 64; c++) assert.ok(l[2 * c] <= l[2 * c + 1] && l[2 * c + 1] <= 254);
  }
  // The square wave spans its whole range in every column; the sine reaches the top somewhere.
  assert.ok(th.lanes[1].every((x, i) => (i % 2 === 0 ? x === 0 : x === 254)));
  assert.ok(th.lanes[0].some((x) => x === 254));
  // A uniform axis is stored as t0 and dt: only the two channels count.
  assert.equal(bytesOf(ds), 10_000 * 8 * 2);
});

test('hostile or damaged lists are read as far as they are sound, never thrown on', () => {
  const good = entry(1);
  const bad: unknown[] = [
    null, 5, 'x', { ...good, id: '' }, { ...good, id: 'x'.repeat(201) }, { ...good, size: -1 }, { ...good, at: NaN }, { ...good, bytes: 2 ** 40 },
    { ...good, id: 'e1', thumb: { columns: 64, lanes: [new Uint8Array(3)] } }, { ...good, id: 'e2', thumb: { columns: 9e9, lanes: [] } },
    { ...good, id: 'e3', thumb: { columns: 64, lanes: Array(5).fill(new Uint8Array(128)) } }, { ...good, id: 'e4', thumb: { columns: 64, lanes: ['<svg>'] } },
    { ...good, id: 'e5', name: { toString: () => 'x' } }, { ...good, id: 'e6', key: 42 },
  ];
  assert.deepEqual(checkRecentList({ v: 1, entries: [...bad, good, good] }).map((e) => e.id), ['r1']);
  // An entry with a strange prototype comes back as a plain copy of its own fields.
  const odd = checkRecentList({ v: 1, entries: [{ ...good, id: 'e7', __proto__: { polluted: 1 } }] });
  assert.equal(odd.length, 1);
  assert.equal(Object.getPrototypeOf(odd[0]), Object.prototype);
  assert.equal((odd[0] as unknown as { polluted?: number }).polluted, undefined);
  for (const v of [undefined, null, 'recent', [], { v: 2, entries: [good] }, { v: 1, entries: 'x' }]) assert.deepEqual(checkRecentList(v), []);
  assert.equal(checkRecentInfos([good, { ...good, name: 7 }]).length, 1);
  assert.equal('key' in checkRecentInfos([good])[0], false);
});

function recordingSurface(width: number, height: number): Surface {
  const c = createRecordingCanvas(width, height, 1);
  return { ctx: c.getContext('2d'), frame: () => ({ width, height }) };
}

function harness(kv: MemoryKv | null) {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const core = new DataCore({ post: (m) => replies.push(m), surface: recordingSurface, schedule: (fn) => tasks.push(fn), storage: async () => kv });
  const of = <T extends Reply['type']>(type: T) => replies.filter((r) => r.type === type) as Array<Extract<Reply, { type: T }>>;
  const settle = async (done: () => boolean) => {
    for (let i = 0; i < 4000 && !done(); i++) {
      for (let n = 0; tasks.length > 0 && n < 1e6; n++) tasks.shift()?.();
      await new Promise((r) => setImmediate(r));
    }
    assert.ok(done(), 'settled');
  };
  let job = 100;
  /** Posts a request and waits for its `recent` or `error` reply. */
  const ask = async (msg: Record<string, unknown>): Promise<Reply> => {
    const j = ++job;
    const checked = checkRequest({ v, job: j, ...msg });
    assert.ok(checked.ok, checked.why);
    core.handle(checked.msg as never);
    let r: Reply | undefined;
    await settle(() => !!(r = replies.find((x) => (x.type === 'recent' || x.type === 'error') && (x as { job?: number }).job === j)));
    if (r?.type === 'recent') assert.ok(checkReply(r).ok, checkReply(r).why);
    return r as Reply;
  };
  return { core, of, ask, settle };
}

test('through the core: add, reopen in a new core, keep through collects, remove and clear', async () => {
  const kv = new MemoryKv();
  const a = harness(kv);
  const ds = capture('file-a', 3 * 131072 + 5);
  const preset = PLOTTER_PRESETS[0].build().datasets[0];
  a.core.handle({ v, type: 'dataset', dataset: ds });
  a.core.handle({ v, type: 'dataset', dataset: preset });
  // The workspace names both; the file goes to recent files under the same key (written once).
  a.core.handle({ v, type: 'store.save', job: 1, json: '{}', datasetIds: [ds.id, preset.id] });
  await a.settle(() => a.of('stored').length > 0);
  const writes = kv.writes;
  const added = (await a.ask({ type: 'recent.add', datasetId: ds.id, name: 'a.csv', size: 1234, format: 'csv' })) as Extract<Reply, { type: 'recent' }>;
  assert.equal(added.type, 'recent');
  assert.equal(added.added, true);
  assert.equal(kv.writes, writes, 'the autosave had stored it already');
  assert.equal(added.entries.length, 1);
  assert.equal(added.entries[0].name, 'a.csv');
  assert.equal(added.entries[0].thumb.lanes.length, 2);
  // The page's workspace drops the file: the collect keeps it for recent files.
  a.core.handle({ v, type: 'store.save', job: 2, json: '{}', datasetIds: [preset.id] });
  await a.settle(() => a.of('stored').length > 1);
  const arraysWithFile = kv.arrays().size;
  // A new core (a new page, same profile): the entry opens with the same samples.
  const b = harness(kv);
  b.core.handle({ v, type: 'store.restore', job: 3, legacy: [] });
  await b.settle(() => b.of('restored').length > 0);
  const list = (await b.ask({ type: 'recent.list' })) as Extract<Reply, { type: 'recent' }>;
  assert.equal(list.entries.length, 1);
  const opened = (await b.ask({ type: 'recent.open', id: list.entries[0].id })) as Extract<Reply, { type: 'recent' }>;
  assert.equal(opened.opened, ds.id);
  const back = b.core.dataset(ds.id) as PlotDataset;
  assert.deepEqual([...back.channels[0].values], [...ds.channels[0].values]);
  assert.ok(b.of('meta').some((m) => m.meta.id === ds.id));
  // Opened again while open: an id of its own.
  const again = (await b.ask({ type: 'recent.open', id: list.entries[0].id })) as Extract<Reply, { type: 'recent' }>;
  assert.notEqual(again.opened, ds.id);
  // The renamed dataset is drawn: a trace on it resolves in the core.
  const pf = PLOTTER_PRESETS[0].build();
  const tr = { ...pf.traces[0], id: 'tr-again', datasetId: again.opened as string, channelId: ds.channels[0].id };
  b.core.handle({ v, type: 'remove', datasetId: ds.id });
  b.core.handle({ v, type: 'doc', rev: 1, figure: pf.figure, traces: [tr], isSiteDark: false });
  assert.match(again.opened as string, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(b.core.traces().length, 1, 'the reopened dataset resolves');
  // The same file added again replaces its entry; a second file goes on top.
  await b.ask({ type: 'recent.add', datasetId: ds.id, name: 'a.csv', size: 1234, format: 'csv' });
  b.core.handle({ v, type: 'dataset', dataset: capture('file-b', 1000) });
  const two = (await b.ask({ type: 'recent.add', datasetId: 'file-b', name: 'b.csv', size: 99, format: 'csv' })) as Extract<Reply, { type: 'recent' }>;
  assert.deepEqual(two.entries.map((e) => e.name), ['b.csv', 'a.csv']);
  // Remove one, then clear: the chunks go with them (the workspace's preset stays).
  b.core.handle({ v, type: 'store.save', job: 4, json: '{}', datasetIds: [preset.id] });
  await b.settle(() => b.of('stored').length > 0);
  const one = (await b.ask({ type: 'recent.remove', id: two.entries[0].id })) as Extract<Reply, { type: 'recent' }>;
  assert.deepEqual(one.entries.map((e) => e.name), ['a.csv']);
  assert.equal(kv.arrays().size, arraysWithFile);
  const none = (await b.ask({ type: 'recent.remove', id: null })) as Extract<Reply, { type: 'recent' }>;
  assert.equal(none.entries.length, 0);
  assert.ok(kv.arrays().size < arraysWithFile, 'the file\'s chunks are deleted');
  assert.equal([...kv.datasets.keys()].length, 1);
  // A gone entry answers recentGone.
  const gone = await b.ask({ type: 'recent.open', id: list.entries[0].id });
  assert.equal(gone.type === 'error' && gone.code, 'recentGone');
});

test('a hostile list in the database is ignored; a missing dataset is dropped on open', async () => {
  const kv = new MemoryKv();
  await kv.put(SESSIONS, RECENT_KEY, { v: 1, entries: [{ id: 'evil', name: '<img src=x onerror=alert(1)>', key: 'nope' }, 'x', null] });
  const a = harness(kv);
  const list = (await a.ask({ type: 'recent.list' })) as Extract<Reply, { type: 'recent' }>;
  assert.equal(list.type, 'recent');
  assert.equal(list.entries.length, 0);
  // A sound entry whose dataset is missing is left out when read; a damaged manifest is removed on open.
  const kv2 = new MemoryKv();
  await kv2.put(DATASETS, 'd:x', { channels: 'nope' });
  await kv2.put(SESSIONS, RECENT_KEY, { v: 1, entries: [{ ...entry(1), key: 'd:missing' }, { ...entry(2), key: 'd:x' }] });
  const b = harness(kv2);
  const l2 = (await b.ask({ type: 'recent.list' })) as Extract<Reply, { type: 'recent' }>;
  assert.deepEqual(l2.entries.map((e) => e.id), ['r2']);
  const r = await b.ask({ type: 'recent.open', id: 'r2' });
  assert.equal(r.type, 'error');
  // No storage: `store`.
  const c = harness(null);
  assert.equal(((await c.ask({ type: 'recent.list' })) as { code?: string }).code, 'store');
  // Requests out of bounds are refused by the checks.
  assert.equal(checkRequest({ v, type: 'recent.add', job: 1, datasetId: 'a', name: 'x'.repeat(201), size: 1, format: 'csv' }).ok, false);
  assert.equal(checkRequest({ v, type: 'recent.remove', job: 1, id: 5 }).ok, false);
  assert.equal(checkReply({ v, type: 'recent', job: 1, entries: [{ id: 'x' }] }).ok, false);
});

test('the store alone: adding past 12 entries evicts the oldest and its data', async () => {
  const kv = new MemoryKv();
  const ws = new WorkspaceStore(async () => kv);
  const recent = new RecentStore(ws, () => 5);
  await ws.save('{}', []);
  for (let i = 0; i < 14; i++) await recent.add({ ds: capture(`f${i}`, 200), rev: i + 1 }, { name: `f${i}.csv`, size: i, format: 'csv' });
  const list = await recent.list();
  assert.equal(list.length, 12);
  assert.equal(list[0].name, 'f13.csv');
  assert.equal(list[11].name, 'f2.csv');
  assert.equal(kv.datasets.size, 12);
});
