// The browser feed's worker (step N3b), started by feed.js from a blob: URL that imports this file. Two roles:
// 'gen'  (context=page): makes the feed's lines on its own timer and posts them to the page, whose link sends them;
//        every 100 ms a message, which is also the page link's clock (a worker timer is not throttled in a hidden tab).
// 'link' (context=worker): the whole link here (feed-run.mjs); the page only shows what this sends while it is visible.

import { bytesAt, makeSchedule } from './feed-gen.mjs';
import { startRun } from './feed-run.mjs';

const TICK_MS = 100;
let timer = null;
let hidden = false;
let hiddenMs = 0;
let hiddenSince = null;
let run = null;
let lastStatus = 0;

const hiddenNow = () => hiddenMs + (hiddenSince !== null ? Date.now() - hiddenSince : 0);

function startGen(m) {
  const sched = makeSchedule({ rate: m.rate });
  let sent = 0;
  timer = setInterval(() => {
    const want = sched.bytesBy(Date.now() - m.t0);
    if (want > sent) {
      const b = bytesAt(m.seed >>> 0, sent, want - sent);
      self.postMessage({ type: 'chunk', off: sent, buf: b.buffer }, [b.buffer]);
      sent = want;
    } else self.postMessage({ type: 'tick' });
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
    run.tick();
    const t = Date.now();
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
      if (m.hidden && hiddenSince === null) hiddenSince = Date.now();
      if (!m.hidden && hiddenSince !== null) {
        hiddenMs += Date.now() - hiddenSince;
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
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  }
};
self.postMessage({ type: 'ready' });
