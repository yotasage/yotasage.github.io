// The scratch source page. Query: id, chan, lock=0 (no lock), auto=1 with rate, size, count (start at once, for a plainly opened window).
(() => {
  'use strict';
  const q = new URLSearchParams(location.search);
  const id = q.get('id') || 's1', chan = q.get('chan') || 'm1';
  const gen = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  document.title = id;
  const ev = [{ t: Date.now(), e: 'load', vis: document.visibilityState, wasDiscarded: !!document.wasDiscarded }];
  for (const n of ['visibilitychange', 'freeze', 'resume']) document.addEventListener(n, () => ev.push({ t: Date.now(), e: n, vis: document.visibilityState }));
  const lock = { name: 'loghub-source-' + id, grantedAt: null };
  if (q.get('lock') !== '0') navigator.locks.request(lock.name, () => { lock.grantedAt = Date.now(); return new Promise(() => {}); });
  const bc = new BroadcastChannel(chan);
  const W = new Worker('source-worker.js');
  let k = 0;
  const pend = new Map();
  W.onmessage = (e) => {
    const m = e.data;
    if (m.c === 'post') { bc.postMessage(m.msg); return; }
    const f = pend.get(m.k);
    if (f) { pend.delete(m.k); f(m); }
  };
  const ask = (c) => new Promise((res) => {
    const n = ++k;
    pend.set(n, res);
    W.postMessage({ c, k: n });
    setTimeout(() => { if (pend.delete(n)) res(null); }, 5000);
  });
  const page = () => ({ vis: document.visibilityState, events: ev.slice(-100), lock, heap: performance.memory ? performance.memory.usedJSHeapSize : null });
  W.postMessage({ c: 'init', id, gen, chan, post: 5000 });
  window.__src = {
    ready: true,
    /** { label, rate (0 = full speed), size, count (0 = until stop), from: 'worker'|'page', startAt (Date.now() time), chunk } */
    start(o) { W.postMessage({ c: 'start', ...o }); return true; },
    stop: async () => ({ ...((await ask('stop'))?.stats ?? {}), page: page() }),
    stats: async () => ({ ...((await ask('stats'))?.stats ?? {}), page: page() }),
  };
  if (q.get('auto')) window.__src.start({ rate: +(q.get('rate') || 100), size: +(q.get('size') || 1000), count: +(q.get('count') || 0) });
  setInterval(async () => { const s = await window.__src.stats(); document.getElementById('o').textContent = `${id} ${document.visibilityState} sent ${s.sent ?? 0}`; }, 5000);
})();
