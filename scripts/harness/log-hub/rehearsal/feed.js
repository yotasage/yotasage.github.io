// The browser feed's page (step N3b). Options from the form or the query (binding, context, rate, from, until, light,
// to, to2, fails, run, test, auto; from/until/light: the daily window of the lab run, feed-gen.mjs makeSchedule); the token from the form, or from the fragment (#token=...) for headless runs, never from the query.
// The page holds a Web Lock for the whole run. context=worker: the link runs in a blob: worker and the page does
// nothing while hidden; context=page: the link runs here, fed and clocked by the generator worker's messages.
// window.feedState is what ui.mjs reads.

import { parseToken } from './link-core.mjs';
import { startRun, pageBuffer, mono, localNow } from './feed-run.mjs';
import { dayMs, hhmm, dailyWindow, bytesPerDay } from './feed-gen.mjs';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
let badTime = null; // a from/until in the address that is not a time: Start stays off (below)
const KEYS = ['binding', 'context', 'rate', 'from', 'until', 'light', 'to', 'to2', 'fails', 'run'];
const TAB = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
const S = (window.feedState = { tab: TAB, started: false, status: null, records: [], done: null, error: null, lock: 'not asked', visibility: [], cfg: null });

// ---------------------------------------------------------------- the token: form or fragment, never the query
// The fragment is for headless runs with throwaway profiles only: the browser may keep the first address in its
// history database and in the navigation timing entry even after replaceState.
let fragToken = null;
let refused = false;
if (q.has('token')) {
  q.delete('token');
  history.replaceState(null, '', location.pathname + (q.size ? '?' + q : ''));
  refused = true;
}
if (location.hash.startsWith('#token=')) {
  const raw = location.hash.slice(7);
  history.replaceState(null, '', location.pathname + location.search); // out of the address bar at once
  try {
    fragToken = decodeURIComponent(raw);
  } catch {
    fragToken = null;
  }
}
for (const k of KEYS) if (q.has(k)) $(k).value = q.get(k);
// A time field takes only "HH:MM" (or with seconds): "7:05" from the address would leave it empty and the tab at the
// full rate all day, so the address's times are read as dayMs does and written back padded.
for (const k of ['from', 'until']) {
  if (!q.has(k)) continue;
  const ms = dayMs(q.get(k));
  $(k).value = ms === null ? '' : hhmm(ms);
  if (ms === null && q.get(k).trim()) badTime = `${k}=${q.get(k)} is not a time of day (00:00 to 23:59)`;
}
$('test').checked = q.get('test') === '1';

function warn(text) {
  $('warn').hidden = false;
  $('warn').textContent = text;
  $('warn').className = 'box bad';
}
if (refused) {
  warn('A token was in the address (?token=): it has reached the server, so it is refused and Start stays off. Make a new token, and type it here.');
  $('bStart').disabled = true;
}
// A refused connection (an address the page's CSP does not name) is shown, not only counted as a failed open.
document.addEventListener('securitypolicyviolation', (e) => fail(`The page's CSP refused ${e.blockedURI} (${e.violatedDirective}).`));
const fmtB = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : n >= 1e3 ? (n / 1e3).toFixed(1) + ' kB' : n + ' B');
const fmt3 = (s) => (s && s.n ? `${s.p50} / ${s.p99} / ${s.max}` : '');

// ---------------------------------------------------------------- hidden time, the lock
let hiddenMs = 0;
let hiddenSince = document.visibilityState === 'hidden' ? mono() : null;
const hiddenNow = () => hiddenMs + (hiddenSince !== null ? mono() - hiddenSince : 0);
let worker = null;
let releaseLock = null;

function dropLock() {
  if (releaseLock) releaseLock();
  releaseLock = null;
}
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

// The daily window from the form: full rate from `from` until `until` (this computer's local time), `light` bytes a
// second otherwise. Both times empty (or equal): the full rate all day, as before.
function windowOf() {
  const from = dayMs($('from').value);
  const until = dayMs($('until').value);
  if (from === null || until === null || !dailyWindow(from, until)) return null;
  const raw = $('light').value.trim();
  const l = raw === '' ? 2 : Number(raw);
  return { from, until, light: Number.isFinite(l) ? Math.max(1, l) : 2 };
}
// Only one of the two times, or a time that is not one: the plan says so and Start stays off, so a tab never runs at
// the full rate all day by mistake.
function windowProblem() {
  if (badTime) return badTime;
  const a = $('from').value.trim();
  const b = $('until').value.trim();
  if ((a === '') !== (b === '')) return 'set both times of the window, or neither';
  if (a && dayMs(a) === dayMs(b)) return 'the window starts and ends at the same time';
  return null;
}
const fmtRate = (r) => (r >= 1000 ? fmtB(r) + '/s' : `${+r.toFixed(r < 10 ? 1 : 0)} B/s`);
function rateText(cfg) {
  if (!cfg.win) return `${fmtRate(cfg.rate)} all day (about ${((cfg.rate * 86400) / 1e9).toFixed(2)} GB a day)`;
  const w = dailyWindow(cfg.win.from, cfg.win.until);
  const gb = bytesPerDay({ rate: cfg.rate, light: cfg.win.light, len: w.len }) / 1e9;
  return `${fmtRate(cfg.rate)} from ${hhmm(w.from)} to ${hhmm(w.until)} (this computer's time), ${fmtRate(cfg.win.light)} otherwise (about ${gb.toFixed(2)} GB a day)`;
}
function showPlan() {
  if (S.started && !S.done) return;
  const rate = Math.max(128, Number($('rate').value) || 92000);
  const bad = windowProblem();
  $('plan').textContent = bad ? `Plan: not valid: ${bad}.` : 'Plan: ' + rateText({ rate, win: windowOf() }) + '.';
  $('plan').className = bad ? 'bad' : 'muted';
  if (!refused) $('bStart').disabled = !!bad;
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
  // The CSP of /feed names only the addresses and binding of the page's query: a different choice in the form
  // reloads the page with it in the query (the token is not carried: type it again).
  const want = { binding: $('binding').value, to: $('to').value.trim(), to2: $('to2').value.trim() };
  const has = { binding: q.get('binding') || 'ws', to: (q.get('to') || '').trim(), to2: (q.get('to2') || '').trim() };
  if (want.binding !== has.binding || want.to !== has.to || want.to2 !== has.to2) {
    for (const k of KEYS) {
      const v = $(k).value.trim();
      if (v) q.set(k, v);
      else q.delete(k);
    }
    if ($('test').checked) q.set('test', '1');
    location.replace(location.pathname + '?' + q);
    return;
  }
  const cfg = {
    binding: $('binding').value === 'post' ? 'post' : 'ws',
    context: $('context').value === 'page' ? 'page' : 'worker',
    rate: Math.max(128, Number($('rate').value) || 92000),
    win: windowOf(),
    to: $('to').value.trim(),
    to2: $('to2').value.trim(),
    fails: Math.max(0, Number($('fails').value) || 0), // 0: feed-run's default (3 on ws, 1 on post)
    runSec: Math.max(0, Number($('run').value) || 0),
    periodMs: $('test').checked ? 60000 : 3600000,
    tab: TAB,
    seed: crypto.getRandomValues(new Uint32Array(1))[0],
    t0: mono(),
    base: location.origin, // the origin only: nothing of the address's query or fragment
  };
  // A run after an earlier one in the same page (Start is enabled again when a run ends, notes-O3.md): a fresh table.
  if (S.done) {
    S.records = [];
    S.done = S.status = S.error = null;
    $('recs').tBodies[0].replaceChildren();
    $('warn').hidden = true;
  }
  S.cfg = { ...cfg };
  S.started = true;
  for (const el of document.querySelectorAll('#f input, #f select')) el.disabled = true;
  $('bStart').disabled = true;
  $('bStop').disabled = false;
  takeLock();
  try {
    worker = await makeWorker();
  } catch (e) {
    dropLock();
    $('bStop').disabled = true;
    return fail(e.message);
  }
  worker.onmessage = onWorker;
  if (cfg.context === 'worker') {
    worker.postMessage({ type: 'start', role: 'link', cfg: { ...cfg, t0: undefined, token: typed } }); // t0 on the worker's own clock
    worker.postMessage({ type: 'vis', hidden: document.visibilityState === 'hidden' });
  } else {
    if (cfg.win) cfg.win.local0 = localNow() - (mono() - cfg.t0); // the local time at t0, shared by page and worker
    const buf = pageBuffer({ seed: cfg.seed, rate: cfg.rate, win: cfg.win, t0: cfg.t0 });
    run = startRun({ ...cfg, token: typed, feedSrc: buf.src }, { hiddenMs: hiddenNow, record: onRecord, done: onDone });
    pageFeed = buf;
    worker.postMessage({ type: 'start', role: 'gen', seed: cfg.seed, rate: cfg.rate, win: cfg.win, t0: cfg.t0 });
  }
  typed = null;
  $('state').textContent = `Running: ${cfg.binding} in the ${cfg.context === 'page' ? 'page' : 'worker'}, ${rateText(cfg)}.`;
}

let pageFeed = null; // context=page: feed-run.mjs's pageBuffer
let lastPaint = 0;
function onWorker(e) {
  try {
    handle(e.data);
  } catch (err) {
    fail('page: ' + ((err && err.message) || err));
  }
}
function handle(m) {
  if (m.type === 'chunk' || m.type === 'tick') {
    if (m.type === 'chunk') pageFeed.push(m.off, new Uint8Array(m.buf));
    if (!run) return;
    run.tick();
    pageFeed.trim(run.link.state.files[0].acked);
    const t = mono();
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
    ['rate now', st.rateNow === undefined ? '' : fmtRate(st.rateNow)],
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
  S.done = { report: d.report, records: d.records, switches: d.switches, routes: d.routes, drops: d.drops, why: d.why, regenerated: pageFeed ? pageFeed.regenerated : null, skips: pageFeed ? pageFeed.skips : null, hiddenMs: Math.round(hiddenNow()) };
  dropLock();
  if (worker) worker.terminate();
  worker = null;
  $('bStop').disabled = true;
  $('bSave').disabled = false;
  // Start again without a reload (a new run makes new files; the token is typed again): not after a refused ?token=.
  if (!refused) {
    for (const el of document.querySelectorAll('#f input, #f select')) el.disabled = false;
    $('bStart').disabled = false;
  }
  const r = d.report;
  const ok = r.stopReason === 'stopped';
  $('state').className = 'box ' + (ok ? 'good' : 'bad');
  $('state').textContent = `Ended (${r.stopReason}). Durable ${fmtB(r.files[0].acked)} of ${fmtB(r.files[0].available)}, ${r.drops} drops, ${fmtB(r.resent)} sent twice, results file ${fmtB(r.files[1].acked)} at the receiver.`;
}

// ---------------------------------------------------------------- controls
$('bStart').addEventListener('click', () => {
  const bad = windowProblem();
  if (bad) return fail(`The window is not valid: ${bad}.`);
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
  if (hidden && hiddenSince === null) hiddenSince = mono();
  if (!hidden && hiddenSince !== null) {
    hiddenMs += mono() - hiddenSince;
    hiddenSince = null;
  }
  if (worker && S.cfg && S.cfg.context === 'worker') worker.postMessage({ type: 'vis', hidden });
  if (!hidden && run) paint(run.status());
});
window.addEventListener('pagehide', () => S.visibility.push({ at: new Date().toISOString(), state: 'pagehide' }));
for (const k of ['rate', 'from', 'until', 'light'])
  $(k).addEventListener('input', () => {
    if (k === 'from' || k === 'until') badTime = null; // typed again: the field's own value counts now
    showPlan();
  });
showPlan();
if (document.wasDiscarded) warn('The browser discarded this tab while it was hidden and loaded it again: the run in it is gone.');
if (q.get('auto') === '1' && fragToken) $('bStart').click();
