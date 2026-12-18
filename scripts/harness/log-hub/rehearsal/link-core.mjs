// The tab's side of the link protocol (docs/log-hub/protocol.md, version 1), transport and crypto injected: plain ES
// module, no Node APIs, so tx.mjs runs it in Node and N3b's worker in the browser unchanged. It carries files whose
// bytes it can regenerate (feed-gen.mjs): a source is { available(): bytes of whole records now, read(off, len),
// timeOf(off): when that byte was made, on `now()`'s clock }.
//
// Bindings: WebSocket (protocol.md §1) and the reserved POST binding (D87; its rules are in README.md, "POST binding").

import { makeNoise, cat } from './noise-wc.mjs';

export const T = { HELLO: 1, WELCOME: 2, CONFIRM: 3, COMMITTED: 4, FILE: 0x10, HAVE: 0x11, DATA: 0x12, ACK: 0x13, EVENT: 0x14, BYE: 0x20 };
const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });
const EMPTY = new Uint8Array(0);
const MAX_DATA = 32768;
const REKEY_AT = 2 ** 31;
const RX_BYE = ['stop', 'expired', 'quota', 'disk', 'shutdown'];

export const hex = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(s.match(/../g) || [], (p) => parseInt(p, 16));
const u64 = (v) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(v));
  return b;
};
const readU64 = (u, at) => Number(new DataView(u.buffer, u.byteOffset + at, 8).getBigUint64(0));
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const pollUntil = (cond, ms) =>
  new Promise((resolve) => {
    const t0 = Date.now();
    const step = () => (cond() || Date.now() - t0 >= ms ? resolve() : setTimeout(step, 20));
    step();
  });

// ---------------------------------------------------------------- token (protocol.md §2)

export const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const normalizeToken = (s) => String(s).toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
export function checkChar(body) {
  let factor = 2;
  let sum = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    const a = factor * ALPHA.indexOf(body[i]);
    factor = factor === 2 ? 1 : 2;
    sum += Math.floor(a / 32) + (a % 32);
  }
  return ALPHA[(32 - (sum % 32)) % 32];
}
export function parseToken(typed) {
  const t = normalizeToken(typed);
  if (t.length !== 26) throw new Error('token: wrong length');
  for (const ch of t) if (!ALPHA.includes(ch)) throw new Error('token: character outside the alphabet');
  if (!'ABC'.includes(t[0])) throw new Error('token: unknown kind');
  if (checkChar(t.slice(0, 25)) !== t[25]) throw new Error('token: wrong check character');
  return { canonical: te.encode(t.slice(0, 25)), kind: t[0] };
}
export function makeToken(kind, rand) {
  const r = rand(24);
  const body = kind + Array.from(r, (b) => ALPHA[b & 31]).join('');
  return body + checkChar(body);
}
export async function tokenKey(subtle, canonical) {
  return new Uint8Array(await subtle.digest('SHA-256', cat(te.encode('loghub-link/1 psk token'), Uint8Array.of(0), canonical)));
}
export async function resumeKey(subtle, S) {
  return new Uint8Array(await subtle.digest('SHA-256', cat(te.encode('loghub-link/1 psk resume'), Uint8Array.of(0), S)));
}
export function makeHeader(keyType, kind, sessionId) {
  const h = new Uint8Array(16);
  h.set(te.encode('LHL1'), 0);
  h[4] = 1;
  h[5] = keyType;
  h[6] = keyType === 1 ? kind.charCodeAt(0) : 0;
  if (keyType === 2) h.set(sessionId, 8);
  return h;
}

// ---------------------------------------------------------------- transports
// start({ onopen, onunit(u8), onclose({ code, reason }) }), send(u8), close(code), buffered(), drain(ms): a promise
// that settles once what was sent has left (or ms passed). onclose fires once.

export function wsTransport(WS, url) {
  let ws = null;
  let done = false;
  return {
    start(h) {
      const fin = (code, reason) => {
        if (done) return;
        done = true;
        h.onclose({ code, reason });
      };
      try {
        ws = new WS(url);
      } catch (e) {
        queueMicrotask(() => fin(1006, 'cannot open: ' + e.message));
        return;
      }
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => h.onopen();
      ws.onmessage = (e) => {
        if (typeof e.data === 'string') {
          fin(4400, 'text message');
          try { ws.close(4000); } catch { /* closed */ }
          return;
        }
        h.onunit(new Uint8Array(e.data));
      };
      ws.onerror = () => {};
      ws.onclose = (e) => fin(e.code, e.reason || 'closed');
    },
    send(u) { ws.send(u); },
    close(code = 4000) { try { ws.close(code); } catch { /* closed */ } },
    buffered() { return ws ? ws.bufferedAmount : 0; },
    drain(ms) { return pollUntil(() => done || !ws || ws.bufferedAmount === 0, ms); },
  };
}

// POST binding (README.md "POST binding"): request = chan (16) | seq (4) | units; reply = flags (1) | code (2) | units;
// a unit is a u16 length and the bytes one WebSocket message would carry. One request in flight; a failed request is
// sent again with identical bytes; the receiver answers a repeated seq from its one-entry cache.
export function encodeUnits(units) {
  let n = 0;
  for (const u of units) n += 2 + u.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const u of units) {
    out[at] = u.length >> 8;
    out[at + 1] = u.length & 255;
    out.set(u, at + 2);
    at += 2 + u.length;
  }
  return out;
}
export function decodeUnits(buf, at) {
  const units = [];
  while (at < buf.length) {
    if (at + 2 > buf.length) throw new Error('unit header cut');
    const n = (buf[at] << 8) | buf[at + 1];
    if (at + 2 + n > buf.length) throw new Error('unit cut');
    units.push(buf.slice(at + 2, at + 2 + n));
    at += 2 + n;
  }
  return units;
}
export function postTransport(fetchImpl, url, rand, opt = {}) {
  const chan = rand(16);
  const maxUnits = opt.maxUnits || 16;
  const maxBody = opt.maxBody || 512 * 1024;
  const retries = opt.retries || [500, 1000, 2000, 4000];
  const timeoutMs = opt.timeoutMs || 15000;
  let seq = 0;
  const queue = [];
  let queuedBytes = 0;
  let inflight = false;
  let done = false;
  let polling = false;
  let closing = false;
  let h = null;
  const fin = (code, reason) => {
    if (done) return;
    done = true;
    h.onclose({ code, reason });
  };
  async function attempt(body) {
    for (let i = 0; ; i++) {
      if (done) return null;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(url, { method: 'POST', body, cache: 'no-store', signal: ctl.signal });
        if (res.status === 200) {
          const buf = new Uint8Array(await res.arrayBuffer());
          clearTimeout(timer);
          if (buf.length < 3) throw new Error('reply too short');
          return buf;
        }
        clearTimeout(timer);
        try { await res.arrayBuffer(); } catch { /* ignore */ }
        if (res.status === 421 || res.status === 403 || res.status === 404) return { status: res.status };
      } catch {
        clearTimeout(timer);
      }
      if (i >= retries.length) return null;
      await new Promise((r) => setTimeout(r, retries[i]));
    }
  }
  async function kick() {
    if (inflight || done) return;
    if (!queue.length && !(polling && seq > 0 && !closing)) return;
    if (seq >= 0xffffffff) return fin(4400, 'POST seq exhausted');
    inflight = true;
    const take = [];
    let bytes = 0;
    if (seq === 0) take.push(queue.shift());
    else
      while (queue.length && take.length < maxUnits && bytes + queue[0].length + 2 <= maxBody) {
        bytes += queue[0].length + 2;
        take.push(queue.shift());
      }
    for (const u of take) queuedBytes -= u.length;
    const head = new Uint8Array(20);
    head.set(chan, 0);
    new DataView(head.buffer).setUint32(16, seq);
    const body = cat(head, encodeUnits(take));
    const reply = await attempt(body);
    if (done) return;
    if (!reply) return fin(1006, 'POST failed after retries');
    if (reply.status) return fin(1006, 'POST answered ' + reply.status);
    let units;
    try {
      units = decodeUnits(reply, 3);
    } catch (e) {
      return fin(4400, 'bad reply: ' + e.message);
    }
    seq++;
    for (const u of units) h.onunit(u); // the units come first: a closed reply may carry a BYE
    if (reply[0] & 1) return fin((reply[1] << 8) | reply[2], 'closed by receiver');
    inflight = false;
    if (closing && !queue.length) {
      done = true;
      return;
    }
    kick();
  }
  return {
    start(handlers) {
      h = handlers;
      queueMicrotask(() => h.onopen());
    },
    send(u) {
      queue.push(u);
      queuedBytes += u.length;
      kick();
    },
    // A local close still sends what is queued (a BYE waiting behind a held poll), then stops.
    close() {
      if (done || closing) return;
      closing = true;
      polling = false;
      if (!inflight && !queue.length) done = true;
      else kick();
    },
    buffered() { return queuedBytes; },
    setPolling(on) { polling = on; kick(); },
    drain(ms) {
      polling = false;
      return pollUntil(() => done || (!inflight && !queue.length), ms);
    },
  };
}

// ---------------------------------------------------------------- the link

const DEFAULT_BACKOFF = { steps: [1000, 2000, 4000, 8000], flat: 10000, flatFor: 600000, max: 300000 };

export function createLink(o) {
  const N = makeNoise(o.subtle);
  const now = o.now || (() => Date.now());
  const emit = o.onEvent || (() => {});
  const backoff = { ...DEFAULT_BACKOFF, ...(o.backoff || {}) };
  const strictHave = o.strict !== false;
  const stallMs = o.stallMs || 30000;
  const rekeyMs = o.rekeyMs || 24 * 3600000;
  const cap = (arr, v) => {
    arr.push(v);
    if (arr.length > 200000) arr.splice(0, 100000);
  };
  const L = {
    token: o.token ? parseToken(o.token) : null,
    kind: null,
    S: o.session ? o.session.S : null,
    sessionId: o.session ? o.session.id : null,
    committed: !!o.session,
    run: null,
    window: 2 * 1024 * 1024,
    files: o.files.map((f) => ({ id: hex(o.rand(16)), name: f.name, src: f.src, acked: 0, sent: 0, sentMax: 0, closedSize: null, ackRun: null })),
    conn: null,
    attempts: 0,
    nextAt: 0,
    downSince: null,
    rejectSince: null,
    lastAckAt: 0,
    status: 'running',
    stopReason: null,
    catchup: null,
  };
  if (L.token) L.kind = L.token.kind;
  const stats = { connects: 0, welcomes: 0, drops: [], resumes: [], catchups: [], lost: 0, replaced: 0, ackedViaHave: 0, resent: 0, ackIntervals: [], latencies: [], rejections: 0, falling: 0, acks: 0, rekeys: 0 };
  let finished = null;
  const finishedP = new Promise((r) => (finished = r));
  // EVENT health notes (protocol.md §5) waiting for an open connection: the browser feed sends its records this way.
  const notes = [];

  const totalAvail = () => L.files.reduce((s, f) => s + (f.closedSize ?? f.src.available()), 0);
  const totalAcked = () => L.files.reduce((s, f) => s + f.acked, 0);
  const unackedOn = (c) => L.files.reduce((s, f) => s + (c.ready.has(f.id) ? f.sent - f.acked : 0), 0);
  const running = () => L.status === 'running' || L.status === 'draining';

  function connect() {
    const keyType = L.S ? 2 : 1;
    if (keyType === 1 && !L.token) return end('no key left (new consent needed)');
    const c = { t: o.makeTransport(), phase: 'open-wait', keyType, sendN: 0, recvN: 0, openedAt: now(), q: Promise.resolve(), rq: Promise.resolve(), closed: false, haveWait: new Set(), ready: new Set(), gotAck: false, unackedSince: null };
    L.conn = c;
    stats.connects++;
    const onErr = (e) => fail(c, 4000, 'error: ' + (e && e.message));
    // Units and the close go through one queue, so a close never overtakes a unit still being decrypted (a BYE).
    c.t.start({
      onopen: () => { c.rq = c.rq.then(() => onOpen(c)).catch(onErr); },
      onunit: (u) => { c.rq = c.rq.then(() => onUnit(c, u)).catch(onErr); },
      onclose: (e) => { c.rq = c.rq.then(() => onClosed(c, e)).catch(() => {}); },
    });
  }

  async function onOpen(c) {
    if (c.closed) return;
    const header = makeHeader(c.keyType, L.kind || 'A', L.sessionId);
    const psk = c.keyType === 2 ? await resumeKey(o.subtle, L.S) : await tokenKey(o.subtle, L.token.canonical);
    const r = await N.initiatorMsg1(header, psk);
    if (c.closed) return;
    c.hs = r.st;
    c.phase = 'hs';
    c.hsAt = now();
    c.t.send(cat(header, r.msg));
  }

  function sealSend(c, type, body = EMPTY) {
    if (c.closed) return;
    const n = c.sendN++;
    if (n >= 2 ** 32 - 1) return fail(c, 4400, 'send counter exhausted');
    c.q = c.q
      .then(async () => {
        if (c.closed) return;
        const ct = await N.seal(c.send, n, EMPTY, cat(Uint8Array.of(type), body));
        if (!c.closed) c.t.send(ct);
      })
      .catch((e) => fail(c, 4000, 'send failed: ' + (e && e.message)));
  }
  const sendJson = (c, type, obj) => sealSend(c, type, te.encode(JSON.stringify(obj)));

  function fail(c, code, reason) {
    if (c.closed) return;
    c.t.close(code >= 4000 || code === 1000 ? code : 4000);
    onClosed(c, { code, reason, local: true });
  }

  function strictJson(body, required, optional = []) {
    if (body.length > 4096) throw new Error('JSON over 4096 bytes');
    const obj = JSON.parse(td.decode(body));
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
    const keys = Object.keys(obj);
    for (const k of required) if (!keys.includes(k)) throw new Error('missing ' + k);
    for (const k of keys) if (!required.includes(k) && !optional.includes(k)) throw new Error('unknown key ' + k);
    return obj;
  }

  async function onUnit(c, u) {
    if (c.closed || c !== L.conn) return;
    if (c.phase === 'hs') {
      let r;
      try {
        if (u.length !== 48) throw new Error('message 2 is ' + u.length + ' bytes');
        r = await N.initiatorMsg2(c.hs, u);
      } catch (e) {
        c.rejected = true;
        return fail(c, 4000, 'message 2 did not verify: ' + e.message);
      }
      c.send = r.send;
      c.recv = r.recv;
      c.phase = 'hello';
      c.helloAt = now();
      sendJson(c, T.HELLO, { build: o.build || 'rehearsal', end_in: null });
      return;
    }
    if (c.phase === 'open-wait') return fail(c, 4400, 'message before the handshake');
    let pt;
    try {
      pt = await N.open(c.recv, c.recvN++, EMPTY, u);
    } catch {
      return fail(c, 4400, 'sealed message did not decrypt');
    }
    if (c.recvN >= 2 ** 32 - 1) return fail(c, 4400, 'receive counter exhausted');
    const type = pt[0];
    const body = pt.subarray(1);
    if (type === T.BYE) return onBye(c, body);
    if (c.phase === 'hello') {
      if (type !== T.WELCOME) return fail(c, 4400, 'expected WELCOME');
      let w;
      try {
        w = strictJson(body, c.keyType === 1 ? ['session', 'run', 's', 'kind', 'expires_in', 'window'] : ['session', 'run', 'kind', 'expires_in', 'window']);
        if (!/^[0-9a-f]{16}$/.test(w.session) || !/^[0-9a-f]{16}$/.test(w.run)) throw new Error('bad ids');
        if (c.keyType === 1 && !/^[0-9a-f]{64}$/.test(w.s)) throw new Error('bad s');
        if (c.keyType === 2 && w.session !== hex(L.sessionId)) throw new Error('another session');
        if (!['A', 'B', 'C'].includes(w.kind) || (L.kind && w.kind !== L.kind)) throw new Error('kind');
        if (!(w.expires_in === null || isCount(w.expires_in))) throw new Error('expires_in');
        if (!Number.isInteger(w.window) || w.window < 32768 || w.window > 16777216) throw new Error('window out of range');
      } catch (e) {
        return fail(c, 4400, 'bad WELCOME: ' + e.message);
      }
      if (c.keyType === 1) {
        L.S = unhex(w.s);
        L.sessionId = unhex(w.session);
      }
      L.kind = w.kind;
      if (L.run !== null && L.run !== w.run) {
        for (const f of L.files) {
          f.acked = 0;
          f.sentMax = 0;
          f.ackRun = null;
        }
        emit({ ev: 'new-run', t: now(), run: w.run });
      }
      L.run = w.run;
      L.window = Math.min(w.window, o.windowCap || Infinity);
      L.attempts = 0;
      L.rejectSince = null;
      stats.welcomes++;
      emit({ ev: 'welcome', t: now(), keyType: c.keyType, committed: L.committed });
      if (L.token) {
        c.phase = 'confirm';
        sealSend(c, T.CONFIRM);
      } else announce(c);
      return;
    }
    if (c.phase === 'confirm') {
      if (type !== T.COMMITTED || body.length) return fail(c, 4400, 'expected COMMITTED');
      L.committed = true;
      L.token = null; // wiped once COMMITTED arrives (protocol.md §7)
      emit({ ev: 'committed', t: now() });
      return announce(c);
    }
    if (type === T.HAVE) return onHave(c, body);
    if (type === T.ACK) return onAck(c, body);
    return fail(c, 4400, 'unexpected message type ' + type);
  }

  // "FILE for each unfinished file": not closed, or closed and not yet fully acknowledged or its EVENT closed unsent.
  function announce(c) {
    c.phase = 'open';
    c.openAt = now();
    if (c.t.setPolling) c.t.setPolling(true);
    for (const f of L.files) {
      if (f.closedSize !== null && f.acked === f.closedSize && f.eventSent) continue;
      c.haveWait.add(f.id);
      const msg = { id: f.id, name: f.name, format: 'text', state: f.closedSize !== null ? 'closed' : 'open' };
      if (f.closedSize !== null) msg.size = f.closedSize;
      sendJson(c, T.FILE, msg);
    }
  }

  async function onHave(c, body) {
    if (body.length !== 56) return fail(c, 4400, 'HAVE length');
    const id = hex(body.subarray(0, 16));
    if (!c.haveWait.has(id)) return fail(c, 4400, 'HAVE for a file not announced');
    c.haveWait.delete(id);
    const f = L.files.find((x) => x.id === id);
    const held = readU64(body, 16);
    const mine = f.closedSize ?? f.src.available();
    let same = held <= mine;
    if (same) {
      const m = Math.min(held, 4096);
      const h = new Uint8Array(await o.subtle.digest('SHA-256', f.src.read(held - m, m)));
      same = hex(h) === hex(body.subarray(24, 56));
    }
    if (c.closed) return;
    if (!same) {
      stats.replaced++;
      const by = hex(o.rand(16));
      emit({ ev: 'replaced', t: now(), id, by, held });
      sendJson(c, T.EVENT, { type: 'replaced', id, by });
      f.id = by;
      f.acked = f.sent = f.sentMax = 0;
      f.eventSent = false;
      c.haveWait.add(by);
      const msg = { id: by, name: f.name, format: 'text', state: f.closedSize !== null ? 'closed' : 'open' };
      if (f.closedSize !== null) msg.size = f.closedSize;
      sendJson(c, T.FILE, msg);
      return;
    }
    if (f.ackRun === L.run && held < f.acked) {
      stats.lost += f.acked - held;
      emit({ ev: 'lost', t: now(), id, held, acked: f.acked });
      // protocol.md §6: the receiver holds less than it acknowledged in this run: stop and ask the visitor
      if (strictHave) {
        fail(c, 4000, 'HAVE below an ACK');
        return end('the receiver holds less than it acknowledged');
      }
      f.acked = held;
    }
    if (held > f.acked) {
      stats.ackedViaHave += held - f.acked;
      f.acked = held;
      f.ackRun = L.run;
    }
    f.sent = held;
    c.ready.add(id);
    pump();
  }

  function onAck(c, body) {
    if (body.length !== 24) return fail(c, 4400, 'ACK length');
    const id = hex(body.subarray(0, 16));
    const f = L.files.find((x) => x.id === id);
    if (!f || !c.ready.has(id)) return fail(c, 4400, 'ACK for a file not open here');
    const durable = readU64(body, 16);
    if (durable < f.acked) {
      stats.falling++;
      fail(c, 4400, 'falling ACK');
      return end('falling ACK');
    }
    if (durable > f.sent) return fail(c, 4400, 'ACK beyond what was sent');
    stats.acks++;
    if (durable === f.acked) return;
    const t = now();
    const before = totalAcked();
    if (L.lastAckAt) cap(stats.ackIntervals, t - L.lastAckAt);
    L.lastAckAt = t;
    f.acked = durable;
    f.ackRun = L.run;
    c.unackedSince = unackedOn(c) > 0 ? t : null;
    if (f.src.timeOf) cap(stats.latencies, t - f.src.timeOf(durable - 1));
    if (!c.gotAck) {
      c.gotAck = true;
      if (L.downSince !== null) {
        stats.resumes.push({ at: t, downMs: t - L.downSince });
        emit({ ev: 'resumed', t, downMs: t - L.downSince });
        L.downSince = null;
        L.catchup = { t, acked: before, backlog: totalAvail() - before };
      }
    }
    if (L.catchup && totalAvail() - totalAcked() <= (o.catchupDone || 262144)) {
      const ms = t - L.catchup.t;
      const bytes = totalAcked() - L.catchup.acked;
      stats.catchups.push({ ms, bytes, backlog: L.catchup.backlog, rate: ms > 0 ? Math.round((bytes * 1000) / ms) : null });
      L.catchup = null;
    }
    pump();
  }

  function onBye(c, body) {
    let reason;
    try {
      reason = strictJson(body, ['reason']).reason;
      if (!RX_BYE.includes(reason)) throw new Error('reason');
    } catch {
      return fail(c, 4400, 'malformed BYE');
    }
    emit({ ev: 'bye', t: now(), reason });
    c.byeReason = reason;
    c.phase = 'closing';
  }

  function pump() {
    const c = L.conn;
    if (!c || c.closed || c.phase !== 'open' || !running()) return;
    let unacked = unackedOn(c);
    for (const f of L.files) {
      if (!c.ready.has(f.id)) continue;
      const avail = f.closedSize ?? f.src.available();
      while (f.sent < avail && unacked < L.window && c.t.buffered() < 4 * 1024 * 1024) {
        const len = Math.min(MAX_DATA, avail - f.sent, L.window - unacked);
        const data = f.src.read(f.sent, len);
        sealSend(c, T.DATA, cat(unhex(f.id), u64(f.sent), data));
        if (f.sent < f.sentMax) stats.resent += Math.min(len, f.sentMax - f.sent);
        if (c.unackedSince === null) c.unackedSince = now();
        f.sent += len;
        if (f.sent > f.sentMax) f.sentMax = f.sent;
        unacked += len;
      }
    }
  }

  function onClosed(c, e) {
    if (c.closedSeen) return;
    c.closedSeen = true;
    c.closed = true;
    c.t.close(4000);
    if (L.conn !== c) return;
    L.conn = null;
    const t = now();
    const rejected = c.rejected || ((c.phase === 'hs' || c.phase === 'hello') && (e.code === 4401 || e.code === 4403));
    stats.drops.push({ t, code: e.code, reason: e.reason, phase: c.phase, keyType: c.keyType, bye: c.byeReason || null });
    emit({ ev: 'drop', t, code: e.code, reason: e.reason, phase: c.phase, rejected, bye: c.byeReason || null });
    if (L.status === 'ended' || L.status === 'stopping') return;
    if (o.once) return end('once: ' + e.code);
    if (c.byeReason && c.byeReason !== 'shutdown') return end('receiver said BYE ' + c.byeReason);
    if (rejected) {
      stats.rejections++;
      L.rejectSince ??= t;
      if (t - L.rejectSince > 600000) return end('new consent needed: 10 minutes of rejections');
      if (c.keyType === 2 && L.token) {
        L.S = null; // a pending S that is rejected: fall back to the token (protocol.md §7)
        L.sessionId = null;
      }
    } else L.rejectSince = null; // D91: only an unbroken run of rejections counts toward the 10 minutes
    if (c.rekey) {
      L.nextAt = t;
      return;
    }
    L.downSince ??= t;
    const downFor = t - L.downSince;
    let d = L.attempts < backoff.steps.length ? backoff.steps[L.attempts] : downFor < backoff.flatFor ? backoff.flat : Math.min(backoff.max, backoff.flat * 2 ** Math.ceil((downFor - backoff.flatFor) / backoff.flatFor));
    d = Math.round(d * (0.9 + Math.random() * 0.2));
    L.attempts++;
    L.nextAt = t + d;
  }

  function end(reason) {
    if (L.status === 'ended') return;
    L.status = 'ended';
    L.stopReason = reason;
    if (L.conn) {
      const c = L.conn;
      L.conn = null;
      c.closed = true;
      c.t.close(4000);
    }
    emit({ ev: 'ended', t: now(), reason });
    finished(report());
  }

  // Sends a last message, lets it leave (the POST binding may hold it behind a poll), then closes with 1000.
  function closeAfter(c, then) {
    c.phase = 'closing';
    c.q.then(() => c.t.drain(3000)).then(() => {
      fail(c, 1000, c.rekey ? 'rekey' : 'BYE stop');
      then();
    });
  }

  function tick() {
    if (L.status === 'ended' || L.status === 'stopping') return;
    const t = now();
    const c = L.conn;
    if (!c) {
      if (t >= L.nextAt) connect();
      return;
    }
    if ((c.phase === 'open-wait' && t - c.openedAt > 15000) || (c.phase === 'hs' && t - c.hsAt > 10000)) return fail(c, 4408, 'handshake timeout');
    if ((c.phase === 'hello' || c.phase === 'confirm') && t - c.helloAt > 15000) return fail(c, 4408, 'no WELCOME / COMMITTED');
    if (c.phase !== 'open') return;
    // The ACK-stall rule: data unacknowledged and no ACK advance for stallMs, counted from when data became
    // unacknowledged (an idle link is never stalled).
    if (unackedOn(c) === 0) c.unackedSince = null;
    else if (c.unackedSince !== null && t - c.unackedSince > stallMs) return fail(c, 4000, `no ACK progress for ${stallMs / 1000} s`);
    if (c.sendN >= REKEY_AT || c.recvN >= REKEY_AT || t - c.openedAt > rekeyMs) {
      c.rekey = true;
      stats.rekeys++;
      sendJson(c, T.BYE, { reason: 'rekey' });
      return closeAfter(c, () => {});
    }
    while (notes.length) sendJson(c, T.EVENT, notes.shift());
    if (L.status === 'draining') drainStep(c);
    pump();
  }

  // Queues an EVENT health (source at most 64 bytes, state ok | silent | gap | ended); sent at the next tick on an
  // open connection, before a drain's EVENT closed. At most 64 wait; the oldest goes first.
  function health(source, state = 'ok') {
    let src = String(source);
    while (te.encode(src).length > 64) src = src.slice(0, -1);
    if (!['ok', 'silent', 'gap', 'ended'].includes(state)) throw new Error('health state');
    if (notes.length >= 64) notes.shift();
    notes.push({ type: 'health', source: src, state });
  }

  function drainStep(c) {
    if (!L.files.every((f) => f.acked === f.closedSize)) return;
    for (const f of L.files)
      if (!f.eventSent) {
        f.eventSent = true;
        sendJson(c, T.EVENT, { type: 'closed', id: f.id, size: f.closedSize });
      }
    sendJson(c, T.BYE, { reason: 'stop' });
    L.status = 'stopping';
    closeAfter(c, () => end('stopped'));
  }

  // stop(): freeze every file at its current whole records, wait until all is acknowledged (at most timeoutMs), then
  // EVENT closed for each file, BYE stop, close 1000 once they have left.
  function stop(timeoutMs = 60000) {
    if (L.status === 'running') {
      for (const f of L.files) f.closedSize = f.src.available();
      L.status = 'draining';
      const t = setTimeout(() => end('drain timed out'), timeoutMs);
      finishedP.then(() => clearTimeout(t));
      pump();
    }
    return finishedP;
  }

  function report() {
    const pct = (arr, p) => {
      if (!arr.length) return null;
      const s = [...arr].sort((a, b) => a - b);
      return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]);
    };
    return {
      status: L.status,
      stopReason: L.stopReason,
      run: L.run,
      session: L.sessionId ? hex(L.sessionId) : null,
      files: L.files.map((f) => ({ id: f.id, name: f.name, size: f.closedSize, available: f.closedSize ?? f.src.available(), acked: f.acked, sent: f.sent })),
      connects: stats.connects,
      welcomes: stats.welcomes,
      drops: stats.drops.length,
      dropCodes: stats.drops.reduce((m, d) => ((m[d.code] = (m[d.code] || 0) + 1), m), {}),
      resumes: stats.resumes,
      catchups: stats.catchups,
      lost: stats.lost,
      replaced: stats.replaced,
      ackedViaHave: stats.ackedViaHave,
      resent: stats.resent,
      rejections: stats.rejections,
      falling: stats.falling,
      rekeys: stats.rekeys,
      acks: stats.acks,
      ackInterval: { p50: pct(stats.ackIntervals, 50), p99: pct(stats.ackIntervals, 99), max: stats.ackIntervals.length ? Math.max(...stats.ackIntervals) : null, n: stats.ackIntervals.length },
      latency: { p50: pct(stats.latencies, 50), p99: pct(stats.latencies, 99), max: stats.latencies.length ? Math.round(Math.max(...stats.latencies)) : null },
    };
  }

  return { tick, stop, report, health, done: finishedP, state: L, stats, end };
}
