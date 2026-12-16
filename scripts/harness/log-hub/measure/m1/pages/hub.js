// The scratch hub page. Query: id, chan, recv=page|worker|both, lock=0|page|worker (1 = page), lockName, post (ms).
(() => {
  'use strict';
  const q = new URLSearchParams(location.search);
  const cfg = { id: q.get('id') || 'hub', chan: q.get('chan') || 'm1', recv: q.get('recv') || 'both', lock: q.get('lock') || '0',
    lockName: q.get('lockName') || 'loghub-alive', post: +(q.get('post') || 5000) };
  if (cfg.lock === '1') cfg.lock = 'page';
  const gen = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  document.title = cfg.id;
  const ev = [{ t: Date.now(), e: 'load', vis: document.visibilityState, wasDiscarded: !!document.wasDiscarded }];
  for (const n of ['visibilitychange', 'freeze', 'resume']) document.addEventListener(n, () => ev.push({ t: Date.now(), e: n, vis: document.visibilityState }));
  for (const n of ['pagehide', 'pageshow']) addEventListener(n, (e) => ev.push({ t: Date.now(), e: n, persisted: !!e.persisted, vis: document.visibilityState }));
  const R = /page|both/.test(cfg.recv) ? new M1.Receiver(cfg.chan, 'page') : null;
  const T = new M1.Ticker();
  const lock = { where: cfg.lock, name: cfg.lockName, requestedAt: null, grantedAt: null };
  if (cfg.lock === 'page') { lock.requestedAt = Date.now(); navigator.locks.request(cfg.lockName, () => { lock.grantedAt = Date.now(); return new Promise(() => {}); }); }
  const W = new Worker('hub-worker.js');
  let k = 0, posts = 0, postErr = 0;
  const pend = new Map();
  W.onmessage = (e) => {
    const m = e.data;
    if (m.c === 'lock') { lock.grantedAt = m.t; return; }
    const f = pend.get(m.k);
    if (f) { pend.delete(m.k); f(m); }
  };
  const ask = (c, extra, ms) => new Promise((res) => {
    const n = ++k;
    pend.set(n, res);
    W.postMessage({ c, k: n, ...extra });
    setTimeout(() => { if (pend.delete(n)) res(null); }, ms);
  });
  if (cfg.lock === 'worker') lock.requestedAt = Date.now();
  W.postMessage({ c: 'init', id: cfg.id, gen, chan: cfg.chan, recv: /worker|both/.test(cfg.recv), lock: cfg.lock === 'worker', lockName: cfg.lockName, post: cfg.post });
  const busy = { done: 0, log: [] };
  const snap = () => ({ id: cfg.id, gen, where: 'page', t: Date.now(), cfg, vis: document.visibilityState,
    notif: typeof Notification === 'function' ? Notification.permission : 'none', wasDiscarded: !!document.wasDiscarded, events: ev.slice(-300), lock,
    recv: R ? R.snapshot() : null, timer: T.snapshot(), heap: performance.memory ? performance.memory.usedJSHeapSize : null, busy, posts, postErr });
  const post = (keepalive) => fetch(`/report?id=${encodeURIComponent(cfg.id)}&from=page&gen=${gen}`, { method: 'POST', body: JSON.stringify(snap()), keepalive }).catch(() => { postErr++; });
  // At freeze and at resume too: a frozen page that never answers again has then told the server that it froze.
  document.addEventListener('freeze', () => post(true));
  document.addEventListener('resume', () => post(false));
  setInterval(() => {
    posts++;
    post(false);
    document.getElementById('o').textContent = `${cfg.id} ${document.visibilityState} page ${JSON.stringify(R ? R.counts() : null)}`;
  }, cfg.post);
  window.__hub = {
    cfg, ready: true, snap,
    full: async () => ({ page: snap(), worker: (await ask('snap', {}, 5000))?.snap ?? null }),
    quick: async () => ({ p: R ? R.counts() : null, w: (await ask('counts', {}, 3000))?.counts ?? null, busyDone: busy.done }),
    /** A synchronous loop of `ms` on the page or in the worker; returns at once, `busy.done` counts the finished ones. */
    busy(ms, where) {
      const rec = { where, ms, at: Date.now(), end: null };
      busy.log.push(rec);
      if (where === 'worker') ask('busy', { ms }, ms + 60000).then(() => { rec.end = Date.now(); busy.done++; });
      else {
        // The next task, through a MessageChannel: a timer of a hidden page would start up to a second late.
        const mc = new MessageChannel();
        mc.port1.onmessage = () => { rec.at = Date.now(); if (R) R.window(ms); const e = performance.now() + ms; while (performance.now() < e); rec.end = Date.now(); busy.done++; };
        mc.port2.postMessage(0);
      }
      return true;
    },
  };
})();
