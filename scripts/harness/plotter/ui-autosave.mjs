// npm run ui, area "autosave" (P1b, F4): the autosave keeps the workspace JSON apart from the samples, which are
// stored natively in IndexedDB (lib/plotter/idbAutosave.ts).
// - An autosave written before P1 (one `ysplot-v2` string with the data, IndexedDB version 1, `sessions` /
//   `autosave_latest`), written here directly as that page wrote it, restores: the title and every sample (NaN
//   included) come back, it is saved again in the new form, and the old record is removed.
// - gen-1M-2ch opened, then the page reloaded: the session restores with the same dataset keys and stored chunks
//   (nothing written again, nothing deleted), and 64 samples of X and of each channel, read from the store before
//   and after the reload, equal the file as the site's reader parses it in Node.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, expect, parseLikeWorker, readAb, section, skip } from './lib.mjs';
import { closeArea, openArea, openFiles, readAutosave, readState, traceListText, waitFor } from './ui-lib.mjs';

const N = 1000;
const fixtureX = () => Array.from({ length: N }, (_, i) => i * 1e-3);
const fixtureY = (k) => Array.from({ length: N }, (_, i) => (i % 97 === 5 ? null : Math.sin(i / (10 + k)) * (k + 1)));

/** Writes the pre-P1 autosave: IndexedDB version 1, one store `sessions`, the workspace text under `autosave_latest`. */
function writeLegacy(page, text) {
  return page.evaluate((text) => new Promise((res, rej) => {
    const r = indexedDB.open('yotasage_plotter_studio_v1', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('sessions');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction('sessions', 'readwrite');
      tx.objectStore('sessions').put(text, 'autosave_latest');
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
  }), text);
}

/** Keys of the stored chunks, and the record left under the old key (undefined once removed). */
function storeKeys(page) {
  return page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('yotasage_plotter_studio_v1');
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction(['chunks', 'sessions'], 'readonly');
      const a = tx.objectStore('chunks').getAllKeys();
      const b = tx.objectStore('sessions').get('autosave_latest');
      tx.oncomplete = () => { db.close(); res({ chunks: a.result.map((k) => JSON.stringify(k)).sort(), legacy: b.result }); };
    };
    r.onerror = () => res(null);
  }));
}

/** Samples at `probes` of X and of every channel of the stored dataset whose channel names are `names`. */
function storedProbes(page, names, probes) {
  return page.evaluate(async ({ names, probes }) => {
    const db = await new Promise((res) => { const r = indexedDB.open('yotasage_plotter_studio_v1'); r.onsuccess = () => res(r.result); });
    const req = (store, q) => new Promise((res) => { const r = db.transaction(store, 'readonly').objectStore(store).get(q); r.onsuccess = () => res(r.result); });
    // The workspace and its manifests from one transaction (P3d): a save's cleanup may delete the manifests an older
    // workspace named between two reads of their own (seen in WebKit, where the save runs on the page).
    const snapshot = () => new Promise((res) => {
      const tx = db.transaction(['sessions', 'datasets'], 'readonly');
      const out = { w: null, ms: [] };
      const r = tx.objectStore('sessions').get('workspace');
      r.onsuccess = () => {
        out.w = r.result == null ? null : JSON.parse(r.result);
        for (const key of out.w?.datasetKeys ?? []) {
          const g = tx.objectStore('datasets').get(key);
          g.onsuccess = () => out.ms.push([key, g.result]);
        }
      };
      tx.oncomplete = () => res(out);
      tx.onerror = () => res(out);
    });
    try {
      const { ms } = await snapshot();
      for (const [key, m] of ms) {
        if (!m) return { missing: key };
        if (m.channels.map((c) => c.name).join('|') !== names.join('|')) continue;
        const CH = 1 << 17; // CHUNK of lib/plotter/idbAutosave.ts
        const at = async (ref, i) => (i < ref.n ? new (ref.t === 'f32' ? Float32Array : Float64Array)(await req('chunks', [ref.$a, Math.floor(i / CH)]))[i % CH] : 'missing');
        // P2c: a uniform time axis is stored as t0/dt/n (no chunks); its times are reconstructed, within maxError.
        const t = m.time;
        const out = { key, n: t ? t.n : m.x.n, maxError: t ? t.maxError : 0, x: [], ch: m.channels.map(() => []) };
        for (const i of probes) {
          out.x.push(t ? (i < t.n ? t.t0 + i * t.dt : 'missing') : await at(m.x, i));
          for (let c = 0; c < m.channels.length; c++) out.ch[c].push(await at(m.channels[c].values, i));
        }
        return out;
      }
      return null;
    } finally { db.close(); }
  }, { names, probes });
}

export async function runAutosave(browser, base) {
  section('autosave');
  // The pre-P1 autosave, made from a fresh page's own workspace with the data put back (as B2b wrote it).
  let legacy;
  {
    const { context, page } = await openArea(browser, base, 'autosave:fixture');
    try {
      const w = JSON.parse(await readAutosave(page, true));
      delete w.datasetKeys;
      const ds = w.datasets[0];
      ds.x = fixtureX();
      delete ds.time; // the page's own uniform axis (P2c); an autosave before P1 had only `x`
      delete ds.precisionSetting;
      ds.channels.forEach((ch, k) => { ch.values = fixtureY(k); });
      w.datasets = [ds];
      w.figures.forEach((f) => { f.figure.title = 'Saved before P1'; f.view = {}; });
      legacy = w;
    } finally { await closeArea('autosave:fixture', context, page); }
  }
  {
    const { context, page } = await openArea(browser, base, 'autosave:pre-P1', { prepare: (p) => writeLegacy(p, JSON.stringify(legacy)) });
    try {
      const st = await waitFor(page, async () => { const s = await readState(page); return s?.figure?.title === 'Saved before P1' ? s : false; }, 15000);
      const back = st ? JSON.parse(await readAutosave(page, true)) : null;
      const ds = back?.datasets?.find((d) => d.id === legacy.datasets[0].id);
      const keys = await storeKeys(page);
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      const near = (a, b, e) => Number.isFinite(e) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);
      expect('an autosave written before P1 (one string in IndexedDB v1) restores and is saved in the new form', [
        st ? '' : 'the title "Saved before P1" never reached the new autosave',
        !back || back.datasetKeys?.length === 1 ? '' : `${back.datasetKeys?.length} stored datasets`,
        !back || ds ? '' : 'the dataset is not in the store',
        // P2c: an evenly sampled X is stored as t0/dt/n and read back reconstructed, within the axis' maxError.
        !ds || same(ds.x, legacy.datasets[0].x) || near(ds.x, legacy.datasets[0].x, ds.time?.maxError) ? '' : `X differs (${ds.x.length} times, axis ${JSON.stringify(ds.time ?? 'stored')})`,
        ...(ds ? ds.channels.map((c, k) => (same(c.values, legacy.datasets[0].channels[k].values) ? '' : `channel ${c.name} differs`)) : []),
        keys?.legacy === undefined ? '' : 'the old record is still there',
      ], `${N} samples × ${legacy.datasets[0].channels.length + 1} arrays equal, NaN included; old record removed`);
    } finally { await closeArea('autosave:pre-P1', context, page); }
  }

  const file = join(OUT, 'gen-1M-2ch.npz');
  if (!existsSync(file)) { skip('gen-1M-2ch restores after a reload', 'fixture missing: run npm run fixtures'); return; }
  const parsed = await parseLikeWorker('gen-1M-2ch.npz', readAb(file));
  const names = parsed.channels.map((c) => c.name);
  const n = parsed.x.length;
  const probes = [0, 1, (1 << 17) - 1, 1 << 17, n - 1, ...Array.from({ length: 59 }, (_, i) => Math.floor(((i + 1) * n) / 61))];
  const want = { x: probes.map((i) => parsed.x[i]), ch: parsed.channels.map((c) => probes.map((i) => c.values[i])) };
  const eq = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const near = (p, b) => p.x.length === b.length && p.x.every((v, i) => Object.is(v, b[i]) || Math.abs(v - b[i]) <= p.maxError);
  const { context, page } = await openArea(browser, base, 'autosave:reload');
  try {
    const r = await openFiles(page, [file], 30000);
    const before = r.done?.ok ? await waitFor(page, async () => storedProbes(page, names, probes), 30000, 250) : null;
    const keys1 = await storeKeys(page);
    const ws1 = JSON.parse(await readAutosave(page));
    await page.reload({ waitUntil: 'load' });
    // The restore, then the page's next save (its keys must not change).
    const after = await waitFor(page, async () => {
      const w = JSON.parse((await readAutosave(page)) ?? 'null');
      return w && w.savedAt > ws1.savedAt ? w : false;
    }, 30000, 250);
    const keys2 = await storeKeys(page);
    const probed = after ? await storedProbes(page, names, probes) : null;
    const list = await traceListText(page);
    expect('gen-1M-2ch: the autosave restores after a reload with equal samples, nothing written again', [
      r.done?.ok ? '' : `not loaded: ${r.done ? r.done.error : 'no answer within 30 s'}`,
      before ? '' : 'its samples never reached the store',
      before?.missing || probed?.missing ? `the workspace names a dataset the store lacks (${before?.missing ?? probed?.missing})` : '',
      before && !before.missing && !(near(before, want.x) && before.ch.every((c, k) => eq(c, want.ch[k]))) ? 'stored samples differ from the file' : '',
      after ? '' : 'no autosave after the reload within 30 s',
      after && JSON.stringify(after.datasetKeys) !== JSON.stringify(ws1.datasetKeys) ? 'the dataset keys changed: the data was written again' : '',
      JSON.stringify(keys2?.chunks) === JSON.stringify(keys1?.chunks) ? '' : `stored chunks changed (${keys1?.chunks.length} → ${keys2?.chunks.length})`,
      probed && !probed.missing && near(probed, want.x) && probed.ch.every((c, k) => eq(c, want.ch[k])) ? '' : 'samples after the reload differ',
      names.every((nm) => list.includes(nm)) ? '' : `trace list after the reload lacks ${names.filter((nm) => !list.includes(nm)).join(', ')}`,
    ], `${n} samples × ${names.length} channels in ${keys1?.chunks.length} chunks, times within ${before?.maxError ?? '?'} s of the file's; ${probes.length} probes of each equal the file before and after`);
  } finally { await closeArea('autosave:reload', context, page); }
}
