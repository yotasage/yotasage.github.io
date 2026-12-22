// The background check (milestones §S6, research-platform §5, S6b): Edge started by path with a profile of its own under
// .local/ and --remote-debugging-port, driven only over the browser-level CDP socket (a WebSocket of our own; no
// Playwright, which keeps pages visible even in a minimised window). The serial monitor opens the lab board example,
// whose temperature logger starts with it (the example's setup on a first open, D280) and holds the page's Web Lock;
// the window is minimised by CDP (Browser.setWindowBounds, windowState 'minimized') for MINUTES and restored. Then:
// the page was hidden the whole time (visibilitychange, no frames while hidden) and never frozen (freeze events),
// no line lost (a status line a second, the ones after the restore on time again), the stamps' lateness while hidden
// against the device's 1 s schedule (B-TIME hidden: late by seconds at most), and the logger's records equal to the
// temperature lines.
//   node background.mjs <base URL> [--minutes 60] [--cdp 9361]
// The profile folder is removed at the end, and Edge is closed (killed by its pid when it does not close).

import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { printSummary, record, ROOT } from './lib.mjs';
import { EDGE } from './storage.mjs';

const G = 'background';
const arg = (name, d) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^http/.test(base)) {
  console.log('usage: node background.mjs <base URL> [--minutes 60] [--cdp 9361]');
  process.exit(2);
}
const MINUTES = arg('--minutes', 60), CDP = arg('--cdp', 9361);
const PROFILE = join(ROOT, '.local', `serial-bg-edge-${Date.now()}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = performance.now();
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : String(x));
const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : NaN;
};

/** The probe, before the page's scripts: visibility changes, freeze/resume, and frames counted per visibility. */
const PROBE = `(() => {
  const P = { vis: [[performance.now(), document.visibilityState]], freeze: [], frames: { visible: 0, hidden: 0 } };
  window.__bg = P;
  document.addEventListener('visibilitychange', () => P.vis.push([performance.now(), document.visibilityState]));
  document.addEventListener('freeze', () => P.freeze.push([performance.now(), 'freeze']));
  document.addEventListener('resume', () => P.freeze.push([performance.now(), 'resume']));
  const f = () => { P.frames[document.visibilityState === 'hidden' ? 'hidden' : 'visible']++; requestAnimationFrame(f); };
  requestAnimationFrame(f);
})();`;

/** A minimal CDP client over the browser's WebSocket: `send(method, params, sessionId)`. */
async function connect(port) {
  let url = null;
  for (let i = 0; i < 100 && !url; i++) {
    try {
      url = (await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).json()).webSocketDebuggerUrl;
    } catch {
      await sleep(300);
    }
  }
  if (!url) throw new Error('Edge did not open its CDP port');
  const ws = new WebSocket(url);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('CDP socket failed'));
  });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) {
      wait.get(m.id)(m);
      wait.delete(m.id);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const n = ++id;
    const timer = setTimeout(() => {
      wait.delete(n);
      rej(new Error(`${method}: no answer in 30 s`));
    }, 30000);
    wait.set(n, (m) => {
      clearTimeout(timer);
      if (m.error) rej(new Error(`${method}: ${m.error.message}`));
      else res(m.result);
    });
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { send, close: () => ws.close() };
}

const proc = spawn(EDGE, [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${CDP}`, '--no-first-run', '--no-default-browser-check',
  '--window-size=1000,700', '--disable-sync', '--disable-features=msEdgeWelcomePage,msUndersideButton,msImplicitSignin', 'about:blank'], { stdio: 'ignore' });
let cdp = null;
try {
  cdp = await connect(CDP);
  // A window of its own (Target.createTarget newWindow): minimised, its page is hidden and draws no frames, as
  // research-platform §5 measured. S6b's trials: a tab made in the startup window, or the startup tab itself after a
  // navigation, stayed visible while minimised (or started hidden), so only this form is used.
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
  const { sessionId: s } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, s);
    if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  await cdp.send('Page.enable', {}, s);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE }, s);
  await cdp.send('Page.navigate', { url: `${base}/serial-monitor/main` }, s);
  const poll = async (expr, ms) => {
    const until = Date.now() + ms;
    for (;;) {
      const v = await ev(expr).catch(() => null);
      if (v) return v;
      if (Date.now() > until) return null;
      await sleep(200);
    }
  };
  if (!(await poll(`!!document.querySelector('[data-device=lab-board]') && Object.keys(document.querySelector('[data-device=lab-board]')).some((k) => k.startsWith('__reactProps'))`, 30000))) throw new Error('the start screen did not appear');
  await ev(`document.querySelector('[data-device=lab-board]').click()`);
  const running = await poll(`(() => { const i = Object.values(window.__serialLoggers?.infos() ?? {}); return i.length && i.every((x) => x.state === 'running') ? i.map((x) => x.name).join(',') : null; })()`, 20000);
  record(G, 'the lab board opens with its logger running', !!running, running ? `logger ${running}` : 'no running logger');
  await sleep(60_000);

  const { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId });
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
  const hiddenAt = Date.now();
  const visNow = await poll(`document.visibilityState === 'hidden' ? 'hidden' : null`, 10000);
  console.log(`minimised at ${new Date(hiddenAt).toISOString()}: ${visNow ?? 'still visible'}; ${MINUTES} min`);
  // Wait, asking only now and then (a CDP evaluate does not show the page), until MINUTES have passed.
  while (Date.now() - hiddenAt < MINUTES * 60_000) {
    await sleep(Math.min(10 * 60_000, MINUTES * 60_000 - (Date.now() - hiddenAt)));
    const st = await ev(`({ vis: document.visibilityState, end: window.__serial.client.mirrors.get('dev-lab-board')?.end ?? -1 })`).catch((e) => ({ error: e.message }));
    console.log(`${f1((Date.now() - hiddenAt) / 60000)} min hidden: ${JSON.stringify(st)}`);
  }
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
  await sleep(5000);

  const r = await ev(`(async () => {
    const P = window.__bg;
    const m = window.__serial.client.mirrors.get('dev-lab-board');
    m.want(m.first, m.end);
    for (let k = 0; k < 500 && !(m.has(m.first) && m.has(m.end - 1)); k++) await new Promise((r) => setTimeout(r, 10));
    const st = [];
    let temp = 0;
    for (let n = m.first; n < m.end; n++) {
      if (!m.has(n)) continue;
      const t = m.text(n);
      if (t.startsWith('Internal, ')) st.push(m.time(n));
      if (/T1 -?\\d+(?:\\.\\d+)? C/.test(t)) temp++;
    }
    const info = Object.values(window.__serialLoggers.infos());
    return { vis: P.vis, freeze: P.freeze, frames: P.frames, st, temp, first: m.first, end: m.end, origin: performance.timeOrigin,
      infos: info.map((x) => ({ name: x.name, state: x.state, pause: x.pause, lines: x.lines, records: x.records })) };
  })()`);

  // Hidden span from the probe.
  const hid = r.vis.findIndex((v) => v[1] === 'hidden');
  const back = r.vis.findIndex((v, i) => i > hid && v[1] === 'visible');
  const hidFrom = hid >= 0 ? r.vis[hid][0] : NaN, hidTo = back >= 0 ? r.vis[back][0] : NaN;
  const hiddenMin = (hidTo - hidFrom) / 60000;
  record(G, `minimised by CDP: the page hidden ${MINUTES} min, no frames meanwhile, never frozen`, hiddenMin >= MINUTES - 0.5 && r.freeze.length === 0,
    `hidden ${f1(hiddenMin)} min (${r.vis.map((v) => v[1]).join(' → ')}); frames: ${r.frames.visible} visible, ${r.frames.hidden} hidden; freeze/resume events: ${r.freeze.length}`);
  // The status lines are due once a second: line k at the first's time + k s. Lateness against that schedule, from the
  // visible minute before; a lost line would leave every later line a second "late", the ones after the restore too.
  const late = r.st.map((at, k) => [at - r.origin, at - k * 1000]);
  const vis = late.filter(([t]) => t < hidFrom), hidden = late.filter(([t]) => t >= hidFrom && t < hidTo), after = late.filter(([t]) => t >= hidTo);
  const zero = Math.min(...vis.map((x) => x[1]));
  const lv = vis.map((x) => x[1] - zero), lh = hidden.map((x) => x[1] - zero), la = after.map((x) => x[1] - zero);
  const span = (r.st[r.st.length - 1] - r.st[0]) / 1000;
  record(G, 'no line lost: a status line a second, those after the restore on time again', r.st.length >= MINUTES * 60 && la.length > 0 && Math.max(...la) < 500 && Math.abs(span - (r.st.length - 1)) < 0.5,
    `${r.st.length} status lines over ${f1(span)} s; after the restore ${la.length} lines, late at most ${f1(Math.max(...la))} ms`);
  record(G, 'B-TIME hidden: stamps late by at most a few seconds (≤ 5 s)', lh.length > 0 && Math.max(...lh) <= 5000,
    `hidden ${lh.length} lines: late p50 ${f1(pct(lh, 50))}, p99 ${f1(pct(lh, 99))}, max ${f1(Math.max(...lh))} ms; ${lh.filter((x) => x > 5).length} over 5 ms; visible ${lv.length} lines: max ${f1(Math.max(...lv))} ms`);
  const tl = r.infos.find((x) => x.name === 'temperature') ?? r.infos[0];
  record(G, 'the logger kept every temperature line', !!tl && tl.state === 'running' && !tl.pause && tl.records === r.temp,
    tl ? `${tl.name}: ${tl.records} records of ${r.temp} temperature lines (${tl.lines} lines seen), ${tl.state}${tl.pause ? `, paused ${tl.pause}` : ''}` : 'no logger');
} catch (e) {
  record(G, 'the background check ran to the end', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
} finally {
  try {
    await cdp?.send('Browser.close');
  } catch {
    // killed below
  }
  cdp?.close();
  for (let i = 0; i < 50 && proc.exitCode === null; i++) await sleep(200);
  if (proc.exitCode === null) proc.kill();
  await sleep(2000);
  try {
    rmSync(PROFILE, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
  } catch (e) {
    console.log(`profile ${PROFILE} not removed: ${e.message}`);
  }
}
process.exit(printSummary(t0) ? 1 : 0);
