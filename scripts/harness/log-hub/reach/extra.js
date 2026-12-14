// Log hub reach test: everything else worth knowing about a run (README.md, "Extra data"). Loaded after reach.js and
// kept apart from it: what the browser and the device are, the network and the power they are on and every change
// of them, what the page saw when a socket was lost and whether the receiver could still be reached then, how the
// browser's own clock and timers behaved, and the browser's timing of each request to the receiver. All of it goes
// into the results as "extra"; nothing here changes what the tests do, except the optional Screen Wake Lock.
(function () {
  'use strict';
  var P = window.reachPage, T = window.reachTarget, R = P.R, TAB = P.tab, iso = P.iso, errText = P.errText;
  var X = { version: 1, env: null, now: null, log: [], probes: [], clock: [], timing: null, wake: null, discarded: !!document.wasDiscarded };
  R.extra = X;
  var battery = null, sentinel = null, hooked = false, relink = null, lastAuto = 0, autoBusy = false;
  X.auto = { sent: 0, failed: 0, lastAt: null, lastBytes: null, lastError: null };
  X.relinks = [];
  try { performance.setResourceTimingBufferSize(3000); } catch (e) {}

  function conn() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return c ? { type: c.type, effectiveType: c.effectiveType, downlink: c.downlink, downlinkMax: c.downlinkMax, rtt: c.rtt, saveData: c.saveData } : null;
  }
  function batt() { return battery ? { charging: battery.charging, level: battery.level, chargingTime: battery.chargingTime, dischargingTime: battery.dischargingTime } : null; }
  function state() {
    return { onLine: navigator.onLine, visibility: document.visibilityState, focus: document.hasFocus(), connection: conn(), battery: batt(), wakeLock: !!sentinel };
  }
  function log(type, detail) {
    var e = { t: iso(), ms: Date.now(), type: type, vis: document.visibilityState };
    if (detail !== undefined) e.detail = detail;
    X.log.push(e);
    if (X.log.length > 3000) X.log.splice(1000, 1);
    line();
  }
  function media(q) { try { return matchMedia(q).matches; } catch (e) { return null; } }

  // ---------- what the browser and the device are (once, the slow parts as they arrive)
  function env() {
    var n = navigator, s = screen, E = {
      at: iso(), userAgent: n.userAgent, platform: n.platform, vendor: n.vendor, languages: n.languages, language: n.language,
      timeZone: null, timeZoneOffsetMin: new Date().getTimezoneOffset(),
      hardwareConcurrency: n.hardwareConcurrency, deviceMemory: n.deviceMemory, maxTouchPoints: n.maxTouchPoints,
      screen: { w: s.width, h: s.height, availW: s.availWidth, availH: s.availHeight, dpr: devicePixelRatio, inner: [innerWidth, innerHeight], orientation: s.orientation ? s.orientation.type : null },
      cookieEnabled: n.cookieEnabled, pdfViewer: n.pdfViewerEnabled, webdriver: n.webdriver, secureContext: isSecureContext, crossOriginIsolated: self.crossOriginIsolated,
      standalone: media('(display-mode: standalone)'), reducedData: media('(prefers-reduced-data: reduce)'), pointerCoarse: media('(pointer: coarse)'), hover: media('(hover: hover)'),
      referrer: document.referrer ? 'yes' : 'none', historyLength: history.length, wasDiscarded: !!document.wasDiscarded, prerendering: !!document.prerendering,
      has: {
        locks: !!(n.locks && n.locks.request), wakeLock: 'wakeLock' in n, connection: !!conn(), getBattery: !!n.getBattery, userAgentData: !!n.userAgentData,
        serviceWorker: 'serviceWorker' in n, SharedWorker: typeof SharedWorker === 'function', BroadcastChannel: typeof BroadcastChannel === 'function',
        WebTransport: typeof WebTransport === 'function', WebSocketStream: typeof WebSocketStream === 'function', CompressionStream: typeof CompressionStream === 'function',
        Notification: typeof Notification === 'function', storage: !!(n.storage && n.storage.estimate), opfs: !!(n.storage && n.storage.getDirectory),
        scheduler: typeof scheduler === 'object', sendBeacon: !!n.sendBeacon, keepalive: 'keepalive' in Request.prototype, serial: 'serial' in n, usb: 'usb' in n,
        freezeEvent: 'onfreeze' in document, bfcache: 'onpageshow' in window
      },
      notification: typeof Notification === 'function' ? Notification.permission : null,
      connection: conn(), battery: null, uaData: null, storage: null, permissions: {}, door: null, navigation: null
    };
    try { E.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    X.env = E;
    if (n.userAgentData) {
      E.uaData = { brands: n.userAgentData.brands, mobile: n.userAgentData.mobile, platform: n.userAgentData.platform };
      try {
        n.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'formFactors', 'wow64']).then(function (v) { E.uaData = v; line(); }, function () {});
      } catch (e) {}
    }
    if (n.getBattery) {
      try {
        n.getBattery().then(function (b) {
          battery = b; E.battery = batt();
          ['chargingchange', 'levelchange'].forEach(function (ev) { b.addEventListener(ev, function () { log('battery-' + ev, batt()); }); });
          line();
        }, function () {});
      } catch (e) {}
    }
    if (n.storage && n.storage.estimate) {
      Promise.all([n.storage.estimate(), n.storage.persisted ? n.storage.persisted() : null]).then(function (v) { E.storage = { usage: v[0].usage, quota: v[0].quota, persisted: v[1] }; }, function () {});
    }
    if (n.permissions && n.permissions.query) {
      ['notifications', 'persistent-storage', 'screen-wake-lock', 'background-sync', 'local-network-access', 'loopback-network'].forEach(function (name) {
        try { n.permissions.query({ name: name }).then(function (p) { E.permissions[name] = p.state; }, function () { E.permissions[name] = 'not known here'; }); } catch (e) { E.permissions[name] = 'not known here'; }
      });
    }
    // How the page's own address sees this browser: the public address tells Wi-Fi from mobile data.
    fetch('/ping?i=env', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { E.door = j.door || null; E.serverTime = j.t; E.clockAheadOfServerMs = Date.now() - j.tMs; line(); }, function (e) { E.door = { error: errText(e) }; });
  }

  // ---------- the browser's own timing of the page and of every request to the receiver
  function med(a) { if (!a.length) return null; a.sort(function (x, y) { return x - y; }); return Math.round(a[a.length >> 1] * 10) / 10; }
  function timing() {
    var out = { at: iso(), navigation: null, byReceiver: {} };
    try {
      var nav = performance.getEntriesByType('navigation')[0];
      if (nav) out.navigation = { type: nav.type, protocol: nav.nextHopProtocol, redirects: nav.redirectCount, dnsMs: nav.domainLookupEnd - nav.domainLookupStart, connectMs: nav.connectEnd - nav.connectStart, tlsMs: nav.secureConnectionStart ? nav.connectEnd - nav.secureConnectionStart : null, ttfbMs: nav.responseStart - nav.requestStart, loadMs: nav.loadEventEnd, transferSize: nav.transferSize };
      performance.getEntriesByType('resource').forEach(function (e) {
        var u; try { u = new URL(e.name); } catch (x) { return; }
        if (!/^\/(ping|upload|routes|results)/.test(u.pathname)) return;
        var k = u.origin + ' ' + u.pathname, g = out.byReceiver[k];
        if (!g) g = out.byReceiver[k] = { n: 0, protocols: {}, detailsReadable: 0, newConnections: 0, dns: [], connect: [], tls: [], wait: [], total: [], worst: 0, failed: 0 };
        g.n++;
        var p = e.nextHopProtocol || '(not told)'; g.protocols[p] = (g.protocols[p] || 0) + 1;
        if (e.responseStatus !== undefined && (e.responseStatus === 0 || e.responseStatus >= 400)) g.failed++;
        g.total.push(e.duration); if (e.duration > g.worst) g.worst = Math.round(e.duration);
        if (!e.requestStart) return; // a cross-origin answer without Timing-Allow-Origin shows only its duration
        g.detailsReadable++;
        if (e.connectEnd > e.connectStart) { g.newConnections++; g.connect.push(e.connectEnd - e.connectStart); if (e.secureConnectionStart) g.tls.push(e.connectEnd - e.secureConnectionStart); }
        if (e.domainLookupEnd > e.domainLookupStart) g.dns.push(e.domainLookupEnd - e.domainLookupStart);
        g.wait.push(e.responseStart - e.requestStart);
      });
      Object.keys(out.byReceiver).forEach(function (k) {
        var g = out.byReceiver[k];
        ['dns', 'connect', 'tls', 'wait', 'total'].forEach(function (f) { g[f + 'MedianMs'] = med(g[f]); delete g[f]; });
      });
    } catch (e) { out.error = errText(e); }
    return out;
  }

  // ---------- a lost socket: could the receiver still be reached, and how soon again
  function ask(url, ms) {
    var t0 = performance.now(), ac = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ac ? setTimeout(function () { ac.abort(); }, ms) : null;
    return fetch(url, { cache: 'no-store', signal: ac ? ac.signal : undefined }).then(function (r) {
      // the body is read to its end: the browser lists a request in its timing only then
      return r.text().then(function () { clearTimeout(timer); return { ok: r.ok, status: r.status, ms: Math.round(performance.now() - t0) }; });
    }).then(null, function (e) { clearTimeout(timer); return { ok: false, error: errText(e), ms: Math.round(performance.now() - t0) }; });
  }
  function openSocket(ms) {
    return new Promise(function (done) {
      var t0 = performance.now(), ws, fin = false;
      function end(o) { if (fin) return; fin = true; clearTimeout(timer); o.ms = Math.round(performance.now() - t0); try { ws.close(1000); } catch (e) {} done(o); }
      var timer = setTimeout(function () { end({ ok: false, error: 'not open after ' + ms + ' ms' }); }, ms);
      try {
        ws = new WebSocket(T.wsUrl());
        ws.onopen = function () { end({ ok: true }); };
        ws.onclose = function (ev) { end({ ok: false, error: 'closed, code ' + ev.code }); };
      } catch (e) { end({ ok: false, error: errText(e) }); }
    });
  }
  function probe(which, close) {
    var L = P.long(); if (!L || L.stoppedAt) return;
    var t0 = Date.now(), rec = { socket: which, lostAt: iso(t0), close: close || null, state: state(), steps: [] };
    X.probes.push(rec);
    log('socket-lost', { socket: which, close: close || null });
    [0, 5000, 30000, 120000].forEach(function (d) {
      setTimeout(function () {
        var L = P.long(); if (!L || L.stoppedAt) return;
        var s = { plannedMs: d, afterMs: Date.now() - t0, state: state() };
        rec.steps.push(s);
        Promise.all([ask(T.url('/ping?i=probe'), 10000), T.info().cross ? ask('/ping?i=probe', 10000) : null, openSocket(10000)]).then(function (v) {
          s.receiverPing = v[0]; if (v[1]) s.pageAddressPing = v[1]; s.newSocket = v[2]; line();
        });
      }, d);
    });
  }

  // ---------- a long test left alone for days: the results are sent on their own (one file per tab on the PC,
  // replaced each time), and after the page's socket is lost a new one is kept open in its place, so that the run
  // goes on telling how often a link drops and how soon it is back. The first socket's verdict is not changed.
  function autoSend(why) {
    var L = P.long(), tk = P.tok();
    if (!L || !tk || autoBusy) return;
    autoBusy = true; lastAuto = Date.now();
    X.now = state(); X.now.at = iso(); X.timing = timing(); X.auto.why = why;
    var body;
    try { body = JSON.stringify(P.snapshot()); } catch (e) { autoBusy = false; X.auto.failed++; X.auto.lastError = errText(e); return; }
    fetch('/results', { method: 'POST', headers: { 'content-type': 'application/json', 'x-reach-token': tk, 'x-reach-auto': '1' }, body: body, cache: 'no-store', keepalive: (why === 'hidden' || why === 'stopped') && body.length < 30000 }).then(function (r) {
      // keepalive only where the page may be going away, and the answer is read to its end: Chromium counts the bodies
      // of keepalive requests whose answer was not read against one 64 KiB allowance and then refuses the next one
      // (seen 2026-12-14: the third send of two tabs never left the browser)
      r.text().then(null, function () {});
      autoBusy = false;
      if (r.ok) { X.auto.sent++; X.auto.lastAt = iso(); X.auto.lastBytes = body.length; X.auto.lastError = null; } else { X.auto.failed++; X.auto.lastError = 'the server answered ' + r.status; }
      line();
    }, function (e) { autoBusy = false; X.auto.failed++; X.auto.lastError = errText(e); line(); });
  }
  function autoDue() {
    var L = P.long(); if (!L) return;
    var every = Date.now() - L.startedMs < 3600000 ? 300000 : 1800000; // every 5 minutes in the first hour, then every 30
    if (L.need && L.need.testMs < 1200000) every = Math.max(2000, every * L.need.testMs / 1200000); // the checks' fast mode
    if (Date.now() - lastAuto >= every) autoSend('timer');
  }
  function relinkOpen(delay) {
    setTimeout(function () {
      var L = P.long(), tk = P.tok(); if (!L || L.stoppedAt || !tk) return;
      var rec = { n: X.relinks.length + 1, triedAt: iso(), openedAt: null, closedAt: null, code: null, openMs: null, error: null }, t0 = 0, ws;
      X.relinks.push(rec);
      if (X.relinks.length > 2000) X.relinks.splice(100, 1);
      try { ws = new WebSocket(T.wsUrl()); } catch (e) { rec.error = errText(e); return relinkOpen(Math.min(delay * 2, 300000)); }
      relink = ws;
      ws.onopen = function () { t0 = Date.now(); rec.openedAt = iso(); ws.send(JSON.stringify({ token: tk, role: 'main', tab: TAB, lock: !!L.lock.asked, scale: L.need.testMs < 1200000 ? Math.round(1200000 / L.need.testMs) : 1 })); log('relink-open', { n: rec.n }); };
      ws.onclose = function (ev) {
        relink = null; rec.closedAt = iso(); rec.code = ev.code; rec.openMs = t0 ? Date.now() - t0 : 0;
        log('relink-closed', { n: rec.n, code: ev.code, openMs: rec.openMs });
        var Ln = P.long(); if (!Ln || Ln.stoppedAt) return;
        relinkOpen(t0 && rec.openMs > 60000 ? 5000 : Math.min(delay * 2, 300000));
      };
    }, delay);
  }

  // ---------- the long test: hooks on its sockets, and the optional Screen Wake Lock
  function wake() {
    if (!X.wake || !X.wake.asked || sentinel || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (s) {
      sentinel = s; X.wake.grants++; log('wake-lock-granted');
      s.addEventListener('release', function () { sentinel = null; X.wake.releases++; log('wake-lock-released'); });
    }, function (e) { X.wake.error = errText(e); log('wake-lock-refused', X.wake.error); });
  }
  document.getElementById('bLong').addEventListener('click', function () {
    if (!P.long() || hooked) return;
    hooked = true;
    var wsMain = P.main(), worker = P.worker();
    var box = document.getElementById('cWake');
    X.wake = { asked: !!(box && box.checked), supported: 'wakeLock' in navigator, grants: 0, releases: 0, error: null };
    if (box) box.disabled = true;
    log('long-start', state());
    ask(T.url('/ping?i=start'), 10000).then(function (v) { log('receiver-ping-at-start', v); }); // a first timing of the receiver from this page
    wake();
    if (wsMain) wsMain.addEventListener('close', function (ev) { probe('main', { code: ev.code, wasClean: ev.wasClean }); var Ln = P.long(); if (Ln && !Ln.stoppedAt) { relinkOpen(5000); setTimeout(function () { autoSend('socket lost'); }, 8000); } });
    if (worker) worker.addEventListener('message', function (ev) { var m = ev.data; if (m && m.type === 'ws-close') { probe('worker', { code: m.code, wasClean: m.wasClean }); setTimeout(function () { autoSend('socket lost'); }, 8000); } });
    lastAuto = Date.now();
  });
  document.getElementById('bStop').addEventListener('click', function () { log('long-stop', state()); if (relink) { try { relink.close(1000); } catch (e) {} } autoSend('stopped'); if (sentinel) { try { sentinel.release(); } catch (e) {} } });
  // Before the results are read by reach.js's own click handlers (capture runs first).
  document.addEventListener('click', function (ev) {
    var id = ev.target && ev.target.id;
    if (id === 'bSend' || id === 'bDown') { X.now = state(); X.now.at = iso(); X.timing = timing(); }
  }, true);

  // ---------- every change of network, power and page state, with the state around it
  var c = navigator.connection;
  if (c && c.addEventListener) c.addEventListener('change', function () { log('connection-change', conn()); });
  window.addEventListener('online', function () { log('online', conn()); });
  window.addEventListener('offline', function () { log('offline', conn()); });
  window.addEventListener('focus', function () { log('focus'); });
  window.addEventListener('blur', function () { log('blur'); });
  window.addEventListener('pagehide', function (e) { log('pagehide', { persisted: e.persisted }); });
  window.addEventListener('pageshow', function (e) { log('pageshow', { persisted: e.persisted }); });
  document.addEventListener('visibilitychange', function () { log('visibility', state()); wake(); if (document.visibilityState === 'hidden') autoSend('hidden'); });
  document.addEventListener('freeze', function () { log('freeze', state()); });
  document.addEventListener('resume', function () { log('resume', state()); });
  // A touch, click or key: it restarts the device's screen timeout, so a run that was meant to be left alone shows it.
  // Only the time and what kind, at most one a second; never which key or where.
  var lastInput = 0;
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () { var t = Date.now(); if (t - lastInput < 1000) return; lastInput = t; X.inputs = (X.inputs || 0) + 1; log('input', ev); }, { capture: true, passive: true });
  });
  window.addEventListener('error', function (e) { log('script-error', String(e.message).slice(0, 200)); });
  window.addEventListener('unhandledrejection', function (e) { log('unhandled-rejection', errText(e.reason).slice(0, 200)); });

  // ---------- the clock: a late tick is a slowed or stopped page; a jump between the wall clock and the page's
  // own clock is a suspended device (the page's clock stands still while it sleeps on some systems)
  var lastTick = Date.now(), drift0 = Date.now() - (performance.timeOrigin + performance.now());
  setInterval(function () {
    var t = Date.now(), late = t - lastTick - 10000, drift = t - (performance.timeOrigin + performance.now()) - drift0;
    lastTick = t;
    if (late > 2000 || Math.abs(drift) > 500) {
      X.clock.push({ t: iso(t), lateMs: late, wallAheadOfPageClockMs: Math.round(drift), vis: document.visibilityState });
      if (X.clock.length > 2000) X.clock.splice(500, 1);
      drift0 += drift;
    }
    autoDue();
    line();
  }, 10000);

  // ---------- one line on the page, so the person at the device sees what the results will say
  var el = document.createElement('p');
  el.className = 'muted'; el.id = 'envline';
  var anchor = document.getElementById('tabline');
  if (anchor && anchor.parentNode && anchor.parentNode.parentNode) anchor.parentNode.parentNode.insertBefore(el, anchor.parentNode.nextSibling);
  function line() {
    var E = X.env; if (!E) return;
    var cn = conn(), b = batt(), d = E.door, parts = [];
    if (d && d.ip) parts.push('The receiver sees this device as ' + d.ip + (d.country ? ' (' + d.country + ')' : '') + (d.via ? ' through ' + d.via : ''));
    parts.push('network: ' + (cn ? [cn.type, cn.effectiveType, cn.downlink !== undefined ? cn.downlink + ' Mbit/s' : null, cn.rtt !== undefined ? cn.rtt + ' ms' : null].filter(Boolean).join(', ') : 'not told by this browser') + (navigator.onLine ? '' : ', OFFLINE'));
    parts.push('power: ' + (b ? (b.charging ? 'charging' : 'on battery') + ', ' + Math.round(b.level * 100) + ' %' : 'not told by this browser'));
    if (X.wake && X.wake.asked) parts.push('screen kept on: ' + (sentinel ? 'yes' : X.wake.supported ? 'not now' : 'not supported'));
    if (X.auto.sent || X.auto.failed) parts.push('results sent on their own: ' + X.auto.sent + (X.auto.lastAt ? ', last ' + X.auto.lastAt.slice(11, 19) + ' UTC' : '') + (X.auto.lastError ? ', LAST FAILED: ' + X.auto.lastError : ''));
    if (X.relinks.length) parts.push('page socket opened again ' + X.relinks.length + ' time' + (X.relinks.length > 1 ? 's' : '') + (relink && relink.readyState === 1 ? ', open now' : ', not open now'));
    if (X.probes.length) parts.push(X.probes.length + ' lost socket' + (X.probes.length > 1 ? 's' : '') + ' probed');
    el.textContent = parts.join(' · ') + '. Extra data: ' + X.log.length + ' events.';
  }

  // ---------- a session started with --show-token: the token is filled in and every case has a ready link
  function hint() {
    fetch('/hint', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (h) {
      if (!h || !h.token) return;
      X.shownToken = true;
      P.token(h.token);
      var routes = (h.routes || []).slice();
      if (routes.indexOf(location.origin) < 0) routes.unshift(location.origin);
      var box = document.createElement('div'), html = '<strong>Ready links for this session</strong> (the token is filled in on each).';
      function a(u, text) { return '<a href="' + u + '" style="color:#8cf;word-break:break-all">' + (text || u) + '</a>'; }
      function name(o) { return o.replace(/^https?:\/\//, ''); }
      html += '<div style="margin-top:.5rem">Token, to copy: <code style="user-select:all">' + h.token + '</code></div>';
      html += '<div style="margin-top:.5rem"><em>Quick tests</em> (open, then "Run quick tests on every route"):<ul style="margin:.25rem 0">';
      routes.forEach(function (o) { html += '<li>' + a(o + '/') + '</li>'; });
      html += '</ul><em>Long test, receiver at another address than the page</em> (as the Log hub will work):<ul style="margin:.25rem 0">';
      routes.forEach(function (p) { routes.forEach(function (r) { if (p !== r) html += '<li>' + a(p + '/?to=' + r, 'page ' + name(p) + ' → receiver ' + name(r)) + '</li>'; }); });
      html += '</ul><em>Long test, page and receiver at the same address</em>:<ul style="margin:.25rem 0">';
      routes.forEach(function (o) { html += '<li>' + a(o + '/', name(o)) + '</li>'; });
      html += '</ul></div>';
      box.className = 'box'; box.id = 'links'; box.innerHTML = html;
      var h1 = document.querySelector('h1');
      if (h1 && h1.parentNode) h1.parentNode.insertBefore(box, h1.nextSibling);
    }, function () {});
  }

  env();
  hint();
  log('page-loaded', { tab: TAB, state: state(), discarded: X.discarded });
})();
