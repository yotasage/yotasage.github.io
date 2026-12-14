// M17 and the rest of M8 of the Log hub plan: how <meta> Content Security Policies behave across Next.js client-side
// navigation, and in the worker, document-order, form, image and WebSocket cases the plan listed as unmeasured.
// Builds nothing. The scratch cases need no export; the navigation part reads an export that holds the temporary
// m17 pages (see README.md: setup.mjs install, npm run build:export, setup.mjs remove).
// Usage: node run.mjs [--browsers edge,chrome,firefox] [--out dir] [--no-next] [--no-https] [--cases a,b] [--json file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startServers, PORT, CASE_ORDER, SCENARIOS, PAGE_POLICY, casePolicies, headOrder } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BROWSERS = [
  { key: 'edge', name: 'Edge', kind: 'chromium', exe: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' },
  { key: 'chrome', name: 'Chrome', kind: 'chromium', exe: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
  { key: 'firefox', name: 'Firefox', kind: 'firefox', exe: 'C:/Program Files/Mozilla Firefox/firefox.exe' },
];
const OPENSSL = [process.env.OPENSSL, 'C:/Program Files/Git/mingw64/bin/openssl.exe', 'C:/Program Files/Git/usr/bin/openssl.exe', 'openssl'].filter(Boolean);

// ---- The export with the temporary pages ----
const hasPages = (dir) => fs.existsSync(path.join(dir, 'm17-a.html'));
const outDir = args.includes('--no-next') ? null : [flag('--out') && path.resolve(flag('--out')), path.join(ROOT, 'out'), path.join(ROOT, 'node_modules', '.cache', 'm17-out')].filter(Boolean).find(hasPages) || null;

// ---- A self-signed certificate for 127.0.0.1, made for this run and deleted with it ----
function makeCertificate(dir) {
  const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem'), cnf = path.join(dir, 'openssl.cnf');
  fs.writeFileSync(cnf, '[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=127.0.0.1\n[v3]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=CA:FALSE\n');
  for (const exe of OPENSSL) {
    if (exe !== 'openssl' && !fs.existsSync(exe)) continue;
    const r = spawnSync(exe, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '7', '-keyout', key, '-out', cert, '-config', cnf], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0 && fs.existsSync(cert)) return { key: fs.readFileSync(key), cert: fs.readFileSync(cert), fingerprint: new crypto.X509Certificate(fs.readFileSync(cert)).fingerprint256 };
  }
  return null;
}

// Every process whose command line names this run's throwaway profile folder was started by this script.
function killByProfile(profile) {
  if (process.platform !== 'win32') return;
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 30000 });
  for (const pid of (r.stdout || '').split(/\s+/).filter((s) => /^\d+$/.test(s))) spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { stdio: 'ignore' });
}

/** One headless browser with a throwaway profile, opened at `url` until `done` resolves or `limit` ms pass. */
async function runBrowser(b, url, done, limit, tls) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `m17-prof-${b.key}-`));
  let argv;
  if (b.kind === 'firefox') {
    fs.writeFileSync(path.join(profile, 'user.js'), [
      'browser.shell.checkDefaultBrowser', 'browser.aboutwelcome.enabled', 'datareporting.policy.dataSubmissionEnabled', 'datareporting.healthreport.uploadEnabled',
      'toolkit.telemetry.enabled', 'toolkit.telemetry.unified', 'app.normandy.enabled', 'app.update.enabled', 'extensions.update.enabled',
      'network.captive-portal-service.enabled', 'network.connectivity-service.enabled', 'browser.startup.homepage_override.mstone.ignore',
    ].map((k) => `user_pref(${JSON.stringify(k)}, false);`).join('\n') + '\nuser_pref("browser.startup.homepage_override.mstone", "ignore");\n');
    // The profile's own list of accepted certificates: this run's certificate, for each of the https ports.
    if (tls) fs.writeFileSync(path.join(profile, 'cert_override.txt'), '# PSM Certificate Override Settings file\n# This is a generated file!  Do not edit.\n'
      + [PORT.tlsSite, ...PORT.tlsF.slice(1)].map((p) => `127.0.0.1:${p}:\tOID.2.16.840.1.101.3.4.2.1\t${tls.fingerprint}\t\n`).join(''));
    argv = ['--headless', '--no-remote', '--wait-for-browser', '--profile', profile, url];
  } else {
    argv = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
      '--disable-sync', '--disable-features=msImplicitSignin', '--no-pings', ...(tls ? ['--ignore-certificate-errors'] : []), `--user-data-dir=${profile}`, url];
  }
  const child = spawn(b.exe, argv, { stdio: 'ignore' });
  child.on('error', () => {});
  const finished = await Promise.race([done.then(() => true), sleep(limit).then(() => false)]);
  try { child.kill(); } catch { /* gone already */ }
  await sleep(800);
  if (child.pid && process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  killByProfile(profile);
  await sleep(500);
  let removed = true;
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); } catch { removed = false; }
  return { finished, profileRemoved: removed && !fs.existsSync(profile) };
}

// ---- Reading the answers ----
const version = (ua) => { const m = /Edg\/([\d.]+)/.exec(ua || '') || /Firefox\/([\d.]+)/.exec(ua || '') || /Chrome\/([\d.]+)/.exec(ua || ''); return m ? m[1] : '?'; };
const s = (v) => (v === undefined || v === null ? '-' : typeof v !== 'string' ? JSON.stringify(v) : v.startsWith('allowed') ? 'allowed' : v.startsWith('blocked') ? 'blocked' : v);
const w = (o, ...keys) => (!o ? '-' : o.error ? `no answer (${o.error})` : keys.map((k) => s(o[k])).join(' / '));
const yes = (v) => (v === undefined ? '-' : v ? 'ran' : 'did not run');
const three = (o) => (o ? ['f1', 'f2', 'f3'].map((k) => s(o[k])).join(' ') : '-');

const ROWS = [
  ['core', 'page: fetch to another origin / new Function', (r) => `${s(r.page?.foreign)} / ${s(r.page?.fn)}`],
  ['core', 'worker from a URL: the same', (r) => w(r.urlWorker, 'foreign', 'fn')],
  ['core', 'worker from blob:: the same', (r) => w(r.blobWorker, 'foreign', 'fn')],
  ['core', "'self': WebSocket to the page's host and port / to another port", (r) => `${s(r.wsOwn)} / ${s(r.wsForeign)}`],
  ['narrow', 'blob: worker started first: fetch f1 / f2 / WebSocket f1', (r) => w(r.firstBefore, 'f1', 'f2', 'ws f1')],
  ['narrow', "page: fetch f1 before → after a second meta (connect-src 'self')", (r) => `${s(r.pageBefore)} → ${s(r.pageAfter)}`],
  ['narrow', 'the worker started BEFORE it, asked again: fetch f1 / WebSocket f1', (r) => w(r.firstAfter, 'f1', 'ws f1')],
  ['narrow', 'a blob: worker started after it: fetch f1 / WebSocket f1', (r) => w(r.secondAfter, 'f1', 'ws f1')],
  ['data-a', "data: worker under worker-src 'self' blob:", (r) => s(r.start)],
  ['data-b', 'data: worker, policy with connect-src only', (r) => s(r.start)],
  ['data-b', "  in it: fetch f1 (the page's policy allows) / f2 (not) / the page's origin", (r) => w(r.worker, 'f1', 'f2', 'own')],
  ['data-c', "data: worker under worker-src 'self' blob: data: and script-src 'self'", (r) => s(r.start)],
  ['data-c', "  in it: fetch f1 / f2 / the page's origin / new Function", (r) => w(r.worker, 'f1', 'f2', 'own', 'fn')],
  ['early', 'inline script before the meta / external one before it / inline one after it', (r) => `${yes(r.inlineBeforeRan)} / ${yes(r.externalBeforeRan)} / ${yes(r.inlineAfterRan)}`],
  ['early', '  the early script before the meta is read: new Function / fetch f1', (r) => `${s(r.fnBefore)} / ${s(r.fetchBefore)}`],
  ['early', '  its functions called after the meta: new Function / fetch f1', (r) => `${s(r.fnAfter)} / ${s(r.fetchAfter)}`],
  ['early', '  its timer, after the meta: new Function / fetch f1', (r) => `${s(r.timer?.fn)} / ${s(r.timer?.fetch)}`],
  ['misc', "base-uri 'self': a <base> to another origin", (r) => s(r.base)],
  ['misc', "form-action 'self': a form sent to another origin", (r) => s(r.form) + (r.formThrew ? ' (submit() threw ' + r.formThrew + ')' : '')],
  ['misc', "img-src 'self' blob: data:: new Image() to another origin (its event)", (r) => `${s(r.img)} (${String(r.imgEvent).replace(/^\w+ \(|\)$/g, '')})`],
  ['misc', '  the same policy: a CSS background from another origin', (r) => s(r.css)],
  ['misc-control', 'without those directives: base / form / image / CSS background', (r) => [r.base, r.form, r.img, r.css].map(s).join(' / ')],
  ['ws-self', "connect-src 'self' alone: WebSocket to own host and port / another port", (r) => `${s(r.wsOwn)} / ${s(r.wsForeign)}`],
  ['dom', 'no policy: fetch f1 f2 f3', (r) => three(r.start)],
  ['dom', "a meta (connect-src 'self') appended to <body>", (r) => three(r.metaInBody)],
  ['dom', "a meta (connect-src 'self' f1 f2) appended to <head>", (r) => three(r.metaInHead)],
  ['dom', "that meta's content changed to connect-src 'self'", (r) => three(r.contentChanged)],
  ['dom', 'that meta removed from the document', (r) => three(r.metaRemoved)],
];

function caseTable(run) {
  const L = [];
  const cols = ['http', 'https'].filter((c) => run[c]);
  L.push(`  ${'case'.padEnd(13)}${'what'.padEnd(78)}${cols.map((c) => (c === 'http' ? `http://127.0.0.1:${PORT.site}` : `https://127.0.0.1:${PORT.tlsSite}`).padEnd(38)).join('')}`);
  const flat = {};
  for (const [name, label, get] of ROWS.filter((x) => caseNames.includes(x[0]))) {
    const cells = cols.map((c) => { const r = run.cases[`${c} ${name}`]; return r ? (r.error ? `ERROR ${r.error.split('\n')[0]}` : get(r)) : run[c].note || '(no report)'; });
    cols.forEach((c, i) => { flat[`${c} | ${name} | ${label.trim()}`] = cells[i]; });
    L.push(`  ${name.padEnd(13)}${label.padEnd(78)}${cells.map((x) => x.padEnd(38)).join('')}`);
  }
  for (const c of cols) {
    const v = new Set(CASE_ORDER.flatMap((n) => (run.cases[`${c} ${n}`]?.violations || []).map((x) => `${n}: ${x.replace(/\?.*/, '').replace(/data:.{20,}/, 'data:…')}`)));
    L.push(`  securitypolicyviolation events on the pages (${c}): ${v.size ? [...v].join(' ; ') : 'none'}`);
  }
  return { text: L.join('\n'), flat };
}

const policyName = (text, st) => {
  const t = String(text).trim();
  for (const [k, v] of Object.entries(PAGE_POLICY)) if (v === t) return k;
  return st.hubPolicy && st.hubPolicy === t ? 'H' : `?(${t.slice(0, 40)})`;
};

function navigationTable(run) {
  const L = [], flat = {};
  L.push('  Policies: A, B, S by next/head on m17-a, m17-b, m17-s; D by pages/_document.tsx on m17-d; L (the planned site policy) and H (the planned hub policy,');
  L.push('  with hashes) put into the HTML of m17-n and m17-h after the charset meta in the mode "planned". A allows f1 f2, B f2 f3, D f1 f3, S L H none.');
  L.push('  Columns: the policy metas in the DOM (element number: a new number is a new element; nh = has data-next-head; "after script" = not before the');
  L.push('  first script element), fetch to f1 f2 f3, the policies that reported a block (the text in the event), and the hub\'s check: an inline script that H must refuse.');
  let timing = [];
  SCENARIOS.forEach((sc, si) => {
    const steps = run.steps.filter((x) => x.scenario === si);
    L.push(`  Scenario ${si + 1} (${sc.mode === 'raw' ? 'the export as built' : 'policies put into the HTML, as planned'}): ${sc.steps.map((x) => `${x.how} ${x.page}`).join(' → ')}`);
    if (!steps.length) { L.push('    (no answer)'); return; }
    let lastDoc = null;
    steps.forEach((st) => {
      const tag = `${st.how} ${st.want}`.padEnd(8);
      if (st.stalled) { L.push(`    ${tag} STALLED: ${st.stalled}`); flat[`s${si + 1} step ${st.step}`] = 'stalled'; return; }
      const metas = st.metas.map((m) => `${policyName(m.content, st)}#${m.id.split('.')[1]}${m.nextHead ? ' nh' : ''}${m.where === 'head' ? '' : ' in ' + m.where}${m.beforeFirstScript ? '' : ' after script'}`).join(', ') || 'none';
      const f = st.f.map((x) => (x.startsWith('allowed') ? 'ok' : '--')).join(' ');
      const inForce = st.policies.map((p) => policyName(p, st)).sort().join(' ') || 'none';
      const strict = !st.inlineRan && !!st.inlinePolicy && st.inlinePolicy.trim() === st.hubPolicy;
      const hub = `inline ${st.inlineRan ? 'ran' : 'refused'}${st.inlinePolicy ? ' by ' + policyName(st.inlinePolicy, st) : ''}, eval ${st.evalRan ? 'ran' : 'refused'} → ${strict ? 'STRICT' : 'not strict'}`;
      if (!st.inlineRan) timing.push([st.syncMs, st.eventMs]);
      const page = `${st.page}${st.page === '/m17-' + st.want ? '' : ' (WANTED ' + st.want + ')'}`;
      L.push(`    ${tag} ${page.padEnd(8)} ${(st.doc === lastDoc ? 'same document' : 'new document').padEnd(14)} metas: ${metas.padEnd(26)} fetch: ${f}   blocked by: ${inForce.padEnd(6)} hub check: ${hub}`);
      flat[`s${si + 1} step ${st.step} ${st.how} ${st.want}`] = `${st.doc === lastDoc ? 'same' : 'new'} | ${metas.replace(/#\d+/g, '')} | ${f} | ${inForce} | ${hub}`;
      lastDoc = st.doc;
    });
  });
  if (timing.length) {
    const avg = (i) => (timing.reduce((a, t) => a + (t[i] || 0), 0) / timing.length).toFixed(2);
    L.push(`  The hub's check where the inline script was refused (${timing.length} times): ${avg(0)} ms until the answer is known (synchronous), the event with the policy's text ${avg(1)} ms after the start.`);
  }
  return { text: L.join('\n'), flat };
}

// ---- Run ----
const tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm17-tls-'));
const tls = args.includes('--no-https') ? null : makeCertificate(tlsDir);
const servers = await startServers(outDir, tls && { key: tls.key, cert: tls.cert });
const wanted = (flag('--browsers') || 'edge,chrome,firefox').split(',');
const caseNames = flag('--cases') ? flag('--cases').split(',') : CASE_ORDER;
const runs = [];
let bad = 0;

console.log('M17 and the rest of M8: meta policies across client-side navigation, and in the cases M8 left');
console.log(`  export with the temporary pages: ${outDir || 'none found (navigation part skipped; see README.md)'}`);
console.log(`  https: ${tls ? 'self-signed certificate made for this run' : args.includes('--no-https') ? 'skipped (--no-https)' : 'NOT MEASURED: openssl not found'}`);
if (outDir) {
  console.log('\nWhere the policy meta sits in the exported HTML (read from the files)');
  for (const n of ['a', 'd', 'n']) {
    const h = headOrder(fs.readFileSync(path.join(outDir, `m17-${n}.html`), 'utf8'));
    console.log(`  m17-${n}.html (${{ a: 'policy by next/head', d: 'policy by pages/_document.tsx', n: 'no policy' }[n]}): in the HTML: ${h.policyInHtml ? 'yes' : 'no'}; before the first script: ${h.policyInHtml ? (h.beforeFirstScript ? 'yes' : 'NO') : '-'}`);
    console.log(`      <head> in order: ${h.order}; scripts in <body>: ${h.scriptsInBody}`);
  }
}
console.log('\nThe scratch cases\' policies (f1 f2 f3 are the other origins):');
for (const [k, v] of Object.entries(casePolicies(false))) if (caseNames.includes(k)) console.log(`  ${k.padEnd(13)}${v || '(none)'}`);

try {
  for (const b of BROWSERS.filter((x) => wanted.includes(x.key))) {
    if (!fs.existsSync(b.exe)) { console.log(`\n${b.name}: not installed at ${b.exe}, skipped`); continue; }
    const run = { browser: b.name, cases: {}, steps: [] };
    const queue = caseNames.map((n) => `/__m17/case/${n}`);
    let done = servers.begin(outDir && !flag('--cases') ? [...queue, '/__m17/begin?s=0'] : queue);
    run.http = await runBrowser(b, `http://127.0.0.1:${PORT.site}/__m17/next`, done, 300000, null);
    let got = servers.take();
    Object.assign(run.cases, got.cases); run.steps = got.steps;
    if (tls) {
      done = servers.begin(queue);
      run.https = await runBrowser(b, `https://127.0.0.1:${PORT.tlsSite}/__m17/next`, done, b.kind === 'firefox' ? 60000 : 120000, tls);
      got = servers.take();
      Object.assign(run.cases, got.cases);
      if (!Object.keys(got.cases).length) run.https.note = 'NOT MEASURED';
    }
    run.ua = Object.values(run.cases)[0]?.ua || run.steps.find((x) => x.ua)?.ua || '';
    runs.push(run);
    const c = caseTable(run), n = outDir && !flag('--cases') ? navigationTable(run) : { text: '  (skipped)', flat: {} };
    run.flat = { ...c.flat, ...n.flat };
    console.log(`\n=== ${b.name} ${version(run.ua)} ===`);
    console.log(`Scratch cases (rest of M8)\n${c.text}`);
    console.log(`Client-side navigation (M17)\n${n.text}`);
    const parts = [['http', run.http], ['https', run.https]].filter((x) => x[1]);
    console.log(`  runs: ${parts.map(([k, v]) => `${k} ${v.finished ? 'finished' : 'DID NOT FINISH in time'}, profile folder removed: ${v.profileRemoved ? 'yes' : 'NO'}`).join('; ')}`);
    if (parts.some(([k, v]) => !v.profileRemoved || (!v.finished && !(k === 'https' && v.note)))) bad++;
  }
} finally {
  await servers.close();
  fs.rmSync(tlsDir, { recursive: true, force: true });
}

if (runs.length > 1) {
  console.log('\n=== Where the browsers differ ===');
  const keys = [...new Set(runs.flatMap((r) => Object.keys(r.flat)))];
  let n = 0;
  for (const k of keys) {
    const vals = runs.map((r) => r.flat[k]);
    if (vals.every((v) => v === vals[0])) continue;
    n++;
    console.log(`  ${k}\n${runs.map((r, i) => `      ${r.browser.padEnd(8)} ${vals[i] ?? '(none)'}`).join('\n')}`);
  }
  console.log(n ? `  ${n} of ${keys.length} results differ.` : `  Nowhere: all ${keys.length} results are the same in ${runs.map((r) => r.browser).join(', ')}.`);
}
if (flag('--json')) fs.writeFileSync(flag('--json'), JSON.stringify(runs, null, 1));
process.exit(bad ? 1 : 0);
