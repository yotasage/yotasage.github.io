// The receiver the tests talk to. Empty means the address this page came from (same origin). Another address makes
// every request cross-origin, as the Log hub's page at yotasage.github.io will reach a receiver: a CORS preflight
// before the POSTs and a WebSocket to another host. Loaded before reach.js, which asks it for every URL.
window.reachTarget = (function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var base = '', locked = false, busy = false, runs = [];

function clean(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = 'https://' + v;
  var u = new URL(v);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('only https:// or http:// addresses');
  return u.origin === location.origin ? '' : u.origin;
}
function origin() { return base || location.origin; }
function url(p) { return origin() + p; }
function wsUrl() { var u = new URL(origin()); return (u.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + u.host + '/ws'; }
function info() { return { origin: origin(), cross: !!base, page: location.origin }; }
function line(msg, cls) { var el = $('toline'); el.textContent = msg; el.className = cls || 'muted'; }
function show() {
  $('to').value = base;
  if (!base) return line('Receiver: this page\'s own address, ' + location.origin + ' (same origin).');
  var mixed = location.protocol === 'https:' && base.indexOf('http:') === 0;
  line('Receiver: ' + base + ' (cross-origin: the page is from ' + location.origin + ', as the Log hub\'s page will be from yotasage.github.io).' +
    (mixed ? ' This page is https and the receiver is not: browsers refuse that.' : ''), mixed ? 'bad' : 'good');
}
function set(v) {
  if (locked || busy) { show(); return false; }
  try { base = clean(v); } catch (e) { line('Not an address: ' + (e.message || e), 'bad'); return false; }
  show();
  return true;
}
function lock() { locked = true; $('to').disabled = true; $('bAll').disabled = true; }

// ---------- one row per finished quick run, so the routes can be compared
function cell(tr, text, cls) { var td = document.createElement('td'); td.textContent = text; if (cls) td.className = cls; tr.appendChild(td); }
function med(s, unit) { return s ? 'median ' + (Math.round(s.median * 10) / 10).toFixed(1) + ' ' + unit : 'no samples'; }
function mbit(x) { return x ? ', ' + (Math.round(x * 10) / 10).toFixed(1) + ' Mbit/s' : ''; }
function render() {
  var tb = $('cmp');
  tb.textContent = '';
  runs.forEach(function (r) {
    var tr = document.createElement('tr'), h = r.http || {}, p = r.post || {}, w = r.ws || {};
    var ok = h.ok && p.ok && w.ok;
    tr.className = ok ? 'ok' : (h.ok || p.ok || w.ok ? 'warn' : 'fail');
    cell(tr, r.target.origin.replace(/^https?:\/\//, '') + (h.door ? '\n' + h.door.via : ''));
    cell(tr, r.target.cross ? 'cross-origin' : 'same origin');
    cell(tr, ok ? 'OK' : 'FAIL', 'st');
    cell(tr, h.ok ? med(h.stats, 'ms') : 'FAIL' + (h.errors && h.errors.length ? ': ' + h.errors[0] : ''));
    cell(tr, (p.timesMs ? p.timesMs.length : 0) + '/20, ' + med(p.stats, 'ms') + mbit(p.throughputMbitPerS) + (p.errors && p.errors.length ? '\n' + p.errors[0] : ''));
    cell(tr, (w.rttMs ? w.rttMs.length : 0) + '/50, ' + med(w.stats, 'ms') + mbit(w.throughputMbitPerS) + (w.error ? '\n' + w.error : ''));
    tb.appendChild(tr);
  });
  $('cmpwrap').hidden = !runs.length;
}
function addRun(R) {
  var run = JSON.parse(JSON.stringify({ at: new Date().toISOString(), target: info(), http: R.tests.http, post: R.tests.post, ws: R.tests.ws }));
  runs.push(run);
  R.quickRuns = runs;
  render();
}

// ---------- the quick tests against this address and then every other route the server names (token needed)
async function all(token, quick) {
  if (locked || busy) return;
  var keep = base, list = [''];
  try {
    var r = await fetch('/routes', { headers: { 'x-reach-token': token }, cache: 'no-store' });
    if (r.status === 401) return line('The server refused the token.', 'bad');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    ((await r.json()).routes || []).forEach(function (o) { if (o !== location.origin && list.indexOf(o) < 0) list.push(o); });
  } catch (e) { return line('Could not ask this address for the routes: ' + (e.message || e), 'bad'); }
  if (keep && list.indexOf(keep) < 0) list.push(keep);
  busy = true; $('bAll').disabled = true; $('to').disabled = true;
  try {
    for (var i = 0; i < list.length; i++) {
      base = list[i]; show();
      line('Route ' + (i + 1) + ' of ' + list.length + ': ' + origin() + ' ...');
      await quick(token, i > 0);
    }
  } finally {
    busy = false; base = keep; show();
    $('bAll').disabled = locked; $('to').disabled = locked;
  }
  if (list.length < 2) line('The server named no other route: only this address was tested. ' + $('toline').textContent);
}

var q = /[?&]to=([^&#]+)/.exec(location.search);
if (q) { try { base = clean(decodeURIComponent(q[1])); } catch (e) { base = ''; } }
document.addEventListener('DOMContentLoaded', function () {
  show();
  $('to').addEventListener('change', function () { set($('to').value); });
});
return { set: set, origin: origin, url: url, wsUrl: wsUrl, info: info, lock: lock, addRun: addRun, all: all };
})();
