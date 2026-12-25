// Checks of server.mjs without a browser: node scripts/harness/log-hub/reach/test.mjs
// Zero dependencies. Starts the server on the first free port of 8790-8799 with a 300 ms ping, talks to it with a
// minimal WebSocket client (one socket answers Pings, one stays silent), stops it and reads its summary. Then a second
// server for the kit's own guards (N1): a stranger's flood and silent sockets beside an authenticated tab, the Host
// and Origin lists, CORS on refusals, the disk cap of results/, strangers' addresses cut short, and the token in no
// answer and no file. Exits non-zero when a check fails. Deletes the files it made in results/.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
const before = new Set(fs.existsSync(RESULTS) ? fs.readdirSync(RESULTS) : []);
const received = []; // every answer's status line, headers and body, and every byte the sockets got: scanned for the token
const tokens = [];
const OLD_STRANGERS = 'strangers-20250101-000000.jsonl'; // older than 30 days: the server deletes it at the start
const OLD_LOG = 'reach-20250101-000000.jsonl'; // older than 30 days: the server cuts the visitors' addresses in it
const TOKEN_FILE = path.join(os.tmpdir(), `reach-test-token-${process.pid}.txt`);

// Every fetch answer is kept for the scan.
const realFetch = globalThis.fetch;
globalThis.fetch = async (...a) => {
  const r = await realFetch(...a);
  const body = await r.clone().text();
  received.push(`${r.status} ${[...r.headers].map((h) => h.join(': ')).join('\n')}\n${body}`);
  return r;
};

function check(name, ok, detail = '') {
  count++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

function cleanUp() {
  for (const s of sockets) s.destroy();
  if (child && child.exitCode === null) child.kill();
  fs.rmSync(TOKEN_FILE, { force: true });
  fs.rmSync(path.join(RESULTS, OLD_STRANGERS), { force: true });
  fs.rmSync(path.join(RESULTS, OLD_LOG), { force: true });
  // Every file this run made in results/ (logs, strangers' logs, path counts, results files).
  if (fs.existsSync(RESULTS)) for (const f of fs.readdirSync(RESULTS)) if (!before.has(f) && !made.includes(f)) made.push(f);
  for (const f of made) {
    try {
      fs.unlinkSync(path.join(RESULTS, f));
    } catch {
      /* already gone */
    }
  }
}

const hardStop = setTimeout(() => {
  console.log('FAIL  time limit of 180 s reached');
  cleanUp();
  process.exit(1);
}, 180000);

// ---------------------------------------------------------------- server as a child

const ENV1 = { REACH_ROUTES: 'https://one.example/x, not a url, ftp://no.example, http://localhost:1234' };

function startOn(port, env) {
  return new Promise((resolve) => {
    out = '';
    const c = spawn(process.execPath, [path.join(HERE, 'server.mjs'), String(port)], {
      env: { ...process.env, REACH_TOKEN_FILE: '', REACH_SHOW_TOKEN: '', REACH_PING_MS: String(PING_MS), REACH_STDIN_STOP: '1', ...env },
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

async function startServer(env = ENV1) {
  for (let port = 8790; port <= 8799; port++) {
    const c = await startOn(port, env);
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

// Opens /ws and sends the auth message (none when auth is null). answer: whether Pings get a Pong. opt.headers: more
// request headers (Host, Origin, cf-connecting-ip). opt.status: resolve with the refusal's status line instead of failing.
function wsOpen(port, auth, answer, opt = {}) {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1');
    sockets.push(s);
    const me = { s, texts: [], pings: 0, closed: null, status: null, send: (t) => s.write(frame(1, Buffer.from(t))), bin: (b) => s.write(frame(2, b)), close: () => s.write(frame(8, Buffer.from([0x03, 0xe8]))) };
    let buf = Buffer.alloc(0);
    let shaken = false;
    const timer = setTimeout(() => reject(new Error('no WebSocket handshake within 5 s')), 5000);
    s.on('error', (e) => (shaken ? null : reject(e)));
    s.on('close', () => {
      if (me.closed === null) me.closed = 'dropped';
    });
    s.on('connect', () => {
      const h = { Host: `127.0.0.1:${port}`, ...(opt.headers || {}) };
      s.write(`GET /ws HTTP/1.1\r\n${Object.entries(h).map(([k, v]) => `${k}: ${v}\r\n`).join('')}Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    s.on('data', (d) => {
      received.push(d.toString('latin1'));
      buf = Buffer.concat([buf, d]);
      if (!shaken) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buf.subarray(0, end).toString();
        me.status = head.split('\r\n')[0];
        me.head = head;
        const ok = head.startsWith('HTTP/1.1 101');
        buf = buf.subarray(end + 4);
        shaken = true;
        clearTimeout(timer);
        if (!ok) return opt.status ? resolve(me) : reject(new Error('handshake refused: ' + me.status));
        if (auth && opt.authDelay) setTimeout(() => me.send(JSON.stringify(auth)), opt.authDelay);
        else if (auth) me.send(JSON.stringify(auth));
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
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.writeFileSync(path.join(RESULTS, OLD_STRANGERS), '{"ev":"old"}\n');
  const oldLines = [
    { t: '2025-01-01T00:00:00.000Z', ev: 'start', port: 1 },
    { t: '2025-01-01T00:00:01.000Z', ev: 'client', host: 'a.example', ip: '192.0.2.55', ua: 'Scanner/1.0', lang: 'en' },
    { t: '2025-01-01T00:00:02.000Z', ev: 'connect', id: 1, remote: '127.0.0.1', ip: '2001:db8:aaaa:bbbb::9', ua: 'Browser/2.0', host: 'a.example' },
    { t: '2025-01-01T00:00:03.000Z', ev: 'client', authed: true, ip: '198.51.100.20', ua: 'Owner/1.0' },
  ];
  fs.writeFileSync(path.join(RESULTS, OLD_LOG), oldLines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  const started = await startServer();
  check('server starts on a port of 8790-8799', !!started, started ? 'port ' + started.port : out.trim().split('\n').pop());
  if (!started) return;
  child = started.c;
  const port = started.port;
  const base = `http://127.0.0.1:${port}`;
  const grouped = (/Test token\s+: (\S+)/.exec(out) || [])[1] || '';
  const token = grouped.replace(/-/g, '');
  tokens.push(token);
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
    check('GET /hint is not served (the token never goes over the network)', (await fetch(base + '/hint')).status === 404);
    check('a strangers\' log older than 30 days is deleted at the start', !fs.existsSync(path.join(RESULTS, OLD_STRANGERS)) && /deleted 1 strangers' log/.test(out));
    const cut = fs.readFileSync(path.join(RESULTS, OLD_LOG), 'utf8');
    check('in a log older than 30 days, visitors without the token keep only a cut address', cut.includes('192.0.2.0/24') && cut.includes('2001:db8:aaaa::/48') && !cut.includes('192.0.2.55') && !cut.includes('bbbb') && !cut.includes('Scanner') && !cut.includes('Browser') && cut.includes('Owner/1.0') && cut.includes('"ev":"start"'), cut.replace(/\n/g, ' | '));
  }
  check('GET /target.js serves the receiver script', (await (await fetch(base + '/target.js')).text()).includes('reachTarget'));

  // A page at another address: the preflight, and answers the page may read (also the refusals).
  const other = 'https://yotasage.github.io';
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
  const strangers1 = fs.readFileSync(path.join(RESULTS, logName.replace(/^reach-/, 'strangers-')), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  check('the preflight is in the strangers\' log (no token), the cross-origin upload in the main log', strangers1.some((e) => e.ev === 'preflight' && e.origin === 'https://yotasage.github.io' && e.path === '/upload') && !log.some((e) => e.ev === 'preflight') && log.some((e) => e.ev === 'upload' && e.cross === true && !e.tab));
  const ups = log.filter((e) => e.ev === 'upload' && e.tab);
  check('the log has both POSTs with tab, number and hidden', ups.length === 2 && ups.every((u) => u.cross === false && /^127/.test(u.host)) && ups[0].tab === 'tabA01' && ups[0].seq === 1 && ups[0].hidden === false && ups[1].hidden === true);
  check('the log has the Pongs', log.filter((e) => e.ev === 'pong').length >= 8);
  const holds = (t) => t.toUpperCase().replace(/-/g, '').includes(token);
  check('the token is in no file of this run', made.every((f) => !holds(fs.readFileSync(path.join(RESULTS, f), 'utf8'))), made.join(', '));
  check('the console shows the token once, in the banner', out.toUpperCase().replace(/-/g, '').split(token).length === 2);
}


// ---------------------------------------------------------------- N1: the kit's own guards

// A plain HTTP request with any headers (fetch cannot set Host), kept for the scan.
const agent = new http.Agent({ keepAlive: true, maxSockets: 32 });
function rq(port, method, p, headers = {}, body) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers, agent }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        received.push(`${res.statusCode} ${JSON.stringify(res.headers)}\n${text}`);
        resolve({ status: res.statusCode, headers: res.headers, text });
      });
      res.on('error', () => resolve({ status: 0, headers: {}, text: '' }));
    });
    r.on('error', (e) => resolve({ status: 0, headers: {}, text: '', error: e.code }));
    if (body !== undefined) r.write(body);
    r.end();
  });
}

const fileCount = () => fs.readdirSync(RESULTS).filter((f) => fs.statSync(path.join(RESULTS, f)).isFile()).length;

async function n1() {
  console.log('\n-- N1: the kit\'s own guards');
  const n0 = fileCount();
  // Cap of results/: what is there now, the log, the strangers' log and two results files.
  const cap = n0 + 4;
  let bytes0 = 0;
  for (const f of fs.readdirSync(RESULTS)) bytes0 += fs.statSync(path.join(RESULTS, f)).size;
  const LINES = 250; // the strangers' log's lines a minute for this server
  const started = await startServer({ REACH_ROUTES: 'https://one.example,https://stub-pc.tail0.ts.net', REACH_TOKEN_FILE: TOKEN_FILE, REACH_RESULTS_MAX_FILES: String(cap), REACH_RESULTS_MAX_BYTES: String(bytes0 + 4e6), REACH_BODY_TIMEOUT_MS: '600', REACH_STRANGER_LINES_PER_MIN: String(LINES) });
  check('a second server starts, its token written to a file and not printed', !!started && fs.existsSync(TOKEN_FILE) && /Test token\s+: written to/.test(out));
  if (!started) return;
  child = started.c;
  const port = started.port;
  const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim().replace(/-/g, '');
  tokens.push(token);
  check('the console does not show the token of the file', !out.toUpperCase().replace(/-/g, '').includes(token));
  const SITE = 'https://yotasage.github.io';
  const S = '203.0.113.7'; // the stranger
  const O = '198.51.100.20'; // the owner's tab, at another network
  const T = { 'x-reach-token': token };

  // Host and Origin lists, CORS on refusals.
  const badHost = await rq(port, 'GET', '/ping', { host: 'evil.example' });
  check('a wrong Host gets 421', badHost.status === 421, String(badHost.status));
  check('the names of the server are let in: a route, reachtest.yotasage.com, localhost', (await rq(port, 'GET', '/ping', { host: 'one.example' })).status === 200 && (await rq(port, 'GET', '/ping', { host: 'reachtest.yotasage.com' })).status === 200 && (await rq(port, 'GET', '/ping', { host: `localhost:${port}` })).status === 200);
  const badOrigin = await rq(port, 'POST', '/upload', { origin: 'https://evil.example', ...T }, 'x');
  check('a foreign Origin is refused (403, no CORS header), even with the token', badOrigin.status === 403 && badOrigin.headers['access-control-allow-origin'] === undefined, String(badOrigin.status));
  const nullOrigin = await rq(port, 'GET', '/ping', { origin: 'null' });
  check('Origin "null" is refused', nullOrigin.status === 403);
  const okOrigins = await Promise.all([SITE, 'http://localhost:3000', 'https://one.example', 'https://reachtest.yotasage.com', `http://localhost:${port}`].map((o) => rq(port, 'GET', '/ping', { origin: o })));
  check('the allowed Origins get 200 with their CORS header', okOrigins.every((r, i) => r.status === 200 && r.headers['access-control-allow-origin'] === [SITE, 'http://localhost:3000', 'https://one.example', 'https://reachtest.yotasage.com', `http://localhost:${port}`][i]));
  const nf = await rq(port, 'GET', '/wp-login.php', { origin: SITE });
  const na = await rq(port, 'POST', '/upload', { origin: SITE }, 'x');
  check('a 404 and a 401 carry the CORS header', nf.status === 404 && na.status === 401 && nf.headers['access-control-allow-origin'] === SITE && na.headers['access-control-allow-origin'] === SITE);
  const wsHost = await wsOpen(port, null, false, { status: true, headers: { Host: 'evil.example' } });
  const wsOrigin = await wsOpen(port, null, false, { status: true, headers: { Origin: 'https://evil.example' } });
  check('a WebSocket upgrade with a wrong Host gets 421, with a foreign Origin 403', /^HTTP\/1\.1 421/.test(wsHost.status) && /^HTTP\/1\.1 403/.test(wsOrigin.status), `${wsHost.status} / ${wsOrigin.status}`);
  const smuggle = await wsOpen(port, null, false, { status: true, headers: { 'Content-Length': '0' } });
  check('an upgrade that says it has a body is refused', /^HTTP\/1\.1 400/.test(smuggle.status), smuggle.status);
  check('GET /hint is not served', (await rq(port, 'GET', '/hint')).status === 404);
  await rq(port, 'GET', '/ping', { 'cf-connecting-ip': '2001:db8:1234:5678::1' });

  await review(port, token, SITE, T);

  // The flood: a stranger at 200 requests a second and 16 silent sockets, all from one sender, while the owner's tab
  // (another sender) opens its socket, sends binary frames and POSTs. Then one POST with the token from the stranger's
  // own sender: the token's count is apart from the strangers'.
  const strangerSocks = [];
  for (let i = 0; i < 16; i++) strangerSocks.push(wsOpen(port, null, false, { status: true, headers: { 'cf-connecting-ip': S, Origin: SITE } }));
  const flood = { sent: 0, codes: {}, cors429: 0 };
  const pend = [];
  const t0 = Date.now();
  const timer = setInterval(() => {
    // Catch up to 200 a second (a Windows timer fires every 15.6 ms at best, often later).
    const due = Math.floor(((Date.now() - t0) * 200) / 1000) - flood.sent;
    for (let i = 0; i < due; i++) {
      flood.sent++;
      pend.push(
        rq(port, 'GET', i % 2 ? '/wp-login.php' : '/.env', { 'cf-connecting-ip': S, origin: SITE }).then((r) => {
          flood.codes[r.status] = (flood.codes[r.status] || 0) + 1;
          if (r.status === 429 && r.headers['access-control-allow-origin'] === SITE) flood.cors429++;
        }),
      );
    }
  }, 20);
  const ss = await Promise.all(strangerSocks);
  await sleep(100);
  const owner = await wsOpen(port, { token, role: 'main', tab: 'tabC03', lock: true }, true, { headers: { 'cf-connecting-ip': O, Origin: SITE } });
  await sleep(100);
  const ownerOk = owner.texts.some((t) => t.includes('"auth":"ok"'));
  for (let i = 0; i < 10; i++) owner.bin(crypto.randomBytes(512));
  const posts = [];
  for (let i = 1; i <= 10; i++) {
    posts.push((await rq(port, 'POST', '/upload', { ...T, origin: SITE, 'cf-connecting-ip': O, 'x-reach-tab': 'tabC03', 'x-reach-seq': String(i), 'x-reach-hidden': '1' }, crypto.randomBytes(1024))).status);
    await sleep(150);
  }
  const sameSender = await rq(port, 'POST', '/upload', { ...T, 'cf-connecting-ip': S }, 'abc');
  const ownPing = await rq(port, 'GET', '/ping', { 'cf-connecting-ip': O, origin: SITE });
  while (Date.now() - t0 < 2600) await sleep(50);
  clearInterval(timer);
  await Promise.all(pend);
  const floodMs = Date.now() - t0;
  await sleep(2300); // the stranger's sockets have 2 s to send the token
  const acks = owner.texts.filter((t) => t.startsWith('{"ack"')).length;
  const got101 = ss.filter((w) => /^HTTP\/1\.1 101/.test(w.status)).length;
  const closes = ss.map((w) => w.closed);
  console.log(`      stranger: ${flood.sent} requests in ${floodMs} ms (${Math.round((flood.sent * 1000) / floodMs)}/s): ${JSON.stringify(flood.codes)}; sockets: ${got101} of 16 upgraded, closes ${JSON.stringify(closes)}`);
  check('the stranger flooded at about 200 requests a second and was rate-limited', flood.sent / (floodMs / 1000) >= 150 && (flood.codes[429] || 0) > flood.sent / 2 && (flood.codes[404] || 0) > 0, JSON.stringify(flood.codes));
  check('a 429 carries the CORS header', flood.cors429 > 0, flood.cors429 + ' with it');
  check('the owner\'s socket opened and authenticated during the flood', ownerOk);
  check('the owner\'s socket got an ack for every binary frame', acks === 10, acks + ' acks');
  check('the owner\'s POSTs all answered 200 during the flood', posts.every((c) => c === 200), posts.join(','));
  check('a POST with the token from the stranger\'s own sender still answered 200', sameSender.status === 200, String(sameSender.status));
  check('the owner\'s /ping without the token (another sender) answered 200', ownPing.status === 200, String(ownPing.status));
  check('the stranger\'s 16 silent sockets were all upgraded, then all closed: 8 evicted, 8 at 2 s', got101 === 16 && closes.filter((c) => c === 4429).length === 8 && closes.filter((c) => c === 4401).length === 8, JSON.stringify(closes));
  check('the owner\'s socket is still open after the stranger\'s were closed', owner.closed === null && !owner.s.destroyed);

  // The disk cap: results files until results/ is full, then 507 before the body is read.
  const codes = [];
  for (let i = 0; i < 6 && !codes.includes(507); i++) {
    const r = await rq(port, 'POST', '/results', { ...T, origin: SITE, 'content-type': 'application/json' }, JSON.stringify({ tab: 'tabC03', n: i }));
    codes.push(r.status);
    if (r.status === 507) check('/results over the file cap is refused cleanly (507, JSON, CORS header)', JSON.parse(r.text).error === 'results folder full' && r.headers['access-control-allow-origin'] === SITE, r.text);
  }
  check('/results saved files until the cap, then refused', codes[0] === 200 && codes[codes.length - 1] === 507 && fileCount() <= cap, `${codes.join(',')}; ${fileCount()} files, cap ${cap}`);
  const bigLen = await rq(port, 'POST', '/upload', { ...T, origin: SITE, 'content-length': String(2 * 1024 * 1024) }, Buffer.alloc(16));
  check('a body that says it is over 1 MiB is refused before it is read (413, CORS)', bigLen.status === 413 && bigLen.headers['access-control-allow-origin'] === SITE, String(bigLen.status));

  // Twice the strangers' lines of a minute at once, from as many senders: whatever minute they fall in, one fills up.
  await Promise.all(Array.from({ length: 2 * LINES + 2 }, (_, i) => rq(port, 'GET', '/burst', { 'cf-connecting-ip': `10.7.${i >> 8}.${i & 255}` })));
  const exited = new Promise((r) => child.on('exit', r));
  child.stdin.write('stop\n');
  check('the second server stops', (await Promise.race([exited, sleep(5000).then(() => 'timeout')])) === 0);
  agent.destroy();

  const logName = (/Log file\s+: (\S+)/.exec(out) || [])[1];
  const mainLog = fs.readFileSync(path.join(RESULTS, logName), 'utf8');
  const strangersName = logName.replace(/^reach-/, 'strangers-');
  const strangersLog = fs.existsSync(path.join(RESULTS, strangersName)) ? fs.readFileSync(path.join(RESULTS, strangersName), 'utf8') : '';
  check('strangers\' addresses are cut to /24 and /48 in their own log', strangersLog.includes('203.0.113.0/24') && strangersLog.includes('2001:db8:1234::/48') && !strangersLog.includes(S) && !strangersLog.includes('5678'));
  // The stranger's address is in the main log only on the line of its one request with the token (no longer a stranger).
  const withS = mainLog.trim().split('\n').filter((l) => l.includes('203.0.113'));
  check('the main log has no stranger\'s address, and the owner\'s in full', withS.length === 1 && JSON.parse(withS[0]).ev === 'client' && JSON.parse(withS[0]).authed === true && mainLog.includes(O), withS.join(' | ').slice(0, 300));
  const perMin = {};
  for (const l of strangersLog.trim().split('\n')) {
    const e = JSON.parse(l);
    if (e.ev !== 'strangers-dropped') perMin[e.t.slice(0, 16)] = (perMin[e.t.slice(0, 16)] || 0) + 1;
  }
  const notWritten = Number((/(\d+) lines about strangers not written/.exec(out) || [])[1]);
  check(`the strangers' log is capped (${LINES} lines a minute here)`, Object.values(perMin).every((n) => n <= LINES) && (notWritten === 0 || Object.values(perMin).some((n) => n === LINES)) && notWritten > 0, JSON.stringify(perMin) + ', not written ' + notWritten);
  const pathsName = logName.replace(/^reach-(.*)\.jsonl$/, 'paths-$1.json');
  const paths = fs.existsSync(path.join(RESULTS, pathsName)) ? JSON.parse(fs.readFileSync(path.join(RESULTS, pathsName), 'utf8')).paths : {};
  check('the paths strangers asked for are counted', (paths['GET /wp-login.php'] || 0) + (paths['GET /.env'] || 0) === flood.sent - (flood.codes[0] || 0) + 1 && paths['WS /ws'] >= 16 && paths['GET /hint'] === 1, JSON.stringify(paths).slice(0, 200));
  check('a STRANGERS line at the stop', /STRANGERS \(no token\): \d+ requests from \d+ network\(s\)/.test(out), (out.match(/STRANGERS .*/) || [''])[0]);
}

// A request whose body is written slowly or not at all: resolves with the answer (or the error, when none came).
function rqRaw(port, p, headers, write) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: p, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        received.push(`${res.statusCode} ${JSON.stringify(res.headers)}\n${text}`);
        resolve({ status: res.statusCode, headers: res.headers, text });
      });
    });
    r.on('error', (e) => setTimeout(() => resolve({ status: 0, headers: {}, text: '', error: e.code }), 50));
    write(r);
  });
}

// N1 review round (review-N1-gemini.md): one check per finding fixed, before the flood fills the strangers' log.
async function review(port, token, SITE, T) {
  console.log('-- N1 review round');
  const g = await import(pathToFileURL(path.join(HERE, 'guards.mjs')).href);
  // #2: the sender.
  const fake = (headers, peer = '127.0.0.1') => ({ headers, socket: { remoteAddress: peer } });
  const cases = [
    [{ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, '2.2.2.2', 'the rightmost x-forwarded-for'],
    [{ 'cf-connecting-ip': '9.9.9.9', 'tailscale-funnel-request': '?1', 'x-forwarded-for': '7.7.7.7, 3.3.3.3' }, '3.3.3.3', 'cf-connecting-ip ignored on a Funnel request'],
    [{ host: 'stub-pc.tail0.ts.net', 'cf-connecting-ip': '9.9.9.9', 'x-forwarded-for': '3.3.3.4' }, '3.3.3.4', 'cf-connecting-ip ignored on a *.ts.net Host'],
    [{ 'cf-connecting-ip': '999.999.999.999' }, '127.0.0.1', 'a non-address is not believed'],
    [{ 'cf-connecting-ip': ':::' }, '127.0.0.1', '":::" is not believed'],
    [{ 'cf-connecting-ip': '2001:DB8::1' }, '2001:db8::1', 'IPv6 in lower case'],
    [{ 'cf-connecting-ip': '9.9.9.9' }, '9.9.9.9', "Cloudflare's header from this PC"],
    [{ 'cf-connecting-ip': '9.9.9.9' }, '192.0.2.1', 'nothing believed from another peer', '192.0.2.1'],
  ];
  const bad = cases.filter(([h, want, , peer]) => g.senderOf(fake(h, peer)) !== want).map((c) => c[2]);
  check('senderOf: rightmost x-forwarded-for, cf-connecting-ip ignored on Funnel, net.isIP, lower case', bad.length === 0, bad.join('; '));
  const viaHttp = await rq(port, 'GET', '/ping', { host: 'stub-pc.tail0.ts.net', 'cf-connecting-ip': '9.9.9.9', 'cf-ray': 'forged', 'tailscale-funnel-request': '?1', 'x-forwarded-for': '6.6.6.6, 3.3.3.5' });
  const door = JSON.parse(viaHttp.text).door;
  check('/ping through Funnel: the sender is the rightmost x-forwarded-for, the door is Funnel despite a CF-Ray', door.ip === '3.3.3.5' && door.via === 'tailscale funnel' && door.ray === undefined, JSON.stringify(door));
  check('cutIp lower-cases ::FFFF:', g.cutIp('::FFFF:198.51.100.7') === '198.51.100.0/24');
  const allow = g.makeLimiter(3);
  const filled = ['a', 'b', 'c'].every((k) => allow(k, 'open', 5));
  check('a full map of one kind refuses new senders of that kind only', filled && !allow('d', 'open', 5) && allow('d', 'auth', 5) && allow('a', 'open', 5));

  // #1: a socket without the token can send neither Pings nor Pongs nor a large frame, and nothing reaches the main log.
  const logName = (/Log file\s+: (\S+)/.exec(out) || [])[1];
  const mainSize = () => fs.statSync(path.join(RESULTS, logName)).size;
  const m0 = mainSize();
  const pong = await wsOpen(port, null, false, { status: true, headers: { 'cf-connecting-ip': '10.3.3.3' } });
  pong.s.write(Buffer.concat(Array.from({ length: 2000 }, () => frame(10, Buffer.alloc(0)))));
  const ping = await wsOpen(port, null, false, { status: true, headers: { 'cf-connecting-ip': '10.3.3.4' } });
  ping.s.write(frame(9, Buffer.from('x')));
  const big = await wsOpen(port, null, false, { status: true, headers: { 'cf-connecting-ip': '10.3.3.5' } });
  big.s.write(frame(1, Buffer.alloc(8000, 0x61)));
  // #1b: preflights with 8 kB of asked-for headers, from 60 senders.
  await Promise.all(Array.from({ length: 60 }, (_, i) => rq(port, 'OPTIONS', '/upload', { origin: SITE, 'cf-connecting-ip': `10.4.0.${i + 1}`, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-'.repeat(4000) })));
  await sleep(300);
  check('a Pong flood, a Ping and an 8 kB frame before the token are refused (1008, 1008, 1009)', pong.closed === 1008 && ping.closed === 1008 && big.closed === 1009, `${pong.closed} ${ping.closed} ${big.closed}`);
  check('none of it, nor 60 preflights with 8 kB headers, wrote to the main log', mainSize() === m0, `${mainSize() - m0} bytes`);

  // #6: a socket with a wrong token leaves the waiting pool at once and its timer with it (one AUTH FAIL line).
  const fails0 = (out.match(/AUTH FAIL {2}ws#/g) || []).length;
  const wrong = await wsOpen(port, { token: 'A'.repeat(26), role: 'main', tab: 'tabW04' }, false, { headers: { 'cf-connecting-ip': '10.5.5.5' } });
  await sleep(2400);
  const fails = (out.match(/AUTH FAIL {2}ws#/g) || []).length - fails0;
  check('a wrong token closes the socket (4401) with one AUTH FAIL line, no second one at 2 s', wrong.closed === 4401 && fails === 1, `close ${wrong.closed}, ${fails} lines`);

  // #3: two senders fill the waiting pool, an owner opens its socket and sends its token 300 ms later (a lab's round
  // trip), while both senders open eight more each. The owner's socket must survive.
  const open8 = (ip) => Array.from({ length: 8 }, () => wsOpen(port, null, false, { status: true, headers: { 'cf-connecting-ip': ip } }));
  const first = await Promise.all([...open8('10.6.0.1'), ...open8('10.6.0.2')]);
  const owner = await wsOpen(port, { token, role: 'main', tab: 'tabR05' }, true, { authDelay: 300, headers: { 'cf-connecting-ip': '10.6.0.9', origin: SITE } });
  const second = await Promise.all([...open8('10.6.0.1'), ...open8('10.6.0.2')]);
  await sleep(500);
  const all = [...first, ...second];
  check("two senders churning the waiting pool do not evict an owner's socket before its token", all.every((w) => /^HTTP\/1\.1 101/.test(w.status)) && owner.texts.some((t) => t.includes('"auth":"ok"')) && owner.closed === null, `owner closed ${owner.closed}; ${all.filter((w) => w.closed === 4429).length} of theirs evicted`);
  owner.close();
  await sleep(2100); // the churned sockets leave the waiting pool (2 s to authenticate) before the next checks

  // #5: refusals while the body is read still answer, with CORS.
  const slow = await rqRaw(port, '/upload', { ...T, origin: SITE, 'content-length': '1000' }, (r) => r.write(Buffer.alloc(10)));
  check('a body slower than the time limit gets 408 with CORS (not a reset)', slow.status === 408 && slow.headers['access-control-allow-origin'] === SITE, `${slow.status} ${slow.error || ''}`);
  const stream = await rqRaw(port, '/upload', { ...T, origin: SITE, 'transfer-encoding': 'chunked' }, (r) => {
    let n = 0;
    const more = () => {
      if (n++ >= 24 || r.destroyed) return r.end();
      r.write(Buffer.alloc(64 * 1024), () => setImmediate(more));
    };
    more();
  });
  check('a chunked body over 1 MiB gets 413 with CORS while it is read (not a reset)', stream.status === 413 && stream.headers['access-control-allow-origin'] === SITE, `${stream.status} ${stream.error || ''}`);
  const huge = await rqRaw(port, '/results', { ...T, origin: SITE, 'content-type': 'application/json', 'content-length': String(17 * 1024 * 1024) }, (r) => r.write('{'));
  check('/results that says it is over 16 MiB gets 413 before it is read', huge.status === 413 && huge.headers['access-control-allow-origin'] === SITE, String(huge.status));
  const full = await rqRaw(port, '/results', { ...T, origin: SITE, 'content-type': 'application/json', 'content-length': String(5e6) }, (r) => r.write('{'));
  check('/results that would pass the byte cap gets 507 before it is read', full.status === 507 && JSON.parse(full.text || '{}').maxBytes > 0, `${full.status} ${full.text.slice(0, 80)}`);

  // #8/#9: the token in other spellings, and JSON-escaped, is never saved.
  const spelled = g.groupToken(token).toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
  const esc = '\\u' + token.charCodeAt(0).toString(16).padStart(4, '0') + token.slice(1);
  const r1 = await rq(port, 'POST', '/results', { ...T, 'content-type': 'application/json' }, JSON.stringify({ tab: 'tabR05', note: spelled }));
  const r2 = await rq(port, 'POST', '/results', { ...T, 'content-type': 'application/json' }, `{"tab":"tabR05","note":"${esc}"}`);
  check('results holding the token in lower case with spaces, o for 0 and l for 1, or JSON-escaped, are refused', r1.status === 400 && r2.status === 400, `${r1.status} ${r2.status}`);
}

// #4: live.mjs and Tailscale Funnel, with a stand-in for tailscale.exe and a folder of its own (no real Funnel).
async function funnelChecks() {
  console.log('\n-- live.mjs and Funnel (a stand-in for Tailscale)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reach-live-'));
  const stub = path.join(dir, 'tailscale-stub.mjs');
  const state = path.join(dir, 'ts.json');
  fs.writeFileSync(
    stub,
    [
      "import fs from 'node:fs';",
      'const f = process.env.REACH_TS_STUB;',
      "const st = JSON.parse(fs.readFileSync(f, 'utf8'));",
      "const a = process.argv.slice(2).join(' ');",
      'st.calls.push(a);',
      'const save = () => fs.writeFileSync(f, JSON.stringify(st));',
      "if (a === 'funnel status') {",
      "  if (st.mode === 'fail') { save(); console.error('daemon busy'); process.exit(1); }",
      "  console.log(st.on ? '# Funnel on:\\n#     - https://stub-pc.tail0.ts.net\\n\\nhttps://stub-pc.tail0.ts.net (Funnel on)\\n|-- / proxy http://127.0.0.1:' + st.port : 'No serve config');",
      "} else if (/--https=443 off$/.test(a)) { if (st.mode !== 'stuck') st.on = false; }",
      'save();',
      '',
    ].join('\n'),
  );
  const PORT = 8789;
  const live = (args, ts) =>
    new Promise((resolve) => {
      fs.writeFileSync(state, JSON.stringify({ port: PORT, calls: [], ...ts }));
      let text = '';
      const c = spawn(process.execPath, [path.join(HERE, 'live.mjs'), ...args], { env: { ...process.env, REACH_TAILSCALE: stub, REACH_TS_STUB: state, REACH_RESULTS_DIR: dir, REACH_FUNNEL_RETRY_MS: '50' }, stdio: ['ignore', 'pipe', 'pipe'] });
      c.stdout.on('data', (d) => (text += d));
      c.stderr.on('data', (d) => (text += d));
      const t = setTimeout(() => c.kill(), 30000);
      c.on('exit', (code) => {
        clearTimeout(t);
        resolve({ code, text, ts: JSON.parse(fs.readFileSync(state, 'utf8')) });
      });
    });
  try {
    let r = await live(['stop', String(PORT)], { on: true, mode: 'ok' });
    check('live.mjs stop with no live.json still finds Funnel on for the port, switches it off, exits 0', r.code === 0 && r.ts.on === false && /no live\.json/.test(r.text), r.text.trim().split('\n').pop());
    r = await live(['stop', String(PORT)], { on: true, mode: 'stuck' });
    check('Funnel that stays on: three tries, a loud warning, exit non-zero', r.code !== 0 && /STILL ON FOR PORT 8789/.test(r.text) && r.ts.calls.filter((c) => c === 'funnel --https=443 off').length === 3, `exit ${r.code}`);
    r = await live(['stop', String(PORT)], { on: false, mode: 'fail' });
    check('a status that cannot be read counts as maybe on: tries, warns, exits non-zero', r.code !== 0 && /MAY STILL BE ON/.test(r.text) && r.ts.calls.includes('funnel --https=443 off'), `exit ${r.code}`);
    r = await live(['stop', String(PORT)], { on: false, mode: 'ok' });
    check('Funnel confirmed off: nothing switched, exit 0', r.code === 0 && !r.ts.calls.some((c) => c.includes('off')), r.ts.calls.join(', '));
    fs.writeFileSync(path.join(dir, 'live.json'), JSON.stringify({ pid: 999999, serverPid: null, tunnelPid: null, funnel: true, port: PORT }));
    const t0 = Date.now();
    r = await live(['stop'], { on: true, mode: 'ok' });
    check("a dead session's live.json: no wait, Funnel of its port switched off, live.json removed, exit 0", r.code === 0 && r.ts.on === false && !fs.existsSync(path.join(dir, 'live.json')) && Date.now() - t0 < 10000, `${Date.now() - t0} ms, exit ${r.code}`);
    r = await live([String(PORT), '--no-quick'], { on: false, mode: 'fail' });
    check("a session does not start while Funnel's state cannot be read", r.code !== 0 && !/server started on/.test(r.text) && !fs.existsSync(path.join(dir, 'live.json')), `exit ${r.code}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function scanForTokens() {
  const holds = (t) => {
    const n = t.toUpperCase().replace(/[\s-]+/g, '');
    return tokens.some((k) => n.includes(k));
  };
  const answers = received.filter(holds).length;
  check(`the token is in none of the ${received.length} answers and socket reads (headers and bodies)`, tokens.length === 2 && answers === 0, answers + ' hold it');
  const files = fs.readdirSync(RESULTS).filter((f) => !before.has(f));
  const leaking = files.filter((f) => holds(fs.readFileSync(path.join(RESULTS, f), 'utf8')));
  check(`the token is in none of the ${files.length} files the servers wrote (logs, strangers' logs, path counts, results)`, leaking.length === 0 && files.some((f) => f.startsWith('strangers-')) && files.some((f) => f.startsWith('paths-')), leaking.join(', ') || files.join(', '));
}

try {
  await main();
  if (child && child.exitCode === null) child.kill();
  await n1();
  scanForTokens();
  await funnelChecks();
} catch (e) {
  check('no unexpected error', false, e && e.stack ? e.stack : String(e));
}
clearTimeout(hardStop);
cleanUp();
console.log(`\n${count - failed} of ${count} checks passed.`);
process.exit(failed ? 1 : 0);
