// Reachability test server for the planned Log hub. Throwaway probe: node built-ins only.
// Run: node scripts/harness/log-hub/reach/server.mjs [port]   (default 8787, binds 127.0.0.1 only)
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULTS = path.join(HERE, 'results');
// Everything the server hands out: the page and its script. Nothing else is served.
const STATIC = {
  '/': ['reach.html', 'text/html; charset=utf-8'],
  '/target.js': ['target.js', 'text/javascript; charset=utf-8'],
  '/reach.js': ['reach.js', 'text/javascript; charset=utf-8'],
  '/extra.js': ['extra.js', 'text/javascript; charset=utf-8'],
};

const DEFAULT_PORT = 8787;
const MAX_BODY = 1024 * 1024; // /upload and /results
const MAX_FRAME = 1024 * 1024; // one WebSocket frame
const MAX_SOCKETS = 16; // two tabs of the long test use four, and a second browser four more
const MAX_REQ_PER_SEC = 60; // one count for the whole server: three browsers loading the page at once need about 30
const MAX_RESULTS = 16 * 1024 * 1024; // a long test of a week sends a few MB
const AUTH_TIMEOUT_MS = 10000;
const PING_MS = Number(process.env.REACH_PING_MS) > 0 ? Number(process.env.REACH_PING_MS) : 20000;
const PONG_GAP_LIMIT_MS = 3 * PING_MS; // 60 s with the default ping: three pings in a row unanswered
const MAX_TABS = 64;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const CORS_MAX_AGE = Number(process.env.REACH_CORS_MAX_AGE) >= 0 ? Number(process.env.REACH_CORS_MAX_AGE) : 600;
const CORS_HEADERS = 'content-type, x-reach-auto, x-reach-token, x-reach-tab, x-reach-seq, x-reach-hidden';

// The other addresses this one server answers at (live.mjs sets them): the page can test each of them as a receiver.
const ROUTES = String(process.env.REACH_ROUTES || '')
  .split(',')
  .map((v) => {
    try {
      const u = new URL(v.trim());
      return /^https?:$/.test(u.protocol) ? u.origin : null;
    } catch {
      return null;
    }
  })
  .filter(Boolean);

// ---------------------------------------------------------------- token

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32

// Luhn mod 32: catches every single wrong character and every swap of two
// neighbours except the pair 0 and Z (the two ends of the alphabet).
function checkValue(values) {
  let factor = 2;
  let sum = 0;
  for (let i = values.length - 1; i >= 0; i--) {
    let a = factor * values[i];
    factor = factor === 2 ? 1 : 2;
    a = Math.floor(a / 32) + (a % 32);
    sum += a;
  }
  return (32 - (sum % 32)) % 32;
}

function makeToken() {
  const values = [];
  for (let i = 0; i < 25; i++) values.push(crypto.randomInt(32));
  values.push(checkValue(values));
  return values.map((v) => ALPHABET[v]).join('');
}

function normalizeToken(s) {
  return String(s).toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

function checksumOk(t) {
  if (t.length !== 26) return false;
  const values = [];
  for (const c of t) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) return false;
    values.push(v);
  }
  return checkValue(values.slice(0, 25)) === values[25];
}

function groupToken(t) {
  const sizes = [5, 5, 4, 4, 4, 4];
  const out = [];
  let p = 0;
  for (const n of sizes) {
    out.push(t.slice(p, p + n));
    p += n;
  }
  return out.join('-');
}

const TOKEN = makeToken();
const TOKEN_BUF = Buffer.from(TOKEN);
// Shown on the page for the first two hours only: long enough to start every test, and a run of days does not leave
// the server open to whoever finds an address.
const SHOW_TOKEN = process.env.REACH_SHOW_TOKEN === '1';
const SHOW_MS = (Number(process.env.REACH_SHOW_TOKEN_MIN) > 0 ? Number(process.env.REACH_SHOW_TOKEN_MIN) : 120) * 60000;
const STARTED = Date.now();

function tokenValid(supplied) {
  if (typeof supplied !== 'string' || supplied.length > 200) return false;
  const n = Buffer.from(normalizeToken(supplied));
  if (n.length !== TOKEN_BUF.length) return false;
  return crypto.timingSafeEqual(n, TOKEN_BUF);
}

// Text that holds the token (any case, with or without the dashes) is never written anywhere.
function hasToken(text) {
  return text.toUpperCase().replace(/-/g, '').includes(TOKEN);
}

function tokenChecksumOk(supplied) {
  return typeof supplied === 'string' && supplied.length <= 200 && checksumOk(normalizeToken(supplied));
}

// ---------------------------------------------------------------- log

function stamp(d = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

fs.mkdirSync(RESULTS, { recursive: true });
const ignoreFile = path.join(RESULTS, '.gitignore');
if (!fs.existsSync(ignoreFile)) fs.writeFileSync(ignoreFile, '*\n!.gitignore\n');
const LOG_FILE = path.join(RESULTS, `reach-${stamp()}.jsonl`);

function log(obj, line) {
  const rec = { t: new Date().toISOString(), ...obj };
  try {
    fs.appendFileSync(LOG_FILE, JSON.stringify(rec) + '\n');
  } catch (e) {
    console.error('cannot write log:', e.message);
  }
  const time = rec.t.slice(11, 19);
  console.log(`${time}  ${line ?? obj.ev}`);
}

// ---------------------------------------------------------------- limits

const recent = [];
function allowRequest() {
  const now = Date.now();
  while (recent.length && now - recent[0] >= 1000) recent.shift();
  if (recent.length >= MAX_REQ_PER_SEC) return false;
  recent.push(now);
  return true;
}

// ---------------------------------------------------------------- tabs (what the server saw of each page)

const tabs = new Map(); // tab id -> { lock, scale, socks, posts, postsHidden, postsVisible, results }

function cleanTab(v) {
  return typeof v === 'string' && /^[A-Za-z0-9]{1,12}$/.test(v) ? v : null;
}

function tabRec(id) {
  let t = tabs.get(id);
  if (!t) {
    if (tabs.size >= MAX_TABS) return null;
    t = { lock: null, scale: null, socks: [], posts: 0, postsHidden: 0, postsVisible: 0, results: 0 };
    tabs.set(id, t);
  }
  return t;
}

// The long test's sockets of one tab, for the answers to /upload and /results.
function socketsOf(id) {
  const t = tabs.get(id);
  if (!t) return [];
  const now = Date.now();
  return t.socks.filter((c) => c.role === 'main' || c.role === 'worker').map((c) => c.info(now));
}

// ---------------------------------------------------------------- doors (the address each request came in through)

const doors = new Map(); // Host header -> counts and how it arrived
const cleanHost = (v) => (typeof v === 'string' && /^[A-Za-z0-9.:[\]-]{1,100}$/.test(v) ? v.toLowerCase() : '?');

function doorOf(req) {
  const h = req.headers;
  const host = cleanHost(Array.isArray(h.host) ? h.host[0] : h.host);
  let d = doors.get(host);
  if (!d) {
    if (doors.size >= 32) return { host, via: 'direct', http: 0, preflights: 0, uploads: 0, sockets: 0, cross: 0 };
    d = { host, via: 'direct', http: 0, preflights: 0, uploads: 0, sockets: 0, cross: 0 };
    doors.set(host, d);
  }
  if (h['cf-ray']) d.via = 'cloudflare';
  else if (h['tailscale-funnel-request']) d.via = 'tailscale funnel';
  else if (h['tailscale-user-login']) d.via = 'tailscale serve';
  else if (h['x-forwarded-for']) d.via = 'proxy';
  return d;
}

// Who asked, as the route's proxy names them: the visitor's public address tells one network from another (the lab,
// a phone on mobile data). Kept in the log on this PC and given back to the page that asked; never sent elsewhere.
const seen = new Set();
const short = (v, n = 60) => (typeof v === 'string' && v ? v.replace(/[^\x20-\x7e]/g, '?').slice(0, n) : undefined);
function who(req) {
  const h = req.headers;
  const fwd = short(Array.isArray(h['x-forwarded-for']) ? h['x-forwarded-for'][0] : h['x-forwarded-for']);
  return {
    ip: short(h['cf-connecting-ip']) ?? (fwd ? fwd.split(',')[0].trim() : undefined),
    country: short(h['cf-ipcountry'], 8),
    ray: short(h['cf-ray'], 40),
    proto: short(h['x-forwarded-proto'], 8),
    http: req.httpVersion,
  };
}
function sawClient(req, door) {
  const w = who(req);
  const ua = short(req.headers['user-agent'], 200);
  const key = door.host + '|' + w.ip + '|' + ua;
  if (seen.has(key) || seen.size >= 200) return;
  seen.add(key);
  log({ ev: 'client', host: door.host, via: door.via, ...w, ua, lang: short(req.headers['accept-language']), chUa: short(req.headers['sec-ch-ua'], 120), chPlatform: short(req.headers['sec-ch-ua-platform'], 30), chMobile: short(req.headers['sec-ch-ua-mobile'], 4) }, `CLIENT  ${w.ip ?? '?'}${w.country ? ' (' + w.country + ')' : ''} via ${door.host}: ${String(ua).slice(0, 70)}`);
}

// A request from a page at another address: true when its Origin is not the address it came in through.
function isCross(req) {
  const o = req.headers.origin;
  if (typeof o !== 'string' || !o) return false;
  try {
    return new URL(o).host.toLowerCase() !== String(req.headers.host || '').toLowerCase();
  } catch {
    return true;
  }
}

const sec = (ms) => (ms / 1000).toFixed(1);
const lockWord = (v) => (v === true ? 'yes' : v === false ? 'no' : '?');
const header = (req, name) => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

// ---------------------------------------------------------------- http

function sendJson(res, status, obj, extra = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extra,
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
    req.on('aborted', () => reject(new Error('aborted')));
  });
}

function badPath(raw) {
  let decoded;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return true;
  }
  return raw.includes('..') || decoded.includes('..') || decoded.includes('\0') || decoded.includes('\\');
}

function authHttp(req, res, what) {
  const supplied = req.headers['x-reach-token'];
  if (tokenValid(Array.isArray(supplied) ? supplied[0] : supplied)) return true;
  const csOk = tokenChecksumOk(Array.isArray(supplied) ? supplied[0] : supplied);
  log({ ev: 'auth', ok: false, via: 'http', path: what, checksumOk: csOk }, `AUTH FAIL  ${what} (token ${csOk ? 'well formed but wrong' : 'mistyped or missing'})`);
  sendJson(res, 401, { error: 'bad token', checksumOk: csOk }, { connection: 'close' });
  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    if (!allowRequest()) {
      log({ ev: 'rate-limit', path: req.url }, `RATE LIMIT  ${req.method} ${String(req.url).slice(0, 80)}`);
      return sendJson(res, 429, { error: 'too many requests' }, { 'retry-after': '1' });
    }
    const raw = req.url || '/';
    if (badPath(raw)) {
      log({ ev: 'bad-path', path: raw.slice(0, 200) }, `REJECT path ${raw.slice(0, 80)}`);
      return sendJson(res, 400, { error: 'bad path' });
    }
    const pathname = raw.split('?')[0];
    const method = req.method;
    const door = doorOf(req);
    const origin = header(req, 'origin');
    const cross = isCross(req);
    door.http++;
    if (cross) door.cross++;
    sawClient(req, door);
    res.setHeader('timing-allow-origin', '*'); // lets a page at another address read its Resource Timing for the receiver
    // CORS: a page at another address (as the Log hub's page will be) may read every answer. No cookies are used and
    // everything but the page and /ping needs the token, so any origin is let in.
    if (typeof origin === 'string' && origin.length <= 200) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'Origin');
    }
    if (method === 'OPTIONS') {
      door.preflights++;
      const pna = header(req, 'access-control-request-private-network') === 'true';
      log(
        { ev: 'preflight', path: pathname.slice(0, 80), host: door.host, origin, wants: header(req, 'access-control-request-headers'), privateNetwork: pna },
        `preflight ${pathname.slice(0, 40)} via ${door.host} from ${String(origin).slice(0, 60)}`,
      );
      res.writeHead(204, {
        'access-control-allow-methods': 'GET, POST',
        'access-control-allow-headers': CORS_HEADERS,
        'access-control-max-age': String(CORS_MAX_AGE),
        ...(pna ? { 'access-control-allow-private-network': 'true' } : {}),
        'content-length': 0,
      });
      return res.end();
    }

    if (Object.hasOwn(STATIC, pathname)) {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method' }, { allow: 'GET' });
      const [name, type] = STATIC[pathname];
      let html;
      try {
        html = fs.readFileSync(path.join(HERE, name));
      } catch {
        return sendJson(res, 500, { error: name + ' missing' });
      }
      res.writeHead(200, {
        'content-type': type,
        'content-length': html.length,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      return res.end(html);
    }
    if (pathname === '/ping') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method' }, { allow: 'GET' });
      return sendJson(res, 200, { ok: true, t: new Date().toISOString(), tMs: Date.now(), door: { host: door.host, via: door.via, cross, ...who(req) } });
    }
    // Only when started with REACH_SHOW_TOKEN=1 (live.mjs --show-token): the page fills the token in and lists a link
    // for every case. Anyone who finds an address of this server can then use it, so it is for a session only.
    if (pathname === '/hint') return sendJson(res, 200, SHOW_TOKEN && Date.now() - STARTED < SHOW_MS ? { token: groupToken(TOKEN), routes: ROUTES, forMin: Math.round((SHOW_MS - (Date.now() - STARTED)) / 60000) } : {});
    if (pathname === '/routes') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'method' }, { allow: 'GET' });
      if (!authHttp(req, res, '/routes')) return;
      return sendJson(res, 200, { ok: true, routes: ROUTES });
    }
    if (pathname === '/upload') {
      if (method !== 'POST') return sendJson(res, 405, { error: 'method' }, { allow: 'POST' });
      if (!authHttp(req, res, '/upload')) return;
      const len = Number(req.headers['content-length']);
      if (len > MAX_BODY) return sendJson(res, 413, { error: 'too large' }, { connection: 'close' });
      const t0 = Date.now();
      const body = await readBody(req, MAX_BODY);
      const rec = { ev: 'upload', bytes: body.length, ms: Date.now() - t0, host: door.host, cross };
      door.uploads++;
      const answer = { ok: true, bytes: body.length, t: new Date().toISOString(), tMs: Date.now() };
      // The long test's worker says which tab it is, the number of the POST and whether the page was hidden.
      const tab = cleanTab(header(req, 'x-reach-tab'));
      let extra = '';
      if (tab) {
        const hid = header(req, 'x-reach-hidden');
        const seq = Number(header(req, 'x-reach-seq'));
        rec.tab = tab;
        rec.seq = Number.isInteger(seq) ? seq : null;
        rec.hidden = hid === '1' ? true : hid === '0' ? false : null;
        const t = tabRec(tab);
        if (t) {
          t.posts++;
          if (rec.hidden === true) t.postsHidden++;
          else if (rec.hidden === false) t.postsVisible++;
        }
        answer.sockets = socketsOf(tab);
        extra = ` tab=${tab} #${rec.seq} page ${rec.hidden === true ? 'hidden' : rec.hidden === false ? 'visible' : '?'}`;
      }
      log(rec, `upload ${body.length} bytes${extra} via ${door.host}${cross ? ' (cross-origin)' : ''}`);
      return sendJson(res, 200, answer);
    }
    if (pathname === '/results') {
      if (method !== 'POST') return sendJson(res, 405, { error: 'method' }, { allow: 'POST' });
      if (!authHttp(req, res, '/results')) return;
      const body = await readBody(req, MAX_RESULTS);
      let parsed;
      const bodyText = body.toString('utf8');
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        return sendJson(res, 400, { error: 'not JSON' });
      }
      if (hasToken(bodyText)) return sendJson(res, 400, { error: 'the results contain the token: not saved' });
      // What a page sends on its own during a long test replaces that tab's last one: a week makes hundreds.
      const auto = header(req, 'x-reach-auto') === '1' && cleanTab(parsed && parsed.tab);
      let name = auto ? `auto-${auto}.json` : `page-${stamp()}.json`;
      let n = 1;
      let file = path.join(RESULTS, name);
      while (!auto && fs.existsSync(file)) {
        n++;
        name = `page-${stamp()}-${n}.json`;
        file = path.join(RESULTS, name);
      }
      fs.writeFileSync(file, JSON.stringify(parsed, null, 2));
      const tab = cleanTab(parsed && parsed.tab);
      const t = tab ? tabRec(tab) : null;
      if (t && !auto) t.results++;
      if (auto) log({ ev: 'results-auto', file: name, bytes: body.length, tab });
      else log({ ev: 'results', file: name, bytes: body.length, tab }, `results saved: ${name} (${body.length} bytes)${tab ? ' tab=' + tab : ''}`);
      return sendJson(res, 200, { ok: true, file: name, bytes: body.length, sockets: tab ? socketsOf(tab) : [] });
    }
    if (pathname === '/ws') {
      return sendJson(res, 426, { error: 'WebSocket upgrade required' });
    }
    log({ ev: 'not-found', path: pathname.slice(0, 200) }, `404 ${method} ${pathname.slice(0, 80)}`);
    return sendJson(res, 404, { error: 'not found' });
  } catch (e) {
    if (!res.headersSent) sendJson(res, e.status || 500, { error: e.status === 413 ? 'too large' : 'error' }, { connection: 'close' });
    else res.destroy();
    log({ ev: 'http-error', error: String(e && e.message) }, `http error: ${e && e.message}`);
  }
});

// ---------------------------------------------------------------- websocket (RFC 6455, small)

const open = new Set();
let nextId = 0;

class Conn {
  constructor(socket, req) {
    this.id = ++nextId;
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.authed = false;
    this.role = null;
    this.dead = false; // stop reading after we started closing
    this.sentClose = false;
    this.closeInfo = null;
    this.openedAt = Date.now();
    this.acks = 0;
    this.bytes = 0;
    this.pongs = 0;
    this.pings = 0;
    this.tab = null; // the page's random id, from the auth message
    this.lock = null; // whether that page asked for a Web Lock
    this.scale = null; // the page's test mode divisor, null in a real run
    this.lastPongAt = this.openedAt; // the first gap runs from the open
    this.maxGap = 0; // largest time between two Pongs so far
    this.closedAt = null;
    this.summarised = false;
    this.door = doorOf(req);
    this.cross = isCross(req);
    this.door.sockets++;
    if (this.cross) this.door.cross++;
    open.add(this);
    socket.setNoDelay(true);
    socket.on('data', (d) => this.onData(d));
    socket.on('error', (e) => {
      log({ ev: 'error', id: this.id, role: this.role, error: e.message, code: e.code }, `ws#${this.id} error: ${e.message}`);
    });
    socket.on('close', () => this.onClose());
    this.authTimer = setTimeout(() => {
      if (!this.authed) {
        log({ ev: 'auth', ok: false, via: 'ws', id: this.id, why: 'timeout' }, `AUTH FAIL  ws#${this.id} no token within ${AUTH_TIMEOUT_MS / 1000} s`);
        this.sendClose(4401, 'auth timeout');
      }
    }, AUTH_TIMEOUT_MS);
    this.pingTimer = setInterval(() => this.ping(), PING_MS);
    const h = req.headers;
    log(
      {
        ev: 'connect',
        id: this.id,
        remote: socket.remoteAddress,
        origin: h.origin,
        ua: h['user-agent'],
        host: this.door.host,
        via: this.door.via,
        cross: this.cross,
        cfRay: h['cf-ray'],
        ...who(req),
        ext: short(h['sec-websocket-extensions'], 80),
        open: open.size,
      },
      `ws#${this.id} connected via ${this.door.host}${this.cross ? ' (cross-origin)' : ''} (${open.size} open) ua=${String(h['user-agent'] || '').slice(0, 60)}`,
    );
    const header = h['x-reach-token'];
    if (header !== undefined) this.checkAuth(Array.isArray(header) ? header[0] : header, null, 'header');
  }

  frame(op, payload) {
    if (this.socket.destroyed || !this.socket.writable) return;
    const len = payload.length;
    let head;
    if (len < 126) head = Buffer.from([0x80 | op, len]);
    else if (len < 65536) {
      head = Buffer.alloc(4);
      head[0] = 0x80 | op;
      head[1] = 126;
      head.writeUInt16BE(len, 2);
    } else {
      head = Buffer.alloc(10);
      head[0] = 0x80 | op;
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(len), 2);
    }
    this.socket.write(Buffer.concat([head, payload]));
  }

  text(obj) {
    this.frame(1, Buffer.from(JSON.stringify(obj)));
  }

  ping() {
    const p = Buffer.alloc(8);
    p.writeBigUInt64BE(BigInt(Date.now()), 0);
    this.pings++;
    // Said once when a socket stops answering and once when it answers again: a connection the visitor's side has
    // lost can look open here for many minutes (seen through Cloudflare, 2026-12-14).
    const quiet = Date.now() - this.lastPongAt;
    if (!this.silent && quiet > 2 * PING_MS + 2000) {
      this.silent = true;
      log({ ev: 'silent', id: this.id, role: this.role, tab: this.tab, lastPong: new Date(this.lastPongAt).toISOString(), quietMs: quiet }, `SILENT  ws#${this.id} (${this.role ?? '?'}) no Pong for ${sec(quiet)} s, still open here`);
    }
    this.frame(9, p);
  }

  sendClose(code, reason) {
    if (this.sentClose || this.socket.destroyed) return;
    this.sentClose = true;
    this.dead = true;
    if (!this.closeInfo) this.closeInfo = { code, reason, by: 'server' };
    const r = Buffer.from(reason || '');
    const p = Buffer.alloc(2 + Math.min(r.length, 120));
    p.writeUInt16BE(code, 0);
    r.copy(p, 2, 0, Math.min(r.length, 120));
    this.frame(8, p);
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 2000).unref();
  }

  fail(code, reason) {
    log({ ev: 'protocol-error', id: this.id, role: this.role, code, reason }, `ws#${this.id} protocol problem: ${reason} (close ${code})`);
    this.sendClose(code, reason);
  }

  onData(d) {
    if (this.dead) return;
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    this.parse();
  }

  parse() {
    for (;;) {
      if (this.dead) return;
      const b = this.buf;
      if (b.length < 2) return;
      const fin = !!(b[0] & 0x80);
      const rsv = b[0] & 0x70;
      const op = b[0] & 0x0f;
      const masked = !!(b[1] & 0x80);
      let len = b[1] & 0x7f;
      let off = 2;
      if (rsv) return this.fail(1002, 'reserved bits set');
      if (!masked) return this.fail(1002, 'client frame not masked');
      if (len === 126) {
        if (b.length < 4) return;
        len = b.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (b.length < 10) return;
        const big = b.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME)) return this.fail(1009, 'frame too large');
        len = Number(big);
        off = 10;
      }
      if (len > MAX_FRAME) return this.fail(1009, 'frame too large');
      if (![0, 1, 2, 8, 9, 10].includes(op)) return this.fail(1002, 'unknown opcode');
      if (op >= 8 && (len > 125 || !fin)) return this.fail(1002, 'bad control frame');
      if (op === 0 || (op <= 2 && !fin)) return this.fail(1003, 'fragmentation not supported');
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4);
      const payload = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      this.buf = b.subarray(off + 4 + len);
      this.onFrame(op, payload);
    }
  }

  // Largest Pong gap, counting the time since the last Pong while the socket is open.
  info(now = Date.now()) {
    const end = this.closedAt ?? now;
    const gap = Math.max(this.maxGap, end - this.lastPongAt);
    return {
      id: this.id,
      role: this.role,
      lock: this.lock,
      open: this.closedAt === null,
      openMs: end - this.openedAt,
      pongs: this.pongs,
      maxPongGapMs: gap,
      limitMs: PONG_GAP_LIMIT_MS,
      pass: gap <= PONG_GAP_LIMIT_MS,
    };
  }

  describe(s) {
    return `open ${sec(s.openMs)} s, ${s.pongs} pongs, largest Pong gap ${sec(s.maxPongGapMs)} s`;
  }

  // One line per socket: when it closes, and for every open socket when the server stops.
  summarise(why) {
    if (this.summarised || !this.authed) return;
    this.summarised = true;
    const s = this.info();
    log(
      { ev: 'summary', why, tab: this.tab, test: this.scale, host: this.door.host, cross: this.cross, ...s },
      `SUMMARY ws#${this.id} tab=${this.tab ?? '?'} role=${this.role ?? '?'} lock=${lockWord(this.lock)} via=${this.door.host}${this.cross ? ' cross-origin' : ''} ${this.describe(s)} (limit ${sec(PONG_GAP_LIMIT_MS)} s): ${s.pass ? 'PASS' : 'FAIL'}${this.scale ? ` [TEST MODE /${this.scale}]` : ''}`,
    );
  }

  checkAuth(supplied, role, via, more = {}) {
    if (tokenValid(supplied)) {
      this.authed = true;
      this.role = role;
      this.tab = cleanTab(more.tab);
      this.lock = typeof more.lock === 'boolean' ? more.lock : null;
      this.scale = Number.isInteger(more.scale) && more.scale > 1 ? more.scale : null;
      clearTimeout(this.authTimer);
      const t = this.tab ? tabRec(this.tab) : null;
      if (t) {
        if (t.socks.length < 16) t.socks.push(this);
        if (this.lock !== null) t.lock = this.lock;
        if (this.scale) t.scale = this.scale;
      }
      log(
        { ev: 'auth', ok: true, via, id: this.id, role, tab: this.tab, lock: this.lock, test: this.scale },
        `ws#${this.id} auth ok (${via}, role ${role ?? '?'}, tab ${this.tab ?? '?'}, lock ${lockWord(this.lock)}${this.scale ? `, TEST MODE /${this.scale}` : ''})`,
      );
      this.text({ auth: 'ok', id: this.id, t: Date.now(), pingMs: PING_MS });
      return true;
    }
    const csOk = tokenChecksumOk(supplied);
    log({ ev: 'auth', ok: false, via, id: this.id, role, checksumOk: csOk }, `AUTH FAIL  ws#${this.id} (token ${csOk ? 'well formed but wrong' : 'mistyped or missing'})`);
    this.text({ auth: 'fail', checksumOk: csOk });
    this.sendClose(4401, 'bad token');
    return false;
  }

  onFrame(op, payload) {
    if (op === 8) {
      const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
      const reason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
      if (!this.closeInfo) this.closeInfo = { code, reason, by: 'client' };
      log({ ev: 'close-frame', id: this.id, role: this.role, code, reason }, `ws#${this.id} close frame from client: ${code} "${reason}"`);
      if (!this.sentClose) {
        this.sentClose = true;
        this.dead = true;
        this.frame(8, payload.length >= 2 ? payload.subarray(0, 2) : Buffer.alloc(0));
        this.socket.end();
        setTimeout(() => this.socket.destroy(), 2000).unref();
      }
      return;
    }
    if (op === 9) return this.frame(10, payload);
    if (op === 10) {
      this.pongs++;
      const at = Date.now();
      if (at - this.lastPongAt > this.maxGap) this.maxGap = at - this.lastPongAt;
      if (this.silent) {
        this.silent = false;
        log({ ev: 'answering', id: this.id, role: this.role, tab: this.tab, quietMs: at - this.lastPongAt }, `ANSWERS AGAIN  ws#${this.id} (${this.role ?? '?'}) after ${sec(at - this.lastPongAt)} s`);
      }
      this.lastPongAt = at;
      let delay = null;
      if (payload.length === 8) delay = Date.now() - Number(payload.readBigUInt64BE(0));
      log({ ev: 'pong', id: this.id, role: this.role, delayMs: delay, n: this.pongs, openMs: Date.now() - this.openedAt }, `ws#${this.id} (${this.role ?? '?'}) pong ${delay} ms, open ${Math.round((Date.now() - this.openedAt) / 1000)} s`);
      return;
    }
    if (op === 1) {
      const s = payload.toString('utf8');
      if (!this.authed) {
        let tok = s;
        let role = null;
        let more = {};
        if (s.trimStart().startsWith('{')) {
          try {
            const j = JSON.parse(s);
            tok = j.token;
            role = typeof j.role === 'string' ? j.role.replace(/[^A-Za-z0-9-]/g, '').slice(0, 20) : null;
            more = { tab: j.tab, lock: j.lock, scale: j.scale };
          } catch {
            tok = '';
          }
        }
        this.checkAuth(tok, role, 'message', more);
        return;
      }
      let parsed = null;
      try {
        parsed = JSON.parse(s);
      } catch {
        /* keep text */
      }
      const rec = { ev: 'text', id: this.id, role: this.role, bytes: payload.length, openMs: Date.now() - this.openedAt };
      if (hasToken(s)) rec.preview = '(not logged: it holds the token)';
      else if (parsed && s.length < 4096) rec.msg = parsed;
      else rec.preview = s.slice(0, 200);
      log(rec, `ws#${this.id} (${this.role ?? '?'}) text ${payload.length} bytes${parsed && parsed.type ? ' type=' + parsed.type : ''}`);
      return;
    }
    if (op === 2) {
      if (!this.authed) return this.fail(1008, 'token required first');
      this.acks++;
      this.bytes += payload.length;
      this.text({ ack: this.acks, bytes: payload.length, t: Date.now() });
      if (this.acks === 1 || this.acks % 10 === 0) {
        log({ ev: 'acks', id: this.id, role: this.role, n: this.acks, totalBytes: this.bytes }, `ws#${this.id} acked ${this.acks} binary frames, ${this.bytes} bytes`);
      }
    }
  }

  onClose() {
    clearTimeout(this.authTimer);
    clearInterval(this.pingTimer);
    open.delete(this);
    this.closedAt = Date.now();
    this.buf = Buffer.alloc(0);
    const ci = this.closeInfo || { code: 1006, reason: '', by: 'connection dropped' };
    const openMs = this.closedAt - this.openedAt;
    log(
      { ev: 'close', id: this.id, role: this.role, code: ci.code, reason: ci.reason, by: ci.by, openMs, acks: this.acks, bytes: this.bytes, pingsSent: this.pings, pongs: this.pongs, authed: this.authed },
      `ws#${this.id} (${this.role ?? '?'}) CLOSED code ${ci.code} "${ci.reason}" by ${ci.by}, open ${(openMs / 1000).toFixed(1)} s, ${this.acks} acks, ${this.pongs}/${this.pings} pongs`,
    );
    this.summarise('close');
  }
}

server.on('upgrade', (req, socket) => {
  socket.on('error', () => {});
  const refuse = (status, text, ev) => {
    log({ ev: 'upgrade-refused', status, why: ev }, `upgrade refused: ${ev}`);
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };
  if (!allowRequest()) return refuse(429, 'Too Many Requests', 'rate limit');
  const raw = req.url || '/';
  if (badPath(raw)) return refuse(400, 'Bad Request', 'bad path');
  if (raw.split('?')[0] !== '/ws') return refuse(404, 'Not Found', 'path ' + raw.slice(0, 60));
  const key = req.headers['sec-websocket-key'];
  if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key || req.headers['sec-websocket-version'] !== '13') {
    return refuse(400, 'Bad Request', 'not a WebSocket handshake');
  }
  if (open.size >= MAX_SOCKETS) return refuse(503, 'Service Unavailable', `already ${MAX_SOCKETS} sockets open`);
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  new Conn(socket, req);
});

// ---------------------------------------------------------------- start and stop

const arg = process.argv[2];
const PORT = arg === undefined ? DEFAULT_PORT : Number(arg);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`Not a valid port: ${arg}`);
  process.exit(1);
}

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Pick another one: node scripts/harness/log-hub/reach/server.mjs <port>`);
  } else {
    console.error('Server error:', e.message);
  }
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  const rel = path.relative(process.cwd(), RESULTS) || RESULTS;
  console.log('');
  console.log('==============================================================');
  console.log(' Log hub reach test server');
  console.log('==============================================================');
  console.log(` Local address : http://127.0.0.1:${PORT}/`);
  console.log(` Test token    : ${groupToken(TOKEN)}`);
  if (SHOW_TOKEN) console.log(`                 ** SHOWN ON THE PAGE for ${SHOW_MS / 60000} minutes (--show-token): anyone with an address can use this server until then **`);
  console.log('                 (type it at the lab with or without the dashes;');
  console.log('                  copy it to your phone now)');
  console.log('');
  if (process.env.REACH_LIVE === '1') {
    console.log(' Started by live.mjs, which runs the tunnels and lists the addresses.');
  } else {
    console.log(' Next, in a SECOND terminal, start the tunnel:');
    console.log(`   "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe" tunnel --url http://localhost:${PORT}`);
    console.log(' and copy the https://....trycloudflare.com address it prints.');
    console.log(' (Or let live.mjs start the server and every route in one go: see GUIDE.md.)');
  }
  console.log('');
  console.log(` Results go to : ${rel}`);
  console.log(` Log file      : ${path.basename(LOG_FILE)}`);
  console.log(' Stop with Ctrl+C.');
  console.log('==============================================================');
  console.log('');
  log({ ev: 'start', port: PORT, routes: ROUTES, corsMaxAge: CORS_MAX_AGE, pingMs: PING_MS, pongGapLimitMs: PONG_GAP_LIMIT_MS, node: process.version }, `server started on 127.0.0.1:${PORT}`);
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping...');
  for (const c of open) c.summarise('stop');
  // One line per tab: what the server saw of it.
  const now = Date.now();
  for (const [id, t] of tabs) {
    const socks = t.socks.map((c) => ({ ...c.info(now), role: c.role, host: c.door.host, cross: c.cross }));
    const long = socks.filter((s) => s.role === 'main' || s.role === 'worker');
    const pass = long.length > 0 && long.every((s) => s.pass);
    const parts = socks.map((s) => `${s.role ?? '?'} ${s.pass ? 'PASS' : 'FAIL'} (${t.socks[0].describe(s)})`);
    log(
      { ev: 'tab-summary', tab: id, lock: t.lock, test: t.scale, sockets: socks, posts: t.posts, postsHidden: t.postsHidden, postsVisible: t.postsVisible, results: t.results, pongGapsPass: long.length ? pass : null },
      `TAB ${id} lock=${lockWord(t.lock)}: ${parts.join(', ') || 'no sockets'}; ${t.posts} worker POSTs (${t.postsHidden} while hidden); results received ${t.results} time(s); Pong gaps of the long test: ${long.length ? (pass ? 'PASS' : 'FAIL') : 'no long test seen'}${t.scale ? ` [TEST MODE /${t.scale}]` : ''}`,
    );
  }
  // One line per address the server was reached through.
  for (const d of doors.values()) {
    log({ ev: 'door-summary', ...d }, `DOOR ${d.host} (${d.via}): ${d.http} HTTP requests (${d.preflights} preflights, ${d.uploads} uploads), ${d.sockets} WebSockets; ${d.cross} of all from a page at another address`);
  }
  for (const c of open) c.sendClose(1001, 'server shutting down');
  log({ ev: 'stop' }, 'server stopped');
  server.close();
  server.closeAllConnections?.();
  setTimeout(() => {
    console.log(`Results are in: ${RESULTS}`);
    console.log(`Log: ${LOG_FILE}`);
    process.exit(0);
  }, 400);
}
// Test hook: a child process on Windows cannot be sent Ctrl+C, so the checks write "stop" to stdin.
if (process.env.REACH_STDIN_STOP === '1') {
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    if (String(d).includes('stop')) stop();
  });
  process.stdin.on('end', stop); // the program that started the server is gone
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
