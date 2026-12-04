// npm run check, section "autosave (P2c)": the IndexedDB autosave's dataset form without IndexedDB. A dataset is
// written as lib/plotter/idbAutosave.ts writes it (manifestOf, then each array cut into CHUNK-sample ArrayBuffers as
// writeArray does), read back with its own arrayFor/putChunk, and restored through deserializeSession as the page
// does: the native form (a uniform time axis as t0/dt/n, 32-bit values as Float32Array) must come back as it was,
// and an autosave written before P2c (an X Float64Array, every array float64, no type tags) must still restore.
// Section "autosave under the worker (P3b3)": lib/plotter/storage/ on its in-memory store (MemoryKv): saved and
// restored by WorkspaceStore at both precisions, the chunks idbAutosave.ts would write read back by it, and a damaged
// chunk refused.

import * as importedDatasets from '../../../lib/plotter/storage/datasets.ts';
import * as importedDataset from '../../../lib/plotter/data/dataset.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedSession from '../../../lib/plotter/session.ts';
import * as importedWorkspace from '../../../lib/plotter/workspace.ts';
import * as importedKv from '../../../lib/plotter/storage/kv.ts';
import * as importedStore from '../../../lib/plotter/storage/workspace.ts';
import { expect, guard, section } from './lib.mjs';

// The page wrote this form through idbAutosave.ts until P3c1 (removed then): its manifestOf was the storage module's
// with one key per array object, as below.
const SD = importedDatasets.default ?? importedDatasets;
const arrayKeys = new WeakMap();
const A = { CHUNK: SD.CHUNK, arrayFor: SD.arrayFor, putChunk: SD.putChunk, manifestOf: (ds) => SD.manifestOf(ds, (a) => { let k = arrayKeys.get(a); if (!k) arrayKeys.set(a, (k = `a:${Math.random().toString(36).slice(2)}`)); return k; }) };
const D = importedDataset.default ?? importedDataset;
const presets = importedPresets.default ?? importedPresets;
const S = importedSession.default ?? importedSession;
const W = importedWorkspace.default ?? importedWorkspace;
const KV = importedKv.default ?? importedKv;
const ST = importedStore.default ?? importedStore;

const isRef = (v) => v && typeof v === 'object' && typeof v.$a === 'string' && Number.isSafeInteger(v.n);

/** writeArray: each array cut into chunks of CHUNK samples, each its own ArrayBuffer (in manifestOf's order). */
const store = (arrays) =>
  arrays.map((a) => {
    const list = [];
    for (let at = 0; at < a.length; at += A.CHUNK) list.push(a.slice(at, Math.min(a.length, at + A.CHUNK)).buffer);
    return list;
  });

/** readDataset: every reference replaced by an array rebuilt from its chunks (references in manifestOf's order). */
function restore(manifest, chunks) {
  const m = structuredClone(manifest);
  let k = 0;
  const fill = (holder, field) => {
    const r = holder[field];
    if (!isRef(r)) return;
    const out = A.arrayFor(r);
    chunks[k++].forEach((buf, c) => A.putChunk(out, r, c, buf));
    holder[field] = out;
  };
  fill(m, 'x');
  for (const ch of m.channels) {
    fill(ch, 'values');
    if (ch.digital) fill(ch.digital, 'times');
  }
  return m;
}

function sessionValue(datasets, built) {
  const session = S.createSession(S.createFigureState({ traces: built.traces, figure: built.figure, cursors: built.cursors }, 'f1'));
  const value = JSON.parse(W.serializeSessionMeta(session, datasets.map((d) => d.id)));
  value.datasets = datasets;
  return value;
}

function sameValues(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

export async function runAutosaveChecks() {
  section('autosave (P2c)');

  await guard('native autosave form', () => {
    const built = presets.PLOTTER_PRESETS[0].build();
    const p = [];
    const rows = [];
    for (const precision of ['f64', 'f32']) {
      // A long uniform capture (several chunks) and the preset's own datasets, at this precision.
      const n = 3 * A.CHUNK + 17;
      const wave = D.fromWaveformDataset(
        {
          id: 'long', name: 'long', runLabel: 'long', format: 'csv', xName: 'Time', xUnit: 's', warnings: [],
          x: Float64Array.from({ length: n }, (_, i) => 1e-3 + i * 2e-9),
          channels: [{ id: 'v', name: 'v', unit: 'V', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => Math.sin(i / 999) + i * 1e-7) }],
        },
        { precision }
      );
      const datasets = [wave, ...built.datasets.map((d) => D.fromWaveformDataset(D.toWaveformDataset(d), { precision }))];
      const manifests = datasets.map((ds) => {
        const { manifest, arrays } = A.manifestOf(ds);
        return { manifest, arrays, chunks: store(arrays) };
      });
      for (const [k, { manifest }] of manifests.entries()) {
        const ds = datasets[k];
        if (ds.time.kind === 'uniform' && (manifest.x !== undefined || manifest.time?.n !== ds.time.n)) p.push(`${precision} ${ds.id}: uniform axis stored as ${JSON.stringify(manifest.time ?? 'x')}`);
        const tagged = manifest.channels.filter((c) => c.values.t === 'f32').length;
        const want = ds.channels.filter((c) => c.values instanceof Float32Array).length;
        if (tagged !== want) p.push(`${precision} ${ds.id}: ${tagged} arrays tagged f32, want ${want}`);
      }
      const restored = manifests.map(({ manifest, chunks }) => restore(manifest, chunks));
      const back = W.deserializeSession(sessionValue(restored, built)).datasets;
      datasets.forEach((ds, k) => {
        const b = back[k];
        if (!b) return p.push(`${precision} ${ds.id}: not restored`);
        if (JSON.stringify(b.time.kind === 'uniform' ? b.time : b.time.kind) !== JSON.stringify(ds.time.kind === 'uniform' ? ds.time : ds.time.kind)) p.push(`${precision} ${ds.id}: time ${JSON.stringify(b.time)}`);
        if (b.precision !== ds.precision) p.push(`${precision} ${ds.id}: precision ${b.precision}, want ${ds.precision}`);
        ds.channels.forEach((c, j) => {
          const bc = b.channels[j];
          if (!bc || bc.values.constructor !== c.values.constructor || !sameValues(bc.values, c.values)) p.push(`${precision} ${ds.id}/${c.id}: values differ`);
          if (c.digital && (!bc.digital || !sameValues(bc.digital.times, c.digital.times))) p.push(`${precision} ${ds.id}/${c.id}: digital times differ`);
        });
      });
      const bytes = manifests.reduce((s, m) => s + m.arrays.reduce((t, a) => t + a.byteLength, 0), 0);
      rows.push(`${precision}: ${datasets.length} datasets, ${(bytes / 1e6).toFixed(2)} MB stored, time axes ${datasets.map((d) => d.time.kind).join('/')}`);
    }
    expect('native form round trip: uniform axes as t0/dt/n, 32-bit values stay Float32Array, every sample equal', p, rows.join('; '));
  });

  await guard('autosave from before P2c', () => {
    // The manifest as idbAutosave.ts wrote it until P2c, after readDataset filled it: X and values as Float64Array.
    const built = presets.PLOTTER_PRESETS[0].build();
    const p = [];
    const old = built.datasets.map((pd) => {
      const ds = D.toWaveformDataset(pd);
      return {
        id: ds.id, name: ds.name, runLabel: ds.runLabel, format: ds.format, x: ds.x, xName: ds.xName, xUnit: ds.xUnit,
        warnings: ds.warnings,
        channels: ds.channels.map((c) => ({ id: c.id, name: c.name, unit: c.unit, kind: c.kind, values: c.values, ...(c.digital ? { digital: c.digital } : {}) })),
      };
    });
    const back = W.deserializeSession(sessionValue(old, built)).datasets;
    old.forEach((o, k) => {
      const b = back[k];
      if (!b) return p.push(`${o.id}: not restored`);
      if (b.time.kind !== built.datasets[k].time.kind) p.push(`${o.id}: time axis ${b.time.kind}, the file's is ${built.datasets[k].time.kind}`);
      const times = D.toWaveformDataset(b).x;
      for (let i = 0; i < o.x.length; i++) if (Math.abs(times[i] - o.x[i]) > (b.maxError || 0)) { p.push(`${o.id}: time ${i} off by more than maxError`); break; }
      o.channels.forEach((c, j) => { if (!sameValues(b.channels[j].values, c.values)) p.push(`${o.id}/${c.id}: values differ`); });
      if (b.precision !== 'f64') p.push(`${o.id}: restored at ${b.precision}`);
    });
    expect('an autosave written before P2c restores: X detected as the file was, values as saved (64-bit)', p, `${old.length} datasets`);
  });

  section('autosave under the worker (P3b3)');

  await guard('storage module on the in-memory store', async () => {
    const built = presets.PLOTTER_PRESETS[0].build();
    const p = [];
    const rows = [];
    let rev = 0;
    for (const precision of ['f64', 'f32']) {
      const n = 2 * A.CHUNK + 5;
      const wave = D.fromWaveformDataset(
        {
          id: 'long', name: 'long', runLabel: 'long', format: 'csv', xName: 'Time', xUnit: 's', warnings: [],
          x: Float64Array.from({ length: n }, (_, i) => i * 1e-9),
          channels: [{ id: 'v', name: 'v', unit: 'V', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => (i % 1000 === 3 ? NaN : Math.cos(i / 77))) }],
        },
        { precision }
      );
      const datasets = [wave, ...built.datasets.map((d) => D.fromWaveformDataset(D.toWaveformDataset(d), { precision }))];
      const kv = new KV.MemoryKv();
      const json = sessionValue([], built);
      const saved = await new ST.WorkspaceStore(async () => kv).save(JSON.stringify(json), datasets.map((ds) => ({ ds, rev: ++rev })));
      if (!saved.ok) p.push(`${precision}: save failed ${saved.error}`);
      const store = new ST.WorkspaceStore(async () => kv);
      const stored = await store.restore();
      const checked = ST.checkStored(stored, store);
      const back = W.deserializeSession({ ...stored.value, datasets: stored.datasets }).datasets;
      datasets.forEach((ds, k) => {
        for (const [what, b] of [['checked', checked.datasets[k]], ['deserialized', back[k]]]) {
          if (!b) { p.push(`${precision} ${ds.id}: not restored (${what})`); continue; }
          if (b.time.kind !== ds.time.kind) p.push(`${precision} ${ds.id}: time ${b.time.kind} (${what})`);
          ds.channels.forEach((c, j) => {
            if (!b.channels[j] || b.channels[j].values.constructor !== c.values.constructor || !sameValues(b.channels[j].values, c.values)) p.push(`${precision} ${ds.id}/${c.id}: values differ (${what})`);
          });
        }
      });
      // What idbAutosave.ts writes (its manifestOf and chunking) is what the storage module reads.
      const kv2 = new KV.MemoryKv();
      const keys = datasets.map((ds, k) => {
        const { manifest, arrays } = A.manifestOf(ds);
        const key = `d:old${k}`;
        kv2.datasets.set(key, manifest);
        writeChunks(kv2, manifest, arrays);
        return key;
      });
      kv2.sessions.set('workspace', W.serializeSessionMeta(S.createSession(S.createFigureState({ traces: built.traces, figure: built.figure, cursors: built.cursors }, 'f1')), keys));
      const st2 = new ST.WorkspaceStore(async () => kv2);
      const c2 = ST.checkStored(await st2.restore(), st2);
      datasets.forEach((ds, k) => ds.channels.forEach((c, j) => { if (!c2.datasets[k] || !sameValues(c2.datasets[k].channels[j].values, c.values)) p.push(`${precision} ${ds.id}/${c.id}: idbAutosave form not read`); }));
      // A damaged chunk is refused with a message.
      const first = [...kv.chunks.keys()][0];
      kv.chunks.set(first, new ArrayBuffer(3));
      let refused = '';
      try { await new ST.WorkspaceStore(async () => kv).restore(); } catch (err) { refused = String(err.message); }
      if (!/damaged/.test(refused)) p.push(`${precision}: damaged chunk not refused (${refused || 'restored'})`);
      rows.push(`${precision}: ${datasets.length} datasets, ${(saved.bytes / 1e6).toFixed(2)} MB, ${kv.writes} chunk writes`);
    }
    expect('the storage module saves and restores natively; reads the idbAutosave.ts form; refuses a damaged chunk', p, rows.join('; '));
  });
}

/** idbAutosave.ts's writeArray into a MemoryKv: each referenced array's chunks under its reference key. */
function writeChunks(kv, manifest, arrays) {
  const refs = [];
  if (manifest.x) refs.push(manifest.x);
  for (const ch of manifest.channels) {
    refs.push(ch.values);
    if (ch.digital) refs.push(ch.digital.times);
  }
  refs.forEach((r, k) => {
    const a = arrays[k];
    for (let c = 0, at = 0; at < a.length; c++, at += A.CHUNK) kv.chunks.set(`${r.$a} ${c}`, a.slice(at, Math.min(a.length, at + A.CHUNK)).buffer);
  });
}
