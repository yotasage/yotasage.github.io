// Real, headed browser windows with throwaway profiles under the system temp folder: Edge and Chrome over the raw
// browser-level CDP socket, Firefox over WebDriver BiDi. No Playwright and never headless (both keep pages visible or
// unthrottled). Also: the process tree of a browser this kit started, its CPU and memory, by PowerShell.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const EXE = {
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  firefox: 'C:/Program Files/Mozilla Firefox/firefox.exe',
};
const IMAGE = { edge: 'msedge.exe', chrome: 'chrome.exe', firefox: 'firefox.exe' };
const ps = (script, timeout = 60000) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 64 << 20 });

/** The processes below `rootPid` (itself included) with the browser's own image name: [{ pid, parent, type }]. */
export function procTree(rootPid, key) {
  const out = ps(`Get-CimInstance Win32_Process -Filter "Name='${IMAGE[key]}'" | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|$($_.CommandLine)" }`);
  const all = new Map();
  for (const line of out.split(/\r?\n/)) {
    const m = /^(\d+)\|(\d+)\|(.*)$/.exec(line);
    if (m) all.set(+m[1], { pid: +m[1], parent: +m[2], cmd: m[3] });
  }
  const res = [];
  const add = (pid, depth) => {
    const p = all.get(pid);
    if (!p || res.some((x) => x.pid === pid)) return;
    const t = /--type=([\w-]+)/.exec(p.cmd), ff = /-contentproc/.test(p.cmd) ? p.cmd.trim().split(/\s+/).pop() : null;
    res.push({ pid, parent: p.parent, type: t ? t[1] : ff ? ff : depth === 0 && key === 'firefox' ? 'launcher' : 'browser' });
    for (const c of all.values()) if (c.parent === pid) add(c.pid, depth + 1);
  };
  add(rootPid, 0);
  return res;
}

/** CPU time (ms), working set and private bytes of the given process ids. */
export function procStats(pids) {
  const out = ps(`Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $([long]$_.TotalProcessorTime.TotalMilliseconds) $($_.WorkingSet64) $($_.PrivateMemorySize64)" }`);
  const m = new Map();
  for (const line of out.split(/\r?\n/)) { const a = line.trim().split(' ').map(Number); if (a.length === 4) m.set(a[0], { cpu: a[1], ws: a[2], priv: a[3] }); }
  return m;
}

const MB = (b) => Math.round(b / 1048576);
/** Samples the processes' memory and CPU every `period` ms in one PowerShell of its own (at most `n` samples); `stop()` ends it and sums up. */
export function sampler(procs, period = 1000, n = 900) {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `$ids=@(${procs.map((p) => p.pid).join(',')}); for($i=0;$i -lt ${n};$i++){ $t=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { "$t $($_.Id) $($_.WorkingSet64) $($_.PrivateMemorySize64) $([long]$_.TotalProcessorTime.TotalMilliseconds)" }; Start-Sleep -Milliseconds ${period} }`],
  { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; });
  return {
    stop() {
      child.kill();
      const byT = new Map(), byPid = new Map();
      for (const line of buf.split(/\r?\n/)) {
        const a = line.trim().split(' ').map(Number);
        if (a.length !== 5) continue;
        byT.set(a[0], (byT.get(a[0]) || 0) + a[3]);
        const p = byPid.get(a[1]) || { base: a[3], peak: a[3], ws: a[2], cpu0: a[4], cpu1: a[4] };
        if (a[3] > p.peak) p.peak = a[3];
        if (a[2] > p.ws) p.ws = a[2];
        p.cpu1 = a[4];
        byPid.set(a[1], p);
      }
      const totals = [...byT.values()];
      const list = procs.filter((p) => byPid.has(p.pid)).map((p) => { const s = byPid.get(p.pid); return { pid: p.pid, type: p.type, baseMB: MB(s.base), peakMB: MB(s.peak), peakWsMB: MB(s.ws), cpuS: +((s.cpu1 - s.cpu0) / 1000).toFixed(1) }; });
      list.sort((a, b) => b.peakMB - b.baseMB - (a.peakMB - a.baseMB));
      return { samples: totals.length, baseMB: totals.length ? MB(totals[0]) : null, peakMB: totals.length ? MB(Math.max(...totals)) : null, top: list.slice(0, 4) };
    },
  };
}

async function socket(url, onEvent) {
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error(`socket ${url} failed`)); });
  let id = 0;
  const wait = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } else onEvent?.(m);
  };
  const send = (method, params = {}, sessionId, ms = 30000) => new Promise((res, rej) => {
    const n = ++id;
    const timer = setTimeout(() => { wait.delete(n); rej(new Error(`${method}: no answer in ${ms / 1000} s`)); }, ms);
    wait.set(n, (m) => {
      clearTimeout(timer);
      if (m.error) rej(new Error(`${method}: ${m.error.message ?? m.message ?? m.error}`)); else res(m.result);
    });
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { send, close: () => ws.close() };
}
const wrap = (expr) => `(async()=>JSON.stringify(await (${expr})))()`;

class Base {
  constructor(key, proc, profile) { this.key = key; this.proc = proc; this.pid = proc.pid; this.profile = profile; this.events = []; this.exited = false; proc.on('exit', () => { this.exited = true; }); }
  tree() { return procTree(this.pid, this.key); }
  /** Ends the browser (its own close command, then its process id), then the processes that still name the profile folder, then the folder. */
  async quit() {
    try { await this.closeCmd(); } catch {}
    for (let i = 0; i < 40 && !this.exited; i++) await sleep(200);
    if (!this.exited) { try { this.proc.kill(); } catch {} await sleep(500); }
    try { this.sock.close(); } catch {}
    try {
      const left = ps(`Get-CimInstance Win32_Process -Filter "Name='${IMAGE[this.key]}'" | Where-Object { $_.CommandLine -like '*${path.basename(this.profile)}*' } | ForEach-Object { $_.ProcessId }`).split(/\r?\n/).map(Number).filter(Boolean);
      for (const pid of left) { try { process.kill(pid); } catch {} }
    } catch {}
    let removed = true;
    try { fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 30, retryDelay: 300 }); } catch { removed = false; }
    return removed && !fs.existsSync(this.profile);
  }
}

class Chromium extends Base {
  async init(port) {
    let url = null;
    for (let i = 0; i < 100 && !url; i++) {
      try { url = (await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).json()).webSocketDebuggerUrl; } catch { await sleep(300); }
    }
    if (!url) throw new Error(`${this.key} did not open its CDP port`);
    this.sock = await socket(url, (m) => { if (/targetCrashed|targetDestroyed/.test(m.method || '')) this.events.push({ t: Date.now(), e: m.method, target: m.params?.targetId ?? null, session: m.sessionId ?? null }); });
    this.send = this.sock.send;
    this.sess = new Map();
    await this.send('Target.setDiscoverTargets', { discover: true });
    this.version = (await this.send('Browser.getVersion')).product;
    this.startup = (await this.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page').map((t) => t.targetId);
  }
  async session(t) {
    if (!this.sess.has(t)) this.sess.set(t, (await this.send('Target.attachToTarget', { targetId: t, flatten: true })).sessionId);
    return this.sess.get(t);
  }
  /** Lets go of a page (an attached DevTools session is one of Chromium's reasons not to discard a tab). */
  async detach(t) { const s = this.sess.get(t); if (s) { this.sess.delete(t); await this.send('Target.detachFromTarget', { sessionId: s }).catch(() => {}); } }
  async open(url, { bounds } = {}) {
    const b = bounds ? { left: bounds.x, top: bounds.y, width: bounds.w, height: bounds.h } : {};
    let r;
    try { r = await this.send('Target.createTarget', { url, newWindow: true, background: true, ...b }); } catch { r = await this.send('Target.createTarget', { url, newWindow: true }); }
    if (bounds) await this.winState(r.targetId, 'normal', bounds);
    return r.targetId;
  }
  /** A new tab in the window of `ctx`, opened by that page (noopener: a browsing context group, and so a process, of its own). */
  async openTab(ctx, url) {
    const before = new Set((await this.send('Target.getTargets')).targetInfos.map((t) => t.targetId));
    await this.ev(ctx, `(window.open(${JSON.stringify(url)}, '_blank', 'noopener'), 1)`, true);
    for (let i = 0; i < 50; i++) {
      const t = (await this.send('Target.getTargets')).targetInfos.find((x) => x.type === 'page' && !before.has(x.targetId) && x.url === url);
      if (t) return t.targetId;
      await sleep(200);
    }
    throw new Error('the new tab did not appear');
  }
  async ev(t, expr, gesture = false, ms = 30000) {
    const r = await this.send('Runtime.evaluate', { expression: wrap(expr), awaitPromise: true, returnByValue: true, userGesture: gesture }, await this.session(t), ms);
    if (r.exceptionDetails) throw new Error(`evaluate: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
  }
  async activate(t) { await this.send('Target.activateTarget', { targetId: t }); }
  async winState(t, state, bounds) {
    const { windowId } = await this.send('Browser.getWindowForTarget', { targetId: t });
    await this.send('Browser.setWindowBounds', { windowId, bounds: { windowState: state } }).catch((e) => { if (state !== 'normal') throw e; });
    if (state === 'normal' && bounds) await this.send('Browser.setWindowBounds', { windowId, bounds: { left: bounds.x, top: bounds.y, width: bounds.w, height: bounds.h } });
  }
  /** The window of a page as the browser sees it: 'minimized 30,50 500x320'. */
  async winInfo(t) { const { bounds: b } = await this.send('Browser.getWindowForTarget', { targetId: t }); return `${b.windowState} ${b.left},${b.top} ${b.width}x${b.height}`; }
  async navigate(t, url) { await this.send('Page.navigate', { url }, await this.session(t)); }
  async close(t) { this.sess.delete(t); await this.send('Target.closeTarget', { targetId: t }); }
  async closeStartup() { for (const t of this.startup.splice(0)) await this.close(t).catch(() => {}); }
  async grantNotifications(origin) { await this.send('Browser.grantPermissions', { origin, permissions: ['notifications'] }); }
  /** What CDP itself says about the browser's processes: [{ type, id, cpuTime }]. */
  async cdpProcs() { return (await this.send('SystemInfo.getProcessInfo')).processInfo; }
  closeCmd() { return this.send('Browser.close', {}, undefined, 5000); }
}

class Firefox extends Base {
  async init(port) {
    let err = null;
    for (let i = 0; i < 100 && !this.sock; i++) {
      try { this.sock = await socket(`ws://127.0.0.1:${port}/session`); } catch (e) { err = e; await sleep(300); }
    }
    if (!this.sock) throw err;
    this.send = (method, params = {}, ms = 30000) => this.sock.send(method, params, undefined, ms);
    const s = await this.send('session.new', { capabilities: {} });
    this.version = `Firefox/${s.capabilities.browserVersion}`;
    this.startup = (await this.send('browsingContext.getTree', {})).contexts.map((c) => c.context);
  }
  async detach() {}
  async open(url, { bounds } = {}) {
    const { context } = await this.send('browsingContext.create', { type: 'window', background: true });
    if (bounds) await this.winState(context, 'normal', bounds).catch((e) => { this.boundsError = e.message; });
    await this.send('browsingContext.navigate', { context, url, wait: 'complete' });
    return context;
  }
  async openTab(ctx, url) {
    const { context } = await this.send('browsingContext.create', { type: 'tab', referenceContext: ctx, background: true });
    await this.send('browsingContext.navigate', { context, url, wait: 'complete' });
    return context;
  }
  async ev(ctx, expr, gesture = false, ms = 30000) {
    const r = await this.send('script.evaluate', { expression: wrap(expr), target: { context: ctx }, awaitPromise: true, resultOwnership: 'none', userActivation: gesture }, ms);
    if (r.type !== 'success') throw new Error(`evaluate: ${r.exceptionDetails?.text ?? 'failed'}`);
    return r.result.type === 'undefined' ? undefined : JSON.parse(r.result.value);
  }
  async activate(ctx) { await this.send('browsingContext.activate', { context: ctx }); }
  async winState(ctx, state, bounds) {
    const win = (await this.send('browsingContext.getTree', { root: ctx })).contexts[0].clientWindow;
    if (state !== 'normal') await this.send('browser.setClientWindowState', { clientWindow: win, state });
    else await this.send('browser.setClientWindowState', { clientWindow: win, state: 'normal', ...(bounds ? { x: bounds.x, y: bounds.y, width: bounds.w, height: bounds.h } : {}) });
  }
  async winInfo(ctx) {
    const id = (await this.send('browsingContext.getTree', { root: ctx })).contexts[0].clientWindow;
    const w = (await this.send('browser.getClientWindows', {})).clientWindows.find((x) => x.clientWindow === id);
    return w ? `${w.state} ${w.x},${w.y} ${w.width}x${w.height}` : 'unknown';
  }
  async navigate(ctx, url) { await this.send('browsingContext.navigate', { context: ctx, url, wait: 'complete' }); }
  async close(ctx) { await this.send('browsingContext.close', { context: ctx }); }
  async closeStartup() { for (const c of this.startup.splice(0)) await this.close(c).catch(() => {}); }
  async grantNotifications() {} // by the profile's preference, set at launch
  async cdpProcs() { return null; }
  closeCmd() { return this.send('browser.close', {}, 5000); }
}

/** Starts one browser with a throwaway profile. `notif`: Firefox grants notifications to every site of this profile by a preference. */
export async function launch(key, { port, notif = false, pos = [20, 20], size = [520, 340], localState = null }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `m1-${key}-`));
  let br;
  if (key === 'firefox') {
    const prefs = { 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'browser.startup.homepage_override.mstone': 'ignore',
      'startup.homepage_welcome_url': '', 'startup.homepage_welcome_url.additional': '', 'datareporting.policy.dataSubmissionEnabled': false,
      'toolkit.telemetry.reportingpolicy.firstRun': false, 'browser.sessionstore.resume_from_crash': false, 'app.update.auto': false,
      'browser.tabs.warnOnClose': false, 'browser.warnOnQuit': false, 'browser.preonboarding.enabled': false, 'remote.prefs.recommended': false,
      ...(notif ? { 'permissions.default.desktop-notification': 1 } : {}) };
    fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n') + '\n');
    const proc = spawn(EXE.firefox, ['-profile', profile, '-no-remote', '-new-instance', '--wait-for-browser', '--remote-debugging-port', String(port), '-width', String(size[0]), '-height', String(size[1]), 'about:blank'], { stdio: 'ignore' });
    br = new Firefox(key, proc, profile);
  } else {
    // `localState`: the profile's `Local State` file before the first start (Chrome's discards page needs internal_only_uis_enabled).
    if (localState) fs.writeFileSync(path.join(profile, 'Local State'), JSON.stringify(localState));
    const proc = spawn(EXE[key], [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen',
      `--window-size=${size[0]},${size[1]}`, `--window-position=${pos[0]},${pos[1]}`, ...(key === 'edge' ? ['--disable-features=msEdgeWelcomePage,msUndersideButton'] : []), 'about:blank'], { stdio: 'ignore' });
    br = new Chromium(key, proc, profile);
  }
  try { await br.init(port); } catch (e) { await br.quit(); throw e; }
  return br;
}
