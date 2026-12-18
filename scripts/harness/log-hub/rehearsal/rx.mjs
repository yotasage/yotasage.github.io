// The receiver stand-in of the link rehearsal (P1 of docs/log-hub/review-o11-opus.md §3.2, step N3a): the link
// protocol's data path (docs/log-hub/protocol.md, version 1) over a WebSocket and over the reserved POST binding
// (README.md "POST binding"), with durable writes, resume, a rolling window on disk, and a check of every byte
// against the feed (feed-gen.mjs). Node built-ins only; Noise from protocol/ref.mjs (node:crypto), so the sender's Web
// Crypto code (noise-wc.mjs) meets an independent implementation. Guards from reach/guards.mjs (P2).
//
// Run: node rx.mjs --port 8791 [--dir data/8791] [--token-file secrets/token.txt] [--cap 2e9] [--json]
// stdin: "summary" prints the state as one JSON line, "stop" ends cleanly (BYE shutdown). See README.md for flags.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { senderOf, makeLimiter, makeStrangers, cutIp } from '../reach/guards.mjs';
import { countWrong, seedOfName } from './feed-gen.mjs';
import { wireWebSocket } from './rx-ws.mjs';
import { parseToken, makeToken } from './link-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ref.mjs runs its own published-vector check when loaded: keep its lines off the console, but require the pass.
const ref = await (async () => {
  const log = console.log;
  const lines = [];
  console.log = (...a) => lines.push(a.join(' '));
  try {
    return await import('../protocol/ref.mjs');
  } finally {
    console.log = log;
    if (!lines.some((l) => l.includes('ALL PUBLISHED-VECTOR CHECKS PASS'))) {
      console.error('protocol/ref.mjs failed its published-vector check:\n' + lines.join('\n'));
      process.exit(3);
    }
  }
})();

// ---------------------------------------------------------------- options
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);
const PORT = Number(opt('port'));
if (!Number.isInteger(PORT) || PORT <= 0) {
  console.error('usage: node rx.mjs --port <n> [options]  (see README.md)');
  process.exit(2);
}
if (PORT === 8787 && !flag('public')) {
  console.error('port 8787 is the one the named tunnel publishes: add --public to listen there on purpose');
  process.exit(2);
}
const DIR = path.resolve(opt('dir', path.join(HERE, 'data', String(PORT))));
const RESULTS = path.resolve(opt('results', path.join(HERE, 'results')));
const TOKEN_FILE = path.resolve(opt('token-file', process.env.REHEARSAL_TOKEN_FILE || path.join(HERE, 'secrets', 'token.txt')));
const KIND = opt('kind', 'B');
const CAP = Number(opt('cap', '2e9'));
const WINDOW = Number(opt('window', String(2 * 1024 * 1024)));
const FSYNC_MS = Number(opt('fsync-ms', '1000'));
const FSYNC_BYTES = Number(opt('fsync-bytes', String(1024 * 1024)));
const SUMMARY_MS = Number(opt('summary-ms', '60000'));
const HOLD_MS = Number(opt('hold-ms', '1000'));
const JSON_OUT = flag('json');
const CRASH = (() => {
  const v = opt('crash-at');
  if (!v) return null;
  const [point, n] = v.split(':');
  return { point, n: Number(n || 1) };
})();
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, 'reachtest.yotasage.com', ...String(opt('hosts', '')).split(',').filter(Boolean)].map((h) => h.toLowerCase()));
const ORIGINS = new Set(['https://reachtest.yotasage.com', 'https://yotasage.github.io', 'http://localhost:3000', `http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, ...String(opt('origins', '')).split(',').filter(Boolean)]);
const MAX_CONNS = 8;
const MAX_PENDING = 4;
const MAX_POST = 1024 * 1024;
const T = { HELLO: 1, WELCOME: 2, CONFIRM: 3, COMMITTED: 4, FILE: 0x10, HAVE: 0x11, DATA: 0x12, ACK: 0x13, EVENT: 0x14, BYE: 0x20 };
const EMPTY = Buffer.alloc(0);
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const EXT = { text: 'txt', csv: 'csv', json: 'jsonl' };

fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(RESULTS, { recursive: true });
const STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const SUMMARY_FILE = path.join(RESULTS, `rx-${STAMP}-p${PORT}.jsonl`);
const strangers = makeStrangers(path.join(RESULTS, `strangers-${STAMP}-p${PORT}.jsonl`), 100);
const allow = makeLimiter();
const t0 = Date.now();

function say(obj, text) {
  if (JSON_OUT) console.log(JSON.stringify({ t: Date.now(), ...obj }));
  else if (text !== null) console.log(`${new Date().toISOString().slice(11, 19)}  ${text ?? JSON.stringify(obj)}`);
}

// ---------------------------------------------------------------- counts
const C = { rxBytes: 0, verified: 0, corrupt: 0, unverified: 0, dupOffered: 0, gapOffered: 0, acks: 0, fsyncs: 0, fsyncMsMax: 0, cacheHits: 0, hsOk: 0, refused: {}, closes: {}, segDeleted: 0, trimmed: 0, events: {}, renameRetries: 0, renameFailed: 0 };
const crashCounts = {};
function crash(point) {
  if (!CRASH || CRASH.point !== point) return;
  crashCounts[point] = (crashCounts[point] || 0) + 1;
  if (crashCounts[point] === CRASH.n) {
    say({ ev: 'crash', point }, `crashing on purpose at ${point}`);
    process.kill(process.pid, 'SIGKILL');
  }
}

// ---------------------------------------------------------------- files on disk: state, the append-only log, segments
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// P6: retry a refused rename from 5 ms, doubling, at most 200 ms apart, giving up after about 5 s.
function renameRetry(from, to) {
  let wait = 5;
  const start = Date.now();
  for (;;) {
    try {
      fs.renameSync(from, to);
      return true;
    } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || Date.now() - start > 5000) {
        C.renameFailed++;
        say({ ev: 'rename-failed', code: e.code }, `could not replace ${path.basename(to)} (${e.code}); another program may have it open`);
        return false;
      }
      C.renameRetries++;
      sleep(wait);
      wait = Math.min(200, wait * 2);
    }
  }
}
function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  fs.writeSync(fd, text);
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  if (renameRetry(tmp, file) && process.platform !== 'win32') {
    const d = fs.openSync(path.dirname(file), 'r');
    try { fs.fsyncSync(d); } finally { fs.closeSync(d); }
  }
}

const STATE_FILE = path.join(DIR, 'state.json');
const LOG_FILE = path.join(DIR, 'files.log');
let state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : { v: 1, segment: 0, tokens: {}, sessions: {} };
if (!state.segment) state.segment = Number(opt('segment', String(Math.max(65536, Math.min(64 * 1024 * 1024, Math.floor(CAP / 16 / 65536) * 65536)))));
const SEG = state.segment;
const saveState = () => writeAtomic(STATE_FILE, JSON.stringify(state));

const sha = (...b) => crypto.createHash('sha256').update(Buffer.concat(b)).digest();
const keyOfToken = (canonical) => sha(Buffer.from('loghub-link/1 psk token\0', 'ascii'), Buffer.from(canonical));
const keyOfResume = (S) => sha(Buffer.from('loghub-link/1 psk resume\0', 'ascii'), S);

// The token: from the git-ignored file, made there when missing. Never printed.
let tokenText;
if (fs.existsSync(TOKEN_FILE)) tokenText = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
else {
  tokenText = makeToken(KIND, (n) => crypto.randomBytes(n));
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, tokenText + '\n', { mode: 0o600, flag: 'wx' });
  say({ ev: 'token-made', file: TOKEN_FILE }, `a new token is in ${TOKEN_FILE} (not shown)`);
}
{
  const tok = parseToken(tokenText);
  const k = keyOfToken(tok.canonical).toString('hex');
  if (!state.tokens[k]) {
    state.tokens[k] = { kind: tok.kind, run: crypto.randomBytes(8).toString('hex'), made: Date.now() };
    saveState();
  }
  tokenText = null;
}

// files: id -> { id, run, index, name, ext, seed, held, next, closedSize, firstSeg, fd, fdSeg, conn, replaced, verified, corrupt }
const files = new Map();
let diskBytes = 0;
const segPath = (f, k) => path.join(DIR, f.run, `${String(f.index).padStart(4, '0')}_${f.slug}.${String(k).padStart(6, '0')}.${f.ext}`);
function slugOf(name) {
  let s = String(name).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^[.]+/, '').slice(0, 60) || 'file';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = '_' + s;
  return s;
}
function newFile(run, id, index, name, ext) {
  return { id, run, index, name, ext, slug: slugOf(name), seed: seedOfName(name), held: 0, next: 0, closedSize: null, firstSeg: 0, fd: null, fdSeg: -1, conn: null, replaced: null, verified: 0, corrupt: 0 };
}

// Start-up: read the log, then trim every file back to its saved count; a file shorter than that fails loudly.
if (fs.existsSync(LOG_FILE)) {
  for (const line of fs.readFileSync(LOG_FILE, 'utf8').split('\n')) {
    const p = line.split(' ');
    if (p[0] === 'F' && p.length === 6) files.set(p[2], newFile(p[1], p[2], Number(p[3]), Buffer.from(p[4], 'base64url').toString('utf8'), p[5]));
    const f = files.get(p[1]);
    if (!f) continue;
    if (p[0] === 'D') f.held = f.next = Number(p[2]);
    else if (p[0] === 'C') f.closedSize = Number(p[2]);
    else if (p[0] === 'R') f.replaced = p[2];
    else if (p[0] === 'X') f.firstSeg = Number(p[2]);
  }
}
const nextIndex = {};
for (const f of files.values()) nextIndex[f.run] = Math.max(nextIndex[f.run] || 1, f.index + 1);
{
  const byRun = new Map();
  for (const f of files.values()) {
    if (!byRun.has(f.run)) byRun.set(f.run, fs.existsSync(path.join(DIR, f.run)) ? fs.readdirSync(path.join(DIR, f.run)) : []);
    const names = byRun.get(f.run);
    const prefix = `${String(f.index).padStart(4, '0')}_${f.slug}.`;
    const lastSeg = f.held > 0 ? Math.floor((f.held - 1) / SEG) : -1;
    for (const n of names) {
      if (!n.startsWith(prefix)) continue;
      const k = Number(n.slice(prefix.length, prefix.length + 6));
      const file = path.join(DIR, f.run, n);
      const size = fs.statSync(file).size;
      if (k < f.firstSeg || k > lastSeg) {
        if (k > lastSeg) C.trimmed += size;
        fs.unlinkSync(file);
        continue;
      }
      const want = k < lastSeg ? SEG : f.held - k * SEG;
      if (size > want) {
        C.trimmed += size - want;
        fs.truncateSync(file, want);
      } else if (size < want) {
        console.error(`FAIL: ${file} holds ${size} bytes, the log saved ${want} as durable: data acknowledged and lost`);
        process.exit(4);
      }
      diskBytes += want;
    }
    for (let k = f.firstSeg; k <= lastSeg; k++)
      if (!fs.existsSync(segPath(f, k))) {
        console.error(`FAIL: segment ${k} of ${f.name} is missing below its saved count ${f.held}`);
        process.exit(4);
      }
  }
}
let logFd;
let logBytes = 0;
function compactLog() {
  const lines = [];
  for (const f of files.values()) {
    lines.push(`F ${f.run} ${f.id} ${f.index} ${Buffer.from(f.name).toString('base64url')} ${f.ext}`);
    if (f.firstSeg) lines.push(`X ${f.id} ${f.firstSeg}`);
    if (f.closedSize !== null) lines.push(`C ${f.id} ${f.closedSize}`);
    if (f.replaced) lines.push(`R ${f.id} ${f.replaced}`);
    if (f.held) lines.push(`D ${f.id} ${f.held}`);
  }
  const text = lines.length ? lines.join('\n') + '\n' : '';
  if (logFd !== undefined) fs.closeSync(logFd);
  writeAtomic(LOG_FILE, text);
  logFd = fs.openSync(LOG_FILE, 'a');
  logBytes = fs.fstatSync(logFd).size;
}
compactLog();
function logAppend(lines) {
  const text = lines.join('\n') + '\n';
  fs.writeSync(logFd, text);
  fs.fsyncSync(logFd);
  logBytes += Buffer.byteLength(text);
  if (logBytes > 1024 * 1024) compactLog();
}

// ---------------------------------------------------------------- writing, durability and ACKs
const dirty = new Set();
let dirtyBytes = 0;
let dirtySince = 0;
function writeData(f, data) {
  // Make everything durable first when this write would pass the cap, so old segments can go before it lands.
  if (diskBytes + logBytes + data.length > CAP - META) {
    flush();
    enforceCap(data.length);
  }
  let p = 0;
  while (p < data.length) {
    const k = Math.floor(f.next / SEG);
    const n = Math.min((k + 1) * SEG - f.next, data.length - p);
    if (f.fdSeg !== k) {
      if (f.fd !== null) {
        fs.fsyncSync(f.fd);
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
}
function flush() {
  if (!dirty.size) return;
  const s = performance.now();
  for (const f of dirty) fs.fsyncSync(f.fd);
  logAppend([...dirty].map((f) => `D ${f.id} ${f.next}`));
  const ms = performance.now() - s;
  C.fsyncs++;
  if (ms > C.fsyncMsMax) C.fsyncMsMax = Math.round(ms);
  crash('durable');
  for (const f of dirty) {
    f.held = f.next;
    const c = f.conn;
    if (c && !c.closed && c.ready.has(f.id)) {
      const b = Buffer.alloc(24);
      Buffer.from(f.id, 'hex').copy(b, 0);
      b.writeBigUInt64BE(BigInt(f.held), 16);
      sendSealed(c, T.ACK, b);
      C.acks++;
    }
  }
  dirty.clear();
  dirtyBytes = 0;
  enforceCap();
}
// D91: keep a rolling window under the cap. Only segments wholly below the durable count go, never the last two of
// a file (HAVE's tail hash needs its last 4 KiB), oldest file first, down to 90 % of the cap.
// The cap counts every file in the folder; META (64 KiB) is kept for state.json and the atomic rewrites' copies.
const META = 65536;
let diskFull = false;
function enforceCap(coming = 0) {
  if (diskBytes + logBytes + coming <= CAP - META) return;
  const order = [...files.values()].sort((a, b) => a.index - b.index);
  for (const f of order) {
    const lastSeg = f.held > 0 ? Math.floor((f.held - 1) / SEG) : -1;
    while (f.firstSeg < lastSeg - 1 && diskBytes + logBytes + coming > (CAP - META) * 0.9) {
      const k = f.firstSeg;
      logAppend([`X ${f.id} ${k + 1}`]);
      f.firstSeg = k + 1;
      try {
        diskBytes -= fs.statSync(segPath(f, k)).size;
        fs.unlinkSync(segPath(f, k));
        C.segDeleted++;
      } catch { /* already gone */ }
    }
  }
  if (diskBytes + logBytes + coming > CAP - META && !diskFull) {
    diskFull = true;
    say({ ev: 'disk-full' }, 'the disk cap is reached and nothing more can be dropped: BYE disk');
    for (const c of conns) if (c.phase === 'open') bye(c, 'disk');
  }
}

// ---------------------------------------------------------------- connections (transport-free)
const conns = new Set();
const pending = []; // connections before HELLO decrypted
const sessionConn = new Map();
let connSeq = 0;
function newConn(binding, sender, host) {
  const c = { n: ++connSeq, binding, sender, host, phase: 'hs1', openedAt: Date.now(), lastIn: Date.now(), sendN: 0, recvN: 0, sealedIn: 0, ready: new Set(), closed: false, session: null };
  conns.add(c);
  pending.push(c);
  if (pending.length > MAX_PENDING) {
    // the oldest of the sender holding the most (a sender with one never loses it while another has more)
    const per = new Map();
    for (const p of pending) per.set(p.sender, (per.get(p.sender) || 0) + 1);
    let worst = null;
    for (const [s, n] of per) if (!worst || n > per.get(worst)) worst = s;
    const victim = pending.find((p) => p.sender === worst && p !== c) || pending[0];
    strangers.totals.evicted++;
    closeConn(victim, 4429, 'pending pool full');
  }
  return c;
}
function leavePending(c) {
  const i = pending.indexOf(c);
  if (i >= 0) pending.splice(i, 1);
}
function closeConn(c, code, why) {
  if (c.closed) return;
  c.closed = true;
  C.closes[code] = (C.closes[code] || 0) + 1;
  leavePending(c);
  conns.delete(c);
  if (c.session && sessionConn.get(c.session) === c) sessionConn.delete(c.session);
  for (const f of files.values()) if (f.conn === c) f.conn = null;
  say({ ev: 'close', conn: c.n, binding: c.binding, code, why, phase: c.phase }, `#${c.n} ${c.binding} closed ${code} (${why}) in ${c.phase}`);
  c.closeRaw(code);
}
function sendSealed(c, type, body = EMPTY) {
  if (c.closed) return;
  const n = c.sendN++;
  if (n >= 2 ** 32 - 1) return closeConn(c, 4400, 'counter');
  c.sendRaw(ref.seal(c.kR2I, n, EMPTY, Buffer.concat([Buffer.from([type]), body])));
}
const sendJson = (c, type, obj) => sendSealed(c, type, Buffer.from(JSON.stringify(obj)));
function bye(c, reason) {
  sendJson(c, T.BYE, { reason });
  closeConn(c, 1000, 'BYE ' + reason);
}
function strict(body, required, optional = []) {
  if (body.length > 4096) throw new Error('JSON over 4096 bytes');
  const obj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
  const keys = Object.keys(obj);
  for (const k of required) if (!keys.includes(k)) throw new Error('missing ' + k);
  for (const k of keys) if (!required.includes(k) && !optional.includes(k)) throw new Error('unknown key ' + k);
  return obj;
}
const isHex = (v, bytes) => typeof v === 'string' && v.length === bytes * 2 && /^[0-9a-f]+$/.test(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;

function refuse(c, code, why) {
  C.refused[code] = (C.refused[code] || 0) + 1;
  if (code === 4401 || code === 4400) strangers.strange({ ev: 'handshake-refused', ip: cutIp(c.sender), code, why, binding: c.binding }, null);
  closeConn(c, code, why);
}

function handleUnit(c, u) {
  if (c.closed) return;
  c.lastIn = Date.now();
  if (c.phase === 'hs1') return handshake(c, u);
  let pt;
  try {
    pt = ref.open(c.kI2R, c.recvN++, EMPTY, u);
  } catch {
    return closeConn(c, 4400, 'sealed message did not decrypt');
  }
  if (c.recvN >= 2 ** 32 - 1) return closeConn(c, 4400, 'counter');
  c.sealedIn++;
  const type = pt[0];
  const body = pt.subarray(1);
  try {
    if (c.phase === 'hello') return onHello(c, type, body);
    if (c.phase === 'welcomed') {
      const s = state.sessions[c.session];
      if (type === T.CONFIRM && c.sealedIn === 2) return onConfirm(c, body);
      if (!s || !s.committed) return closeConn(c, 4400, 'not committed');
      c.phase = 'open';
    }
    if (c.phase === 'open') return onOpenMsg(c, type, body);
  } catch (e) {
    return closeConn(c, 4400, 'malformed: ' + e.message);
  }
}

function handshake(c, u) {
  if (u.length !== 64) return refuse(c, 4400, 'message 1 is not 64 bytes');
  const h = u.subarray(0, 16);
  if (h.toString('latin1', 0, 4) !== 'LHL1') return refuse(c, 4400, 'magic');
  if (h[4] !== 1) return refuse(c, 4426, 'version');
  if (!allow(c.sender, 'hs', 10)) return refuse(c, 4429, 'handshake rate');
  const keyType = h[5];
  const sid = h.subarray(8, 16);
  if (h[7] !== 0) return refuse(c, 4400, 'byte 7');
  let found = null;
  if (keyType === 1) {
    const kind = String.fromCharCode(h[6]);
    if (!'ABC'.includes(kind) || sid.some((x) => x)) return refuse(c, 4400, 'header');
    for (const [k, t] of Object.entries(state.tokens)) {
      if (t.kind !== kind) continue;
      try {
        found = { r: ref.responderMsg1(Buffer.from(h), Buffer.from(k, 'hex'), Buffer.from(u.subarray(16))), token: k };
        break;
      } catch { /* not this one */ }
    }
  } else if (keyType === 2) {
    if (h[6] !== 0) return refuse(c, 4400, 'header');
    const s = state.sessions[Buffer.from(sid).toString('hex')];
    if (s)
      try {
        found = { r: ref.responderMsg1(Buffer.from(h), Buffer.from(s.resumeKey, 'hex'), Buffer.from(u.subarray(16))), session: Buffer.from(sid).toString('hex'), token: s.token };
      } catch { /* wrong S */ }
  } else return refuse(c, 4400, 'key type');
  if (!found) return refuse(c, 4401, 'no key verifies');
  let r2;
  try {
    r2 = ref.responderMsg2(found.r.s, found.r.re, crypto.randomBytes(32), EMPTY);
  } catch {
    return refuse(c, 4400, 'X25519 failed');
  }
  c.kI2R = r2.kI2R;
  c.kR2I = r2.kR2I;
  c.keyType = keyType;
  c.token = found.token;
  c.resumeOf = found.session || null;
  c.phase = 'hello';
  c.msg2At = Date.now();
  C.hsOk++;
  c.sendRaw(r2.msg);
}

function onHello(c, type, body) {
  if (type !== T.HELLO) return closeConn(c, 4400, 'expected HELLO');
  const o = strict(body, ['build', 'end_in']);
  if (typeof o.build !== 'string' || Buffer.byteLength(o.build) > 64 || !(o.end_in === null || isCount(o.end_in))) throw new Error('HELLO values');
  const tok = state.tokens[c.token];
  let welcome;
  if (c.keyType === 1) {
    // a new pending session replaces this token's pending one
    for (const [id, s] of Object.entries(state.sessions))
      if (s.token === c.token && !s.committed) {
        const old = sessionConn.get(id);
        if (old) closeConn(old, 4409, 'pending session replaced');
        delete state.sessions[id];
      }
    const id = crypto.randomBytes(8).toString('hex');
    const S = crypto.randomBytes(32);
    state.sessions[id] = { resumeKey: keyOfResume(S).toString('hex'), token: c.token, committed: false, made: Date.now() };
    saveState();
    c.session = id;
    welcome = { session: id, run: tok.run, s: S.toString('hex'), kind: tok.kind, expires_in: null, window: WINDOW };
  } else {
    if (!state.sessions[c.resumeOf]) return closeConn(c, 4401, 'session gone');
    c.session = c.resumeOf;
    welcome = { session: c.session, run: tok.run, kind: tok.kind, expires_in: null, window: WINDOW };
  }
  const older = sessionConn.get(c.session);
  if (older && older !== c) closeConn(older, 4409, 'superseded');
  sessionConn.set(c.session, c);
  leavePending(c);
  c.phase = 'welcomed';
  crash('welcome');
  sendJson(c, T.WELCOME, welcome);
  say({ ev: 'welcome', conn: c.n, binding: c.binding, keyType: c.keyType, session: c.session }, `#${c.n} ${c.binding} WELCOME (key type ${c.keyType})`);
}

function onConfirm(c, body) {
  if (body.length) throw new Error('CONFIRM has a body');
  const s = state.sessions[c.session];
  if (!s) return closeConn(c, 4401, 'session gone');
  if (!s.committed) {
    for (const [id, o] of Object.entries(state.sessions))
      if (id !== c.session && o.token === s.token && o.committed) {
        const old = sessionConn.get(id);
        if (old) closeConn(old, 4409, 'ended by a newer commit');
        delete state.sessions[id];
      }
    s.committed = true;
    saveState();
    say({ ev: 'commit', conn: c.n, session: c.session }, `#${c.n} session committed`);
  }
  crash('commit');
  c.phase = 'open';
  sendSealed(c, T.COMMITTED);
}

function onOpenMsg(c, type, body) {
  if (type === T.FILE) {
    const o = JSON.parse(new TextDecoder().decode(body));
    const closed = o && o.state === 'closed';
    const m = strict(body, closed ? ['id', 'name', 'format', 'state', 'size'] : ['id', 'name', 'format', 'state']);
    if (!isHex(m.id, 16) || typeof m.name !== 'string' || Buffer.byteLength(m.name) > 200 || !EXT[m.format] || !['open', 'closed'].includes(m.state) || (closed && !isCount(m.size))) throw new Error('FILE values');
    if (c.ready.has(m.id)) throw new Error('second FILE for one id');
    const run = state.tokens[c.token].run;
    let f = files.get(m.id);
    if (!f) {
      nextIndex[run] = nextIndex[run] || 1;
      f = newFile(run, m.id, nextIndex[run]++, m.name, EXT[m.format]);
      files.set(m.id, f);
      logAppend([`F ${f.run} ${f.id} ${f.index} ${Buffer.from(f.name).toString('base64url')} ${f.ext}`]);
    } else if (f.run !== run) throw new Error('file of another run');
    if (closed) {
      if (f.closedSize !== null && f.closedSize !== m.size) throw new Error('size changed');
      if (m.size < f.next) throw new Error('size below what is held');
      if (f.closedSize === null) logAppend([`C ${f.id} ${m.size}`]);
      f.closedSize = m.size;
    }
    if (dirty.has(f)) flush();
    f.conn = c;
    crash('have');
    const b = Buffer.alloc(56);
    Buffer.from(f.id, 'hex').copy(b, 0);
    b.writeBigUInt64BE(BigInt(f.held), 16);
    tailHash(f).copy(b, 24);
    c.ready.add(f.id);
    sendSealed(c, T.HAVE, b);
    return;
  }
  if (type === T.DATA) {
    if (body.length < 25 || body.length > 24 + 32768) throw new Error('DATA length');
    const id = body.subarray(0, 16).toString('hex');
    if (!c.ready.has(id)) throw new Error('DATA before FILE/HAVE');
    const f = files.get(id);
    const off = Number(body.readBigUInt64BE(16));
    const data = body.subarray(24);
    if (off !== f.next) {
      if (off < f.next) C.dupOffered += Math.min(data.length, f.next - off);
      else C.gapOffered += off - f.next;
      return closeConn(c, 4400, `DATA at ${off}, expected ${f.next}`);
    }
    if (f.closedSize !== null && off + data.length > f.closedSize) return closeConn(c, 4400, 'DATA beyond the closed size');
    C.rxBytes += data.length;
    if (f.seed !== null) {
      const bad = countWrong(f.seed, off, data);
      f.corrupt += bad;
      f.verified += data.length - bad;
      C.corrupt += bad;
      C.verified += data.length - bad;
      if (bad) say({ ev: 'corrupt', file: f.name, off, bad }, `CORRUPT: ${bad} bytes wrong at ${off} in ${f.name}`);
    } else C.unverified += data.length;
    writeData(f, data);
    if (dirtyBytes >= FSYNC_BYTES) flush();
    return;
  }
  if (type === T.EVENT) {
    const o = JSON.parse(new TextDecoder().decode(body));
    const keys = { closed: ['type', 'id', 'size'], abandoned: ['type', 'id'], replaced: ['type', 'id', 'by'], health: ['type', 'source', 'state'] }[o && o.type];
    if (!keys) throw new Error('EVENT type');
    const e = strict(body, keys);
    C.events[e.type] = (C.events[e.type] || 0) + 1;
    if (e.type === 'closed') {
      const f = files.get(e.id);
      if (!f || !isCount(e.size) || e.size < f.next) throw new Error('EVENT closed values');
      if (f.closedSize === null) logAppend([`C ${f.id} ${e.size}`]);
      f.closedSize = e.size;
    } else if (e.type === 'replaced') {
      const f = files.get(e.id);
      if (f && isHex(e.by, 16)) {
        f.replaced = e.by;
        logAppend([`R ${f.id} ${e.by}`]);
      }
    }
    say({ ev: 'event', type: e.type, conn: c.n }, null);
    return;
  }
  if (type === T.BYE) {
    const o = strict(body, ['reason']);
    if (!['stop', 'end', 'rekey'].includes(o.reason)) throw new Error('BYE reason');
    flush();
    if (o.reason !== 'rekey') {
      delete state.sessions[c.session];
      saveState();
    }
    return closeConn(c, 1000, 'tab BYE ' + o.reason);
  }
  throw new Error('type ' + type + ' in an open session');
}

function tailHash(f) {
  const m = Math.min(f.held, 4096);
  if (!m) return sha(EMPTY);
  const parts = [];
  let from = f.held - m;
  while (from < f.held) {
    const k = Math.floor(from / SEG);
    const end = Math.min((k + 1) * SEG, f.held);
    const buf = Buffer.alloc(end - from);
    const fd = fs.openSync(segPath(f, k), 'r');
    try { fs.readSync(fd, buf, 0, buf.length, from - k * SEG); } finally { fs.closeSync(fd); }
    parts.push(buf);
    from = end;
  }
  return sha(...parts);
}

// ---------------------------------------------------------------- the HTTP server: guards, WebSocket, POST
function guard(req, res) {
  const host = String(req.headers.host || '').toLowerCase();
  const origin = req.headers.origin;
  if (origin !== undefined && ORIGINS.has(origin) && res) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  if (!HOSTS.has(host)) return [421, 'host'];
  if (origin !== undefined && !ORIGINS.has(origin)) return [403, 'origin'];
  return null;
}
function stranger(req, sender, ev, extra = {}) {
  strangers.totals.requests++;
  strangers.totals.senders.add(cutIp(sender));
  strangers.countAsked(req.method, req.url);
  strangers.strange({ ev, ip: cutIp(sender), method: String(req.method).slice(0, 10), path: String(req.url).slice(0, 120), ...extra }, null);
}

const server = http.createServer({ headersTimeout: 10000, requestTimeout: 35000, keepAliveTimeout: 75000 }, (req, res) => {
  const sender = senderOf(req);
  const bad = guard(req, res);
  if (bad) {
    stranger(req, sender, 'refused-' + bad[1]);
    res.writeHead(bad[0]).end();
    return;
  }
  const url = String(req.url).split('?')[0];
  if (req.method === 'GET' && url === '/ping') return void res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
  if (req.method === 'OPTIONS') {
    stranger(req, sender, 'preflight', { asked: String(req.headers['access-control-request-headers'] || '').slice(0, 80) });
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '600' }).end();
    return;
  }
  if (req.method !== 'POST' || url !== '/link') {
    stranger(req, sender, 'not-found');
    res.writeHead(404).end();
    return;
  }
  const len = Number(req.headers['content-length']);
  if (!Number.isFinite(len) || req.headers['transfer-encoding']) return void res.writeHead(411).end();
  if (len > MAX_POST || len < 20) return void res.writeHead(413).end();
  const chunks = [];
  let got = 0;
  const timer = setTimeout(() => {
    res.writeHead(408).end();
    req.destroy();
  }, 30000);
  req.on('data', (d) => {
    got += d.length;
    if (got > len) req.destroy();
    else chunks.push(d);
  });
  req.on('error', () => clearTimeout(timer));
  req.on('aborted', () => clearTimeout(timer));
  req.on('end', () => {
    clearTimeout(timer);
    if (got !== len) return;
    onPost(req, res, sender, Buffer.concat(chunks));
  });
});
server.on('clientError', (e, socket) => socket.destroy());

// ---- POST binding
const channels = new Map(); // chan hex -> { conn, lastSeq, lastReply, waiters, outbox, closedCode, at }
function encodeReply(ch) {
  const units = ch.outbox.splice(0);
  let n = 3;
  for (const u of units) n += 2 + u.length;
  const out = Buffer.alloc(n);
  out[0] = ch.closedCode !== null ? 1 : 0;
  out.writeUInt16BE(ch.closedCode ?? 0, 1);
  let at = 3;
  for (const u of units) {
    out.writeUInt16BE(u.length, at);
    u.copy(out, at + 2);
    at += 2 + u.length;
  }
  return out;
}
const replyBytes = (res, buf) => res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }).end(buf);
function answer(ch) {
  if (!ch.waiters) return;
  clearTimeout(ch.holdTimer);
  const buf = encodeReply(ch);
  ch.lastReply = buf;
  for (const res of ch.waiters) replyBytes(res, buf);
  ch.waiters = null;
}
function onPost(req, res, sender, body) {
  const chan = body.subarray(0, 16).toString('hex');
  const seq = body.readUInt32BE(16);
  let units;
  try {
    units = [];
    for (let at = 20; at < body.length; ) {
      const n = body.readUInt16BE(at);
      if (at + 2 + n > body.length) throw new Error('cut');
      units.push(Buffer.from(body.subarray(at + 2, at + 2 + n)));
      at += 2 + n;
    }
    if (units.length > 64) throw new Error('too many units');
  } catch {
    return void res.writeHead(400).end();
  }
  let ch = channels.get(chan);
  const closedReply = (code) => replyBytes(res, Buffer.from([1, code >> 8, code & 255]));
  if (!ch) {
    if (seq !== 0) return closedReply(1001); // no such channel (the receiver restarted, or it was dropped): open a new one
    if (!allow(sender, 'open', 20)) return void res.writeHead(429, { 'retry-after': '1' }).end();
    if (conns.size >= MAX_CONNS) return closedReply(4429);
    if (units.length !== 1) return closedReply(4400);
    const c = newConn('post', sender, req.headers.host);
    ch = { conn: c, lastSeq: -1, lastReply: null, waiters: null, outbox: [], closedCode: null, at: Date.now() };
    channels.set(chan, ch);
    c.sendRaw = (u) => {
      ch.outbox.push(u);
      if (ch.waiters && ch.holding) answer(ch);
    };
    c.closeRaw = (code) => {
      ch.closedCode = code;
      if (ch.waiters && ch.holding) answer(ch);
      setTimeout(() => channels.delete(chan), 60000).unref();
    };
  } else if (!allow(sender, 'auth', 400)) return void res.writeHead(429, { 'retry-after': '1' }).end();
  ch.at = Date.now();
  ch.conn.lastIn = ch.at;
  if (seq === ch.lastSeq) {
    C.cacheHits++;
    if (ch.waiters) ch.waiters.push(res);
    else replyBytes(res, ch.lastReply);
    return;
  }
  if (seq !== ch.lastSeq + 1) return closedReply(4400);
  ch.lastSeq = seq;
  ch.waiters = [res];
  ch.holding = false;
  if (ch.closedCode === null) for (const u of units) handleUnit(ch.conn, u);
  if (ch.outbox.length || ch.closedCode !== null || units.length) return answer(ch);
  ch.holding = true; // a poll: held until the receiver has something to say, HOLD_MS at most
  ch.holdTimer = setTimeout(() => answer(ch), HOLD_MS);
}

// ---- WebSocket binding (RFC 6455: masking, fragmented messages, binary only, 65,535 bytes at most)
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  const sender = senderOf(req);
  const httpRefuse = (code, text, ev) => {
    stranger(req, sender, ev);
    socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };
  const bad = guard(req, null);
  if (bad) return httpRefuse(bad[0], bad[0] === 421 ? 'Misdirected Request' : 'Forbidden', 'refused-' + bad[1]);
  if (String(req.url).split('?')[0] !== '/link') return httpRefuse(404, 'Not Found', 'not-found');
  if (!allow(sender, 'upgrade', 20)) return httpRefuse(429, 'Too Many Requests', 'rate');
  const key = req.headers['sec-websocket-key'];
  if (req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || !key || req.headers['content-length'] || req.headers['transfer-encoding'])
    return httpRefuse(400, 'Bad Request', 'bad-upgrade');
  if (conns.size >= MAX_CONNS) return httpRefuse(503, 'Service Unavailable', 'full');
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const c = newConn('ws', sender, req.headers.host);
  wireWebSocket(socket, head, c, { closeConn, handleUnit, counts: C });
});

// ---------------------------------------------------------------- timers: durability, liveness, the minute summary
const flushTimer = setInterval(() => {
  if (dirty.size && Date.now() - dirtySince >= FSYNC_MS - 50) flush();
}, 100);
let lastPing = Date.now();
const liveTimer = setInterval(() => {
  const now = Date.now();
  const ping = now - lastPing >= 20000;
  if (ping) lastPing = now;
  for (const c of [...conns]) {
    if (c.phase === 'hs1' && now - c.openedAt > 10000) refuse(c, 4408, 'no message 1 within 10 s');
    else if (c.phase === 'hello' && now - c.msg2At > 10000) refuse(c, 4408, 'no HELLO within 10 s');
    else if (now - c.lastIn > 75000) closeConn(c, 1001, 'nothing for 75 s');
    else if (ping && c.ping && c.phase !== 'hs1') c.ping();
  }
}, 1000);
let lastMinute = { t: Date.now(), cpu: process.cpuUsage(), rx: 0, durable: 0 };
const durableNow = () => [...files.values()].reduce((s, f) => s + f.held, 0);
function summaryLine(final = false) {
  const now = Date.now();
  const cpu = process.cpuUsage(lastMinute.cpu);
  const d = durableNow();
  const line = {
    t: new Date(now).toISOString(),
    final,
    up_s: Math.round((now - t0) / 1000),
    conns: conns.size,
    pending: pending.length,
    rx_bytes: C.rxBytes - lastMinute.rx,
    durable: d,
    durable_delta: d - lastMinute.durable,
    verified: C.verified,
    corrupt: C.corrupt,
    unverified: C.unverified,
    dup_offered: C.dupOffered,
    gap_offered: C.gapOffered,
    trimmed_at_start: C.trimmed,
    acks: C.acks,
    fsyncs: C.fsyncs,
    fsync_ms_max: C.fsyncMsMax,
    post_cache_hits: C.cacheHits,
    fragmented: C.fragmented || 0,
    handshakes_ok: C.hsOk,
    refused: C.refused,
    closes: C.closes,
    events: C.events,
    cpu_ms: Math.round((cpu.user + cpu.system) / 1000),
    disk_bytes: diskBytes + logBytes,
    segments_deleted: C.segDeleted,
    rename_retries: C.renameRetries,
    strangers: strangers.totals.requests,
  };
  lastMinute = { t: now, cpu: process.cpuUsage(), rx: C.rxBytes, durable: d };
  try {
    fs.appendFileSync(SUMMARY_FILE, JSON.stringify(line) + '\n');
  } catch (e) {
    console.error('cannot write the summary:', e.message);
  }
  say({ ev: 'minute', ...line }, `durable ${d} B (+${line.durable_delta}), corrupt ${C.corrupt}, dup ${C.dupOffered}, gap ${C.gapOffered}, conns ${conns.size}, cpu ${line.cpu_ms} ms`);
}
const minuteTimer = setInterval(() => summaryLine(), SUMMARY_MS);

function fullSummary() {
  return {
    ev: 'summary',
    files: [...files.values()].map((f) => ({ id: f.id, name: f.name, run: f.run, index: f.index, held: f.held, next: f.next, verified: f.verified, corrupt: f.corrupt, closedSize: f.closedSize, firstSeg: f.firstSeg, replaced: f.replaced, path: segPath(f, 0) })),
    sessions: Object.entries(state.sessions).map(([id, s]) => ({ id, committed: s.committed })),
    segment: SEG,
    disk: diskBytes + logBytes,
    conns: conns.size,
    pending: pending.length,
    open: [...conns].map((c) => ({ n: c.n, binding: c.binding, phase: c.phase, age: Date.now() - c.openedAt })),
    counts: { ...C, strangers: strangers.totals.requests },
  };
}

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  flush();
  for (const c of [...conns]) if (c.phase === 'open' || c.phase === 'welcomed') bye(c, 'shutdown');
  for (const c of [...conns]) closeConn(c, 1001, 'shutting down');
  summaryLine(true);
  clearInterval(flushTimer);
  clearInterval(liveTimer);
  clearInterval(minuteTimer);
  for (const f of files.values()) if (f.fd !== null) fs.closeSync(f.fd);
  fs.closeSync(logFd);
  server.close();
  setTimeout(() => process.exit(0), 300).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.stdin.setEncoding('utf8');
let inBuf = '';
process.stdin.on('data', (d) => {
  inBuf += d;
  let i;
  while ((i = inBuf.indexOf('\n')) >= 0) {
    const cmd = inBuf.slice(0, i).trim();
    inBuf = inBuf.slice(i + 1);
    if (cmd === 'summary') console.log(JSON.stringify({ t: Date.now(), ...fullSummary() }));
    else if (cmd === 'stop') stop();
  }
});
process.stdin.on('error', () => {});

server.listen(PORT, '127.0.0.1', () => {
  say({ ev: 'listening', port: PORT, dir: DIR, segment: SEG, cap: CAP, files: files.size, trimmed: C.trimmed }, `listening on 127.0.0.1:${PORT}, data in ${DIR} (segment ${SEG} B, cap ${CAP} B), ${files.size} files known, ${C.trimmed} unsaved bytes trimmed`);
});
