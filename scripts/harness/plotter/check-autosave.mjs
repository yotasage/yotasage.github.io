// npm run check, section "autosave (P2c)": the IndexedDB autosave's dataset form without IndexedDB. A dataset is
// written as lib/plotter/idbAutosave.ts writes it (manifestOf, then each array cut into CHUNK-sample ArrayBuffers as
// writeArray does), read back with its own arrayFor/putChunk, and restored through deserializeSession as the page
// does: the native form (a uniform time axis as t0/dt/n, 32-bit values as Float32Array) must come back as it was,
// and an autosave written before P2c (an X Float64Array, every array float64, no type tags) must still restore.

import * as importedAutosave from '../../../lib/plotter/idbAutosave.ts';
import * as importedDataset from '../../../lib/plotter/data/dataset.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedSession from '../../../lib/plotter/session.ts';
import * as importedWorkspace from '../../../lib/plotter/workspace.ts';
import { expect, guard, section } from './lib.mjs';

const A = importedAutosave.default ?? importedAutosave;
const D = importedDataset.default ?? importedDataset;
const presets = importedPresets.default ?? importedPresets;
const S = importedSession.default ?? importedSession;
const W = importedWorkspace.default ?? importedWorkspace;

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
}
