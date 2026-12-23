// O3b: the waits of file loads, the autosave's restore and exports: their words in English and Norwegian (one file,
// an RTB pair, several files, a restore with its datasets and size, each export format, what was counted), the share
// of a file read by its bytes with "File 2 of 2" for the second of two files and Cancel from the status line, the
// rows an export of delimited text counts, the items a display-list writer counts, and the bytes a restore reads.

import assert from 'node:assert/strict';
import test from 'node:test';
import { bytesText, countText, countWords, waitWhatText } from '../../components/Plotter/waitWords';
import { FileLoader } from '../../components/Plotter/fileLoad';
import type { TFunc } from '../ui/i18n';
import { en as shellEn } from '../ui/i18n/plotterShell';
import { en as waitsEn } from '../ui/i18n/plotterWaits';
import { nb as waitsNb } from '../ui/i18n/plotterWaitsNb';
import { fromWaveformDataset } from './data/dataset';
import { delimitedCutSteps } from './exportSteps';
import { countItems, itemsCounted } from './scene/stepsProgress';
import type { DisplayItem } from './scene/list';
import { runSteps, type Steps } from './scene/steps';
import { MemoryKv } from './storage/kv';
import { WorkspaceStore } from './storage/workspace';
import { uniformAxis } from './data/timeAxis';
import { makeTrace } from './traceData';
import type { ResolvedTrace, TraceConfig } from './types';
import { waits, type Wait } from './waits';
import { setProgressSink, type ProgressCount } from './worker/sliced';

function tOf(dict: Record<string, string>): TFunc {
  return ((key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`))) as TFunc;
}
const tEn = tOf({ ...shellEn, ...waitsEn });
const tNb = tOf({ ...shellEn, ...waitsNb, 'plotter.load.bytes': '{read} av {total}' });

test('O3b: the words of a file load, a pair, several files, a restore and each export, in English and Norwegian', () => {
  assert.equal(bytesText(40_000_000), '40 MB');
  assert.equal(waitWhatText(tEn, { kind: 'load', name: 'WFMSS16.FLT', bytes: 40e6, files: 1, index: 1, count: 1 }), 'Reading WFMSS16.FLT (40 MB)');
  assert.equal(waitWhatText(tEn, { kind: 'load', name: 'WFMSS16', bytes: 80e6, files: 2, index: 1, count: 1 }), 'Reading WFMSS16 (2 files, 80 MB)');
  assert.equal(waitWhatText(tEn, { kind: 'load', name: 'b.csv', bytes: 2.5e6, files: 1, index: 2, count: 3 }), 'File 2 of 3: reading b.csv (2.5 MB)');
  assert.equal(waitWhatText(tNb, { kind: 'load', name: 'b.csv', bytes: 2.5e6, files: 1, index: 2, count: 3 }), 'Fil 2 av 3: leser b.csv (2.5 MB)');
  assert.equal(waitWhatText(tNb, { kind: 'load', name: 'WFMSS16', bytes: 80e6, files: 2, index: 1, count: 2 }), 'Fil 1 av 2: leser WFMSS16 (2 filer, 80 MB)');
  assert.equal(waitWhatText(tEn, { kind: 'restore' }), 'Restoring the last session');
  assert.equal(waitWhatText(tEn, { kind: 'restore' }, { n: 0, of: 120e6, unit: 'bytes', sets: 3 }), 'Restoring the last session (3 datasets, 120 MB)');
  assert.equal(waitWhatText(tNb, { kind: 'restore' }, { n: 0, of: 8e6, unit: 'bytes', sets: 1 }), 'Gjenoppretter forrige økt (1 datasett, 8.0 MB)');
  assert.equal(waitWhatText(tEn, { kind: 'export', format: 'pdf' }), 'Building the PDF');
  assert.equal(waitWhatText(tNb, { kind: 'export', format: 'csv' }), 'Skriver CSV');
  assert.equal(waitWhatText(tEn, { kind: 'preview' }), 'Drawing the preview');
  for (const f of ['png', 'svg', 'pdf', 'tikz', 'python', 'zip', 'csv', 'tsv']) {
    assert.ok(!/plotter\./.test(waitWhatText(tEn, { kind: 'export', format: f })), f);
    assert.ok(!/plotter\./.test(waitWhatText(tNb, { kind: 'export', format: f })), f);
  }
  for (const kind of ['parse', 'workspaceSave', 'workspaceOpen']) assert.ok(!/plotter\.|\{/.test(waitWhatText(tEn, { kind, name: 'x.csv', bytes: 1e6 })), kind);
  assert.equal(countText(1200), '1 200');
  assert.equal(countText(2_100_000), '2.10 M');
  assert.equal(countText(10_000_000), '10.0 M');
  assert.equal(countWords(tEn, { n: 12e6, of: 40e6, unit: 'bytes' }), '12 MB of 40 MB');
  assert.equal(countWords(tEn, { n: 2_100_000, of: 10_000_000, unit: 'rows' }), '2.10 M of 10.0 M rows');
  assert.equal(countWords(tEn, { n: 1200, of: 4800, unit: 'items' }), 'page items 1 200 of 4 800');
  assert.equal(countWords(tNb, { n: 1, of: 3, unit: 'datasets' }), 'datasett 1 av 3');
  assert.equal(countWords(tEn, undefined), null);
});

/** A host whose reads report the bytes in quarters, each after a tick; `cancelJob` rejects the read as cancelled. */
function fakeHost(seen: Array<{ what: Wait['what']; done: number | null; n?: number }>) {
  const cancelled: number[] = [];
  let seq = 0;
  let reject: ((e: unknown) => void) | null = null;
  const host = {
    cancelJob: (job: number) => {
      cancelled.push(job);
      reject?.(Object.assign(new Error('cancelled'), { code: 'cancelled' }));
    },
    loadFile: async (file: Blob, name: string, _opts: unknown, watch: { onJob?(j: number): void; onProgress?(p: { bytes: number; total: number; rows: number }): void }) => {
      const job = ++seq;
      watch.onJob?.(job);
      const total = file.size;
      await new Promise<void>((resolve, rej) => {
        reject = rej;
        let k = 0;
        const step = () => {
          if (k++ >= 4) return resolve();
          watch.onProgress?.({ bytes: Math.round((total * k) / 4), total, rows: k * 10 });
          const w = waits.list().find((x) => x.what.kind === 'load');
          if (w) seen.push({ what: w.what, done: w.progress.done, n: w.progress.count?.n });
          setTimeout(step, 1);
        };
        setTimeout(step, 1);
      });
      reject = null;
      return { dataset: { id: `d${job}`, name, channels: [] } };
    },
  };
  return { host, cancelled };
}

function loader(host: unknown, toasts: string[] = []): { l: FileLoader; ingested: string[] } {
  const l = new FileLoader();
  const ingested: string[] = [];
  l.deps = {
    host: host as never,
    t: tEn,
    datasets: () => [],
    ingest: (shells) => ingested.push(...shells.map((s) => s.name)),
    replace: () => {},
    setBusy: () => {},
    toast: (text) => toasts.push(text),
  };
  return { l, ingested };
}

test('O3b: two files opened together are two waits, "File 1 of 2" and "File 2 of 2", their share by the bytes read', async () => {
  const seen: Array<{ what: Wait['what']; done: number | null; n?: number }> = [];
  const { host } = fakeHost(seen);
  const { l, ingested } = loader(host);
  await l.open([new File([new Uint8Array(4000)], 'a.csv'), new File([new Uint8Array(8000)], 'b.csv')]);
  assert.deepEqual(ingested, ['a.csv', 'b.csv']);
  assert.equal(waits.list().length, 0, 'every wait ended');
  const a = seen.filter((s) => s.what.name === 'a.csv');
  const b = seen.filter((s) => s.what.name === 'b.csv');
  assert.deepEqual(a.map((s) => s.done), [0.25, 0.5, 0.75, 1]);
  assert.deepEqual(b.map((s) => s.n), [2000, 4000, 6000, 8000]);
  assert.deepEqual([a[0].what.index, a[0].what.count, b[0].what.index, b[0].what.count, b[0].what.bytes], [1, 2, 2, 2, 8000]);
  assert.equal(waitWhatText(tEn, b[0].what), 'File 2 of 2: reading b.csv (8.0 kB)');
});

test('O3b: a read cancelled from the status line (waits.cancel) cancels the core job; the rest is not read', async () => {
  const seen: Array<{ what: Wait['what']; done: number | null }> = [];
  const { host, cancelled } = fakeHost(seen);
  const toasts: string[] = [];
  const { l, ingested } = loader(host, toasts);
  const done = l.open([new File([new Uint8Array(4000)], 'a.csv'), new File([new Uint8Array(4000)], 'b.csv')]);
  // Waits for the read's own wait to be listed, not for an amount of time (T2), with a limit of 5000 turns.
  const listed = () => waits.list().find((x) => x.what.kind === 'load');
  for (let k = 0; k < 5000 && !listed()?.cancellable; k++) await new Promise((r) => setTimeout(r, 0));
  const w = listed();
  assert.ok(w && w.cancellable, 'a cancellable wait');
  assert.equal(waits.cancel(w.id), true);
  await done;
  assert.deepEqual(cancelled, [1]);
  assert.deepEqual(ingested, []);
  assert.equal(waits.list().length, 0);
  assert.match(toasts[0] ?? '', /Stopped reading a\.csv/);
});

function trace(n: number): ResolvedTrace {
  const cfg = { id: 'a', datasetId: 'd', channelId: 'a', label: 'a', visible: true, yAxis: 'left', subplot: 0, unit: 'V' } as unknown as TraceConfig;
  return makeTrace(cfg, uniformAxis(0, 1e-6, n), Float32Array.from({ length: n }, (_, i) => Math.sin(i / 50)), { xOffset: 0, gain: 1, offset: 0 }, 'analog', undefined, '');
}

/** Runs `g` with a progress sink; the reports. */
function reports<T>(g: Steps<T>): { value: T; seen: Array<{ f: number; c?: ProgressCount }> } {
  const seen: Array<{ f: number; c?: ProgressCount }> = [];
  const was = setProgressSink((f, c) => seen.push({ f, c }));
  try {
    return { value: runSteps(g), seen };
  } finally {
    setProgressSink(was);
  }
}

test('O3b: a CSV export counts its rows ("rows n of N"), rising to all of them', () => {
  const { value, seen } = reports(delimitedCutSteps([trace(10_000)], ',', 100));
  assert.equal(value.text.length, 100);
  assert.ok(seen.length >= 4, `${seen.length} reports`);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i].f > seen[i - 1].f && (seen[i].c?.n ?? 0) > (seen[i - 1].c?.n ?? 0));
  assert.deepEqual(seen[seen.length - 1], { f: 1, c: { n: 10_000, of: 10_000, unit: 'rows' } });
});

test('O3b: a writer\'s items are counted from `from` to `to`, a clip group and its items each one step', () => {
  const rect = { k: 'rect' } as unknown as DisplayItem;
  const items = [rect, { k: 'clip', items: [rect, rect] } as unknown as DisplayItem, rect];
  assert.equal(countItems(items), 5);
  function* writer(): Steps<string> {
    for (let i = 0; i < 5; i++) yield;
    yield; // a deflate step after the items
    return 'ok';
  }
  const { value, seen } = reports(itemsCounted(writer(), countItems(items), 0.2, 0.8));
  assert.equal(value, 'ok');
  assert.deepEqual(seen.map((s) => +s.f.toFixed(2)), [0.32, 0.44, 0.56, 0.68, 0.8, 0.8]);
  assert.deepEqual(seen.map((s) => s.c?.n), [1, 2, 3, 4, 5, 5]);
});

test('O3b: the autosave restore reports the bytes read of the bytes stored, with the datasets\' count', async () => {
  const ds = (id: string, n: number, precision: 'f64' | 'f32') =>
    fromWaveformDataset(
      { id, name: id, runLabel: id, format: 'csv', xName: 'Time', xUnit: 's', warnings: [], x: Float64Array.from({ length: n }, (_, i) => i * 1e-3 + (i % 3) * 1e-5), channels: [{ id: 'v', name: 'v', unit: 'V', kind: 'analog', values: Float64Array.from({ length: n }, (_, i) => Math.sin(i)) }] },
      { precision }
    );
  const list = [ds('a', 300_000, 'f64'), ds('b', 200_000, 'f32')];
  const kv = new MemoryKv();
  let rev = 0;
  const saved = await new WorkspaceStore(async () => kv).save('{"version":"ysplot-v2"}', list.map((d) => ({ ds: d, rev: ++rev })));
  assert.ok(saved.ok, saved.error ?? "");
  const seen: ProgressCount[] = [];
  const back = await new WorkspaceStore(async () => kv).restore([], (c) => seen.push(c));
  assert.equal(back?.datasets.length, 2);
  const total = 300_000 * 16 + 200_000 * (8 + 4);
  assert.ok(seen.length >= 4, `${seen.length} reports`);
  assert.deepEqual(seen[0], { n: 0, of: total, unit: 'bytes', sets: 2 });
  assert.deepEqual(seen[seen.length - 1], { n: total, of: total, unit: 'bytes', sets: 2 });
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i].n > seen[i - 1].n);
});
