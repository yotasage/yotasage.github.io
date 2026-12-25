// The browser feed's worker (step N3b), started by feed.js from a blob: URL that imports this file. Two roles:
// 'gen'  (context=page): makes the feed's lines on its own timer and posts them to the page, whose link sends them;
//        every 100 ms a message, which is also the page link's clock (a worker timer is not throttled in a hidden tab).
//        At most 4 MiB a message; after a long sleep it skips ahead to the newest 32 MiB (the page regenerates the
//        range it skipped if the link ever reads it), so a frozen tab that wakes never allocates hours of feed.
// 'link' (context=worker): the whole link here (feed-run.mjs); the page only shows what this sends while it is visible.

import { bytesAt, makeSchedule } from './feed-gen.mjs';
import { startRun, mono } from './feed-run.mjs';

const TICK_MS = 100;
const CHUNK = 4 * 1024 * 1024;
const BEHIND = 32 * 1024 * 1024;
let timer = null;
let hidden = false;
let hiddenMs = 0;
let hiddenSince = null;
let run = null;
let lastStatus = 0;

const hiddenNow = () => hiddenMs + (hiddenSince !== null ? mono() - hiddenSince : 0);
const report = (message) => self.postMessage({ type: 'error', message: String(message).slice(0, 300) });
self.addEventListener('securitypolicyviolation', (e) => report(`CSP refused ${e.blockedURI} (${e.violatedDirective})`));

function startGen(m) {
  const sched = makeSchedule({ rate: m.rate, win: m.win || null });
  let sent = 0;
  timer = setInterval(() => {
    const want = sched.bytesBy(mono() - m.t0);
    if (want - sent > BEHIND) sent = want - BEHIND; // skipped: whole lines, as both ends are
    if (want <= sent) return void self.postMessage({ type: 'tick' });
    while (sent < want) {
      const n = Math.min(CHUNK, want - sent);
      const b = bytesAt(m.seed >>> 0, sent, n);
      self.postMessage({ type: 'chunk', off: sent, buf: b.buffer }, [b.buffer]);
      sent += n;
    }
  }, TICK_MS);
}

function startLink(m) {
  const cfg = { ...m.cfg };
  m.cfg.token = null;
  run = startRun(cfg, {
    hiddenMs: hiddenNow,
    record: (rec) => {
      if (!hidden) self.postMessage({ type: 'record', rec });
    },
    done: (d) => {
      clearInterval(timer);
      timer = null;
      self.postMessage({ type: 'done', ...d, status: run.status() });
    },
  });
  timer = setInterval(() => {
    try {
      run.tick();
    } catch (e) {
      report('tick: ' + (e && e.message));
    }
    const t = mono();
    // Nothing for the page's main thread while the tab is hidden: status only when it is visible.
    if (!hidden && t - lastStatus >= 1000) {
      lastStatus = t;
      self.postMessage({ type: 'status', status: run.status() });
    }
  }, TICK_MS);
  run.tick();
}

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'start' && m.role === 'gen' && !timer) startGen(m);
    else if (m.type === 'start' && m.role === 'link' && !timer) startLink(m);
    else if (m.type === 'vis') {
      if (m.hidden && hiddenSince === null) hiddenSince = mono();
      if (!m.hidden && hiddenSince !== null) {
        hiddenMs += mono() - hiddenSince;
        hiddenSince = null;
      }
      hidden = m.hidden;
      if (!hidden && run) self.postMessage({ type: 'status', status: run.status(), records: run.records });
    } else if (m.type === 'stop') {
      if (run) run.stop(m.why || 'stopped');
      else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    }
  } catch (err) {
    report((err && err.message) || err);
  }
};
self.postMessage({ type: 'ready' });
