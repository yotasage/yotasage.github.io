// The source's dedicated worker: its timer drives the posting, so a throttled page timer does not slow it.
let cfg = null, bc = null, run = null, posts = 0, postErr = 0;
const now = () => performance.timeOrigin + performance.now();
const r1 = (x) => Math.round(x * 10) / 10;
function begin(o) {
  if (run && !run.done) run.finish();
  const r = run = { label: o.label || cfg.id, rate: o.rate || 0, size: o.size || 0, count: o.count || 0, from: o.from || 'worker', chunk: o.chunk || 50, sent: 0,
    tStart: 0, tEnd: 0, postMax: 0, postSum: 0, gapMax: 0, over50: 0, over1000: 0, ticks: 0, errors: [], mins: [], m: 0, mgap: 0, stopped: false, done: false, timer: null };
  const pad = 'x'.repeat(r.size);
  const out = (msg) => { if (r.from === 'page') postMessage({ c: 'post', msg }); else bc.postMessage(msg); };
  const emit = (n) => {
    for (let i = 0; i < n; i++) {
      const a = performance.now();
      try { out({ t: 'd', src: r.label, seq: r.sent, ts: performance.timeOrigin + a, pad }); } catch (e) { if (r.errors.length < 5) r.errors.push(String(e)); }
      r.sent++;
      const d = performance.now() - a;
      r.postSum += d;
      if (d > r.postMax) r.postMax = d;
    }
  };
  let last = 0;
  const tick = () => {
    const t = now(), g = t - last, m = Math.floor((t - r.tStart) / 60000);
    last = t; r.ticks++;
    if (m !== r.m) { r.mins.push({ m: r.m, gap: r1(r.mgap), sent: r.sent }); r.m = m; r.mgap = 0; }
    if (g > r.gapMax) r.gapMax = g;
    if (g > r.mgap) r.mgap = g;
    if (g > 50) r.over50++;
    if (g > 1000) r.over1000++;
    return t;
  };
  r.finish = () => {
    if (r.done) return;
    r.done = true; r.tEnd = now();
    if (r.timer) clearInterval(r.timer);
    try { out({ t: 'end', src: r.label, sent: r.sent }); } catch {}
  };
  const go = () => {
    r.tStart = last = now();
    if (r.rate > 0) {
      r.timer = setInterval(() => {
        if (r.stopped) return r.finish();
        const t = tick();
        let due = Math.floor(((t - r.tStart) * r.rate) / 1000) + 1;
        if (r.count && due > r.count) due = r.count;
        if (due > r.sent) emit(due - r.sent);
        if (r.count && r.sent >= r.count) r.finish();
      }, o.tick || 10);
    } else {
      // Full speed: `chunk` messages a task, the next task through a MessageChannel (no 4 ms clamp), so a stop still gets in.
      const mc = new MessageChannel();
      mc.port1.onmessage = () => {
        if (r.stopped || r.done) return r.finish();
        tick();
        emit(r.count ? Math.min(r.chunk, r.count - r.sent) : r.chunk);
        if (r.count && r.sent >= r.count) return r.finish();
        mc.port2.postMessage(0);
      };
      mc.port2.postMessage(0);
    }
  };
  const wait = (o.startAt || 0) - Date.now();
  if (wait > 0) setTimeout(go, wait); else go();
}
const stats = () => {
  const r = run;
  if (!r) return { id: cfg.id, gen: cfg.gen, t: Date.now(), idle: true };
  return { id: cfg.id, gen: cfg.gen, t: Date.now(), label: r.label, rate: r.rate, size: r.size, count: r.count, from: r.from, sent: r.sent, done: r.done,
    tStart: r1(r.tStart), tEnd: r1(r.tEnd), dur: r.tStart ? r1((r.tEnd || now()) - r.tStart) : 0, postMax: r1(r.postMax), postMean: r.sent ? +(r.postSum / r.sent).toFixed(4) : 0,
    gapMax: r1(r.gapMax), over50: r.over50, over1000: r.over1000, ticks: r.ticks, errors: r.errors, mins: [...r.mins, { m: r.m, gap: r1(r.mgap), sent: r.sent }],
    heap: performance.memory ? performance.memory.usedJSHeapSize : null, posts, postErr };
};
onmessage = (e) => {
  const m = e.data;
  if (m.c === 'init') {
    cfg = m; bc = new BroadcastChannel(m.chan);
    setInterval(() => {
      posts++;
      fetch(`/report?id=${encodeURIComponent(cfg.id)}&from=source&gen=${cfg.gen}`, { method: 'POST', body: JSON.stringify(stats()) }).catch(() => { postErr++; });
    }, m.post);
  } else if (m.c === 'start') begin(m);
  else if (m.c === 'stop') { if (run) { run.stopped = true; run.finish(); } postMessage({ c: 'stats', k: m.k, stats: stats() }); }
  else if (m.c === 'stats') postMessage({ c: 'stats', k: m.k, stats: stats() });
};
