// The storage harness's worker (S3b): the journal (OPFS sync access handles), the loggers and the disk copy run here
// as in the serial monitor's own worker.
/* global self, importScripts */
importScripts('/serial-lib.js');
const L = self.__serialLib.load;
const { Journal } = L('logging/journal');
const { serialRoot, asDir } = L('logging/files');
const { DiskCopy } = L('logging/copy');
const { LoggerSet } = L('serial/logger/logger');
const { fileName } = L('logging/rotate');
const { LOCAL_ZONE } = L('logging/format');
const { LineStore } = L('serial/store');
const { LineSplitter } = L('serial/lines');
const { fireHoseLine } = L('serial/devices/fireHose');

const RATE = 15; // lines per ms: the fire hose, 1.005 MB/s (B-RATE)
const enc = new TextEncoder();
const text = (from, n) => {
  let s = '';
  for (let i = from; i < from + n; i++) s += `${fireHoseLine(i)}\n`;
  return enc.encode(s);
};
const stats = (j) => ({
  writes: j.writes.n, writeP95: j.writes.quantile(0.95), writeMax: j.writes.max, writeMaxAt: j.writes.maxAt,
  flushes: j.flushes.n, flushP50: j.flushes.quantile(0.5), flushP95: j.flushes.quantile(0.95), flushMax: j.flushes.max, manifests: j.manifests,
});

async function stream() {
  const j = await Journal.start(await serialRoot());
  const store = new LineStore();
  const sp = new LineSplitter(store, {});
  const set = new LoggerSet({ sink: j });
  set.add({ name: 'hose-raw', format: 'raw' });
  set.add({ name: 'hose', format: 'csv', capture: { kind: 'regex', pattern: String.raw`^(?<n>\d+) ` }, columns: ['n'] });
  const t0 = Date.now();
  let seq = 0;
  let batches = 0;
  self.postMessage({ type: 'started', session: j.session, t0 });
  const step = () => {
    const due = Math.floor((Date.now() - t0) * RATE);
    if (due > seq) {
      const bytes = text(seq, due - seq);
      const t = performance.timeOrigin + performance.now();
      set.bytes(bytes, t);
      const n0 = store.end;
      sp.push(bytes, t);
      set.lines(store, n0, store.end);
      seq = due;
      batches++;
      self.postMessage({ type: 'progress', seq, batches, at: Date.now(), stats: batches % 10 === 0 ? stats(j) : null });
    }
    setTimeout(step, 16);
  };
  step();
}

async function hex(blob) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function copyTest(o) {
  const opfs = await navigator.storage.getDirectory();
  const folder = o.folder ? asDir(o.folder) : asDir(await opfs.getDirectoryHandle('serial-disk-stand-in', { create: true }));
  const root = await serialRoot();
  const j = await Journal.start(root, { dest: 'folder' });
  const errors = [];
  let lastJoin = null;
  const copy = new DiskCopy(j, folder, {
    interval: o.intervalMs,
    onProgress: (p) => p.phase === 'join' && (lastJoin = [p.done, p.total]),
    onError: (_e, err) => errors.push(`${err && err.name}: ${err && err.message}`),
  });
  copy.start();
  const wall = Date.now();
  const stamp = performance.timeOrigin + performance.now();
  const file = { logger: 'disk-test', loggerId: 0, name: fileName('disk-test', wall, LOCAL_ZONE, 'text'), format: 'text', index: 0, pair: { stamp, wall }, stamp, wall, bytes: 0, records: 0 };
  j.open(file);
  const entry = j.entries[0];
  let seq = 0;
  const put = (n) => {
    const b = text(seq, n);
    j.write(file, b);
    file.bytes += b.length;
    file.records += n;
    seq += n;
  };
  // 1. a stream at B-RATE, copied by the timer every intervalMs
  const t0 = performance.now();
  await new Promise((resolve) => {
    const step = () => {
      const due = Math.floor((performance.now() - t0) * RATE);
      if (due > seq) put(due - seq);
      if (performance.now() - t0 < o.streamMs) setTimeout(step, 16);
      else resolve();
    };
    step();
  });
  await copy.copyNow();
  const timerParts = entry.parts;
  // 2. a part per MB up to the largest size, then one part of bigPartMB (10 s at B-RATE)
  const MB = 1 << 20;
  const per = Math.floor(MB / 67);
  while (entry.bytes + per * 67 <= o.toMB * MB) {
    put(per);
    await copy.copyNow();
  }
  for (let i = 0; i < o.bigPartMB; i++) put(per);
  await copy.copyNow();
  // 3. stop: the join
  j.close(file, 'stop');
  await j.released(entry);
  await copy.idle();
  copy.stop();
  const journalHash = await hex(await j.file(entry));
  const listing = [];
  for await (const h of folder.values()) listing.push({ name: h.name, kind: h.kind, size: h.kind === 'file' ? (await h.getFile()).size : null });
  const joinedHash = o.folder ? null : await hex(await (await folder.getFileHandle(entry.target)).getFile());
  const result = {
    timings: copy.timings, joins: copy.joins, timerParts, lastJoin, errors, listing, journalHash, joinedHash,
    journalSize: entry.bytes, target: entry.target, done: entry.done, intervalMs: o.intervalMs,
  };
  j.dispose();
  await root.removeEntry(j.session, { recursive: true });
  if (!o.folder) await opfs.removeEntry('serial-disk-stand-in', { recursive: true });
  return result;
}

self.onmessage = (e) => {
  const m = e.data;
  const run = m.cmd === 'stream' ? stream() : copyTest(m).then((r) => self.postMessage({ type: 'copied', ...r }));
  run.catch((err) => self.postMessage({ type: 'error', error: `${err && err.name}: ${err && err.message}\n${err && err.stack}` }));
};
