// Measurement kit M11/M12: WebSocket (ws/wss) and fetch from a public https page to loopback, LAN, a name at a LAN IP,
// Tailscale and a Cloudflare quick tunnel, in headed Edge, Chrome and Firefox with throwaway profiles. For each case:
// what the page saw (open + message, error/close, a thrown SecurityError, or still pending = waiting on something),
// what the echo server saw (nothing, TCP only, a TLS failure, the request), the permission state the page can query,
// and what new elements appeared in the browser's window meanwhile (UI Automation, ../m10/lib.mjs): a prompt is read
// there by its text. Nothing here is Log hub code.
//
//   node run.mjs [--browsers edge,chrome,firefox] [--modes default,granted,denied] [--origins example,live]
//                [--cases id,id] [--wait 8000] [--tunnel 1] [--tailscale 1] [--out results/<file>.json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, sleep, procTree, EXE } from '../m1/browsers.mjs';
import { uia, trace, pidsOf } from '../m10/lib.mjs';
import { makeCert, startServer } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] ?? d; };
const P = 8811, S = 8812, CDP = 8813, FF = 8815;
const WAIT = +arg('wait', 8000);
const ORIGINS = { example: 'https://example.com/', live: 'https://yotasage.github.io/' };
const TS_NAME = 'holo.tail1fe6e6.ts.net', TS_IP = '100.91.110.78', LAN = '192.168.51.12', NIP = '192-168-51-12.nip.io';
const TAILSCALE = 'C:/Program Files/Tailscale/tailscale.exe';
const CLOUDFLARED = 'C:/Program Files (x86)/cloudflared/cloudflared.exe';
const tag = Date.now().toString(36);

function caseList(tunnel, ts) {
  const c = [
    ['ws-loop', 'ws', `ws://127.0.0.1:${P}`], ['ws-localhost', 'ws', `ws://localhost:${P}`], ['ws-lan', 'ws', `ws://${LAN}:${P}`],
    ['ws-nip', 'ws', `ws://${NIP}:${P}`], ['ws-ts-ip', 'ws', `ws://${TS_IP}:${P}`], ['ws-ts-name', 'ws', `ws://${TS_NAME}:${P}`],
    ['wss-loop', 'ws', `wss://127.0.0.1:${S}`], ['wss-localhost', 'ws', `wss://localhost:${S}`], ['wss-lan', 'ws', `wss://${LAN}:${S}`],
    ['wss-nip', 'ws', `wss://${NIP}:${S}`], ['wss-ts-ip', 'ws', `wss://${TS_IP}:${S}`], ['wss-ts-name', 'ws', `wss://${TS_NAME}:${S}`],
    ['f-loop-http', 'fetch', `http://127.0.0.1:${P}`], ['f-localhost-http', 'fetch', `http://localhost:${P}`], ['f-loop-https', 'fetch', `https://127.0.0.1:${S}`],
    ['f-lan-http', 'fetch', `http://${LAN}:${P}`], ['f-lan-https', 'fetch', `https://${LAN}:${S}`],
  ];
  if (tunnel) c.push(['wss-tunnel', 'ws', `wss://${tunnel}`], ['ws-tunnel', 'ws', `ws://${tunnel}`]);
  if (ts) c.push(['wss-ts-serve', 'ws', `wss://${TS_NAME}`]);
  return c.map(([id, kind, base]) => ({ id, kind, base }));
}

const PROBE = (kind, url, ms) => `new Promise((res) => {
  const t0 = performance.now(), out = { ev: [] };
  const done = (x) => { out.end = x; out.ms = Math.round(performance.now() - t0); res(out); };
  const to = setTimeout(() => done('pending'), ${ms});
  if (${JSON.stringify(kind)} === 'fetch') {
    fetch(${JSON.stringify(url)}, { cache: 'no-store' }).then((r) => r.text().then((b) => { clearTimeout(to); done('ok ' + r.status + ' ' + b.slice(0, 60)); }),
      (e) => { clearTimeout(to); done('reject ' + e.name + ': ' + e.message); });
    return;
  }
  let ws;
  try { ws = new WebSocket(${JSON.stringify(url)}); } catch (e) { clearTimeout(to); return done('throw ' + e.name + ': ' + e.message); }
  window.__ws = ws;
  ws.onopen = () => out.ev.push('open');
  ws.onerror = () => out.ev.push('error');
  ws.onmessage = (e) => { clearTimeout(to); out.msg = e.data; try { ws.close(); } catch {} done('message'); };
  ws.onclose = (e) => { clearTimeout(to); done('close ' + e.code); };
})`;
const PERMS = `Promise.all(['local-network-access', 'local-network', 'loopback-network'].map((n) => navigator.permissions.query({ name: n }).then((s) => n + '=' + s.state, () => n + '=?'))).then((a) => a.join(' '))`;

// ---- Firefox: its own small BiDi start, because the session must accept the self-signed certificate (acceptInsecureCerts) ----
async function bidi(url) {
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('bidi socket failed')); });
  let id = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  const send = (method, params = {}, ms = 30000) => new Promise((res, rej) => {
    const n = ++id; const tm = setTimeout(() => { wait.delete(n); rej(new Error(`${method}: no answer`)); }, ms);
    wait.set(n, (m) => { clearTimeout(tm); if (m.type === 'error' || m.error) rej(new Error(`${method}: ${m.message ?? m.error}`)); else res(m.result); });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  return { send, close: () => ws.close() };
}
const wrap = (expr) => `(async()=>JSON.stringify(await (${expr})))()`;
async function launchFirefox(prefs) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'm1-firefox-m11-'));
  const all = { 'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'browser.startup.homepage_override.mstone': 'ignore',
    'startup.homepage_welcome_url': '', 'datareporting.policy.dataSubmissionEnabled': false, 'toolkit.telemetry.reportingpolicy.firstRun': false,
    'browser.sessionstore.resume_from_crash': false, 'app.update.auto': false, 'browser.tabs.warnOnClose': false, 'browser.warnOnQuit': false,
    'browser.preonboarding.enabled': false, 'remote.prefs.recommended': false, 'intl.locale.requested': 'en-US', ...prefs };
  fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n') + '\n');
  const proc = spawn(EXE.firefox, ['-profile', profile, '-no-remote', '-new-instance', '--wait-for-browser', '--remote-debugging-port', String(FF), '-width', '900', '-height', '640', 'about:blank'], { stdio: 'ignore' });
  let exited = false; proc.on('exit', () => { exited = true; });
  let sock = null;
  for (let i = 0; i < 100 && !sock; i++) { try { sock = await bidi(`ws://127.0.0.1:${FF}/session`); } catch { await sleep(300); } }
  if (!sock) throw new Error('firefox BiDi did not open');
  const s = await sock.send('session.new', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  const br = {
    key: 'firefox', pid: proc.pid, profile, version: `Firefox/${s.capabilities.browserVersion}`, send: sock.send,
    tree: () => procTree(proc.pid, 'firefox'),
    async firstTab() { return (await sock.send('browsingContext.getTree', {})).contexts[0].context; },
    async open() { return (await sock.send('browsingContext.create', { type: 'tab' })).context; },
    async navigate(ctx, url) { await sock.send('browsingContext.navigate', { context: ctx, url, wait: 'complete' }, 40000); },
    async ev(ctx, expr, ms = 30000) {
      const r = await sock.send('script.evaluate', { expression: wrap(expr), target: { context: ctx }, awaitPromise: true, resultOwnership: 'none' }, ms);
      if (r.type !== 'success') throw new Error(`evaluate: ${r.exceptionDetails?.text ?? 'failed'}`);
      return JSON.parse(r.result.value);
    },
    async front(ctx) { await sock.send('browsingContext.activate', { context: ctx }).catch(() => {}); },
    async close(ctx) { await sock.send('browsingContext.close', { context: ctx }).catch(() => {}); },
    async setPerm(origin, name, state) { await sock.send('permissions.setPermission', { descriptor: { name }, state, origin }); },
    async quit() {
      try { await sock.send('browser.close', {}, 5000); } catch {}
      for (let i = 0; i < 40 && !exited; i++) await sleep(200);
      if (!exited) { try { proc.kill(); } catch {} await sleep(500); }
      try { sock.close(); } catch {}
      killByProfile('firefox.exe', profile);
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 30, retryDelay: 300 }); } catch {}
      return !fs.existsSync(profile);
    },
  };
  return br;
}
function killByProfile(image, profile) {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "Name='${image}'" | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' } | ForEach-Object { $_.ProcessId }`], { encoding: 'utf8', timeout: 30000, windowsHide: true });
    for (const pid of out.split(/\r?\n/).map(Number).filter(Boolean)) { try { process.kill(pid); } catch {} }
  } catch {}
}

// ---- Chromium wrappers on ../m1/browsers.mjs ----
async function launchChromium(key) {
  const br = await launch(key, { port: CDP, pos: [40, 40], size: [900, 640], flags: ['--ignore-certificate-errors', '--lang=en-US'] });
  br.firstTab = async () => br.startup[0];
  br.open2 = br.open.bind(br);
  return br;
}
async function chromiumPerm(br, origin, mode) {
  const r = [];
  if (mode === 'granted') {
    // grantPermissions denies every permission it is not given, so the names it knows are granted together in one call.
    const ok = [];
    for (const p of ['localNetworkAccess', 'localNetwork', 'loopbackNetwork']) r.push(`grant ${p} alone: ${await br.send('Browser.grantPermissions', { origin, permissions: [p] }).then(() => (ok.push(p), 'ok'), (e) => e.message.slice(0, 80))}`);
    r.push(`grant ${ok.join(' + ')} together: ${await br.send('Browser.grantPermissions', { origin, permissions: ok }).then(() => 'ok', (e) => e.message.slice(0, 80))}`);
  } else if (mode === 'denied') {
    for (const n of ['local-network-access', 'local-network', 'loopback-network']) r.push(`deny ${n}: ${await br.send('Browser.setPermission', { origin, permission: { name: n }, setting: 'denied' }).then(() => 'ok', (e) => e.message.slice(0, 80))}`);
  }
  return r;
}
async function firefoxPerm(br, origin, mode) {
  const r = [];
  if (mode === 'granted' || mode === 'denied') {
    for (const n of ['local-network', 'loopback-network']) r.push(`${mode} ${n}: ${await br.setPerm(origin, n, mode).then(() => 'ok', (e) => e.message.slice(0, 80))}`);
  }
  return r;
}

const FF_LNA_ON = { 'network.lna.enabled': true, 'network.lna.blocking': true, 'network.lna.websocket.enabled': true };
const ffPrefs = (mode) => (mode === 'lna-on' ? FF_LNA_ON : mode === 'lna-off' ? { 'network.lna.enabled': false } : {});

async function loadOrigin(br, t, origin) {
  await br.navigate(t, origin);
  for (let i = 0; i < 100; i++) { if (await br.ev(t, 'document.readyState').catch(() => null) === 'complete') break; await sleep(200); }
  return br.ev(t, 'location.origin');
}

/** One case on page `t`: permission state, probe with the window traced, server log for the case's path and port. */
async function probe(br, t, c, server, mode) {
  const url = `${c.base}/c/${tag}-${br.key}-${c.id}-${Math.random().toString(36).slice(2, 7)}`;
  await br.front(t).catch(() => {});
  const before = await br.ev(t, PERMS).catch((e) => `perms: ${e.message}`);
  const pids = (br._pids ??= pidsOf(br));
  const KEEP = /wants to|network|device|local|^allow|^block|permission/i;
  // A prompt is looked for only where one can appear (no answer set beforehand): traced during the request; otherwise one look after it.
  const traced = mode === 'default' || mode.startsWith('ui-') || mode.startsWith('lna-');
  const skip = mode.startsWith('ui-') ? new Set((await uia(pids)).map((e) => e.rid)) : null;
  const tr = traced ? trace(pids, WAIT + 1500, skip) : null;
  if (tr) await tr.ready;
  const t0 = Date.now();
  const answer = mode === 'ui-allow' ? '^Allow$' : mode === 'ui-block' ? '^Block$' : null;
  // From 1.5 s on, the window is read again until the button is found and pressed (at most 5 tries).
  const pressed = answer ? (async () => {
    await sleep(1500);
    const tries = [];
    for (let i = 0; i < 5; i++) {
      const e = await uia(pids, { invoke: answer, skip });
      tries.push({ at: Date.now() - t0, invoked: e.invoked, failed: e.failed, buttons: e.filter((x) => x.type === 'Button' && /allow|block/i.test(x.name)).map((x) => x.name) });
      if (e.invoked.length) break;
    }
    const last = tries[tries.length - 1];
    return { invoked: last.invoked, failed: last.failed, at: last.at, tries };
  })() : null;
  const page = await (br.key === 'firefox' ? br.ev(t, PROBE(c.kind, url, WAIT), WAIT + 20000) : br.ev(t, PROBE(c.kind, url, WAIT), false, WAIT + 20000)).catch((e) => ({ end: `evaluate failed: ${e.message}` }));
  const t1 = Date.now();
  const els = tr ? await tr.done : await uia(pids);
  const seen = els.filter((e) => KEEP.test(e.name)).map((e) => `${e.type}:${e.name.slice(0, 120)}`);
  const after = await br.ev(t, PERMS).catch((e) => `perms: ${e.message}`);
  const p = new URL(url).pathname;
  const srv = server.log.filter((x) => (x.path === p) || (x.t >= t0 && x.t <= t1 + 500 && (x.kind === 'tls-error' || x.kind === 'tcp') && !x.host)).map((x) => `${x.port} ${x.kind}${x.extra ? ` ${x.extra}` : ''} from ${x.remote} host=${x.host ?? '-'} origin=${x.origin ?? '-'}`);
  return { case: c.id, url, page, ...(pressed ? { pressed: await pressed } : {}), permsBefore: before, permsAfter: after, server: srv, window: [...new Set(seen)].slice(0, 25) };
}

async function startTunnel() {
  const proc = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${P}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let host = null, text = '';
  const grab = (d) => { text += d; const m = /https:\/\/([a-z0-9-]+\.trycloudflare\.com)/.exec(text); if (m) host = m[1]; };
  proc.stdout.on('data', grab); proc.stderr.on('data', grab);
  for (let i = 0; i < 240 && !host; i++) await sleep(500);
  if (!host) { proc.kill(); throw new Error(`no tunnel name in 120 s: ${text.slice(-600)}`); }
  let ok = false;
  for (let i = 0; i < 45 && !ok; i++) { try { ok = (await fetch(`https://${host}/health`, { signal: AbortSignal.timeout(4000) })).ok; } catch { await sleep(2000); } }
  return { host, proc, ok };
}
const ts = (...a) => { try { return execFileSync(TAILSCALE, a, { encoding: 'utf8', timeout: 60000, windowsHide: true }).trim(); } catch (e) { return `ERROR ${e.status}: ${(e.stderr || e.message || '').toString().trim().slice(0, 300)}`; } };

async function main() {
  const browsers = arg('browsers', 'edge,chrome,firefox').split(',');
  const modes = arg('modes', 'default,granted,denied').split(',');
  const origins = arg('origins', 'example,live').split(',');
  const only = arg('cases') ? new Set(arg('cases').split(',')) : null;
  const cert = makeCert();
  const server = await startServer({ port: P, cert });
  const result = { date: new Date().toISOString(), wait: WAIT, tag, browsers: {}, extras: {} };
  let tunnel = null, tsOn = false;
  const open = [];
  try {
    if (arg('tunnel') === '1') { tunnel = await startTunnel(); result.extras.tunnel = { host: tunnel.host, reachableFromNode: tunnel.ok }; console.log('tunnel', tunnel.host, tunnel.ok); }
    if (arg('tailscale') === '1') {
      result.extras.tsServe = ts('serve', '--bg', `http://127.0.0.1:${P}`);
      tsOn = true;
      result.extras.tsStatus = ts('serve', 'status');
      let ok = false;
      for (let i = 0; i < 20 && !ok; i++) { try { ok = (await fetch(`https://${TS_NAME}/health`, { signal: AbortSignal.timeout(8000) })).ok; } catch (e) { result.extras.tsFetchError = e.cause?.code ?? e.message; await sleep(1500); } }
      result.extras.tsReachableFromNode = ok; console.log('tailscale serve', ok);
    }
    const cases = caseList(tunnel?.host, tsOn).filter((c) => !only || only.has(c.id));
    for (const key of browsers) {
      const modesHere = key === 'firefox' ? modes.map((m) => m) : modes.filter((m) => !m.startsWith('lna-'));
      for (const mode of modesHere) for (const o of origins) {
        const origin = ORIGINS[o];
        const rows = (result.browsers[`${key} ${mode} ${o}`] = []);
        const fresh = mode === 'default' || mode.startsWith('lna-') || mode.startsWith('ui-');
        let br = null;
        const start = async () => {
          br = key === 'firefox' ? await launchFirefox(ffPrefs(mode)) : await launchChromium(key);
          open.push(br);
          result.versions ??= {}; result.versions[key] = br.version;
          const t = await br.firstTab();
          const got = await loadOrigin(br, t, origin);
          const perm = key === 'firefox' ? await firefoxPerm(br, origin.slice(0, -1), mode) : await chromiumPerm(br, origin.slice(0, -1), mode);
          return { t, got, perm };
        };
        let shared = fresh ? null : await start();
        if (shared) rows.push({ setup: shared.perm, origin: shared.got });
        for (const c of cases) {
          let t;
          let setup = null;
          if (fresh) { const s = await start(); t = s.t; setup = s.got; }
          else { t = key === 'firefox' ? await br.open() : await br.open2('about:blank'); await loadOrigin(br, t, origin); }
          const r = await probe(br, t, c, server, mode);
          if (setup) r.origin = setup;
          rows.push(r);
          console.log(key, mode, o, c.id, '|', r.pressed ? `pressed ${r.pressed.invoked.join(',') || 'none'} at ${r.pressed.at} ms (${r.pressed.tries.length} tries; ${r.pressed.failed.join(',')}; seen ${[...new Set(r.pressed.tries.flatMap((x) => x.buttons))].join(',')}) |` : '', r.page?.end, r.page?.ev?.join(',') ?? '', '| srv', r.server.length ? r.server.join('; ') : 'nothing', '|', r.permsAfter, '|', r.window.filter((w) => /network|device|local|allow|block|access/i.test(w)).join(' / ').slice(0, 200));
          if (fresh) { await br.quit(); open.splice(open.indexOf(br), 1); br = null; } else await br.close(t).catch(() => {});
        }
        if (br) { await br.quit(); open.splice(open.indexOf(br), 1); }
      }
    }
  } finally {
    for (const b of open) await b.quit().catch(() => {});
    if (tunnel) { tunnel.proc.kill(); result.extras.tunnelStopped = true; }
    if (tsOn) { result.extras.tsReset = ts('serve', 'reset'); result.extras.tsStatusAfter = ts('serve', 'status'); }
    server.close();
    fs.rmSync(cert.dir, { recursive: true, force: true });
    const out = arg('out', path.join(HERE, 'results', `run-${tag}.json`));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(result, null, 1));
    console.log('wrote', out, 'tailscale after:', result.extras.tsStatusAfter ?? '-');
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
