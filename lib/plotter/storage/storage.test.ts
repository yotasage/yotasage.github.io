// Step P3b3 of docs/plotter/plan.md: the autosave under the data worker on the in-memory store. Round trips at 64 and
// 32 bit (uniform and sampled axes, NaN, digital channels); only new or changed datasets are written and removed ones
// deleted; a damaged chunk, a missing one or an unreadable workspace is refused with a message (the core adds
// nothing); the pre-P2c manifests and the pre-P1 single-string autosaves restore; store.save/store.restore through
// the core; the slice, series and fftHandoff jobs equal the direct functions; M1/M2 checks of the new messages.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fromWaveformDataset, toWaveformDataset, type PlotDataset } from '../data/dataset';
import { axisLength, timeAt } from '../data/timeAxis';
import { PLOTTER_PRESETS } from '../presets';
import { createRecordingCanvas } from '../render/recording';
import { createFigureState, createSession } from '../session';
import { traceAxis, traceSeries } from '../traceData';
import { TraceResolver } from '../traceResolve';
import type { TraceConfig } from '../types';
import { deserializeSession, serializeSession, serializeSessionMeta } from '../workspace';
import { DataCore, type Surface } from '../worker/core';
import { checkRequest } from '../worker/checkRequest';
import { PROTOCOL_VERSION as v, checkReply, type Reply } from '../worker/protocol';
import { buildFftHandoff } from '../../waveforms/handoff';
import { CHUNK, manifestOf } from './datasets';
import { DATASETS, MemoryKv, SESSIONS } from './kv';
import { LEGACY_IDB_KEY } from './migrate';
import { WORKSPACE_KEY, WorkspaceStore, checkStored, type SaveItem } from './workspace';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const sameValues = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
};

/** A long uniform capture (several chunks, NaN gaps), a sampled one, and every preset's datasets, at `precision`. */
function datasets(precision: 'f64' | 'f32'): PlotDataset[] {
  const n = 3 * CHUNK + 17;
  const long = fromWaveformDataset(
    {
      id: 'long', name: 'long', runLabel: 'long', format: 'csv', xName: 'Time', xUnit: 's', warnings: [],
      x: Float64Array.from({ length: n }, (_, i) => 1e-3 + i * 2e-9),
      channels: [{ id: 'v', name: 'v', unit: 'V', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => (i % 9973 === 5 ? NaN : Math.sin(i / 999) + i * 1e-7)) }],
    },
    { precision }
  );
  const sampled = fromWaveformDataset(
    {
      id: 'jitter', name: 'jitter', runLabel: 'jitter', format: 'csv', xName: 'Time', xUnit: 's', warnings: ['w'],
      x: Float64Array.from({ length: 5000 }, (_, i) => i * 1e-6 + (i % 7) * 3e-8 * Math.sin(i)),
      channels: [{ id: 'y', name: 'y', unit: 'A', kind: 'analog', values: Float64Array.from({ length: 5000 }, (_, i) => (i === 17 ? NaN : Math.cos(i / 40))) }],
    },
    { precision }
  );
  const presets = PLOTTER_PRESETS.flatMap((p) => p.build().datasets).map((d) => fromWaveformDataset(toWaveformDataset(d), { precision }));
  const seen = new Set<string>();
  return [long, sampled, ...presets].filter((d) => !seen.has(d.id) && !!seen.add(d.id));
}

let revs = 0;
const items = (list: PlotDataset[]): SaveItem[] => list.map((ds) => ({ ds, rev: ++revs }));
const meta = (list: PlotDataset[]) => {
  const built = PLOTTER_PRESETS[0].build();
  const session = createSession(createFigureState({ traces: built.traces, figure: built.figure, cursors: built.cursors }, 'f1'));
  return serializeSessionMeta(session, list.map((d) => d.id));
};

function assertSame(back: PlotDataset, ds: PlotDataset, what: string) {
  assert.equal(back.id, ds.id, what);
  assert.equal(back.time.kind, ds.time.kind, `${what}: time axis`);
  if (ds.time.kind === 'uniform') assert.deepEqual(back.time, ds.time, `${what}: uniform axis`);
  else for (let i = 0; i < axisLength(ds.time); i++) if (!Object.is(timeAt(back.time, i), timeAt(ds.time, i))) assert.fail(`${what}: time ${i}`);
  // A dataset without analog channels has no stored precision: checkDataset says f64 (as for idbAutosave.ts).
  if (ds.channels.some((c) => c.kind === 'analog')) assert.equal(back.precision, ds.precision, `${what}: precision`);
  assert.equal(back.channels.length, ds.channels.length);
  ds.channels.forEach((c, j) => {
    const b = back.channels[j];
    assert.equal(b.values.constructor, c.values.constructor, `${what}/${c.id}: array type`);
    assert.ok(sameValues(b.values, c.values), `${what}/${c.id}: values`);
    if (c.digital) {
      assert.ok(b.digital && sameValues(b.digital.times, c.digital.times), `${what}/${c.id}: digital times`);
      assert.deepEqual(b.digital.values, c.digital.values, `${what}/${c.id}: digital values`);
    }
  });
}

test('round trips at 64 and 32 bit: uniform and sampled axes, NaN, digital channels', async () => {
  for (const precision of ['f64', 'f32'] as const) {
    const list = datasets(precision);
    assert.ok(list.some((d) => d.time.kind === 'uniform') && list.some((d) => d.time.kind === 'samples'), 'both axis kinds');
    assert.ok(list.some((d) => d.channels.some((c) => c.digital)), 'a digital channel');
    if (precision === 'f32') assert.ok(list.some((d) => d.channels.some((c) => c.values instanceof Float32Array)), 'a 32-bit channel');
    const kv = new MemoryKv();
    const r = await new WorkspaceStore(async () => kv).save(meta(list), items(list));
    assert.ok(r.ok && r.written === list.length && r.bytes > 0, JSON.stringify(r));
    // A new session (a reload) reads it back.
    const store = new WorkspaceStore(async () => kv);
    const stored = await store.restore();
    assert.ok(stored && stored.form === 'native');
    assert.deepEqual(stored.value.datasets, []);
    const checked = checkStored(stored, store);
    assert.equal(checked.repairs, 0, checked.notes.join('; '));
    list.forEach((ds, k) => assertSame(checked.datasets[k], ds, `${precision} ${ds.id}`));
    assert.ok(checked.keys.every((k) => typeof k === 'string'), 'restored datasets keep their keys');
    // The page's reading of the same value (what loadAutosave gave idbAutosave's callers).
    const back = deserializeSession({ ...stored.value, datasets: stored.datasets }).datasets;
    list.forEach((ds, k) => assertSame(back[k], ds, `${precision} ${ds.id} via deserializeSession`));
  }
});

test('only new or changed datasets are written; removed ones are deleted', async () => {
  const kv = new MemoryKv();
  const store = new WorkspaceStore(async () => kv);
  const list = datasets('f64').slice(0, 3);
  const its = items(list);
  assert.ok((await store.save(meta(list), its)).ok);
  const writes = kv.writes;
  const again = await store.save(meta(list), its);
  assert.equal(again.written, 0);
  assert.equal(kv.writes, writes, 'nothing written twice');
  // A new revision sharing every array but one new channel: only the new channel's chunks.
  const ds = list[1];
  const extra = Float64Array.from({ length: 1000 }, (_, i) => i);
  const next = { ...ds, channels: [...ds.channels, { id: 'f', name: 'f', unit: '', kind: 'analog' as const, values: extra, precision: 'f64' as const }] };
  const its2 = [its[0], { ds: next, rev: ++revs }, its[2]];
  const r = await store.save(meta(list), its2);
  assert.equal(r.written, 1);
  assert.equal(kv.writes - writes, 1, 'one chunk for the new channel');
  assert.equal(kv.datasets.size, 3, 'the old revision is deleted');
  // Removing a dataset deletes its manifest and arrays.
  const arraysBefore = kv.arrays().size;
  await store.save(meta(list), [its2[0], its2[1]]);
  assert.equal(kv.datasets.size, 2);
  assert.ok(kv.arrays().size < arraysBefore);
  const saved = JSON.parse(kv.sessions.get(WORKSPACE_KEY) as string);
  assert.deepEqual(saved.datasetKeys, [store.keyOf(its2[0]), store.keyOf(its2[1])]);
  // Saves asked for while one runs: the newest waiting one wins, the one it replaced resolves as superseded.
  const a = store.save(meta(list), its2);
  const b = store.save(meta(list), its2);
  const c = store.save(meta(list), [its2[0]]);
  assert.deepEqual([(await a).ok, (await b).superseded, (await c).ok], [true, true, true]);
  assert.equal(kv.datasets.size, 1);
});

test('a damaged or missing chunk and an unreadable workspace are refused with a message, never a crash', async () => {
  const list = datasets('f32').slice(0, 2);
  const make = async () => {
    const kv = new MemoryKv();
    await new WorkspaceStore(async () => kv).save(meta(list), items(list));
    return kv;
  };
  const cases: Array<[string, (kv: MemoryKv) => void, RegExp]> = [
    ['short chunk', (kv) => { const k = [...kv.chunks.keys()][1]; kv.chunks.set(k, new ArrayBuffer(12)); }, /damaged/],
    ['not a buffer', (kv) => { const k = [...kv.chunks.keys()][0]; kv.chunks.set(k, 'text'); }, /damaged/],
    ['missing chunk', (kv) => { kv.chunks.delete([...kv.chunks.keys()][2]); }, /missing/],
    ['missing manifest', (kv) => { kv.datasets.clear(); }, /missing/],
    ['workspace not JSON', (kv) => { kv.sessions.set(WORKSPACE_KEY, '{"schema":'); }, /JSON|Unexpected|position/i],
    ['workspace not an object', (kv) => { kv.sessions.set(WORKSPACE_KEY, '[1]'); }, /damaged/],
  ];
  for (const [what, damage, msg] of cases) {
    const kv = await make();
    damage(kv);
    await assert.rejects(new WorkspaceStore(async () => kv).restore(), msg, what);
    // Through the core: an error reply, no dataset added.
    const { core, of, settle } = harness(kv);
    core.handle({ v, type: 'store.restore', job: 9, legacy: [] });
    await settle(() => of('error').length > 0);
    assert.equal(of('error')[0].job, 9, what);
    assert.equal(of('meta').length, 0, what);
    assert.equal(core.dataset(list[0].id), undefined, what);
  }
});

test('the pre-P2c manifests and the pre-P1 single-string autosaves restore', async () => {
  const built = PLOTTER_PRESETS[0].build();
  const session = createSession(createFigureState({ traces: built.traces, figure: built.figure, cursors: built.cursors }, 'f1'));
  // Pre-P2c: X stored as an array, every array float64 without a type tag.
  const kv = new MemoryKv();
  const old = built.datasets.map((d) => fromWaveformDataset(toWaveformDataset(d), { precision: 'f64' }));
  const keys: string[] = [];
  for (const ds of old) {
    const w = toWaveformDataset(ds);
    const sampled = { ...ds, time: { kind: 'samples' as const, values: w.x, ascending: true } } as PlotDataset;
    const index = new Map<unknown, number>();
    const keyOf = (a: unknown) => {
      let i = index.get(a);
      if (i === undefined) index.set(a, (i = index.size));
      return `${ds.id}.${i}`;
    };
    const { manifest, arrays } = manifestOf(sampled, keyOf);
    // Before P2c no reference carried a type: every array was float64.
    const untag = (r: unknown) => void delete (r as { t?: string }).t;
    untag(manifest.x);
    for (const ch of manifest.channels as Array<{ values: unknown; digital?: { times: unknown } }>) {
      untag(ch.values);
      if (ch.digital) untag(ch.digital.times);
    }
    keys.push(`d:${ds.id}`);
    kv.datasets.set(`d:${ds.id}`, manifest);
    for (const a of arrays) {
      const f64 = Float64Array.from(a);
      for (let c = 0, at = 0; at < f64.length; c++, at += CHUNK) kv.chunks.set(`${keyOf(a)} ${c}`, f64.slice(at, at + CHUNK).buffer);
    }
  }
  kv.sessions.set(WORKSPACE_KEY, serializeSessionMeta(session, keys));
  const store = new WorkspaceStore(async () => kv);
  const stored = await store.restore();
  assert.ok(stored && stored.form === 'native');
  const checked = checkStored(stored, store);
  old.forEach((ds, k) => {
    const b = checked.datasets[k];
    assert.equal(b.time.kind, ds.time.kind, `${ds.id}: the axis detected as the file's`);
    ds.channels.forEach((c, j) => assert.ok(sameValues(b.channels[j].values, c.values), `${ds.id}/${c.id}`));
  });
  // Pre-P1: the whole session as one string, in IndexedDB or in localStorage (posted by the page).
  const text = serializeSession(old, session);
  for (const where of ['idb', 'local'] as const) {
    const kv2 = new MemoryKv();
    if (where === 'idb') kv2.sessions.set(LEGACY_IDB_KEY, text);
    const store2 = new WorkspaceStore(async () => kv2);
    const st = await store2.restore(where === 'local' ? ['', text] : []);
    assert.ok(st && st.form === 'legacy', where);
    assert.deepEqual(st.value.datasets, []);
    const ch = checkStored(st, store2);
    assert.equal(ch.datasets.length, old.length);
    old.forEach((ds, k) => assertSame(ch.datasets[k], ds, `${where} ${ds.id}`));
    assert.ok(ch.keys.every((k) => k === null), 'legacy datasets are written on the next save');
    assert.equal(deserializeSession({ ...st.value, datasets: st.datasets }).datasets.length, old.length);
    // The first save in the new form deletes the old string.
    await store2.save(meta(old), items(ch.datasets));
    assert.equal(kv2.sessions.has(LEGACY_IDB_KEY), false);
  }
  assert.equal(await new WorkspaceStore(async () => new MemoryKv()).restore(), null);
  assert.equal(await new WorkspaceStore(async () => null).restore(['']), null);
  await assert.rejects(new WorkspaceStore(async () => null).restore(['not json']), /not a plotter workspace/);
});

// ---- Through the core --------------------------------------------------------------------------------------------

function recordingSurface(width: number, height: number): Surface {
  const c = createRecordingCanvas(width, height, 1);
  return { ctx: c.getContext('2d'), frame: () => ({ width, height }) };
}

function harness(kv: MemoryKv | null) {
  const replies: Reply[] = [];
  const tasks: Array<() => void> = [];
  const core = new DataCore({ post: (m) => replies.push(m), surface: recordingSurface, schedule: (fn) => tasks.push(fn), storage: async () => kv });
  const pump = () => {
    for (let n = 0; tasks.length > 0 && n < 1e6; n++) tasks.shift()?.();
  };
  const of = <T extends Reply['type']>(type: T) => replies.filter((r) => r.type === type) as Array<Extract<Reply, { type: T }>>;
  /** Runs drains and lets promises settle until `done` (at most 2000 turns). */
  const settle = async (done: () => boolean) => {
    for (let i = 0; i < 2000 && !done(); i++) {
      pump();
      await new Promise((r) => setImmediate(r));
    }
    pump();
    assert.ok(done(), 'settled');
  };
  return { core, replies, of, pump, settle };
}

test('store.save and store.restore through the core', async () => {
  const kv = new MemoryKv();
  const list = datasets('f32').slice(0, 4);
  const a = harness(kv);
  for (const ds of list) a.core.handle({ v, type: 'dataset', dataset: ds });
  a.core.handle({ v, type: 'store.save', job: 1, json: meta(list), datasetIds: list.map((d) => d.id) });
  await a.settle(() => a.of('stored').length > 0);
  const st = a.of('stored')[0];
  assert.ok(checkReply(st).ok && st.job === 1 && st.written === list.length && st.clearedLegacy);
  a.core.handle({ v, type: 'store.save', job: 2, json: meta(list), datasetIds: ['nope'] });
  assert.equal(a.of('error').at(-1)?.code, 'unknown');
  const b = harness(kv);
  b.core.handle({ v, type: 'store.restore', job: 3, legacy: [] });
  await b.settle(() => b.of('restored').length > 0);
  const r = b.of('restored')[0];
  assert.ok(checkReply(r).ok, checkReply(r).why);
  assert.deepEqual(r.datasetIds, list.map((d) => d.id));
  assert.equal(r.metas.length, list.length);
  assert.equal(JSON.parse(r.json as string).datasets.length, 0);
  list.forEach((ds) => assertSame(b.core.dataset(ds.id) as PlotDataset, ds, `core ${ds.id}`));
  // Restored datasets are not written again; a save names their stored keys.
  const before = kv.writes;
  b.core.handle({ v, type: 'store.save', job: 4, json: meta(list), datasetIds: list.map((d) => d.id) });
  await b.settle(() => b.of('stored').length > 0);
  assert.equal(b.of('stored')[0].written, 0);
  assert.equal(kv.writes, before);
  // No storage at all: an error, and nothing stored means `restored { form: 'none' }`.
  const c = harness(null);
  c.core.handle({ v, type: 'store.restore', job: 5, legacy: [] });
  await c.settle(() => c.of('restored').length > 0);
  assert.equal(c.of('restored')[0].form, 'none');
  c.core.handle({ v, type: 'store.save', job: 6, json: '{}', datasetIds: [] });
  await c.settle(() => c.of('error').length > 0);
  assert.equal(c.of('error')[0].code, 'store');
});

test('slice, series and fftHandoff jobs equal the direct functions', async () => {
  let compared = 0;
  for (const preset of PLOTTER_PRESETS) {
    const built = preset.build();
    // Transforms on every other trace, so materialised copies are compared too.
    const traces: TraceConfig[] = built.traces.map((t, k) => (k % 2 ? { ...t, xOffset: 1e-7 * k, yGain: 1.5, yOffset: -0.25 } : t));
    const h = harness(null);
    for (const ds of built.datasets) h.core.handle({ v, type: 'dataset', dataset: ds });
    h.core.handle({ v, type: 'doc', rev: 1, figure: built.figure, traces, isSiteDark: false });
    h.pump();
    const direct = new TraceResolver().resolve(built.datasets, traces, built.figure.waterfallOffset);
    let job = 100;
    for (const ds of built.datasets) {
      const n = axisLength(ds.time);
      for (const channelId of [null, ...ds.channels.map((c) => c.id)]) {
        const [i0, i1] = [Math.floor(n / 3), n + 5];
        h.core.handle({ v, type: 'slice', job: ++job, datasetId: ds.id, channelId, i0, i1 });
        h.pump();
        const got = h.of('slice').find((s) => s.job === job);
        assert.ok(got && checkReply(got, { sliceLength: i1 - i0 }).ok, `${ds.id} ${channelId}`);
        const want = channelId === null ? Float64Array.from({ length: n - i0 }, (_, k) => timeAt(ds.time, i0 + k)) : ds.channels.find((c) => c.id === channelId)?.values.slice(i0, n);
        assert.ok(sameValues(got.values, want as ArrayLike<number>), `slice ${ds.id} ${channelId}`);
        assert.equal(got.values.constructor, channelId === null ? Float64Array : want?.constructor);
        compared++;
      }
    }
    const analog = direct.filter((t) => t.kind === 'analog');
    const ids = analog.map((t) => t.config.id);
    for (const [lo, hi, cols] of [[-Infinity, Infinity, 300], [0.2, 0.6, 700]] as const) {
      const xs = analog.flatMap((t) => [t.x[0], t.x[t.x.length - 1]]).filter(Number.isFinite);
      const min = Math.min(...xs);
      const max = Math.max(...xs);
      const xMin = Number.isFinite(lo) ? min + lo * (max - min) : min;
      const xMax = Number.isFinite(hi) ? min + hi * (max - min) : max;
      h.core.handle({ v, type: 'series', job: ++job, traceIds: ids, xMin, xMax, columns: cols });
      h.pump();
      const got = h.of('series').find((s) => s.job === job);
      assert.ok(got && checkReply(got).ok, `${preset.id} series`);
      analog.forEach((tr, k) => {
        const want = traceSeries(tr, xMin, xMax, cols, 3);
        assert.ok(sameValues(got.series[k].xs, want.xs) && sameValues(got.series[k].ys, want.ys) && got.series[k].mode === want.mode, `${preset.id} ${tr.config.id} series`);
      });
      for (const tr of analog) {
        const range: [number | null, number | null] = Number.isFinite(lo) ? [xMin, xMax] : [null, null];
        h.core.handle({ v, type: 'fftHandoff', job: ++job, traceId: tr.config.id, range, xUnit: 's', reduceTo: null });
        h.pump();
        const got2 = h.of('fftHandoff').find((s) => s.job === job);
        assert.ok(got2 && checkReply(got2).ok, `${preset.id} fft`);
        // The reference: the samples of the page's tr.x / tr.y inside the range (a sorted axis), every one (O1d-1).
        let i0 = 0;
        let i1 = tr.x.length;
        if (range[0] !== null) while (i0 < i1 && !(tr.x[i0] >= range[0])) i0++;
        if (range[1] !== null) while (i1 > i0 && !(tr.x[i1 - 1] <= range[1])) i1--;
        const want = buildFftHandoff({ values: tr.y, i0, i1, xAt: (i) => tr.x[i], uniform: traceAxis(tr).kind === 'uniform', gain: 1, offset: 0, xUnit: 's', sourceLabel: tr.config.label, unit: tr.config.unit || 'V' });
        const strip = (b: typeof want) => ({ ...b, payload: b.payload && { ...b.payload, createdAt: 0, samples: Array.from(b.payload.samples) } });
        assert.deepEqual(strip(got2.value), strip(want), `${preset.id} ${tr.config.id} fft ${range}`);
        compared++;
      }
    }
    h.core.handle({ v, type: 'series', job: ++job, traceIds: ['missing'], xMin: 0, xMax: 1, columns: 10 });
    assert.equal(h.of('error').at(-1)?.code, 'unknown');
  }
  assert.ok(compared >= 50, `${compared} comparisons`);
  // A slice longer than one copy step (2^19 samples) at both precisions and from a sampled axis.
  const n = (1 << 20) + 3;
  const h = harness(null);
  for (const precision of ['f64', 'f32'] as const) {
    const ds = fromWaveformDataset(
      { id: `big-${precision}`, name: 'b', runLabel: 'b', format: 'csv', xName: 'T', xUnit: 's', warnings: [], x: Float64Array.from({ length: n }, (_, i) => i * i * 1e-9), channels: [{ id: 'y', name: 'y', unit: '', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => Math.sin(i)) }] },
      { precision }
    );
    h.core.handle({ v, type: 'dataset', dataset: ds });
    for (const channelId of [null, 'y']) {
      h.core.handle({ v, type: 'slice', job: 7, datasetId: ds.id, channelId, i0: 5, i1: n });
      h.pump();
      const got = h.of('slice').at(-1);
      const want = channelId === null ? Float64Array.from({ length: n - 5 }, (_, k) => timeAt(ds.time, 5 + k)) : ds.channels[0].values.slice(5);
      assert.ok(got && sameValues(got.values, want), `big slice ${precision} ${channelId}`);
    }
  }
});

test('M1/M2: the new messages are checked', () => {
  const refused = (m: unknown) => !checkRequest(m).ok;
  assert.ok(!refused({ v, type: 'store.save', job: 1, json: '{}', datasetIds: ['a'] }));
  assert.ok(refused({ v, type: 'store.save', job: 1, json: 'x'.repeat(8_000_001), datasetIds: [] }));
  assert.ok(refused({ v, type: 'store.save', job: 1, json: '{}', datasetIds: Array(257).fill('a') }));
  assert.ok(refused({ v, type: 'store.save', job: 1, json: '{}', datasetIds: [''] }));
  assert.ok(!refused({ v, type: 'store.restore', job: 1 }));
  assert.ok(refused({ v, type: 'store.restore', job: 1, legacy: ['a', 'b', 'c'] }));
  assert.ok(refused({ v, type: 'store.restore', job: 1, legacy: [1] }));
  assert.ok(!refused({ v, type: 'series', job: 1, traceIds: ['t'], xMin: 0, xMax: 1, columns: 100 }));
  assert.ok(refused({ v, type: 'series', job: 1, traceIds: ['t'], xMin: 0, xMax: Infinity, columns: 100 }));
  assert.ok(refused({ v, type: 'series', job: 1, traceIds: ['t'], xMin: 0, xMax: 1, columns: 9000 }));
  assert.ok(refused({ v, type: 'series', job: 1, traceIds: Array(65).fill('t'), xMin: 0, xMax: 1, columns: 10 }));
  assert.ok(!refused({ v, type: 'fftHandoff', job: 1, traceId: 't', range: [null, 2], xUnit: 's' }));
  assert.ok(refused({ v, type: 'fftHandoff', job: 1, traceId: 't', range: [NaN, 2], xUnit: 's' }));
  assert.ok(refused({ v, type: 'fftHandoff', job: 1, traceId: 't', range: [0], xUnit: 's' }));
  const x = new Float64Array(3);
  assert.ok(checkReply({ v, type: 'series', job: 1, series: [{ traceId: 't', xs: x, ys: x, mode: 'raw' }] }).ok);
  assert.ok(!checkReply({ v, type: 'series', job: 1, series: [{ traceId: 't', xs: x, ys: new Float64Array(2), mode: 'raw' }] }).ok);
  assert.ok(!checkReply({ v, type: 'fftHandoff', job: 1, value: { ok: true, payload: { samples: new Array(65537).fill(0), sampleRateHz: 1 } } }).ok);
  assert.ok(!checkReply({ v, type: 'restored', job: 1, json: 5, datasetIds: [], metas: [] }).ok);
  assert.ok(!checkReply({ v, type: 'stored', job: 1, bytes: -1 }).ok);
  // Unknown request types stay ignored, not answered.
  assert.ok(checkRequest({ v, type: 'store.wipe' }).unknown);
});

test('the native form is the one idbAutosave.ts writes (one database for both until P3c1)', () => {
  const ds = datasets('f32')[0];
  const { manifest } = manifestOf(ds, () => 'k');
  assert.deepEqual(Object.keys(manifest.time as object), ['t0', 'dt', 'n', 'maxError']);
  assert.equal((manifest.channels as Array<{ values: { t?: string } }>)[0].values.t, 'f32');
  assert.equal(DATASETS, 'datasets');
  assert.equal(SESSIONS, 'sessions');
});
