// The browser feed's page (step N3b). Options from the form or the query (binding, context, rate, to, to2, fails, run,
// test, auto); the token from the form, or from the fragment (#token=...) for headless runs, never from the query.
// The page holds a Web Lock for the whole run. context=worker: the link runs in a blob: worker and the page does
// nothing while hidden; context=page: the link runs here, fed and clocked by the generator worker's messages.
// window.feedState is what ui.mjs reads.

import { parseToken } from './link-core.mjs';
import { startRun } from './feed-run.mjs';
import { bytesAt, makeSchedule } from './feed-gen.mjs';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const TAB = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
const S = (window.feedState = { tab: TAB, started: false, status: null, records: [], done: null, error: null, lock: 'not asked', visibility: [], cfg: null });

// ---------------------------------------------------------------- the token: form or fragment, never the query
let fragToken = null;
if (q.has('token')) warn('A token in the address (?token=) is refused: it would reach the server and its logs. Type it instead.');
if (location.hash.startsWith('#token=')) {
  fragToken = decodeURIComponent(location.hash.slice(7));
  history.replaceState(null, '', location.pathname + location.search); // out of the address bar and the history
}
for (const k of ['binding', 'context', 'rate', 'to', 'to2', 'fails', 'run']) if (q.has(k)) $(k).value = q.get(k);
$('test').checked = q.get('test') === '1';

function warn(text) {
  $('warn').hidden = false;
  $('warn').textContent = text;
  $('warn').className = 'box bad';
}
const fmtB = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : n >= 1e3 ? (n / 1e3).toFixed(1) + ' kB' : n + ' B');
const fmt3 = (s) => (s && s.n ? `${s.p50} / ${s.p99} / ${s.max}` : '');

// ---------------------------------------------------------------- hidden time, the lock
let hiddenMs = 0;
let hiddenSince = document.visibilityState === 'hidden' ? Date.now() : null;
const hiddenNow = () => hiddenMs + (hiddenSince !== null ? Date.now() - hiddenSince : 0);
let worker = null;
let releaseLock = null;

function takeLock() {
  if (!(navigator.locks && navigator.locks.request)) {
    S.lock = 'missing in this browser';
    return;
  }
  S.lock = 'asked';
  navigator.locks
    .request('rehearsal-feed-' + TAB, { mode: 'exclusive' }, () => {
      S.lock = 'held';
      return new Promise((r) => (releaseLock = r));
    })
    .then(() => (S.lock = 'released'), (e) => (S.lock = 'error: ' + e.message));
}

function makeWorker() {
  // A blob: worker (D33's B) that imports the module by its absolute address (a blob: URL has no base to resolve from).
  const src = `import ${JSON.stringify(new URL('/feed-worker.mjs', location.href).href)};`;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const w = new Worker(url, { type: 'module', name: 'rehearsal-feed' });
  URL.revokeObjectURL(url);
  w.onerror = (e) => fail('worker: ' + (e.message || 'failed to start'));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('the worker did not start in 10 s')), 10000);
    w.onmessage = (e) => {
      if (e.data && e.data.type === 'ready') {
        clearTimeout(t);
        resolve(w);
      }
    };
  });
}

function fail(text) {
  S.error = text;
  warn(text);
}

// ---------------------------------------------------------------- start
let run = null; // context=page only
async function start(typed) {
  let tok;
  try {
    tok = parseToken(typed);
    if (!tok) throw new Error('not a token');
  } catch (e) {
    return fail('That is not a valid token (' + e.message + ').');
  }
  $('token').value = '';
  const cfg = {
    binding: $('binding').value === 'post' ? 'post' : 'ws',
    context: $('context').value === 'page' ? 'page' : 'worker',
    rate: Math.max(128, Number($('rate').value) || 92000),
    to: $('to').value.trim(),
    to2: $('to2').value.trim(),
    fails: Math.max(1, Number($('fails').value) || 3),
    runSec: Math.max(0, Number($('run').value) || 0),
    periodMs: $('test').checked ? 60000 : 3600000,
    tab: TAB,
    seed: crypto.getRandomValues(new Uint32Array(1))[0],
    t0: Date.now(),
    base: location.href,
  };
  S.cfg = { ...cfg };
  S.started = true;
  for (const el of document.querySelectorAll('#f input, #f select')) el.disabled = true;
  $('bStart').disabled = true;
  $('bStop').disabled = false;
  takeLock();
  try {
    worker = await makeWorker();
  } catch (e) {
    return fail(e.message);
  }
  worker.onmessage = onWorker;
  if (cfg.context === 'worker') {
    worker.postMessage({ type: 'start', role: 'link', cfg: { ...cfg, token: typed } });
    worker.postMessage({ type: 'vis', hidden: document.visibilityState === 'hidden' });
  } else {
    const buf = pageBuffer(cfg);
    run = startRun({ ...cfg, token: typed, feedSrc: buf.src }, { hiddenMs: hiddenNow, record: onRecord, done: onDone });
    pageFeed = buf;
    worker.postMessage({ type: 'start', role: 'gen', seed: cfg.seed, rate: cfg.rate, t0: cfg.t0 });
  }
  typed = null;
  $('state').textContent = `Running: ${cfg.binding} in the ${cfg.context === 'page' ? 'page' : 'worker'}, ${fmtB(cfg.rate)}/s.`;
}

// context=page: the lines the worker made, kept from the lowest acknowledged byte up (at most 64 MiB; anything
// older is regenerated, which the feed allows).
let pageFeed = null;
function pageBuffer(cfg) {
  const sched = makeSchedule({ rate: cfg.rate });
  const CAP = 64 * 1024 * 1024;
  let buf = new Uint8Array(1 << 20);
  let start = 0;
  let end = 0;
  const B = {
    regenerated: 0,
    push(off, bytes) {
      if (off !== end) return void (B.gap = (B.gap || 0) + 1); // never expected: the worker sends in order
      if (end + bytes.length - start > CAP) {
        const keep = Math.floor(CAP / 2);
        const cut = end - start - keep;
        buf.copyWithin(0, cut, end - start);
        start += cut;
      }
      if (end + bytes.length - start > buf.length) {
        const nb = new Uint8Array(Math.min(CAP, Math.max(buf.length * 2, end + bytes.length - start)));
        nb.set(buf.subarray(0, end - start));
        buf = nb;
      }
      buf.set(bytes, end - start);
      end += bytes.length;
    },
    trim(acked) {
      if (acked > start && acked - start > buf.length / 2) {
        buf.copyWithin(0, acked - start, end - start);
        start = acked;
      }
    },
    src: {
      available: () => end,
      read(off, len) {
        if (off >= start && off + len <= end) return buf.slice(off - start, off - start + len);
        B.regenerated += len;
        return bytesAt(cfg.seed >>> 0, off, len);
      },
      timeOf: (off) => cfg.t0 + sched.timeOf(off),
    },
  };
  return B;
}

let lastPaint = 0;
function onWorker(e) {
  const m = e.data;
  if (m.type === 'chunk' || m.type === 'tick') {
    if (m.type === 'chunk') pageFeed.push(m.off, new Uint8Array(m.buf));
    if (!run) return;
    run.tick();
    pageFeed.trim(run.link.state.files[0].acked);
    const t = Date.now();
    if (document.visibilityState === 'visible' && t - lastPaint >= 1000) {
      lastPaint = t;
      paint(run.status());
    }
  } else if (m.type === 'status') {
    paint(m.status);
    if (m.records) for (const r of m.records.slice(S.records.length)) onRecord(r);
  } else if (m.type === 'record') onRecord(m.rec);
  else if (m.type === 'done') onDone(m);
  else if (m.type === 'error') fail('worker: ' + m.message);
}

function onRecord(rec) {
  if (S.records.some((r) => r.kind === rec.kind && r.n === rec.n)) return;
  S.records.push(rec);
  const tr = document.createElement('tr');
  const cells = [
    rec.kind === 'final' ? 'end' : rec.n,
    fmtB(rec.durable),
    fmtB(rec.durableDelta),
    `${rec.drops}${rec.drops ? ' (' + Object.entries(rec.dropWhy).map(([k, v]) => `${k}×${v}`).join(', ') + ')' : ''}`,
    rec.resumeMs.join(', '),
    fmtB(rec.resent),
    fmt3(rec.ackInterval),
    fmt3(rec.genToAck),
    rec.catchup.map((c) => c.rate).join(', '),
    rec.hiddenMs ? Math.round(rec.hiddenMs / 1000) + ' s' : '',
  ];
  for (const c of cells) tr.appendChild(document.createElement('td')).textContent = String(c);
  $('recs').tBodies[0].appendChild(tr);
}

function paint(st) {
  S.status = st;
  if (document.visibilityState !== 'visible') return;
  const rows = [
    ['state', `${st.state}, connection ${st.phase}`],
    ['route', st.route + (st.switches ? ` (switched ${st.switches}×)` : '')],
    ['made', fmtB(st.made)],
    ['durable (acknowledged)', fmtB(st.durable)],
    ['backlog', fmtB(st.backlog)],
    ['drops', st.drops + (st.lastDrop ? ` (last: ${st.lastDrop.code} ${st.lastDrop.reason})` : '')],
    ['last resumes, ms', st.resumes.join(', ')],
    ['sent twice', fmtB(st.resent)],
    ['ACK interval p50 (last 600)', st.ackP50 === null ? '' : st.ackP50 + ' ms'],
    ['Web Lock', S.lock],
    ['up', Math.round(st.upMs / 1000) + ' s'],
  ];
  const tb = $('now').tBodies[0];
  tb.textContent = '';
  for (const [k, v] of rows) {
    const tr = tb.insertRow();
    tr.insertCell().textContent = k;
    tr.insertCell().textContent = v;
  }
}

function onDone(d) {
  const st = d.status || (run && run.status());
  if (st) paint(st);
  for (const r of d.records || []) onRecord(r);
  S.done = { report: d.report, records: d.records, switches: d.switches, routes: d.routes, why: d.why, regenerated: pageFeed ? pageFeed.regenerated : null, hiddenMs: hiddenNow() };
  if (releaseLock) releaseLock();
  if (worker) worker.terminate();
  worker = null;
  $('bStop').disabled = true;
  $('bSave').disabled = false;
  const r = d.report;
  const ok = r.stopReason === 'stopped';
  $('state').className = 'box ' + (ok ? 'good' : 'bad');
  $('state').textContent = `Ended (${r.stopReason}). Durable ${fmtB(r.files[0].acked)} of ${fmtB(r.files[0].available)}, ${r.drops} drops, ${fmtB(r.resent)} sent twice, results file ${fmtB(r.files[1].acked)} at the receiver.`;
}

// ---------------------------------------------------------------- controls
$('bStart').addEventListener('click', () => {
  const typed = $('token').value || fragToken;
  fragToken = null;
  if (!typed) return fail('Type the token first.');
  start(typed);
});
$('bStop').addEventListener('click', () => {
  $('bStop').disabled = true;
  $('state').textContent = 'Stopping: waiting until everything is acknowledged (60 s at most).';
  if (run) run.stop('stopped by hand');
  else if (worker) worker.postMessage({ type: 'stop', why: 'stopped by hand' });
});
$('bSave').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ cfg: S.cfg, done: S.done, visibility: S.visibility }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `feed-${S.cfg.binding}-${S.cfg.context}-${TAB}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});
document.addEventListener('visibilitychange', () => {
  const hidden = document.visibilityState === 'hidden';
  S.visibility.push({ at: new Date().toISOString(), state: document.visibilityState });
  if (hidden && hiddenSince === null) hiddenSince = Date.now();
  if (!hidden && hiddenSince !== null) {
    hiddenMs += Date.now() - hiddenSince;
    hiddenSince = null;
  }
  if (worker && S.cfg && S.cfg.context === 'worker') worker.postMessage({ type: 'vis', hidden });
  if (!hidden && run) paint(run.status());
});
window.addEventListener('pagehide', () => S.visibility.push({ at: new Date().toISOString(), state: 'pagehide' }));
if (document.wasDiscarded) warn('The browser discarded this tab while it was hidden and loaded it again: the run in it is gone.');
if (q.get('auto') === '1' && fragToken) $('bStart').click();
