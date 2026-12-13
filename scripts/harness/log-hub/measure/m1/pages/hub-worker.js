// The hub's dedicated worker: its own channel object, its own 1 s ticker, its own POST to the kit's server.
importScripts('recv.js');
let cfg = null, R = null, posts = 0, postErr = 0;
const T = new M1.Ticker();
const lock = { grantedAt: null };
const snap = () => ({ id: cfg.id, gen: cfg.gen, where: 'worker', t: Date.now(), recv: R ? R.snapshot() : null, timer: T.snapshot(), lock,
  heap: performance.memory ? performance.memory.usedJSHeapSize : null, posts, postErr });
onmessage = (e) => {
  const m = e.data;
  if (m.c === 'init') {
    cfg = m;
    if (m.recv) R = new M1.Receiver(m.chan, 'worker');
    if (m.lock) navigator.locks.request(m.lockName, () => { lock.grantedAt = Date.now(); postMessage({ c: 'lock', t: lock.grantedAt }); return new Promise(() => {}); });
    setInterval(() => {
      posts++;
      fetch(`/report?id=${encodeURIComponent(cfg.id)}&from=worker&gen=${cfg.gen}`, { method: 'POST', body: JSON.stringify(snap()) }).catch(() => { postErr++; });
    }, m.post);
  } else if (m.c === 'snap') postMessage({ c: 'snap', k: m.k, snap: snap() });
  else if (m.c === 'counts') postMessage({ c: 'counts', k: m.k, counts: R ? R.counts() : null });
  else if (m.c === 'busy') {
    if (R) R.window(m.ms);
    const end = performance.now() + m.ms;
    while (performance.now() < end);
    postMessage({ c: 'busy', k: m.k });
  }
};
