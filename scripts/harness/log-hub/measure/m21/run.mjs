// M21 of the Log hub plan: what the Turbopack export emits (inline scripts, workers) and whether a real worker of
// the site starts from a blob: URL under the planned meta policy. Builds nothing: reads an existing out/.
// Usage: node run.mjs [--out dir] [--browsers edge,chrome,firefox] [--no-browsers] [--only text] [--json file]
//        [--compare snapshot.json] [--save snapshot.json]
//        [--page route]    instead of the worker table: open that exported page with the policy put in, and print
//                          what it posts to /__m21/report (used once for question 5; see README.md)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { report as inlineReport } from './inline.mjs';
import { report as workersReport } from './workers.mjs';
import { startServers, SITE_PORT, POLICY } from './server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../../..');
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const outDir = path.resolve(flag('--out') || path.join(ROOT, 'out'));
if (!fs.existsSync(path.join(outDir, '_next'))) { console.error(`No export in ${outDir}: run npm run build:export first.`); process.exit(2); }

const BROWSERS = [
  { key: 'edge', name: 'Edge', kind: 'chromium', exe: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' },
  { key: 'chrome', name: 'Chrome', kind: 'chromium', exe: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
  { key: 'firefox', name: 'Firefox', kind: 'firefox', exe: 'C:/Program Files/Mozilla Firefox/firefox.exe' },
];
// The workers the browser run drives, by the names workers.mjs gives the loaders.
const TESTED = [['hash', 'hash '], ['trial', 'serial trial '], ['fft', 'fft dsp '], ['qr', 'qr scan ']];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Every process whose command line names this run's throwaway profile folder was started by this script.
function killByProfile(profile) {
  if (process.platform !== 'win32') return;
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(profile)}*' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 30000 });
  for (const pid of (r.stdout || '').split(/\s+/).filter((s) => /^\d+$/.test(s))) spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { stdio: 'ignore' });
}

async function runBrowser(b, url, nextReport) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `m21-prof-${b.key}-`));
  let argv;
  if (b.kind === 'firefox') {
    // A fresh profile that does not open welcome pages or send its own telemetry.
    fs.writeFileSync(path.join(profile, 'user.js'), [
      'browser.shell.checkDefaultBrowser', 'browser.aboutwelcome.enabled', 'datareporting.policy.dataSubmissionEnabled', 'datareporting.healthreport.uploadEnabled',
      'toolkit.telemetry.enabled', 'toolkit.telemetry.unified', 'app.normandy.enabled', 'app.update.enabled', 'extensions.update.enabled',
      'network.captive-portal-service.enabled', 'network.connectivity-service.enabled', 'browser.startup.homepage_override.mstone.ignore',
    ].map((k) => `user_pref(${JSON.stringify(k)}, false);`).join('\n') + '\nuser_pref("browser.startup.homepage_override.mstone", "ignore");\n');
    argv = ['--headless', '--no-remote', '--wait-for-browser', '--profile', profile, url];
  } else {
    argv = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
      '--disable-sync', '--disable-features=msImplicitSignin', '--no-pings', '--enable-logging=stderr', '--v=0', `--user-data-dir=${profile}`, url];
  }
  const consoleLines = [];
  const child = spawn(b.exe, argv, { stdio: ['ignore', 'ignore', 'pipe'] });
  let buf = '';
  child.stderr.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); const m = /CONSOLE(?::\d+)?\(?\d*\)?\]?\s*(.*)/.exec(line); if (m && consoleLines.length < 400) consoleLines.push(m[1].trim().slice(0, 300)); }
  });
  child.on('error', () => {});
  const report = await Promise.race([nextReport(), sleep(240000).then(() => ({ error: 'no report within 240 s' }))]);
  try { child.kill(); } catch { /* gone already */ }
  await sleep(800);
  if (child.pid && process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  killByProfile(profile);
  await sleep(500);
  let removed = true;
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }); } catch { removed = false; }
  return { ...report, console: consoleLines, profileRemoved: removed && !fs.existsSync(profile) };
}

function version(ua) {
  const m = /Edg\/([\d.]+)/.exec(ua) || /Firefox\/([\d.]+)/.exec(ua) || /Chrome\/([\d.]+)/.exec(ua);
  return m ? m[1] : '?';
}
const short = (v) => (v === undefined ? '-' : v.startsWith('allowed') ? 'ALLOWED' : 'blocked');

const b0 = (r) => r.browser.kind === 'chromium';

function table(runs) {
  const L = [];
  const names = runs.map((r) => `${r.browser.name} ${version(r.ua || '')}`);
  L.push(`Workers started under the meta policy  ${POLICY}`);
  L.push(`  each cell: the real request answered right (ok / FAIL), then in the worker: fetch to another origin / new Function`);
  L.push(`  page itself: ${runs.map((r, i) => `${names[i]}: ${short(r.page?.fetchForeign)} / ${short(r.page?.newFunction)}`).join('; ')}`);
  const keys = [];
  for (const r of runs) for (const x of r.results || []) { const k = x.worker + '|' + x.variant; if (!keys.includes(k)) keys.push(k); }
  const W = 34;
  L.push(`  ${'worker'.padEnd(6)} ${'started as'.padEnd(44)} ${names.map((n) => n.padEnd(W)).join('')}`);
  const fails = [];
  for (const k of keys) {
    const [worker, variant] = k.split('|');
    const cells = runs.map((r) => {
      const x = (r.results || []).find((y) => y.worker === worker && y.variant === variant);
      if (!x) return '(not run)'.padEnd(W);
      if (!x.ok) fails.push(`${worker} | ${variant} | ${r.browser.name}: ${x.detail}${x.probe && !x.probe.none ? ' (worker alive: base ' + x.probe.href + ')' : ''}`);
      const p = x.probe && !x.probe.none ? `${short(x.probe.fetchForeign)} / ${short(x.probe.newFunction)}` : x.probe ? 'no probe' : 'not probed';
      return `${x.ok ? 'ok  ' : 'FAIL'} ${p}${x.lazyChunks ? ` +${x.lazyChunks} lazy` : ''}`.padEnd(W);
    });
    L.push(`  ${worker.padEnd(6)} ${variant.padEnd(44)} ${cells.join('')}`);
  }
  L.push('  Why the failures failed:');
  const seen = new Map();
  for (const f of fails) {
    const [w, v, rest] = f.split(' | ');
    const reason = rest.replace(/^[^:]+: /, '').replace(/blob:[^\s)]+/g, 'blob:…');
    seen.set(reason, (seen.get(reason) || new Set()).add(`${w} ${v.split(' ')[0]}${/#(rel|abs)/.test(v) ? v.slice(-4) : ''} ${rest.split(':')[0]}`));
  }
  for (const [reason, who] of seen) L.push(`    ${reason}\n        [${[...who].join(', ')}]`);
  L.push('  What a worker may do, by how it was started (distinct answers over all workers that came up):');
  const facts = ['origin', 'hashSeen', 'fetchForeign', 'fetchOwn', 'fetchRoot', 'importForeign', 'importOwn', 'importRoot', 'newFunction', 'eval', 'wasm'];
  for (const [label, pick] of [['URL worker (a2)', (v) => v.startsWith('a2')], ['blob: classic, plain (b, c, d)', (v) => /^[bcd] /.test(v) && !v.includes('module')], ['blob: with the root-relative wrapper (e, f)', (v) => /^[ef] /.test(v)]]) {
    for (const r of runs) {
      const ps = (r.results || []).filter((x) => pick(x.variant) && x.probe && !x.probe.none).map((x) => x.probe);
      if (!ps.length) continue;
      L.push(`    ${label}, ${r.browser.name}: ${facts.map((f) => `${f} ${[...new Set(ps.map((p) => String(p[f]).replace(/^(allowed|blocked).*/, '$1')))].join('|')}`).join(', ')}`);
    }
  }
  for (const r of runs) {
    const v = new Set((r.results || []).flatMap((x) => (x.pageViolations || []).concat(x.probe?.violations || []).map((s) => s.replace(/:\d+\/.*/, ':…'))));
    const other = new Set((r.results || []).flatMap((x) => x.otherAsked || []).filter((p) => p !== '/favicon.ico'));
    L.push(`  ${r.browser.name}: ${r.error ? 'ERROR ' + r.error + '; ' : ''}securitypolicyviolation events (page and workers): ${v.size ? [...v].join(' ; ') : 'none'}; files outside /_next/ asked by workers: ${[...other].join(', ') || 'none'}; requests that reached the other origin: ${r.foreignHits.length} (URL workers only, if the cells above say so); profile folder removed: ${r.profileRemoved ? 'yes' : 'NO'}`);
    // Chromium only (--enable-logging=stderr): console lines other than the policy's own reports of what it blocked.
    const lines = new Map();
    for (const c of r.console) {
      if (/violates the following Content Security Policy|Refused to connect because it violates|chrome-extension:/.test(c)) continue;
      const k = c.replace(/, source: .*/, '').replace(/blob:http[^\s"']+/g, 'blob:…').slice(0, 170);
      lines.set(k, (lines.get(k) || 0) + 1);
    }
    L.push(`    console lines: ${r.console.length} captured${b0(r) ? '' : ' (not captured in Firefox)'}, ${[...lines.values()].reduce((x, y) => x + y, 0)} of them not policy reports${lines.size ? ':' : ''}`);
    for (const [k, n] of [...lines].slice(0, 8)) L.push(`      ${n} × ${k}`);
  }
  return L.join('\n');
}

const inline = inlineReport(outDir, { compare: flag('--compare'), save: flag('--save') });
console.log(inline.text + '\n');
const workers = workersReport(outDir);
console.log(workers.text + '\n');
if (args.includes('--no-browsers')) process.exit(0);

const tested = TESTED.map(([key, prefix]) => { const l = workers.build.loaders.find((x) => x.name.startsWith(prefix)); return l ? { key, entry: '/_next/' + l.entry, chunks: l.chunks } : null; });
if (tested.includes(null)) console.log(`Not found in this build (markers in workers.mjs): ${TESTED.filter((_, i) => !tested[i]).map((t) => t[0]).join(', ')}`);
const wanted = (flag('--browsers') || 'edge,chrome,firefox').split(',');
const waiting = [];
const servers = await startServers(outDir, { workers: tested.filter(Boolean) }, (r) => { const f = waiting.shift(); if (f) f(r); });
const runs = [];
try {
  for (const b of BROWSERS.filter((x) => wanted.includes(x.key))) {
    if (!fs.existsSync(b.exe)) { console.log(`${b.name}: not installed at ${b.exe}, skipped`); continue; }
    servers.foreignHits.length = 0;
    const only = flag('--only');
    const target = flag('--page') ? `/${flag('--page').replace(/^\/+/, '')}?m21csp=1` : `/__m21/test.html${only ? '?only=' + encodeURIComponent(only) : ''}`;
    const r = await runBrowser(b, `http://127.0.0.1:${SITE_PORT}${target}`, () => new Promise((resolve) => waiting.push(resolve)));
    waiting.length = 0;
    runs.push({ ...r, browser: b, foreignHits: servers.foreignHits.slice() });
  }
} finally {
  await servers.close();
}
if (flag('--page')) for (const r of runs) { const { console: lines, browser, ...rest } = r; console.log(browser.name, JSON.stringify(rest, null, 1)); }
else console.log(table(runs));
if (flag('--json')) fs.writeFileSync(flag('--json'), JSON.stringify({ policy: POLICY, runs }, null, 1));
const bad = runs.filter((r) => r.error || !r.profileRemoved);
process.exit(bad.length ? 1 : 0);
