// Measures how a <meta> CSP applies to URL workers, blob: workers and late-inserted metas.
// Usage: node run.mjs "<browser exe>" <kind: chromium|firefox>
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const exe = process.argv[2];
const kind = process.argv[3] || 'chromium';
const A = 39411, B = 39412;
const ORIGIN_B = `http://127.0.0.1:${B}`;

const CSP1 = `connect-src 'self'; worker-src 'self' blob:; script-src 'self' 'unsafe-inline'`;
const CSP2 = `connect-src 'self' ${ORIGIN_B}; worker-src 'self' blob:; script-src 'self' 'unsafe-inline'`;

const workerJs = `
async function probe() {
  const out = {};
  try { const r = await fetch('${ORIGIN_B}/x?from=' + (self.NAME || 'w'), { cache: 'no-store' }); out.fetchForeign = 'ALLOWED ' + r.status; } catch (e) { out.fetchForeign = 'BLOCKED ' + e.name; }
  try { const r = await fetch(self.location.origin + '/x', { cache: 'no-store' }); out.fetchSelf = 'ALLOWED ' + r.status; } catch (e) { out.fetchSelf = 'BLOCKED ' + e.name; }
  try { out.newFunction = 'ALLOWED ' + new Function('return 7')(); } catch (e) { out.newFunction = 'BLOCKED ' + e.name; }
  return out;
}
self.onmessage = async () => { self.postMessage(await probe()); };
`;

function page(csp, extra) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>t</title></head><body><script>
(async function () {
  const R = { ua: navigator.userAgent, page: location.pathname };
  const tryFetch = async (u) => { try { const r = await fetch(u, { cache: 'no-store' }); return 'ALLOWED ' + r.status; } catch (e) { return 'BLOCKED ' + e.name; } };
  const ask = (w) => new Promise((res) => { const t = setTimeout(() => res({ error: 'no answer in 5 s' }), 5000); w.onmessage = (e) => { clearTimeout(t); res(e.data); }; w.onerror = (e) => { clearTimeout(t); res({ error: 'worker error: ' + (e.message || '') }); }; w.postMessage('go'); });
  const blobWorker = (src) => new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  const violations = [];
  document.addEventListener('securitypolicyviolation', (e) => violations.push(e.effectiveDirective + ' ' + e.blockedURI));
  ${extra}
  R.violationsSeenOnPage = violations.length;
  await fetch('/report', { method: 'POST', body: JSON.stringify(R) });
})();
</script></body></html>`;
}

const test1 = `
  R.pageFetchForeign = await tryFetch('${ORIGIN_B}/x?from=page');
  try { R.pageNewFunction = 'ALLOWED ' + new Function('return 7')(); } catch (e) { R.pageNewFunction = 'BLOCKED ' + e.name; }
  try { R.urlWorker = await ask(new Worker('/worker.js')); } catch (e) { R.urlWorker = { error: String(e) }; }
  try { R.blobWorkerInline = await ask(blobWorker(${JSON.stringify(workerJs)})); } catch (e) { R.blobWorkerInline = { error: String(e) }; }
  try { R.blobWorkerImportScripts = await ask(blobWorker("self.NAME='blobimport'; importScripts('" + location.origin + "/worker.js');")); } catch (e) { R.blobWorkerImportScripts = { error: String(e) }; }
  try { R.blobModuleWorker = await ask(new Worker(URL.createObjectURL(new Blob(["import '" + location.origin + "/worker.js';"], { type: 'text/javascript' })), { type: 'module' })); } catch (e) { R.blobModuleWorker = { error: String(e) }; }
`;
const test2 = `
  R.beforeNarrowing = await tryFetch('${ORIGIN_B}/x?from=before');
  const m = document.createElement('meta');
  m.httpEquiv = 'Content-Security-Policy';
  m.content = "connect-src 'self'";
  document.head.appendChild(m);
  R.afterNarrowing = await tryFetch('${ORIGIN_B}/x?from=after');
  try { new WebSocket('ws://127.0.0.1:${B}/ws'); R.wsAfterNarrowing = 'constructor did not throw (see violations)'; } catch (e) { R.wsAfterNarrowing = 'BLOCKED ' + e.name; }
  await new Promise((r) => setTimeout(r, 300));
  R.violationsAfterNarrowing = violations.slice();
  try { R.blobWorkerAfterNarrowing = await ask(blobWorker(${JSON.stringify(workerJs)})); } catch (e) { R.blobWorkerAfterNarrowing = { error: String(e) }; }
  try { R.urlWorkerAfterNarrowing = await ask(new Worker('/worker.js')); } catch (e) { R.urlWorkerAfterNarrowing = { error: String(e) }; }
`;

const reports = [];
const foreignHits = [];
const sa = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/t1') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page(CSP1, test1)); }
  if (u === '/t2') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page(CSP2, test2)); }
  if (u === '/worker.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(workerJs); }
  if (u === '/x') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (u === '/report') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { reports.push(JSON.parse(b)); res.writeHead(200); res.end('ok'); }); return; }
  res.writeHead(404); res.end();
});
const sb = http.createServer((req, res) => {
  foreignHits.push(req.url);
  res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'text/plain' });
  res.end('foreign');
});
await new Promise((r) => sa.listen(A, '127.0.0.1', r));
await new Promise((r) => sb.listen(B, '127.0.0.1', r));

async function runOne(p) {
  const prof = path.join(HERE, 'prof-' + kind + '-' + Date.now());
  fs.mkdirSync(prof, { recursive: true });
  const url = `http://127.0.0.1:${A}${p}`;
  const args = kind === 'firefox'
    ? ['--headless', '--no-remote', '--profile', prof, url]
    : ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-features=msImplicitSignin', `--user-data-dir=${prof}`, url];
  const before = reports.length;
  const child = spawn(exe, args, { stdio: 'ignore' });
  const t0 = Date.now();
  while (reports.length === before && Date.now() - t0 < 45000) await new Promise((r) => setTimeout(r, 200));
  try { child.kill(); } catch {}
  await new Promise((r) => setTimeout(r, 1500));
  try { spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  return reports.length > before ? reports[reports.length - 1] : { error: 'no report within 45 s' };
}

const out = { t1: await runOne('/t1'), t2: await runOne('/t2'), foreignHits };
console.log(JSON.stringify(out, null, 1));
sa.close(); sb.close();
setTimeout(() => process.exit(0), 500);
