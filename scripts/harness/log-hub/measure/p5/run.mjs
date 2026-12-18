// P5 of the Log hub's transport reviews: does a CSP `connect-src wss:` also admit `https:` fetches (and `https:` a
// WebSocket, a `wss://host` source an `https://host` fetch, and what `'self'` covers)? Measured in the installed Edge,
// Chrome and Firefox, headless, each with a throwaway profile in the system temp folder that the script deletes.
// The servers listen on 127.0.0.1 only; the https certificate is self-signed, made for the run by the openssl that comes
// with Git and deleted with it (Chromium: --ignore-certificate-errors; Firefox: cert_override.txt in its profile).
// Usage: node run.mjs [--browsers edge,chrome,firefox] [--sites https,http] [--json file.json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = '127.0.0.1';
// site over https and over http; F1, F2 other origins over https; F1H another origin over http.
const P = { site: 39441, siteH: 39451, f1: 39442, f2: 39443, f1h: 39452 };

const BROWSERS = [
  { key: 'edge', kind: 'chromium', exe: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' },
  { key: 'chrome', kind: 'chromium', exe: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
  { key: 'firefox', kind: 'firefox', exe: 'C:/Program Files/Mozilla Firefox/firefox.exe' },
];
const OPENSSL = [process.env.OPENSSL, 'C:/Program Files/Git/mingw64/bin/openssl.exe', 'C:/Program Files/Git/usr/bin/openssl.exe', 'openssl'].filter(Boolean);

function makeCertificate(dir) {
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem'), cnf = path.join(dir, 'openssl.cnf');
  fs.writeFileSync(cnf, '[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=127.0.0.1\n[v3]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\n');
  for (const exe of OPENSSL) {
    if (exe !== 'openssl' && !fs.existsSync(exe)) continue;
    const r = spawnSync(exe, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', key, '-out', cert, '-config', cnf], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0 && fs.existsSync(cert)) return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), fingerprint: new crypto.X509Certificate(fs.readFileSync(cert)).fingerprint256 };
  }
  return null;
}

// ---- The cases: connect-src values (ports filled in), and an optional second meta added by the page first ----
const CASES = [
  { id: 'wss', cs: 'wss:' },
  { id: 'https', cs: 'https:' },
  { id: 'ws', cs: 'ws:' },
  { id: 'http', cs: 'http:' },
  { id: 'self', cs: "'self'" },
  { id: 'wssF1', cs: `wss://${H}:${P.f1}` },
  { id: 'httpsF1', cs: `https://${H}:${P.f1}` },
  { id: 'wsF1h', cs: `ws://${H}:${P.f1h}` },
  { id: 'wsF1', cs: `ws://${H}:${P.f1}` },
  { id: 'wsAnyPort', cs: `ws://${H}:*` },
  { id: 'wssNoPort', cs: `wss://${H}` },
  { id: 'wssAnyPort', cs: `wss://${H}:*` },
  { id: 'hub', cs: "'self' blob: data: wss:" },
  { id: 'hubNarrowWss', cs: "'self' blob: data: wss:", narrow: `'self' blob: data: wss://${H}:${P.f1}` },
  { id: 'hubNarrowHttps', cs: "'self' blob: data: wss:", narrow: `'self' blob: data: https://${H}:${P.f1}` },
  { id: 'hubNarrowNoBlob', cs: "'self' blob: data: wss:", narrow: `'self' wss://${H}:${P.f1}` },
];
const policy = (c) => `script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; connect-src ${c.cs}`;
// The probes, in this order (the letters of the result strings).
const PROBES = ['fetch https F1', 'wss F1', 'fetch https F2', 'wss F2', 'fetch http F1h', 'ws F1h', 'fetch self', 'ws(s) self', 'fetch blob:', 'fetch data:'];
const targets = (siteTls) => [
  ['fetch', `https://${H}:${P.f1}/x`], ['ws', `wss://${H}:${P.f1}/ws`],
  ['fetch', `https://${H}:${P.f2}/x`], ['ws', `wss://${H}:${P.f2}/ws`],
  ['fetch', `http://${H}:${P.f1h}/x`], ['ws', `ws://${H}:${P.f1h}/ws`],
  ['fetch', `${siteTls ? 'https' : 'http'}://${H}:${siteTls ? P.site : P.siteH}/x`], ['ws', `${siteTls ? 'wss' : 'ws'}://${H}:${siteTls ? P.site : P.siteH}/ws`],
  ['fetch', 'blob:'], ['fetch', 'data:text/plain,p5'],
];

// Shared by the page and both workers: runs the probes one by one, noting violations and whether the server saw it.
const PROBE_JS = `
const V = [];
(typeof document !== 'undefined' ? document : self).addEventListener('securitypolicyviolation', (e) => V.push(e.effectiveDirective + ' ' + e.blockedURI));
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
async function runProbes(list, tag) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const [kind, url] = list[i];
    const id = tag + '-' + i + '-' + Math.random().toString(36).slice(2, 8);
    const u = url === 'blob:' ? URL.createObjectURL(new Blob(['p5'])) : url.startsWith('data:') ? url : url + '?id=' + id;
    const before = V.length;
    let r;
    if (kind === 'fetch') {
      try { const x = await Promise.race([fetch(u, { cache: 'no-store' }), nap(4000).then(() => { throw { name: 'Timeout' }; })]); r = 'ok ' + x.status; }
      catch (e) { r = 'fail ' + (e && e.name); }
    } else {
      r = await new Promise((res) => {
        let ws; const tm = setTimeout(() => { res('timeout'); try { ws.close(); } catch (e) {} }, 4000);
        try { ws = new WebSocket(u); } catch (e) { clearTimeout(tm); return res('throw ' + e.name); }
        ws.onopen = () => { clearTimeout(tm); ws.close(); res('open'); };
        ws.onerror = () => { clearTimeout(tm); res('error'); };
      });
    }
    await nap(150);
    out.push({ id, r, v: V.slice(before) });
  }
  return out;
}
`;
const WORKER_JS = PROBE_JS + `self.onmessage = async (e) => { self.postMessage(await runProbes(e.data.list, e.data.tag)); };`;

function casePage(c, delivery, siteTls) {
  const meta = delivery === 'meta' ? `<meta http-equiv="Content-Security-Policy" content="${policy(c)}">` : '';
  return `<!doctype html><html><head><meta charset="utf-8">${meta}<title>p5</title></head><body><script>
${PROBE_JS}
(async function () {
  const list = ${JSON.stringify(targets(siteTls))};
  const R = { ua: navigator.userAgent };
  ${c.narrow ? `const m = document.createElement('meta'); m.httpEquiv = 'Content-Security-Policy'; m.content = ${JSON.stringify('connect-src ' + c.narrow)}; document.head.appendChild(m);` : ''}
  const ask = (w, tag) => new Promise((res) => { const t = setTimeout(() => res({ error: 'no answer in 45 s' }), 45000); w.onmessage = (e) => { clearTimeout(t); res(e.data); }; w.onerror = (e) => { clearTimeout(t); res({ error: 'worker error ' + (e.message || '') }); }; w.postMessage({ list, tag }); });
  R.page = await runProbes(list, 'p');
  try { R.urlWorker = await ask(new Worker('/w.js?c=${c.id}&d=${delivery}'), 'u'); } catch (e) { R.urlWorker = { error: String(e) }; }
  try { R.blobWorker = await ask(new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER_JS)}], { type: 'text/javascript' }))), 'b'); } catch (e) { R.blobWorker = { error: String(e) }; }
  parent.postMessage({ p5: true, R }, '*');
})();
</script></body></html>`;
}

const INDEX = `<!doctype html><html><head><meta charset="utf-8"><title>p5</title></head><body><script>
(async function () {
  const jobs = ${JSON.stringify(CASES.flatMap((c) => ['meta', 'header'].map((d) => [c.id, d])))};
  for (const [c, d] of jobs) {
    const res = await new Promise((resolve) => {
      const f = document.createElement('iframe');
      const t = setTimeout(() => resolve({ error: 'no answer in 120 s' }), 120000);
      const on = (e) => { if (e.source === f.contentWindow && e.data && e.data.p5) { clearTimeout(t); removeEventListener('message', on); resolve(e.data.R); } };
      addEventListener('message', on);
      f.src = '/case?c=' + c + '&d=' + d;
      document.body.appendChild(f);
    });
    await fetch('/part', { method: 'POST', body: JSON.stringify({ c, d, res }) });
    document.querySelectorAll('iframe').forEach((x) => x.remove());
  }
  await fetch('/done', { method: 'POST', body: '{}' });
})();
</script></body></html>`;

// ---- Servers ----
const hits = new Set();
let state = null; // { parts: [], done: resolve }
function siteHandler(siteTls) {
  return (req, res) => {
    const u = new URL(req.url, 'http://x');
    const id = u.searchParams.get('id'); if (id) hits.add(id);
    const c = CASES.find((x) => x.id === u.searchParams.get('c'));
    const d = u.searchParams.get('d');
    const hdr = (extra) => ({ 'cache-control': 'no-store', ...extra });
    if (u.pathname === '/') { res.writeHead(200, hdr({ 'content-type': 'text/html' })); return res.end(INDEX); }
    if (u.pathname === '/case' && c) {
      res.writeHead(200, hdr({ 'content-type': 'text/html', ...(d === 'header' ? { 'content-security-policy': policy(c) } : {}) }));
      return res.end(casePage(c, d, siteTls));
    }
    if (u.pathname === '/w.js' && c) {
      res.writeHead(200, hdr({ 'content-type': 'text/javascript', ...(d === 'header' ? { 'content-security-policy': policy(c) } : {}) }));
      return res.end(WORKER_JS);
    }
    if (u.pathname === '/x') { res.writeHead(200, hdr({ 'content-type': 'text/plain' })); return res.end('ok'); }
    if ((u.pathname === '/part' || u.pathname === '/done') && req.method === 'POST') {
      let b = ''; req.on('data', (x) => (b += x));
      req.on('end', () => { res.writeHead(200); res.end('ok'); if (!state) return; if (u.pathname === '/part') state.parts.push(JSON.parse(b)); else state.done(); });
      return;
    }
    res.writeHead(404); res.end();
  };
}
const foreign = (req, res) => {
  const id = new URL(req.url, 'http://x').searchParams.get('id'); if (id) hits.add(id);
  res.writeHead(200, { 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'content-type': 'text/plain' }); res.end('foreign');
};
const upgrade = (req, socket) => {
  const id = new URL(req.url, 'http://x').searchParams.get('id'); if (id) hits.add(id);
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.on('error', () => {});
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  setTimeout(() => socket.destroy(), 2000);
};

const tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-tls-'));
const tls = makeCertificate(tlsDir);
const servers = [];
const listen = (srv, port) => new Promise((resolve, reject) => { srv.on('upgrade', upgrade); srv.once('error', reject); srv.listen(port, H, resolve); servers.push(srv); });
await listen(http.createServer(siteHandler(false)), P.siteH);
await listen(http.createServer(foreign), P.f1h);
if (tls) {
  await listen(https.createServer({ key: tls.key, cert: tls.cert }, siteHandler(true)), P.site);
  await listen(https.createServer({ key: tls.key, cert: tls.cert }, foreign), P.f1);
  await listen(https.createServer({ key: tls.key, cert: tls.cert }, foreign), P.f2);
}

function killByProfile(profile) {
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 30000 });
  for (const pid of (r.stdout || '').split(/\s+/).filter((s) => /^\d+$/.test(s))) spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { stdio: 'ignore' });
}

async function runBrowser(b, url, limit) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `p5-prof-${b.key}-`));
  let argv;
  if (b.kind === 'firefox') {
    fs.writeFileSync(path.join(profile, 'user.js'), [
      'browser.shell.checkDefaultBrowser', 'browser.aboutwelcome.enabled', 'datareporting.policy.dataSubmissionEnabled', 'datareporting.healthreport.uploadEnabled',
      'toolkit.telemetry.enabled', 'toolkit.telemetry.unified', 'app.normandy.enabled', 'app.update.enabled', 'extensions.update.enabled',
      'network.captive-portal-service.enabled', 'network.connectivity-service.enabled',
    ].map((k) => `user_pref(${JSON.stringify(k)}, false);`).join('\n') + '\n');
    if (tls) fs.writeFileSync(path.join(profile, 'cert_override.txt'), '# PSM Certificate Override Settings file\n# This is a generated file!  Do not edit.\n'
      + [P.site, P.f1, P.f2].map((p) => `${H}:${p}:\tOID.2.16.840.1.101.3.4.2.1\t${tls.fingerprint}\t\n`).join(''));
    argv = ['--headless', '--no-remote', '--wait-for-browser', '--profile', profile, url];
  } else {
    argv = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
      '--disable-sync', '--disable-features=msImplicitSignin', '--no-pings', '--ignore-certificate-errors', `--user-data-dir=${profile}`, url];
  }
  const done = new Promise((r) => { state = { parts: [], done: r }; });
  const parts = state.parts;
  const child = spawn(b.exe, argv, { stdio: 'ignore' });
  child.on('error', () => {});
  const finished = await Promise.race([done.then(() => true), sleep(limit).then(() => false)]);
  state = null;
  try { child.kill(); } catch { /* gone */ }
  await sleep(800);
  if (child.pid) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  killByProfile(profile);
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); } catch { /* reported below */ }
  return { finished, parts, profileRemoved: !fs.existsSync(profile) };
}

// A = allowed (ok/open), C = refused with a CSP violation, x = failed without one, ? = no answer.
// Upper-case S after a refusal would mean the server saw the request anyway (never expected).
const letter = (p) => {
  if (!p) return '?';
  const ok = p.r.startsWith('ok') || p.r === 'open';
  const seen = hits.has(p.id);
  if (ok) return 'A';
  if (p.v.length) return seen ? 'S' : 'C';
  return seen ? 'y' : 'x';
};
const row = (arr) => (Array.isArray(arr) ? PROBES.map((_, i) => letter(arr[i])).join('') : '!' + JSON.stringify(arr).slice(0, 40));

const wantB = (flag('--browsers') || 'edge,chrome,firefox').split(',');
const wantS = (flag('--sites') || 'https,http').split(',').filter((s) => s === 'http' || tls);
const all = {};
const problems = [];
if (!tls && (flag('--sites') || 'https,http').includes('https')) problems.push('https not measured: openssl not found');
for (const k of wantB) { const b = BROWSERS.find((x) => x.key === k); if (!b || !fs.existsSync(b.exe)) problems.push(`browser ${k} not found`); }
console.log(`P5: CSP connect-src scheme matching. https: ${tls ? 'self-signed certificate made for this run' : 'NOT MEASURED: openssl not found'}`);
console.log(`Probes (one letter each): ${PROBES.map((p, i) => `${i + 1} ${p}`).join(', ')}`);
console.log('A allowed, C refused with a CSP violation, x failed without a violation, y failed but the server saw it, ? no answer');
for (const b of BROWSERS.filter((x) => wantB.includes(x.key) && fs.existsSync(x.exe))) {
  for (const s of wantS) {
    const url = s === 'https' ? `https://${H}:${P.site}/` : `http://${H}:${P.siteH}/`;
    const run = await runBrowser(b, url, 300000);
    const ua = run.parts.find((x) => x.res && x.res.ua)?.res.ua || '';
    const ver = (/Edg\/([\d.]+)/.exec(ua) || /Firefox\/([\d.]+)/.exec(ua) || /Chrome\/([\d.]+)/.exec(ua) || [])[1] || '?';
    console.log(`\n== ${b.key} ${ver}, page over ${s} (finished: ${run.finished}, profile removed: ${run.profileRemoved})`);
    console.log(`  ${'case'.padEnd(15)}${'connect-src'.padEnd(46)}${'meta: page       url        blob'.padEnd(36)}header: page       url        blob`);
    for (const c of CASES) {
      const get = (d) => run.parts.find((x) => x.c === c.id && x.d === d)?.res || {};
      const m = get('meta'), h = get('header');
      const cs = c.cs + (c.narrow ? ` + meta ${c.narrow}` : '');
      console.log(`  ${c.id.padEnd(15)}${cs.slice(0, 44).padEnd(46)}${[row(m.page), row(m.urlWorker), row(m.blobWorker)].join(' ').padEnd(36)}${[row(h.page), row(h.urlWorker), row(h.blobWorker)].join(' ')}`);
    }
    all[`${b.key}-${s}`] = { version: ver, ...run, letters: Object.fromEntries(run.parts.map((x) => [`${x.c}/${x.d}`, { page: row(x.res.page), url: row(x.res.urlWorker), blob: row(x.res.blobWorker) }])) };
  }
}
if (flag('--json')) fs.writeFileSync(flag('--json'), JSON.stringify(all, null, 1));
for (const srv of servers) srv.close();
fs.rmSync(tlsDir, { recursive: true, force: true });
for (const [k, r] of Object.entries(all)) {
  if (!r.finished || !r.profileRemoved) problems.push(`${k}: finished ${r.finished}, profile removed ${r.profileRemoved}`);
  if (r.parts.length !== CASES.length * 2) problems.push(`${k}: ${r.parts.length} of ${CASES.length * 2} cases answered`);
  for (const [c, l] of Object.entries(r.letters)) if (/[^AC]/.test(l.page + l.url + l.blob)) problems.push(`${k} ${c}: ${l.page} ${l.url} ${l.blob}`);
}
console.log(problems.length ? `\nNOT CLEAN (exit 1):\n  ${problems.join('\n  ')}` : '\nClean: every probe allowed or refused with a violation, every run finished.');
const bad = problems.length;
setTimeout(() => process.exit(bad ? 1 : 0), 300);
