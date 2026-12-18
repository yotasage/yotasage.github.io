// Local checks of the link rehearsal (step N3a): node test.mjs [--quick] [--only a,b,c,d,e]
// (a) 2 minutes at 92 kB/s over WS and over POST; (b) the receiver killed and restarted at chosen points, "stored,
// answer lost" included; (c) connections cut mid-message (a TCP proxy), fragmented, text and oversize frames; (d) a
// wrong token and a wrong S refused with 4401; (e) the disk cap's rolling window. Every pass needs 0 lost, duplicated
// and corrupt bytes, checked from the receiver's counts and by reading its files back against the feed.
// Ports 47811-47830 on 127.0.0.1 (never 8787). Data in results/test-<time>/ (removed at the end, summaries kept).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startSender } from './tx.mjs';
import { countWrong } from './feed-gen.mjs';
import { makeNoise, cat } from './noise-wc.mjs';
import { parseToken, makeToken, tokenKey, makeHeader } from './link-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RX = path.join(HERE, 'rx.mjs');
const args = process.argv.slice(2);
const QUICK = args.includes('--quick');
const ONLY = (() => {
  const i = args.indexOf('--only');
  return i >= 0 ? args[i + 1].split(',') : ['a', 'b', 'c', 'd', 'e'];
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

// ---------------------------------------------------------------- the receiver as a child process
function rxHandle(name, port, extra = []) {
  const dir = path.join(TD, name);
  const rx = { name, port, dir, tokenFile: path.join(dir, 'token.txt'), events: [], proc: null, exited: true, waiters: new Set(), stderr: '' };
  const notify = () => {
    for (const w of rx.waiters) w();
  };
  rx.start = async (more = []) => {
    const p = spawn(process.execPath, [RX, '--port', String(port), '--dir', path.join(dir, 'data'), '--results', path.join(dir, 'res'), '--token-file', rx.tokenFile, '--json', '--summary-ms', '5000', ...extra, ...more], { stdio: ['pipe', 'pipe', 'pipe'] });
    children.add(p);
    rx.proc = p;
    rx.exited = false;
    let buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          const e = JSON.parse(line);
          e.at = Date.now();
          rx.events.push(e);
        } catch { /* not JSON */ }
      }
      notify();
    });
    p.stderr.setEncoding('utf8');
    p.stderr.on('data', (d) => (rx.stderr += d));
    p.on('exit', (code) => {
      children.delete(p);
      if (rx.proc === p) {
        rx.exited = true;
        rx.exitCode = code;
      }
      notify();
    });
    const from = rx.events.length;
    const e = await rx.waitFor((x) => x.ev === 'listening', 10000, from).catch(() => null);
    if (!e) throw new Error(`${name}: no listening line (${rx.stderr.slice(-300)})`);
    rx.listeningAt = e.at;
    return e;
  };
  rx.waitFor = (pred, ms, from = 0) =>
    new Promise((resolve, reject) => {
      let w;
      const check = () => {
        for (let i = from; i < rx.events.length; i++)
          if (pred(rx.events[i])) {
            clearTimeout(timer);
            rx.waiters.delete(w);
            resolve(rx.events[i]);
            return true;
          }
        return false;
      };
      const timer = setTimeout(() => {
        rx.waiters.delete(w);
        reject(new Error(`${name}: timed out`));
      }, ms);
      w = check;
      if (!check()) rx.waiters.add(w);
    });
  rx.waitExit = (ms) =>
    new Promise((resolve) => {
      if (rx.exited) return resolve(true);
      const timer = setTimeout(() => {
        rx.waiters.delete(w);
        resolve(false);
      }, ms);
      const w = () => {
        if (rx.exited) {
          clearTimeout(timer);
          rx.waiters.delete(w);
          resolve(true);
        }
      };
      rx.waiters.add(w);
    });
  rx.summary = async () => {
    const from = rx.events.length;
    rx.proc.stdin.write('summary\n');
    return rx.waitFor((x) => x.ev === 'summary', 5000, from);
  };
  rx.kill = async () => {
    if (rx.exited) return;
    rx.proc.kill('SIGKILL');
    await rx.waitExit(5000);
  };
  rx.stop = async () => {
    if (rx.exited) return;
    rx.proc.stdin.write('stop\n');
    if (!(await rx.waitExit(5000))) await rx.kill();
  };
  return rx;
}

// Reads a file's segments back and compares them with the feed: [firstSeg * SEG, held) must all be there and right.
function verifyDisk(sumFile, seg, seed) {
  const base = sumFile.path.replace(/\.000000\.(\w+)$/, '');
  const ext = sumFile.path.split('.').pop();
  let wrong = 0;
  let extra = 0;
  let missing = 0;
  let checked = 0;
  const last = sumFile.held > 0 ? Math.floor((sumFile.held - 1) / seg) : -1;
  for (let k = sumFile.firstSeg; k <= last; k++) {
    const p = `${base}.${String(k).padStart(6, '0')}.${ext}`;
    if (!fs.existsSync(p)) {
      missing += Math.min(seg, sumFile.held - k * seg);
      continue;
    }
    const data = fs.readFileSync(p);
    const want = Math.min(seg, sumFile.held - k * seg);
    if (data.length > want) extra += data.length - want;
    if (data.length < want) missing += want - data.length;
    for (let at = 0; at < Math.min(data.length, want); at += 1 << 20) {
      const part = data.subarray(at, Math.min(at + (1 << 20), want));
      wrong += countWrong(seed, k * seg + at, part);
      checked += part.length;
    }
  }
  if (fs.existsSync(`${base}.${String(last + 1).padStart(6, '0')}.${ext}`)) extra += fs.statSync(`${base}.${String(last + 1).padStart(6, '0')}.${ext}`).size;
  return { wrong, extra, missing, checked };
}

// Stops the sender (drain), reads the receiver's summary and files, and adds a row.
async function finish(name, binding, tx, rx, extra = {}) {
  const r = await tx.stop(60000);
  const s = await rx.summary();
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
  const ok = expect(r.stopReason === 'stopped', `${name}/${binding}: sender ended with "${r.stopReason}"`) & expect(lost === 0 && dup === 0 && corrupt === 0, `${name}/${binding}: lost ${lost}, dup ${dup}, corrupt ${corrupt}`) & expect(bytes > 0, `${name}/${binding}: nothing carried`);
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
  clearInterval(iv);
  const { s } = await finish('e', 'ws', tx, rx, {});
  const f = s.files[0];
  const okCap = expect(maxDisk <= CAP, `(e) the data folder reached ${maxDisk} B (cap ${CAP})`);
  const okWin = expect(f.firstSeg > 0 && s.counts.segDeleted >= 0, `(e) no segment was dropped (firstSeg ${f.firstSeg})`);
  const row = rows[rows.length - 1];
  row.maxDisk = maxDisk;
  row.firstSeg = f.firstSeg;
  row.windowBytes = f.held - f.firstSeg * s.segment;
  if (!(okCap && okWin)) row.verdict = 'FAIL';
  log(`(e) ${f.held} B carried, ${f.held - f.firstSeg * s.segment} B kept on disk (from segment ${f.firstSeg}), folder at most ${maxDisk} B`);
  await rx.stop();
}

// ---------------------------------------------------------------- run
const t0 = Date.now();
let resumeTimes = [];
try {
  if (ONLY.includes('a')) await testA();
  if (ONLY.includes('b')) resumeTimes = await testB();
  let rxC = null;
  if (ONLY.includes('c')) rxC = await testC();
  if (ONLY.includes('d')) await testD(rxC);
  else if (rxC) await rxC.stop();
  if (ONLY.includes('e')) await testE();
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
