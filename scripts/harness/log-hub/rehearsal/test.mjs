// Local checks of the link rehearsal (step N3a): node test.mjs [--quick] [--only a,b,c,d,e,f,g,h,o]
// (0) noise-wc.mjs against the published vector; (a) 2 minutes at 92 kB/s over WS and over POST; (b) the receiver
// killed and restarted at chosen points, "stored, answer lost" included; (c) connections cut mid-message (a TCP
// proxy), fragmented, text and oversize frames; (d) a wrong token and a wrong S refused with 4401; (e) the disk cap's
// rolling window; (f) log compaction, the receiver's BYE, the ACK-stall rule, rekey, EVENT replaced; (g) the browser
// feed's pieces on fake time (test-feed.mjs); (h) N4's route rules; (o) step O1's commit points, held state file,
// switch after a PING close and loop guard (test-o1.mjs, ports 47870-47889). Every pass needs
// 0 lost, duplicated and corrupt bytes, checked from the receiver's counts and by reading its files back against the
// feed, EVENT closed received and the session gone at home after BYE stop.
// Ports 47811-47823 on 127.0.0.1 (never 8787). Data in results/test-<time>/ (removed at the end, summaries kept).

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startSender } from './tx.mjs';
import { makeRx, verifyDisk } from './rx-child.mjs';
import { testFeed } from './test-feed.mjs';
import { testO1 } from './test-o1.mjs';
import { routeProxy } from './route-proxy.mjs';
import { makeNoise, cat } from './noise-wc.mjs';
import { parseToken, makeToken, tokenKey, makeHeader } from './link-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const QUICK = args.includes('--quick');
const ONLY = (() => {
  const i = args.indexOf('--only');
  return i >= 0 ? args[i + 1].split(',') : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'o'];
})();
const STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const TD = path.join(HERE, 'results', `test-${STAMP}`);
fs.mkdirSync(TD, { recursive: true });
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const children = new Set();
let failures = 0;
const log = (s) => console.log(`${new Date().toISOString().slice(11, 19)}  ${s}`);
function expect(cond, what) {
  if (!cond) {
    failures++;
    log('FAIL ' + what);
  }
  return cond;
}

// ---------------------------------------------------------------- the receiver as a child process (rx-child.mjs)
const rxHandle = (name, port, extra = []) => makeRx({ name, port, extra, base: TD, children });

// Stops the sender (drain), reads the receiver's summary and files, and adds a row.
// chk.replaced: how many replacements the sender must have made (default 0).
async function finish(name, binding, tx, rx, extra = {}, chk = {}) {
  const r = await tx.stop(60000);
  // A slow route: its last bytes reach the receiver after the tab is done; wait (at most settleMs) for EVENT closed.
  let s = await rx.summary();
  for (const until = Date.now() + (chk.settleMs || 0); Date.now() < until; s = await rx.summary()) {
    if (r.files.every((f) => (s.files.find((x) => x.id === f.id) || {}).closedSize === f.size)) break;
    await sleep(1000);
  }
  let lost = r.lost;
  let dup = 0;
  let corrupt = 0;
  let bytes = 0;
  let checked = 0;
  for (const f of r.files) {
    const rf = s.files.find((x) => x.id === f.id);
    const seed = tx.files.find((x) => x.name === f.name).seed;
    if (!rf) {
      lost += f.size;
      continue;
    }
    bytes += f.size;
    if (rf.held < f.size) lost += f.size - rf.held;
    if (rf.held > f.size) dup += rf.held - f.size;
    const d = verifyDisk(rf, s.segment, seed);
    corrupt += d.wrong;
    dup += d.extra;
    lost += d.missing;
    checked += d.checked;
  }
  const corruptEvents = rx.events.filter((e) => e.ev === 'corrupt').reduce((a, e) => a + e.bad, 0);
  const violations = rx.events.filter((e) => e.ev === 'close' && /^DATA at/.test(e.why || '')).length;
  corrupt += corruptEvents;
  dup += violations;
  const resumes = r.resumes.map((x) => x.downMs);
  const row = {
    test: name,
    binding,
    bytes,
    checked,
    lost,
    dup,
    corrupt,
    drops: r.drops,
    ackP50: r.ackInterval.p50,
    ackP99: r.ackInterval.p99,
    ackMax: r.ackInterval.max,
    latP50: r.latency.p50,
    latP99: r.latency.p99,
    resent: r.resent,
    viaHave: r.ackedViaHave,
    stop: r.stopReason,
    ...extra,
  };
  const id = `${name}/${binding}`;
  // EVENT closed for this link's own files: the receiver holds each as closed at its size.
  const closedEvents = r.files.filter((f) => {
    const rf = s.files.find((x) => x.id === f.id);
    return rf && rf.closedSize === f.size;
  }).length;
  const ok =
    expect(r.stopReason === 'stopped', `${id}: sender ended with "${r.stopReason}"`) &
    expect(lost === 0 && dup === 0 && corrupt === 0, `${id}: lost ${lost}, dup ${dup}, corrupt ${corrupt}`) &
    expect(bytes > 0, `${id}: nothing carried`) &
    expect(closedEvents >= r.files.length, `${id}: the receiver got ${closedEvents} EVENT closed for ${r.files.length} files`) &
    expect(!s.sessions.some((x) => x.id === r.session), `${id}: the session is still at home after BYE stop`) &
    expect(r.replaced === (chk.replaced ?? 0), `${id}: ${r.replaced} replacements`) &
    expect(s.counts.unverified === 0, `${id}: ${s.counts.unverified} bytes not verifiable`);
  row.verdict = ok && (extra.verdict ?? true) ? 'PASS' : 'FAIL';
  if (extra.verdict === false) failures++;
  rows.push(row);
  log(`${name}/${binding}: ${bytes} B, lost ${lost}, dup ${dup}, corrupt ${corrupt}, drops ${r.drops}, resumes ${JSON.stringify(resumes)} ms -> ${row.verdict}`);
  return { r, s, row };
}

// ---------------------------------------------------------------- (a) steady feed over both bindings
async function testA() {
  const secs = QUICK ? 20 : 120;
  log(`(a) ${secs} s at 92 kB/s over WS and over POST, two receivers`);
  const ra = rxHandle('a-ws', 47811);
  const rb = rxHandle('a-post', 47812);
  await ra.start();
  await rb.start();
  const ta = startSender({ url: 'ws://127.0.0.1:47811/link', binding: 'ws', tokenFile: ra.tokenFile, rate: 92000 });
  const tb = startSender({ url: 'http://127.0.0.1:47812/link', binding: 'post', tokenFile: rb.tokenFile, rate: 92000 });
  await sleep(secs * 1000);
  const cpuA = ra.events.filter((e) => e.ev === 'minute').reduce((s, e) => s + e.cpu_ms, 0);
  const cpuB = rb.events.filter((e) => e.ev === 'minute').reduce((s, e) => s + e.cpu_ms, 0);
  await finish('a', 'ws', ta, ra, { rxCpuPct: +((cpuA / (secs * 1000)) * 100).toFixed(2) });
  await finish('a', 'post', tb, rb, { rxCpuPct: +((cpuB / (secs * 1000)) * 100).toFixed(2) });
  await ra.stop();
  await rb.stop();
}

// ---------------------------------------------------------------- (b) receiver killed and restarted
// Waits for the receiver to crash at its point (next !== null) or kills it (next === null), restarts it a second
// later with `next` (the following crash point), and measures the time from its listening line to the tab's event.
async function crashCycle(rx, tx, next, expectEv, label, resumeTimes) {
  const evFrom = tx.events.length;
  if (next !== null) expect(await rx.waitExit(30000), `${label}: the receiver did not crash at its point`);
  else await rx.kill();
  await sleep(1000);
  await rx.start(next || []);
  if (!expectEv) return;
  const t = rx.listeningAt;
  const want = await waitTx(tx, (e) => e.ev === expectEv && e.t >= t, 15000, evFrom);
  const ms = want ? want.t - t : null;
  resumeTimes.push({ label, ms });
  expect(ms !== null && ms <= 10000, `${label}: ${expectEv} ${ms} ms after the restart (limit 10 s)`);
  log(`${label}: ${expectEv} ${ms} ms after the restart`);
}
function waitTx(tx, pred, ms, from) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      for (let i = from; i < tx.events.length; i++)
        if (pred(tx.events[i])) {
          clearInterval(iv);
          return resolve(tx.events[i]);
        }
      if (Date.now() - t0 > ms) {
        clearInterval(iv);
        resolve(null);
      }
    }, 50);
  });
}
function sender(opts) {
  const events = [];
  const s = startSender({ ...opts, onEvent: (e) => events.push(e) });
  s.events = events;
  return s;
}

async function testB() {
  log('(b) the receiver killed at chosen points, over WS, then over POST');
  const times = [];
  const rx = rxHandle('b-ws', 47813);
  await rx.start(['--crash-at', 'welcome:1']);
  const tx = sender({ url: 'ws://127.0.0.1:47813/link', binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
  // 1. pending session saved, WELCOME never sent: the tab comes back with the token
  await crashCycle(rx, tx, ['--crash-at', 'commit:1'], 'welcome', '(b) welcome', times);
  // 2. commit saved, COMMITTED never sent: the tab comes back with S, CONFIRMs again, gets COMMITTED
  await crashCycle(rx, tx, ['--crash-at', 'durable:3'], 'committed', '(b) commit', times);
  // 3. stored and logged durable, ACK never sent ("stored, answer lost"): HAVE must tell the tab
  await crashCycle(rx, tx, ['--crash-at', 'data-written:60'], 'resumed', '(b) durable', times);
  // 4. data written, not yet flushed: the start-up trims it, the tab sends it again
  // (the restart crashes again at once, on the tab's FILE before HAVE: nothing to time there)
  await crashCycle(rx, tx, ['--crash-at', 'have:1'], null, '(b) data-written', times);
  // 5. on FILE, before HAVE
  await crashCycle(rx, tx, [], 'resumed', '(b) have', times);
  // 6. and 7. killed from outside at two moments
  await sleep(4300);
  await crashCycle(rx, tx, null, 'resumed', '(b) kill-1', times);
  await sleep(6700);
  await crashCycle(rx, tx, null, 'resumed', '(b) kill-2', times);
  await sleep(5000);
  const trimmed = rx.events.filter((e) => e.ev === 'listening').reduce((s, e) => s + (e.trimmed || 0), 0);
  const viaHave = tx.link.stats.ackedViaHave;
  expect(viaHave > 0, '(b) "stored, answer lost": the tab never learnt of bytes stored but not acknowledged');
  expect(trimmed > 0, '(b) data-written: nothing unsaved was trimmed at start-up');
  const worst = Math.max(...times.map((x) => x.ms ?? Infinity));
  await finish('b', 'ws', tx, rx, { restarts: times.length, resumeMax: worst, trimmed });
  await rx.stop();

  const rp = rxHandle('b-post', 47814);
  await rp.start(['--crash-at', 'durable:2']);
  const tp = sender({ url: 'http://127.0.0.1:47814/link', binding: 'post', tokenFile: rp.tokenFile, rate: 92000 });
  const tp2 = [];
  await crashCycle(rp, tp, [], 'resumed', '(b) post durable', tp2);
  await sleep(5000);
  await crashCycle(rp, tp, null, 'resumed', '(b) post kill', tp2);
  await sleep(5000);
  expect(tp.link.stats.ackedViaHave > 0, '(b) POST "stored, answer lost": the tab never learnt of bytes stored but not acknowledged');
  await finish('b', 'post', tp, rp, { restarts: tp2.length, resumeMax: Math.max(...tp2.map((x) => x.ms ?? Infinity)), viaHaveOk: tp.link.stats.ackedViaHave });
  times.push(...tp2);
  await rp.stop();
  return times;
}

// ---------------------------------------------------------------- (c) cuts mid-message, raw frames
function makeProxy(port, target) {
  const p = { cuts: 0, cutNext: null, socks: new Set() };
  p.server = net.createServer((client) => {
    const up = net.connect(target, '127.0.0.1');
    p.socks.add(client);
    p.socks.add(up);
    const kill = () => {
      client.destroy();
      up.destroy();
      p.socks.delete(client);
      p.socks.delete(up);
    };
    client.on('error', kill);
    up.on('error', kill);
    client.on('close', kill);
    up.on('close', kill);
    client.on('data', (d) => {
      if (p.cutNext === 'up' && d.length >= 64) {
        p.cutNext = null;
        p.cuts++;
        up.write(d.subarray(0, d.length >> 1), kill);
        return;
      }
      up.write(d);
    });
    up.on('data', (d) => {
      if (p.cutNext === 'down' && d.length >= 8) {
        p.cutNext = null;
        p.cuts++;
        client.write(d.subarray(0, d.length >> 1), kill);
        return;
      }
      client.write(d);
    });
  });
  p.listen = () => new Promise((r) => p.server.listen(port, '127.0.0.1', r));
  p.close = () => {
    for (const s of p.socks) s.destroy();
    return new Promise((r) => p.server.close(r));
  };
  return p;
}

function rawWs(port) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1');
    const key = crypto.randomBytes(16).toString('base64');
    let buf = Buffer.alloc(0);
    let upgraded = false;
    const frames = [];
    const waiters = [];
    const timer = setTimeout(() => reject(new Error('no upgrade')), 5000);
    s.on('error', () => {});
    s.on('connect', () => s.write(`GET /link HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    const api = {
      frame(op, payload, fin = true) {
        const mask = crypto.randomBytes(4);
        const n = payload.length;
        const h = n < 126 ? Buffer.from([(fin ? 0x80 : 0) | op, 0x80 | n]) : n < 65536 ? Buffer.from([(fin ? 0x80 : 0) | op, 0x80 | 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = (fin ? 0x80 : 0) | op; b[1] = 0x80 | 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
        const m = Buffer.from(payload);
        for (let i = 0; i < n; i++) m[i] ^= mask[i & 3];
        return Buffer.concat([h, mask, m]);
      },
      send(op, payload, fin = true) { s.write(api.frame(op, payload, fin)); },
      raw(b) { s.write(b); },
      next(ms = 3000) {
        return new Promise((res) => {
          if (frames.length) return res(frames.shift());
          const t = setTimeout(() => res(null), ms);
          waiters.push((f) => { clearTimeout(t); res(f); });
        });
      },
      destroy() { s.destroy(); },
    };
    s.on('close', () => { const w = waiters.splice(0); for (const f of w) f({ op: -1 }); });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!upgraded) {
        const i = buf.indexOf('\r\n\r\n');
        if (i < 0) return;
        const head = buf.subarray(0, i).toString();
        buf = buf.subarray(i + 4);
        upgraded = true;
        clearTimeout(timer);
        if (!head.startsWith('HTTP/1.1 101')) return reject(new Error(head.split('\r\n')[0]));
        resolve(api);
      }
      while (buf.length >= 2) {
        let len = buf[1] & 0x7f;
        let at = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); at = 4; }
        if (buf.length < at + len) return;
        const f = { op: buf[0] & 15, payload: Buffer.from(buf.subarray(at, at + len)) };
        if (f.op === 8) f.code = f.payload.length >= 2 ? f.payload.readUInt16BE(0) : null;
        buf = buf.subarray(at + len);
        const w = waiters.shift();
        if (w) w(f);
        else frames.push(f);
      }
    });
  });
}

async function testC() {
  log('(c) connections cut mid-message through a proxy, and raw frames');
  const rx = rxHandle('c', 47815, ['--hosts', '127.0.0.1:47816,127.0.0.1:47817']);
  await rx.start();
  const pw = makeProxy(47816, 47815);
  const pp = makeProxy(47817, 47815);
  await pw.listen();
  await pp.listen();
  const tw = sender({ url: 'ws://127.0.0.1:47816/link', binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
  await sleep(3000);
  // One token, one session: the WS tab runs first, the POST tab after its BYE stop (a second commit with the same
  // kind B token would end the first session with 4409, protocol.md §7).
  for (const dir of ['up', 'down', 'up', 'down']) {
    await sleep(4000);
    pw.cutNext = dir;
  }
  await sleep(4000);
  const cutsWs = pw.cuts;
  await finish('c', 'ws', tw, rx, { cuts: cutsWs, verdict: cutsWs === 4 });
  const tp2 = sender({ url: 'http://127.0.0.1:47817/link', binding: 'post', tokenFile: rx.tokenFile, rate: 92000 });
  await sleep(3000);
  for (const dir of ['up', 'down', 'up', 'down']) {
    await sleep(3000);
    pp.cutNext = dir;
  }
  await sleep(4000);
  const before = (await rx.summary()).counts.cacheHits;
  await finish('c', 'post', tp2, rx, { cuts: pp.cuts, cacheHits: before, verdict: pp.cuts === 4 && before >= 1 });
  expect(before >= 1, '(c) POST: no retried request was answered from the reply cache');

  // Raw frames: message 1 in three fragments must get message 2; text, oversize and early Ping are refused.
  const N = makeNoise(crypto.webcrypto.subtle);
  const tok = parseToken(fs.readFileSync(rx.tokenFile, 'utf8').trim());
  const header = makeHeader(1, String.fromCharCode(tok.canonical[0]), null);
  const m1 = await N.initiatorMsg1(header, await tokenKey(crypto.webcrypto.subtle, tok.canonical));
  const msg1 = Buffer.from(cat(header, m1.msg));
  const raw = [];
  {
    const w = await rawWs(47815);
    w.send(2, msg1.subarray(0, 10), false);
    w.send(0, msg1.subarray(10, 40), false);
    w.send(0, msg1.subarray(40), true);
    const f = await w.next();
    let ok = !!f && f.op === 2 && f.payload.length === 48;
    if (ok) ok = !!(await N.initiatorMsg2(m1.st, new Uint8Array(f.payload)).catch(() => null));
    raw.push(['fragmented message 1 gets a valid message 2', ok]);
    // half a frame, then the connection is cut: the receiver must let go of it
    const half = w.frame(2, Buffer.alloc(1000, 7));
    w.raw(half.subarray(0, 500));
    await sleep(200);
    w.destroy();
    await sleep(800);
    const s = await rx.summary();
    raw.push(['a connection cut mid-frame is released', s.conns === 0]);
    if (s.conns !== 0) log('(c) still open: ' + JSON.stringify({ conns: s.conns, pending: s.pending, open: s.open }));
  }
  {
    const w = await rawWs(47815);
    w.send(1, Buffer.from('hello'));
    const f = await w.next();
    raw.push(['a text message is closed with 4400', !!f && f.op === 8 && f.code === 4400]);
    w.destroy();
  }
  {
    const w = await rawWs(47815);
    w.raw(w.frame(2, Buffer.alloc(70000)).subarray(0, 14));
    const f = await w.next();
    raw.push(['a 70,000-byte message is closed with 1009', !!f && f.op === 8 && f.code === 1009]);
    w.destroy();
  }
  {
    const w = await rawWs(47815);
    w.send(9, Buffer.alloc(0));
    const f = await w.next();
    raw.push(['a Ping before message 1 is closed with 1008', !!f && f.op === 8 && f.code === 1008]);
    w.destroy();
  }
  for (const [what, ok] of raw) {
    expect(ok, '(c) raw: ' + what);
    log(`(c) raw: ${what}: ${ok ? 'yes' : 'NO'}`);
  }
  rows.push({ test: 'c', binding: 'raw ws', checks: raw.length, passed: raw.filter((x) => x[1]).length, verdict: raw.every((x) => x[1]) ? 'PASS' : 'FAIL' });
  await pw.close();
  await pp.close();
  return rx;
}

// ---------------------------------------------------------------- (d) wrong keys
async function testD(rxIn) {
  log('(d) a wrong token and a wrong S');
  const rx = rxIn || rxHandle('d', 47815);
  if (!rxIn) await rx.start();
  const checks = [];
  const probe = async (binding, o) => {
    const url = binding === 'ws' ? 'ws://127.0.0.1:47815/link' : 'http://127.0.0.1:47815/link';
    const s = startSender({ url, binding, rate: 92000, once: true, ...o });
    const r = await Promise.race([s.link.done, sleep(15000).then(() => null)]);
    if (!r) s.link.end('probe timed out');
    return r ? Object.keys(r.dropCodes).map(Number) : [];
  };
  for (const b of ['ws', 'post']) {
    const codes = await probe(b, { token: makeToken('B', rand) });
    checks.push([`${b}: a wrong token -> 4401`, codes.length === 1 && codes[0] === 4401, codes]);
  }
  // a live session, then its id with a wrong S, and an unknown id
  const live = sender({ url: 'ws://127.0.0.1:47815/link', binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
  const w = await waitTx(live, (e) => e.ev === 'committed', 10000, 0);
  const sid = live.link.state.sessionId;
  for (const b of ['ws', 'post']) {
    const codes = await probe(b, { token: null, session: { id: sid, S: rand(32) } });
    checks.push([`${b}: the live session's id with a wrong S -> 4401`, !!w && codes.length === 1 && codes[0] === 4401, codes]);
    const codes2 = await probe(b, { token: null, session: { id: rand(8), S: rand(32) } });
    checks.push([`${b}: an unknown session id -> 4401`, codes2.length === 1 && codes2[0] === 4401, codes2]);
  }
  await sleep(1500);
  await finish('d', 'ws (live beside the probes)', live, rx);
  for (const [what, ok, codes] of checks) {
    expect(ok, '(d) ' + what + ' (got ' + JSON.stringify(codes) + ')');
    log(`(d) ${what}: ${ok ? 'yes' : 'NO'} (${JSON.stringify(codes)})`);
  }
  rows.push({ test: 'd', binding: 'ws+post', checks: checks.length, passed: checks.filter((x) => x[1]).length, verdict: checks.every((x) => x[1]) ? 'PASS' : 'FAIL' });
  await rx.stop();
}

// ---------------------------------------------------------------- (e) disk cap, rolling window
function folderBytes(dir) {
  let n = 0;
  if (!fs.existsSync(dir)) return 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += folderBytes(p);
    else n += fs.statSync(p).size;
  }
  return n;
}
async function testE() {
  const CAP = 3000000;
  log(`(e) disk cap ${CAP} B with 256 KiB segments, 1 MB/s for 14 s, one restart`);
  const rx = rxHandle('e', 47818, ['--cap', String(CAP), '--segment', '262144']);
  await rx.start();
  const tx = sender({ url: 'ws://127.0.0.1:47818/link', binding: 'ws', tokenFile: rx.tokenFile, rate: 1000000 });
  let maxDisk = 0;
  const data = path.join(rx.dir, 'data');
  const iv = setInterval(() => {
    try {
      maxDisk = Math.max(maxDisk, folderBytes(data));
    } catch { /* files moving */ }
  }, 250);
  await sleep(7000);
  await crashCycle(rx, tx, null, 'resumed', '(e) kill', []);
  await sleep(6000);
  const { s } = await finish('e', 'ws', tx, rx, {});
  clearInterval(iv);
  const f = s.files[0];
  const okCap = expect(maxDisk <= CAP, `(e) the data folder reached ${maxDisk} B (cap ${CAP})`);
  const okWin = expect(f.firstSeg > 0, `(e) no segment was dropped (firstSeg ${f.firstSeg})`);
  const row = rows[rows.length - 1];
  row.maxDisk = maxDisk;
  row.firstSeg = f.firstSeg;
  row.windowBytes = f.held - f.firstSeg * s.segment;
  if (!(okCap && okWin)) row.verdict = 'FAIL';
  log(`(e) ${f.held} B carried, ${f.held - f.firstSeg * s.segment} B kept on disk (from segment ${f.firstSeg}), folder at most ${maxDisk} B`);
  await rx.stop();
}

// ---------------------------------------------------------------- (f) compaction, the receiver's BYE, the ACK
// stall, rekey, EVENT replaced
async function testF() {
  log("(f) log compaction, the receiver's BYE, the ACK-stall rule, rekey, EVENT replaced");
  const checks = [];
  const check = (what, ok) => {
    checks.push([what, !!ok]);
    expect(ok, '(f) ' + what);
    log(`(f) ${what}: ${ok ? 'yes' : 'NO'}`);
  };
  const url = (b, port) => (b === 'ws' ? `ws://127.0.0.1:${port}/link` : `http://127.0.0.1:${port}/link`);
  {
    // the log compacted about every second while counts are logged ten times a second, and a kill in between
    const rx = rxHandle('f-compact', 47819, ['--compact-bytes', '512', '--fsync-ms', '100']);
    await rx.start();
    const tx = sender({ url: url('ws', 47819), binding: 'ws', tokenFile: rx.tokenFile, rate: 200000 });
    await sleep(5000);
    const c1 = (await rx.summary()).counts.compactions || 0;
    await crashCycle(rx, tx, null, 'resumed', '(f) compaction kill', []);
    await sleep(4000);
    const { s } = await finish('f', 'ws compaction', tx, rx);
    check(`the log was compacted while acknowledging, before and after a kill (${c1}, ${s.counts.compactions})`, c1 > 1 && s.counts.compactions > 1);
    await rx.stop();
  }
  {
    // BYE stop from the receiver: the tab ends and does not come back
    const rx = rxHandle('f-bye', 47820);
    await rx.start();
    for (const b of ['ws', 'post']) {
      const tx = sender({ url: url(b, 47820), binding: b, tokenFile: rx.tokenFile, rate: 92000 });
      await waitTx(tx, (e) => e.ev === 'committed', 10000, 0);
      await sleep(1500);
      rx.proc.stdin.write('bye stop\n');
      const r = await Promise.race([tx.link.done, sleep(8000).then(() => null)]);
      const connects = tx.link.stats.connects;
      await sleep(2500);
      check(`${b}: the receiver's BYE stop ends the tab (${r && r.stopReason}), no reconnect`, r && r.stopReason === 'receiver said BYE stop' && tx.link.stats.connects === connects);
      if (!r) tx.link.end('test');
    }
    await rx.stop();
  }
  {
    // idle longer than the stall limit, then data: no stall; a receiver that stops acknowledging: left, resumed
    const rx = rxHandle('f-stall', 47821);
    await rx.start();
    const tx = sender({ url: url('ws', 47821), binding: 'ws', tokenFile: rx.tokenFile, rate: 0, burstRate: 64000, burstEvery: 5000, burstLen: 500, stallMs: 3000 });
    await sleep(16000);
    const stalls = () => tx.events.filter((e) => e.ev === 'drop' && /no ACK progress/.test(e.reason || '')).length;
    check(`idle gaps of 4.5 s with a 3 s stall limit: no false stall (${stalls()})`, stalls() === 0);
    const from = tx.events.length;
    rx.proc.stdin.write('mute\n');
    const d = await waitTx(tx, (e) => e.ev === 'drop' && /no ACK progress/.test(e.reason || ''), 12000, from);
    const r = await waitTx(tx, (e) => e.ev === 'resumed', 15000, from);
    check('a receiver that stops acknowledging is left after the stall limit, and the link resumes', !!d && !!r);
    await finish('f', 'ws stall', tx, rx);
    await rx.stop();
  }
  {
    // new keys every 2.5 s: BYE rekey, reconnect with S, nothing lost
    const rx = rxHandle('f-rekey', 47822);
    await rx.start();
    for (const b of ['ws', 'post']) {
      const before = rx.events.filter((e) => e.ev === 'close' && e.why === 'tab BYE rekey').length;
      const tx = sender({ url: url(b, 47822), binding: b, tokenFile: rx.tokenFile, rate: 92000, rekeyMs: 2500 });
      await sleep(9000);
      await finish('f', `${b} rekey`, tx, rx);
      const seen = rx.events.filter((e) => e.ev === 'close' && e.why === 'tab BYE rekey').length - before;
      check(`${b}: rekeyed on its timer (tab ${tx.link.stats.rekeys}, receiver saw BYE rekey ${seen})`, tx.link.stats.rekeys >= 2 && seen >= 2);
    }
    await rx.stop();
  }
  {
    // the receiver's copy differs in its last bytes: HAVE's tail hash differs, EVENT replaced, a new id from 0
    const rx = rxHandle('f-replace', 47823);
    await rx.start();
    const tx = sender({ url: url('ws', 47823), binding: 'ws', tokenFile: rx.tokenFile, rate: 92000 });
    await sleep(4000);
    const s0 = await rx.summary();
    await rx.stop();
    const p = s0.files[0].path;
    const buf = fs.readFileSync(p);
    for (let i = buf.length - 10; i < buf.length; i++) buf[i] ^= 0x20;
    fs.writeFileSync(p, buf);
    const from = tx.events.length;
    await rx.start();
    const w = await waitTx(tx, (e) => e.ev === 'replaced', 15000, from);
    await sleep(3000);
    const { s } = await finish('f', 'ws replaced', tx, rx, {}, { replaced: 1 });
    const old = s.files.find((f) => f.id === s0.files[0].id);
    check('a file whose tail differs at home is replaced: EVENT replaced, the old file marked, the new one whole', !!w && old && old.replaced === tx.link.state.files[0].id && (s.counts.events.replaced || 0) === 1);
    await rx.stop();
  }
  rows.push({ test: 'f', binding: 'targeted', checks: checks.length, passed: checks.filter((x) => x[1]).length, verdict: checks.every((x) => x[1]) ? 'PASS' : 'FAIL' });
}

// noise-wc.mjs against the published vector (snow's cacophony.txt, Noise_NNpsk0_25519_AESGCM_SHA256)
async function testNoise() {
  const hx = (h) => Uint8Array.from(Buffer.from(h, 'hex'));
  const toh = (u) => Buffer.from(u).toString('hex');
  const N = makeNoise(crypto.webcrypto.subtle);
  const a = await N.initiatorMsg1(hx('4a6f686e2047616c74'), hx('54686973206973206d7920417573747269616e20706572737065637469766521'), hx('4c756477696720766f6e204d69736573'), hx('893e28b9dc6ca8d611ab664754b8ceb7bac5117349a4439a6b0569da977c464a'));
  const b = await N.initiatorMsg2(a.st, hx('95ebc60d2b1fa672c1f46a8aa265ef51bfe38e7ccb39ec5be34069f1448088432f29d79368ef9de4e1ae7a362fb05bf0ad668e026bf5714554497b3a720461'));
  const ok =
    toh(a.msg) === 'ca35def5ae56cec33dc2036731ab14896bc4c75dbb07a61f879f8e3afa4c79447c37a89fc17813788d30df2d59501d6066f5f8aecc3406bbd9829f2d24a531b1' &&
    toh(b.h) === '9f3b1f9afd7767767b5b9d1069844a6154fdbdcc36dfb3e31c0fffc5c973d530' &&
    Buffer.from(b.payload).toString() === 'Murray Rothbard' &&
    toh(await N.seal(b.send, 0, new Uint8Array(0), hx('462e20412e20486179656b'))) === '7c01e898a6201f36aecee532e29cd0b7f8ffa29d3366ad0dce39a6' &&
    Buffer.from(await N.open(b.recv, 0, new Uint8Array(0), hx('a9ff535aace3db6a1da1a7fb00fe2de2622bb373abad9fb42c00e0'))).toString() === 'Carl Menger';
  expect(ok, '(0) noise-wc.mjs does not reproduce the published vector');
  log(`(0) noise-wc.mjs reproduces the published Noise vector: ${ok ? 'yes' : 'NO'}`);
  rows.push({ test: '0', binding: 'noise-wc vector', checks: 1, passed: ok ? 1 : 0, verdict: ok ? 'PASS' : 'FAIL' });
}

// ---------------------------------------------------------------- (h) N4's route rules and PING through proxies
// Six cases at once, each over WS and POST (route-proxy.mjs in front of the receivers, one token per link):
//   h1 silent A, B 530: A black-holed 60 s from 20 s (open connections silent), then back. The busy PING must find
//      the silent connection within 17 s; the link must resume within 20 s of A's return (10 s unless the return
//      falls into one of the black hole's full 15 s tries, one in four: review-N4-gemini.md #1).
//   h2 A reset 60 s (the receiver gone), B black-holed throughout: resume within 20 s of A's return (the same).
//   h3 both black-holed 180 s from 20 s, then only B back: resume within 25 s of B's return (B's 15 s try, then A's
//      4 s one, then the open).
//   h4 A alive but slow (2 s each way), B 530: A reset 20 s from 20 s, then slow again. The open limits' long try
//      must get through (no lock-out): resume within 60 s of the return.
//   h5 one live route whose receiver-to-tab bytes are held 7 s three times: PING answered by PONG, no drop.
//   h6 A leads to another receiver that refuses the token (4401), B live: the tab must try B and carry the feed.
// Also: never over 20 dials in any 60 s, and lost, duplicated, corrupt 0 (finish()).
async function testH() {
  log('(h) route rules and PING through proxies (about 4.5 minutes)');
  const rx = rxHandle('h', 47830);
  const ports = [47831, 47832, 47833, 47834, 47835, 47836, 47837, 47838, 47839, 47842, 47843];
  // The proxies' ports are hosts of their own (rx refuses an unknown Host).
  const hosts = ['--hosts', ports.map((p) => `127.0.0.1:${p}`).join(',')];
  // Two receivers of six links each (a receiver holds at most 8 connections), and a third that knows none of the tokens.
  await rx.start(['--tokens', '6', ...hosts]);
  const rx2 = rxHandle('h2', 47841);
  await rx2.start(['--tokens', '6', ...hosts]);
  const other = rxHandle('h-other', 47840);
  await other.start(hosts);
  const tokenFile = (r, i) => (i === 1 ? r.tokenFile : `${r.tokenFile}.${i}.token`);
  const cases = [
    { name: 'h1 silent A, 530 B', a: 47831, b: 47832, bMode: 'http530', cut: 'blackhole', cutMs: 60000, back: 'a', ping: true, within: 20000 },
    { name: 'h2 reset A, silent B', a: 47833, b: 47834, bMode: 'blackhole', cut: 'reset', cutMs: 60000, back: 'a', within: 20000 },
    { name: 'h3 both silent 3 min', a: 47835, b: 47836, bMode: 'pass', cut: 'blackhole', cutMs: 180000, back: 'b', both: true, ping: true, within: 25000 },
    { name: 'h4 slow A cut, 530 B', a: 47837, b: 47838, bMode: 'http530', cut: 'reset', cutMs: 20000, back: 'a', slow: 2000, within: 60000, second: true },
    { name: 'h5 pauses on one route', a: 47839, one: true, holds: [30000, 70000, 110000], second: true },
    { name: 'h6 A refuses, B live', a: 47842, b: 47843, bMode: 'pass', aTarget: 47840, refuse: true, second: true },
  ];
  const tok = new Map([[rx, 0], [rx2, 0]]);
  const links = [];
  for (const k of cases) {
    k.rx = k.second ? rx2 : rx;
    k.pa = routeProxy(k.a, k.aTarget || k.rx.port, { delayMs: k.slow || 0 });
    await k.pa.listen();
    if (!k.one) {
      k.pb = routeProxy(k.b, k.rx.port);
      await k.pb.listen();
      k.pb.set(k.bMode);
    }
    for (const binding of ['ws', 'post']) {
      const sch = binding === 'ws' ? 'ws' : 'http';
      const urls = [`${sch}://127.0.0.1:${k.a}/link`];
      if (!k.one) urls.push(`${sch}://127.0.0.1:${k.b}/link`);
      const dials = [];
      tok.set(k.rx, tok.get(k.rx) + 1);
      const tx = sender({ urls, binding, tokenFile: tokenFile(k.rx, tok.get(k.rx)), rate: 92000, onDial: () => dials.push(Date.now()) });
      links.push({ k, binding, tx, dials });
    }
  }
  const t0 = Date.now();
  setTimeout(() => {
    k0: for (const k of cases) {
      if (!k.cut) continue k0;
      k.cutAt = Date.now();
      k.pa.set(k.cut);
      if (k.both) k.pb.set('blackhole');
      setTimeout(() => {
        k.backAt = Date.now();
        (k.back === 'a' ? k.pa : k.pb).set('pass');
      }, k.cutMs);
    }
  }, 20000);
  for (const k of cases) for (const at of k.holds || []) setTimeout(() => k.pa.holdDown(7000), at);
  await sleep(180000 + 45000);
  for (const { k, binding, tx, dials } of links) {
    const id = `${k.name} ${binding}`;
    const ev = tx.events;
    const S = tx.link.stats;
    let perMin = 0;
    for (let i = 0, j = 0; i < dials.length; i++) {
      while (dials[i] - dials[j] >= 60000) j++;
      perMin = Math.max(perMin, i - j + 1);
    }
    let ok = expect(perMin <= 20, `${id}: ${perMin} dials in 60 s`);
    const extra = { switches: S.switches, pings: S.pings, perMin };
    if (k.cut) {
      const firstDrop = ev.find((e) => e.ev === 'drop' && e.t >= k.cutAt);
      const pingDrop = ev.find((e) => e.ev === 'drop' && e.t >= k.cutAt && /PING/.test(e.reason));
      const res = ev.find((e) => e.ev === 'resumed' && e.t >= k.backAt);
      const resumeMs = res ? res.t - k.backAt : null;
      extra.detectMs = firstDrop ? firstDrop.t - k.cutAt : null;
      extra.resumeMs = resumeMs;
      ok &= expect(resumeMs !== null && resumeMs <= (k.within || 10000), `${id}: resumed ${resumeMs} ms after the path returned`);
      if (k.ping) ok &= expect(!!pingDrop && pingDrop.t - k.cutAt <= 17000, `${id}: silent connection ${pingDrop ? 'found by PING after ' + (pingDrop.t - k.cutAt) + ' ms' : 'not found by PING (' + (firstDrop && firstDrop.reason) + ')'}`);
      log(`${id}: cut found after ${extra.detectMs} ms (${firstDrop && firstDrop.reason}), resumed ${resumeMs} ms after the return, ${S.switches} switches, ${S.shortTimeouts} short timeouts, ${perMin} dials at most in 60 s`);
    }
    if (k.holds) {
      const open = ev.filter((e) => e.ev === 'drop' && e.phase === 'open').length;
      ok &= expect(S.pings >= 1 && S.pingCloses === 0 && open === 0, `${id}: ${S.pings} PINGs answered (${S.pingCloses} closed by PING, ${open} drops of an open connection)`);
      log(`${id}: ${S.pings} PINGs, ${S.pingCloses} closes by PING, ${open} drops of an open connection`);
    }
    if (k.refuse) {
      const w = ev.find((e) => e.ev === 'welcome');
      const refusals = ev.filter((e) => e.ev === 'drop' && e.rejected).length;
      extra.firstWelcomeMs = w ? w.t - t0 : null;
      ok &= expect(!!w && w.t - t0 <= 45000 && refusals > 0, `${id}: ${refusals} refusals on A, first WELCOME (on B) after ${extra.firstWelcomeMs} ms`);
      log(`${id}: ${refusals} refusals on A, WELCOME after ${extra.firstWelcomeMs} ms, ${S.switches} switches`);
    }
    const fin = finish('h', `${binding} ${k.name.slice(0, 2)}`, tx, k.rx, { ...extra, verdict: !!ok }, { settleMs: k.slow ? 30000 : 0 });
    if (k.slow) fin.then(() => log(`${id}: last drops ${JSON.stringify(ev.filter((e) => e.ev === 'drop' || e.ev === 'ended').slice(-3).map((e) => [e.ev, e.code, e.phase, e.reason]))}`));
    await fin;
  }
  const s = await rx2.summary();
  expect(s.counts.pings > 0, `(h) the receiver answered ${s.counts.pings} PINGs with PONG`);
  log(`(h) the second receiver (h4-h6) answered ${s.counts.pings} PINGs`);
  for (const k of cases) {
    await k.pa.close();
    if (k.pb) await k.pb.close();
  }
  await rx.stop();
  await rx2.stop();
  await other.stop();
}

// ---------------------------------------------------------------- run
const t0 = Date.now();
let resumeTimes = [];
try {
  await testNoise();
  if (ONLY.includes('a')) await testA();
  if (ONLY.includes('b')) resumeTimes = await testB();
  let rxC = null;
  if (ONLY.includes('c')) rxC = await testC();
  if (ONLY.includes('d')) await testD(rxC);
  else if (rxC) await rxC.stop();
  if (ONLY.includes('e')) await testE();
  if (ONLY.includes('f')) await testF();
  if (ONLY.includes('g')) await testFeed({ log, expect, rows });
  if (ONLY.includes('h')) await testH();
  if (ONLY.includes('o')) await testO1({ log, expect, rows, rxHandle, sender, finish, waitTx });
} catch (e) {
  failures++;
  log('FAIL (error) ' + (e.stack || e.message));
} finally {
  for (const p of children) p.kill('SIGKILL');
}

const cols = ['test', 'binding', 'bytes', 'lost', 'dup', 'corrupt', 'drops', 'ackP50', 'ackP99', 'ackMax', 'latP50', 'latP99', 'resent', 'viaHave', 'verdict'];
console.log('\n' + cols.join('\t'));
for (const r of rows) console.log(cols.map((c) => r[c] ?? '').join('\t'));
if (resumeTimes.length) console.log('\nresume after restart (ms): ' + resumeTimes.map((x) => `${x.label} ${x.ms}`).join(', '));
fs.writeFileSync(path.join(HERE, 'results', `test-${STAMP}.json`), JSON.stringify({ rows, resumeTimes, failures, seconds: Math.round((Date.now() - t0) / 1000) }, null, 1));
for (const d of fs.readdirSync(TD)) {
  fs.rmSync(path.join(TD, d, 'data'), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  fs.rmSync(path.join(TD, d, 'token.txt'), { force: true });
}
console.log(`\n${failures ? failures + ' FAILURES' : 'ALL PASS'} in ${Math.round((Date.now() - t0) / 1000)} s; results/test-${STAMP}.json`);
process.exit(failures ? 1 : 0);
