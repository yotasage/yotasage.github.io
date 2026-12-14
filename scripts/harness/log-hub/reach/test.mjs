// Checks of server.mjs without a browser: node scripts/harness/log-hub/reach/test.mjs
// Zero dependencies. Starts the server on the first free port of 8790-8799 with a 300 ms ping, talks to it with a
// minimal WebSocket client (one socket answers Pings, one stays silent), stops it and reads its summary.
// Exits non-zero when a check fails. Deletes the files it made in results/.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULTS = path.join(HERE, 'results');
const PING_MS = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let child = null;
let out = '';
const made = []; // files of this run in results/
const sockets = [];
let failed = 0;
let count = 0;

function check(name, ok, detail = '') {
  count++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

function cleanUp() {
  for (const s of sockets) s.destroy();
  if (child && child.exitCode === null) child.kill();
  for (const f of made) {
    try {
      fs.unlinkSync(path.join(RESULTS, f));
    } catch {
      /* already gone */
    }
  }
}

const hardStop = setTimeout(() => {
  console.log('FAIL  time limit of 60 s reached');
  cleanUp();
  process.exit(1);
}, 60000);

// ---------------------------------------------------------------- server as a child

function startOn(port) {
  return new Promise((resolve) => {
    out = '';
    const c = spawn(process.execPath, [path.join(HERE, 'server.mjs'), String(port)], {
      env: { ...process.env, REACH_PING_MS: String(PING_MS), REACH_STDIN_STOP: '1', REACH_ROUTES: 'https://one.example/x, not a url, ftp://no.example, http://localhost:1234' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), 10000);
    c.stdout.on('data', (d) => {
      out += d;
      if (/server started on/.test(out)) finish(c);
    });
    c.stderr.on('data', (d) => {
      out += d;
    });
    c.on('exit', () => finish(null));
  });
}

async function startServer() {
  for (let port = 8790; port <= 8799; port++) {
    const c = await startOn(port);
    if (c) return { c, port };
  }
  return null;
}

// ---------------------------------------------------------------- minimal WebSocket client

function frame(op, payload) {
  const mask = crypto.randomBytes(4);
  const len = payload.length;
  const head = len < 126 ? Buffer.from([0x80 | op, 0x80 | len]) : Buffer.from([0x80 | op, 0x80 | 126, len >> 8, len & 255]);
  const body = Buffer.from(payload);
  for (let i = 0; i < len; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([head, mask, body]);
}

// Opens /ws and sends the auth message. answer: whether Pings get a Pong.
function wsOpen(port, auth, answer) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1');
    sockets.push(s);
    const me = { s, texts: [], pings: 0, closed: null, send: (t) => s.write(frame(1, Buffer.from(t))), close: () => s.write(frame(8, Buffer.from([0x03, 0xe8]))) };
    let buf = Buffer.alloc(0);
    let shaken = false;
    const timer = setTimeout(() => reject(new Error('no WebSocket handshake within 5 s')), 5000);
    s.on('error', reject);
    s.on('connect', () => {
      s.write(`GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!shaken) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const ok = buf.subarray(0, end).toString().startsWith('HTTP/1.1 101');
        buf = buf.subarray(end + 4);
        shaken = true;
        clearTimeout(timer);
        if (!ok) return reject(new Error('handshake refused'));
        me.send(JSON.stringify(auth));
        resolve(me);
      }
      for (;;) {
        if (buf.length < 2) return;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        }
        if (buf.length < off + len) return;
        const op = buf[0] & 0x0f;
        const payload = buf.subarray(off, off + len);
        buf = buf.subarray(off + len);
        if (op === 9) {
          me.pings++;
          if (answer) s.write(frame(10, payload));
        } else if (op === 1) me.texts.push(payload.toString());
        else if (op === 8) me.closed = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
      }
    });
  });
}

// ---------------------------------------------------------------- the checks

async function main() {
  const started = await startServer();
  check('server starts on a port of 8790-8799', !!started, started ? 'port ' + started.port : out.trim().split('\n').pop());
  if (!started) return;
  child = started.c;
  const port = started.port;
  const base = `http://127.0.0.1:${port}`;
  const grouped = (/Test token\s+: (\S+)/.exec(out) || [])[1] || '';
  const token = grouped.replace(/-/g, '');
  const logName = (/Log file\s+: (\S+)/.exec(out) || [])[1];
  if (logName) made.push(logName);
  check('token and log file are printed', token.length === 26 && !!logName);

  const page = await fetch(base + '/');
  const pageText = await page.text();
  check('GET / serves the page', page.status === 200 && pageText.includes('id="workerSrc"') && pageText.includes('src="/reach.js"'));
  const js = await fetch(base + '/reach.js');
  check('GET /reach.js serves the page script', js.status === 200 && String(js.headers.get('content-type')).includes('javascript') && (await js.text()).includes('reachPure'));
  check('GET /ping answers', (await (await fetch(base + '/ping')).json()).ok === true);
  check('GET /server.mjs is not served', (await fetch(base + '/server.mjs')).status === 404);
  check('POST /upload without the token is refused', (await fetch(base + '/upload', { method: 'POST', body: 'x' })).status === 401);
  check('GET /extra.js serves the extra data script', (await (await fetch(base + '/extra.js')).text()).includes('R.extra'));
  {
    const r = await fetch(base + '/ping');
    const j = await r.json();
    check('answers let another origin read their timing, and /ping says how it was asked', r.headers.get('timing-allow-origin') === '*' && j.door.ip === undefined && j.door.http === '1.1', JSON.stringify(j.door));
    const h = await (await fetch(base + '/hint')).json();
    check('GET /hint gives no token unless the server was started to show it', Object.keys(h).length === 0, JSON.stringify(h).slice(0, 40));
  }
  check('GET /target.js serves the receiver script', (await (await fetch(base + '/target.js')).text()).includes('reachTarget'));

  // A page at another address: the preflight, and answers the page may read (also the refusals).
  const other = 'https://page.example';
  const pre = await fetch(base + '/upload', { method: 'OPTIONS', headers: { origin: other, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-reach-token,x-reach-tab,x-reach-seq,x-reach-hidden' } });
  const allowed = String(pre.headers.get('access-control-allow-headers')).split(/,\s*/);
  check('the preflight of a cross-origin POST is answered', pre.status === 204 && pre.headers.get('access-control-allow-origin') === other && ['content-type', 'x-reach-token', 'x-reach-tab', 'x-reach-seq', 'x-reach-hidden'].every((h) => allowed.includes(h)) && String(pre.headers.get('access-control-allow-methods')).includes('POST') && pre.headers.get('access-control-max-age') === '600' && pre.headers.get('access-control-allow-credentials') === null, [...pre.headers].map((h) => h.join('=')).join(' '));
  const refused = await fetch(base + '/upload', { method: 'POST', headers: { origin: other }, body: 'x' });
  check('a cross-origin refusal can be read by the page', refused.status === 401 && refused.headers.get('access-control-allow-origin') === other);
  const crossUp = await fetch(base + '/upload', { method: 'POST', headers: { origin: other, 'x-reach-token': token }, body: 'abc' });
  check('a cross-origin POST with the token is taken', crossUp.status === 200 && crossUp.headers.get('access-control-allow-origin') === other && (await crossUp.json()).bytes === 3);
  const ping = await (await fetch(base + '/ping', { headers: { origin: other } })).json();
  check('GET /ping says how the request came in', ping.door.host === `127.0.0.1:${port}` && ping.door.via === 'direct' && ping.door.cross === true && (await (await fetch(base + '/ping')).json()).door.cross === false, JSON.stringify(ping.door));
  check('GET /routes needs the token', (await fetch(base + '/routes')).status === 401);
  const routes = await (await fetch(base + '/routes', { headers: { 'x-reach-token': token } })).json();
  check('GET /routes names the routes the server was told', JSON.stringify(routes.routes) === '["https://one.example","http://localhost:1234"]', JSON.stringify(routes.routes));

  // Tab A: its "main" socket answers Pings, its "worker" socket stays silent. Tab B: one socket that answers.
  const a1 = await wsOpen(port, { token, role: 'main', tab: 'tabA01', lock: true }, true);
  const a2 = await wsOpen(port, { token: grouped.toLowerCase(), role: 'worker', tab: 'tabA01', lock: true }, false);
  const b1 = await wsOpen(port, { token, role: 'main', tab: 'tabB02', lock: false, scale: 60 }, true);
  await sleep(150);
  check('three sockets are accepted', [a1, a2, b1].every((w) => w.texts.some((t) => t.includes('"auth":"ok"'))));

  const post = (seq, hidden) =>
    fetch(base + '/upload', {
      method: 'POST',
      headers: { 'x-reach-token': token, 'x-reach-tab': 'tabA01', 'x-reach-seq': String(seq), 'x-reach-hidden': hidden ? '1' : '0' },
      body: crypto.randomBytes(1024),
    }).then((r) => r.json());
  const first = await post(1, false);
  check('POST /upload answers the bytes and the tab\'s two sockets', first.bytes === 1024 && first.sockets.length === 2 && first.sockets.every((s) => s.limitMs === 3 * PING_MS), JSON.stringify(first.sockets.map((s) => s.role)));
  check('both sockets pass at first', first.sockets.every((s) => s.pass && s.open));

  await sleep(6 * PING_MS); // the silent socket misses more than three Pings
  const second = await post(2, true);
  const main2 = second.sockets.find((s) => s.role === 'main');
  const worker2 = second.sockets.find((s) => s.role === 'worker');
  check('the answering socket still passes', main2.pass && main2.pongs >= 4 && main2.maxPongGapMs <= 3 * PING_MS, `${main2.pongs} pongs, largest gap ${main2.maxPongGapMs} ms`);
  check('the silent socket fails on its Pong gap', !worker2.pass && worker2.pongs === 0 && worker2.maxPongGapMs > 3 * PING_MS, `${worker2.pongs} pongs, gap ${worker2.maxPongGapMs} ms`);
  check('the silent socket did get Pings', a2.pings >= 4, a2.pings + ' pings');

  a1.send(JSON.stringify({ type: 'note', leak: grouped })); // must not reach the log
  const leak = await fetch(base + '/results', { method: 'POST', headers: { 'x-reach-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ tab: 'tabA01', oops: token }) });
  check('POST /results refuses a body that holds the token', leak.status === 400);
  const res = await fetch(base + '/results', { method: 'POST', headers: { 'x-reach-token': token, 'content-type': 'application/json' }, body: JSON.stringify({ tab: 'tabA01', hello: 1 }) });
  const resJson = await res.json();
  if (resJson.file) made.push(resJson.file);
  check('POST /results saves a file and answers the sockets', res.status === 200 && fs.existsSync(path.join(RESULTS, resJson.file)) && resJson.sockets.length === 2, resJson.file);

  b1.close();
  await sleep(300);
  check('a socket the client closes gets its summary at once', /SUMMARY ws#3 tab=tabB02 role=main lock=no via=127\.0\.0\.1:\d+ open [\d.]+ s, \d+ pongs, largest Pong gap [\d.]+ s \(limit 0\.9 s\): PASS \[TEST MODE \/60\]/.test(out));

  const exited = new Promise((r) => child.on('exit', r));
  child.stdin.write('stop\n');
  const code = await Promise.race([exited, sleep(5000).then(() => 'timeout')]);
  check('the server stops on "stop" with exit code 0', code === 0, 'exit ' + code);

  check('summary of the answering socket: PASS', /SUMMARY ws#1 tab=tabA01 role=main lock=yes via=127\.0\.0\.1:\d+ open [\d.]+ s, \d+ pongs, largest Pong gap [\d.]+ s \(limit 0\.9 s\): PASS/.test(out));
  check('summary of the silent socket: FAIL', /SUMMARY ws#2 tab=tabA01 role=worker lock=yes via=127\.0\.0\.1:\d+ open [\d.]+ s, 0 pongs, largest Pong gap [\d.]+ s \(limit 0\.9 s\): FAIL/.test(out));
  check('one line for tab A: FAIL, 2 POSTs, 1 hidden, 1 result', /TAB tabA01 lock=yes: main PASS \(.*\), worker FAIL \(.*\); 2 worker POSTs \(1 while hidden\); results received 1 time\(s\); Pong gaps of the long test: FAIL/.test(out));
  check('one line for tab B: PASS', /TAB tabB02 lock=no: main PASS \(.*\); 0 worker POSTs .* Pong gaps of the long test: PASS \[TEST MODE \/60\]/.test(out));

  const logText = fs.readFileSync(path.join(RESULTS, logName), 'utf8');
  const log = logText.trim().split('\n').map((l) => JSON.parse(l));
  const sums = log.filter((e) => e.ev === 'summary');
  check('the log has three socket summaries (2 PASS, 1 FAIL) with tab, role and lock', sums.length === 3 && sums.filter((s) => s.pass).length === 2 && sums.every((s) => s.tab && s.role && typeof s.lock === 'boolean'), sums.map((s) => `${s.tab}/${s.role}/${s.pass}`).join(' '));
  check('the log has two tab summaries', log.filter((e) => e.ev === 'tab-summary').length === 2);
  check('one DOOR line: the requests, the preflight, the uploads and the sockets', /DOOR 127\.0\.0\.1:\d+ \(direct\): \d+ HTTP requests \(1 preflights, 3 uploads\), 3 WebSockets; 4 of all from a page at another address/.test(out), (out.match(/DOOR .*/) || [''])[0]);
  check('the log has the preflight and the cross-origin upload', log.some((e) => e.ev === 'preflight' && e.origin === 'https://page.example' && e.path === '/upload') && log.some((e) => e.ev === 'upload' && e.cross === true && !e.tab));
  const ups = log.filter((e) => e.ev === 'upload' && e.tab);
  check('the log has both POSTs with tab, number and hidden', ups.length === 2 && ups.every((u) => u.cross === false && /^127/.test(u.host)) && ups[0].tab === 'tabA01' && ups[0].seq === 1 && ups[0].hidden === false && ups[1].hidden === true);
  check('the log has the Pongs', log.filter((e) => e.ev === 'pong').length >= 8);
  const holds = (t) => t.toUpperCase().replace(/-/g, '').includes(token);
  check('the token is in no file of this run', made.every((f) => !holds(fs.readFileSync(path.join(RESULTS, f), 'utf8'))), made.join(', '));
  check('the console shows the token once, in the banner', out.toUpperCase().replace(/-/g, '').split(token).length === 2);
}

try {
  await main();
} catch (e) {
  check('no unexpected error', false, e && e.stack ? e.stack : String(e));
}
clearTimeout(hardStop);
cleanUp();
console.log(`\n${count - failed} of ${count} checks passed.`);
process.exit(failed ? 1 : 0);
