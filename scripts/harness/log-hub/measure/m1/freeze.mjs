// M3 and M5's freeze case, for when a browser freezes nothing by itself: two hidden hub tabs, one holding its lock and one
// without, are frozen while a source posts 100 messages/s and a second page waits for the lock; then the hubs are shown
// again and counted (the source has stopped by then, so what a hub still receives was waiting for it).
//   node freeze.mjs edge|chrome [cdp|discards|look] [seconds]
// cdp: Page.setWebLifecycleState 'frozen' (an EMULATION by DevTools, not the browser's own decision).
// discards: the link "[Freeze]" in the hub's row of edge://discards / chrome://discards, where the page has one.
// look: only prints what the discards page offers in the hubs' rows (the texts of its links and cells). The waiter's row is printed too (its reasons
// against freezing: does a pending lock request count as holding one?), never clicked.
import { launch, sleep, winz } from './browsers.mjs';
import { startServer } from './server.mjs';

const key = process.argv[2] || 'edge', by = process.argv[3] || 'cdp', secs = +(process.argv[4] || 120), ORIGIN = 'http://127.0.0.1:8800';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const server = await startServer(8800);
const br = await launch(key, { port: 8802, localState: { internal_only_uis_enabled: true } });
const said = (id, from) => { let best = null; for (const r of server.reports.values()) if (r.id === id && r.from === from && (!best || r.last > best.last)) best = r; return best; };
try {
  const src = await br.open(`${ORIGIN}/source.html?id=src-f&chan=fz`, { bounds: { x: 20, y: 20, w: 520, h: 340 } });
  await br.closeStartup();
  for (let i = 0; i < 40 && !(await br.ev(src, 'window.__src && __src.ready').catch(() => null)); i++) await sleep(250);
  const hubs = [];
  for (const lk of ['1', '0']) { const id = `hub-f${lk}`; hubs.push({ id, lock: lk, ctx: await br.openTab(src, `${ORIGIN}/hub.html?id=${id}&chan=fz&recv=both&lock=${lk}&lockName=loghub-alive-f`) }); }
  await br.activate(src);
  const waiter = await br.open(`${ORIGIN}/waiter.html?id=waiter-f&lockName=loghub-alive-f&post=5000`, { bounds: { x: 20, y: 380, w: 520, h: 300 } });
  for (const h of hubs) for (let i = 0; i < 40 && !(await br.ev(h.ctx, `window.__hub && __hub.ready && document.visibilityState === 'hidden'`).catch(() => null)); i++) await sleep(250);
  await br.ev(src, `__src.start(${JSON.stringify({ label: 'src-f', rate: 100, size: 200 })})`);
  await sleep(8000);
  log(`${br.version}; before: hubs ${JSON.stringify(await Promise.all(hubs.map((h) => br.ev(h.ctx, '({ id: __hub.cfg.id, vis: document.visibilityState, lock: !!__hub.snap().lock.grantedAt, got: __hub.snap().recv.src["src-f"].distinct })'))))}; waiter ${JSON.stringify(await br.ev(waiter, '__w.state()'))}`);
  const t0 = Date.now();
  if (by === 'cdp') {
    for (const h of hubs) h.froze = await br.send('Page.setWebLifecycleState', { state: 'frozen' }, await br.session(h.ctx), 5000).then(() => 'command accepted', (e) => e.message);
  } else {
    for (const h of hubs) await br.detach(h.ctx);
    const d = await br.open(`${key === 'edge' ? 'edge' : 'chrome'}://discards`, { bounds: { x: 560, y: 20, w: 760, h: 420 } });
    await sleep(3000);
    // The hubs' rows on the Discards tab (inside shadow roots): what they offer, and a click on "[Freeze]".
    const act = `(() => { const res = []; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot);
      if (el.tagName === 'TR' && /hub-f[01]|waiter-f/.test(el.textContent)) { const isHub = /hub-f[01]/.test(el.textContent); const links = [...el.querySelectorAll('*')].filter((x) => x.children.length === 0 && /^\\[.*\\]$/.test(x.textContent.trim()));
        let clicked = 0; if (${by === 'discards'} && isHub) for (const x of links) if (/^\\[?freeze\\]?$/i.test(x.textContent.trim())) { x.click(); clicked++; }
        res.push({ row: el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 400), links: links.map((x) => x.textContent.trim()), clicked }); } } };
      walk(document); return { title: document.title, headers: [...new Set(res.length ? [] : [document.body.innerText.slice(0, 200)])], res }; })()`;
    const r = await br.ev(d, act);
    log(`discards page: ${JSON.stringify(r)}`);
    for (const h of hubs) h.froze = r.res.some((x) => x.row.includes(h.id) && x.clicked) ? 'link clicked' : 'no link';
    await sleep(2000);
    if (by === 'look') { log(`rows after 2 s: ${JSON.stringify((await br.ev(d, act)).res.map((x) => x.row))}`); await br.close(d); throw new Error('look only'); }
    await br.close(d);
  }
  log(`freeze by ${by}: ${hubs.map((h) => `${h.id} ${h.froze}`).join(', ')}`);
  for (let t = 0; t < secs; t += 30) {
    await sleep(Math.min(30, secs - t) * 1000);
    const w = await br.ev(waiter, '__w.state()').catch((e) => ({ error: e.message }));
    log(`${Math.round((Date.now() - t0) / 1000)} s: waiter ${w.grantedAt ? `GRANTED after ${w.grantedAt - t0} ms` : w.error ?? `waiting (held ${w.q.held}, pending ${w.q.pending})`}; seconds since last POST: ${hubs.map((h) => `${h.id} page ${Math.round((Date.now() - (said(h.id, 'page')?.last ?? t0)) / 1000)} worker ${Math.round((Date.now() - (said(h.id, 'worker')?.last ?? t0)) / 1000)}`).join(', ')}`);
  }
  const stats = await br.ev(src, '__src.stop()');
  const stopped = Date.now(), pids = br.tree().map((p) => p.pid);
  log(`source stopped: sent ${stats.sent}, longest timer gap ${stats.gapMax} ms; frozen time ${Math.round((stopped - t0) / 1000)} s = about ${Math.round((stopped - t0) / 10)} messages`);
  await sleep(1000);
  for (const h of hubs) {
    const before = said(h.id, 'page')?.body?.recv?.src?.['src-f']?.distinct;
    const shownAt = Date.now();
    await br.front(h.ctx);
    try { winz(pids, [['raise', h.id]]); } catch {}
    await sleep(3000);
    let full = await br.ev(h.ctx, '__hub.full()', false, 6000).catch(() => null), how = 'by being shown';
    if (!full && by === 'cdp') { await br.send('Page.setWebLifecycleState', { state: 'active' }, await br.session(h.ctx), 5000).catch(() => {}); await sleep(3000); full = await br.ev(h.ctx, '__hub.full()', false, 6000).catch(() => null); how = "only by CDP 'active'"; }
    // The worker of a resumed hub works through what waited for it: asked again until its count stands still for 3 s (at most 40 s).
    let settle = 0;
    if (full) for (let last = -1, same = 0, t = Date.now(); same < 3 && Date.now() - t < 40000; ) { await sleep(1000); const q = await br.ev(h.ctx, '__hub.quick()', false, 6000).catch(() => null), n = q?.w?.['src-f'] ?? -2; same = n === last ? same + 1 : 0; last = n; settle = Date.now() - t; }
    if (full) full = (await br.ev(h.ctx, '__hub.full()', false, 6000).catch(() => null)) ?? full;
    const ev = (full?.page?.events ?? []).filter((e) => /freeze|resume/.test(e.e)).map((e) => `${e.e}@${((e.t - t0) / 1000).toFixed(1)}s`).join(' ');
    const part = (s) => { const x = s?.recv?.src?.['src-f']; return x ? `${x.distinct}/${stats.sent} missing ${stats.sent - x.distinct} dup ${x.dup} late ${x.late} longest latency ${Math.round(x.latMax)} ms, longest pause ${Math.round(x.gapMax)} ms` : 'nothing'; };
    log(`${h.id} (lock ${h.lock}): ${full ? `answered, resumed ${ev ? how : '(no freeze event)'}` : 'NO ANSWER'}; shown at ${((shownAt - t0) / 1000).toFixed(1)} s; events: ${ev || 'none'}; in its last POST before it was shown: ${before}; wasDiscarded ${full?.page?.wasDiscarded}; counts stood still ${Math.round(settle / 1000)} s after the first answer; loads ${new Set([...server.reports.values()].filter((r) => r.id === h.id).map((r) => r.gen)).size}`);
    log(`   page ${part(full?.page)}`);
    log(`   worker ${part(full?.worker)}`);
    log(`   1 s timer, longest period: page ${Math.round(full?.page?.timer?.max ?? 0)} ms, worker ${Math.round(full?.worker?.timer?.max ?? 0)} ms`);
  }
  const w = await br.ev(waiter, '__w.state()').catch((e) => ({ error: e.message }));
  log(`waiter at the end: ${w.grantedAt ? `granted ${w.grantedAt - t0} ms after the freeze command` : w.error ?? 'never granted'}`);
} catch (e) { log(e.message === 'look only' ? 'done' : `FAILED ${e.message}`); }
log(`${br.version} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO'}`);
await server.close();
process.exit(0);
