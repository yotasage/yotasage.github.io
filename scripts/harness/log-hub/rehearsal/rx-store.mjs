// The receiver stand-in's files on disk (protocol.md §8): atomic rewrites with P6's rename retry, the append-only log
// (the point of commit, D94: durable counts and, through rx-state.mjs, tokens and sessions), segment files with a
// rolling window under a cap (D91), the start-up trim, HAVE's tail hash.
// Used by rx.mjs. Order of a flush: data fsynced, the counts logged and fsynced, the counts in memory, then ACKs;
// the log is compacted only after the memory holds what it wrote, so a compaction never writes a stale count.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { seedOfName } from './feed-gen.mjs';

const sha = (...b) => crypto.createHash('sha256').update(Buffer.concat(b)).digest();
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isId = (v) => /^[0-9a-f]{32}$/.test(v);
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const RETRY_MS = 3000; // protocol.md §8: retry a refused rename for 3 s, from 5 ms doubling to at most 200 ms apart
const REFUSED = ['EPERM', 'EBUSY', 'EACCES']; // Node's names for Win32 codes 5 and 32
export const META = 65536; // of the cap, kept for state.json and the atomic rewrites' copies

function writeTmp(tmp, text) {
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
function dirSync(file) {
  if (process.platform === 'win32') return; // NTFS journals the rename; Windows has no folder flush
  const d = fs.openSync(path.dirname(file), 'r');
  try { fs.fsyncSync(d); } finally { fs.closeSync(d); }
}
function gaveUp(counts, say, file, e) {
  counts.renameFailed++;
  say({ ev: 'rename-failed', file: path.basename(file), code: e.code }, `could not replace ${path.basename(file)} (${e.code}); another program may have it open`);
  const err = new Error(`${path.basename(file)} not written (${e.code})`);
  err.code = 'ERENAME';
  return err;
}

// writeAtomic(file, text, beforeRename): temporary file, fsync, rename (retried while Windows refuses it, RETRY_MS),
// folder fsync on POSIX. Throws when the rename gives up. Blocking: used only for the log's compaction, which nothing
// the tab waits for depends on (a refused rewrite keeps the old log). Node's renameSync is MoveFileExW with
// MOVEFILE_REPLACE_EXISTING; the Python receiver adds MOVEFILE_WRITE_THROUGH (protocol.md §8).
export function makeAtomic({ counts, say }) {
  return function writeAtomic(file, text, beforeRename) {
    const tmp = file + '.tmp';
    writeTmp(tmp, text);
    if (beforeRename) beforeRename();
    let wait = 5;
    const start = Date.now();
    for (;;) {
      try {
        fs.renameSync(tmp, file);
        break;
      } catch (e) {
        if (!REFUSED.includes(e.code) || Date.now() - start > RETRY_MS) throw gaveUp(counts, say, file, e);
        counts.renameRetries++;
        sleep(wait);
        wait = Math.min(200, wait * 2);
      }
    }
    dirSync(file);
  };
}

// The state file's snapshot (D94): the same rewrite, but its retries wait on timers, so a held state file never holds
// up WELCOME, COMMITTED or ACK. Resolves true when written, false when it gave up (the next change or start rewrites it).
export function makeAtomicAsync({ counts, say }) {
  return async function writeAtomicAsync(file, text) {
    const tmp = file + '.tmp';
    try {
      writeTmp(tmp, text);
    } catch (e) {
      counts.renameFailed++;
      say({ ev: 'snapshot-failed', code: e.code }, `could not write ${path.basename(tmp)} (${e.code}); the log holds the state`);
      return false;
    }
    let wait = 5;
    const start = Date.now();
    for (;;) {
      try {
        fs.renameSync(tmp, file);
        dirSync(file);
        return true;
      } catch (e) {
        if (!REFUSED.includes(e.code) || Date.now() - start > RETRY_MS) {
          gaveUp(counts, say, file, e);
          return false;
        }
        counts.renameRetries++;
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(200, wait * 2);
      }
    }
  };
}

// onRecord(parts): a log record that is not the store's own (rx-state.mjs: tokens and sessions), at start-up.
// stateLines(): those records for a compaction, written first. seg: the segment size for a new log; a log that has
// one (its G record) keeps it. store.seg is the one in use.
export function openStore({ dir, seg, cap, compactBytes, counts: C, say, crash, writeAtomic, onDurable, onRecord = () => {}, stateLines = () => [], beforeCompact = () => {} }) {
  const LOG_FILE = path.join(dir, 'files.log');
  const files = new Map();
  const nextIndex = {};
  const dirty = new Set();
  const leftovers = []; // segments whose unlink was refused: tried again at the next cap check
  let diskBytes = 0;
  let logBytes = 0;
  let logFd;
  let nextCompactAt = compactBytes;
  let dirtyBytes = 0;
  let dirtySince = 0;
  let diskFull = false;

  const segPath = (f, k) => path.join(dir, f.run, `${String(f.index).padStart(4, '0')}_${f.slug}.${String(k).padStart(6, '0')}.${f.ext}`);
  const slugOf = (name) => {
    let s = String(name).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[.]+/, '').slice(0, 60) || 'file';
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = '_' + s;
    return s;
  };
  const newFile = (run, id, index, name, ext) => ({ id, run, index, name, ext, slug: slugOf(name), seed: seedOfName(name), held: 0, next: 0, closedSize: null, firstSeg: 0, fd: null, fdSeg: -1, conn: null, replaced: null, verified: 0, corrupt: 0 });

  // ---- start-up: complete lines only (a torn last line was never fsynced whole, so never acknowledged), counts that
  // never fall; then every file trimmed back to its saved count, and a file shorter than that fails loudly.
  let hadSeg = false;
  if (fs.existsSync(LOG_FILE)) {
    const text = fs.readFileSync(LOG_FILE, 'utf8');
    const end = text.lastIndexOf('\n') + 1;
    if (end < text.length) {
      C.tornLines = 1;
      fs.truncateSync(LOG_FILE, Buffer.byteLength(text.slice(0, end)));
    }
    for (const line of text.slice(0, end).split('\n')) {
      const p = line.split(' ');
      if (p[0] === 'G' && p.length === 2 && Number.isInteger(Number(p[1])) && Number(p[1]) >= 4096) {
        seg = Number(p[1]);
        hadSeg = true;
        continue;
      }
      if (p[0] === 'F') {
        if (p.length === 6 && isId(p[2]) && /^[0-9a-f]{16}$/.test(p[1]) && Number(p[3]) > 0) files.set(p[2], newFile(p[1], p[2], Number(p[3]), Buffer.from(p[4], 'base64url').toString('utf8'), p[5]));
        continue;
      }
      if (!'DCRX'.includes(p[0]) || p[0] === '') {
        if (p[0]) onRecord(p);
        continue;
      }
      const f = files.get(p[1]);
      if (!f || p.length !== 3) continue;
      const n = Number(p[2]);
      if (p[0] === 'D' && isCount(n) && n >= f.held) f.held = f.next = n;
      else if (p[0] === 'C' && isCount(n)) f.closedSize = n;
      else if (p[0] === 'R' && isId(p[2])) f.replaced = p[2];
      else if (p[0] === 'X' && isCount(n) && n >= f.firstSeg) f.firstSeg = n;
    }
  }
  for (const f of files.values()) nextIndex[f.run] = Math.max(nextIndex[f.run] || 1, f.index + 1);
  const listing = new Map();
  for (const f of files.values()) {
    const runDir = path.join(dir, f.run);
    if (!listing.has(f.run)) listing.set(f.run, fs.existsSync(runDir) ? fs.readdirSync(runDir) : []);
    const prefix = `${String(f.index).padStart(4, '0')}_${f.slug}.`;
    const lastSeg = f.held > 0 ? Math.floor((f.held - 1) / seg) : -1;
    for (const n of listing.get(f.run)) {
      if (!n.startsWith(prefix)) continue;
      const k = Number(n.slice(prefix.length, prefix.length + 6));
      const file = path.join(runDir, n);
      const size = fs.statSync(file).size;
      if (k < f.firstSeg || k > lastSeg) {
        if (k > lastSeg) C.trimmed += size;
        fs.unlinkSync(file);
        continue;
      }
      const want = k < lastSeg ? seg : f.held - k * seg;
      if (size > want) {
        C.trimmed += size - want;
        fs.truncateSync(file, want);
      } else if (size < want) throw new Error(`${file} holds ${size} bytes, the log saved ${want} as durable: data acknowledged and lost`);
      diskBytes += want;
    }
    for (let k = f.firstSeg; k <= lastSeg; k++) if (!fs.existsSync(segPath(f, k))) throw new Error(`segment ${k} of ${f.name} is missing below its saved count ${f.held}`);
  }

  // ---- the log
  function compactLog() {
    const lines = [`G ${seg}`, ...stateLines()];
    for (const f of files.values()) {
      lines.push(`F ${f.run} ${f.id} ${f.index} ${Buffer.from(f.name).toString('base64url')} ${f.ext}`);
      if (f.firstSeg) lines.push(`X ${f.id} ${f.firstSeg}`);
      if (f.closedSize !== null) lines.push(`C ${f.id} ${f.closedSize}`);
      if (f.replaced) lines.push(`R ${f.id} ${f.replaced}`);
      if (f.held) lines.push(`D ${f.id} ${f.held}`);
    }
    if (logFd !== undefined) fs.closeSync(logFd); // Windows refuses to replace an open file
    logFd = undefined;
    try {
      writeAtomic(LOG_FILE, lines.join('\n') + '\n', () => crash('compact-tmp'));
      crash('compact-renamed');
      C.compactions = (C.compactions || 0) + 1;
      compacted = true;
    } catch {
      C.compactFailed = (C.compactFailed || 0) + 1; // the old log is still whole: keep appending to it
    }
    logFd = fs.openSync(LOG_FILE, 'a');
    logBytes = fs.fstatSync(logFd).size;
    nextCompactAt = logBytes + compactBytes; // after a refusal too: no 5 s retry on every append
  }
  let compacted = false;
  beforeCompact(); // rx-state.mjs moves an older state.json into memory here, so the compaction writes it atomically
  compactLog(); // also gives an old log its G record
  const firstCompaction = compacted;
  if (!hadSeg) C.newLog = true;
  // Deferred to the next turn of the event loop: a compaction (its rename may retry for 3 s) never holds up the
  // answer of the record that triggered it. Everything in memory is durable by then, as at any other moment.
  let compactQueued = false;
  const maybeCompact = () => {
    if (logBytes <= nextCompactAt || compactQueued) return;
    compactQueued = true;
    setImmediate(() => {
      compactQueued = false;
      if (logFd !== undefined && logBytes > nextCompactAt) compactLog();
    });
  };
  function logAppend(lines) {
    const text = lines.join('\n') + '\n';
    fs.writeSync(logFd, text);
    fs.fsyncSync(logFd);
    logBytes += Buffer.byteLength(text);
  }

  // Records of tokens and sessions (rx-state.mjs): appended and fsynced, then applied to memory (then), and only
  // then may the log be compacted, so a compaction never leaves out a record it was asked to keep.
  function logRecords(lines, then) {
    logAppend(lines);
    then();
    maybeCompact();
  }

  function addFile(run, id, name, ext) {
    nextIndex[run] = nextIndex[run] || 1;
    const f = newFile(run, id, nextIndex[run]++, name, ext);
    logAppend([`F ${f.run} ${f.id} ${f.index} ${Buffer.from(f.name).toString('base64url')} ${f.ext}`]);
    files.set(id, f);
    maybeCompact();
    return f;
  }
  function setClosed(f, size) {
    if (f.closedSize === size) return;
    logAppend([`C ${f.id} ${size}`]);
    f.closedSize = size;
    maybeCompact();
  }
  function setReplaced(f, by) {
    logAppend([`R ${f.id} ${by}`]);
    f.replaced = by;
    maybeCompact();
  }

  // ---- writing and durability
  // false: the cap is reached and nothing more can be dropped (the caller says BYE disk); nothing was written.
  function writeData(f, data) {
    if (diskBytes + logBytes + data.length > cap - META) {
      flush();
      if (!enforceCap(data.length)) return false;
    }
    let p = 0;
    while (p < data.length) {
      const k = Math.floor(f.next / seg);
      const n = Math.min((k + 1) * seg - f.next, data.length - p);
      if (f.fdSeg !== k) {
        if (f.fd !== null) {
          fs.fsyncSync(f.fd); // a finished segment is flushed before its bytes can be logged as durable
          fs.closeSync(f.fd);
        }
        fs.mkdirSync(path.dirname(segPath(f, k)), { recursive: true });
        f.fd = fs.openSync(segPath(f, k), 'a');
        f.fdSeg = k;
      }
      fs.writeSync(f.fd, data, p, n);
      p += n;
      f.next += n;
      diskBytes += n;
    }
    if (!dirty.size) dirtySince = Date.now();
    dirty.add(f);
    dirtyBytes += data.length;
    crash('data-written');
    return true;
  }
  function flush() {
    if (!dirty.size) return;
    const s = performance.now();
    for (const f of dirty) fs.fsyncSync(f.fd);
    logAppend([...dirty].map((f) => `D ${f.id} ${f.next}`));
    const ms = performance.now() - s;
    C.fsyncs++;
    if (ms > C.fsyncMsMax) C.fsyncMsMax = Math.round(ms);
    const done = [...dirty];
    for (const f of done) f.held = f.next;
    dirty.clear();
    dirtyBytes = 0;
    crash('durable');
    for (const f of done) onDurable(f);
    enforceCap();
    maybeCompact();
  }

  // D91: a rolling window under the cap. Only segments wholly below the durable count go, never the last two of a
  // file (HAVE's tail hash needs its last 4 KiB), oldest file first, down to 90 % of the cap. True when there is room.
  function enforceCap(coming = 0) {
    for (let i = leftovers.length - 1; i >= 0; i--) {
      try {
        fs.unlinkSync(leftovers[i].p);
        diskBytes -= leftovers[i].size;
        leftovers.splice(i, 1);
      } catch (e) {
        if (e.code === 'ENOENT') leftovers.splice(i, 1);
      }
    }
    const limit = cap - META;
    if (diskBytes + logBytes + coming > limit) {
      for (const f of [...files.values()].sort((a, b) => a.index - b.index)) {
        const lastSeg = f.held > 0 ? Math.floor((f.held - 1) / seg) : -1;
        while (f.firstSeg < lastSeg - 1 && diskBytes + logBytes + coming > limit * 0.9) {
          const k = f.firstSeg;
          logAppend([`X ${f.id} ${k + 1}`]); // logged first: a crash before the unlink leaves a file start-up removes
          f.firstSeg = k + 1;
          const p = segPath(f, k);
          let size = 0;
          try {
            size = fs.statSync(p).size;
            fs.unlinkSync(p);
            diskBytes -= size;
            C.segDeleted++;
          } catch (e) {
            if (e.code !== 'ENOENT') {
              leftovers.push({ p, size });
              C.unlinkFailed = (C.unlinkFailed || 0) + 1;
            }
          }
        }
      }
      maybeCompact();
    }
    const room = diskBytes + logBytes + coming <= limit;
    if (!room && !diskFull) say({ ev: 'disk-full' }, 'the disk cap is reached and nothing more can be dropped: BYE disk');
    diskFull = !room;
    return room;
  }

  function tailHash(f) {
    const m = Math.min(f.held, 4096);
    if (!m) return sha(Buffer.alloc(0));
    const parts = [];
    let from = f.held - m;
    while (from < f.held) {
      const k = Math.floor(from / seg);
      const end = Math.min((k + 1) * seg, f.held);
      const buf = Buffer.alloc(end - from);
      const fd = fs.openSync(segPath(f, k), 'r');
      try { fs.readSync(fd, buf, 0, buf.length, from - k * seg); } finally { fs.closeSync(fd); }
      parts.push(buf);
      from = end;
    }
    return sha(...parts);
  }

  function close() {
    for (const f of files.values()) if (f.fd !== null) fs.closeSync(f.fd);
    if (logFd !== undefined) fs.closeSync(logFd);
    logFd = undefined;
  }

  return {
    seg, files, segPath, addFile, logRecords, firstCompaction, setClosed, setReplaced, writeData, flush, enforceCap, tailHash, close,
    isDirty: (f) => dirty.has(f),
    hasDirty: () => dirty.size > 0,
    dirtyBytes: () => dirtyBytes,
    dirtySince: () => dirtySince,
    disk: () => diskBytes + logBytes,
  };
}
