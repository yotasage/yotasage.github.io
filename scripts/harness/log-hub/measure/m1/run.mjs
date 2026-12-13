// The driver of the Log hub plan's measurement kit M1 (M1, M4, M5's quick cases, and `long` for M2, M3, M5, M6).
//   node run.mjs m1|m4|m5|long|versions --browser edge|chrome|firefox [options]     (README.md has them all)
// Real, headed windows with throwaway profiles; every window is closed and every profile removed when a run ends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './server.mjs';
import { launch, sleep, procStats, sampler } from './browsers.mjs';

const PORT = 8800, ORIGIN = `http://127.0.0.1:${PORT}`, DEBUG_PORT = 8802;
const args = process.argv.slice(2), cmd = args[0];
const opt = (name, d) => { const i = args.indexOf('--' + name); return i > 0 ? args[i + 1] : d; };
const key = opt('browser', 'edge');
const POS = opt('pos', '20,20').split(',').map(Number);
const live = [];
const out = { cmd, browser: key, started: new Date().toISOString(), versions: [], rows: [] };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function start(i, o = {}) {
  const br = await launch(key, { port: DEBUG_PORT + i, pos: POS, ...o });
  live.push(br);
  out.versions.push(br.version);
  log(`${br.version} started (pid ${br.pid})`);
  return br;
}
async function waitFor(br, ctx, expr, ms = 20000, step = 250) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await br.ev(ctx, expr, false, Math.min(ms, 30000)); } catch {}
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(step);
  }
}
const hubUrl = (id, o = {}) => `${ORIGIN}/hub.html?${new URLSearchParams({ id, chan: o.chan ?? 'm1', recv: o.recv ?? 'both', lock: o.lock ?? '0', lockName: o.lockName ?? 'loghub-alive', n: String(Date.now()) })}`;
const srcUrl = (id, chan = 'm1') => `${ORIGIN}/source.html?${new URLSearchParams({ id, chan, n: String(Date.now()) })}`;
const win = (i, w = 460, h = 320) => ({ x: POS[0] + i * (w + 10), y: POS[1], w, h });
const must = (v, what) => { if (!v) throw new Error(`${what}: not within its time limit`); return v; };

function table(rows) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
  console.log(cols.map((c, i) => c.padEnd(w[i])).join(' | '));
  console.log(w.map((n) => '-'.repeat(n)).join('-|-'));
  for (const r of rows) console.log(cols.map((c, i) => String(r[c] ?? '').padEnd(w[i])).join(' | '));
}
const ms = (x) => (x == null ? '' : Math.round(x));
/** One receiver's figures for one source label, against what the source says it sent. */
function recvRow(snap, label, src) {
  const s = snap?.recv?.src?.[label];
  if (!s) return { got: 0, missing: src?.sent ?? '?', dup: 0, late: 0 };
  return { got: s.distinct, missing: (src?.sent ?? s.max + 1) - s.distinct, dup: s.dup, late: s.late, jumps: s.jumps, time_ms: src ? ms(s.lastAt - src.tStart) : '',
    lat_p50: s.p50, lat_p99: s.p99, lat_max: ms(s.latMax), gap_max: ms(s.gapMax) };
}
/** Polls the hubs until each wanted receiver has `want[label]` of every label, nothing moved for `stall` ms, or `limit` ms passed. */
async function drain(br, hubs, want, stall = 10000, limit = 300000) {
  const t0 = Date.now();
  let last = '', moved = Date.now();
  for (;;) {
    let all = true, sig = '';
    for (const h of hubs) {
      const qk = await br.ev(h.ctx, '__hub.quick()', false, 8000).catch(() => null);
      const c = qk ? (h.recv === 'page' ? qk.p : qk.w) : null;
      sig += JSON.stringify(c);
      for (const [l, n] of Object.entries(want)) if (!c || c[l] !== n) all = false;
    }
    if (all) return true;
    if (sig !== last) { last = sig; moved = Date.now(); }
    if (Date.now() - moved > stall || Date.now() - t0 > limit) return false;
    await sleep(300);
  }
}

// M1: one source to a hub that receives in a worker and one that receives on the page; then two sources.
async function m1() {
  const n1 = +opt('n1', 10000), n2 = +opt('n2', 2000), n3 = +opt('n3', 200);
  const br = await start(0);
  const s = [await br.open(srcUrl('s1'), { bounds: win(0) })];
  await br.closeStartup();
  const hubs = [{ id: 'hub-worker', recv: 'worker', lock: 'page', ctx: await br.open('about:blank', { bounds: win(1) }) }, { id: 'hub-page', recv: 'page', lock: '0', ctx: await br.open('about:blank', { bounds: win(2) }) }];
  let run = 0;
  const one = async (name, sources, size, count, rate) => {
    run++;
    for (const h of hubs) await br.navigate(h.ctx, hubUrl(h.id, h));
    for (const h of hubs) must(await waitFor(br, h.ctx, 'window.__hub && __hub.ready'), 'hub page');
    for (const c of sources) must(await waitFor(br, c, 'window.__src && __src.ready'), 'source page');
    await sleep(500);
    const smp = sampler(br.tree(), 500);
    await sleep(1500);
    const startAt = Date.now() + 700, labels = sources.map((_, i) => `r${run}s${i + 1}`);
    for (const [i, c] of sources.entries()) await br.ev(c, `__src.start(${JSON.stringify({ label: labels[i], rate, size, count, startAt })})`);
    const ok = await drain(br, hubs, Object.fromEntries(labels.map((l) => [l, count])));
    await sleep(500);
    const st = [];
    for (const c of sources) st.push(await br.ev(c, '__src.stop()'));
    const mem = smp.stop();
    for (const h of hubs) {
      const f = await br.ev(h.ctx, '__hub.full()');
      const snap = h.recv === 'page' ? f.page : f.worker;
      for (const [i, l] of labels.entries()) {
        out.rows.push({ case: name, recv: h.recv, src: `s${i + 1}`, size, sent: st[i].sent, ...recvRow(snap, l, st[i]), send_ms: ms(st[i].dur), post_max: st[i].postMax,
          cross: snap?.recv?.cross ?? '', cross_max_ms: snap?.recv?.crossMax ?? '', vis: f.page.vis, done: ok ? 'yes' : 'STALLED',
          heap_MB: Math.round(((h.recv === 'page' ? f.page.heap : f.worker?.heap) ?? 0) / 1048576), mem_base_MB: mem.baseMB, mem_peak_MB: mem.peakMB });
      }
    }
    (out.detail ??= []).push({ name, sources: st, mem });
    log(`${name}: ${ok ? 'all received' : 'STALLED'}; memory of the browser's processes ${mem.baseMB} -> ${mem.peakMB} MB (top ${mem.top.map((p) => `${p.type} ${p.baseMB}->${p.peakMB}`).join(', ')})`);
  };
  await one('1 kB', s, 1000, n1, 0);
  await one('100 kB', s, 100000, n2, 0);
  await one('1 MB', s, 1000000, n3, 0);
  s.push(await br.open(srcUrl('s2'), { bounds: win(3) }));
  await one('two sources, full speed', s, 1000, n1, 0);
  await one('two sources, 1000/s', s, 1000, 5000, 1000);
}

// M4: the receiving thread in a synchronous loop while a source posts at 100 messages/s, and at full speed.
async function m4() {
  const busyMs = +opt('busy', 30000), only = opt('recv', 'page,worker').split(',');
  const modes = [{ key: 'paced', name: '100/s 1 kB', rate: 100, size: 1000, count: 0 }, { key: 'full1k', name: 'full 1 kB', rate: 0, size: 1000, count: +opt('full1k', 100000) },
    { key: 'full100', name: 'full 100 B', rate: 0, size: 100, count: +opt('full100', 300000) }].filter((m) => opt('modes', 'paced,full1k,full100').split(',').includes(m.key));
  const br = await start(0);
  const src = await br.open(srcUrl('s1'), { bounds: win(0) });
  await br.closeStartup();
  const hub = await br.open('about:blank', { bounds: win(1) });
  let run = 0;
  for (const recv of only) for (const mode of modes) {
    run++;
    const label = `r${run}`;
    await br.navigate(hub, hubUrl('hub-m4', { recv, lock: 'page' }));
    must(await waitFor(br, hub, 'window.__hub && __hub.ready'), 'hub page');
    must(await waitFor(br, src, 'window.__src && __src.ready'), 'source page');
    const before = await br.ev(hub, '__hub.full()');
    const smp = sampler(br.tree(), 1000);
    await sleep(2000);
    if (mode.rate) { await br.ev(src, `__src.start(${JSON.stringify({ label, rate: mode.rate, size: mode.size })})`); await sleep(3000); }
    const t0 = Date.now();
    await br.ev(hub, `__hub.busy(${busyMs}, '${recv}')`);
    if (!mode.rate) await br.ev(src, `__src.start(${JSON.stringify({ label, rate: 0, size: mode.size, count: mode.count, startAt: Date.now() + 300 })})`);
    // What the source sees meanwhile: asked half way.
    await sleep(busyMs / 2);
    const mid = await br.ev(src, '__src.stats()').catch((e) => ({ error: e.message }));
    await sleep(Math.max(0, busyMs + 800 - (Date.now() - t0)));
    must(await waitFor(br, hub, '__hub.quick().then((q) => q.busyDone)', 60000), 'the busy loop');
    if (mode.rate) await sleep(2000);
    const st = await br.ev(src, '__src.stop()');
    const ok = await drain(br, [{ ctx: hub, recv }], { [label]: st.sent }, 15000);
    const f = await br.ev(hub, '__hub.full()');
    const mem = smp.stop();
    const snap = recv === 'page' ? f.page : f.worker, w = snap.recv.win, other = recv === 'page' ? f.worker : f.page;
    out.rows.push({ recv, mode: mode.name, sent: st.sent, queued: w.n, queued_MB: +(w.bytes / 1048576).toFixed(1), ...recvRow(snap, label, st), drain_ms: ms(w.lastAt - w.b),
      src_sent_mid: mid.sent ?? mid.error, src_post_max: st.postMax, src_gap_max: st.gapMax, src_errors: st.errors.length, other_timer_max: ms(other?.timer?.max), done: ok ? 'yes' : 'STALLED',
      heap_MB: `${Math.round((before.page.heap ?? 0) / 1048576)}->${Math.round((f.page.heap ?? 0) / 1048576)}`, mem_MB: `${mem.baseMB}->${mem.peakMB}`, top: mem.top.slice(0, 3).map((p) => `${p.type} ${p.baseMB}->${p.peakMB} (${p.cpuS} s cpu)`).join('; ') });
    (out.detail ??= []).push({ recv, mode, source: st, mid, win: w, mem, busy: f.page.busy });
    log(`${recv} busy, ${mode.name}: sent ${st.sent}, queued ${w.n}, ${ok ? 'all received' : 'STALLED'}, memory ${mem.baseMB} -> ${mem.peakMB} MB`);
  }
}

/** The process a page runs in: the one of this browser's own processes that used the CPU while the page looped for 2 s. */
async function pagePid(br, ctx) {
  const procs = br.tree(), a = procStats(procs.map((p) => p.pid));
  await br.ev(ctx, `__hub.busy(2000, 'page')`);
  await sleep(2800);
  const b = procStats(procs.map((p) => p.pid));
  const d = procs.map((p) => ({ ...p, cpu: (b.get(p.pid)?.cpu ?? 0) - (a.get(p.pid)?.cpu ?? 0) })).sort((x, y) => y.cpu - x.cpu);
  if (d[0].cpu < 1200 || d[1].cpu > d[0].cpu / 2 || d[0].type === 'browser' || d[0].type === 'launcher') throw new Error(`the page's process is not clear: ${JSON.stringify(d.slice(0, 3))}`);
  const cdp = (await br.cdpProcs())?.find((p) => p.id === d[0].pid) ?? null;
  if (cdp && cdp.type !== 'renderer') throw new Error(`CDP calls process ${d[0].pid} a ${cdp.type}`);
  return { pid: d[0].pid, type: d[0].type, cpu_ms: d[0].cpu, cdp: cdp ? cdp.type : 'no CDP' };
}

// M5, the quick cases: a pending exclusive request for the hub's lock, and the hub's tab closed, its process ended, or navigated away.
async function m5() {
  const br = await start(0);
  // A third window stays open throughout: a browser whose last window closes ends.
  await br.open(`${ORIGIN}/blank.html`, { bounds: win(2) });
  await br.closeStartup();
  for (const c of opt('cases', 'close,kill,navigate').split(',')) {
    const hub = await br.open(hubUrl('hub-m5', { lock: 'page' }), { bounds: win(0) });
    must(await waitFor(br, hub, 'window.__hub && __hub.snap().lock.grantedAt'), 'the hub holding its lock');
    const w = await br.open(`${ORIGIN}/waiter.html?id=waiter-${c}`, { bounds: win(1) });
    const before = must(await waitFor(br, w, 'window.__w && __w.state().then((s) => (s.requestedAt && s.q.pending ? s : null))'), 'the pending request');
    await sleep(1000);
    const proc = c === 'kill' ? await pagePid(br, hub) : null;
    const t0 = Date.now();
    if (c === 'close') await br.close(hub);
    else if (c === 'kill') process.kill(proc.pid);
    else await br.navigate(hub, `${ORIGIN}/blank.html`);
    const t1 = Date.now();
    const g = await waitFor(br, w, '__w.state().then((s) => (s.grantedAt ? s : null))', 20000, 100);
    const row = { case: c, probe_before: before.probe, pending_before: before.q.pending, granted: g ? 'yes' : 'NO (20 s)', delay_ms: g ? g.grantedAt - t0 : '', command_ms: t1 - t0,
      process: proc ? `${proc.pid} (${proc.type}, CDP: ${proc.cdp})` : '', after: '' };
    if (c === 'navigate') {
      // Back again: from the back/forward cache (pageshow persisted) or loaded anew?
      await br.ev(hub, 'history.back()').catch(() => {});
      const s = await waitFor(br, hub, 'window.__hub && __hub.snap()', 8000);
      row.after = s ? (s.events[0].t > t0 ? 'back: loaded anew' : `back: kept (${s.events.filter((e) => e.e === 'pageshow').map((e) => `pageshow persisted=${e.persisted}`).join(', ')})`) + `, lock ${s.lock.grantedAt > t0 ? 'held again' : s.lock.grantedAt ? 'still marked held' : 'waiting'}` : 'back: no hub page';
    }
    if (c === 'kill') { await sleep(500); row.after = br.events.filter((e) => e.t >= t0).map((e) => e.e).join(', ') || 'no crash event seen'; }
    out.rows.push(row);
    log(`${c}: ${row.granted}, ${row.delay_ms} ms`);
    await br.close(w).catch(() => {});
    if (c !== 'close') await br.close(hub).catch(() => {});
    await sleep(500);
  }
}

// long: hubs hidden, minimised and covered, with and without the lock and the notification permission, for a set time.
async function long() {
  const minutes = +opt('minutes', 20), rate = +opt('rate', 100), size = +opt('size', 200), recv = opt('recv', 'both'), lockAt = opt('lock-in', 'page');
  const states = opt('states', 'hidden,minimized,covered').split(','), locks = opt('locks', '1,0').split(','), notifs = opt('notif', '1,0').split(',');
  const groups = [];
  for (const [gi, nf] of notifs.entries()) {
    const br = await start(gi, { notif: nf === '1' });
    if (nf === '1') await br.grantNotifications(ORIGIN);
    const X = POS[0] + gi * 600, Y = POS[1], inner = { x: X + 30, y: Y + 30, w: 500, h: 320 }, cover = { x: X, y: Y, w: 560, h: 400 };
    const g = { br, notif: nf, hubs: [], inner, cover };
    const url = (state, lk) => { const id = `${state}-lock${lk}-notif${nf}`; return { id, state, lock: lk, notif: nf, url: hubUrl(id, { chan: 'long', recv, lock: lk === '1' ? lockAt : '0', lockName: `loghub-alive-${id}` }) }; };
    // Minimised and covered hubs first, each a window of its own; the cover window (the source) last, so it lies on top; hidden hubs are its other tabs.
    for (const st of ['minimized', 'covered']) if (states.includes(st)) for (const lk of locks) { const h = url(st, lk); h.ctx = await br.open(h.url, { bounds: inner }); g.hubs.push(h); }
    g.src = await br.open(srcUrl(`src-notif${nf}`, 'long'), { bounds: cover });
    await br.closeStartup();
    must(await waitFor(br, g.src, 'window.__src && __src.ready'), 'source page');
    if (states.includes('hidden')) for (const lk of locks) { const h = url('hidden', lk); h.ctx = await br.openTab(g.src, h.url); g.hubs.push(h); }
    await br.activate(g.src);
    for (const h of g.hubs) must(await waitFor(br, h.ctx, 'window.__hub && __hub.ready'), `hub ${h.id}`);
    // Minimised, and asked back: one window of a first run stayed on the screen after a single request.
    for (const h of g.hubs) if (h.state === 'minimized') for (let i = 0; i < 3; i++) {
      await br.winState(h.ctx, 'minimized').then(() => { h.stateError = undefined; }, (e) => { h.stateError = e.message; });
      await sleep(400);
      if (/^minimized/.test(await br.winInfo(h.ctx).catch(() => ''))) break;
    }
    groups.push(g);
  }
  for (const g of groups) for (const h of g.hubs) {
    h.reached = (await waitFor(g.br, h.ctx, `document.visibilityState === 'hidden'`, 20000)) ? 'yes' : 'NO';
    h.notifSeen = await g.br.ev(h.ctx, '__hub.snap().notif').catch(() => '?');
    h.window = await g.br.winInfo(h.ctx).catch((e) => e.message);
    await g.br.detach(h.ctx);
    log(`${h.id}: hidden ${h.reached}, window ${h.window}, notifications ${h.notifSeen}${h.stateError ? `, ${h.stateError}` : ''}`);
  }
  const t0 = Date.now();
  for (const g of groups) await g.br.ev(g.src, `__src.start(${JSON.stringify({ label: `src-notif${g.notif}`, rate, size })})`);
  log(`sources at ${rate} messages/s of ${size} B for ${minutes} min; hubs are left alone until then`);
  const said = (id, from) => { let best = null; for (const r of server.reports.values()) if (r.id === id && r.from === from && (!best || r.last > best.last)) best = r; return best; };
  while (Date.now() - t0 < minutes * 60000) {
    await sleep(Math.min(60000, minutes * 60000 - (Date.now() - t0)));
    const line = groups.flatMap((g) => g.hubs.map((h) => { const p = said(h.id, 'page'), w = said(h.id, 'worker'); return `${h.id} p${p ? Math.round((Date.now() - p.last) / 1000) : '-'}s w${w ? Math.round((Date.now() - w.last) / 1000) : '-'}s`; }));
    log(`${((Date.now() - t0) / 60000).toFixed(1)} min; seconds since each hub's last POST (page, worker): ${line.join('; ')}`);
  }
  // The end: sources stop first, so whatever a hub still receives was waiting for it; then every hub is shown again and asked.
  for (const g of groups) { g.srcStats = await g.br.ev(g.src, '__src.stop()').catch((e) => ({ error: e.message })); }
  const stopped = Date.now();
  for (const g of groups) {
    const { br } = g;
    const collect = async (h, show) => {
      await show().catch((e) => { h.showError = e.message; });
      const seen = () => waitFor(br, h.ctx, `document.visibilityState === 'visible'`, 5000);
      let vis = await seen();
      // Not shown (the window did not come to the front): minimised and restored, which raises it.
      if (!vis) { await br.winState(h.ctx, 'minimized').catch(() => {}); await sleep(500); await br.winState(h.ctx, 'normal').catch(() => {}); await br.activate(h.ctx).catch(() => {}); vis = await seen(); }
      h.visAtEnd = vis ? 'visible' : 'not visible';
      await sleep(2500);
      h.final = await br.ev(h.ctx, '__hub.full()', false, 10000).catch((e) => { h.finalError = e.message; return null; });
    };
    for (const h of g.hubs) if (h.state === 'hidden') await collect(h, () => br.activate(h.ctx));
    await br.activate(g.src).catch(() => {});
    await br.winState(g.src, 'minimized').catch(() => {});
    for (const h of g.hubs) if (h.state === 'covered') await collect(h, () => br.activate(h.ctx));
    for (const h of g.hubs) if (h.state === 'minimized') await collect(h, () => br.winState(h.ctx, 'normal', g.inner));
    for (const h of g.hubs) {
      const label = `src-notif${g.notif}`, sent = g.srcStats?.sent, reps = [...server.reports.values()].filter((r) => r.id === h.id);
      const part = (from) => {
        const last = said(h.id, from), snap = (from === 'page' ? h.final?.page : h.final?.worker) ?? last?.body, s = snap?.recv?.src?.[label];
        return s ? `${s.distinct}/${sent ?? '?'} miss ${(sent ?? s.max + 1) - s.distinct} dup ${s.dup} late ${s.late} lat ${s.p50}/${s.p99}/${ms(s.latMax)}` : 'nothing';
      };
      const pg = h.final?.page ?? said(h.id, 'page')?.body, wk = h.final?.worker ?? said(h.id, 'worker')?.body, evs = pg?.events ?? [];
      const sil = (from) => Math.round(Math.max(0, ...reps.filter((r) => r.from === from).map((r) => Math.max(r.maxSilence, stopped - r.last))) / 1000);
      out.rows.push({ hub: h.id, hidden: h.reached, notif: h.notifSeen, 'page got/sent, lat p50/p99/max ms': part('page'), 'worker got/sent, lat p50/p99/max ms': part('worker'),
        'timer max s (page, worker)': `${ms((pg?.timer?.max ?? 0) / 1000)}, ${ms((wk?.timer?.max ?? 0) / 1000)}`, freeze: evs.filter((e) => e.e === 'freeze').length, resume: evs.filter((e) => e.e === 'resume').length,
        'POST silence s (page, worker)': `${sil('page')}, ${sil('worker')}`, loads: new Set(reps.map((r) => r.gen)).size, discarded: pg?.wasDiscarded ? 'YES' : 'no', end: h.final ? h.visAtEnd : `no answer (${h.finalError}); last POST used` });
      (out.detail ??= []).push({ hub: h.id, window: h.window, state: h.state, lock: h.lock, notif: h.notif, reached: h.reached, visAtEnd: h.visAtEnd, final: h.final, finalError: h.finalError, showError: h.showError, stateError: h.stateError,
        posts: reps.map((r) => ({ from: r.from, gen: r.gen, first: r.first, last: r.last, count: r.count, maxSilence: r.maxSilence, silences: r.silences, body: h.final ? undefined : r.body })) });
    }
    (out.sources ??= []).push(g.srcStats);
    log(`source notif${g.notif}: sent ${g.srcStats?.sent}, longest timer gap ${g.srcStats?.gapMax} ms, page ${g.srcStats?.page?.vis}`);
  }
}

async function versions() { for (const [i, k] of ['edge', 'chrome', 'firefox'].entries()) { const br = await launch(k, { port: DEBUG_PORT + i, pos: POS }); live.push(br); log(br.version); out.versions.push(br.version); } }

const CMDS = { m1, m4, m5, long, versions };
if (!CMDS[cmd]) { console.log('usage: node run.mjs m1|m4|m5|long|versions --browser edge|chrome|firefox [options]; see README.md'); process.exit(2); }
const server = await startServer(PORT);
let failed = false;
const end = async () => {
  for (const br of live.splice(0)) {
    if (br.boundsError) (out.notes ??= []).push(`${br.key}: window bounds not set (${br.boundsError})`);
    log(`${br.version ?? br.key} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO: ' + br.profile}`);
  }
  await server.close();
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, async () => { await end(); process.exit(130); });
try { await CMDS[cmd](); } catch (e) { failed = true; out.error = e.stack; console.log(`FAILED: ${e.message}`); }
await end();
out.ended = new Date().toISOString();
const file = opt('out', path.join(os.tmpdir(), `m1-${cmd}-${key}-${Date.now()}.json`));
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log(`\n${cmd}, ${out.versions.join(', ')}`);
table(out.rows);
if (out.notes) console.log(out.notes.join('\n'));
console.log(`\nfull record: ${file}`);
process.exit(failed ? 1 : 0);
