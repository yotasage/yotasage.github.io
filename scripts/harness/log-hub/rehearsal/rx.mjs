// The receiver stand-in of the link rehearsal (P1 of docs/log-hub/review-o11-opus.md §3.2, step N3a): the link
// protocol's data path (docs/log-hub/protocol.md, version 1) over a WebSocket (rx-ws.mjs) and over the reserved POST
// binding (rx-post.mjs), with durable writes, resume and a rolling window on disk (rx-store.mjs), and a check of every
// byte against the feed (feed-gen.mjs). Node built-ins only; Noise from protocol/ref.mjs (node:crypto), so the
// sender's Web Crypto code (noise-wc.mjs) meets an independent implementation. Guards from reach/guards.mjs (P2).
//
// Run: node rx.mjs --port 8791 [--dir data/8791] [--token-file secrets/token.txt] [--cap 2e9] [--json]
// stdin: "summary" (the state as one JSON line), "stop" (BYE shutdown, exit), "bye <reason>" (BYE to every open tab:
// stop, expired, quota, disk, shutdown), "mute" (no more ACKs on the open connections), "revoke <n>" (the n-th
// token, logged before it is reported done). Flags: README.md.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { senderOf, makeLimiter, makeStrangers, cutIp } from '../reach/guards.mjs';
import { makeHeaderLog } from './rx-headers.mjs';
import { countWrong } from './feed-gen.mjs';
import { wireWebSocket } from './rx-ws.mjs';
import { makePost } from './rx-post.mjs';
import { makeAtomic, makeAtomicAsync, openStore } from './rx-store.mjs';
import { makeState } from './rx-state.mjs';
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
const COMPACT_BYTES = Number(opt('compact-bytes', String(1024 * 1024)));
const PENDING_MS = 15 * 60000;
const DEAD_QUIET = 5; // D98: dead tokens are tried while at most this many consent handshakes came in 10 s
// --fault-data-at n: every DATA at or beyond offset n is answered with 4400 (the loop guard's check in test-o1.mjs)
const FAULT_AT = opt('fault-data-at') ? Number(opt('fault-data-at')) : null;
const JSON_OUT = flag('json');
const CRASH = (() => {
  const v = opt('crash-at');
  if (!v) return null;
  const [point, n] = v.split(':');
  return { point, n: Number(n || 1) };
})();
// --hosts and --origins as Funnel and a browser print them are taken too (notes-O3.md): a host loses a scheme and a
// trailing '/', an origin a trailing '/' (and gets https:// when it has no scheme).
const listOpt = (name) => String(opt(name, '')).split(',').map((v) => v.trim()).filter(Boolean);
const hostOf = (v) => v.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/+$/, '');
const originOf = (v) => (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : 'https://' + v).replace(/\/+$/, '').toLowerCase();
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, 'reachtest.yotasage.com', ...listOpt('hosts').map(hostOf)].map((h) => h.toLowerCase()));
const ORIGINS = new Set(['https://reachtest.yotasage.com', 'https://yotasage.github.io', 'http://localhost:3000', `http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, ...listOpt('origins').map(originOf)]);
const MAX_CONNS = 8;
const MAX_PENDING = 4;
const T = { HELLO: 1, WELCOME: 2, CONFIRM: 3, COMMITTED: 4, PING: 5, PONG: 6, FILE: 0x10, HAVE: 0x11, DATA: 0x12, ACK: 0x13, EVENT: 0x14, BYE: 0x20 };
const EMPTY = Buffer.alloc(0);
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const EXT = { text: 'txt', csv: 'csv', json: 'jsonl' };

fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(RESULTS, { recursive: true });
const STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const SUMMARY_FILE = path.join(RESULTS, `rx-${STAMP}-p${PORT}.jsonl`);
const strangers = makeStrangers(path.join(RESULTS, `strangers-${STAMP}-p${PORT}.jsonl`), 100);
const allow = makeLimiter();
const headerLog = flag('header-log') ? makeHeaderLog(path.join(RESULTS, `headers-${STAMP}-p${PORT}.jsonl`)) : null;
const t0 = Date.now();

function say(obj, text) {
  if (JSON_OUT) console.log(JSON.stringify({ t: Date.now(), ...obj }));
  else if (text !== null) console.log(`${new Date().toISOString().slice(11, 19)}  ${text ?? JSON.stringify(obj)}`);
}

// ---------------------------------------------------------------- counts
const C = { preflights: 0, pageGets: 0, rxBytes: 0, verified: 0, corrupt: 0, unverified: 0, dupOffered: 0, gapOffered: 0, acks: 0, fsyncs: 0, fsyncMsMax: 0, cacheHits: 0, hsOk: 0, refused: {}, closes: {}, segDeleted: 0, trimmed: 0, events: {}, renameRetries: 0, renameFailed: 0, pings: 0 };
const crashCounts = {};
function crash(point) {
  if (!CRASH || CRASH.point !== point) return;
  crashCounts[point] = (crashCounts[point] || 0) + 1;
  if (crashCounts[point] === CRASH.n) {
    say({ ev: 'crash', point }, `crashing on purpose at ${point}`);
    process.kill(process.pid, 'SIGKILL');
  }
}

// ---------------------------------------------------------------- state, token, files
// D94: tokens and sessions are records in files.log (rx-state.mjs), the point of commit; state.json is its snapshot,
// read at start-up only to move an older folder's state into the log.
const writeAtomic = makeAtomic({ counts: C, say });
const STATE_FILE = path.join(DIR, 'state.json');
// read only for an older folder's migration and segment size; a torn, corrupt or locked snapshot is ignored (the log
// holds the state)
const oldState = (() => {
  try {
    return fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : null;
  } catch (e) {
    say({ ev: 'snapshot-unread', code: e.code || 'parse' }, `state.json not read (${e.message}); the log holds the state`);
    return null;
  }
})();
const SEG_WANT = (oldState && Number.isInteger(oldState.segment) && oldState.segment) || Number(opt('segment', String(Math.max(65536, Math.min(64 * 1024 * 1024, Math.floor(CAP / 16 / 65536) * 65536)))));
if (!Number.isInteger(SEG_WANT) || SEG_WANT < 4096) {
  console.error('--segment must be at least 4096 bytes (HAVE hashes the last 4 KiB of a file)');
  process.exit(2);
}
const st = makeState({ say, crash, writeAtomicAsync: makeAtomicAsync({ counts: C, say }), file: STATE_FILE });

const sha = (...b) => crypto.createHash('sha256').update(Buffer.concat(b)).digest();
const keyOfToken = (canonical) => sha(Buffer.from('loghub-link/1 psk token\0', 'ascii'), Buffer.from(canonical));
const keyOfResume = (S) => sha(Buffer.from('loghub-link/1 psk resume\0', 'ascii'), S);

// The tokens: from git-ignored files, made there when missing. Never printed. One token is one session at a time
// (a newer commit ends the older), so a receiver fed by several tabs needs one token per tab: --tokens n adds
// <token-file>.2.token ... <token-file>.n.token. stdin "revoke <n>" revokes the n-th (1 = --token-file).
const N_TOKENS = Number(opt('tokens', '1'));
if (!Number.isInteger(N_TOKENS) || N_TOKENS < 1 || N_TOKENS > 32) {
  console.error('--tokens must be a whole number from 1 to 32');
  process.exit(2);
}
const tokenList = [];
for (let i = 1; i <= N_TOKENS; i++) {
  const file = i === 1 ? TOKEN_FILE : `${TOKEN_FILE}.${i}.token`;
  let tokenText;
  if (fs.existsSync(file)) tokenText = fs.readFileSync(file, 'utf8').trim();
  else {
    tokenText = makeToken(KIND, (n) => crypto.randomBytes(n));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, tokenText + '\n', { mode: 0o600, flag: 'wx' });
    say({ ev: 'token-made', file }, `a new token is in ${file} (not shown)`);
  }
  const tok = parseToken(tokenText);
  tokenList.push({ key: keyOfToken(tok.canonical).toString('hex'), kind: tok.kind, run: crypto.randomBytes(8).toString('hex') });
}

let store;
try {
  let migrated = [];
  store = openStore({ dir: DIR, seg: SEG_WANT, cap: CAP, compactBytes: COMPACT_BYTES, counts: C, say, crash, writeAtomic, onDurable: sendAck, onRecord: st.apply, stateLines: st.lines, beforeCompact: () => (migrated = st.migrate(oldState)) });
  st.attach(store);
  if (!store.firstCompaction) st.appendMigrated(migrated); // the compaction was refused: append them instead
  st.addTokens(tokenList); // T records for new ones, in one append
  st.snapshot();
} catch (e) {
  console.error('FAIL: ' + e.message);
  process.exit(4);
}
const SEG = store.seg;
const files = store.files;
function sendAck(f) {
  const c = f.conn;
  if (!c || c.closed || c.muted || !c.ready.has(f.id)) return;
  const b = Buffer.alloc(24);
  Buffer.from(f.id, 'hex').copy(b, 0);
  b.writeBigUInt64BE(BigInt(f.held), 16);
  sendSealed(c, T.ACK, b);
  C.acks++;
}

// ---------------------------------------------------------------- connections (transport-free)
const conns = new Set();
const pending = []; // connections before HELLO decrypted
const sessionConn = new Map();
let connSeq = 0;
// The oldest pending connection of the sender holding the most (counting a newcomer from `sender`): a sender with one
// never loses it while another has more.
function evictPending(sender) {
  const per = new Map();
  for (const p of pending) per.set(p.sender, (per.get(p.sender) || 0) + 1);
  if (sender !== null) per.set(sender, (per.get(sender) || 0) + 1);
  let worst = null;
  for (const [s, n] of per) if (worst === null || n > per.get(worst)) worst = s;
  const victim = pending.find((p) => p.sender === worst) || pending[0];
  if (!victim) return false;
  strangers.totals.evicted++;
  closeConn(victim, 4429, 'pending pool full');
  return true;
}
// Room for one more connection: at 8, a pending one is evicted first; refused only when all 8 have a session.
function makeRoom(sender) {
  if (conns.size < MAX_CONNS) return true;
  return pending.length > 0 && evictPending(sender);
}
function newConn(binding, sender, host) {
  const c = { n: ++connSeq, binding, sender, host, phase: 'hs1', openedAt: Date.now(), lastIn: Date.now(), sendN: 0, recvN: 0, sealedIn: 0, ready: new Set(), shortClosed: new Map(), closed: false, session: null };
  if (pending.length >= MAX_PENDING) evictPending(sender);
  conns.add(c);
  pending.push(c);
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
  if (GUARD_CODES.includes(code)) loopGuard(c, code, why);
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
// JSON bodies (protocol.md §5): at most 4,096 bytes, checked before parsing; one object; exactly the listed keys.
function json(body) {
  if (body.length > 4096) throw new Error('JSON over 4096 bytes');
  const obj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
  return obj;
}
function keys(obj, required) {
  const k = Object.keys(obj);
  if (k.length !== required.length || !required.every((r) => k.includes(r))) throw new Error('keys ' + k.join(','));
  return obj;
}
const isHex = (v, bytes) => typeof v === 'string' && v.length === bytes * 2 && /^[0-9a-f]+$/.test(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const shortText = (v, max) => typeof v === 'string' && Buffer.byteLength(v) <= max;

// D98: dead tokens (spent, revoked) are tried only while consent handshakes are few, so a flood costs no more keys.
const consentTimes = [];
function consentQuiet() {
  const t = Date.now();
  consentTimes.push(t);
  while (t - consentTimes[0] > 10000) consentTimes.shift();
  return consentTimes.length <= DEAD_QUIET;
}
// D98's loop guard, the receiver's side: the same protocol error (4400, or a framing close 1002/1008/1009) after
// WELCOME at the same file and offset three times in a row for one session is an alert line (home is told); the tab
// stops itself (link-core.mjs). DATA accepted past that offset, or the session's end, clears the row.
const loops = new Map();
const GUARD_CODES = [4400, 1002, 1008, 1009];
function loopGuard(c, code, why) {
  if (!c.session || !['welcomed', 'open'].includes(c.phase)) return;
  const key = `${code} ${why} | ${c.lastData || '-'}`;
  const l = loops.get(c.session);
  const n = l && l.key === key ? l.n + 1 : 1;
  const [id, off] = (c.lastData || '-@0').split('@');
  loops.set(c.session, { key, n, id, off: Number(off) });
  if (n === 3) say({ ev: 'alert', kind: 'loop', session: c.session, why, where: c.lastData || null, n }, `ALERT: the same protocol error three times in a row (${why}, at ${c.lastData || '-'}); the tab should stop`);
}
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
      const s = st.sessions.get(c.session);
      if (type === T.CONFIRM && c.sealedIn === 2) return onConfirm(c, body);
      if (!s || !s.committed) return closeConn(c, 4400, 'not committed');
      c.phase = 'open';
    }
    if (c.phase === 'open') return onOpenMsg(c, type, body);
  } catch (e) {
    // a record or a write that failed (a full or failing disk): try again later, never a protocol error (4400 would
    // count toward the tab's loop guard)
    if (e.code === 'ELOG' || e.syscall) return closeConn(c, 1013, 'state not saved: ' + e.message);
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
    // D98: live tokens first; dead ones (spent, revoked) only while consent handshakes are few, to tell 4403 from 4401.
    const quiet = consentQuiet();
    for (const dead of quiet ? [false, true] : [false]) {
      for (const [k, t] of st.tokens) {
        if (t.kind !== kind || st.dead(t) !== dead) continue;
        try {
          found = { r: ref.responderMsg1(Buffer.from(h), Buffer.from(k, 'hex'), Buffer.from(u.subarray(16))), token: k };
          break;
        } catch { /* not this one */ }
      }
      if (found) break;
    }
    if (found && st.dead(st.tokens.get(found.token))) return refuse(c, 4403, st.tokens.get(found.token).revoked ? 'token revoked' : 'token spent');
  } else if (keyType === 2) {
    if (h[6] !== 0) return refuse(c, 4400, 'header');
    const s = st.sessions.get(Buffer.from(sid).toString('hex'));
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
  const o = keys(json(body), ['build', 'end_in']);
  if (!shortText(o.build, 64) || !(o.end_in === null || isCount(o.end_in))) throw new Error('HELLO values');
  const tok = st.tokens.get(c.token);
  // a consent is checked again here and at CONFIRM: the token may have been spent or revoked since message 1
  // (review-O1-gemini.md 1); a resume is not (the session that spent a kind A token goes on; a revoked token has none)
  if (!tok || (c.keyType === 1 && st.dead(tok))) return closeConn(c, 4403, tok && tok.revoked ? 'token revoked' : 'token spent');
  let welcome;
  if (c.keyType === 1) {
    // a new pending session replaces this token's pending one
    const id = crypto.randomBytes(8).toString('hex');
    const S = crypto.randomBytes(32);
    const replaced = st.pending(id, c.token, keyOfResume(S).toString('hex')); // logged before WELCOME (throws: 1013)
    for (const old of replaced) {
      const oc = sessionConn.get(old);
      if (oc) closeConn(oc, 4409, 'pending session replaced');
    }
    c.session = id;
    welcome = { session: id, run: tok.run, s: S.toString('hex'), kind: tok.kind, expires_in: null, window: WINDOW };
  } else {
    if (!st.sessions.has(c.resumeOf)) return closeConn(c, 4401, 'session gone');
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
  const s = st.sessions.get(c.session);
  if (!s) return closeConn(c, 4401, 'session gone');
  if (!s.committed) {
    const tok = st.tokens.get(s.token);
    if (!tok || st.dead(tok)) return closeConn(c, 4403, tok && tok.revoked ? 'token revoked' : 'token spent');
    const ended = st.commit(c.session); // logged before COMMITTED (throws: 1013)
    for (const id of ended) {
      const old = sessionConn.get(id);
      if (old) closeConn(old, 4409, 'ended by a newer commit');
    }
    say({ ev: 'commit', conn: c.n, session: c.session }, `#${c.n} session committed`);
  }
  crash('committed'); // before any COMMITTED, a repeated one too ('commit' is right after the commit record)
  c.phase = 'open';
  sendSealed(c, T.COMMITTED);
}

function onOpenMsg(c, type, body) {
  const run = st.tokens.get(c.token).run;
  const fileOfRun = (id) => {
    const f = files.get(id);
    return f && f.run === run ? f : null;
  };
  if (type === T.FILE) {
    const o = json(body);
    const closed = o.state === 'closed';
    const m = keys(o, closed ? ['id', 'name', 'format', 'state', 'size'] : ['id', 'name', 'format', 'state']);
    if (!isHex(m.id, 16) || !shortText(m.name, 200) || !EXT[m.format] || !['open', 'closed'].includes(m.state) || (closed && !isCount(m.size))) throw new Error('FILE values');
    if (c.ready.has(m.id)) throw new Error('second FILE for one id');
    let f = files.get(m.id);
    if (!f) f = store.addFile(run, m.id, m.name, EXT[m.format]);
    else if (f.run !== run) throw new Error('file of another run');
    if (store.isDirty(f)) store.flush();
    if (closed) {
      // A closed file shorter than what is held here is the tab's to replace after HAVE (protocol.md §6): answer
      // HAVE, accept no DATA for it. Otherwise a closed file's size never changes.
      if (m.size < f.held) c.shortClosed.set(f.id, m.size);
      else if (f.closedSize !== null && f.closedSize !== m.size) throw new Error('size changed');
      else store.setClosed(f, m.size);
    }
    f.conn = c;
    crash('have');
    const b = Buffer.alloc(56);
    Buffer.from(f.id, 'hex').copy(b, 0);
    b.writeBigUInt64BE(BigInt(f.held), 16);
    store.tailHash(f).copy(b, 24);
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
    c.lastData = `${id}@${off}`;
    if (off !== f.next) {
      if (off < f.next) C.dupOffered += Math.min(data.length, f.next - off);
      else C.gapOffered += off - f.next;
      return closeConn(c, 4400, `DATA at ${off}, expected ${f.next}`);
    }
    const limit = c.shortClosed.get(id) ?? f.closedSize;
    if (limit !== null && off + data.length > limit) return closeConn(c, 4400, 'DATA beyond the closed size');
    if (FAULT_AT !== null && off >= FAULT_AT) return closeConn(c, 4400, 'injected protocol error');
    C.rxBytes += data.length;
    if (f.seed !== null) {
      const bad = countWrong(f.seed, off, data);
      f.corrupt += bad;
      f.verified += data.length - bad;
      C.corrupt += bad;
      C.verified += data.length - bad;
      if (bad) say({ ev: 'corrupt', file: f.name, off, bad }, `CORRUPT: ${bad} bytes wrong at ${off} in ${f.name}`);
    } else C.unverified += data.length;
    if (!store.writeData(f, data)) return bye(c, 'disk');
    const l = loops.get(c.session);
    if (l && l.id === id && off + data.length > l.off) loops.delete(c.session); // progress past the error
    if (store.dirtyBytes() >= FSYNC_BYTES) store.flush();
    return;
  }
  if (type === T.EVENT) {
    const o = json(body);
    const want = { closed: ['type', 'id', 'size'], abandoned: ['type', 'id'], replaced: ['type', 'id', 'by'], health: ['type', 'source', 'state'] }[o.type];
    if (!want) throw new Error('EVENT type');
    const e = keys(o, want);
    if (e.type === 'health') {
      if (!shortText(e.source, 64) || !['ok', 'silent', 'gap', 'ended'].includes(e.state)) throw new Error('EVENT health values');
    } else {
      const f = isHex(e.id, 16) ? fileOfRun(e.id) : null;
      if (!f) throw new Error(`EVENT ${e.type} for an unknown file`);
      if (e.type === 'closed') {
        if (!isCount(e.size) || e.size < f.next || (f.closedSize !== null && f.closedSize !== e.size)) throw new Error('EVENT closed size');
        store.setClosed(f, e.size);
      } else if (e.type === 'replaced') {
        if (!isHex(e.by, 16) || e.by === e.id) throw new Error('EVENT replaced values');
        store.setReplaced(f, e.by);
      }
    }
    C.events[e.type] = (C.events[e.type] || 0) + 1;
    say({ ev: 'event', type: e.type, conn: c.n }, null);
    return;
  }
  if (type === T.PING) {
    // protocol.md §6 "Liveness": one PONG at once, in a committed session only (this is one).
    if (body.length) throw new Error('PING with a body');
    C.pings++;
    return sendSealed(c, T.PONG);
  }
  if (type === T.BYE) {
    const o = keys(json(body), ['reason']);
    if (!['stop', 'end', 'rekey'].includes(o.reason)) throw new Error('BYE reason');
    store.flush();
    if (o.reason !== 'rekey') {
      try { st.end([c.session]); } catch { /* not logged: the session stays, as no record says it ended */ }
    }
    if (o.reason !== 'rekey') loops.delete(c.session);
    return closeConn(c, 1000, 'tab BYE ' + o.reason);
  }
  throw new Error('type ' + type + ' in an open session');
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

const post = makePost({ allow, makeRoom, newConn, closeConn, handleUnit, counts: C, holdMs: HOLD_MS });

// The browser feed (step N3b): the page and its modules, public and read once at start. No token is ever part of
// them; the page takes it from its form or its fragment. /feed's CSP names the receiver addresses of its query (to,
// to2) exactly, as the hub's consent meta will (notes-P5.md).
const STATIC = new Map(
  [
    ['/feed', 'feed.html', 'text/html; charset=utf-8'],
    ['/feed.js', 'feed.js', 'text/javascript; charset=utf-8'],
    ['/feed-run.mjs', 'feed-run.mjs', 'text/javascript; charset=utf-8'],
    ['/feed-worker.mjs', 'feed-worker.mjs', 'text/javascript; charset=utf-8'],
    ['/feed-gen.mjs', 'feed-gen.mjs', 'text/javascript; charset=utf-8'],
    ['/link-core.mjs', 'link-core.mjs', 'text/javascript; charset=utf-8'],
    ['/noise-wc.mjs', 'noise-wc.mjs', 'text/javascript; charset=utf-8'],
  ].map(([route, file, type]) => [route, { body: fs.readFileSync(path.join(HERE, file)), type }]),
);
// The page's own scheme: https behind a tunnel (X-Forwarded-Proto from this PC, or any Host that is not a loopback
// name: a public name only ever arrives through cloudflared or Funnel), else http. An address without a scheme
// takes it, as feed-run.mjs's linkUrl does; only the binding's own schemes are named.
const LOOPBACK_HOST = /^(127\.\d+\.\d+\.\d+|localhost|\[::1\])(:\d+)?$/i;
function pageTls(req) {
  const peer = String((req.socket && req.socket.remoteAddress) || '');
  const local = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  if (local && String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https') return true;
  return !LOOPBACK_HOST.test(String(req.headers.host || ''));
}
function connectSources(query, tlsPage) {
  const out = [];
  const post = query.get('binding') === 'post';
  for (const key of ['to', 'to2']) {
    const v = query.get(key);
    if (!v || v.length > 200) continue;
    try {
      const u = new URL(/^[a-z]+:\/\//i.test(v) ? v : (tlsPage ? 'https://' : 'http://') + v);
      if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(u.host) || !['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) continue;
      const tls = u.protocol === 'https:' || u.protocol === 'wss:';
      out.push(post ? `${tls ? 'https' : 'http'}://${u.host}` : `${tls ? 'wss' : 'ws'}://${u.host}`);
    } catch { /* not an address: left out */ }
  }
  return out;
}
function serveStatic(req, res, url, sender) {
  const f = STATIC.get(url);
  if (!allow(sender, 'page', 50)) return void res.writeHead(429).end();
  C.pageGets++;
  const head = { 'content-type': f.type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (url === '/feed') {
    const q = new URL(String(req.url), 'http://x').searchParams;
    head['content-security-policy'] = [
      "default-src 'none'",
      "script-src 'self' blob:",
      "worker-src 'self' blob:",
      `connect-src 'self' ${connectSources(q, pageTls(req)).join(' ')}`.trim(),
      "style-src 'unsafe-inline'",
      'img-src data:',
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; ');
    head['cross-origin-opener-policy'] = 'same-origin';
  }
  res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : f.body);
}
const server = http.createServer({ headersTimeout: 10000, requestTimeout: 35000, keepAliveTimeout: 75000 }, (req, res) => {
  const sender = senderOf(req);
  if (headerLog) headerLog.note(req, req.method === 'POST' ? 'post' : req.method === 'GET' ? 'get' : 'other');
  const bad = guard(req, res);
  if (bad) {
    stranger(req, sender, 'refused-' + bad[1]);
    res.writeHead(bad[0]).end();
    return;
  }
  const url = String(req.url).split('?')[0];
  if (req.method === 'GET' && url === '/ping') return void res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
  if ((req.method === 'GET' || req.method === 'HEAD') && STATIC.has(url)) return serveStatic(req, res, url, sender);
  if (req.method === 'OPTIONS') {
    C.preflights++;
    say({ ev: 'preflight', path: url.slice(0, 40), asked: String(req.headers['access-control-request-headers'] || '').slice(0, 80) }, `preflight for ${url.slice(0, 40)} (counted)`);
    stranger(req, sender, 'preflight', { asked: String(req.headers['access-control-request-headers'] || '').slice(0, 80) });
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '600' }).end();
    return;
  }
  if (req.method !== 'POST' || url !== '/link') {
    stranger(req, sender, 'not-found');
    res.writeHead(404).end();
    return;
  }
  post.handle(req, res, sender);
});
server.maxConnections = 512;
server.on('clientError', (e, socket) => socket.destroy());

server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  const sender = senderOf(req);
  if (headerLog) headerLog.note(req, 'upgrade');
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
  if (!makeRoom(sender)) return httpRefuse(503, 'Service Unavailable', 'full');
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const c = newConn('ws', sender, req.headers.host);
  wireWebSocket(socket, head, c, { closeConn, handleUnit, counts: C });
});

// ---------------------------------------------------------------- timers: durability, liveness, the minute summary
const flushTimer = setInterval(() => {
  if (store.hasDirty() && Date.now() - store.dirtySince() >= FSYNC_MS - 50) store.flush();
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
  // a pending session not committed within 15 minutes is dropped (protocol.md §7)
  const expired = [...st.sessions].filter(([, s]) => !s.committed && now - s.made > PENDING_MS);
  if (expired.length) {
    try {
      st.end(expired.map(([id]) => id));
      for (const [id] of expired) {
        const c = sessionConn.get(id);
        if (c) closeConn(c, 4403, 'pending session expired');
      }
    } catch { /* not logged: tried again next second */ }
  }
}, 1000);
let lastMinute = { cpu: process.cpuUsage(), rx: 0, durable: 0 };
const durableNow = () => [...files.values()].reduce((s, f) => s + f.held, 0);
function summaryLine(final = false) {
  const now = Date.now();
  const cpu = process.cpuUsage(lastMinute.cpu);
  const d = durableNow();
  const line = {
    t: new Date(now).toISOString(), final, up_s: Math.round((now - t0) / 1000), conns: conns.size, pending: pending.length,
    rx_bytes: C.rxBytes - lastMinute.rx, durable: d, durable_delta: d - lastMinute.durable, verified: C.verified, corrupt: C.corrupt,
    unverified: C.unverified, dup_offered: C.dupOffered, gap_offered: C.gapOffered, trimmed_at_start: C.trimmed, acks: C.acks,
    fsyncs: C.fsyncs, fsync_ms_max: C.fsyncMsMax, post_cache_hits: C.cacheHits, fragmented: C.fragmented || 0, handshakes_ok: C.hsOk,
    refused: C.refused, closes: C.closes, events: C.events, cpu_ms: Math.round((cpu.user + cpu.system) / 1000), disk_bytes: store.disk(),
    segments_deleted: C.segDeleted, compactions: C.compactions || 0, rename_retries: C.renameRetries, rename_failed: C.renameFailed,
    strangers: strangers.totals.requests, preflights: C.preflights, page_gets: C.pageGets,
  };
  lastMinute = { cpu: process.cpuUsage(), rx: C.rxBytes, durable: d };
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
    files: [...files.values()].map((f) => ({ id: f.id, name: f.name, run: f.run, index: f.index, held: f.held, next: f.next, verified: f.verified, corrupt: f.corrupt, closedSize: f.closedSize, firstSeg: f.firstSeg, replaced: f.replaced, path: store.segPath(f, 0) })),
    sessions: [...st.sessions].map(([id, s]) => ({ id, committed: s.committed })),
    tokens: [...st.tokens.values()].map((t) => ({ kind: t.kind, spent: t.spent, revoked: t.revoked })),
    segment: SEG,
    disk: store.disk(),
    conns: conns.size,
    pending: pending.length,
    channels: post.channels.size,
    open: [...conns].map((c) => ({ n: c.n, binding: c.binding, phase: c.phase, age: Date.now() - c.openedAt })),
    counts: { ...C, strangers: strangers.totals.requests },
  };
}

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  store.flush();
  for (const c of [...conns]) if (c.phase === 'open' || c.phase === 'welcomed') bye(c, 'shutdown');
  for (const c of [...conns]) closeConn(c, 1001, 'shutting down');
  summaryLine(true);
  if (headerLog) headerLog.flush();
  clearInterval(flushTimer);
  clearInterval(liveTimer);
  clearInterval(minuteTimer);
  store.close();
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
    const [cmd, arg] = inBuf.slice(0, i).trim().split(/\s+/);
    inBuf = inBuf.slice(i + 1);
    if (cmd === 'summary') console.log(JSON.stringify({ t: Date.now(), ...fullSummary() }));
    else if (cmd === 'stop') stop();
    else if (cmd === 'mute') for (const c of conns) c.muted = true;
    else if (cmd === 'bye' && ['stop', 'expired', 'quota', 'disk', 'shutdown'].includes(arg)) {
      store.flush();
      const open = [...conns].filter((c) => c.phase === 'open');
      if (arg !== 'shutdown') try { st.end(open.map((c) => c.session)); } catch { /* not logged: the sessions stay */ }
      for (const c of open) bye(c, arg);
    } else if (cmd === 'revoke' && tokenList[Number(arg) - 1]) {
      // fail-closed: reported done only once its record is durable; then its sessions are closed with 4403
      try {
        const key = tokenList[Number(arg) - 1].key;
        const ended = st.revoke(key);
        say({ ev: 'revoked', n: Number(arg), ended: ended.length }, `token ${arg} revoked, ${ended.length} sessions ended`);
        for (const id of ended) loops.delete(id);
        // every connection of the token, in the handshake too (review-O1-gemini.md 1)
        for (const c of [...conns]) if (c.token === key) closeConn(c, 4403, 'token revoked');
      } catch (e) {
        say({ ev: 'revoke-failed', n: Number(arg) }, `token ${arg} NOT revoked: ${e.message}`);
      }
    }
  }
});
process.stdin.on('error', () => {});

server.listen(PORT, '127.0.0.1', () => {
  say({ ev: 'listening', port: PORT, dir: DIR, segment: SEG, cap: CAP, files: files.size, trimmed: C.trimmed }, `listening on 127.0.0.1:${PORT}, data in ${DIR} (segment ${SEG} B, cap ${CAP} B), ${files.size} files known, ${C.trimmed} unsaved bytes trimmed`);
});
