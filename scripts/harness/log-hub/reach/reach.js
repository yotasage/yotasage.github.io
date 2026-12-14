(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var T = window.reachTarget; // target.js: the receiver's address, this page's own or another one
var ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
// Test hook (README.md): "?test=N" divides the long test's times by N, so the checks need no 20 real minutes.
var Q = /[?&]test=(\d+)/.exec(location.search);
var SCALE = Q ? Math.min(Math.max(parseInt(Q[1], 10), 1), 1200) : 1;
var T_TEST = 1200000 / SCALE, T_HID = 900000 / SCALE, POST_MS = Math.max(1000, 60000 / SCALE), WORKER_GAP_MS = 5000;
// A short random name for this tab: it names the tab's Web Lock and tells the server's log the tabs apart.
var TAB = (function () {
  var a = crypto.getRandomValues(new Uint8Array(6)), s = '';
  for (var i = 0; i < 6; i++) s += ALPHA.charAt(a[i] & 31).toLowerCase();
  return s;
})();
var R = {
  kit: 'log-hub-reach', version: 3, tab: TAB, startedAt: new Date().toISOString(),
  testMode: SCALE > 1 ? { scale: SCALE, testMs: T_TEST, hiddenMs: T_HID, postMs: POST_MS } : null,
  page: { href: location.href, protocol: location.protocol, host: location.host },
  browser: null, tests: {}, features: {}, long: null, events: []
};
var tokenMem = '';
var L = null;            // long test data (plain, serialisable)
var wsMain = null, worker = null, mainTimer = null, uiTimer = null, lockRelease = null;
var busy = false;

// ---------- helpers
function errText(e) { return e && (e.name || 'Error') + ': ' + (e.message || String(e)); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function f1(x) { return (Math.round(x * 10) / 10).toFixed(1); }
function stats(a) {
  if (!a.length) return null;
  var s = a.slice().sort(function (x, y) { return x - y; });
  var m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return { n: s.length, min: s[0], median: m, max: s[s.length - 1] };
}
function fmtStats(s, unit) { return s ? 'min ' + f1(s.min) + ' / median ' + f1(s.median) + ' / max ' + f1(s.max) + ' ' + unit : 'no samples'; }
function fmtDur(ms) {
  var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  s = s % 60;
  return (h ? h + ' h ' : '') + (h || m ? m + ' min ' : '') + s + ' s';
}
function say(msg) {
  var el = $('log');
  el.textContent += new Date().toISOString().slice(11, 19) + '  ' + msg + '\n';
  el.scrollTop = el.scrollHeight;
}
function note(type, detail) {
  var e = { t: new Date().toISOString(), type: type };
  if (detail !== undefined) e.detail = detail;
  if (L) e.sinceLongStartMs = Date.now() - L.startedMs;
  R.events.push(e);
  if (R.events.length > 500) R.events.shift();
  renderEvents();
  return e;
}
function renderEvents() {
  var out = R.events.slice(-60).map(function (e) {
    var d = e.detail === undefined ? '' : ' ' + (typeof e.detail === 'string' ? e.detail : JSON.stringify(e.detail));
    return e.t.slice(11, 19) + '  ' + e.type + d;
  });
  $('events').textContent = out.length ? out.join('\n') : '(none yet)';
}

// ---------- token (Crockford base32 + Luhn mod 32 check character)
function normTok(s) { return String(s).toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
function tokOk(t) {
  if (t.length !== 26) return false;
  var factor = 1, sum = 0;
  for (var i = 25; i >= 0; i--) {
    var v = ALPHA.indexOf(t.charAt(i));
    if (v < 0) return false;
    var a = factor * v;
    factor = factor === 2 ? 1 : 2;
    sum += Math.floor(a / 32) + (a % 32);
  }
  return sum % 32 === 0;
}
function tokState(msg, cls) { var el = $('tokstate'); el.textContent = msg; el.className = cls || 'muted'; }
function takeToken() {
  var v = $('tok').value;
  if (v.trim()) {
    var n = normTok(v);
    $('tok').value = '';
    if (!tokOk(n)) {
      tokenMem = '';
      tokState('That token looks mistyped (it has ' + n.length + ' characters after cleaning, and its check character does not match). Type it again.', 'bad');
      return null;
    }
    tokenMem = n;
    tokState('Token accepted and remembered in this page only.', 'good');
  }
  if (!tokenMem) { tokState('Enter the token first.', 'bad'); return null; }
  return tokenMem;
}

// ---------- result rows
var rowEls = {};
function setRow(id, label, state, detail) {
  var r = rowEls[id];
  if (!r) {
    var tr = document.createElement('tr');
    var a = document.createElement('td'), b = document.createElement('td'), c = document.createElement('td');
    b.className = 'st';
    tr.appendChild(a); tr.appendChild(b); tr.appendChild(c);
    $('rows').insertBefore(tr, id.indexOf('f-') === 0 && rowEls.http ? rowEls.http.tr : null);
    r =rowEls[id] = { tr: tr, a: a, b: b, c: c };
  }
  r.a.textContent = label;
  r.b.textContent = { wait: 'waiting', run: 'running', ok: 'OK', fail: 'FAIL', warn: 'note' }[state] || state;
  r.tr.className = state;
  r.c.textContent = detail || '';
}
function initRows(keepBrowser) {
  if (!keepBrowser) setRow('browser', 'Browser', 'wait');
  setRow('http', 'HTTP: 10 pings', 'wait');
  setRow('post', 'POST: 20 x 64 KiB', 'wait');
  setRow('ws', 'WebSocket: 50 x 64 KiB', 'wait');
}

// ---------- browser tests
function wsUrl() { return T.wsUrl(); }

async function feature(id, label, fn) {
  setRow('f-' + id, label, 'run');
  var rec;
  try {
    var d = await fn();
    rec = { ok: true, detail: d === undefined ? '' : String(d) };
  } catch (e) {
    rec = { ok: false, error: errText(e) };
  }
  R.features[id] = rec;
  setRow('f-' + id, label, rec.ok ? 'ok' : 'fail', rec.ok ? 'yes ' + rec.detail : 'no: ' + rec.error);
}

async function browserTests() {
  setRow('browser', 'Browser', 'run');
  var b = {
    userAgent: navigator.userAgent, platform: navigator.platform, language: navigator.language,
    hardwareConcurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory,
    onLine: navigator.onLine, isSecureContext: window.isSecureContext, crossOriginIsolated: window.crossOriginIsolated,
    screen: screen.width + 'x' + screen.height, dpr: window.devicePixelRatio, userAgentData: null, httpVersion: null
  };
  try {
    var nav = performance.getEntriesByType('navigation')[0];
    if (nav) b.httpVersion = nav.nextHopProtocol || '(not reported)';
  } catch (e) {}
  if (navigator.userAgentData) {
    b.userAgentData = { brands: navigator.userAgentData.brands, mobile: navigator.userAgentData.mobile, platform: navigator.userAgentData.platform };
    try { b.userAgentData.high = await navigator.userAgentData.getHighEntropyValues(['platformVersion', 'fullVersionList']); } catch (e) {}
  }
  R.browser = b;
  var brands = b.userAgentData ? b.userAgentData.brands.map(function (x) { return x.brand + ' ' + x.version; }).join(', ') + ' on ' + b.userAgentData.platform : '(no userAgentData)';
  setRow('browser', 'Browser', 'ok', b.userAgent + '\n' + brands + '\nsecure context: ' + b.isSecureContext + (b.isSecureContext ? '' : ' (Web Crypto and OPFS will fail without it)') + '\nonline: ' + b.onLine + ', page protocol: ' + b.httpVersion);

  await feature('x25519', 'Web Crypto X25519', async function () {
    var a = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
    var c = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits({ name: 'X25519', public: c.publicKey }, a.privateKey, 256);
    return 'key agreement gave ' + bits.byteLength + ' bytes';
  });
  await feature('aesgcm', 'Web Crypto AES-GCM', async function () {
    var k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, new Uint8Array(32));
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, ct);
    return 'round trip ' + pt.byteLength + ' bytes';
  });
  await feature('hkdf', 'Web Crypto HKDF', async function () {
    var k = await crypto.subtle.importKey('raw', crypto.getRandomValues(new Uint8Array(16)), 'HKDF', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(16), info: new Uint8Array(4) }, k, 256);
    return 'derived ' + bits.byteLength + ' bytes';
  });
  await feature('bc', 'BroadcastChannel', async function () {
    var c = new BroadcastChannel('reach-test'); c.close(); return '';
  });
  await feature('locks', 'navigator.locks', async function () {
    return await navigator.locks.request('reach-test', function () { return 'lock taken'; });
  });
  await feature('opfs', 'OPFS (navigator.storage.getDirectory)', async function () {
    var d = await navigator.storage.getDirectory();
    var fh = await d.getFileHandle('reach-test.tmp', { create: true });
    var extra = typeof fh.createWritable === 'function' ? 'createWritable present' : 'no createWritable';
    var sync = typeof fh.createSyncAccessHandle === 'function' ? ', createSyncAccessHandle present' : '';
    await d.removeEntry('reach-test.tmp');
    return extra + sync;
  });
  await feature('estimate', 'storage.estimate()', async function () {
    var e = await navigator.storage.estimate();
    return 'quota ' + Math.round((e.quota || 0) / 1048576) + ' MiB, used ' + Math.round((e.usage || 0) / 1048576) + ' MiB';
  });
  await feature('persisted', 'storage.persisted()', async function () {
    return 'persisted = ' + (await navigator.storage.persisted());
  });
  await feature('notification', 'Notification', async function () {
    if (typeof Notification === 'undefined') throw new Error('Notification is not defined');
    return 'permission = ' + Notification.permission;
  });
  await feature('webtransport', 'WebTransport present', async function () {
    if (typeof WebTransport === 'undefined') throw new Error('WebTransport is not defined');
    return '';
  });
  await feature('rtc', 'RTCPeerConnection present', async function () {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('RTCPeerConnection is not defined');
    return '';
  });
  await feature('blobworker', 'Worker from a blob: URL', function () {
    return new Promise(function (resolve, reject) {
      var url, w;
      try {
        url = URL.createObjectURL(new Blob(['postMessage("pong")'], { type: 'text/javascript' }));
        w = new Worker(url);
      } catch (e) { return reject(e); }
      var timer = setTimeout(function () { w.terminate(); URL.revokeObjectURL(url); reject(new Error('no answer within 4 s (blocked?)')); }, 4000);
      w.onmessage = function () { clearTimeout(timer); w.terminate(); URL.revokeObjectURL(url); resolve('worker answered'); };
      w.onerror = function (ev) { clearTimeout(timer); reject(new Error(ev.message || 'worker error')); };
    });
  });
  R.tests.browser = { done: true };
}

// ---------- HTTP tests
async function httpTest() {
  setRow('http', 'HTTP: 10 pings', 'run');
  var lat = [], errors = [], last = null;
  for (var i = 0; i < 10; i++) {
    var t0 = performance.now();
    try {
      var r = await fetch(T.url('/ping?i=' + i), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      last = await r.json();
      lat.push(performance.now() - t0);
    } catch (e) { errors.push(errText(e)); }
    await sleep(100);
  }
  var s = stats(lat);
  R.tests.http = { ok: lat.length === 10, stats: s, errors: errors, latenciesMs: lat, lastServerTime: last && last.t, door: last && last.door };
  setRow('http', 'HTTP: 10 pings', errors.length ? (lat.length ? 'warn' : 'fail') : 'ok', fmtStats(s, 'ms') + (errors.length ? '\n' + errors.length + ' errors: ' + errors.slice(0, 3).join('; ') : ''));
}

async function postTest(token) {
  setRow('post', 'POST: 20 x 64 KiB', 'run');
  var times = [], errors = [], statuses = {}, bytes = 0, t00 = performance.now();
  var body = new Uint8Array(65536);
  for (var i = 0; i < 20; i++) {
    crypto.getRandomValues(body);
    var t0 = performance.now();
    try {
      var r = await fetch(T.url('/upload'), { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-reach-token': token }, body: body, cache: 'no-store' });
      statuses[r.status] = (statuses[r.status] || 0) + 1;
      if (r.status === 401) { errors.push('401: server refused the token'); break; }
      if (r.status === 429) { errors.push('429 (rate limit), waiting'); await sleep(1100); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var j = await r.json();
      if (j.bytes !== body.length) throw new Error('server saw ' + j.bytes + ' bytes');
      times.push(performance.now() - t0);
      bytes += body.length;
    } catch (e) { errors.push(errText(e)); }
    await sleep(100);
  }
  var total = (performance.now() - t00) / 1000;
  var s = stats(times);
  var sumT = times.reduce(function (a, b) { return a + b; }, 0) / 1000;
  var mbps = sumT > 0 ? bytes * 8 / sumT / 1e6 : 0;
  R.tests.post = { ok: times.length === 20 && !errors.length, stats: s, errors: errors, statuses: statuses, bytes: bytes, throughputMbitPerS: mbps, wallSeconds: total, timesMs: times };
  setRow('post', 'POST: 20 x 64 KiB', R.tests.post.ok ? 'ok' : (times.length ? 'warn' : 'fail'),
    times.length + ' of 20 done. ' + fmtStats(s, 'ms') + '\nthroughput (time in requests only) ' + f1(mbps) + ' Mbit/s' + (errors.length ? '\nerrors: ' + errors.slice(0, 4).join('; ') : ''));
}

// ---------- WebSocket test (page, ack driven)
function wsTest(token) {
  setRow('ws', 'WebSocket: 50 x 64 KiB', 'run');
  return new Promise(function (resolve) {
    var out = { ok: false, frames: 0, rttMs: [], error: null, url: wsUrl() };
    var total = 50, ws, done = false, sentAt = 0, tStart = 0, tBegin = performance.now(), guard;
    var payload = new Uint8Array(65536);
    crypto.getRandomValues(payload);
    function finish(err) {
      if (done) return;
      done = true; clearTimeout(guard);
      if (err) out.error = err;
      out.ok = !err && out.rttMs.length === total;
      var s = stats(out.rttMs);
      out.stats = s;
      if (tStart && out.rttMs.length) {
        out.throughputMbitPerS = out.rttMs.length * 65536 * 8 / ((performance.now() - tStart) / 1000) / 1e6;
      }
      try { ws.close(1000, 'test done'); } catch (e) {}
      R.tests.ws = out;
      setRow('ws', 'WebSocket: 50 x 64 KiB', out.ok ? 'ok' : (out.rttMs.length ? 'warn' : 'fail'),
        out.rttMs.length + ' of ' + total + ' acked. ' + (s ? 'round trip ' + fmtStats(s, 'ms') : '') +
        (out.connectMs !== undefined ? '\nconnect ' + f1(out.connectMs) + ' ms' : '') +
        (out.throughputMbitPerS ? ', throughput ' + f1(out.throughputMbitPerS) + ' Mbit/s' : '') +
        (out.error ? '\nerror: ' + out.error : '') + (out.close ? '\nclosed: code ' + out.close.code + (out.close.reason ? ' "' + out.close.reason + '"' : '') : ''));
      resolve(out);
    }
    function next() { sentAt = performance.now(); if (!tStart) tStart = sentAt; ws.send(payload); }
    try { ws = new WebSocket(out.url); } catch (e) { out.error = errText(e); return finish(out.error); }
    ws.binaryType = 'arraybuffer';
    guard = setTimeout(function () { finish('timeout after 30 s'); }, 30000);
    ws.onopen = function () { out.connectMs = performance.now() - tBegin; ws.send(JSON.stringify({ token: token, role: 'test', tab: TAB })); };
    ws.onmessage = function (ev) {
      if (typeof ev.data !== 'string') return;
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.auth === 'ok') { out.authMs = performance.now() - tBegin; next(); }
      else if (m.auth === 'fail') finish('server refused the token' + (m.checksumOk === false ? ' (it also looks mistyped)' : ''));
      else if (m.ack !== undefined) {
        out.rttMs.push(performance.now() - sentAt);
        if (out.rttMs.length >= total) finish(null); else next();
      }
    };
    ws.onerror = function () { out.sawErrorEvent = true; };
    ws.onclose = function (ev) {
      out.close = { code: ev.code, reason: ev.reason, wasClean: ev.wasClean };
      if (!done) finish('closed before the test finished: code ' + ev.code + (ev.code === 1006 ? ' (connection failed or dropped; browsers give no more detail)' : ''));
    };
  });
}

// ---------- pass or fail (pure functions: the same code judges a live test and the checks' made-up states)
// Hidden time between startMs and endMs, summed from the noted visibility changes.
function hiddenMsOf(life, startMs, startHidden, endMs) {
  var total = 0, since = startHidden ? startMs : null;
  for (var i = 0; i < life.length; i++) {
    var e = life[i];
    if (e.type !== 'visibility' || e.ms > endMs) continue;
    if (e.detail === 'hidden') { if (since === null) since = Math.max(e.ms, startMs); }
    else if (since !== null) { total += Math.max(e.ms, startMs) - since; since = null; }
  }
  if (since !== null) total += endMs - since;
  return total;
}
function judge(S) {
  var enough = S.upMs >= S.needMs && S.hiddenMs >= S.needHiddenMs, items = [];
  var prog = 'test ' + fmtDur(S.upMs) + ' of ' + fmtDur(S.needMs) + ', hidden ' + fmtDur(S.hiddenMs) + ' of ' + fmtDur(S.needHiddenMs);
  function add(id, verdict, detail) { items.push({ id: id, verdict: verdict, detail: detail }); }
  function timed(id, failText, okText) { add(id, failText ? 'FAIL' : enough ? 'PASS' : 'not yet', failText || okText + (enough ? '' : ' (so far: ' + prog + ')')); }

  var bad = [], opening = false;
  [['page', S.mainState], ['worker', S.workerState]].forEach(function (p) {
    if (p[1] === 'open') return;
    if (p[1] === 'connecting' && S.upMs < 15000) { opening = true; return; }
    bad.push(p[0] + ' socket: ' + (p[1] === 'connecting' ? 'did not open within 15 s' : p[1]));
  });
  if (opening && !bad.length) add('sockets', 'not yet', 'connecting');
  else timed('sockets', bad.join('; '), 'both open');

  var pg = S.pong;
  if (!pg || !pg.sockets || !pg.sockets.length) add('pong', 'not yet', 'no numbers from the server yet: see the server\'s summary');
  else {
    var roles = {}, over = false, fresh = S.pongAgeMs <= Math.max(3 * S.postMs, 10000);
    var txt = pg.sockets.map(function (x) {
      roles[x.role] = 1; if (!x.pass) over = true;
      return (x.role === 'main' ? 'page' : x.role) + ' ' + f1(x.maxPongGapMs / 1000) + ' s' + (x.open ? '' : ' (closed)');
    }).join(', ') + '; limit ' + f1(pg.sockets[0].limitMs / 1000) + ' s. The server\'s numbers from ' + pg.at.slice(11, 19) + ' UTC' + (fresh ? '' : ' (old now: see the server\'s summary)');
    add('pong', over ? 'FAIL' : enough && fresh && roles.main && roles.worker ? 'PASS' : 'not yet', txt);
  }

  var wf = S.workerMaxGap >= S.workerGapMs ? 'largest gap ' + S.workerMaxGap + ' ms' : S.workerSilentMs >= 15000 ? 'no tick from the worker for ' + fmtDur(S.workerSilentMs) : '';
  timed('workerTimer', wf, 'largest gap ' + S.workerMaxGap + ' ms');
  add('pageTimer', 'info', 'largest gap ' + S.mainMaxGap + ' ms');

  var hp = S.posts.filter(function (p) { return p.hidden; }), hf = hp.filter(function (p) { return !p.ok; });
  if (hf.length) add('posts', 'FAIL', hf.length + ' of ' + hp.length + ' POSTs sent while hidden failed; the first: ' + hf[0].error);
  else if (!hp.length) add('posts', 'not yet', 'no POST sent while hidden yet');
  else timed('posts', '', hp.length + ' sent while hidden, none failed');

  var K = S.lock, fr = S.freezes + ' freeze event' + (S.freezes === 1 ? '' : 's');
  if (!K.asked) add('freeze', 'info', S.freezes ? fr + ' without a lock: the expected finding' : 'no freeze event so far in this tab without a lock');
  else if (!K.supported) add('freeze', 'FAIL', 'navigator.locks is missing in this browser: no lock could be held');
  else if (K.error) add('freeze', 'FAIL', 'the lock failed: ' + K.error);
  else if (S.freezesHeld) add('freeze', 'FAIL', S.freezesHeld + ' freeze event' + (S.freezesHeld === 1 ? '' : 's') + ' while the lock was held');
  else if (!K.granted) add('freeze', S.upMs >= 15000 ? 'FAIL' : 'not yet', 'the lock was asked for but not granted' + (S.upMs >= 15000 ? ' within 15 s' : ' yet'));
  else timed('freeze', '', 'lock held, ' + fr);

  var fails = items.filter(function (i) { return i.verdict === 'FAIL'; }).length, waits = items.filter(function (i) { return i.verdict === 'not yet'; }).length;
  var o = fails ? { verdict: 'FAIL', detail: fails + ' of the criteria failed.' }
    : waits ? { verdict: 'not yet', detail: S.stopped ? 'Stopped before the times were reached (' + prog + ').' : 'So far: ' + prog + '.' }
    : { verdict: 'PASS', detail: 'Every criterion passed (' + prog + ').' };
  o.detail += K.asked ? ' This tab asked for the Web Lock.' : ' This tab has no Web Lock: a FAIL here next to a PASS in the tab with the lock means the lock matters.';
  return { judgedAt: new Date().toISOString(), enough: enough, upMs: S.upMs, hiddenMs: S.hiddenMs, items: items, overall: o };
}
window.reachPure = { hiddenMsOf: hiddenMsOf, judge: judge }; // for the checks in ui.mjs
// for extra.js: the results, the long test and its sockets, and the token of a session that shows it
window.reachPage = { R: R, tab: TAB, iso: iso, errText: errText, long: function () { return L; }, snapshot: snapshot, tok: function () { return tokenMem; }, main: function () { return wsMain; }, worker: function () { return worker; }, token: function (n) { n = normTok(n); if (!tokOk(n)) return false; tokenMem = n; tokState('The token is filled in by this session: nothing to type.', 'good'); return true; } };

// ---------- long test
function wsStateName(n) { return ['connecting', 'open', 'closing', 'closed'][n] || '?'; }
function iso(ms) { return new Date(ms === undefined ? Date.now() : ms).toISOString(); }

function takeLock() {
  var K = L.lock;
  if (!K.supported) { note('lock-MISSING', 'navigator.locks is not in this browser'); return; }
  try {
    navigator.locks.request(K.name, { mode: 'exclusive' }, function () {
      K.granted = K.held = true; K.grantedAt = iso(); K.grantedAfterMs = Date.now() - L.startedMs;
      note('lock-granted', K.name);
      return new Promise(function (res) { lockRelease = res; if (L.stoppedAt) res(); });
    }).then(function () { K.held = false; K.releasedAt = iso(); note('lock-released'); renderLong(); },
      function (e) { K.held = false; K.error = errText(e); note('lock-ERROR', K.error); renderLong(); });
  } catch (e) { K.error = errText(e); note('lock-ERROR', K.error); }
}

function startLong(token) {
  if (L) { say('The long test is already running (or finished). Reload the page to start a new one.'); return; }
  var now = Date.now(), ask = $('cLock').checked;
  L = {
    startedMs: now, startedAt: iso(now), startedHidden: document.visibilityState === 'hidden', stoppedAt: null, stoppedMs: null,
    need: { testMs: T_TEST, hiddenMs: T_HID, postMs: POST_MS, workerGapMs: WORKER_GAP_MS },
    lock: { asked: ask, name: ask ? 'reach-long-' + TAB : null, supported: !!(navigator.locks && navigator.locks.request), granted: false, held: false, grantedAt: null, grantedAfterMs: null, releasedAt: null, error: null },
    main: { openedMs: null, openedAt: null, closes: [], messages: [], errorEvents: 0, state: 'connecting' },
    worker: { openedMs: null, openedAt: null, closes: [], messages: [], errorEvents: 0, state: 'connecting', beats: 0, lastBeatMs: null, lastWsState: -1 },
    gapMain: {}, gapWorker: {}, status: [], mainMaxSinceStart: 0, workerMaxSinceStart: 0,
    life: [], freezes: 0, freezesHeld: 0, posts: [], pong: null, final: null, target: T.info()
  };
  T.lock();
  $('instr').hidden = false;
  $('bLong').disabled = true; $('bStop').disabled = false; $('cLock').disabled = true;
  note('long-start', { visibility: document.visibilityState, lockAsked: ask, tab: TAB });
  if (ask) takeLock();

  // worker with its own socket and the POST every minute
  var url;
  try {
    var src = $('workerSrc').textContent;
    url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    worker = new Worker(url);
  } catch (e) {
    L.worker.state = 'worker could not start: ' + errText(e);
    note('worker-error', errText(e));
  }
  if (worker) {
    worker.onerror = function (ev) { note('worker-error', ev.message || 'error'); L.worker.state = 'worker error: ' + (ev.message || ''); };
    worker.onmessage = function (ev) { onWorkerMessage(ev.data); };
    worker.postMessage({ type: 'start', token: token, url: wsUrl(), postUrl: T.url('/upload'), tab: TAB, lock: ask, scale: SCALE, postMs: POST_MS, statusMs: POST_MS, hidden: L.startedHidden });
  }

  // main socket
  try {
    wsMain = new WebSocket(wsUrl());
    wsMain.onopen = function () {
      L.main.openedMs = Date.now(); L.main.openedAt = iso(); L.main.state = 'open';
      wsMain.send(JSON.stringify({ token: token, role: 'main', tab: TAB, lock: ask, scale: SCALE }));
      note('main-socket-open');
    };
    wsMain.onmessage = function (ev) {
      var d = typeof ev.data === 'string' ? ev.data.slice(0, 200) : '(binary)';
      if (L.main.messages.length < 20) L.main.messages.push({ t: iso(), data: d });
      if (d.indexOf('"auth":"fail"') >= 0) note('main-socket-auth-fail', d);
    };
    wsMain.onerror = function () { L.main.errorEvents++; note('main-socket-error-event'); };
    wsMain.onclose = function (ev) {
      var rec = { at: iso(), code: ev.code, reason: ev.reason, wasClean: ev.wasClean, openMs: L.main.openedMs ? Date.now() - L.main.openedMs : 0, visibility: document.visibilityState };
      L.main.closes.push(rec); L.main.state = 'closed';
      note('main-socket-CLOSED', rec);
      renderLong();
    };
  } catch (e) { L.main.state = 'could not connect: ' + errText(e); note('main-socket-error', errText(e)); }

  // main-thread timer
  var last = Date.now();
  mainTimer = setInterval(function () {
    var t = Date.now(), delta = t - last; last = t;
    var m = Math.floor((t - L.startedMs) / 60000);
    if (!L.gapMain[m] || delta > L.gapMain[m]) L.gapMain[m] = delta;
    if (delta > L.mainMaxSinceStart) L.mainMaxSinceStart = delta;
    if (worker) {
      try {
        worker.postMessage({ type: 'main', info: { minute: m, maxIntervalMinuteMs: L.gapMain[m], maxIntervalPrevMinuteMs: L.gapMain[m - 1] || null, lastIntervalMs: delta, visibility: document.visibilityState, tickAt: iso(t) } });
      } catch (e) {}
    }
  }, 1000);
  uiTimer = setInterval(renderLong, 1000);
  renderLong();
}

function onWorkerMessage(m) {
  var W = L.worker;
  if (m.type === 'beat') {
    W.beats++; W.lastBeatMs = m.at; W.lastWsState = m.wsState;
    if (!L.gapWorker[m.minute] || m.delta > L.gapWorker[m.minute]) L.gapWorker[m.minute] = m.delta;
    if (m.delta > L.workerMaxSinceStart) L.workerMaxSinceStart = m.delta;
    return; // drawn by the page's own timer
  } else if (m.type === 'ws-open') {
    W.openedMs = m.at; W.openedAt = iso(m.at); W.state = 'open'; note('worker-socket-open');
  } else if (m.type === 'ws-message') {
    if (W.messages.length < 20) W.messages.push({ t: iso(m.at), data: m.data });
  } else if (m.type === 'ws-error-event') {
    W.errorEvents++; note('worker-socket-error-event');
  } else if (m.type === 'ws-error') {
    W.state = 'could not connect: ' + m.error; note('worker-socket-error', m.error);
  } else if (m.type === 'ws-close') {
    var rec = { at: iso(m.at), code: m.code, reason: m.reason, wasClean: m.wasClean, openMs: m.openMs, visibilityWhenSeen: document.visibilityState };
    W.closes.push(rec); W.state = 'closed'; note('worker-socket-CLOSED', rec);
  } else if (m.type === 'status-sent') {
    L.status.push({ receivedAt: iso(), sent: m.sent, msg: m.msg });
    if (L.status.length > 720) L.status.shift();
    note('worker-status-' + m.msg.n, m.sent ? 'sent over the worker socket' : 'NOT sent (socket not open)');
  } else if (m.type === 'post') {
    if (L.stoppedAt) return;
    var p = m.rec; p.t = iso(p.at);
    L.posts.push(p);
    if (!p.ok) note('worker-post-FAILED', { n: p.n, error: p.error, hidden: p.hidden, ms: p.ms });
    if (m.sockets) setPong(m.sockets);
  }
  renderLong();
}
function setPong(sockets) { if (L && !L.stoppedAt && sockets.length) L.pong = { atMs: Date.now(), at: iso(), sockets: sockets }; }

function liveState(stopping) {
  var end = L.stoppedMs || Date.now(), M = L.main, W = L.worker;
  return {
    upMs: end - L.startedMs, hiddenMs: hiddenMsOf(L.life, L.startedMs, L.startedHidden, end), needMs: T_TEST, needHiddenMs: T_HID, postMs: POST_MS, workerGapMs: WORKER_GAP_MS,
    mainState: M.closes.length || (M.state === 'open' && wsMain && wsMain.readyState > 1) ? 'closed' : M.state,
    workerState: W.closes.length || (W.state === 'open' && W.lastWsState > 1) ? 'closed' : W.state,
    pong: L.pong, pongAgeMs: L.pong ? end - L.pong.atMs : null,
    workerMaxGap: L.workerMaxSinceStart, workerSilentMs: end - (W.lastBeatMs || L.startedMs), mainMaxGap: L.mainMaxSinceStart,
    posts: L.posts, lock: L.lock, freezes: L.freezes, freezesHeld: L.freezesHeld, stopped: !!stopping
  };
}

function stopLong() {
  if (!L || L.stoppedAt) return;
  L.final = judge(liveState(true)); // judged before the sockets are closed on purpose
  L.stoppedMs = Date.now(); L.stoppedAt = iso(L.stoppedMs);
  try { if (wsMain && wsMain.readyState <= 1) wsMain.close(1000, 'test stopped'); } catch (e) {}
  if (worker) { try { worker.postMessage({ type: 'stop' }); } catch (e) {} setTimeout(function () { try { worker.terminate(); } catch (e) {} }, 600); }
  clearInterval(mainTimer); clearInterval(uiTimer);
  if (lockRelease) lockRelease();
  $('instr').hidden = true; $('bStop').disabled = true;
  note('long-stop');
  renderLong();
}

function socketRow(name, S, liveState) {
  var tr = document.createElement('tr');
  var open = S.openedMs ? (S.closes.length ? S.closes[S.closes.length - 1].openMs : Date.now() - S.openedMs) : 0;
  var state = S.closes.length ? 'CLOSED' : (liveState || S.state);
  var detail = S.openedMs ? 'open for ' + fmtDur(open) : 'never opened';
  if (S.closes.length) { var c = S.closes[S.closes.length - 1]; detail += '; closed at ' + c.at.slice(11, 19) + ' with code ' + c.code + (c.reason ? ' "' + c.reason + '"' : '') + (c.wasClean ? ' (clean)' : ' (not clean)'); }
  [name, state, detail].forEach(function (t) { var td = document.createElement('td'); td.textContent = t; tr.appendChild(td); });
  tr.className = S.closes.length ? 'fail' : (S.state === 'open' ? 'ok' : 'wait');
  tr.firstChild.className = 'st';
  return tr;
}

function postSummary(posts) {
  var ok = posts.filter(function (p) { return p.ok; }), hid = posts.filter(function (p) { return p.hidden; });
  return { sent: posts.length, failed: posts.length - ok.length, sentHidden: hid.length, failedHidden: hid.filter(function (p) { return !p.ok; }).length, latencyMs: stats(ok.map(function (p) { return p.ms; })) };
}
function lockText(K) {
  if (!K.asked) return 'not asked for (the box was unticked).';
  if (!K.supported) return 'asked for, but navigator.locks is missing in this browser.';
  if (K.error) return 'asked for, but it failed: ' + K.error;
  if (K.held) return 'held since ' + K.grantedAt.slice(11, 19) + ' UTC (granted after ' + K.grantedAfterMs + ' ms, name ' + K.name + ').';
  if (K.granted) return 'was held from ' + K.grantedAt.slice(11, 19) + ' to ' + (K.releasedAt || '').slice(11, 19) + ' UTC.';
  return 'asked for, not granted yet.';
}
var VCLS = { PASS: 'ok', FAIL: 'fail', 'not yet': 'wait', info: 'run' };
function renderVerdicts(v) {
  v.items.forEach(function (it) {
    var tr = $('v-' + it.id);
    tr.className = VCLS[it.verdict]; tr.cells[1].textContent = it.verdict; tr.cells[2].textContent = it.detail;
  });
  var o = $('overall');
  o.className = 'box ' + ({ PASS: 'good', FAIL: 'bad' }[v.overall.verdict] || 'muted');
  o.textContent = (SCALE > 1 ? 'TEST MODE, not a real run. ' : '') + 'Overall: ' + v.overall.verdict + '. ' + v.overall.detail;
}

function renderLong() {
  if (!L) return;
  var S = liveState(false), ps = postSummary(L.posts);
  $('longbox').textContent = (L.stoppedAt ? 'Stopped. ' : 'Running. ') + 'Test time ' + fmtDur(S.upMs) + ', of which hidden ' + fmtDur(S.hiddenMs) + '. Page now: ' + document.visibilityState +
    '. Freeze events: ' + L.freezes + '. Worker status messages sent: ' + L.status.filter(function (s) { return s.sent; }).length + '.';
  $('lockline').textContent = 'Web Lock: ' + lockText(L.lock);
  $('postline').textContent = 'POSTs from the worker (1 KiB every ' + fmtDur(POST_MS) + '): ' + ps.sent + ' sent, ' + ps.failed + ' failed; ' + ps.sentHidden + ' sent while hidden, ' + ps.failedHidden + ' of those failed; latency ' + fmtStats(ps.latencyMs, 'ms') + '.';
  renderVerdicts(L.final || judge(S));
  var wrap = $('sockets');
  wrap.textContent = '';
  var tbl = document.createElement('table');
  var th = document.createElement('thead');
  th.innerHTML = '<tr><th>Socket</th><th>State</th><th>How long</th></tr>';
  tbl.appendChild(th);
  var tb = document.createElement('tbody');
  tb.appendChild(socketRow('Page (main thread)', L.main, wsMain ? wsStateName(wsMain.readyState) : null));
  tb.appendChild(socketRow('Worker', L.worker, null));
  tbl.appendChild(tb);
  wrap.appendChild(tbl);

  var minutes = Math.max(Math.floor(S.upMs / 60000), 0), rows = '';
  var from = Math.max(0, minutes - 59);
  for (var m = minutes; m >= from; m--) {
    var a = L.gapMain[m], b = L.gapWorker[m];
    rows += '<tr><td>' + m + '</td><td>' + (a === undefined ? '-' : a) + '</td><td>' + (b === undefined ? '-' : b) + '</td></tr>';
  }
  $('gaps').innerHTML = rows;
}

// ---------- results
function snapshot() {
  var s = JSON.parse(JSON.stringify(R));
  s.savedAt = iso();
  s.visibilityNow = document.visibilityState;
  if (L) {
    var S = liveState(false);
    s.long = JSON.parse(JSON.stringify(L));
    delete s.long.final;
    s.long.uptimeMs = S.upMs;
    s.long.hiddenMs = S.hiddenMs;
    s.long.postSummary = postSummary(L.posts);
    s.long.verdicts = L.final || judge(S);
    s.long.mainSocketNow = wsMain ? wsStateName(wsMain.readyState) : null;
    s.long.workerSocketLastReportedState = L.worker.lastWsState >= 0 ? wsStateName(L.worker.lastWsState) : null;
  }
  s.userNotes = $('notes') ? $('notes').value : undefined;
  return s;
}
async function sendResults() {
  var tk = takeToken(); if (!tk) return;
  var st = $('sendstate');
  st.className = 'muted'; st.textContent = 'Sending...';
  try {
    var r = await fetch('/results', { method: 'POST', headers: { 'content-type': 'application/json', 'x-reach-token': tk }, body: JSON.stringify(snapshot()), cache: 'no-store' });
    var j = null; try { j = await r.json(); } catch (e) {}
    if (r.ok) {
      st.className = 'good'; st.textContent = 'Saved on the PC as ' + j.file + ' (' + j.bytes + ' bytes), from tab ' + TAB + '.'; say('Results sent: ' + j.file);
      if (j.sockets) { setPong(j.sockets); renderLong(); }
    } else { st.className = 'bad'; st.textContent = 'The server answered ' + r.status + (j && j.error ? ': ' + j.error : '') + '. Use Download results instead.'; }
  } catch (e) { st.className = 'bad'; st.textContent = 'Could not send: ' + errText(e) + '. Use Download results instead.'; }
}
function downloadResults() {
  var txt = JSON.stringify(snapshot(), null, 2);
  var url = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
  var a = document.createElement('a');
  a.href = url; a.download = 'reach-results-' + TAB + '-' + iso().replace(/[:.]/g, '-') + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  say('Results downloaded.');
}

// ---------- buttons
// again: a further route in "every route", where the browser's own rows are kept from the first run.
async function quick(tk, again) {
  if (busy) return;
  busy = true; $('bQuick').disabled = true;
  if (!again) { rowEls = {}; $('rows').textContent = ''; }
  initRows(again);
  R.target = T.info();
  say('Quick tests started against ' + R.target.origin + (R.target.cross ? ' (cross-origin).' : ' (same origin).'));
  try {
    if (!again) await browserTests();
    await httpTest();
    await postTest(tk);
    await wsTest(tk);
  } catch (e) { say('Unexpected error: ' + errText(e)); R.tests.unexpected = errText(e); }
  T.addRun(R);
  say('Quick tests finished.');
  busy = false; $('bQuick').disabled = false;
}

$('bQuick').addEventListener('click', function () { var tk = takeToken(); if (tk) quick(tk); });
$('bAll').addEventListener('click', function () { var tk = takeToken(); if (tk) T.all(tk, quick); });
$('bLong').addEventListener('click', function () { var tk = takeToken(); if (tk) { startLong(tk); say('Long test started against ' + L.target.origin + (L.lock.asked ? ' with a Web Lock.' : ' without a Web Lock.')); } });
$('bStop').addEventListener('click', function () { stopLong(); say('Long test stopped.'); });
$('bSend').addEventListener('click', sendResults);
$('bDown').addEventListener('click', downloadResults);
$('tok').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });

// Page life: every event goes to the event list, and during the long test to its own list (never cut short),
// from which the hidden time is summed. A freeze is noted with whether the lock was held at that moment.
function life(type, detail) {
  var on = L && !L.stoppedAt;
  if (on && (type === 'freeze' || type === 'resume')) detail = { lockAsked: L.lock.asked, lockHeld: L.lock.held };
  var e = note(type, detail);
  if (!on) return;
  var rec = { ms: Date.now(), t: e.t, type: type };
  if (detail !== undefined) rec.detail = detail;
  L.life.push(rec);
  if (type === 'freeze') { L.freezes++; if (L.lock.held) L.freezesHeld++; }
}
document.addEventListener('visibilitychange', function () {
  life('visibility', document.visibilityState);
  if (worker && L && !L.stoppedAt) { try { worker.postMessage({ type: 'vis', hidden: document.visibilityState === 'hidden' }); } catch (e) {} }
  renderLong();
});
document.addEventListener('freeze', function () { life('freeze'); });
document.addEventListener('resume', function () { life('resume'); renderLong(); });
window.addEventListener('pagehide', function (e) { life('pagehide', { persisted: e.persisted }); });
window.addEventListener('pageshow', function (e) { life('pageshow', { persisted: e.persisted }); });
window.addEventListener('online', function () { life('online'); });
window.addEventListener('offline', function () { life('offline'); });

initRows();
$('tabline').textContent = 'This tab: ' + TAB + '.';
if (document.wasDiscarded) { // Chromium threw the hidden tab away and has now loaded it again
  R.wasDiscarded = true; note('was-discarded');
  $('overall').className = 'box bad';
  $('overall').textContent = 'The browser threw this tab away while it was hidden and has loaded it again: its long test is gone. That is a finding. Write down which tab it was (with or without the Web Lock) and send or download the results anyway.';
}
if (SCALE > 1) {
  document.title = 'TEST MODE - Reach test';
  $('testmode').hidden = false;
  $('testmode').textContent = 'TEST MODE: every time below is divided by ' + SCALE + ' (test ' + fmtDur(T_TEST) + ', hidden ' + fmtDur(T_HID) + ', a POST every ' + fmtDur(POST_MS) + '). This is NOT a real run. Open the address without "?test=" for the real test.';
}
say('Page loaded from ' + location.origin + ' (' + (window.isSecureContext ? 'secure' : 'NOT secure') + ' context). Tab ' + TAB + '.');
})();
